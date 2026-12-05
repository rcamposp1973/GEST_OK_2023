// Comprobantes en Excel, en el MISMO formato de la Carga Masiva de Comprobantes, para poder:
//  - exportarlos completos (con todos sus análisis), modificarlos en Excel y volver a cargarlos sobre el mismo
//    comprobante (columna IdSistema), o
//  - usarlos como modelo (borrando la columna IdSistema se cargan como comprobantes nuevos).
// Los montos van en pesos enteros, tal como están en el libro.
import type { Voucher, VoucherLine } from '../types';

export const COLUMNAS_COMPROBANTE = [
  'NumeroComprobante', 'Fecha', 'Periodo', 'TipoComprobante', 'GlosaComprobante', 'CodigoCuenta', 'NombreCuenta',
  'Debe', 'Haber', 'GlosaLinea', 'RUTAuxiliar', 'RazonSocialAuxiliar', 'TipoDocumento', 'FolioDocumento',
  'FechaVencimiento', 'CentroCosto', 'ItemGasto', 'Proyecto', 'Producto', 'RefBancaria',
] as const;
export const COLUMNAS_MONEDA = ['Moneda', 'TipoCambio', 'MontoMonedaOriginal'] as const;
/** Marca que el archivo salió de Gest_OK: con ella la carga reemplaza el comprobante existente y no reconvierte divisas. */
export const COLUMNA_ID = 'IdSistema';

const texto = (v: any) => (v === undefined || v === null ? '' : String(v));

/** AAAA-MM-DD → dd/mm/aaaa (formato chileno). Si no es una fecha, la deja igual. */
export function fechaExcelCL(f: any): string {
  const t = texto(f).slice(0, 10);
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : texto(f);
}

/**
 * El sistema guarda tipo y folio juntos en una sola referencia ("33 #23040", "NC N° 5", "PTMO 2025").
 * Al exportar se separan en TipoDocumento y FolioDocumento; al importar se vuelven a unir
 * (`unirTipoFolio`) y queda exactamente la misma referencia.
 */
export function separarTipoFolio(ref: any): { tipo: string; folio: string } {
  const r = texto(ref).trim();
  const m = r.match(/^(\S+)\s+(.+)$/);
  if (!m) return { tipo: '', folio: r };
  const tipo = m[1];
  let folio = m[2].trim();
  // "33 #23040": el # es solo la marca de folio de las facturas del RCV
  if (/^\d{1,3}$/.test(tipo) && /^#\s*\d+$/.test(folio)) folio = folio.replace(/^#\s*/, '');
  return { tipo, folio };
}

export function unirTipoFolio(tipo: string, folio: string): string {
  const t = texto(tipo).trim(), f = texto(folio).trim();
  if (!t) return f;
  if (!f) return t;
  if (/^\d{1,3}$/.test(t) && /^\d+$/.test(f)) return `${t} #${f}`;
  return `${t} ${f}`;
}

/** Filas (con encabezado) de uno o varios comprobantes, una fila por línea; una fila vacía separa comprobantes. */
export function filasComprobantes(vouchers: Voucher[], columnasPropias: string[] = []): (string | number)[][] {
  const conMoneda = vouchers.some(v => (v.lines || []).some((l: any) => l.moneda));
  const encabezado = [...COLUMNAS_COMPROBANTE, ...(conMoneda ? COLUMNAS_MONEDA : []), ...columnasPropias, COLUMNA_ID];
  const filas: (string | number)[][] = [encabezado as unknown as string[]];
  const ordenados = [...vouchers].sort((a, b) => (a.voucherNumber || 0) - (b.voucherNumber || 0));
  ordenados.forEach((v, iv) => {
    if (iv > 0) filas.push([]);
    (v.lines || []).forEach((l: VoucherLine & any) => {
      const fila: (string | number)[] = [
        v.voucherNumber || '', fechaExcelCL(v.date), v.period || texto(v.date).slice(0, 7), v.type || 'Traspaso', texto(v.gloss),
        texto(l.accountCode), texto(l.accountName), Math.round(Number(l.debit) || 0), Math.round(Number(l.credit) || 0), texto(l.gloss),
        texto(l.auxiliaryRut), texto(l.auxiliaryName), separarTipoFolio(l.documentRef).tipo, separarTipoFolio(l.documentRef).folio,
        fechaExcelCL(l.dueDate), texto(l.costCenter), texto(l.expenseItem), texto(l.project), texto(l.product), texto(l.bankDocRef),
      ];
      if (conMoneda) fila.push(texto(l.moneda), l.tipoCambio ? Number(l.tipoCambio) : '', l.montoMonedaOriginal ? Number(l.montoMonedaOriginal) : '');
      columnasPropias.forEach(c => fila.push(texto(l.customAnalyses?.[c] ?? l.customAnalyses?.[c.toUpperCase()])));
      fila.push(v.id || '');
      filas.push(fila);
    });
  });
  return filas;
}

/** Líneas limpias para copiar un comprobante (sin vínculos de conciliación ni calces): solo cuenta, montos y análisis. */
export function lineasParaCopiar(lines: VoucherLine[]): VoucherLine[] {
  return (lines || []).map((l: any, i) => {
    const out: any = {
      id: `line_${i + 1}_${Date.now()}`,
      accountId: l.accountId, accountCode: l.accountCode, accountName: l.accountName,
      debit: Math.round(Number(l.debit) || 0), credit: Math.round(Number(l.credit) || 0), gloss: l.gloss || '',
      auxiliaryRut: l.auxiliaryRut || '', auxiliaryName: l.auxiliaryName || '', documentRef: l.documentRef || '',
      costCenter: l.costCenter || '', expenseItem: l.expenseItem || '', project: l.project || '', product: l.product || '',
      dueDate: l.dueDate || '', bankDocRef: l.bankDocRef || '', customAnalyses: l.customAnalyses || {},
    };
    if (l.moneda) { out.moneda = l.moneda; out.tipoCambio = l.tipoCambio; out.montoMonedaOriginal = l.montoMonedaOriginal; }
    return out;
  });
}

/**
 * Al reemplazar un comprobante desde Excel, cada línea nueva conserva la identidad y los vínculos (calces, conciliación)
 * de su línea original: primero la que tiene la misma cuenta, montos y RUT (aunque se haya movido de lugar porque
 * agregaste o borraste líneas); si no, la que está en la misma posición con la misma cuenta. Si no hay, es una línea nueva.
 */
export function unirLineasConOriginal(nuevas: VoucherLine[], originales: VoucherLine[]): VoucherLine[] {
  const usadas = new Set<number>();
  const igual = (n: any, o: any) => o.accountId === n.accountId && Math.round(Number(o.debit) || 0) === Math.round(Number(n.debit) || 0)
    && Math.round(Number(o.credit) || 0) === Math.round(Number(n.credit) || 0) && String(o.auxiliaryRut || '') === String(n.auxiliaryRut || '');
  const asignacion: (number | undefined)[] = nuevas.map(n => {
    const k = originales.findIndex((o, i) => !usadas.has(i) && igual(n, o));
    if (k >= 0) { usadas.add(k); return k; }
    return undefined;
  });
  nuevas.forEach((n: any, i) => {
    if (asignacion[i] !== undefined) return;
    const o: any = originales[i];
    if (o && !usadas.has(i) && o.accountId === n.accountId) { usadas.add(i); asignacion[i] = i; }
  });
  return nuevas.map((n: any, i) => {
    const k = asignacion[i];
    if (k === undefined) return n;
    const o: any = originales[k];
    return { ...o, ...n, id: o.id };
  });
}

/** Mismo día en otro mes (si el mes es más corto, el último día). */
export function mismaFechaEnMes(fecha: string, periodo: string): string {
  const dia = Number(fecha.slice(8, 10)) || 1;
  const [a, m] = periodo.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${periodo}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
}

/** Huella de un comprobante: fecha + cada línea (cuenta, debe, haber, RUT y documento), sin importar el orden. Sirve para detectar duplicados. */
export function firmaComprobante(fecha: string, lines: any[]): string {
  const ls = (lines || []).map(l => `${l.accountId || l.accountCode}:${Math.round(Number(l.debit) || 0)}:${Math.round(Number(l.credit) || 0)}:${String(l.auxiliaryRut || '').replace(/[^0-9kK]/g, '').toUpperCase()}:${String(l.documentRef || '').trim().toUpperCase()}`).sort();
  return `${String(fecha || '').slice(0, 10)}|${ls.join(';')}`;
}
