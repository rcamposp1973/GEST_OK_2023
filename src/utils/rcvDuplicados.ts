/**
 * Duplicados del RCV y XML de facturadores externos. Regla: MANDA EL RCV DEL SII.
 * - Un DTE se identifica por lado (venta/compra), RUT de la contraparte, tipo y folio. El folio no se repite para un
 *   mismo emisor y tipo, así que el período NO es parte de la clave: la misma factura cargada en dos meses es un duplicado.
 * - Entre duplicados se conserva: el contabilizado; luego el que viene del RCV del SII (no del XML de un facturador);
 *   luego el de RUT con formato; luego el más reciente. Si hay dos contabilizados no se borra nada (se informa).
 */
import type { RCVDocument } from '../types';

const limpiaRut = (raw?: string) => (raw || '').replace(/[^0-9kK]/g, '').toUpperCase();
export const tipoDocNormalizado = (tipo: string | number | undefined): string => {
  const s = String(tipo || '').trim().toUpperCase();
  // Boleta de honorarios: el SII la trae como 'BH' y el archivo como 'BHE' (u otros nombres): es el mismo documento
  if (s === 'BH' || s === 'BHR' || s.includes('BHE') || s.includes('HONORARIO') || s === '70' || s === '900' || s === '901') return 'BHE';
  const m = s.match(/\d+/);
  return m ? m[0] : s;
};
export const folioNormalizado = (folio: string | number | undefined): string => {
  const s = String(folio || '').trim();
  if (s.includes('RESUMEN')) return s;
  return s.replace(/[^0-9]/g, '') || s;
};

/** Clave del documento sin el período ('' para resúmenes de boletas, que se tratan aparte por período). */
export function claveDte(d: Pick<RCVDocument, 'tipoRegistro' | 'rutEmisor' | 'rutReceptor' | 'tipoDoc' | 'folio'> & { tipoDocumento?: string }): string {
  const esVenta = d.tipoRegistro === 'Venta';
  const contraparte = esVenta ? (d.rutReceptor || d.rutEmisor) : d.rutEmisor;
  return `${d.tipoRegistro || 'Compra'}_${limpiaRut(contraparte)}_${tipoDocNormalizado(d.tipoDoc || d.tipoDocumento)}_${folioNormalizado(d.folio)}`;
}

const contabilizado = (d: RCVDocument) => !!(d.estadoContabilizado || d.voucherId);
const deXmlExterno = (d: RCVDocument) => (d as any).origenDocumento === 'FACTURADOR_EXTERNO';

/** Ordena un grupo de duplicados: el primero es el que se conserva. */
export function ordenarParaConservar(grupo: RCVDocument[]): RCVDocument[] {
  return [...grupo].sort((a, b) => {
    const c = Number(contabilizado(b)) - Number(contabilizado(a));
    if (c) return c;
    const r = Number(deXmlExterno(a)) - Number(deXmlExterno(b)); // el del RCV del SII primero
    if (r) return r;
    const dots = (x: RCVDocument) => ((x.rutEmisor || '').includes('.') || (x.rutReceptor || '').includes('.')) ? 1 : 0;
    const p = dots(b) - dots(a);
    if (p) return p;
    return String(b.createdAt || b.fechaEmision || '').localeCompare(String(a.createdAt || a.fechaEmision || ''));
  });
}

export interface RevisionDuplicados {
  /** Ids que sobran (seguros de quitar: ninguno está contabilizado) */
  sobran: string[];
  /** Grupos con más de un documento contabilizado: no se tocan, se informan */
  conflictos: RCVDocument[][];
}

export function revisarDuplicados(docs: RCVDocument[], esResumenBoleta: (d: RCVDocument) => boolean): RevisionDuplicados {
  const grupos = new Map<string, RCVDocument[]>();
  for (const d of docs) {
    if (esResumenBoleta(d)) continue;
    const k = claveDte(d as any);
    const g = grupos.get(k) || [];
    g.push(d);
    grupos.set(k, g);
  }
  const sobran: string[] = [];
  const conflictos: RCVDocument[][] = [];
  grupos.forEach(g => {
    if (g.length < 2) return;
    if (g.filter(contabilizado).length > 1) { conflictos.push(g); return; }
    ordenarParaConservar(g).slice(1).forEach(d => sobran.push(d.id));
  });
  return { sobran, conflictos };
}

/** Busca en el RCV el documento al que corresponde un XML (sin mirar el período). */
export function documentoRcvDelXml(rcv: RCVDocument[], x: { tipoRegistro: 'Venta' | 'Compra'; rutEmisor: string; rutReceptor: string; tipoDoc: string; folio: string }): RCVDocument | undefined {
  const k = claveDte(x as any);
  const candidatos = rcv.filter(d => claveDte(d as any) === k);
  return ordenarParaConservar(candidatos)[0];
}
