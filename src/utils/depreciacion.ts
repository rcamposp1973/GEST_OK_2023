/**
 * Propiedad, planta y equipos: dos miradas del mismo bien, calculadas por separado.
 *
 *  - FINANCIERA (NIC 16 / NIIF Pymes secc. 17): costo histórico menos valor residual, lineal sobre la vida útil
 *    económica. Sin corrección monetaria. Es la que se contabiliza por defecto.
 *  - TRIBUTARIA (Art. 31 N°5 y Art. 41 LIR): valor neto inicial reajustado (si el régimen aplica corrección
 *    monetaria) dividido por la vida útil RESTANTE; queda en $1 hasta la venta o baja.
 *
 * La diferencia entre ambas bases es una diferencia temporaria (NIC 12) y su efecto en el año es un ajuste a la RLI:
 * se agrega la depreciación financiera y se deduce la tributaria.
 *
 * Todo trabaja con fechas en texto (AAAA-MM-DD) para no depender de la zona horaria, y con pesos enteros.
 * Limitación declarada: los años anteriores se reconstruyen en valores históricos (no se guarda el IPC de cada
 * año); el reajuste se aplica al ejercicio que se calcula.
 */

import { factorPorPuntos } from './ipcOficial';
export type MetodoTributario = 'LINEAL' | 'ACELERADA_UN_TERCIO' | 'INSTANTANEA_PROPYME';
export type CriterioLibros = 'FINANCIERO' | 'TRIBUTARIO';

export interface ActivoDepreciable {
  category?: string;
  acquisitionDate: string;
  acquisitionValue: number;
  residualValue?: number;
  usefulLifeTributariaMonths?: number;
  tipoDepreciacionTributaria?: MetodoTributario;
  usefulLifeIFRSMonths?: number;
  /**
   * Saldos de apertura: para bienes que vienen de otra contabilidad. Son las cifras al 31/12 de aperturaAnio, tal como
   * quedaron en los libros; desde el año siguiente se sigue calculando sobre ellas y no se reconstruye la historia.
   */
  aperturaAnio?: number;
  aperturaValor?: number;            // valor del bien, ya actualizado
  aperturaDepAcumulada?: number;     // depreciación acumulada, ya actualizada
  aperturaMesesRestantes?: number;   // vida útil que queda por depreciar
}

export interface OpcionesDepreciacion {
  anio: number;
  /** Mes del proceso (1 a 12): el cálculo es acumulado desde enero hasta ese mes. Sin indicar, el año completo. */
  mes?: number;
  /** Variación del IPC del ejercicio en % (la ingresa el usuario). */
  ipcPorcentaje: number;
  /** Falso para regímenes Pro Pyme (14 D), que no aplican corrección monetaria. */
  aplicaCM: boolean;
  /** IPC mensual oficial (%), por 'AAAA-MM'. Si está, el reajuste se calcula exacto por meses (Art. 41). */
  ipcMensual?: (periodo: string) => number | undefined;
  /** Índice IPC en puntos, por 'AAAA-MM'. Si está, el factor es el del SII (variación entre puntos). */
  ipcPuntos?: (periodo: string) => number | undefined;
}

/**
 * Factor de corrección monetaria del Art. 41 LIR: variación del IPC entre el último día del mes anterior al de la
 * adquisición (o al balance anterior) y el último día del mes anterior al balance (noviembre). Para el saldo inicial son
 * diciembre del año anterior a noviembre; para una compra del año, desde su mes a noviembre. null si falta algún mes.
 */
export function factorCM(anio: number, mesCompra: number | null, ipcMensual: (p: string) => number | undefined, ipcPuntos?: (p: string) => number | undefined, mesCierre = 12): number | null {
  const oficial = ipcPuntos ? factorPorPuntos(anio, mesCompra ?? 0, ipcPuntos, mesCierre) : undefined;
  if (oficial !== undefined) return oficial;
  const meses: string[] = [];
  if (mesCompra === null) meses.push(`${anio - 1}-12`);
  for (let m = mesCompra ?? 1; m < mesCierre; m++) meses.push(`${anio}-${String(m).padStart(2, '0')}`);
  let f = 1;
  for (const p of meses) {
    const v = ipcMensual(p);
    if (v === undefined || v === null || Number.isNaN(Number(v))) return null;
    f *= 1 + Number(v) / 100;
  }
  return f;
}

export interface MiradaFinanciera {
  base: number;
  vidaMeses: number;
  acumuladaInicial: number;
  ejercicio: number;
  acumuladaFinal: number;
  valorLibros: number;
}

export interface MiradaTributaria {
  vidaMeses: number;
  valorNetoInicial: number;
  reajuste: number;
  valorNetoActualizado: number;
  ejercicio: number;
  valorNetoFinal: number;
  /** Detalle bruto, para contabilizar: valor del bien, depreciación acumulada y corrección monetaria de cada uno. */
  brutoInicial: number;
  depAcumuladaInicial: number;
  cmBruto: number;
  cmDepAcumulada: number;
}

export interface CalculoDepreciacion {
  mesesPrevios: number;
  mesesEjercicio: number;
  noDepreciable: boolean;
  financiero: MiradaFinanciera;
  tributario: MiradaTributaria;
  /** Valor libros − valor tributario al cierre. Positivo: diferencia imponible (pasivo diferido). */
  diferenciaTemporaria: number;
  /** Dep. financiera − dep. tributaria del año. Positivo: agregado neto a la RLI. */
  ajusteRLI: number;
}

const entero = (n: unknown) => Math.round(Number(n) || 0);

/** Año y mes desde 'AAAA-MM-DD' (o 'AAAA-MM'), sin pasar por Date. */
export function anioMes(fecha: string): { anio: number; mes: number } | null {
  const m = /^(\d{4})-(\d{1,2})/.exec(String(fecha || '').trim());
  if (!m) return null;
  const mes = Number(m[2]);
  if (mes < 1 || mes > 12) return null;
  return { anio: Number(m[1]), mes };
}

/** Meses de uso antes del 1 de enero del año y dentro del año (el mes de compra cuenta completo). */
export function mesesDeUso(fecha: string, anio: number, mes = 12): { previos: number; enAnio: number } {
  const am = anioMes(fecha);
  if (!am || am.anio > anio) return { previos: 0, enAnio: 0 };
  if (am.anio === anio) return { previos: 0, enAnio: Math.max(0, mes + 1 - am.mes) };
  return { previos: (anio - am.anio) * 12 - (am.mes - 1), enAnio: mes };
}

/** Vida útil tributaria efectiva en meses según el método elegido. */
export function vidaTributariaMeses(a: ActivoDepreciable): number {
  const normal = Math.max(1, entero(a.usefulLifeTributariaMonths) || 36);
  if (a.tipoDepreciacionTributaria === 'INSTANTANEA_PROPYME') return 1;
  if (a.tipoDepreciacionTributaria === 'ACELERADA_UN_TERCIO') {
    // Un tercio de la vida normal, en años enteros (se desprecian fracciones), mínimo un año
    return Math.max(1, Math.floor(normal / 12 / 3)) * 12;
  }
  return normal;
}

/** ¿El régimen aplica corrección monetaria? Los Pro Pyme (14 D N°3 y N°8) no la aplican. */
export function regimenAplicaCM(regimen?: string): boolean {
  return !/D3|D8|PRO\s*_?PYME/i.test(String(regimen || ''));
}

/** Bien con saldos de apertura: sigue desde las cifras de los libros al 31/12 de aperturaAnio. */
function calcularDesdeApertura(a: ActivoDepreciable, op: OpcionesDepreciacion): CalculoDepreciacion {
  const noDepreciable = String(a.category || '').toUpperCase() === 'TERRENOS';
  const valor0 = Math.max(0, entero(a.aperturaValor));
  const dep0 = Math.min(valor0, Math.max(0, entero(a.aperturaDepAcumulada)));
  const restantes0 = noDepreciable ? 0 : Math.max(0, entero(a.aperturaMesesRestantes));
  const desde = Number(a.aperturaAnio);
  const existe = op.anio >= desde;
  const mes = op.mes ?? 12;
  const enAnio = op.anio > desde ? mes : 0;
  const previos = Math.max(0, (op.anio - desde - 1) * 12);

  // Financiera: sin corrección monetaria, lineal sobre los meses que quedan
  const pend = restantes0 > 0 ? Math.max(0, valor0 - dep0 - Math.max(0, entero(a.residualValue))) : 0;
  const acum = (m: number) => dep0 + (restantes0 === 0 ? 0 : m >= restantes0 ? pend : Math.round((pend / restantes0) * m));
  const fIni = existe ? acum(previos) : 0, fFin = existe ? acum(previos + enAnio) : 0;
  const financiero: MiradaFinanciera = { base: pend, vidaMeses: restantes0, acumuladaInicial: fIni, ejercicio: fFin - fIni, acumuladaFinal: fFin, valorLibros: existe ? valor0 - fFin : 0 };

  // Tributaria: año a año, reajustando por separado el bien y su depreciación acumulada
  let bruto = valor0, dep = dep0, rest = restantes0;
  let t: MiradaTributaria = { vidaMeses: restantes0, valorNetoInicial: existe ? bruto - dep : 0, reajuste: 0, valorNetoActualizado: existe ? bruto - dep : 0, ejercicio: 0, valorNetoFinal: existe ? bruto - dep : 0, brutoInicial: existe ? bruto : 0, depAcumuladaInicial: existe ? dep : 0, cmBruto: 0, cmDepAcumulada: 0 };
  for (let y = desde + 1; y <= op.anio; y++) {
    const neto = bruto - dep;
    const m = y === op.anio ? mes : 12;
    const exacto = op.ipcMensual ? factorCM(y, null, op.ipcMensual, op.ipcPuntos, m) : null;
    const f = !op.aplicaCM || neto <= 1 ? 1 : exacto !== null ? exacto : y === op.anio ? 1 + (Number(op.ipcPorcentaje) || 0) / 100 : 1;
    const cmBruto = Math.round(bruto * (f - 1)), cmDep = Math.round(dep * (f - 1));
    const actualizado = neto + cmBruto - cmDep;
    const ejercicio = rest <= 0 ? 0 : rest <= m ? Math.max(0, actualizado - 1) : Math.round((actualizado / rest) * m);
    t = { vidaMeses: restantes0, valorNetoInicial: neto, reajuste: cmBruto - cmDep, valorNetoActualizado: actualizado, ejercicio, valorNetoFinal: actualizado - ejercicio, brutoInicial: bruto, depAcumuladaInicial: dep, cmBruto, cmDepAcumulada: cmDep };
    bruto += cmBruto; dep += cmDep + ejercicio; rest = Math.max(0, rest - m);
  }
  return { mesesPrevios: previos, mesesEjercicio: Math.min(enAnio, Math.max(0, restantes0 - previos)), noDepreciable, financiero, tributario: t, diferenciaTemporaria: financiero.valorLibros - t.valorNetoFinal, ajusteRLI: financiero.ejercicio - t.ejercicio };
}

export function calcularDepreciacion(a: ActivoDepreciable, op: OpcionesDepreciacion): CalculoDepreciacion {
  if (Number(a.aperturaAnio) > 0) return calcularDesdeApertura(a, op);
  const hist = Math.max(0, entero(a.acquisitionValue));
  const { previos, enAnio } = mesesDeUso(a.acquisitionDate, op.anio, op.mes ?? 12);
  const noDepreciable = String(a.category || '').toUpperCase() === 'TERRENOS';
  const compraEnAnio = previos === 0 && enAnio > 0;

  // ── Financiera (NIC 16) ──
  const residual = Math.min(hist, Math.max(0, entero(a.residualValue)));
  const base = noDepreciable ? 0 : hist - residual;
  const vidaF = Math.max(1, entero(a.usefulLifeIFRSMonths) || 60);
  const acumF = (meses: number) => (meses >= vidaF ? base : Math.round((base / vidaF) * meses));
  const acumuladaInicial = acumF(Math.min(previos, vidaF));
  const acumuladaFinal = acumF(Math.min(previos + enAnio, vidaF));
  const financiero: MiradaFinanciera = {
    base, vidaMeses: vidaF, acumuladaInicial,
    ejercicio: acumuladaFinal - acumuladaInicial,
    acumuladaFinal,
    valorLibros: enAnio > 0 || previos > 0 ? hist - acumuladaFinal : 0,
  };

  // ── Tributaria (Art. 31 N°5 / Art. 41 LIR) ──
  const vidaT = vidaTributariaMeses(a);
  const depreciableT = noDepreciable ? 0 : Math.max(0, hist - 1); // el bien queda en $1
  const acumT = (meses: number) => (meses >= vidaT ? depreciableT : Math.round((depreciableT / vidaT) * meses));
  const existe = enAnio > 0 || previos > 0;
  const valorNetoInicial = existe ? hist - acumT(Math.min(previos, vidaT)) : 0;
  const am = anioMes(a.acquisitionDate);
  // Reajuste: año completo para los bienes del inicio; desde el mes anterior a la compra hasta noviembre para los del año
  let reajuste = 0;
  let factor = 1;
  if (op.aplicaCM && existe) {
    const exacto = op.ipcMensual ? factorCM(op.anio, compraEnAnio && am ? am.mes : null, op.ipcMensual, op.ipcPuntos, op.mes ?? 12) : null;
    if (exacto !== null) { factor = exacto; reajuste = Math.round(valorNetoInicial * (exacto - 1)); }
    else {
      const fraccion = compraEnAnio && am ? Math.max(0, (op.mes ?? 12) - am.mes) / (op.mes ?? 12) : 1;
      factor = 1 + (Number(op.ipcPorcentaje) || 0) / 100 * fraccion;
      reajuste = Math.round(valorNetoInicial * (Number(op.ipcPorcentaje) || 0) / 100 * fraccion);
    }
  }
  const valorNetoActualizado = valorNetoInicial + reajuste;
  const restantes = Math.max(0, vidaT - previos);
  const piso = noDepreciable ? valorNetoActualizado : Math.min(1, valorNetoActualizado);
  let ejercicioT = 0;
  if (!noDepreciable && restantes > 0 && enAnio > 0) {
    const porDepreciar = Math.max(0, valorNetoActualizado - piso);
    ejercicioT = enAnio >= restantes ? porDepreciar : Math.round((porDepreciar / restantes) * enAnio);
  }
  const cmBruto = reajuste === 0 ? 0 : Math.round(hist * (factor - 1));
  const tributario: MiradaTributaria = {
    brutoInicial: existe ? hist : 0, depAcumuladaInicial: existe ? hist - valorNetoInicial : 0, cmBruto, cmDepAcumulada: cmBruto - reajuste,
    vidaMeses: vidaT, valorNetoInicial, reajuste, valorNetoActualizado,
    ejercicio: ejercicioT,
    valorNetoFinal: valorNetoActualizado - ejercicioT,
  };

  return {
    mesesPrevios: previos,
    mesesEjercicio: enAnio,
    noDepreciable,
    financiero,
    tributario,
    diferenciaTemporaria: financiero.valorLibros - tributario.valorNetoFinal,
    ajusteRLI: financiero.ejercicio - tributario.ejercicio,
  };
}

/** Monto que va al Libro Diario según el criterio elegido para los libros. */
export function depreciacionContable(c: CalculoDepreciacion, criterio: CriterioLibros): number {
  return criterio === 'TRIBUTARIO' ? c.tributario.ejercicio : c.financiero.ejercicio;
}
