// BASE COMÚN · Alertas: lo pendiente de la empresa, calculado desde sus propios datos (nada se inventa).
// Cada alerta dice qué pasa, cuánto y dónde resolverlo (módulo).
import type { Auxiliary, Employee, PayrollSlip, RCVDocument, Voucher } from '../types';
import { cuentaCorrientePersonal } from './cuentaPersonal';
import { revisarMaestro } from '../servicios/maestroRutPuro';
import { productosBajoMinimo } from './costoVentas';
import type { ProductService } from '../types';

export type Gravedad = 'ALTA' | 'MEDIA' | 'INFO';
export interface Alerta { id: string; gravedad: Gravedad; titulo: string; detalle: string; modulo: string }

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const nombreMes = (p: string) => `${MESES[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}`;
export const periodoAnterior = (hoy: string) => {
  const y = Number(hoy.slice(0, 4)), m = Number(hoy.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};
const pesos = (n: number) => '$' + Math.round(n).toLocaleString('es-CL');

export function calcularAlertas(d: {
  hoy: string; vouchers: Voucher[]; rcv: RCVDocument[]; slips: PayrollSlip[]; auxiliares: Auxiliary[]; empleados: Employee[];
  companyRut: string; cuentaPersonalId?: string; productos?: ProductService[];
}): Alerta[] {
  const out: Alerta[] = [];
  const ant = periodoAnterior(d.hoy);
  const dia = Number(d.hoy.slice(8, 10));
  const validos = d.vouchers.filter(v => v.status !== 'Anulado');

  // 1. RCV del mes anterior sin contabilizar
  const rcvPend = d.rcv.filter(x => x.period === ant && !(x as any).estadoContabilizado && ['Compra', 'Venta', 'Honorario', 'Honorarios'].includes(String((x as any).tipoRegistro)));
  if (rcvPend.length) out.push({ id: 'rcv', gravedad: 'ALTA', titulo: `RCV de ${nombreMes(ant)}: ${rcvPend.length} documento(s) sin contabilizar`, detalle: 'Contabilízalos antes de preparar el F29.', modulo: 'rcv' });

  // 2. F29 del mes anterior sin contabilizar (plazo: día 20 para quien declara por internet y emite facturas electrónicas)
  const f29 = validos.some(v => (v as any).origin === 'F29' && v.period === ant);
  if (!f29 && dia <= 20) out.push({ id: 'f29', gravedad: dia >= 15 ? 'ALTA' : 'MEDIA', titulo: `F29 de ${nombreMes(ant)} sin contabilizar`, detalle: `Plazo hasta el 20 de ${MESES[Number(d.hoy.slice(5, 7)) - 1]} (declaración por internet).`, modulo: 'formulario29' });

  // 3. Remuneraciones del mes anterior calculadas y sin centralizar; Previred
  const slipsAnt = d.slips.filter(s => s.period === ant);
  if (slipsAnt.length) {
    const centralizado = validos.some(v => (v as any).origin === 'REMUNERACIONES' && v.period === ant);
    if (!centralizado) out.push({ id: 'remu', gravedad: 'MEDIA', titulo: `Remuneraciones de ${nombreMes(ant)} sin centralizar`, detalle: `${slipsAnt.length} liquidación(es) calculadas.`, modulo: 'liquidaciones' });
    if (dia <= 13) out.push({ id: 'previred', gravedad: dia >= 10 ? 'ALTA' : 'INFO', titulo: `Cotizaciones de ${nombreMes(ant)}`, detalle: 'Pago electrónico en Previred hasta el día 13.', modulo: 'liquidaciones' });
  }

  // 4. Comprobantes descuadrados
  const desc = validos.filter(v => v.status === 'Descuadrado' || (v as any).isDescuadrado);
  if (desc.length) out.push({ id: 'descuadrados', gravedad: 'ALTA', titulo: `${desc.length} comprobante(s) descuadrado(s)`, detalle: `N° ${desc.slice(0, 6).map(v => v.voucherNumber).join(', ')}${desc.length > 6 ? '…' : ''}`, modulo: 'vouchers' });

  // 5. Cuenta del personal: documentos vencidos
  if (d.cuentaPersonalId) {
    const cp = cuentaCorrientePersonal(d.vouchers, d.cuentaPersonalId, d.hoy);
    const venc = cp.flatMap(t => t.documentos.filter(x => x.saldo > 0 && x.diasVencido > 0));
    if (venc.length) out.push({ id: 'personal', gravedad: 'MEDIA', titulo: `${venc.length} documento(s) del personal vencido(s)`, detalle: `Saldo vencido ${pesos(venc.reduce((s, x) => s + x.saldo, 0))}.`, modulo: 'cuentaPersonal' });
  }

  // 6. Maestro de RUT
  const m = revisarMaestro(d.auxiliares, d.empleados, d.rcv, d.companyRut);
  if (m.duplicados.length) out.push({ id: 'rutdup', gravedad: 'MEDIA', titulo: `${m.duplicados.length} RUT repetido(s) en el maestro`, detalle: 'Deja una sola ficha por RUT.', modulo: 'auxiliaries' });
  if (m.dvInvalidos.length) out.push({ id: 'rutdv', gravedad: 'INFO', titulo: `${m.dvInvalidos.length} RUT con dígito verificador incorrecto`, detalle: 'Revisa cómo se escribieron.', modulo: 'auxiliaries' });
  if (m.contrapartesFuera.length || m.trabajadoresFuera.length) out.push({ id: 'rutfalta', gravedad: 'INFO', titulo: `${m.contrapartesFuera.length + m.trabajadoresFuera.length} RUT sin ficha en el maestro`, detalle: 'Clientes, proveedores o trabajadores que aún no están en el maestro.', modulo: 'auxiliaries' });

  const bajos = productosBajoMinimo(d.productos || []);
  if (bajos.length) out.push({ id: 'stockmin', gravedad: 'MEDIA', titulo: `Aviso de compra: ${bajos.length} producto(s) en o bajo el stock mínimo`, detalle: bajos.slice(0, 3).map(b => `${b.name} (${b.stock.toLocaleString('es-CL')} de ${b.minimo.toLocaleString('es-CL')})`).join(', ') + (bajos.length > 3 ? '…' : ''), modulo: 'stockKardex' });

  const orden: Record<Gravedad, number> = { ALTA: 0, MEDIA: 1, INFO: 2 };
  return out.sort((a, b) => orden[a.gravedad] - orden[b.gravedad]);
}
