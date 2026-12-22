/**
 * Leitura das OS do Benu para a agenda.
 *
 * Regra de dono: OS que veio do Benu (origem BENU) é do Benu. A cada leitura,
 * data, técnico, serviço, status e check-in voltam a ser o que está lá. Na
 * Ratinset ela é só de consulta (ver exigirOrigemRatinset em os/servico.ts),
 * com uma exceção: marcar que o cliente confirmou, que o Benu não sobrescreve.
 *
 * Cadastros: cliente, endereço, técnico e tipo de serviço são ligados pelo
 * código do Benu. Se ainda não existem, são criados. Cliente que já existe não
 * é sobrescrito (pode ter sido editado aqui); só ganha o código do Benu.
 *
 * Cada OS é gravada na sua própria transação: uma OS com problema entra na
 * lista de falhas e não impede as outras.
 */
import { createHash, randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import { hashSenha } from '../../lib/tokens.js';
import { proximoNumero } from '../os/servico.js';
import { buscarOS } from './api.js';
import { copia, normalizarNome, traduzirOS, type BenuOS, type BenuTecnico, type BenuTipoServico, type OSTraduzida } from './mapear.js';

// Janela lida a cada vez. Para trás, pega check-in e execução das OS recentes;
// para frente, a agenda (o Benu raramente tem OS a mais de algumas semanas).
export const DIAS_ANTES = 7;
export const DIAS_DEPOIS = 60;
const VERSAO = 2; // 2: horas do Benu corrigidas em +3h (BENU_HORAS_ATRASADAS)

export interface Resultado {
  inicio: string;
  fim: string;
  janela: { de: string; ate: string };
  recebidas: number;
  criadas: number;
  atualizadas: number;
  semMudanca: number;
  sumiram: number;
  cadastros: { clientes: number; enderecos: number; tecnicos: number; tiposServico: number };
  falhas: { benuId: number; erro: string }[];
  erro?: string;
}

const hashDe = (o: unknown) => createHash('sha1').update(JSON.stringify(o)).digest('hex');

/** Chave da cópia guardada em benuDados: { hash, os }. */
type CopiaGuardada = { hash: string; os: Record<string, unknown> };

class Contexto {
  clientes = new Map<number, string>();
  tecnicos = new Map<number, string>();
  tipos = new Map<number, { id: string; garantiaMes: number }>();
  usuariosPorNome = new Map<string, string>();
  criados = { clientes: 0, enderecos: 0, tecnicos: 0, tiposServico: 0 };
  constructor(readonly tenantId: string, readonly rtId: string | null) {}
}

async function carregarContexto(tenantId: string) {
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { responsavelTecnicoId: true } });
  const ctx = new Contexto(tenantId, tenant.responsavelTecnicoId);

  const usuarios = await prisma.usuario.findMany({
    where: { tenantId, deletedAt: null },
    select: { id: true, nome: true, benuId: true, papel: true },
  });
  for (const u of usuarios) {
    if (u.benuId != null) ctx.tecnicos.set(u.benuId, u.id);
    // Só técnicos sem código do Benu podem ser ligados pelo nome.
    else if (u.papel === 'TECNICO') ctx.usuariosPorNome.set(normalizarNome(u.nome), u.id);
  }
  return ctx;
}

async function idDoTecnico(ctx: Contexto, t: BenuTecnico | undefined): Promise<string> {
  // OS sem técnico no Benu: vai para um técnico "Sem técnico", código 0.
  const cd = t?.cdEmpregado ?? 0;
  const nome = t?.nmEmpregado?.trim() || 'Sem técnico no Benu';
  const conhecido = ctx.tecnicos.get(cd);
  if (conhecido) return conhecido;

  const porNome = ctx.usuariosPorNome.get(normalizarNome(nome));
  if (porNome) {
    await prisma.usuario.update({ where: { id: porNome }, data: { benuId: cd } });
    ctx.usuariosPorNome.delete(normalizarNome(nome));
    ctx.tecnicos.set(cd, porNome);
    return porNome;
  }

  // Técnico novo. Fica ativo para aparecer na agenda, mas ninguém entra com ele:
  // o e-mail é de mentira (.invalid nunca existe) e a senha é aleatória e
  // descartada. O admin troca e-mail e senha em Equipe quando quiser dar acesso.
  const novo = await prisma.usuario.create({
    data: {
      tenantId: ctx.tenantId,
      nome,
      email: `benu-${cd}@benu.invalid`,
      senhaHash: await hashSenha(randomBytes(32).toString('base64url')),
      papel: 'TECNICO',
      cargo: 'Técnico (vindo do Benu)',
      benuId: cd,
    },
    select: { id: true },
  });
  ctx.criados.tecnicos++;
  ctx.tecnicos.set(cd, novo.id);
  return novo.id;
}

async function tipoDoServico(ctx: Contexto, t: BenuTipoServico | null) {
  const cd = t?.cdTipoServico ?? 0;
  const conhecido = ctx.tipos.get(cd);
  if (conhecido) return conhecido;

  const nome = t?.nmServico?.trim() || 'Serviço (Benu)';
  let tipo = await prisma.tipoServico.findFirst({
    where: { tenantId: ctx.tenantId, OR: [{ benuId: cd }, { benuId: null, nome: { equals: nome, mode: 'insensitive' } }] },
    orderBy: { benuId: { sort: 'asc', nulls: 'last' } },
    select: { id: true, garantiaMes: true, benuId: true },
  });
  if (tipo && tipo.benuId == null) await prisma.tipoServico.update({ where: { id: tipo.id }, data: { benuId: cd } });
  if (!tipo) {
    tipo = await prisma.tipoServico.create({
      data: { tenantId: ctx.tenantId, nome, ramo: 'Controle de pragas', benuId: cd },
      select: { id: true, garantiaMes: true, benuId: true },
    });
    ctx.criados.tiposServico++;
  }
  const v = { id: tipo.id, garantiaMes: tipo.garantiaMes };
  ctx.tipos.set(cd, v);
  return v;
}

async function idDoCliente(ctx: Contexto, os: OSTraduzida): Promise<string> {
  const c = os.cliente;
  const conhecido = ctx.clientes.get(c.benuId);
  if (conhecido) return conhecido;

  const existente = await prisma.cliente.findFirst({
    where: { tenantId: ctx.tenantId, OR: [{ benuId: c.benuId }, { documento: c.documento }] },
    select: { id: true, benuId: true },
  });

  let id: string;
  if (existente && (existente.benuId === c.benuId || existente.benuId == null)) {
    if (existente.benuId == null) await prisma.cliente.update({ where: { id: existente.id }, data: { benuId: c.benuId } });
    id = existente.id;
  } else {
    // Dois clientes do Benu com o mesmo documento: o segundo entra com documento provisório.
    const documento = existente ? `BENU-${c.benuId}` : c.documento;
    id = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'cli:' + ctx.tenantId}))`;
      const total = await tx.cliente.count({ where: { tenantId: ctx.tenantId } });
      const novo = await tx.cliente.create({
        data: {
          tenantId: ctx.tenantId,
          numero: `C-${String(total + 1).padStart(4, '0')}`,
          tipo: c.tipo,
          documento,
          nome: c.nome,
          razaoSocial: c.razaoSocial,
          benuId: c.benuId,
          comoEncontrou: 'Benu ERP',
          observacoes: c.provisorio || existente ? 'Veio do Benu sem CPF/CNPJ próprio: confira o documento.' : null,
          telefones: { create: os.telefones },
          contatos: c.email ? { create: { nome: c.nome, email: c.email, paraOS: true } } : undefined,
        },
        select: { id: true },
      });
      return novo.id;
    });
    ctx.criados.clientes++;
  }
  ctx.clientes.set(c.benuId, id);
  return id;
}

async function idDoEndereco(ctx: Contexto, clienteId: string, os: OSTraduzida): Promise<string> {
  const e = os.endereco;
  const ja = await prisma.endereco.findFirst({
    where: { clienteId, deletedAt: null, benuChave: e.benuChave },
    select: { id: true },
  });
  if (ja) return ja.id;

  // Endereço cadastrado aqui antes da integração: mesmo CEP e número.
  if (e.cep) {
    const manual = await prisma.endereco.findFirst({
      where: { clienteId, deletedAt: null, benuChave: null, cep: e.cep, numero: { equals: e.numero, mode: 'insensitive' } },
      select: { id: true },
    });
    if (manual) {
      await prisma.endereco.update({ where: { id: manual.id }, data: { benuChave: e.benuChave } });
      return manual.id;
    }
  }

  const temOutro = await prisma.endereco.count({ where: { clienteId, deletedAt: null } });
  const novo = await prisma.endereco.create({ data: { clienteId, ...e, principal: temOutro === 0 }, select: { id: true } });
  ctx.criados.enderecos++;
  return novo.id;
}

async function gravarOS(
  ctx: Contexto,
  bruta: BenuOS,
  cancelada: boolean,
  atual: { id: string; hash: string | null; confirmacao: string } | undefined,
): Promise<'criada' | 'atualizada' | 'semMudanca'> {
  const guardar: CopiaGuardada = { hash: '', os: copia(bruta) };
  // VERSAO entra no hash: mudou a tradução, todas as OS são regravadas uma vez.
  guardar.hash = hashDe({ ...guardar.os, _cancelada: cancelada, _v: VERSAO });
  if (atual && atual.hash === guardar.hash) return 'semMudanca';

  const os = traduzirOS(bruta, cancelada);
  const clienteId = await idDoCliente(ctx, os);
  const enderecoId = await idDoEndereco(ctx, clienteId, os);
  const tecnicoId = await idDoTecnico(ctx, os.tecnicos[0]);
  const tipo = await tipoDoServico(ctx, os.tipoServico);
  // nmPessoaConfirmou preenchido no Benu = cliente confirmou. Confirmação feita
  // aqui nunca é desfeita pela leitura.
  const confirmouNoBenu = typeof bruta.nmPessoaConfirmou === 'string' && bruta.nmPessoaConfirmou.trim() !== '';

  const dados = {
    clienteId,
    enderecoId,
    tecnicoId,
    tipoServicoId: tipo.id,
    dataAgendada: os.dataAgendada,
    duracaoMin: os.duracaoMin,
    status: os.status,
    execucao: os.execucao,
    motivoNaoExecucao: os.status === 'CANCELADO' ? 'Cancelada no Benu' : null,
    checkinEm: os.checkinEm,
    checkinLat: os.checkinLat,
    checkinLng: os.checkinLng,
    checkoutEm: os.checkoutEm,
    benuDados: guardar as unknown as Prisma.InputJsonValue,
    benuAtualizadoEm: new Date(),
  };

  if (atual) {
    await prisma.ordemServico.update({
      where: { id: atual.id },
      data: { ...dados, ...(confirmouNoBenu && atual.confirmacao === 'NAO_CONFIRMADO' ? { confirmacao: 'CONFIRMADO_MANUAL' as const } : {}) },
    });
    return 'atualizada';
  }

  await prisma.$transaction(async (tx) => {
    const numero = await proximoNumero(tx, ctx.tenantId);
    await tx.ordemServico.create({
      data: {
        ...dados,
        tenantId: ctx.tenantId,
        numero,
        origem: 'BENU',
        benuId: os.benuId,
        garantiaMeses: tipo.garantiaMes,
        responsavelTecnicoId: ctx.rtId,
        confirmacao: confirmouNoBenu ? 'CONFIRMADO_MANUAL' : 'NAO_CONFIRMADO',
      },
    });
  });
  return 'criada';
}

const inicioDoDia = (d: Date) => new Date(`${d.toLocaleDateString('sv-SE', { timeZone: 'America/Fortaleza' })}T00:00:00-03:00`);

/**
 * Lê a janela de OS do Benu e grava. Nunca lança: o resultado diz o que houve
 * e fica guardado na empresa (tenant.benuResultado) para a tela de status.
 */
export async function sincronizarBenu(tenantId: string, token: string, agora = new Date()): Promise<Resultado> {
  const de = inicioDoDia(new Date(agora.getTime() - DIAS_ANTES * 86_400_000));
  const ateDia = inicioDoDia(new Date(agora.getTime() + DIAS_DEPOIS * 86_400_000));
  const ate = new Date(ateDia.getTime() + 86_400_000 - 1);
  const r: Resultado = {
    inicio: agora.toISOString(),
    fim: '',
    janela: { de: de.toISOString(), ate: ate.toISOString() },
    recebidas: 0, criadas: 0, atualizadas: 0, semMudanca: 0, sumiram: 0,
    cadastros: { clientes: 0, enderecos: 0, tecnicos: 0, tiposServico: 0 },
    falhas: [],
  };

  try {
    const { ativas, canceladas } = await buscarOS(token, de, ateDia);
    // A mesma OS não deveria vir nas duas listas; se vier, vale o cancelamento.
    const todas = new Map<number, { os: BenuOS; cancelada: boolean }>();
    for (const os of ativas) if (os?.cdServicoCliente) todas.set(os.cdServicoCliente, { os, cancelada: false });
    for (const os of canceladas) if (os?.cdServicoCliente) todas.set(os.cdServicoCliente, { os, cancelada: true });
    r.recebidas = todas.size;

    const ctx = await carregarContexto(tenantId);
    const existentes = await prisma.ordemServico.findMany({
      where: { tenantId, benuId: { in: [...todas.keys()] } },
      select: { id: true, benuId: true, benuDados: true, confirmacao: true },
    });
    const porBenuId = new Map(existentes.map((o) => [o.benuId!, {
      id: o.id,
      hash: (o.benuDados as CopiaGuardada | null)?.hash ?? null,
      confirmacao: o.confirmacao,
    }]));

    for (const [benuId, { os, cancelada }] of todas) {
      try {
        const feito = await gravarOS(ctx, os, cancelada, porBenuId.get(benuId));
        if (feito === 'criada') r.criadas++;
        else if (feito === 'atualizada') r.atualizadas++;
        else r.semMudanca++;
      } catch (err) {
        r.falhas.push({ benuId, erro: (err as Error).message.slice(0, 300) });
        logger.warn({ err, benuId }, 'benu: falha ao gravar OS');
      }
    }

    // OS do Benu que estavam na janela e não vieram em nenhuma das listas foram
    // apagadas lá ou remarcadas para fora da janela. Marcamos como canceladas;
    // se voltarem a aparecer, a próxima leitura as restaura como estão no Benu.
    const sumidas = await prisma.ordemServico.updateMany({
      where: {
        tenantId,
        origem: 'BENU',
        deletedAt: null,
        status: { not: 'CANCELADO' },
        dataAgendada: { gte: de, lte: ate },
        benuId: { notIn: [...todas.keys()] },
      },
      data: { status: 'CANCELADO', motivoNaoExecucao: 'Não aparece mais no Benu', benuDados: Prisma.DbNull, benuAtualizadoEm: new Date() },
    });
    r.sumiram = sumidas.count;
    r.cadastros = ctx.criados;
  } catch (err) {
    r.erro = (err as Error).message;
    logger.error({ err }, 'benu: leitura falhou');
  }

  r.fim = new Date().toISOString();
  await prisma.tenant.update({
    where: { id: tenantId },
    data: { benuSincronizadoEm: new Date(), benuResultado: r as unknown as Prisma.InputJsonValue },
  }).catch((err) => logger.error({ err }, 'benu: falha ao guardar o resultado'));

  await prisma.auditLog.create({
    data: {
      tenantId,
      acao: 'benu.sincronizar',
      entidade: 'Integracao',
      depois: { ...r, falhas: r.falhas.slice(0, 20) } as unknown as Prisma.InputJsonValue,
    },
  }).catch((err) => logger.error({ err }, 'benu: falha ao auditar'));

  logger.info({ ...r, falhas: r.falhas.length }, 'benu: leitura concluída');
  return r;
}
