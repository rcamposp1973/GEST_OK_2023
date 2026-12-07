// Tabla dinámica de cuentas de resultado: filas y apertura por cualquier análisis de la línea
// (cuenta, centro de costo, ítem de gasto, proyecto, producto, auxiliar o un análisis propio de la empresa),
// con los meses en columnas. Crece sola: cada análisis propio que la empresa cree aparece como dimensión.
import { getNaturaleza } from './ifrsClassification';

export type Alcance = 'GASTO' | 'INGRESO';
/** 'CUENTA' | 'CC' | 'ITEM' | 'PROYECTO' | 'PRODUCTO' | 'AUXILIAR' | `PROPIO:<columna>` */
export type Dimension = string;

interface Linea { accountId?: string; accountCode?: string; accountName?: string; debit?: number | string; credit?: number | string; costCenter?: string; expenseItem?: string; project?: string; product?: string; auxiliaryRut?: string; auxiliaryName?: string; customAnalyses?: Record<string, string> }
interface Comprobante { date?: string; period?: string; status?: string; origin?: string; lines?: Linea[] }
interface Cuenta { id: string; code: string; name: string; type?: string }
export interface Maestro { code: string; name: string }
export interface Maestros { centros?: Maestro[]; items?: Maestro[]; proyectos?: Maestro[]; productos?: Maestro[] }

export interface FilaInforme { clave: string; nombre: string; meses: number[]; total: number }
export interface GrupoInforme extends FilaInforme { aperturas: FilaInforme[] }
export interface ResultadoInforme { grupos: GrupoInforme[]; totalMeses: number[]; total: number; lineas: number }

export const SIN_VALOR = '__sin__';
const ORIGEN_CIERRE = 'CIERRE_ANIO';
const vacio = () => Array(12).fill(0) as number[];

/** Dimensiones disponibles: las del sistema + los análisis propios de la empresa. */
export function dimensionesDisponibles(columnasPropias: string[] = []): { id: Dimension; texto: string }[] {
  return [
    { id: 'CUENTA', texto: 'Cuenta contable' },
    { id: 'CC', texto: 'Centro de costo' },
    { id: 'ITEM', texto: 'Ítem de gasto' },
    { id: 'PROYECTO', texto: 'Proyecto' },
    { id: 'PRODUCTO', texto: 'Producto' },
    { id: 'AUXILIAR', texto: 'Cliente o proveedor (RUT)' },
    ...columnasPropias.map(c => ({ id: `PROPIO:${c}`, texto: c.charAt(0).toUpperCase() + c.slice(1).toLowerCase() })),
  ];
}

export function textoDimension(d: Dimension, columnasPropias: string[] = []) {
  return dimensionesDisponibles(columnasPropias).find(x => x.id === d)?.texto || d;
}

const nombreDe = (m: Maestro[] | undefined, code: string) => m?.find(x => x.code === code)?.name || '';

/** Valor (clave y nombre) de una dimensión en una línea. Clave SIN_VALOR si la línea no lo tiene. */
export function valorDimension(d: Dimension, l: Linea, cuenta: Cuenta, m: Maestros): { clave: string; nombre: string } {
  const t = (v: any) => String(v ?? '').trim();
  const con = (clave: string, nombre: string) => (clave ? { clave, nombre: nombre ? `${clave} · ${nombre}` : clave } : { clave: SIN_VALOR, nombre: '' });
  switch (d) {
    case 'CUENTA': return { clave: cuenta.code, nombre: `${cuenta.code} · ${cuenta.name}` };
    case 'CC': return con(t(l.costCenter), nombreDe(m.centros, t(l.costCenter)));
    case 'ITEM': return con(t(l.expenseItem), nombreDe(m.items, t(l.expenseItem)));
    case 'PROYECTO': return con(t(l.project), nombreDe(m.proyectos, t(l.project)));
    case 'PRODUCTO': return con(t(l.product), nombreDe(m.productos, t(l.product)));
    case 'AUXILIAR': return con(t(l.auxiliaryRut), t(l.auxiliaryName));
    default: {
      const col = d.startsWith('PROPIO:') ? d.slice(7) : d;
      const ca = l.customAnalyses || {};
      return con(t(ca[col] ?? ca[col.toUpperCase()]), '');
    }
  }
}

function recorrer(vouchers: Comprobante[], accounts: Cuenta[], anio: number, alcance: Alcance, f: (l: Linea, cuenta: Cuenta, mes: number, monto: number) => void) {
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
      const cuenta = (l.accountId && porId.get(l.accountId)) || (l.accountCode && porCodigo.get(l.accountCode))
        || { id: '', code: l.accountCode || '', name: l.accountName || '' };
      if (getNaturaleza(cuenta as any) !== alcance) continue;
      const neto = (Number(l.debit) || 0) - (Number(l.credit) || 0);
      const monto = Math.round(alcance === 'GASTO' ? neto : -neto);
      if (monto) f(l, cuenta, mes, monto);
    }
  }
}

export interface ConfigInforme {
  anio: number;
  alcance: Alcance;
  filas: Dimension;
  apertura: Dimension;        // '' = sin apertura
  filtroDim: Dimension;       // '' = sin filtro
  filtroValores: string[];    // claves; vacío = todos
  soloClasificadas: boolean;  // solo líneas que tienen valor en filas o apertura (sin contar la cuenta)
}

/** Valores que aparecen en el año para una dimensión (para los filtros). */
export function valoresDimension(vouchers: Comprobante[], accounts: Cuenta[], m: Maestros, anio: number, alcance: Alcance, d: Dimension) {
  const usados = new Map<string, string>();
  recorrer(vouchers, accounts, anio, alcance, (l, cuenta) => {
    const v = valorDimension(d, l, cuenta, m);
    if (v.clave !== SIN_VALOR) usados.set(v.clave, v.nombre);
  });
  return [...usados.entries()].map(([code, name]) => ({ code, name })).sort((a, b) => a.code.localeCompare(b.code));
}

export function calcularInforme(vouchers: Comprobante[], accounts: Cuenta[], m: Maestros, cfg: ConfigInforme, columnasPropias: string[] = []): ResultadoInforme {
  const grupos = new Map<string, GrupoInforme & { _ap: Map<string, FilaInforme> }>();
  const totalMeses = vacio();
  let lineas = 0;
  const sinTexto = (d: Dimension) => `Sin ${textoDimension(d, columnasPropias).toLowerCase()}`;
  const filtro = new Set(cfg.filtroValores);

  recorrer(vouchers, accounts, cfg.anio, cfg.alcance, (l, cuenta, mes, monto) => {
    if (cfg.filtroDim && filtro.size && !filtro.has(valorDimension(cfg.filtroDim, l, cuenta, m).clave)) return;
    const g0 = valorDimension(cfg.filas, l, cuenta, m);
    const a0 = cfg.apertura ? valorDimension(cfg.apertura, l, cuenta, m) : null;
    if (cfg.soloClasificadas) {
      const clasif = [cfg.filas, cfg.apertura].filter(d => d && d !== 'CUENTA');
      if (clasif.length && !clasif.some(d => valorDimension(d, l, cuenta, m).clave !== SIN_VALOR)) return;
    }
    const g = { clave: g0.clave, nombre: g0.clave === SIN_VALOR ? sinTexto(cfg.filas) : g0.nombre };
    if (!grupos.has(g.clave)) grupos.set(g.clave, { ...g, meses: vacio(), total: 0, aperturas: [], _ap: new Map() });
    const gr = grupos.get(g.clave)!;
    gr.meses[mes] += monto; gr.total += monto;
    if (a0) {
      const a = { clave: a0.clave, nombre: a0.clave === SIN_VALOR ? sinTexto(cfg.apertura) : a0.nombre };
      if (!gr._ap.has(a.clave)) gr._ap.set(a.clave, { ...a, meses: vacio(), total: 0 });
      const ap = gr._ap.get(a.clave)!;
      ap.meses[mes] += monto; ap.total += monto;
    }
    totalMeses[mes] += monto;
    lineas++;
  });

  const ordenar = (x: FilaInforme, y: FilaInforme) =>
    (x.clave === SIN_VALOR ? 1 : 0) - (y.clave === SIN_VALOR ? 1 : 0) || x.clave.localeCompare(y.clave);
  const lista = [...grupos.values()].map(({ _ap, ...g }) => ({ ...g, aperturas: [..._ap.values()].sort(ordenar) })).sort(ordenar);
  return { grupos: lista, totalMeses, total: totalMeses.reduce((t, n) => t + n, 0), lineas };
}

/** Vistas rápidas (las del dibujo de Ramón). */
export const VISTAS_RAPIDAS: { id: string; texto: string; filas: Dimension; apertura: Dimension; filtroDim: Dimension }[] = [
  { id: 'CUENTA', texto: 'Por cuenta', filas: 'CC', apertura: 'ITEM', filtroDim: 'CUENTA' },
  { id: 'CC', texto: 'Por centro de costo', filas: 'CUENTA', apertura: 'ITEM', filtroDim: 'CC' },
  { id: 'ITEM', texto: 'Por ítem de gasto', filas: 'CUENTA', apertura: 'CC', filtroDim: 'ITEM' },
];
