/**
 * Líneas de un comprobante mientras se digita: siempre queda una en blanco al final y las que sobran no se graban.
 */
import type { VoucherLine } from '../types';

export const lineaVacia = (glosa = ''): VoucherLine => ({ accountId: '', accountCode: '', accountName: '', debit: 0, credit: 0, auxiliaryRut: '', documentRef: '', gloss: glosa });

const tieneCuenta = (l: VoucherLine) => !!(l.accountId || l.accountCode);
const tieneMonto = (l: VoucherLine) => (Number(l.debit) || 0) !== 0 || (Number(l.credit) || 0) !== 0;

/** Sin nada digitado. La glosa no cuenta: se copia sola desde la glosa general. */
export const lineaEnBlanco = (l: VoucherLine): boolean => !tieneCuenta(l) && !tieneMonto(l)
  && ![l.auxiliaryRut, l.documentRef, l.costCenter, l.bankDocRef, l.dueDate, l.expenseItem, l.project, l.product].some(x => String(x || '').trim())
  && !Object.values(l.customAnalyses || {}).some(x => String(x || '').trim());

/** Al completar la última línea (cuenta y monto) agrega otra. Devuelve el mismo arreglo si no hay nada que agregar. */
export const conLineaSiguiente = (lineas: VoucherLine[], glosa = ''): VoucherLine[] => {
  const u = lineas[lineas.length - 1];
  return lineas.length < 2 || (tieneCuenta(u) && tieneMonto(u)) ? [...lineas, lineaVacia(glosa)] : lineas;
};

/** Agrega una línea ya escrita (p. ej. la que cuadra) en el lugar de las que están en blanco al final. */
export const agregarEscrita = (lineas: VoucherLine[], nueva: VoucherLine): VoucherLine[] => {
  let n = lineas.length;
  while (n > 0 && lineaEnBlanco(lineas[n - 1])) n--;
  return [...lineas.slice(0, n), nueva];
};

/** Qué se graba: las en blanco se quitan solas; un monto sin cuenta se informa y nunca se bota en silencio. `n` es el número de línea en pantalla. */
export const revisarLineas = (lineas: VoucherLine[]) => {
  const r = { validas: [] as { n: number; linea: VoucherLine }[], sinCuenta: [] as number[], sinMonto: [] as number[] };
  lineas.forEach((linea, i) => {
    if (lineaEnBlanco(linea)) return;
    if (!tieneCuenta(linea)) r.sinCuenta.push(i + 1);
    else if (!tieneMonto(linea)) r.sinMonto.push(i + 1);
    else r.validas.push({ n: i + 1, linea });
  });
  return r;
};

/** Huella de lo digitado, para saber si hay cambios sin guardar. */
export const huellaComprobante = (f: { date: string; type: string; gloss: string; status: string; lines: VoucherLine[] } | null): string =>
  (f ? JSON.stringify([f.date, f.type, f.gloss, f.status, f.lines.filter(l => !lineaEnBlanco(l))]) : '');

/**
 * Datos que el formulario no muestra (tipo de documento, moneda). Al modificar se conservan solo si siguen siendo ciertos:
 * el tipo de documento, con la misma cuenta y el mismo documento; la moneda, con la misma cuenta y el mismo monto.
 */
export const datosOcultos = (l: VoucherLine, originales: VoucherLine[] = []): Partial<VoucherLine> => {
  const r: Partial<VoucherLine> = {}, mismas = originales.filter(o => o.accountCode === l.accountCode);
  const doc = String(l.documentRef || '').trim();
  const conTipo = doc ? mismas.find(o => o.documentType && String(o.documentRef || '').trim() === doc) : undefined;
  if (conTipo) r.documentType = conTipo.documentType;
  if (l.moneda && mismas.some(o => o.moneda === l.moneda && Number(o.debit) === Number(l.debit) && Number(o.credit) === Number(l.credit))) {
    r.moneda = l.moneda;
    if (l.tipoCambio !== undefined) r.tipoCambio = l.tipoCambio;
    if (l.montoMonedaOriginal !== undefined) r.montoMonedaOriginal = l.montoMonedaOriginal;
  }
  return r;
};
