// REGISTRO · Habilidades versionadas (nivel 1: propone; no contabiliza, no crea cuentas ni cambia el período del RCV).
// Manda el RCV del SII: el período de cada documento es el del RCV.
import type { ContextoRevision, Evidencia, Habilidad, Hallazgo } from '../nucleo/tipos';
import { claveDte, revisarDuplicados } from '../../utils/rcvDuplicados';
import { idDteXml } from '../../utils/dteXmlImport';
import { nombreMes } from '../nucleo/formato';
import { estaDescartado, notaDescartados, separarDescartados } from '../nucleo/aprendizaje';

const MAX_EVIDENCIA = 60;
const TIPOS_ELECTRONICOS = new Set(['33', '34', '43', '46', '52', '56', '61', '110', '111', '112']);

function base(h: Habilidad, sub: string, c: ContextoRevision): Pick<Hallazgo, 'habilidadId' | 'habilidadVersion' | 'clave'> {
  return { habilidadId: h.id, habilidadVersion: h.version, clave: `${h.id}|${c.periodo}|${sub}` };
}
const refDoc = (d: any): Evidencia => ({ tipo: 'RCV', ref: `${d.tipoRegistro} tipo ${d.tipoDoc} folio ${d.folio} · ${d.razonSocialEmisor || d.rutEmisor || ''} · ${d.period}`.trim(), modulo: 'rcv' });
const esResumenBoleta = (d: any) => {
  const venta = d.tipoRegistro === 'Venta' || !d.tipoRegistro;
  const t = String(d.tipoDoc || d.tipoDocumento || '');
  return venta && (t === '39' || t === '41' || String(d.folio || '').includes('RESUMEN') || !!d.isBoletaResumen || String(d.nombreTipoDoc || '').toLowerCase().includes('boleta'));
};
const contabilizado = (d: any) => !!(d.estadoContabilizado || d.voucherId);
/** Documento del RCV de un comprobante (por el comprobante o por el documento). */
function enlaceRcv(c: ContextoRevision) {
  const porId = new Map(c.rcv.map(d => [d.id, d]));
  const porVoucher = new Map(c.rcv.filter(d => d.voucherId).map(d => [d.voucherId, d]));
  return (v: any) => (v.createdFromRcvId && porId.get(v.createdFromRcvId)) || porVoucher.get(v.id);
}

// 1 · Duplicados del RCV -----------------------------------------------------------------------------------------
const duplicados: Habilidad = {
  id: 'rcv.duplicados', version: 1, agente: 'registro', nombre: 'Documentos duplicados',
  descripcion: 'La misma factura (lado, RUT, tipo y folio) cargada más de una vez, aunque sea en meses distintos.',
  ejecutar(c) {
    if (!c.rcv.some(d => d.period === c.periodo)) return [{ ...base(duplicados, 'mes', c), estado: 'SIN_DATOS', titulo: 'Sin RCV del mes', detalle: `No hay documentos del RCV en ${nombreMes(c.periodo)}, así que Registro no tiene qué revisar. Si la empresa tuvo movimiento, falta sincronizar el RCV.`, cifras: [], evidencia: [], devolverA: 'registro', modulo: 'rcv' }];
    const r = revisarDuplicados(c.rcv as any, esResumenBoleta as any);
    const delMes = new Set(c.rcv.filter(d => d.period === c.periodo).map(d => claveDte(d)));
    const porId = new Map(c.rcv.map(d => [d.id, d]));
    const sobran = r.sobran.map(id => porId.get(id)).filter(d => d && delMes.has(claveDte(d)));
    const conflictos = r.conflictos.filter(g => delMes.has(claveDte(g[0] as any)));
    const out: Hallazgo[] = [];
    if (conflictos.length) out.push({
      ...base(duplicados, 'contabilizados', c), estado: 'DIFERENCIA', titulo: `${conflictos.length} documento(s) contabilizado(s) dos veces`,
      detalle: 'La misma factura tiene más de un comprobante: el gasto o la venta y el IVA quedan duplicados en los libros. Anula el comprobante que sobra.',
      cifras: [{ cantidad: true, etiqueta: 'Documentos repetidos', valor: conflictos.length, fuente: 'RCV' }],
      evidencia: conflictos.slice(0, MAX_EVIDENCIA).flatMap(g => g.map(refDoc)).slice(0, MAX_EVIDENCIA), devolverA: 'registro', modulo: 'rcv',
    });
    if (sobran.length) out.push({
      ...base(duplicados, 'sobran', c), estado: 'OBSERVACION', titulo: `${sobran.length} copia(s) sin contabilizar de documentos ya cargados`,
      detalle: 'Son copias de un documento que ya está en el RCV. Se pueden quitar desde el RCV ("Revisar duplicados"); se conserva el contabilizado o el que vino del SII.',
      cifras: [{ cantidad: true, etiqueta: 'Copias', valor: sobran.length, fuente: 'RCV' }],
      evidencia: sobran.slice(0, MAX_EVIDENCIA).map(refDoc), devolverA: 'registro', modulo: 'rcv',
    });
    if (!out.length && c.rcv.some(d => d.period === c.periodo)) out.push({ ...base(duplicados, 'mes', c), estado: 'OK', titulo: 'Sin documentos duplicados', detalle: `RCV de ${nombreMes(c.periodo)} revisado contra todos los meses.`, cifras: [], evidencia: [], devolverA: 'registro', modulo: 'rcv' });
    return out;
  },
};

// 2 · Comprobante en otro mes que el RCV --------------------------------------------------------------------------
const periodoComprobante: Habilidad = {
  id: 'rcv.periodo_comprobante', version: 1, agente: 'registro', nombre: 'Mes del comprobante igual al del RCV',
  descripcion: 'El comprobante de cada documento del RCV quedó en el mismo mes que fija el RCV.',
  ejecutar(c) {
    const docs = c.rcv.filter(d => d.period === c.periodo);
    if (!docs.length) return [];
    const docDe = enlaceRcv(c);
    const mal = c.vouchers.filter(v => v.status !== 'Anulado' && docDe(v)?.period === c.periodo && (v.period || String(v.date || '').slice(0, 7)) !== c.periodo);
    return [mal.length
      ? { ...base(periodoComprobante, 'mes', c), estado: 'DIFERENCIA', titulo: `${mal.length} comprobante(s) en un mes distinto al del RCV`, detalle: 'Manda el RCV: el comprobante debe quedar en el mes del RCV, si no, los libros y el F29 de ambos meses no cuadran.', cifras: [{ cantidad: true, etiqueta: 'Comprobantes', valor: mal.length, fuente: 'Comprobantes desde el RCV' }], evidencia: mal.slice(0, MAX_EVIDENCIA).map(v => ({ tipo: 'COMPROBANTE' as const, ref: `Comprobante N° ${v.voucherNumber} en ${nombreMes(v.period || String(v.date).slice(0, 7))} · ${refDoc(docDe(v)).ref}`, modulo: 'vouchers' })), devolverA: 'registro', modulo: 'vouchers' }
      : { ...base(periodoComprobante, 'mes', c), estado: 'OK', titulo: 'Comprobantes en el mes del RCV', detalle: 'Ningún comprobante del mes quedó en otro período.', cifras: [], evidencia: [], devolverA: 'registro', modulo: 'vouchers' }];
  },
};

// 3 · XML contra RCV ----------------------------------------------------------------------------------------------
const xmlRcv: Habilidad = {
  id: 'xml.cruce', version: 2, agente: 'registro', nombre: 'XML contra RCV',
  descripcion: 'Si la empresa carga XML: XML sin documento en el RCV, y documentos electrónicos del RCV sin su XML, solo del lado que la empresa carga (compras, ventas o ambos).',
  ejecutar(c) {
    if (!c.xmlIndice) return [];
    const xmlMes = Object.entries(c.xmlIndice).filter(([, p]) => p === c.periodo).map(([id]) => id);
    if (!xmlMes.length) return [];
    const rutEmp = c.empresaRut || '';
    const idDoc = (d: any) => idDteXml(d.tipoRegistro === 'Venta' ? rutEmp : d.rutEmisor, String(d.tipoDoc), String(d.folio));
    // Lados que la empresa carga: si en el mes solo hay XML de compras, no se exigen XML de ventas (y al revés).
    const rutEmpNorm = String(rutEmp).replace(/[^0-9kK]/g, '').slice(0, -1).replace(/^0+/, '');
    const ladoVentas = xmlMes.some(id => id.split('_')[0].replace(/^0+/, '') === rutEmpNorm);
    const ladoCompras = xmlMes.some(id => id.split('_')[0].replace(/^0+/, '') !== rutEmpNorm);
    const docs = c.rcv.filter(d => d.period === c.periodo && ((d.tipoRegistro === 'Compra' && ladoCompras) || (d.tipoRegistro === 'Venta' && ladoVentas)) && TIPOS_ELECTRONICOS.has(String(d.tipoDoc).trim()) && !esResumenBoleta(d));
    const idsRcv = new Set(docs.map(idDoc));
    const todos = new Set(Object.keys(c.xmlIndice));
    const xmlSinRcv = xmlMes.filter(id => !idsRcv.has(id));
    const { vigentes: rcvSinXml, descartados: dSinXml } = separarDescartados(c, xmlRcv.id, docs.filter(d => !todos.has(idDoc(d))), d => `doc|${idDoc(d)}`);
    const out: Hallazgo[] = [];
    const leerId = (id: string) => { const [rut, tipo, folio] = id.split('_'); return `XML tipo ${tipo} folio ${folio} · emisor ${rut}`; };
    if (xmlSinRcv.length) out.push({ ...base(xmlRcv, 'xml_sin_rcv', c), estado: 'OBSERVACION', titulo: `${xmlSinRcv.length} XML sin documento en el RCV`, detalle: 'Manda el RCV: estos XML no se contabilizan hasta que el documento aparezca en el RCV. Sincroniza el RCV o revisa si el documento fue rechazado o es de otro mes.', cifras: [{ cantidad: true, etiqueta: 'XML sin RCV', valor: xmlSinRcv.length, fuente: 'XML cargados' }], evidencia: xmlSinRcv.slice(0, MAX_EVIDENCIA).map(id => ({ tipo: 'RCV' as const, ref: leerId(id), modulo: 'rcv' })), devolverA: 'registro', modulo: 'rcv' });
    if (rcvSinXml.length) out.push({ ...base(xmlRcv, 'rcv_sin_xml', c), estado: 'OBSERVACION', titulo: `${rcvSinXml.length} documento(s) del RCV sin su XML`, detalle: `Solo del lado que la empresa carga (${ladoCompras && ladoVentas ? 'compras y ventas' : ladoCompras ? 'compras' : 'ventas'}). Sin el XML no se ve el detalle de lo comprado o vendido, y la contabilización no puede usar las reglas del proveedor.${notaDescartados(dSinXml.length)}`, cifras: [{ cantidad: true, etiqueta: 'Documentos sin XML', valor: rcvSinXml.length, fuente: 'RCV del mes' }], evidencia: rcvSinXml.slice(0, MAX_EVIDENCIA).map(d => ({ ...refDoc(d), clave: `doc|${idDoc(d)}` })), devolverA: 'registro', modulo: 'rcv' });
    if (!out.length) out.push({ ...base(xmlRcv, 'mes', c), estado: 'OK', titulo: 'XML y RCV coinciden', detalle: `${xmlMes.length} XML del mes, todos con su documento en el RCV.`, cifras: [{ cantidad: true, etiqueta: 'XML del mes', valor: xmlMes.length, fuente: 'XML cargados' }], evidencia: [], devolverA: 'registro', modulo: 'rcv' });
    return out;
  },
};

// 4 · Cuenta propuesta para las compras pendientes -----------------------------------------------------------------
/** Cuenta de gasto que se usó en cada comprobante de compra de un proveedor (la línea al debe de mayor monto que no es IVA ni impuestos). */
export function historialCuentasProveedor(c: ContextoRevision): Map<string, Map<string, number>> {
  const p = c.parametrosRcv || {};
  const excluir = new Set([p.ivaCreditoAccountId, p.otrosImpuestosAccountId, p.defaultSupplierAccountId, p.ivaDebitoAccountId].filter(Boolean));
  const docDe = enlaceRcv(c);
  const out = new Map<string, Map<string, number>>();
  for (const v of c.vouchers) {
    if (v.status === 'Anulado') continue;
    const d = docDe(v);
    if (!d || d.tipoRegistro !== 'Compra' || d.period >= c.periodo) continue;
    const linea = (v.lines || []).filter((l: any) => (Number(l.debit) || 0) > 0 && !excluir.has(l.accountId)).sort((a: any, b: any) => b.debit - a.debit)[0];
    if (!linea) continue;
    const rut = String(d.rutEmisor || '').replace(/[^0-9kK]/g, '').toUpperCase();
    const m = out.get(rut) || new Map<string, number>();
    m.set(linea.accountId, (m.get(linea.accountId) || 0) + 1);
    out.set(rut, m);
  }
  return out;
}

const propuesta: Habilidad = {
  id: 'compras.cuenta_propuesta', version: 2, agente: 'registro', nombre: 'Cuenta propuesta para compras pendientes',
  descripcion: 'Para cada compra del mes sin contabilizar, la cuenta que siempre se usó con ese proveedor (al menos 2 veces y sin excepciones). Si no hay historial claro, lo dice.',
  ejecutar(c) {
    const pend = c.rcv.filter(d => d.period === c.periodo && d.tipoRegistro === 'Compra' && !contabilizado(d) && !d.purchaseOrderId);
    if (!pend.length) return [];
    const hist = historialCuentasProveedor(c);
    const con: { d: any; cta: any; n: number }[] = [], sin: any[] = [];
    for (const d of pend) {
      const m = hist.get(String(d.rutEmisor || '').replace(/[^0-9kK]/g, '').toUpperCase());
      const usos = m ? [...m.entries()] : [];
      const total = usos.reduce((s, [, n]) => s + n, 0);
      // Si el contador dijo que la propuesta de este proveedor no corresponde, ya no se propone: decide él.
      const rutProv = String(d.rutEmisor || '').replace(/[^0-9kK]/g, '').toUpperCase();
      const cta = usos.length === 1 && total >= 2 && !estaDescartado(c, propuesta.id, `prov|${rutProv}`) ? c.accounts.find(a => a.id === usos[0][0]) : undefined;
      if (cta) con.push({ d, cta, n: total }); else sin.push(d);
    }
    const out: Hallazgo[] = [];
    if (con.length) out.push({
      ...base(propuesta, 'con_historial', c), estado: 'OBSERVACION', titulo: `${con.length} compra(s) con cuenta propuesta`,
      detalle: 'Propuesta según el historial del proveedor. Se contabilizan desde el RCV; si la regla de la ficha del proveedor dice otra cosa, manda la ficha.',
      cifras: [{ cantidad: true, etiqueta: 'Compras con propuesta', valor: con.length, fuente: 'Historial de comprobantes' }],
      evidencia: con.slice(0, MAX_EVIDENCIA).map(x => ({ tipo: 'RCV' as const, ref: `Folio ${x.d.folio} de ${x.d.razonSocialEmisor || x.d.rutEmisor} → ${x.cta.code} ${x.cta.name} (usada ${x.n} de ${x.n} veces)`, modulo: 'rcv', clave: `prov|${String(x.d.rutEmisor || '').replace(/[^0-9kK]/g, '').toUpperCase()}` })),
      devolverA: 'registro', modulo: 'rcv',
    });
    if (sin.length) out.push({
      ...base(propuesta, 'sin_historial', c), estado: 'OBSERVACION', titulo: `${sin.length} compra(s) sin historial claro: decide tú`,
      detalle: 'Proveedor nuevo o que se ha contabilizado en cuentas distintas. El agente no adivina la cuenta.',
      cifras: [{ cantidad: true, etiqueta: 'Compras sin propuesta', valor: sin.length, fuente: 'RCV del mes' }],
      evidencia: sin.slice(0, MAX_EVIDENCIA).map(refDoc), devolverA: 'registro', modulo: 'rcv',
    });
    return out;
  },
};

export const HABILIDADES_REGISTRO: Habilidad[] = [propuesta, duplicados, periodoComprobante, xmlRcv];
