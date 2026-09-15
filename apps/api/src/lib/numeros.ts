/**
 * Dinheiro e quantidade sempre em inteiro.
 *  - dinheiro: centavos      (R$ 1.234,50 -> 123450)
 *  - quantidade: centésimos  (1,5 L       -> 150)
 * Nada de float: 0.1 + 0.2 !== 0.3 e num sistema de cobrança isso vira divergência.
 */

export const reaisParaCentavos = (v: number) => Math.round(v * 100);
export const centavosParaReais = (c: number) => c / 100;

export const formatarBRL = (centavos: number) =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const unidadeParaCentesimos = (v: number) => Math.round(v * 100);
export const centesimosParaUnidade = (c: number) => c / 100;

export const formatarQtd = (centesimos: number) =>
  (centesimos / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
