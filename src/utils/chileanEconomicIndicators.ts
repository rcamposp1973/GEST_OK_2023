// Servicio Oficial de Indicadores Económicos Chilenos
// Fuentes Oficiales:
// 1. SII (Servicio de Impuestos Internos): UF (Serie Oficial Publicada y Mensual), UTM (Mensual), IPC (Mensual)
// 2. Banco Central de Chile: Dólar Observado (USD/CLP), Euro (EUR/CLP), Yen Japonés (JPY/CLP)
// En días no hábiles (fines de semana y festivos) donde no hay sesión bursátil, las monedas extranjeras
// adoptan el valor oficial del último día hábil bancario anterior.
// La UF se calcula y publica mensualmente (del 10 al 9 del mes siguiente), permitiendo conocer días futuros.

import { collection, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { IPC_MENSUAL_SII, ipcDesdeUtm, ipcPuntosOficial } from './ipcOficial';

export interface DailyIndicator {
  date: string; // YYYY-MM-DD
  uf: number; // Unidad de Fomento (Diario - SII / Banco Central)
  dolar: number; // Dólar Observado USD/CLP (Banco Central con arrastre de día hábil)
  utm: number; // UTM Unidad Tributaria Mensual (SII)
  euro: number; // Euro EUR/CLP (Banco Central con arrastre de día hábil)
  yen: number; // Yen JPY/CLP (Banco Central)
  ipc?: number; // Variación mensual IPC (%) (INE / SII)
  ipcAcomulado?: number; // IPC Acumulado (%)
}

// Estructura de caché en memoria de datos oficiales
const dynamicCache: {
  [year: number]: {
    uf: { [date: string]: number };
    dolar: { [date: string]: number };
    euro: { [date: string]: number };
    utm: { [period: string]: number };
  };
} = {};
// IPC mensual oficial publicado (INE) por período YYYY-MM
const ipcCache: { [period: string]: number } = {};

// 1. TABLA OFICIAL CERTIFICADA DE UTM MENSUAL (SII)
export const OFFICIAL_MONTHLY_UTM: { [period: string]: number } = {
  // 2020
  '2020-01': 49673, '2020-02': 49723, '2020-03': 50021, '2020-04': 50221,
  '2020-05': 50372, '2020-06': 50372, '2020-07': 50322, '2020-08': 50272,
  '2020-09': 50322, '2020-10': 50372, '2020-11': 50674, '2020-12': 51029,
  // 2021
  '2021-01': 50978, '2021-02': 51131, '2021-03': 51489, '2021-04': 51592,
  '2021-05': 51798, '2021-06': 52005, '2021-07': 52161, '2021-08': 52213,
  '2021-09': 52631, '2021-10': 52842, '2021-11': 53476, '2021-12': 54171,
  // 2022
  '2022-01': 54442, '2022-02': 54878, '2022-03': 55537, '2022-04': 55704,
  '2022-05': 56762, '2022-06': 57557, '2022-07': 58248, '2022-08': 58772,
  '2022-09': 59595, '2022-10': 60310, '2022-11': 60853, '2022-12': 61157,
  // 2023
  '2023-01': 61769, '2023-02': 61954, '2023-03': 62450, '2023-04': 62388,
  '2023-05': 63074, '2023-06': 63263, '2023-07': 63326, '2023-08': 63199,
  '2023-09': 63452, '2023-10': 63515, '2023-11': 63960, '2023-12': 64216,
  // 2024 (Oficial SII)
  '2024-01': 64666, '2024-02': 64343, '2024-03': 64793, '2024-04': 65182,
  '2024-05': 65443, '2024-06': 65770, '2024-07': 65967, '2024-08': 65901,
  '2024-09': 66362, '2024-10': 66561, '2024-11': 66628, '2024-12': 67294,
  // 2025 (Oficial SII)
  '2025-01': 67429, '2025-02': 67294, '2025-03': 68034, '2025-04': 68306,
  '2025-05': 68648, '2025-06': 68785, '2025-07': 68923, '2025-08': 68647,
  '2025-09': 69265, '2025-10': 69265, '2025-11': 69542, '2025-12': 69542,
  // 2026 (Oficial SII)
  '2026-01': 69751, '2026-02': 69611, '2026-03': 69889, '2026-04': 69889,
  '2026-05': 70588, '2026-06': 71506, '2026-07': 71649, '2026-08': 71649,
  '2026-09': 71721, '2026-10': 72151, '2026-11': 72440, '2026-12': 72802,
  // 2027 (Oficial SII; los meses siguientes se cargan solos al publicarse)
  '2027-01': 73239,
};

// 2. TABLA OFICIAL CERTIFICADA DE UF (INICIO DE MES - SII / BANCO CENTRAL)
// UF del ÚLTIMO día de cada mes, tal como la publica Previred en sus Indicadores Previsionales
// (base para topes imponibles: 90 UF x UF del último día del mes). Fuente: PDFs Previred ene-oct 2026.
export const OFFICIAL_UF_MONTH_END_PREVIRED: { [period: string]: number } = {
  '2025-12': 39727.96, '2026-01': 39706.07, '2026-02': 39790.63, '2026-03': 39841.72,
  '2026-04': 40120.20, '2026-05': 40610.69, '2026-06': 40820.31, '2026-07': 40844.79,
  '2026-08': 40873.77, '2026-09': 41057.20, '2026-10': 41247.63,
  '2026-11': 41439.89,
};

/**
 * Valores oficiales de días que quedaron mal guardados en la base. El 30/11/2026 tenía los valores del 17/12/2026.
 * Fuente: Banco Central / SII.
 */
const VALORES_OFICIALES_DIA: { [date: string]: { uf?: number; dolar?: number; euro?: number } } = {
  '2026-11-30': { uf: 41439.89, dolar: 1033.62, euro: 1130.63 },
};
const esFinDeMes = (f: string) => new Date(Date.parse(f + 'T00:00:00Z') + 86400000).getUTCDate() === 1;

/** Valor oficial fijo de un día ya cerrado (manda sobre lo guardado), o undefined si no hay. */
export function valorOficialFijo(serie: 'uf' | 'dolar' | 'euro', fecha: string): number | undefined {
  return VALORES_OFICIALES_DIA[fecha]?.[serie]
    ?? (serie === 'uf' && esFinDeMes(fecha) ? OFFICIAL_UF_MONTH_END_PREVIRED[fecha.slice(0, 7)] : undefined);
}





/**
 * Obtiene el valor oficial de la UTM para un período 'YYYY-MM' (Fuente: SII)
 */
export function getOfficialUTM(period: string): number {
  // Lo publicado por el SII (tabla) manda; los meses nuevos entran con la sincronización diaria
  return OFFICIAL_MONTHLY_UTM[period] || 0; // Sin dato oficial: NO se inventa. 0 = "no disponible".
}

/**
 * Obtiene la variación oficial de IPC para un período 'YYYY-MM' (Fuente: INE / SII)
 */
export function getOfficialIPC(period: string): { monthly: number; accumulated: number } {
  const mensual = ipcMensualOficial(period);
  if (mensual === undefined) return { monthly: 0, accumulated: 0 }; // sin dato oficial
  const [y, m] = period.split('-').map(Number);
  const base = ipcPuntosOficial(`${y - 1}-12`), actual = ipcPuntosOficial(period);
  if (base && actual) return { monthly: mensual, accumulated: Math.round((actual / base - 1) * 1000) / 10 };
  let factor = 1;
  for (let i = 1; i <= m; i++) {
    const v = ipcMensualOficial(`${y}-${String(i).padStart(2, '0')}`);
    if (v !== undefined) factor *= 1 + v / 100;
  }
  return { monthly: mensual, accumulated: parseFloat(((factor - 1) * 100).toFixed(2)) };
}

/** IPC mensual oficial (%) de un período 'AAAA-MM', o undefined si aún no está publicado/sincronizado. */
export function ipcMensualOficial(period: string): number | undefined {
  // 1) tabla del SII; 2) lo que implica la UTM oficial; 3) lo sincronizado
  return IPC_MENSUAL_SII[period] ?? ipcDesdeUtm(period, getOfficialUTM) ?? ipcCache[period];
}

/**
 * Obtiene la tasa oficial legal de retención de Boletas de Honorarios según Ley N° 21.133
 * 2020: 10.75%, 2021: 11.5%, 2022: 12.25%, 2023: 13.0%, 2024: 13.75%, 2025: 14.5%, 2026: 15.25%, 2027: 16.0%, 2028+: 17.0%
 */
export function getOfficialHonorariosRate(period: string): number {
  const [yearStr] = (period || '').split('-');
  const year = parseInt(yearStr, 10) || 2026;
  if (year <= 2019) return 10.0;
  if (year === 2020) return 10.75;
  if (year === 2021) return 11.5;
  if (year === 2022) return 12.25;
  if (year === 2023) return 13.0;
  if (year === 2024) return 13.75;
  if (year === 2025) return 14.5;
  if (year === 2026) return 15.25;
  if (year === 2027) return 16.0;
  return 17.0;
}

/** Busca el valor exacto; para monedas sin cotización en fin de semana/feriado, usa el último día hábil previo (máx. 10 días). */
function buscarConArrastre(serie: 'uf' | 'dolar' | 'euro', dateStr: string, arrastrar: boolean): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return 0;
  const limite = arrastrar ? 10 : 0;
  for (let i = 0; i <= limite; i++) {
    const dt = new Date(Date.UTC(y, m - 1, d - i));
    const k = dt.toISOString().slice(0, 10);
    const v = valorOficialFijo(serie, k) ?? dynamicCache[dt.getUTCFullYear()]?.[serie]?.[k];
    if (v) return v;
  }
  return 0;
}

/** UF oficial de la fecha (SII / Banco Central). 0 si aún no está publicada. NO se proyecta ni se inventa. */
export function getOfficialUF(dateStr: string): number {
  return buscarConArrastre('uf', dateStr, false);
}

/** Dólar observado oficial (Banco Central). 0 si no hay dato. El segundo parámetro se ignora (ya no se usan valores de respaldo inventados). */
export function getOfficialDolar(dateStr: string, _ignorado?: number): number {
  return buscarConArrastre('dolar', dateStr, true);
}

/** Euro oficial (Banco Central). 0 si no hay dato. */
export function getOfficialEuro(dateStr: string, _ignorado?: number): number {
  return buscarConArrastre('euro', dateStr, true);
}

/**
 * Serie diaria construida SOLO con datos oficiales publicados. Los días sin dato oficial
 * (p. ej. UF aún no publicada) no se incluyen y no se rellenan con valores inventados.
 */
export function generateOfficialChileanIndicators(startDateStr = '2020-01-01', endDate?: Date): DailyIndicator[] {
  const startYear = parseInt(startDateStr.slice(0, 4), 10);
  const endYear = endDate ? endDate.getFullYear() : startYear;
  const result: DailyIndicator[] = [];
  for (let y = startYear; y <= endYear; y++) {
    const fechas = Object.keys(dynamicCache[y]?.uf || {}).sort();
    for (const dateStr of fechas) {
      if (dateStr < startDateStr) continue;
      if (endDate && dateStr > endDate.toISOString().slice(0, 10)) continue;
      const periodStr = dateStr.slice(0, 7);
      const ipcData = ipcMensualOficial(periodStr) !== undefined ? getOfficialIPC(periodStr) : undefined;
      result.push({
        date: dateStr,
        uf: getOfficialUF(dateStr),
        dolar: getOfficialDolar(dateStr),
        utm: getOfficialUTM(periodStr),
        euro: getOfficialEuro(dateStr),
        yen: 0, // la fuente oficial usada no publica yen: se muestra como no disponible
        ipc: ipcData?.monthly,
        ipcAcomulado: ipcData?.accumulated,
      });
    }
  }
  return result;
}

export interface EstadoIndicadores {
  ok: boolean;
  ultimaFecha?: string; // última fecha con UF publicada
  error?: string;
}
let estadoIndicadores: EstadoIndicadores = { ok: false };
export function getEstadoIndicadores(): EstadoIndicadores { return estadoIndicadores; }

/**
 * Pide al servidor que copie los indicadores desde la fuente oficial (si corresponde) y luego
 * lee la ÚNICA fuente central (Firestore `globalExchangeRates`) para todas las pantallas.
 */
export async function syncOnlineChileanIndicators(targetYear?: number): Promise<DailyIndicator[]> {
  try {
    await fetch('/api/indicators/sync').catch(() => null);
  } catch { /* el servidor puede estar sin conexión; se lee lo ya publicado */ }
  try {
    const snap = await getDocs(collection(db, 'globalExchangeRates'));
    snap.docs.forEach(docu => {
      const r: any = docu.data();
      const date: string = r.date || docu.id;
      const y = parseInt(date.slice(0, 4), 10);
      if (!y) return;
      if (!dynamicCache[y]) dynamicCache[y] = { uf: {}, dolar: {}, euro: {}, utm: {} };
      if (Number(r.uf) > 0) dynamicCache[y].uf[date] = Number(r.uf);
      if (Number(r.dolar) > 0) dynamicCache[y].dolar[date] = Number(r.dolar);
      if (Number(r.euro) > 0) dynamicCache[y].euro[date] = Number(r.euro);
      // El IPC es mensual y se publica con fecha del día 1: un 0 escrito en otro día no es un dato
      if (typeof r.ipc === 'number' && (date.endsWith('-01') || (r.ipc !== 0 && ipcCache[date.slice(0, 7)] === undefined))) ipcCache[date.slice(0, 7)] = r.ipc;
      if (Number(r.utm) > 0) {
        const per = date.slice(0, 7);
        dynamicCache[y].utm[per] = Number(r.utm);
        if (!OFFICIAL_MONTHLY_UTM[per]) OFFICIAL_MONTHLY_UTM[per] = Number(r.utm);
      }
    });
    const todos = Object.keys(dynamicCache).flatMap(y => Object.keys(dynamicCache[Number(y)].uf || {})).sort();
    estadoIndicadores = { ok: todos.length > 0, ultimaFecha: todos[todos.length - 1] };
  } catch (e: any) {
    estadoIndicadores = { ok: false, error: e?.message || 'No se pudo leer los indicadores' };
  }
  const baseYear = targetYear || new Date().getFullYear();
  return generateOfficialChileanIndicators(`${baseYear - 1}-01-01`, new Date(baseYear + 1, 11, 31)).filter(i => !targetYear || i.date.startsWith(`${targetYear}-`));
}

/**
 * Ingreso Mínimo Mensual (trabajadores de 18 a 65 años), mes a mes, según la ley o decreto vigente:
 * 2020: $301.000 / $320.500 (mar) / $326.500 (sep) · 2021: $337.000 (may) · 2022: $350.000 / $380.000 (may) / $400.000 (ago)
 * 2023: $410.000 / $440.000 (may) / $460.000 (sep) · 2024: $470.000 (ene, anticipado) / $500.000 (jul)
 * 2025: $510.000 / $529.000 (may) · 2026: $539.000 (Ley 21.751) / $553.553 desde mayo (Ley 21.830).
 * Un mes que no está aquí vale 0 hasta que Previred lo publique (el cálculo de remuneraciones usa lo publicado por Previred).
 */
export const OFFICIAL_MONTHLY_IMM: { [period: string]: number } = {
  '2020-01': 301000, '2020-02': 301000, '2020-03': 320500, '2020-04': 320500, '2020-05': 320500, '2020-06': 320500,
  '2020-07': 320500, '2020-08': 320500, '2020-09': 326500, '2020-10': 326500, '2020-11': 326500, '2020-12': 326500,
  '2021-01': 326500, '2021-02': 326500, '2021-03': 326500, '2021-04': 326500, '2021-05': 337000, '2021-06': 337000,
  '2021-07': 337000, '2021-08': 337000, '2021-09': 337000, '2021-10': 337000, '2021-11': 337000, '2021-12': 337000,
  '2022-01': 350000, '2022-02': 350000, '2022-03': 350000, '2022-04': 350000, '2022-05': 380000, '2022-06': 380000,
  '2022-07': 380000, '2022-08': 400000, '2022-09': 400000, '2022-10': 400000, '2022-11': 400000, '2022-12': 400000,
  '2023-01': 410000, '2023-02': 410000, '2023-03': 410000, '2023-04': 410000, '2023-05': 440000, '2023-06': 440000,
  '2023-07': 440000, '2023-08': 440000, '2023-09': 460000, '2023-10': 460000, '2023-11': 460000, '2023-12': 460000,
  '2024-01': 470000, '2024-02': 470000, '2024-03': 470000, '2024-04': 470000, '2024-05': 470000, '2024-06': 470000,
  '2024-07': 500000, '2024-08': 500000, '2024-09': 500000, '2024-10': 500000, '2024-11': 500000, '2024-12': 500000,
  '2025-01': 510000, '2025-02': 510000, '2025-03': 510000, '2025-04': 510000, '2025-05': 529000, '2025-06': 529000,
  '2025-07': 529000, '2025-08': 529000, '2025-09': 529000, '2025-10': 529000, '2025-11': 529000, '2025-12': 529000,
  '2026-01': 539000, '2026-02': 539000, '2026-03': 539000, '2026-04': 539000, '2026-05': 553553, '2026-06': 553553,
  '2026-07': 553553, '2026-08': 553553, '2026-09': 553553, '2026-10': 553553, '2026-11': 553553, '2026-12': 553553,
};

/**
 * Obtiene el valor oficial del Ingreso Mínimo Mensual para un período 'YYYY-MM'
 */
export function getOfficialIMM(period: string): number {
  return OFFICIAL_MONTHLY_IMM[period] || 0; // sin dato publicado: 0 (no se inventa)
}
