/**
 * Gestión: consolidación de un grupo de empresas del estudio (NIIF 10).
 * Suma los estados de cada empresa y elimina lo que es entre ellas:
 * - saldos por cobrar / por pagar entre empresas del grupo (cada uno en su lado);
 * - ventas y compras entre empresas del grupo en el período (neto, desde el RCV).
 * Si lo que una tiene por cobrar no es igual a lo que la otra tiene por pagar, el consolidado no cuadra: se informa la
 * diferencia para cuadrar primero (espejo). No se calcula utilidad no realizada en inventarios (se advierte).
 */
import type { ChartOfAccount, RCVDocument, Voucher } from '../types';
import { comprobantesVigentes } from './analisisCuenta';
import { informePorRut } from './informeRut';
import { transaccionesConRelacionada } from './relacionadas';

export type Rubro = 'Activo' | 'Pasivo' | 'Patrimonio' | 'Ingreso' | 'Gasto';
export const RUBROS: Rubro[] = ['Activo', 'Pasivo', 'Patrimonio', 'Ingreso', 'Gasto'];

export interface EmpresaGrupo { id: string; nombre: string; rut: string; vouchers: Voucher[]; accounts: ChartOfAccount[]; rcv: RCVDocument[] }

export type Totales = Record<Rubro, number>;
const cero = (): Totales => ({ Activo: 0, Pasivo: 0, Patrimonio: 0, Ingreso: 0, Gasto: 0 });

/** Totales por rubro de una empresa a la fecha (activo y gasto: debe − haber; el resto: haber − debe). */
export function totalesEmpresa(vouchers: Voucher[], accounts: ChartOfAccount[], hasta: string): Totales {
  const tipo = new Map<string, string>();
  accounts.forEach(a => { tipo.set(a.id, a.type); tipo.set('code:' + a.code, a.type); });
  const t = cero();
  for (const v of comprobantesVigentes(vouchers, hasta)) {
    for (const l of v.lines || []) {
      const r = (tipo.get(l.accountId) || tipo.get('code:' + l.accountCode)) as Rubro | undefined;
      if (!r || !(r in t)) continue;
      const d = Number(l.debit) || 0, c = Number(l.credit) || 0;
      t[r] += r === 'Activo' || r === 'Gasto' ? d - c : c - d;
    }
  }
  RUBROS.forEach(r => { t[r] = Math.round(t[r]); });
  return t;
}

export interface Eliminacion { de: string; con: string; concepto: string; rubro: Rubro; monto: number }
export interface Diferencia { entre: string; concepto: string; monto: number }

export interface Consolidado {
  porEmpresa: { id: string; nombre: string; totales: Totales }[];
  suma: Totales;
  eliminaciones: Eliminacion[];
  totalEliminado: Totales;
  consolidado: Totales;
  diferencias: Diferencia[];
  /** Activo − Pasivo − Patrimonio − (Ingreso − Gasto): 0 si el consolidado cuadra */
  descuadre: number;
}

const netoDoc = (d: any) => Math.round((Number(d.montoNeto) || 0) + (Number(d.montoExento) || 0));

export function consolidar(grupo: EmpresaGrupo[], desde: string, hasta: string): Consolidado {
  const porEmpresa = grupo.map(e => ({ id: e.id, nombre: e.nombre, totales: totalesEmpresa(e.vouchers, e.accounts, hasta) }));
  const suma = cero();
  porEmpresa.forEach(p => RUBROS.forEach(r => { suma[r] += p.totales[r]; }));
  const eliminaciones: Eliminacion[] = [];
  const diferencias: Diferencia[] = [];
  for (const a of grupo) {
    for (const b of grupo) {
      if (a.id === b.id) continue;
      // Saldos: lo que A tiene con B (por cobrar en su activo, por pagar en su pasivo)
      const inf = informePorRut(a.vouchers, a.accounts, b.rut, hasta, '', { soloSaldos: true });
      if (inf.porCobrar) eliminaciones.push({ de: a.nombre, con: b.nombre, concepto: `Por cobrar a ${b.nombre}`, rubro: 'Activo', monto: inf.porCobrar });
      if (inf.porPagar) eliminaciones.push({ de: a.nombre, con: b.nombre, concepto: `Por pagar a ${b.nombre}`, rubro: 'Pasivo', monto: inf.porPagar });
      // Ventas de A a B en el período (neto; notas de crédito restan): ingreso de A y gasto de B
      let ventas = 0;
      for (const d of a.rcv as any[]) {
        const f = String(d.fechaEmision || '').slice(0, 10);
        if (d.tipoRegistro !== 'Venta' || !f || f < desde || f > hasta) continue;
        if (String(d.rutReceptor || '').replace(/[^0-9kK]/g, '').toUpperCase() !== String(b.rut).replace(/[^0-9kK]/g, '').toUpperCase()) continue;
        ventas += ['61', '112'].includes(String(d.tipoDoc)) ? -netoDoc(d) : netoDoc(d);
      }
      if (ventas) {
        eliminaciones.push({ de: a.nombre, con: b.nombre, concepto: `Ventas a ${b.nombre}`, rubro: 'Ingreso', monto: ventas });
        eliminaciones.push({ de: b.nombre, con: a.nombre, concepto: `Compras a ${a.nombre}`, rubro: 'Gasto', monto: ventas });
      }
      if (a.id < b.id) {
        const infB = informePorRut(b.vouchers, b.accounts, a.rut, hasta, '', { soloSaldos: true });
        if (inf.porCobrar !== infB.porPagar) diferencias.push({ entre: `${a.nombre} / ${b.nombre}`, concepto: `${a.nombre} tiene por cobrar $${inf.porCobrar.toLocaleString('es-CL')} y ${b.nombre} por pagar $${infB.porPagar.toLocaleString('es-CL')}`, monto: inf.porCobrar - infB.porPagar });
        if (inf.porPagar !== infB.porCobrar) diferencias.push({ entre: `${a.nombre} / ${b.nombre}`, concepto: `${a.nombre} tiene por pagar $${inf.porPagar.toLocaleString('es-CL')} y ${b.nombre} por cobrar $${infB.porCobrar.toLocaleString('es-CL')}`, monto: inf.porPagar - infB.porCobrar });
        const tA = transaccionesConRelacionada(a.rcv, b.rut, desde, hasta), tB = transaccionesConRelacionada(b.rcv, a.rut, desde, hasta);
        if ((tA.ventas - tA.notasVentas) !== (tB.compras - tB.notasCompras)) diferencias.push({ entre: `${a.nombre} / ${b.nombre}`, concepto: `Ventas de ${a.nombre} a ${b.nombre} no calzan con las compras registradas en ${b.nombre}`, monto: (tA.ventas - tA.notasVentas) - (tB.compras - tB.notasCompras) });
        if ((tB.ventas - tB.notasVentas) !== (tA.compras - tA.notasCompras)) diferencias.push({ entre: `${b.nombre} / ${a.nombre}`, concepto: `Ventas de ${b.nombre} a ${a.nombre} no calzan con las compras registradas en ${a.nombre}`, monto: (tB.ventas - tB.notasVentas) - (tA.compras - tA.notasCompras) });
      }
    }
  }
  const totalEliminado = cero();
  eliminaciones.forEach(e => { totalEliminado[e.rubro] += e.monto; });
  const consolidado = cero();
  RUBROS.forEach(r => { consolidado[r] = suma[r] - totalEliminado[r]; });
  const descuadre = consolidado.Activo - consolidado.Pasivo - consolidado.Patrimonio - (consolidado.Ingreso - consolidado.Gasto);
  return { porEmpresa, suma, eliminaciones, totalEliminado, consolidado, diferencias, descuadre };
}
