/**
 * Análisis de cuentas mes a mes: cada mes, la cuenta queda "compuesta" cuando el contador revisa sus partidas
 * abiertas al cierre del mes y lo marca. Se guarda quién, cuándo, el saldo y las partidas que lo componen, junto
 * con una firma de la composición. Si después cambia un comprobante o un pareo de ese mes, la firma deja de
 * coincidir y el mes queda "para revisar".
 */
import type { AccountMatch, ChartOfAccount, Voucher } from '../types';
import { componerCuenta, ComposicionCuenta } from './analisisCuenta';
import { ORIGEN_APERTURA } from './cierreAnio';

export type EstadoMes = 'COMPUESTO' | 'REVISAR' | 'PENDIENTE' | 'SIN_MOVIMIENTO';

export interface PartidaCierre { fecha: string; comprobante: number; rut?: string; nombre?: string; documento?: string; glosa?: string; debe: number; haber: number }

export interface CierreMensual {
  id: string; // `${accountId}_${AAAA-MM}`
  accountId: string;
  accountCode: string;
  accountName: string;
  periodo: string; // AAAA-MM
  corte: string;   // último día del mes
  saldo: number;
  abierto: number;
  partidas: number;
  abiertas: PartidaCierre[];
  firma: string;
  cerradoPor: string;
  cerradoEn: string;
}

export const idCierre = (accountId: string, periodo: string) => `${accountId}_${periodo}`;

/** Último día del mes 'AAAA-MM' en texto, sin zona horaria. */
export function finDeMes(periodo: string): string {
  const [a, m] = periodo.split('-').map(Number);
  const dias = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${periodo}-${String(dias).padStart(2, '0')}`;
}

/** Firma corta (djb2) de lo que compone la cuenta a la fecha: partidas, montos y pareos. */
export function firmaComposicion(c: ComposicionCuenta): string {
  const texto = c.lineas
    .map(l => `${l.key}:${Math.round(l.debit)}:${Math.round(l.credit)}:${l.matchId || ''}`)
    .sort()
    .join('|') + `#${c.saldo}`;
  let h = 5381;
  for (let i = 0; i < texto.length; i++) h = ((h << 5) + h + texto.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16) + ':' + c.lineas.length;
}

export function estadoMes(c: ComposicionCuenta, cierre?: CierreMensual | null): EstadoMes {
  if (cierre) return cierre.firma === firmaComposicion(c) ? 'COMPUESTO' : 'REVISAR';
  return c.lineas.length === 0 && c.saldo === 0 ? 'SIN_MOVIMIENTO' : 'PENDIENTE';
}

export function armarCierre(c: ComposicionCuenta, cuenta: Pick<ChartOfAccount, 'id' | 'code' | 'name'>, periodo: string, usuario: string, ahora: string): CierreMensual {
  if (c.diferencia !== 0) throw new Error('Las partidas abiertas no suman el saldo de la cuenta: revisa los pareos descuadrados antes de marcar el mes.');
  const abiertas = c.lineas.filter(l => !l.matchId);
  return {
    id: idCierre(cuenta.id, periodo),
    accountId: cuenta.id, accountCode: cuenta.code, accountName: cuenta.name,
    periodo, corte: finDeMes(periodo),
    saldo: c.saldo, abierto: c.abierto, partidas: abiertas.length,
    // Firestore limita el tamaño del documento: se guarda el detalle de hasta 2.000 partidas (el total va aparte)
    abiertas: abiertas.slice(0, 2000).map(l => ({
      fecha: l.voucherDate, comprobante: l.voucherNumber,
      ...(l.auxiliaryRut ? { rut: l.auxiliaryRut } : {}), ...(l.auxiliaryName ? { nombre: l.auxiliaryName } : {}),
      ...(l.documentRef ? { documento: l.documentRef } : {}), ...(l.gloss ? { glosa: String(l.gloss).slice(0, 120) } : {}),
      debe: Math.round(l.debit), haber: Math.round(l.credit),
    })),
    firma: firmaComposicion(c),
    cerradoPor: usuario, cerradoEn: ahora,
  };
}

export interface ResumenCuenta {
  accountId: string; code: string; name: string; type: string;
  saldo: number; abiertas: number;
  ultimoCompuesto: string;   // AAAA-MM o ''
  revisar: string[];         // meses compuestos que cambiaron
  pendientes: string[];      // meses del año con movimiento y sin componer
}

/** Panel: estado de cada cuenta con movimiento en el año, hasta el mes indicado. */
export function resumenCuentas(d: {
  vouchers: Voucher[]; matches: AccountMatch[]; accounts: ChartOfAccount[];
  cierres: CierreMensual[]; anio: number; hastaMes: number;
}): ResumenCuenta[] {
  // Índice por cuenta (más las aperturas, que marcan desde dónde se cuenta): evita recorrer todo por cada cuenta y mes
  const porCta = new Map<string, Voucher[]>();
  const aperturas = d.vouchers.filter(v => v.origin === ORIGEN_APERTURA);
  d.vouchers.forEach(v => {
    if (v.status === 'Anulado') return;
    new Set((v.lines || []).map(l => l.accountId)).forEach(id => { const a = porCta.get(id) || []; a.push(v); porCta.set(id, a); });
  });
  const pareosPor = new Map<string, AccountMatch[]>();
  d.matches.forEach(m => { const a = pareosPor.get(m.accountId) || []; a.push(m); pareosPor.set(m.accountId, a); });
  const conMov = new Set(porCta.keys());
  const porCuenta = new Map<string, CierreMensual[]>();
  d.cierres.forEach(c => { const a = porCuenta.get(c.accountId) || []; a.push(c); porCuenta.set(c.accountId, a); });
  const out: ResumenCuenta[] = [];
  for (const a of d.accounts) {
    if (a.isImputable === false || (!conMov.has(a.id) && !porCuenta.has(a.id))) continue;
    const cierres = porCuenta.get(a.id) || [];
    const revisar: string[] = [], pendientes: string[] = [];
    let ultimo = '', saldo = 0, abiertas = 0;
    const propios = porCta.get(a.id) || [];
    const vs = [...propios, ...aperturas.filter(v => !propios.includes(v))];
    const ms = pareosPor.get(a.id) || [];
    for (let m = 1; m <= d.hastaMes; m++) {
      const periodo = `${d.anio}-${String(m).padStart(2, '0')}`;
      const c = componerCuenta({ vouchers: vs, matches: ms, accountId: a.id, accountCode: a.code, accountName: a.name, corte: finDeMes(periodo) });
      const e = estadoMes(c, cierres.find(x => x.periodo === periodo));
      if (e === 'COMPUESTO') ultimo = periodo;
      if (e === 'REVISAR') revisar.push(periodo);
      if (e === 'PENDIENTE') pendientes.push(periodo);
      if (m === d.hastaMes) { saldo = c.saldo; abiertas = c.lineas.filter(l => !l.matchId).length; }
    }
    const previo = cierres.filter(x => x.periodo < `${d.anio}-01`).map(x => x.periodo).sort().pop() || '';
    out.push({ accountId: a.id, code: a.code, name: a.name, type: a.type, saldo, abiertas, ultimoCompuesto: ultimo || previo, revisar, pendientes });
  }
  return out.sort((x, y) => x.code.localeCompare(y.code));
}
