// BASE COMÚN · Partes relacionadas (NIC 24).
// La marca vive en la ficha del maestro de RUT. Con ella se arman: el informe de saldos y transacciones con cada
// relacionada (para revelar en los estados financieros) y la cuadratura con la contabilidad de la otra empresa,
// cuando también se lleva en el estudio: lo que una tiene por cobrar, la otra debe tenerlo por pagar.
// Al consolidar (NIIF 10) esos saldos y transacciones se eliminan; la cuadratura es el paso previo.
import type { Auxiliary, RCVDocument } from '../types';
import type { InformeRut } from './informeRut';

export type TipoRelacion = NonNullable<Auxiliary['relacionada']>['tipo'];
export const TIPOS_RELACION: Record<TipoRelacion, string> = {
  MATRIZ: 'Matriz (controladora)', FILIAL: 'Filial (controlada)', COLIGADA: 'Coligada / asociada', MISMA_CONTROLADORA: 'Bajo el mismo control',
  SOCIO: 'Socio o accionista', DIRECTOR: 'Director o gerente', FAMILIAR: 'Familiar de socio o director', OTRA: 'Otra relación',
};

const limpiar = (r: any) => String(r ?? '').replace(/[^0-9kK]/g, '').toUpperCase();

export interface TransaccionesRelacionada { ventas: number; notasVentas: number; compras: number; notasCompras: number; documentos: number }

/** Ventas y compras con la relacionada en el período (desde el RCV; notas de crédito restan). */
export function transaccionesConRelacionada(rcv: RCVDocument[], rut: string, desde: string, hasta: string): TransaccionesRelacionada {
  const k = limpiar(rut);
  const t: TransaccionesRelacionada = { ventas: 0, notasVentas: 0, compras: 0, notasCompras: 0, documentos: 0 };
  for (const d of rcv as any[]) {
    const f = String(d.fechaEmision || d.period || '').slice(0, 10);
    if (!f || f < desde || f > hasta) continue;
    const esVenta = d.tipoRegistro === 'Venta', esCompra = d.tipoRegistro === 'Compra';
    if (!esVenta && !esCompra) continue;
    const contraparte = esVenta ? (d.rutReceptor || d.rutEmisor) : d.rutEmisor;
    if (limpiar(contraparte) !== k) continue;
    const nota = ['61', '112'].includes(String(d.tipoDoc));
    const monto = Math.round(Number(d.montoTotal) || 0);
    if (esVenta) { if (nota) t.notasVentas += monto; else t.ventas += monto; }
    else { if (nota) t.notasCompras += monto; else t.compras += monto; }
    t.documentos++;
  }
  return t;
}

export interface Cuadratura { nuestroPorCobrar: number; suyoPorPagar: number; difCobrar: number; nuestroPorPagar: number; suyoPorCobrar: number; difPagar: number; cuadra: boolean }

/** Lo que nosotros tenemos por cobrar debe estar por pagar en la otra empresa, y al revés. */
export function cuadrarConRelacionada(nuestro: InformeRut, suyo: InformeRut): Cuadratura {
  const difCobrar = nuestro.porCobrar - suyo.porPagar;
  const difPagar = nuestro.porPagar - suyo.porCobrar;
  return { nuestroPorCobrar: nuestro.porCobrar, suyoPorPagar: suyo.porPagar, difCobrar, nuestroPorPagar: nuestro.porPagar, suyoPorCobrar: suyo.porCobrar, difPagar, cuadra: difCobrar === 0 && difPagar === 0 };
}
