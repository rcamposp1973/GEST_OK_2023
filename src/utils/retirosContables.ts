/** Retiros, dividendos y remesas desde las cuentas que indica el contador (para la DJ 1948). */
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { Voucher } from '../types';
import { normalizarRut, SALDOS_VACIOS, type Retiro, type Saldos1948 } from '../ddjj';
import { calcularRegistros, type SaldosRegistros } from './gestRta/registros';
import { tasaIdpcSugerida } from './rentaAnual';

export interface MovimientoRetiro extends Retiro { clave: string; cuenta: string; cuentaId: string; comprobante: number; glosa: string; rutEnLinea: string }
/** Los cargos son retiros. Los abonos no se restan solos: se entregan aparte para que el contador los revise. */
export function movimientosDeRetiros(vouchers: Voucher[], cuentas: string[], anio: number, rutPorMovimiento: Record<string, string> = {}): { retiros: MovimientoRetiro[]; abonos: MovimientoRetiro[] } {
  const retiros: MovimientoRetiro[] = [], abonos: MovimientoRetiro[] = [];
  const set = new Set(cuentas);
  vouchers.forEach(v => {
    if (v.status === 'Anulado' || v.origin === 'CIERRE_ANIO' || v.origin === 'APERTURA_ANIO' || !(v.date || '').startsWith(`${anio}-`)) return;
    (v.lines || []).forEach((l, i) => {
      if (!set.has(l.accountId)) return;
      const neto = Math.round((Number(l.debit) || 0) - (Number(l.credit) || 0));
      if (!neto) return;
      const clave = `${v.id}|${i}`, rutEnLinea = normalizarRut(l.auxiliaryRut || '');
      (neto > 0 ? retiros : abonos).push({ clave, fecha: v.date.slice(0, 10), rut: rutEnLinea || rutPorMovimiento[clave] || '', rutEnLinea, nombre: l.auxiliaryName || '', monto: Math.abs(neto), origen: `comprobante ${v.voucherNumber}`, comprobante: v.voucherNumber, cuentaId: l.accountId, cuenta: `${l.accountCode} ${l.accountName}`, glosa: l.gloss || v.gloss || '' });
    });
  });
  const orden = (a: MovimientoRetiro, b: MovimientoRetiro) => a.fecha.localeCompare(b.fecha) || a.comprobante - b.comprobante;
  return { retiros: retiros.sort(orden), abonos: abonos.sort(orden) };
}

/** Propone los saldos desde Gest_Rta: saldos iniciales reajustados más los movimientos del año. null si no hay datos guardados. */
export async function saldosDesdeGestRta(studyId: string, companyId: string, regimen: '14A' | '14D3', anio: number): Promise<{ saldos: Saldos1948; origen: string; retirosEnRegistros: number } | null> {
  const leer = async (id: string) => (await getDoc(doc(db, 'studies', studyId, 'companies', companyId, 'gestRta', id))).data() as any;
  const [actual, previo, apertura] = await Promise.all([leer(`AT${anio + 1}`), leer(`AT${anio}`), leer('saldosApertura')]);
  const ap = apertura?.anioInicio === anio ? apertura : null;
  const ini = (previo?.resumen?.registrosFinales || ap) as SaldosRegistros | null;
  const mov = actual?.resumen?.registrosMov;
  if (!ini || !mov || actual?.regimen !== (regimen === '14A' ? '14_A' : '14_D3')) return null;
  const tasaIdpc = tasaIdpcSugerida(regimen === '14A' ? '14_A_SEMI_INTEGRADO' : '14_D3_PROPYME_GENERAL', anio);
  const n = (x: unknown) => Number(x) || 0;
  const r = calcularRegistros(regimen === '14A' ? '14_A' : '14_D3', { rai: n(ini.rai), ddan: n(ini.ddan), rex: n(ini.rex), sacConDevolucion: n(ini.sacConDevolucion), sacSinDevolucion: n(ini.sacSinDevolucion), capitalAportado: n(ini.capitalAportado) }, mov, { cptFinal: n(actual.resumen.cptFinal), idpcDelAnio: n(actual.resumen.idpc), tasaIdpc });
  return {
    origen: previo?.resumen?.registrosFinales ? `Gest_Rta AT ${anio}` : 'saldos de apertura de Gest_Rta', retirosEnRegistros: Math.round(n(mov.retiros)),
    saldos: { ...SALDOS_VACIOS, rai: r.raiDeterminado, ddan: regimen === '14A' ? Math.max(0, r.iniciales.ddan + Math.round(n(mov.ddanDelAnio))) : 0, C16: Math.max(0, r.iniciales.rex + Math.round(n(mov.rexDelAnio))), sacSin: Math.max(0, r.iniciales.sacSinDevolucion), sacCon: Math.max(0, r.iniciales.sacConDevolucion), tasaIdpc },
  };
}

/** DJ 1947: propone base imponible, PPM y propietarios guardados en Gest_Rta (14 D N° 8). null si no hay. */
export async function totales1947DesdeGestRta(studyId: string, companyId: string, anio: number): Promise<{ base: number; ppm: number; propietarios: { rut: string; nombre: string; porcentaje: number }[] } | null> {
  const a = (await getDoc(doc(db, 'studies', studyId, 'companies', companyId, 'gestRta', `AT${anio + 1}`))).data() as any;
  if (!a?.resumen || a.regimen !== '14_D8') return null;
  return { base: Math.max(0, Math.round(Number(a.resumen.baseImponible) || 0)), ppm: Math.max(0, Math.round(Number(a.resumen.ppm) || 0)), propietarios: (a.hoja?.propietarios || []).map((p: any) => ({ rut: p.rut || '', nombre: p.nombre || '', porcentaje: Number(p.porcentaje) || 0 })) };
}
