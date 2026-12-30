/**
 * Determinaciones de la renta como documentos para imprimir y firmar: RLI, capital propio y registros (14 A y 14 D N° 3);
 * base imponible, capital propio simplificado y propietarios (14 D N° 8). Usa los mismos cálculos de la pantalla: aquí no se calcula nada nuevo.
 */
import type { Company } from '../types';
import type { FilaEstado } from './estadosFinancierosFormato';
import { nombreArchivoEstado } from './estadosFinancierosFormato';
import { formatearRut } from './rutFormato';
import { DatosContablesAnio, HojaRenta, ID_AJUSTE_CPT_AF, NOMBRE_REGIMEN, ResultadoRenta, esquemaAnexo2 } from './rentaAnual';
import type { MovimientosRegistros, RegimenRegistros, ResultadoRegistros } from './gestRta/registros';
import type { CptSimplificado, ResultadoTransparente } from './gestRta/transparente';

export interface DocumentoRenta { id: string; boton: string; titulo: string; subtitulo: string; filas: FilaEstado[]; archivo: string }

const n = (x: any) => Math.round(Number(x) || 0);
const rubro = (texto: string, monto: number): FilaEstado => ({ tipo: 'rubro', texto, monto: n(monto) });
const siHay = (texto: string, monto: number): FilaEstado[] => (n(monto) ? [rubro(texto, monto)] : []);
const grupo = (texto: string): FilaEstado => ({ tipo: 'grupo', texto });
const sub = (texto: string, monto: number): FilaEstado => ({ tipo: 'subtotal', texto, monto: n(monto) });
const fin = (texto: string, monto: number): FilaEstado => ({ tipo: 'resultado', texto, monto: n(monto) });
const aire: FilaEstado = { tipo: 'espacio', texto: '' };
const pct = (x: number, d = 2) => `${(Number(x) || 0).toLocaleString('es-CL', { maximumFractionDigits: d })}%`;

export function filasRLI(datos: DatosContablesAnio, hoja: HojaRenta, res: ResultadoRenta, anio: number): FilaEstado[] {
  const a = esquemaAnexo2(datos, hoja, anio), transparente = hoja.regimen === '14_D8_PROPYME_TRANSPARENTE';
  const suma = (x: { monto: number }[]) => x.reduce((t, y) => t + y.monto, 0);
  const lista = (x: { concepto: string; monto: number }[], signo: number) => x.filter(y => n(y.monto)).map(y => rubro(y.concepto, signo * y.monto));
  const nombreBase = transparente ? 'Base imponible del ejercicio' : 'Renta líquida imponible del ejercicio';
  const f: FilaEstado[] = [
    grupo('Resultado contable'), rubro('Ingresos del ejercicio', datos.ingresos), rubro('Costos y gastos del ejercicio', -datos.gastos),
    sub('Resultado según balance', datos.utilidadContable), aire,
    grupo('Agregados'), ...lista(a.agregados, 1), sub('Total agregados', suma(a.agregados)),
    grupo('Deducciones'), ...lista(a.deducciones, -1), sub('Total deducciones', -suma(a.deducciones)),
  ];
  if (a.beneficio14E || a.rebajaVoluntario) f.push(sub('Subtotal', a.subtotal1), ...siHay('Deducción por beneficio letra E) art. 14 LIR', -a.beneficio14E), ...siHay('Rebaja por pago voluntario del IDPC', -a.rebajaVoluntario));
  f.push(aire, fin(a.rliOPerdida < 0 ? 'PÉRDIDA TRIBUTARIA DEL EJERCICIO' : nombreBase.toUpperCase(), a.rliOPerdida));
  if (a.imputacion.aplica) f.push(rubro('Pérdida imputada a retiros o dividendos afectos percibidos', a.imputacion.imputada));
  if (a.rliOPerdida < 0) f.push(sub('Pérdida tributaria imputable al ejercicio siguiente', -a.perdidaEjercicioSiguiente));
  if (transparente) return f;
  return [...f, aire, grupo('Impuesto de Primera Categoría'), rubro(`Impuesto de Primera Categoría (tasa ${pct(hoja.tasaIdpc)})`, res.idpc),
    rubro('PPM pagados en el año', -hoja.ppmPagados), ...siHay('Corrección monetaria de PPM', -(Number(hoja.ppmCm) || 0)), ...siHay('Otros créditos', -hoja.otrosCreditos),
    fin(res.saldoImpuesto >= 0 ? 'SALDO A PAGAR (REFERENCIAL)' : 'SALDO A DEVOLVER (REFERENCIAL)', Math.abs(res.saldoImpuesto))];
}

export function filasCPT(datos: DatosContablesAnio, hoja: HojaRenta, res: ResultadoRenta, anio: number, anterior?: number | null): FilaEstado[] {
  const auto = hoja.ajustesAuto || [], f: FilaEstado[] = [];
  if (hoja.regimen === '14_A_SEMI_INTEGRADO') {
    f.push(rubro('Total activos', datos.activos), rubro('Pasivos exigibles', -datos.pasivos), sub('Capital propio según contabilidad', datos.activos - datos.pasivos),
      ...auto.filter(a => a.id === ID_AJUSTE_CPT_AF).flatMap(a => siHay(a.concepto, a.tipo === 'AGREGADO' ? a.monto : -a.monto)), ...hoja.ajustesCpt.flatMap(a => siHay(a.concepto, a.monto)));
  } else {
    const a = esquemaAnexo2(datos, hoja, anio);
    f.push(rubro('Capital efectivamente aportado', hoja.capitalAportado), ...siHay('Aumentos de capital del año', hoja.aumentosCapital), ...siHay('Disminuciones de capital del año', -hoja.disminucionesCapital),
      ...siHay('Resultados tributarios de años anteriores (netos de retiros)', hoja.utilidadesTributariasAnteriores), rubro('Resultado tributario del año', a.rliOPerdida), ...siHay('IDPC voluntario rebajado en la renta líquida', a.rebajaVoluntario),
      ...siHay('Pérdida de arrastre ya incluida en años anteriores', auto.filter(x => x.id === 'ant-perdida').reduce((t, x) => t + x.monto, 0)), ...siHay('Retiros o distribuciones del año', -hoja.retirosDelAnio));
  }
  f.push(aire, fin(`CAPITAL PROPIO TRIBUTARIO AL 31-12-${anio}`, res.cpt));
  if (anterior !== undefined && anterior !== null) f.push(aire, rubro(`Capital propio tributario al 31-12-${anio - 1}`, anterior), rubro('Variación del año', res.cpt - anterior));
  return f;
}

export function filasRegistros(regimen: RegimenRegistros, r: ResultadoRegistros, mov: MovimientosRegistros, cptFinal: number): FilaEstado[] {
  const general = regimen === '14_A', i = r.imputacion;
  const saldos = (s: ResultadoRegistros['finales']) => [
    rubro('RAI (rentas afectas a impuestos finales)', s.rai), ...(general ? [rubro('DDAN (diferencia depreciación acelerada y normal)', s.ddan)] : []), rubro('REX (rentas exentas e ingresos no renta)', s.rex),
    rubro('SAC sin derecho a devolución', s.sacSinDevolucion), rubro('SAC con derecho a devolución', s.sacConDevolucion), rubro('Capital aportado', s.capitalAportado)];
  return [
    grupo(`Saldos iniciales reajustados (${pct(mov.reajusteInicialPct)})`), ...saldos(r.iniciales), aire,
    grupo('Determinación del RAI'), rubro('Capital propio tributario final', cptFinal), rubro('Retiros, remesas o distribuciones del año', mov.retiros), rubro('Capital aportado reajustado', -r.capitalReajustado),
    rubro('REX (saldo inicial más rentas del año)', -Math.max(0, r.iniciales.rex + n(mov.rexDelAnio))), sub('RAI determinado', r.raiDeterminado), aire,
    grupo('Imputación de los retiros'), rubro('A RAI', i.rai), ...(general ? [rubro('A DDAN', i.ddan)] : []), rubro('A REX', i.rex), rubro('A capital', i.capital), ...siHay('Retiro en exceso', i.exceso),
    sub('Total retiros', i.rai + i.ddan + i.rex + i.capital + i.exceso), rubro('Crédito SAC asignado a los retiros', r.sacAsignado), aire,
    { tipo: 'seccion', texto: 'SALDOS FINALES AL 31 DE DICIEMBRE' }, ...saldos(r.finales).map(x => ({ ...x, tipo: 'subtotal' as const })),
  ];
}

export function filasBaseTransparente(r: ResultadoTransparente): FilaEstado[] {
  return r.lineas.filter(l => l.tipo === 'total' || n(l.final)).map(l => (l.tipo === 'total'
    ? { tipo: (l.codigo === '1630' ? 'resultado' : 'subtotal') as FilaEstado['tipo'], texto: `[${l.codigo}] ${l.glosa}`, monto: n(l.codigo === '1629' ? -l.final : l.final) }
    : rubro(`[${l.codigo}] ${l.glosa}`, l.tipo === 'egreso' ? -l.final : l.final)));
}
export const filasCptSimplificado = (c: CptSimplificado, base: number, final: number, anio: number): FilaEstado[] => [
  rubro('Capital propio tributario inicial', c.cptInicial), rubro(base < 0 ? 'Pérdida tributaria del ejercicio' : 'Base imponible del ejercicio', base), ...siHay('Aumentos de capital', c.aumentosCapital), ...siHay('Disminuciones de capital', -c.disminucionesCapital),
  ...siHay('Retiros del ejercicio', -c.retiros), ...siHay('Otras partidas a agregar', c.otrasAgregar), ...siHay('Otras partidas a deducir', -c.otrasDeducir), aire, fin(`CAPITAL PROPIO TRIBUTARIO SIMPLIFICADO AL 31-12-${anio}`, final)];
export const filasPropietarios = (filas: { rut: string; nombre: string; porcentaje: number; base: number; ppm: number }[], base: number, ppm: number): FilaEstado[] => [
  ...filas.flatMap(p => [grupo(`${p.nombre || 'Sin nombre'}, RUT ${formatearRut(p.rut) || 'sin RUT'}, ${pct(p.porcentaje, 4)}`), rubro(base < 0 ? 'Pérdida asignada' : 'Base imponible asignada', p.base), rubro('PPM asignado', p.ppm)]),
  aire, sub(base < 0 ? 'Pérdida tributaria del ejercicio' : 'Base imponible del ejercicio', base), sub('PPM actualizados', ppm)];

const doc = (company: Company, anio: number, regimen: string, id: string, boton: string, titulo: string, archivo: string, filas: FilaEstado[]): DocumentoRenta => ({
  id, boton, titulo, subtitulo: `Año comercial ${anio}, año tributario ${anio + 1}. ${regimen}`, filas, archivo: nombreArchivoEstado(archivo, company, `AT${anio + 1}`),
});

export function documentosRenta(company: Company, datos: DatosContablesAnio, hoja: HojaRenta, res: ResultadoRenta, anio: number, cptAnterior?: number | null): DocumentoRenta[] {
  const reg = NOMBRE_REGIMEN[hoja.regimen], base = hoja.regimen === '14_D8_PROPYME_TRANSPARENTE';
  return [
    doc(company, anio, reg, 'rli', base ? 'Base imponible' : 'RLI e impuesto', base ? 'Determinación de la base imponible' : 'Determinación de la renta líquida imponible', base ? 'Base_Imponible' : 'RLI', filasRLI(datos, hoja, res, anio)),
    doc(company, anio, reg, 'cpt', 'Capital propio', 'Determinación del capital propio tributario', 'Capital_Propio', filasCPT(datos, hoja, res, anio, cptAnterior)),
  ];
}
export const documentoRegistros = (company: Company, hoja: HojaRenta, regimen: RegimenRegistros, r: ResultadoRegistros, mov: MovimientosRegistros, cptFinal: number, anio: number) =>
  doc(company, anio, NOMBRE_REGIMEN[hoja.regimen], 'registros', 'Registros empresariales', regimen === '14_A' ? 'Registros RAI, DDAN, REX y SAC' : 'Registros RAI, REX y SAC', 'Registros_Empresariales', filasRegistros(regimen, r, mov, cptFinal));
export const documentosTransparente = (company: Company, r: ResultadoTransparente, c: CptSimplificado, cptFinal: number, prop: { rut: string; nombre: string; porcentaje: number; base: number; ppm: number }[], ppm: number, anio: number): DocumentoRenta[] => {
  const reg = NOMBRE_REGIMEN['14_D8_PROPYME_TRANSPARENTE'];
  return [
    doc(company, anio, reg, 'base', 'Base imponible', 'Determinación de la base imponible', 'Base_Imponible', filasBaseTransparente(r)),
    doc(company, anio, reg, 'cpt', 'Capital propio', 'Determinación del capital propio tributario simplificado', 'Capital_Propio', filasCptSimplificado(c, r.baseImponible, cptFinal, anio)),
    ...(prop.length ? [doc(company, anio, reg, 'propietarios', 'Propietarios', 'Asignación de la base imponible a los propietarios', 'Propietarios', filasPropietarios(prop, r.baseImponible, ppm))] : []),
  ];
};
