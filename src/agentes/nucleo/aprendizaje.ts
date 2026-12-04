// NÚCLEO DE AGENTES · Aprendizaje desde el contador.
// Cada observación se puede marcar como "correcta" o "no corresponde" (con motivo). Eso:
//  1) evita repetir la misma observación ya explicada, mientras las cifras no cambien;
//  2) mide la precisión de cada control, para mejorarlo o para decidir subir el nivel de autonomía.
// Una observación nunca se esconde: si ya fue revisada, se muestra plegada con quién la revisó y por qué.
import type { ContextoRevision, Descarte, Evidencia, Hallazgo } from './tipos';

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

// ── Aprendizaje por elemento ─────────────────────────────────────────────────────────────────────────────────
// El contador puede descartar un elemento concreto (una partida, un RUT, un calce sugerido) con su motivo.
// El agente lo recuerda en todos los meses: deja de contarlo, pero dice cuántos descartó y se pueden volver a considerar.

export const claveDescarte = (habilidadId: string, clave: string) => `${habilidadId}#${clave}`;
export const idDescarte = (habilidadId: string, clave: string) => 'd_' + idVeredicto(claveDescarte(habilidadId, clave));

export function estaDescartado(c: ContextoRevision, habilidadId: string, clave?: string): boolean {
  return !!clave && !!c.descartados?.has(claveDescarte(habilidadId, clave));
}

/** Separa los elementos vigentes de los descartados por el contador. */
export function separarDescartados<T>(c: ContextoRevision, habilidadId: string, items: T[], clave: (x: T) => string): { vigentes: T[]; descartados: T[] } {
  const vigentes: T[] = [], descartados: T[] = [];
  items.forEach(x => (estaDescartado(c, habilidadId, clave(x)) ? descartados : vigentes).push(x));
  return { vigentes, descartados };
}

/** Frase para el detalle: deja constancia de lo descartado (nunca se esconde). */
export const notaDescartados = (n: number) => (n ? ` ${n} elemento(s) descartado(s) antes por el contador no se cuentan (se ven en "Lo que aprendieron").` : '');

export const descarteDe = (habilidadId: string, e: Evidencia, motivo: string, por: string): Descarte =>
  ({ habilidadId, clave: e.clave!, motivo, por, en: new Date().toISOString(), ref: e.ref });
