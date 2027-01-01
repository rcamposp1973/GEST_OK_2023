/** Traduce los datos de una empresa de Gest_OK a las entradas del motor de DDJJ (src/ddjj). No calcula ni supone. */
import { normalizarRut, type Declarante, type PagoHonorario, type Trabajador } from '../ddjj';
import type { Company, ConfirmacionesDdjj, Employee, PayrollSlip, RCVDocument } from '../types';
import type { FiniquitoGuardado } from './finiquitosGuardados';

const r0 = (x: unknown) => Math.round(Number(x) || 0);
const anioDe = (s: PayrollSlip) => s.year || Number((s.period || '').slice(0, 4));
const mesDe = (s: PayrollSlip) => s.month || Number((s.period || '').slice(5, 7));
const clave = (rut: string) => normalizarRut(rut) || rut;

export const declaranteDe = (c: Company): Declarante => ({ rut: c.rut, razonSocial: c.razonSocial || c.name, direccion: c.address, comuna: c.comuna, correo: c.email, telefono: c.phone, rutRepresentante: c.legalRepRut });

export interface TerminoGestok { clave: string; rut: string; nombre: string; fecha: string; finiquitado?: boolean; propuesto?: number; respuesta?: { finiquitado?: boolean; noGravada?: number; renta?: number } }

/** Términos de contrato del año: ficha, contratos anteriores con interrupción y finiquitos guardados. */
export function terminosDelAnio(employees: Employee[], finiquitos: FiniquitoGuardado[], anio: number, conf: ConfirmacionesDdjj = {}): TerminoGestok[] {
  const m = new Map<string, TerminoGestok>();
  const agregar = (rutCrudo: string, nombre: string, fecha?: string) => {
    if (!fecha?.startsWith(`${anio}-`)) return undefined;
    const rut = clave(rutCrudo), k = `${rut}|${fecha.slice(0, 10)}`;
    if (!m.has(k)) m.set(k, { clave: k, rut, nombre, fecha: fecha.slice(0, 10), respuesta: conf.terminos?.[k] });
    return m.get(k)!;
  };
  employees.forEach(e => {
    agregar(e.rut, e.name, e.terminationDate);
    (e.contratos || []).forEach(c => {
      if (!c.fechaTermino) return;
      // Si otro contrato parte a más tardar al día siguiente, hubo continuidad y no un término
      const sig = new Date(`${c.fechaTermino.slice(0, 10)}T00:00:00Z`); sig.setUTCDate(sig.getUTCDate() + 1);
      const limite = sig.toISOString().slice(0, 10);
      const sigue = (e.contratos || []).some(o => o !== c && o.fechaInicio > c.fechaInicio && o.fechaInicio <= limite && (!o.fechaTermino || o.fechaTermino > c.fechaTermino!));
      if (!sigue) agregar(e.rut, e.name, c.fechaTermino);
    });
  });
  finiquitos.filter(f => f.estado !== 'ANULADO').forEach(f => {
    const t = agregar(f.employeeRut, f.employeeName, f.fechaCese);
    if (!t) return;
    if (f.estado === 'FIRMADO' || f.estado === 'PAGADO') t.finiquitado = true;
    if (f.cuadro) t.propuesto = r0(f.cuadro.totalFiniquito);
  });
  return [...m.values()].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.nombre.localeCompare(b.nombre));
}

export function trabajadoresParaDj(slips: PayrollSlip[], employees: Employee[], terminos: TerminoGestok[], anio: number, conf: ConfirmacionesDdjj = {}): { trabajadores: Trabajador[]; borradores: number } {
  const delAnio = slips.filter(s => anioDe(s) === anio);
  const emps = new Map(employees.map(e => [clave(e.rut), e]));
  const m = new Map<string, Trabajador>();
  const de = (rutCrudo: string, nombre: string) => {
    const k = clave(rutCrudo), e = emps.get(k);
    if (!m.has(k)) m.set(k, { rut: k, nombre: e?.name || nombre || '', sueldoEmpresarial: !!e?.isSueldoEmpresarial, agricola: false, meses: [], terminos: [] });
    return m.get(k)!;
  };
  delAnio.filter(s => s.estado !== 'BORRADOR').forEach(s => {
    const e = emps.get(clave(s.employeeRut));
    de(s.employeeRut, s.employeeName).meses.push({
      mes: mesDe(s), rentaNeta: r0(s.rentaAfectaImpuesto), impuestoUnico: r0(s.impuestoUnicoSegundaCategoria), mayorRetencion: r0(s.mayorRetencionSolicitada),
      noGravada: r0(s.totalHaberesNoImponibles), colacionMovilizacion: r0(s.asignacionColacion) + r0(s.asignacionMovilizacion),
      exenta: conf.sinExentas ? 0 : undefined, zonaExtrema: conf.sinZonaExtrema ? 0 : undefined,
      cotizacionesTrabajador: r0(s.totalDescuentosPrevisionales), aportesEmpleador: r0(s.totalAportesPatronales), imponible: r0(s.totalHaberesImponibles),
      jornada: e ? (e.isPartTime ? 'PARCIAL' : 'COMPLETA') : undefined,
    });
  });
  terminos.forEach(t => de(t.rut, t.nombre).terminos!.push({ mes: Number(t.fecha.slice(5, 7)), finiquitado: t.respuesta?.finiquitado ?? t.finiquitado, noGravada: t.respuesta?.noGravada, renta: t.respuesta?.renta }));
  return { trabajadores: [...m.values()], borradores: delAnio.filter(s => s.estado === 'BORRADOR').length };
}

export const pagosParaDj = (rcv: RCVDocument[], anio: number, conf: ConfirmacionesDdjj = {}): PagoHonorario[] =>
  rcv.filter(d => (d.period || '').startsWith(`${anio}-`) && (d.tipoRegistro === 'Honorarios' || d.tipoDoc === 'BHE')).map(d => ({
    rut: d.rutEmisor, nombre: d.razonSocialEmisor || '', mes: Number(d.period.slice(5, 7)),
    bruto: r0(d.montoBruto || d.montoNeto), retencion: r0(d.montoRetencion || d.montoIva),
    tipo: conf.tipoHonorario?.[clave(d.rutEmisor)] || (conf.restoHonorarios ? 'HONORARIO' : undefined),
  }));
