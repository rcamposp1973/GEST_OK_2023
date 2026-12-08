/**
 * Base común · Servicio Previred: la ÚNICA puerta de Gest_OK a los indicadores previsionales y a los códigos de Previred.
 *
 * - Indicadores del mes (topes, comisiones AFP, SIS, asignación familiar…): colección global `previsionalIndicators/{AAAA-MM}`,
 *   la misma para todas las empresas. Si el mes no existe, el servidor la lee de Previred y la guarda (/api/previred/indicadores).
 *   Una empresa puede tener su propio ajuste (`companies/{id}/previsionalIndicators/{mes}` con forzarEmpresa) que manda sobre el global.
 * - Códigos de instituciones (AFP, salud, mutual, CCAF) y archivo 105: utils/previred105.
 * Ninguna pantalla debe leer o escribir los indicadores por otro camino.
 */
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { PayrollParameters } from '../types';
import { getPrevisionalParametersForPeriod } from '../utils/payrollCalculator';

export {
  AFP_PREVIRED, SALUD_PREVIRED, NOMBRE_AFP_POR_CODIGO, NOMBRE_SALUD_POR_CODIGO, NOMBRE_MUTUAL, NOMBRE_CCAF, generarArchivoPrevired105,
  leerArchivoPrevired105, totalesPorInstitucion, cuadraturaPrevired,
} from '../utils/previred105';
export type { FilaPrevired } from '../utils/previred105';

export type FuenteIndicadores = 'EMPRESA' | 'GLOBAL' | 'BASE';
export interface IndicadoresPrevisionales { parametros: PayrollParameters; fuente: FuenteIndicadores }

const pedidos = new Set<string>(); // un solo pedido a Previred por mes y sesión

/** Mezcla los datos guardados sobre la base legal del mes (no se pierden comisiones ni tramos que el guardado no trae). */
export function mezclarConBase(periodo: string, d: any): PayrollParameters {
  const base = getPrevisionalParametersForPeriod(periodo);
  return {
    ...base, ...(d || {}), period: periodo,
    afpCommissions: { ...base.afpCommissions, ...(d?.afpCommissions || {}) },
    tramosAsignacionFamiliar: { ...base.tramosAsignacionFamiliar, ...(d?.tramosAsignacionFamiliar || {}) },
  } as PayrollParameters;
}

/** Indicadores previsionales del mes para una empresa: ajuste de la empresa > global (Previred) > base legal del sistema. */
export async function obtenerIndicadoresPrevisionales(periodo: string, companyId?: string): Promise<IndicadoresPrevisionales> {
  let global = await getDoc(doc(db, 'previsionalIndicators', periodo)).catch(() => null);
  if ((!global || !global.exists()) && !pedidos.has(periodo)) {
    pedidos.add(periodo);
    try { await fetch('/api/previred/indicadores'); global = await getDoc(doc(db, 'previsionalIndicators', periodo)); } catch { /* sin conexión */ }
  }
  let empresa: any = null;
  if (companyId) {
    try { const e = await getDoc(doc(db, 'companies', companyId, 'previsionalIndicators', periodo)); empresa = e.exists() ? e.data() : null; } catch { /* sin permiso */ }
  }
  if (empresa?.forzarEmpresa) return { parametros: mezclarConBase(periodo, empresa), fuente: 'EMPRESA' };
  if (global && global.exists()) return { parametros: mezclarConBase(periodo, global.data()), fuente: 'GLOBAL' };
  if (empresa) return { parametros: mezclarConBase(periodo, empresa), fuente: 'EMPRESA' };
  return { parametros: getPrevisionalParametersForPeriod(periodo), fuente: 'BASE' };
}

/**
 * Corrige los indicadores del mes. Si el usuario puede, para todo el sistema (queda marcado "manual" y la lectura
 * automática de Previred no lo pisa); si no, solo para la empresa. Devuelve dónde quedó guardado.
 */
export async function guardarIndicadoresPrevisionales(periodo: string, datos: PayrollParameters, companyId: string): Promise<'GLOBAL' | 'EMPRESA'> {
  const toSave = { ...datos, period: periodo };
  try {
    await setDoc(doc(db, 'previsionalIndicators', periodo), { ...toSave, fuente: 'manual', actualizadoPor: auth.currentUser?.email || '' }, { merge: true });
    return 'GLOBAL';
  } catch {
    await setDoc(doc(db, 'companies', companyId, 'previsionalIndicators', periodo), { ...toSave, forzarEmpresa: true }, { merge: true });
    return 'EMPRESA';
  }
}

/** Ajuste puntual solo para la empresa (por ejemplo, una corrección detectada al calcular). */
export async function ajustarIndicadoresEmpresa(periodo: string, companyId: string, cambios: Record<string, any>): Promise<void> {
  await setDoc(doc(db, 'companies', companyId, 'previsionalIndicators', periodo), cambios, { merge: true });
}

/** Fecha límite de pago electrónico de cotizaciones en Previred (día 13 del mes siguiente). */
export function vencimientoPagoPrevired(periodo: string): string {
  const [y, m] = periodo.split('-').map(Number);
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return `${ny}-${String(nm).padStart(2, '0')}-13`;
}
