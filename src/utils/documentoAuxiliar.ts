// Tipo y número del documento de una línea contable, y clase de auxiliar de una cuenta (compartido por las pantallas de auxiliares).
import type { ChartOfAccount } from '../types';

export const formatAuxDocType = (dt: string): string => {
  if (dt === '33') return 'Factura (33)';
  if (dt === '34') return 'Factura Exenta (34)';
  if (dt === '39') return 'Boleta (39)';
  if (dt === '41') return 'Boleta Exenta (41)';
  if (dt === '46') return 'Factura Compra (46)';
  if (dt === '56') return 'Nota Débito (56)';
  if (dt === '61') return 'Nota Crédito (61)';
  if (dt === 'BHE' || dt === '70') return 'Boleta Honorarios (BHE)';
  if (dt === 'NOMINA') return 'Nómina';
  if (dt === '9999' || dt === 'OTRO') return 'Doc. Interno';
  return dt;
};

export function parseDocRef(
  refStr: string, 
  defaultVoucherNum?: number | string,
  lineDocType?: string,
  gloss?: string,
  accCategory?: string
): { docType: string; docNumber: string } {
  const clean = (refStr || '').trim();
  const cleanGloss = (gloss || '').trim();
  const cleanLineDocType = (lineDocType || '').trim().toUpperCase();

  // 1. Prioritize lineDocType if defined on the voucher line
  let docType = '';
  if (cleanLineDocType) {
    if (cleanLineDocType === '33' || cleanLineDocType.includes('FACTURA') || cleanLineDocType === 'FAC') {
      docType = cleanLineDocType.includes('EXENTA') ? '34' : '33';
    } else if (cleanLineDocType === '34' || cleanLineDocType.includes('EXENTA') || cleanLineDocType === 'FE') {
      docType = '34';
    } else if (cleanLineDocType === 'BHE' || cleanLineDocType === '70' || cleanLineDocType.includes('HONORAR')) {
      docType = 'BHE';
    } else if (cleanLineDocType === '61' || cleanLineDocType.includes('CREDITO') || cleanLineDocType.includes('CRÉDITO') || cleanLineDocType === 'NC') {
      docType = '61';
    } else if (cleanLineDocType === '56' || cleanLineDocType.includes('DEBITO') || cleanLineDocType.includes('DÉBITO') || cleanLineDocType === 'ND') {
      docType = '56';
    } else if (cleanLineDocType === '39' || cleanLineDocType.includes('BOLETA') || cleanLineDocType === 'BOL') {
      docType = '39';
    } else if (cleanLineDocType === '41') {
      docType = '41';
    } else if (cleanLineDocType === '46') {
      docType = '46';
    } else if (cleanLineDocType === 'NOMINA') {
      docType = 'NOMINA';
    } else if (cleanLineDocType === '9999' || cleanLineDocType === 'OTRO' || cleanLineDocType.includes('INTERNO')) {
      docType = '';
    } else {
      const d = cleanLineDocType.replace(/\D/g, '');
      if (d) docType = d;
    }
  }

  // 2. Detection from gloss first if refStr is generic (like Doc. Interno, OTRO, BANCO, S/N)
  const isGenericRef = !clean || /^(?:doc(?:umento)?\.?\s*interno|otro|banco|s\/n|sn|9999|sin\s*documento|\d+)$/i.test(clean);

  if (!docType && cleanGloss) {
    if (/factura\s*exenta/i.test(cleanGloss)) {
      docType = '34';
    } else if (/factura|fac\b|dte\s*33/i.test(cleanGloss)) {
      docType = '33';
    } else if (/boleta\s*honorario|\bbhe\b/i.test(cleanGloss)) {
      docType = 'BHE';
    } else if (/nota\s*de?\s*cr[eé]dito|\bnc\b/i.test(cleanGloss)) {
      docType = '61';
    } else if (/nota\s*de?\s*d[eé]bito|\bnd\b/i.test(cleanGloss)) {
      docType = '56';
    }
  }

  // 3. Detection from refStr
  if (!docType && clean) {
    if (/boleta\s*honorario/i.test(clean) || /\bbhe\b/i.test(clean) || /\bbhr\b/i.test(clean)) {
      docType = 'BHE';
    } else {
      const dteTypeMatch = clean.match(/(?:tipo\s*doc|doc|dte|nc|nd)?\s*\b(33|34|39|41|46|56|61|110)\b/i);
      if (dteTypeMatch) {
        docType = dteTypeMatch[1];
      } else if (/factura\s*exenta/i.test(clean) || /fe\b/i.test(clean)) {
        docType = '34';
      } else if (/factura/i.test(clean) || /fac\b/i.test(clean)) {
        docType = '33';
      } else if (/boleta/i.test(clean) || /bol\b/i.test(clean)) {
        docType = '39';
      } else if (/nota\s*de?\s*cr[eé]dito/i.test(clean) || /\bnc\b/i.test(clean)) {
        docType = '61';
      } else if (/nota\s*de?\s*d[eé]bito/i.test(clean) || /\bnd\b/i.test(clean)) {
        docType = '56';
      } else if (/n[oó]mina/i.test(clean)) {
        docType = 'NOMINA';
      }
    }
  }

  // 4. Sin tipo en la línea, la glosa ni la referencia: no se inventa (antes se asumía "Factura 33").
  //    Quien llama lo busca en el RCV por RUT y folio; si no está, queda como "Otro / sin tipo".
  if (!docType) docType = 'SIN_TIPO';

  // Extract document number
  let docNumber = defaultVoucherNum ? String(defaultVoucherNum) : '1';

  if (isGenericRef && cleanGloss) {
    const glossNumMatch = cleanGloss.match(/(?:factura|fac|f\.|dte|boleta|bhe|n[oó]mina|doc\.?|folio|n°|nº|#)\s*:?\s*(\d+)/i)
      || cleanGloss.match(/\b(\d{2,10})\b/);
    if (glossNumMatch) {
      docNumber = glossNumMatch[1];
    }
  }

  if (docNumber === '1' || docNumber === String(defaultVoucherNum)) {
    const numMatch = clean.match(/(?:n°|#|nº|folio|num|nro\.?|doc\.?)\s*:?\s*(\d+)/i) 
      || clean.match(/\b(\d+)\b(?!.*\b\d+\b)/)
      || cleanGloss.match(/(?:n°|#|nº|folio|num|nro\.?|factura)\s*:?\s*(\d+)/i);

    if (numMatch) {
      docNumber = numMatch[1];
    } else {
      const digits = clean.replace(/[^0-9]/g, '');
      if (digits) {
        docNumber = digits;
      } else if (clean && !isGenericRef) {
        docNumber = clean;
      }
    }
  }

  return { docType, docNumber };
}

/**
 * Categoriza una cuenta contable en una de las 5 naturalezas de auxiliares
 */
export function getAccountAuxiliaryCategory(
  accCode: string, 
  accName: string, 
  accObj?: ChartOfAccount
): 'DEUDOR' | 'ACREEDOR' | 'PERSONAL' | 'DEUDOR_VARIO' | 'ACREEDOR_VARIO' | 'OTRO' {
  // 0. Clasificación definida por el contador en el plan de cuentas (manda sobre cualquier deducción)
  switch (accObj?.auxiliaryClass) {
    case 'CLIENTE': return 'DEUDOR';
    case 'PROVEEDOR': return 'ACREEDOR';
    case 'EMPLEADO': return 'PERSONAL';
    case 'HONORARIO': return (accCode || '').trim().startsWith('1') ? 'DEUDOR_VARIO' : 'ACREEDOR';
    case 'DEUDOR_VARIO': return 'DEUDOR_VARIO';
    case 'ACREEDOR_VARIO': return 'ACREEDOR_VARIO';
  }

  const code = (accCode || '').trim().replace(/[^0-9]/g, '');
  const rawCode = (accCode || '').trim();
  const name = (accName || '').toLowerCase();
  const esActivo = rawCode.startsWith('1');

  // Deducción automática: PRIMERO por el nombre (los códigos cambian de un plan a otro) y recién después por el código.
  // 1. Empleados / Personal
  if (/trabajador|empleado|personal|sueldo|remuneracion|remuneración|finiquito|gratificacion|gratificación|vacaciones/.test(name)) {
    return 'PERSONAL';
  }
  // 2. Honorarios: son terceros prestadores de servicios, no empleados
  if (name.includes('honorario')) return esActivo ? 'DEUDOR_VARIO' : 'ACREEDOR';
  // 3. Clientes / Proveedores por nombre
  // (un anticipo A proveedores es plata que nos deben; un anticipo DE clientes es plata que debemos)
  if (name.includes('cliente') || name.includes('deudores por venta') || name.includes('facturas por cobrar')) return esActivo ? 'DEUDOR' : 'ACREEDOR_VARIO';
  if (name.includes('proveedor') || name.includes('facturas por pagar') || name.includes('factura por pagar') || name.includes('acreedores comerciales')) return esActivo ? 'DEUDOR_VARIO' : 'ACREEDOR';
  // 4. Varios por nombre
  if (name.includes('deudores varios') || name.includes('otros deudores') || name.includes('prestamo tercero') || (name.includes('socio') && esActivo)) return 'DEUDOR_VARIO';
  if (
    name.includes('acreedores varios') || name.includes('otros acreedores') || name.includes('instituciones previsionales') ||
    name.includes('afp') || name.includes('isapre') || name.includes('fonasa') || name.includes('previred') ||
    name.includes('banco') || (name.includes('socio') && rawCode.startsWith('2')) || name.includes('tgr') || name.includes('tesoreria')
  ) return 'ACREEDOR_VARIO';

  // 5. Por código (solo cuando el nombre no dijo nada)
  if (rawCode.startsWith('2103') || rawCode.startsWith('2.1.03')) return 'PERSONAL';
  if (code.startsWith('1102') || code.startsWith('1103') || code.startsWith('1104') || rawCode.startsWith('1.1.02') || rawCode.startsWith('1.1.03') || rawCode.startsWith('1.1.04')) return 'DEUDOR';
  if (code.startsWith('2101') || code.startsWith('2102') || rawCode.startsWith('2.1.01') || rawCode.startsWith('2.1.02')) return 'ACREEDOR';
  if (code.startsWith('1105') || code.startsWith('1106') || code.startsWith('1107') || code.startsWith('1108') || rawCode.startsWith('1.1.05') || rawCode.startsWith('1.1.06')) return 'DEUDOR_VARIO';
  if (code.startsWith('2104') || code.startsWith('2105') || code.startsWith('2106') || code.startsWith('2107') || rawCode.startsWith('2.1.04') || rawCode.startsWith('2.1.05')) return 'ACREEDOR_VARIO';

  return esActivo ? 'DEUDOR' : 'ACREEDOR';
}
