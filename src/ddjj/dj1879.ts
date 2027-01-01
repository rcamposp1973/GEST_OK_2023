import type { Observacion, PagoHonorario } from './tipos';
import { Factores, MESES, estaLista, montoMalo, normalizarRut, porRut, revisarFactores, rutValido } from './comun';
import { versionDe } from './versiones';

export interface Fila1879 {
  rut: string; nombre: string; certificado: number; tipo: 'HONORARIO' | 'DIRECTOR' | 'SIN_DEFINIR'; documentos: number;
  retencionActualizada: number; brutoSinActualizar: number; retencionSinActualizar: number;
  retencionMensual: number[]; // sin actualizar
}
export interface Resultado1879 { at: number; filas: Fila1879[]; totales: { retencionActualizada: number; brutoSinActualizar: number; retencionSinActualizar: number }; observaciones: Observacion[]; lista: boolean }

export function calcular1879(pagos: PagoHonorario[], anio: number, factores: Factores): Resultado1879 {
  const version = versionDe(anio + 1);
  const obs: Observacion[] = [];
  const filas = new Map<string, Fila1879>();
  const usados: number[] = [];
  let sinRetencion = 0, sinTipo = 0;
  pagos.forEach(p => {
    const rut = normalizarRut(p.rut), quien = p.nombre || p.rut;
    if (!Number.isInteger(p.mes) || p.mes < 1 || p.mes > 12) { obs.push({ nivel: 'ERROR', codigo: 'MES', rut: p.rut, mensaje: `${quien}: mes inválido (${p.mes}).` }); return; }
    if (montoMalo(p.bruto) || montoMalo(p.retencion) || p.retencion > p.bruto) { obs.push({ nivel: 'ERROR', codigo: 'MONTO', rut: p.rut, mes: p.mes, mensaje: `${quien}, ${MESES[p.mes - 1]}: revisa el bruto y la retención.` }); return; }
    if (!p.retencion) { sinRetencion++; return; }
    if (!rut || !rutValido(p.rut)) obs.push({ nivel: 'ERROR', codigo: 'RUT', rut: p.rut, mes: p.mes, mensaje: `${quien}: RUT inválido (${p.rut || 'vacío'}).` });
    if (!p.tipo) sinTipo++;
    // La boleta manda: una retención distinta a la tasa se avisa, no se corrige
    if (p.tipo !== 'DIRECTOR' && Math.abs(p.retencion - p.bruto * version.tasaHonorarios / 100) > 1)
      obs.push({ nivel: 'AVISO', codigo: 'TASA', rut: p.rut, mes: p.mes, mensaje: `${quien}, ${MESES[p.mes - 1]}: la retención no corresponde a la tasa de ${String(version.tasaHonorarios).replace('.', ',')}%.` });
    usados.push(p.mes);
    const tipo = p.tipo || 'SIN_DEFINIR', k = `${rut || '?' + p.rut}|${tipo}`;
    const f = filas.get(k) || { rut: rut || p.rut, nombre: p.nombre, certificado: 0, tipo, documentos: 0, retencionActualizada: 0, brutoSinActualizar: 0, retencionSinActualizar: 0, retencionMensual: new Array(12).fill(0) };
    f.documentos++; f.brutoSinActualizar += p.bruto; f.retencionSinActualizar += p.retencion;
    f.retencionActualizada += p.retencion * (Number(factores[p.mes - 1]) || 0); f.retencionMensual[p.mes - 1] += p.retencion;
    filas.set(k, f);
  });
  if (sinTipo) obs.push({ nivel: 'PENDIENTE', codigo: 'TIPO', mensaje: `${sinTipo} pago(s) sin definir si son honorarios o participaciones de directores (art. 48).` });
  if (sinRetencion) obs.push({ nivel: 'AVISO', codigo: 'SIN_RETENCION', mensaje: `${sinRetencion} pago(s) sin retención de la empresa: no se incluyen.` });
  obs.unshift(...revisarFactores(factores, usados));
  const lista = [...filas.values()].sort((a, b) => porRut(a, b) || a.tipo.localeCompare(b.tipo));
  lista.forEach((f, i) => { f.certificado = i + 1; f.retencionActualizada = Math.round(f.retencionActualizada); });
  const totales = lista.reduce((t, f) => ({ retencionActualizada: t.retencionActualizada + f.retencionActualizada, brutoSinActualizar: t.brutoSinActualizar + f.brutoSinActualizar, retencionSinActualizar: t.retencionSinActualizar + f.retencionSinActualizar }), { retencionActualizada: 0, brutoSinActualizar: 0, retencionSinActualizar: 0 });
  return { at: anio + 1, filas: lista, totales, observaciones: obs, lista: lista.length > 0 && version.instruccionesRevisadas && estaLista(obs) };
}
