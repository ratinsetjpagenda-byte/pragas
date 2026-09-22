import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chamar, entrar, fechar, LONGE, NO_LOCAL } from './ajuda.js';
import { prisma } from '../src/lib/prisma.js';

/**
 * O fluxo que prova a ida do técnico ao cliente:
 *  check-in no local → produto controlado só com QR do lote lido no local →
 *  todos os pontos com QR lidos no local → assinatura → conclusão.
 */
let TEC: string;
let OS: string;
let lote: { id: string; codigoQR: string };
let pontos: { codigoQR: string }[];

afterAll(fechar);

beforeAll(async () => {
  TEC = await entrar('gilson@ratinset.com.br');
  const lista = await chamar('GET', '/os?porPagina=200', TEC);
  const alvo = lista.corpo.itens.find(
    (o: { cliente: { nome: string }; status: string }) => o.cliente.nome === 'Supermercado Rede Norte' && o.status === 'AGENDADO',
  );
  OS = alvo.id;
  const produtos = await chamar('GET', '/catalogo/produtos', TEC);
  lote = produtos.corpo.find((p: { nome: string }) => p.nome === 'Racumin Pasta').lotes[0];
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
    // pontosDoLocal/pendencias (o app de campo quebrava) e com valores para o técnico.
    expect(Array.isArray(r.corpo.pontosDoLocal)).toBe(true);
    expect(Array.isArray(r.corpo.pendencias)).toBe(true);
    expect(r.corpo.valor).toBeUndefined();
    expect(r.corpo.parcelas).toBeUndefined();
    pontos = (await chamar('GET', `/os/${OS}`, TEC)).corpo.pontosDoLocal;
    expect(pontos).toHaveLength(4);
  });
});

describe('produto controlado com QR', () => {
  it('não lança sem escanear o QR', async () => {
    const r = await chamar('POST', `/os/${OS}/produtos`, TEC, { loteId: lote.id, quantidade: 50 });
    expect(r.status).toBe(409);
    expect(r.corpo.erro.mensagem).toMatch(/escaneie o QR/);
  });

  it('QR do lote lido longe do cliente não vale', async () => {
    const r = await chamar('POST', `/os/${OS}/produtos`, TEC, { codigoQR: lote.codigoQR, quantidade: 50, ...LONGE });
    expect(r.status).toBe(409);
  });

  it('QR que não é de nenhum lote é recusado', async () => {
    const r = await chamar('POST', `/os/${OS}/produtos`, TEC, { codigoQR: 'RAT-LT-FALSO', quantidade: 50, ...NO_LOCAL });
    expect(r.status).toBe(422);
  });

  it('QR lido no local é aceito, grava a evidência e baixa do carro do técnico', async () => {
    const antes = await chamar('GET', '/estoque/meu-veiculo', TEC);
    const saldoAntes = antes.corpo.itens.find((i: { loteId: string }) => i.loteId === lote.id).quantidade;

    const r = await chamar('POST', `/os/${OS}/produtos`, TEC, { codigoQR: lote.codigoQR, quantidade: 50, ...NO_LOCAL });
    expect(r.status).toBe(201);
    const lancado = r.corpo.produtos.find((p: { loteId: string }) => p.loteId === lote.id);
    expect(lancado.qrLidoEm).toBeTruthy();
    expect(lancado.qrDistanciaM).toBeLessThan(300);

    const depois = await chamar('GET', '/estoque/meu-veiculo', TEC);
    const saldoDepois = depois.corpo.itens.find((i: { loteId: string }) => i.loteId === lote.id).quantidade;
    expect(saldoAntes - saldoDepois).toBe(50);
  });

  it('não deixa lançar mais do que existe no carro', async () => {
    const r = await chamar('POST', `/os/${OS}/produtos`, TEC, { codigoQR: lote.codigoQR, quantidade: 999_999, ...NO_LOCAL });
    expect(r.status).toBe(409);
    expect(r.corpo.erro.mensagem).toMatch(/Saldo insuficiente/);
  });

  it('dois lançamentos simultâneos não deixam o estoque negativo', async () => {
    const veiculo = await prisma.centroEstoque.findFirstOrThrow({ where: { responsavel: { email: 'gilson@ratinset.com.br' } } });
    const saldo = await prisma.estoqueSaldo.findFirstOrThrow({ where: { centroId: veiculo.id, loteId: lote.id } });
    // Pede, em paralelo, exatamente o saldo inteiro duas vezes: só uma pode passar.
    const [a, b] = await Promise.all([
      chamar('POST', `/os/${OS}/produtos`, TEC, { codigoQR: lote.codigoQR, quantidade: saldo.quantidade, ...NO_LOCAL }),
      chamar('POST', `/os/${OS}/produtos`, TEC, { codigoQR: lote.codigoQR, quantidade: saldo.quantidade, ...NO_LOCAL }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const final = await prisma.estoqueSaldo.findFirstOrThrow({ where: { centroId: veiculo.id, loteId: lote.id } });
    expect(final.quantidade).toBe(0);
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

  it('com tudo preenchido fecha, e depois não aceita mais lançamentos', async () => {
    // Nome sem o desenho não vale como assinatura.
    const soNome = await chamar('POST', `/os/${OS}/assinatura`, TEC, { nome: 'Fábio Lins' });
    expect(soNome.status).toBe(422);

    const assinou = await chamar('POST', `/os/${OS}/assinatura`, TEC, { nome: 'Fábio Lins', imagem: ASSINATURA });
    expect(assinou.status).toBe(200);
    expect(assinou.corpo.assinaturaImagem).toBe(ASSINATURA);
    const r = await chamar('POST', `/os/${OS}/concluir`, TEC, { verificacoes: 'Frestas na doca.' });
    expect(r.status).toBe(200);
    expect(r.corpo.status).toBe('CONCLUIDO');

    const depois = await chamar('POST', `/os/${OS}/produtos`, TEC, { codigoQR: lote.codigoQR, quantidade: 1, ...NO_LOCAL });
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

  it('agenda, gera número sequencial e divide parcelas sem perder centavo', async () => {
    const oper = await entrar('jandouglas@ratinset.com.br');
    const cliente = await prisma.cliente.findFirstOrThrow({ where: { nome: 'Pousada Sol Nascente' }, include: { enderecos: true } });
    const tipo = await prisma.tipoServico.findFirstOrThrow({ where: { nome: 'Sanitização' } });
    const tecnico = await prisma.usuario.findFirstOrThrow({ where: { email: 'marcio@ratinset.com.br' } });
    const quando = new Date(); quando.setDate(quando.getDate() + 20); quando.setHours(7, 0, 0, 0);

    const r = await chamar('POST', '/os', oper, {
      clienteId: cliente.id, enderecoId: cliente.enderecos[0]!.id, tipoServicoId: tipo.id, tecnicoId: tecnico.id,
      dataAgendada: quando.toISOString(), valorCentavos: 100000, formaPagamento: 'BOLETO', parcelas: 3,
    });
    expect(r.status).toBe(201);
    const parcelas = r.corpo.parcelas as { valor: number }[];
    expect(parcelas).toHaveLength(3);
    expect(parcelas.reduce((s, p) => s + p.valor, 0)).toBe(100000); // 33334 + 33333 + 33333
  });
});
