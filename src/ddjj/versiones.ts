/**
 * Una ficha por año tributario. Para un año nuevo se agrega una ficha; las anteriores no se tocan, para poder rectificar.
 * `archivo` queda en null mientras no se tenga la estructura oficial del SII de ESE año: sin ella no se entrega archivo.
 */
export type TipoDj = '1887' | '1879';
export interface VersionDj {
  at: number;
  vencimiento: string;                          // AAAA-MM-DD
  /** Instrucciones y formulario del SII de ese año leídos y aplicados */
  instruccionesRevisadas: boolean;
  tasas: { HONORARIO: number; DIRECTOR_10: number; DIRECTOR_35: number };
  /** Columnas de la Sección B en el orden del formulario */
  columnas: Record<TipoDj, string[]>;
  archivo: Record<TipoDj, null>;
  fuente: string;
}
const rango = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => `C${a + i}`);
export const VERSIONES: Record<number, VersionDj> = {
  // Res. Ex. SII N° 116 de 31/08/2026: instrucciones_dj1887, layout_f1887, instrucciones_dj1879 y layout_f1879 del suplemento 2027
  2027: {
    at: 2027, vencimiento: '2027-03-29', instruccionesRevisadas: true,
    tasas: { HONORARIO: 15.25, DIRECTOR_10: 10, DIRECTOR_35: 35 },
    columnas: {
      '1887': ['C0', 'C2', 'C3', 'C4', 'C5', 'C8', 'C33', 'C9', ...rango(19, 30), 'C31', ...rango(37, 48)],
      '1879': ['C0', 'C2', 'C3', 'C4', 'C5', ...rango(12, 23), 'C25', 'C11'],
    },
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
  versionDe(at).archivo[dj] ? null : `El archivo de la DJ ${dj} para el AT ${at} está bloqueado: falta incorporar el formato de registro oficial del SII.`;
