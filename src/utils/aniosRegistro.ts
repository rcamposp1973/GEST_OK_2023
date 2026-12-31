/**
 * Años de registro (2023 y 2024): solo para los estudios habilitados por el súper administrador (Study.primerAnioContable).
 * Se digitan o importan comprobantes y se trabajan auxiliares, cobros, pagos, conciliaciones y cierres.
 * No corren procesos (sueldos, RCV, F29, activo fijo, corrección monetaria, renta, inventario): el sistema opera completo desde 2025.
 */
import type { FiscalPeriodYear } from '../types';
import { ANIO_REGISTRO_MIN, MIN_SYSTEM_YEAR, SYSTEM_AVAILABLE_YEARS } from './periodUtils';

/** Primer año del estudio, siempre entre 2023 y 2025. Sin dato, 2025. */
export const primerAnioDe = (x: any): number => {
  const n = Math.trunc(Number(x)) || MIN_SYSTEM_YEAR;
  return Math.min(MIN_SYSTEM_YEAR, Math.max(ANIO_REGISTRO_MIN, n));
};
export const esAnioRegistro = (periodo: string | number): boolean => { const a = Number(String(periodo || '').slice(0, 4)); return a >= ANIO_REGISTRO_MIN && a < MIN_SYSTEM_YEAR; };

/** Años para elegir en pantalla, del más nuevo al más antiguo. */
export const aniosDisponibles = (primerAnio: number): number[] => {
  const a = [...SYSTEM_AVAILABLE_YEARS];
  for (let y = MIN_SYSTEM_YEAR - 1; y >= primerAnioDe(primerAnio); y--) a.push(y);
  return a;
};
/** Períodos de la empresa que su estudio puede usar. Un año anterior no habilitado es como si no existiera. */
export const periodosDelEstudio = (fy: FiscalPeriodYear[], primerAnio: number): FiscalPeriodYear[] => fy.filter(f => Number(f.id || f.year) >= primerAnioDe(primerAnio));

/** Módulos que son procesos: en un año de registro no se usan. */
export const MODULOS_PROCESO = ['centralizaciones', 'rcv', 'emisionDte', 'ventas', 'compras', 'employees', 'liquidaciones', 'cuentaPersonal', 'rendicionGastos',
  'pagoRemuneraciones', 'activoFijo', 'formulario29', 'f29Codes', 'gestRta', 'rentaAnual', 'registrosRes19', 'ddjj', 'stockKardex'];
export const procesoBloqueado = (modulo: string, periodo: string): boolean => esAnioRegistro(periodo) && MODULOS_PROCESO.includes(modulo);

/** Orígenes permitidos: digitación, importación, bancos, compensaciones y cierre/apertura. Cualquier otro es un proceso. */
const ORIGENES = ['', 'MANUAL', 'BANCO', 'COMPENSACION', 'CIERRE_ANIO', 'APERTURA_ANIO'];
/** Motivo por el que Finanzas no graba el asiento en un año de registro, o null si se puede. */
export const motivoNoRegistrable = (c: { period?: string; date?: string; origin?: string }, enlaces: { coleccion: string }[] = []): string | null => {
  const periodo = String(c.period || c.date || '').slice(0, 7);
  if (!esAnioRegistro(periodo) && !esAnioRegistro(String(c.date || ''))) return null;
  if (ORIGENES.includes(String(c.origin || '').toUpperCase()) && !enlaces.some(e => e.coleccion === 'rcvDocuments')) return null;
  return `En ${periodo.slice(0, 4)} solo se registran comprobantes digitados o importados, cobros, pagos, conciliaciones, compensaciones y cierres. Los procesos automáticos operan desde ${MIN_SYSTEM_YEAR}.`;
};
