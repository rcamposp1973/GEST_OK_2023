// Pestañas del Maestro de Auxiliares, agrupadas por rol.
// Un auxiliar "Ambos" aparece en Proveedores y en Clientes. Un rol nuevo que aparezca más adelante tiene su propia pestaña.
export interface PestanaAux { key: string; label: string; roles: string[] }

export const PESTANAS_AUX: PestanaAux[] = [
  { key: 'TODOS', label: 'Todos', roles: [] },
  { key: 'PROVEEDORES', label: 'Proveedores', roles: ['Acreedor', 'Ambos'] },
  { key: 'CLIENTES', label: 'Clientes', roles: ['Deudor', 'Ambos'] },
  { key: 'HONORARIOS', label: 'Honorarios', roles: ['Honorarios'] },
  { key: 'TRABAJADORES', label: 'Trabajadores', roles: ['Personal'] },
  { key: 'DEUDORES_VARIOS', label: 'Deudores Varios', roles: ['Deudores Varios'] },
  { key: 'ACREEDORES_VARIOS', label: 'Acreedores Varios', roles: ['Acreedores Varios'] },
];

const CONOCIDOS = new Set(PESTANAS_AUX.flatMap(p => p.roles));

/** Pestañas fijas más una por cada rol que no esté en ellas (para los roles que nazcan más adelante). */
export function pestanasAuxiliares(roles: (string | undefined)[]): PestanaAux[] {
  const extra = [...new Set(roles.map(r => r || 'Deudor').filter(r => !CONOCIDOS.has(r)))].sort();
  return [...PESTANAS_AUX, ...extra.map(r => ({ key: `ROL:${r}`, label: r, roles: [r] }))];
}

export function auxEnPestana(role: string | undefined, p: PestanaAux): boolean {
  return p.key === 'TODOS' || p.roles.includes(role || 'Deudor');
}
