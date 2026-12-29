// TESORERÍA · Habilidades versionadas (nivel 1: propone; no concilia ni calza por su cuenta).
// Trabaja con lo que Gest_OK ya registra: conciliaciones bancarias (cartolas), comprobantes y calces del análisis de cuentas.
// Lo que propone se aplica en el módulo que corresponde, por una persona. Aprende de lo que el contador descarta.
import type { ContextoRevision, Evidencia, Habilidad, Hallazgo } from '../nucleo/tipos';
import { comprobantesVigentes, componerCuenta, type LineaAnalisis } from '../../utils/analisisCuenta';
import { isDefaultBankAccount } from '../../utils/paymentAccountUtils';
import { isMatchingBankReconciliation } from '../../utils/bankReconciliationUtils';
import { classifyMovement } from '../../utils/bankMovementClassifier';
import { finDeMes } from '../../utils/analisisMensual';
import { fechaCorta as fecha, nombreMes, pesos } from '../nucleo/formato';
import { notaDescartados, separarDescartados } from '../nucleo/aprendizaje';

const TOL = 1;
export const MAX_EVIDENCIA = 60;
const DIAS_ANTIGUA = 90;

function base(h: Habilidad, sub: string, c: ContextoRevision): Pick<Hallazgo, 'habilidadId' | 'habilidadVersion' | 'clave'> {
  return { habilidadId: h.id, habilidadVersion: h.version, clave: `${h.id}|${c.periodo}|${sub}` };
}

/** Cuentas de banco: las marcadas para conciliar, las que reconoce el sistema y las que ya tienen cartolas. */
export function cuentasBanco(c: ContextoRevision): any[] {
  const conCartola = new Set((c.conciliaciones || []).map(r => r.bankAccountId));
  return c.accounts.filter(a => a.isImputable !== false && (isDefaultBankAccount(a) || conCartola.has(a.id)));
}

/** Saldo contable (debe − haber) de una cuenta al cierre del mes, desde la última apertura (igual que el libro mayor). */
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

/** La conciliación existe pero no tiene la cartola cargada (sin líneas y sin saldo de cartola). */
export const conciliacionSinCartola = (r: any) => !(r?.lines || []).length && !Number(r?.bankFinalBalance);

/** Movimientos de la cartola del mes que nadie ha explicado (ni conciliados ni marcados "no corresponde"). */
export function pendientesCartola(r: any, periodo: string): any[] {
  return (r?.lines || []).filter((l: any) => (l.date || '').slice(0, 7) <= periodo && l.matchedStatus !== 'Conciliado' && l.matchedStatus !== 'No_Corresponde');
}
const claveCartola = (ctaId: string, l: any) => `${ctaId}|${l.date}|${Math.round(l.charge || 0)}|${Math.round(l.deposit || 0)}|${String(l.description || '').trim().toUpperCase().slice(0, 40)}`;

// 1 · Cartola sin explicar, con la cuenta que propone el clasificador de la conciliación -------------------------
const cartola: Habilidad = {
  id: 'banco.pendientes', version: 2, agente: 'cuadrador', nombre: 'Movimientos de cartola sin explicar',
  descripcion: 'Por cada banco: si está la cartola del mes, qué cargos y abonos aún no tienen comprobante y qué cuenta propone el sistema para cada uno (reglas guardadas, RUT de la glosa, historial y diccionario).',
  ejecutar(c) {
    if (!c.conciliaciones) return [{ ...base(cartola, 'todas', c), estado: 'SIN_DATOS', titulo: 'No se pudieron leer las cartolas', detalle: 'Faltan las conciliaciones bancarias de la empresa.', cifras: [], evidencia: [], devolverA: 'cuadrador', modulo: 'conciliacionBancaria' }];
    const out: Hallazgo[] = [];
    for (const cta of cuentasBanco(c)) {
      const r = conciliacionDelMes(c, cta);
      const nombre = `${cta.code} ${cta.name}`;
      if (!r || conciliacionSinCartola(r)) {
        if (!movimientoEnMes(c, cta) && !saldoAlCierre(c, cta)) continue;
        out.push({ ...base(cartola, cta.id, c), estado: 'OBSERVACION', titulo: `${cta.name}: falta la cartola de ${nombreMes(c.periodo)}`, detalle: r ? `La conciliación de ${nombreMes(c.periodo)} está creada pero sin cartola cargada.` : `La cuenta ${nombre} tiene saldo o movimiento y no hay cartola cargada para el mes.`, cifras: [{ etiqueta: 'Saldo en libros', valor: saldoAlCierre(c, cta), fuente: `Mayor cuenta ${cta.code}` }], evidencia: [{ tipo: 'CUENTA', ref: `Cuenta ${nombre}`, modulo: 'conciliacionBancaria' }], devolverA: 'cuadrador', modulo: 'conciliacionBancaria' });
        continue;
      }
      const { vigentes: pend, descartados } = separarDescartados(c, cartola.id, pendientesCartola(r, c.periodo), l => claveCartola(cta.id, l));
      const cargos = Math.round(pend.reduce((s: number, l: any) => s + (Number(l.charge) || 0), 0));
      const abonos = Math.round(pend.reduce((s: number, l: any) => s + (Number(l.deposit) || 0), 0));
      if (!pend.length) {
        out.push({ ...base(cartola, cta.id, c), estado: 'OK', titulo: `${cta.name}: cartola explicada`, detalle: `Todos los movimientos de la cartola de ${nombreMes(c.periodo)} tienen su comprobante o su motivo.${notaDescartados(descartados.length)}`, cifras: [{ cantidad: true, etiqueta: 'Movimientos de la cartola', valor: (r.lines || []).length, fuente: 'Cartola del mes' }], evidencia: [], devolverA: 'cuadrador', modulo: 'conciliacionBancaria' });
        continue;
      }
      const propuesta = (l: any) => {
        try { return classifyMovement(l, { accounts: c.accounts, vouchers: c.vouchers, rules: c.reglasGlosa || [], bankAccountId: cta.id, auxiliaries: c.auxiliares || [] }); } catch { return null; }
      };
      let conPropuesta = 0;
      const evidencia = [...pend].sort((a: any, b: any) => Math.max(b.charge || 0, b.deposit || 0) - Math.max(a.charge || 0, a.deposit || 0)).slice(0, MAX_EVIDENCIA)
        .map((l: any): Evidencia => {
          const p = propuesta(l);
          if (p) conPropuesta++;
          const fuente = p ? (p.source === 'REGLA' ? 'regla guardada' : p.source === 'RUT' ? 'RUT en la glosa' : p.source === 'HISTORIAL' ? 'historial' : 'diccionario') : '';
          const sugerencia = p ? ` → ${p.accountCode} ${p.accountName} (${fuente}${p.level === 'VERDE' ? ', segura' : p.level === 'AMARILLO' ? ', revisar' : ', dudosa'})` : ' → sin propuesta: decide tú';
          return { tipo: 'CARTOLA', ref: `${fecha(l.date)} · ${String(l.description || '').slice(0, 50)} · ${l.charge ? 'cargo ' + pesos(l.charge) : 'abono ' + pesos(l.deposit)}${sugerencia}`, modulo: 'conciliacionBancaria', clave: claveCartola(cta.id, l) };
        });
      out.push({
        ...base(cartola, cta.id, c), estado: 'OBSERVACION', titulo: `${cta.name}: ${pend.length} movimiento(s) de la cartola sin explicar`,
        detalle: `Cada uno necesita su comprobante o la marca "no corresponde" con su motivo. ${conPropuesta ? `El sistema propone cuenta para ${conPropuesta}; se confirman en la Bandeja de la conciliación.` : 'El sistema no encontró propuesta: no se inventa el origen de un movimiento.'}${notaDescartados(descartados.length)}`,
        cifras: [{ cantidad: true, etiqueta: 'Movimientos sin explicar', valor: pend.length, fuente: 'Cartola del mes' }, { etiqueta: 'Cargos sin explicar', valor: cargos, fuente: 'Cartola del mes' }, { etiqueta: 'Abonos sin explicar', valor: abonos, fuente: 'Cartola del mes' }],
        evidencia, devolverA: 'cuadrador', modulo: 'conciliacionBancaria',
      });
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

/** RUT genéricos que no identifican a una persona (VARIOS, 66.666.666-6, 55.555.555-5, …). */
export function esRutGenerico(rut?: string, nombre?: string): boolean {
  if (/^(varios|otros|generico|genérico|sin rut|sin nombre)\b/i.test(String(nombre || '').trim())) return true;
  const cuerpo = String(rut || '').replace(/[^0-9kK]/g, '').slice(0, -1);
  if (!cuerpo) return false;
  if (Number(cuerpo) < 1000) return true;
  return /^(\d)\1{6,}$/.test(cuerpo);
}

const restarDias = (iso: string, dias: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - dias); return d.toISOString().slice(0, 10); };
const claveLinea = (l: LineaAnalisis) => `${l.voucherId}:${l.lineIndex}`;

const saldos: Habilidad = {
  id: 'saldos.auxiliares', version: 2, agente: 'cuadrador', nombre: 'Saldos de clientes y proveedores',
  descripcion: 'Partidas abiertas con más de 90 días (resumidas por RUT), saldos al revés por RUT, partidas sin RUT y RUT genéricos, en clientes, proveedores y honorarios.',
  ejecutar(c) {
    if (!c.pareos) return [{ ...base(saldos, 'todas', c), estado: 'SIN_DATOS', titulo: 'No se pudieron leer los calces', detalle: 'Faltan los calces del análisis de cuentas.', cifras: [], evidencia: [], devolverA: 'cuadrador', modulo: 'analisisCuentas' }];
    const out: Hallazgo[] = [];
    const corte = finDeMes(c.periodo), limite = restarDias(corte, DIAS_ANTIGUA);
    for (const { tipo, signo, cuenta } of cuentasCorrientes(c)) {
      if (!cuenta) {
        if (tipo !== 'honorarios') out.push({ ...base(saldos, tipo, c), estado: 'SIN_DATOS', titulo: `Falta la cuenta de ${tipo}`, detalle: `Define la cuenta de ${tipo} por defecto en los parámetros contables del RCV.`, cifras: [], evidencia: [], devolverA: 'cuadrador', modulo: 'rcvParams' });
        continue;
      }
      const todas = abiertasDe(c, cuenta);
      if (!todas.length) continue;
      const nombre = `${cuenta.code} ${cuenta.name}`;
      const genericas = todas.filter(l => esRutGenerico(l.auxiliaryRut, l.auxiliaryName));
      const ab = todas.filter(l => !esRutGenerico(l.auxiliaryRut, l.auxiliaryName));

      // Antiguas, resumidas por RUT (las del mismo RUT se miran juntas)
      const { vigentes: antiguas, descartados: dAnt } = separarDescartados(c, saldos.id, ab.filter(l => (l.voucherDate || '') < limite && l.auxiliaryRut), l => `${cuenta.id}|antigua|${l.auxiliaryRut}`);
      if (antiguas.length) {
        const porRut = new Map<string, { nombre: string; n: number; saldo: number; desde: string }>();
        antiguas.forEach(l => { const k = l.auxiliaryRut!; const x = porRut.get(k) || { nombre: l.auxiliaryName || k, n: 0, saldo: 0, desde: l.voucherDate }; x.n++; x.saldo += l.debit - l.credit; if (l.voucherDate < x.desde) x.desde = l.voucherDate; porRut.set(k, x); });
        const filas = [...porRut.entries()].sort((a, b) => Math.abs(b[1].saldo) - Math.abs(a[1].saldo));
        out.push({
          ...base(saldos, `${tipo}|antiguas`, c), estado: 'OBSERVACION', titulo: `${cuenta.name}: ${antiguas.length} partida(s) con más de ${DIAS_ANTIGUA} días, de ${filas.length} RUT`,
          detalle: (tipo === 'clientes' ? 'Revisa si están cobradas sin calzar, si hay que cobrarlas o si corresponde evaluar su incobrabilidad.' : 'Revisa si están pagadas sin calzar o si siguen pendientes de pago.') + notaDescartados(new Set(dAnt.map(l => l.auxiliaryRut)).size),
          cifras: [{ cantidad: true, etiqueta: 'Partidas', valor: antiguas.length, fuente: `Análisis cuenta ${cuenta.code}` }, { cantidad: true, etiqueta: 'RUT', valor: filas.length, fuente: `Análisis cuenta ${cuenta.code}` }, { etiqueta: 'Saldo de esas partidas', valor: Math.round(antiguas.reduce((s, l) => s + l.debit - l.credit, 0)), fuente: `Análisis cuenta ${cuenta.code}` }],
          evidencia: filas.slice(0, MAX_EVIDENCIA).map(([rut, x]): Evidencia => ({ tipo: 'CUENTA', ref: `${x.nombre} (${rut}) · ${x.n} partida(s) desde ${fecha(x.desde)} · ${pesos(x.saldo)}`, modulo: 'analisisAuxiliares', clave: `${cuenta.id}|antigua|${rut}` })),
          devolverA: 'cuadrador', modulo: 'analisisAuxiliares',
        });
      }
      // Saldos al revés por RUT
      const porRut = new Map<string, { nombre: string; saldo: number }>();
      ab.forEach(l => { if (!l.auxiliaryRut) return; const x = porRut.get(l.auxiliaryRut) || { nombre: l.auxiliaryName || l.auxiliaryRut, saldo: 0 }; x.saldo += l.debit - l.credit; porRut.set(l.auxiliaryRut, x); });
      const { vigentes: reves, descartados: dRev } = separarDescartados(c, saldos.id, [...porRut.entries()].filter(([, x]) => Math.round(x.saldo) * signo < -TOL), ([rut]) => `${cuenta.id}|reves|${rut}`);
      reves.sort((a, b) => Math.abs(b[1].saldo) - Math.abs(a[1].saldo));
      if (reves.length) out.push({
        ...base(saldos, `${tipo}|reves`, c), estado: 'OBSERVACION', titulo: `${cuenta.name}: ${reves.length} RUT con saldo al revés`,
        detalle: (tipo === 'clientes' ? 'Clientes con saldo acreedor: puede ser un pago anticipado, un pago duplicado o una factura no registrada.' : 'Saldo deudor: puede ser un anticipo, un pago duplicado o una factura no registrada.') + notaDescartados(dRev.length),
        cifras: [{ cantidad: true, etiqueta: 'RUT con saldo al revés', valor: reves.length, fuente: `Análisis cuenta ${cuenta.code}` }],
        evidencia: reves.slice(0, MAX_EVIDENCIA).map(([rut, x]): Evidencia => ({ tipo: 'CUENTA', ref: `${x.nombre} (${rut}) · ${pesos(x.saldo)}`, modulo: 'analisisAuxiliares', clave: `${cuenta.id}|reves|${rut}` })),
        devolverA: 'cuadrador', modulo: 'analisisAuxiliares',
      });
      // Sin RUT
      const { vigentes: sinRut, descartados: dSin } = separarDescartados(c, saldos.id, ab.filter(l => !l.auxiliaryRut), l => `${cuenta.id}|sinrut|${claveLinea(l)}`);
      if (sinRut.length) out.push({
        ...base(saldos, `${tipo}|sinrut`, c), estado: 'OBSERVACION', titulo: `${cuenta.name}: ${sinRut.length} partida(s) abierta(s) sin RUT`,
        detalle: `Sin RUT no se puede saber a quién se le debe o quién debe. Completa el auxiliar en el comprobante (cuenta ${nombre}).${notaDescartados(dSin.length)}`,
        cifras: [{ cantidad: true, etiqueta: 'Partidas sin RUT', valor: sinRut.length, fuente: `Análisis cuenta ${cuenta.code}` }],
        evidencia: sinRut.slice(0, MAX_EVIDENCIA).map((l): Evidencia => ({ tipo: 'COMPROBANTE', ref: `N° ${l.voucherNumber} del ${fecha(l.voucherDate)}${l.documentRef ? ' · doc ' + l.documentRef : ''} · ${pesos(l.debit - l.credit)}`, modulo: 'analisisCuentas', clave: `${cuenta.id}|sinrut|${claveLinea(l)}` })),
        devolverA: 'registrador', modulo: 'analisisCuentas',
      });
      // RUT genéricos (VARIOS, 99-K…): no son una persona; se informan aparte
      if (genericas.length) {
        const porGen = new Map<string, { nombre: string; n: number; saldo: number }>();
        genericas.forEach(l => { const k = l.auxiliaryRut || ''; const x = porGen.get(k) || { nombre: l.auxiliaryName || k, n: 0, saldo: 0 }; x.n++; x.saldo += l.debit - l.credit; porGen.set(k, x); });
        const { vigentes: gen, descartados: dGen } = separarDescartados(c, saldos.id, [...porGen.entries()], ([rut]) => `${cuenta.id}|generico|${rut}`);
        if (gen.length) out.push({
          ...base(saldos, `${tipo}|genericos`, c), estado: 'OBSERVACION', titulo: `${cuenta.name}: saldo abierto en RUT genéricos`,
          detalle: `RUT que no identifican a una persona (por ejemplo VARIOS). Lo que quede abierto ahí no se puede cobrar ni pagar a nadie: conviene asignarlo al RUT real.${notaDescartados(dGen.length)}`,
          cifras: [{ cantidad: true, etiqueta: 'Partidas', valor: gen.reduce((s, [, x]) => s + x.n, 0), fuente: `Análisis cuenta ${cuenta.code}` }, { etiqueta: 'Saldo', valor: Math.round(gen.reduce((s, [, x]) => s + x.saldo, 0)), fuente: `Análisis cuenta ${cuenta.code}` }],
          evidencia: gen.map(([rut, x]): Evidencia => ({ tipo: 'CUENTA', ref: `${x.nombre} (${rut}) · ${x.n} partida(s) · ${pesos(x.saldo)}`, modulo: 'analisisAuxiliares', clave: `${cuenta.id}|generico|${rut}` })),
          devolverA: 'cuadrador', modulo: 'analisisAuxiliares',
        });
      }
    }
    return out;
  },
};

export interface CalcePosible { cargo: LineaAnalisis; abono: LineaAnalisis; monto: number; mismoComprobante: boolean }

/** Calces que una persona puede confirmar: mismo RUT y mismo monto, uno al debe y otro al haber, sin otra pareja posible. */
export function calcesPosibles(lineas: LineaAnalisis[]): CalcePosible[] {
  const grupos = new Map<string, { d: LineaAnalisis[]; c: LineaAnalisis[] }>();
  for (const l of lineas) {
    if (!l.auxiliaryRut || esRutGenerico(l.auxiliaryRut, l.auxiliaryName)) continue;
    const d = Math.round(l.debit), cr = Math.round(l.credit);
    if (d > 0 && !cr) { const k = `${l.auxiliaryRut}|${d}`; const g = grupos.get(k) || { d: [], c: [] }; g.d.push(l); grupos.set(k, g); }
    if (cr > 0 && !d) { const k = `${l.auxiliaryRut}|${cr}`; const g = grupos.get(k) || { d: [], c: [] }; g.c.push(l); grupos.set(k, g); }
  }
  const out: CalcePosible[] = [];
  grupos.forEach((g, k) => { if (g.d.length === 1 && g.c.length === 1) out.push({ cargo: g.d[0], abono: g.c[0], monto: Number(k.split('|')[1]), mismoComprobante: g.d[0].voucherId === g.c[0].voucherId }); });
  return out.sort((a, b) => b.monto - a.monto);
}
const claveCalce = (x: CalcePosible) => `${claveLinea(x.cargo)}>${claveLinea(x.abono)}`;

const calces: Habilidad = {
  id: 'calce.sugerido', version: 2, agente: 'cuadrador', nombre: 'Calces sugeridos',
  descripcion: 'Partidas abiertas del mismo RUT y el mismo monto, una al debe y otra al haber, con una sola pareja posible. Las que están dentro de un mismo comprobante (por ejemplo, la apertura) se muestran aparte. Se confirman en el análisis de cuentas.',
  ejecutar(c) {
    if (!c.pareos) return [];
    const out: Hallazgo[] = [];
    for (const { tipo, cuenta } of cuentasCorrientes(c)) {
      if (!cuenta) continue;
      const { vigentes: pos, descartados } = separarDescartados(c, calces.id, calcesPosibles(abiertasDe(c, cuenta)), claveCalce);
      const ev = (xs: CalcePosible[]) => xs.slice(0, MAX_EVIDENCIA).map((x): Evidencia => ({ tipo: 'COMPROBANTE', ref: x.mismoComprobante ? `${x.cargo.auxiliaryName || x.cargo.auxiliaryRut}: dentro del N° ${x.cargo.voucherNumber} (${fecha(x.cargo.voucherDate)}) por ${pesos(x.monto)}` : `${x.cargo.auxiliaryName || x.cargo.auxiliaryRut}: N° ${x.cargo.voucherNumber} (${fecha(x.cargo.voucherDate)}) con N° ${x.abono.voucherNumber} (${fecha(x.abono.voucherDate)}) por ${pesos(x.monto)}`, modulo: 'analisisCuentas', clave: claveCalce(x) }));
      const entre = pos.filter(x => !x.mismoComprobante), dentro = pos.filter(x => x.mismoComprobante);
      if (entre.length) out.push({
        ...base(calces, tipo, c), estado: 'OBSERVACION', titulo: `${cuenta.name}: ${entre.length} calce(s) posible(s)`,
        detalle: `Propuesta para confirmar en el análisis de cuentas. Mismo RUT y mismo monto no siempre es el mismo documento: revisa antes de calzar. Si uno no corresponde, márcalo y no se vuelve a sugerir.${notaDescartados(descartados.length)}`,
        cifras: [{ cantidad: true, etiqueta: 'Calces posibles', valor: entre.length, fuente: `Análisis cuenta ${cuenta.code}` }, { etiqueta: 'Monto que se calzaría', valor: entre.reduce((s, x) => s + x.monto, 0), fuente: `Análisis cuenta ${cuenta.code}` }],
        evidencia: ev(entre), devolverA: 'cuadrador', modulo: 'analisisCuentas',
      });
      if (dentro.length) out.push({
        ...base(calces, `${tipo}|mismo`, c), estado: 'OBSERVACION', titulo: `${cuenta.name}: ${dentro.length} partida(s) que se anulan dentro del mismo comprobante`,
        detalle: 'Un mismo comprobante tiene el cargo y el abono del mismo RUT y monto (típico de la apertura). Calzarlos deja limpio el análisis.',
        cifras: [{ cantidad: true, etiqueta: 'Pares', valor: dentro.length, fuente: `Análisis cuenta ${cuenta.code}` }, { etiqueta: 'Monto', valor: dentro.reduce((s, x) => s + x.monto, 0), fuente: `Análisis cuenta ${cuenta.code}` }],
        evidencia: ev(dentro), devolverA: 'cuadrador', modulo: 'analisisCuentas',
      });
    }
    return out;
  },
};


// 4 · Vencimientos y cuentas por pagar ----------------------------------------------------------------------------
const sumarDias = (iso: string, dias: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10); };
const fCL = (iso: string) => String(iso || '').slice(0, 10).split('-').reverse().join('/');
const soloRut = (r?: string) => String(r || '').replace(/[^0-9kK]/g, '').toUpperCase();

/** Fecha de vencimiento de una partida abierta: la de la línea del comprobante o, si no tiene, la del documento en el RCV. */
function vencimientoDe(c: ContextoRevision, l: LineaAnalisis, porVoucher: Map<string, any>): string {
  const v = porVoucher.get(l.voucherId);
  const linea = v?.lines?.[l.lineIndex];
  if (linea?.dueDate) return String(linea.dueDate).slice(0, 10);
  const folio = String(l.documentRef || '').replace(/^.*?(\d+)\s*$/, '$1');
  if (!folio || !l.auxiliaryRut) return '';
  const doc = c.rcv.find(d => d.fechaVencimiento && soloRut(d.rutEmisor) === soloRut(l.auxiliaryRut) && String(d.folio) === folio);
  return doc ? String(doc.fechaVencimiento).slice(0, 10) : '';
}

const vencimientos: Habilidad = {
  id: 'pagos.vencimientos', version: 1, agente: 'cuadrador', nombre: 'Vencimientos y cuentas por pagar',
  descripcion: 'Cuentas por pagar a proveedores y honorarios a hoy: lo vencido, lo que vence hasta la fecha que elijas y lo que no tiene fecha de vencimiento registrada. Usa la fecha de vencimiento del comprobante o del documento del RCV; no supone plazos.',
  ejecutar(c) {
    if (!c.pareos) return [{ ...base(vencimientos, 'todas', c), estado: 'SIN_DATOS', titulo: 'No se pudieron leer los calces', detalle: 'Faltan los calces del análisis de cuentas.', cifras: [], evidencia: [], devolverA: 'cuadrador', modulo: 'analisisCuentas' }];
    const hasta = c.fechaVencimientos || sumarDias(c.hoy, 7);
    const porVoucher = new Map(c.vouchers.map(v => [v.id, v]));
    const filas: { venc: string; rut: string; nombre: string; doc: string; monto: number; cuenta: string }[] = [];
    let hayCuenta = false;
    for (const { tipo, cuenta } of cuentasCorrientes(c)) {
      if (tipo === 'clientes' || !cuenta) continue;
      hayCuenta = true;
      const comp = componerCuenta({ vouchers: c.vouchers, matches: c.pareos || [], accountId: cuenta.id, accountCode: cuenta.code, accountName: cuenta.name, corte: c.hoy });
      for (const l of comp.lineas) {
        if (l.matchId) continue;
        const monto = Math.round((Number(l.credit) || 0) - (Number(l.debit) || 0));
        if (monto <= 0) continue;
        filas.push({ venc: vencimientoDe(c, l, porVoucher), rut: l.auxiliaryRut || '', nombre: l.auxiliaryName || '', doc: l.documentRef || l.gloss || `Comprobante N° ${l.voucherNumber}`, monto, cuenta: cuenta.name });
      }
    }
    if (!hayCuenta) return [{ ...base(vencimientos, 'todas', c), estado: 'SIN_DATOS', titulo: 'Falta la cuenta de proveedores', detalle: 'Define la cuenta de proveedores por defecto en los parámetros contables del RCV.', cifras: [], evidencia: [], devolverA: 'cuadrador', modulo: 'rcvParams' }];
    if (!filas.length) return [{ ...base(vencimientos, 'todas', c), estado: 'OK', titulo: 'Sin cuentas por pagar abiertas', detalle: 'No hay partidas abiertas en proveedores ni honorarios.', cifras: [], evidencia: [], devolverA: 'cuadrador', modulo: 'analisisCuentas' }];
    const suma = (xs: typeof filas) => xs.reduce((s, x) => s + x.monto, 0);
    const vencido = filas.filter(x => x.venc && x.venc < c.hoy);
    const porVencer = filas.filter(x => x.venc && x.venc >= c.hoy && x.venc <= hasta);
    const sinFecha = filas.filter(x => !x.venc);
    const ev = (xs: typeof filas, etiqueta: string): Evidencia[] => [...xs].sort((a, b) => a.venc.localeCompare(b.venc) || b.monto - a.monto).slice(0, 25)
      .map(x => ({ tipo: 'COMPROBANTE' as const, ref: `${etiqueta}${x.venc ? fCL(x.venc) : 'sin fecha'} · ${x.nombre || 'sin nombre'}${x.rut ? ` (${x.rut})` : ''} · ${x.doc} · ${pesos(x.monto)}`, modulo: 'analisisCuentas' }));
    const out: Hallazgo[] = [];
    out.push({ ...base(vencimientos, 'resumen', c), estado: vencido.length ? 'OBSERVACION' : 'OK',
      titulo: `Cuentas por pagar: ${pesos(suma(filas))}${vencido.length ? ` · vencido ${pesos(suma(vencido))}` : ''}`,
      detalle: `A hoy (${fCL(c.hoy)}), con vencimientos hasta el ${fCL(hasta)}.${sinFecha.length ? ` ${sinFecha.length} partida(s) no tienen fecha de vencimiento registrada.` : ''}`,
      cifras: [
        { etiqueta: 'Total por pagar', valor: suma(filas), fuente: 'Proveedores y honorarios abiertos' },
        { etiqueta: 'Vencido', valor: suma(vencido), fuente: `Vencimiento antes del ${fCL(c.hoy)}` },
        { etiqueta: `Vence hasta el ${fCL(hasta)}`, valor: suma(porVencer), fuente: 'Fecha de vencimiento' },
        { etiqueta: 'Sin fecha de vencimiento', valor: suma(sinFecha), fuente: 'Comprobante y RCV sin fecha' },
      ],
      evidencia: [...ev(vencido, 'Vencida el '), ...ev(porVencer, 'Vence el '), ...ev(sinFecha, '')].slice(0, MAX_EVIDENCIA),
      devolverA: 'cuadrador', modulo: 'analisisCuentas' });
    return out;
  },
};

export const HABILIDADES_TESORERIA: Habilidad[] = [cartola, saldos, calces, vencimientos];
