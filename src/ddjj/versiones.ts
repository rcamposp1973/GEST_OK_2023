import { COLUMNAS_1946 } from './anexo1946';
/**
 * Una ficha por año tributario. Para un año nuevo se agrega una ficha; las anteriores no se tocan, para poder rectificar.
 * `archivoHabilitado` pasa a true solo cuando el SII certifique el archivo de ESE año y entregue el código de casa de software.
 */
export type TipoDj = '1887' | '1879' | '1835' | '1948' | '1909' | '1947' | '1943' | '1847' | '1926' | '1946';
export interface VersionDj {
  at: number;
  vencimientos: Record<TipoDj, string>;         // AAAA-MM-DD
  /** Instrucciones y formulario del SII de ese año leídos y aplicados */
  instruccionesRevisadas: boolean;
  tasas: { HONORARIO: number; DIRECTOR_10: number; DIRECTOR_35: number; /** Primera Categoría del art. 14 B */ IDPC_14B: number };
  /** Columnas de la Sección B en el orden del formulario */
  columnas: Record<TipoDj, string[]>;
  archivoHabilitado: Record<TipoDj, boolean>;
  fuente: string;
}
const rango = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => `C${a + i}`);
/**
 * Al agregar el AT 2028 revisar la reforma (Leyes 21.850 y 21.866): tasa 14 A de 25,5 %, créditos del SAC separados por año con
 * restitución de 35 % (hasta 2026) y 30 % (2027), y su nuevo orden de asignación en la DJ 1948. Ver src/utils/normativaRenta.ts.
 */
export const VERSIONES: Record<number, VersionDj> = {
  // Res. Ex. SII N° 116 de 31/08/2026: instrucciones_dj1887, layout_f1887, instrucciones_dj1879 y layout_f1879 del suplemento 2027
  2027: {
    at: 2027, vencimientos: { '1887': '2027-03-29', '1879': '2027-03-29', '1835': '2027-03-24', '1948': '2027-03-29', '1909': '2027-03-23', '1947': '2027-03-29', '1943': '2027-03-29', '1847': '2027-06-30', '1926': '2027-06-30', '1946': '2027-06-30' }, instruccionesRevisadas: true,
    tasas: { HONORARIO: 15.25, DIRECTOR_10: 10, DIRECTOR_35: 35, IDPC_14B: 25 },
    columnas: {
      '1887': ['C0', 'C2', 'C3', 'C4', 'C5', 'C8', 'C33', 'C9', ...rango(19, 30), 'C31', ...rango(37, 48)],
      '1879': ['C0', 'C2', 'C3', 'C4', 'C5', ...rango(12, 23), 'C25', 'C11'],
      '1835': ['C0', 'C1', 'C2', 'C3', 'C4', 'C5', ...rango(8, 19), 'C20', 'C21', 'C22', 'C23'],
      '1948': rango(1, 33),
      '1909': ['C16', 'C2', 'C3', ...rango(4, 8), 'C17', 'C9'],
      '1943': ['C12', 'C13', 'C14', 'C15', 'C17', 'C19', 'C20', 'C21', 'C32', 'C33', 'C22'],
      '1847': [...rango(1, 11), 'C28', 'C29'],
      '1926': rango(2, 6),
      '1946': COLUMNAS_1946,
      '1947': ['C1', 'C2', ...rango(3, 9), ...rango(11, 15)],
    },
    archivoHabilitado: { '1887': false, '1879': false, '1835': false, '1948': false, '1909': false, '1947': false, '1943': false, '1847': false, '1926': false, '1946': false },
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
  versionDe(at).archivoHabilitado[dj] ? null : `El archivo de la DJ ${dj} para el AT ${at} está bloqueado: falta la certificación del SII como casa de software.`;
