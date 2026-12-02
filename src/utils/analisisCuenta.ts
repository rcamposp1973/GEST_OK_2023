/**
 * Análisis de cuentas: qué partidas componen el saldo de una cuenta a una fecha.
 *
 * Reglas:
 * - Se parte desde la última apertura de ejercicio vigente a la fecha de corte: la apertura ya trae las partidas
 *   abiertas del año anterior, así que los movimientos previos no se vuelven a sumar (si no, el saldo se duplica).
 * - Un pareo cuenta como compensado a la fecha si su movimiento más nuevo es anterior o igual al corte.
 * - Un pareo que incluye movimientos anteriores a la apertura no se aplica: esa partida ya viene en la apertura
 *   y debe parearse contra la línea de apertura. Se informa para rehacerlo.
 * - Un pareo parcial deja abierta la diferencia de cada partida.
 * Suma de partidas abiertas = saldo del mayor a la fecha, siempre que los pareos estén cuadrados.
 */
import type { AccountMatch, MatchedLineRef, Voucher } from '../types';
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

export const fechaDePareo = (m: AccountMatch): string =>
  m.matchedLines.reduce((mx, l) => ((l.voucherDate || '') > mx ? (l.voucherDate || '') : mx), '');

export interface LineaAnalisis {
  key: string;
  voucherId: string;
  voucherNumber: number;
  voucherDate: string;
  voucherPeriod: string;
  voucherType: Voucher['type'];
  lineIndex: number;
  accountId: string;
  accountCode: string;
  accountName: string;
  gloss: string;
  documentRef?: string;
  auxiliaryRut?: string;
  auxiliaryName?: string;
  origDebit: number;
  origCredit: number;
  debit: number;
  credit: number;
  matchId: string | null;
  matchGroup: AccountMatch | null;
  parcial?: boolean;
  esApertura?: boolean;
}

export interface ComposicionCuenta {
  lineas: LineaAnalisis[];
  /** Fecha de la apertura desde la que se cuenta ('' = desde el primer movimiento). */
  inicio: string;
  /** Pareos ignorados porque incluyen movimientos anteriores a la apertura. */
  pareosAntesDeApertura: AccountMatch[];
  saldo: number;
  abierto: number;
  compensado: number;
  /** Saldo − partidas abiertas: distinto de cero solo si hay pareos descuadrados. */
  diferencia: number;
}

export function componerCuenta(d: {
  vouchers: Voucher[];
  matches: AccountMatch[];
  accountId: string;
  accountCode?: string;
  accountName?: string;
  corte?: string;
}): ComposicionCuenta {
  const inicio = inicioDesdeApertura(d.vouchers, d.corte);
  const vigentes = comprobantesVigentes(d.vouchers, d.corte);
  const fechaComp = new Map(d.vouchers.map(v => [v.id, v.date || ''] as const));

  const cubre = new Map<string, { match: AccountMatch; ref: MatchedLineRef }[]>();
  const pareosAntesDeApertura: AccountMatch[] = [];
  for (const m of d.matches) {
    if (m.status === 'DESCALZADO') continue;
    if (d.corte && fechaDePareo(m) > d.corte) continue; // a la fecha de corte aún estaba abierta
    if (inicio && m.matchedLines.some(l => (fechaComp.get(l.voucherId) ?? l.voucherDate ?? '') < inicio)) {
      if (m.accountId === d.accountId) pareosAntesDeApertura.push(m);
      continue;
    }
    for (const l of m.matchedLines) {
      const k = `${l.voucherId}_${l.lineIndex}`;
      const arr = cubre.get(k) || [];
      arr.push({ match: m, ref: l });
      cubre.set(k, arr);
    }
  }

  const lineas: LineaAnalisis[] = [];
  for (const v of vigentes) {
    (v.lines || []).forEach((line, index) => {
      if (line.accountId !== d.accountId && !(d.accountCode && line.accountCode === d.accountCode)) return;
      const lineKey = `${v.id}_${index}`;
      const refs = cubre.get(lineKey) || [];
      const base = {
        voucherId: v.id,
        voucherNumber: Number(v.voucherNumber || (v as any).number || 0),
        voucherDate: v.date,
        voucherPeriod: v.period || v.date?.slice(0, 7) || '',
        voucherType: v.type,
        lineIndex: index,
        accountId: line.accountId || d.accountId,
        accountCode: line.accountCode || d.accountCode || '',
        accountName: line.accountName || d.accountName || '',
        gloss: line.gloss || v.gloss || '',
        documentRef: line.documentRef,
        auxiliaryRut: line.auxiliaryRut,
        auxiliaryName: line.auxiliaryName,
        origDebit: line.debit || 0,
        origCredit: line.credit || 0,
        esApertura: v.origin === ORIGEN_APERTURA,
      };
      const pareadoD = refs.reduce((a, r) => a + (r.ref.debit || 0), 0);
      const pareadoC = refs.reduce((a, r) => a + (r.ref.credit || 0), 0);
      const restoD = Math.max(0, (line.debit || 0) - pareadoD);
      const restoC = Math.max(0, (line.credit || 0) - pareadoC);
      const quedaAbierto = restoD > 0.5 || restoC > 0.5;
      if (refs.length === 0) {
        lineas.push({ ...base, key: lineKey, debit: line.debit || 0, credit: line.credit || 0, matchId: null, matchGroup: null });
        return;
      }
      // Pareada completa por un solo pareo: misma clave. Pareada en partes: un fragmento por pareo y lo abierto aparte.
      const fragmentada = quedaAbierto || refs.length > 1;
      refs.forEach(r => lineas.push({
        ...base,
        key: fragmentada ? `${lineKey}#${r.match.id}` : lineKey,
        debit: r.ref.debit || 0, credit: r.ref.credit || 0,
        matchId: r.match.id, matchGroup: r.match, parcial: fragmentada,
      }));
      if (quedaAbierto) lineas.push({ ...base, key: lineKey, debit: restoD, credit: restoC, matchId: null, matchGroup: null, parcial: true });
    });
  }

  lineas.sort((a, b) => (a.voucherDate || '').localeCompare(b.voucherDate || '') || a.voucherNumber - b.voucherNumber);
  let saldo = 0, abierto = 0, compensadoD = 0;
  for (const l of lineas) {
    saldo += l.debit - l.credit;
    if (l.matchId) compensadoD += l.debit; else abierto += l.debit - l.credit;
  }
  saldo = Math.round(saldo);
  abierto = Math.round(abierto);
  return { lineas, inicio, pareosAntesDeApertura, saldo, abierto, compensado: Math.round(compensadoD), diferencia: saldo - abierto };
}
