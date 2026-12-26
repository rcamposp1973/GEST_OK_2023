/**
 * Declaraciones juradas anuales de renta: DJ 1887 (sueldos, art. 42 N° 1) y DJ 1879 (honorarios, art. 42 N° 2).
 *
 * Reglas:
 *  - Los montos anuales se informan ACTUALIZADOS: cada mes se multiplica por el factor de actualización
 *    (variación del IPC entre el último día del mes anterior al pago y el 30 de noviembre del año).
 *    El SII publica la tabla oficial cada año; aquí se propone calculada con el IPC oficial y el contador
 *    puede corregirla. Si falta el IPC de un mes, ese factor queda vacío y la declaración no se genera (no se inventa).
 *  - DJ 1887: solo liquidaciones aprobadas o centralizadas. Letra por mes con renta (tabla del SII): C no agrícola con
 *    jornada completa, P no agrícola con jornada parcial (A y B son para trabajadores agrícolas, que Gest_OK no registra).
 *    Mes sin renta = vacío.
 *  - Archivo DJ 1887 para el "Importador de datos" del SII, Formato Simple (AT2014 en adelante):
 *    RUT sin DV; DV; renta neta; IUSC; mayor retención; no gravada; exenta; zonas extremas; Ene..Dic; N° certificado.
 *    Separador ";", sin títulos, números sin puntos, meses vacíos cuando no hubo renta.
 */
import { factorPorPuntos } from './ipcOficial';
import type { Employee, PayrollSlip, RCVDocument } from '../types';

export type Factores = (number | null)[]; // 12, índice 0 = enero

const r0 = (n: number) => Math.round(n);
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
export { MESES as MESES_DJ };

/**
 * Factores de actualización del año a partir de la variación mensual oficial del IPC (%).
 * Mes m (1..12): producto de (1 + IPC_k) para k = m .. noviembre. Diciembre = 1. Redondeo a 3 decimales (como la tabla del SII).
 */
export function factoresDesdeIpc(anio: number, ipcMes: (period: string) => number | undefined, ipcPuntos?: (period: string) => number | undefined): Factores {
  if (ipcPuntos) {
    const xs = Array.from({ length: 12 }, (_, i) => factorPorPuntos(anio, i + 1, ipcPuntos));
    if (xs.every(x => x !== undefined)) return xs as Factores;
  }
  const out: Factores = new Array(12).fill(null);
  out[11] = 1;
  for (let m = 1; m <= 11; m++) {
    let f = 1; let falta = false;
    for (let k = m; k <= 11; k++) {
      const v = ipcMes(`${anio}-${String(k).padStart(2, '0')}`);
      if (v === undefined || v === null || isNaN(Number(v))) { falta = true; break; }
      f *= 1 + Number(v) / 100;
    }
    out[m - 1] = falta ? null : Math.round(f * 1000) / 1000;
  }
  return out;
}

export const factoresCompletos = (f: Factores) => f.length === 12 && f.every(x => typeof x === 'number' && x > 0);

const partirRut = (rut: string) => {
  const limpio = (rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
  return { cuerpo: limpio.slice(0, -1).replace(/^0+/, ''), dv: limpio.slice(-1) };
};

// ───────────────────────────── DJ 1887 ─────────────────────────────

export interface Fila1887 {
  rut: string; nombre: string;
  rentaNeta: number; iusc: number; mayorRetencion: number; noGravada: number; exenta: number; zonasExtremas: number;
  marcas: string[];            // 12 letras ('' = sin renta ese mes)
  certificado: number;
  sinActualizar: { rentaNeta: number; iusc: number; noGravada: number; cotizacionesTrabajador: number; aportesEmpleador: number; imponible: number };
  mensualSinActualizar: number[]; // renta neta + zonas extremas de cada mes
}

export interface Resultado1887 { filas: Fila1887[]; totales: Omit<Fila1887, 'rut' | 'nombre' | 'marcas' | 'certificado' | 'mensualSinActualizar'>; avisos: string[] }

export function calcularDj1887(slips: PayrollSlip[], employees: Employee[], anio: number, factores: Factores): Resultado1887 {
  const avisos: string[] = [];
  const validas = slips.filter(s => (s.year || parseInt((s.period || '').slice(0, 4), 10)) === anio && s.estado !== 'BORRADOR');
  const borradores = slips.filter(s => (s.year || parseInt((s.period || '').slice(0, 4), 10)) === anio && s.estado === 'BORRADOR').length;
  if (borradores) avisos.push(`${borradores} liquidación(es) del año están en borrador y no se consideran. Apruébalas para incluirlas.`);
  const porRut = new Map<string, PayrollSlip[]>();
  validas.forEach(s => {
    const k = partirRut(s.employeeRut).cuerpo;
    if (!k) return;
    porRut.set(k, [...(porRut.get(k) || []), s]);
  });
  const empPorRut = new Map(employees.map(e => [partirRut(e.rut).cuerpo, e]));
  const filas: Fila1887[] = [];
  [...porRut.entries()].sort((a, b) => Number(a[0]) - Number(b[0])).forEach(([k, lista], i) => {
    const emp = empPorRut.get(k);
    const marcas = new Array(12).fill('');
    const mensual = new Array(12).fill(0);
    let rentaNeta = 0, iusc = 0, mayor = 0, noGrav = 0;
    const sa = { rentaNeta: 0, iusc: 0, noGravada: 0, cotizacionesTrabajador: 0, aportesEmpleador: 0, imponible: 0 };
    lista.forEach(s => {
      const m = (s.month || parseInt((s.period || '').slice(5, 7), 10)) - 1;
      if (m < 0 || m > 11) return;
      const f = factores[m] || 0;
      const neta = Number(s.rentaAfectaImpuesto) || 0;
      const imp = Number(s.impuestoUnicoSegundaCategoria) || 0;
      const may = Number(s.mayorRetencionSolicitada) || 0;
      const ng = Number(s.totalHaberesNoImponibles) || 0;
      rentaNeta += neta * f; iusc += imp * f; mayor += may * f; noGrav += ng * f;
      sa.rentaNeta += neta; sa.iusc += imp; sa.noGravada += ng;
      sa.cotizacionesTrabajador += Number(s.totalDescuentosPrevisionales) || 0;
      sa.aportesEmpleador += Number(s.totalAportesPatronales) || 0;
      sa.imponible += Number(s.totalHaberesImponibles) || 0;
      mensual[m] += neta;
      marcas[m] = emp?.isPartTime ? 'P' : 'C';
    });
    filas.push({
      rut: lista[0].employeeRut, nombre: emp?.name || lista[0].employeeName || '',
      rentaNeta: r0(rentaNeta), iusc: r0(iusc), mayorRetencion: r0(mayor), noGravada: r0(noGrav), exenta: 0, zonasExtremas: 0,
      marcas, certificado: i + 1,
      sinActualizar: { rentaNeta: r0(sa.rentaNeta), iusc: r0(sa.iusc), noGravada: r0(sa.noGravada), cotizacionesTrabajador: r0(sa.cotizacionesTrabajador), aportesEmpleador: r0(sa.aportesEmpleador), imponible: r0(sa.imponible) },
      mensualSinActualizar: mensual.map(r0),
    });
  });
  const tot = filas.reduce((t, f) => ({
    rentaNeta: t.rentaNeta + f.rentaNeta, iusc: t.iusc + f.iusc, mayorRetencion: t.mayorRetencion + f.mayorRetencion, noGravada: t.noGravada + f.noGravada,
    exenta: t.exenta + f.exenta, zonasExtremas: t.zonasExtremas + f.zonasExtremas,
    sinActualizar: {
      rentaNeta: t.sinActualizar.rentaNeta + f.sinActualizar.rentaNeta, iusc: t.sinActualizar.iusc + f.sinActualizar.iusc, noGravada: t.sinActualizar.noGravada + f.sinActualizar.noGravada,
      cotizacionesTrabajador: t.sinActualizar.cotizacionesTrabajador + f.sinActualizar.cotizacionesTrabajador, aportesEmpleador: t.sinActualizar.aportesEmpleador + f.sinActualizar.aportesEmpleador, imponible: t.sinActualizar.imponible + f.sinActualizar.imponible,
    },
  }), { rentaNeta: 0, iusc: 0, mayorRetencion: 0, noGravada: 0, exenta: 0, zonasExtremas: 0, sinActualizar: { rentaNeta: 0, iusc: 0, noGravada: 0, cotizacionesTrabajador: 0, aportesEmpleador: 0, imponible: 0 } });
  const sinEmp = filas.filter(f => !empPorRut.get(partirRut(f.rut).cuerpo)).length;
  if (sinEmp) avisos.push(`${sinEmp} trabajador(es) con liquidaciones no están en la ficha de trabajadores: revisa su jornada y fecha de término.`);
  return { filas, totales: tot, avisos };
}

/** Archivo para el Importador de datos del SII (Formato Simple F1887). Sin títulos; ";" como separador. */
export function archivoDj1887(filas: Fila1887[]): string {
  return filas.map(f => {
    const { cuerpo, dv } = partirRut(f.rut);
    return [cuerpo, dv, f.rentaNeta, f.iusc, f.mayorRetencion, f.noGravada, f.exenta, f.zonasExtremas, ...f.marcas, f.certificado].join(';');
  }).join('\r\n') + '\r\n';
}

// ───────────────────────────── DJ 1879 ─────────────────────────────

export interface Fila1879 {
  rut: string; nombre: string; boletas: number;
  brutoActualizado: number; retencionActualizada: number;
  brutoSinActualizar: number; retencionSinActualizar: number;
  meses: boolean[]; certificado: number;
}

export function calcularDj1879(rcv: RCVDocument[], anio: number, factores: Factores): { filas: Fila1879[]; avisos: string[] } {
  const avisos: string[] = [];
  const hon = rcv.filter(d => (d.period || '').startsWith(String(anio)) && (d.tipoRegistro === 'Honorarios' || d.tipoDoc === 'BHE'));
  const m = new Map<string, Fila1879>();
  let sinRet = 0;
  hon.forEach(d => {
    const { cuerpo } = partirRut(d.rutEmisor);
    if (!cuerpo) return;
    const mes = parseInt(d.period.slice(5, 7), 10) - 1;
    const f = factores[mes] || 0;
    const bruto = Number(d.montoBruto) || Number(d.montoNeto) || 0;
    const ret = Number(d.montoRetencion) || Number(d.montoIva) || 0;
    if (!ret) sinRet++;
    const e = m.get(cuerpo) || { rut: d.rutEmisor, nombre: d.razonSocialEmisor || '', boletas: 0, brutoActualizado: 0, retencionActualizada: 0, brutoSinActualizar: 0, retencionSinActualizar: 0, meses: new Array(12).fill(false), certificado: 0 };
    e.boletas++; e.brutoActualizado += bruto * f; e.retencionActualizada += ret * f; e.brutoSinActualizar += bruto; e.retencionSinActualizar += ret;
    if (ret) e.meses[mes] = true;
    m.set(cuerpo, e);
  });
  if (sinRet) avisos.push(`${sinRet} boleta(s) sin retención (el receptor no retuvo o la retuvo el emisor): no van con monto retenido en la DJ 1879.`);
  const filas = [...m.values()].filter(f => r0(f.retencionSinActualizar) > 0)
    .sort((a, b) => Number(partirRut(a.rut).cuerpo) - Number(partirRut(b.rut).cuerpo))
    .map((f, i) => ({ ...f, brutoActualizado: r0(f.brutoActualizado), retencionActualizada: r0(f.retencionActualizada), brutoSinActualizar: r0(f.brutoSinActualizar), retencionSinActualizar: r0(f.retencionSinActualizar), certificado: i + 1 }));
  return { filas, avisos };
}
