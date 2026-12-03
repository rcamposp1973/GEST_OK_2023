// TESORERÍA · Habilidades versionadas (nivel 1: propone; no concilia ni calza por su cuenta).
// Trabaja con lo que Gest_OK ya registra: conciliaciones bancarias (cartolas), comprobantes y calces del análisis de cuentas.
// Lo que propone se aplica en el módulo que corresponde, por una persona.
import type { ContextoRevision, Evidencia, Habilidad, Hallazgo } from '../nucleo/tipos';
import { comprobantesVigentes, componerCuenta, type LineaAnalisis } from '../../utils/analisisCuenta';
import { isDefaultBankAccount } from '../../utils/paymentAccountUtils';
import { isMatchingBankReconciliation } from '../../utils/bankReconciliationUtils';
import { finDeMes } from '../../utils/analisisMensual';
import { fechaCorta as fecha, nombreMes, pesos } from '../nucleo/formato';
const TOL = 1;
const MAX_EVIDENCIA = 12;
const DIAS_ANTIGUA = 90;

function base(h: Habilidad, sub: string, c: ContextoRevision): Pick<Hallazgo, 'habilidadId' | 'habilidadVersion' | 'clave'> {
  return { habilidadId: h.id, habilidadVersion: h.version, clave: `${h.id}|${c.periodo}|${sub}` };
}

/** Cuentas de banco: las marcadas para conciliar, las que reconoce el sistema y las que ya tienen cartolas. */
export function cuentasBanco(c: ContextoRevision): any[] {
  const conCartola = new Set((c.conciliaciones || []).map(r => r.bankAccountId));
  return c.accounts.filter(a => a.isImputable !== false && (isDefaultBankAccount(a) || conCartola.has(a.id)));
}

/** Saldo contable (debe − haber) de una cuenta al cierre del mes, desde la última apertura. */
export function saldoAlCierre(c: ContextoRevision, cuenta: any): number {
  let s = 0;
  for (const v of comprobantesVigentes(c.vouchers, finDeMes(c.periodo)))
    for (const l of v.lines || []) if (l.accountId === cuenta.id || (!l.accountId && l.accountCode === cuenta.code)) s += (Number(l.debit) || 0) - (Number(l.credit) || 0);
  return Math.round(s);
}

const movimientoEnMes = (c: ContextoRevision, cuenta: any) => c.vouchers.some(v => v.status !== 'Anulado'
  && (v.period || String(v.date || '').slice(0, 7)) === c.periodo
  && (v.lines || []).some((l: any) => l.accountId === cuenta.id && ((Number(l.debit) || 0) || (Number(l.credit) || 0))));

export const conciliacionDelMes = (c: ContextoRevision, cuenta: any) =>
  (c.conciliaciones || []).find(r => r.period === c.periodo && isMatchingBankReconciliation(r, cuenta));

/** Movimientos de la cartola del mes que nadie ha explicado (ni conciliados ni marcados "no corresponde"). */
export function pendientesCartola(r: any, periodo: string): any[] {
  return (r?.lines || []).filter((l: any) => (l.date || '').slice(0, 7) <= periodo && l.matchedStatus !== 'Conciliado' && l.matchedStatus !== 'No_Corresponde');
}

// 1 · Cartola sin explicar --------------------------------------------------------------------------------------
const cartola: Habilidad = {
  id: 'banco.pendientes', version: 1, agente: 'tesoreria', nombre: 'Movimientos de cartola sin explicar',
  descripcion: 'Por cada banco: si está la cartola del mes y qué cargos y abonos aún no tienen su comprobante.',
  ejecutar(c) {
    if (!c.conciliaciones) return [{ ...base(cartola, 'todas', c), estado: 'SIN_DATOS', titulo: 'No se pudieron leer las cartolas', detalle: 'Faltan las conciliaciones bancarias de la empresa.', cifras: [], evidencia: [], devolverA: 'tesoreria', modulo: 'conciliacionBancaria' }];
    const out: Hallazgo[] = [];
    for (const cta of cuentasBanco(c)) {
      const r = conciliacionDelMes(c, cta);
      const nombre = `${cta.code} ${cta.name}`;
      if (!r) {
        if (!movimientoEnMes(c, cta) && !saldoAlCierre(c, cta)) continue;
        out.push({ ...base(cartola, cta.id, c), estado: 'OBSERVACION', titulo: `${cta.name}: falta la cartola de ${nombreMes(c.periodo)}`, detalle: `La cuenta ${nombre} tiene saldo o movimiento y no hay cartola cargada para el mes.`, cifras: [{ etiqueta: 'Saldo en libros', valor: saldoAlCierre(c, cta), fuente: `Mayor cuenta ${cta.code}` }], evidencia: [{ tipo: 'CUENTA', ref: `Cuenta ${nombre}`, modulo: 'conciliacionBancaria' }], devolverA: 'tesoreria', modulo: 'conciliacionBancaria' });
        continue;
      }
      const pend = pendientesCartola(r, c.periodo);
      const cargos = Math.round(pend.reduce((s: number, l: any) => s + (Number(l.charge) || 0), 0));
      const abonos = Math.round(pend.reduce((s: number, l: any) => s + (Number(l.deposit) || 0), 0));
      out.push(pend.length
        ? {
          ...base(cartola, cta.id, c), estado: 'OBSERVACION', titulo: `${cta.name}: ${pend.length} movimiento(s) de la cartola sin explicar`,
          detalle: 'Cada uno necesita su comprobante o la marca "no corresponde" con su motivo. No se inventa el origen de un movimiento.',
          cifras: [{ cantidad: true, etiqueta: 'Movimientos sin explicar', valor: pend.length, fuente: 'Cartola del mes' }, { etiqueta: 'Cargos sin explicar', valor: cargos, fuente: 'Cartola del mes' }, { etiqueta: 'Abonos sin explicar', valor: abonos, fuente: 'Cartola del mes' }],
          evidencia: [...pend].sort((a: any, b: any) => Math.max(b.charge || 0, b.deposit || 0) - Math.max(a.charge || 0, a.deposit || 0)).slice(0, MAX_EVIDENCIA)
            .map((l: any): Evidencia => ({ tipo: 'CARTOLA', ref: `${fecha(l.date)} · ${String(l.description || '').slice(0, 60)} · ${l.charge ? 'cargo ' + pesos(l.charge) : 'abono ' + pesos(l.deposit)}`, modulo: 'conciliacionBancaria' })),
          devolverA: 'tesoreria', modulo: 'conciliacionBancaria',
        }
        : { ...base(cartola, cta.id, c), estado: 'OK', titulo: `${cta.name}: cartola explicada`, detalle: `Todos los movimientos de la cartola de ${nombreMes(c.periodo)} tienen su comprobante o su motivo.`, cifras: [{ cantidad: true, etiqueta: 'Movimientos de la cartola', valor: (r.lines || []).length, fuente: 'Cartola del mes' }], evidencia: [], devolverA: 'tesoreria', modulo: 'conciliacionBancaria' });
    }
    return out;
  },
};

// 2 y 3 · Clientes, proveedores y honorarios --------------------------------------------------------------------
function cuentasCorrientes(c: ContextoRevision) {
  const p = c.parametrosRcv || {};
  return ([['clientes', p.defaultCustomerAccountId, 1], ['proveedores', p.defaultSupplierAccountId, -1], ['honorarios', p.defaultHonorariosAccountId, -1]] as const)
    .map(([tipo, id, signo]) => ({ tipo, signo, cuenta: id ? c.accounts.find(a => a.id === id) : undefined }));
}

function abiertasDe(c: ContextoRevision, cuenta: any): LineaAnalisis[] {
  const comp = componerCuenta({ vouchers: c.vouchers, matches: c.pareos || [], accountId: cuenta.id, accountCode: cuenta.code, accountName: cuenta.name, corte: finDeMes(c.periodo) });
  return comp.lineas.filter(l => !l.matchId && (Math.round(l.debit) || Math.round(l.credit)));
}

const restarDias = (iso: string, dias: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - dias); return d.toISOString().slice(0, 10); };

const saldos: Habilidad = {
  id: 'saldos.auxiliares', version: 1, agente: 'tesoreria', nombre: 'Saldos de clientes y proveedores',
  descripcion: 'Partidas abiertas con más de 90 días, saldos al revés por RUT y partidas sin RUT en clientes, proveedores y honorarios.',
  ejecutar(c) {
    if (!c.pareos) return [{ ...base(saldos, 'todas', c), estado: 'SIN_DATOS', titulo: 'No se pudieron leer los calces', detalle: 'Faltan los calces del análisis de cuentas.', cifras: [], evidencia: [], devolverA: 'tesoreria', modulo: 'analisisCuentas' }];
    const out: Hallazgo[] = [];
    const corte = finDeMes(c.periodo), limite = restarDias(corte, DIAS_ANTIGUA);
    for (const { tipo, signo, cuenta } of cuentasCorrientes(c)) {
      if (!cuenta) {
        if (tipo !== 'honorarios') out.push({ ...base(saldos, tipo, c), estado: 'SIN_DATOS', titulo: `Falta la cuenta de ${tipo}`, detalle: `Define la cuenta de ${tipo} por defecto en los parámetros contables del RCV.`, cifras: [], evidencia: [], devolverA: 'tesoreria', modulo: 'rcvParams' });
        continue;
      }
      const ab = abiertasDe(c, cuenta);
      if (!ab.length) continue;
      const nombre = `${cuenta.code} ${cuenta.name}`;
      const ev = (ls: LineaAnalisis[]) => ls.slice(0, MAX_EVIDENCIA).map((l): Evidencia => ({ tipo: 'COMPROBANTE', ref: `N° ${l.voucherNumber} del ${fecha(l.voucherDate)} · ${l.auxiliaryName || l.auxiliaryRut || 'sin RUT'}${l.documentRef ? ' · doc ' + l.documentRef : ''} · ${pesos(l.debit - l.credit)}`, modulo: 'analisisCuentas' }));
      // Antiguas
      const antiguas = ab.filter(l => (l.voucherDate || '') < limite).sort((a, b) => Math.abs(b.debit - b.credit) - Math.abs(a.debit - a.credit));
      if (antiguas.length) out.push({
        ...base(saldos, `${tipo}|antiguas`, c), estado: 'OBSERVACION', titulo: `${cuenta.name}: ${antiguas.length} partida(s) abierta(s) con más de ${DIAS_ANTIGUA} días`,
        detalle: tipo === 'clientes' ? 'Revisa si están cobradas sin calzar, si hay que cobrarlas o si corresponde evaluar su incobrabilidad.' : 'Revisa si están pagadas sin calzar o si siguen pendientes de pago.',
        cifras: [{ cantidad: true, etiqueta: 'Partidas', valor: antiguas.length, fuente: `Análisis cuenta ${cuenta.code}` }, { etiqueta: 'Saldo de esas partidas', valor: Math.round(antiguas.reduce((s, l) => s + l.debit - l.credit, 0)), fuente: `Análisis cuenta ${cuenta.code}` }],
        evidencia: ev(antiguas), devolverA: 'tesoreria', modulo: 'analisisCuentas',
      });
      // Saldos al revés por RUT
      const porRut = new Map<string, { nombre: string; saldo: number }>();
      ab.forEach(l => { if (!l.auxiliaryRut) return; const x = porRut.get(l.auxiliaryRut) || { nombre: l.auxiliaryName || l.auxiliaryRut, saldo: 0 }; x.saldo += l.debit - l.credit; porRut.set(l.auxiliaryRut, x); });
      const reves = [...porRut.entries()].filter(([, x]) => Math.round(x.saldo) * signo < -TOL).sort((a, b) => Math.abs(b[1].saldo) - Math.abs(a[1].saldo));
      if (reves.length) out.push({
        ...base(saldos, `${tipo}|reves`, c), estado: 'OBSERVACION', titulo: `${cuenta.name}: ${reves.length} RUT con saldo al revés`,
        detalle: tipo === 'clientes' ? 'Clientes con saldo acreedor: puede ser un pago anticipado, un pago duplicado o una factura no registrada.' : 'Saldo deudor: puede ser un anticipo, un pago duplicado o una factura no registrada.',
        cifras: [{ cantidad: true, etiqueta: 'RUT con saldo al revés', valor: reves.length, fuente: `Análisis cuenta ${cuenta.code}` }],
        evidencia: reves.slice(0, MAX_EVIDENCIA).map(([rut, x]): Evidencia => ({ tipo: 'CUENTA', ref: `${x.nombre} (${rut}) · ${pesos(x.saldo)}`, modulo: 'analisisAuxiliares' })),
        devolverA: 'tesoreria', modulo: 'analisisAuxiliares',
      });
      // Sin RUT
      const sinRut = ab.filter(l => !l.auxiliaryRut);
      if (sinRut.length) out.push({
        ...base(saldos, `${tipo}|sinrut`, c), estado: 'OBSERVACION', titulo: `${cuenta.name}: ${sinRut.length} partida(s) abierta(s) sin RUT`,
        detalle: `Sin RUT no se puede saber a quién se le debe o quién debe. Completa el auxiliar en el comprobante (cuenta ${nombre}).`,
        cifras: [{ cantidad: true, etiqueta: 'Partidas sin RUT', valor: sinRut.length, fuente: `Análisis cuenta ${cuenta.code}` }],
        evidencia: ev(sinRut), devolverA: 'registro', modulo: 'analisisCuentas',
      });
    }
    return out;
  },
};

/** Calces que una persona puede confirmar: mismo RUT y mismo monto, uno al debe y otro al haber, sin otra pareja posible. */
export function calcesPosibles(lineas: LineaAnalisis[]): { cargo: LineaAnalisis; abono: LineaAnalisis; monto: number }[] {
  const grupos = new Map<string, { d: LineaAnalisis[]; c: LineaAnalisis[] }>();
  for (const l of lineas) {
    if (!l.auxiliaryRut) continue;
    const d = Math.round(l.debit), cr = Math.round(l.credit);
    if (d > 0 && !cr) { const k = `${l.auxiliaryRut}|${d}`; const g = grupos.get(k) || { d: [], c: [] }; g.d.push(l); grupos.set(k, g); }
    if (cr > 0 && !d) { const k = `${l.auxiliaryRut}|${cr}`; const g = grupos.get(k) || { d: [], c: [] }; g.c.push(l); grupos.set(k, g); }
  }
  const out: { cargo: LineaAnalisis; abono: LineaAnalisis; monto: number }[] = [];
  grupos.forEach((g, k) => { if (g.d.length === 1 && g.c.length === 1) out.push({ cargo: g.d[0], abono: g.c[0], monto: Number(k.split('|')[1]) }); });
  return out.sort((a, b) => b.monto - a.monto);
}

const calces: Habilidad = {
  id: 'calce.sugerido', version: 1, agente: 'tesoreria', nombre: 'Calces sugeridos',
  descripcion: 'Partidas abiertas del mismo RUT y el mismo monto, una al debe y otra al haber, con una sola pareja posible. Se confirman en el análisis de cuentas.',
  ejecutar(c) {
    if (!c.pareos) return [];
    const out: Hallazgo[] = [];
    for (const { tipo, cuenta } of cuentasCorrientes(c)) {
      if (!cuenta) continue;
      const pos = calcesPosibles(abiertasDe(c, cuenta));
      if (!pos.length) continue;
      out.push({
        ...base(calces, tipo, c), estado: 'OBSERVACION', titulo: `${cuenta.name}: ${pos.length} calce(s) posible(s)`,
        detalle: 'Propuesta para confirmar en el análisis de cuentas. Mismo RUT y mismo monto no siempre es el mismo documento: revisa antes de calzar.',
        cifras: [{ cantidad: true, etiqueta: 'Calces posibles', valor: pos.length, fuente: `Análisis cuenta ${cuenta.code}` }, { etiqueta: 'Monto que se calzaría', valor: pos.reduce((s, x) => s + x.monto, 0), fuente: `Análisis cuenta ${cuenta.code}` }],
        evidencia: pos.slice(0, MAX_EVIDENCIA).map((x): Evidencia => ({ tipo: 'COMPROBANTE', ref: `${x.cargo.auxiliaryName || x.cargo.auxiliaryRut}: N° ${x.cargo.voucherNumber} (${fecha(x.cargo.voucherDate)}) con N° ${x.abono.voucherNumber} (${fecha(x.abono.voucherDate)}) por ${pesos(x.monto)}`, modulo: 'analisisCuentas' })),
        devolverA: 'tesoreria', modulo: 'analisisCuentas',
      });
    }
    return out;
  },
};

export const HABILIDADES_TESORERIA: Habilidad[] = [cartola, saldos, calces];
