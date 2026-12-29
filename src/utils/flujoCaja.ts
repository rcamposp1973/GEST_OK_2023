/**
 * Movimiento real de caja y bancos del año, según los comprobantes.
 * - El saldo inicial viene de la apertura del año o, si no hay, de lo anterior. No es un ingreso.
 * - Un traspaso entre caja y bancos propios no es ingreso ni egreso.
 * - Una factura sin contabilizar no es dinero: no entra en lo real.
 */
import type { Voucher } from '../types';
import { comprobantesVigentes } from './analisisCuenta';
import { ORIGEN_APERTURA, ORIGEN_CIERRE } from './cierreAnio';

export function cajaReal(d: { vouchers: Voucher[]; esCaja: (cuentaId?: string, codigo?: string) => boolean; anio: number; corte: string }) {
  const ingresos: number[] = new Array(12).fill(0), egresos: number[] = new Array(12).fill(0);
  const futIngresos: number[] = new Array(12).fill(0), futEgresos: number[] = new Array(12).fill(0);
  const neto = (v: Voucher) => (v.lines || []).reduce((t, l) => (d.esCaja(l.accountId, l.accountCode) ? { d: t.d + (Number(l.debit) || 0), h: t.h + (Number(l.credit) || 0) } : t), { d: 0, h: 0 });
  // Apertura digitada al empezar con el sistema (sin el origen automático): también es saldo inicial
  const digitada = (v: Voucher) => v.origin !== ORIGEN_APERTURA && v.date === `${d.anio}-01-01` && /apertura|saldos? inicial/i.test(v.gloss || '');
  const aperturas = d.vouchers.filter(v => v.origin === ORIGEN_APERTURA && v.status !== 'Anulado' && (v.date || '').startsWith(String(d.anio)));
  const previos = aperturas.length ? aperturas : comprobantesVigentes(d.vouchers, `${d.anio - 1}-12-31`);
  const base = [...previos, ...d.vouchers.filter(v => v.status !== 'Anulado' && digitada(v))];
  const saldoInicial = Math.round(base.reduce((t, v) => { const n = neto(v); return t + n.d - n.h; }, 0));
  for (const v of d.vouchers) {
    if (v.status === 'Anulado' || v.origin === ORIGEN_APERTURA || v.origin === ORIGEN_CIERRE || digitada(v) || !(v.date || '').startsWith(String(d.anio))) continue;
    const mes = Number(v.date.slice(5, 7)) - 1;
    if (!(mes >= 0 && mes <= 11)) continue;
    const n = neto(v);
    const soloCaja = n.d > 0 && n.h > 0 && (v.lines || []).every(l => (!Number(l.debit) && !Number(l.credit)) || d.esCaja(l.accountId, l.accountCode));
    if (soloCaja) continue;
    if (v.date <= d.corte) { ingresos[mes] += n.d; egresos[mes] += n.h; } else { futIngresos[mes] += n.d; futEgresos[mes] += n.h; }
  }
  const suma = (x: number[]) => x.reduce((a, b) => a + b, 0);
  return { saldoInicial, ingresos, egresos, futIngresos, futEgresos, saldoAlCorte: Math.round(saldoInicial + suma(ingresos) - suma(egresos)) };
}
