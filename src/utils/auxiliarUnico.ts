/**
 * Auxiliar único: el mismo cálculo para todas las vistas (Clientes, Proveedores, Honorarios, Personal, Otros).
 *
 * - Parte de componerCuenta (el cálculo de Compensar): desde la última apertura, con las compensaciones vigentes al corte.
 * - El plan de cuentas manda: la cuenta aparece si exige RUT o documento, y el informe solo desglosa lo que ella exige.
 * - Saldo de un documento = cargos − abonos, más o menos lo cerrado con otros documentos. La suma es el saldo del mayor.
 */
import type { AccountMatch, ChartOfAccount, Voucher, VoucherLine } from '../types';
import { claveDocumentoLinea, componerCuenta, compensadasDespues, fechaDePareo, comprobantesVigentes, PREFIJO_AUTO, type LineaAnalisis } from './analisisCuenta';
import { calcesVigentes, crucesEntreDocumentos } from './calcesVigentes';
import { normRut } from './compensacionGlobal';
import { TIPOS_DOC_PERSONAL } from './tiposDocPersonal';
import { formatAuxDocType, getAccountAuxiliaryCategory, parseDocRef } from './documentoAuxiliar';

export type ClaseAuxiliar = 'CLIENTES' | 'PROVEEDORES' | 'HONORARIOS' | 'PERSONAL' | 'OTROS';
export const CLASES_AUXILIAR: { id: ClaseAuxiliar; nombre: string }[] = [
  { id: 'CLIENTES', nombre: 'Clientes' }, { id: 'PROVEEDORES', nombre: 'Proveedores' }, { id: 'HONORARIOS', nombre: 'Honorarios' },
  { id: 'PERSONAL', nombre: 'Personal' }, { id: 'OTROS', nombre: 'Otros' },
];

/** Letra de la compensación: D clientes, A proveedores, H honorarios si fue automática; C el resto o hecha a mano. */
export const letraAuxiliar = (clase: ClaseAuxiliar | null, automatica: boolean): 'D' | 'A' | 'H' | 'C' =>
  (!automatica ? 'C' : clase === 'CLIENTES' ? 'D' : clase === 'PROVEEDORES' ? 'A' : clase === 'HONORARIOS' ? 'H' : 'C');

/** Cuenta que se analiza en el auxiliar: de balance, imputable, y que en el plan exige RUT o documento. */
export const esCuentaAuxiliar = (a: ChartOfAccount): boolean =>
  a.isImputable !== false && a.type !== 'Ingreso' && a.type !== 'Gasto' && (!!a.requiereAuxiliarRUT || !!a.requiereDocumento);

/** Vista a la que pertenece la cuenta: lo que marcó el contador; si no, lo que dice el nombre. Lo que no se reconoce va a Otros. */
export function claseAuxiliar(a: ChartOfAccount): ClaseAuxiliar {
  const n = (a.name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const honorario = /honorario/.test(n) && !/retenci|impuesto/.test(n);
  switch (a.auxiliaryClass) {
    case 'CLIENTE': return 'CLIENTES';
    case 'HONORARIO': return 'HONORARIOS';
    case 'PROVEEDOR': return honorario ? 'HONORARIOS' : 'PROVEEDORES'; // antes no existía la clase Honorarios
    case 'EMPLEADO': return 'PERSONAL';
    case 'DEUDOR_VARIO': case 'ACREEDOR_VARIO': return 'OTROS';
  }
  if (/retenci|impuesto|\biva\b/.test(n)) return 'OTROS';
  if (honorario) return 'HONORARIOS';
  if (/trabajador|empleado|personal|sueldo|remuneracion|finiquito|gratificacion|vacaciones/.test(n)) return 'PERSONAL';
  if (/cliente|deudores por venta|facturas? por cobrar/.test(n)) return 'CLIENTES';
  if (/proveedor|facturas? por pagar|acreedores comerciales/.test(n)) return 'PROVEEDORES';
  return 'OTROS';
}

export interface MovimientoAux {
  voucherId: string; lineIndex: number; numero: number; fecha: string; glosa: string; debe: number; haber: number;
  /** Documento y vencimiento escritos en la línea */
  documentRef: string; vence: string;
  /** Compensaciones que toca la línea (las automáticas empiezan con "auto:") */
  calces: { id: string; fecha: string; con: string; automatica: boolean }[];
}
export interface DocumentoAux {
  id: string;
  /** RUT|número (|NC, |ND, |PRE…): el mismo documento en cualquier cuenta. '' si la línea no lo indica */
  clave: string;
  cuentaId: string; cuenta: string; cuentaNombre: string; activo: boolean;
  rut: string; rutTexto: string; nombre: string;
  tipo: string; numero: string; etiqueta: string;
  fecha: string; vence: string;
  cargos: number; abonos: number;
  /** Cerrado con otros documentos; cargos − abonos + cruce = saldo (Debe − Haber) */
  cruce: number;
  /** Debe − Haber pendiente a la fecha */
  neto: number;
  /** Pendiente con el signo natural de la cuenta (activo: nos deben; pasivo: debemos) */
  saldo: number;
  abiertas: LineaAnalisis[];
  movimientos: MovimientoAux[];
  /** Fecha en que quedó cerrado (saldo 0) */
  cerrado: string;
  /** Cerrado solo con compensaciones automáticas */
  automatica: boolean;
  /** Pendiente a la fecha de corte, pero compensado después */
  despues?: { fecha: string; comprobantes: number[]; completa: boolean; automatica: boolean };
}

const NOMBRES_TIPO: Record<string, string> = Object.fromEntries(Object.entries(TIPOS_DOC_PERSONAL));
const r0 = (n: number) => Math.round(n) || 0;

export function documentosDeCuenta(d: {
  vouchers: Voucher[]; matches: AccountMatch[]; cuenta: ChartOfAccount; corte?: string;
  tipoSegunRcv?: (rut: string, folio: string) => string | undefined;
  /** Cobrar, pagar o ver un RUT necesita el documento: se usa el que traen las líneas aunque el plan no lo exija. El saldo es el mismo. */
  porDocumento?: boolean;
}): DocumentoAux[] {
  const { cuenta: a, corte, porDocumento } = d;
  const base = { vouchers: d.vouchers, matches: d.matches, accountId: a.id, accountCode: a.code, accountName: a.name, corte };
  const comp = componerCuenta(base);
  const despues = compensadasDespues(base, comp);
  const cat = getAccountAuxiliaryCategory(a.code, a.name, a);
  const activo = a.type === 'Activo';

  const abiertas = new Map<string, LineaAnalisis[]>(), calcesDe = new Map<string, AccountMatch[]>();
  comp.lineas.forEach(l => {
    const k = `${l.voucherId}_${l.lineIndex}`;
    if (l.matchGroup) calcesDe.set(k, [...(calcesDe.get(k) || []), l.matchGroup]);
    else abiertas.set(k, [...(abiertas.get(k) || []), l]);
  });

  const docs = new Map<string, DocumentoAux>(), docDe = new Map<string, string>(), neto = new Map<string, number>();
  for (const v of comprobantesVigentes(d.vouchers, corte)) {
    (v.lines || []).forEach((l: VoucherLine, i) => {
      if (l.accountId !== a.id && l.accountCode !== a.code) return;
      const debe = Number(l.debit) || 0, haber = Number(l.credit) || 0;
      if (!debe && !haber) return;
      const lk = `${v.id}_${i}`, rut = a.requiereAuxiliarRUT === false && !porDocumento ? '' : normRut(l.auxiliaryRut);
      const clave = a.requiereDocumento || porDocumento ? claveDocumentoLinea(l) : '';
      const id = `${a.id}|${clave || `${rut}|${lk}`}`;
      let doc = docs.get(id);
      if (!doc) {
        let tipo = '', numero = '', etiqueta = `Sin documento · comprobante ${v.voucherNumber}`;
        if (clave) {
          const p = parseDocRef(l.documentRef || '', v.voucherNumber, l.documentType, l.gloss || v.gloss, cat);
          numero = clave.split('|')[1];
          const escrito = String(l.documentType || '').trim(); // p. ej. CHEQUE, REMUNERACIONES, ANT
          tipo = p.docType === 'SIN_TIPO' ? d.tipoSegunRcv?.(rut, numero) || (/[a-z]/i.test(escrito) && !/^(otro|doc|interno)/i.test(escrito) ? NOMBRES_TIPO[escrito.toUpperCase()] || escrito.charAt(0).toUpperCase() + escrito.slice(1).toLowerCase() : '') : p.docType;
          etiqueta = `${tipo ? formatAuxDocType(tipo).replace(/\s*\(.*\)$/, '') : 'Documento'} ${numero}`;
        } else if (!a.requiereDocumento && !porDocumento) etiqueta = `Comprobante ${v.voucherNumber}`;
        doc = { id, clave, cuentaId: a.id, cuenta: a.code, cuentaNombre: a.name, activo, rut, rutTexto: l.auxiliaryRut || '', nombre: l.auxiliaryName || '',
          tipo, numero, etiqueta, fecha: v.date || '', vence: '', cargos: 0, abonos: 0, cruce: 0, neto: 0, saldo: 0, abiertas: [], movimientos: [], cerrado: '', automatica: true };
        docs.set(id, doc);
      }
      if (!doc.nombre && l.auxiliaryName) doc.nombre = l.auxiliaryName;
      if ((v.date || '') < doc.fecha) doc.fecha = v.date || '';
      if ((a.requiereVencimiento || porDocumento) && l.dueDate && (!doc.vence || (activo ? debe : haber) > 0)) doc.vence = String(l.dueDate).slice(0, 10);
      doc.cargos += debe; doc.abonos += haber;
      doc.abiertas.push(...(abiertas.get(lk) || []));
      doc.movimientos.push({ voucherId: v.id, lineIndex: i, numero: Number(v.voucherNumber || 0), fecha: v.date || '', glosa: l.gloss || v.gloss || '', debe, haber, documentRef: String(l.documentRef || ''), vence: String(l.dueDate || '').slice(0, 10),
        calces: (calcesDe.get(lk) || []).map(m => ({ id: m.id, fecha: fechaDePareo(m), automatica: m.creationMode === 'AUTOMATICO',
          con: Array.from(new Set(m.matchedLines.filter(r => r.voucherId !== v.id).map(r => r.voucherNumber))).join(', ') })) });
      docDe.set(lk, id); neto.set(id, (neto.get(id) || 0) + debe - haber);
    });
  }

  // Los calces automáticos son dentro del mismo documento: solo cruzan los hechos a mano, y solo los que valen a la fecha
  const antes = new Set(comp.pareosAntesDeApertura.map(m => m.id));
  const cruces = crucesEntreDocumentos(calcesVigentes(d.matches, d.vouchers).filter(m => !antes.has(m.id) && (!corte || fechaDePareo(m) <= corte)), neto, docDe);
  docs.forEach((doc, id) => {
    doc.cargos = r0(doc.cargos); doc.abonos = r0(doc.abonos); doc.cruce = r0(cruces.get(id) || 0);
    doc.neto = r0((neto.get(id) || 0) + (cruces.get(id) || 0));
    doc.saldo = doc.neto * (activo ? 1 : -1) || 0;
    doc.movimientos.sort((x, y) => x.fecha.localeCompare(y.fecha) || x.numero - y.numero);
    doc.automatica = doc.movimientos.flatMap(m => m.calces).every(c => c.automatica);
    if (doc.neto === 0) {
      doc.abiertas = doc.abiertas.filter(l => l.debit > 0.5 || l.credit > 0.5);
      doc.cerrado = doc.movimientos.flatMap(m => [m.fecha, ...m.calces.map(c => c.fecha)]).reduce((mx, f) => (f > mx ? f : mx), '');
      return;
    }
    const ds = doc.abiertas.map(l => despues.get(`${l.voucherId}_${l.lineIndex}`)).filter((x): x is NonNullable<typeof x> => !!x);
    if (ds.length) doc.despues = { fecha: ds.reduce((mx, x) => (x.fecha > mx ? x.fecha : mx), ''), comprobantes: Array.from(new Set(ds.flatMap(x => x.comprobantes))),
      completa: ds.length === doc.abiertas.length && ds.every(x => x.completa), automatica: ds.every(x => x.automatica) };
  });
  return Array.from(docs.values());
}

/** Lo abierto en Compensar coincide con el saldo del documento (si no, su abono se usó contra otro y hay que deshacer eso primero). */
export const sePuedeCompensar = (doc: DocumentoAux): boolean =>
  doc.neto !== 0 && !doc.despues && r0(doc.abiertas.reduce((t, l) => t + l.debit - l.credit, 0)) === doc.neto;

export const esCalceManual = (id: string) => !id.startsWith(PREFIJO_AUTO);

export type OrdenAux = 'CUENTA' | 'AUXILIAR';
export interface GrupoAux { clave: string; titulo: string; detalle: string; neto: number; signo: 1 | -1; mixto: boolean; documentos: DocumentoAux[]; hijos: GrupoAux[]; docs: number }

/** Agrupa sin repetir: cuenta → auxiliar → documento, o auxiliar → cuenta → documento. */
export function agruparAuxiliar(docs: DocumentoAux[], orden: OrdenAux, nombreDe: (rut: string, propio: string) => string, rutDe: (rut: string, propio: string) => string): GrupoAux[] {
  const nivel = (xs: DocumentoAux[], por: OrdenAux): GrupoAux[] => {
    const m = new Map<string, DocumentoAux[]>();
    xs.forEach(x => { const k = por === 'CUENTA' ? x.cuenta : x.rut; m.set(k, [...(m.get(k) || []), x]); });
    return Array.from(m.entries()).map(([clave, g]) => ({
      clave, documentos: g, hijos: [], docs: g.length, neto: r0(g.reduce((t, x) => t + x.neto, 0)),
      signo: (g.every(x => !x.activo) ? -1 : 1) as 1 | -1, mixto: g.some(x => x.activo) && g.some(x => !x.activo),
      titulo: por === 'CUENTA' ? g[0].cuentaNombre : clave ? nombreDe(clave, g.find(x => x.nombre)?.nombre || '') : 'Sin RUT',
      detalle: por === 'CUENTA' ? clave : clave ? rutDe(clave, g[0].rutTexto) : '',
    })).sort((x, y) => (por === 'CUENTA' ? x.clave.localeCompare(y.clave, undefined, { numeric: true }) : x.titulo.localeCompare(y.titulo, 'es')));
  };
  return nivel(docs, orden).map(g => ({ ...g, hijos: nivel(g.documentos, orden === 'CUENTA' ? 'AUXILIAR' : 'CUENTA')
    .map(h => ({ ...h, documentos: [...h.documentos].sort((x, y) => (x.vence || x.fecha).localeCompare(y.vence || y.fecha) || x.numero.localeCompare(y.numero, undefined, { numeric: true })) })) }));
}
