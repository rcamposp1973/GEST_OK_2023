// Resumen de documentos del RCV por contraparte (cliente, proveedor o prestador de honorarios),
// para responder "¿cuánto llevamos facturado a / comprado a / pagado en honorarios a X?".
// Manda el RCV del SII: solo se suman los documentos que están en el RCV de la empresa.

export type LadoResumen = 'Venta' | 'Compra' | 'Honorarios';

export interface FilaResumen {
  tipoDoc: string; folio: string; fecha: string; periodo: string;
  neto: number; exento: number; iva: number; total: number;   // ventas / compras (con signo: NC resta)
  bruto: number; retencion: number; liquido: number;          // honorarios
  signo: 1 | -1; oc?: string; idXml?: string;
}
export interface ResumenRut { filas: FilaResumen[]; totales: { neto: number; exento: number; iva: number; total: number; bruto: number; retencion: number; liquido: number; documentos: number } }

const limpiaRut = (r: any) => String(r || '').replace(/[^0-9kK]/g, '').toUpperCase();

export const ladoDe = (d: any): LadoResumen =>
  d.tipoRegistro === 'Venta' ? 'Venta' : (d.tipoRegistro === 'Honorarios' || String(d.tipoDoc) === 'BHE') ? 'Honorarios' : 'Compra';

export const contraparteDe = (d: any): { rut: string; nombre: string } => d.tipoRegistro === 'Venta'
  ? { rut: d.rutReceptor || d.rutEmisor || '', nombre: d.razonSocialReceptor || d.razonSocialEmisor || '' }
  : { rut: d.rutEmisor || '', nombre: d.razonSocialEmisor || d.razonSocialReceptor || '' };

/** Notas de crédito (61 electrónica, 60 papel, 112 exportación) restan. */
export const signoDoc = (tipoDoc: any): 1 | -1 => ['61', '60', '112'].includes(String(tipoDoc)) ? -1 : 1;

/** Contrapartes de un lado, con cantidad de documentos, para elegir. */
export function contrapartes(docs: any[], lado: LadoResumen): { rut: string; nombre: string; documentos: number }[] {
  const m = new Map<string, { rut: string; nombre: string; documentos: number }>();
  for (const d of docs) {
    if (ladoDe(d) !== lado) continue;
    const c = contraparteDe(d); const k = limpiaRut(c.rut);
    if (!k) continue;
    const x = m.get(k) || { rut: c.rut, nombre: c.nombre, documentos: 0 };
    x.documentos++; if (!x.nombre && c.nombre) x.nombre = c.nombre;
    m.set(k, x);
  }
  return [...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/** Documentos de un RUT entre dos fechas (AAAA-MM-DD, inclusive), ordenados por fecha. */
export function resumenPorRut(docs: any[], lado: LadoResumen, rut: string, desde: string, hasta: string): ResumenRut {
  const k = limpiaRut(rut);
  const filas: FilaResumen[] = [];
  const vistos = new Set<string>();
  for (const d of docs) {
    if (ladoDe(d) !== lado || limpiaRut(contraparteDe(d).rut) !== k) continue;
    const fecha = String(d.fechaEmision || '').slice(0, 10);
    if ((desde && fecha < desde) || (hasta && fecha > hasta)) continue;
    const clave = `${d.tipoDoc}|${String(d.folio).replace(/[^0-9]/g, '')}`;
    if (vistos.has(clave)) continue; // mismo documento repetido en el RCV: se cuenta una vez
    vistos.add(clave);
    const n = (v: any) => Math.round(Number(v) || 0);
    const s = lado === 'Honorarios' ? 1 : signoDoc(d.tipoDoc);
    filas.push({
      tipoDoc: String(d.tipoDoc || ''), folio: String(d.folio || ''), fecha, periodo: String(d.period || ''), signo: s,
      neto: s * Math.abs(n(d.montoNeto)), exento: s * Math.abs(n(d.montoExento)), iva: s * Math.abs(n(d.montoIva)), total: s * Math.abs(n(d.montoTotal)),
      bruto: n(d.montoBruto ?? d.montoNeto), retencion: n(d.montoRetencion ?? d.montoIva), liquido: n(d.montoLiquido ?? d.montoTotal),
    });
  }
  filas.sort((a, b) => a.fecha.localeCompare(b.fecha) || Number(a.folio) - Number(b.folio));
  const sum = (f: keyof FilaResumen) => filas.reduce((t, x) => t + (Number(x[f]) || 0), 0);
  return { filas, totales: { neto: sum('neto'), exento: sum('exento'), iva: sum('iva'), total: sum('total'), bruto: sum('bruto'), retencion: sum('retencion'), liquido: sum('liquido'), documentos: filas.length } };
}

/** Folios de orden de compra (referencia 801) que trae el XML del documento. */
export function ordenesDeCompra(xml: string): string[] {
  const out: string[] = [];
  const refs = String(xml || '').match(/<(?:\w+:)?Referencia\b[\s\S]*?<\/(?:\w+:)?Referencia>/g) || [];
  for (const r of refs) {
    const tipo = (r.match(/<(?:\w+:)?TpoDocRef>\s*([^<]*?)\s*</) || [])[1] || '';
    const folio = (r.match(/<(?:\w+:)?FolioRef>\s*([^<]*?)\s*</) || [])[1] || '';
    if (tipo.toUpperCase() === '801' && folio && !out.includes(folio)) out.push(folio);
  }
  return out;
}

export const fechaCl = (iso: string) => /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso;
