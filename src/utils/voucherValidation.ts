import { ChartOfAccount, VoucherLine } from '../types';

/**
 * Sanitiza una línea de comprobante para conservar únicamente los análisis y atributos que
 * la cuenta contable de esa línea EXIGE o PERMITE según la configuración del Plan de Cuentas.
 * Si una cuenta (ej: IVA Crédito Fiscal o Facturas por Pagar) no exige Centro de Costos, Ítem de Gasto,
 * Proyecto, etc., elimina dichos atributos de la línea para evitar imputaciones erróneas.
 */
export function sanitizeVoucherLine<T extends VoucherLine>(
  line: T,
  account?: ChartOfAccount | undefined
): T {
  if (!account) return line;

  const code = account.code || '';
  const cleanCode = code.replace(/[^0-9]/g, '');
  const lowerName = (account.name || '').toLowerCase();
  const isClientOrSupplierCode =
    cleanCode.startsWith('1102') ||
    cleanCode.startsWith('1103') ||
    cleanCode.startsWith('2101') ||
    cleanCode.startsWith('2102') ||
    cleanCode.startsWith('2103') ||
    cleanCode.startsWith('2104') ||
    code.startsWith('1.1.02') ||
    code.startsWith('1.1.03') ||
    code.startsWith('2.1.01') ||
    code.startsWith('2.1.02') ||
    code.startsWith('2.1.03') ||
    code.startsWith('2.1.04') ||
    lowerName.includes('factura') ||
    lowerName.includes('proveedor') ||
    lowerName.includes('cliente') ||
    lowerName.includes('honorario') ||
    lowerName.includes('acreedor') ||
    lowerName.includes('deudor');

  // Documentos de la cuenta corriente del personal (préstamo, anticipo, sobregiro, otro): el análisis viene del propio
  // documento (trabajador, número y vencimiento), así que se conserva aunque la cuenta no lo exija todavía.
  const docPersonal = ['PRE', 'ANT', 'SOB', 'OTR'].includes(String((line as any).documentType || ''));
  const reqRut = Boolean(account.requiereAuxiliarRUT || isClientOrSupplierCode || docPersonal);
  const reqDoc = Boolean(account.requiereDocumento || isClientOrSupplierCode || docPersonal);
  const reqCC = Boolean(account.requiereCentroCosto);
  const reqItem = Boolean(account.requiereItemGasto);
  const reqProj = Boolean(account.requiereProyecto);
  const reqProd = Boolean(account.requiereProducto);
  const reqBank = Boolean(account.requiereConciliacionBancaria);
  const reqDue = Boolean(account.requiereVencimiento || docPersonal);

  const clean = { ...line };

  if (!reqRut) {
    delete clean.auxiliaryRut;
    delete clean.auxiliaryName;
  }
  if (!reqDoc) {
    delete clean.documentRef;
  }
  // Centro de costo, ítem de gasto, proyecto y producto son clasificaciones que pone el contador:
  // si vienen con valor se conservan SIEMPRE, aunque la cuenta no los exija (antes se borraban y se perdía lo ingresado).
  const vacio = (v: any) => v === undefined || v === null || String(v).trim() === '';
  if (!reqCC && vacio(clean.costCenter)) {
    delete clean.costCenter;
  }
  if (!reqItem && vacio(clean.expenseItem)) {
    delete clean.expenseItem;
  }
  if (!reqProj && vacio(clean.project)) {
    delete clean.project;
  }
  if (!reqProd && vacio(clean.product)) {
    delete clean.product;
  }
  if (!reqBank) {
    delete clean.bankDocRef;
  }
  if (!reqDue) {
    delete clean.dueDate;
  }

  if (clean.customAnalyses) {
    const sanitizedCustom: { [key: string]: string } = {};
    let hasKeys = false;
    Object.entries(clean.customAnalyses).forEach(([key, val]) => {
      // Los análisis personalizados con valor también se conservan, aunque la cuenta no los exija
      if (val && String(val).trim() !== '') {
        sanitizedCustom[key.toUpperCase()] = String(val).toUpperCase();
        hasKeys = true;
      }
    });
    if (hasKeys) {
      clean.customAnalyses = sanitizedCustom;
    } else {
      delete clean.customAnalyses;
    }
  }

  // REQUERIMIENTO: Todos los registros contables, atributos y textos deben quedar en MAYÚSCULAS
  if (clean.accountCode) clean.accountCode = clean.accountCode.toUpperCase();
  if (clean.accountName) clean.accountName = clean.accountName.toUpperCase();
  if (clean.auxiliaryRut) clean.auxiliaryRut = clean.auxiliaryRut.toUpperCase();
  if (clean.auxiliaryName) clean.auxiliaryName = clean.auxiliaryName.toUpperCase();
  if (clean.documentRef) clean.documentRef = clean.documentRef.toUpperCase();
  if (clean.costCenter) clean.costCenter = clean.costCenter.toUpperCase();
  if (clean.expenseItem) clean.expenseItem = clean.expenseItem.toUpperCase();
  if (clean.project) clean.project = clean.project.toUpperCase();
  if (clean.product) clean.product = clean.product.toUpperCase();
  if (clean.bankDocRef) clean.bankDocRef = clean.bankDocRef.toUpperCase();
  if (clean.gloss) clean.gloss = clean.gloss.toUpperCase();

  return clean;
}

/**
 * La contabilidad se lleva en pesos chilenos SIN DECIMALES: los cálculos pueden usar decimales, pero cada línea se
 * registra redondeada. Si al redondear el asiento (que estaba cuadrado) queda descuadrado por $1 o $2 de redondeo,
 * la diferencia se lleva a la línea de mayor monto de ese lado. Sólo una contabilidad en otra moneda usaría decimales.
 */
export function redondearLineasAPesos<T extends VoucherLine>(lines: T[]): T[] {
  const antesD = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const antesC = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const out = lines.map(l => ({ ...l, debit: Math.round(Number(l.debit) || 0), credit: Math.round(Number(l.credit) || 0) }));
  if (Math.abs(antesD - antesC) < 0.5) {
    const d = out.reduce((s, l) => s + l.debit, 0);
    const c = out.reduce((s, l) => s + l.credit, 0);
    const dif = d - c;
    if (dif !== 0 && Math.abs(dif) <= Math.max(2, out.length)) {
      // ajustar el lado con más monto en su línea mayor
      const lado: 'debit' | 'credit' = dif > 0 ? 'debit' : 'credit';
      let idx = -1;
      out.forEach((l, i) => { if (l[lado] > 0 && (idx < 0 || l[lado] > out[idx][lado])) idx = i; });
      if (idx >= 0) out[idx] = { ...out[idx], [lado]: out[idx][lado] - Math.abs(dif) };
    }
  }
  return out;
}

export function sanitizeVoucherLines<T extends VoucherLine>(
  lines: T[],
  accounts: ChartOfAccount[],
  opciones: { conDecimales?: boolean } = {}
): T[] {
  const accountMap = new Map<string, ChartOfAccount>();
  accounts.forEach(acc => {
    if (acc.id) accountMap.set(acc.id, acc);
    if (acc.code) accountMap.set(acc.code, acc);
  });

  const base = opciones.conDecimales ? lines : redondearLineasAPesos(lines);
  return base
    .filter(line => {
      // Excluir líneas vacías o en cero (ej. líneas de banco innecesarias con $0 al compensar NCs)
      const d = Number(line.debit) || 0;
      const c = Number(line.credit) || 0;
      return d > 0 || c > 0;
    })
    .map(line => {
      const acc = accountMap.get(line.accountId) || accountMap.get(line.accountCode);
      // Ninguna línea con monto puede ir a una cuenta que no exista en el plan de la empresa
      if (!acc) faltaCuenta(`${line.accountCode || ''} ${line.accountName || line.accountId || ''}`.trim());
      return sanitizeVoucherLine(line, acc);
    });
}

export interface LineValidationResult {
  isValid: boolean;
  errors: string[];
  missingFields: {
    field: string;
    label: string;
  }[];
}

/**
 * Valida si una línea de comprobante cumple con todas las exigencias de análisis
 * configuradas en el Plan de Cuentas (atributos estándar + atributos dinámicos).
 */
export function validateVoucherLine(
  line: VoucherLine,
  account: ChartOfAccount | undefined,
  companyCustomColumns: string[] = []
): LineValidationResult {
  const errors: string[] = [];
  const missingFields: { field: string; label: string }[] = [];

  if (!account) {
    if (line.accountCode && line.accountCode !== 'SIN_CUENTA') {
      errors.push(`Cuenta [${line.accountCode}] no existe en el Plan de Cuentas.`);
    } else {
      errors.push('No se ha seleccionado una cuenta contable válida.');
    }
    return { isValid: false, errors, missingFields };
  }

  // Validación de Imputabilidad
  if (account.isImputable === false) {
    errors.push(`La cuenta [${account.code}] ${account.name} está marcada como NO IMPUTABLE (cuenta de agrupación/título).`);
  }

  // 1. Auxiliar / RUT
  if (account.requiereAuxiliarRUT) {
    const val = (line.auxiliaryRut || '').trim();
    if (!val) {
      errors.push(`Cuenta [${account.code}] exige RUT / Auxiliar obligatorio.`);
      missingFields.push({ field: 'auxiliaryRut', label: 'RUT / Auxiliar' });
    }
  }

  // 2. Documento de Referencia
  if (account.requiereDocumento) {
    const val = (line.documentRef || '').trim();
    if (!val) {
      errors.push(`Cuenta [${account.code}] exige N° Documento de Referencia obligatorio.`);
      missingFields.push({ field: 'documentRef', label: 'N° Documento Ref' });
    }
  }

  // 3. Centro de Costo
  if (account.requiereCentroCosto) {
    const val = (line.costCenter || '').trim();
    if (!val) {
      errors.push(`Cuenta [${account.code}] exige Centro de Costos obligatorio.`);
      missingFields.push({ field: 'costCenter', label: 'Centro de Costos' });
    }
  }

  // 4. Conciliación Bancaria / Ref Cartola o Cheque
  if (account.requiereConciliacionBancaria) {
    const val = (line.bankDocRef || line.documentRef || '').trim();
    if (!val) {
      errors.push(`Cuenta [${account.code}] exige Referencia Bancaria / N° Cheque / Conciliación.`);
      missingFields.push({ field: 'bankDocRef', label: 'Ref Bancaria / Cheque' });
    }
  }

  // 5. Fecha de Vencimiento
  if (account.requiereVencimiento) {
    const val = (line.dueDate || '').trim();
    if (!val) {
      errors.push(`Cuenta [${account.code}] exige Fecha de Vencimiento obligatoria.`);
      missingFields.push({ field: 'dueDate', label: 'Fecha Vencimiento' });
    }
  }

  // 6. Ítem de Gasto
  if (account.requiereItemGasto) {
    const val = (line.expenseItem || '').trim();
    if (!val) {
      errors.push(`Cuenta [${account.code}] exige Ítem de Gasto obligatorio.`);
      missingFields.push({ field: 'expenseItem', label: 'Ítem de Gasto' });
    }
  }

  // 7. Proyecto
  if (account.requiereProyecto) {
    const val = (line.project || '').trim();
    if (!val) {
      errors.push(`Cuenta [${account.code}] exige Proyecto obligatorio.`);
      missingFields.push({ field: 'project', label: 'Proyecto' });
    }
  }

  // 8. Producto
  if (account.requiereProducto) {
    const val = (line.product || '').trim();
    if (!val) {
      errors.push(`Cuenta [${account.code}] exige Código o Detalle de Producto.`);
      missingFields.push({ field: 'product', label: 'Producto' });
    }
  }

  // 9. Análisis Dinámicos / Columnas Adicionales de la Empresa
  const checkedCustomCols = new Set<string>();

  // Revisar columnas registradas en la empresa
  companyCustomColumns.forEach((colName) => {
    const isRequired = isCustomAnalysisRequired(account, colName);
    if (isRequired) {
      checkedCustomCols.add(colName);
      const val = (line.customAnalyses?.[colName] || '').trim();
      if (!val) {
        errors.push(`Cuenta [${account.code}] exige análisis obligatorio "${colName}".`);
        missingFields.push({ field: `custom_${colName}`, label: colName });
      }
    }
  });

  // Revisar cualquier otro customAttribute definido en la cuenta
  if (account.customAttributes) {
    Object.keys(account.customAttributes).forEach((colName) => {
      if (!checkedCustomCols.has(colName)) {
        const isRequired = isCustomAnalysisRequired(account, colName);
        if (isRequired) {
          const val = (line.customAnalyses?.[colName] || '').trim();
          if (!val) {
            errors.push(`Cuenta [${account.code}] exige análisis obligatorio "${colName}".`);
            missingFields.push({ field: `custom_${colName}`, label: colName });
          }
        }
      }
    });
  }

  return {
    isValid: errors.length === 0,
    errors,
    missingFields
  };
}

export const STANDARD_CHILEAN_DTE_TYPES: { [code: string]: string } = {
  '33': 'Factura Electrónica',
  '34': 'Factura Exenta Electrónica',
  '39': 'Boleta Electrónica',
  '41': 'Boleta Exenta Electrónica',
  '43': 'Liquidación Factura',
  '46': 'Factura de Compra Electrónica',
  '52': 'Guía de Despacho Electrónica',
  '56': 'Nota de Débito Electrónica',
  '61': 'Nota de Crédito Electrónica',
  '110': 'Factura de Exportación',
  '111': 'Nota de Débito de Exportación',
  '112': 'Nota de Crédito de Exportación',
  '70': 'Boleta de Honorarios Electrónica',
  '71': 'Boleta de Honorarios Terceros',
  'BHE': 'Boleta de Honorarios Electrónica',
  'BH3': 'Boleta de Honorarios Terceros'
};

/**
 * Valida si un tipo de documento ingresado coincide con las tablas maestras (DTE oficial o Catálogo No-SII).
 */
export function validateDocumentType(
  rawDocType: string,
  customDocTypes: { code: string; name?: string }[] = []
): { isValid: boolean; normalizedCode: string; label: string } {
  if (!rawDocType) return { isValid: true, normalizedCode: '', label: '' };
  const clean = rawDocType.trim().toUpperCase();

  if (STANDARD_CHILEAN_DTE_TYPES[clean]) {
    return { isValid: true, normalizedCode: clean, label: STANDARD_CHILEAN_DTE_TYPES[clean] };
  }

  const numericOnly = clean.replace(/\D/g, '');
  if (numericOnly && STANDARD_CHILEAN_DTE_TYPES[numericOnly]) {
    return { isValid: true, normalizedCode: numericOnly, label: STANDARD_CHILEAN_DTE_TYPES[numericOnly] };
  }

  const custom = customDocTypes.find(d => (d.code || '').trim().toUpperCase() === clean);
  if (custom) {
    return { isValid: true, normalizedCode: custom.code.toUpperCase(), label: custom.name || custom.code };
  }

  return { isValid: false, normalizedCode: clean, label: `Tipo de Documento "${clean}" no registrado en Tabla Maestra` };
}

/**
 * Determina si un análisis custom específico está exigido para una cuenta.
 */
export function isCustomAnalysisRequired(account: ChartOfAccount, colName: string): boolean {
  if (!account.customAttributes) return false;
  const val = account.customAttributes[colName];
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const normalized = val.trim().toLowerCase();
    return normalized === 'si' || normalized === 'sí' || normalized === 'true' || normalized === '1' || normalized === 'x';
  }
  return Boolean(val);
}

/** Error que se lanza cuando un asiento necesita una cuenta que no existe en el plan de la empresa. El sistema no inventa cuentas. */
export class CuentaFaltanteError extends Error {}
export function faltaCuenta(concepto: string): never {
  throw new CuentaFaltanteError(`Falta la cuenta "${concepto}" en el plan de cuentas de la empresa (o en sus parámetros). Créala o asígnala y vuelve a intentar. El sistema no inventa cuentas.`);
}
