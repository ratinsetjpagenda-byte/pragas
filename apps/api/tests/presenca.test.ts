import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chamar, entrar, fechar } from './ajuda.js';
import { prisma } from '../src/lib/prisma.js';

/**
 * Prova de presença: coordenadas do endereço e distinção entre QR escaneado e digitado.
 * Usa o Condomínio Vila do Sol (Manaíra), OS de desratização do Gildivan com 2 pontos.
 */
const PERTO_VILA = { lat: -7.0961, lng: -34.8341 };
let OPER: string;
let TEC: string;
let OS: string;
let clienteId: string;
let enderecoId: string;

afterAll(fechar);

beforeAll(async () => {
  OPER = await entrar('jandouglas@ratinset.com.br');
  TEC = await entrar('gildivan@ratinset.com.br');
  const os = await prisma.ordemServico.findFirstOrThrow({
    where: { cliente: { nome: 'Condomínio Vila do Sol' }, status: 'AGENDADO', tipoServico: { exigeQR: true } },
  });
  OS = os.id;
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

describe('QR escaneado × digitado', () => {
  it('registra se a leitura foi digitada e o relatório de presença conta à parte', async () => {
    expect((await chamar('POST', `/os/${OS}/checkin`, TEC, PERTO_VILA)).status).toBe(200);
    const pontos = (await chamar('GET', `/os/${OS}`, TEC)).corpo.pontosDoLocal as { codigoQR: string; id: string }[];
    expect(pontos.length).toBe(2);

    const [p1, p2] = pontos as [{ codigoQR: string; id: string }, { codigoQR: string; id: string }];
    await chamar('POST', `/os/${OS}/leituras`, TEC, { codigoQR: p1.codigoQR, condicao: 'Intacta', acao: 'Nenhuma', manual: false, ...PERTO_VILA });
    const r = await chamar('POST', `/os/${OS}/leituras`, TEC, { codigoQR: p2.codigoQR, condicao: 'Intacta', acao: 'Nenhuma', manual: true, ...PERTO_VILA });
    expect(r.status).toBe(201);

    const leituras = r.corpo.leituras as { ponto: { id: string }; manual: boolean }[];
    expect(leituras.find((l) => l.ponto.id === p1.id)?.manual).toBe(false);
    expect(leituras.find((l) => l.ponto.id === p2.id)?.manual).toBe(true);

    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const amanha = new Date(hoje); amanha.setDate(amanha.getDate() + 1);
    const rel = await chamar('GET', `/relatorios/presenca?de=${hoje.toISOString()}&ate=${amanha.toISOString()}`, OPER);
    const linha = (rel.corpo as { numero: number; leiturasDigitadas: number; leiturasQR: number }[])
      .find((x) => x.numero === r.corpo.numero);
    expect(linha?.leiturasQR).toBe(2);
    expect(linha?.leiturasDigitadas).toBe(1);
  });
});
