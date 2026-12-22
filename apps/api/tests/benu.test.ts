import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { chamar, entrar, fechar } from './ajuda.js';
import { prisma } from '../src/lib/prisma.js';
import { sincronizarBenu } from '../src/modules/benu/sincronizar.js';
import { documento, hora24, instante, type BenuOS } from '../src/modules/benu/mapear.js';

/**
 * Leitura das OS do Benu. O Benu é simulado (fetch trocado): os dados abaixo
 * são inventados, no formato que a API dele devolve de verdade.
 * A janela fica em 2031 para não cruzar com as OS do seed.
 */
const AGORA = new Date('2031-03-10T12:00:00-03:00');
let TENANT: string;
let ADMIN: string;

function osBenu(cd: number, mudar: Partial<BenuOS> = {}): BenuOS {
  return {
    cdServicoCliente: cd,
    dtServico: '2031-03-11',
    hrInicio: '01:30:00 PM',
    hrFim: '02:45:00 PM',
    cdCliente: 900001,
    txNmCliente: 'Padaria Teste do Benu',
    txNmRazaoSocial: 'PADARIA TESTE LTDA',
    nrCnpj: '11222333000181',
    nrCpf: 0,
    txEndereco: 'Rua das Acácias,',
    nrEndereco: '45',
    nmBairro: 'Manaíra',
    nmCidade: 'João Pessoa',
    siglaUf: 'PB',
    nrCep: 58038000,
    nmEndereco: 'Loja 2',
    nmTipoEndereco: 'Padaria',
    telefones: [{ nmPessoa: 'Gerente', nrCodigoArea: 83, nrTelefone: 988887777 }],
    empregadosTecnicos: [{ cdEmpregado: 29, nmEmpregado: 'Damião Rosenildo da Silva' }],
    tipoServicos: [{ cdTipoServico: 1, cdRamoTipoServico: 1, nmServico: 'Controle de pragas' }],
    inCancelamento: false,
    inExecucaoServico: false,
    dtCheckingInicio: '1900-01-01',
    hrCheckinInicio: '',
    nmPessoaConfirmou: '',
    parcelas: [{ vlParcela: 300 }],
    vlRecebimento: 300,
    ...mudar,
  };
}

/** Troca o fetch por um Benu de mentira que devolve estas listas. */
function benuDevolve(ativas: BenuOS[], canceladas: BenuOS[] = []) {
  const corpos: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { body: string; headers: Record<string, string> }) => {
    const corpo = JSON.parse(init.body);
    corpos.push({ ...corpo, auth: init.headers.Authorization });
    return new Response(JSON.stringify({ servicos: corpo.inCancelamento ? canceladas : ativas, erro: '' }), { status: 200 });
  }));
  return corpos;
}

const doBenu = (benuId: number) => prisma.ordemServico.findFirstOrThrow({ where: { tenantId: TENANT, benuId }, include: { tecnico: true, cliente: true, endereco: true } });

beforeAll(async () => {
  TENANT = (await prisma.tenant.findUniqueOrThrow({ where: { slug: 'ratinset' } })).id;
  ADMIN = await entrar('divaldo@ratinset.com.br');
});
afterEach(() => { vi.unstubAllGlobals(); });
afterAll(fechar);

describe('tradução', () => {
  it('hora do Benu em 12h vira 24h', () => {
    expect(hora24('12:15:00 AM')).toBe('00:15:00');
    expect(hora24('12:15:00 PM')).toBe('12:15:00');
    expect(hora24('05:50:00 PM')).toBe('17:50:00');
    expect(instante('1900-01-01', '01:30:00 PM')).toBeNull();
  });

  it('a API do Benu manda a hora 3 horas atrasada: devolvemos as 3 horas', () => {
    // Caso real (22/12/2026): OS 13414, 14:00 às 15:30 na tela do Benu, "11:00:00 AM" a "12:30:00 PM" na API.
    const hora = (d: Date | null) => d!.toLocaleTimeString('pt-BR', { timeZone: 'America/Fortaleza' });
    expect(hora(instante('2026-12-22', '11:00:00 AM'))).toBe('14:00:00');
    expect(hora(instante('2026-12-22', '12:30:00 PM'))).toBe('15:30:00');
    expect(instante('2031-03-11', '01:30:00 PM')!.toISOString()).toBe('2031-03-11T19:30:00.000Z'); // 16:30 em JP
    // Perto da meia-noite a hora dá a volta sem trocar o dia (data e hora são campos separados no Benu).
    expect(hora(instante('2026-12-22', '10:30:00 PM'))).toBe('01:30:00');
    expect(instante('2026-12-22', '10:30:00 PM')!.toISOString()).toBe('2026-12-22T04:30:00.000Z');
  });

  it('CPF que chega como número recupera o zero à esquerda; sem documento, usa provisório', () => {
    expect(documento({ nrCnpj: '', nrCpf: 1234567890, cdCliente: 1 })).toMatchObject({ tipo: 'PF', documento: '01234567890' });
    expect(documento({ nrCnpj: '', nrCpf: 0, cdCliente: 77 })).toMatchObject({ documento: 'BENU-77', provisorio: true });
  });
});

describe('leitura', () => {
  it('cria a OS, o cliente, o endereço e liga o técnico pelo nome', async () => {
    const pedidos = benuDevolve([osBenu(5001)]);
    const r = await sincronizarBenu(TENANT, 'token-falso-de-teste', AGORA);

    expect(r.erro).toBeUndefined();
    expect(r).toMatchObject({ recebidas: 1, criadas: 1, falhas: [] });
    // Pede ativas e canceladas, com as datas no formato do Benu.
    expect(pedidos).toHaveLength(2);
    expect(pedidos[0]).toMatchObject({ dtInicio: '03/03/2031', dtFim: '09/05/2031', auth: 'Bearer token-falso-de-teste' });
    expect(pedidos.some((p) => p.inCancelamento === true)).toBe(true);

    const os = await doBenu(5001);
    expect(os.origem).toBe('BENU');
    expect(os.dataAgendada.toISOString()).toBe('2031-03-11T19:30:00.000Z'); // 13:30 na API = 16:30 de verdade
    expect(os.duracaoMin).toBe(75);
    expect(os.status).toBe('AGENDADO');
    expect(os.tecnico.email).toBe('damiao@ratinset.com.br'); // ligado ao técnico que já existia
    expect(os.tecnico.benuId).toBe(29);
    expect(os.cliente).toMatchObject({ documento: '11222333000181', tipo: 'PJ', benuId: 900001 });
    expect(os.endereco).toMatchObject({ logradouro: 'Rua das Acácias', numero: '45', cep: '58038000', tipo: 'Padaria' });
    // Nada de financeiro na cópia guardada.
    expect(JSON.stringify(os.benuDados)).not.toMatch(/parcelas|vlRecebimento/);
  });

  it('a mesma OS sem mudança não é regravada', async () => {
    benuDevolve([osBenu(5001)]);
    const r = await sincronizarBenu(TENANT, 'token-falso-de-teste', AGORA);
    expect(r).toMatchObject({ recebidas: 1, criadas: 0, atualizadas: 0, semMudanca: 1 });
  });

  it('remarcação e execução feitas no Benu chegam na agenda', async () => {
    benuDevolve([
      osBenu(5001, { dtServico: '2031-03-12', hrInicio: '08:00:00 AM', hrFim: '09:00:00 AM' }),
      osBenu(5002, {
        cdCliente: 900002, nrCnpj: '', nrCpf: 9876543210, txNmCliente: 'Maria Teste',
        inExecucaoServico: true, dtCheckingInicio: '2031-03-09', hrCheckinInicio: '09:05:00 AM',
        dtCheckingFim: '2031-03-09', hrCheckinFim: '10:00:00 AM', geoCheckinInicio: '-7.11, -34.82',
        empregadosTecnicos: [{ cdEmpregado: 77, nmEmpregado: 'Técnico Novo do Benu' }],
      }),
    ]);
    const r = await sincronizarBenu(TENANT, 'token-falso-de-teste', AGORA);
    expect(r).toMatchObject({ criadas: 1, atualizadas: 1 });
    expect(r.cadastros).toMatchObject({ clientes: 1, tecnicos: 1 });

    expect((await doBenu(5001)).dataAgendada.toISOString()).toBe('2031-03-12T14:00:00.000Z'); // 08:00 na API = 11:00
    const feita = await doBenu(5002);
    expect(feita).toMatchObject({ status: 'CONCLUIDO', execucao: 'EXECUTADO', checkinLat: -7.11, checkinLng: -34.82 });
    // O check-in também vem 3 horas atrasado: 09:05 na API = 12:05 em João Pessoa.
    expect(feita.checkinEm!.toISOString()).toBe('2031-03-09T15:05:00.000Z');
    expect(feita.checkoutEm!.toISOString()).toBe('2031-03-09T16:00:00.000Z');
    expect(feita.cliente.documento).toBe('09876543210');
    // Técnico que não existia: criado, mas sem como entrar no sistema.
    expect(feita.tecnico).toMatchObject({ papel: 'TECNICO', benuId: 77, email: 'benu-77@benu.invalid' });
  });

  it('cancelada no Benu e sumida do Benu viram canceladas aqui', async () => {
    benuDevolve([], [osBenu(5001, { inCancelamento: true })]);
    const r = await sincronizarBenu(TENANT, 'token-falso-de-teste', AGORA);
    expect(r).toMatchObject({ atualizadas: 1, sumiram: 1 }); // 5002 não veio em lista nenhuma
    expect(await doBenu(5001)).toMatchObject({ status: 'CANCELADO', motivoNaoExecucao: 'Cancelada no Benu' });
    expect(await doBenu(5002)).toMatchObject({ status: 'CANCELADO', motivoNaoExecucao: 'Não aparece mais no Benu' });
  });

  it('se reaparecer no Benu, volta como está lá', async () => {
    benuDevolve([osBenu(5001)]);
    await sincronizarBenu(TENANT, 'token-falso-de-teste', AGORA);
    expect((await doBenu(5001)).status).toBe('AGENDADO');
  });

  it('Benu recusando a chave não apaga nada e registra o erro', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 401 })));
    const r = await sincronizarBenu(TENANT, 'token-falso-de-teste', AGORA);
    expect(r.erro).toMatch(/recusou a chave/);
    expect(r.sumiram).toBe(0);
    expect((await doBenu(5001)).status).toBe('AGENDADO');
    const t = await prisma.tenant.findUniqueOrThrow({ where: { id: TENANT } });
    expect((t.benuResultado as { erro?: string }).erro).toMatch(/recusou/);
  });
});

describe('OS do Benu na Ratinset', () => {
  it('não pode ser remarcada nem cancelada por aqui', async () => {
    const os = await doBenu(5001);
    const reag = await chamar('PATCH', `/os/${os.id}/reagendar`, ADMIN, { dataAgendada: '2031-03-13T12:00:00.000Z' });
    expect(reag.status).toBe(409);
    expect(reag.corpo.erro.mensagem).toMatch(/vem do Benu/);
    const canc = await chamar('POST', `/os/${os.id}/cancelar`, ADMIN, { motivo: 'teste' });
    expect(canc.status).toBe(409);
  });

  it('a confirmação do cliente pode ser marcada aqui', async () => {
    const os = await doBenu(5001);
    const r = await chamar('PATCH', `/os/${os.id}/confirmacao`, ADMIN, { confirmacao: 'CONFIRMADO_MANUAL' });
    expect(r.status).toBe(200);
    expect(r.corpo.origem).toBe('BENU');
    expect(r.corpo.benu).toMatchObject({ numero: 5001, tecnicos: ['Damião Rosenildo da Silva'] });
    expect(r.corpo.benuDados).toBeUndefined();
  });

  it('status da integração só para o admin; sem chave, a leitura manual é recusada', async () => {
    const st = await chamar('GET', '/integracoes/benu', ADMIN);
    expect(st.status).toBe(200);
    expect(st.corpo).toMatchObject({ ligada: false });
    expect(st.corpo.osDoBenu).toBeGreaterThanOrEqual(2);
    expect((await chamar('POST', '/integracoes/benu/sincronizar', ADMIN)).status).toBe(409);
    const op = await entrar('jandouglas@ratinset.com.br');
    expect((await chamar('GET', '/integracoes/benu', op)).status).toBe(403);
  });
});
