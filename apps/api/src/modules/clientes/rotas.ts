import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { contexto } from '../../plugins/auth.js';
import { auditar } from '../../lib/auditoria.js';
import { ErroNaoEncontrado, ErroValidacao } from '../../lib/erros.js';

const soDigitos = (s: string) => s.replace(/\D/g, '');

/** Validação real de CPF/CNPJ pelos dígitos verificadores — evita cadastro com documento digitado errado. */
function documentoValido(doc: string) {
  const d = soDigitos(doc);
  if (/^(\d)\1+$/.test(d)) return false;
  if (d.length === 11) {
    const dv = (n: number) => {
      let s = 0;
      for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i);
      const r = (s * 10) % 11;
      return r === 10 ? 0 : r;
    };
    return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
  }
  if (d.length === 14) {
    const calc = (n: number) => {
      const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
      const s = pesos.reduce((acc, p, i) => acc + Number(d[i]) * p, 0);
      const r = s % 11;
      return r < 2 ? 0 : 11 - r;
    };
    return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
  }
  return false;
}

const enderecoSchema = z.object({
  logradouro: z.string().min(2).max(160),
  numero: z.string().min(1).max(20),
  complemento: z.string().max(80).optional(),
  bairro: z.string().min(2).max(80),
  cidade: z.string().min(2).max(80),
  uf: z.string().length(2).transform((s) => s.toUpperCase()),
  cep: z.string().regex(/^\d{5}-?\d{3}$/, 'CEP inválido.'),
  tipo: z.string().min(2).max(40),
  rotaId: z.string().optional(),
  areaM2: z.number().int().positive().max(1_000_000).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  principal: z.boolean().default(false),
});

const clienteSchema = z.object({
  tipo: z.enum(['PF', 'PJ']),
  documento: z.string().refine(documentoValido, 'CPF ou CNPJ inválido.'),
  nome: z.string().min(2).max(160),
  razaoSocial: z.string().max(200).optional(),
  inscEstadual: z.string().max(30).optional(),
  isentoIE: z.boolean().default(false),
  comoEncontrou: z.string().max(60).optional(),
  prospecto: z.boolean().default(false),
  observacoes: z.string().max(2000).optional(),
  endereco: enderecoSchema,
  telefone: z.object({
    numero: z.string().min(8).max(20),
    tipo: z.enum(['WhatsApp', 'Celular', 'Fixo']).default('WhatsApp'),
    funcao: z.string().max(60).optional(),
  }),
  contato: z
    .object({
      nome: z.string().min(2).max(120),
      cargo: z.string().max(80).optional(),
      email: z.string().email().optional(),
    })
    .optional(),
});

export default async function rotasClientes(app: FastifyInstance) {
  app.addHook('preHandler', app.autenticar);
  app.addHook('preHandler', app.exigirPapel('ADMIN', 'OPERADOR', 'RT'));
  const escrever = app.exigirPapel('ADMIN', 'OPERADOR');

  app.get('/', async (req) => {
    const u = contexto(req);
    const f = z
      .object({
        q: z.string().max(100).optional(),
        situacao: z.enum(['ativo', 'prospecto', 'inativo']).optional(),
        rotaId: z.string().optional(),
        pagina: z.coerce.number().int().min(1).default(1),
        porPagina: z.coerce.number().int().min(1).max(100).default(30),
      })
      .parse(req.query);

    const digitos = f.q ? soDigitos(f.q) : '';
    const where = {
      tenantId: u.tenantId,
      deletedAt: null,
      ...(f.situacao === 'ativo' ? { ativo: true, prospecto: false } : {}),
      ...(f.situacao === 'prospecto' ? { prospecto: true } : {}),
      ...(f.situacao === 'inativo' ? { ativo: false } : {}),
      ...(f.rotaId ? { enderecos: { some: { rotaId: f.rotaId } } } : {}),
      ...(f.q
        ? {
            OR: [
              { nome: { contains: f.q, mode: 'insensitive' as const } },
              { razaoSocial: { contains: f.q, mode: 'insensitive' as const } },
              { numero: { contains: f.q, mode: 'insensitive' as const } },
              ...(digitos.length >= 3
                ? [
                    { documento: { contains: digitos } },
                    { telefones: { some: { digitos: { contains: digitos } } } },
                  ]
                : []),
            ],
          }
        : {}),
    };

    const [total, itens] = await prisma.$transaction([
      prisma.cliente.count({ where }),
      prisma.cliente.findMany({
        where,
        orderBy: { nome: 'asc' },
        skip: (f.pagina - 1) * f.porPagina,
        take: f.porPagina,
        include: {
          enderecos: { where: { principal: true, deletedAt: null }, take: 1, include: { rota: true } },
          telefones: { take: 1 },
          _count: { select: { ordens: true, contratos: true } },
        },
      }),
    ]);
    return { total, pagina: f.pagina, porPagina: f.porPagina, itens };
  });

  /** Ficha única: tudo do cliente numa chamada. */
  app.get('/:id', async (req) => {
    const u = contexto(req);
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const c = await prisma.cliente.findFirst({
      where: { id, tenantId: u.tenantId, deletedAt: null },
      include: {
        enderecos: { where: { deletedAt: null }, include: { rota: true }, orderBy: { principal: 'desc' } },
        telefones: true,
        contatos: true,
        pontos: { where: { deletedAt: null }, orderBy: { codigo: 'asc' } },
        contratos: { where: { deletedAt: null }, include: { plano: { include: { tipoServico: true } } } },
        ordens: {
          where: { deletedAt: null },
          orderBy: { dataAgendada: 'desc' },
          take: 50,
          select: {
            id: true, numero: true, dataAgendada: true, status: true, valor: true,
            tipoServico: { select: { nome: true } }, tecnico: { select: { nome: true } },
          },
        },
        parcelas: { orderBy: { vencimento: 'desc' }, take: 50 },
      },
    });
    if (!c) throw ErroNaoEncontrado('Cliente');
    return c;
  });

  app.post('/', { preHandler: [escrever] }, async (req, rep) => {
    const u = contexto(req);
    const d = clienteSchema.parse(req.body);

    if (d.endereco.rotaId) {
      const r = await prisma.rota.findFirst({ where: { id: d.endereco.rotaId, tenantId: u.tenantId } });
      if (!r) throw ErroValidacao('Rota inválida.');
    }

    const cliente = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'cli:' + u.tenantId}))`;
      const qtd = await tx.cliente.count({ where: { tenantId: u.tenantId } });
      return tx.cliente.create({
        data: {
          tenantId: u.tenantId,
          numero: `C-${String(qtd + 1).padStart(4, '0')}`,
          tipo: d.tipo,
          documento: soDigitos(d.documento),
          nome: d.nome,
          razaoSocial: d.razaoSocial,
          inscEstadual: d.isentoIE ? null : d.inscEstadual,
          isentoIE: d.isentoIE,
          comoEncontrou: d.comoEncontrou,
          prospecto: d.prospecto,
          observacoes: d.observacoes,
          enderecos: { create: { ...d.endereco, cep: soDigitos(d.endereco.cep), principal: true } },
          telefones: { create: { ...d.telefone, digitos: soDigitos(d.telefone.numero) } },
          contatos: d.contato
            ? { create: { ...d.contato, telefone: d.telefone.numero, paraOS: true } }
            : undefined,
        },
      });
    });

    await auditar(req, { acao: 'cliente.criar', entidade: 'Cliente', entidadeId: cliente.id });
    return rep.status(201).send(cliente);
  });

  app.patch('/:id', { preHandler: [escrever] }, async (req) => {
    const u = contexto(req);
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const d = clienteSchema
      .omit({ endereco: true, telefone: true, contato: true })
      .partial()
      .extend({ ativo: z.boolean().optional() })
      .parse(req.body);

    const antes = await prisma.cliente.findFirst({ where: { id, tenantId: u.tenantId, deletedAt: null } });
    if (!antes) throw ErroNaoEncontrado('Cliente');

    const depois = await prisma.cliente.update({
      where: { id },
      data: { ...d, documento: d.documento ? soDigitos(d.documento) : undefined },
    });
    await auditar(req, { acao: 'cliente.editar', entidade: 'Cliente', entidadeId: id, antes, depois });
    return depois;
  });

  app.post('/:id/enderecos', { preHandler: [escrever] }, async (req, rep) => {
    const u = contexto(req);
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const d = enderecoSchema.parse(req.body);
    const c = await prisma.cliente.findFirst({ where: { id, tenantId: u.tenantId, deletedAt: null } });
    if (!c) throw ErroNaoEncontrado('Cliente');
    const e = await prisma.endereco.create({ data: { ...d, cep: soDigitos(d.cep), clienteId: id } });
    return rep.status(201).send(e);
  });

  /**
   * Coordenadas do endereço. Sem elas a API não tem com o que comparar o GPS do técnico,
   * e a prova de presença não acontece — por isso a OS avisa quando falta.
   * Definidas pelo escritório (nunca pelo técnico no local, que poderia registrar
   * a posição errada e passar a "estar no cliente" de qualquer lugar). Toda alteração é auditada.
   */
  app.patch('/:id/enderecos/:enderecoId/coordenadas', { preHandler: [escrever] }, async (req) => {
    const u = contexto(req);
    const p = z.object({ id: z.string(), enderecoId: z.string() }).parse(req.params);
    const d = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).parse(req.body);
    const endereco = await prisma.endereco.findFirst({
      where: { id: p.enderecoId, clienteId: p.id, cliente: { tenantId: u.tenantId }, deletedAt: null },
    });
    if (!endereco) throw ErroNaoEncontrado('Endereço');
    const depois = await prisma.endereco.update({
      where: { id: endereco.id },
      data: { lat: d.lat, lng: d.lng, coordenadasEm: new Date() },
    });
    await auditar(req, {
      acao: 'endereco.coordenadas', entidade: 'Endereco', entidadeId: endereco.id,
      antes: { lat: endereco.lat, lng: endereco.lng }, depois: { lat: d.lat, lng: d.lng },
    });
    return depois;
  });

  app.post('/:id/contatos', { preHandler: [escrever] }, async (req, rep) => {
    const u = contexto(req);
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const d = z
      .object({
        nome: z.string().min(2).max(120), cargo: z.string().max(80).optional(),
        telefone: z.string().max(20).optional(), email: z.string().email().optional(),
        paraOS: z.boolean().default(false),
      })
      .parse(req.body);
    const c = await prisma.cliente.findFirst({ where: { id, tenantId: u.tenantId, deletedAt: null } });
    if (!c) throw ErroNaoEncontrado('Cliente');
    return rep.status(201).send(await prisma.contato.create({ data: { ...d, clienteId: id } }));
  });

  /** Instala um ponto e gera o código que vai impresso na etiqueta QR. */
  app.post('/:id/pontos', { preHandler: [escrever] }, async (req, rep) => {
    const u = contexto(req);
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const d = z
      .object({
        enderecoId: z.string(),
        codigo: z.string().min(1).max(20),
        tipo: z.string().min(2).max(60),
        local: z.string().min(2).max(120),
      })
      .parse(req.body);

    const endereco = await prisma.endereco.findFirst({
      where: { id: d.enderecoId, clienteId: id, cliente: { tenantId: u.tenantId }, deletedAt: null },
    });
    if (!endereco) throw ErroValidacao('Endereço não pertence a este cliente.');

    const ponto = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'qr:' + u.tenantId}))`;
      const qtd = await tx.pontoQR.count({ where: { tenantId: u.tenantId } });
      return tx.pontoQR.create({
        data: {
          tenantId: u.tenantId, clienteId: id, enderecoId: d.enderecoId,
          codigoQR: `RAT-PT-${String(qtd + 1).padStart(5, '0')}`,
          codigo: d.codigo, tipo: d.tipo, local: d.local,
        },
      });
    });
    await auditar(req, { acao: 'ponto.instalar', entidade: 'PontoQR', entidadeId: ponto.id, depois: ponto });
    return rep.status(201).send(ponto);
  });

  app.delete('/:id', { preHandler: [app.exigirPapel('ADMIN')] }, async (req) => {
    const u = contexto(req);
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const c = await prisma.cliente.findFirst({ where: { id, tenantId: u.tenantId, deletedAt: null } });
    if (!c) throw ErroNaoEncontrado('Cliente');
    await prisma.cliente.update({ where: { id }, data: { deletedAt: new Date(), ativo: false } });
    await auditar(req, { acao: 'cliente.remover', entidade: 'Cliente', entidadeId: id });
    return { ok: true };
  });
}
