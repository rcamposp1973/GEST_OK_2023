// NÚCLEO DE AGENTES · Formatos comunes (formato chileno, sin decimales).
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const nombreMes = (p: string) => `${MESES[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}`;
export const mesSolo = (p: string) => MESES[Number(p.slice(5, 7)) - 1];
export const pesos = (n: number) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('es-CL');
export const fechaCorta = (iso: string) => (iso || '').slice(0, 10).split('-').reverse().join('-');
