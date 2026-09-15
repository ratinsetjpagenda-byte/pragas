export const brl = (centavos = 0) =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Quantidade de estoque vem em centésimos (150 = 1,5). */
export const qtd = (centesimos = 0) =>
  (centesimos / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

export const data = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString('pt-BR') : '—';

export const hora = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—';

export const dataHora = (iso?: string | null) => (iso ? `${data(iso)} ${hora(iso)}` : '—');

export const cap1 = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** "Gildivan da Silva Ferreira" → "Gildivan Ferreira" (não corta em preposição). */
export const nomeCurto = (n = '') => {
  const p = n.trim().split(/\s+/);
  return p.length <= 2 ? n : `${p[0]} ${p[p.length - 1]}`;
};

export const iniciais = (n = '') =>
  n.split(/\s+/).filter((p) => p.length > 2).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

export const documento = (d = '') => {
  const s = d.replace(/\D/g, '');
  if (s.length === 11) return s.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (s.length === 14) return s.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return d;
};

/** Data local em AAAA-MM-DD, sem o deslocamento de fuso do toISOString. */
export const isoLocal = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const segundaDaSemana = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
};

export const somarDias = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

export const pl = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;
