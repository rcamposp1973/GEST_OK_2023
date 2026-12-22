/**
 * UPGRADE CONTABLE (reclasificación en el mismo comprobante).
 * Corrige la cuenta y/o el análisis de líneas ya contabilizadas SIN anular ni crear comprobantes:
 * montos y fechas no cambian, así que cada comprobante sigue cuadrado y la contabilidad se actualiza sola.
 *
 * Reglas del contador:
 * - Solo administrador del estudio con la empresa asignada; meses de los comprobantes abiertos.
 * - Manda el plan de cuentas: la línea queda con exactamente el análisis que exige la cuenta final
 *   (si falta algo, se pide; lo que la cuenta no exige se quita).
 * - Si una línea corregida está en un calce (compensación/pareo, conciliación bancaria), ese calce se deshace.
 *   Si el calce toca un mes cerrado (o una cartola cerrada), se BLOQUEA el lote completo hasta abrirlo.
 */

export interface FiltroUpgrade {
  cuentaId: string;            // cuenta de origen (obligatoria)
  desde: string;               // AAAA-MM
  hasta: string;               // AAAA-MM
  rut?: string;
  documento?: string;
  glosa?: string;
  centroCosto?: string;
  monto?: string;
  numeroComprobante?: string;
  tipoComprobante?: string;    // Ingreso | Egreso | Traspaso
}

/** Lo que se cambia. undefined = no se toca; '' = se quita (solo análisis). */
export interface CambiosUpgrade {
  cuentaId?: string;
  auxiliaryRut?: string; auxiliaryName?: string;
  documentType?: string; documentRef?: string;
  dueDate?: string;
  costCenter?: string; expenseItem?: string;
  gloss?: string;
}

export interface CuentaPlan {
  id: string; code: string; name: string; isImputable?: boolean;
  requiereAuxiliarRUT?: boolean; requiereCentroCosto?: boolean; requiereItemGasto?: boolean;
  requiereDocumento?: boolean; requiereVencimiento?: boolean;
}

export interface LineaUpgrade {
  voucherId: string; voucherNumber: number; date: string; period: string; type: string; origin?: string;
  lineIndex: number; antes: any; despues: any; faltan: string[];
}

export interface CalceAfectado {
  tipo: 'COMPENSACION' | 'CONCILIACION_BANCARIA';
  id: string;                  // id del pareo o de la conciliación
  lineaIdx?: number;           // índice del movimiento de cartola (conciliación)
  descripcion: string;
  periodos: string[];          // meses que toca el calce
  bloqueo?: string;            // motivo de bloqueo (mes o cartola cerrada)
  otroMes: boolean;            // toca un mes distinto a los del lote
}

const limpiaRut = (r?: string) => String(r || '').replace(/[^0-9kK]/g, '').toUpperCase();
const periodoDe = (v: any) => String(v.period || String(v.date || '').slice(0, 7));

/** Líneas candidatas: comprobantes vigentes de la cuenta de origen dentro del rango y con los filtros. */
export function lineasCandidatas(vouchers: any[], f: FiltroUpgrade) {
  const out: { v: any; l: any; i: number }[] = [];
  const q = (s?: string) => String(s || '').toLowerCase();
  for (const v of vouchers || []) {
    if (!v || v.status === 'Anulado' || v.anuladoAt) continue;
    const p = periodoDe(v);
    if ((f.desde && p < f.desde) || (f.hasta && p > f.hasta)) continue;
    if (f.numeroComprobante && String(v.voucherNumber) !== f.numeroComprobante.trim()) continue;
    if (f.tipoComprobante && v.type !== f.tipoComprobante) continue;
    (v.lines || []).forEach((l: any, i: number) => {
      if (l.accountId !== f.cuentaId) return;
      if (!(Number(l.debit) || 0) && !(Number(l.credit) || 0)) return;
      if (f.rut && limpiaRut(l.auxiliaryRut) !== limpiaRut(f.rut)) return;
      if (f.documento && !q(l.documentRef).includes(q(f.documento))) return;
      if (f.glosa && !(q(l.gloss).includes(q(f.glosa)) || q(v.gloss).includes(q(f.glosa)))) return;
      if (f.centroCosto && q(l.costCenter) !== q(f.centroCosto)) return;
      if (f.monto) { const m = f.monto.replace(/[^0-9]/g, ''); if (m && String(Math.round((Number(l.debit) || 0) + (Number(l.credit) || 0))) !== m) return; }
      out.push({ v, l, i });
    });
  }
  return out.sort((a, b) => String(a.v.date).localeCompare(String(b.v.date)) || a.v.voucherNumber - b.v.voucherNumber || a.i - b.i);
}

/** Aplica los cambios a una línea y la deja con exactamente el análisis que exige la cuenta final. */
export function aplicarCambios(l: any, c: CambiosUpgrade, plan: CuentaPlan[]): { linea: any; faltan: string[] } {
  const x: any = { ...l };
  if (c.cuentaId) {
    const a = plan.find(p => p.id === c.cuentaId);
    if (a) { x.accountId = a.id; x.accountCode = a.code; x.accountName = a.name; }
  }
  const set = (k: string, v: string | undefined) => { if (v === undefined) return; if (v === '') delete x[k]; else x[k] = v; };
  set('auxiliaryRut', c.auxiliaryRut);
  if (c.auxiliaryRut !== undefined) set('auxiliaryName', c.auxiliaryRut === '' ? '' : (c.auxiliaryName ?? x.auxiliaryName));
  set('documentType', c.documentType); set('documentRef', c.documentRef);
  set('dueDate', c.dueDate); set('costCenter', c.costCenter); set('expenseItem', c.expenseItem);
  if (c.gloss !== undefined && c.gloss.trim()) x.gloss = c.gloss.trim();

  const cuenta = plan.find(p => p.id === x.accountId);
  const faltan: string[] = [];
  if (cuenta) {
    if (!cuenta.requiereAuxiliarRUT) { delete x.auxiliaryRut; delete x.auxiliaryName; } else if (!x.auxiliaryRut) faltan.push('RUT');
    if (!cuenta.requiereCentroCosto) delete x.costCenter; else if (!x.costCenter) faltan.push('centro de costo');
    if (!cuenta.requiereItemGasto) delete x.expenseItem; else if (!x.expenseItem) faltan.push('ítem');
    if (!cuenta.requiereDocumento) { delete x.documentType; delete x.documentRef; } else if (!x.documentRef) faltan.push('documento');
    if (!cuenta.requiereVencimiento) delete x.dueDate; else if (!x.dueDate) faltan.push('vencimiento');
    if (cuenta.isImputable === false) faltan.push('cuenta imputable (la elegida es de grupo)');
  }
  return { linea: x, faltan };
}

const cambiaAlgo = (a: any, b: any) =>
  ['accountId', 'auxiliaryRut', 'documentType', 'documentRef', 'dueDate', 'costCenter', 'expenseItem', 'gloss']
    .some(k => String(a?.[k] ?? '') !== String(b?.[k] ?? ''));

export function armarLineas(cands: { v: any; l: any; i: number }[], c: CambiosUpgrade, plan: CuentaPlan[]): LineaUpgrade[] {
  return cands.map(({ v, l, i }) => {
    const { linea, faltan } = aplicarCambios(l, c, plan);
    return { voucherId: v.id, voucherNumber: v.voucherNumber, date: String(v.date || '').slice(0, 10), period: periodoDe(v), type: v.type, origin: v.origin, lineIndex: i, antes: l, despues: linea, faltan };
  }).filter(x => cambiaAlgo(x.antes, x.despues) || x.faltan.length);
}

/**
 * Calces que hay que deshacer porque tocan una línea corregida.
 * - Compensación/pareo: cualquier pareo que incluya la línea (voucherId + lineIndex).
 * - Conciliación bancaria: movimiento de cartola conciliado con el comprobante, si la línea corregida es la del banco.
 */
export function calcesAfectados(
  lineas: LineaUpgrade[], matches: any[], conciliaciones: any[], vouchers: any[],
  periodoCerrado: (p: string) => string | null,
): CalceAfectado[] {
  const out: CalceAfectado[] = [];
  const clave = new Set(lineas.map(l => `${l.voucherId}_${l.lineIndex}`));
  const mesesLote = new Set(lineas.map(l => l.period));
  const periodoVoucher = (id: string) => { const v = vouchers.find(x => x.id === id); return v ? periodoDe(v) : ''; };
  for (const m of matches || []) {
    if (!(m.matchedLines || []).some((r: any) => clave.has(`${r.voucherId}_${r.lineIndex}`))) continue;
    const periodos = Array.from(new Set([...(m.matchedLines || []).map((r: any) => r.voucherPeriod || periodoVoucher(r.voucherId)), String(m.fechaPareo || '').slice(0, 7)].filter(Boolean))).sort() as string[];
    const cerrado = periodos.map(p => periodoCerrado(p)).find(Boolean);
    out.push({
      tipo: 'COMPENSACION', id: m.id,
      descripcion: `Compensación en ${m.accountCode} ${m.accountName || ''} (${(m.matchedLines || []).length} partidas, comprobantes ${Array.from(new Set((m.matchedLines || []).map((r: any) => `#${r.voucherNumber}`))).join(', ')})`,
      periodos, bloqueo: cerrado || undefined, otroMes: periodos.some(p => !mesesLote.has(p)),
    });
  }
  // Conciliación bancaria: solo si la línea corregida es la de la cuenta del banco conciliada
  const lineasBanco = lineas.map(l => ({ l, cod: String(l.antes.accountCode || ''), id: String(l.antes.accountId || '') }));
  for (const r of conciliaciones || []) {
    (r.lines || []).forEach((bl: any, idx: number) => {
      if (bl.matchedStatus !== 'Conciliado' || !bl.matchedVoucherId) return;
      const toca = lineasBanco.some(x => x.l.voucherId === bl.matchedVoucherId && (x.id === r.bankAccountId || x.cod === r.bankAccountCode));
      if (!toca) return;
      const periodos = [String(r.period || '')].filter(Boolean);
      const bloqueo = r.cerrada ? `la cartola de ${r.bankAccountName || r.bankAccountCode} de ${r.period} está cerrada` : (periodos.map(p => periodoCerrado(p)).find(Boolean) || undefined);
      out.push({
        tipo: 'CONCILIACION_BANCARIA', id: r.id, lineaIdx: idx,
        descripcion: `Conciliación bancaria ${r.bankAccountCode} ${r.bankAccountName || ''} ${r.period}: movimiento del ${String(bl.date || '').split('-').reverse().join('/')} "${String(bl.description || '').slice(0, 60)}" por $${Math.round((Number(bl.charge) || 0) + (Number(bl.deposit) || 0)).toLocaleString('es-CL')}`,
        periodos, bloqueo, otroMes: periodos.some(p => !mesesLote.has(p)),
      });
    });
  }
  return out;
}

/** Motivos que impiden aplicar el lote (todo o nada). */
export function bloqueosDelLote(lineas: LineaUpgrade[], calces: CalceAfectado[], periodoCerrado: (p: string) => string | null): string[] {
  const b: string[] = [];
  for (const p of Array.from(new Set(lineas.map(l => l.period))).sort()) { const m = periodoCerrado(p); if (m) b.push(`Mes ${p} del lote: ${m}`); }
  const faltan = lineas.filter(l => l.faltan.length);
  if (faltan.length) b.push(`${faltan.length} línea(s) quedarían sin el análisis que exige la cuenta (${Array.from(new Set(faltan.flatMap(l => l.faltan))).join(', ')}).`);
  for (const c of calces) if (c.bloqueo) b.push(`${c.descripcion}: ${c.bloqueo}. Abra ese mes para continuar.`);
  return b;
}
