/**
 * Cartera por cobrar (Cobranza) y por pagar (Nóminas de pago): los documentos pendientes según los libros.
 *
 * - Usa el auxiliar único: el saldo de una factura es el mismo que en Auxiliares y en Antigüedad de deudas.
 * - `total` = saldo de esas cuentas en el mayor = documentos − notas de crédito + otros (pagos sin documento, saldos a favor).
 * - Lo que está en el RCV sin contabilizar se muestra aparte y no suma.
 * - `bloqueo`: no se puede cobrar o pagar desde la pantalla, para no hacerlo dos veces.
 */
import type { AccountMatch, ChartOfAccount, RCVDocument, Voucher } from '../types';
import { diasDeAtraso, tramoDe, type TramoAging } from './aging';
import { claveDocumentoLinea, inicioDesdeApertura } from './analisisCuenta';
import { documentosDeCuenta, type DocumentoAux } from './auxiliarUnico';
import { normRut, numeroDoc } from './compensacionGlobal';
import { cuentasDelLado, type LadoDoc } from './saldoDocumentos';

/** Recaudación o nómina ya registrada en Tesorería (las anuladas no cuentan) */
export interface OperacionTesoreria { nombre: string; anulada: boolean; voucherId?: string; items?: { rcvDocId?: string; rut?: string; tipoDoc?: string; folio?: string }[] }

export interface DocCartera {
  id: string; rcvDocId?: string; contabilizado: boolean;
  tipoRegistro: RCVDocument['tipoRegistro'];
  /** Cliente o proveedor */
  rut: string; nombre: string;
  tipoDoc: string; folio: string; fechaEmision: string; fechaVencimiento: string;
  /** Pendiente, siempre positivo: en una nota de crédito es lo que rebaja */
  montoTotal: number;
  /** Monto del documento, solo si ya tiene abonos */
  montoOriginal?: number;
  esNota: boolean; dias: number; tramo: TramoAging;
  cuentaId?: string; cuenta?: string;
  bloqueo: string;
}
export interface OtroCartera {
  id: string; rut: string; nombre: string; etiqueta: string; fecha: string; saldo: number; tramo: TramoAging;
  /** Comprobante donde está (el último, si son varios) y por qué no es un documento cobrable o pagable */
  voucherId: string; numero: number; glosa: string; motivo: string;
}

export const esNotaCredito = (t: unknown): boolean => /^(61|NC)/i.test(String(t ?? '').trim()) || /cr[eé]dito/i.test(String(t ?? ''));
const claveDe = (rut: string, tipo: string, folio: string) => claveDocumentoLinea({ auxiliaryRut: rut, documentRef: `${tipo} N° ${folio}`, documentType: '' } as any);

export function carteraDesdeLibros(d: {
  vouchers: Voucher[]; matches: AccountMatch[]; accounts: ChartOfAccount[]; rcv: RCVDocument[]; lado: LadoDoc; hoy: string; rutEmpresa?: string;
  operaciones?: OperacionTesoreria[];
}): { documentos: DocCartera[]; otros: OtroCartera[]; sinContabilizar: DocCartera[]; total: number } {
  const propio = normRut(d.rutEmpresa);
  const delLado = d.rcv.filter(r => (d.lado === 'COBRAR' ? r.tipoRegistro === 'Venta' : r.tipoRegistro === 'Compra' || r.tipoRegistro === 'Honorarios')).map(r => {
    // En ventas, el cliente es el receptor; los registros antiguos lo guardaron como emisor
    const receptor = d.lado === 'COBRAR' && normRut(r.rutReceptor) && normRut(r.rutReceptor) !== propio;
    const rut = (receptor ? r.rutReceptor : r.rutEmisor) || '';
    return { r, rut, nombre: (receptor ? r.razonSocialReceptor : r.razonSocialEmisor) || '', clave: claveDe(rut, String(r.tipoDoc || ''), String(r.folio || '')) };
  });
  const rcvPorClave = new Map<string, (typeof delLado)[number]>();
  delLado.forEach(x => { if (x.clave && !rcvPorClave.has(x.clave)) rcvPorClave.set(x.clave, x); });

  const operaciones = (d.operaciones || []).filter(o => !o.anulada);
  const opsPorDoc = new Map<string, OperacionTesoreria[]>();
  operaciones.forEach(o => (o.items || []).forEach(i => new Set([i.rcvDocId ? `id:${i.rcvDocId}` : '', claveDe(i.rut || '', String(i.tipoDoc || ''), String(i.folio || ''))]).forEach(k => {
    if (k) opsPorDoc.set(k, [...(opsPorDoc.get(k) || []), o]);
  })));
  const inicio = inicioDesdeApertura(d.vouchers);
  const comprobante = new Map(d.vouchers.map(v => [v.id, v]));
  /** Ya se cobró o pagó en Tesorería, pero ese comprobante no rebaja este documento */
  const yaOperado = (clave: string, rcvDocId: string | undefined, movs: DocumentoAux[]): string => {
    const toca = new Set(movs.flatMap(x => x.movimientos.map(m => m.voucherId)));
    const o = Array.from(new Set([...(opsPorDoc.get(clave) || []), ...(rcvDocId ? opsPorDoc.get(`id:${rcvDocId}`) || [] : [])])).find(op => {
      if (op.voucherId && toca.has(op.voucherId)) return false; // los libros ya lo rebajaron
      const v = op.voucherId ? comprobante.get(op.voucherId) : undefined;
      return !(v && v.status !== 'Anulado' && inicio && (v.date || '') < inicio); // anterior a la apertura: su efecto viene en ella
    });
    return o ? `Ya está en ${o.nombre}, pero ese comprobante no rebaja este documento. Revísalo antes de repetirlo.` : '';
  };

  const todos = cuentasDelLado(d.accounts, d.lado).flatMap(cuenta => documentosDeCuenta({ vouchers: d.vouchers, matches: d.matches, cuenta, porDocumento: true }));
  const porClave = new Map<string, DocumentoAux[]>();
  todos.forEach(x => { if (x.clave) porClave.set(x.clave, [...(porClave.get(x.clave) || []), x]); });

  const documentos: DocCartera[] = [], otros: OtroCartera[] = [];
  todos.forEach(x => {
    if (!x.saldo) return;
    const esNota = x.clave.endsWith('|NC'), rcv = rcvPorClave.get(x.clave), dias = diasDeAtraso(x, d.hoy);
    const rut = x.rutTexto || x.rut, nombre = x.nombre || rcv?.nombre || 'Sin nombre';
    if (!x.clave || (esNota ? x.saldo > 0 : x.saldo < 0)) {
      const mov = x.movimientos[x.movimientos.length - 1];
      const motivo = x.clave ? `${x.etiqueta}: saldo a favor ${d.lado === 'COBRAR' ? 'del cliente' : 'de la empresa'}` : normRut(rut) ? 'Falta el número de documento' : numeroDoc(mov?.documentRef) ? 'Falta el RUT' : 'Faltan el RUT y el número de documento';
      otros.push({ id: x.id, rut, nombre, etiqueta: x.etiqueta, fecha: x.fecha.slice(0, 10), saldo: x.saldo, tramo: tramoDe(dias), voucherId: mov?.voucherId || '', numero: mov?.numero || 0, glosa: mov?.glosa || '', motivo });
      return;
    }
    const tipoDoc = String(rcv?.r.tipoDoc || (esNota ? '61' : x.clave.endsWith('|ND') ? '56' : x.tipo || 'Documento'));
    const hermanos = porClave.get(x.clave)!, junto = hermanos.reduce((t, h) => t + h.saldo, 0);
    const origen = esNota === (d.lado === 'COBRAR') ? x.abonos : x.cargos;
    const bloqueo = yaOperado(x.clave, rcv?.r.id, hermanos)
      || (hermanos.length > 1 && Math.abs(junto) < Math.abs(x.saldo) ? `Tiene un abono en otra cuenta (${hermanos.filter(h => h !== x).map(h => h.cuenta).join(', ')}). Corrige la cuenta antes de continuar.` : '')
      || (claveDe(rut, tipoDoc, x.numero) !== x.clave ? 'El documento no se identifica por RUT, tipo y número. Corrígelo en el comprobante.' : '');
    documentos.push({ id: x.id, ...(rcv ? { rcvDocId: rcv.r.id } : {}), contabilizado: true, tipoRegistro: rcv?.r.tipoRegistro || (d.lado === 'COBRAR' ? 'Venta' : 'Compra'),
      rut, nombre, tipoDoc, folio: x.numero, fechaEmision: (rcv?.r.fechaEmision || x.fecha).slice(0, 10), fechaVencimiento: x.vence, montoTotal: Math.abs(x.saldo),
      ...(origen > Math.abs(x.saldo) ? { montoOriginal: origen } : {}), esNota, dias, tramo: tramoDe(dias), cuentaId: x.cuentaId, cuenta: x.cuenta, bloqueo });
  });

  const sinContabilizar: DocCartera[] = [];
  delLado.forEach(({ r, rut, nombre, clave }) => {
    if (r.estadoContabilizado || r.voucherId) return;
    const esNota = esNotaCredito(r.tipoDoc), enLibros = porClave.get(clave) || [];
    // Si los libros ya traen el documento (y no solo su pago), manda el saldo de los libros
    if (enLibros.some(x => (esNota === (d.lado === 'COBRAR') ? x.abonos : x.cargos) > 0)) return;
    const monto = Math.abs(Math.round(Number(r.montoTotal) || 0)), anticipado = Math.abs(enLibros.reduce((t, x) => t + x.saldo, 0));
    if (monto - anticipado <= 0) return;
    const vence = String(r.fechaVencimiento || '').slice(0, 10), fecha = String(r.fechaEmision || '').slice(0, 10);
    const dias = esNota ? 0 : diasDeAtraso({ saldo: monto, vence, fecha }, d.hoy);
    sinContabilizar.push({ id: `rcv|${r.id}`, rcvDocId: r.id, contabilizado: false, tipoRegistro: r.tipoRegistro, rut, nombre: nombre || 'Sin nombre', tipoDoc: String(r.tipoDoc || ''), folio: String(r.folio || ''),
      fechaEmision: fecha, fechaVencimiento: vence, montoTotal: monto - anticipado, ...(anticipado ? { montoOriginal: monto } : {}), esNota, dias, tramo: tramoDe(dias),
      bloqueo: yaOperado(clave, r.id, enLibros) || (clave ? '' : 'Le falta el RUT o el folio.') });
  });
  const orden = (a: DocCartera, b: DocCartera) => (a.fechaVencimiento || a.fechaEmision).localeCompare(b.fechaVencimiento || b.fechaEmision) || a.folio.localeCompare(b.folio, undefined, { numeric: true });
  return { documentos: documentos.sort(orden), otros, sinContabilizar: sinContabilizar.sort(orden), total: todos.reduce((t, x) => t + x.saldo, 0) };
}
