import { env } from '../env.js';
import { ErroRegra } from './erros.js';

/** Distância em metros entre dois pontos (fórmula de Haversine). */
export function distanciaMetros(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6_371_000;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

/**
 * Confere se o técnico está no local da OS no momento da leitura.
 * É isso que transforma "escaneou um QR" em "comprovou a ida":
 * o QR prova qual objeto, o GPS prova onde.
 *
 * Retorna a distância (para gravar como evidência) ou lança erro de regra.
 */
export function conferirPresenca(
  endereco: { lat: number | null; lng: number | null },
  leitura: { lat?: number; lng?: number },
): number | null {
  const temGPS = typeof leitura.lat === 'number' && typeof leitura.lng === 'number';

  if (!temGPS) {
    if (env.GEOFENCE_SEM_GPS === 'bloquear') {
      throw ErroRegra('Ative a localização do celular para registrar a leitura.');
    }
    return null; // registra sem distância; aparece como "sem GPS" no relatório
  }

  // Endereço sem coordenada cadastrada: não há contra o que comparar.
  if (endereco.lat == null || endereco.lng == null) return null;

  const d = distanciaMetros(endereco.lat, endereco.lng, leitura.lat!, leitura.lng!);
  if (d > env.GEOFENCE_METROS) {
    throw ErroRegra(
      `Você está a ${d} m do endereço desta OS. A leitura só vale no local (até ${env.GEOFENCE_METROS} m).`,
      { distanciaM: d, limiteM: env.GEOFENCE_METROS },
    );
  }
  return d;
}
