/** Datos contables y de renta para las DJ 1847 y 1926. */
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { ChartOfAccount, Voucher } from '../types';
import type { Ajuste1926, Cuenta1847, Datos1926 } from '../ddjj';
import { getNaturaleza } from './ifrsClassification';

/** Mismo criterio que el Balance de 8 Columnas a diciembre: comprobantes del año, cuadrados, sin anulados ni el asiento de cierre. */
export function cuentasDelBalance(vouchers: Voucher[], accounts: ChartOfAccount[], anio: number): { cuentas: Cuenta1847[]; descuadrados: number[]; sinPlan: string[] } {
  const porId = new Map(accounts.map(a => [a.id, a])), porCodigo = new Map(accounts.map(a => [a.code, a]));
  const m = new Map<string, Cuenta1847>(), descuadrados: number[] = [], sinPlan = new Set<string>();
  vouchers.forEach(v => {
    const p = v.period || (v.date || '').slice(0, 7);
    if (v.status === 'Anulado' || v.origin === 'CIERRE_ANIO' || !p || p < `${anio}-01` || p > `${anio}-12`) return;
    const lineas = v.lines || [], d = v.totalDebit ?? lineas.reduce((s, l) => s + (Number(l.debit) || 0), 0), c = v.totalCredit ?? lineas.reduce((s, l) => s + (Number(l.credit) || 0), 0);
    if (Math.abs(d - c) > 0.01) { descuadrados.push(v.voucherNumber); return; }
    lineas.forEach(l => {
      const deb = Number(l.debit) || 0, cre = Number(l.credit) || 0;
      if (!deb && !cre) return;
      const a = porId.get(l.accountId) || porCodigo.get(l.accountCode);
      if (!a) sinPlan.add(l.accountCode || 'sin código');
      const id = a?.id || l.accountId || l.accountCode || 'sin-cuenta', codigo = a?.code || l.accountCode || '', nombre = a?.name || l.accountName || '';
      const f = m.get(id) || { id, codigo, nombre, naturaleza: getNaturaleza((a || { code: codigo, name: nombre }) as any), debitos: 0, creditos: 0 };
      f.debitos += deb; f.creditos += cre; m.set(id, f);
    });
  });
  return { cuentas: [...m.values()].map(f => ({ ...f, debitos: Math.round(f.debitos), creditos: Math.round(f.creditos) })).sort((a, b) => a.codigo.localeCompare(b.codigo)), descuadrados, sinPlan: [...sinPlan] };
}
/** Un mismo concepto conserva sus códigos de un año a otro. */
export const claveAjuste = (a: { concepto: string; tipo: string }) => `${a.tipo[0]}:${a.concepto.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]+/g, ' ').trim()}`;
/** Lo guardado en Gest_Rta para el año. `datos` es null si la hoja no se ha guardado con sus ajustes. */
export async function rentaParaDdjj(studyId: string, companyId: string, anio: number): Promise<{ datos: Datos1926 | null; cpt?: number }> {
  const g = (await getDoc(doc(db, 'studies', studyId, 'companies', companyId, 'gestRta', `AT${anio + 1}`))).data() as any;
  if (!g?.resumen || g.regimen !== '14_A') return { datos: null };
  const r = g.resumen.determinacionRli, cpt = Math.round(Number(g.resumen.cptFinal) || 0);
  if (!r) return { datos: null, cpt };
  return { cpt, datos: { resultado: Number(r.resultado) || 0, voluntario: Number(r.voluntario) || 0, rli: Number(r.rli) || 0, ajustes: (r.ajustes || []) as Ajuste1926[] } };
}
