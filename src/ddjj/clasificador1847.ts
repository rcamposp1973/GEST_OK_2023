/** Propone el código del SII por el nombre de la cuenta. Es solo una propuesta: el contador la confirma o la cambia. Si no hay una clara, no propone. */
import { AJUSTES_1926, CUENTAS_1847 } from './anexo1847';
export type Naturaleza1847 = 'ACTIVO' | 'PASIVO' | 'PATRIMONIO' | 'INGRESO' | 'GASTO';
export const CONCEPTOS_1847: Record<number, string> = {
  1657: 'Ingresos del giro', 1658: 'Rentas de fuente extranjera', 1659: 'Intereses percibidos o devengados', 1660: 'Otros ingresos', 1661: 'Costo directo de bienes y servicios', 1662: 'Remuneraciones', 1140: 'Arriendos',
  1663: 'Depreciación financiera', 1664: 'Intereses pagados o adeudados', 1665: 'Donaciones', 1666: 'Otros gastos financieros', 1667: 'Investigación y desarrollo certificados por CORFO', 1668: 'Investigación y desarrollo no certificados',
  1141: 'Exigencias medioambientales', 1142: 'Indemnización o compensación a clientes', 1669: 'Costos y gastos de fuente extranjera', 1670: 'Impuesto a la renta e impuesto diferido', 1671: 'Otros gastos',
};
type Regla = [RegExp, string, number?];
const ACTIVO: Regla[] = [
  [/DEP.*ACUM.*(AUTOM)/, '1.02.92.00'], [/DEP.*ACUM.*LEASING/, '1.02.95.00'], [/DEP\w*\.? *ACUM|DEPRECIACION/, '1.02.90.00'], [/IMPUESTOS? DIFERIDO/, '1.01.64.00'], [/IVA|CREDITO FISCAL/, '1.01.59.00'],
  [/CTA.*(PARTICULAR|SOCIO)|CUENTA.*(PARTICULAR|SOCIO)|RETIROS?/, '1.03.05.00'], [/PPM|PAGOS? PROVISIONAL|IMPUESTO|SENCE|CAPACITACION/, '1.01.60.00'], [/DEPOSITOS? A PLAZO/, '1.01.03.00'], [/FONDOS? MUTUO|VALORES NEGOCIABLES|ACCIONES/, '1.01.05.00'],
  [/CRIPTO|BITCOIN/, '1.01.80.00'], [/ANTICIPO.*(PROVEEDOR|HONORARIO)/, '1.03.25.00'], [/(ANTICIPO|PRESTAMO).*(PERSONAL|EMPLEAD|TRABAJADOR|SUELDO|REMUNER)/, '1.03.24.00'], [/RELACIONAD/, '1.01.40.00'],
  [/(CHEQUE|DOCUMENTO|LETRA|PAGARE)S?.*(COBRAR|CARTERA|PROTEST)/, '1.01.25.00'], [/CLIENTE|DEUDORES POR VENTA|FACTURAS? POR COBRAR/, '1.01.20.00'], [/INCOBRABLE/, '1.01.20.00'], [/DEUDORES? VARIOS|CUENTAS? POR COBRAR/, '1.01.30.00'],
  [/TRANSITO|IMPORTACION/, '1.01.55.00'], [/EXISTENCIA|MERCADER|INVENTARIO|MATERIA PRIMA|PRODUCTOS? TERMINAD|INSUMO/, '1.01.50.00'], [/GARANTIA/, '1.03.45.00'], [/ANTICIPAD/, '1.01.63.00'], [/LEASING/, '1.02.30.00'],
  [/TERRENO/, '1.02.11.00'], [/CONSTRUCC|EDIFICIO|OFICINA|BODEGA|BIEN(ES)? RAI|INSTALACION/, '1.02.12.00'], [/COMPUTA|NOTEBOOK/, '1.02.15.00'], [/SOFTWARE|LICENCIA/, '1.02.25.00'], [/AUTOMOVIL/, '1.02.16.00'], [/VEHICULO|CAMION/, '1.02.17.00'],
  [/MAQUINA|HERRAMIENTA|EQUIPO/, '1.02.13.00'], [/MUEBLE|UTILES/, '1.02.14.00'], [/OBRAS? EN/, '1.02.27.00'], [/MARCA|INTANGIBLE|DERECHO DE LLAVE/, '1.03.60.00'], [/INVERSION/, '1.03.10.00'], [/CAJA|BANCO|EFECTIVO|FONDO FIJO|DISPONIBLE/, '1.01.01.00'],
];
const PASIVO: Regla[] = [
  [/IMPUESTOS? DIFERIDO/, '2.02.07.00'], [/VACACION|BONO|GRATIFIC/, '2.01.51.00'], [/PROVISION.*INDEMNI|INDEMNIZACION/, '2.01.50.00'], [/IVA|DEBITO FISCAL/, '2.01.59.00'], [/(IMPUESTO|PROVISION).*RENTA|PRIMERA CATEGORIA/, '2.01.60.00'],
  [/RETENCION|PREVIRED|PREVISION|LEYES SOCIALES|COTIZACION|IMPOSICION|IMPUESTO UNICO|AFP|ISAPRE|FONASA|MUTUAL/, '2.01.55.00'], [/IMPUESTO|PPM/, '2.01.61.00'], [/RELACIONAD/, '2.01.40.00'], [/LEASING/, '2.01.04.00'],
  [/(BANCO|BANCARI|PRESTAMO|CREDITO|LINEA).*(LARGO|L\/?P)/, '2.02.01.00'], [/BANCO|BANCARI|PRESTAMO|LINEA DE CREDITO|TARJETA/, '2.01.01.00'], [/ANTICIPOS?.*CLIENTE/, '2.01.70.00'], [/ANTICIPAD/, '2.01.62.00'], [/DIVIDENDO/, '2.01.20.00'],
  [/PROVEEDOR|FACTURAS? POR (PAGAR|RECIBIR)/, '2.01.11.00'], [/(CHEQUE|DOCUMENTO|LETRA|PAGARE)S?.*(PAGAR|FECHA)/, '2.01.14.00'], [/ACREEDOR/, '2.01.12.00'], [/PROVISION/, '2.01.54.00'], [/SUELDO|REMUNERACION|HONORARIO|FINIQUITO|POR PAGAR/, '2.01.10.00'],
];
const PATRIMONIO: Regla[] = [
  [/REVALORIZ/, '2.03.02.00'], [/SOBREPRECIO/, '2.03.03.00'], [/CAPITAL/, '2.03.01.00'], [/PERDIDAS?.*ACUM/, '2.03.07.00'], [/UTILIDAD|RESULTADOS?.*(ACUM|ANTERIOR|EJERC)/, '2.03.06.00'], [/DIVIDENDO/, '2.03.08.00'],
  [/OBLIGAD/, '2.03.09.00'], [/IFRS.*(PRIMERA|1)|PRIMERA.*IFRS/, '2.03.20.00'], [/IFRS/, '2.03.21.00'], [/RESERVA/, '2.03.04.00'],
];
const INGRESO: Regla[] = [
  [/CORRECCION MONET/, '3.05.11.00', 1660], [/DIFERENCIAS? DE CAMBIO/, '3.05.12.00', 1660], [/INTERES|FINANCIER|REAJUSTE/, '3.02.01.00', 1659], [/(VENTA|ENAJEN).*ACTIVO/, '3.05.08.00', 1660], [/OTROS|AJUSTE|REDONDEO/, '3.02.03.00', 1660], [/VENTA|INGRESO|SERVICIO|HONORARIO|ASESORIA|ARRIENDO/, '3.01.01.00', 1657],
];
const GASTO: Regla[] = [
  [/CORRECCION MONET/, '3.05.11.00', 1671], [/DIFERENCIAS? DE CAMBIO/, '3.05.12.00', 1666], [/IMPUESTOS? DIFERIDO/, '3.06.02.00', 1670], [/(IMPUESTO|PROVISION).*RENTA|PRIMERA CATEGORIA/, '3.06.01.00', 1670], [/DEPRECIACION/, '3.03.01.00', 1663], [/AMORTIZACION/, '3.03.03.00', 1671],
  [/INCOBRABLE/, '3.03.07.00', 1671], [/CASTIGO/, '3.03.06.00', 1671], [/DETERIORO/, '3.03.02.00', 1671], [/DONACION/, '3.05.13.00', 1665], [/PATENTE.*(MUNICIPAL|COMERCIAL)/, '3.05.16.00', 1671], [/MULTA/, '3.05.15.00', 1671],
  [/INTERES/, '3.02.07.00', 1664], [/FINANCIER|COMISION.*BANC|GASTOS? BANCARI/, '3.02.07.00', 1666], [/COSTO/, '3.01.02.00', 1661], [/CONTRIBUCION|IMPUESTO/, '3.05.17.00', 1671],
  [/SUELDO|REMUNERACION|GRATIFIC|AGUINALDO|BONO|COLACION|MOVILIZACION|APORTE PATRONAL|SEGURO.*(CESANTIA|INVALIDEZ)|SIS\b|MUTUAL|LEYES SOCIALES|FINIQUITO|HORAS EXTRA|VACACION/, '3.01.03.00', 1662], [/ARRIENDO/, '3.01.03.00', 1140],
  [/GASTO|HONORARIO|ASESORIA|SERVICIO|LUZ|ELECTRIC|AGUA|TELEFON|INTERNET|COMBUSTIBLE|MANTENCION|REPARACION|PUBLICIDAD|SEGURO|FLETE|UTILES|ASEO|NOTARI|VIAJE|PEAJE|SOFTWARE|GENERALES|INSUMO|MATERIALES|CORREO|ESTACIONAMIENTO/, '3.01.03.00', 1671],
];
const REGLAS: Record<Naturaleza1847, Regla[]> = { ACTIVO, PASIVO, PATRIMONIO, INGRESO, GASTO };
const plano = (x: string) => x.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const proponerCuenta = (nombre: string, n: Naturaleza1847): { clasif: string; concepto?: number } | null => { const r = REGLAS[n].find(([re]) => re.test(plano(nombre))); return r ? { clasif: r[1], concepto: r[2] } : null; };

/** Partidas de la RLI (DJ 1926). El tipo está predeterminado por el código (H2689, H2690 y H2691). */
export const PARTIDAS_AGREGADO: Record<number, string> = {
  1674: 'Corrección monetaria saldo acreedor', 1144: 'Partidas del art. 21 inc. 1° no afectas al 40 % y del inc. 2°', 1675: 'Depreciación financiera', 1175: 'Estimación o castigo de incobrables, criterio financiero', 1676: 'Rentas tributables no reconocidas financieramente',
  1677: 'Gastos agregados por donaciones', 1678: 'Gastos que se agregan según art. 33 N° 1', 1150: 'Ingreso diferido por cambio de régimen', 1147: 'Costos y gastos de ingresos no renta', 1148: 'Proporcionalidad de gastos de ingresos no renta o exentos',
  1149: 'Intereses devengados de bonos art. 104', 1151: 'Ingresos devengados por cambio de régimen', 1991: 'Ajustes de precios de transferencia',
};
export const PARTIDAS_DEDUCCION: Record<number, string> = {
  1673: 'Corrección monetaria saldo deudor', 1152: 'Gastos adeudados por cambio de régimen', 1176: 'Castigo de incobrables, art. 31 N° 4', 1679: 'Depreciación tributaria', 1680: 'Gasto goodwill tributario', 1681: 'Impuesto específico a la minería', 1974: 'Royalty minero ad valorem', 1975: 'Royalty minero sobre rentabilidad',
  1682: 'Gastos rechazados afectos al art. 21 inc. 1°', 1683: 'Gastos rechazados afectos al art. 21 inc. 3°', 1684: 'Otras partidas', 1685: 'Rentas exentas de Primera Categoría', 1686: 'Dividendos o utilidades percibidos', 1183: 'Dividendos o utilidades, ingresos no renta', 1687: 'Gastos aceptados por donaciones',
  1688: 'Ingresos no renta, art. 17', 1689: 'Pérdidas de ejercicios anteriores', 1154: 'Incentivo al ahorro, art. 14 E', 1157: 'Base del IDPC voluntario',
};
const AGREGADOS: [RegExp, number, string][] = [
  [/CORRECCION MONET/, 1674, '5.01.15.03'], [/INCOBRABLE/, 1175, '5.01.03.02'], [/DEPRECIACION/, 1675, '5.01.05.05'], [/VACACION/, 1678, '5.01.13.01'], [/IMPUESTO.*RENTA|PRIMERA CATEGORIA/, 1678, '5.01.12.01'], [/IMPUESTOS? DIFERIDO/, 1678, '5.01.12.06'], [/PROVISION/, 1678, '5.01.14.99'],
  [/MULTA/, 1144, '5.03.05.13'], [/CONTRIBUCION/, 1144, '5.03.05.01'], [/DONACION/, 1677, '5.03.05.04'], [/AUTOMOVIL/, 1678, '5.03.05.05'], [/RECHAZAD/, 1678, '5.03.05.98'],
];
const DEDUCCIONES: [RegExp, number, string][] = [
  [/14\s*E/, 1154, '5.03.04.20'], [/CORRECCION MONET/, 1673, '5.01.15.01'], [/PERDIDA.*(ARRASTRE|ANTERIOR)/, 1689, '5.04.01.01'], [/DEPRECIACION/, 1679, '5.01.05.06'], [/INCOBRABLE/, 1176, '5.01.03.03'], [/NO (CONSTITUTIV|RENTA)/, 1688, '5.03.01.10'], [/DIVIDENDO|RETIROS? PERCIB/, 1686, '5.01.08.09'],
];
export const proponerAjuste = (concepto: string, tipo: 'AGREGADO' | 'DEDUCCION'): { partida: number; cuenta: string } | null => { const r = (tipo === 'AGREGADO' ? AGREGADOS : DEDUCCIONES).find(([re]) => re.test(plano(concepto))); return r ? { partida: r[1], cuenta: r[2] } : null; };
/** Todas las reglas apuntan a códigos del anexo (lo verifica una prueba). */
export const codigosDeReglas = () => ({ cuentas: Object.values(REGLAS).flat().map(r => r[1]).filter(c => !CUENTAS_1847[c]), ajustes: [...AGREGADOS, ...DEDUCCIONES].filter(([, p, c]) => !AJUSTES_1926[c] || !(PARTIDAS_AGREGADO[p] || PARTIDAS_DEDUCCION[p])) });
