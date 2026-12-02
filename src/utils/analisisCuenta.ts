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

/**
 * Listado entre dos fechas (libro mayor): qué comprobantes forman el saldo inicial y cuáles son los movimientos,
 * sin contar dos veces lo que arrastra una apertura.
 * - Saldo inicial: desde la última apertura anterior o igual a "desde", hasta el día previo a "desde".
 * - Movimientos: entre "desde" y "hasta". Una apertura generada por el sistema que cae DENTRO del rango (después
 *   de "desde") se omite, porque sus partidas ya están en el saldo inicial o en los movimientos del listado; el
 *   cierre del ejercicio sí se muestra (deja las cuentas de resultado en cero).
 * - Sin "desde": todo el historial; se omiten las aperturas que tienen movimientos anteriores en el sistema.
 */
export function separarPorRango(vouchers: Voucher[], desde?: string, hasta?: string): { saldoInicial: Voucher[]; movimientos: Voucher[]; aperturasOmitidas: Voucher[] } {
  const validos = vouchers.filter(v => v.status !== 'Anulado' && v.date);
  const omitidas: Voucher[] = [];
  if (!desde) {
    const primera = validos.reduce((mn, v) => (!mn || v.date < mn ? v.date : mn), '');
    const movimientos = validos.filter(v => {
      if (hasta && v.date > hasta) return false;
      if (v.origin === ORIGEN_APERTURA && v.date > primera) { omitidas.push(v); return false; }
      return true;
    });
    return { saldoInicial: [], movimientos, aperturasOmitidas: omitidas };
  }
  const a0 = inicioDesdeApertura(validos, desde);
  const saldoInicial = validos.filter(v => (!a0 || v.date >= a0) && v.date < desde);
  const movimientos = validos.filter(v => {
    if (v.date < desde || (hasta && v.date > hasta)) return false;
    if (v.origin === ORIGEN_APERTURA && v.date > desde) { omitidas.push(v); return false; }
    return true;
  });
  return { saldoInicial, movimientos, aperturasOmitidas: omitidas };
}

/** Último día del mes 'AAAA-MM' en texto, sin zona horaria. */
export function finDeMes(periodo: string): string {
  const [a, m] = periodo.split('-').map(Number);
  const dias = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${periodo}-${String(dias).padStart(2, '0')}`;
}
