// Liquidaciones de sueldo desde el libro de remuneraciones (Talana u otro con las mismas columnas).
// Se guardan como liquidaciones de origen externo, ya centralizadas,: alimentan la DJ 1887, la cuadratura del impuesto
// único contra el F29 y los agentes. No se recalculan: los montos son los del libro, tal cual.
import type { Libro, Trabajador } from './importacionInteligente';
import type { Employee, PayrollSlip } from '../types';

const normRut = (r: string) => String(r || '').replace(/[^0-9kK]/g, '').toUpperCase();
const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export interface LiquidacionImportada extends Omit<PayrollSlip, 'id'> {
  id: string;
  origen: 'LIBRO_EXTERNO';
  archivoOrigen?: string;
}

export interface ResultadoLiquidaciones {
  liquidaciones: LiquidacionImportada[];
  sinFicha: { rut: string; nombre: string }[];
  totalImpuesto: number;
  totalTributable: number;
  error?: string;
}

/** Suma de los conceptos cuyo nombre (sin tildes) calza con alguno de los patrones. */
function suma(libro: Libro, t: Trabajador, patrones: RegExp[], seccion?: string): number {
  return libro.conceptos.reduce((s, c, i) => {
    if (seccion && c.seccion !== seccion) return s;
    return patrones.some(p => p.test(sinTildes(c.nombre))) ? s + (t.valores[i] || 0) : s;
  }, 0);
}

export function liquidacionesDesdeLibro(libro: Libro, empleados: Employee[], rutEmpresa: string, archivo?: string): ResultadoLiquidaciones {
  if (libro.rutEmpresa && normRut(libro.rutEmpresa) !== normRut(rutEmpresa)) {
    return { liquidaciones: [], sinFicha: [], totalImpuesto: 0, totalTributable: 0, error: `El libro es de la empresa ${libro.rutEmpresa} y estás en ${rutEmpresa}. No se guardó nada.` };
  }
  const period = `${libro.anio}-${String(libro.mes).padStart(2, '0')}`;
  const porRut = new Map(empleados.map(e => [normRut(e.rut), e]));
  const ahora = new Date().toISOString();
  const sinFicha: { rut: string; nombre: string }[] = [];
  const liquidaciones = libro.trabajadores.map(t => {
    const r = t.resumen!;
    const emp = porRut.get(normRut(t.rut));
    if (!emp) sinFicha.push({ rut: t.rut, nombre: t.nombre });
    const afp = suma(libro, t, [/^afp$/], 'legal');
    const apv = suma(libro, t, [/^apv/], 'legal');
    const salud = suma(libro, t, [/^salud/, /^isapre/], 'legal');
    const afc = suma(libro, t, [/^seguro cesantia trabajador/], 'legal');
    const sis = suma(libro, t, [/seguro invalidez/], 'empleador');
    const mutual = suma(libro, t, [/seguro accidentes/], 'empleador');
    const afcEmp = suma(libro, t, [/^seguro cesantia/], 'empleador');
    const ley21735 = suma(libro, t, [/capitalizacion individual/, /expectativa de vida/], 'empleador');
    const aportes = libro.conceptos.reduce((s, c, i) => (c.seccion === 'empleador' ? s + (t.valores[i] || 0) : s), 0);
    const grat = suma(libro, t, [/^gratificacion/], 'haber');
    const semana = suma(libro, t, [/^semana corrida/], 'haber');
    const colacion = suma(libro, t, [/^colacion/], 'haber');
    const movil = suma(libro, t, [/^movilizacion/], 'haber');
    const asigFam = suma(libro, t, [/^asignacion familiar/], 'haber');
    const viaticos = suma(libro, t, [/^viaticos/], 'haber');
    const comisiones = suma(libro, t, [/^comision/], 'haber');
    const bonos = suma(libro, t, [/^bono/, /^premio/], 'haber');
    const otrosNoImp = Math.max(r.noImponible - colacion - movil - asigFam - viaticos, 0);
    const conceptValues: Record<string, number> = {};
    libro.conceptos.forEach((c, i) => { if (t.valores[i]) conceptValues[c.nombre] = (conceptValues[c.nombre] || 0) + t.valores[i]; });
    const slip: LiquidacionImportada = {
      id: `libro_${period}_${normRut(t.rut)}${r.contrato ? `_${r.contrato}` : ''}`,
      origen: 'LIBRO_EXTERNO', archivoOrigen: archivo,
      companyId: '', period, year: libro.anio, month: libro.mes,
      employeeId: emp?.id || '', employeeRut: t.rut, employeeName: t.nombre,
      employeePosition: (emp as any)?.position || '', employeeDepartment: t.centroTalana.split('|')[1] || undefined,
      contractType: ((emp as any)?.contractType || 'INDEFINIDO') as any,
      ufValue: 0, utmValue: 0, immValue: 0,
      diasTrabajados: r.dias, diasLicencia: r.diasLicencia, diasInasistencia: r.diasAusencia,
      sueldoBasePactado: r.sueldoBase, sueldoBaseProporcional: r.sueldoBase,
      horasExtras50Qty: 0, montoHorasExtras50: suma(libro, t, [/^hhs?\.? ?extra/, /^horas extra/], 'haber'),
      gratificacionLegal: grat, bonosImponibles: bonos, comisionesVentas: comisiones, semanaCorrida: semana,
      otrosImponibles: 0, totalHaberesImponibles: r.imponible,
      asignacionColacion: colacion, asignacionMovilizacion: movil, asignacionFamiliar: asigFam, viaticos, otrosNoImponibles: otrosNoImp,
      totalHaberesNoImponibles: r.noImponible, totalHaberes: r.total,
      pensionSystem: ((emp as any)?.pensionSystem || 'AFP') as any, afpTasa: 0, baseImponibleAfp: r.imponible, afpMonto: afp,
      healthSystem: ((emp as any)?.healthSystem || 'FONASA') as any, healthPlanType: ((emp as any)?.healthPlanType || 'PORCENTAJE') as any,
      saludLegal7: 0, saludAdicionalIsapre: 0, saludMontoTotal: salud,
      afcTrabajadorTasa: 0, baseImponibleAfc: r.imponible, afcTrabajadorMonto: afc, apvMonto: apv,
      totalDescuentosPrevisionales: r.descuentosLegales,
      rentaAfectaImpuesto: r.tributable, impuestoUnicoSegundaCategoria: r.impuesto, mayorRetencionSolicitada: 0,
      anticipos: r.anticipos, prestamosEmpresa: 0, otrosDescuentos: r.otrosDescuentos, totalOtrosDescuentos: r.otrosDescuentos,
      totalDescuentos: r.descuentosLegales + r.impuesto + r.otrosDescuentos,
      alcanceLiquido: r.liquidoAPago + r.anticipos, liquidoAPagar: r.liquidoAPago,
      conceptValues,
      sisMonto: sis, afcEmpleadorTasa: 0, afcEmpleadorMonto: afcEmp, mutualMonto: mutual, cotizacionEmpleadorLey21735: ley21735,
      totalAportesPatronales: aportes, costoTotalEmpresa: r.total + aportes,
      // Ya quedan centralizadas: el asiento del mes se arma desde el mismo libro (Importación inteligente),
      // así Liquidaciones de Sueldo no las vuelve a centralizar.
      estado: 'CENTRALIZADA',
      observations: `Importada desde el libro de remuneraciones${archivo ? ` (${archivo})` : ''}. Montos tal cual el libro; no se recalcula.`,
      createdAt: ahora, updatedAt: ahora,
    };
    return slip;
  });
  return {
    liquidaciones, sinFicha,
    totalImpuesto: liquidaciones.reduce((s, l) => s + l.impuestoUnicoSegundaCategoria, 0),
    totalTributable: liquidaciones.reduce((s, l) => s + l.rentaAfectaImpuesto, 0),
  };
}
