// Registros tributarios de rentas empresariales: qué se exige a cada empresa según su régimen
// (Res. Ex. SII N°19/2021, modificada por la Res. Ex. N°90/2022; Pro Pyme general: Res. Ex. N°37/2021).
// Matriz aprobada por Ramón el 07/12/2026: "exigible" avisa (no bloquea); "propuesto" se ofrece armado.

export type RegimenRes19 = '14A' | '14D3' | '14D8' | 'PRESUNTA' | 'SIN_DEFINIR';
export type EstadoRegistro = 'EXIGIBLE' | 'PROPUESTO' | 'LIBERADO' | 'NO_APLICA';

export const NOMBRE_REGIMEN_RES19: Record<RegimenRes19, string> = {
  '14A': 'Régimen general (14 A, semi integrado)',
  '14D3': 'Pro Pyme general (14 D N°3)',
  '14D8': 'Pro Pyme transparente (14 D N°8)',
  PRESUNTA: 'Renta presunta',
  SIN_DEFINIR: 'Sin régimen definido',
};

/** Normaliza el régimen guardado en la empresa. No supone: si no se reconoce, queda "sin definir". */
export function regimenRes19(r?: string | null): RegimenRes19 {
  const s = String(r || '').toUpperCase();
  if (!s.trim()) return 'SIN_DEFINIR';
  if (s.includes('PRESUNTA')) return 'PRESUNTA';
  if (s.includes('D8') || s.includes('TRANSPARENTE')) return '14D8';
  if (s.includes('D3') || s.includes('PROPYME') || s.includes('PRO PYME')) return '14D3';
  if (s.includes('14_A') || s.includes('14 A') || s.includes('SEMI')) return '14A';
  return 'SIN_DEFINIR';
}

/** Lo que no sale de la contabilidad: se pregunta una vez por año comercial. null = sin responder. */
export interface RespuestasRes19 {
  rentasExentas: boolean | null;        // rentas exentas de impuestos finales, ingresos no renta o rentas con tributación cumplida
  retirosExceso2014: boolean | null;    // retiros en exceso determinados al 31/12/2014 pendientes
  devolucionCapital: boolean | null;    // devolución de capital en el año
  reinversiones: boolean | null;        // reinversiones con saldo al 31/12/2016 (o adquisición de acciones de pago)
  socioTerminoGiro: boolean | null;     // es propietaria de una empresa que terminó giro y no se han adjudicado los bienes
  primerAnio: boolean | null;           // primer año con registros en Gest_OK o cambio al régimen 14 A
}

export const RESPUESTAS_VACIAS: RespuestasRes19 = {
  rentasExentas: null, retirosExceso2014: null, devolucionCapital: null, reinversiones: null, socioTerminoGiro: null, primerAnio: null,
};

export const PREGUNTAS_RES19: { id: keyof RespuestasRes19; texto: string; ayuda: string }[] = [
  { id: 'rentasExentas', texto: '¿La empresa tiene o recibió en el año rentas exentas de impuestos finales, ingresos no constitutivos de renta o rentas con tributación cumplida?', ayuda: 'Si la respuesta es no (y también las dos siguientes), queda liberada de llevar RAI, DDAN y REX (resolutivo 3).' },
  { id: 'retirosExceso2014', texto: '¿Mantiene retiros en exceso determinados al 31/12/2014 pendientes de imputar?', ayuda: 'Si es sí, no puede liberarse de los registros y debe llevar el control del Anexo 3 por socio.' },
  { id: 'devolucionCapital', texto: '¿Hizo una devolución de capital en el año?', ayuda: 'Si es sí, debe reconstituir RAI y DDAN al cierre de este año (resolutivo 3).' },
  { id: 'reinversiones', texto: '¿Mantiene reinversiones con saldo al 31/12/2016 o acciones de pago sin enajenar?', ayuda: 'Si es sí, lleva el registro separado de reinversiones por socio (resolutivo 8).' },
  { id: 'socioTerminoGiro', texto: '¿Es dueña de una empresa que terminó giro y cuyos bienes aún no se le adjudican?', ayuda: 'Si es sí, lleva el control de rentas del Anexo 5 (resolutivo 15).' },
  { id: 'primerAnio', texto: '¿Es el primer año que se llevan estos registros en Gest_OK, o la empresa se cambió este año al régimen 14 A?', ayuda: 'Si es sí, hay que registrar los saldos iniciales (Anexo 1.1 o resolutivo 12).' },
];

export interface RegistroRes19 {
  id: 'RAI_DDAN_REX' | 'SAC' | 'RLI' | 'SALDOS_INICIALES' | 'RETIROS_EXCESO' | 'DEPRECIACION' | 'TERMINO_GIRO' | 'PARTIDAS_ART21' | 'REINVERSIONES';
  nombre: string;
  anexo: string;
  formato: 'OBLIGATORIO' | 'OPCIONAL' | 'SIN_FORMATO';
}

export const REGISTROS_RES19: RegistroRes19[] = [
  { id: 'RAI_DDAN_REX', nombre: 'Registros RAI, DDAN y REX', anexo: 'Anexo 1', formato: 'OBLIGATORIO' },
  { id: 'SAC', nombre: 'Saldo acumulado de créditos (SAC)', anexo: 'Anexo 1', formato: 'OBLIGATORIO' },
  { id: 'RLI', nombre: 'Determinación de la renta líquida imponible', anexo: 'Anexo 2', formato: 'OBLIGATORIO' },
  { id: 'SALDOS_INICIALES', nombre: 'Saldos iniciales de los registros', anexo: 'Anexo 1.1', formato: 'OBLIGATORIO' },
  { id: 'RETIROS_EXCESO', nombre: 'Retiros en exceso al 31/12/2014', anexo: 'Anexo 3', formato: 'OPCIONAL' },
  { id: 'DEPRECIACION', nombre: 'Control de depreciación normal y acelerada', anexo: 'Anexo 4', formato: 'OPCIONAL' },
  { id: 'TERMINO_GIRO', nombre: 'Rentas de término de giro no adjudicadas', anexo: 'Anexo 5', formato: 'OPCIONAL' },
  { id: 'PARTIDAS_ART21', nombre: 'Partidas del art. 21 con sus beneficiarios', anexo: 'Resolutivo 6', formato: 'SIN_FORMATO' },
  { id: 'REINVERSIONES', nombre: 'Reinversiones por socio', anexo: 'Resolutivo 8', formato: 'OPCIONAL' },
];

export interface EvaluacionRegistro extends RegistroRes19 {
  estado: EstadoRegistro;
  motivo: string;
  /** La respuesta que decide el estado aún no se ha dado: el estado es provisorio. */
  faltaResponder: boolean;
}

const no = (b: boolean | null) => b === false;
const si = (b: boolean | null) => b === true;

/** Qué registro es exigible, propuesto, liberado o no aplica, según régimen y respuestas del año. */
export function evaluarRegistrosRes19(regimen: RegimenRes19, r: RespuestasRes19): EvaluacionRegistro[] {
  return REGISTROS_RES19.map(reg => {
    const out = (estado: EstadoRegistro, motivo: string, faltaResponder = false): EvaluacionRegistro => ({ ...reg, estado, motivo, faltaResponder });
    if (regimen === 'SIN_DEFINIR') return out('NO_APLICA', 'Define el régimen tributario de la empresa para saber qué registros se exigen.', true);
    if (regimen === 'PRESUNTA') return out('NO_APLICA', 'Renta presunta no lleva registros de rentas empresariales.');

    if (regimen === '14D8') {
      if (reg.id === 'DEPRECIACION') return out('PROPUESTO', 'Control útil del activo fijo; no es un registro exigido a este régimen.');
      if (reg.id === 'PARTIDAS_ART21') return out('PROPUESTO', 'Detalle útil para la renta anual; no es un registro exigido a este régimen.');
      return out('NO_APLICA', 'Pro Pyme transparente atribuye sus rentas a los dueños y no lleva estos registros.');
    }

    if (regimen === '14D3') {
      switch (reg.id) {
        case 'RAI_DDAN_REX': return out('EXIGIBLE', 'Pro Pyme general lleva RAI y REX con el formato de la Res. 37/2021 (sin DDAN).');
        case 'SAC': return out('EXIGIBLE', 'Pro Pyme general lleva SAC con el formato de la Res. 37/2021.');
        case 'RLI': return out('PROPUESTO', 'Pro Pyme general determina su base imponible con otro esquema; el Anexo 2 se ofrece como referencia.');
        case 'SALDOS_INICIALES': return out('NO_APLICA', 'Solo se exige cuando la empresa se cambia al régimen 14 A (resolutivo 12).');
        case 'RETIROS_EXCESO':
          if (si(r.retirosExceso2014)) return out('EXIGIBLE', 'Mantiene retiros en exceso al 31/12/2014: control por socio. El formato del Anexo 3 es opcional.');
          return out('NO_APLICA', r.retirosExceso2014 === null ? 'Falta responder si mantiene retiros en exceso al 31/12/2014.' : 'No mantiene retiros en exceso al 31/12/2014.', r.retirosExceso2014 === null);
        case 'DEPRECIACION': return out('PROPUESTO', 'Control del activo fijo con el formato del Anexo 4.');
        case 'TERMINO_GIRO': return out('NO_APLICA', 'El Anexo 5 es para propietarios del régimen 14 A.');
        case 'PARTIDAS_ART21': return out('PROPUESTO', 'Detalle de gastos rechazados y beneficiarios, útil para la renta anual.');
        case 'REINVERSIONES':
          if (si(r.reinversiones)) return out('EXIGIBLE', 'Mantiene reinversiones: registro separado por socio.');
          return out('NO_APLICA', r.reinversiones === null ? 'Falta responder si mantiene reinversiones.' : 'No mantiene reinversiones.', r.reinversiones === null);
      }
    }

    // Régimen general 14 A (Res. 19/2021)
    switch (reg.id) {
      case 'RAI_DDAN_REX': {
        const pierde = [r.retirosExceso2014, r.devolucionCapital].some(si);
        if (si(r.rentasExentas)) return out('EXIGIBLE', 'Tiene rentas exentas, ingresos no renta o rentas con tributación cumplida (resolutivo 1).');
        if (pierde) return out('EXIGIBLE', si(r.devolucionCapital) ? 'Devolvió capital en el año: debe reconstituir RAI y DDAN al cierre (resolutivo 3).' : 'Mantiene retiros en exceso al 31/12/2014: no puede liberarse (resolutivo 3).');
        if (no(r.rentasExentas) && no(r.retirosExceso2014) && no(r.devolucionCapital)) return out('LIBERADO', 'Sin rentas exentas, sin retiros en exceso al 2014 y sin devolución de capital: liberada de RAI, DDAN y REX (resolutivo 3).');
        return out('EXIGIBLE', 'Falta responder las preguntas del año para saber si puede liberarse (resolutivo 3).', true);
      }
      case 'SAC': return out('EXIGIBLE', 'Se lleva siempre, aunque la empresa esté liberada de RAI, DDAN y REX.');
      case 'RLI': return out('EXIGIBLE', 'Se registra con el esquema del Anexo 2 (resolutivo 4).');
      case 'SALDOS_INICIALES':
        if (si(r.primerAnio)) return out('EXIGIBLE', 'Primer año en Gest_OK o cambio al régimen 14 A: hay que registrar los saldos iniciales.');
        return out('NO_APLICA', r.primerAnio === null ? 'Falta responder si es el primer año con estos registros.' : 'Los saldos iniciales vienen del cierre del año anterior.', r.primerAnio === null);
      case 'RETIROS_EXCESO':
        if (si(r.retirosExceso2014)) return out('EXIGIBLE', 'Mantiene retiros en exceso al 31/12/2014: control por socio (resolutivo 7). El formato del Anexo 3 es opcional.');
        return out('NO_APLICA', r.retirosExceso2014 === null ? 'Falta responder si mantiene retiros en exceso al 31/12/2014.' : 'No mantiene retiros en exceso al 31/12/2014.', r.retirosExceso2014 === null);
      case 'DEPRECIACION': return out('EXIGIBLE', 'Se debe llevar el control de la depreciación del activo fijo (resolutivo 9). El formato del Anexo 4 es opcional.');
      case 'TERMINO_GIRO':
        if (si(r.socioTerminoGiro)) return out('EXIGIBLE', 'Es dueña de una empresa que terminó giro: control de esas rentas (resolutivo 15). El formato del Anexo 5 es opcional.');
        return out('NO_APLICA', r.socioTerminoGiro === null ? 'Falta responder si es dueña de una empresa que terminó giro.' : 'No tiene rentas de término de giro por controlar.', r.socioTerminoGiro === null);
      case 'PARTIDAS_ART21': return out('EXIGIBLE', 'Registro separado de las partidas del art. 21 con sus beneficiarios (resolutivo 6).');
      case 'REINVERSIONES':
        if (si(r.reinversiones)) return out('EXIGIBLE', 'Mantiene reinversiones: registro separado por socio (resolutivo 8).');
        return out('NO_APLICA', r.reinversiones === null ? 'Falta responder si mantiene reinversiones.' : 'No mantiene reinversiones.', r.reinversiones === null);
    }
    return out('NO_APLICA', '');
  });
}

/** Preguntas que aplican al régimen (las demás no cambian nada). */
export function preguntasDelRegimen(regimen: RegimenRes19) {
  if (regimen === '14A') return PREGUNTAS_RES19;
  if (regimen === '14D3') return PREGUNTAS_RES19.filter(p => p.id === 'retirosExceso2014' || p.id === 'reinversiones');
  return [];
}
