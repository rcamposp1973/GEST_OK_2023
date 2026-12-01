import { leerDte } from './dteRepresentacion';

// Exportaciones (110, 111, 112): el documento está en moneda extranjera; la contabilidad va en pesos.
// Regla de Gest_OK: se contabiliza con el tipo de cambio oficial (dólar observado / euro) de la FECHA DE EMISIÓN.
// El tipo de cambio que trae el documento sirve para la exportación, no para contabilizar.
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
  tipoCambioDocumento: number;    // el que informó el emisor (sólo referencia)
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

export interface ConversionExportacion { moneda: string; montoOriginal: number; tipoCambio: number; pesos: number; tipoCambioDocumento: number; pesosDocumento: number }

/**
 * Pesos que se contabilizan: monto en moneda extranjera × tipo de cambio oficial de la fecha de emisión.
 * Lanza un error claro si falta el monto (sin XML) o si no hay tipo de cambio publicado: nunca inventa uno.
 */
export function conversionExportacion(
  doc: { tipoDoc?: any; folio?: any; fechaEmision?: string; monedaExportacion?: string; montoMonedaExtranjera?: number; tipoCambioDocumento?: number; pesosDocumento?: number },
  tasaOficial: (moneda: string, fecha: string) => number,
): ConversionExportacion {
  const ref = `${doc.tipoDoc} N° ${doc.folio}`;
  const monto = Number(doc.montoMonedaExtranjera) || 0;
  if (!monto) throw new Error(`La exportación ${ref} no tiene su monto en moneda extranjera: descarga su XML del SII en "Documentos emitidos (XML)" y vuelve a contabilizar. No se generó ningún comprobante.`);
  const moneda = doc.monedaExportacion || 'USD';
  const fecha = String(doc.fechaEmision || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error(`La exportación ${ref} no tiene fecha de emisión válida.`);
  const tc = Number(tasaOficial(moneda, fecha)) || 0;
  if (!tc) throw new Error(`No hay tipo de cambio oficial de ${moneda} publicado para el ${fecha} (ni en los 10 días anteriores). Actualiza los indicadores y vuelve a contabilizar. No se generó ningún comprobante.`);
  return { moneda, montoOriginal: monto, tipoCambio: tc, pesos: Math.round(monto * tc), tipoCambioDocumento: Number(doc.tipoCambioDocumento) || 0, pesosDocumento: Number(doc.pesosDocumento) || 0 };
}
