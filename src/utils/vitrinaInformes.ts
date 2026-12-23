/**
 * Vitrina de informes e indicadores.
 *
 * Catálogo de todo lo que el sistema sabe calcular (números, gráficos, tablas y mapas) agrupado por área:
 * ingresos, costos, gastos, márgenes, rentabilidad, ratios, caja, cobranza, deuda, impuestos y estados financieros.
 * El contador elige, por empresa, cuáles usar; esos son los que ve el observador (el cliente).
 *
 * Todo se calcula con los comprobantes, el RCV y las fichas de auxiliares de la empresa. Si falta el dato
 * (por ejemplo, la región de los clientes), el informe lo dice: nunca se inventan cifras.
 */
import { ChartOfAccount, Voucher, RCVDocument, Auxiliary } from '../types';
import { KPI_CATALOGO, KpiDef, KpiFigures, KpiUnit, calcularFiguras, semaforo, Semaforo, formatKpi, KpiInputs } from './kpiEngine';
import { getNaturaleza, getRubroER, getRubroESF, RubroERId, RUBROS_ER } from './ifrsClassification';
import { saldosPorContraparte, vencimientos } from './observerReports';
import { REGIONES_LRE } from './lre';

export type AreaVitrina = 'Ingresos' | 'Costos' | 'Gastos' | 'Márgenes' | 'Rentabilidad' | 'Liquidez y ratios' | 'Caja y flujos'
  | 'Cobranza' | 'Deuda y proveedores' | 'Impuestos' | 'Estados financieros' | 'Clientes (Startup)';
export type FormatoVitrina = 'Número' | 'Gráfico' | 'Tabla' | 'Mapa';

export const AREAS_VITRINA: AreaVitrina[] = ['Estados financieros', 'Ingresos', 'Costos', 'Gastos', 'Márgenes', 'Rentabilidad', 'Liquidez y ratios',
  'Caja y flujos', 'Cobranza', 'Deuda y proveedores', 'Impuestos', 'Clientes (Startup)'];

export type ResultadoVitrina =
  | { tipo: 'numero'; valor: number | null; texto: string; semaforo: Semaforo; unidad: KpiUnit }
  | { tipo: 'serie'; estilo: 'barras' | 'linea'; etiquetas: string[]; series: { nombre: string; valores: number[] }[] }
  | { tipo: 'tabla'; columnas: string[]; filas: (string | number)[][]; total?: number; estilos?: ('titulo' | 'cuenta' | 'subtotal')[] }
  | { tipo: 'mapa'; regiones: { nombre: string; valor: number }[]; sinRegion: number; clientesSinRegion: number }
  | { tipo: 'sinDatos'; motivo: string };

export interface ContextoVitrina {
  company: { rut?: string };
  vouchers: Voucher[];
  accounts: ChartOfAccount[];
  rcv: RCVDocument[];
  auxiliaries: Auxiliary[];
  year: number;
  /** mes de corte 1..12 */
  mes: number;
  inputs?: KpiInputs;
}

export interface InformeVitrina {
  id: string;
  nombre: string;
  area: AreaVitrina;
  formato: FormatoVitrina;
  descripcion: string;
  /** Módulo del sistema donde se ve el informe completo (si existe) */
  modulo?: string;
  calcular: (c: ContextoCalculo) => ResultadoVitrina;
}

/** Contexto con cálculos compartidos y diferidos (se calculan una vez por vitrina). */
export interface ContextoCalculo extends ContextoVitrina {
  figuras: () => KpiFigures;
  mensualER: () => Record<RubroERId, number[]>;
  hasta: string;
}

const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const r0 = (n: number) => Math.round(n);
const normRut = (r?: string) => (r || '').replace(/[^0-9kK]/g, '').toUpperCase().replace(/^0+/, '');
const RUTS_GENERICOS = new Set(['666666666', '555555555', '111111111', '99K']);
const ultimoDia = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;

function vigentes(vs: Voucher[]) {
  return vs.filter(v => v.status !== 'Anulado' && v.date && v.origin !== 'CIERRE_ANIO');
}

function indice(accounts: ChartOfAccount[]) {
  const m = new Map<string, ChartOfAccount>();
  accounts.forEach(a => { m.set(a.id, a); m.set(a.code, a); });
  return (l: { accountId?: string; accountCode?: string }) => m.get(l.accountId || '') || m.get(l.accountCode || '');
}

/** Montos mensuales (1..12) por rubro del estado de resultados: ingresos haber−debe, costos y gastos debe−haber. */
export function mensualPorRubroER(vouchers: Voucher[], accounts: ChartOfAccount[], year: number): Record<RubroERId, number[]> {
  const ids: RubroERId[] = ['INGRESOS_ORD', 'COSTO_VENTAS', 'GASTO_PERSONAL', 'GASTO_ADM', 'DEPRECIACION', 'ING_FIN', 'COSTO_FIN', 'OTROS_ING', 'OTROS_GASTOS', 'IMPUESTO'];
  const out = Object.fromEntries(ids.map(i => [i, new Array(12).fill(0)])) as Record<RubroERId, number[]>;
  const find = indice(accounts);
  vigentes(vouchers).forEach(v => {
    if (parseInt(v.date!.slice(0, 4), 10) !== year) return;
    const m = parseInt(v.date!.slice(5, 7), 10) - 1;
    (v.lines || []).forEach(l => {
      const acc = find(l); if (!acc) return;
      const nat = getNaturaleza(acc);
      if (nat !== 'INGRESO' && nat !== 'GASTO') return;
      const d = Number(l.debit) || 0, c = Number(l.credit) || 0;
      out[getRubroER(acc)][m] += nat === 'INGRESO' ? c - d : d - c;
    });
  });
  return out;
}

/**
 * Estado de resultados aperturado por cuenta: cada rubro IFRS con sus cuentas, el mes de corte y el acumulado del año.
 * Ingresos en positivo y costos/gastos en negativo, con ganancia bruta, resultado operacional y resultado del ejercicio.
 */
export function resultadosPorCuenta(vouchers: Voucher[], accounts: ChartOfAccount[], year: number, mes: number): ResultadoVitrina {
  const find = indice(accounts);
  const porCuenta = new Map<string, { acc: ChartOfAccount; mes: number; acum: number }>();
  vigentes(vouchers).forEach(v => {
    if (parseInt(v.date!.slice(0, 4), 10) !== year) return;
    const m = parseInt(v.date!.slice(5, 7), 10);
    if (m > mes) return;
    (v.lines || []).forEach(l => {
      const acc = find(l); if (!acc) return;
      const nat = getNaturaleza(acc);
      if (nat !== 'INGRESO' && nat !== 'GASTO') return;
      const d = Number(l.debit) || 0, c = Number(l.credit) || 0;
      const x = porCuenta.get(acc.id) || { acc, mes: 0, acum: 0 };
      const monto = c - d; // + ingreso, − gasto (signo del resultado)
      x.acum += monto; if (m === mes) x.mes += monto;
      porCuenta.set(acc.id, x);
    });
  });
  if (!porCuenta.size) return { tipo: 'sinDatos', motivo: 'No hay movimientos de resultado en el año hasta el corte.' };
  const filas: (string | number)[][] = [];
  const estilos: ('titulo' | 'cuenta' | 'subtotal')[] = [];
  const tot: Record<string, { mes: number; acum: number }> = {};
  const acumular = (ids: RubroERId[]) => ids.reduce((t, id) => ({ mes: t.mes + (tot[id]?.mes || 0), acum: t.acum + (tot[id]?.acum || 0) }), { mes: 0, acum: 0 });
  const sub = (nombre: string, ids: RubroERId[]) => { const t = acumular(ids); filas.push([nombre, r0(t.mes), r0(t.acum)]); estilos.push('subtotal'); };
  const rubro = (id: RubroERId) => {
    const cuentas = [...porCuenta.values()].filter(x => getRubroER(x.acc) === id && (Math.round(x.acum) || Math.round(x.mes))).sort((a, b) => a.acc.code.localeCompare(b.acc.code));
    const t = cuentas.reduce((s, x) => ({ mes: s.mes + x.mes, acum: s.acum + x.acum }), { mes: 0, acum: 0 });
    tot[id] = t;
    if (!cuentas.length) return;
    filas.push([RUBROS_ER.find(x => x.id === id)?.name || id, r0(t.mes), r0(t.acum)]); estilos.push('titulo');
    cuentas.forEach(x => { filas.push([`${x.acc.code} ${x.acc.name}`, r0(x.mes), r0(x.acum)]); estilos.push('cuenta'); });
  };
  rubro('INGRESOS_ORD'); rubro('COSTO_VENTAS');
  sub('Ganancia bruta', ['INGRESOS_ORD', 'COSTO_VENTAS']);
  rubro('GASTO_PERSONAL'); rubro('GASTO_ADM'); rubro('DEPRECIACION');
  sub('Resultado operacional', ['INGRESOS_ORD', 'COSTO_VENTAS', 'GASTO_PERSONAL', 'GASTO_ADM', 'DEPRECIACION']);
  rubro('OTROS_ING'); rubro('OTROS_GASTOS'); rubro('ING_FIN'); rubro('COSTO_FIN');
  sub('Resultado antes de impuesto', ['INGRESOS_ORD', 'COSTO_VENTAS', 'GASTO_PERSONAL', 'GASTO_ADM', 'DEPRECIACION', 'OTROS_ING', 'OTROS_GASTOS', 'ING_FIN', 'COSTO_FIN']);
  rubro('IMPUESTO');
  sub('Resultado del ejercicio', ['INGRESOS_ORD', 'COSTO_VENTAS', 'GASTO_PERSONAL', 'GASTO_ADM', 'DEPRECIACION', 'OTROS_ING', 'OTROS_GASTOS', 'ING_FIN', 'COSTO_FIN', 'IMPUESTO']);
  const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  return { tipo: 'tabla', columnas: ['Concepto', MESES[mes - 1] || 'Mes', 'Acumulado'], filas, estilos };
}

function serieMeses(c: ContextoCalculo, series: { nombre: string; valores: number[] }[], estilo: 'barras' | 'linea' = 'barras'): ResultadoVitrina {
  const n = c.mes;
  if (series.every(s => s.valores.slice(0, n).every(v => r0(v) === 0))) return { tipo: 'sinDatos', motivo: `Sin movimientos en ${c.year} hasta ${MESES_CORTOS[n - 1].toLowerCase()}.` };
  return { tipo: 'serie', estilo, etiquetas: MESES_CORTOS.slice(0, n), series: series.map(s => ({ nombre: s.nombre, valores: s.valores.slice(0, n).map(r0) })) };
}

const suma = (...arr: number[][]) => new Array(12).fill(0).map((_, i) => arr.reduce((s, a) => s + (a[i] || 0), 0));

/** Documentos del RCV del año hasta el mes de corte, con su contraparte y signo (NC resta). */
function documentosRcv(c: ContextoCalculo, tipo: 'Venta' | 'Compra') {
  const desde = `${c.year}-01`, hasta = `${c.year}-${String(c.mes).padStart(2, '0')}`;
  const rutEmp = normRut(c.company.rut);
  return c.rcv.filter(d => d.tipoRegistro === tipo && d.period >= desde && d.period <= hasta).map(d => {
    const signo = String(d.tipoDoc).includes('61') ? -1 : 1;
    let rut = tipo === 'Venta' ? d.rutReceptor : d.rutEmisor;
    let nombre = tipo === 'Venta' ? d.razonSocialReceptor : d.razonSocialEmisor;
    if (tipo === 'Venta' && (!rut || normRut(rut) === rutEmp)) { rut = d.rutEmisor; nombre = d.razonSocialEmisor; }
    const neto = (Number(d.montoNeto) || 0) + (Number(d.montoExento) || 0);
    return { rut: rut || '', nombre: nombre || '', neto: signo * neto, total: signo * (Number(d.montoTotal) || 0), period: d.period };
  });
}

function ranking(docs: { rut: string; nombre: string; neto: number }[], top: number, etiqueta: string): ResultadoVitrina {
  const m = new Map<string, { nombre: string; neto: number }>();
  docs.forEach(d => {
    const k = normRut(d.rut);
    if (!k || RUTS_GENERICOS.has(k)) return;
    const e = m.get(k) || { nombre: d.nombre, neto: 0 };
    e.neto += d.neto; m.set(k, e);
  });
  const filas = [...m.values()].filter(x => r0(x.neto) !== 0).sort((a, b) => b.neto - a.neto);
  if (filas.length === 0) return { tipo: 'sinDatos', motivo: `No hay documentos en el RCV de ${etiqueta} para el período.` };
  const total = filas.reduce((s, f) => s + f.neto, 0);
  return {
    tipo: 'tabla', columnas: [etiqueta === 'ventas' ? 'Cliente' : 'Proveedor', 'Neto', '% del total'],
    filas: filas.slice(0, top).map(f => [f.nombre, r0(f.neto), total ? `${((f.neto / total) * 100).toLocaleString('es-CL', { maximumFractionDigits: 1 })}%` : '-']),
    total: r0(total),
  };
}

function aging(c: ContextoCalculo, tipo: 'cobrar' | 'pagar'): ResultadoVitrina {
  const v = vencimientos(c.vouchers, c.accounts, c.hasta).grupos.find(g => g.tipo === tipo)!;
  const docsVencidos = v.vencidas;
  const tramos = [
    { nombre: 'Por vencer', monto: v.totalSemana + v.totalMes },
    { nombre: '1 a 30 días', monto: 0 }, { nombre: '31 a 60 días', monto: 0 }, { nombre: '61 a 90 días', monto: 0 }, { nombre: 'Más de 90 días', monto: 0 },
  ];
  const dias = (a: string, b: string) => Math.round((new Date(a + 'T00:00:00').getTime() - new Date(b + 'T00:00:00').getTime()) / 86400000);
  docsVencidos.forEach(d => {
    const n = dias(c.hasta, d.vence!);
    tramos[n <= 30 ? 1 : n <= 60 ? 2 : n <= 90 ? 3 : 4].monto += d.saldo;
  });
  if (tramos.every(t => r0(t.monto) === 0)) return { tipo: 'sinDatos', motivo: `Sin documentos ${tipo === 'cobrar' ? 'por cobrar' : 'por pagar'} abiertos al corte.` };
  return { tipo: 'serie', estilo: 'barras', etiquetas: tramos.map(t => t.nombre), series: [{ nombre: tipo === 'cobrar' ? 'Por cobrar' : 'Por pagar', valores: tramos.map(t => r0(t.monto)) }] };
}

function saldosTabla(c: ContextoCalculo, tipo: 'cobrar' | 'pagar'): ResultadoVitrina {
  const s = saldosPorContraparte(tipo, c.vouchers, c.accounts, c.hasta);
  if (s.filas.length === 0) return { tipo: 'sinDatos', motivo: `Sin saldos ${tipo === 'cobrar' ? 'por cobrar' : 'por pagar'} al corte.` };
  return { tipo: 'tabla', columnas: [tipo === 'cobrar' ? 'Cliente' : 'Proveedor', 'Saldo'], filas: s.filas.slice(0, 15).map(f => [f.nombre || f.rut, f.saldo]), total: s.total };
}

/** Movimiento mensual de las cuentas de efectivo (sin apertura ni cierre): entradas, salidas y neto. */
function flujoEfectivo(c: ContextoCalculo) {
  const find = indice(c.accounts);
  const ent = new Array(12).fill(0), sal = new Array(12).fill(0);
  vigentes(c.vouchers).forEach(v => {
    if (v.origin === 'APERTURA_ANIO' || parseInt(v.date!.slice(0, 4), 10) !== c.year) return;
    const m = parseInt(v.date!.slice(5, 7), 10) - 1;
    (v.lines || []).forEach(l => {
      const a = find(l); if (!a || getNaturaleza(a) !== 'ACTIVO' || getRubroESF(a) !== '1101') return;
      ent[m] += Number(l.debit) || 0; sal[m] += Number(l.credit) || 0;
    });
  });
  return { ent, sal, neto: ent.map((e, i) => e - sal[i]) };
}

function ventasPorRegion(c: ContextoCalculo): ResultadoVitrina {
  const docs = documentosRcv(c, 'Venta');
  if (docs.length === 0) return { tipo: 'sinDatos', motivo: 'No hay ventas en el RCV del período.' };
  const regionPorRut = new Map<string, number>();
  c.auxiliaries.forEach(a => { if (a.region) regionPorRut.set(normRut(a.rut), Number(a.region)); });
  const tot = new Map<number, number>();
  let sinRegion = 0; const clientesSin = new Set<string>();
  docs.forEach(d => {
    const k = normRut(d.rut);
    const reg = regionPorRut.get(k);
    if (reg) tot.set(reg, (tot.get(reg) || 0) + d.neto);
    else { sinRegion += d.neto; if (k && !RUTS_GENERICOS.has(k)) clientesSin.add(k); }
  });
  if (tot.size === 0) return { tipo: 'sinDatos', motivo: 'Los clientes no tienen región registrada. Regístrala en la ficha de cada cliente (Auxiliares) para ver este mapa.' };
  return { tipo: 'mapa', regiones: REGIONES_LRE.map(r => ({ nombre: r.nombre, valor: r0(tot.get(r.codigo) || 0) })), sinRegion: r0(sinRegion), clientesSinRegion: clientesSin.size };
}

const AREA_POR_GRUPO: Record<string, AreaVitrina> = {
  'Liquidez': 'Liquidez y ratios', 'Endeudamiento': 'Deuda y proveedores', 'Rentabilidad': 'Rentabilidad', 'Márgenes': 'Márgenes',
  'Actividad': 'Liquidez y ratios', 'Crecimiento': 'Ingresos', 'Caja (Startup)': 'Caja y flujos', 'Clientes (Startup)': 'Clientes (Startup)',
};

function informeKpi(k: KpiDef): InformeVitrina {
  return {
    id: `kpi:${k.id}`, nombre: k.nombre, area: AREA_POR_GRUPO[k.grupo] || 'Liquidez y ratios', formato: 'Número', descripcion: k.descripcion, modulo: 'indicadoresFinancieros',
    calcular: c => { const v = k.calcular(c.figuras()); return { tipo: 'numero', valor: v, texto: formatKpi(k, v), semaforo: semaforo(k, v), unidad: k.unidad }; },
  };
}

const INFORMES_PROPIOS: InformeVitrina[] = [
  // Estados financieros (se abren en su módulo; en la vitrina, su cifra clave)
  { id: 'ef:balance', nombre: 'Estado de situación financiera', area: 'Estados financieros', formato: 'Tabla', modulo: 'balanceIFRS',
    descripcion: 'Activos, pasivos y patrimonio por rubro IFRS a la fecha de corte.',
    calcular: c => { const f = c.figuras(); return { tipo: 'tabla', columnas: ['Rubro', 'Monto'], filas: [['Activo corriente', r0(f.activoCorriente)], ['Activo no corriente', r0(f.activoNoCorriente)], ['Total activos', r0(f.activoTotal)], ['Pasivo corriente', r0(f.pasivoCorriente)], ['Pasivo no corriente', r0(f.pasivoNoCorriente)], ['Patrimonio (incluye resultado)', r0(f.patrimonio)]] }; } },
  { id: 'ef:resultados', nombre: 'Estado de resultados', area: 'Estados financieros', formato: 'Tabla', modulo: 'estadoResultados',
    descripcion: 'Aperturado por cuenta: cada rubro con sus cuentas, el mes de corte y el acumulado del año.',
    calcular: c => resultadosPorCuenta(c.vouchers, c.accounts, c.year, c.mes) },
  { id: 'ef:resultado_mensual', nombre: 'Resultado mes a mes', area: 'Estados financieros', formato: 'Gráfico', modulo: 'estadoResultados',
    descripcion: 'Utilidad o pérdida de cada mes del año.',
    calcular: c => { const r = c.mensualER(); const ing = suma(r.INGRESOS_ORD, r.ING_FIN, r.OTROS_ING); const gas = suma(r.COSTO_VENTAS, r.GASTO_PERSONAL, r.GASTO_ADM, r.DEPRECIACION, r.COSTO_FIN, r.OTROS_GASTOS, r.IMPUESTO); return serieMeses(c, [{ nombre: 'Resultado', valores: ing.map((v, i) => v - gas[i]) }]); } },

  // Ingresos
  { id: 'ing:mensual', nombre: 'Ventas mes a mes', area: 'Ingresos', formato: 'Gráfico', modulo: 'estadoResultados',
    descripcion: 'Ingresos de actividades ordinarias de cada mes según la contabilidad.',
    calcular: c => serieMeses(c, [{ nombre: 'Ventas', valores: c.mensualER().INGRESOS_ORD }]) },
  { id: 'ing:vs_anterior', nombre: 'Ventas contra el año anterior', area: 'Ingresos', formato: 'Gráfico',
    descripcion: 'Ventas de cada mes comparadas con el mismo mes del año anterior.',
    calcular: c => serieMeses(c, [{ nombre: String(c.year), valores: c.mensualER().INGRESOS_ORD }, { nombre: String(c.year - 1), valores: mensualPorRubroER(c.vouchers, c.accounts, c.year - 1).INGRESOS_ORD }], 'linea') },
  { id: 'ing:top_clientes', nombre: 'Principales clientes', area: 'Ingresos', formato: 'Tabla', modulo: 'rcv',
    descripcion: 'Los 10 clientes con más ventas netas del año (RCV, las notas de crédito restan).',
    calcular: c => ranking(documentosRcv(c, 'Venta'), 10, 'ventas') },
  { id: 'ing:concentracion', nombre: 'Concentración de ventas', area: 'Ingresos', formato: 'Número',
    descripcion: 'Porcentaje de las ventas netas del año que hacen los 5 principales clientes.',
    calcular: c => { const r = ranking(documentosRcv(c, 'Venta'), 5, 'ventas'); if (r.tipo !== 'tabla' || !r.total) return { tipo: 'sinDatos', motivo: 'No hay ventas en el RCV del período.' }; const top = r.filas.reduce((s, f) => s + Number(f[1]), 0); const v = (top / r.total) * 100; return { tipo: 'numero', valor: v, texto: `${v.toLocaleString('es-CL', { maximumFractionDigits: 1 })}%`, semaforo: v > 60 ? 'alerta' : 'ok', unidad: 'pct' }; } },
  { id: 'ing:mapa_regiones', nombre: 'Ventas por región', area: 'Ingresos', formato: 'Mapa',
    descripcion: 'Ventas netas del año por región del cliente, de norte a sur. Usa la región registrada en la ficha del cliente.',
    calcular: ventasPorRegion },

  // Costos y gastos
  { id: 'cos:mensual', nombre: 'Costo de ventas mes a mes', area: 'Costos', formato: 'Gráfico', modulo: 'estadoResultados',
    descripcion: 'Costo de ventas de cada mes.', calcular: c => serieMeses(c, [{ nombre: 'Costo de ventas', valores: c.mensualER().COSTO_VENTAS }]) },
  { id: 'cos:top_proveedores', nombre: 'Principales proveedores', area: 'Costos', formato: 'Tabla', modulo: 'rcv',
    descripcion: 'Los 10 proveedores con más compras netas del año (RCV).', calcular: c => ranking(documentosRcv(c, 'Compra'), 10, 'compras') },
  { id: 'gas:mensual', nombre: 'Gastos mes a mes por tipo', area: 'Gastos', formato: 'Gráfico', modulo: 'estadoResultados',
    descripcion: 'Gastos de personal, de administración y financieros de cada mes.',
    calcular: c => { const r = c.mensualER(); return serieMeses(c, [{ nombre: 'Personal', valores: r.GASTO_PERSONAL }, { nombre: 'Administración', valores: r.GASTO_ADM }, { nombre: 'Financieros', valores: r.COSTO_FIN }]); } },
  { id: 'gas:composicion', nombre: 'Composición de los gastos', area: 'Gastos', formato: 'Tabla',
    descripcion: 'Gastos del año por rubro y su peso sobre el total.',
    calcular: c => { const f = c.figuras(); const filas: [string, number][] = [['Costo de ventas', f.costoVentas], ['Personal', f.gastoPersonal], ['Administración y distribución', f.gastoAdm], ['Depreciación', f.depreciacion], ['Financieros', f.costoFin], ['Otros gastos', f.otrosGastos], ['Impuesto a la renta', f.impuesto]]; const tot = filas.reduce((s, x) => s + x[1], 0); if (r0(tot) === 0) return { tipo: 'sinDatos', motivo: 'Sin gastos en el período.' }; return { tipo: 'tabla', columnas: ['Rubro', 'Monto', '%'], filas: filas.filter(x => r0(x[1]) !== 0).map(x => [x[0], r0(x[1]), `${((x[1] / tot) * 100).toLocaleString('es-CL', { maximumFractionDigits: 1 })}%`]), total: r0(tot) }; } },

  // Márgenes
  { id: 'mar:mensual', nombre: 'Margen bruto mes a mes', area: 'Márgenes', formato: 'Gráfico',
    descripcion: 'Ventas menos costo de ventas de cada mes.',
    calcular: c => { const r = c.mensualER(); return serieMeses(c, [{ nombre: 'Margen bruto', valores: r.INGRESOS_ORD.map((v, i) => v - r.COSTO_VENTAS[i]) }], 'linea'); } },

  // Caja
  { id: 'caja:flujo', nombre: 'Entradas y salidas de caja', area: 'Caja y flujos', formato: 'Gráfico', modulo: 'flujoDeCaja',
    descripcion: 'Dinero que entró y salió de caja y bancos cada mes (según la contabilidad).',
    calcular: c => { const f = flujoEfectivo(c); return serieMeses(c, [{ nombre: 'Entradas', valores: f.ent }, { nombre: 'Salidas', valores: f.sal }]); } },
  { id: 'caja:neto', nombre: 'Flujo neto de caja', area: 'Caja y flujos', formato: 'Gráfico', modulo: 'flujoDeCaja',
    descripcion: 'Entradas menos salidas de caja y bancos de cada mes.',
    calcular: c => serieMeses(c, [{ nombre: 'Flujo neto', valores: flujoEfectivo(c).neto }], 'linea') },

  // Cobranza y deuda
  { id: 'cob:aging', nombre: 'Antigüedad de cuentas por cobrar', area: 'Cobranza', formato: 'Gráfico', modulo: 'agingDeudas',
    descripcion: 'Saldos por cobrar según días de vencimiento al corte.', calcular: c => aging(c, 'cobrar') },
  { id: 'cob:clientes', nombre: 'Saldos por cobrar por cliente', area: 'Cobranza', formato: 'Tabla', modulo: 'cobranza',
    descripcion: 'Lo que debe cada cliente al corte (documentos abiertos en la contabilidad).', calcular: c => saldosTabla(c, 'cobrar') },
  { id: 'deu:aging', nombre: 'Antigüedad de cuentas por pagar', area: 'Deuda y proveedores', formato: 'Gráfico', modulo: 'agingDeudas',
    descripcion: 'Saldos por pagar según días de vencimiento al corte.', calcular: c => aging(c, 'pagar') },
  { id: 'deu:proveedores', nombre: 'Saldos por pagar por proveedor', area: 'Deuda y proveedores', formato: 'Tabla', modulo: 'nominasPago',
    descripcion: 'Lo que se le debe a cada proveedor al corte.', calcular: c => saldosTabla(c, 'pagar') },

  // Impuestos
  { id: 'imp:iva', nombre: 'IVA débito y crédito mes a mes', area: 'Impuestos', formato: 'Gráfico', modulo: 'formulario29',
    descripcion: 'IVA de ventas y de compras de cada mes según el RCV (referencial; el F29 es el oficial).',
    calcular: c => { const deb = new Array(12).fill(0), cre = new Array(12).fill(0); c.rcv.forEach(d => { if (!d.period?.startsWith(String(c.year))) return; const m = parseInt(d.period.slice(5, 7), 10) - 1; const s = String(d.tipoDoc).includes('61') ? -1 : 1; if (d.tipoRegistro === 'Venta') deb[m] += s * (Number(d.montoIva) || 0); else if (d.tipoRegistro === 'Compra') cre[m] += s * ((Number(d.montoIva) || 0) - (Number(d.montoIvaNoRecuperable) || 0)); }); return serieMeses(c, [{ nombre: 'IVA débito', valores: deb }, { nombre: 'IVA crédito', valores: cre }]); } },
];

export const CATALOGO_VITRINA: InformeVitrina[] = [...INFORMES_PROPIOS, ...KPI_CATALOGO.map(informeKpi)];
export const VITRINA_POR_ID = new Map(CATALOGO_VITRINA.map(i => [i.id, i]));

/** Selección inicial: los KPI que la empresa ya tenía elegidos + estados financieros y gráficos básicos. */
export function seleccionPorDefecto(kpiEnabled?: string[]): string[] {
  const base = ['ef:balance', 'ef:resultados', 'ef:resultado_mensual', 'ing:mensual', 'caja:flujo', 'cob:clientes', 'deu:proveedores'];
  const kpis = (kpiEnabled && kpiEnabled.length ? kpiEnabled : ['razon_corriente', 'margen_bruto', 'margen_neto', 'resultado']).map(k => `kpi:${k}`);
  return [...base, ...kpis].filter(id => VITRINA_POR_ID.has(id));
}

export function prepararContexto(c: ContextoVitrina): ContextoCalculo {
  let fig: KpiFigures | null = null;
  let mer: Record<RubroERId, number[]> | null = null;
  return {
    ...c,
    hasta: ultimoDia(c.year, c.mes),
    figuras: () => (fig ||= calcularFiguras(c.vouchers, c.accounts, c.year, c.mes, c.inputs || {})),
    mensualER: () => (mer ||= mensualPorRubroER(c.vouchers, c.accounts, c.year)),
  };
}

export function calcularInforme(inf: InformeVitrina, ctx: ContextoCalculo): ResultadoVitrina {
  try { return inf.calcular(ctx); }
  catch (e: any) { return { tipo: 'sinDatos', motivo: 'No se pudo calcular: ' + (e?.message || e) }; }
}
