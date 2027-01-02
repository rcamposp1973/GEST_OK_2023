/**
 * DJ 1847, balance de 8 columnas y valor tributario (14 A), según instrucciones y validaciones AT 2027.
 * La columna depende del código del SII: 1.x y 2.x van a activo o pasivo según su saldo; 3.x a pérdida o ganancia.
 * Valor tributario: los pasivos van con signo negativo; patrimonio, resultado y cuenta particular del socio no llevan.
 */
import type { Observacion } from './tipos';
import { CUENTAS_1847 } from './anexo1847';
import { CONCEPTOS_1847, type Naturaleza1847 } from './clasificador1847';
import { estaLista, montoMalo } from './comun';
import { versionDe } from './versiones';

export interface Cuenta1847 { id: string; codigo: string; nombre: string; naturaleza: Naturaleza1847; debitos: number; creditos: number; clasif?: string; concepto?: number; vt?: number }
export interface Antecedentes1847 { actividad?: number; entidad?: 'CMF' | 'OTRA' | 'NO APLICA'; anioIfrs?: number; folioInicio?: number; folioFinal?: number; ajustesRli?: boolean }
export interface Opciones1847 extends Antecedentes1847 { extras?: { nombre: string; clasif?: string; vt?: number }[]; vtRevisados?: boolean; /** Capital propio tributario determinado en la renta */ cpt?: number }
export const llevaValorTributario = (clasif?: string) => !!clasif && /^[12]/.test(clasif) && !clasif.startsWith('2.03') && clasif !== '1.03.05.00';
/** Provisiones e impuestos diferidos no tienen valor tributario; lo demás se propone igual al contable. */
export const proponerVt = (saldo: number, clasif?: string): number => (!llevaValorTributario(clasif) || ['1.01.64.00', '1.03.50.00', '2.01.50.00', '2.01.51.00', '2.01.54.00', '2.01.60.00', '2.02.06.00', '2.02.07.00'].includes(clasif!) ? 0 : saldo);
export interface Fila1847 { id: string; codigo: string; clasif: string; nombre: string; v: number[]; concepto: number; vt: number }
export interface Resultado1847 { at: number; filas: Fila1847[]; totales: number[]; resultado: number; totalVt: number; antecedentes: Antecedentes1847; observaciones: Observacion[]; lista: boolean }

export function calcular1847(cuentas: Cuenta1847[], anio: number, o: Opciones1847): Resultado1847 {
  const version = versionDe(anio + 1), obs: Observacion[] = [];
  const err = (codigo: string, mensaje: string) => obs.push({ nivel: 'ERROR', codigo, mensaje });
  const pend = (codigo: string, mensaje: string) => obs.push({ nivel: 'PENDIENTE', codigo, mensaje });
  let sinClasif = 0, sinConcepto = 0;
  const filas = cuentas.filter(c => c.debitos || c.creditos).map((c): Fila1847 => {
    const q = `${c.codigo} ${c.nombre}`, cl = c.clasif || '', saldo = c.debitos - c.creditos, deudor = Math.max(saldo, 0), acreedor = Math.max(-saldo, 0);
    if ([c.debitos, c.creditos].some(montoMalo)) err('MONTO', `${q}: los débitos y créditos deben ser enteros y no negativos.`);
    if (!c.codigo.trim() || !c.nombre.trim()) err('H1301', `Hay una cuenta sin código o sin nombre: ${q} (H1301 y H1303).`);
    if (c.codigo.length > 15) err('LARGO', `${q}: el código supera los 15 caracteres del formato.`);
    const esResultado = cl ? cl.startsWith('3') : c.naturaleza === 'INGRESO' || c.naturaleza === 'GASTO';
    if (!cl) sinClasif++;
    else if (!CUENTAS_1847[cl]) err('H1302', `${q}: el código ${cl} no está en el anexo del SII (H1302).`);
    else if (esResultado !== (c.naturaleza === 'INGRESO' || c.naturaleza === 'GASTO')) err('COLUMNA', `${q}: es cuenta de ${esResultado ? 'balance' : 'resultado'} en el plan y se clasificó como de ${esResultado ? 'resultado' : 'balance'}.`);
    if (esResultado && !(c.concepto && CONCEPTOS_1847[c.concepto])) { if (cl) sinConcepto++; }
    const vt = llevaValorTributario(cl) ? c.vt ?? proponerVt(saldo, cl) : 0;
    if (!Number.isInteger(vt)) err('VT', `${q}: el valor tributario debe ser un entero.`);
    return { id: c.id, codigo: c.codigo, clasif: cl, nombre: c.nombre, v: [c.debitos, c.creditos, deudor, acreedor, ...(esResultado ? [0, 0, deudor, acreedor] : [deudor, acreedor, 0, 0])], concepto: esResultado ? c.concepto || 0 : 0, vt };
  });
  (o.extras || []).forEach((x, i) => {
    if (!x.nombre.trim() || !x.clasif || !x.vt) { pend('EXTRA', `Bien o deuda sin registro contable ${i + 1}: completa nombre, código y valor tributario.`); return; }
    if (!llevaValorTributario(x.clasif)) { err('H2628', `${x.nombre}: ese código no admite valor tributario (H2628 y H2629).`); return; }
    filas.push({ id: `extra-${i}`, codigo: '1', clasif: x.clasif, nombre: x.nombre, v: new Array(8).fill(0), concepto: 0, vt: x.vt });
  });
  const totales = Array.from({ length: 8 }, (_, i) => filas.reduce((a, f) => a + f.v[i], 0)), resultado = totales[7] - totales[6], totalVt = filas.reduce((a, f) => a + f.vt, 0);
  if (!filas.length) pend('SIN_BALANCE', `No hay movimientos contables en ${anio}.`);
  if (sinClasif) pend('CLASIFICAR', `${sinClasif} cuenta(s) sin confirmar su código del SII.`);
  if (sinConcepto) pend('CONCEPTO', `${sinConcepto} cuenta(s) de resultado sin concepto. Es obligatorio.`);
  if (totales[0] !== totales[1]) err('DESCUADRE', 'Los débitos y los créditos del balance no son iguales.');
  if (resultado !== totales[4] - totales[5] && totales[0] === totales[1]) err('H1314', 'El resultado no es igual al activo menos el pasivo (H1314).');
  if (!o.actividad || !/^\d{5,6}$/.test(String(o.actividad))) pend('ACTIVIDAD', 'Falta el código de la actividad económica principal.');
  if (!o.entidad) pend('H1316', 'Indica la entidad supervisora: CMF, otra o no aplica.');
  if (o.anioIfrs && (o.anioIfrs < 1990 || o.anioIfrs > anio)) err('IFRS', 'Revisa el año de la primera aplicación de IFRS.');
  if (!o.folioInicio || !o.folioFinal) pend('H1358', 'Faltan los folios inicial y final del balance timbrado (H1358 y H1359).');
  else if (o.folioFinal < o.folioInicio) err('H1359', 'El folio final no puede ser menor que el inicial.');
  if (o.ajustesRli === undefined) pend('H2126', 'Indica si hubo agregados o deducciones para determinar la renta líquida (H2126).');
  if (!o.vtRevisados) pend('VT', 'Falta confirmar que revisaste los valores tributarios.');
  if (o.cpt === undefined) obs.push({ nivel: 'AVISO', codigo: 'CPT', mensaje: 'No hay un capital propio tributario guardado en Gest_Rta para comparar.' });
  else if (o.cpt !== totalVt) obs.push({ nivel: 'AVISO', codigo: 'CPT', mensaje: `El total de valores tributarios ($${totalVt.toLocaleString('es-CL')}) debe ser igual al capital propio tributario de Gest_Rta ($${o.cpt.toLocaleString('es-CL')}). Diferencia: $${(totalVt - o.cpt).toLocaleString('es-CL')}.` });
  const { actividad, entidad, anioIfrs, folioInicio, folioFinal, ajustesRli } = o;
  return { at: anio + 1, filas, totales, resultado, totalVt, antecedentes: { actividad, entidad, anioIfrs, folioInicio, folioFinal, ajustesRli }, observaciones: obs, lista: filas.length > 0 && version.instruccionesRevisadas && estaLista(obs) };
}
export const columnas1847 = (f: Fila1847): (string | number)[] => [f.codigo, f.clasif, f.nombre, ...f.v, f.concepto || '', f.vt];
