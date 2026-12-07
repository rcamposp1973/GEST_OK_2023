// Informe de gastos por centro de costo, ítem de gasto y cuenta (tabla dinámica, meses en columnas).
// Universo: líneas de cuentas de gasto o costo con centro de costo o ítem de gasto, en comprobantes vigentes del año.
// Monto: debe − haber (un abono rebaja el gasto). Vista según lo que se elige mirar:
//   · una CUENTA  → filas por centro de costo, apertura por ítem
//   · un CENTRO   → filas por cuenta, apertura por ítem
//   · un ÍTEM     → filas por cuenta, apertura por centro de costo
import { getNaturaleza } from './ifrsClassification';

export type ModoInforme = 'CUENTA' | 'CC' | 'ITEM';

interface Linea { accountId?: string; accountCode?: string; accountName?: string; debit?: number | string; credit?: number | string; costCenter?: string; expenseItem?: string }
interface Comprobante { date?: string; period?: string; status?: string; origin?: string; lines?: Linea[] }
interface Cuenta { id: string; code: string; name: string; type?: string }
interface Maestro { code: string; name: string }

export interface FilaInforme { clave: string; nombre: string; meses: number[]; total: number }
export interface GrupoInforme extends FilaInforme { aperturas: FilaInforme[] }
export interface ResultadoInforme {
  grupos: GrupoInforme[];
  totalMeses: number[];
  total: number;
  lineas: number;
  etiquetaGrupo: string;
  etiquetaApertura: string;
}

export const SIN_VALOR = '__sin__';

const ORIGEN_CIERRE = 'CIERRE_ANIO';

const vacio = () => Array(12).fill(0) as number[];

export function opcionesInforme(vouchers: Comprobante[], accounts: Cuenta[], centros: Maestro[], items: Maestro[], anio: number) {
  const usadas = { CUENTA: new Map<string, string>(), CC: new Map<string, string>(), ITEM: new Map<string, string>() };
  recorrer(vouchers, accounts, anio, (l, cuenta) => {
    usadas.CUENTA.set(cuenta.code, cuenta.name);
    const cc = (l.costCenter || '').trim(); const it = (l.expenseItem || '').trim();
    if (cc) usadas.CC.set(cc, nombreDe(centros, cc));
    if (it) usadas.ITEM.set(it, nombreDe(items, it));
  });
  const lista = (m: Map<string, string>) => [...m.entries()].map(([code, name]) => ({ code, name })).sort((a, b) => a.code.localeCompare(b.code));
  return { CUENTA: lista(usadas.CUENTA), CC: lista(usadas.CC), ITEM: lista(usadas.ITEM) };
}

function nombreDe(m: Maestro[], code: string) {
  return m.find(x => x.code === code)?.name || '';
}

function recorrer(vouchers: Comprobante[], accounts: Cuenta[], anio: number, f: (l: Linea, cuenta: Cuenta, mes: number) => void) {
  const porId = new Map(accounts.map(a => [a.id, a]));
  const porCodigo = new Map(accounts.map(a => [a.code, a]));
  const pref = String(anio);
  for (const v of vouchers) {
    if (v.status === 'Anulado' || v.origin === ORIGEN_CIERRE) continue;
    const fecha = String(v.date || v.period || '');
    if (!fecha.startsWith(pref)) continue;
    const mes = Number(fecha.slice(5, 7)) - 1;
    if (mes < 0 || mes > 11) continue;
    for (const l of v.lines || []) {
      if (!(l.costCenter || '').trim() && !(l.expenseItem || '').trim()) continue;
      const cuenta = (l.accountId && porId.get(l.accountId)) || (l.accountCode && porCodigo.get(l.accountCode))
        || { id: '', code: l.accountCode || '', name: l.accountName || '' };
      if (getNaturaleza(cuenta as any) !== 'GASTO') continue;
      f(l, cuenta, mes);
    }
  }
}

export function calcularInforme(
  vouchers: Comprobante[], accounts: Cuenta[], centros: Maestro[], items: Maestro[], anio: number, modo: ModoInforme, seleccion: string,
): ResultadoInforme {
  const grupos = new Map<string, GrupoInforme & { _ap: Map<string, FilaInforme> }>();
  const totalMeses = vacio();
  let lineas = 0;
  const etiq = (code: string, m: Maestro[], sinTexto: string) => code === SIN_VALOR ? sinTexto : `${code}${nombreDe(m, code) ? ` · ${nombreDe(m, code)}` : ''}`;

  recorrer(vouchers, accounts, anio, (l, cuenta, mes) => {
    const cc = (l.costCenter || '').trim() || SIN_VALOR;
    const it = (l.expenseItem || '').trim() || SIN_VALOR;
    const filtro = modo === 'CUENTA' ? cuenta.code : modo === 'CC' ? cc : it;
    if (seleccion && filtro !== seleccion) return;
    const monto = Math.round((Number(l.debit) || 0) - (Number(l.credit) || 0));
    if (!monto) return;
    let g: { clave: string; nombre: string }, a: { clave: string; nombre: string };
    if (modo === 'CUENTA') {
      g = { clave: cc, nombre: etiq(cc, centros, 'Sin centro de costo') };
      a = { clave: it, nombre: etiq(it, items, 'Sin ítem de gasto') };
    } else if (modo === 'CC') {
      g = { clave: cuenta.code, nombre: `${cuenta.code} · ${cuenta.name}` };
      a = { clave: it, nombre: etiq(it, items, 'Sin ítem de gasto') };
    } else {
      g = { clave: cuenta.code, nombre: `${cuenta.code} · ${cuenta.name}` };
      a = { clave: cc, nombre: etiq(cc, centros, 'Sin centro de costo') };
    }
    if (!grupos.has(g.clave)) grupos.set(g.clave, { ...g, meses: vacio(), total: 0, aperturas: [], _ap: new Map() });
    const gr = grupos.get(g.clave)!;
    if (!gr._ap.has(a.clave)) gr._ap.set(a.clave, { ...a, meses: vacio(), total: 0 });
    const ap = gr._ap.get(a.clave)!;
    gr.meses[mes] += monto; gr.total += monto;
    ap.meses[mes] += monto; ap.total += monto;
    totalMeses[mes] += monto;
    lineas++;
  });

  const ordenar = (x: FilaInforme, y: FilaInforme) =>
    (x.clave === SIN_VALOR ? 1 : 0) - (y.clave === SIN_VALOR ? 1 : 0) || x.clave.localeCompare(y.clave);
  const lista = [...grupos.values()].map(({ _ap, ...g }) => ({ ...g, aperturas: [..._ap.values()].sort(ordenar) })).sort(ordenar);
  return {
    grupos: lista, totalMeses, total: totalMeses.reduce((t, n) => t + n, 0), lineas,
    etiquetaGrupo: modo === 'CUENTA' ? 'Centro de costo' : 'Cuenta',
    etiquetaApertura: modo === 'ITEM' ? 'Centro de costo' : 'Ítem de gasto',
  };
}
