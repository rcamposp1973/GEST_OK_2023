import type { AjusteRenta } from '../rentaAnual';

/** Determinaciones tributarias del año anterior con que parte una empresa que viene de otro sistema. */
export interface SaldosApertura {
  anioInicio: number; cptInicial: number; perdidaArrastre: number; notas?: string;
  /** Registros empresariales al inicio (14 D N° 3 y 14 A) */
  rai?: number; ddan?: number; rex?: number; sacConDevolucion?: number; sacSinDevolucion?: number; capitalAportado?: number;
  /** RLI (positiva) e impuesto del año anterior: de referencia. */
  rliAnterior?: number; idpcAnterior?: number;
  /** Ajustes temporales de la RLI anterior que se revierten este año (p. ej. una provisión que se agregó). */
  ajustesTemporales?: AjusteRenta[];
  /** Empresa que parte de cero: no hay año anterior que ingresar. */
  empresaNueva?: boolean;
}

/** Falta información del año anterior: ni está determinado en el sistema ni se ingresaron sus saldos. */
export const faltaAnioAnterior = (anio: number, tieneAnterior: boolean, saldos: SaldosApertura | null) => !tieneAnterior && !(saldos && saldos.anioInicio === anio);

/**
 * Ajustes a la RLI que vienen del año anterior: la pérdida de arrastre (reajustada por IPC solo en 14 A) y los ajustes
 * temporales que se revierten, con el signo contrario. `base` es la renta (o pérdida, negativa) del año anterior si ya
 * está determinada en el sistema; si no, se usan los saldos de apertura.
 */
export function propuestaAnioAnterior(o: { anio: number; base: number | null; saldos: SaldosApertura | null; factor: number; perdidaManual: boolean }): AjusteRenta[] {
  const s = o.saldos && o.saldos.anioInicio === o.anio && o.base === null ? o.saldos : null;
  const perdida = o.base !== null ? Math.max(-o.base, 0) : Number(s?.perdidaArrastre) || 0;
  const r: AjusteRenta[] = [];
  if (perdida > 0 && !o.perdidaManual) r.push({ id: 'ant-perdida', concepto: `Pérdida tributaria de arrastre ${o.anio - 1}${o.factor !== 1 ? ' (reajustada)' : ''}`, tipo: 'DEDUCCION', monto: Math.round(perdida * o.factor) });
  (s?.ajustesTemporales || []).filter(a => Number(a.monto)).forEach(a => r.push({ id: `ant-${a.id}`, concepto: `Reversa ${o.anio - 1}: ${a.concepto}`, tipo: a.tipo === 'AGREGADO' ? 'DEDUCCION' : 'AGREGADO', monto: Number(a.monto) }));
  return r;
}
