/**
 * Gestión: presupuesto contra real por cuenta de resultado.
 * - El presupuesto se ingresa por año (monto anual) y se reparte en 12 meses iguales, en pesos enteros
 *   (el último mes absorbe el resto), o se guarda mes a mes si se ingresó así.
 * - Real: ingresos = haber − debe; gastos = debe − haber. Sin anulados ni el comprobante de cierre.
 * - Variación favorable: más ingreso o menos gasto que lo presupuestado.
 */
import type { ChartOfAccount, Voucher } from '../types';
import { ORIGEN_CIERRE } from './cierreAnio';

export type Meses = number[]; // 12 montos

export function repartirAnual(anual: number): Meses {
  const total = Math.round(Number(anual) || 0);
  const base = Math.trunc(total / 12);
  const m = Array(12).fill(base);
  m[11] = total - base * 11;
  return m;
}

export interface FilaPresupuesto {
  accountId: string;
  code: string;
  name: string;
  tipo: 'Ingreso' | 'Gasto';
  presupuesto: number; // acumulado al mes
  real: number;        // acumulado al mes
  variacion: number;   // real − presupuesto
  variacionPct: number | null;
  favorable: boolean | null;
  presupuestoAnual: number;
}

export interface InformePresupuesto {
  filas: FilaPresupuesto[];
  ingresos: { presupuesto: number; real: number };
  gastos: { presupuesto: number; real: number };
  resultado: { presupuesto: number; real: number };
}

export function realPorCuentaYMes(vouchers: Voucher[], accounts: Pick<ChartOfAccount, 'id' | 'code' | 'type'>[], anio: number): Map<string, Meses> {
  const tipo = new Map<string, { id: string; type: string }>();
  accounts.forEach(a => { tipo.set(a.id, a); tipo.set('code:' + a.code, a); });
  const out = new Map<string, Meses>();
  for (const v of vouchers) {
    if (v.status === 'Anulado' || v.origin === ORIGEN_CIERRE || !String(v.date || '').startsWith(String(anio))) continue;
    const mes = Number(String(v.date).slice(5, 7)) - 1;
    if (mes < 0 || mes > 11) continue;
    for (const l of v.lines || []) {
      const a = tipo.get(l.accountId) || tipo.get('code:' + l.accountCode);
      if (!a || (a.type !== 'Ingreso' && a.type !== 'Gasto')) continue;
      const neto = a.type === 'Ingreso' ? (Number(l.credit) || 0) - (Number(l.debit) || 0) : (Number(l.debit) || 0) - (Number(l.credit) || 0);
      const m = out.get(a.id) || Array(12).fill(0);
      m[mes] += neto;
      out.set(a.id, m);
    }
  }
  out.forEach(m => m.forEach((x, i) => { m[i] = Math.round(x); }));
  return out;
}

export function presupuestoVsReal(d: {
  vouchers: Voucher[];
  accounts: ChartOfAccount[];
  anio: number;
  /** Mes hasta el que se acumula (1-12) */
  hastaMes: number;
  presupuesto: Record<string, Meses>;
}): InformePresupuesto {
  const real = realPorCuentaYMes(d.vouchers, d.accounts, d.anio);
  const n = Math.min(12, Math.max(1, Math.round(d.hastaMes)));
  const sum = (m: Meses | undefined) => (m || []).slice(0, n).reduce((t, x) => t + (Number(x) || 0), 0);
  const ids = new Set<string>([...Object.keys(d.presupuesto).filter(k => (d.presupuesto[k] || []).some(x => Number(x))), ...real.keys()]);
  const filas: FilaPresupuesto[] = [];
  for (const id of ids) {
    const a = d.accounts.find(x => x.id === id);
    if (!a || (a.type !== 'Ingreso' && a.type !== 'Gasto')) continue;
    const p = Math.round(sum(d.presupuesto[id]));
    const r = Math.round(sum(real.get(id)));
    if (!p && !r) continue;
    const variacion = r - p;
    filas.push({
      accountId: id, code: a.code, name: a.name, tipo: a.type,
      presupuesto: p, real: r, variacion,
      variacionPct: p ? Math.round((variacion / Math.abs(p)) * 1000) / 10 : null,
      favorable: variacion === 0 ? null : a.type === 'Ingreso' ? variacion > 0 : variacion < 0,
      presupuestoAnual: Math.round((d.presupuesto[id] || []).reduce((t, x) => t + (Number(x) || 0), 0)),
    });
  }
  filas.sort((x, y) => (x.tipo === y.tipo ? x.code.localeCompare(y.code) : x.tipo === 'Ingreso' ? -1 : 1));
  const tot = (t: 'Ingreso' | 'Gasto') => filas.filter(f => f.tipo === t).reduce((a, f) => ({ presupuesto: a.presupuesto + f.presupuesto, real: a.real + f.real }), { presupuesto: 0, real: 0 });
  const ingresos = tot('Ingreso'), gastos = tot('Gasto');
  return { filas, ingresos, gastos, resultado: { presupuesto: ingresos.presupuesto - gastos.presupuesto, real: ingresos.real - gastos.real } };
}
