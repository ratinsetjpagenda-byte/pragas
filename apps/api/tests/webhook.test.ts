import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, chamar, entrar, fechar } from './ajuda.js';
import { prisma } from '../src/lib/prisma.js';

afterAll(fechar);

const TOKEN = 'token-de-teste-do-webhook-asaas';
const COBRANCA = 'pay_teste_historico_001';

let ADM: string;
let parcelaId: string;

/** Chama o webhook como o Asaas chama: sem JWT, com o token no header. */
async function webhook(payload: unknown, token = TOKEN) {
  const r = await (await api()).inject({
    method: 'POST',
    url: '/api/v1/financeiro/webhooks/asaas',
    headers: { 'asaas-access-token': token },
    payload: payload as never,
  });
  return { status: r.statusCode, corpo: r.body ? r.json() : null };
}

beforeAll(async () => {
  ADM = await entrar('divaldo@ratinset.com.br');
  // Uma parcela em aberto qualquer do seed, ligada a um id de cobrança do Asaas.
  const p = await prisma.parcela.findFirstOrThrow({ where: { estado: 'A_VENCER' } });
  await prisma.parcela.update({ where: { id: p.id }, data: { asaasId: COBRANCA } });
  parcelaId = p.id;
});

describe('histórico de pagamento pelo webhook', () => {
  it('token errado não entra e não vira histórico', async () => {
    const antes = await prisma.eventoWebhook.count();
    const r = await webhook({ event: 'PAYMENT_RECEIVED', payment: { id: COBRANCA } }, 'token-errado');
    expect(r.status).toBe(401);
    expect(await prisma.eventoWebhook.count()).toBe(antes);
  });

  it('pagamento confirmado baixa a parcela e fica registrado como aplicado', async () => {
    const r = await webhook({ event: 'PAYMENT_RECEIVED', payment: { id: COBRANCA, paymentDate: '2026-09-20' } });
    expect(r.status).toBe(200);

    const parcela = await prisma.parcela.findUniqueOrThrow({ where: { id: parcelaId } });
    expect(parcela.estado).toBe('PAGO');

    const ev = await prisma.eventoWebhook.findFirstOrThrow({ where: { asaasId: COBRANCA }, orderBy: { recebidoEm: 'desc' } });
    expect(ev.resultado).toBe('APLICADO');
    expect(ev.parcelaId).toBe(parcelaId);
    expect(ev.tenantId).toBe(parcela.tenantId);
  });

  it('o Asaas reenviando o mesmo aviso não conta como nova baixa', async () => {
    const r = await webhook({ event: 'PAYMENT_RECEIVED', payment: { id: COBRANCA } });
    expect(r.status).toBe(200);
    const ev = await prisma.eventoWebhook.findFirstOrThrow({ where: { asaasId: COBRANCA }, orderBy: { recebidoEm: 'desc' } });
    expect(ev.resultado).toBe('IGNORADO');
    expect(ev.detalhe).toMatch(/já estava paga/i);
  });

  it('aviso de cobrança que não é nossa fica registrado, mas sem dono', async () => {
    const r = await webhook({ event: 'PAYMENT_RECEIVED', payment: { id: 'pay_de_outra_empresa' } });
    expect(r.status).toBe(200);
    const ev = await prisma.eventoWebhook.findFirstOrThrow({ where: { asaasId: 'pay_de_outra_empresa' } });
    expect(ev.resultado).toBe('SEM_CORRESPONDENCIA');
    expect(ev.tenantId).toBeNull();
  });

  it('o escritório lê o histórico e não enxerga evento sem dono', async () => {
    const r = await chamar('GET', '/financeiro/webhooks', ADM);
    expect(r.status).toBe(200);
    const ids = r.corpo.itens.map((i: { asaasId: string }) => i.asaasId);
    expect(ids).toContain(COBRANCA);
    expect(ids).not.toContain('pay_de_outra_empresa');
    const aplicado = r.corpo.itens.find((i: { resultado: string }) => i.resultado === 'APLICADO');
    expect(aplicado.parcela.cliente.nome).toBeTruthy();
  });

  it('técnico não lê o histórico financeiro', async () => {
    const TEC = await entrar('gilson@ratinset.com.br');
    expect((await chamar('GET', '/financeiro/webhooks', TEC)).status).toBe(403);
  });
});
