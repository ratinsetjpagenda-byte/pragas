export type Papel = 'ADMIN' | 'OPERADOR' | 'RT' | 'TECNICO';
export type StatusOS = 'AGENDADO' | 'EM_ANDAMENTO' | 'CONCLUIDO' | 'NAO_EXECUTADO' | 'CANCELADO';
export type Confirmacao = 'NAO_CONFIRMADO' | 'CONFIRMADO_MANUAL' | 'CONFIRMADO_EMAIL';
export type EstadoParcela = 'A_VENCER' | 'PAGO' | 'EM_ATRASO' | 'CANCELADO' | 'PREJUIZO' | 'SEM_FATURAMENTO';

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
  cargo?: string | null;
  tenant: { id: string; nome: string; slug: string };
}

export interface Paginado<T> { total: number; pagina?: number; porPagina?: number; itens: T[] }

export interface Endereco {
  id: string; logradouro: string; numero: string; complemento?: string | null; bairro: string;
  cidade: string; uf: string; cep: string; tipo: string; areaM2?: number | null;
  lat?: number | null; lng?: number | null; coordenadasEm?: string | null; principal: boolean;
  rota?: { id: string; nome: string } | null;
}

export interface OSResumo {
  id: string; numero: number; tipoAgenda: string; dataAgendada: string; duracaoMin: number;
  status: StatusOS; confirmacao: Confirmacao; formaPagamento: string; valor?: number;
  cliente: { id: string; nome: string };
  endereco: { logradouro: string; numero: string; bairro: string; lat?: number | null; lng?: number | null };
  tipoServico: { id: string; nome: string; exigeQR: boolean };
  tecnico: { id: string; nome: string };
  contrato?: { numero: string } | null;
}

export interface Lote { id: string; codigo: string; codigoQR: string | null; validade: string | null }
export interface Produto {
  id: string; nome: string; principioAtivo?: string | null; unidade: string; exigeQR: boolean;
  dosePadrao?: string | null; diluentePadrao?: string | null; lotes: Lote[];
}
export interface PontoQR { id: string; codigoQR: string; codigo: string; tipo: string; local: string }

export interface OSDetalhe extends Omit<OSResumo, 'cliente' | 'endereco' | 'tipoServico'> {
  execucao: string; motivoNaoExecucao?: string | null;
  checkinEm?: string | null; checkoutEm?: string | null;
  observacoes?: string | null; verificacoes?: string | null;
  assinaturaNome?: string | null; assinaturaImagem?: string | null; assinaturaEm?: string | null; garantiaMeses: number;
  cliente: { id: string; nome: string; razaoSocial?: string | null; documento: string;
    contatos: { nome: string; cargo?: string | null; telefone?: string | null; paraOS: boolean }[];
    telefones: { numero: string; tipo: string }[] };
  endereco: Endereco;
  tipoServico: { id: string; nome: string; exigeQR: boolean; garantiaMes: number };
  responsavelTecnico?: { id: string; nome: string; registroCRQ?: string | null } | null;
  pragas: { praga: { nome: string } }[];
  produtos: {
    id: string; quantidade: number; dose?: string | null; diluente?: string | null;
    qrLidoEm?: string | null; qrDistanciaM?: number | null; qrManual?: boolean;
    produto: { nome: string; unidade: string; exigeQR: boolean }; lote: { codigo: string; validade: string | null };
  }[];
  leituras: { id: string; lidoEm: string; condicao: string; acao: string; distanciaM?: number | null; manual?: boolean; ponto: PontoQR }[];
  parcelas?: { id: string; numero: string; vencimento: string; valor: number; forma: string; estado: EstadoParcela }[];
  pontosDoLocal: PontoQR[];
  pendencias: string[];
}
