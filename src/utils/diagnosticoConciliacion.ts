// Diagnóstico mes a mes de la conciliación bancaria de una cuenta: en qué mes nace el descuadre y por qué.
// Solo lee: no cambia cartolas ni comprobantes.
import type { BankStatementLine, Voucher } from '../types';
import { calculateReconciliationMath } from './bankReconciliationUtils';
import { comprobantesVigentes, finDeMes } from './analisisCuenta';

export interface FilaDiagnostico {
  periodo: string;
  tieneCartola: boolean;
  cartolaInicial: number; cargos: number; abonos: number; cartolaFinal: number;
  saltoSaldo: number;        // saldo inicial del mes − saldo final del mes anterior (debe ser 0)
  descuadreMovs: number;     // inicial + abonos − cargos − final (debe ser 0)
  libroDebe: number; libroHaber: number; libroSaldo: number;
  diferencia: number;        // descuadre de la conciliación al cierre del mes
  cambio: number;            // cuánto cambió el descuadre respecto del mes anterior
  pendCartola: number;       // movimientos de la cartola del mes sin conciliar
  lineasApertura: { fecha: string; glosa: string; monto: number }[];
  duplicados: number;        // movimientos repetidos (misma fecha y monto) en el mes
  descuadrados: { numero: any; efecto: number }[];          // comprobantes descuadrados del mes que tocan el banco (el Balance los excluye)
  fechaFueraDePeriodo: { numero: any; fecha: string; periodo: string; monto: number }[]; // comprobantes del banco con fecha de otro mes
  lineasEnOtroMes: number;   // movimientos guardados en la cartola de este mes con fecha de otro mes
}

const r0 = (n: number) => Math.round(n || 0);
const sumaMes = (p: string) => (d: string) => String(d || '').slice(0, 7) === p;

export function diagnosticarConciliacion(p: {
  recs: { period: string; bankInitialBalance?: number; bankFinalBalance?: number; lines?: BankStatementLine[] }[];
  lineas: (BankStatementLine & { period?: string })[];
  movLibros: any[];          // allBankVouchers de la pantalla
  vouchers: Voucher[];
  cuenta: { id: string; code?: string };
  hasta: string;             // AAAA-MM
}): FilaDiagnostico[] {
  const periodosCartola = p.lineas.map(l => String(l.date || l.period || '').slice(0, 7)).filter(x => /^\d{4}-\d{2}$/.test(x));
  const periodosRec = p.recs.map(r => String(r.period || '')).filter(x => /^\d{4}-\d{2}$/.test(x));
  const desde = [...periodosCartola, ...periodosRec].filter(x => x >= '2000-01' && x <= p.hasta).sort()[0];
  if (!desde || !/^\d{4}-\d{2}$/.test(p.hasta)) return [];
  const meses: string[] = [];
  // Máximo 10 años de meses: nunca un ciclo sin fin, aunque lleguen datos raros
  for (let [y, m] = desde.split('-').map(Number), n = 0; n < 120 && `${y}-${String(m).padStart(2, '0')}` <= p.hasta; n++, m === 12 ? (y++, m = 1) : m++) meses.push(`${y}-${String(m).padStart(2, '0')}`);

  const esCuenta = (l: any) => l.accountId === p.cuenta.id || (p.cuenta.code && l.accountCode === p.cuenta.code);
  const saldoLibro = (per: string) => {
    let s = 0;
    comprobantesVigentes(p.vouchers, finDeMes(per)).forEach(v => {
      if (v.status === 'Anulado') return;
      if ((v.period || String(v.date || '').slice(0, 7)) > per) return;
      v.lines.forEach(l => { if (esCuenta(l)) s += (l.debit || 0) - (l.credit || 0); });
    });
    return r0(s);
  };

  const filas: FilaDiagnostico[] = [];
  let prev: FilaDiagnostico | null = null;
  for (const per of meses) {
    const rec = p.recs.find(r => r.period === per);
    const lin = p.lineas.filter(l => sumaMes(per)(l.date || l.period || ''));
    const cargos = r0(lin.reduce((s, l) => s + (l.charge || 0), 0));
    const abonos = r0(lin.reduce((s, l) => s + (l.deposit || 0), 0));
    const cartolaInicial = r0(rec?.bankInitialBalance ?? prev?.cartolaFinal ?? 0);
    const cartolaFinal = r0(rec?.bankFinalBalance ?? (cartolaInicial + abonos - cargos));
    let libroDebe = 0, libroHaber = 0;
    p.vouchers.forEach(v => {
      if (v.status === 'Anulado' || (v.period || String(v.date || '').slice(0, 7)) !== per) return;
      v.lines.forEach(l => { if (esCuenta(l)) { libroDebe += l.debit || 0; libroHaber += l.credit || 0; } });
    });
    const libroSaldo = saldoLibro(per);
    const descuadrados: { numero: any; efecto: number }[] = [];
    const fechaFueraDePeriodo: { numero: any; fecha: string; periodo: string; monto: number }[] = [];
    p.vouchers.forEach(v => {
      if (v.status === 'Anulado' || (v.period || String(v.date || '').slice(0, 7)) !== per) return;
      const lb = v.lines.filter(esCuenta);
      if (!lb.length) return;
      const efecto = r0(lb.reduce((s, l) => s + (l.debit || 0) - (l.credit || 0), 0));
      const deb = v.lines.reduce((s, l) => s + (Number(l.debit) || 0), 0), cre = v.lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
      if (Math.abs(deb - cre) > 0.01) descuadrados.push({ numero: (v as any).voucherNumber, efecto });
      const mesFecha = String(v.date || '').slice(0, 7);
      if (v.period && /^\d{4}-\d{2}$/.test(mesFecha) && mesFecha !== v.period) fechaFueraDePeriodo.push({ numero: (v as any).voucherNumber, fecha: String(v.date), periodo: v.period, monto: efecto });
    });
    const lineasEnOtroMes = (rec?.lines || []).filter(l => l.date && String(l.date).slice(0, 7) !== per).length;
    const m = calculateReconciliationMath(p.lineas, p.movLibros, cartolaInicial, cartolaFinal, libroSaldo, per) as any;
    const diferencia = r0(m.difference);
    const vistos = new Map<string, number>();
    // Repetido = misma fecha, monto, glosa y N° de documento (tramos de una misma transferencia tienen N° distinto)
    lin.forEach(l => { const k = `${l.date}|${r0(l.charge || 0)}|${r0(l.deposit || 0)}|${String(l.description || '').trim().toUpperCase()}|${String(l.documentNumber || '').trim()}`; vistos.set(k, (vistos.get(k) || 0) + 1); });
    const fila: FilaDiagnostico = {
      periodo: per, tieneCartola: !!rec || lin.length > 0,
      cartolaInicial, cargos, abonos, cartolaFinal,
      saltoSaldo: prev ? cartolaInicial - prev.cartolaFinal : 0,
      descuadreMovs: cartolaInicial + abonos - cargos - cartolaFinal,
      libroDebe: r0(libroDebe), libroHaber: r0(libroHaber), libroSaldo,
      diferencia, cambio: prev ? diferencia - prev.diferencia : diferencia,
      pendCartola: lin.filter(l => l.matchedStatus !== 'Conciliado' && l.matchedStatus !== 'No_Corresponde').length,
      lineasApertura: lin.filter(l => /apertura|saldo\s+(inicial|anterior)/i.test(l.description || ''))
        .map(l => ({ fecha: l.date, glosa: l.description || '', monto: r0((l.deposit || 0) - (l.charge || 0)) })),
      duplicados: [...vistos.values()].reduce((s, n) => s + (n > 1 ? n - 1 : 0), 0),
      descuadrados, fechaFueraDePeriodo, lineasEnOtroMes,
    };
    filas.push(fila);
    prev = fila;
  }
  return filas;
}

/** Conclusiones en palabras simples, a partir de las filas. */
export function conclusionesDiagnostico(f: FilaDiagnostico[]): string[] {
  const out: string[] = [];
  const pesos = (n: number) => `$${Math.abs(n).toLocaleString('es-CL')}`;
  const mes = (per: string) => `${per.slice(5, 7)}/${per.slice(0, 4)}`;
  const primero = f.find(x => Math.abs(x.diferencia) > 1);
  if (!primero) { out.push('La conciliación cuadra en todos los meses revisados.'); return out; }
  out.push(`El descuadre aparece por primera vez en ${mes(primero.periodo)}: ${pesos(primero.diferencia)}.`);
  f.filter(x => Math.abs(x.cambio) > 1 && x !== primero).forEach(x => out.push(`En ${mes(x.periodo)} el descuadre cambia en ${x.cambio > 0 ? '+' : '-'}${pesos(x.cambio)}.`));
  f.filter(x => Math.abs(x.saltoSaldo) > 1).forEach(x => out.push(`${mes(x.periodo)}: el saldo inicial de la cartola no es igual al saldo final del mes anterior (diferencia ${pesos(x.saltoSaldo)}). Revisa el saldo inicial de ese mes.`));
  f.filter(x => Math.abs(x.descuadreMovs) > 1).forEach(x => out.push(`${mes(x.periodo)}: el saldo final escrito no cuadra con el inicial más los movimientos (diferencia ${pesos(x.descuadreMovs)}). Puede faltar o sobrar un movimiento de la cartola.`));
  // La apertura cargada como movimiento es correcta cuando la contabilidad nace ese mes (saldo inicial en cero).
  // Solo se avisa si además hay saldo inicial: ahí se contaría dos veces.
  f.forEach(x => { if (x.cartolaInicial !== 0) x.lineasApertura.forEach(a => out.push(`${mes(x.periodo)}: la cartola tiene saldo inicial ${pesos(x.cartolaInicial)} y además un movimiento "${a.glosa}" por ${pesos(a.monto)}: la apertura se estaría contando dos veces.`)); });
  // Repetidos: solo si el mes no cuadra (saldo inicial + movimientos ≠ saldo final). Si cuadra, son movimientos reales.
  f.filter(x => x.duplicados > 0 && Math.abs(x.descuadreMovs) > 1).forEach(x => out.push(`${mes(x.periodo)}: ${x.duplicados} movimiento(s) repetido(s) (misma fecha y monto). Revísalos con el filtro "Posibles Duplicados".`));
  f.filter(x => x.descuadrados.length).forEach(x => out.push(`${mes(x.periodo)}: ${x.descuadrados.length} comprobante(s) descuadrado(s) tocan el banco (N° ${x.descuadrados.map(d => d.numero).join(', ')}; efecto ${pesos(x.descuadrados.reduce((s, d) => s + d.efecto, 0))}). El Balance los excluye y la conciliación no: por eso sus saldos del banco no coinciden. Hay que corregirlos.`));
  f.filter(x => x.fechaFueraDePeriodo.length).forEach(x => out.push(`${mes(x.periodo)}: ${x.fechaFueraDePeriodo.length} comprobante(s) del banco con período ${mes(x.periodo)} pero fecha de otro mes (ej.: N° ${x.fechaFueraDePeriodo.slice(0, 5).map(d => `${d.numero} del ${d.fecha.split('-').reverse().join('/')}`).join(', ')}). En la conciliación de ${mes(x.periodo)} aparecen como pendientes aunque el banco los muestre al mes siguiente.`));
  f.filter(x => x.lineasEnOtroMes > 0).forEach(x => out.push(`${mes(x.periodo)}: la cartola guardada de este mes tiene ${x.lineasEnOtroMes} movimiento(s) con fecha de otro mes.`));
  f.filter(x => x.tieneCartola && x.cartolaFinal === x.cartolaInicial && x.cargos === 0 && x.abonos === 0 && x.lineasEnOtroMes === 0).forEach(x => out.push(`${mes(x.periodo)}: no tiene movimientos de cartola cargados.`));
  return out;
}

export interface CausaDescuadre { tipo: string; detalle: string; monto: number }

/**
 * Busca qué explica el descuadre de un mes:
 *  - movimientos de cartola conciliados con un comprobante que no existe o está anulado;
 *  - conciliaciones donde el monto de la cartola no es igual al monto del banco en el comprobante;
 *  - un mismo comprobante conciliado con movimientos que suman más (o menos) que él;
 *  - partidas pendientes (cartola o libros) por el mismo monto del descuadre.
 */
export function buscarCausasDescuadre(p: {
  lineas: BankStatementLine[];
  movLibros: { voucher: any; debit: number; credit: number; date: string; period: string; isMatchedInCurrent?: boolean; isMatchedInOther?: boolean }[];
  vouchers: Voucher[];
  cuenta: { id: string; code?: string };
  periodo: string;
  diferencia: number;
}): CausaDescuadre[] {
  const fin = finDeMes(p.periodo);
  const pesos = (n: number) => `$${Math.abs(Math.round(n)).toLocaleString('es-CL')}`;
  const fCL = (d: string) => String(d || '').slice(0, 10).split('-').reverse().join('/');
  const esCuenta = (l: any) => l.accountId === p.cuenta.id || (p.cuenta.code && l.accountCode === p.cuenta.code);
  const porId = new Map(p.vouchers.map(v => [v.id, v]));
  const out: CausaDescuadre[] = [];
  const hasta = p.lineas.filter(l => String(l.date || '') <= fin);

  // Conciliados agrupados por comprobante
  const grupos = new Map<string, BankStatementLine[]>();
  hasta.filter(l => l.matchedStatus === 'Conciliado' && l.matchedVoucherId).forEach(l => {
    const k = String(l.matchedVoucherId); grupos.set(k, [...(grupos.get(k) || []), l]);
  });
  grupos.forEach((ls, vid) => {
    const montoCartola = Math.round(ls.reduce((s, l) => s + (l.deposit || 0) - (l.charge || 0), 0));
    const v: any = porId.get(vid);
    const ref = ls.map(l => `${fCL(l.date)} ${l.description || ''}`.trim()).slice(0, 2).join(' · ');
    if (!v || v.status === 'Anulado') {
      out.push({ tipo: 'Conciliado con comprobante inexistente o anulado', detalle: `${ref}${ls[0].matchedVoucherNumber ? ` (N° ${ls[0].matchedVoucherNumber})` : ''}`, monto: montoCartola });
      return;
    }
    const montoLibro = Math.round((v.lines || []).filter(esCuenta).reduce((s: number, l: any) => s + (l.debit || 0) - (l.credit || 0), 0));
    if (montoLibro !== montoCartola) {
      out.push({ tipo: ls.length > 1 ? 'Comprobante conciliado con varios movimientos que no suman lo mismo' : 'Conciliación con montos distintos',
        detalle: `N° ${v.voucherNumber} (${fCL(v.date)}): banco en el comprobante ${pesos(montoLibro)} · cartola ${pesos(montoCartola)} — ${ref}`, monto: montoCartola - montoLibro });
    }
  });

  // Pendientes por el mismo monto del descuadre
  const dif = Math.abs(Math.round(p.diferencia));
  if (dif > 0) {
    hasta.filter(l => l.matchedStatus !== 'Conciliado' && l.matchedStatus !== 'No_Corresponde' && Math.abs(Math.round((l.deposit || 0) - (l.charge || 0))) === dif)
      .forEach(l => out.push({ tipo: 'Movimiento de cartola pendiente por el mismo monto', detalle: `${fCL(l.date)} ${l.description || ''}`, monto: (l.deposit || 0) - (l.charge || 0) }));
    p.movLibros.filter(b => b.period <= p.periodo && !b.isMatchedInCurrent && !b.isMatchedInOther && Math.abs(Math.round(b.debit - b.credit)) === dif)
      .forEach(b => out.push({ tipo: 'Comprobante pendiente por el mismo monto', detalle: `N° ${b.voucher?.voucherNumber} (${fCL(b.date)}) ${b.voucher?.gloss || ''}`.trim(), monto: b.debit - b.credit }));
  }
  return out;
}
