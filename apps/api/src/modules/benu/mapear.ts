/**
 * Tradução de uma OS do Benu para o nosso modelo. Funções puras, sem banco:
 * dá para testar com uma resposta real salva (scripts/benu-teste.ts).
 *
 * Particularidades do Benu que pesam aqui:
 *  - hora vem em 12h ("01:30:00 PM") e a data separada ("2026-12-22");
 *  - TODA hora gravada vem 3 horas ATRASADA: a OS que a tela do Benu mostra às
 *    14:00 chega como "11:00:00 AM" (conferido em 22/12/2026 na OS 13414, e o
 *    check-in segue a mesma regra). Ver BENU_HORAS_ATRASADAS;
 *  - nrCpf é NÚMERO (perde zero à esquerda, 0 quando não tem); nrCnpj é texto;
 *  - não existe código de endereço na resposta: montamos uma chave com CEP+número+rua;
 *  - OS cancelada não vem na lista normal, só pedindo inCancelamento: true.
 */

export interface BenuTecnico { cdEmpregado: number; nmEmpregado: string }
export interface BenuTipoServico { cdTipoServico: number; cdRamoTipoServico?: number; nmServico: string }
export interface BenuTelefone { nmPessoa?: string | null; nrCodigoArea?: number | string | null; nrTelefone?: number | string | null; txEmailContato?: string | null }

export interface BenuOS {
  cdServicoCliente: number;
  dtServico: string;
  hrInicio: string;
  hrFim: string;
  cdCliente: number;
  txNmCliente?: string | null;
  txNmRazaoSocial?: string | null;
  nrCnpj?: string | null;
  nrCpf?: number | string | null;
  txEndereco?: string | null;
  nrEndereco?: string | null;
  nmBairro?: string | null;
  nmCidade?: string | null;
  siglaUf?: string | null;
  nrCep?: number | string | null;
  nmEndereco?: string | null;
  nmTipoEndereco?: string | null;
  telefones?: BenuTelefone[] | null;
  txEmail?: string | null;
  empregadosTecnicos?: BenuTecnico[] | null;
  tipoServicos?: BenuTipoServico[] | null;
  inCancelamento?: boolean;
  inExecucaoServico?: boolean;
  dtCheckingInicio?: string | null;
  dtCheckingFim?: string | null;
  hrCheckinInicio?: string | null;
  hrCheckinFim?: string | null;
  geoCheckinInicio?: string | null;
  qtReagentamentos?: number;
  [campo: string]: unknown;
}

// João Pessoa não tem horário de verão: o fuso é fixo em -03:00.
const FUSO = '-03:00';

/**
 * Quantas horas a API do Benu desconta das horas gravadas. A hora "agora" que
 * ela põe nos campos de check-in vazios vem certa; só o que está gravado lá
 * (agendamento e check-in) sai com 3 horas a menos — cara de fuso aplicado
 * duas vezes do lado deles. Se um dia corrigirem, este número vira 0.
 */
export const BENU_HORAS_ATRASADAS = 3;

const soDigitos = (s: unknown) => String(s ?? '').replace(/\D/g, '');
const limpo = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim();
const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Para comparar nomes: "Damião  Rosenildo" = "DAMIAO ROSENILDO". */
export const normalizarNome = (s: string) => semAcento(limpo(s)).toUpperCase();

/** "01:30:00 PM" → "13:30:00". Aceita também 24h ("13:30" / "13:30:00"). */
export function hora24(h: string | null | undefined): string | null {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AP]M)?$/i.exec(limpo(h));
  if (!m) return null;
  let hh = Number(m[1]);
  const ap = m[4]?.toUpperCase();
  if (ap === 'PM' && hh < 12) hh += 12;
  if (ap === 'AM' && hh === 12) hh = 0;
  if (hh > 23 || Number(m[2]) > 59) return null;
  return `${String(hh).padStart(2, '0')}:${m[2]}:${m[3] ?? '00'}`;
}

/**
 * Data "2026-12-22" + hora do Benu → instante, no fuso de João Pessoa, já com
 * as horas que a API desconta devolvidas. A data e a hora são campos
 * separados lá, então a hora dá a volta no relógio sem mudar o dia.
 */
export function instante(data: string | null | undefined, h: string | null | undefined): Date | null {
  if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data) || data.startsWith('1900')) return null;
  const h24 = hora24(h);
  if (!h24) return null;
  const [hh, mm, ss] = h24.split(':');
  const certa = `${String((Number(hh) + BENU_HORAS_ATRASADAS) % 24).padStart(2, '0')}:${mm}:${ss}`;
  const d = new Date(`${data}T${certa}${FUSO}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Datas do Benu no formato que o endpoint pede (dd/MM/yyyy), no fuso local. */
export function dataBenu(d: Date): string {
  const p = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Fortaleza', day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(d);
  const v = (t: string) => p.find((x) => x.type === t)!.value;
  return `${v('day')}/${v('month')}/${v('year')}`;
}

/**
 * CPF ou CNPJ do cliente. O CPF chega como número: devolvemos os 11 dígitos.
 * Sem nenhum dos dois, usamos um documento provisório que não colide com
 * documento de verdade e deixa claro de onde veio.
 */
export function documento(os: Pick<BenuOS, 'nrCnpj' | 'nrCpf' | 'cdCliente'>): { tipo: 'PF' | 'PJ'; documento: string; provisorio: boolean } {
  const cnpj = soDigitos(os.nrCnpj);
  if (cnpj.length === 14 && !/^0+$/.test(cnpj)) return { tipo: 'PJ', documento: cnpj, provisorio: false };
  const cpfNum = soDigitos(os.nrCpf);
  if (cpfNum && Number(cpfNum) > 0 && cpfNum.length <= 11) return { tipo: 'PF', documento: cpfNum.padStart(11, '0'), provisorio: false };
  return { tipo: cnpj ? 'PJ' : 'PF', documento: `BENU-${os.cdCliente}`, provisorio: true };
}

/** Chave que identifica o endereço dentro do cliente (o Benu não manda código). */
export function chaveEndereco(os: Pick<BenuOS, 'nrCep' | 'nrEndereco' | 'txEndereco'>): string {
  const cep = soDigitos(os.nrCep).padStart(8, '0');
  const rua = normalizarNome(String(os.txEndereco ?? '')).replace(/[^A-Z0-9]/g, '');
  return `${cep}|${normalizarNome(String(os.nrEndereco ?? '')) || 'SN'}|${rua}`;
}

export function endereco(os: BenuOS) {
  const cep = soDigitos(os.nrCep);
  return {
    // "Rua Leonel Pinto Abreu," — o Benu às vezes guarda a vírgula junto.
    logradouro: limpo(os.txEndereco).replace(/[,\s]+$/, '') || 'Sem logradouro',
    numero: limpo(os.nrEndereco) || 'S/N',
    complemento: limpo(os.nmEndereco) || null,
    bairro: limpo(os.nmBairro) || '—',
    cidade: limpo(os.nmCidade) || 'João Pessoa',
    uf: (limpo(os.siglaUf) || 'PB').slice(0, 2).toUpperCase(),
    cep: cep ? cep.padStart(8, '0') : '',
    tipo: limpo(os.nmTipoEndereco) || 'Não informado',
    benuChave: chaveEndereco(os),
  };
}

export function coordenadas(geo: string | null | undefined): { lat: number; lng: number } | null {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(geo ?? '');
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null;
  return { lat, lng };
}

export function telefones(os: BenuOS) {
  const vistos = new Set<string>();
  const lista: { numero: string; digitos: string; tipo: string; funcao: string | null }[] = [];
  for (const t of os.telefones ?? []) {
    const ddd = soDigitos(t.nrCodigoArea);
    const nr = soDigitos(t.nrTelefone);
    if (nr.length < 8) continue;
    const digitos = `${ddd}${nr}`;
    if (vistos.has(digitos)) continue;
    vistos.add(digitos);
    const celular = nr.length === 9;
    const numero = ddd
      ? `(${ddd}) ${nr.slice(0, nr.length - 4)}-${nr.slice(-4)}`
      : `${nr.slice(0, nr.length - 4)}-${nr.slice(-4)}`;
    lista.push({ numero, digitos, tipo: celular ? 'Celular' : 'Fixo', funcao: limpo(t.nmPessoa) || null });
  }
  return lista;
}

export type Situacao = {
  status: 'AGENDADO' | 'EM_ANDAMENTO' | 'CONCLUIDO' | 'CANCELADO';
  execucao: 'PENDENTE' | 'EXECUTADO';
  checkinEm: Date | null;
  checkoutEm: Date | null;
  checkinLat: number | null;
  checkinLng: number | null;
};

/** Status da OS a partir dos indicadores do Benu. */
export function situacao(os: BenuOS, cancelada: boolean): Situacao {
  const checkinEm = instante(os.dtCheckingInicio, os.hrCheckinInicio);
  const checkoutEm = instante(os.dtCheckingFim, os.hrCheckinFim);
  const geo = coordenadas(os.geoCheckinInicio);
  const base = { checkinEm, checkoutEm, checkinLat: geo?.lat ?? null, checkinLng: geo?.lng ?? null };
  if (cancelada || os.inCancelamento) return { ...base, status: 'CANCELADO', execucao: 'PENDENTE' };
  if (os.inExecucaoServico) return { ...base, status: 'CONCLUIDO', execucao: 'EXECUTADO' };
  if (checkinEm) return { ...base, status: 'EM_ANDAMENTO', execucao: 'PENDENTE' };
  return { ...base, status: 'AGENDADO', execucao: 'PENDENTE' };
}

/** Tudo o que a OS precisa, já traduzido. Lança se faltar o essencial. */
export function traduzirOS(os: BenuOS, cancelada = false) {
  const inicio = instante(os.dtServico, os.hrInicio);
  if (!inicio) throw new Error(`OS ${os.cdServicoCliente}: data/hora inválida (${os.dtServico} ${os.hrInicio})`);
  const fim = instante(os.dtServico, os.hrFim);
  const minutos = fim ? Math.round((fim.getTime() - inicio.getTime()) / 60_000) : 0;
  const tecnicos = (os.empregadosTecnicos ?? []).filter((t) => t?.cdEmpregado);
  const tipos = (os.tipoServicos ?? []).filter((t) => t?.cdTipoServico);
  return {
    benuId: os.cdServicoCliente,
    dataAgendada: inicio,
    // Sem hora de fim (ou fim antes do início), 60 min como o resto da agenda.
    duracaoMin: minutos > 0 && minutos <= 24 * 60 ? minutos : 60,
    tecnicos,
    tipoServico: tipos[0] ?? null,
    cliente: {
      benuId: os.cdCliente,
      nome: limpo(os.txNmCliente) || limpo(os.txNmRazaoSocial) || `Cliente Benu ${os.cdCliente}`,
      razaoSocial: limpo(os.txNmRazaoSocial) || null,
      email: limpo(os.txEmail) || null,
      ...documento(os),
    },
    endereco: endereco(os),
    telefones: telefones(os),
    ...situacao(os, cancelada),
  };
}

export type OSTraduzida = ReturnType<typeof traduzirOS>;

/**
 * O que guardamos de cópia da OS do Benu. Sem os campos financeiros
 * (o sistema é CRM) e sem o que só muda à toa, para que comparar duas
 * versões diga se a OS mudou de verdade.
 */
const FORA_DA_COPIA = /^(parcelas|vl|nrParcelas|dtPrimeiraParcela|cdRecebimento|nrTipoRecebimento|nrEstadoRecebimento|inCancelamentoRecebimento|orcamento|inSync|inSincronizacao|keyGoogleMaps)/;

// O Benu devolve os campos de dentro das listas em ordem diferente a cada chamada.
function ordenado(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(ordenado);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenado((v as Record<string, unknown>)[k])]));
  }
  return v;
}

const semData = (d: unknown) => !d || String(d).startsWith('1900');

export function copia(os: BenuOS): Record<string, unknown> {
  const c: Record<string, unknown> = {};
  for (const k of Object.keys(os).sort()) if (!FORA_DA_COPIA.test(k)) c[k] = ordenado(os[k]);
  // Sem check-in, o Benu manda data 1900-01-01 e, na hora, o relógio do servidor
  // dele: muda a cada chamada e faria toda OS parecer alterada.
  if (semData(os.dtCheckingInicio)) c.hrCheckinInicio = null;
  if (semData(os.dtCheckingFim)) c.hrCheckinFim = null;
  return c;
}
