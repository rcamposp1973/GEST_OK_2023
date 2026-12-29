/**
 * Antigüedad de saldos: sale de los libros (auxiliar único), no del RCV. Una factura pagada no aparece.
 * El total por cobrar y por pagar es el saldo de esas cuentas en el mayor. Un pago sin aplicar resta, en "al día".
 * Los días se cuentan desde el vencimiento; si el documento no lo trae, desde su fecha (no se inventa un plazo).
 */
import type { AccountMatch, ChartOfAccount, RCVDocument, Voucher } from '../types';
import { claseAuxiliar, documentosDeCuenta, esCuentaAuxiliar } from './auxiliarUnico';
import { esCuentaDelLado } from './saldoDocumentos';

export type TramoAging = 'AL_DIA' | '1_30' | '31_60' | '61_90' | 'MAS_90';
export interface ItemAging {
  id: string; tipoDoc: string; tipoDocName: string; folio: string; rut: string; razonSocial: string;
  fechaEmision: string; fechaVencimiento: string; diasMora: number; bucket: TramoAging;
  montoTotal: number; montoPendiente: number; status: 'PENDIENTE'; isVenta: boolean;
}
export const tramoDe = (dias: number): TramoAging => (dias <= 0 ? 'AL_DIA' : dias <= 30 ? '1_30' : dias <= 60 ? '31_60' : dias <= 90 ? '61_90' : 'MAS_90');
const dia = (f: string) => Date.parse(`${f.slice(0, 10)}T00:00:00Z`) / 864e5;

export function agingDesdeLibros(d: { vouchers: Voucher[]; matches: AccountMatch[]; accounts: ChartOfAccount[]; corte: string; rcv?: RCVDocument[]; tipoSegunRcv?: (rut: string, folio: string) => string | undefined }) {
  const items: ItemAging[] = [];
  d.accounts.filter(a => esCuentaAuxiliar(a) || (a.isImputable !== false && (esCuentaDelLado(a, 'COBRAR') || esCuentaDelLado(a, 'PAGAR')))).forEach(cuenta => {
    const clase = claseAuxiliar(cuenta);
    const cobrar = cuenta.type === 'Activo' && clase === 'CLIENTES';
    const pagar = cuenta.type === 'Pasivo' && (clase === 'PROVEEDORES' || clase === 'HONORARIOS');
    if (!cobrar && !pagar) return;
    documentosDeCuenta({ vouchers: d.vouchers, matches: d.matches, cuenta, corte: d.corte, tipoSegunRcv: d.tipoSegunRcv }).forEach(x => {
      if (!x.saldo) return;
      const dias = x.saldo > 0 ? Math.floor(dia(d.corte) - dia(x.vence || x.fecha)) : 0;
      items.push({ id: x.id, tipoDoc: x.tipo, tipoDocName: x.numero ? x.etiqueta.replace(` ${x.numero}`, '') : 'Sin documento', folio: x.numero || `Comprobante ${x.movimientos[0]?.numero ?? ''}`,
        rut: x.rutTexto || x.rut, razonSocial: x.nombre || 'Sin nombre', fechaEmision: x.fecha.slice(0, 10), fechaVencimiento: x.vence, diasMora: dias, bucket: tramoDe(dias),
        montoTotal: cobrar ? x.cargos : x.abonos, montoPendiente: x.saldo, status: 'PENDIENTE', isVenta: cobrar });
    });
  });
  // Lo que está en el RCV y no en los libros no se suma: se informa
  const fuera = (d.rcv || []).filter(r => (r.tipoRegistro === 'Venta' || r.tipoRegistro === 'Compra') && !r.estadoContabilizado && !r.voucherId && String(r.fechaEmision || '').slice(0, 10) <= d.corte);
  return { cobrar: items.filter(i => i.isVenta), pagar: items.filter(i => !i.isVenta), sinContabilizar: fuera.length };
}
