/**
 * DJ 1948, retiros, remesas y dividendos (14 A y 14 D N° 3), según instrucciones AT 2027.
 * Cada retiro se actualiza con el factor de su mes y se imputa en orden de fecha:
 *   C9 (RAP), C12 y C13 (ISFUT/ISIF), RAI, DDAN (solo 14 A), C10, C11, C15 (exentas), C16 (no renta), C32 (devolución formal de capital);
 *   lo que no alcanza queda afecto, con crédito mientras haya saldo en el SAC.
 * Lo afecto con crédito va en C5 y sin crédito en C8. Primero se usa el SAC sin derecho a devolución.
 * Créditos: 14 D N° 3 en C19 y C20 (no sujetos a restitución); 14 A en C21 y C22 (sujetos a restitución).
 * Los retiros del mismo día comparten los saldos en proporción a su monto.
 * No se calculan: créditos hasta 2016, capitalismo popular, IPE, IDPC voluntario y retiros en exceso de años anteriores (quedan pendientes).
 */
import type { Observacion } from './tipos';
import { Factores, estaLista, montoMalo, normalizarRut, revisarFactores, rutValido } from './comun';
import { versionDe } from './versiones';

export interface Retiro { fecha: string; rut: string; nombre?: string; monto: number; origen?: string }
export interface Propietario1948 { rut: string; nombre?: string; /** 1 usufructuario, 2 nudo propietario */ calidad?: 1 | 2; acciones?: number }
/** Saldos disponibles para imputar, ya actualizados al 31 de diciembre. */
export interface Saldos1948 { C9: number; C12: number; C13: number; rai: number; ddan: number; C10: number; C11: number; C15: number; C16: number; C32: number; sacSin: number; sacCon: number; tasaIdpc: number }
export const SALDOS_VACIOS: Saldos1948 = { C9: 0, C12: 0, C13: 0, rai: 0, ddan: 0, C10: 0, C11: 0, C15: 0, C16: 0, C32: 0, sacSin: 0, sacCon: 0, tasaIdpc: 0 };
export interface Opciones1948 { regimen: '14A' | '14D3'; saldos?: Saldos1948; porAcciones?: boolean; sinCreditos2016?: boolean; sinExcesosPrevios?: boolean; factoresConfirmados?: boolean }
export const COL_MONTOS = ['C5', 'C6', 'C7', 'C8', 'C9', 'C10', 'C11', 'C12', 'C13', 'C14', 'C15', 'C16'] as const;
export const COL_CREDITOS = Array.from({ length: 15 }, (_, i) => `C${17 + i}`);
const COLS = [...COL_MONTOS, ...COL_CREDITOS, 'C32'];
export interface Fila1948 { fecha: string; rut: string; nombre: string; calidad?: 1 | 2; acciones: number; monto: number; actualizado: number; v: Record<string, number>; certificado: number; origen: string }
export interface Resultado1948 { at: number; filas: Fila1948[]; totales: Record<string, number>; acciones: number; observaciones: Observacion[]; corresponde: boolean; lista: boolean }

/** Reparte un total en proporción a los pesos; las partes suman exactamente el total. */
const repartir = (total: number, pesos: number[]): number[] => {
  const s = pesos.reduce((a, b) => a + b, 0);
  if (!s) return pesos.map(() => 0);
  const ex = pesos.map(p => (total * p) / s), r = ex.map(Math.floor);
  let falta = total - r.reduce((a, b) => a + b, 0);
  ex.map((x, i) => [x - r[i], i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, i]) => { if (falta > 0) { r[i]++; falta--; } });
  return r;
};

export function calcular1948(retiros: Retiro[], propietarios: Propietario1948[], anio: number, factores: Factores, o: Opciones1948): Resultado1948 {
  const version = versionDe(anio + 1), obs: Observacion[] = [];
  const err = (codigo: string, mensaje: string, rut?: string) => obs.push({ nivel: 'ERROR', codigo, rut, mensaje });
  const pend = (codigo: string, mensaje: string) => obs.push({ nivel: 'PENDIENTE', codigo, mensaje });
  const nombres = new Map<string, string>(), porDiaRut = new Map<string, Fila1948>();
  propietarios.forEach(p => { const r = normalizarRut(p.rut); if (r && p.nombre) nombres.set(r, p.nombre); });
  let sinRut = 0; const origenSinRut: string[] = [];
  retiros.forEach(r => {
    if (montoMalo(r.monto) || !r.monto) { err('MONTO', `${r.origen || r.fecha}: el monto del retiro debe ser un entero mayor que cero.`); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.fecha) || !r.fecha.startsWith(`${anio}-`)) { err('H2789', `${r.origen || 'Retiro'}: la fecha ${r.fecha} no es del año ${anio} (H2789).`); return; }
    const rut = normalizarRut(r.rut);
    if (!rut) { sinRut++; if (r.origen) origenSinRut.push(r.origen); return; }
    const k = `${r.fecha}|${rut}`, f = porDiaRut.get(k);
    if (f) { f.monto += r.monto; if (r.origen && !f.origen.includes(r.origen)) f.origen += `, ${r.origen}`; }
    else porDiaRut.set(k, { fecha: r.fecha, rut, nombre: nombres.get(rut) || r.nombre || '', acciones: 0, monto: r.monto, actualizado: 0, v: Object.fromEntries(COLS.map(c => [c, 0])), certificado: 0, origen: r.origen || '' });
  });
  const filas = [...porDiaRut.values()].sort((a, b) => a.fecha.localeCompare(b.fecha) || Number(a.rut.split('-')[0]) - Number(b.rut.split('-')[0]));
  filas.forEach(f => { f.actualizado = Math.round(f.monto * (Number(factores[Number(f.fecha.slice(5, 7)) - 1]) || 0)); });
  if (sinRut) pend('SIN_RUT', `${sinRut} movimiento(s) sin RUT del socio: ${origenSinRut.slice(0, 12).join(', ')}${origenSinRut.length > 12 ? '…' : ''}. Indica a quién corresponden.`);

  const s = o.saldos;
  if (s) {
    const disp = { ...s, ddan: o.regimen === '14A' ? s.ddan : 0 };
    if (Object.values(disp).some(x => !(Number(x) >= 0))) err('SALDOS', 'Los saldos para imputar no pueden ser negativos.');
    const factor = s.tasaIdpc > 0 && s.tasaIdpc < 100 ? s.tasaIdpc / (100 - s.tasaIdpc) : 0;
    const [cSin, cCon] = o.regimen === '14A' ? ['C21', 'C22'] : ['C19', 'C20'];
    let exceso = 0;
    [...new Set(filas.map(f => f.fecha))].forEach(fecha => {
      const g = filas.filter(f => f.fecha === fecha), pesos = g.map(f => f.actualizado);
      let resto = pesos.reduce((a, b) => a + b, 0), afecto = 0;
      const col: Record<string, number> = {};
      const tomar = (k: keyof Saldos1948, destino?: string) => { const t = Math.min(resto, Math.max(0, disp[k])); disp[k] -= t; resto -= t; if (destino) col[destino] = (col[destino] || 0) + t; else afecto += t; };
      tomar('C9', 'C9'); tomar('C12', 'C12'); tomar('C13', 'C13'); tomar('rai'); tomar('ddan'); tomar('C10', 'C10'); tomar('C11', 'C11'); tomar('C15', 'C15'); tomar('C16', 'C16'); tomar('C32', 'C32');
      afecto += resto; exceso += resto;
      const quiere = Math.round(afecto * factor), sin = Math.min(quiere, disp.sacSin), con = Math.min(quiere - sin, disp.sacCon);
      disp.sacSin -= sin; disp.sacCon -= con;
      const conCredito = !factor || !(sin + con) ? 0 : sin + con >= quiere ? afecto : Math.min(afecto, Math.round((sin + con) / factor));
      col.C5 = conCredito; col.C8 = afecto - conCredito;
      // Reparto del día: cada fila cuadra con su monto y cada columna con su total
      const queda = [...pesos];
      Object.entries(col).filter(([, t]) => t > 0).forEach(([k, t]) => { const r = repartir(t, queda); r.forEach((x, i) => { const y = Math.min(x, queda[i]); g[i].v[k] += y; queda[i] -= y; }); });
      const c5 = g.map(f => f.v.C5);
      repartir(sin, c5).forEach((x, i) => { g[i].v[cSin] += x; });
      repartir(con, c5).forEach((x, i) => { g[i].v[cCon] += x; });
    });
    if (exceso) obs.push({ nivel: 'AVISO', codigo: 'EXCESO', mensaje: `Hay $${exceso.toLocaleString('es-CL')} de retiros que superan los saldos ingresados. Se informan como afectos.` });
    if (filas.length && !factor) pend('TASA', 'Falta la tasa de Primera Categoría para calcular el crédito.');
  }

  // Acciones al 31 de diciembre: una sola vez por accionista, en su última línea
  if (o.porAcciones) {
    if (!propietarios.length) pend('ACCIONISTAS', 'Falta la lista de accionistas con sus acciones al 31 de diciembre. Se informa aunque no haya dividendos.');
    propietarios.forEach(p => {
      const rut = normalizarRut(p.rut), q = p.nombre || p.rut || 'Accionista sin RUT';
      if (!rut) { pend('ACCIONISTAS', `${q}: falta el RUT.`); return; }
      if (p.acciones === undefined) pend('ACCIONES', `${q}: falta la cantidad de acciones al 31 de diciembre.`);
      else if (montoMalo(p.acciones)) err('ACCIONES', `${q}: la cantidad de acciones debe ser un entero.`, rut);
      let f = filas.filter(x => x.rut === rut).pop();
      if (f && (f.acciones || (f.calidad && p.calidad !== f.calidad))) f = undefined; // mismo RUT con otra calidad: línea aparte
      if (!f) { f = { fecha: '', rut, nombre: p.nombre || '', acciones: 0, monto: 0, actualizado: 0, v: Object.fromEntries(COLS.map(c => [c, 0])), certificado: 0, origen: '' }; filas.push(f); }
      f.acciones = p.acciones || 0; f.calidad = p.calidad;
      if (p.calidad === 1 && p.acciones) obs.push({ nivel: 'AVISO', codigo: 'USUFRUCTO', rut, mensaje: `${q}: un usufructuario no informa acciones; las informa el nudo propietario.` });
    });
  }
  const cert = new Map<string, number>();
  filas.forEach(f => { if (!cert.has(f.rut)) cert.set(f.rut, cert.size + 1); f.certificado = cert.get(f.rut)!; });
  cert.forEach((_, rut) => { if (!rutValido(rut)) err('H2824', `El RUT ${rut} no es válido (H2824).`, rut); });
  const corresponde = filas.length > 0 || sinRut > 0 || !!o.porAcciones;
  if (o.porAcciones === undefined) pend('TIPO_SOCIEDAD', 'Indica si es una sociedad por acciones (SpA, S.A. o en comandita por acciones).');
  if (corresponde) {
    if (filas.some(f => f.monto) || sinRut) {
      if (!s) pend('SALDOS', 'Faltan los saldos de los registros (RAI, REX, SAC) para imputar los retiros.');
      if (!o.sinCreditos2016) pend('CREDITOS_2016', 'Falta confirmar que no hay créditos ni rentas acumuladas hasta 2016, impuestos del exterior ni IDPC voluntario.');
      if (!o.factoresConfirmados) pend('FACTORES', 'Los factores de actualización todavía no son los oficiales del SII.');
    }
    if (!o.sinExcesosPrevios) pend('EXCESOS', 'Falta confirmar que no hay retiros en exceso pendientes de años anteriores.');
  }
  obs.unshift(...revisarFactores(factores, filas.filter(f => f.monto).map(f => Number(f.fecha.slice(5, 7)))));
  const totales = Object.fromEntries(COLS.map(c => [c, filas.reduce((a, f) => a + f.v[c], 0)]));
  return { at: anio + 1, filas, totales, acciones: filas.reduce((a, f) => a + f.acciones, 0), observaciones: obs, corresponde, lista: filas.length > 0 && version.instruccionesRevisadas && estaLista(obs) };
}
/** Valores de la Sección B en el orden del formulario del año. */
export const columnas1948 = (f: Fila1948, at: number): (string | number)[] => {
  const v: Record<string, string | number> = { C1: f.fecha.split('-').reverse().join('/'), C2: f.rut, C3: f.calidad || '', C4: f.acciones, C33: f.certificado, ...f.v };
  return versionDe(at).columnas['1948'].map(c => v[c]);
};
