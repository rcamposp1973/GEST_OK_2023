/**
 * Proyectos: rentabilidad con datos reales del Libro Diario.
 * Por proyecto (o por centro de costo): ingresos − costos y gastos de las líneas imputadas a cada uno.
 * Solo cuentas de resultado; se omiten comprobantes anulados y el de cierre del ejercicio.
 * Lo no imputado se muestra aparte ("sin asignar"), nunca se reparte por supuesto.
 */
import type { ChartOfAccount, Voucher } from '../types';

export type Dimension = 'PROYECTO' | 'CENTRO';

export interface ElementoMaestro { id: string; code?: string; name?: string }

export interface FilaRentabilidad {
  clave: string;
  codigo: string;
  nombre: string;
  ingresos: number;
  costos: number;
  margen: number;
  /** Margen sobre ingresos, en % con un decimal; null si no hay ingresos. */
  margenPct: number | null;
  lineas: number;
  enMaestro: boolean;
}

export interface InformeRentabilidad {
  filas: FilaRentabilidad[];
  sinAsignar: FilaRentabilidad;
  total: FilaRentabilidad;
}

const norm = (s?: string) => String(s || '').trim().toUpperCase();

function fila(clave: string, codigo: string, nombre: string, enMaestro: boolean): FilaRentabilidad {
  return { clave, codigo, nombre, ingresos: 0, costos: 0, margen: 0, margenPct: null, lineas: 0, enMaestro };
}

function cerrar(f: FilaRentabilidad): FilaRentabilidad {
  f.ingresos = Math.round(f.ingresos);
  f.costos = Math.round(f.costos);
  f.margen = f.ingresos - f.costos;
  f.margenPct = f.ingresos > 0 ? Math.round((f.margen / f.ingresos) * 1000) / 10 : null;
  return f;
}

export function rentabilidad(d: {
  vouchers: Voucher[];
  accounts: Pick<ChartOfAccount, 'id' | 'code' | 'type'>[];
  dimension: Dimension;
  maestro: ElementoMaestro[];
  desde?: string; // AAAA-MM-DD
  hasta?: string; // AAAA-MM-DD
}): InformeRentabilidad {
  const tipo = new Map<string, string>();
  d.accounts.forEach(a => { tipo.set(a.id, a.type); if (a.code) tipo.set('code:' + a.code, a.type); });
  // El valor guardado en la línea puede ser el id, el código o el nombre del maestro
  const indice = new Map<string, ElementoMaestro>();
  d.maestro.forEach(m => { [m.id, m.code, m.name].forEach(k => { if (norm(k)) indice.set(norm(k), m); }); });

  const filas = new Map<string, FilaRentabilidad>();
  const sin = fila('', '', 'Sin asignar', false);
  for (const v of d.vouchers) {
    if (v.status === 'Anulado' || v.origin === 'CIERRE_ANIO') continue;
    const fecha = String(v.date || '');
    if (d.desde && fecha < d.desde) continue;
    if (d.hasta && fecha > d.hasta) continue;
    for (const l of v.lines || []) {
      const t = tipo.get(l.accountId) || tipo.get('code:' + l.accountCode);
      if (t !== 'Ingreso' && t !== 'Gasto') continue;
      const valor = d.dimension === 'PROYECTO' ? l.project : l.costCenter;
      let f = sin;
      if (norm(valor)) {
        const m = indice.get(norm(valor));
        const clave = m ? m.id : norm(valor);
        f = filas.get(clave) || fila(clave, m?.code || String(valor), m?.name || String(valor), !!m);
        filas.set(clave, f);
      }
      const deb = Number(l.debit) || 0, cre = Number(l.credit) || 0;
      if (t === 'Ingreso') f.ingresos += cre - deb; else f.costos += deb - cre;
      f.lineas++;
    }
  }
  const lista = [...filas.values()].map(cerrar).sort((a, b) => b.margen - a.margen);
  cerrar(sin);
  const total = fila('TOTAL', '', 'Total', true);
  [...lista, sin].forEach(f => { total.ingresos += f.ingresos; total.costos += f.costos; total.lineas += f.lineas; });
  return { filas: lista, sinAsignar: sin, total: cerrar(total) };
}
