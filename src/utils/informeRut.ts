// BASE COMÚN · Estado de cuenta por RUT.
// Un RUT es una sola ficha en el maestro, pero puede tener saldos en varias cuentas: por cobrar (cliente) y por pagar
// (proveedor), anticipos, préstamos, cuentas con relacionadas… Este informe los lista JUNTOS y por separado:
// cada cuenta con su saldo y sus documentos pendientes. NIC 32 (párr. 42) no permite compensar lo por cobrar con lo
// por pagar sin derecho legal e intención de liquidar por el neto, así que el neto se muestra sólo como dato.
import type { AccountMatch, ChartOfAccount, Voucher } from '../types';
import { comprobantesVigentes } from './analisisCuenta';
import { documentosDeCuenta } from './auxiliarUnico';

const limpiar = (r: any) => String(r ?? '').replace(/[^0-9kK]/g, '').toUpperCase();

export interface DocumentoRut { ref: string; tipo: string; fecha: string; vencimiento: string; cargos: number; abonos: number; saldo: number }
export interface CuentaRut {
  accountId: string; code: string; name: string; type: string;
  cargos: number; abonos: number; saldo: number; // saldo = cargos - abonos (positivo: deudor)
  lado: 'POR_COBRAR' | 'POR_PAGAR' | 'OTRO';
  documentos: DocumentoRut[]; movimientos: number;
}
export interface InformeRut {
  rut: string; nombre: string; cuentas: CuentaRut[];
  porCobrar: number; porPagar: number; netoInformativo: number;
}

/** Lado del saldo: deudor en una cuenta de activo = por cobrar; acreedor en una de pasivo = por pagar. */
function lado(type: string, saldo: number): CuentaRut['lado'] {
  if (type === 'Ingreso' || type === 'Gasto') return 'OTRO'; // una cuenta de resultado no se cobra ni se paga
  if (saldo > 0 && type === 'Activo') return 'POR_COBRAR';
  if (saldo < 0 && type === 'Pasivo') return 'POR_PAGAR';
  if (saldo > 0) return 'POR_COBRAR';
  if (saldo < 0) return 'POR_PAGAR';
  return 'OTRO';
}

/**
 * Estado de cuenta de un RUT hasta una fecha (incluida). El saldo de cada cuenta es el del mayor; sus documentos pendientes
 * salen del auxiliar único, con las compensaciones de `matches`. `soloSaldos`: sin el detalle de documentos.
 */
export function informePorRut(vouchers: Voucher[], accounts: ChartOfAccount[], rut: string, hasta = '9999-12-31', nombre = '', op: { matches?: AccountMatch[]; soloSaldos?: boolean } = {}): InformeRut {
  const k = limpiar(rut);
  const cuentas = new Map<string, CuentaRut>();
  const porId = new Map(accounts.map(a => [a.id, a]));
  let nom = nombre;
  // Desde la última apertura: lo anterior ya viene arrastrado en ella (si no, el saldo se duplica)
  for (const v of comprobantesVigentes(vouchers, hasta)) {
    for (const l of v.lines || []) {
      if (!k || limpiar(l.auxiliaryRut) !== k) continue;
      const d = Number(l.debit) || 0, c = Number(l.credit) || 0;
      if (!d && !c) continue;
      if (!nom && l.auxiliaryName) nom = String(l.auxiliaryName);
      const a = porId.get(l.accountId);
      let cu = cuentas.get(l.accountId);
      if (!cu) { cu = { accountId: l.accountId, code: a?.code || l.accountCode, name: a?.name || l.accountName, type: a?.type || '', cargos: 0, abonos: 0, saldo: 0, lado: 'OTRO', documentos: [], movimientos: 0 }; cuentas.set(l.accountId, cu); }
      cu.cargos += d; cu.abonos += c; cu.movimientos++;
    }
  }
  const lista = [...cuentas.values()];
  for (const cu of lista) {
    cu.saldo = Math.round(cu.cargos - cu.abonos);
    cu.lado = lado(cu.type, cu.saldo);
    const cuenta = porId.get(cu.accountId);
    if (op.soloSaldos || !cuenta || cu.type === 'Ingreso' || cu.type === 'Gasto') continue;
    const sinDoc: DocumentoRut = { ref: '(sin documento)', tipo: '', fecha: '', vencimiento: '', cargos: 0, abonos: 0, saldo: 0 };
    for (const x of documentosDeCuenta({ vouchers, matches: op.matches || [], cuenta, corte: hasta === '9999-12-31' ? undefined : hasta, porDocumento: true })) {
      if (x.rut !== k.replace(/^0+/, '')) continue;
      if (x.clave) { if (x.neto) cu.documentos.push({ ref: x.numero, tipo: x.etiqueta.slice(0, -x.numero.length).trim(), fecha: x.fecha, vencimiento: x.vence, cargos: x.cargos, abonos: x.abonos, saldo: x.neto }); continue; }
      sinDoc.cargos += x.cargos; sinDoc.abonos += x.abonos; sinDoc.saldo += x.neto;
      if (!sinDoc.fecha || x.fecha < sinDoc.fecha) sinDoc.fecha = x.fecha;
    }
    if (sinDoc.saldo) cu.documentos.push(sinDoc);
    cu.documentos.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.ref.localeCompare(b.ref));
  }
  lista.sort((a, b) => String(a.code).localeCompare(String(b.code)));
  const porCobrar = lista.filter(c => c.lado === 'POR_COBRAR').reduce((s, c) => s + c.saldo, 0);
  const porPagar = -lista.filter(c => c.lado === 'POR_PAGAR').reduce((s, c) => s + c.saldo, 0) || 0;
  return { rut, nombre: nom, cuentas: lista, porCobrar, porPagar, netoInformativo: porCobrar - porPagar };
}

/** RUT que hoy tienen saldo por cobrar Y por pagar a la vez (dualidad cliente/proveedor). Una sola pasada por los comprobantes. */
export function rutsConDosLados(vouchers: Voucher[], accounts: ChartOfAccount[], hasta = '9999-12-31'): { rut: string; nombre: string; porCobrar: number; porPagar: number }[] {
  const tipo = new Map(accounts.map(a => [a.id, a.type]));
  const saldos = new Map<string, { rut: string; nombre: string; cuentas: Map<string, number> }>();
  // Desde la última apertura: lo anterior ya viene arrastrado en ella (si no, el saldo se duplica)
  for (const v of comprobantesVigentes(vouchers, hasta)) {
    if (v.status === 'Anulado' || String(v.date) > hasta) continue;
    for (const l of v.lines || []) {
      const k = limpiar(l.auxiliaryRut);
      if (!k) continue;
      let x = saldos.get(k);
      if (!x) { x = { rut: String(l.auxiliaryRut), nombre: '', cuentas: new Map() }; saldos.set(k, x); }
      if (!x.nombre && l.auxiliaryName) x.nombre = String(l.auxiliaryName);
      x.cuentas.set(l.accountId, (x.cuentas.get(l.accountId) || 0) + (Number(l.debit) || 0) - (Number(l.credit) || 0));
    }
  }
  const out: { rut: string; nombre: string; porCobrar: number; porPagar: number }[] = [];
  for (const x of saldos.values()) {
    let porCobrar = 0, porPagar = 0;
    for (const [id, s] of x.cuentas) {
      const l = lado(tipo.get(id) || '', s);
      if (l === 'POR_COBRAR') porCobrar += s; else if (l === 'POR_PAGAR') porPagar -= s;
    }
    if (porCobrar > 0 && porPagar > 0) out.push({ rut: x.rut, nombre: x.nombre, porCobrar, porPagar });
  }
  return out.sort((a, b) => (b.porCobrar + b.porPagar) - (a.porCobrar + a.porPagar));
}
