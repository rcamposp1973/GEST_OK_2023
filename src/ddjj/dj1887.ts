/**
 * DJ 1887 según instrucciones AT 2027.
 * C3 renta neta, C4 IUSC, C5 mayor retención, C8 no gravada, C33 exenta, C9 zonas extremas: actualizados.
 * C19-C30 letra del período; C31 certificado; C37-C48 ingreso mensual sin actualizar (C3 + C9 del mes).
 * Sueldo empresarial: la colación y la movilización van en C3, no en C8.
 */
import type { MesTrabajador, Observacion, Opciones1887, Trabajador } from './tipos';
import { cuerpoRut, Factores, MESES, estaLista, montoMalo, normalizarRut, porRut, revisarFactores, rutValido } from './comun';
import { versionDe } from './versiones';

export interface Montos1887 { rentaNeta: number; impuestoUnico: number; mayorRetencion: number; noGravada: number; exenta: number; zonaExtrema: number }
export interface SinActualizar1887 extends Montos1887 { cotizacionesTrabajador: number; aportesEmpleador: number; imponible: number }
export interface Fila1887 {
  rut: string; nombre: string; certificado: number;
  actualizado: Montos1887; sinActualizar: SinActualizar1887;
  ingresoMensual: number[];
  letras: string[];
}
export interface Resultado1887 {
  at: number; filas: Fila1887[];
  /** C13, C14, C15, C16, C35 y C17 */
  totalActualizado: Montos1887;
  /** C6, C7, C10, C34 y C11 */
  totalSinActualizar: SinActualizar1887;
  leyesSociales: number;          // C36
  imponibleActualizada: number;   // C12
  ingresoMensualTotal: number[];  // C49-C60
  observaciones: Observacion[]; lista: boolean;
}

const A: (keyof Montos1887)[] = ['rentaNeta', 'impuestoUnico', 'mayorRetencion', 'noGravada', 'exenta', 'zonaExtrema'];
const S: (keyof SinActualizar1887)[] = [...A, 'cotizacionesTrabajador', 'aportesEmpleador', 'imponible'];
const cero = <K extends string>(ks: K[]) => Object.fromEntries(ks.map(k => [k, 0])) as Record<K, number>;

export function calcular1887(trabajadores: Trabajador[], anio: number, factores: Factores, opciones: Opciones1887 = {}): Resultado1887 {
  const version = versionDe(anio + 1);
  const obs: Observacion[] = [];
  const grupos = new Map<string, Trabajador[]>();
  trabajadores.forEach(t => {
    const rut = normalizarRut(t.rut);
    if (!rut || !rutValido(t.rut)) obs.push({ nivel: 'ERROR', codigo: 'RUT', rut: t.rut, mensaje: `${t.nombre || 'Trabajador'}: RUT inválido (${t.rut || 'vacío'}).` });
    const k = rut || `?${t.rut}|${t.nombre}`;
    grupos.set(k, [...(grupos.get(k) || []), t]);
  });
  const usados: number[] = [];
  const filas: Fila1887[] = [];
  let sinExenta = 0, sinZona = 0, sinJornada = 0, imponibleActualizada = 0;
  grupos.forEach((ts, rut) => {
    const nombre = ts.find(t => t.nombre)?.nombre || '', quien = nombre || rut;
    const act = cero(A), sin = cero(S);
    const ingresoMensual = new Array(12).fill(0), letras = new Array(12).fill('');
    const falta = { exenta: false, zona: false, jornada: false };
    const mesOk = (m: number) => Number.isInteger(m) && m >= 1 && m <= 12;
    const sumar = (m: number, x: Partial<SinActualizar1887>) => {
      const f = Number(factores[m - 1]) || 0;
      usados.push(m);
      A.forEach(k => { act[k] += (x[k] || 0) * f; });
      S.forEach(k => { sin[k] += x[k] || 0; });
      imponibleActualizada += (x.imponible || 0) * f;
      ingresoMensual[m - 1] += (x.rentaNeta || 0) + (x.zonaExtrema || 0);
    };
    let colacionSocio = 0;
    ts.forEach(t => t.meses.forEach((m: MesTrabajador) => {
      if (!mesOk(m.mes)) { obs.push({ nivel: 'ERROR', codigo: 'MES', rut, mensaje: `${quien}: mes inválido (${m.mes}).` }); return; }
      const malos: string[] = S.filter(k => !((k === 'exenta' || k === 'zonaExtrema') && m[k] === undefined) && montoMalo(m[k]));
      const cm = m.colacionMovilizacion ?? 0;
      if (montoMalo(cm) || cm > m.noGravada) malos.push('colación y movilización');
      if (malos.length) { obs.push({ nivel: 'ERROR', codigo: 'MONTO', rut, mes: m.mes, mensaje: `${quien}, ${MESES[m.mes - 1]}: monto negativo, con decimales o inconsistente (${malos.join(', ')}).` }); return; }
      if (!S.some(k => Number(m[k]) > 0)) return;
      if (m.exenta === undefined) falta.exenta = true;
      if (m.zonaExtrema === undefined) falta.zona = true;
      if (!m.jornada) falta.jornada = true;
      const mueve = t.sueldoEmpresarial ? cm : 0;
      colacionSocio += mueve;
      sumar(m.mes, { ...m, rentaNeta: m.rentaNeta + mueve, noGravada: m.noGravada - mueve });
      const letra = t.agricola ? (m.jornada === 'PARCIAL' ? 'B' : 'A') : (m.jornada === 'PARCIAL' ? 'P' : 'C');
      const previa = letras[m.mes - 1];
      if (previa && previa !== letra) obs.push({ nivel: 'PENDIENTE', codigo: 'JORNADA', rut, mes: m.mes, mensaje: `${quien}, ${MESES[m.mes - 1]}: tiene dos jornadas distintas en el mes. Define cuál se informa.` });
      letras[m.mes - 1] = previa || letra;
      if (m.impuestoUnico > m.rentaNeta) obs.push({ nivel: 'ERROR', codigo: 'IMPUESTO', rut, mes: m.mes, mensaje: `${quien}, ${MESES[m.mes - 1]}: el impuesto único es mayor que la renta neta.` });
    }));
    ts.flatMap(t => t.terminos || []).forEach(x => {
      if (!mesOk(x.mes)) { obs.push({ nivel: 'ERROR', codigo: 'MES', rut, mensaje: `${quien}: mes de término inválido (${x.mes}).` }); return; }
      const mes = MESES[x.mes - 1];
      if (x.finiquitado === undefined) { obs.push({ nivel: 'PENDIENTE', codigo: 'TERMINO', rut, mes: x.mes, mensaje: `${quien}: terminó en ${mes}. Indica si tiene finiquito firmado ante ministro de fe y pagado.` }); return; }
      if (!x.finiquitado) { obs.push({ nivel: 'AVISO', codigo: 'SIN_FINIQUITO', rut, mes: x.mes, mensaje: `${quien}: terminó en ${mes} sin finiquito. No se marca con F.` }); return; }
      if (x.noGravada === undefined || x.renta === undefined) { obs.push({ nivel: 'PENDIENTE', codigo: 'FINIQUITO', rut, mes: x.mes, mensaje: `${quien}: confirma los montos del finiquito de ${mes}.` }); return; }
      if (montoMalo(x.noGravada) || montoMalo(x.renta)) { obs.push({ nivel: 'ERROR', codigo: 'MONTO', rut, mes: x.mes, mensaje: `${quien}: los montos del finiquito deben ser enteros y no negativos.` }); return; }
      sumar(x.mes, { noGravada: x.noGravada, rentaNeta: x.renta });
      letras[x.mes - 1] = 'F';
      if (x.renta) obs.push({ nivel: 'AVISO', codigo: 'RENTA_FINIQUITO', rut, mes: x.mes, mensaje: `${quien}: el finiquito tiene renta afecta. Revisa que su impuesto único esté en la liquidación.` });
    });
    if (!letras.some(Boolean)) return;
    if (colacionSocio) obs.push({ nivel: 'AVISO', codigo: 'SUELDO_EMPRESARIAL', rut, mensaje: `${quien}: tiene sueldo empresarial, por eso su colación y movilización van como renta neta. Revisa si se les retuvo impuesto único.` });
    if (falta.exenta) sinExenta++;
    if (falta.zona) sinZona++;
    if (falta.jornada) sinJornada++;
    A.forEach(k => { act[k] = Math.round(act[k]); });
    filas.push({ rut, nombre, certificado: 0, actualizado: act, sinActualizar: sin, ingresoMensual, letras });
  });
  // Validaciones publicadas por el SII (Set de Validaciones AT 2027); entre paréntesis, su código
  const err = (codigo: string, rut: string | undefined, mensaje: string) => obs.push({ nivel: 'ERROR', codigo, rut, mensaje });
  filas.forEach(f => {
    const q = f.nombre || f.rut, a = f.actualizado, n = cuerpoRut(f.rut);
    if (n >= 50000000) err('H2989', f.rut, `${q}: el RUT es de empresa; solo se informan personas (H2989).`);
    if (n === 33333333) err('H657', f.rut, `${q}: el SII no acepta el RUT 33.333.333-3 (H657).`);
    if (a.rentaNeta <= 0) err('RENTA_CERO', f.rut, `${q}: no tiene renta neta y el formato del SII la exige mayor que cero.`);
    if (a.impuestoUnico > a.rentaNeta * 0.43) err('H3093', f.rut, `${q}: el impuesto único supera el 43% de la renta neta (H3093).`);
    if (a.mayorRetencion > a.rentaNeta - a.impuestoUnico) err('H238', f.rut, `${q}: la mayor retención supera la renta neta menos el impuesto (H238).`);
  });
  const suma = (k: keyof Montos1887) => filas.reduce((s, f) => s + f.actualizado[k], 0);
  if (filas.length && Math.round(imponibleActualizada) < suma('rentaNeta')) obs.push({ nivel: 'AVISO', codigo: 'H1894', mensaje: 'La remuneración imponible actualizada (C12) es menor que la renta neta (C13). El SII puede observarlo (H1894).' });
  const pend = (codigo: string, mensaje: string) => obs.push({ nivel: 'PENDIENTE', codigo, mensaje });
  if (sinJornada) pend('SIN_JORNADA', `${sinJornada} trabajador(es) sin ficha o sin jornada: se muestran con C hasta que lo definas.`);
  if (sinExenta) pend('EXENTA', `Falta indicar si hubo rentas exentas (${sinExenta} trabajador(es)).`);
  if (sinZona) pend('ZONA_EXTREMA', `Falta indicar si hubo rebaja por zonas extremas (${sinZona} trabajador(es)).`);
  if (filas.length && opciones.agricolas !== false && !trabajadores.some(t => t.agricola)) pend('AGRICOLAS', 'Falta indicar si hay trabajadores agrícolas.');
  if (filas.length && opciones.accesorias !== false) pend('ACCESORIAS', `Falta indicar si entre enero y abril de ${anio + 1} se pagaron rentas accesorias del año ${anio} (bonos, gratificaciones).`);
  if (filas.length && !opciones.factoresConfirmados) pend('FACTORES', 'Los factores de actualización todavía no son los oficiales del SII.');
  obs.unshift(...revisarFactores(factores, usados));
  filas.sort(porRut).forEach((f, i) => { f.certificado = i + 1; });
  const totalActualizado = cero(A), totalSinActualizar = cero(S), ingresoMensualTotal = new Array(12).fill(0);
  filas.forEach(f => {
    A.forEach(k => { totalActualizado[k] += f.actualizado[k]; });
    S.forEach(k => { totalSinActualizar[k] += f.sinActualizar[k]; });
    f.ingresoMensual.forEach((x, i) => { ingresoMensualTotal[i] += x; });
  });
  return {
    at: anio + 1, filas, totalActualizado, totalSinActualizar, ingresoMensualTotal, observaciones: obs,
    leyesSociales: totalSinActualizar.cotizacionesTrabajador + totalSinActualizar.aportesEmpleador, imponibleActualizada: Math.round(imponibleActualizada),
    lista: filas.length > 0 && version.instruccionesRevisadas && estaLista(obs),
  };
}

/** Valores de la Sección B en el orden del formulario del año. */
export const columnas1887 = (f: Fila1887, at: number): (string | number)[] => {
  const v: Record<string, string | number> = { C0: f.certificado, C2: f.rut, C3: f.actualizado.rentaNeta, C4: f.actualizado.impuestoUnico, C5: f.actualizado.mayorRetencion, C8: f.actualizado.noGravada, C33: f.actualizado.exenta, C9: f.actualizado.zonaExtrema, C31: f.certificado };
  f.letras.forEach((x, i) => { v[`C${19 + i}`] = x; v[`C${37 + i}`] = f.ingresoMensual[i]; });
  return versionDe(at).columnas['1887'].map(c => v[c]);
};
