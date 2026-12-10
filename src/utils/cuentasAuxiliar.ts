// Cuentas de ingreso y de gasto por defecto de un auxiliar (cliente, proveedor o ambos).
// Desde la v1.53.0 la ficha tiene dos campos: Cuenta Ingreso (ventas) y Cuenta Gasto (compras y honorarios).
// Las fichas antiguas tienen uno solo ("Cuenta Ingreso / Gasto"): se usa del lado que corresponde a su naturaleza.
import { getNaturaleza } from './ifrsClassification';

interface Ficha { defaultIncomeAccountId?: string; defaultExpenseAccountId?: string; defaultExpenseOrIncomeAccountId?: string }
interface Cta { id: string; code?: string; name?: string; type?: string }

function antigua(f: Ficha | null | undefined, accounts: Cta[]) {
  const id = f?.defaultExpenseOrIncomeAccountId;
  if (!id) return null;
  const c = accounts.find(a => a.id === id || a.code === id);
  return c ? { id: c.id, nat: getNaturaleza(c as any) } : null;
}

/** Cuenta de ingreso del auxiliar para sus ventas ('' si no tiene). */
export function cuentaIngresoAux(f: Ficha | null | undefined, accounts: Cta[]): string {
  if (f?.defaultIncomeAccountId) return f.defaultIncomeAccountId;
  const a = antigua(f, accounts);
  return a && a.nat !== 'GASTO' ? a.id : '';
}

/** Cuenta de gasto o costo del auxiliar para sus compras y honorarios ('' si no tiene). */
export function cuentaGastoAux(f: Ficha | null | undefined, accounts: Cta[]): string {
  if (f?.defaultExpenseAccountId) return f.defaultExpenseAccountId;
  const a = antigua(f, accounts);
  return a && a.nat !== 'INGRESO' ? a.id : '';
}

/** Reparte la cuenta antigua única en los dos campos nuevos, según su naturaleza. */
export function repartirCuentaAntigua(f: Ficha | null | undefined, accounts: Cta[]): { ingreso: string; gasto: string } {
  return { ingreso: cuentaIngresoAux(f, accounts), gasto: cuentaGastoAux(f, accounts) };
}
