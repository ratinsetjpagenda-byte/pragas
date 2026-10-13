import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chamar, entrar, fechar, LONGE, NO_LOCAL } from './ajuda.js';
import { prisma } from '../src/lib/prisma.js';

/**
 * O fluxo que prova a ida do técnico ao cliente:
 *  check-in no local → todos os pontos com QR lidos no local →
 *  assinatura → conclusão.
 */
let TEC: string;
let OS: string;
let pontos: { codigoQR: string }[];

afterAll(fechar);

beforeAll(async () => {
  TEC = await entrar('gilson@ratinset.com.br');
  const lista = await chamar('GET', '/os?porPagina=200', TEC);
  const alvo = lista.corpo.itens.find(
    (o: { cliente: { nome: string }; status: string }) => o.cliente.nome === 'Supermercado Rede Norte' && o.status === 'AGENDADO',
  );
  OS = alvo.id;
});

describe('check-in', () => {
  it('recusa check-in longe do endereço, informando a distância', async () => {
    const r = await chamar('POST', `/os/${OS}/checkin`, TEC, LONGE);
    expect(r.status).toBe(409);
    expect(r.corpo.erro.detalhes.distanciaM).toBeGreaterThan(3000);
  });

  it('com GEOFENCE_SEM_GPS=bloquear, check-in sem localização é recusado', async () => {
    const r = await chamar('POST', `/os/${OS}/checkin`, TEC, {});
    expect(r.status).toBe(409);
  });

  it('aceita check-in no local e abre a OS', async () => {
    const r = await chamar('POST', `/os/${OS}/checkin`, TEC, NO_LOCAL);
    expect(r.status).toBe(200);
    expect(r.corpo.status).toBe('EM_ANDAMENTO');
    // Regressão: a resposta da ação tem o MESMO formato da consulta. Antes vinha sem
    // pontosDoLocal/pendencias e o app de campo quebrava.
    expect(Array.isArray(r.corpo.pontosDoLocal)).toBe(true);
    expect(Array.isArray(r.corpo.pendencias)).toBe(true);
    pontos = (await chamar('GET', `/os/${OS}`, TEC)).corpo.pontosDoLocal;
    expect(pontos).toHaveLength(4);
  });
});

describe('pontos fixos com QR', () => {
  it('trava a conclusão listando os pontos que faltam', async () => {
    const r = await chamar('POST', `/os/${OS}/concluir`, TEC);
    expect(r.status).toBe(409);
    expect(r.corpo.erro.detalhes.pendencias.join(' ')).toMatch(/ponto/);
  });

  it('recusa QR de ponto de outro cliente', async () => {
    const outro = await prisma.pontoQR.findFirstOrThrow({ where: { cliente: { nome: 'Condomínio Vila do Sol' } } });
    const r = await chamar('POST', `/os/${OS}/leituras`, TEC, { codigoQR: outro.codigoQR, condicao: 'Intacta', acao: 'Nenhuma', ...NO_LOCAL });
    expect(r.status).toBe(409);
    expect(r.corpo.erro.mensagem).toMatch(/não pertence/);
  });

  it('recusa o ponto certo lido longe', async () => {
    const r = await chamar('POST', `/os/${OS}/leituras`, TEC, { codigoQR: pontos[0]!.codigoQR, condicao: 'Intacta', acao: 'Nenhuma', ...LONGE });
    expect(r.status).toBe(409);
  });

  it('registra todos os pontos lidos no local', async () => {
    let ultima;
    for (const pt of pontos) {
      ultima = await chamar('POST', `/os/${OS}/leituras`, TEC, { codigoQR: pt.codigoQR, condicao: 'Consumo parcial', acao: 'Reposição de isca', ...NO_LOCAL });
      expect(ultima.status).toBe(201);
    }
    expect(ultima!.corpo.leituras).toHaveLength(4);
  });
});

// O traço que o cliente faz no celular do técnico, como o canvas o envia.
const ASSINATURA = `data:image/png;base64,${'iVBORw0KGgoAAAANSUhEUg'.repeat(8)}`;

describe('conclusão', () => {
  it('sem assinatura ainda não fecha', async () => {
    const r = await chamar('POST', `/os/${OS}/concluir`, TEC);
    expect(r.status).toBe(409);
    expect(r.corpo.erro.detalhes.pendencias.join(' ')).toMatch(/assinatura/);
  });

  it('com tudo preenchido fecha, e depois não aceita mais leituras', async () => {
    // Nome sem o desenho não vale como assinatura.
    const soNome = await chamar('POST', `/os/${OS}/assinatura`, TEC, { nome: 'Fábio Lins' });
    expect(soNome.status).toBe(422);

    const assinou = await chamar('POST', `/os/${OS}/assinatura`, TEC, { nome: 'Fábio Lins', imagem: ASSINATURA });
    expect(assinou.status).toBe(200);
    expect(assinou.corpo.assinaturaImagem).toBe(ASSINATURA);
    const r = await chamar('POST', `/os/${OS}/concluir`, TEC, { verificacoes: 'Frestas na doca.' });
    expect(r.status).toBe(200);
    expect(r.corpo.status).toBe('CONCLUIDO');

    const depois = await chamar('POST', `/os/${OS}/leituras`, TEC, {
      codigoQR: pontos[0]!.codigoQR, condicao: 'Intacta', acao: 'Nenhuma', ...NO_LOCAL,
    });
    expect(depois.status).toBe(409);
  });

  it('a execução conta no Plano de Ação do contrato', async () => {
    const item = await prisma.planoAcaoItem.findFirstOrThrow({
      where: { contrato: { numero: 'CT-2024-001' }, tipoServico: { nome: 'Desratização' } },
    });
    expect(item.executadas).toBe(10); // seed começa com 9
  });
});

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
