import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { contexto } from '../../plugins/auth.js';
import { auditar } from '../../lib/auditoria.js';
import { hashSenha } from '../../lib/tokens.js';
import { ErroNaoEncontrado, ErroRegra } from '../../lib/erros.js';

const semSegredos = {
  id: true, nome: true, email: true, papel: true, cargo: true, cpf: true, telefone: true,
  registroCRQ: true, comissaoPct: true, ativo: true, admissao: true, ultimoLogin: true,
  centroVeiculo: { select: { id: true, nome: true } },
} as const;

export default async function rotasEquipe(app: FastifyInstance) {
  app.addHook('preHandler', app.autenticar);

  // Lista resumida (id/nome/papel) serve para os selects de técnico e RT no agendamento.
  app.get('/resumo', { preHandler: [app.exigirPapel('ADMIN', 'OPERADOR', 'RT')] }, async (req) => {
    const u = contexto(req);
    return prisma.usuario.findMany({
      where: { tenantId: u.tenantId, ativo: true, deletedAt: null },
      select: { id: true, nome: true, papel: true },
      orderBy: { nome: 'asc' },
    });
  });

  // Gestão da equipe é exclusiva do administrador.
  const admin = { preHandler: [app.exigirPapel('ADMIN')] };

  app.get('/', admin, async (req) => {
    const u = contexto(req);
    const [itens, empresa] = await Promise.all([
      prisma.usuario.findMany({
        where: { tenantId: u.tenantId, deletedAt: null },
        select: semSegredos,
        orderBy: [{ papel: 'asc' }, { nome: 'asc' }],
      }),
      prisma.tenant.findUniqueOrThrow({ where: { id: u.tenantId }, select: { responsavelTecnicoId: true } }),
    ]);
    return { itens, responsavelTecnicoId: empresa.responsavelTecnicoId };
  });

  /**
   * Define o Responsável Técnico da empresa.
   *
   * A Ratinset tem um RT só, então ele deixou de ser escolhido a cada OS
   * (reunião de 01/10): fica definido aqui e entra sozinho em toda ordem nova.
   */
  app.put('/responsavel-tecnico', admin, async (req) => {
    const u = contexto(req);
    const { usuarioId } = z.object({ usuarioId: z.string().min(1).nullable() }).parse(req.body);

    if (usuarioId) {
      const rt = await prisma.usuario.findFirst({
        where: { id: usuarioId, tenantId: u.tenantId, papel: 'RT', ativo: true, deletedAt: null },
      });
      if (!rt) throw ErroRegra('O Responsável Técnico precisa ser alguém ativo com o papel RT.');
    }

    const antes = await prisma.tenant.findUniqueOrThrow({
      where: { id: u.tenantId }, select: { responsavelTecnicoId: true },
    });
    const depois = await prisma.tenant.update({
      where: { id: u.tenantId },
      data: { responsavelTecnicoId: usuarioId },
      select: { responsavelTecnicoId: true },
    });
    await auditar(req, { acao: 'empresa.definir_rt', entidade: 'Tenant', entidadeId: u.tenantId, antes, depois });
    return depois;
  });

  const usuarioSchema = z.object({
    nome: z.string().min(3).max(120),
    email: z.string().email().transform((e) => e.toLowerCase()),
    papel: z.enum(['ADMIN', 'OPERADOR', 'RT', 'TECNICO']),
    cargo: z.string().max(80).optional(),
    cpf: z.string().max(14).optional(),
    telefone: z.string().max(20).optional(),
    registroCRQ: z.string().max(40).optional(),
    comissaoPct: z.number().int().min(0).max(100).default(0),
    senhaInicial: z.string().min(10, 'Senha inicial precisa de 10+ caracteres.'),
  });

  app.post('/', admin, async (req, rep) => {
    const u = contexto(req);
    const { senhaInicial, ...d } = usuarioSchema.parse(req.body);

    const novo = await prisma.$transaction(async (tx) => {
      const criado = await tx.usuario.create({
        data: { ...d, tenantId: u.tenantId, senhaHash: await hashSenha(senhaInicial) },
        select: semSegredos,
      });
      // Todo técnico ganha o centro de estoque do veículo dele.
      if (d.papel === 'TECNICO') {
        await tx.centroEstoque.create({
          data: {
            tenantId: u.tenantId, tipo: 'VEICULO', responsavelId: criado.id,
            nome: `Veículo — ${d.nome.split(' ')[0]} ${d.nome.split(' ').at(-1)}`,
          },
        });
      }
      return criado;
    });

    await auditar(req, { acao: 'equipe.criar', entidade: 'Usuario', entidadeId: novo.id, depois: novo });
    return rep.status(201).send(novo);
  });

  app.patch('/:id', admin, async (req) => {
    const u = contexto(req);
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const d = usuarioSchema.omit({ senhaInicial: true }).partial().extend({ ativo: z.boolean().optional() }).parse(req.body);

    const alvo = await prisma.usuario.findFirst({ where: { id, tenantId: u.tenantId, deletedAt: null } });
    if (!alvo) throw ErroNaoEncontrado('Funcionário');

    // Impede a empresa de ficar sem nenhum administrador por engano.
    if (alvo.papel === 'ADMIN' && (d.papel && d.papel !== 'ADMIN' || d.ativo === false)) {
      const admins = await prisma.usuario.count({
        where: { tenantId: u.tenantId, papel: 'ADMIN', ativo: true, deletedAt: null },
      });
      if (admins <= 1) throw ErroRegra('Este é o único administrador ativo. Nomeie outro antes.');
    }

    const depois = await prisma.usuario.update({ where: { id }, data: d, select: semSegredos });

    // Desativou: derruba as sessões na hora.
    if (d.ativo === false) {
      await prisma.sessao.updateMany({ where: { usuarioId: id, revogadaEm: null }, data: { revogadaEm: new Date() } });
    }
    await auditar(req, {
      acao: 'equipe.editar', entidade: 'Usuario', entidadeId: id,
      antes: { papel: alvo.papel, ativo: alvo.ativo }, depois: d,
    });
    return depois;
  });

  app.post('/:id/redefinir-senha', admin, async (req) => {
    const u = contexto(req);
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const { novaSenha } = z.object({ novaSenha: z.string().min(10) }).parse(req.body);
    const alvo = await prisma.usuario.findFirst({ where: { id, tenantId: u.tenantId, deletedAt: null } });
    if (!alvo) throw ErroNaoEncontrado('Funcionário');

    await prisma.$transaction([
      prisma.usuario.update({
        where: { id }, data: { senhaHash: await hashSenha(novaSenha), falhasLogin: 0, bloqueadoAte: null },
      }),
      prisma.sessao.updateMany({ where: { usuarioId: id, revogadaEm: null }, data: { revogadaEm: new Date() } }),
    ]);
    await auditar(req, { acao: 'equipe.redefinir_senha', entidade: 'Usuario', entidadeId: id });
    return { ok: true };
  });
}
