// Lee el rol de un auxiliar escrito en un Excel. Devuelve '' si la celda está vacía o no se reconoce
// (en ese caso no se cambia el rol que ya tiene la ficha).
export type RolAuxiliar = 'Deudor' | 'Acreedor' | 'Personal' | 'Deudores Varios' | 'Acreedores Varios' | 'Honorarios' | 'Ambos';

export function leerRolAuxiliar(raw: unknown): RolAuxiliar | '' {
  const t = String(raw ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  if (!t) return '';
  if (t.includes('ambos') || t.includes('mixto') || t.includes('both')) return 'Ambos';
  if (t.includes('honorario') || /\bbhe?\b/.test(t)) return 'Honorarios';
  if (t.includes('vario')) {
    if (t.includes('acreedor')) return 'Acreedores Varios';
    if (t.includes('deudor')) return 'Deudores Varios';
  }
  if (t.includes('personal') || t.includes('trabajador') || t.includes('empleado')) return 'Personal';
  if (t.includes('acreedor') || t.includes('proveedor') || t.includes('supplier')) return 'Acreedor';
  if (t.includes('deudor') || t.includes('cliente') || t.includes('customer')) return 'Deudor';
  return '';
}
