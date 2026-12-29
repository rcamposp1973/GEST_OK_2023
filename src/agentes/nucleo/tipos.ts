// NÚCLEO DE AGENTES · Tipos comunes.
//
// Idea central (para que los agentes evolucionen sin rehacerlos):
//  - Un AGENTE se define por el resultado que entrega (Recolector, Registrador, Cuadrador, Fiscal, Guardián, Enlace), con datos y no con código.
//  - Una HABILIDAD es una tarea concreta y versionada (un control, una propuesta). Los agentes crecen sumando
//    habilidades o subiendo su versión; nunca hay que crear un agente nuevo para hacer algo nuevo.
//  - Un HALLAZGO es lo que entrega una habilidad: estado, cifras con su fuente y evidencia verificable.
//    Las cifras las calcula el sistema (código probado); un modelo de IA, cuando se use, solo redacta y prioriza,
//    y su texto se verifica contra estas cifras antes de mostrarse (ver razonador.ts).

export type IdAgente = 'recolector' | 'registrador' | 'cuadrador' | 'fiscal' | 'guardian' | 'enlace';
/** Registros guardados con los nombres del equipo anterior (bitácora y preguntas). */
const ANTERIORES: Record<string, IdAgente> = { registro: 'registrador', tesoreria: 'cuadrador', tributario: 'fiscal', revisor: 'guardian' };
export const idAgente = (x: unknown): IdAgente => ANTERIORES[String(x || 'guardian')] || (String(x || 'guardian') as IdAgente);

/** Semáforo de un hallazgo. SIN_DATOS = el control no se pudo hacer y dice qué falta (nunca se rellena con supuestos). */
export type EstadoHallazgo = 'OK' | 'OBSERVACION' | 'DIFERENCIA' | 'SIN_DATOS';

/** Niveles de autonomía: 0 observa, 1 propone borradores, 2 ejecuta lo rutinario con reglas ya aprobadas. */
export type NivelAutonomia = 0 | 1 | 2;

/** De dónde sale una cifra o una observación. Si no se puede señalar la fuente, el hallazgo no se publica. */
export interface Evidencia {
  tipo: 'COMPROBANTE' | 'RCV' | 'F29' | 'LIQUIDACION' | 'CUENTA' | 'CARTOLA' | 'ANALISIS' | 'PARAMETRO';
  /** Texto corto que la persona reconoce: "Comprobante N° 125", "Factura 33 folio 4581 de 76.123.456-7". */
  ref: string;
  /** Módulo de Gest_OK donde se revisa. */
  modulo?: string;
  /** Identifica este elemento entre meses (p. ej. una partida, un RUT, un par de calce). Con ella el contador lo puede
   *  descartar ("no corresponde") y el agente lo aprende: no lo vuelve a contar, pero informa cuántos descartó. */
  clave?: string;
}

/** Elemento que el contador descartó, con su motivo. Clave: `${habilidadId}#${clave del elemento}`. */
export interface Descarte { habilidadId: string; clave: string; motivo: string; por: string; en: string; ref?: string }

export interface Cifra { etiqueta: string; valor: number; fuente: string; /** true = cantidad (documentos, cuentas); si no, pesos. */ cantidad?: boolean }

export interface Hallazgo {
  habilidadId: string;
  habilidadVersion: number;
  /** Identifica el hallazgo de forma estable (habilidad + período + detalle). Sirve para aprender del contador. */
  clave: string;
  estado: EstadoHallazgo;
  titulo: string;
  detalle: string;
  cifras: Cifra[];
  evidencia: Evidencia[];
  /** Agente que debe corregir (las observaciones del Revisor vuelven a quien preparó ese trabajo). */
  devolverA?: IdAgente;
  /** Módulo donde se resuelve. */
  modulo?: string;
}

/** Datos con los que trabaja una habilidad. Todo viene de Gest_OK; nada se inventa. */
export interface ContextoRevision {
  periodo: string; // AAAA-MM revisado
  hoy: string;     // AAAA-MM-DD
  vouchers: any[];
  accounts: any[];
  rcv: any[];
  liquidaciones: any[];
  f29: any[];
  /** Parámetros contables del RCV (cuentas de IVA) y del F29 (impuesto único, retención de honorarios). */
  parametrosRcv: Record<string, any> | null;
  parametrosF29: Record<string, any> | null;
  pareos?: any[];
  /** Conciliaciones bancarias guardadas (con sus líneas de cartola). */
  conciliaciones?: any[];
  /** RUT de la empresa (para identificar sus XML emitidos). */
  empresaRut?: string;
  /** Bienes del activo fijo (para el cierre del ejercicio). */
  activosFijos?: any[];
  /** Reglas de glosa guardadas en la conciliación y auxiliares (para proponer la cuenta de un movimiento de cartola). */
  reglasGlosa?: any[];
  auxiliares?: any[];
  /** Elementos que el contador descartó (lo que el agente aprendió). */
  descartados?: Map<string, Descarte>;
  /** Índice de XML cargados: id (RUT emisor_tipo_folio) → período. null/undefined = la empresa no carga XML. */
  xmlIndice?: Record<string, string> | null;
  cierresAnalisis?: any[];
  /** Régimen tributario de la empresa y respuestas anuales de los registros de rentas empresariales (Res. 19), por año comercial. */
  regimenTributario?: string;
  res19PorAnio?: Record<number, Record<string, boolean | null>>;
  /** Fecha hasta la que se listan los vencimientos de cuentas por pagar (AAAA-MM-DD). Si falta, hoy + 7 días. */
  fechaVencimientos?: string;
  /** Fichas de trabajadores (fechas y tipo de contrato), para el movimiento de personal de Previred. */
  trabajadores?: any[];
  /** Análisis propios de la empresa (comuna, ciudad, país…), para las habilidades de gestión. */
  columnasPropias?: string[];
}

export interface Habilidad<C = ContextoRevision> {
  id: string;
  version: number;
  agente: IdAgente;
  nombre: string;
  /** Qué revisa, en palabras del contador. */
  descripcion: string;
  ejecutar: (c: C) => Hallazgo[];
}

export interface DefinicionAgente {
  id: IdAgente;
  nombre: string;
  cargo: string;
  responsabilidades: string[];
  nuncaHace: string[];
  /** 'ACTIVO' = disponible; 'EN_PREPARACION' = definido pero aún sin habilidades habilitadas. */
  estado: 'ACTIVO' | 'EN_PREPARACION';
  nivelMaximo: NivelAutonomia;
}
