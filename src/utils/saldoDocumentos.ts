/**
 * Tesorería: saldo pendiente de cada documento (factura, boleta, nota) según los libros.
 *
 * Une cobros y pagos con ventas y compras sin heurísticas de glosa:
 * - Por cobrar: cuentas de clientes (activo). Por pagar: cuentas de proveedores (pasivo).
 * - Cada línea aporta lo que sigue ABIERTO (monto menos lo pareado en el análisis de cuentas), sumado por
 *   RUT + número de documento. Un pago con referencia al documento lo rebaja aunque no esté pareado; un pago
 *   sin referencia lo rebaja cuando está pareado contra él.
 * - Desde la última apertura vigente (lo anterior viene en ella). Los abonos parciales dejan el resto pendiente.
 */
import type { AccountMatch, ChartOfAccount, Voucher } from '../types';
import { comprobantesVigentes } from './analisisCuenta';
import { pareadoPorLinea } from './pareoParcial';
import { normRut, numeroDoc } from './compensacionGlobal';

export type LadoDoc = 'COBRAR' | 'PAGAR';

export interface SaldoDocumento {
  rut: string;
  numero: string;
  /** Lo que el documento cargó en la cuenta (factura) */
  documentado: number;
  /** Lo aplicado: cobros, pagos, notas de crédito, compensaciones */
  aplicado: number;
  /** Pendiente: positivo = por cobrar/pagar; cero o negativo = saldado */
  saldo: number;
  vencimiento: string;
}

export const claveDoc = (rut: unknown, numero: unknown) => `${normRut(String(rut ?? ''))}|${numeroDoc(String(numero ?? ''))}`;

export function esCuentaDelLado(a: Pick<ChartOfAccount, 'type' | 'name' | 'code' | 'auxiliaryClass'>, lado: LadoDoc): boolean {
  if (lado === 'COBRAR') {
    if (a.auxiliaryClass) return a.auxiliaryClass === 'CLIENTE';
    return a.type === 'Activo' && /cliente|deudores? por venta/i.test(a.name || '');
  }
  if (a.auxiliaryClass) return a.auxiliaryClass === 'PROVEEDOR';
  return a.type === 'Pasivo' && /proveedor|honorarios? por pagar|acreedores? comerciales/i.test(a.name || '');
}

export function saldosDocumentos(d: {
  vouchers: Voucher[];
  accounts: ChartOfAccount[];
  matches?: AccountMatch[];
  lado: LadoDoc;
  corte?: string;
  /** Cuentas exactas a usar (p. ej. remuneraciones por pagar); si no se indican, se reconocen por el lado */
  cuentaIds?: string[];
}): Map<string, SaldoDocumento> {
  const cuentas = new Set<string>();
  d.accounts.forEach(a => {
    const usar = d.cuentaIds ? d.cuentaIds.includes(a.id) : (a.isImputable !== false && esCuentaDelLado(a, d.lado));
    if (usar) { cuentas.add(a.id); cuentas.add('code:' + a.code); }
  });
  const pareado = pareadoPorLinea((d.matches || []).filter(m => m.status !== 'DESCALZADO'));
  const signo = d.lado === 'COBRAR' ? 1 : -1;
  const out = new Map<string, SaldoDocumento>();
  for (const v of comprobantesVigentes(d.vouchers, d.corte)) {
    (v.lines || []).forEach((l, i) => {
      if (!cuentas.has(l.accountId) && !cuentas.has('code:' + l.accountCode)) return;
      const num = numeroDoc(l.documentRef);
      const rut = normRut(l.auxiliaryRut);
      if (!num || !rut) return;
      const p = pareado.get(`${v.id}_${i}`);
      const deb = Math.max(0, (Number(l.debit) || 0) - (p?.debit || 0));
      const cre = Math.max(0, (Number(l.credit) || 0) - (p?.credit || 0));
      // Una nota de crédito con el mismo folio que una factura es otro documento
      const esNC = /^(61|NC|N\.C)/i.test(String(l.documentType || '')) || /^\s*N\.?\s?C\b|nota de cr[eé]dito/i.test(String(l.documentRef || ''));
      const k = `${rut}|${num}${esNC ? '|NC' : ''}`;
      const s = out.get(k) || { rut, numero: esNC ? `NC ${num}` : num, documentado: 0, aplicado: 0, saldo: 0, vencimiento: '' };
      // Lado "documento": cargo en clientes / abono en proveedores
      const aumento = signo > 0 ? (Number(l.debit) || 0) : (Number(l.credit) || 0);
      const rebaja = signo > 0 ? (Number(l.credit) || 0) : (Number(l.debit) || 0);
      s.documentado += aumento;
      s.aplicado += rebaja;
      s.saldo += signo * (deb - cre);
      if (l.dueDate && String(l.dueDate) > s.vencimiento) s.vencimiento = String(l.dueDate).slice(0, 10);
      out.set(k, s);
    });
  }
  out.forEach(s => { s.documentado = Math.round(s.documentado); s.aplicado = Math.round(s.aplicado); s.saldo = Math.round(s.saldo); });
  return out;
}

/** Estado de un documento del RCV frente a los libros. */
export function estadoEnLibros(saldos: Map<string, SaldoDocumento>, rut: unknown, folio: unknown, montoDocumento: number):
  { enLibros: boolean; pagado: boolean; pendiente: number } {
  const s = saldos.get(claveDoc(rut, folio));
  if (!s) return { enLibros: false, pagado: false, pendiente: Math.round(montoDocumento) };
  if (s.saldo <= 0) return { enLibros: true, pagado: true, pendiente: 0 };
  return { enLibros: true, pagado: false, pendiente: s.saldo };
}
