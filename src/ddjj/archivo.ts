/**
 * Archivo para el SII (software comercial), según Formato_de_Registro_DDJJ_AT2027 v1.0: ASCII, posicional, largo fijo.
 * Cada campo es [clave, tipo, largo]; las posiciones salen de sumar los largos.
 * N = número, ceros a la izquierda. C = texto, mayúsculas sin acentos, blancos a la derecha.
 *
 * POR CONFIRMAR con el SII (los documentos no lo precisan) antes de habilitar el archivo:
 *  - "Total de registros a transmitir" se cuenta con todos los registros, incluido el tipo 0.
 *  - Los registros se separan con CR+LF.
 *  - Checksum del declarante en cero.
 *  - En una rectificatoria de la 1887 y la 1879, el código del folio anterior es M (Instrucciones Generales). En la 1835 el formato dice I.
 *  - Folio de un RUT menor a 10.000.000: no se genera.
 */
import type { Declarante } from './tipos';
import type { Resultado1887 } from './dj1887';
import type { Resultado1879 } from './dj1879';
import type { Resultado1835 } from './dj1835';
import { COL_1909, type Resultado1909 } from './dj1909';
import type { Resultado1847 } from './dj1847';
import { valores1946, type Resultado1946 } from './dj1946';
import type { Resultado1926 } from './dj1926';
import { COL_1943, TOTAL_1943, type Resultado1943 } from './dj1943';
import { COL_1947, type Resultado1947 } from './dj1947';
import type { Resultado1948 } from './dj1948';
import { normalizarRut, rutValido } from './comun';
import type { TipoDj } from './versiones';

export type Campo = [clave: string, tipo: 'N' | 'C' | 'S', largo: number];
export interface Certificacion { codigoEmpresa: string; numeroCliente: number; numeroVersion: number }
export interface OpcionesArchivo { certificacion: Certificacion; /** 1 = original; 2 en adelante = rectificatoria */ correlativo: number }

const MES12 = Array.from({ length: 12 }, (_, i) => i);
const rut = (k: string): Campo[] => [[k, 'N', 8], [`${k}Dv`, 'C', 1]];
const folioAnterior: Campo[] = [['tipoDj', 'C', 1], ...rut('rutAnterior'), ['presAnterior', 'C', 1], ['folioAnterior', 'N', 7], ['b', 'C', 6]];
const control = (registros: number, largo: number): Campo[] => {
  const c: Campo[] = [['tipo', 'N', 1], ['at', 'N', 4], ['form', 'N', 4], ...rut('rut'), ['registros', 'N', registros], ['empresa', 'C', 2], ['cliente', 'N', 4], ['cero', 'N', 10], ['cero', 'N', 10],
    ['pres', 'C', 1], ['tipoDj', 'C', 1], ['folio', 'N', 7], ['cero', 'N', 2], ['cero', 'N', 2], ['cero', 'N', 4], ['cero', 'N', 2], ['cero', 'N', 2], ['cero', 'N', 4], ['version', 'N', 2], ['cero', 'N', 8]];
  return [...c, ['b', 'C', largo - c.reduce((s, x) => s + x[2], 0)]];
};
const fax: Campo[] = [['pais', 'N', 2], ['cero', 'N', 2], ['cero', 'N', 7]];
const fono: Campo[] = [['pais', 'N', 2], ['area', 'N', 2], ['telefono', 'N', 7]];
const caja: Campo[] = [['cero', 'N', 5], ['cero', 'N', 3], ['cero', 'N', 5]];
const cuerpo: Campo[] = [['tipo', 'N', 1], ['form', 'N', 4], ['pres', 'C', 1], ['folio', 'N', 7], ['tipoDj', 'C', 1], ...rut('rut'), ...rut('C2')];
const resumen: Campo[] = [['tipo', 'N', 1], ['orden', 'N', 1], ['form', 'N', 4], ['pres', 'C', 1], ['folio', 'N', 7], ...rut('rut')];
const pie: Campo[] = [['cero', 'N', 2], ['b', 'C', 3], ['cero', 'N', 4], ...rut('rep')];

/** DJ 1946: tipo y largo de sus 39 campos, en el orden de valores1946. */
const CAMPOS_1946: Campo[] = ([['N', 2], ['N', 2], ['N', 15], ['N', 5], ['N', 15], ['N', 15], ['N', 15], ['N', 15], ['N', 3], ['N', 15], ['N', 8], ['C', 3], ['N', 6], ['N', 1], ['C', 150], ['C', 40], ['N', 8], ['C', 1], ['C', 180], ['C', 30], ['N', 2], ['C', 60],
  ['N', 1], ['C', 2], ['C', 150], ['C', 40], ['C', 15], ['N', 8], ['C', 1], ['N', 8], ['N', 1], ['C', 180], ['C', 30], ['C', 2], ['N', 1], ['C', 2], ['C', 150], ['C', 40], ['C', 15]] as ['N' | 'C', number][]).map(([t, l], i): Campo => [`V${i}`, t, l]);
// Claves con R adelante: un objeto de JavaScript reordena las claves que son números enteros.
export const REGISTROS: Record<TipoDj, { largo: number; tipos: Record<string, Campo[]> }> = {
  '1879': { largo: 204, tipos: {
    'R0': control(10, 204),
    'R1.1': [['tipo', 'N', 1], ['orden', 'N', 1], ['at00', 'N', 6], ['form', 'N', 4], ['pres', 'C', 1], ['folio', 'N', 7], ...folioAnterior, ...rut('rut'), ['razon', 'C', 30], ['direccion', 'C', 35], ['comuna', 'C', 15], ['correo', 'C', 30], ...fax, ...fono, ['empresa', 'C', 2], ['cliente', 'N', 4], ...caja],
    'R2': [...cuerpo, ['C3', 'N', 12], ['C4', 'N', 12], ['C5', 'N', 12], ...MES12.map((i): Campo => [`C${12 + i}`, 'C', 1]), ['C25', 'N', 15], ['C11', 'N', 7], ['b', 'C', 102]],
    'R3.1': [...resumen, ['C7', 'N', 15], ['C8', 'N', 15], ['C9', 'N', 15], ['C27', 'N', 18], ['C10', 'N', 10], ['C28', 'N', 18], ...pie, ['b', 'C', 72]],
  } },
  '1835': { largo: 111, tipos: {
    'R0': control(7, 111),
    'R1.1': [['tipo', 'N', 1], ['orden', 'N', 1], ['at', 'N', 4], ['form', 'N', 4], ['pres', 'C', 1], ['folio', 'N', 7], ...folioAnterior.slice(0, -1), ['b', 'C', 1], ...rut('rut'), ['razon', 'C', 30], ['direccion', 'C', 35]],
    'R1.2': [['tipo', 'N', 1], ['orden', 'N', 1], ['comuna', 'C', 15], ['correo', 'C', 30], ...fax, ...fono, ['empresa', 'C', 2], ['cliente', 'N', 4], ...caja, ['b', 'C', 23]],
    'R2': [...cuerpo.slice(0, -2), ['tipoDeclarante', 'C', 1], ['manzana', 'N', 5], ['predio', 'N', 3], ['comunaCod', 'N', 3], ['comunaNom', 'C', 15], ...rut('C3'), ...rut('C4'), ['C5', 'N', 15], ...MES12.map((i): Campo => [`C${8 + i}`, 'C', 1]), ['C20', 'N', 1], ['C21', 'N', 1], ['C22', 'C', 1], ['C23', 'N', 1], ['b', 'C', 12]],
    'R3': [['tipo', 'N', 1], ['form', 'N', 4], ['pres', 'C', 1], ['folio', 'N', 7], ...rut('rut'), ['C6', 'N', 7], ['C7', 'N', 18], ...pie, ['b', 'C', 46]],
  } },
  '1909': { largo: 204, tipos: {
    'R0': [...control(10, 204).slice(0, -1), ['at00', 'N', 6], ['b', 'C', 109]],
    'R1.1': [['tipo', 'N', 1], ['orden', 'N', 1], ['at00', 'N', 6], ['form', 'N', 4], ['pres', 'C', 1], ['folio', 'N', 7], ...folioAnterior.slice(0, -1), ['b', 'C', 1], ...Array.from({ length: 5 }, (): Campo => ['cero', 'N', 1]), ...rut('rut'), ['razon', 'C', 30], ['direccion', 'C', 35], ['comuna', 'C', 15], ['correo', 'C', 30], ...fax, ...fono, ['empresa', 'C', 2], ['cliente', 'N', 4], ...caja],
    'R2': [...cuerpo.slice(0, -2), ...rut('C16'), ...rut('C2'), ['C3', 'C', 2], ...COL_1909.map((c): Campo => [c, 'N', 15]), ['C17', 'N', 15], ['C9', 'N', 7], ['b', 'C', 64]],
    'R3.1': [...resumen, ['C15', 'N', 10], ...['C10', 'C11', 'C12', 'C13', 'C14', 'C18'].map((c): Campo => [c, 'N', 18]), ...pie, ['b', 'C', 45]],
  } },
  '1943': { largo: 211, tipos: {
    'R0': control(10, 211),
    'R1.1': [['tipo', 'N', 1], ['orden', 'N', 1], ['at00', 'N', 6], ['form', 'N', 4], ['pres', 'C', 1], ['folio', 'N', 7], ...folioAnterior, ...rut('rut'), ['razon', 'C', 30], ['direccion', 'C', 35], ['comuna', 'C', 15], ['correo', 'C', 30], ...fax, ...fono, ['empresa', 'C', 2], ['cliente', 'N', 4], ...caja, ['b', 'C', 7]],
    'R2': [...cuerpo.slice(0, -2), ...rut('C13'), ...COL_1943.map((c): Campo => [c, 'N', 18]), ['C22', 'N', 7], ['b', 'C', 28]],
    'R3.1': [...resumen, ...COL_1943.map((c): Campo => [TOTAL_1943[c], 'N', 20]), ['C30', 'N', 10], ...pie],
  } },
  '1847': { largo: 382, tipos: {
    'R0': [...control(7, 382).slice(0, -1), ['at00', 'N', 6], ['b', 'C', 290]],
    'R1.1': [['tipo', 'N', 1], ['orden', 'N', 1], ['at00', 'N', 6], ['form', 'N', 4], ['pres', 'C', 1], ['folio', 'N', 7], ...folioAnterior, ...rut('rut'), ['razon', 'C', 30], ['direccion', 'C', 35], ['comuna', 'C', 15], ['correo', 'C', 30], ...fax, ...fono, ['b', 'C', 1], ['empresa', 'C', 2], ['cliente', 'N', 4], ...caja, ['b', 'C', 177]],
    'R2': [...cuerpo.slice(0, -2), ['linea', 'N', 8], ['seccion', 'N', 1], ['C21', 'N', 6], ['C22', 'C', 15], ['C23', 'N', 4], ['C24', 'N', 10], ['C25', 'N', 10], ['C31', 'N', 1], ['C1', 'C', 15], ['cta', 'C', 10], ['C3', 'C', 100], ...Array.from({ length: 8 }, (_, i): Campo => [`C${4 + i}`, 'N', 20]), ['C28', 'N', 4], ['C29', 'S', 15]],
    'R3.1': [...resumen, ['casos', 'N', 7], ...Array.from({ length: 8 }, (_, i): Campo => [`C${12 + i}`, 'N', 25]), ['C20', 'S', 26], ['totalVt', 'S', 18], ...pie, ['b', 'C', 90]],
  } },
  '1926': { largo: 269, tipos: {
    'R0': [...control(10, 269).slice(0, -1), ['at00', 'N', 6], ['b', 'C', 174]],
    'R1.1': [['tipo', 'N', 1], ['orden', 'N', 1], ['at00', 'N', 6], ['form', 'N', 4], ['pres', 'C', 1], ['folio', 'N', 7], ...folioAnterior, ...rut('rut'), ['razon', 'C', 30], ['direccion', 'C', 35], ['comuna', 'C', 15], ['correo', 'C', 30], ...fax, ...fono, ['empresa', 'C', 2], ['cliente', 'N', 4], ...caja, ['b', 'C', 65]],
    'R2': [...cuerpo.slice(0, -2), ['seccion', 'N', 1], ['C23', 'N', 10], ['C24', 'N', 10], ['partida', 'N', 4], ['C3', 'C', 15], ['C4', 'C', 50], ['C5', 'S', 15], ['C6', 'N', 1], ['C8', 'C', 15], ['C9', 'C', 15], ['C10', 'C', 50], ...['C11', 'C12', 'C13', 'C14'].map((c): Campo => [c, 'N', 15])],
    'R3.1': [...resumen, ['C27', 'S', 18], ['C16', 'N', 18], ['C17', 'N', 18], ['C25', 'N', 18], ['C28', 'S', 18], ...['C19', 'C20', 'C21', 'C22'].map((c): Campo => [c, 'N', 18]), ['C15', 'N', 10], ...pie, ['b', 'C', 56]],
  } },
  '1946': { largo: 1260, tipos: {
    'R0': control(10, 1260),
    'R1.1': [['tipo', 'N', 1], ['orden', 'N', 1], ['at00', 'N', 6], ['form', 'N', 4], ['pres', 'C', 1], ['folio', 'N', 7], ...folioAnterior, ...rut('rut'), ['razon', 'C', 30], ['direccion', 'C', 35], ['comuna', 'C', 15], ['correo', 'C', 30], ...fax, ...fono, ['empresa', 'C', 2], ['cliente', 'N', 4], ...caja, ['b', 'C', 1056]],
    'R2': [...cuerpo.slice(0, -2), ...CAMPOS_1946],
    'R3.1': [...resumen, ...['C46', 'C47', 'C48', 'C49'].map((c): Campo => [c, 'N', 20]), ['C50', 'N', 10], ...pie, ['b', 'C', 1129]],
  } },
  '1947': { largo: 271, tipos: {
    'R0': control(10, 271),
    'R1.1': [['tipo', 'N', 1], ['orden', 'N', 1], ['at00', 'N', 6], ['form', 'N', 4], ['pres', 'C', 1], ['folio', 'N', 7], ...folioAnterior, ...rut('rut'), ['razon', 'C', 30], ['direccion', 'C', 35], ['comuna', 'C', 15], ['correo', 'C', 30], ...fax, ...fono, ['empresa', 'C', 2], ['cliente', 'N', 4], ...caja, ['b', 'C', 67]],
    'R2': [...cuerpo, ...COL_1947.map((c): Campo => [c, 'N', 18]), ['C15', 'N', 7], ['b', 'C', 34]],
    'R3.1': [...resumen, ['C16', 'N', 10], ...COL_1947.map((c): Campo => [`C${Number(c.slice(1)) + 14}`, 'N', 20]), ...pie],
  } },
  '1948': { largo: 658, tipos: {
    'R0': control(10, 658),
    'R1.1': [['tipo', 'N', 1], ['orden', 'N', 1], ['at00', 'N', 6], ['form', 'N', 4], ['pres', 'C', 1], ['folio', 'N', 7], ...folioAnterior, ...rut('rut'), ['razon', 'C', 30], ['direccion', 'C', 35], ['comuna', 'C', 15], ['correo', 'C', 30], ...fax, ...fono, ['empresa', 'C', 2], ['cliente', 'N', 4], ...caja, ['b', 'C', 454]],
    'R2': [...cuerpo.slice(0, -2), ['seccion', 'N', 1], ['C1', 'N', 8], ...rut('C2'), ['C3', 'N', 1], ['C4', 'N', 15], ...Array.from({ length: 28 }, (_, i): Campo => [`C${5 + i}`, 'N', 18]), ['C33', 'N', 7], ...rut('C34'), ['C35', 'N', 18], ['b', 'C', 63]],
    'R3.1': [...resumen, ['C36', 'N', 18], ...Array.from({ length: 29 }, (_, i): Campo => [`C${37 + i}`, 'N', 20]), ['C66', 'N', 10], ...pie, ...rut('prof')],
  } },
  '1887': { largo: 323, tipos: {
    'R0': control(7, 323),
    'R1.1': [['tipo', 'N', 1], ['orden', 'N', 1], ['at', 'N', 4], ['form', 'N', 4], ['pres', 'C', 1], ['folio', 'N', 7], ...folioAnterior, ...rut('rut'), ['razon', 'C', 30], ['b', 'C', 242]],
    'R1.2': [['tipo', 'N', 1], ['orden', 'N', 1], ['direccion', 'C', 35], ['comuna', 'C', 15], ['correo', 'C', 30], ...fax, ['b', 'C', 230]],
    'R1.3': [['tipo', 'N', 1], ['orden', 'N', 1], ...fono, ['b', 'C', 1], ['empresa', 'C', 2], ['cliente', 'N', 4], ...caja, ['b', 'C', 290]],
    'R2': [...cuerpo, ...['C3', 'C4', 'C5', 'C8', 'C33', 'C9'].map((c): Campo => [c, 'N', 12]), ...MES12.map((i): Campo => [`C${19 + i}`, 'C', 1]), ['C31', 'N', 7], ...MES12.map((i): Campo => [`C${37 + i}`, 'N', 12]), ['b', 'C', 56]],
    'R3.1': [...resumen, ...['C6', 'C7', 'C32', 'C10', 'C34', 'C11', 'C36', 'C12'].map((c): Campo => [c, 'N', 15]), ...MES12.map((i): Campo => [`C${49 + i}`, 'N', 15])],
    'R3.2': [['tipo', 'N', 1], ['orden', 'N', 1], ...['C13', 'C14', 'C15', 'C16', 'C35', 'C17'].map((c): Campo => [c, 'N', 15]), ['C18', 'N', 7], ...pie, ['b', 'C', 206]],
  } },
};

const texto = (x: string) => x.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const limpio = (x: string) => texto(x).replace(/[^A-Z0-9 .,\-/]/g, ' ').replace(/\s+/g, ' ').trim();
const correoOk = (x: string) => /^[\x21-\x7e]+@[\x21-\x7e]+\.[a-z]{2,}$/i.test(x) && x.length <= 30;
const fonoDe = (x = '') => { const n = x.replace(/\D/g, '').replace(/^56(?=\d{9}$)/, ''); return n.length === 9 ? n : ''; };

/** Datos de la empresa que el archivo exige y que faltan o no sirven. */
export const faltaDelDeclarante = (d: Declarante): string[] => [
  !rutValido(d.rut) && 'RUT', !limpio(d.razonSocial || '') && 'razón social', !limpio(d.direccion || '') && 'dirección', !limpio(d.comuna || '') && 'comuna',
  !correoOk((d.correo || '').trim()) && 'correo (máximo 30 caracteres)', !fonoDe(d.telefono) && 'teléfono (9 dígitos)', !rutValido(d.rutRepresentante || '') && 'RUT del representante legal',
].filter(Boolean) as string[];

export const folioDe = (empresa: string, rutDeclarante: string, correlativo: number): number => {
  const n = normalizarRut(rutDeclarante).split('-')[0];
  if (!/^\d{2}$/.test(empresa)) throw new Error('Falta el código de casa de software que entrega el SII.');
  if (n.length !== 8) throw new Error('Falta confirmar con el SII el folio para un RUT menor a 10.000.000.');
  if (!Number.isInteger(correlativo) || correlativo < 1 || correlativo > 99) throw new Error('El correlativo del folio debe estar entre 1 y 99.');
  return Number(`${empresa}${n.slice(1, 4)}${String(correlativo).padStart(2, '0')}`);
};

type Valores = Record<string, string | number>;
const grabar = (campos: Campo[], v: Valores): string => campos.map(([k, tipo, largo]) => {
  if (k === 'b') return ' '.repeat(largo);
  if (k === 'cero') return '0'.repeat(largo);
  const x = v[k];
  if (x === undefined) throw new Error(`Archivo DDJJ: falta el campo ${k}.`);
  if (tipo === 'N' && x !== '') { // '' = campo que el formato pide en blanco
    const n = Number(x);
    if (!Number.isInteger(n) || n < 0 || String(n).length > largo) throw new Error(`Archivo DDJJ: el valor ${x} no cabe en el campo ${k}.`);
    return String(n).padStart(largo, '0');
  }
  if (tipo === 'S' && x !== '') { // con signo: el "-" va en la primera posición
    const n = Number(x), m = String(Math.abs(n));
    if (!Number.isInteger(n) || m.length > largo - 1) throw new Error(`Archivo DDJJ: el valor ${x} no cabe en el campo ${k}.`);
    return (n < 0 ? '-' : '0') + m.padStart(largo - 1, '0');
  }
  return String(x).slice(0, largo).padEnd(largo, ' ');
}).join('');
const conRut = (k: string, r: string): Valores => { const [n, dv] = normalizarRut(r).split('-'); return { [k]: Number(n), [`${k}Dv`]: dv }; };

function armar(dj: TipoDj, at: number, d: Declarante, o: OpcionesArchivo, filas: Valores[], totales: Valores): { nombre: string; registros: string[]; contenido: string } {
  const falta = faltaDelDeclarante(d);
  if (falta.length) throw new Error(`Faltan datos de la empresa: ${falta.join(', ')}.`);
  const { largo, tipos } = REGISTROS[dj];
  const original = o.correlativo === 1, c = o.certificacion, fono9 = fonoDe(d.telefono);
  const folio = folioDe(c.codigoEmpresa, d.rut, o.correlativo);
  const claves = Object.keys(tipos);
  const base: Valores = {
    at, at00: at * 100, form: Number(dj), ...conRut('rut', d.rut), registros: filas.length + claves.length - 1, empresa: c.codigoEmpresa, cliente: c.numeroCliente, version: c.numeroVersion,
    pres: 'I', tipoDj: original ? 'O' : 'R', folio,
    ...(original ? { rutAnterior: 0, rutAnteriorDv: '0', presAnterior: ' ', folioAnterior: 0 } : { ...conRut('rutAnterior', d.rut), presAnterior: dj === '1835' ? 'I' : 'M', folioAnterior: folio - 1 }),
    razon: limpio(d.razonSocial), direccion: limpio(d.direccion!), comuna: limpio(d.comuna!), correo: texto(d.correo!.trim()), pais: 56, area: Number(fono9.slice(0, 2)), telefono: Number(fono9.slice(2)),
    ...conRut('rep', d.rutRepresentante!), ...totales,
  };
  const registros = claves.flatMap(k => {
    const [tipo, orden] = k.slice(1).split('.').map(Number);
    return tipo === 2 ? filas.map(f => grabar(tipos[k], { ...base, ...f, tipo })) : [grabar(tipos[k], { ...base, tipo, orden: orden || 0 })];
  });
  const malo = registros.find(r => r.length !== largo || /[^\x20-\x7e]/.test(r));
  if (malo !== undefined) throw new Error('Archivo DDJJ: un registro no cumple el largo o los caracteres del formato.');
  return { nombre: `${normalizarRut(d.rut).split('-')[0]}.${dj.slice(1)}`, registros, contenido: registros.join('\r\n') + '\r\n' };
}

export function archivo1887(r: Resultado1887, d: Declarante, o: OpcionesArchivo) {
  if (!r.lista) throw new Error('La declaración todavía tiene errores o datos pendientes.');
  const a = r.totalActualizado, s = r.totalSinActualizar;
  return armar('1887', r.at, d, o, r.filas.map(f => ({
    ...conRut('C2', f.rut), C3: f.actualizado.rentaNeta, C4: f.actualizado.impuestoUnico, C5: f.actualizado.mayorRetencion, C8: f.actualizado.noGravada, C33: f.actualizado.exenta, C9: f.actualizado.zonaExtrema, C31: f.certificado,
    ...Object.fromEntries(MES12.flatMap(i => [[`C${19 + i}`, f.letras[i] || ' '], [`C${37 + i}`, f.ingresoMensual[i]]])),
  })), {
    C6: s.rentaNeta, C7: s.impuestoUnico, C32: 0, C10: s.noGravada, C34: s.exenta, C11: s.zonaExtrema, C36: r.leyesSociales, C12: r.imponibleActualizada,
    ...Object.fromEntries(MES12.map(i => [`C${49 + i}`, r.ingresoMensualTotal[i]])),
    C13: a.rentaNeta, C14: a.impuestoUnico, C15: a.mayorRetencion, C16: a.noGravada, C35: a.exenta, C17: a.zonaExtrema, C18: r.filas.length,
  });
}
export function archivo1835(r: Resultado1835, d: Declarante, o: OpcionesArchivo) {
  if (!r.lista) throw new Error('La declaración todavía tiene errores o datos pendientes.');
  return armar('1835', r.at, d, o, r.filas.map(f => ({
    tipoDeclarante: r.tipoDeclarante, manzana: f.manzana, predio: f.predio, comunaCod: f.comuna, comunaNom: limpio(f.comunaNombre), ...conRut('C3', f.arrendador), ...(f.arrendatario ? conRut('C4', f.arrendatario) : { C4: '', C4Dv: '' }),
    C5: f.monto, ...Object.fromEntries(MES12.map(i => [`C${8 + i}`, f.letras[i]])), C20: f.amoblado, C21: f.destino, C22: f.dfl2 ? 'X' : '', C23: f.naturaleza,
  })), { C6: r.filas.length, C7: r.total });
}
export function archivo1948(r: Resultado1948, d: Declarante, o: OpcionesArchivo) {
  if (!r.lista) throw new Error('La declaración todavía tiene errores o datos pendientes.');
  if (!rutValido(d.rutElaborador || '')) throw new Error('Falta el RUT del profesional que elaboró los registros.');
  return armar('1948', r.at, d, o, r.filas.map(f => ({
    ...f.v, seccion: 1, C1: f.fecha ? Number(f.fecha.split('-').reverse().join('')) : 0, ...conRut('C2', f.rut), C3: f.calidad || 0, C4: f.acciones, C33: f.certificado, C34: 0, C34Dv: '', C35: 0,
  })), { C36: r.acciones, ...Object.fromEntries(Array.from({ length: 28 }, (_, i) => [`C${37 + i}`, r.totales[`C${5 + i}`]])), C65: 0, C66: r.filas.length, ...conRut('prof', d.rutElaborador!) });
}
export function archivo1847(r: Resultado1847, d: Declarante, o: OpcionesArchivo) {
  if (!r.lista) throw new Error('La declaración todavía tiene errores o datos pendientes.');
  const a = r.antecedentes, s1 = { C21: 0, C22: '', C23: 0, C24: 0, C25: 0, C31: 0 }, s2 = { C1: '', cta: '', C3: '', ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`C${4 + i}`, 0])), C28: 0, C29: 0 };
  return armar('1847', r.at, d, o, [
    { ...s2, linea: 1, seccion: 1, C21: a.actividad!, C22: a.entidad!, C23: a.anioIfrs || 0, C24: a.folioInicio!, C25: a.folioFinal!, C31: a.ajustesRli ? 1 : 2 },
    ...r.filas.map((f, i) => ({ ...s1, linea: i + 2, seccion: 2, C1: limpio(f.codigo), cta: f.clasif, C3: limpio(f.nombre).replace(/[^A-Z0-9 ]/g, ' '), ...Object.fromEntries(f.v.map((x, k) => [`C${4 + k}`, x])), C28: f.concepto, C29: f.vt })),
  ], { casos: r.filas.length, ...Object.fromEntries(r.totales.map((x, k) => [`C${12 + k}`, x])), C20: r.resultado, totalVt: r.totalVt });
}
export function archivo1926(r: Resultado1926, d: Declarante, o: OpcionesArchivo) {
  if (!r.lista) throw new Error('La declaración todavía tiene errores o datos pendientes.');
  const c = { C8: '', C9: '', C10: '', C11: 0, C12: 0, C13: 0, C14: 0 };
  return armar('1926', r.at, d, o, [
    { ...c, seccion: 1, C23: r.folios[0], C24: r.folios[1], partida: 0, C3: '', C4: '', C5: 0, C6: 0 },
    ...r.filas.map(f => ({ ...c, seccion: 2, C23: 0, C24: 0, partida: f.partida, C3: f.cuenta, C4: limpio(f.descripcion), C5: f.monto, C6: f.tipo })),
  ], { C27: r.financiero, C16: r.agregados, C17: r.deducciones, C25: r.ahorro, C28: r.rli, C19: 0, C20: 0, C21: 0, C22: 0, C15: r.filas.length });
}
export function archivo1946(r: Resultado1946, d: Declarante, o: OpcionesArchivo) {
  if (!r.lista) throw new Error('La declaración todavía tiene errores o datos pendientes.');
  const t = r.totales;
  return armar('1946', r.at, d, o, r.filas.map(f => Object.fromEntries(valores1946(f, r).map((x, i): [string, string | number] => [`V${i}`, CAMPOS_1946[i][1] === 'C' ? limpio(String(x)) : i === 3 || i === 12 ? Math.round(Number(x || 0) * 100) : Number(x || 0)]))),
    { C46: t.bruta, C47: t.impuesto, C48: t.creditos, C49: t.liquida, C50: r.filas.length });
}
export function archivo1909(r: Resultado1909, d: Declarante, o: OpcionesArchivo) {
  if (!r.lista) throw new Error('La declaración todavía tiene errores o datos pendientes.');
  return armar('1909', r.at, d, o, r.filas.map(f => ({ ...f.v, C16: 0, C16Dv: '', ...conRut('C2', f.rut), C3: f.tipo, C17: 0, C9: f.certificado })),
    { C15: r.filas.length, C10: r.totales.C4, C11: r.totales.C5, C12: r.totales.C6, C13: r.totales.C7, C14: r.totales.C8, C18: 0 });
}
export function archivo1943(r: Resultado1943, d: Declarante, o: OpcionesArchivo) {
  if (!r.lista) throw new Error('La declaración todavía tiene errores o datos pendientes.');
  return armar('1943', r.at, d, o, r.filas.map(f => ({ ...f.v, ...conRut('C13', f.rut), C22: f.certificado })), { ...Object.fromEntries(COL_1943.map(c => [TOTAL_1943[c], r.totales[c]])), C30: r.filas.length });
}
export function archivo1947(r: Resultado1947, d: Declarante, o: OpcionesArchivo) {
  if (!r.lista) throw new Error('La declaración todavía tiene errores o datos pendientes.');
  return armar('1947', r.at, d, o, r.filas.map(f => ({ ...f.v, ...conRut('C2', f.rut), C15: f.certificado })),
    { C16: r.filas.length, ...Object.fromEntries(COL_1947.map(c => [`C${Number(c.slice(1)) + 14}`, r.totales[c]])) });
}
export function archivo1879(r: Resultado1879, d: Declarante, o: OpcionesArchivo) {
  if (!r.lista) throw new Error('La declaración todavía tiene errores o datos pendientes.');
  const t = r.totalActualizado;
  return armar('1879', r.at, d, o, r.filas.map(f => ({
    ...conRut('C2', f.rut), C3: f.actualizado.honorarios, C4: f.actualizado.directores10, C5: f.actualizado.directores35, C25: f.actualizado.islaPascua, C11: f.certificado,
    ...Object.fromEntries(MES12.map(i => [`C${12 + i}`, f.meses[i] ? 'X' : ' '])),
  })), { C7: t.honorarios, C8: t.directores10, C9: t.directores35, C27: t.islaPascua, C10: r.filas.length, C28: r.honorariosSinActualizar });
}
