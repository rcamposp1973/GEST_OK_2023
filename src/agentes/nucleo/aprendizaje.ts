// NÚCLEO DE AGENTES · Aprendizaje desde el contador.
// Cada observación se puede marcar como "correcta" o "no corresponde" (con motivo). Eso:
//  1) evita repetir la misma observación ya explicada, mientras las cifras no cambien;
//  2) mide la precisión de cada control, para mejorarlo o para decidir subir el nivel de autonomía.
// Una observación nunca se esconde: si ya fue revisada, se muestra plegada con quién la revisó y por qué.
import type { Hallazgo } from './tipos';

export type TipoVeredicto = 'CORRECTO' | 'NO_CORRESPONDE';

export interface Veredicto {
  clave: string;
  habilidadId: string;
  habilidadVersion: number;
  /** Cifras y estado del hallazgo cuando se revisó: si cambian, el veredicto deja de aplicar. */
  firma: string;
  veredicto: TipoVeredicto;
  motivo: string;
  periodo: string;
  por: string;
  en: string;
}

export type HallazgoRevisado = Hallazgo & { veredicto?: Veredicto };

export const firmaHallazgo = (h: Hallazgo) =>
  `${h.estado}#` + (h.cifras || []).map(c => `${c.etiqueta}=${Math.round(c.valor)}`).join('|');

/** Id del documento en Firestore (sin "/" ni caracteres reservados). */
export const idVeredicto = (clave: string) => clave.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 400);

/** Une cada hallazgo con el veredicto vigente del contador (misma clave y mismas cifras). */
export function aplicarVeredictos(hs: Hallazgo[], vs: Veredicto[]): HallazgoRevisado[] {
  const porClave = new Map<string, Veredicto>();
  vs.forEach(v => {
    const previo = porClave.get(v.clave);
    if (!previo || previo.en < v.en) porClave.set(v.clave, v);
  });
  return hs.map(h => {
    const v = porClave.get(h.clave);
    return v && v.firma === firmaHallazgo(h) ? { ...h, veredicto: v } : h;
  });
}

export interface PrecisionHabilidad { correctas: number; noCorresponde: number; precision: number | null }

/** Precisión de cada control (en % entero) según lo que marcó el contador. null = aún sin revisiones. */
export function precisionPorHabilidad(vs: Veredicto[]): Record<string, PrecisionHabilidad> {
  const out: Record<string, PrecisionHabilidad> = {};
  vs.forEach(v => {
    const p = out[v.habilidadId] || (out[v.habilidadId] = { correctas: 0, noCorresponde: 0, precision: null });
    if (v.veredicto === 'CORRECTO') p.correctas++; else p.noCorresponde++;
  });
  Object.values(out).forEach(p => {
    const n = p.correctas + p.noCorresponde;
    p.precision = n ? Math.round((p.correctas * 100) / n) : null;
  });
  return out;
}
