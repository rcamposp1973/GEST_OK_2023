/**
 * Compensar partidas (módulo "Compensar").
 *
 * Reglas del contador:
 * - Misma cuenta y mismo RUT (aunque sean documentos distintos), con suma cero: solo se marca como compensado.
 * - RUT distinto en la misma cuenta, o partidas de cuentas distintas: se genera un comprobante con UNA LÍNEA POR
 *   PARTIDA, que revierte cada una con su mismo RUT, documento, centro de costo e ítem. Cada partida queda
 *   compensada con su línea de reverso (diferencia 0 en cada cuenta).
 * - Si hay diferencia (ej. corrección monetaria), el contador agrega las líneas que la registran; sin eso no se graba.
 * - Manda el plan de cuentas: el RUT solo distingue partidas en cuentas que exigen análisis por RUT.
 */

export interface PartidaCompensar {
  key: string;
  voucherId: string;
  lineIndex: number;
  voucherNumber: number;
  voucherDate: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  gloss?: string;
  documentRef?: string;
  auxiliaryRut?: string;
  auxiliaryName?: string;
}

export interface LineaComp {
  accountId: string; accountCode: string; accountName: string;
  debit: number; credit: number; gloss: string;
  auxiliaryRut?: string; auxiliaryName?: string; documentType?: string; documentRef?: string;
  costCenter?: string; expenseItem?: string; dueDate?: string; project?: string;
}

export interface PlanCompensacion {
  modo: 'SOLO_MARCAR' | 'COMPROBANTE';
  /** Suma Debe − Haber de las partidas marcadas (0 = cuadran solas). */
  diferencia: number;
  /** Lo que aún falta registrar con líneas manuales para dejar la compensación en 0. */
  falta: number;
  lineas: LineaComp[];
  /** Un pareo por cuenta: partidas originales + índices de sus líneas de reverso en el comprobante. */
  pareos: { accountId: string; partidas: PartidaCompensar[]; indicesNuevas: number[] }[];
  /** Cuentas y RUT distintos involucrados (para explicar al usuario). */
  grupos: number;
}

const limpiaRut = (r?: string) => String(r || '').replace(/[^0-9kK]/g, '').toUpperCase();

export function planCompensacion(
  partidas: PartidaCompensar[],
  cuentas: { id: string; requiereAuxiliarRUT?: boolean }[],
  originales: (p: PartidaCompensar) => Partial<LineaComp> | undefined,
  manuales: LineaComp[],
  glosa: string,
): PlanCompensacion {
  const exigeRut = (id: string) => Boolean(cuentas.find(c => c.id === id)?.requiereAuxiliarRUT);
  const grupos = new Set(partidas.map(p => `${p.accountId}|${exigeRut(p.accountId) ? limpiaRut(p.auxiliaryRut) : ''}`));
  const diferencia = Math.round(partidas.reduce((t, p) => t + (p.debit || 0) - (p.credit || 0), 0));
  const manualNeto = Math.round(manuales.reduce((t, l) => t + (l.debit || 0) - (l.credit || 0), 0));

  if (grupos.size <= 1 && diferencia === 0 && manuales.length === 0) {
    return { modo: 'SOLO_MARCAR', diferencia, falta: 0, lineas: [], pareos: [{ accountId: partidas[0]?.accountId || '', partidas, indicesNuevas: [] }], grupos: grupos.size };
  }

  // Comprobante: reverso de cada partida con su mismo análisis, más las líneas de diferencia del contador
  const lineas: LineaComp[] = [];
  const porCuenta = new Map<string, { partidas: PartidaCompensar[]; indicesNuevas: number[] }>();
  for (const p of partidas) {
    const o = originales(p) || {};
    const idx = lineas.length;
    lineas.push({
      accountId: p.accountId, accountCode: p.accountCode, accountName: p.accountName,
      debit: Math.round(p.credit || 0), credit: Math.round(p.debit || 0),
      gloss: glosa,
      ...(p.auxiliaryRut || o.auxiliaryRut ? { auxiliaryRut: p.auxiliaryRut || o.auxiliaryRut, auxiliaryName: p.auxiliaryName || o.auxiliaryName } : {}),
      ...(o.documentType ? { documentType: o.documentType } : {}),
      ...(p.documentRef || o.documentRef ? { documentRef: p.documentRef || o.documentRef } : {}),
      ...(o.costCenter ? { costCenter: o.costCenter } : {}),
      ...(o.expenseItem ? { expenseItem: o.expenseItem } : {}),
      ...(o.dueDate ? { dueDate: o.dueDate } : {}),
      ...(o.project ? { project: o.project } : {}),
    });
    const g = porCuenta.get(p.accountId) || { partidas: [], indicesNuevas: [] };
    g.partidas.push(p); g.indicesNuevas.push(idx);
    porCuenta.set(p.accountId, g);
  }
  for (const m of manuales) lineas.push({ ...m, debit: Math.round(m.debit || 0), credit: Math.round(m.credit || 0), gloss: m.gloss || glosa });

  return {
    modo: 'COMPROBANTE',
    diferencia,
    falta: diferencia - manualNeto,
    lineas,
    pareos: Array.from(porCuenta.entries()).map(([accountId, g]) => ({ accountId, ...g })),
    grupos: grupos.size,
  };
}
