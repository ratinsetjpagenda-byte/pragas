import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chamar, entrar, fechar } from './ajuda.js';
import { prisma } from '../src/lib/prisma.js';

afterAll(fechar);

let ADM: string;
let base: { clienteId: string; enderecoId: string; tipoServicoId: string; tecnicoId: string };

beforeAll(async () => {
  ADM = await entrar('divaldo@ratinset.com.br');
  const cliente = await prisma.cliente.findFirstOrThrow({
    where: { deletedAt: null }, include: { enderecos: { where: { deletedAt: null }, take: 1 } },
  });
  const tipo = await prisma.tipoServico.findFirstOrThrow({ where: { ativo: true } });
  const tecnico = await prisma.usuario.findFirstOrThrow({ where: { papel: 'TECNICO', ativo: true, deletedAt: null } });
  base = {
    clienteId: cliente.id, enderecoId: cliente.enderecos[0]!.id,
    tipoServicoId: tipo.id, tecnicoId: tecnico.id,
  };
});

/** Agendamento com os campos obrigatórios, numa data livre de conflito. */
function agendamento(extra: Record<string, unknown> = {}) {
  return {
    ...base,
    dataAgendada: new Date(Date.now() + 90 * 86_400_000).toISOString(),
    ignorarConflito: true,
    ...extra,
  };
}

describe('CRM: a OS não carrega dinheiro', () => {
  it('o tipo de serviço não tem preço', async () => {
    const r = await chamar('GET', '/catalogo/tipos-servico', ADM);
    expect(r.status).toBe(200);
    expect(r.corpo[0]).not.toHaveProperty('valorBase');
  });

  it('agendar não pede valor nenhum', async () => {
    const r = await chamar('POST', '/os', ADM, agendamento());
    expect(r.status).toBe(201);
  });

  it('a OS devolvida não tem valor, forma de pagamento nem parcelas', async () => {
    const r = await chamar('POST', '/os', ADM, agendamento({ tipoAgenda: 'VISITA' }));
    expect(r.status).toBe(201);
    expect(r.corpo).not.toHaveProperty('valor');
    expect(r.corpo).not.toHaveProperty('formaPagamento');
    expect(r.corpo).not.toHaveProperty('parcelas');
    expect(r.corpo).not.toHaveProperty('produtos');
  });

  // Campos de dinheiro enviados por um cliente antigo da API são ignorados,
  // não aceitos silenciosamente num campo que não existe mais.
  it('ignora campos de dinheiro enviados por engano', async () => {
    const r = await chamar('POST', '/os', ADM, agendamento({ valorCentavos: 50_000, formaPagamento: 'BOLETO' }));
    expect(r.status).toBe(201);
    expect(r.corpo).not.toHaveProperty('valor');
  });
});

describe('Responsável Técnico da empresa', () => {
  it('entra sozinho na OS, sem quem agenda escolher', async () => {
    const empresa = await prisma.tenant.findFirstOrThrow({ select: { responsavelTecnicoId: true } });
    expect(empresa.responsavelTecnicoId).toBeTruthy();

    const r = await chamar('POST', '/os', ADM, agendamento());
    expect(r.status).toBe(201);
    const os = await prisma.ordemServico.findUniqueOrThrow({ where: { id: r.corpo.id } });
    expect(os.responsavelTecnicoId).toBe(empresa.responsavelTecnicoId);
  });

  it('só aceita alguém com o papel RT', async () => {
    const tecnico = await prisma.usuario.findFirstOrThrow({ where: { papel: 'TECNICO', ativo: true } });
    const r = await chamar('PUT', '/equipe/responsavel-tecnico', ADM, { usuarioId: tecnico.id });
    expect(r.status).toBe(409);
  });

  it('o administrador troca o RT e a listagem da equipe mostra qual é', async () => {
    const rt = await prisma.usuario.findFirstOrThrow({ where: { papel: 'RT', ativo: true, deletedAt: null } });
    expect((await chamar('PUT', '/equipe/responsavel-tecnico', ADM, { usuarioId: rt.id })).status).toBe(200);

    const equipe = await chamar('GET', '/equipe', ADM);
    expect(equipe.corpo.responsavelTecnicoId).toBe(rt.id);
    expect(Array.isArray(equipe.corpo.itens)).toBe(true);
  });
});

describe('busca de cliente por telefone', () => {
  it('acha pelo número mesmo sem a máscara usada no cadastro', async () => {
    const tel = await prisma.telefone.findFirstOrThrow();
    expect(tel.digitos).toBe(tel.numero.replace(/\D/g, ''));

    const r = await chamar('GET', `/clientes?q=${tel.digitos}`, ADM);
    expect(r.status).toBe(200);
    expect(r.corpo.itens.map((c: { id: string }) => c.id)).toContain(tel.clienteId);
  });
});
