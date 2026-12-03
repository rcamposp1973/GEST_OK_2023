// NÚCLEO DE AGENTES · Razonador: la pieza que se cambia cuando lleguen mejores modelos de IA.
// Los agentes no dependen de un modelo concreto. Un razonador solo REDACTA y ORDENA lo que el sistema ya calculó;
// nunca calcula cifras. Si su texto trae un número que no está en los hallazgos, se descarta y se usa el
// razonador determinista (que no inventa porque solo arma frases con los datos).
// Hoy se usa solo el determinista. Mañana se agrega otro razonador sin tocar agentes ni controles.
import type { Hallazgo } from './tipos';
import { verificarTextoContraHallazgos } from './verificador';

export interface Razonador {
  id: string;
  /** Resumen para el contador, a partir de hallazgos ya verificados. */
  resumir: (hs: Hallazgo[], titulo: string) => Promise<string>;
}

export const razonadorDeterminista: Razonador = {
  id: 'determinista-1',
  resumir: async (hs, titulo) => {
    const dif = hs.filter(h => h.estado === 'DIFERENCIA');
    const obs = hs.filter(h => h.estado === 'OBSERVACION');
    const sin = hs.filter(h => h.estado === 'SIN_DATOS');
    if (!hs.length) return `${titulo}: no hubo nada que revisar. Faltan datos del mes (por ejemplo, el RCV o los comprobantes).`;
    if (!dif.length && !obs.length && !sin.length) return `${titulo}: todo en verde.`;
    const partes = [`${titulo}:`];
    if (dif.length) partes.push(`${dif.length === 1 ? 'una diferencia' : `${dif.length} diferencias`} que corregir antes de aprobar (${dif.map(h => h.titulo).join('; ')}).`);
    if (obs.length) partes.push(`${obs.length === 1 ? 'una observación' : `${obs.length} observaciones`} para mirar.`);
    if (sin.length) partes.push(`${sin.length === 1 ? 'un control' : `${sin.length} controles`} sin datos suficientes.`);
    return partes.join(' ');
  },
};

/** Usa el razonador indicado, pero si su texto no se puede respaldar, vuelve al determinista. */
export async function resumirVerificado(r: Razonador, hs: Hallazgo[], titulo: string): Promise<{ texto: string; razonador: string; rechazado?: number[] }> {
  try {
    const texto = await r.resumir(hs, titulo);
    const v = verificarTextoContraHallazgos(texto, hs);
    if (v.ok) return { texto, razonador: r.id };
    return { texto: await razonadorDeterminista.resumir(hs, titulo), razonador: razonadorDeterminista.id, rechazado: v.noRespaldados };
  } catch {
    return { texto: await razonadorDeterminista.resumir(hs, titulo), razonador: razonadorDeterminista.id };
  }
}
