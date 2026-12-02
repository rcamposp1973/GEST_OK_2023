/**
 * Análisis de cuentas: desde dónde se cuentan los saldos a una fecha.
 * La apertura de ejercicio ya trae las partidas abiertas del año anterior, así que los movimientos previos a la
 * última apertura vigente no se vuelven a sumar (si no, el saldo se duplica).
 */
import type { Voucher } from '../types';
import { ORIGEN_APERTURA } from './cierreAnio';

/** Fecha de la última apertura de ejercicio vigente a la fecha de corte ('' si no hay). */
export function inicioDesdeApertura(vouchers: Voucher[], corte?: string): string {
  let inicio = '';
  for (const v of vouchers) {
    if (v.origin !== ORIGEN_APERTURA || v.status === 'Anulado' || !v.date) continue;
    if (corte && v.date > corte) continue;
    if (v.date > inicio) inicio = v.date;
  }
  return inicio;
}

/** Comprobantes vigentes que cuentan para los saldos a la fecha: desde la apertura y hasta el corte. */
export function comprobantesVigentes(vouchers: Voucher[], corte?: string): Voucher[] {
  const inicio = inicioDesdeApertura(vouchers, corte);
  return vouchers.filter(v => v.status !== 'Anulado'
    && (!inicio || (v.date || '') >= inicio)
    && (!corte || (v.date || '') <= corte));
}
