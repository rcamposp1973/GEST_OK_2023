/**
 * DJ 1926, determinación de la base imponible de Primera Categoría (14 A), según instrucciones y validaciones AT 2027.
 * Una línea con el resultado del balance (tipo 9) y una por cada ajuste. No cubre la Sección C (ajustes IFRS contra patrimonio): si existen, queda pendiente.
 */
import type { Observacion } from './tipos';
import { AJUSTES_1926 } from './anexo1847';
import { PARTIDAS_AGREGADO, PARTIDAS_DEDUCCION } from './clasificador1847';
import { estaLista, montoMalo } from './comun';
import { versionDe } from './versiones';

export interface Ajuste1926 { concepto: string; tipo: 'AGREGADO' | 'DEDUCCION'; monto: number; partida?: number; cuenta?: string }
export interface Datos1926 { resultado: number; ajustes: Ajuste1926[]; /** Rebaja por pago voluntario de IDPC */ voluntario?: number; /** Renta líquida (+) o pérdida (-) determinada en la renta */ rli: number }
export interface Opciones1926 { folioInicio?: number; folioFinal?: number; sinAjustesPatrimonio?: boolean; /** UF del 31 de diciembre, para el tope del 14 E */ uf?: number; /** Resultado según el balance de la DJ 1847 */ resultadoBalance?: number }
export interface Fila1926 { partida: number; cuenta: string; descripcion: string; monto: number; tipo: 1 | 2 | 4 | 9 }
export interface Resultado1926 { at: number; filas: Fila1926[]; financiero: number; agregados: number; deducciones: number; ahorro: number; rli: number; folios: [number, number]; observaciones: Observacion[]; lista: boolean }

export function calcular1926(d: Datos1926 | null, anio: number, o: Opciones1926): Resultado1926 {
  const version = versionDe(anio + 1), obs: Observacion[] = [], filas: Fila1926[] = [];
  const err = (codigo: string, mensaje: string) => obs.push({ nivel: 'ERROR', codigo, mensaje });
  const pend = (codigo: string, mensaje: string) => obs.push({ nivel: 'PENDIENTE', codigo, mensaje });
  if (!d) pend('SIN_RENTA', `Faltan los ajustes de la renta. Abre Gest_Rta, año ${anio}, revisa y guarda.`);
  else {
    filas.push({ partida: 0, cuenta: '', descripcion: '', monto: d.resultado, tipo: 9 });
    let sin = 0;
    d.ajustes.filter(a => a.monto).forEach(a => {
      if (montoMalo(a.monto)) { err('H1973', `${a.concepto}: el monto debe ser un entero mayor que cero (H1973).`); return; }
      if (!a.partida || !a.cuenta) sin++;
      else {
        if (!(a.tipo === 'AGREGADO' ? PARTIDAS_AGREGADO : PARTIDAS_DEDUCCION)[a.partida]) err(a.tipo === 'AGREGADO' ? 'H2689' : 'H2690', `${a.concepto}: el código ${a.partida} no corresponde a ${a.tipo === 'AGREGADO' ? 'un agregado' : 'una deducción'}.`);
        if (!AJUSTES_1926[a.cuenta]) err('H1971', `${a.concepto}: el código ${a.cuenta} no está en el anexo del SII (H1971).`);
      }
      filas.push({ partida: a.partida || 0, cuenta: a.cuenta || '', descripcion: a.concepto, monto: a.monto, tipo: a.partida === 1154 ? 4 : a.tipo === 'AGREGADO' ? 1 : 2 });
    });
    if (d.voluntario) filas.push({ partida: 1157, cuenta: '5.03.04.22', descripcion: 'Base del IDPC voluntario', monto: d.voluntario, tipo: 2 });
    if (sin) pend('CLASIFICAR', `${sin} ajuste(s) sin confirmar sus códigos del SII.`);
    ([[1689, 'H2695'], [1154, 'H2696'], [1681, 'H2697']] as const).forEach(([p, h]) => { if (filas.filter(f => f.partida === p).length > 1) err(h, `${PARTIDAS_DEDUCCION[p]}: debe ir en una sola línea (${h}). Júntalas en Gest_Rta.`); });
    if (!filas.some(f => f.partida === 1673 || f.partida === 1674)) obs.push({ nivel: 'AVISO', codigo: 'H2737', mensaje: 'No hay corrección monetaria entre los ajustes. El SII espera que se informe (H2737).' });
    const ahorro = filas.filter(f => f.tipo === 4).reduce((a, f) => a + f.monto, 0);
    if (ahorro && !o.uf) obs.push({ nivel: 'AVISO', codigo: 'H2699', mensaje: 'Revisa que el incentivo al ahorro no supere 5.000 UF (H2699).' });
    else if (ahorro && ahorro > Math.round(5000 * o.uf!)) err('H2699', 'El incentivo al ahorro supera el tope de 5.000 UF (H2699).');
  }
  const suma = (t: number) => filas.filter(f => f.tipo === t).reduce((a, f) => a + f.monto, 0);
  const financiero = suma(9), agregados = suma(1), deducciones = suma(2), ahorro = suma(4), rli = financiero + agregados - deducciones - ahorro;
  if (d && rli !== d.rli) err('H2711', `Los ajustes dan $${rli.toLocaleString('es-CL')} y la renta guardada es $${d.rli.toLocaleString('es-CL')} (H2711). Revisa y guarda Gest_Rta otra vez.`);
  if (d && o.resultadoBalance !== undefined && o.resultadoBalance !== d.resultado) err('RESULTADO', `El resultado de la renta guardada ($${d.resultado.toLocaleString('es-CL')}) no es igual al del balance ($${o.resultadoBalance.toLocaleString('es-CL')}). Guarda Gest_Rta otra vez.`);
  if (!o.folioInicio || !o.folioFinal) pend('H1983', 'Faltan los folios inicial y final de la renta líquida imponible (H1983 y H1984).');
  else if (o.folioFinal < o.folioInicio) err('H1984', 'El folio final no puede ser menor que el inicial.');
  if (!o.sinAjustesPatrimonio) pend('PATRIMONIO', 'Confirma que no hubo ajustes IFRS contra patrimonio (Sección C). Si los hubo, esa sección se completa en el SII.');
  return { at: anio + 1, filas, financiero, agregados, deducciones, ahorro, rli, folios: [o.folioInicio || 0, o.folioFinal || 0], observaciones: obs, lista: filas.length > 0 && version.instruccionesRevisadas && estaLista(obs) };
}
export const columnas1926 = (f: Fila1926): (string | number)[] => [f.partida || '', f.cuenta, f.descripcion, f.monto, f.tipo];
