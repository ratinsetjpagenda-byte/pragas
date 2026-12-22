import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chamar, entrar, fechar } from './ajuda.js';
import { prisma } from '../src/lib/prisma.js';

/** Coordenadas do endereço: só o escritório define, e a mudança fica auditada. */
const PERTO_VILA = { lat: -7.0961, lng: -34.8341 };
let OPER: string;
let TEC: string;
let clienteId: string;
let enderecoId: string;

afterAll(fechar);

beforeAll(async () => {
  OPER = await entrar('jandouglas@ratinset.com.br');
  TEC = await entrar('gildivan@ratinset.com.br');
  const os = await prisma.ordemServico.findFirstOrThrow({
    where: { cliente: { nome: 'Condomínio Vila do Sol' }, status: 'AGENDADO' },
  });
  clienteId = os.clienteId;
  enderecoId = os.enderecoId;
});

describe('coordenadas do endereço', () => {
  it('técnico não pode definir coordenadas (senão "estaria no cliente" de qualquer lugar)', async () => {
    const r = await chamar('PATCH', `/clientes/${clienteId}/enderecos/${enderecoId}/coordenadas`, TEC, PERTO_VILA);
    expect(r.status).toBe(403);
  });

  it('escritório define as coordenadas e a alteração fica auditada', async () => {
    const r = await chamar('PATCH', `/clientes/${clienteId}/enderecos/${enderecoId}/coordenadas`, OPER, { lat: -7.096, lng: -34.834 });
    expect(r.status).toBe(200);
    expect(r.corpo.coordenadasEm).toBeTruthy();
    const log = await prisma.auditLog.findFirst({ where: { acao: 'endereco.coordenadas', entidadeId: enderecoId } });
    expect(log).toBeTruthy();
  });

  it('coordenada fora da faixa válida é recusada', async () => {
    const r = await chamar('PATCH', `/clientes/${clienteId}/enderecos/${enderecoId}/coordenadas`, OPER, { lat: 200, lng: 0 });
    expect(r.status).toBe(422);
  });
});
