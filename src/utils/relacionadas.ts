// BASE COMÚN · Partes relacionadas (NIC 24).
// La marca vive en la ficha del maestro de RUT. Con ella se arman: el informe de saldos y transacciones con cada
// relacionada (para revelar en los estados financieros) y la cuadratura con la contabilidad de la otra empresa,
// cuando también se lleva en el estudio: lo que una tiene por cobrar, la otra debe tenerlo por pagar.
// Al consolidar (NIIF 10) esos saldos y transacciones se eliminan; la cuadratura es el paso previo.
import type { Auxiliary, RCVDocument, Voucher, VoucherLine, ChartOfAccount } from '../types';
import type { InformeRut } from './informeRut';

export type TipoRelacion = NonNullable<Auxiliary['relacionada']>['tipo'];
export const TIPOS_RELACION: Record<TipoRelacion, string> = {
  MATRIZ: 'Matriz (controladora)', FILIAL: 'Filial (controlada)', COLIGADA: 'Coligada / asociada', MISMA_CONTROLADORA: 'Bajo el mismo control',
  SOCIO: 'Socio o accionista', DIRECTOR: 'Director o gerente', FAMILIAR: 'Familiar de socio o director', OTRA: 'Otra relación',
};

const limpiar = (r: any) => String(r ?? '').replace(/[^0-9kK]/g, '').toUpperCase();

export interface TransaccionesRelacionada { ventas: number; notasVentas: number; compras: number; notasCompras: number; documentos: number }

/** Ventas y compras con la relacionada en el período (desde el RCV; notas de crédito restan). */
export function transaccionesConRelacionada(rcv: RCVDocument[], rut: string, desde: string, hasta: string): TransaccionesRelacionada {
  const k = limpiar(rut);
  const t: TransaccionesRelacionada = { ventas: 0, notasVentas: 0, compras: 0, notasCompras: 0, documentos: 0 };
  for (const d of rcv as any[]) {
    const f = String(d.fechaEmision || d.period || '').slice(0, 10);
    if (!f || f < desde || f > hasta) continue;
    const esVenta = d.tipoRegistro === 'Venta', esCompra = d.tipoRegistro === 'Compra';
    if (!esVenta && !esCompra) continue;
    const contraparte = esVenta ? (d.rutReceptor || d.rutEmisor) : d.rutEmisor;
    if (limpiar(contraparte) !== k) continue;
    const nota = ['61', '112'].includes(String(d.tipoDoc));
    const monto = Math.round(Number(d.montoTotal) || 0);
    if (esVenta) { if (nota) t.notasVentas += monto; else t.ventas += monto; }
    else { if (nota) t.notasCompras += monto; else t.compras += monto; }
    t.documentos++;
  }
  return t;
}

export interface Cuadratura { nuestroPorCobrar: number; suyoPorPagar: number; difCobrar: number; nuestroPorPagar: number; suyoPorCobrar: number; difPagar: number; cuadra: boolean }

/** Lo que nosotros tenemos por cobrar debe estar por pagar en la otra empresa, y al revés. */
export function cuadrarConRelacionada(nuestro: InformeRut, suyo: InformeRut): Cuadratura {
  const difCobrar = nuestro.porCobrar - suyo.porPagar;
  const difPagar = nuestro.porPagar - suyo.porCobrar;
  return { nuestroPorCobrar: nuestro.porCobrar, suyoPorPagar: suyo.porPagar, difCobrar, nuestroPorPagar: nuestro.porPagar, suyoPorCobrar: suyo.porCobrar, difPagar, cuadra: difCobrar === 0 && difPagar === 0 };
}

// ─── Espejo entre sociedades del estudio ───────────────────────────────────────────────────────────────────────────
// Cada movimiento con una relacionada debe tener su espejo en la contabilidad de la otra: mi venta es su compra, mi
// traspaso bancario a ella es su ingreso desde mí. Aquí se buscan los que no lo tienen, para cuadrar antes de consolidar.


export interface DocSinEspejo { lado: 'Venta' | 'Compra'; tipoDoc: string; folio: string; fecha: string; monto: number }

/** Documentos del RCV con la relacionada que no están en el RCV de ella (mi venta ↔ su compra, y al revés). */
export function documentosSinEspejo(nuestroRcv: RCVDocument[], suyoRcv: RCVDocument[], suRut: string, nuestroRut: string, desde: string, hasta: string): DocSinEspejo[] {
  const ella = limpiar(suRut), yo = limpiar(nuestroRut);
  const clave = (tipo: any, folio: any) => `${String(tipo).replace(/\D/g, '')}_${String(folio).replace(/\D/g, '')}`;
  // En su RCV: sus compras emitidas por mí y sus ventas a mí
  const susCompras = new Set<string>(), susVentas = new Set<string>();
  for (const d of suyoRcv as any[]) {
    if (d.tipoRegistro === 'Compra' && limpiar(d.rutEmisor) === yo) susCompras.add(clave(d.tipoDoc, d.folio));
    if (d.tipoRegistro === 'Venta' && limpiar(d.rutReceptor) === yo) susVentas.add(clave(d.tipoDoc, d.folio));
  }
  const out: DocSinEspejo[] = [];
  for (const d of nuestroRcv as any[]) {
    const f = String(d.fechaEmision || '').slice(0, 10);
    if (!f || f < desde || f > hasta) continue;
    const k = clave(d.tipoDoc, d.folio);
    if (d.tipoRegistro === 'Venta' && limpiar(d.rutReceptor) === ella && !susCompras.has(k)) out.push({ lado: 'Venta', tipoDoc: String(d.tipoDoc), folio: String(d.folio), fecha: f, monto: Math.round(Number(d.montoTotal) || 0) });
    if (d.tipoRegistro === 'Compra' && limpiar(d.rutEmisor) === ella && !susVentas.has(k)) out.push({ lado: 'Compra', tipoDoc: String(d.tipoDoc), folio: String(d.folio), fecha: f, monto: Math.round(Number(d.montoTotal) || 0) });
  }
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

export interface MovimientoSinEspejo {
  voucherId: string; voucherNumber: number; fecha: string; glosa: string;
  accountId: string; accountCode: string; accountName: string;
  /** Positivo: cargo con la relacionada (ella me debe más / le pagué); negativo: abono (le debo más / me pagó) */
  monto: number;
  documentRef?: string;
}

const diasEntre = (a: string, b: string) => Math.abs((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000);

/**
 * Movimientos manuales con la relacionada (traspasos, préstamos, cuenta corriente) sin espejo en la otra empresa.
 * No se miran los comprobantes del RCV (eso lo cubre el cruce de documentos). Espejo = en su contabilidad, una línea
 * con mi RUT por el mismo monto con el signo contrario, dentro de `tolerancia` días.
 */
export function movimientosSinEspejo(nuestros: Voucher[], suyos: Voucher[], suRut: string, nuestroRut: string, desde: string, hasta: string, tolerancia = 5): MovimientoSinEspejo[] {
  const ella = limpiar(suRut), yo = limpiar(nuestroRut);
  const vigente = (v: Voucher) => v.status !== 'Anulado' && !(v as any).createdFromRcvId && !['APERTURA_ANIO', 'CIERRE_ANIO'].includes(String(v.origin || ''));
  const candidatos: { fecha: string; monto: number; usado: boolean }[] = [];
  for (const v of suyos) {
    if (!vigente(v)) continue;
    for (const l of v.lines || []) if (limpiar(l.auxiliaryRut) === yo) candidatos.push({ fecha: v.date, monto: Math.round((Number(l.debit) || 0) - (Number(l.credit) || 0)), usado: false });
  }
  const out: MovimientoSinEspejo[] = [];
  const mios = nuestros.filter(v => vigente(v) && v.date >= desde && v.date <= hasta).sort((a, b) => a.date.localeCompare(b.date));
  for (const v of mios) {
    (v.lines || []).forEach((l: VoucherLine) => {
      if (limpiar(l.auxiliaryRut) !== ella) return;
      const monto = Math.round((Number(l.debit) || 0) - (Number(l.credit) || 0));
      if (!monto) return;
      const c = candidatos.find(x => !x.usado && x.monto === -monto && diasEntre(x.fecha, v.date) <= tolerancia);
      if (c) { c.usado = true; return; }
      out.push({ voucherId: v.id, voucherNumber: Number(v.voucherNumber || 0), fecha: v.date, glosa: String(l.gloss || v.gloss || ''), accountId: l.accountId, accountCode: l.accountCode, accountName: l.accountName, monto, documentRef: l.documentRef });
    });
  }
  return out;
}

/**
 * Asiento espejo en la otra empresa: su cuenta con la relacionada (con mi RUT) por el monto contrario, contra la
 * cuenta que elija el contador (p. ej. su banco). Solo arma las líneas; lo graba Finanzas de esa empresa.
 */
export function lineasEspejo(m: MovimientoSinEspejo, cuentaRelacionada: Pick<ChartOfAccount, 'id' | 'code' | 'name'>, contrapartida: Pick<ChartOfAccount, 'id' | 'code' | 'name'>, nuestroRut: string, nuestroNombre: string, nuestraEmpresa: string): VoucherLine[] {
  const monto = Math.abs(m.monto);
  // Si yo cargué (ella me debe o le pagué), ella abona su cuenta conmigo; si yo aboné, ella carga
  const ellaAbona = m.monto > 0;
  const glosa = `Espejo de ${nuestraEmpresa} N° ${m.voucherNumber}: ${m.glosa}`.slice(0, 140);
  return [
    { id: 'e1', accountId: cuentaRelacionada.id, accountCode: cuentaRelacionada.code, accountName: cuentaRelacionada.name,
      debit: ellaAbona ? 0 : monto, credit: ellaAbona ? monto : 0, gloss: glosa, auxiliaryRut: nuestroRut, auxiliaryName: nuestroNombre,
      ...(m.documentRef ? { documentRef: m.documentRef } : {}) } as VoucherLine,
    { id: 'e2', accountId: contrapartida.id, accountCode: contrapartida.code, accountName: contrapartida.name,
      debit: ellaAbona ? monto : 0, credit: ellaAbona ? 0 : monto, gloss: glosa } as VoucherLine,
  ];
}
