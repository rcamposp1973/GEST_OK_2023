// REGISTRO · Habilidades versionadas (nivel 1: propone; no contabiliza, no crea cuentas ni cambia el período del RCV).
// Manda el RCV del SII: el período de cada documento es el del RCV.
import type { ContextoRevision, Evidencia, Habilidad, Hallazgo } from '../nucleo/tipos';
import { claveDte, revisarDuplicados } from '../../utils/rcvDuplicados';
import { idDteXml } from '../../utils/dteXmlImport';
import { nombreMes } from '../nucleo/formato';
import { estaDescartado, notaDescartados, separarDescartados } from '../nucleo/aprendizaje';
import { getNaturaleza } from '../../utils/ifrsClassification';
import { pesos } from '../nucleo/formato';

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
  id: 'rcv.duplicados', version: 1, agente: 'recolector', nombre: 'Documentos duplicados',
  descripcion: 'La misma factura (lado, RUT, tipo y folio) cargada más de una vez, aunque sea en meses distintos.',
  ejecutar(c) {
    if (!c.rcv.some(d => d.period === c.periodo)) return [{ ...base(duplicados, 'mes', c), estado: 'SIN_DATOS', titulo: 'Sin RCV del mes', detalle: `No hay documentos del RCV en ${nombreMes(c.periodo)}, así que Registro no tiene qué revisar. Si la empresa tuvo movimiento, falta sincronizar el RCV.`, cifras: [], evidencia: [], devolverA: 'recolector', modulo: 'rcv' }];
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
      evidencia: conflictos.slice(0, MAX_EVIDENCIA).flatMap(g => g.map(refDoc)).slice(0, MAX_EVIDENCIA), devolverA: 'recolector', modulo: 'rcv',
    });
    if (sobran.length) out.push({
      ...base(duplicados, 'sobran', c), estado: 'OBSERVACION', titulo: `${sobran.length} copia(s) sin contabilizar de documentos ya cargados`,
      detalle: 'Son copias de un documento que ya está en el RCV. Se pueden quitar desde el RCV ("Revisar duplicados"); se conserva el contabilizado o el que vino del SII.',
      cifras: [{ cantidad: true, etiqueta: 'Copias', valor: sobran.length, fuente: 'RCV' }],
      evidencia: sobran.slice(0, MAX_EVIDENCIA).map(refDoc), devolverA: 'recolector', modulo: 'rcv',
    });
    if (!out.length && c.rcv.some(d => d.period === c.periodo)) out.push({ ...base(duplicados, 'mes', c), estado: 'OK', titulo: 'Sin documentos duplicados', detalle: `RCV de ${nombreMes(c.periodo)} revisado contra todos los meses.`, cifras: [], evidencia: [], devolverA: 'recolector', modulo: 'rcv' });
    return out;
  },
};

// 2 · Comprobante en otro mes que el RCV --------------------------------------------------------------------------
const periodoComprobante: Habilidad = {
  id: 'rcv.periodo_comprobante', version: 1, agente: 'registrador', nombre: 'Mes del comprobante igual al del RCV',
  descripcion: 'El comprobante de cada documento del RCV quedó en el mismo mes que fija el RCV.',
  ejecutar(c) {
    const docs = c.rcv.filter(d => d.period === c.periodo);
    if (!docs.length) return [];
    const docDe = enlaceRcv(c);
    const mal = c.vouchers.filter(v => v.status !== 'Anulado' && docDe(v)?.period === c.periodo && (v.period || String(v.date || '').slice(0, 7)) !== c.periodo);
    return [mal.length
      ? { ...base(periodoComprobante, 'mes', c), estado: 'DIFERENCIA', titulo: `${mal.length} comprobante(s) en un mes distinto al del RCV`, detalle: 'Manda el RCV: el comprobante debe quedar en el mes del RCV, si no, los libros y el F29 de ambos meses no cuadran.', cifras: [{ cantidad: true, etiqueta: 'Comprobantes', valor: mal.length, fuente: 'Comprobantes desde el RCV' }], evidencia: mal.slice(0, MAX_EVIDENCIA).map(v => ({ tipo: 'COMPROBANTE' as const, ref: `Comprobante N° ${v.voucherNumber} en ${nombreMes(v.period || String(v.date).slice(0, 7))} · ${refDoc(docDe(v)).ref}`, modulo: 'vouchers' })), devolverA: 'registrador', modulo: 'vouchers' }
      : { ...base(periodoComprobante, 'mes', c), estado: 'OK', titulo: 'Comprobantes en el mes del RCV', detalle: 'Ningún comprobante del mes quedó en otro período.', cifras: [], evidencia: [], devolverA: 'registrador', modulo: 'vouchers' }];
  },
};

// 3 · XML contra RCV ----------------------------------------------------------------------------------------------
const xmlRcv: Habilidad = {
  id: 'xml.cruce', version: 2, agente: 'recolector', nombre: 'XML contra RCV',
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
    if (xmlSinRcv.length) out.push({ ...base(xmlRcv, 'xml_sin_rcv', c), estado: 'OBSERVACION', titulo: `${xmlSinRcv.length} XML sin documento en el RCV`, detalle: 'Manda el RCV: estos XML no se contabilizan hasta que el documento aparezca en el RCV. Sincroniza el RCV o revisa si el documento fue rechazado o es de otro mes.', cifras: [{ cantidad: true, etiqueta: 'XML sin RCV', valor: xmlSinRcv.length, fuente: 'XML cargados' }], evidencia: xmlSinRcv.slice(0, MAX_EVIDENCIA).map(id => ({ tipo: 'RCV' as const, ref: leerId(id), modulo: 'rcv' })), devolverA: 'recolector', modulo: 'rcv' });
    if (rcvSinXml.length) out.push({ ...base(xmlRcv, 'rcv_sin_xml', c), estado: 'OBSERVACION', titulo: `${rcvSinXml.length} documento(s) del RCV sin su XML`, detalle: `Solo del lado que la empresa carga (${ladoCompras && ladoVentas ? 'compras y ventas' : ladoCompras ? 'compras' : 'ventas'}). Sin el XML no se ve el detalle de lo comprado o vendido, y la contabilización no puede usar las reglas del proveedor.${notaDescartados(dSinXml.length)}`, cifras: [{ cantidad: true, etiqueta: 'Documentos sin XML', valor: rcvSinXml.length, fuente: 'RCV del mes' }], evidencia: rcvSinXml.slice(0, MAX_EVIDENCIA).map(d => ({ ...refDoc(d), clave: `doc|${idDoc(d)}` })), devolverA: 'recolector', modulo: 'rcv' });
    if (!out.length) out.push({ ...base(xmlRcv, 'mes', c), estado: 'OK', titulo: 'XML y RCV coinciden', detalle: `${xmlMes.length} XML del mes, todos con su documento en el RCV.`, cifras: [{ cantidad: true, etiqueta: 'XML del mes', valor: xmlMes.length, fuente: 'XML cargados' }], evidencia: [], devolverA: 'recolector', modulo: 'rcv' });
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
  id: 'compras.cuenta_propuesta', version: 2, agente: 'registrador', nombre: 'Cuenta propuesta para compras pendientes',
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
      devolverA: 'registrador', modulo: 'rcv',
    });
    if (sin.length) out.push({
      ...base(propuesta, 'sin_historial', c), estado: 'OBSERVACION', titulo: `${sin.length} compra(s) sin historial claro: decide tú`,
      detalle: 'Proveedor nuevo o que se ha contabilizado en cuentas distintas. El agente no adivina la cuenta.',
      cifras: [{ cantidad: true, etiqueta: 'Compras sin propuesta', valor: sin.length, fuente: 'RCV del mes' }],
      evidencia: sin.slice(0, MAX_EVIDENCIA).map(refDoc), devolverA: 'registrador', modulo: 'rcv',
    });
    return out;
  },
};

// 5 · Gastos sin clasificar -------------------------------------------------------------------------------------
// Una línea de gasto "debería" tener centro de costo (o ítem) si la cuenta lo exige o si la empresa lo usa en la mayoría
// de las líneas de esa cuenta en el año. No inventa: solo avisa dónde falta.
export function gastosSinClasificar(c: ContextoRevision) {
  const anio = c.periodo.slice(0, 4);
  const porId = new Map(c.accounts.map((a: any) => [a.id, a]));
  const porCodigo = new Map(c.accounts.map((a: any) => [a.code, a]));
  const cuentaDe = (l: any) => porId.get(l.accountId) || porCodigo.get(l.accountCode);
  const vig = c.vouchers.filter((v: any) => v.status !== 'Anulado' && String(v.date || '').startsWith(anio));
  const uso = new Map<string, { n: number; cc: number; it: number }>();
  vig.forEach((v: any) => (v.lines || []).forEach((l: any) => {
    const a: any = cuentaDe(l); if (!a || getNaturaleza(a) !== 'GASTO') return;
    if (!((Number(l.debit) || 0) || (Number(l.credit) || 0))) return;
    const u = uso.get(a.id) || { n: 0, cc: 0, it: 0 };
    u.n++; if (String(l.costCenter || '').trim()) u.cc++; if (String(l.expenseItem || '').trim()) u.it++;
    uso.set(a.id, u);
  }));
  const pide = (a: any) => {
    const u = uso.get(a.id) || { n: 0, cc: 0, it: 0 };
    return { cc: !!a.requiereCentroCosto || (u.n >= 4 && u.cc / u.n >= 0.5), it: !!a.requiereItemGasto || (u.n >= 4 && u.it / u.n >= 0.5) };
  };
  const porComprobante = new Map<string, { v: any; lineas: number; monto: number; faltaCc: number; faltaIt: number }>();
  vig.filter((v: any) => (v.period || String(v.date).slice(0, 7)) === c.periodo).forEach((v: any) => (v.lines || []).forEach((l: any) => {
    const a: any = cuentaDe(l); if (!a || getNaturaleza(a) !== 'GASTO') return;
    const monto = Math.abs((Number(l.debit) || 0) - (Number(l.credit) || 0)); if (!monto) return;
    const p = pide(a);
    const fCc = p.cc && !String(l.costCenter || '').trim(); const fIt = p.it && !String(l.expenseItem || '').trim();
    if (!fCc && !fIt) return;
    const x = porComprobante.get(v.id) || { v, lineas: 0, monto: 0, faltaCc: 0, faltaIt: 0 };
    x.lineas++; x.monto += monto; if (fCc) x.faltaCc++; if (fIt) x.faltaIt++;
    porComprobante.set(v.id, x);
  }));
  return [...porComprobante.values()].sort((a, b) => b.monto - a.monto);
}

const sinClasificar: Habilidad = {
  id: 'gastos.sin_clasificar', version: 1, agente: 'registrador', nombre: 'Gastos sin clasificar',
  descripcion: 'Líneas de gasto del mes sin centro de costo o ítem de gasto, cuando la cuenta lo exige o la empresa lo usa en esa cuenta. Sin eso, la tabla dinámica no las muestra.',
  ejecutar(c) {
    // Sin gastos contabilizados en el mes no hay nada que revisar: no se informa "todo clasificado"
    const hayGastos = c.vouchers.some((v: any) => v.status !== 'Anulado' && (v.period || String(v.date || '').slice(0, 7)) === c.periodo
      && (v.lines || []).some((l: any) => { const a: any = c.accounts.find((x: any) => x.id === l.accountId || x.code === l.accountCode); return a && getNaturaleza(a) === 'GASTO'; }));
    if (!hayGastos) return [];
    const todos = gastosSinClasificar(c);
    const { vigentes, descartados } = separarDescartados(c, sinClasificar.id, todos, x => `comp|${x.v.id}`);
    if (!vigentes.length) return [{ ...base(sinClasificar, 'mes', c), estado: 'OK', titulo: 'Gastos del mes clasificados', detalle: `Las líneas de gasto de ${nombreMes(c.periodo)} tienen su centro de costo e ítem donde corresponde.${notaDescartados(descartados.length)}`, cifras: [], evidencia: [], devolverA: 'registrador', modulo: 'vouchers' }];
    const lineas = vigentes.reduce((t, x) => t + x.lineas, 0);
    const monto = vigentes.reduce((t, x) => t + x.monto, 0);
    return [{ ...base(sinClasificar, 'mes', c), estado: 'OBSERVACION',
      titulo: `${lineas} línea(s) de gasto sin centro de costo o ítem en ${vigentes.length} comprobante(s)`,
      detalle: `Suman ${pesos(monto)} que no aparecen en la tabla dinámica por centro de costo o ítem. Se completan editando el comprobante o reemplazándolo por Carga masiva (Excel con IdSistema).${notaDescartados(descartados.length)}`,
      cifras: [{ cantidad: true, etiqueta: 'Líneas sin clasificar', valor: lineas, fuente: 'Comprobantes del mes' }, { etiqueta: 'Monto sin clasificar', valor: Math.round(monto), fuente: 'Comprobantes del mes' }],
      evidencia: vigentes.slice(0, MAX_EVIDENCIA).map(x => ({ tipo: 'COMPROBANTE' as const, ref: `Comprobante N° ${x.v.voucherNumber} · ${x.lineas} línea(s) · ${pesos(x.monto)}${x.faltaCc ? ` · ${x.faltaCc} sin centro de costo` : ''}${x.faltaIt ? ` · ${x.faltaIt} sin ítem` : ''}`, modulo: 'vouchers', clave: `comp|${x.v.id}` })),
      devolverA: 'registrador', modulo: 'vouchers' }];
  },
};

export const HABILIDADES_REGISTRO: Habilidad[] = [propuesta, duplicados, periodoComprobante, xmlRcv, sinClasificar];
