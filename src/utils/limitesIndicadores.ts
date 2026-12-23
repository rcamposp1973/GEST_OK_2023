/**
 * Hasta qué fecha puede existir un valor publicado de cada indicador, según cómo los publica la fuente oficial.
 * - UF: el Banco Central publica el día 9 la UF desde el 10 de ese mes hasta el 9 del mes siguiente.
 * - Dólar y euro observados: se publican el día hábil anterior (máximo mañana).
 * - UTM: el SII la publica para el mes en curso y, a fin de mes, la del mes siguiente.
 * - IPC: el INE lo publica a mes vencido (máximo el mes anterior).
 * Cualquier valor con fecha posterior no existe en la realidad y se descarta.
 */
export function hoyChile(ahora = new Date()): string {
  const p = new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(ahora);
  const v = (t: string) => p.find(x => x.type === t)?.value || '';
  return `${v('year')}-${v('month')}-${v('day')}`;
}

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);

export function fechaMaximaIndicador(ind: string, hoy: string): string {
  const [y, m, d] = hoy.split('-').map(Number);
  switch (ind) {
    case 'uf': return d >= 9 ? iso(y, m + 1, 9) : iso(y, m, 9);
    case 'dolar': case 'euro': case 'yen': return iso(y, m, d + 1);
    case 'utm': return iso(y, m + 1, 1);
    case 'ipc': return iso(y, m - 1, 1);
    default: return hoy;
  }
}

export function esFechaPosible(ind: string, fecha: string, hoy: string): boolean {
  return fecha <= fechaMaximaIndicador(ind, hoy);
}
