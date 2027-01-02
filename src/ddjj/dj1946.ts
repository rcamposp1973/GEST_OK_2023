/**
 * DJ 1946, rentas pagadas o remesadas a personas sin residencia en Chile, según instrucciones y validaciones AT 2027.
 * Una línea por pago. Montos históricos en pesos; renta líquida = bruta menos impuesto. El pagador es la misma empresa que declara:
 * no cubre agentes responsables de terceros ni administradoras de fondos.
 */
import type { Declarante, Observacion } from './tipos';
import { MONEDAS_1946, PAISES_1946 } from './anexo1946';
import { cuerpoRut, estaLista, montoMalo, normalizarRut, rutValido } from './comun';
import { versionDe } from './versiones';

export const OPERACIONES_1946: Record<number, string> = { 6: 'Rentas inmobiliarias', 7: 'Beneficios empresariales', 8: 'Navegación marítima, aguas interiores y aérea', 10: 'Dividendos', 11: 'Intereses', 12: 'Regalías', 13: 'Ganancias de capital', 14: 'Trabajo independiente', 15: 'Trabajo dependiente', 16: 'Remuneraciones de consejero o director', 17: 'Artistas y deportistas', 18: 'Pensiones', 19: 'Funciones públicas', 20: 'Estudiantes', 21: 'Otras rentas' };
export const TIPOS_RENTA_1946: Record<number, string> = {
  1: 'Afecta a impuesto en Chile', 2: 'Afecta a impuesto adicional, acuerdo estructurado (art. 59)', 4: 'Exenta, art. 59 inc. 4° N° 1 letra b)', 5: 'Exenta, art. 59 inc. 4° N° 2', 6: 'Exenta, art. 10 DL 3.059 (naviera)', 7: 'Otra renta exenta de impuesto adicional', 8: 'Ingreso no renta', 9: 'Renta con tributación cumplida', 10: 'Otra renta no descrita',
  11: 'Acciones o cuotas, art. 107: mayor valor', 12: 'Acciones o cuotas, art. 107: precio total', 13: 'Otra ganancia de capital: mayor valor', 14: 'Otra ganancia de capital: precio total', 15: 'Beneficio empresarial fuera de Chile, por convenio', 16: 'Beneficio empresarial en Chile, por convenio', 17: 'Otra renta gravable solo en el exterior, por convenio',
};
const SERVICIOS = [706, 707, 709, 711, 712, 714, 244, 717];
/** Códigos del F50 que admite cada operación (H2742 a H2753). */
export const CODIGOS_F50: Record<number, number[]> = {
  6: [723], 7: [50, 52, 729, 732, 58, 719, 721, ...SERVICIOS], 8: [54, 56, 735, 738], 10: [650, 653, 657, 660, 759, 763], 11: [681, 682, 684, 686, 687, 689, 691, 692, 694, 696, 697, 699, 701, 702, 704, 765, 766, 768], 12: [662, 664, 602, 600, 667, 606, 604, 670, 26, 673, 28, 676],
  13: [741, 742, 743, 745, 746, 747, 749, 750, 751, 753, 757, 770, 771, 772, 774, 775, 776, 778, 833, 834, 836, 837, 839, 840, 842, 843], 14: [...SERVICIOS, 721], 15: [...SERVICIOS, 719], 16: [272], 17: [719, 721], 18: [723], 19: [723], 20: [723], 21: [780, 723],
};
export const TIPOS_JURIDICOS: Record<number, string> = { 1: 'Persona natural', 2: 'Sociedad', 3: 'Cuenta en participación o joint venture', 4: 'Otra organización de negocio', 5: 'Gobierno u organismo internacional', 6: 'Otro', 7: 'Desconocido' };
export const RELACIONES: Record<number, string> = { 9: 'Sin relación', 1: 'El beneficiario participa en la empresa', 2: 'La empresa participa en el beneficiario', 3: 'Un mismo dueño participa en ambos', 4: 'Opera en Chile por un establecimiento permanente', 5: 'Operación interna con su establecimiento permanente', 6: 'Operaciones a través de un tercero', 7: 'Cónyuges o parientes hasta segundo grado', 8: 'Otra relación, Ley de Mercado de Valores o art. 8 N° 17' };
interface Persona1946 { tipo?: number; pais?: string; razon?: string; nombre?: string; nit?: string }
export interface Beneficiario1946 extends Persona1946 { id: string; rut?: string; nacimiento?: string; tipoDomicilio?: number; domicilio?: string; ciudad?: string; paisDomicilio?: string; relacion?: number; grupo?: string; /** Solo si el pago lo recibió un intermediario */ agente?: Persona1946 }
export interface Pago1946 { beneficiario?: string; operacion?: number; renta?: number; bruta?: number; tasa?: number; impuesto?: number; creditoIdpc?: number; otrosCreditos?: number; codigoF50?: number; folioF50?: number; fecha?: string; moneda?: string; tipoCambio?: number; origen?: string; clave?: string }
export interface Pagador1946 extends Declarante { apellidos?: string; nombre?: string }
export interface Fila1946 { p: Pago1946; b: Beneficiario1946; liquida: number }
export interface Resultado1946 { at: number; filas: Fila1946[]; pagador: { tipo: number; razon: string; nombre: string; rut: string; domicilio: string; ciudad: string }; totales: { bruta: number; impuesto: number; creditos: number; liquida: number }; observaciones: Observacion[]; lista: boolean }
export const esAfecta = (renta?: number) => renta === 1 || renta === 2;
const sinImpuesto = (renta?: number) => !!renta && ((renta >= 4 && renta <= 9) || renta >= 15);
const corto = (x?: string) => (x || '').replace(/[^\p{L}\p{N}]/gu, '').length < 3;

export function calcular1946(pagos: Pago1946[], beneficiarios: Beneficiario1946[], anio: number, d: Pagador1946): Resultado1946 {
  const version = versionDe(anio + 1), obs: Observacion[] = [];
  const err = (codigo: string, mensaje: string) => obs.push({ nivel: 'ERROR', codigo, mensaje });
  const pend = (codigo: string, mensaje: string) => obs.push({ nivel: 'PENDIENTE', codigo, mensaje });
  const ficha = new Map(beneficiarios.map(b => [b.id, b])), usados = new Set<string>();
  const filas = pagos.map((p, i): Fila1946 => {
    const q = `Pago ${i + 1}`, b = ficha.get(p.beneficiario || '') || { id: '' }, falta: string[] = [];
    if (!b.id) falta.push('beneficiario'); else usados.add(b.id);
    if (!p.operacion) falta.push('operación'); if (!p.renta) falta.push('tipo de renta'); if (!p.bruta) falta.push('renta bruta');
    if (!p.fecha) falta.push('fecha'); if (!p.moneda) falta.push('moneda');
    if (esAfecta(p.renta)) { if (p.tasa === undefined) falta.push('tasa'); if (p.impuesto === undefined) falta.push('impuesto'); if (!p.codigoF50) falta.push('código del F50'); if (!p.folioF50) falta.push('folio del F50'); }
    if (p.moneda && p.moneda !== 'CLP' && !p.tipoCambio) falta.push('tipo de cambio');
    if (falta.length) pend('PAGO', `${q}: falta ${falta.join(', ')}.`);
    if ([p.bruta, p.impuesto, p.creditoIdpc, p.otrosCreditos].some(x => x !== undefined && montoMalo(x))) err('MONTO', `${q}: los montos deben ser enteros y no negativos.`);
    if (p.tasa !== undefined && !(p.tasa >= 0 && p.tasa <= 100)) err('H2493', `${q}: la tasa debe estar entre 0 y 100 (H2493).`);
    if (p.tipoCambio !== undefined && !(p.tipoCambio > 0 && p.tipoCambio < 10000)) err('CAMBIO', `${q}: el tipo de cambio debe ser mayor que 0 y menor que 10.000.`);
    if (p.fecha && !p.fecha.startsWith(`${anio}-`)) err('H2754', `${q}: la fecha no es del año ${anio} (H2754).`);
    if (p.moneda && !MONEDAS_1946[p.moneda]) err('H2498', `${q}: la moneda ${p.moneda} no está en la tabla del SII (H2498).`);
    if (sinImpuesto(p.renta) && (p.tasa || p.impuesto || p.codigoF50 || p.folioF50)) err('H2741', `${q}: una renta no afecta no lleva tasa, impuesto ni datos del F50 (H2741).`);
    if (p.operacion && p.codigoF50 && esAfecta(p.renta) && !CODIGOS_F50[p.operacion]?.includes(p.codigoF50)) err('F50', `${q}: el código ${p.codigoF50} del F50 no corresponde a ${OPERACIONES_1946[p.operacion].toLowerCase()}.`);
    if ((p.impuesto || 0) >= (p.bruta || 0) && p.bruta) err('H2490', `${q}: el impuesto no puede ser igual o mayor que la renta bruta.`);
    const creditos = (p.creditoIdpc || 0) + (p.otrosCreditos || 0);
    if (esAfecta(p.renta) && p.operacion !== 10 && p.bruta && p.tasa !== undefined && p.impuesto !== undefined && Math.abs(Math.round((p.bruta * p.tasa) / 100) - creditos - p.impuesto) > 1) obs.push({ nivel: 'AVISO', codigo: 'IMPUESTO', mensaje: `${q}: el impuesto no es igual a la renta bruta por la tasa, menos los créditos. Compáralo con el F50.` });
    return { p, b, liquida: (p.bruta || 0) - (p.impuesto || 0) };
  });
  beneficiarios.filter(b => usados.has(b.id)).forEach(b => {
    const q = b.razon || 'Beneficiario sin nombre', falta: string[] = [];
    if (!b.tipo) falta.push('tipo jurídico'); if (!b.pais) falta.push('país de residencia'); if (corto(b.razon)) falta.push('razón social o apellidos'); if (b.tipo === 1 && corto(b.nombre)) falta.push('nombre');
    if (!b.tipoDomicilio) falta.push('tipo de domicilio'); if (corto(b.domicilio)) falta.push('domicilio'); if (corto(b.ciudad)) falta.push('ciudad'); if (!b.paisDomicilio) falta.push('país del domicilio'); if (!b.relacion) falta.push('relación con la empresa');
    if (falta.length) pend('BENEFICIARIO', `${q}: falta ${falta.join(', ')}.`);
    if ([b.pais, b.paisDomicilio, b.agente?.pais].some(x => x && !PAISES_1946[x])) err('H2506', `${q}: hay un país que no está en la tabla del SII (H2506).`);
    if (b.pais === 'CL') err('RESIDENCIA', `${q}: figura como residente en Chile. Esta declaración es solo para no residentes.`);
    if (b.rut && !rutValido(b.rut)) err('RUT', `${q}: el RUT chileno no es válido.`);
    if (b.nacimiento && Number(b.nacimiento.slice(0, 4)) > anio) err('H2761', `${q}: revisa la fecha de nacimiento (H2761).`);
    if (!b.nit) obs.push({ nivel: 'AVISO', codigo: 'NIT', mensaje: `${q}: no tiene número de identificación tributaria de su país.` });
    const a = b.agente;
    if (a) {
      if (!a.tipo || !a.pais || corto(a.razon) || (a.tipo === 1 && corto(a.nombre))) pend('H2511', `${q}: completa tipo, país y nombre del intermediario.`);
      else if (a.pais === b.pais && (a.razon || '').trim().toUpperCase() === (b.razon || '').trim().toUpperCase()) err('H2765', `${q}: el intermediario no puede ser el mismo beneficiario (H2765).`);
    }
  });
  const natural = cuerpoRut(d.rut) > 0 && cuerpoRut(d.rut) < 50000000;
  if (filas.length) {
    if (corto(d.direccion) || corto(d.comuna)) pend('H2757', 'Completa la dirección y la comuna en la ficha de la empresa (H2757).');
    if (natural && (corto(d.apellidos) || corto(d.nombre))) pend('H2500', 'La empresa es una persona natural: indica sus apellidos y su nombre por separado (H2500).');
  }
  const suma = (f: (x: Fila1946) => number) => filas.reduce((a, x) => a + f(x), 0);
  return {
    at: anio + 1, filas, pagador: { tipo: natural ? 1 : 2, razon: natural ? d.apellidos || '' : d.razonSocial, nombre: natural ? d.nombre || '' : '', rut: normalizarRut(d.rut), domicilio: d.direccion || '', ciudad: d.comuna || '' },
    totales: { bruta: suma(x => x.p.bruta || 0), impuesto: suma(x => x.p.impuesto || 0), creditos: suma(x => (x.p.creditoIdpc || 0) + (x.p.otrosCreditos || 0)), liquida: suma(x => x.liquida) }, observaciones: obs, lista: filas.length > 0 && version.instruccionesRevisadas && estaLista(obs),
  };
}
/** Los 39 valores de una línea en el orden del formato. Las fechas van DDMMAAAA y los vacíos como ''. */
export const valores1946 = (f: Fila1946, r: Resultado1946): (string | number)[] => {
  const { p, b } = f, g = r.pagador, a = b.agente, fe = (x?: string) => (x ? x.split('-').reverse().join('') : ''), ru = (x?: string) => (x && normalizarRut(x) ? normalizarRut(x).split('-') : ['', '']), dec = (x?: number) => (x === undefined ? '' : x.toFixed(2));
  return [p.operacion || '', p.renta || '', p.bruta || '', dec(p.tasa), p.impuesto ?? '', f.liquida, p.creditoIdpc || '', p.otrosCreditos || '', p.codigoF50 || '', p.folioF50 || '', fe(p.fecha), p.moneda || '', p.moneda === 'CLP' ? '' : dec(p.tipoCambio),
    g.tipo, g.razon, g.nombre, ...ru(g.rut), g.domicilio, g.ciudad, b.relacion || '', b.grupo || '',
    b.tipo || '', b.pais || '', b.razon || '', b.tipo === 1 ? b.nombre || '' : '', b.nit || '', ...ru(b.rut), b.tipo === 1 ? fe(b.nacimiento) : '', b.tipoDomicilio || '', b.domicilio || '', b.ciudad || '', b.paisDomicilio || '',
    a?.tipo || '', a?.pais || '', a?.razon || '', a?.tipo === 1 ? a.nombre || '' : '', a?.nit || ''];
};
