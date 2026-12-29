import type {
  PurchaseOrder, PurchaseOrderLine, PurchasesConfig, PurchaseOrderStatus, PurchaseReceiptLine
} from '../types';

export const TASA_IVA = 0.19;

export const CONFIG_COMPRAS_INICIAL: PurchasesConfig = {
  approvalRequired: false, // por naturaleza sin aprobación
  approvalLevels: 0,
  level1Emails: [],
  level2Emails: [],
  level2MinAmount: 0,
  defaultPaymentTerms: '30 días',
  defaultDeliveryPlace: '',
  footerNotes: ''
};

export const ESTADOS_OC: Record<PurchaseOrderStatus, { label: string; tono: string }> = {
  BORRADOR: { label: 'Borrador', tono: 'bg-slate-100 text-slate-700' },
  PENDIENTE_N1: { label: 'Esperando aprobación nivel 1', tono: 'bg-amber-100 text-amber-800' },
  PENDIENTE_N2: { label: 'Esperando aprobación nivel 2', tono: 'bg-orange-100 text-orange-800' },
  APROBADA: { label: 'Aprobada', tono: 'bg-blue-100 text-blue-800' },
  RECHAZADA: { label: 'Rechazada', tono: 'bg-rose-100 text-rose-800' },
  RECIBIDA_PARCIAL: { label: 'Recibida parcial', tono: 'bg-cyan-100 text-cyan-800' },
  RECIBIDA: { label: 'Recibida completa', tono: 'bg-emerald-100 text-emerald-800' },
  CERRADA: { label: 'Cerrada', tono: 'bg-slate-200 text-slate-700' },
  ANULADA: { label: 'Anulada', tono: 'bg-slate-100 text-slate-400 line-through' },
};

const r0 = (n: number) => Math.round(Number(n) || 0);

export function importeLinea(l: Pick<PurchaseOrderLine, 'quantity' | 'unitPriceNeto'>): number {
  return r0((Number(l.quantity) || 0) * (Number(l.unitPriceNeto) || 0));
}

export function calcularTotales(lines: PurchaseOrderLine[]) {
  let neto = 0, exento = 0;
  for (const l of lines) {
    if (l.exento) exento += importeLinea(l); else neto += importeLinea(l);
  }
  const iva = r0(neto * TASA_IVA);
  return { neto, exento, iva, total: neto + exento + iva };
}

const norm = (e: string) => (e || '').trim().toLowerCase();

/** Niveles de aprobación definidos por el usuario: 0 = sin aprobación, 1 o 2. (Compatible con configuraciones antiguas.) */
export function nivelesAprobacion(cfg: PurchasesConfig): 0 | 1 | 2 {
  if (cfg.approvalLevels === 0 || cfg.approvalLevels === 1 || cfg.approvalLevels === 2) return cfg.approvalLevels;
  if (!cfg.approvalRequired) return 0;
  return (cfg.level2Emails || []).length > 0 ? 2 : 1;
}

/** Estado al que pasa una orden cuando se emite: sin aprobación queda aprobada; con aprobación espera al nivel 1. */
export function estadoAlEnviar(cfg: PurchasesConfig): PurchaseOrderStatus {
  return nivelesAprobacion(cfg) === 0 ? 'APROBADA' : 'PENDIENTE_N1';
}

/** Estado después de aprobar el nivel indicado. */
export function estadoTrasAprobar(level: 1 | 2, _total: number, cfg: PurchasesConfig): PurchaseOrderStatus {
  if (level === 1 && nivelesAprobacion(cfg) === 2) return 'PENDIENTE_N2';
  return 'APROBADA';
}

export function puedeAprobar(email: string, status: PurchaseOrderStatus, cfg: PurchasesConfig, esAdmin = false): boolean {
  if (status === 'PENDIENTE_N1') return esAdmin || (cfg.level1Emails || []).map(norm).includes(norm(email));
  if (status === 'PENDIENTE_N2') return esAdmin || (cfg.level2Emails || []).map(norm).includes(norm(email));
  return false;
}

export function cantidadPendiente(l: PurchaseOrderLine): number {
  return Math.max(0, (Number(l.quantity) || 0) - (Number(l.receivedQty) || 0));
}

export function montoRecepcionLinea(l: PurchaseOrderLine, qty: number): number {
  return l.contabilizaEnRecepcion ? r0(qty * (Number(l.unitPriceNeto) || 0)) : 0;
}

export function estadoSegunRecepcion(lines: PurchaseOrderLine[]): PurchaseOrderStatus {
  const total = lines.reduce((s, l) => s + (Number(l.quantity) || 0), 0);
  const recibido = lines.reduce((s, l) => s + Math.min(Number(l.receivedQty) || 0, Number(l.quantity) || 0), 0);
  if (recibido <= 0) return 'APROBADA';
  return recibido >= total ? 'RECIBIDA' : 'RECIBIDA_PARCIAL';
}

export function fxrContabilizado(oc: PurchaseOrder): number {
  return (oc.receipts || []).filter(r => !r.anulada).reduce((s, r) => s + (r.totalNeto || 0), 0);
}
export function fxrFacturado(oc: PurchaseOrder): number {
  return (oc.invoices || []).reduce((s, i) => s + (i.fxrNeto || 0), 0);
}
/** Saldo abierto de Facturas por Recibir de la O/C: positivo = recibido sin facturar; negativo = facturado de más. */
export function fxrAbierto(oc: PurchaseOrder): number {
  return fxrContabilizado(oc) - fxrFacturado(oc);
}

/** Neto de la factura que va contra Facturas por Recibir; el resto (líneas que solo contabilizan con la factura) va a gasto. */
export function sugerirFxrNeto(oc: PurchaseOrder, netoFactura: number): number {
  const neto = Math.max(0, r0(netoFactura));
  const sinContabilizar = oc.lines.filter(l => !l.contabilizaEnRecepcion).reduce((s, l) => s + importeLinea(l), 0);
  // Todas las líneas se contabilizan al recibir: toda la factura va contra la cuenta puente y la diferencia queda abierta.
  if (sinContabilizar === 0) return neto;
  // Orden mixta: solo se aplica lo que está pendiente en la cuenta puente; el resto va directo a gasto.
  return Math.min(neto, Math.max(0, fxrAbierto(oc)));
}

export function referenciaOC(numero: number): string {
  return `OC-${numero}`;
}

export interface BorradorLineaAsiento {
  accountId: string;
  debit: number;
  credit: number;
  gloss: string;
  conAuxiliar?: boolean;
  costCenter?: string;
  expenseItem?: string;
}

/** Asiento de una recepción: Debe cuentas de gasto/inventario, Haber Facturas por Recibir (solo neto; el IVA llega con la factura). */
export function armarAsientoRecepcion(
  oc: PurchaseOrder,
  lineas: PurchaseReceiptLine[],
  cuentaPorLinea: (l: PurchaseOrderLine) => string | undefined,
  cuentaFxr: string
): { lines: BorradorLineaAsiento[]; total: number; sinCuenta: string[] } {
  // Se agrupa por cuenta, centro de costo e ítem
  const porCuenta = new Map<string, { accountId: string; costCenter?: string; expenseItem?: string; monto: number }>();
  const sinCuenta: string[] = [];
  let total = 0;
  for (const rl of lineas) {
    const l = oc.lines.find(x => x.id === rl.lineId);
    if (!l || !rl.amountNeto) continue;
    const cta = cuentaPorLinea(l);
    if (!cta) { sinCuenta.push(l.name); continue; }
    const k = `${cta}|${l.costCenter || ''}|${l.expenseItem || ''}`;
    const g = porCuenta.get(k) || { accountId: cta, ...(l.costCenter ? { costCenter: l.costCenter } : {}), ...(l.expenseItem ? { expenseItem: l.expenseItem } : {}), monto: 0 };
    g.monto += rl.amountNeto; porCuenta.set(k, g);
    total += rl.amountNeto;
  }
  const ref = referenciaOC(oc.number);
  const out: BorradorLineaAsiento[] = [];
  porCuenta.forEach(({ monto, ...cta }) => out.push({ ...cta, debit: monto, credit: 0, gloss: `Recepción ${ref} - ${oc.supplierName}` }));
  if (total > 0) out.push({ accountId: cuentaFxr, debit: 0, credit: total, gloss: `Factura por recibir ${ref} - ${oc.supplierName}`, conAuxiliar: true });
  return { lines: out, total, sinCuenta };
}
