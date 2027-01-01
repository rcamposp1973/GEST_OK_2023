/**
 * Una ficha por año tributario. Para un año nuevo se agrega una ficha; las anteriores no se tocan, para poder rectificar.
 * `archivo` queda en null mientras no exista la estructura oficial del SII de ESE año: sin ella no se entrega archivo.
 */
export type TipoDj = '1887' | '1879';
export interface VersionDj {
  at: number;
  vencimiento: string;                          // AAAA-MM-DD
  /** Instrucciones del SII de ese año leídas y revisadas */
  instruccionesRevisadas: boolean;
  /** El mes en que el trabajador deja sus funciones se marca con F. undefined = por confirmar con las instrucciones */
  marcaFiniquitadoF?: boolean;
  /** Tasa de retención de honorarios del año comercial, en porcentaje */
  tasaHonorarios: number;
  /** Arma el archivo para el SII. null = estructura oficial no confirmada */
  archivo: Record<TipoDj, null>;
  fuente: string;
}
export const VERSIONES: Record<number, VersionDj> = {
  2027: {
    at: 2027, vencimiento: '2027-03-29', instruccionesRevisadas: false, marcaFiniquitadoF: undefined, tasaHonorarios: 15.25,
    archivo: { '1887': null, '1879': null },
    fuente: 'https://www.sii.cl/ayudas/ayudas_por_servicios/2120-formularios_y_plazos_2027-2171.html',
  },
};
export const versionDe = (at: number): VersionDj => {
  const v = VERSIONES[at];
  if (!v) throw new Error(`El año tributario ${at} todavía no está preparado en el sistema.`);
  return v;
};
/** Motivo por el que no se entrega el archivo, o null si se puede. */
export const motivoSinArchivo = (at: number, dj: TipoDj): string | null =>
  versionDe(at).archivo[dj] ? null : `El archivo de la DJ ${dj} para el AT ${at} está bloqueado: falta confirmar la estructura oficial del SII.`;
