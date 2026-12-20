import { contraparteDe } from './resumenPorRut';
import { tipoDocNormalizado } from './rcvDuplicados';

const limpia = (r: any) => String(r || '').replace(/[^0-9kK]/g, '').toUpperCase();
const sinCeros = (f: any) => String(f ?? '').trim().replace(/^0+/, '');

/** Tipo de documento que se lee en una línea de comprobante (columna tipo o glosa). '' si no se sabe. */
function tipoDeLinea(l: any): string {
  const t = String(l.documentType || '').trim().toUpperCase();
  if (t && t !== '9999' && t !== 'OTRO') return tipoDocNormalizado(/HONORAR/.test(t) ? 'BHE' : t);
  const g = String(l.gloss || '');
  if (/\bbhe?\b|\bbh\.|boleta\s*(de\s*)?honorario/i.test(g)) return 'BHE';
  if (/nota\s*de?\s*cr[eé]dito|\bnc\b/i.test(g)) return '61';
  if (/factura/i.test(g)) return /exenta/i.test(g) ? '34' : '33';
  return '';
}

/** ¿La línea habla de ese folio? (columna documento o la glosa: "BH.163", "BHE #163", "Factura 163") */
function lineaDelFolio(l: any, folio: string): boolean {
  if (!folio) return false;
  if (sinCeros(l.documentRef) === folio) return true;
  return new RegExp(`(?:bhe?|bh\\.|folio|factura|fact|n[°º]|#|doc\\.?)\\s*\\.?\\s*#?\\s*0*${folio}\\b`, 'i').test(String(l.gloss || ''));
}

type Registro = { voucherNumber: number | string; fecha: string; glosa: string };

/** Busca un comprobante vigente con una línea del mismo RUT y folio, en el mismo lado (Debe/Haber) y de tipo compatible. */
export function buscarLineaRegistrada(q: { rut: string; folio: string; tipo: string; ladoDebe: boolean }, vouchers: any[], excluir?: (v: any) => boolean): Registro | null {
  const rut = limpia(q.rut), folio = sinCeros(q.folio);
  if (!rut || !folio) return null;
  for (const v of vouchers || []) {
    if (!v || v.anuladoAt || v.status === 'Anulado' || (excluir && excluir(v))) continue;
    for (const l of v.lines || []) {
      if (limpia(l.auxiliaryRut) !== rut) continue;
      const monto = q.ladoDebe ? Number(l.debit) || 0 : Number(l.credit) || 0;
      if (monto <= 0 || !lineaDelFolio(l, folio)) continue;
      const tl = tipoDeLinea(l);
      if (tl && q.tipo && tl !== q.tipo) continue;
      return { voucherNumber: v.voucherNumber, fecha: String(v.date || ''), glosa: String(l.gloss || v.gloss || '') };
    }
  }
  return null;
}

/** Folio de una línea de comprobante: columna documento o, si no, el que trae la glosa ("BH.163", "BHE #163"). */
export function folioDeLinea(l: any): string {
  const ref = sinCeros(l.documentRef);
  if (ref && /^\d+$/.test(ref)) return ref;
  const m = String(l.gloss || '').match(/(?:bhe?|bh\.|folio|factura|fact|n[°º]|#)\s*\.?\s*#?\s*0*(\d{1,10})\b/i);
  return m ? m[1] : '';
}

/** Líneas de comprobantes nuevos (ej. importación Excel) que repiten un documento ya registrado. */
export function lineasYaRegistradas(nuevos: { voucherNumber: any; lines: any[] }[], vouchers: any[]): string[] {
  const out: string[] = [];
  for (const nv of nuevos) for (const l of nv.lines || []) {
    const folio = folioDeLinea(l);
    if (!l.auxiliaryRut || !folio) continue;
    const ladoDebe = (Number(l.debit) || 0) > 0;
    const r = buscarLineaRegistrada({ rut: l.auxiliaryRut, folio, tipo: tipoDeLinea(l), ladoDebe }, vouchers);
    if (r) out.push(`Comprobante N° ${nv.voucherNumber}: RUT ${l.auxiliaryRut} documento ${folio} ya está en el comprobante N° ${r.voucherNumber} ("${r.glosa}")`);
  }
  return out;
}

/**
 * Busca si el documento del RCV ya está registrado en OTRO comprobante (vigente) del mismo RUT y folio,
 * en el mismo lado de la cuenta por pagar/cobrar. Evita el doble registro (ej. honorarios importados
 * desde Excel y luego contabilizados de nuevo desde el RCV).
 */
export function buscarRegistroPrevio(docItem: any, vouchers: any[]): Registro | null {
  if (/RESUMEN/i.test(String(docItem.folio))) return null;
  const tipo = tipoDocNormalizado(docItem.tipoDoc || docItem.tipoDocumento);
  const esNC = tipo === '61' || tipo === '112';
  const ladoDebe = (docItem.tipoRegistro === 'Venta') !== esNC; // venta: deudor al Debe; compra/honorarios: proveedor al Haber
  return buscarLineaRegistrada({ rut: contraparteDe(docItem).rut, folio: String(docItem.folio ?? ''), tipo, ladoDebe }, vouchers,
    v => (docItem.voucherId && v.id === docItem.voucherId) || (v.rcvDocId && v.rcvDocId === docItem.id));
}
