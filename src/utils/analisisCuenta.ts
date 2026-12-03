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
import type { AccountMatch, MatchedLineRef, Voucher, VoucherLine } from '../types';
import { ORIGEN_APERTURA } from './cierreAnio';
import { normRut, numeroDoc } from './compensacionGlobal';

/**
 * Documento de una línea: RUT + número (una nota de crédito o de débito con el mismo folio es otro documento).
 * '' si la línea no trae RUT o número.
 */
export function claveDocumentoLinea(l: Pick<VoucherLine, 'auxiliaryRut' | 'documentRef' | 'documentType'>): string {
  const rut = normRut(l.auxiliaryRut);
  const num = numeroDoc(l.documentRef);
  if (!rut || !num) return '';
  const tipo = String(l.documentType || ''), ref = String(l.documentRef || '');
  // El tipo puede venir en el campo tipo o al inicio de la referencia: "61 #17", "61 N° 17", "NC 17", "Nota de crédito 17"
  if (/^(61|NC|N\.C)/i.test(tipo) || /^\s*61\s*(#|N[°º]|-)?\s*\d/i.test(ref) || /^\s*N\.?\s?C\b|nota de cr[eé]dito/i.test(ref)) return `${rut}|${num}|NC`;
  if (/^(56|ND|N\.D)/i.test(tipo) || /^\s*56\s*(#|N[°º]|-)?\s*\d/i.test(ref) || /^\s*N\.?\s?D\b|nota de d[eé]bito/i.test(ref)) return `${rut}|${num}|ND`;
  return `${rut}|${num}`;
}

/** Prefijo de los calces automáticos por documento (no se guardan: se recalculan siempre). */
export const PREFIJO_AUTO = 'auto:';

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
  /** Calces automáticos por documento (mismo RUT y número) */
  automaticos: AccountMatch[];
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
  const vivos = new Set(d.vouchers.filter(v => v.status !== 'Anulado').map(v => v.id));
  for (const m of d.matches) {
    if (m.status === 'DESCALZADO') continue;
    // Pareo que usa un comprobante eliminado o anulado (p. ej. una factura descontabilizada): ya no vale
    if (m.matchedLines.some(l => !vivos.has(l.voucherId))) continue;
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

  // Calce automático por documento: en la misma cuenta, lo cargado y lo abonado con el mismo RUT y número de
  // documento se compensa solo (p. ej. la factura y su pago). Primero los pareos manuales; luego, por fecha.
  const autos: AccountMatch[] = [];
  {
    const grupos = new Map<string, { d: { v: Voucher; i: number; monto: number }[]; c: { v: Voucher; i: number; monto: number }[] }>();
    for (const v of vigentes) {
      (v.lines || []).forEach((line, i) => {
        if (line.accountId !== d.accountId && !(d.accountCode && line.accountCode === d.accountCode)) return;
        const k = claveDocumentoLinea(line);
        if (!k) return;
        const ya = (cubre.get(`${v.id}_${i}`) || []).reduce((a, r) => ({ d: a.d + (r.ref.debit || 0), c: a.c + (r.ref.credit || 0) }), { d: 0, c: 0 });
        const libreD = Math.max(0, (line.debit || 0) - ya.d), libreC = Math.max(0, (line.credit || 0) - ya.c);
        const g = grupos.get(k) || { d: [], c: [] };
        if (libreD > 0.5) g.d.push({ v, i, monto: libreD });
        if (libreC > 0.5) g.c.push({ v, i, monto: libreC });
        grupos.set(k, g);
      });
    }
    const porFecha = (a: { v: Voucher }, b: { v: Voucher }) => (a.v.date || '').localeCompare(b.v.date || '') || Number(a.v.voucherNumber || 0) - Number(b.v.voucherNumber || 0);
    grupos.forEach((g, k) => {
      if (!g.d.length || !g.c.length) return;
      g.d.sort(porFecha); g.c.sort(porFecha);
      let porAplicar = Math.min(g.d.reduce((t, x) => t + x.monto, 0), g.c.reduce((t, x) => t + x.monto, 0));
      if (porAplicar < 0.5) return;
      const total = Math.round(porAplicar);
      const refs: MatchedLineRef[] = [];
      const tomar = (lista: typeof g.d, lado: 'debit' | 'credit') => {
        let resto = porAplicar;
        for (const x of lista) {
          if (resto < 0.5) break;
          const t = Math.min(resto, x.monto);
          resto -= t;
          const line = x.v.lines[x.i];
          refs.push({
            voucherId: x.v.id, voucherNumber: Number(x.v.voucherNumber || 0), voucherDate: x.v.date, voucherPeriod: x.v.period || (x.v.date || '').slice(0, 7),
            lineIndex: x.i, accountId: line.accountId, accountCode: line.accountCode,
            debit: lado === 'debit' ? t : 0, credit: lado === 'credit' ? t : 0,
            gloss: line.gloss, documentRef: line.documentRef, auxiliaryRut: line.auxiliaryRut, auxiliaryName: line.auxiliaryName,
          } as MatchedLineRef);
        }
      };
      tomar(g.d, 'debit'); tomar(g.c, 'credit');
      const m: AccountMatch = {
        id: PREFIJO_AUTO + k, accountId: d.accountId, accountCode: d.accountCode || '', accountName: d.accountName || '',
        matchedLines: refs, totalAmount: total, matchDate: '', fechaPareo: refs.reduce((mx, r) => (r.voucherDate > mx ? r.voucherDate : mx), ''),
        matchedBy: 'Automático', notes: 'Mismo RUT y documento: se compensa solo', creationMode: 'AUTOMATICO', status: 'CALZADO',
      };
      autos.push(m);
      refs.forEach(r => { const kk = `${r.voucherId}_${r.lineIndex}`; const arr = cubre.get(kk) || []; arr.push({ match: m, ref: r }); cubre.set(kk, arr); });
      porAplicar = 0;
    });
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
  return { lineas, inicio, pareosAntesDeApertura, automaticos: autos, saldo, abierto, compensado: Math.round(compensadoD), diferencia: saldo - abierto };
}

/** Último día del mes 'AAAA-MM' en texto, sin zona horaria (misma función que analisisMensual.finDeMes). */
export function finDeMes(periodo: string): string {
  const [a, m] = periodo.split('-').map(Number);
  const dias = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${periodo}-${String(dias).padStart(2, '0')}`;
}
