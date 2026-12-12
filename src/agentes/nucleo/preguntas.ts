// Preguntas escritas a los agentes. Sin IA: se buscan las habilidades que ya responden la pregunta.
// Si ninguna la responde, la pregunta se guarda SIN datos de la empresa (sin RUT, montos, folios ni correos)
// para que el Coordinador (estudio maestro) la enseñe. Lo que se comparte entre estudios es el tema, nunca los datos.
import type { Habilidad, IdAgente } from './tipos';

const PALABRAS_VACIAS = new Set(('a al algo como con cual cuales cuando de del el ella en entre es esta este esto hay la las le lo los mas me mi mis muy no nos o para pero por porque que se si sin sobre su sus te tiene tu un una uno unos y ya yo puedo puede debo debe hacer revisar revisa revise saber quiero necesito como donde cuanto cuanta favor').split(' '));

const SIGLAS = new Set(['iva', 'f29', 'f22', 'res19', 'rcv', 'afp', 'ppm', 'sii', 'xml', 'dte', 'bhe', 'lre', 'rut', 'dj', 'rli', 'rai', 'sac', 'rex', 'isl', 'sis', 'afc']);

export const normalizar = (t: string) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Quita de la pregunta todo dato que identifique a la empresa: RUT, correos, montos, folios y números largos. */
export function limpiarPregunta(texto: string): string {
  return String(texto || '')
    .replace(/\b\d{1,2}\.?\d{3}\.?\d{3}-?[\dkK]\b/g, '[RUT]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[correo]')
    .replace(/\$\s?[\d.,]+/g, '[monto]')
    .replace(/\b\d{1,3}(\.\d{3})+(,\d+)?\b/g, '[monto]')
    .replace(/\b\d{4,}\b/g, n => (/^(19|20)\d{2}$/.test(n) ? n : '[número]'))
    .replace(/\s+/g, ' ').trim().slice(0, 500);
}

/** Raíces de las palabras con contenido (6 letras), para comparar sin importar plurales ni conjugaciones. */
export function raices(texto: string): string[] {
  const t = normalizar(texto)
    .replace(/formulario\s*(n[°º.]?\s*)?29\b/g, ' f29 ').replace(/\bf\.?\s?29\b/g, ' f29 ')
    .replace(/formulario\s*(n[°º.]?\s*)?22\b/g, ' f22 ').replace(/\bf\.?\s?22\b/g, ' f22 ')
    .replace(/\bres(olucion)?\.?\s*(ex\.?\s*)?(n[°º.]?\s*)?19\b/g, ' res19 ')
    .replace(/\bvenc(e|en|era|eran|ido|idos|ida|idas|er)\b/g, ' vencimiento ');
  return [...new Set(t.replace(/\[[^\]]*\]/g, ' ').split(/[^a-z0-9ñ]+/)
    .filter(w => (SIGLAS.has(w) || (w.length >= 4 && !PALABRAS_VACIAS.has(w))) && !/^(revis|verific|control|chequ|consult|pregunt)/.test(w)).map(w => w.slice(0, 6)))];
}

/** Firma del tema: agrupa preguntas iguales o casi iguales de distintos estudios. */
export function temaDePregunta(texto: string): string {
  return raices(texto).sort().slice(0, 6).join(' ') || normalizar(texto).slice(0, 40);
}

export interface Coincidencia { habilidad: Habilidad; puntaje: number }

/** Habilidades que ya cubren la pregunta: al menos 2 palabras distintas en común con su nombre y descripción
 *  (las del nombre pesan doble). */
export function buscarHabilidades(texto: string, habilidades: Habilidad[], minimo = 3): Coincidencia[] {
  const r = raices(texto);
  if (!r.length) return [];
  return habilidades.map(h => {
    const hr = new Set(raices(`${h.nombre} ${h.descripcion}`));
    const enNombre = new Set(raices(h.nombre));
    const comunes = r.filter(w => hr.has(w));
    const puntaje = comunes.reduce((s, w) => s + (enNombre.has(w) ? 2 : 1), 0);
    // Una sigla que está en el nombre de la habilidad (F29, IVA, RCV…) basta por sí sola
    const siglaEnNombre = comunes.some(w => SIGLAS.has(w) && enNombre.has(w));
    return { habilidad: h, puntaje: siglaEnNombre ? Math.max(puntaje, minimo) : puntaje, distintas: siglaEnNombre ? 2 : comunes.length };
  }).filter(x => x.puntaje >= minimo && x.distintas >= Math.min(2, r.length)).map(({ habilidad, puntaje }) => ({ habilidad, puntaje })).sort((a, b) => b.puntaje - a.puntaje).slice(0, 3);
}

/** Agente que debería aprender la pregunta, por palabras clave (si no se reconoce, el Revisor). */
export function agenteSugerido(texto: string, habilidades: Habilidad[]): IdAgente {
  const top = buscarHabilidades(texto, habilidades)[0];
  if (top) return top.habilidad.agente;
  const t = normalizar(texto);
  if (/(f29|iva|impuesto|renta|ddjj|previred|retencion|honorario|sii|tributari|ppm)/.test(t)) return 'tributario';
  if (/(banco|cartola|pago|cobro|conciliac|caja|cheque)/.test(t)) return 'tesoreria';
  if (/(factura|compra|venta|rcv|xml|documento|registr)/.test(t)) return 'registro';
  return 'revisor';
}

export type EstadoPregunta = 'SIN_RESPUESTA' | 'RESPONDIDA' | 'DESCARTADA';
export interface PreguntaAgente {
  id?: string;
  texto: string;            // ya limpio, sin datos
  tema: string;
  agente: IdAgente;
  estado: EstadoPregunta;
  creadoEn: string;
  creadoPor: string;        // usuario del estudio que preguntó (para avisarle)
  respuesta?: string;
  respondidaEn?: string;
  paraHabilidad?: boolean;  // el Coordinador la marcó para convertirla en habilidad
  respuestaProvisoria?: string; // respuesta de la IA al momento de preguntar (no validada)
  modeloIA?: string;
  ruta?: string;            // ruta del documento (la llena quien lee)
}

/** Agrupa preguntas sin respuesta por tema, de la más pedida a la menos pedida. */
export function agruparPorTema(ps: PreguntaAgente[]): { tema: string; agente: IdAgente; preguntas: PreguntaAgente[] }[] {
  const m = new Map<string, PreguntaAgente[]>();
  for (const p of ps) m.set(p.tema, [...(m.get(p.tema) || []), p]);
  return [...m.entries()].map(([tema, preguntas]) => ({ tema, agente: preguntas[0].agente, preguntas }))
    .sort((a, b) => b.preguntas.length - a.preguntas.length || a.tema.localeCompare(b.tema));
}
