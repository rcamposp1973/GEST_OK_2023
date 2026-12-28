import { auth } from '../lib/firebase';

// Base común · Conector SII: la ÚNICA puerta de Gest_OK hacia el SII desde las pantallas.
// Todo pasa por /api/sii/portal. El servidor resuelve las claves cifradas, elige la cuenta (empresa o representante),
// bloquea firmar o emitir y, sólo para el RCV, usa SimpleAPI como respaldo si el SII no responde.
// Ninguna pantalla debe llamar al SII ni a SimpleAPI por otro camino.

export type AccionSii = 'datos' | 'rcv' | 'f29' | 'xml' | 'bhe_pdf' | 'factura_preview' | 'factura_emitir' | 'acuse';

export interface PeticionSii {
  studyId: string;
  companyId: string;
  year?: number;
  month?: number;
  origen?: 'emitidos' | 'recibidos';
  [otro: string]: any;
}

/** Llamada genérica al conector SII. Siempre devuelve un objeto con `success`, nunca lanza. */
export async function consultarSii(accion: AccionSii, p: PeticionSii): Promise<any> {
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) return { success: false, error: 'Sesión expirada. Vuelve a iniciar sesión.' };
  try {
    const r = await fetch('/api/sii/portal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ ...p, accion }),
    });
    const data = await r.json().catch(() => null);
    return data || { success: false, error: `El servidor no respondió correctamente (HTTP ${r.status}).` };
  } catch (e: any) {
    return { success: false, error: `No se pudo conectar con el servidor: ${e?.message || e}` };
  }
}

/** Ficha de la empresa en Mi SII (razón social, actividades, direcciones, unidad del SII). */
export const siiDatosEmpresa = (p: PeticionSii) => consultarSii('datos', p);
/** RCV del período: ventas, compras y honorarios recibidos. Respaldo SimpleAPI en el servidor. */
export const siiRcv = (p: PeticionSii & { year: number; month: number }) => consultarSii('rcv', p);
/** F29 presentados. */
export const siiF29 = (p: PeticionSii) => consultarSii('f29', p);
/** XML de documentos emitidos o recibidos del período (se guardan en Gest_OK). */
export const siiXml = (p: PeticionSii & { year: number; month: number; origen: 'emitidos' | 'recibidos' }) => consultarSii('xml', p);
/** PDF (con su glosa) de las boletas de honorarios recibidas, de `month` a `monthHasta`. Las nulas no se bajan. */
export const siiBhePdf = (p: PeticionSii & { year: number; month: number; monthHasta?: number }) => consultarSii('bhe_pdf', p);
/** Vista previa oficial de una factura en el facturador gratuito (no emite). */
export const siiFacturaVistaPrevia = (p: PeticionSii) => consultarSii('factura_preview', p);
/** EMITE una factura en el facturador gratuito del SII. Irreversible: solo con la confirmación expresa del usuario para ese documento. */
export const siiFacturaEmitir = (p: PeticionSii & { idEmision: string; confirmacion: { texto: 'EMITIR'; total: number; receptorRut: string; permitirDuplicado?: boolean } }) => consultarSii('factura_emitir', p);
/** Compras por aceptar o reclamar (al día de hoy) y estado de las ventas del período. Solo lectura: no acepta ni reclama. */
export const siiAcuse = (p: PeticionSii & { year: number; month: number }) => consultarSii('acuse', p);
