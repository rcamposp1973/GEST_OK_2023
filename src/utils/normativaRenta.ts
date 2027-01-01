/**
 * Tasas de renta por año comercial. Única fuente: si cambia la ley, se cambia solo aquí.
 *  - SII, tasas de Primera Categoría (pregunta frecuente 001_140_4708).
 *  - Ley 21.755, art. 25: Pro Pyme General 12,5 % (2025 a 2027) y 15 % (2028), sujeto a la cotización previsional del empleador.
 *  - Ley 21.850 (D.O. 17/10/2026), art. 20 LIR y artículos quinto, sexto y séptimo transitorios.
 *  - Ley 21.866 (D.O. 24/12/2026), art. 87: 25 % para el art. 14 B en 2026 y 2027, y la restitución se conserva hasta agotar cada crédito.
 * Revisado el 01/01/2027. Las circulares definitivas del SII sobre estas leyes estaban pendientes.
 */
export type RegimenTasa = '14A' | '14B' | '14D3';
export function tasaIdpc(r: RegimenTasa, anio: number): number {
  if (anio >= 2029) return 23;
  if (r === '14A') return anio === 2028 ? 24 : anio === 2027 ? 25.5 : 27;
  if (r === '14B') return anio === 2028 ? 24 : 25;
  return anio === 2028 ? 15 : anio >= 2024 ? 12.5 : 10;
}
/** Parte del crédito que los dueños de una empresa 14 A deben restituir, según el año en que se generó el crédito (no el del retiro). */
export const restitucionCredito = (anioCredito: number): number => (anioCredito >= 2029 ? 0 : anioCredito === 2028 ? 20 : anioCredito === 2027 ? 30 : 35);
/** 14 A: rebaja de la tasa de PPM de diciembre anterior para enero, febrero y marzo. 0 si no hay. */
export const rebajaPpmEneroMarzo = (anio: number): number => ({ 2027: 5.56, 2028: 5.88, 2029: 4.17 } as Record<number, number>)[anio] || 0;
