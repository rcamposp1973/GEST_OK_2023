import type { Observacion } from './tipos';
export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export type Factores = (number | null)[];

/** RUT como número-DV, sin puntos ni ceros a la izquierda; '' si no tiene forma de RUT. */
export const normalizarRut = (x: string): string => {
  const l = String(x || '').replace(/[^0-9kK]/g, '').toUpperCase().replace(/^0+/, '');
  return /^\d{1,8}[0-9K]$/.test(l) ? `${l.slice(0, -1)}-${l.slice(-1)}` : '';
};
export const rutValido = (x: string): boolean => {
  const [n, dv] = normalizarRut(x).split('-');
  if (!n) return false;
  let s = 0, m = 2;
  for (let i = n.length - 1; i >= 0; i--) { s += Number(n[i]) * m; m = m === 7 ? 2 : m + 1; }
  const r = 11 - (s % 11);
  return dv === (r === 11 ? '0' : r === 10 ? 'K' : String(r));
};
export const porRut = (a: { rut: string }, b: { rut: string }) => Number(a.rut.split('-')[0]) - Number(b.rut.split('-')[0]);

/** Un mes con movimiento y sin factor es un error: la declaración no se calcula con un factor supuesto. */
export const revisarFactores = (factores: Factores, mesesConMovimiento: Iterable<number>): Observacion[] =>
  [...new Set(mesesConMovimiento)].sort((a, b) => a - b).filter(m => !(Number(factores[m - 1]) > 0))
    .map(m => ({ nivel: 'ERROR' as const, codigo: 'FACTOR_FALTA', mes: m, mensaje: `Falta el factor de actualización de ${MESES[m - 1]}.` }));
/** Cuerpo numérico del RUT. */
export const cuerpoRut = (rut: string) => Number(normalizarRut(rut).split('-')[0]) || 0;
export const montoMalo = (n: unknown) => typeof n !== 'number' || !Number.isInteger(n) || n < 0;
export const estaLista = (obs: Observacion[]) => !obs.some(o => o.nivel !== 'AVISO');
/** Reparte un total en proporción a los pesos; las partes suman exactamente el total. */
export const repartir = (total: number, pesos: number[]): number[] => {
  const s = pesos.reduce((a, b) => a + b, 0);
  if (!s) return pesos.map(() => 0);
  const ex = pesos.map(p => (total * p) / s), r = ex.map(Math.floor);
  let falta = total - r.reduce((a, b) => a + b, 0);
  ex.map((x, i) => [x - r[i], i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, i]) => { if (falta > 0) { r[i]++; falta--; } });
  return r;
};
