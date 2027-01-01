import type { Observacion, Trabajador, MesTrabajador } from './tipos';
import { Factores, MESES, estaLista, montoMalo, normalizarRut, porRut, revisarFactores, rutValido } from './comun';
import { versionDe } from './versiones';

export interface Montos1887 { rentaNeta: number; impuestoUnico: number; mayorRetencion: number; noGravada: number; exenta: number; zonaExtrema: number }
export interface SinActualizar1887 extends Montos1887 { cotizacionesTrabajador: number; aportesEmpleador: number; imponible: number }
export interface Fila1887 {
  rut: string; nombre: string; certificado: number;
  actualizado: Montos1887; sinActualizar: SinActualizar1887;
  /** Renta neta más zona extrema de cada mes, sin actualizar */
  ingresoMensual: number[];
  /** 12 letras; '' = sin renta ese mes */
  letras: string[];
}
export interface Resultado1887 { at: number; filas: Fila1887[]; totalActualizado: Montos1887; totalSinActualizar: SinActualizar1887; observaciones: Observacion[]; lista: boolean }

const A: (keyof Montos1887)[] = ['rentaNeta', 'impuestoUnico', 'mayorRetencion', 'noGravada', 'exenta', 'zonaExtrema'];
const S: (keyof SinActualizar1887)[] = [...A, 'cotizacionesTrabajador', 'aportesEmpleador', 'imponible'];
const cero = <K extends string>(ks: K[]) => Object.fromEntries(ks.map(k => [k, 0])) as Record<K, number>;
const conMovimiento = (m: MesTrabajador) => S.some(k => Number(m[k]) > 0);

export function calcular1887(trabajadores: Trabajador[], anio: number, factores: Factores): Resultado1887 {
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
  grupos.forEach((ts, rut) => {
    const nombre = ts.find(t => t.nombre)?.nombre || '';
    const quien = `${nombre || rut}`;
    const act = cero(A), sin = cero(S);
    const ingresoMensual = new Array(12).fill(0), letras = new Array(12).fill('');
    let faltaExenta = false, faltaZona = false;
    // El último término registrado manda: un recontratado que sigue trabajando no lleva término
    const termino = ts.some(t => !t.termino) ? undefined : ts.map(t => t.termino!).sort().pop();
    ts.forEach(t => t.meses.forEach(m => {
      if (!Number.isInteger(m.mes) || m.mes < 1 || m.mes > 12) { obs.push({ nivel: 'ERROR', codigo: 'MES', rut, mensaje: `${quien}: mes inválido (${m.mes}).` }); return; }
      const malos = S.filter(k => !((k === 'exenta' || k === 'zonaExtrema') && m[k] === undefined) && montoMalo(m[k]));
      if (malos.length) { obs.push({ nivel: 'ERROR', codigo: 'MONTO', rut, mes: m.mes, mensaje: `${quien}, ${MESES[m.mes - 1]}: monto negativo, con decimales o vacío (${malos.join(', ')}).` }); return; }
      if (!conMovimiento(m)) return;
      usados.push(m.mes);
      if (m.exenta === undefined) faltaExenta = true;
      if (m.zonaExtrema === undefined) faltaZona = true;
      const f = Number(factores[m.mes - 1]) || 0;
      A.forEach(k => { act[k] += (m[k] || 0) * f; });
      S.forEach(k => { sin[k] += m[k] || 0; });
      ingresoMensual[m.mes - 1] += m.rentaNeta + (m.zonaExtrema || 0);
      const letra = t.agricola ? (m.jornada === 'PARCIAL' ? 'B' : 'A') : (m.jornada === 'PARCIAL' ? 'P' : 'C');
      const previa = letras[m.mes - 1];
      if (previa && previa !== letra) obs.push({ nivel: 'PENDIENTE', codigo: 'JORNADA', rut, mes: m.mes, mensaje: `${quien}, ${MESES[m.mes - 1]}: tiene dos jornadas distintas en el mes. Define cuál se informa.` });
      letras[m.mes - 1] = previa || letra;
      if (m.impuestoUnico > m.rentaNeta) obs.push({ nivel: 'ERROR', codigo: 'IMPUESTO', rut, mes: m.mes, mensaje: `${quien}, ${MESES[m.mes - 1]}: el impuesto único es mayor que la renta neta.` });
    }));
    if (!sin.rentaNeta && !letras.some(Boolean)) return;
    if (termino?.startsWith(`${anio}-`)) {
      const mt = Number(termino.slice(5, 7));
      if (version.marcaFiniquitadoF === undefined) obs.push({ nivel: 'PENDIENTE', codigo: 'LETRA_F', rut, mes: mt, mensaje: `${quien}: terminó en ${MESES[mt - 1]}. Falta confirmar en las instrucciones del AT ${anio + 1} si ese mes se marca con F.` });
      else if (version.marcaFiniquitadoF) letras[mt - 1] = 'F';
      const despues = ingresoMensual.findIndex((x, i) => i + 1 > mt && x > 0);
      if (despues >= 0) obs.push({ nivel: 'AVISO', codigo: 'PAGO_POST_TERMINO', rut, mes: despues + 1, mensaje: `${quien}: tiene renta en ${MESES[despues]}, después de su término.` });
    }
    if (ts.some(t => t.finiquitoSinClasificar)) obs.push({ nivel: 'PENDIENTE', codigo: 'FINIQUITO', rut, mensaje: `${quien}: clasifica los montos del finiquito (renta, no gravado o no renta).` });
    if (ts.some(t => t.sueldoEmpresarial) && sin.noGravada > 0) obs.push({ nivel: 'PENDIENTE', codigo: 'SUELDO_EMPRESARIAL', rut, mensaje: `${quien}: es socio o dueño y tiene montos no gravados. Revisa si corresponden a sueldo empresarial.` });
    if (faltaExenta) obs.push({ nivel: 'PENDIENTE', codigo: 'EXENTA', rut, mensaje: `${quien}: falta indicar si tuvo rentas exentas.` });
    if (faltaZona) obs.push({ nivel: 'PENDIENTE', codigo: 'ZONA_EXTREMA', rut, mensaje: `${quien}: falta indicar si tuvo rebaja por zona extrema.` });
    A.forEach(k => { act[k] = Math.round(act[k]); });
    filas.push({ rut, nombre, certificado: 0, actualizado: act, sinActualizar: sin, ingresoMensual, letras });
  });
  obs.unshift(...revisarFactores(factores, usados));
  filas.sort(porRut).forEach((f, i) => { f.certificado = i + 1; });
  const totalActualizado = cero(A), totalSinActualizar = cero(S);
  filas.forEach(f => { A.forEach(k => { totalActualizado[k] += f.actualizado[k]; }); S.forEach(k => { totalSinActualizar[k] += f.sinActualizar[k]; }); });
  return { at: anio + 1, filas, totalActualizado, totalSinActualizar, observaciones: obs, lista: filas.length > 0 && version.instruccionesRevisadas && estaLista(obs) };
}
