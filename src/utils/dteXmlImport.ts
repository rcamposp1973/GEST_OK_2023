// Importa DTE (facturas, notas, boletas) desde archivos XML que entrega cualquier facturador autorizado por el SII
// (Bsale, Nubox, Haulmer, SimpleFactura, el portal gratuito del SII, etc.). Sirve el sobre <EnvioDTE> con uno o varios <DTE>.
// No firma ni emite nada: solo LEE documentos ya emitidos y los deja listos para el Registro de Compras y Ventas.
import type { RCVDocument } from '../types';

const tag = (xml: string, name: string): string => {
  const m = xml.match(new RegExp(`<(?:\\w+:)?${name}>([\\s\\S]*?)</(?:\\w+:)?${name}>`));
  return m ? m[1].trim().replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'") : '';
};
const num = (s: string) => { const n = Number(s); return Number.isFinite(n) ? Math.round(n) : 0; };
const limpiaRut = (r: string) => (r || '').replace(/[^0-9kK]/g, '').toUpperCase();

export interface ResultadoImportXml {
  documentos: Omit<RCVDocument, 'id'>[];
  omitidos: { folio: string; motivo: string }[];
}

/** `rutEmpresa` es el RUT de la empresa dueña de la contabilidad: decide si el documento es Venta (emitido) o Compra (recibido). */
export function leerDtesXml(xmlTexto: string, rutEmpresa: string, facturadorNombre?: string): ResultadoImportXml {
  const out: ResultadoImportXml = { documentos: [], omitidos: [] };
  const bloques = xmlTexto.match(/<(?:\w+:)?DTE\b[\s\S]*?<\/(?:\w+:)?DTE>/g) || [];
  const yo = limpiaRut(rutEmpresa);
  for (const b of bloques) {
    const tipoDoc = tag(b, 'TipoDTE'); const folio = tag(b, 'Folio'); const fecha = tag(b, 'FchEmis');
    const rutEmisor = tag(b, 'RUTEmisor'); const rutReceptor = tag(b, 'RUTRecep');
    if (!tipoDoc || !folio || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) { out.omitidos.push({ folio: folio || '?', motivo: 'Faltan tipo, folio o fecha válidos' }); continue; }
    const esVenta = limpiaRut(rutEmisor) === yo; const esCompra = limpiaRut(rutReceptor) === yo;
    if (!esVenta && !esCompra) { out.omitidos.push({ folio, motivo: 'El documento no pertenece a esta empresa (ni emisor ni receptor)' }); continue; }
    const neto = num(tag(b, 'MntNeto')); const exento = num(tag(b, 'MntExe')); const iva = num(tag(b, 'IVA')); const total = num(tag(b, 'MntTotal'));
    if (Math.abs(neto + exento + iva - total) > 1) { out.omitidos.push({ folio, motivo: `Los montos no cuadran (neto ${neto} + exento ${exento} + IVA ${iva} ≠ total ${total})` }); continue; }
    out.documentos.push({
      tipoRegistro: esVenta ? 'Venta' : 'Compra', period: fecha.slice(0, 7),
      rutEmisor, razonSocialEmisor: tag(b, 'RznSoc'), rutReceptor, razonSocialReceptor: tag(b, 'RznSocRecep'),
      tipoDoc, folio, fechaEmision: fecha,
      montoNeto: neto, montoIva: iva, montoExento: exento, montoTotal: total, // montos positivos: la nota de crédito (61) se invierte al contabilizar
      estadoContabilizado: false, origenDocumento: 'FACTURADOR_EXTERNO', ...(facturadorNombre ? { facturadorNombre } : {}),
    } as Omit<RCVDocument, 'id'>);
  }
  return out;
}

export interface DteXmlSuelto {
  xml: string; tipo: string; folio: string; fecha: string;
  rutEmisor: string; razonEmisor: string; rutReceptor: string; razonReceptor: string;
  total: number; nroResol: string; fchResol: string;
  lado: 'EMITIDO' | 'RECIBIDO' | null;
}

/**
 * Separa un archivo XML (EnvioDTE con uno o varios DTE, o un DTE suelto) en documentos individuales, guardando el XML
 * de cada uno para ver su versión impresa. `lado` dice si la empresa lo emitió o lo recibió (null: no es de la empresa).
 */
export function separarDtesXml(xmlTexto: string, rutEmpresa: string): DteXmlSuelto[] {
  const nroResol = tag(xmlTexto, 'NroResol');
  const fchResol = tag(xmlTexto, 'FchResol');
  const yo = limpiaRut(rutEmpresa);
  const bloques = xmlTexto.match(/<(?:\w+:)?DTE\b[\s\S]*?<\/(?:\w+:)?DTE>/g) || [];
  return bloques.map(b => {
    const rutEmisor = tag(b, 'RUTEmisor'), rutReceptor = tag(b, 'RUTRecep');
    const lado = limpiaRut(rutEmisor) === yo ? 'EMITIDO' : limpiaRut(rutReceptor) === yo ? 'RECIBIDO' : null;
    return {
      xml: b, tipo: tag(b, 'TipoDTE'), folio: tag(b, 'Folio'), fecha: tag(b, 'FchEmis'),
      rutEmisor, razonEmisor: tag(b, 'RznSoc') || tag(b, 'RznSocEmisor'), rutReceptor, razonReceptor: tag(b, 'RznSocRecep'),
      total: num(tag(b, 'MntTotal')), nroResol, fchResol, lado,
    } as DteXmlSuelto;
  }).filter(d => d.tipo && d.folio);
}

/** Id del XML guardado: el mismo que usa la descarga desde el SII (cuerpo del RUT emisor, tipo y folio). */
export const idDteXml = (rutEmisor: string, tipo: string, folio: string) =>
  `${limpiaRut(rutEmisor).slice(0, -1)}_${String(tipo).trim()}_${String(folio).replace(/[^0-9]/g, '')}`;

/** Texto de un XML respetando su codificación declarada (los DTE del SII suelen venir en ISO-8859-1; leerlos como UTF-8 rompe tildes y ñ). */
export function decodificarXml(bytes: Uint8Array): string {
  const cabecera = new TextDecoder('ascii').decode(bytes.slice(0, 200));
  const m = /encoding\s*=\s*["']([^"']+)["']/i.exec(cabecera);
  const enc = (m?.[1] || 'utf-8').toLowerCase();
  try { return new TextDecoder(enc === 'iso-8859-1' || enc === 'latin1' ? 'windows-1252' : enc).decode(bytes); }
  catch { return new TextDecoder('utf-8').decode(bytes); }
}

export interface ArchivoXmlLeido { nombre: string; texto: string }

/**
 * Archivos que entrega el software de facturación del cliente (Bsale, Nubox, Defontana, SimpleFactura, etc.):
 * XML sueltos, o ZIP con XML adentro (incluso ZIP dentro de ZIP). Lo que no es XML se informa como omitido.
 */
export async function leerArchivosFacturador(archivos: File[]): Promise<{ xmls: ArchivoXmlLeido[]; omitidos: string[] }> {
  const xmls: ArchivoXmlLeido[] = [];
  const omitidos: string[] = [];
  const procesar = async (nombre: string, bytes: Uint8Array, nivel: number): Promise<void> => {
    const n = nombre.toLowerCase();
    if (n.endsWith('.xml')) { xmls.push({ nombre, texto: decodificarXml(bytes) }); return; }
    if (n.endsWith('.zip') && nivel < 3) {
      const JSZip = (await import('jszip')).default;
      const zip = await JSZip.loadAsync(bytes);
      for (const entrada of Object.values(zip.files)) {
        if (entrada.dir || /(^|\/)(__MACOSX|\.)/.test(entrada.name)) continue;
        await procesar(entrada.name, await entrada.async('uint8array'), nivel + 1);
      }
      return;
    }
    omitidos.push(nombre);
  };
  for (const f of archivos) await procesar(f.name, new Uint8Array(await f.arrayBuffer()), 0);
  return { xmls, omitidos };
}
