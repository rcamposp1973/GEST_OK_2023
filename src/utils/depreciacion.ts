/**
 * Propiedad, planta y equipos: una depreciación va a los libros y otra corre en paralelo para la RLI.
 *
 *  - FINANCIERA (libros): lineal sobre la vida útil del bien, con corrección monetaria si el régimen tributario la aplica
 *    (14 A). Es la ÚNICA que se contabiliza.
 *  - TRIBUTARIA (Art. 31 N°5 LIR): mismo bien y misma corrección monetaria, pero con el método y la vida útil tributaria
 *    (normal, acelerada o instantánea). No se contabiliza: sirve para el ajuste a la RLI.
 *
 * Ajuste a la RLI: se agrega la financiera y se deduce la tributaria. La diferencia de valores es temporaria.
 *
 * Todo trabaja con fechas en texto (AAAA-MM-DD) para no depender de la zona horaria, y con pesos enteros. Los años
 * anteriores se recorren uno a uno; si falta el IPC de un año pasado, ese año no se reajusta.
 */

import { factorPorPuntos } from './ipcOficial';
export type MetodoTributario = 'LINEAL' | 'ACELERADA_UN_TERCIO' | 'INSTANTANEA_PROPYME';
/** Mirada de un informe. A los libros va siempre la financiera. */
export type CriterioLibros = 'FINANCIERO' | 'TRIBUTARIO';

export interface ValorRazonable { mes: string; valor: number; meses?: number }
/** Ajuste a valor razonable de un mes. Con signo: superávit va a patrimonio y resultado a pérdida (−) o recuperación (+). */
export interface AjusteValorRazonable { mes: number; monto: number; superavit: number; resultado: number }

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
  /** Solo si la tributaria venía distinta de los libros; vacío = igual. */
  aperturaValorTrib?: number;
  aperturaDepAcumuladaTrib?: number;
  aperturaMesesRestantesTrib?: number;
  /** Cambios de la vida útil financiera: desde ese mes (AAAA-MM) quedan esos meses. Rigen hacia adelante y no tocan la tributaria. */
  cambiosVidaFinanciera?: { desde: string; meses: number }[];
  /** Valor razonable en libros al cierre de un mes (AAAA-MM), con la vida útil que queda si cambia. No toca la tributaria. */
  valoresRazonables?: ValorRazonable[];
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

/** La que va a los libros. Los nombres cortos (ejercicio, valorLibros…) son los mismos montos del detalle. */
export interface MiradaFinanciera extends MiradaTributaria {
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
  /** Vida útil en meses: con la que abre el ejercicio, la que transcurre en él y la que queda. */
  vidaInicial: number;
  vidaTranscurrida: number;
  vidaSaldo: number;
  /** Ajustes a valor razonable del ejercicio (solo libros), y su suma. */
  ajustesVR: AjusteValorRazonable[];
  /** Superávit por valor razonable del bien al empezar el ejercicio. */
  superavitInicial: number;
  valorizacion: number;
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
  const normal = Math.max(1, entero(a.usefulLifeTributariaMonths) || entero(a.usefulLifeIFRSMonths) || 36);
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

interface Partida { valor: number; dep: number; restantes: number; desde: number; mesCompra: number | null; residual: number; noDepreciable: boolean; cambios?: { desde: string; meses: number }[]; razonables?: ValorRazonable[] }

/** Recorre los años desde `desde` hasta op.anio, reajustando por separado el bien y su depreciación acumulada. */
function recorrer(p: Partida, op: OpcionesDepreciacion): MiradaTributaria {
  const mes = op.mes ?? 12;
  let bruto = p.valor, dep = p.dep, rest = p.restantes;
  let superavit = 0, perdida = 0; // acumulados por valor razonable
  const periodo = (t: string) => ({ a: Number(t.slice(0, 4)), m: Number(t.slice(5, 7)) });
  let r: MiradaTributaria = { vidaMeses: p.restantes, valorNetoInicial: 0, reajuste: 0, valorNetoActualizado: 0, ejercicio: 0, valorNetoFinal: 0, brutoInicial: 0, depAcumuladaInicial: 0, cmBruto: 0, cmDepAcumulada: 0, vidaInicial: p.noDepreciable ? 0 : p.restantes, vidaTranscurrida: 0, vidaSaldo: p.noDepreciable ? 0 : p.restantes, ajustesVR: [], superavitInicial: 0, valorizacion: 0 };
  for (let y = p.desde; y <= op.anio; y++) {
    const m = y === op.anio ? mes : 12;
    const compra = y === p.desde ? p.mesCompra : null;
    if (compra !== null && m < compra) break; // comprado después del mes del proceso
    const neto = bruto - dep;
    // Del 1 de enero (o la compra) al cierre del mes `hasta`, con los ajustes a valor razonable ya determinados
    const calcular = (hasta: number, vr: { mes: number; monto: number; meses?: number }[]) => {
      const exacto = op.ipcMensual ? factorCM(y, compra, op.ipcMensual, op.ipcPuntos, hasta) : null;
      const manual = y === op.anio ? ((Number(op.ipcPorcentaje) || 0) / 100) * (hasta / m) : 0;
      // Agotada la vida útil no se corrige ni se deprecia más
      const f = !op.aplicaCM || neto <= 1 || (rest <= 0 && !p.noDepreciable) ? 1 : exacto ?? 1 + manual * (compra !== null ? Math.max(0, hasta - compra) / hasta : 1);
      let cmBruto = Math.round(bruto * (f - 1)); const cmDep = Math.round(dep * (f - 1));
      let ejercicio = 0, vida = rest, mesActual = compra ?? 1, transcurridos = 0, base = neto + cmBruto - cmDep;
      // Por tramos: cada cambio de vida útil o de valor parte desde lo que quedaba por depreciar en ese mes
      const tramo = (n: number) => {
        if (p.noDepreciable || vida <= 0 || n <= 0) return;
        const queda = base - ejercicio, piso = Math.min(queda, Math.max(1, p.residual)); // al terminar queda en $1 (o en su valor residual)
        ejercicio += vida <= n ? Math.max(0, queda - piso) : Math.round((Math.max(0, queda - p.residual) / vida) * n);
        transcurridos += Math.min(vida, n); vida = Math.max(0, vida - n);
      };
      const hitos = [
        ...vr.map(v => ({ desde: v.mes + 1, orden: 0, aplicar: () => {
          // El ajuste se corrige desde el mes siguiente, como una compra de ese mes
          const g = !op.aplicaCM ? 1 : (op.ipcMensual ? factorCM(y, v.mes, op.ipcMensual, op.ipcPuntos, hasta) : null) ?? 1 + manual * ((hasta - v.mes) / hasta);
          const cm = Math.round(v.monto * (g - 1));
          base += v.monto + cm; cmBruto += cm;
          if (v.meses && !p.noDepreciable) vida = v.meses;
        } })),
        ...(p.cambios || []).map(c => ({ ...periodo(c.desde), meses: entero(c.meses) })).filter(c => c.a === y && c.m >= mesActual && c.m <= hasta).map(c => ({ desde: c.m, orden: 1, aplicar: () => { vida = Math.max(0, c.meses); } })),
      ].sort((a, b) => a.desde - b.desde || a.orden - b.orden);
      hitos.forEach(h => { tramo(h.desde - mesActual); mesActual = h.desde; h.aplicar(); });
      tramo(hasta - mesActual + 1);
      return { cmBruto, cmDep, ejercicio, vida, transcurridos, final: base - ejercicio };
    };
    const superavitInicial = superavit;
    const ajustes: (AjusteValorRazonable & { meses?: number })[] = [];
    (p.razonables || []).map(v => ({ ...periodo(v.mes), valor: Math.max(0, entero(v.valor)), meses: entero(v.meses) || undefined }))
      .filter(v => v.a === y && v.m >= (compra ?? 1) && v.m <= m).sort((a, b) => a.m - b.m)
      .forEach(v => {
        const monto = v.valor - calcular(v.m, ajustes).final;
        // El alza primero repone la pérdida que el bien tuvo antes; la baja primero consume su superávit (NIC 16, 39 y 40)
        const resultado = monto > 0 ? Math.min(monto, perdida) : -Math.max(0, -monto - superavit);
        perdida -= resultado; superavit += monto - resultado;
        ajustes.push({ mes: v.m, monto, superavit: monto - resultado, resultado, meses: v.meses });
      });
    const c = calcular(m, ajustes), valorizacion = ajustes.reduce((t, x) => t + x.monto, 0), actualizado = neto + c.cmBruto - c.cmDep;
    r = {
      vidaMeses: p.restantes, valorNetoInicial: neto, reajuste: c.cmBruto - c.cmDep, valorNetoActualizado: actualizado, ejercicio: c.ejercicio, valorNetoFinal: c.final,
      brutoInicial: bruto, depAcumuladaInicial: dep, cmBruto: c.cmBruto, cmDepAcumulada: c.cmDep,
      vidaInicial: p.noDepreciable ? 0 : rest, vidaTranscurrida: c.transcurridos, vidaSaldo: p.noDepreciable ? 0 : c.vida,
      ajustesVR: ajustes.map(({ mes: k, monto, superavit: su, resultado }) => ({ mes: k, monto, superavit: su, resultado })), superavitInicial, valorizacion,
    };
    bruto += c.cmBruto + valorizacion; dep += c.cmDep + c.ejercicio; rest = c.vida;
  }
  return r;
}

export function calcularDepreciacion(a: ActivoDepreciable, op: OpcionesDepreciacion): CalculoDepreciacion {
  const noDepreciable = String(a.category || '').toUpperCase() === 'TERRENOS';
  const residual = Math.max(0, entero(a.residualValue));
  let previos: number, enAnio: number, f: MiradaTributaria, t: MiradaTributaria;
  if (Number(a.aperturaAnio) > 0) {
    // Viene de otra contabilidad: sigue desde los saldos al 31/12 de aperturaAnio
    const desde = Number(a.aperturaAnio), valor = Math.max(0, entero(a.aperturaValor));
    const valorT = a.aperturaValorTrib === undefined ? valor : Math.max(0, entero(a.aperturaValorTrib));
    const tope = (n: unknown, v: number) => Math.min(v, Math.max(0, entero(n)));
    const dep = tope(a.aperturaDepAcumulada, valor), restantes = noDepreciable ? 0 : Math.max(0, entero(a.aperturaMesesRestantes));
    const depT = a.aperturaDepAcumuladaTrib === undefined ? Math.min(dep, valorT) : tope(a.aperturaDepAcumuladaTrib, valorT);
    const restT = noDepreciable ? 0 : a.aperturaMesesRestantesTrib === undefined ? restantes : Math.max(0, entero(a.aperturaMesesRestantesTrib));
    previos = Math.max(0, (op.anio - desde - 1) * 12);
    enAnio = op.anio > desde ? Math.min(op.mes ?? 12, Math.max(0, restantes - previos)) : 0;
    const base = { valor, desde: desde + 1, mesCompra: null, noDepreciable };
    const cierre = (valor: number, d: number, r: number): MiradaTributaria => ({ vidaMeses: r, valorNetoInicial: valor - d, reajuste: 0, valorNetoActualizado: valor - d, ejercicio: 0, valorNetoFinal: valor - d, brutoInicial: valor, depAcumuladaInicial: d, cmBruto: 0, cmDepAcumulada: 0, vidaInicial: r, vidaTranscurrida: 0, vidaSaldo: r, ajustesVR: [], superavitInicial: 0, valorizacion: 0 });
    f = op.anio === desde ? cierre(valor, dep, restantes) : recorrer({ ...base, dep, restantes, residual, cambios: a.cambiosVidaFinanciera, razonables: a.valoresRazonables }, op);
    t = op.anio === desde ? cierre(valorT, depT, restT) : recorrer({ ...base, valor: valorT, dep: depT, restantes: restT, residual: 0 }, op);
  } else {
    ({ previos, enAnio } = mesesDeUso(a.acquisitionDate, op.anio, op.mes ?? 12));
    const am = anioMes(a.acquisitionDate);
    const base = { valor: Math.max(0, entero(a.acquisitionValue)), dep: 0, desde: am ? am.anio : op.anio + 1, mesCompra: am ? am.mes : null, noDepreciable };
    f = recorrer({ ...base, restantes: Math.max(1, entero(a.usefulLifeIFRSMonths) || 60), residual: Math.min(base.valor, residual), cambios: a.cambiosVidaFinanciera, razonables: a.valoresRazonables }, op);
    t = recorrer({ ...base, restantes: vidaTributariaMeses(a), residual: 0 }, op);
  }
  const financiero: MiradaFinanciera = { ...f, acumuladaInicial: f.depAcumuladaInicial, acumuladaFinal: f.depAcumuladaInicial + f.cmDepAcumulada + f.ejercicio, valorLibros: f.valorNetoFinal };
  return {
    mesesPrevios: previos, mesesEjercicio: enAnio, noDepreciable, financiero, tributario: t,
    diferenciaTemporaria: financiero.valorLibros - t.valorNetoFinal,
    ajusteRLI: financiero.ejercicio - t.ejercicio,
  };
}
