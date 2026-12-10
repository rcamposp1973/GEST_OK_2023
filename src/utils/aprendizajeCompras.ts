/**
 * Contabilización de compras aprendida desde el XML (para empresas que no usan el flujo de compras).
 *
 * - Del XML se lee qué se está cobrando (detalle: nombre y descripción de cada ítem, con su monto).
 * - En la ficha del proveedor se guardan "reglas": palabras del detalle → cuenta, centro de costo, ítem de gasto,
 *   proyecto y glosa. Al contabilizar una factura con XML, la regla que mejor calza propone esos datos.
 * - El sistema aprende cuando el contador corrige el comprobante de una factura con XML: la cuenta (y análisis) que
 *   dejó en la línea de gasto queda como regla del proveedor para esas palabras.
 * - Si la factura va contra Facturas por Recibir (flujo de compras con O/C y recepción), no se propone nada: manda
 *   el flujo de compras.
 */

export interface ItemXml { nombre: string; descripcion: string; monto: number }

export interface ReglaContable {
  id: string;
  palabras: string[];
  accountId: string;
  costCenter?: string;
  expenseItem?: string;
  project?: string;
  /** Glosa fija; si falta, se usa el detalle del XML */
  glosa?: string;
  origen: 'APRENDIDA' | 'MANUAL';
  usos: number;
  ultimoUso: string;
}

export interface Propuesta {
  accountId: string;
  costCenter?: string;
  expenseItem?: string;
  project?: string;
  glosa: string;
  regla?: ReglaContable;
  /** Palabras del detalle que coincidieron */
  coincidencias: string[];
}

const desacentuar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');
const entidades = (t: string) => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

const VACIAS = new Set(('de del la las el los un una unos unas y o en por para con sin al a se su sus que es mes ano periodo ' +
  'segun factura servicio servicios cobro pago total neto iva valor monto cargo item items detalle numero nro n gasto gastos varios otros otro ' +
  'enero febrero marzo abril mayo junio julio agosto septiembre setiembre octubre noviembre diciembre ' +
  'ene feb mar abr may jun jul ago sep sept oct nov dic').split(' '));

/** Palabras significativas de un texto (minúsculas, sin tildes, sin números ni palabras vacías). */
export function palabrasClave(texto: string): string[] {
  const out: string[] = [];
  for (const w of desacentuar(String(texto || '').toLowerCase()).split(/[^a-z0-9ñ]+/)) {
    if (w.length < 3 || /^\d+$/.test(w) || /\d/.test(w) && w.length < 5 || VACIAS.has(w)) continue;
    if (!out.includes(w)) out.push(w);
  }
  return out;
}

/** Ítems del detalle de un DTE (XML). */
export function detalleDelXml(xml: string): ItemXml[] {
  const bloques = String(xml || '').match(/<(?:\w+:)?Detalle\b[\s\S]*?<\/(?:\w+:)?Detalle>/g) || [];
  const tag = (b: string, t: string) => entidades((b.match(new RegExp(`<(?:\\w+:)?${t}>([\\s\\S]*?)</(?:\\w+:)?${t}>`)) || [])[1]?.trim() || '');
  return bloques.map(b => ({ nombre: tag(b, 'NmbItem'), descripcion: tag(b, 'DscItem'), monto: Math.round(Number(tag(b, 'MontoItem')) || 0) }))
    .filter(i => i.nombre || i.descripcion);
}

/** Glosa a partir del detalle: el ítem de mayor monto (y "y otros" si hay más). */
export function glosaDesdeDetalle(items: ItemXml[], max = 70): string {
  if (!items.length) return '';
  const principal = [...items].sort((a, b) => b.monto - a.monto)[0];
  let g = [principal.nombre, principal.descripcion].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  if (g.length > max) g = g.slice(0, max - 1).trimEnd() + '…';
  return items.length > 1 ? `${g} y otros` : g;
}

/** Palabras del detalle, ponderadas por monto: primero las del ítem principal. */
export function palabrasDelDetalle(items: ItemXml[]): string[] {
  const out: string[] = [];
  [...items].sort((a, b) => b.monto - a.monto).forEach(i => palabrasClave(`${i.nombre} ${i.descripcion}`).forEach(w => { if (!out.includes(w)) out.push(w); }));
  return out;
}

/** Elige la regla del proveedor que mejor calza con el detalle; si ninguna calza, la cuenta por defecto de la ficha. */
export function proponerContabilizacion(
  ficha: { reglasContables?: ReglaContable[]; defaultExpenseOrIncomeAccountId?: string; defaultExpenseAccountId?: string; defaultIncomeAccountId?: string; defaultCostCenter?: string; defaultExpenseItem?: string; defaultProject?: string } | null | undefined,
  items: ItemXml[],
): Propuesta | null {
  const palabras = palabrasDelDetalle(items);
  const glosaXml = glosaDesdeDetalle(items);
  let mejor: { r: ReglaContable; puntos: number; coinc: string[] } | null = null;
  for (const r of ficha?.reglasContables || []) {
    const coinc = r.palabras.filter(w => palabras.includes(w));
    if (!coinc.length) continue;
    // Proporción de la regla que calza, con desempate por uso
    const puntos = coinc.length / r.palabras.length + Math.min(r.usos, 20) * 0.001;
    if (!mejor || puntos > mejor.puntos) mejor = { r, puntos, coinc };
  }
  if (mejor && mejor.puntos >= 0.5) {
    const r = mejor.r;
    return { accountId: r.accountId, costCenter: r.costCenter, expenseItem: r.expenseItem, project: r.project, glosa: r.glosa || glosaXml, regla: r, coincidencias: mejor.coinc };
  }
  // Compras: la Cuenta Gasto; la antigua única solo si la ficha no separa ingreso y gasto
  const cuentaCompra = ficha?.defaultExpenseAccountId || (ficha?.defaultIncomeAccountId ? '' : ficha?.defaultExpenseOrIncomeAccountId);
  if (cuentaCompra) {
    return { accountId: cuentaCompra, costCenter: ficha.defaultCostCenter, expenseItem: ficha.defaultExpenseItem, project: ficha.defaultProject, glosa: glosaXml, coincidencias: [] };
  }
  return null;
}

/**
 * Aprende de una contabilización: si ya hay una regla con la misma cuenta y análisis que calza con el detalle, la
 * refuerza (suma uso y palabras); si no, crea una nueva con las palabras del ítem principal.
 */
export function aprender(
  reglas: ReglaContable[] | undefined,
  items: ItemXml[],
  eleccion: { accountId: string; costCenter?: string; expenseItem?: string; project?: string },
  hoy: string,
  nuevoId: () => string,
): ReglaContable[] {
  const lista = [...(reglas || [])];
  const palabras = palabrasDelDetalle(items);
  if (!palabras.length || !eleccion.accountId) return lista;
  const igual = (r: ReglaContable) => r.accountId === eleccion.accountId && (r.costCenter || '') === (eleccion.costCenter || '')
    && (r.expenseItem || '') === (eleccion.expenseItem || '') && (r.project || '') === (eleccion.project || '');
  const i = lista.findIndex(r => igual(r) && r.palabras.some(w => palabras.includes(w)));
  if (i >= 0) {
    const r = lista[i];
    lista[i] = { ...r, usos: r.usos + 1, ultimoUso: hoy, palabras: [...new Set([...r.palabras, ...palabras.filter(w => r.palabras.includes(w) || r.palabras.length < 8)])].slice(0, 12) };
    return lista;
  }
  // Las mismas palabras con otra cuenta: la corrección del contador reemplaza la regla aprendida anterior
  const sinConflicto = lista.filter(r => !(r.origen === 'APRENDIDA' && r.palabras.filter(w => palabras.includes(w)).length / r.palabras.length >= 0.5));
  const principales = palabrasDelDetalle(items.length ? [[...items].sort((a, b) => b.monto - a.monto)[0]] : []).slice(0, 6);
  sinConflicto.push({
    id: nuevoId(), palabras: principales.length ? principales : palabras.slice(0, 6),
    accountId: eleccion.accountId,
    ...(eleccion.costCenter ? { costCenter: eleccion.costCenter } : {}),
    ...(eleccion.expenseItem ? { expenseItem: eleccion.expenseItem } : {}),
    ...(eleccion.project ? { project: eleccion.project } : {}),
    origen: 'APRENDIDA', usos: 1, ultimoUso: hoy,
  });
  return sinConflicto;
}

/**
 * De un comprobante de compra, la línea de gasto que eligió el contador: la de mayor débito que no es IVA, ni la cuenta
 * del proveedor, ni Facturas por Recibir.
 */
export function lineaDeGasto<L extends { accountId: string; debit?: number; costCenter?: string; expenseItem?: string; project?: string }>(
  lineas: L[], excluir: Set<string>,
): L | null {
  return lineas.filter(l => (Number(l.debit) || 0) > 0 && !excluir.has(l.accountId)).sort((a, b) => (Number(b.debit) || 0) - (Number(a.debit) || 0))[0] || null;
}
