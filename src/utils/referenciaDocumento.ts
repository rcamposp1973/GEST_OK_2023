// Referencias de documento en formato estándar: código SII + folio.
// En los comprobantes la referencia se guarda en un solo texto y hoy viene escrita de muchas formas
// ("33 #23040", "FACTURA N° 323", "DTE 33 N° 56 #199", "NOTA CRÉDITO N° 369", "BHE #14").
// Este módulo reconoce el tipo y el folio SIN inventar: si no está seguro, deja la referencia tal cual.

/** Códigos de tipo de documento (SII) que el sistema reconoce. */
export const TIPOS_DOCUMENTO: Record<string, string> = {
  '30': 'Factura', '32': 'Factura no afecta o exenta', '33': 'Factura electrónica', '34': 'Factura no afecta o exenta electrónica',
  '35': 'Boleta', '38': 'Boleta exenta', '39': 'Boleta electrónica', '41': 'Boleta exenta electrónica',
  '40': 'Liquidación factura', '43': 'Liquidación factura electrónica', '45': 'Factura de compra', '46': 'Factura de compra electrónica',
  '48': 'Comprobante de pago electrónico', '50': 'Guía de despacho', '52': 'Guía de despacho electrónica',
  '55': 'Nota de débito', '56': 'Nota de débito electrónica', '60': 'Nota de crédito', '61': 'Nota de crédito electrónica',
  '70': 'Boleta de honorarios electrónica', '71': 'Boleta de prestación de servicios de terceros electrónica',
  '101': 'Factura de exportación', '104': 'Nota de débito de exportación', '106': 'Nota de crédito de exportación',
  '110': 'Factura de exportación electrónica', '111': 'Nota de débito de exportación electrónica', '112': 'Nota de crédito de exportación electrónica',
  '914': 'Declaración de ingreso (DIN)',
};

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

// Palabras → código. El orden importa: lo más específico primero.
const POR_NOMBRE: [RegExp, string][] = [
  [/^NOTA\s+(?:DE\s+)?CREDITO\s+(?:DE\s+)?EXPORTACION(?:\s+ELECTRONICA)?$/, '112'],
  [/^NOTA\s+(?:DE\s+)?DEBITO\s+(?:DE\s+)?EXPORTACION(?:\s+ELECTRONICA)?$/, '111'],
  [/^FACTURA\s+(?:DE\s+)?EXPORTACION(?:\s+ELECTRONICA)?$/, '110'],
  [/^(?:NOTA\s+(?:DE\s+)?CREDITO|NC)(?:\s+ELECTRONICA)?$/, '61'],
  [/^(?:NOTA\s+(?:DE\s+)?DEBITO|ND)(?:\s+ELECTRONICA)?$/, '56'],
  [/^FACTURA\s+(?:DE\s+)?COMPRA(?:\s+ELECTRONICA)?$/, '46'],
  [/^FACTURA\s+(?:NO\s+AFECTA|EXENTA)(?:\s+O\s+EXENTA)?(?:\s+ELECTRONICA)?$/, '34'],
  [/^(?:FACTURA(?:\s+ELECTRONICA)?|FACT|FE)$/, '33'],
  [/^(?:BOLETA\s+(?:DE\s+)?(?:PRESTACION\s+(?:DE\s+)?SERVICIOS\s+(?:DE\s+)?)?TERCEROS(?:\s+ELECTRONICA)?|BTE)$/, '71'],
  [/^(?:BOLETA\s+(?:DE\s+)?HONORARIOS(?:\s+ELECTRONICA)?|BHE|BEH|BH)$/, '70'],
  [/^(?:GUIA\s+(?:DE\s+)?DESPACHO(?:\s+ELECTRONICA)?|GD)$/, '52'],
  [/^(?:DECLARACION\s+(?:DE\s+)?INGRESO|DIN)$/, '914'],
  [/^BOLETA(?:\s+ELECTRONICA)?$/, '39'],
];

export interface ReferenciaNormalizada { tipo: string; folio: string; reconocida: boolean }

/** Separa una referencia guardada en código SII y folio. Si no la reconoce con seguridad: tipo vacío y folio = texto original. */
export function normalizarReferencia(ref: any): ReferenciaNormalizada {
  const original = ref === undefined || ref === null ? '' : String(ref).trim();
  const nada = { tipo: '', folio: original, reconocida: false };
  if (!original) return nada;
  const t = sinTildes(original.toUpperCase()).replace(/^[´'`]+/, '').replace(/\s+/g, ' ').trim();
  const NUM = String.raw`(?:N[°º]|NRO\.?|NUM\.?|#)?\s*#?\s*(\d+)`;

  // "DTE 33 N° 56 #199": el tipo real es el segundo código
  let m = t.match(new RegExp(String.raw`^DTE\s+(\d{2,3})\s+N[°º]\s*(\d{2,3})\s*#\s*(\d+)$`));
  if (m && TIPOS_DOCUMENTO[m[2]]) return { tipo: m[2], folio: m[3], reconocida: true };
  // "DTE 33 N° 33 731"
  m = t.match(new RegExp(String.raw`^DTE\s+(\d{2,3})\s+N[°º]\s*(\d{2,3})\s+(\d+)$`));
  if (m && m[1] === m[2] && TIPOS_DOCUMENTO[m[2]]) return { tipo: m[2], folio: m[3], reconocida: true };
  // "DTE 33 #123", "DTE 33 N° 123"
  m = t.match(new RegExp(String.raw`^DTE\s+(\d{2,3})\s+${NUM}$`));
  if (m && TIPOS_DOCUMENTO[m[1]]) return { tipo: m[1], folio: m[2], reconocida: true };
  // "33 #23040", "33# 55144", "33 23040", "33 N° 23040"
  m = t.match(/^(\d{2,3})(?:\s*#\s*|\s+N[°º]\s*|\s+)(\d+)$/);
  if (m && TIPOS_DOCUMENTO[m[1]]) return { tipo: m[1], folio: m[2], reconocida: true };
  // "FACTURA N° 323", "NOTA DE CRÉDITO N° 369", "BHE #14", "BOLETA HONORARIOS N° 1"
  m = t.match(new RegExp(String.raw`^([A-Z][A-Z .]*?)\s*${NUM}$`));
  if (m) {
    const nombre = m[1].replace(/\./g, '').replace(/\s+(?:N|NRO|NUM)$/, '').trim();
    const hit = POR_NOMBRE.find(([re]) => re.test(nombre));
    if (hit) return { tipo: hit[1], folio: m[2], reconocida: true };
  }
  return nada;
}

/** Quita marcas sueltas al inicio que vienen de otros sistemas o de Excel (´ ' `). */
export function limpiarReferencia(ref: any): string {
  return (ref === undefined || ref === null ? '' : String(ref)).replace(/^[\s´'`]+/, '').replace(/\s+/g, ' ').trim();
}

/**
 * Separa CUALQUIER referencia en tipo y folio, con un solo criterio:
 * 1. Documento reconocido → código SII + número ("FACTURA N° 323" → 33 | 323; "BHE #14" → 70 | 14).
 * 2. Palabra seguida de un número → esa palabra es el tipo ("OTRO 2025" → OTRO | 2025; "NÓMINA N° 1" → NÓMINA | 1).
 *    Si la palabra es un tipo de documento conocido, se usa su código ("BH 001 APLICA PAGOS" → 70 | 001 APLICA PAGOS).
 * 3. Lo demás (solo un número, un código de banco, un texto) → tipo vacío y el texto limpio en el folio.
 */
export function separarReferencia(ref: any): ReferenciaNormalizada {
  const limpia = limpiarReferencia(ref);
  if (!limpia) return { tipo: '', folio: '', reconocida: false };
  const n = normalizarReferencia(limpia);
  if (n.reconocida) return n;
  const m = limpia.match(/^([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,12})\.?\s*(?:N[°º]\.?|NRO\.?|#)?\s*#?\s*(\d.*)$/);
  if (m) {
    const palabra = m[1].toUpperCase();
    const hit = POR_NOMBRE.find(([re]) => re.test(sinTildes(palabra)));
    return { tipo: hit ? hit[1] : palabra, folio: m[2].trim(), reconocida: false };
  }
  return { tipo: '', folio: limpia, reconocida: false };
}

/** Une tipo y folio en el formato que se guarda: "33 #23040" para documentos SII, "OTRO 2025" para lo demás. */
export function unirReferencia(tipo: any, folio: any): string {
  const t = limpiarReferencia(tipo).toUpperCase(), f = limpiarReferencia(folio);
  if (!t) return f;
  if (!f) return t;
  if (TIPOS_DOCUMENTO[t] && /^\d+$/.test(f)) return `${t} #${f}`;
  return `${t} ${f}`;
}

/** Forma estándar en que se guarda una referencia. */
export function referenciaEstandar(ref: any): string {
  const n = separarReferencia(ref);
  return unirReferencia(n.tipo, n.folio);
}
