/**
 * Activo fijo ↔ contabilidad: cada bien tiene su cuenta de balance, su depreciación acumulada y su cuenta de gasto.
 * El sistema no adivina cuentas: lo que falte se informa y no se contabiliza.
 */
import { ChartOfAccount, Voucher, VoucherLine } from '../types';
import { ActivoDepreciable, CalculoDepreciacion } from './depreciacion';
import type { AjusteRenta } from './rentaAnual';
import { ORIGEN_APERTURA } from './cierreAnio';

export const CATEGORIAS_AF: Record<string, string> = {
  CONSTRUCCIONES: 'Construcciones y obras de infraestructura',
  MAQUINARIAS: 'Maquinarias y equipos',
  VEHICULOS: 'Vehículos',
  EQUIPOS_COMPUTACIONALES: 'Equipos computacionales',
  MUEBLES_UTILES: 'Muebles y útiles',
  SOFTWARE: 'Software y hardware',
  INVERSIONES_ACTIVO_FIJO: 'Inversiones en activo fijo',
  OTROS: 'Otros activos fijos',
  TERRENOS: 'Terrenos',
};

export interface CuentasActivo { accountAssetId?: string; accountDepreciationId?: string; accountExpenseId?: string; costCenter?: string; expenseItem?: string }
export type ActivoContable = ActivoDepreciable & CuentasActivo & { id: string; code: string; name: string; bajaFecha?: string; bajaMotivo?: string };
export interface ActivoCalculado { activo: ActivoContable; calculo: CalculoDepreciacion }

/** Pesos con el signo delante: -$1.000 */
export const pesosAF = (n: number) => `${Math.round(n) < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('es-CL')}`;

/** El plan de cuentas manda: solo son de activo fijo las cuentas marcadas "Activo fijo = SI". */
export const esCuentaActivoFijo = (a?: ChartOfAccount): boolean => !!a && a.esActivoFijo === true && a.isImputable !== false;

const linea = (acc: ChartOfAccount, debit: number, credit: number, gloss: string, a?: CuentasActivo): VoucherLine => ({
  accountId: acc.id, accountCode: acc.code, accountName: acc.name, debit, credit, gloss,
  ...(acc.requiereCentroCosto && a?.costCenter ? { costCenter: a.costCenter } : {}),
  ...(acc.requiereItemGasto && a?.expenseItem ? { expenseItem: a.expenseItem } : {}),
});
/** Une líneas de la misma cuenta, lado y análisis. */
function unir(ls: VoucherLine[]): VoucherLine[] {
  const m = new Map<string, VoucherLine>();
  ls.filter(l => l.debit || l.credit).forEach(l => {
    const k = [l.accountId, l.debit ? 'D' : 'H', l.costCenter || '', l.expenseItem || ''].join('|');
    const x = m.get(k);
    if (x) { x.debit += l.debit; x.credit += l.credit; } else m.set(k, { ...l });
  });
  return [...m.values()].map((l, i) => ({ ...l, id: `l${i + 1}` }));
}
export interface Asiento { lineas: VoucherLine[]; total: number; faltan: string[] }
const cerrar = (lineas: VoucherLine[], faltan: string[]): Asiento => { const l = unir(lineas); return { lineas: l, total: l.reduce((t, x) => t + x.debit, 0), faltan }; };
const falta = (a: ActivoContable, que: string) => `${a.code} ${a.name}: falta ${que}`;

const noMarcada = (a: ActivoContable, c: ChartOfAccount) => `${a.code} ${a.name}: la cuenta ${c.code} ${c.name} no está marcada como activo fijo en el plan de cuentas`;

/** Depreciación del año: gasto contra depreciación acumulada, cada bien en sus cuentas. */
export function asientoDepreciacion(filas: ActivoCalculado[], accounts: ChartOfAccount[], periodo: string): Asiento {
  const cta = (id?: string) => accounts.find(a => a.id === id);
  const faltan: string[] = []; const ls: VoucherLine[] = [];
  const g = `Depreciación acumulada enero a ${periodo}`;
  filas.forEach(({ activo: a, calculo }) => {
    const m = calculo.financiero.ejercicio;
    if (m <= 0) return;
    const gasto = cta(a.accountExpenseId), acum = cta(a.accountDepreciationId);
    if (!gasto) faltan.push(falta(a, 'la cuenta de gasto por depreciación'));
    if (!acum) faltan.push(falta(a, 'la cuenta de depreciación acumulada'));
    else if (!esCuentaActivoFijo(acum)) faltan.push(noMarcada(a, acum));
    if (gasto?.requiereCentroCosto && !a.costCenter) faltan.push(falta(a, 'el centro de costo'));
    if (gasto?.requiereItemGasto && !a.expenseItem) faltan.push(falta(a, 'el ítem de gasto'));
    if (gasto && acum) ls.push(linea(gasto, m, 0, g, a), linea(acum, 0, m, g, a));
  });
  return cerrar(ls, faltan);
}

/** Corrección monetaria del año (Art. 41 LIR): actualiza el bien y su depreciación acumulada contra la cuenta de C.M. */
export function asientoCorreccion(filas: ActivoCalculado[], accounts: ChartOfAccount[], cuentaCMId: string | undefined, periodo: string): Asiento {
  const cta = (id?: string) => accounts.find(a => a.id === id);
  const cm = cta(cuentaCMId);
  const faltan: string[] = cm ? [] : ['Falta elegir la cuenta de corrección monetaria']; const ls: VoucherLine[] = [];
  const g = `Corrección monetaria activo fijo acumulada enero a ${periodo}`;
  filas.forEach(({ activo: a, calculo }) => {
    const { cmBruto: b, cmDepAcumulada: d } = calculo.financiero;
    if (!b && !d) return;
    const bien = cta(a.accountAssetId), acum = cta(a.accountDepreciationId);
    if (b && !bien) faltan.push(falta(a, 'la cuenta de balance del activo'));
    if (b && bien && !esCuentaActivoFijo(bien)) faltan.push(noMarcada(a, bien));
    if (d && acum && !esCuentaActivoFijo(acum)) faltan.push(noMarcada(a, acum));
    if (d && !acum) faltan.push(falta(a, 'la cuenta de depreciación acumulada'));
    if (bien && b) ls.push(linea(bien, b, 0, g, a));
    if (acum && d) ls.push(linea(acum, 0, d, g, a));
    if (cm && b !== d) ls.push(b > d ? linea(cm, 0, b - d, g, a) : linea(cm, d - b, 0, g, a));
  });
  return cerrar(ls, faltan);
}

/** Ajustes a valor razonable vigentes del bien en el ejercicio: los de fecha anterior a su baja. */
export const ajustesVRde = ({ activo: a, calculo }: ActivoCalculado, anio: number) => calculo.financiero.ajustesVR.filter(x => !a.bajaFecha || finDeMes(anio, x.mes) < a.bajaFecha);
/**
 * Ajuste a valor razonable de un mes, contra la cuenta del bien. El alza va a superávit (patrimonio), salvo la parte que
 * repone una pérdida anterior; la baja va a pérdida, salvo la parte que cubre su superávit. No se reversa.
 */
export function asientoValorRazonable(filas: ActivoCalculado[], accounts: ChartOfAccount[], cuentas: { superavit?: string; deterioro?: string }, anio: number, mes: number): Asiento {
  const cta = (id?: string) => accounts.find(a => a.id === id);
  const faltan = new Set<string>(); const ls: VoucherLine[] = []; const g = `Ajuste a valor razonable activo fijo ${nombrePeriodoAF(anio, mes)}`;
  const lado = (acc: ChartOfAccount, monto: number, a: ActivoContable) => ls.push(linea(acc, monto > 0 ? monto : 0, monto < 0 ? -monto : 0, g, a));
  filas.forEach(f => ajustesVRde(f, anio).filter(x => x.mes === mes && x.monto).forEach(x => {
    const a = f.activo, bien = cta(a.accountAssetId), sup = cta(cuentas.superavit), det = cta(cuentas.deterioro);
    if (!bien) faltan.add(falta(a, 'la cuenta de balance del activo')); else if (!esCuentaActivoFijo(bien)) faltan.add(noMarcada(a, bien));
    if (x.superavit && !sup) faltan.add('Falta elegir la cuenta de superávit por valor razonable');
    if (x.resultado && !det) faltan.add('Falta elegir la cuenta de pérdida por valor razonable');
    if (x.resultado && det?.requiereCentroCosto && !a.costCenter) faltan.add(falta(a, 'el centro de costo'));
    if (x.resultado && det?.requiereItemGasto && !a.expenseItem) faltan.add(falta(a, 'el ítem de gasto'));
    if (bien) lado(bien, x.monto, a);
    if (sup && x.superavit) lado(sup, -x.superavit, a);
    if (det && x.resultado) lado(det, -x.resultado, a);
  }));
  return cerrar(ls, [...faltan]);
}

/** Superávit que le queda al bien al darse de baja en el ejercicio (0 si sigue vigente). */
export const superavitAlBaja = (f: ActivoCalculado, anio: number) => (f.activo.bajaFecha?.startsWith(`${anio}-`) ? f.calculo.financiero.superavitInicial + ajustesVRde(f, anio).reduce((t, x) => t + x.superavit, 0) : 0);
/** Bajas del mes: el superávit de cada bien pasa a resultados acumulados, dentro del patrimonio y sin pasar por resultado (NIC 16, 41). */
export function asientoTraspasoSuperavit(filas: ActivoCalculado[], accounts: ChartOfAccount[], cuentas: { superavit?: string; acumulados?: string }, anio: number, mes: number): Asiento {
  const cta = (id?: string) => accounts.find(a => a.id === id);
  const sup = cta(cuentas.superavit), acu = cta(cuentas.acumulados), faltan = new Set<string>(), ls: VoucherLine[] = [];
  filas.filter(f => Number(String(f.activo.bajaFecha || '').slice(5, 7)) === mes).forEach(f => {
    const monto = superavitAlBaja(f, anio);
    if (monto <= 0) return;
    if (!sup) faltan.add('Falta elegir la cuenta de superávit por valor razonable');
    if (!acu) faltan.add('Falta elegir la cuenta de resultados acumulados');
    const g = `Superávit de ${f.activo.code} ${f.activo.name} dado de baja`;
    if (sup && acu) ls.push(linea(sup, monto, 0, g, f.activo), linea(acu, 0, monto, g, f.activo));
  });
  return cerrar(ls, [...faltan]);
}

export const esCorreccionAF = (v: Voucher) => (v as any).tipoActivoFijo === 'CORRECCION_MONETARIA';

// ── Proceso mensual ────────────────────────────────────────────────────────────────────────────────────────────

const MESES_AF = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const nombrePeriodoAF = (anio: number, mes: number) => `${MESES_AF[mes - 1]} ${anio}`;
export const finDeMes = (anio: number, mes: number) => new Date(Date.UTC(anio, mes, 0)).toISOString().slice(0, 10);
/** ¿El bien está en el auxiliar al cierre del mes? (comprado hasta ese día y sin baja hasta ese día) */
export const estaVigente = (a: { acquisitionDate?: string; bajaFecha?: string }, fin: string) => String(a.acquisitionDate || '').slice(0, 10) <= fin && !(a.bajaFecha && a.bajaFecha <= fin);

export type TipoProcesoAF = 'DEPRECIACION' | 'CORRECCION_MONETARIA' | 'VALOR_RAZONABLE' | 'TRASPASO_SUPERAVIT';
export interface ProcesoAF { v: Voucher; tipo: TipoProcesoAF; mes: number; reversaDe?: string }
const TIPOS_SIN_REVERSA: TipoProcesoAF[] = ['VALOR_RAZONABLE', 'TRASPASO_SUPERAVIT'];
const esValorRazonable = (v: Voucher) => TIPOS_SIN_REVERSA.includes((v as any).tipoActivoFijo);
/** Comprobantes vigentes de valor razonable del año: ajustes y traspasos de superávit por bajas. */
export const valorRazonableDelAnio = (vouchers: Voucher[], anio: number) => vouchers.filter(v => v.origin === 'ACTIVO_FIJO' && esValorRazonable(v) && v.status !== 'Anulado' && String(v.date || '').startsWith(`${anio}-`));
/** Comprobantes vigentes del proceso acumulado (depreciación, C.M. y sus reversas) en el año; los anulados no cuentan. */
export function procesosDelAnio(vouchers: Voucher[], anio: number): ProcesoAF[] {
  return vouchers.filter(v => v.origin === 'ACTIVO_FIJO' && !esValorRazonable(v) && v.status !== 'Anulado' && String(v.date || '').startsWith(`${anio}-`))
    .map(v => ({ v, tipo: esCorreccionAF(v) ? 'CORRECCION_MONETARIA' as const : 'DEPRECIACION' as const, mes: Number(v.date.slice(5, 7)), reversaDe: (v as any).reversaDe }));
}

/** `clave` identifica al comprobante nuevo; una reversa puede apuntar a él (`reversaDe` = clave) antes de que tenga id. */
export interface ComprobanteProceso { clave: string; clase: 'REVERSA' | 'PROCESO'; tipo: TipoProcesoAF; fecha: string; glosa: string; lineas: VoucherLine[]; total: number; reversaDe?: string; reemplaza: string[] }
/**
 * Proceso del mes, en cualquier orden y las veces que sea necesario: contabiliza el acumulado de enero al mes y deja las
 * reversas donde corresponden. Cada proceso se reversa el día 1 del siguiente mes procesado del mismo año; el último queda
 * sin reversa. Reprocesar reemplaza el comprobante del mes y su reversa en el mes siguiente; si ya no existen, los crea.
 * Con `deshacer` se quita el proceso del mes. `anular` son comprobantes que sobran y no tienen reemplazo directo.
 */
export function planProcesoMensual(o: { vouchers: Voucher[]; anio: number; mes: number; depreciacion: Asiento; correccion: Asiento | null; valorRazonable?: (mes: number) => Asiento; traspasoSuperavit?: (mes: number) => Asiento; deshacer?: boolean }): { comprobantes: ComprobanteProceso[]; anular: string[]; bloqueos: string[]; notas: string[] } {
  const { anio, mes } = o; const nombre = nombrePeriodoAF(anio, mes).toUpperCase();
  const ps = procesosDelAnio(o.vouchers, anio);
  const bloqueos: string[] = [], notas: string[] = [], anular: string[] = [];
  const previas: ComprobanteProceso[] = [], proceso: ComprobanteProceso[] = [], siguientes: ComprobanteProceso[] = [];
  const nuevos: [TipoProcesoAF, Asiento | null, string][] = [['DEPRECIACION', o.deshacer ? null : o.depreciacion, 'DEPRECIACION'], ['CORRECCION_MONETARIA', o.deshacer ? null : o.correccion, 'CORRECCION MONETARIA']];
  const meses = [...new Set([...ps.filter(p => !p.reversaDe && p.mes !== mes).map(p => p.mes), ...(nuevos.some(([, a]) => a?.lineas.length) ? [mes] : [])])].sort((a, b) => a - b);
  nuevos.forEach(([tipo, asiento, texto]) => {
    const propios = ps.filter(p => p.tipo === tipo && !p.reversaDe), reversas = ps.filter(p => p.tipo === tipo && p.reversaDe);
    const delMes = propios.filter(p => p.mes === mes).map(p => p.v.id);
    const cadena: { id: string; mes: number; numero?: number; lineas: VoucherLine[] }[] = propios.filter(p => p.mes !== mes).map(p => ({ id: p.v.id, mes: p.mes, numero: p.v.voucherNumber, lineas: p.v.lines || [] }));
    if (asiento?.lineas.length) {
      proceso.push({ clave: `nuevo-${tipo}`, clase: 'PROCESO', tipo, fecha: finDeMes(anio, mes), glosa: `${texto} ACTIVO FIJO ACUMULADA A ${nombre}`, lineas: asiento.lineas, total: asiento.total, reemplaza: delMes });
      cadena.push({ id: `nuevo-${tipo}`, mes, lineas: asiento.lineas });
    } else anular.push(...delMes);
    const usadas = new Set<string>();
    cadena.sort((a, b) => a.mes - b.mes).forEach(e => {
      const sigue = meses.find(m => m > e.mes);
      const suyas = reversas.filter(r => r.reversaDe === e.id);
      const buena = suyas.find(r => r.mes === sigue);
      if (buena) { usadas.add(buena.v.id); return; }
      if (!sigue) return;
      const lineas = e.lineas.map((l, i) => ({ ...l, id: `l${i + 1}`, debit: Number(l.credit) || 0, credit: Number(l.debit) || 0, gloss: `Reversa ${l.gloss || ''}`.trim() }));
      // La reversa que se rehace reemplaza a la anterior: la del mismo comprobante, o la del que se está reprocesando
      const viejas = reversas.filter(r => r.reversaDe === e.id || (e.id.startsWith('nuevo-') && delMes.includes(r.reversaDe!))).map(r => r.v.id);
      viejas.forEach(id => usadas.add(id));
      (sigue <= mes ? previas : siguientes).push({ clave: `reversa-${tipo}-${e.mes}`, clase: 'REVERSA', tipo, fecha: `${anio}-${String(sigue).padStart(2, '0')}-01`, glosa: `REVERSA ${texto} ACTIVO FIJO ${nombrePeriodoAF(anio, e.mes).toUpperCase()}${e.numero ? ` (COMPROBANTE N° ${e.numero})` : ''}`, lineas, total: lineas.reduce((t, l) => t + l.debit, 0), reversaDe: e.id, reemplaza: viejas });
    });
    anular.push(...reversas.filter(r => !usadas.has(r.v.id)).map(r => r.v.id));
  });
  // Valor razonable: un comprobante por mes con ajuste, sin reversa. Se ponen al día los meses hasta el que se procesa
  const vr: ComprobanteProceso[] = [], hechos = valorRazonableDelAnio(o.vouchers, anio);
  const firma = (ls: VoucherLine[]) => ls.map(l => [l.accountId, Number(l.debit) || 0, Number(l.credit) || 0, l.costCenter || '', l.expenseItem || ''].join('|')).sort().join(';');
  ([['VALOR_RAZONABLE', o.valorRazonable, 'AJUSTE A VALOR RAZONABLE ACTIVO FIJO'], ['TRASPASO_SUPERAVIT', o.traspasoSuperavit, 'TRASPASO DE SUPERAVIT POR BAJAS DE ACTIVO FIJO']] as [TipoProcesoAF, ((m: number) => Asiento) | undefined, string][]).forEach(([tipo, asientoDe, texto]) => {
    for (let k = 1; k <= mes; k++) {
      const suyos = hechos.filter(v => (v as any).tipoActivoFijo === tipo && Number(v.date.slice(5, 7)) === k);
      if (o.deshacer) { if (k === mes) anular.push(...suyos.map(v => v.id)); continue; }
      const asiento = asientoDe?.(k);
      if (!asiento) continue;
      if (!asiento.lineas.length) { anular.push(...suyos.map(v => v.id)); continue; }
      if (suyos.length === 1 && firma(suyos[0].lines || []) === firma(asiento.lineas)) continue;
      vr.push({ clave: `${tipo}-${k}`, clase: 'PROCESO', tipo, fecha: finDeMes(anio, k), glosa: `${texto} ${nombrePeriodoAF(anio, k).toUpperCase()}`, lineas: asiento.lineas, total: asiento.total, reemplaza: suyos.map(v => v.id) });
    }
  });
  const comprobantes = [...previas, ...proceso, ...vr, ...siguientes];
  if (!o.deshacer) {
    if (mes > 1 && !ps.some(p => p.mes === mes - 1 && !p.reversaDe)) notas.push(`No hay proceso de ${nombrePeriodoAF(anio, mes - 1)}${previas.length ? '; se reversa el último contabilizado' : ', así que no hay nada que reversar'}.`);
    if (siguientes.length) notas.push(`También se rehace la reversa en ${[...new Set(siguientes.map(c => nombrePeriodoAF(anio, Number(c.fecha.slice(5, 7)))))].join(', ')}.`);
    if (!proceso.length && !vr.length) bloqueos.push('No hay depreciación ni corrección monetaria que contabilizar en este mes.');
  }
  return { comprobantes, anular, bloqueos, notas };
}

// ── Cuadratura del auxiliar con la contabilidad ────────────────────────────────────────────────────────────────

export interface Tramo { inicial: number; altas: number; bajas: number; saldo: number }
export interface FilaCuadratura { accountId: string; code: string; name: string; tipo: 'Activo' | 'Dep. acumulada'; auxiliar: Tramo; contabilidad: Tramo; diferencia: number }
/** Diferencia de redondeo aceptada por cuenta. */
export const TOLERANCIA_AF = 5;
/**
 * Por cuenta marcada como activo fijo: saldo inicial, altas y bajas del año hasta el mes, según el auxiliar (los bienes) y
 * según la contabilidad, sin contar los comprobantes del propio proceso. Los saldos acreedores van en negativo.
 * `filas` trae TODOS los bienes, también los dados de baja.
 */
export function cuadraturaActivoFijo(filas: ActivoCalculado[], accounts: ChartOfAccount[], vouchers: Voucher[], anio: number, mes = 12): FilaCuadratura[] {
  const inicio = `${anio}-01-01`, fin = finDeMes(anio, mes);
  const validos = vouchers.filter(v => v.status !== 'Anulado' && v.date && v.date <= fin);
  const cero = (): Tramo => ({ inicial: 0, altas: 0, bajas: 0, saldo: 0 });
  const libros = new Map<string, Tramo>();
  validos.forEach(v => {
    if (v.origin === 'ACTIVO_FIJO' && v.date.startsWith(`${anio}-`)) return;
    // La apertura automática repite saldos que ya están en los años anteriores cargados
    if (v.origin === ORIGEN_APERTURA && validos.some(x => x.date < v.date)) return;
    (v.lines || []).forEach(l => {
      const t = libros.get(l.accountId) || cero(); const d = Number(l.debit) || 0, c = Number(l.credit) || 0;
      if (v.date <= inicio) t.inicial += d - c; else { t.altas += d; t.bajas -= c; }
      libros.set(l.accountId, t);
    });
  });
  const m = new Map<string, { acc: ChartOfAccount; tipo: FilaCuadratura['tipo']; aux: Tramo }>();
  const sumar = (id: string | undefined, tipo: FilaCuadratura['tipo'], campo: 'inicial' | 'altas' | 'bajas', monto: number) => {
    const acc = accounts.find(a => a.id === id);
    if (!acc || !esCuentaActivoFijo(acc)) return;
    const x = m.get(acc.id) || { acc, tipo, aux: cero() };
    x.aux[campo] += monto; m.set(acc.id, x);
  };
  filas.forEach(fila => {
    const { activo: a, calculo: c } = fila;
    const compra = String(a.acquisitionDate || '').slice(0, 10), baja = a.bajaFecha || '';
    if (compra > fin || (baja && baja < inicio)) return;
    const delAnio = compra >= inicio && !(Number(a.aperturaAnio) > 0);
    const bruto = delAnio ? Math.round(Number(a.acquisitionValue) || 0)
      : c.financiero.brutoInicial;
    const dep = delAnio ? 0 : c.financiero.depAcumuladaInicial;
    sumar(a.accountAssetId, 'Activo', delAnio ? 'altas' : 'inicial', bruto);
    sumar(a.accountDepreciationId, 'Dep. acumulada', 'inicial', -dep);
    if (baja && baja <= fin) { sumar(a.accountAssetId, 'Activo', 'bajas', -bruto - ajustesVRde(fila, anio).reduce((t, x) => t + x.monto, 0)); sumar(a.accountDepreciationId, 'Dep. acumulada', 'altas', dep); }
  });
  accounts.filter(esCuentaActivoFijo).forEach(acc => {
    const t = libros.get(acc.id);
    if (!m.has(acc.id) && t && (Math.round(t.inicial) || Math.round(t.altas) || Math.round(t.bajas))) m.set(acc.id, { acc, tipo: t.inicial + t.altas + t.bajas < 0 ? 'Dep. acumulada' : 'Activo', aux: cero() });
  });
  const cerrarTramo = (t: Tramo): Tramo => { const x = { inicial: Math.round(t.inicial), altas: Math.round(t.altas), bajas: Math.round(t.bajas) }; return { ...x, saldo: x.inicial + x.altas + x.bajas }; };
  return [...m.values()].map(({ acc, tipo, aux }) => {
    const auxiliar = cerrarTramo(aux), contabilidad = cerrarTramo(libros.get(acc.id) || cero());
    return { accountId: acc.id, code: acc.code, name: acc.name, tipo, auxiliar, contabilidad, diferencia: auxiliar.saldo - contabilidad.saldo };
  }).sort((a, b) => a.code.localeCompare(b.code));
}

// ── Ajuste a la RLI ────────────────────────────────────────────────────────────────────────────────────────────

export interface PropuestaRLI { ajustes: AjusteRenta[]; neto: number; /** Lo que falta (o sobra) para llevar el activo fijo de libros a valor tributario en el CPT. */ ajusteCPT: number; contabilizado: number; calculado: number; lista: boolean; motivo: string }
/**
 * Ajuste a la RLI que propone el activo fijo: agrega lo que los libros llevaron a resultado y deduce lo tributario.
 * `filas` son TODOS los bienes calculados al año completo. Solo está lista cuando diciembre está procesado y lo
 * contabilizado coincide con el cálculo: no se puede agregar una depreciación que no está en los libros.
 */
export function propuestaRLI(filas: ActivoCalculado[], vouchers: Voucher[], anio: number): PropuestaRLI {
  const fin = finDeMes(anio, 12), inicio = `${anio}-01-01`;
  const vig = filas.filter(f => estaVigente(f.activo, fin));
  const suma = (fs: ActivoCalculado[], g: (c: CalculoDepreciacion) => number) => fs.reduce((t, f) => t + g(f.calculo), 0);
  const financiera = suma(vig, c => c.financiero.ejercicio), tributaria = suma(vig, c => c.tributario.ejercicio);
  const cm = suma(vig, c => c.tributario.reajuste - c.financiero.reajuste);
  const bajas = filas.filter(f => f.activo.bajaFecha && f.activo.bajaFecha >= inicio && f.activo.bajaFecha <= fin && (String(f.activo.acquisitionDate).slice(0, 10) < inicio || Number(f.activo.aperturaAnio) > 0));
  const vrDe = (f: ActivoCalculado, k: 'monto' | 'resultado') => ajustesVRde(f, anio).reduce((t, x) => t + x[k], 0);
  const resultadoVR = filas.reduce((t, f) => t + vrDe(f, 'resultado'), 0);
  const costo = bajas.reduce((t, f) => t + vrDe(f, 'monto'), 0) + suma(bajas, c => (c.financiero.brutoInicial - c.financiero.depAcumuladaInicial) - (c.tributario.brutoInicial - c.tributario.depAcumuladaInicial));
  const ajustes: AjusteRenta[] = [];
  const poner = (id: string, concepto: string, monto: number) => { if (monto) ajustes.push({ id: `af-${id}`, concepto, tipo: monto > 0 ? 'AGREGADO' : 'DEDUCCION', monto: Math.abs(monto) }); };
  poner('fin', 'Depreciación financiera (activo fijo)', financiera);
  poner('trib', 'Depreciación tributaria (activo fijo)', -tributaria);
  poner('cm', 'Diferencia de corrección monetaria del activo fijo', cm);
  poner('vr', resultadoVR < 0 ? 'Pérdida por valor razonable del activo fijo' : 'Recuperación por valor razonable del activo fijo', -resultadoVR);
  poner('baja', 'Diferencia de costo de activos dados de baja', costo);
  const dep = procesosDelAnio(vouchers, anio).filter(p => p.tipo === 'DEPRECIACION');
  const contabilizado = dep.reduce((t, p) => t + (p.reversaDe ? -1 : 1) * (p.v.lines || []).reduce((n, l) => n + (Number(l.debit) || 0), 0), 0);
  // El valor razonable contabilizado en las cuentas de los bienes debe ser el calculado
  const ctas = new Set(filas.map(f => f.activo.accountAssetId));
  const vrLibros = valorRazonableDelAnio(vouchers, anio).reduce((t, v) => t + (v.lines || []).reduce((n, l) => n + (ctas.has(l.accountId) ? (Number(l.debit) || 0) - (Number(l.credit) || 0) : 0), 0), 0);
  const vrAlDia = vrLibros === filas.reduce((t, f) => t + vrDe(f, 'monto'), 0);
  const ajusteCPT = suma(vig, c => c.tributario.valorNetoFinal - c.financiero.valorLibros);
  const diciembre = dep.some(p => p.mes === 12 && !p.reversaDe);
  const motivo = !ajustes.length && !ajusteCPT ? '' : !diciembre && financiera ? `Falta procesar diciembre ${anio} en Activo Fijo.` : contabilizado !== financiera || !vrAlDia ? 'Lo contabilizado no coincide con el cálculo actual: vuelve a procesar diciembre en Activo Fijo.' : '';
  return { ajustes, neto: financiera - tributaria + cm - resultadoVR + costo, ajusteCPT, contabilizado, calculado: financiera, lista: (ajustes.length > 0 || ajusteCPT !== 0) && !motivo, motivo };
}

// ── Movimientos del mes en las cuentas de activo fijo ──────────────────────────────────────────────────────────

export interface MovimientoAF { clave: string; v: Voucher; linea: VoucherLine; cuenta: ChartOfAccount; tipo: 'ALTA' | 'BAJA'; monto: number; registrado: number; pendiente: number; bienes: string[] }
/**
 * Registros del mes en las cuentas de los bienes (sin el proceso ni la apertura) y cuánto de cada uno ya está en el
 * auxiliar: primero los bienes creados desde ese registro; después, los que calzan en cuenta, mes y monto.
 */
export function movimientosDelMes(activos: (ActivoContable & { origenLinea?: string; bajaLinea?: string })[], accounts: ChartOfAccount[], vouchers: Voucher[], anio: number, mes: number): MovimientoAF[] {
  const desde = `${anio}-${String(mes).padStart(2, '0')}-01`, fin = finDeMes(anio, mes);
  const deDepreciacion = new Set(activos.map(a => a.accountDepreciationId).filter(Boolean));
  const cuentas = new Map(accounts.filter(a => esCuentaActivoFijo(a) && !deDepreciacion.has(a.id)).map(a => [a.id, a]));
  const movs: MovimientoAF[] = [];
  vouchers.filter(v => v.status !== 'Anulado' && v.date && v.date >= desde && v.date <= fin && v.date !== `${anio}-01-01` && v.origin !== 'ACTIVO_FIJO' && v.origin !== ORIGEN_APERTURA).forEach(v => {
    (v.lines || []).forEach((l, i) => {
      const cuenta = cuentas.get(l.accountId); const d = Math.round(Number(l.debit) || 0), c = Math.round(Number(l.credit) || 0);
      if (!cuenta || d === c) return;
      movs.push({ clave: `${v.id}|${i}`, v, linea: l, cuenta, tipo: d > c ? 'ALTA' : 'BAJA', monto: Math.abs(d - c), registrado: 0, pendiente: Math.abs(d - c), bienes: [] });
    });
  });
  movs.sort((a, b) => a.v.date.localeCompare(b.v.date) || (a.v.voucherNumber || 0) - (b.v.voucherNumber || 0));
  const usar = (m: MovimientoAF, a: ActivoContable, monto: number) => { m.registrado += monto; m.pendiente = Math.max(0, m.monto - m.registrado); m.bienes.push(a.code); };
  const delMes = (f?: string) => !!f && f >= desde && f <= fin;
  const valor = (a: ActivoContable) => Math.round(Number(a.acquisitionValue) || 0);
  const altas = activos.filter(a => !(Number(a.aperturaAnio) > 0) && delMes(String(a.acquisitionDate || '').slice(0, 10)));
  const bajas = activos.filter(a => delMes(a.bajaFecha));
  activos.forEach(a => { const m = a.origenLinea && movs.find(x => x.clave === a.origenLinea); if (m) usar(m, a, valor(a)); });
  bajas.forEach(a => { const m = a.bajaLinea && movs.find(x => x.clave === a.bajaLinea); if (m) usar(m, a, m.pendiente); });
  altas.filter(a => !a.origenLinea).forEach(a => { const m = movs.find(x => x.tipo === 'ALTA' && x.cuenta.id === a.accountAssetId && !x.registrado && Math.abs(x.monto - valor(a)) <= 1); if (m) usar(m, a, valor(a)); });
  bajas.filter(a => !a.bajaLinea).forEach(a => { const m = movs.find(x => x.tipo === 'BAJA' && x.cuenta.id === a.accountAssetId && !x.registrado && (Math.abs(x.monto - valor(a)) <= 1 || Math.abs(x.monto - Math.round(Number(a.aperturaValor) || 0)) <= 1)); if (m) usar(m, a, m.pendiente); });
  return movs;
}

// ── Carga desde Excel ──────────────────────────────────────────────────────────────────────────────────────────

type ColumnaCuenta = 'activo' | 'depreciacion' | 'gasto' | 'centro' | 'item';
export interface FilaImportada { fila: number; codigo: string; nombre: string; grupo: string; category: string; fecha: string; valor: number; depAcumulada: number; mesesRestantes: number; valorTrib?: number; depTrib?: number; mesesTrib?: number; cuentas: Record<ColumnaCuenta, string>; errores: string[] }
const plano = (t: unknown) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim().replace(/\s+/g, ' ');

/** Fecha de Excel (número de serie), dd/mm/aaaa o aaaa-mm-dd → AAAA-MM-DD; '' si no se entiende. */
export function fechaDeCelda(v: unknown): string {
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000).toISOString().slice(0, 10);
  const t = String(v ?? '').trim();
  let m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(t); let y = 0, me = 0, d = 0;
  if (m) { d = +m[1]; me = +m[2]; y = +m[3]; } else if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t))) { y = +m[1]; me = +m[2]; d = +m[3]; } else return '';
  const f = new Date(Date.UTC(y, me - 1, d));
  return f.getUTCMonth() === me - 1 && f.getUTCDate() === d ? f.toISOString().slice(0, 10) : '';
}
const montoDe = (v: unknown): number => {
  if (typeof v === 'number') return Math.round(v);
  const t = String(v ?? '').replace(/[$\s]/g, '');
  return /^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+(,\d+)?$/.test(t) ? Math.round(Number(t.replace(/\./g, '').replace(',', '.'))) : NaN;
};
export const categoriaDeGrupo = (g: string): string => {
  const p = plano(g);
  return Object.keys(CATEGORIAS_AF).find(k => k === p.replace(/ /g, '_') || plano(CATEGORIAS_AF[k]) === p) || 'OTROS';
};

export const COLUMNAS_AF = ['Código', 'Descripción', 'Grupo', 'Fecha compra', 'Valor al cierre', 'Dep. acumulada al cierre', 'Meses por depreciar'];
/** Columnas de cuentas: van en la plantilla. Si alguna viene vacía, se completa en pantalla. */
export const COLUMNAS_CUENTAS_AF = ['Cuenta activo', 'Cuenta dep. acumulada', 'Cuenta gasto', 'Centro de costo', 'Ítem de gasto'];
/** Solo si la parte tributaria viene distinta de los libros. Vacías = igual a libros. */
export const COLUMNAS_TRIB_AF = ['Valor tributario', 'Dep. acumulada tributaria', 'Meses tributarios por depreciar'];
const CLAVES_CUENTA: ColumnaCuenta[] = ['activo', 'depreciacion', 'gasto', 'centro', 'item'];

/**
 * Convierte los códigos de la planilla en cuentas, centros e ítems de la empresa. Lo que no existe se informa: no se
 * reemplaza por algo parecido. Centro e ítem solo se guardan si la cuenta de gasto los exige.
 */
export function resolverCuentasPlanilla(filas: FilaImportada[], accounts: ChartOfAccount[], centros: { code: string; name: string }[], items: { code: string; name: string }[]): { porActivo: Record<string, CuentasActivo>; errores: string[] } {
  const cod = (t: string) => plano(t).replace(/[.\s-]/g, '');
  const errores: string[] = []; const porActivo: Record<string, CuentasActivo> = {};
  // Acepta "4102001" o "4102001 COSTO DE VENTAS"
  const buscar = <T extends { code: string }>(lista: T[], t: string) => lista.find(x => cod(x.code) === cod(t)) || lista.find(x => cod(x.code) === cod(t.trim().split(/\s+/)[0]));
  filas.forEach(f => {
    const donde = `Fila ${f.fila} ${f.nombre}`;
    const cuenta = (t: string, que: string) => {
      if (!t) return undefined;
      const a = buscar(accounts, t);
      if (!a) { errores.push(`${donde}: la ${que} ${t} no existe en el plan de cuentas`); return undefined; }
      if (que !== 'cuenta de gasto' && a.esActivoFijo !== true) { errores.push(`${donde}: la ${que} ${a.code} ${a.name} no está marcada como activo fijo en el plan de cuentas`); return undefined; }
      if (a.isImputable === false) { errores.push(`${donde}: la ${que} ${a.code} ${a.name} es de título, no imputable`); return undefined; }
      return a;
    };
    const de = (lista: { code: string; name: string }[], t: string, que: string) => {
      if (!t) return undefined;
      const x = buscar(lista, t) || lista.find(y => plano(y.name) === plano(t));
      if (!x) errores.push(`${donde}: el ${que} ${t} no existe`);
      return x?.code;
    };
    const bien = cuenta(f.cuentas.activo, 'cuenta de activo'), dep = cuenta(f.cuentas.depreciacion, 'cuenta de depreciación acumulada'), gasto = cuenta(f.cuentas.gasto, 'cuenta de gasto');
    const cc = de(centros, f.cuentas.centro, 'centro de costo'), it = de(items, f.cuentas.item, 'ítem de gasto');
    porActivo[f.codigo] = {
      ...(bien ? { accountAssetId: bien.id } : {}), ...(dep ? { accountDepreciationId: dep.id } : {}), ...(gasto ? { accountExpenseId: gasto.id } : {}),
      ...(gasto?.requiereCentroCosto && cc ? { costCenter: cc } : {}), ...(gasto?.requiereItemGasto && it ? { expenseItem: it } : {}),
    };
  });
  return { porActivo, errores };
}

/** Interpreta la planilla (matriz de celdas). Cada fila mala dice por qué. */
export function leerPlanillaActivos(celdas: unknown[][], codigosExistentes: string[], anioCierre: number): { filas: FilaImportada[]; error?: string } {
  const nCab = celdas.findIndex(f => { const c = (f || []).map(plano); return COLUMNAS_AF.every(x => c.includes(plano(x))); });
  if (nCab < 0) return { filas: [], error: `La planilla debe tener estas columnas: ${COLUMNAS_AF.join(', ')}.` };
  const cab = celdas[nCab].map(plano); const col = COLUMNAS_AF.map(x => cab.indexOf(plano(x)));
  const colCuenta = COLUMNAS_CUENTAS_AF.map(x => cab.indexOf(plano(x)));
  const colTrib = COLUMNAS_TRIB_AF.map(x => cab.indexOf(plano(x)));
  const usados = new Set(codigosExistentes.map(plano));
  const filas: FilaImportada[] = [];
  celdas.slice(nCab + 1).forEach((f, i) => {
    const v = col.map(c => (f || [])[c]);
    if (v.every(x => x === undefined || x === null || String(x).trim() === '')) return;
    const errores: string[] = [];
    const codigo = String(v[0] ?? '').trim(), nombre = plano(v[1]), grupo = String(v[2] ?? '').trim(), fecha = fechaDeCelda(v[3]);
    const valor = montoDe(v[4]), dep = montoDe(v[5]), meses = montoDe(v[6]);
    if (!codigo) errores.push('sin código'); else if (usados.has(plano(codigo))) errores.push('el código ya existe'); else usados.add(plano(codigo));
    if (!nombre) errores.push('sin descripción');
    if (!grupo) errores.push('sin grupo');
    if (!fecha) errores.push('fecha no válida'); else if (fecha > `${anioCierre}-12-31`) errores.push(`comprado después del cierre ${anioCierre}`);
    if (!(valor > 0)) errores.push('valor no válido');
    if (!(dep >= 0)) errores.push('depreciación no válida'); else if (dep > valor) errores.push('la depreciación supera el valor');
    if (!(meses >= 0)) errores.push('meses no válidos');
    const [valorTrib, depTrib, mesesTrib] = colTrib.map(c => { const x = c < 0 ? '' : String((f || [])[c] ?? '').trim(); return x ? montoDe((f || [])[c]) : undefined; });
    if ([valorTrib, depTrib, mesesTrib].some(n => n !== undefined && !(n >= 0))) errores.push('datos tributarios no válidos');
    else if ((valorTrib !== undefined || depTrib !== undefined) && (depTrib ?? dep) > (valorTrib ?? valor)) errores.push('la depreciación tributaria supera el valor tributario');
    filas.push({ fila: nCab + 2 + i, codigo, nombre, grupo, category: categoriaDeGrupo(grupo), fecha, valor, depAcumulada: dep, mesesRestantes: meses, valorTrib, depTrib, mesesTrib, cuentas: Object.fromEntries(CLAVES_CUENTA.map((k, j) => [k, colCuenta[j] < 0 ? '' : String((f || [])[colCuenta[j]] ?? '').trim()])) as FilaImportada['cuentas'], errores });
  });
  return { filas };
}
