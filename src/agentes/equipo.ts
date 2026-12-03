// EQUIPO DE AGENTES · Los cuatro cargos del departamento contable, definidos como datos.
// Para que un agente haga algo nuevo se le agrega una habilidad (ver revisor/controles.ts); el agente no se rehace.
import type { DefinicionAgente, Habilidad, IdAgente } from './nucleo/tipos';
import { CONTROLES_REVISOR } from './revisor/controles';
import { HABILIDADES_TESORERIA } from './tesoreria/controles';
import { HABILIDADES_REGISTRO } from './registro/controles';
import { HABILIDADES_TRIBUTARIO } from './tributario/controles';

export const EQUIPO: DefinicionAgente[] = [
  {
    id: 'registro', nombre: 'Registro', cargo: 'Analista contable', estado: 'ACTIVO', nivelMaximo: 1,
    responsabilidades: ['Baja RCV y XML y los cruza', 'Propone la contabilización de compras y ventas', 'Detecta duplicados y documentos de otro período', 'Prepara centralizaciones de sueldos y honorarios'],
    nuncaHace: ['Contabilizar sin aprobación', 'Crear cuentas o auxiliares', 'Cambiar el período que fija el RCV'],
  },
  {
    id: 'tesoreria', nombre: 'Tesorería', cargo: 'Analista de tesorería', estado: 'ACTIVO', nivelMaximo: 2,
    responsabilidades: ['Carga cartolas y concilia banco contra mayor', 'Calza cobros y pagos con facturas', 'Mantiene el análisis de cuentas mes a mes', 'Arma saldos de clientes y proveedores'],
    nuncaHace: ['Dar por conciliada una diferencia', 'Inventar el origen de un movimiento', 'Pagar o preparar nóminas de pago'],
  },
  {
    id: 'tributario', nombre: 'Tributario y cierre', cargo: 'Contador tributario', estado: 'ACTIVO', nivelMaximo: 1,
    responsabilidades: ['Prepara el borrador del F29', 'Cuadra sueldos contra Previred y LRE', 'Propone ajustes de cierre', 'Prepara DDJJ (al cierre del año) y estados financieros'],
    nuncaHace: ['Presentar al SII o a Previred', 'Cambiar tasas o tablas oficiales', 'Ajustar sin documento'],
  },
  {
    id: 'revisor', nombre: 'Revisor', cargo: 'Contador auditor', estado: 'ACTIVO', nivelMaximo: 0,
    responsabilidades: ['Revisa el trabajo del mes con controles fijos', 'Entrega un informe con semáforo', 'Devuelve cada observación a quien preparó ese trabajo'],
    nuncaHace: ['Corregir el trabajo ajeno', 'Aprobar en nombre del contador', 'Ocultar una observación'],
  },
];

/** Todas las habilidades registradas. Agregar una habilidad aquí es la forma de hacer crecer a un agente. */
export const HABILIDADES: Habilidad[] = [...HABILIDADES_REGISTRO, ...HABILIDADES_TESORERIA, ...HABILIDADES_TRIBUTARIO, ...CONTROLES_REVISOR];

export const habilidadesDe = (id: IdAgente) => HABILIDADES.filter(h => h.agente === id);
export const agente = (id: IdAgente) => EQUIPO.find(a => a.id === id)!;
