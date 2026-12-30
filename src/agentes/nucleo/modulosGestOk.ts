// Dónde está cada cosa en Gest_OK, para responder preguntas que no son revisiones sino "¿dónde veo…?" o "dame un resumen de…".
import { raices } from './preguntas';

export interface ModuloGestOk { id: string; nombre: string; para: string; claves: string }

export const MODULOS_GESTOK: ModuloGestOk[] = [
  { id: 'formulario29', nombre: 'Impuestos F29', para: 'Ver el resumen del F29 de cada mes: débito, crédito, PPM, retenciones y total a pagar.', claves: 'f29 iva mensual ppm debito credito fiscal declaracion mensual' },
  { id: 'rcv', nombre: 'Carga RCV Compra/Venta', para: 'Compras, ventas y boletas de honorarios del mes según el SII.', claves: 'rcv registro compras ventas facturas boletas honorarios documentos sii' },
  { id: 'libroDiario', nombre: 'Libro Diario', para: 'Todos los comprobantes del período, en orden.', claves: 'libro diario asientos comprobantes' },
  { id: 'libroMayor', nombre: 'Libro Mayor', para: 'Movimientos y saldo de una cuenta.', claves: 'libro mayor saldo cuenta movimientos' },
  { id: 'balance8', nombre: 'Balance 8 Columnas', para: 'Balance tributario de 8 columnas.', claves: 'balance columnas tributario sumas saldos' },
  { id: 'estadoResultados', nombre: 'Estado de Resultados', para: 'Ingresos, costos, gastos y resultado del período.', claves: 'estado resultados utilidad perdida ganancia ingresos gastos' },
  { id: 'balanceIFRS', nombre: 'Balance IFRS', para: 'Estado de situación financiera por rubro IFRS.', claves: 'ifrs situacion financiera rubros fecu' },
  { id: 'liquidaciones', nombre: 'Liquidaciones de Sueldos', para: 'Liquidaciones del mes, resumen para Previred y archivo Previred.', claves: 'liquidaciones sueldos remuneraciones previred cotizaciones afp salud nomina' },
  { id: 'employees', nombre: 'Ficha de Empleados', para: 'Datos, contratos y fechas de cada trabajador.', claves: 'empleados trabajadores ficha contrato ingreso termino personal' },
  { id: 'conciliacionBancaria', nombre: 'Conciliación Bancaria', para: 'Cartola contra el mayor del banco.', claves: 'conciliacion bancaria banco cartola cheques' },
  { id: 'analisisCuentas', nombre: 'Compensar', para: 'Compensar partidas (misma cuenta, entre RUT o con otras cuentas) y ver partidas abiertas.', claves: 'compensar compensacion analisis cuentas partidas abiertas calce pareo auxiliar' },
  { id: 'ddjj', nombre: 'Declaraciones Juradas SII', para: 'DJ 1887, 1879 y otras.', claves: 'ddjj declaraciones juradas 1887 1879' },
  { id: 'estadosTributarios', nombre: 'Estados financieros firmados', para: 'Balance de 8 columnas, balance IFRS y estado de resultados con la firma del contador.', claves: 'firma firmado firmar balance estado resultados ifrs contador representante' },
  { id: 'rentaAnual', nombre: 'Renta anual', para: 'RLI y capital propio tributario.', claves: 'renta anual rli capital propio f22 operacion' },
  { id: 'registrosRes19', nombre: 'Registros tributarios (Res. 19)', para: 'RAI, DDAN, REX, SAC y anexos según régimen.', claves: 'res19 resolucion registros rai ddan rex sac anexos' },
  { id: 'informeCentroCosto', nombre: 'Tabla dinámica por análisis', para: 'Gasto por cuenta, centro de costo, ítem o análisis propio, mes a mes.', claves: 'tabla dinamica centro costo item gasto analisis reporte' },
  { id: 'activoFijo', nombre: 'Activo Fijo', para: 'Bienes y depreciación.', claves: 'activo fijo depreciacion bienes' },
  { id: 'flujoDeCaja', nombre: 'Flujo de Caja', para: 'Entradas y salidas de dinero.', claves: 'flujo caja' },
  { id: 'agingDeudas', nombre: 'Antigüedad de deudas', para: 'Antigüedad de lo que se cobra y se paga.', claves: 'aging antiguedad deudas cartera' },
  { id: 'auxiliaries', nombre: 'Maestro de RUT', para: 'Clientes, proveedores, honorarios y trabajadores.', claves: 'auxiliares maestro rut clientes proveedores' },
  { id: 'accounts', nombre: 'Plan de Cuentas', para: 'Las cuentas de la empresa.', claves: 'plan cuentas' },
];

/** Módulos que responden la pregunta (al menos una palabra clave en común). */
export function buscarModulos(texto: string, max = 2): ModuloGestOk[] {
  const r = new Set(raices(texto));
  if (!r.size) return [];
  return MODULOS_GESTOK.map(m => ({ m, n: raices(m.claves).filter(w => r.has(w)).length }))
    .filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, max).map(x => x.m);
}
