// Fechas en formato chileno (dd/mm/aaaa) en todo el sistema.
// Internamente las fechas se guardan como AAAA-MM-DD (así se ordenan y comparan bien);
// esto solo cambia cómo se MUESTRAN: en pantalla y en los PDF.

// AAAA-MM-DD, opcionalmente con hora (AAAA-MM-DDThh:mm…), que no sea parte de un número o código más largo.
const RE_FECHA_ISO = /(?<![\w\-/])((?:19|20)\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?:[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?(?![\w\-/])/g;

/** Convierte cada fecha AAAA-MM-DD de un texto a dd/mm/aaaa (con hh:mm si traía hora). */
export function fechasAChile(texto: string): string {
  if (!texto || texto.indexOf('-') < 0) return texto;
  return texto.replace(RE_FECHA_ISO, (_m, a, m, d, hh, mm) => `${d}/${m}/${a}${hh ? ` ${hh}:${mm}` : ''}`);
}

/** Una fecha AAAA-MM-DD (o ISO con hora) como dd/mm/aaaa. */
export function fechaCL(f?: string | null): string {
  if (!f) return '';
  return fechasAChile(String(f));
}

