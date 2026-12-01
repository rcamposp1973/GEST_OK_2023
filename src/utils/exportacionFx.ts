import { leerDte } from './dteRepresentacion';

// Exportaciones (110, 111, 112): el documento está en moneda extranjera; la contabilidad va en pesos.
// Regla de Gest_OK: LA CONTABILIDAD MANDA EL DOCUMENTO. Se contabiliza con el tipo de cambio que trae el XML
// (el mismo con que el SII calculó los pesos del RCV), aunque difiera del dólar observado del día.
// La diferencia entre lo contabilizado y lo cobrado es diferencia de cambio (se reconoce al cobrar o al reexpresar).

export const TIPOS_EXPORTACION = ['110', '111', '112'];
export const esExportacion = (tipo: any) => TIPOS_EXPORTACION.includes(String(tipo ?? '').trim());

/** Código de la moneda a partir del nombre del SII ("DOLAR USA" → USD, "EURO" → EUR). */
export function codigoMoneda(nombre: string): string {
  const n = String(nombre || '').toUpperCase();
  if (/DOLAR|DÓLAR|USD/.test(n)) return 'USD';
  if (/EURO|EUR/.test(n)) return 'EUR';
  return n.trim();
}

export interface DatosMonedaExportacion {
  monedaExportacion: string;      // código: USD, EUR…
  montoMonedaExtranjera: number;  // total del documento en su moneda
  tipoCambioDocumento: number;    // el que informó el emisor: es el que se contabiliza
  pesosDocumento: number;         // equivalente en pesos del documento (el que va al RCV del SII)
}

/** Moneda, monto y tipo de cambio del documento, leídos del XML oficial del SII. */
export function datosMonedaDesdeXml(xml: string): DatosMonedaExportacion | null {
  try {
    const d = leerDte(xml);
    const total = Number(d.totales.total) || 0;
    if (!total) return null;
    const om = d.otraMoneda && /PESO/i.test(d.otraMoneda.moneda) ? d.otraMoneda : null;
    return {
      monedaExportacion: codigoMoneda(d.totales.moneda || 'USD'),
      montoMonedaExtranjera: total,
      tipoCambioDocumento: om ? Number(om.tipoCambio) || 0 : 0,
      pesosDocumento: om ? Math.round(Number(om.total) || 0) : 0,
    };
  } catch { return null; }
}

export interface ConversionExportacion { moneda: string; montoOriginal: number; tipoCambio: number; pesos: number; origen: 'DOCUMENTO' | 'RCV' }

/**
 * Pesos que se contabilizan: los del propio documento.
 *  1. El equivalente en pesos que trae el XML (OtraMoneda en PESO CL).
 *  2. Si el XML trae el tipo de cambio pero no el total en pesos: monto × ese tipo de cambio.
 *  3. Si el XML no trae pesos: los pesos con que el documento quedó en el RCV del SII.
 * Lanza un error claro si falta el monto en moneda extranjera (sin XML) o si no hay pesos en ninguna fuente: nunca inventa un tipo de cambio.
 */
export function conversionExportacion(
  doc: { tipoDoc?: any; folio?: any; monedaExportacion?: string; montoMonedaExtranjera?: number; tipoCambioDocumento?: number; pesosDocumento?: number; montoExento?: number; montoNeto?: number; montoTotal?: number },
): ConversionExportacion {
  const ref = `${doc.tipoDoc} N° ${doc.folio}`;
  const monto = Number(doc.montoMonedaExtranjera) || 0;
  if (!monto) throw new Error(`La exportación ${ref} no tiene su monto en moneda extranjera: descarga su XML del SII en "Documentos emitidos (XML)" y vuelve a contabilizar. No se generó ningún comprobante.`);
  const moneda = doc.monedaExportacion || 'USD';
  const tcDoc = Number(doc.tipoCambioDocumento) || 0;
  const pesosDoc = Math.round(Number(doc.pesosDocumento) || 0);
  if (pesosDoc > 0) return { moneda, montoOriginal: monto, tipoCambio: tcDoc || Math.round((pesosDoc / monto) * 100) / 100, pesos: pesosDoc, origen: 'DOCUMENTO' };
  if (tcDoc > 0) return { moneda, montoOriginal: monto, tipoCambio: tcDoc, pesos: Math.round(monto * tcDoc), origen: 'DOCUMENTO' };
  const pesosRcv = Math.round(Number(doc.montoExento) || Number(doc.montoNeto) || Number(doc.montoTotal) || 0);
  if (pesosRcv > 0) return { moneda, montoOriginal: monto, tipoCambio: Math.round((pesosRcv / monto) * 100) / 100, pesos: pesosRcv, origen: 'RCV' };
  throw new Error(`La exportación ${ref} no trae su equivalente en pesos (ni en el XML ni en el RCV del SII). No se generó ningún comprobante.`);
}
