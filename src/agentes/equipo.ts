// EQUIPO DE AGENTES · Seis agentes definidos por el resultado que entregan.
// Para que un agente haga algo nuevo se le agrega una habilidad (ver revisor/controles.ts); el agente no se rehace.
import type { DefinicionAgente, Habilidad, IdAgente } from './nucleo/tipos';
import { CONTROLES_REVISOR } from './revisor/controles';
import { HABILIDADES_TESORERIA } from './tesoreria/controles';
import { HABILIDADES_REGISTRO } from './registro/controles';
import { HABILIDADES_TRIBUTARIO } from './tributario/controles';

export const EQUIPO: DefinicionAgente[] = [
  {
    id: 'recolector', nombre: 'Recolector', cargo: 'Documentos completos del mes', estado: 'ACTIVO', nivelMaximo: 1,
    responsabilidades: ['Cruza los XML con el RCV y dice qué falta', 'Detecta documentos duplicados'],
    nuncaHace: ['Modificar la contabilidad', 'Dar por recibido un documento que no está'],
  },
  {
    id: 'registrador', nombre: 'Registrador', cargo: 'Mes contabilizado', estado: 'ACTIVO', nivelMaximo: 1,
    responsabilidades: ['Propone la cuenta de cada compra según tu criterio', 'Detecta comprobantes en otro período', 'Detecta gastos sin clasificar'],
    nuncaHace: ['Contabilizar sin aprobación', 'Crear cuentas o auxiliares', 'Cambiar el período que fija el RCV'],
  },
  {
    id: 'cuadrador', nombre: 'Cuadrador', cargo: 'Saldos compensados y bancos conciliados', estado: 'ACTIVO', nivelMaximo: 2,
    responsabilidades: ['Muestra los movimientos de cartola sin explicar', 'Calza cobros y pagos con sus documentos', 'Revisa saldos y vencimientos'],
    nuncaHace: ['Dar por conciliada una diferencia', 'Inventar el origen de un movimiento', 'Pagar'],
  },
  {
    id: 'fiscal', nombre: 'Fiscal', cargo: 'F29, sueldos y renta preparados', estado: 'ACTIVO', nivelMaximo: 1,
    responsabilidades: ['Sigue el estado y el plazo del F29', 'Cuadra retenciones y movimientos de personal', 'Revisa declaraciones juradas y registros del año'],
    nuncaHace: ['Presentar al SII o a Previred', 'Cambiar tasas o tablas oficiales', 'Ajustar sin documento'],
  },
  {
    id: 'guardian', nombre: 'Guardián', cargo: 'Mes sin errores ocultos', estado: 'ACTIVO', nivelMaximo: 0,
    responsabilidades: ['Revisa el trabajo de los demás con controles fijos', 'Entrega un informe con semáforo', 'Devuelve cada observación a quien preparó ese trabajo'],
    nuncaHace: ['Corregir el trabajo ajeno', 'Aprobar en nombre del contador', 'Ocultar una observación'],
  },
  {
    id: 'enlace', nombre: 'Enlace', cargo: 'Respuestas del cliente', estado: 'EN_PREPARACION', nivelMaximo: 1,
    responsabilidades: ['Redactará las consultas al cliente', 'Ordenará sus respuestas y respaldos'],
    nuncaHace: ['Enviar algo al cliente sin tu aprobación'],
  },
];

/** Todas las habilidades registradas. Agregar una habilidad aquí es la forma de hacer crecer a un agente. */
export const HABILIDADES: Habilidad[] = [...HABILIDADES_REGISTRO, ...HABILIDADES_TESORERIA, ...HABILIDADES_TRIBUTARIO, ...CONTROLES_REVISOR];

export const habilidadesDe = (id: IdAgente) => HABILIDADES.filter(h => h.agente === id);
export const agente = (id: IdAgente) => EQUIPO.find(a => a.id === id)!;
