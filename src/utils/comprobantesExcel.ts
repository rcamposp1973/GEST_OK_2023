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
        v.voucherNumber || '', texto(v.date).slice(0, 10), v.period || texto(v.date).slice(0, 7), v.type || 'Traspaso', texto(v.gloss),
        texto(l.accountCode), texto(l.accountName), Math.round(Number(l.debit) || 0), Math.round(Number(l.credit) || 0), texto(l.gloss),
        texto(l.auxiliaryRut), texto(l.auxiliaryName), '', texto(l.documentRef),
        texto(l.dueDate), texto(l.costCenter), texto(l.expenseItem), texto(l.project), texto(l.product), texto(l.bankDocRef),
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
 * de la línea original en la misma posición y cuenta; si cambió la cuenta, es una línea nueva.
 */
export function unirLineasConOriginal(nuevas: VoucherLine[], originales: VoucherLine[]): VoucherLine[] {
  return nuevas.map((n: any, i) => {
    const o: any = originales[i];
    return o && o.accountId === n.accountId ? { ...o, ...n, id: o.id } : n;
  });
}

/** Mismo día en otro mes (si el mes es más corto, el último día). */
export function mismaFechaEnMes(fecha: string, periodo: string): string {
  const dia = Number(fecha.slice(8, 10)) || 1;
  const [a, m] = periodo.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${periodo}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
}
