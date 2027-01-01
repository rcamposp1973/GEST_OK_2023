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
  noGravada: number;                 // incluye colación y movilización
  colacionMovilizacion?: number;     // la parte de noGravada que es colación y movilización
  exenta?: number;                   // undefined = no se sabe
  zonaExtrema?: number;              // undefined = no se sabe
  cotizacionesTrabajador: number;
  aportesEmpleador: number;
  imponible: number;
  jornada?: 'COMPLETA' | 'PARCIAL';  // undefined = no se sabe
}
export interface Termino {
  mes: number;
  /** Finiquito aprobado ante ministro de fe y pagado (letra F). undefined = no se sabe */
  finiquitado?: boolean;
  /** Montos del finiquito, ya clasificados por el contador. undefined = sin clasificar */
  noGravada?: number; renta?: number;
}
export interface Trabajador {
  rut: string; nombre: string;
  agricola?: boolean;
  /** Socio, accionista o empresario individual con sueldo empresarial */
  sueldoEmpresarial?: boolean;
  /** Términos de contrato del año */
  terminos?: Termino[];
  meses: MesTrabajador[];            // puede traer más de una fila por mes (recontratación)
}
export interface PagoHonorario {
  rut: string; nombre: string; mes: number;
  bruto: number; retencion: number;
  /** Honorario art. 42 N° 2, director art. 48 con tasa 10% o 35%, o servicio en Isla de Pascua. undefined = no se sabe */
  tipo?: 'HONORARIO' | 'DIRECTOR_10' | 'DIRECTOR_35' | 'ISLA_PASCUA';
}
export interface Declarante { rut: string; razonSocial: string; direccion?: string; comuna?: string; correo?: string; telefono?: string; rutRepresentante?: string; /** Quien elaboró los registros empresariales (solo DJ 1948) */ rutElaborador?: string }
/** Respuestas del contador sobre toda la declaración. undefined = sin responder */
export interface Opciones1887 { accesorias?: boolean; agricolas?: boolean; factoresConfirmados?: boolean; rutDeclarante?: string }
export interface Opciones1879 { islaPascua?: boolean; factoresConfirmados?: boolean; rutDeclarante?: string }
