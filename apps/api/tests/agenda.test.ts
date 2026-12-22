import { afterAll, describe, expect, it } from 'vitest';
import { chamar, entrar, fechar } from './ajuda.js';
import { prisma } from '../src/lib/prisma.js';

/** Agendamento feito pelo escritório na agenda da Ratinset. */
afterAll(fechar);

describe('agendamento', () => {
  it('detecta conflito de horário do técnico', async () => {
    const oper = await entrar('jandouglas@ratinset.com.br');
    const existente = await prisma.ordemServico.findFirstOrThrow({
      where: { status: 'AGENDADO', tecnico: { email: 'damiao@ratinset.com.br' } },
      include: { cliente: { include: { enderecos: true } } },
    });
    const tipo = await prisma.tipoServico.findFirstOrThrow({ where: { nome: 'Dedetização geral' } });
    const r = await chamar('POST', '/os', oper, {
      clienteId: existente.clienteId, enderecoId: existente.cliente.enderecos[0]!.id,
      tipoServicoId: tipo.id, tecnicoId: existente.tecnicoId, dataAgendada: existente.dataAgendada.toISOString(),
    });
    expect(r.status).toBe(409);
    expect(r.corpo.erro.detalhes.conflitos.length).toBeGreaterThan(0);
  });

  it('agenda e gera número sequencial por empresa', async () => {
    const oper = await entrar('jandouglas@ratinset.com.br');
    const cliente = await prisma.cliente.findFirstOrThrow({ where: { nome: 'Pousada Sol Nascente' }, include: { enderecos: true } });
    const tipo = await prisma.tipoServico.findFirstOrThrow({ where: { nome: 'Sanitização' } });
    const tecnico = await prisma.usuario.findFirstOrThrow({ where: { email: 'marcio@ratinset.com.br' } });
    const quando = new Date(); quando.setDate(quando.getDate() + 20); quando.setHours(7, 0, 0, 0);

    const r = await chamar('POST', '/os', oper, {
      clienteId: cliente.id, enderecoId: cliente.enderecos[0]!.id, tipoServicoId: tipo.id, tecnicoId: tecnico.id,
      dataAgendada: quando.toISOString(),
    });
    expect(r.status).toBe(201);
    expect(r.corpo.numero).toBeGreaterThan(10000);
    expect(r.corpo.cliente.nome).toBe('Pousada Sol Nascente');
  });
});
