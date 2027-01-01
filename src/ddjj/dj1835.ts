/**
 * DJ 1835, bienes raíces arrendados, según instrucciones AT 2027.
 * La presenta quien ARRIENDA para su actividad (tipo A) o el corredor o mandatario (tipo C); no el dueño.
 * Varios arrendadores: una línea por cada uno, todas con el monto completo.
 * Arrendatario: X en cada mes arrendado. Corredor: A en los meses que administró y S en el mes que firmó.
 */
import type { Observacion } from './tipos';
import { Factores, MESES, cuerpoRut, estaLista, montoMalo, normalizarRut, revisarFactores, rutValido } from './comun';
import { COMUNAS } from './comunas';
import { versionDe } from './versiones';

export const RUT_EXTRANJERO = '44444446-0';
export const DESTINOS = ['Habitacional', 'Comercial', 'Estacionamiento', 'Bodega', 'Habitacional y comercial', 'Otro destino'];
export interface Propiedad {
  etiqueta: string;                       // cómo la reconoce el contador (dirección)
  manzana?: number; predio?: number; comuna?: number;
  arrendadores: { rut: string; nombre?: string }[];
  arrendatario?: string;                  // solo corredor
  /** Arriendo de cada mes en pesos, sin IVA ni actualizar. null = no estuvo arrendada ese mes */
  montos: (number | null)[];
  administra?: boolean;                   // solo corredor
  mesFirma?: number;                      // solo corredor, 1..12
  amoblado?: 1 | 2; destino?: 1 | 2 | 3 | 4 | 5 | 6; naturaleza?: 1 | 2; dfl2?: boolean;
}
export interface Opciones1835 { tipoDeclarante?: 'A' | 'C'; factoresConfirmados?: boolean; rutDeclarante?: string }
export interface Fila1835 {
  numero: number; etiqueta: string; manzana: number; predio: number; comuna: number; comunaNombre: string;
  arrendador: string; arrendadorNombre: string; arrendatario: string;
  monto: number; montoSinActualizar: number; letras: string[];
  amoblado: number; destino: number; naturaleza: number; dfl2: boolean;
}
export interface Resultado1835 { at: number; tipoDeclarante: 'A' | 'C' | ''; filas: Fila1835[]; total: number; observaciones: Observacion[]; lista: boolean }

export function calcular1835(propiedades: Propiedad[], anio: number, factores: Factores, opciones: Opciones1835 = {}): Resultado1835 {
  const version = versionDe(anio + 1), tipo = opciones.tipoDeclarante;
  const obs: Observacion[] = [], filas: Fila1835[] = [], usados: number[] = [], vistos = new Set<string>();
  propiedades.forEach(p => {
    const q = p.etiqueta || 'Propiedad sin dirección';
    const err = (codigo: string, m: string, rut?: string) => obs.push({ nivel: 'ERROR', codigo, rut, mensaje: `${q}: ${m}` });
    const pend = (codigo: string, m: string) => obs.push({ nivel: 'PENDIENTE', codigo, mensaje: `${q}: ${m}` });
    if (p.montos.length !== 12 || p.montos.some(m => m !== null && montoMalo(m))) { err('MONTO', 'hay un monto mensual negativo o con decimales.'); return; }
    const letras: string[] = p.montos.map(m => (m === null ? '' : tipo === 'C' ? (p.administra ? 'A' : '') : 'X'));
    if (tipo === 'C' && p.mesFirma) letras[p.mesFirma - 1] = 'S';
    if (p.montos.every(m => m === null) && !letras.some(Boolean)) return; // no estuvo arrendada en el año
    let monto = 0, sin = 0;
    p.montos.forEach((m, i) => { if (m) { usados.push(i + 1); monto += m * (Number(factores[i]) || 0); sin += m; } });
    monto = Math.round(monto);
    if (!p.manzana || !p.predio) pend('ROL', 'falta el rol de avalúo.');
    else if (!Number.isInteger(p.manzana) || !Number.isInteger(p.predio) || p.manzana > 99999 || p.predio > 999 || p.manzana < 0 || p.predio < 0) err('H539', 'el rol no cabe en el formato del SII: manzana hasta 99999 y predio hasta 999 (H539).');
    const comuna = COMUNAS.find(c => c[0] === p.comuna);
    if (!comuna) pend('H540', 'falta la comuna (H540).');
    if (!p.amoblado) pend('H596', 'falta indicar si está amoblada (H596).');
    if (!p.destino) pend('H541', 'falta el destino del arriendo (H541).');
    if (!p.naturaleza) pend('H1895', 'falta indicar si es agrícola o no agrícola (H1895).');
    if (sin <= 10000) err('H537', 'el arriendo del año debe ser mayor que $10.000 (H537).');
    if (tipo && !letras.some(Boolean)) pend('LETRAS', 'falta indicar si la administraste o en qué mes firmaste el contrato.');
    if (tipo === 'C' && p.administra && p.mesFirma && p.montos[p.mesFirma - 1] !== null) obs.push({ nivel: 'AVISO', codigo: 'A_Y_S', mensaje: `${q}: en ${MESES[p.mesFirma - 1]} firmaste y también administraste; ese mes se informa con S.` });
    let arrendatario = '';
    if (tipo === 'C') {
      arrendatario = normalizarRut(p.arrendatario || '');
      if (!arrendatario) pend('ARRENDATARIO', 'falta el RUT del arrendatario.');
      else if (arrendatario !== RUT_EXTRANJERO && !rutValido(arrendatario)) err('RUT', 'el RUT del arrendatario no es válido.');
    }
    if (!p.arrendadores.length) pend('H604', 'falta el RUT del arrendador (H604).');
    p.arrendadores.forEach(a => {
      const rut = normalizarRut(a.rut);
      if (!rut) pend('H604', `falta el RUT del arrendador ${a.nombre || ''} (H604).`.replace('  ', ' '));
      else if (!rutValido(rut)) err('RUT', `el RUT del arrendador ${a.rut} no es válido.`, a.rut);
      if (rut && opciones.rutDeclarante && cuerpoRut(rut) === cuerpoRut(opciones.rutDeclarante)) err('H536', 'el arrendador no puede ser la misma empresa que declara (H536).', rut);
      const k = [p.manzana, p.predio, p.comuna, rut, arrendatario].join('|');
      if (rut && p.manzana && vistos.has(k)) obs.push({ nivel: 'AVISO', codigo: 'REPETIDA', rut, mensaje: `${q}: el mismo rol y arrendador está más de una vez.` });
      vistos.add(k);
      filas.push({
        numero: filas.length + 1, etiqueta: q, manzana: p.manzana || 0, predio: p.predio || 0, comuna: p.comuna || 0, comunaNombre: comuna?.[1] || '', arrendador: rut, arrendadorNombre: a.nombre || '', arrendatario,
        monto, montoSinActualizar: sin, letras, amoblado: p.amoblado || 0, destino: p.destino || 0, naturaleza: p.naturaleza || 0, dfl2: !!p.dfl2,
      });
    });
  });
  const hay = filas.length > 0 || obs.length > 0;
  if (hay && !tipo) obs.unshift({ nivel: 'PENDIENTE', codigo: 'H621', mensaje: 'Indica si la empresa declara como arrendataria o como corredora (H621).' });
  if (hay && !opciones.factoresConfirmados) obs.push({ nivel: 'PENDIENTE', codigo: 'FACTORES', mensaje: 'Los factores de actualización todavía no son los oficiales del SII.' });
  obs.unshift(...revisarFactores(factores, usados));
  return { at: anio + 1, tipoDeclarante: tipo || '', filas, total: filas.reduce((s, f) => s + f.monto, 0), observaciones: obs, lista: filas.length > 0 && version.instruccionesRevisadas && estaLista(obs) };
}

/** Valores de la Sección B en el orden del formulario del año. */
export const columnas1835 = (f: Fila1835, at: number): (string | number)[] => {
  const v: Record<string, string | number> = { C0: f.numero, C1: f.manzana ? `${f.manzana}-${f.predio}` : '', C2: f.comunaNombre, C3: f.arrendador, C4: f.arrendatario, C5: f.monto, C20: f.amoblado || '', C21: f.destino || '', C22: f.dfl2 ? 'X' : '', C23: f.naturaleza || '' };
  f.letras.forEach((x, i) => { v[`C${8 + i}`] = x; });
  return versionDe(at).columnas['1835'].map(c => v[c]);
};
