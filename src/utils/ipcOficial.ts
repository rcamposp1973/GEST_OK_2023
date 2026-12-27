/**
 * IPC oficial (INE), tal como lo publica el SII en su página UTM-UTA-IPC (consultada el 26/12/2026).
 * Estos meses están cerrados: nada guardado después puede cambiarlos.
 * PUNTOS: índice base 2023 = 100. La corrección monetaria se calcula con los puntos, igual que el SII; multiplicar
 * las variaciones mensuales ya redondeadas arrastra error (2026: daría 5,0% en vez del 4,8% oficial).
 */
export const IPC_MENSUAL_SII: Record<string, number> = {};
export const IPC_PUNTOS_SII: Record<string, number> = {};
const cargar = (anio: number, puntos: number[], variacion: number[]) => {
  const p = (i: number) => `${anio}-${String(i + 1).padStart(2, '0')}`;
  puntos.forEach((x, i) => { IPC_PUNTOS_SII[p(i)] = x; });
  variacion.forEach((x, i) => { IPC_MENSUAL_SII[p(i)] = x; });
};
cargar(2024, [101.72, 102.32, 102.70, 103.24, 103.52, 103.42, 104.19, 104.45, 104.54, 105.56, 105.83, 105.62],
  [0.7, 0.6, 0.4, 0.5, 0.3, -0.1, 0.7, 0.3, 0.1, 1.0, 0.2, -0.2]);
cargar(2025, [106.74, 107.16, 107.70, 107.91, 108.12, 107.68, 108.62, 108.66, 109.14, 109.19, 109.47, 109.26],
  [1.1, 0.4, 0.5, 0.2, 0.2, -0.4, 0.9, 0.0, 0.4, 0.0, 0.3, -0.2]);
cargar(2026, [109.71, 109.70, 110.75, 112.18, 112.37, 112.35, 112.45, 113.15, 113.59, 114.13, 114.77],
  [0.4, 0.0, 1.0, 1.3, 0.2, 0.0, 0.1, 0.6, 0.4, 0.5, 0.6]);

export const ipcPuntosOficial = (periodo: string): number | undefined => IPC_PUNTOS_SII[periodo];

const mas = (periodo: string, n: number) => {
  const [y, m] = periodo.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};

/**
 * IPC de un mes a partir de la UTM oficial: la UTM de m+2 es la de m+1 reajustada por el IPC de m.
 * Sirve para comprobar (o completar) un mes con el dato del SII. undefined si falta alguna UTM.
 */
export function ipcDesdeUtm(periodo: string, utm: (p: string) => number): number | undefined {
  const a = utm(mas(periodo, 1)), b = utm(mas(periodo, 2));
  if (!(a > 0) || !(b > 0)) return undefined;
  return Math.round((b / a - 1) * 1000) / 10 + 0; // +0 evita −0
}

/**
 * Factor del SII entre el cierre del mes anterior a `mes` y el 30 de noviembre de `anio`:
 * puntos de noviembre / puntos del mes anterior, a 3 decimales y sin reajustes negativos.
 * mes 1..12, o 0 para el capital/activo inicial (desde noviembre del año anterior). undefined si faltan puntos.
 * mesCierre: mes del balance (12 = anual). El IPC llega hasta el mes anterior al balance.
 */
export function factorPorPuntos(anio: number, mes: number, puntos: (p: string) => number | undefined, mesCierre = 12): number | undefined {
  if (mes >= mesCierre) return 1;
  const desde = puntos(mes === 0 ? `${anio - 1}-11` : mas(`${anio}-${String(mes).padStart(2, '0')}`, -1));
  const hasta = puntos(mas(`${anio}-${String(mesCierre).padStart(2, '0')}`, -1));
  if (!desde || !hasta) return undefined;
  return Math.max(1, Math.round((hasta / desde) * 1000) / 1000);
}
