/**
 * Tesorería: saldo pendiente de cada documento (factura, boleta, nota) según los libros.
 * No calcula nada propio: suma por RUT + número lo que entrega el auxiliar único (documentosDeCuenta).
 */
import type { AccountMatch, ChartOfAccount, Voucher } from '../types';
import { claseAuxiliar, documentosDeCuenta, esCuentaAuxiliar } from './auxiliarUnico';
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
  if (a.auxiliaryClass) return a.auxiliaryClass === 'PROVEEDOR' || (a.auxiliaryClass === 'HONORARIO' && a.type === 'Pasivo');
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
  const cuentas = d.cuentaIds ? d.accounts.filter(a => d.cuentaIds!.includes(a.id)) : cuentasDelLado(d.accounts, d.lado);
  const signo = d.lado === 'COBRAR' ? 1 : -1;
  const out = new Map<string, SaldoDocumento>();
  cuentas.forEach(cuenta => documentosDeCuenta({ vouchers: d.vouchers, matches: d.matches || [], cuenta, corte: d.corte, porDocumento: true }).forEach(x => {
    if (!x.clave) return;
    const [rut, num, nota] = x.clave.split('|');
    const s = out.get(x.clave) || { rut, numero: nota ? `${nota} ${num}` : num, documentado: 0, aplicado: 0, saldo: 0, vencimiento: '' };
    s.documentado += signo > 0 ? x.cargos : x.abonos;
    s.aplicado += signo > 0 ? x.abonos : x.cargos;
    s.saldo += signo * x.neto;
    if (x.vence > s.vencimiento) s.vencimiento = x.vence;
    out.set(x.clave, s);
  }));
  return out;
}

/** Cuentas de clientes (por cobrar) o de proveedores y honorarios (por pagar): las mismas para todas las pantallas. */
export const cuentasDelLado = (accounts: ChartOfAccount[], lado: LadoDoc): ChartOfAccount[] => accounts.filter(a => {
  if (a.isImputable === false || !(esCuentaAuxiliar(a) || esCuentaDelLado(a, lado))) return false;
  const clase = claseAuxiliar(a);
  return lado === 'COBRAR' ? a.type === 'Activo' && clase === 'CLIENTES' : a.type === 'Pasivo' && (clase === 'PROVEEDORES' || clase === 'HONORARIOS');
});

/** Estado de un documento del RCV frente a los libros. */
export function estadoEnLibros(saldos: Map<string, SaldoDocumento>, rut: unknown, folio: unknown, montoDocumento: number):
  { enLibros: boolean; pagado: boolean; pendiente: number } {
  const s = saldos.get(claveDoc(rut, folio));
  if (!s) return { enLibros: false, pagado: false, pendiente: Math.round(montoDocumento) };
  if (s.saldo <= 0) return { enLibros: true, pagado: true, pendiente: 0 };
  return { enLibros: true, pagado: false, pendiente: s.saldo };
}
