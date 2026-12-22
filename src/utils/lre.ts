import { repartoLey21735 } from './previred105';
/**
 * Libro de Remuneraciones Electrónico (LRE) de la Dirección del Trabajo — carga masiva (Art. 62 Código del Trabajo).
 *
 * Formato según las instrucciones de carga y el Suplemento LRE de la DT (enero 2022):
 * - Un archivo por mes: rutempleador_aaaamm.csv, separado por punto y coma, codificación ANSI.
 * - Una fila de encabezado y una fila por trabajador; los campos opcionales que no aplican van vacíos.
 * - Montos enteros, positivos o cero. Fechas dd/mm/aaaa. RUT sin puntos, con guion y sin ceros a la izquierda.
 * - Los valores codificados (AFP, salud, CCAF, mutual, región, comuna, jornada, causal) usan las tablas del Suplemento.
 *
 * Nunca se inventa un código: si falta (p. ej. una isapre sin código en la tabla, o la comuna), se informa como
 * error y no se genera el archivo hasta completarlo.
 */
import type { Employee, PayrollSlip } from '../types';

export interface ColumnaLre { codigo: number; nombre: string; obligatorio: boolean }

const C = (codigo: number, nombre: string, obligatorio = false): ColumnaLre => ({ codigo, nombre, obligatorio });

/** Columnas en el orden del Anexo N°1 de las instrucciones de carga. */
export const COLUMNAS_LRE: ColumnaLre[] = [
  // 1. Identificación del trabajador
  C(1101, 'Rut trabajador', true), C(1102, 'Fecha inicio contrato', true), C(1103, 'Fecha de término de contrato'),
  C(1104, 'Causal de término del contrato'), C(1105, 'Región de prestación de los servicios', true),
  C(1106, 'Comuna de prestación de los servicios', true), C(1170, 'Tipo de impuesto a la renta', true),
  C(1146, 'Técnico extranjero exención de cotizaciones previsionales (ley 18.156)', true), C(1107, 'Código tipo de jornada', true),
  C(1108, 'Persona con discapacidad/pensionado por invalidez', true), C(1109, 'Pensionado por vejez', true),
  C(1141, 'AFP', true), C(1142, 'IPS (ExINP)', true), C(1143, 'FONASA / ISAPRE', true), C(1151, 'AFC', true),
  C(1110, 'CCAF', true), C(1152, 'Org. administrador ley 16.744', true),
  C(1111, 'Número cargas familiares legales autorizadas'), C(1112, 'Número de cargas familiares maternales'),
  C(1113, 'Número de cargas familiares invalidez'), C(1114, 'Tramo asignación familiar'),
  ...[1171, 1172, 1173, 1174, 1175, 1176, 1177, 1178, 1179, 1180].map((c, i) => C(c, `Rut organización sindical ${i + 1}`)),
  C(1115, 'Número días trabajados en el mes', true), C(1116, 'Número días de licencia médica en el mes'),
  C(1117, 'Número días de vacaciones en el mes'), C(1118, 'Subsidio trabajador joven', true), C(1154, 'Puesto trabajo pesado'),
  C(1155, 'Ahorro previsional voluntario individual', true), C(1157, 'Ahorro previsional voluntario colectivo', true),
  C(1131, 'Indemnización a todo evento (Art. 164)', true), C(1132, 'Tasa indemnización a todo evento (Art. 164)'),
  // Reforma Previsional Ley 21.735 (Suplemento LRE diciembre 2026)
  C(1122, 'Base imponible para cotización al Fondo Autónomo de Protección Previsional durante licencia médica'),
  C(1123, 'Trabajador afecto al Seguro Social Previsional'), C(1124, 'Fecha de incorporación al Seguro Social Previsional'),
  // 2. Haberes
  C(2101, 'Sueldo', true), C(2102, 'Sobresueldo'), C(2103, 'Comisiones (mensual)'), C(2104, 'Semana corrida mensual (Art. 45)'),
  C(2105, 'Participación (mensual)'), C(2106, 'Gratificación (mensual)'), C(2107, 'Recargo 30% día domingo (Art. 38)'),
  C(2108, 'Remuneración variable pagada en vacaciones (Art. 71)'), C(2109, 'Remuneración variable pagada en clausura (Art. 38 DFL 2)'),
  C(2110, 'Aguinaldo'), C(2111, 'Bonos u otras remuneraciones fijas mensuales'), C(2112, 'Tratos (mensual)'),
  C(2113, 'Bonos u otras remuneraciones variables mensuales o superiores a un mes'),
  C(2114, 'Ejercicio opción no pactada en contrato (Art. 17 N°8 LIR)'), C(2115, 'Beneficios en especie constitutivos de remuneración'),
  C(2116, 'Remuneraciones bimestrales (devengo en dos meses)'), C(2117, 'Remuneraciones trimestrales (devengo en tres meses)'),
  C(2118, 'Remuneraciones cuatrimestral (devengo en cuatro meses)'), C(2119, 'Remuneraciones semestrales (devengo en seis meses)'),
  C(2120, 'Remuneraciones anuales (devengo en doce meses)'), C(2121, 'Participación anual (devengo en doce meses)'),
  C(2122, 'Gratificación anual (devengo en doce meses)'), C(2123, 'Otras remuneraciones superiores a un mes'),
  C(2124, 'Pago por horas de trabajo sindical'), C(2161, 'Sueldo empresarial'),
  C(2201, 'Subsidio por incapacidad laboral por licencia médica - total mensual'), C(2202, 'Beca de estudio (Art. 17 N°18 LIR)'),
  C(2203, 'Gratificaciones de zona (Art. 17 N°27)'), C(2204, 'Otros ingresos no constitutivos de renta (Art. 17 N°29 LIR)'),
  C(2301, 'Colación total mensual (Art. 41)'), C(2302, 'Movilización total mensual (Art. 41)'), C(2303, 'Viáticos total mensual (Art. 41)'),
  C(2304, 'Asignación de pérdida de caja total mensual (Art. 41)'), C(2305, 'Asignación de desgaste herramienta total mensual (Art. 41)'),
  C(2311, 'Asignación familiar legal total mensual (Art. 41)'), C(2306, 'Gastos por causa del trabajo (Art. 41)'),
  C(2307, 'Gastos por cambio de residencia (Art. 53)'), C(2308, 'Sala cuna (Art. 203)'), C(2309, 'Asignación trabajo a distancia o teletrabajo'),
  C(2347, 'Depósito convenido hasta UF 900'), C(2310, 'Alojamiento por razones de trabajo (Art. 17 N°14 LIR)'),
  C(2312, 'Asignación de traslación (Art. 17 N°15 LIR)'), C(2313, 'Indemnización por feriado legal'), C(2314, 'Indemnización años de servicio'),
  C(2315, 'Indemnización sustitutiva del aviso previo'), C(2316, 'Indemnización fuero maternal (Art. 163 bis)'),
  C(2331, 'Indemnización a todo evento (Art. 164)'), C(2417, 'Indemnizaciones voluntarias tributables'), C(2418, 'Indemnizaciones contractuales tributables'),
  // 3. Descuentos
  C(3141, 'Cotización obligatoria previsional (AFP o IPS)', true), C(3143, 'Cotización obligatoria salud 7%', true),
  C(3144, 'Cotización voluntaria para salud'), C(3151, 'Cotización AFC - trabajador'),
  C(3146, 'Cotizaciones técnico extranjero para seguridad social fuera de Chile'), C(3147, 'Descuento depósito convenido hasta UF 900 anual'),
  C(3155, 'Cotización ahorro previsional voluntario individual modalidad A'), C(3156, 'Cotización ahorro previsional voluntario individual modalidad B hasta UF 50'),
  C(3157, 'Cotización ahorro previsional voluntario colectivo modalidad A'), C(3158, 'Cotización ahorro previsional voluntario colectivo modalidad B hasta UF 50'),
  C(3161, 'Impuesto retenido por remuneraciones', true), C(3162, 'Impuesto retenido por indemnizaciones'),
  C(3163, 'Mayor retención de impuestos solicitada por el trabajador'), C(3164, 'Impuesto retenido por reliquidación remuneraciones devengadas en otros períodos'),
  C(3165, 'Diferencia de impuesto por reliquidación remuneraciones devengadas en este período'), C(3166, 'Retención préstamo clase media 2020 (Ley 21.252)'),
  C(3167, 'Rebaja zona extrema DL 889'),
  ...[3171, 3172, 3173, 3174, 3175, 3176, 3177, 3178, 3179, 3180].map((c, i) => C(c, `Cuota sindical ${i + 1}`)),
  C(3110, 'Crédito social CCAF'), C(3181, 'Cuota vivienda o educación (Art. 58)'), C(3182, 'Crédito cooperativas de ahorro (Art 54. Ley Coop.)'),
  C(3183, 'Otros descuentos autorizados y solicitados por el trabajador'), C(3154, 'Cotización adicional trabajo pesado - trabajador'),
  C(3184, 'Donaciones culturales y de reconstrucción'), C(3185, 'Otros descuentos (Art. 58)'), C(3186, 'Pensiones de alimentos'),
  C(3187, 'Descuento mujer casada (Art. 59)'), C(3188, 'Descuentos por anticipos y préstamos'),
  // 4. Aportes del empleador
  C(4151, 'Aporte AFC - empleador'), C(4152, 'Aporte empleador seguro accidentes del trabajo y Ley SANNA (Ley 16.744)', true),
  C(4131, 'Aporte empleador indemnización a todo evento (Art. 164)'), C(4154, 'Aporte adicional trabajo pesado - empleador'),
  C(4155, 'Aporte empleador seguro invalidez y sobrevivencia', true), C(4157, 'Aporte empleador ahorro previsional voluntario colectivo'),
  // Reforma Previsional Ley 21.735 (Suplemento LRE diciembre 2026)
  C(4158, 'Aporte del empleador a la Cotización con Rentabilidad Protegida'),
  C(4159, 'Aporte del empleador a la Cotización para Compensación por Diferencias de Expectativa de Vida'),
  C(4160, 'Aporte del empleador a la Cotización de Capitalización Individual de la Ley N° 21.735'),
  // 5. Totales
  C(5201, 'Total haberes', true), C(5210, 'Total haberes imponibles y tributables', true), C(5220, 'Total haberes imponibles no tributables', true),
  C(5230, 'Total haberes no imponibles y no tributables', true), C(5240, 'Total haberes no imponibles y tributables', true),
  C(5301, 'Total descuentos', true), C(5361, 'Total descuentos impuestos a las remuneraciones', true),
  C(5362, 'Total descuentos impuestos por indemnizaciones'), C(5341, 'Total descuentos por cotizaciones del trabajador', true),
  C(5302, 'Total otros descuentos', true), C(5410, 'Total aportes empleador', true), C(5501, 'Total líquido', true),
  C(5502, 'Total indemnizaciones'), C(5564, 'Total indemnizaciones tributables', true), C(5565, 'Total indemnizaciones no tributables'),
];

// Tablas del Suplemento LRE (solo lo que el sistema necesita traducir)
export const AFP_LRE: Record<string, number> = { PROVIDA: 6, PLANVITAL: 11, CUPRUM: 13, HABITAT: 14, UNO: 19, CAPITAL: 31, MODELO: 103 };
export const SALUD_LRE: Record<string, number> = { FONASA: 102, CRUZ_BLANCA: 1, BANMEDICA: 3, COLMENA: 4, CONSALUD: 9, VIDA_TRES: 12, NUEVA_MASVIDA: 43 };
/** Previred → LRE: CCAF (Previred 06 = 18 de Septiembre = LRE 4) y mutual (00 ISL/sin mutual = 0). */
export const CCAF_PREVIRED_A_LRE: Record<string, number> = { '00': 0, '01': 1, '02': 2, '03': 3, '06': 4 };
export const MUTUAL_PREVIRED_A_LRE: Record<string, number> = { '00': 0, '01': 1, '02': 2, '03': 3 };
export const REGIONES_LRE: { codigo: number; nombre: string }[] = [
  { codigo: 15, nombre: 'Arica y Parinacota' }, { codigo: 1, nombre: 'Tarapacá' }, { codigo: 2, nombre: 'Antofagasta' }, { codigo: 3, nombre: 'Atacama' },
  { codigo: 4, nombre: 'Coquimbo' }, { codigo: 5, nombre: 'Valparaíso' }, { codigo: 13, nombre: 'Metropolitana' },
  { codigo: 6, nombre: "Libertador General Bernardo O'Higgins" }, { codigo: 7, nombre: 'Maule' }, { codigo: 16, nombre: 'Ñuble' },
  { codigo: 8, nombre: 'Biobío (Concepción)' }, { codigo: 9, nombre: 'Araucanía' }, { codigo: 14, nombre: 'Los Ríos' },
  { codigo: 10, nombre: 'Los Lagos' }, { codigo: 11, nombre: 'Aysén' }, { codigo: 12, nombre: 'Magallanes' },
];

export interface OpcionesLre {
  /** Región de prestación de los servicios (tabla 1105) */
  region?: number;
  /** Comuna de prestación de los servicios (tabla 1106 del Suplemento DT) */
  comuna?: number;
  ccafPrevired?: string;
  mutualPrevired?: string;
  /** Tasa SIS del período (%), para repartir el aporte Ley 21.735 igual que en Previred */
  tasaSisPercent?: number;
}

export interface ResultadoLre { texto: string; nombreArchivo: string; errores: string[]; avisos: string[]; filas: number }

const ent = (n: unknown) => Math.max(0, Math.round(Number(n) || 0));
export const rutLre = (rut: string) => {
  const l = String(rut || '').replace(/[^0-9kK]/g, '').toUpperCase().replace(/^0+/, '');
  return l.length < 2 ? '' : `${l.slice(0, -1)}-${l.slice(-1)}`;
};
export const fechaLre = (iso?: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};
const finDeMes = (periodo: string) => {
  const [a, m] = periodo.split('-').map(Number);
  return `${periodo}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`;
};

/**
 * Causal de término → código del LRE (Suplemento LRE de la DT, cód. 1104).
 * El sistema guarda la causal como 'ART_159_CONCLUSION', etc.; antes se intentaba leer como número y quedaba "falta la causal".
 */
const CAUSAL_LRE: Record<string, number> = {
  ART_159_MUTUO_ACUERDO: 3, ART_159_RENUNCIA: 4, ART_159_MUERTE: 5, ART_159_VENCIMIENTO: 6,
  ART_159_CONCLUSION: 7, ART_159_FUERZA_MAYOR: 8,
  ART_160_GRAVE: 16,          // Art. 160 N° 7: incumplimiento grave de las obligaciones del contrato
  ART_161_NECESIDADES: 18, ART_161_DESAHUCIO: 19, ART_163_BIS: 20,
};
export function codigoCausalLre(causal?: string | number): number {
  if (causal === undefined || causal === null || causal === '') return 0;
  const n = Number(causal);
  if (Number.isFinite(n) && n > 0) return n;
  return CAUSAL_LRE[String(causal).trim().toUpperCase()] || 0;
}

/** Valores de una fila (código → valor) para un trabajador; agrega errores y avisos con su nombre. */
export function filaLre(s: PayrollSlip, e: Employee | undefined, periodo: string, op: OpcionesLre, errores: string[], avisos: string[]): Record<number, string | number> {
  const quien = s.employeeName || s.employeeRut;
  const v: Record<number, string | number> = {};
  const rut = rutLre(s.employeeRut);
  if (!rut) errores.push(`${quien}: RUT no válido.`);
  v[1101] = rut;
  // Contrato vigente en el período
  const contratos = [...(e?.contratos || [])].sort((a, b) => a.fechaInicio.localeCompare(b.fechaInicio));
  const vigente = contratos.filter(c => c.fechaInicio <= finDeMes(periodo)).pop();
  const inicio = vigente?.fechaInicio || e?.hireDate || '';
  if (!inicio) errores.push(`${quien}: falta la fecha de inicio del contrato.`);
  v[1102] = fechaLre(inicio);
  const termino = vigente?.fechaTermino || e?.terminationDate || '';
  if (termino && termino <= finDeMes(periodo) && termino >= `${periodo}-01`) {
    v[1103] = fechaLre(termino);
    const causal = codigoCausalLre(vigente?.causalTermino);
    if (causal) v[1104] = causal; else errores.push(`${quien}: terminó el ${fechaLre(termino)} y falta la causal de término (código de la DT).`);
  }
  if (!op.region) errores.push('Falta la región de prestación de los servicios.');
  if (!op.comuna) errores.push('Falta la comuna de prestación de los servicios (código de la tabla de la DT).');
  v[1105] = op.region || '';
  v[1106] = op.comuna || '';
  v[1170] = 1; // impuesto único de segunda categoría
  v[1146] = 0;
  v[1107] = (e?.isPartTime || s.contractType === 'PART_TIME') ? 201 : 101;
  v[1108] = 0;
  const pension = String(s.pensionSystem || e?.pensionSystem || '');
  v[1109] = /^JUBILADO/.test(pension) ? 1 : 0;
  if (AFP_LRE[pension] !== undefined) { v[1141] = AFP_LRE[pension]; v[1142] = 0; }
  else if (pension === 'INP') { v[1141] = 100; errores.push(`${quien}: cotiza en el IPS; indica su régimen (tabla 1142 de la DT) antes de cargar.`); v[1142] = ''; }
  else { v[1141] = 100; v[1142] = 0; if (pension === 'JUBILADO_COTIZA') avisos.push(`${quien}: pensionado que cotiza; revisa la AFP en el archivo.`); }
  const salud = String(s.healthSystem || e?.healthSystem || '');
  if (SALUD_LRE[salud] !== undefined) v[1143] = SALUD_LRE[salud];
  else { v[1143] = ''; errores.push(`${quien}: la isapre "${salud}" no tiene código en la tabla de la DT; complétalo en el archivo.`); }
  v[1151] = (e?.hasCesantiaAFC || ent(s.afcTrabajadorMonto) || ent(s.afcEmpleadorMonto)) ? 1 : 0;
  v[1110] = CCAF_PREVIRED_A_LRE[op.ccafPrevired || '00'] ?? 0;
  v[1152] = MUTUAL_PREVIRED_A_LRE[op.mutualPrevired || '00'] ?? 0;
  if (e?.cargasFamiliares) v[1111] = e.cargasFamiliares;
  const tramo = String(e?.tramoCargaFamiliar || '');
  if (tramo) v[1114] = ['A', 'B', 'C', 'D'].includes(tramo) ? tramo : 'S';
  v[1115] = ent(s.diasTrabajados);
  if (ent(s.diasLicencia)) v[1116] = ent(s.diasLicencia);
  v[1118] = 0;
  const apv = ent(s.apvMonto);
  v[1155] = apv && s.apvType && s.apvType !== 'NINGUNO' ? 1 : 0;
  v[1157] = 0;
  v[1131] = 0;

  // Haberes
  v[2101] = ent(s.sueldoBaseProporcional);
  if (ent(s.montoHorasExtras50)) v[2102] = ent(s.montoHorasExtras50); // sobresueldo = horas extraordinarias
  if (ent(s.comisionesVentas)) v[2103] = ent(s.comisionesVentas);
  if (ent(s.semanaCorrida)) v[2104] = ent(s.semanaCorrida);
  if (ent(s.gratificacionLegal)) v[2106] = ent(s.gratificacionLegal);
  if (ent(s.otrosImponibles)) v[2111] = ent(s.otrosImponibles);
  if (ent(s.bonosImponibles)) v[2113] = ent(s.bonosImponibles);
  if (ent(s.asignacionColacion)) v[2301] = ent(s.asignacionColacion);
  if (ent(s.asignacionMovilizacion)) v[2302] = ent(s.asignacionMovilizacion);
  if (ent(s.viaticos)) v[2303] = ent(s.viaticos);
  if (ent(s.asignacionFamiliar)) v[2311] = ent(s.asignacionFamiliar);
  if (ent(s.otrosNoImponibles)) { v[2306] = ent(s.otrosNoImponibles); avisos.push(`${quien}: otros haberes no imponibles ($${ent(s.otrosNoImponibles).toLocaleString('es-CL')}) se informan como "gastos por causa del trabajo" (2306); cámbialo si corresponde a otro código.`); }

  // Descuentos
  v[3141] = ent(s.afpMonto);
  v[3143] = ent(s.saludLegal7);
  if (ent(s.saludAdicionalIsapre)) v[3144] = ent(s.saludAdicionalIsapre);
  if (ent(s.afcTrabajadorMonto)) v[3151] = ent(s.afcTrabajadorMonto);
  if (apv) v[s.apvType === 'REGIMEN_A' ? 3155 : 3156] = apv;
  v[3161] = ent(s.impuestoUnicoSegundaCategoria);
  if (ent(s.mayorRetencionSolicitada)) v[3163] = ent(s.mayorRetencionSolicitada);
  if (ent(s.otrosDescuentos)) v[3183] = ent(s.otrosDescuentos);
  if (ent(s.descuentoJudicialPensionAlimentos)) v[3186] = ent(s.descuentoJudicialPensionAlimentos);
  const anticipos = ent(s.anticipos) + ent(s.prestamosEmpresa);
  if (anticipos) v[3188] = anticipos;

  // Aportes del empleador
  if (ent(s.afcEmpleadorMonto)) v[4151] = ent(s.afcEmpleadorMonto);
  v[4152] = ent(s.mutualMonto);
  // Reforma Previsional (Ley 21.735): mismo reparto que el archivo Previred
  const afecto = AFP_LRE[pension] !== undefined && !/^JUBILADO/.test(pension) && Number(v[1108]) !== 1;
  const r21735 = repartoLey21735(s, periodo, Number(op.tasaSisPercent) || 0, afecto);
  if (r21735.faltaTasaSis) avisos.push(`${quien}: falta la tasa SIS del período para separar el aporte Ley 21.735.`);
  v[4155] = r21735.sis || ent(s.sisMonto);
  const afectoSS = afecto && periodo >= '2025-08';
  v[1123] = afectoSS ? 1 : 0;
  if (afectoSS) {
    const inc = String((e as any)?.fechaIncorporacionSeguroSocial || '');
    v[1124] = fechaLre(inc || (inicio > '2025-08-01' ? inicio : '2025-08-01'));
    if (!inc) avisos.push(`${quien}: fecha de incorporación al Seguro Social (1124) informada como ${v[1124]}; si sus registros previsionales indican otra, corríjala en la ficha.`);
    if (r21735.rentabilidad) v[4158] = r21735.rentabilidad;
    if (r21735.expectativa) v[4159] = r21735.expectativa;
    if (r21735.ci) v[4160] = r21735.ci;
    if (ent(s.diasLicencia)) avisos.push(`${quien}: tiene ${ent(s.diasLicencia)} día(s) de licencia; informe la base imponible para el Fondo Autónomo de Protección Previsional (1122) en el archivo.`);
  }

  // Totales (se recalculan desde los códigos para que cuadren entre sí)
  const suma = (...cs: number[]) => cs.reduce((t, c) => t + (Number(v[c]) || 0), 0);
  const imponibles = suma(2101, 2102, 2103, 2104, 2106, 2111, 2113);
  const noImponibles = suma(2301, 2302, 2303, 2306, 2311);
  v[5210] = imponibles; v[5220] = 0; v[5230] = noImponibles; v[5240] = 0;
  v[5201] = imponibles + noImponibles;
  v[5341] = suma(3141, 3143, 3144, 3151, 3155, 3156);
  v[5361] = suma(3161, 3163);
  v[5302] = suma(3183, 3186, 3188);
  v[5301] = Number(v[5341]) + Number(v[5361]) + Number(v[5302]);
  v[5410] = suma(4151, 4152, 4155, 4158, 4159, 4160);
  v[5501] = Number(v[5201]) - Number(v[5301]);
  v[5564] = 0;
  // Control contra la liquidación: si no cuadra, algo de la liquidación no quedó en un código
  if (Math.abs(Number(v[5201]) - ent(s.totalHaberes)) > 1) errores.push(`${quien}: total haberes del archivo ($${Number(v[5201]).toLocaleString('es-CL')}) distinto de la liquidación ($${ent(s.totalHaberes).toLocaleString('es-CL')}).`);
  if (Math.abs(Number(v[5501]) - ent(s.liquidoAPagar)) > 1) errores.push(`${quien}: líquido del archivo ($${Number(v[5501]).toLocaleString('es-CL')}) distinto de la liquidación ($${ent(s.liquidoAPagar).toLocaleString('es-CL')}).`);
  return v;
}

export function generarLRE(slips: PayrollSlip[], employees: Employee[], periodo: string, rutEmpresa: string, op: OpcionesLre): ResultadoLre {
  const errores: string[] = [], avisos: string[] = [];
  const delMes = slips.filter(s => s.period === periodo);
  if (!delMes.length) errores.push(`No hay liquidaciones de ${periodo}.`);
  const encabezado = COLUMNAS_LRE.map(c => `${c.nombre}(${c.codigo})`).join(';');
  const filas = delMes.map(s => {
    const e = employees.find(x => x.id === s.employeeId) || employees.find(x => rutLre(x.rut) === rutLre(s.employeeRut));
    const v = filaLre(s, e, periodo, op, errores, avisos);
    return COLUMNAS_LRE.map(c => (v[c.codigo] === undefined || v[c.codigo] === null ? '' : String(v[c.codigo]))).join(';');
  });
  return {
    texto: [encabezado, ...filas].join('\r\n') + '\r\n',
    nombreArchivo: `${rutLre(rutEmpresa).replace('-', '')}_${periodo.replace('-', '')}.csv`,
    errores: [...new Set(errores)], avisos: [...new Set(avisos)], filas: filas.length,
  };
}

/** Texto a bytes ANSI (Windows-1252) para la carga en la DT. */
export function aAnsi(texto: string): Uint8Array {
  const especiales: Record<string, number> = { '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f };
  const out = new Uint8Array(texto.length);
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i], c = texto.charCodeAt(i);
    out[i] = especiales[ch] ?? (c < 256 ? c : 0x3f);
  }
  return out;
}
