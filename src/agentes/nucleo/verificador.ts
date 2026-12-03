// NÚCLEO DE AGENTES · Verificador: la barrera contra datos inventados.
// Todo lo que un agente muestre pasa por aquí. Esta regla no depende del modelo de IA que se use hoy o en 10 años:
// si una cifra no se puede respaldar con los datos de Gest_OK, no se muestra.
import type { Cifra, Hallazgo } from './tipos';

/** Problemas de forma de un hallazgo (vacío = válido). */
export function problemasHallazgo(h: Hallazgo): string[] {
  const p: string[] = [];
  if (!h.habilidadId || !h.clave) p.push('sin identificación');
  if (!h.titulo?.trim()) p.push('sin título');
  for (const c of h.cifras || []) {
    if (!Number.isFinite(c.valor)) p.push(`cifra "${c.etiqueta}" no es un número`);
    else if (Math.round(c.valor) !== c.valor) p.push(`cifra "${c.etiqueta}" con decimales`);
    if (!c.fuente?.trim()) p.push(`cifra "${c.etiqueta}" sin fuente`);
  }
  if ((h.estado === 'OBSERVACION' || h.estado === 'DIFERENCIA') && !(h.evidencia || []).length && !(h.cifras || []).length)
    p.push('observación sin evidencia ni cifras');
  if (h.estado === 'SIN_DATOS' && !h.detalle?.trim()) p.push('no dice qué dato falta');
  return p;
}

/** Deja pasar solo hallazgos verificables. Los que fallan no se esconden: se informan como "sin datos" con el motivo. */
export function verificarHallazgos(hs: Hallazgo[]): Hallazgo[] {
  return hs.map(h => {
    const p = problemasHallazgo(h);
    if (!p.length) return h;
    return {
      ...h, estado: 'SIN_DATOS', cifras: [], evidencia: [],
      detalle: `El control no entregó un resultado verificable (${p.join('; ')}). No se muestra ninguna cifra.`,
    } as Hallazgo;
  });
}

/** Números escritos en un texto (formato chileno: 1.234.567, -45.000, $ 12.300). */
export function numerosEnTexto(texto: string): number[] {
  const out: number[] = [];
  const re = /-?\$?\s?\d{1,3}(?:\.\d{3})+|-?\$?\s?\d+/g;
  for (const m of texto.match(re) || []) {
    const n = Number(m.replace(/[$\s.]/g, ''));
    if (Number.isFinite(n)) out.push(Math.abs(n));
  }
  return out;
}

/**
 * Verifica un texto redactado (por una persona o por un modelo de IA) contra los hallazgos:
 * todo número de 2 o más dígitos debe aparecer en las cifras, títulos, detalles o evidencias. Si no, se rechaza.
 */
export function verificarTextoContraHallazgos(texto: string, hs: Hallazgo[]): { ok: boolean; noRespaldados: number[] } {
  const permitidos = new Set<number>();
  const agregar = (c: Cifra) => permitidos.add(Math.abs(c.valor));
  for (const h of hs) {
    (h.cifras || []).forEach(agregar);
    [h.titulo, h.detalle, ...(h.evidencia || []).map(e => e.ref), h.clave].forEach(t => numerosEnTexto(t || '').forEach(n => permitidos.add(n)));
  }
  const noRespaldados = [...new Set(numerosEnTexto(texto).filter(n => n >= 10 && !permitidos.has(n)))];
  return { ok: noRespaldados.length === 0, noRespaldados };
}
