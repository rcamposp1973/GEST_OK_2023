/**
 * DJ 1879 según instrucciones AT 2027: una línea por RUT.
 * C3 honorarios 15,25%; C4 y C5 directores 10% y 35%; C12-C23 meses; C25 Isla de Pascua (pagos, sin retención); C11 certificado.
 */
import type { Observacion, Opciones1879, PagoHonorario } from './tipos';
import { cuerpoRut, Factores, MESES, estaLista, montoMalo, normalizarRut, porRut, revisarFactores, rutValido } from './comun';
import { versionDe } from './versiones';

interface Montos1879 { honorarios: number; directores10: number; directores35: number; islaPascua: number }
export interface Fila1879 {
  rut: string; nombre: string; certificado: number; documentos: number;
  actualizado: Montos1879;        // C3, C4, C5 y C25
  brutoSinActualizar: number; retencionSinActualizar: number;
  meses: boolean[];
  sinDefinir: boolean;
}
export interface Resultado1879 {
  at: number; filas: Fila1879[];
  totalActualizado: Montos1879;   // C7, C8, C9 y C27
  honorariosSinActualizar: number; // C28
  retencionSinActualizar: number;
  observaciones: Observacion[]; lista: boolean;
}
const K: (keyof Montos1879)[] = ['honorarios', 'directores10', 'directores35', 'islaPascua'];
const DESTINO = { HONORARIO: 'honorarios', DIRECTOR_10: 'directores10', DIRECTOR_35: 'directores35', ISLA_PASCUA: 'islaPascua' } as const;
const ceros = (): Montos1879 => ({ honorarios: 0, directores10: 0, directores35: 0, islaPascua: 0 });

export function calcular1879(pagos: PagoHonorario[], anio: number, factores: Factores, opciones: Opciones1879 = {}): Resultado1879 {
  const version = versionDe(anio + 1);
  const obs: Observacion[] = [];
  const filas = new Map<string, Fila1879>();
  const usados: number[] = [], malosRut = new Set<string>();
  let sinRetencion = 0, sinTipo = 0;
  pagos.forEach(p => {
    const rut = normalizarRut(p.rut), quien = p.nombre || p.rut;
    if (!Number.isInteger(p.mes) || p.mes < 1 || p.mes > 12) { obs.push({ nivel: 'ERROR', codigo: 'MES', rut: p.rut, mensaje: `${quien}: mes inválido (${p.mes}).` }); return; }
    const isla = p.tipo === 'ISLA_PASCUA';
    if (montoMalo(p.bruto) || montoMalo(p.retencion) || p.retencion > p.bruto || (isla && p.retencion > 0)) { obs.push({ nivel: 'ERROR', codigo: 'MONTO', rut: p.rut, mes: p.mes, mensaje: `${quien}, ${MESES[p.mes - 1]}: revisa el bruto y la retención.` }); return; }
    if (!p.retencion && !isla) { sinRetencion++; return; }
    if ((!rut || !rutValido(p.rut)) && !malosRut.has(p.rut)) { malosRut.add(p.rut); obs.push({ nivel: 'ERROR', codigo: 'RUT', rut: p.rut, mensaje: `${quien}: RUT inválido (${p.rut || 'vacío'}).` }); }
    if (!p.tipo) sinTipo++;
    // La boleta manda: una retención distinta a la tasa se avisa, no se corrige
    if (p.tipo !== 'ISLA_PASCUA') {
      const tasa = version.tasas[p.tipo || 'HONORARIO'];
      if (Math.abs(p.retencion - p.bruto * tasa / 100) > 1) obs.push({ nivel: 'AVISO', codigo: 'TASA', rut: p.rut, mes: p.mes, mensaje: `${quien}, ${MESES[p.mes - 1]}: la retención no corresponde a la tasa de ${String(tasa).replace('.', ',')}%.` });
    }
    usados.push(p.mes);
    const k = rut || '?' + p.rut;
    const f = filas.get(k) || { rut: rut || p.rut, nombre: p.nombre, certificado: 0, documentos: 0, actualizado: ceros(), brutoSinActualizar: 0, retencionSinActualizar: 0, meses: new Array(12).fill(false), sinDefinir: false };
    f.documentos++;
    f.actualizado[DESTINO[p.tipo || 'HONORARIO']] += (isla ? p.bruto : p.retencion) * (Number(factores[p.mes - 1]) || 0);
    f.brutoSinActualizar += p.bruto; f.retencionSinActualizar += p.retencion; f.meses[p.mes - 1] = true;
    if (!p.tipo) f.sinDefinir = true;
    filas.set(k, f);
  });
  if (opciones.rutDeclarante) filas.forEach(f => { if (cuerpoRut(f.rut) === cuerpoRut(opciones.rutDeclarante!)) obs.push({ nivel: 'ERROR', codigo: 'H2212', rut: f.rut, mensaje: `${f.nombre || f.rut}: el RUT informado es el mismo de la empresa (H2212).` }); });
  const pend = (codigo: string, mensaje: string) => obs.push({ nivel: 'PENDIENTE', codigo, mensaje });
  if (sinTipo) pend('TIPO', `Falta confirmar si ${sinTipo} boleta(s) son honorarios o remuneraciones de directores (art. 48).`);
  if (filas.size && opciones.islaPascua !== false && !pagos.some(p => p.tipo === 'ISLA_PASCUA')) pend('ISLA_PASCUA', 'Falta indicar si hubo pagos por servicios prestados en Isla de Pascua.');
  if (filas.size && !opciones.factoresConfirmados) pend('FACTORES', 'Los factores de actualización todavía no son los oficiales del SII.');
  if (sinRetencion) obs.push({ nivel: 'AVISO', codigo: 'SIN_RETENCION', mensaje: `${sinRetencion} boleta(s) sin retención de la empresa: no se incluyen.` });
  obs.unshift(...revisarFactores(factores, usados));
  const lista = [...filas.values()].sort(porRut);
  const totalActualizado = ceros();
  let honorariosSinActualizar = 0, retencionSinActualizar = 0;
  lista.forEach((f, i) => {
    f.certificado = i + 1;
    K.forEach(k => { f.actualizado[k] = Math.round(f.actualizado[k]); totalActualizado[k] += f.actualizado[k]; });
    honorariosSinActualizar += f.brutoSinActualizar; retencionSinActualizar += f.retencionSinActualizar;
  });
  return { at: anio + 1, filas: lista, totalActualizado, honorariosSinActualizar, retencionSinActualizar, observaciones: obs, lista: lista.length > 0 && version.instruccionesRevisadas && estaLista(obs) };
}

/** Valores de la Sección B en el orden del formulario del año. */
export const columnas1879 = (f: Fila1879, at: number): (string | number)[] => {
  const v: Record<string, string | number> = { C0: f.certificado, C2: f.rut, C3: f.actualizado.honorarios, C4: f.actualizado.directores10, C5: f.actualizado.directores35, C25: f.actualizado.islaPascua, C11: f.certificado };
  f.meses.forEach((x, i) => { v[`C${12 + i}`] = x ? 'X' : ''; });
  return versionDe(at).columnas['1879'].map(c => v[c]);
};
