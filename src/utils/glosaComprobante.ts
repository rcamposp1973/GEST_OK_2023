// Glosa de los comprobantes que se generan desde el RCV, con el formato del contador:
//   CONCEPTO / SIGLA.FOLIO - RAZÓN SOCIAL      ej.: ARTS DE ASEO / F.37933 - PH SOLUCIONES SPA
// El concepto es la "Glosa sugerida" de la ficha del auxiliar; si no tiene, COMPRA, VENTA u HONORARIOS.
// Todas las líneas del comprobante llevan la misma glosa.

const SIGLAS: Record<string, string> = {
  '30': 'F', '33': 'F', '32': 'FE', '34': 'FE', '45': 'FC', '46': 'FC',
  '55': 'ND', '56': 'ND', '60': 'NC', '61': 'NC',
  '35': 'BOL', '38': 'BOL', '39': 'BOL', '41': 'BOL',
  '70': 'BH', '71': 'BTE', BHE: 'BH', BTE: 'BTE', '900': 'BH', '901': 'BH',
  '914': 'DIN', '110': 'FEX', '111': 'NDEX', '112': 'NCEX', '50': 'GD', '52': 'GD',
};

/** Sigla del documento para la glosa (F, FE, FC, NC, ND, BH, BOL, DIN…). Si no se conoce, el código tal cual. */
export function siglaDocumento(tipoDoc: unknown, tipoRegistro?: string): string {
  const t = String(tipoDoc ?? '').trim().toUpperCase();
  if (SIGLAS[t]) return SIGLAS[t];
  if (tipoRegistro === 'Honorarios') return 'BH';
  return t || 'DOC';
}

export function conceptoPorDefecto(tipoRegistro?: string): string {
  return tipoRegistro === 'Venta' ? 'VENTA' : tipoRegistro === 'Honorarios' ? 'HONORARIOS' : 'COMPRA';
}

export function glosaComprobante(p: { concepto?: string; tipoDoc: unknown; folio: unknown; nombre?: string; tipoRegistro?: string }): string {
  const concepto = String(p.concepto || '').trim() || conceptoPorDefecto(p.tipoRegistro);
  const folio = String(p.folio ?? '').trim();
  const doc = `${siglaDocumento(p.tipoDoc, p.tipoRegistro)}.${folio}`;
  const nombre = String(p.nombre || '').trim();
  return `${concepto} / ${doc}${nombre ? ` - ${nombre}` : ''}`.replace(/\s+/g, ' ').trim();
}

/** Concepto de la glosa según el auxiliar y el lado del documento.
 *  Ventas: la "Glosa ventas"; si no tiene, la glosa sugerida solo si el auxiliar es cliente (no de un proveedor o "Ambos").
 *  Compras y honorarios: la glosa sugerida (en un "Ambos" es la de compras). */
export function conceptoAuxiliar(aux: { role?: string; defaultGloss?: string; defaultGlossVentas?: string } | null | undefined, tipoRegistro?: string): string {
  if (!aux) return '';
  const rol = aux.role || 'Deudor';
  const esCliente = rol === 'Deudor' || rol === 'Deudores Varios';
  if (tipoRegistro === 'Venta') return (aux.defaultGlossVentas || '').trim() || (esCliente ? (aux.defaultGloss || '').trim() : '');
  return (aux.defaultGloss || '').trim();
}
