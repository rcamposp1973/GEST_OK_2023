// REVISOR · Ejecuta los controles de un mes y arma el informe con semáforo.
// Un control que falla no detiene la revisión: queda como "sin datos" con el motivo.
import type { ContextoRevision, EstadoHallazgo, Habilidad, Hallazgo, IdAgente } from '../nucleo/tipos';
import { verificarHallazgos } from '../nucleo/verificador';
import type { HallazgoRevisado } from '../nucleo/aprendizaje';
import { habilidadesDe } from '../equipo';

export interface ResultadoControl { habilidad: Pick<Habilidad, 'id' | 'version' | 'nombre' | 'descripcion'>; hallazgos: Hallazgo[] }
export interface ResultadoRevision { periodo: string; controles: ResultadoControl[] }

export function ejecutarRevisor(c: ContextoRevision, habilidades: Habilidad[] = habilidadesDe('guardian')): ResultadoRevision {
  const controles = habilidades.map(h => {
    let hs: Hallazgo[];
    try { hs = h.ejecutar(c); }
    catch (e: any) {
      hs = [{ habilidadId: h.id, habilidadVersion: h.version, clave: `${h.id}|${c.periodo}|error`, estado: 'SIN_DATOS', titulo: `${h.nombre}: no se pudo revisar`, detalle: `El control falló al ejecutarse (${String(e?.message || e).slice(0, 160)}).`, cifras: [], evidencia: [] }];
    }
    return { habilidad: { id: h.id, version: h.version, nombre: h.nombre, descripcion: h.descripcion }, hallazgos: verificarHallazgos(hs) };
  });
  return { periodo: c.periodo, controles };
}

/** Corre las habilidades de cualquier agente del equipo (mismo motor, misma verificación). */
export const ejecutarAgente = (id: IdAgente, c: ContextoRevision) => ejecutarRevisor(c, habilidadesDe(id));
export const ejecutarAgentes = (ids: IdAgente[], c: ContextoRevision) => ejecutarRevisor(c, ids.flatMap(habilidadesDe));

export type Semaforo = 'VERDE' | 'AMARILLO' | 'ROJO';

/** Un hallazgo que el contador marcó "no corresponde" (con las mismas cifras) no cuenta para el semáforo. */
export const cuentaParaSemaforo = (h: HallazgoRevisado) => h.veredicto?.veredicto !== 'NO_CORRESPONDE';

export function semaforo(hs: HallazgoRevisado[]): Semaforo {
  // Sin nada revisado no hay verde: faltan datos.
  if (!hs.length) return 'AMARILLO';
  const vivos = hs.filter(cuentaParaSemaforo);
  if (vivos.some(h => h.estado === 'DIFERENCIA')) return 'ROJO';
  if (vivos.some(h => h.estado === 'OBSERVACION' || h.estado === 'SIN_DATOS')) return 'AMARILLO';
  return 'VERDE';
}

export function conteo(hs: HallazgoRevisado[]): Record<EstadoHallazgo, number> {
  const c: Record<EstadoHallazgo, number> = { OK: 0, OBSERVACION: 0, DIFERENCIA: 0, SIN_DATOS: 0 };
  hs.filter(cuentaParaSemaforo).forEach(h => { c[h.estado]++; });
  return c;
}
