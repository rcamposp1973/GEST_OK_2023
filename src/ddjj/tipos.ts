/**
 * Motor de declaraciones juradas de renta. INDEPENDIENTE de Gest_OK: no importa nada de fuera de src/ddjj
 * (ni Firestore ni los tipos de la app), para usarlo también en el sistema independiente.
 * Un dato que no se conoce va `undefined` y el motor lo informa como pendiente: nunca lo reemplaza por 0.
 */
export type Nivel = 'ERROR' | 'PENDIENTE' | 'AVISO'; // ERROR y PENDIENTE impiden dar la declaración por lista
export interface Observacion { nivel: Nivel; codigo: string; rut?: string; mes?: number; mensaje: string }

/** Lo pagado a un trabajador en un mes, en pesos sin actualizar. */
export interface MesTrabajador {
  mes: number;                       // 1..12
  rentaNeta: number;                 // afecta a impuesto único, ya descontadas las cotizaciones
  impuestoUnico: number;
  mayorRetencion: number;
  noGravada: number;
  exenta?: number;                   // undefined = no se sabe
  zonaExtrema?: number;              // undefined = no se sabe
  cotizacionesTrabajador: number;
  aportesEmpleador: number;
  imponible: number;
  jornada: 'COMPLETA' | 'PARCIAL';
}
export interface Trabajador {
  rut: string; nombre: string;
  agricola?: boolean;
  /** Socio, accionista o empresario individual con sueldo empresarial */
  sueldoEmpresarial?: boolean;
  /** AAAA-MM-DD del último término de contrato, si lo hubo */
  termino?: string;
  /** Hay un finiquito cuyos montos todavía no se clasifican (renta, no gravado o no renta) */
  finiquitoSinClasificar?: boolean;
  meses: MesTrabajador[];            // puede traer más de una fila por mes (recontratación)
}
export interface PagoHonorario {
  rut: string; nombre: string; mes: number;
  bruto: number; retencion: number;
  /** undefined = no se sabe si es honorario (art. 42 N° 2) o participación de director (art. 48) */
  tipo?: 'HONORARIO' | 'DIRECTOR';
}
export interface Declarante { rut: string; razonSocial: string }
