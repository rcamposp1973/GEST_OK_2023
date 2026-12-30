import { getNaturaleza } from '../utils/ifrsClassification';
import { formatearRut } from '../utils/rutFormato';
import React, { useState, useMemo, useEffect } from 'react';
import { db } from '../lib/firebase';
import { collection, getDocs } from 'firebase/firestore';
import { periodosParaSelector } from '../utils/periodUtils';
import { inicioAcumuladoVigente } from '../utils/cierreAnio';
import { Company, Voucher, ChartOfAccount, FiscalPeriodYear } from '../types';
import { printAndLogOfficialBook } from '../utils/folioService';
import { ShieldCheck, Scale, Printer, Download } from 'lucide-react';
import { BalancePrintModal } from './BalancePrintModal';
import DetalleCuentaModal from './DetalleCuentaModal';

interface Balance8ColumnasViewProps {
  /** Tributario: el PDF sale siempre firmado. En Finanzas va sin firma. */
  conFirma?: boolean;
  periodoGlobal?: string;
  onCambiarPeriodoGlobal?: (periodo: string) => void;
  studyId?: string;
  company: Company;
  vouchers: Voucher[];
  accounts: ChartOfAccount[];
  fiscalYears: FiscalPeriodYear[];
  onOpenAuditor?: () => void;
  onOpenVoucher?: (voucherRef: Voucher | string | number) => void;
  onNavigateToLibroDiario?: () => void;
  onFixCeecVouchers?: () => Promise<void>;
  puedeCompensar?: boolean;
  onCompensado?: () => void;
}

interface BalanceRow {
  code: string;
  name: string;
  type: string;
  sumDebit: number; // Suma Debe
  sumCredit: number; // Suma Haber
  balDebit: number; // Saldo Deudor
  balCredit: number; // Saldo Acreedor
  invAsset: number; // Inventario Activo
  invLiability: number; // Inventario Pasivo
  resLoss: number; // Resultado Pérdida
  resGain: number; // Resultado Ganancia
}

export default function Balance8ColumnasView({
  conFirma,
  studyId,
  company,
  onOpenVoucher,
  vouchers,
  accounts,
  fiscalYears,
  periodoGlobal,
  onCambiarPeriodoGlobal,
  onOpenAuditor,
  onNavigateToLibroDiario,
  onFixCeecVouchers,
  puedeCompensar,
  onCompensado
}: Balance8ColumnasViewProps) {
  const [periodFilter, setPeriodFilter] = useState<string>('Todos');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [onlyWithMovements, setOnlyWithMovements] = useState<boolean>(true);
  const [isPrintingOfficial, setIsPrintingOfficial] = useState<boolean>(false);
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);
  const [detalleCuenta, setDetalleCuenta] = useState<ChartOfAccount | null>(null);

  // Handle period change with automatic year start date setting
  const handlePeriodChange = (val: string) => {
    setPeriodFilter(val);
    if (val !== 'Todos') {
      const year = val.slice(0, 4);
      setDateFrom(`${year}-01-01`);
    } else {
      setDateFrom('');
      setDateTo('');
    }
  };

  // Handle date changes with cycle validation
  const handleDateFromChange = (date: string) => {
    // Para balances anuales/acumulados, forzar inicio en 01-01
    const [year] = date.split('-');
    setDateFrom(`${year}-01-01`);
  };

  const handleDateToChange = (date: string) => {
    // Validar que la fecha final sea mayor o igual a la de inicio
    if (dateFrom && date < dateFrom) {
        alert("La fecha de término no puede ser anterior a la fecha de inicio.");
        return;
    }
    setDateTo(date);
  };
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Available periods
  const availablePeriods = useMemo(() => {
    const set = new Set<string>();
    vouchers.forEach(v => {
      if (v.period) set.add(v.period);
    });
    return periodosParaSelector(fiscalYears, set);
  }, [vouchers, fiscalYears]);

  // Período compartido entre pestañas: al volver a esta pantalla queda en el mes elegido
  useEffect(() => {
    if (!periodoGlobal) return;
    if (availablePeriods.includes(periodoGlobal)) {
      if (periodFilter !== periodoGlobal) handlePeriodChange(periodoGlobal);
    } else if (periodFilter !== 'Todos') {
      handlePeriodChange('Todos');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodoGlobal, availablePeriods.length]);

  // Account map
  const accountMap = useMemo(() => {
    const map = new Map<string, ChartOfAccount>();
    accounts.forEach(acc => {
      map.set(acc.id, acc);
      map.set(acc.code, acc);
    });
    return map;
  }, [accounts]);

  // Calculate 8-Column Balance Matrix
  const { rows, subtotals, result, finalTotals, isFullyBalanced, descuadradosCount } = useMemo(() => {
    const accSums = new Map<string, { sumDebit: number; sumCredit: number; account: ChartOfAccount }>();

    // Initialize with all accounts
    accounts.forEach(acc => {
      accSums.set(acc.id, {
        sumDebit: 0,
        sumCredit: 0,
        account: acc
      });
    });

    // Helper to check cumulative period and date filter
    const inicioAcumulado = periodFilter === 'Todos' ? inicioAcumuladoVigente(vouchers) : '';
    const isValidVoucherForBalance = (v: Voucher) => {
      if (v.status === 'Anulado') return false;
      if (inicioAcumulado && (v.date || '') < inicioAcumulado) return false; // ya incluidos en la apertura
      if (v.origin === 'CIERRE_ANIO') return false; // el cierre de resultados no altera los informes del ejercicio
      if (periodFilter !== 'Todos') {
        const year = periodFilter.slice(0, 4);
        const vPeriod = v.period || (v.date ? v.date.slice(0, 7) : '');
        if (!vPeriod) return false;
        // Acumulativo desde enero del año comercial hasta el período seleccionado (ej: 2026-01 hasta 2026-09)
        if (vPeriod < `${year}-01` || vPeriod > periodFilter) return false;
      }
      if (dateFrom && v.date && v.date < dateFrom) return false;
      if (dateTo && v.date && v.date > dateTo) return false;
      return true;
    };

    // Detect excluded imbalanced/descuadrados vouchers
    const descuadradosVouchers = vouchers.filter(v => {
      if (!isValidVoucherForBalance(v)) return false;
      const vDeb = v.totalDebit ?? v.lines?.reduce((s, l) => s + (Number(l.debit) || 0), 0) ?? 0;
      const vCred = v.totalCredit ?? v.lines?.reduce((s, l) => s + (Number(l.credit) || 0), 0) ?? 0;
      return Math.abs(vDeb - vCred) > 0.01;
    });

    // Sum movements ONLY from valid, perfectly balanced vouchers (Strict Partida Doble)
    const validVouchers = vouchers.filter(v => {
      if (!isValidVoucherForBalance(v)) return false;
      const vDeb = v.totalDebit ?? v.lines?.reduce((s, l) => s + (Number(l.debit) || 0), 0) ?? 0;
      const vCred = v.totalCredit ?? v.lines?.reduce((s, l) => s + (Number(l.credit) || 0), 0) ?? 0;
      if (Math.abs(vDeb - vCred) > 0.01) return false;
      return true;
    });

    validVouchers.forEach(v => {
      if (!v.lines) return;
      v.lines.forEach(l => {
        const debit = Number(l.debit) || 0;
        const credit = Number(l.credit) || 0;
        if (debit === 0 && credit === 0) return;

        let targetAcc = accountMap.get(l.accountId) || accountMap.get(l.accountCode);
        if (!targetAcc) {
          const accCodeStr = l.accountCode || 'S/C';
          const prefix = accCodeStr.trim().charAt(0);
          let inferredType: 'Activo' | 'Pasivo' | 'Patrimonio' | 'Ingreso' | 'Gasto' = 'Activo';
          if (prefix === '1') inferredType = 'Activo';
          else if (prefix === '2') {
            inferredType = (accCodeStr.startsWith('23') || accCodeStr.startsWith('2.3') || accCodeStr.startsWith('2-3')) ? 'Patrimonio' : 'Pasivo';
          }
          else if (prefix === '3') inferredType = 'Ingreso';
          else if (prefix === '4' || prefix === '5') inferredType = 'Gasto';

          targetAcc = {
            id: l.accountId || l.accountCode || 'unknown',
            code: accCodeStr,
            name: l.accountName || 'Cuenta Sin Clasificar',
            type: inferredType,
            requiereCentroCosto: false,
            requiereAuxiliarRUT: false,
            requiereConciliacionBancaria: false,
            requiereDocumento: false,
            estado: 'Activo'
          };
        }

        let entry = accSums.get(targetAcc.id);
        if (!entry) {
          entry = { sumDebit: 0, sumCredit: 0, account: targetAcc };
          accSums.set(targetAcc.id, entry);
        }

        entry.sumDebit += debit;
        entry.sumCredit += credit;
      });
    });

    // Build 8 columns for each account
    const calculatedRows: BalanceRow[] = [];

    accSums.forEach(({ sumDebit, sumCredit, account }) => {
      if (onlyWithMovements && sumDebit === 0 && sumCredit === 0) return;

      // 1. Saldos
      let balDebit = 0;
      let balCredit = 0;
      if (sumDebit > sumCredit) {
        balDebit = sumDebit - sumCredit;
      } else if (sumCredit > sumDebit) {
        balCredit = sumCredit - sumDebit;
      }

      // 2. Inventario (Activo / Pasivo) and Resultados (Pérdida / Ganancia)
      let invAsset = 0;
      let invLiability = 0;
      let resLoss = 0;
      let resGain = 0;

      // Misma convención que el resto de los informes (utils/ifrsClassification): manda el código de la cuenta
      // (1 Activo · 2 Pasivo · 23 Patrimonio · 3 Ingresos · 4 Gastos). El "tipo" interno solo se usa si el código no sigue la convención.
      const nat = getNaturaleza(account as any);
      const isPatrimonio = nat === 'PATRIMONIO';
      const isActivo = nat === 'ACTIVO';
      const isPasivo = nat === 'PASIVO';
      const isGasto = nat === 'GASTO';
      const isIngreso = nat === 'INGRESO';

      if (isActivo) {
        invAsset = balDebit - balCredit;
        if (invAsset < 0) {
          invAsset = 0;
          invLiability = balCredit - balDebit;
        }
      } else if (isPasivo || isPatrimonio) {
        invLiability = balCredit - balDebit;
        if (invLiability < 0) {
          invLiability = 0;
          invAsset = balDebit - balCredit;
        }
      } else if (isGasto) {
        resLoss = balDebit - balCredit;
        if (resLoss < 0) {
          resLoss = 0;
          resGain = balCredit - balDebit;
        }
      } else if (isIngreso) {
        resGain = balCredit - balDebit;
        if (resGain < 0) {
          resGain = 0;
          resLoss = balDebit - balCredit;
        }
      } else {
        // Default fallback to Asset/Liability based on balance
        if (balDebit > balCredit) invAsset = balDebit - balCredit;
        else invLiability = balCredit - balDebit;
      }

      calculatedRows.push({
        code: account.code,
        name: account.name,
        // El "Tipo" mostrado es el que resulta del código de la cuenta (el mismo con que se clasificó), no el valor antiguo guardado.
        type: ({ ACTIVO: 'Activo', PASIVO: 'Pasivo', PATRIMONIO: 'Patrimonio', INGRESO: 'Ingreso', GASTO: 'Gasto' } as Record<string, string>)[nat] || account.type,
        sumDebit,
        sumCredit,
        balDebit,
        balCredit,
        invAsset,
        invLiability,
        resLoss,
        resGain
      });
    });

    // Sort rows by account code
    calculatedRows.sort((a, b) => a.code.localeCompare(b.code));

    // Filter by search query if present
    const filteredRows = searchQuery.trim()
      ? calculatedRows.filter(r => 
          r.code.toLowerCase().includes(searchQuery.toLowerCase()) || 
          r.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          r.type.toLowerCase().includes(searchQuery.toLowerCase())
        )
      : calculatedRows;

    // Subtotals
    const subtotals = {
      sumDebit: calculatedRows.reduce((s, r) => s + r.sumDebit, 0),
      sumCredit: calculatedRows.reduce((s, r) => s + r.sumCredit, 0),
      balDebit: calculatedRows.reduce((s, r) => s + r.balDebit, 0),
      balCredit: calculatedRows.reduce((s, r) => s + r.balCredit, 0),
      invAsset: calculatedRows.reduce((s, r) => s + r.invAsset, 0),
      invLiability: calculatedRows.reduce((s, r) => s + r.invLiability, 0),
      resLoss: calculatedRows.reduce((s, r) => s + r.resLoss, 0),
      resGain: calculatedRows.reduce((s, r) => s + r.resGain, 0),
    };

    // Results calculation (Utilidad o Pérdida)
    const resultFromGainLoss = subtotals.resGain - subtotals.resLoss;
    const resultFromBalance = subtotals.invAsset - subtotals.invLiability;

    const isUtilidad = resultFromGainLoss >= 0;
    const resultAmount = Math.abs(resultFromGainLoss);

    // Row of result:
    // If Utilidad: placed in resLoss column & invLiability column to balance both blocks
    // If Pérdida: placed in resGain column & invAsset column to balance both blocks
    const resultRow = {
      label: isUtilidad ? 'UTILIDAD DEL EJERCICIO' : 'PÉRDIDA DEL EJERCICIO',
      isUtilidad,
      amount: resultAmount,
      resLoss: isUtilidad ? resultAmount : 0,
      resGain: isUtilidad ? 0 : resultAmount,
      invAsset: isUtilidad ? 0 : resultAmount,
      invLiability: isUtilidad ? resultAmount : 0,
    };

    // Final Equal Totals
    const finalTotals = {
      sumDebit: subtotals.sumDebit,
      sumCredit: subtotals.sumCredit,
      balDebit: subtotals.balDebit,
      balCredit: subtotals.balCredit,
      invAsset: subtotals.invAsset + resultRow.invAsset,
      invLiability: subtotals.invLiability + resultRow.invLiability,
      resLoss: subtotals.resLoss + resultRow.resLoss,
      resGain: subtotals.resGain + resultRow.resGain,
    };

    const isSumsBalanced = Math.abs(subtotals.sumDebit - subtotals.sumCredit) < 0.01;
    const isSaldosBalanced = Math.abs(subtotals.balDebit - subtotals.balCredit) < 0.01;
    const isFinalBalanceBalanced = Math.abs(finalTotals.invAsset - finalTotals.invLiability) < 0.01;
    const isFinalResultsBalanced = Math.abs(finalTotals.resLoss - finalTotals.resGain) < 0.01;
    const isFullyBalanced = isSumsBalanced && isSaldosBalanced && isFinalBalanceBalanced && isFinalResultsBalanced;

    return {
      rows: filteredRows,
      subtotals,
      result: resultRow,
      finalTotals,
      isFullyBalanced,
      descuadradosCount: descuadradosVouchers.length
    };
  }, [accounts, vouchers, accountMap, periodFilter, dateFrom, dateTo, onlyWithMovements, searchQuery]);

  // Export to CSV
  const handleExportCSV = () => {
    if (rows.length === 0) {
      alert('No hay datos en el balance para exportar.');
      return;
    }

    const headers = [
      'Código Cuenta',
      'Cuenta Contable',
      'Tipo',
      'Sumas - Debe',
      'Sumas - Haber',
      'Saldos - Deudor',
      'Saldos - Acreedor',
      'Inventario - Activo',
      'Inventario - Pasivo',
      'Resultados - Pérdida',
      'Resultados - Ganancia'
    ];

    const csvRows = rows.map(r => [
      `"${r.code}"`,
      `"${r.name.replace(/"/g, '""')}"`,
      r.type,
      r.sumDebit.toString(),
      r.sumCredit.toString(),
      r.balDebit.toString(),
      r.balCredit.toString(),
      r.invAsset.toString(),
      r.invLiability.toString(),
      r.resLoss.toString(),
      r.resGain.toString()
    ]);

    // Subtotal row
    csvRows.push([
      '"SUBTOTALES"',
      '""',
      '""',
      subtotals.sumDebit.toString(),
      subtotals.sumCredit.toString(),
      subtotals.balDebit.toString(),
      subtotals.balCredit.toString(),
      subtotals.invAsset.toString(),
      subtotals.invLiability.toString(),
      subtotals.resLoss.toString(),
      subtotals.resGain.toString()
    ]);

    // Result row
    csvRows.push([
      `"${result.label}"`,
      '""',
      '""',
      '""',
      '""',
      '""',
      '""',
      result.invAsset.toString(),
      result.invLiability.toString(),
      result.resLoss.toString(),
      result.resGain.toString()
    ]);

    // Final Totals row
    csvRows.push([
      '"TOTALES IGUALES"',
      '""',
      '""',
      finalTotals.sumDebit.toString(),
      finalTotals.sumCredit.toString(),
      finalTotals.balDebit.toString(),
      finalTotals.balCredit.toString(),
      finalTotals.invAsset.toString(),
      finalTotals.invLiability.toString(),
      finalTotals.resLoss.toString(),
      finalTotals.resGain.toString()
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(';'), ...csvRows.map(e => e.join(';'))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Balance_8_Columnas_${formatearRut(company.rut)}_${periodFilter !== 'Todos' ? periodFilter : 'General'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrint = () => {
    if (rows.length === 0) {
      alert('No hay cuentas en el balance para imprimir.');
      return;
    }
    setShowPrintModal(true);
  };

  const handlePrintOfficialBook = async () => {
    if (rows.length === 0) {
      alert('No hay cuentas en el balance para emitir el Balance Oficial.');
      return;
    }

    setIsPrintingOfficial(true);
    try {
      const columns = [
        'Código',
        'Cuenta Contable',
        'Débitos ($)',
        'Créditos ($)',
        'S. Deudor ($)',
        'S. Acreedor ($)',
        'Activo ($)',
        'Pasivo ($)',
        'Pérdida ($)',
        'Ganancia ($)'
      ];

      const data: string[][] = rows.map(r => [
        r.code,
        r.name,
        r.sumDebit > 0 ? r.sumDebit.toLocaleString('es-CL') : '0',
        r.sumCredit > 0 ? r.sumCredit.toLocaleString('es-CL') : '0',
        r.balDebit > 0 ? r.balDebit.toLocaleString('es-CL') : '0',
        r.balCredit > 0 ? r.balCredit.toLocaleString('es-CL') : '0',
        r.invAsset > 0 ? r.invAsset.toLocaleString('es-CL') : '0',
        r.invLiability > 0 ? r.invLiability.toLocaleString('es-CL') : '0',
        r.resLoss > 0 ? r.resLoss.toLocaleString('es-CL') : '0',
        r.resGain > 0 ? r.resGain.toLocaleString('es-CL') : '0'
      ]);

      // Fila de Subtotales
      data.push([
        '',
        'SUBTOTALES',
        subtotals.sumDebit.toLocaleString('es-CL'),
        subtotals.sumCredit.toLocaleString('es-CL'),
        subtotals.balDebit.toLocaleString('es-CL'),
        subtotals.balCredit.toLocaleString('es-CL'),
        subtotals.invAsset.toLocaleString('es-CL'),
        subtotals.invLiability.toLocaleString('es-CL'),
        subtotals.resLoss.toLocaleString('es-CL'),
        subtotals.resGain.toLocaleString('es-CL')
      ]);

      // Fila de Resultado del Ejercicio
      data.push([
        '',
        `RESULTADO DEL EJERCICIO (${result.isUtilidad ? 'UTILIDAD' : 'PÉRDIDA'})`,
        '',
        '',
        '',
        '',
        result.invAsset > 0 ? result.invAsset.toLocaleString('es-CL') : '',
        result.invLiability > 0 ? result.invLiability.toLocaleString('es-CL') : '',
        result.resLoss > 0 ? result.resLoss.toLocaleString('es-CL') : '',
        result.resGain > 0 ? result.resGain.toLocaleString('es-CL') : ''
      ]);

      // Fila de Totales Iguales
      data.push([
        '',
        'TOTALES IGUALES',
        finalTotals.sumDebit.toLocaleString('es-CL'),
        finalTotals.sumCredit.toLocaleString('es-CL'),
        finalTotals.balDebit.toLocaleString('es-CL'),
        finalTotals.balCredit.toLocaleString('es-CL'),
        finalTotals.invAsset.toLocaleString('es-CL'),
        finalTotals.invLiability.toLocaleString('es-CL'),
        finalTotals.resLoss.toLocaleString('es-CL'),
        finalTotals.resGain.toLocaleString('es-CL')
      ]);

      const effectiveStudyId = studyId || 'default-study';
      const resultBook = await printAndLogOfficialBook(effectiveStudyId, company, {
        bookType: 'BALANCE_8_COLUMNAS',
        title: 'BALANCE GENERAL TRIBUTARIO DE 8 COLUMNAS',
        subtitle: `Período: ${periodFilter !== 'Todos' ? periodFilter : 'Ejercicio Completo'} - Formato Oficial SII (Res. Hojas Sueltas)`,
        columns,
        data,
        orientation: 'landscape',
        userNotes: `Emisión de Balance General Oficial timbrado (${rows.length} cuentas procesadas).`
      });

      alert(
        `Balance Oficial Emitido con Éxito\n\n` +
        `• Folios SII Utilizados: N° ${resultBook.startFolio} al N° ${resultBook.endFolio} (${resultBook.pagesCount} página${resultBook.pagesCount > 1 ? 's' : ''})\n` +
        `• Resolución SII: N° ${resultBook.resolutionNumber} del ${resultBook.resolutionDate}\n` +
        `• Formato: Crystal Reports Oficial Horizontal con Cuadre y Timbraje Autorizado.\n` +
        `• El consumo de folios ha sido registrado en el Control de Folios SII.`
      );
    } catch (err: any) {
      console.error("Error generating official balance:", err);
      alert('Error al generar Balance Oficial: ' + (err.message || err));
    } finally {
      setIsPrintingOfficial(false);
    }
  };

  // Comprobantes con líneas en cuentas que NO existen en el plan
  const cuentasInexistentes = useMemo(() => {
    const ids = new Set(accounts.map(a => a.id));
    const codigos = new Set(accounts.map(a => a.code));
    const mapa = new Map<string, { codigo: string; vs: Map<string, Voucher> }>();
    for (const v of vouchers) {
      if ((v as any).status === 'Anulado') continue;
      for (const l of (v.lines || []) as any[]) {
        if (!(Number(l.debit) || Number(l.credit))) continue;
        if (ids.has(l.accountId) || codigos.has(l.accountCode)) continue;
        const k = `${l.accountCode || ''} ${l.accountName || ''}`.trim();
        if (!mapa.has(k)) mapa.set(k, { codigo: String(l.accountCode || ''), vs: new Map() });
        mapa.get(k)!.vs.set(v.id, v);
      }
    }
    return [...mapa.entries()].map(([k, x]) => {
      const vs = [...x.vs.values()].sort((a, b) => (a.voucherNumber || 0) - (b.voucherNumber || 0));
      return { cuenta: k, codigo: x.codigo, comprobantes: vs.map(v => v.voucherNumber), vouchers: vs };
    });
  }, [vouchers, accounts]);

  // Registro de cuentas borradas desde el Plan de Cuentas (existe desde la v1.42.4)
  const [cuentasBorradas, setCuentasBorradas] = useState<{ code: string; name: string; borradaPor: string; borradaEn: string }[]>([]);
  useEffect(() => {
    if (!studyId || !company?.id || cuentasInexistentes.length === 0) return;
    let vivo = true;
    getDocs(collection(db, 'studies', studyId, 'companies', company.id, 'cuentasBorradas'))
      .then(snap => { if (vivo) setCuentasBorradas(snap.docs.map(d => d.data() as any)); })
      .catch(() => { /* sin registro */ });
    return () => { vivo = false; };
  }, [studyId, company?.id, cuentasInexistentes.length]);
  const [verOrigen, setVerOrigen] = useState(false);
  const ORIGEN: Record<string, string> = {
    MANUAL: 'Ingreso manual', IMPORTACION_MASIVA: 'Carga masiva / Excel', IMPORTACION_RCV: 'Contabilización RCV',
    SISTEMA: 'Generado por el sistema', AUTOMATICO: 'Automático', DUPLICADO: 'Duplicado de otro comprobante',
  };
  const fechaHora = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d.getTime()) ? iso : d.toLocaleString('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="space-y-4">
      {cuentasInexistentes.length > 0 && (
        <div className="p-3 rounded-xl border border-rose-300 bg-rose-50 text-xs text-rose-900">
          <b>Hay comprobantes con cuentas que no existen en el plan de cuentas de la empresa.</b> Elimínalos o corrígelos y vuelve a generarlos:
          <ul className="list-disc list-inside mt-1">
            {cuentasInexistentes.slice(0, 15).map(c => <li key={c.cuenta}><b>{c.cuenta}</b> en comprobante(s) N° {c.comprobantes.slice(0, 12).join(', ')}{c.comprobantes.length > 12 ? '…' : ''}</li>)}
          </ul>
          <button className="mt-1.5 underline font-semibold" onClick={() => setVerOrigen(x => !x)}>{verOrigen ? 'Ocultar' : 'Ver'} de dónde vienen estos comprobantes</button>
          {verOrigen && (
            <div className="mt-2 space-y-2">
              {cuentasInexistentes.slice(0, 15).map(c => {
                const reg = cuentasBorradas.filter(b => b.code === c.codigo);
                return (
                  <div key={c.cuenta} className="bg-white/70 rounded-lg p-2 border border-rose-200">
                    <div className="font-bold">{c.cuenta}</div>
                    <div className="mb-1">
                      {reg.length
                        ? reg.map((b, i) => <span key={i}>Borrada del plan de cuentas por {b.borradaPor} el {fechaHora(b.borradaEn)}. </span>)
                        : 'No hay registro de que se haya borrado desde el plan de cuentas (el registro de cuentas borradas existe desde el 05/12/2026). Puede que nunca se haya creado en el plan.'}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-[11px]">
                        <thead><tr className="text-left text-rose-800"><th className="pr-2">N°</th><th className="pr-2">Fecha</th><th className="pr-2">Glosa</th><th className="pr-2">Origen</th><th className="pr-2">Creado</th><th className="pr-2">Por</th><th>Última modificación</th></tr></thead>
                        <tbody>
                          {c.vouchers.slice(0, 12).map(v => (
                            <tr key={v.id} className="border-t border-rose-100 align-top">
                              <td className="pr-2">{onOpenVoucher ? <button className="underline" onClick={() => onOpenVoucher(v)}>{v.voucherNumber}</button> : v.voucherNumber}</td>
                              <td className="pr-2 whitespace-nowrap">{v.date}</td>
                              <td className="pr-2">{v.gloss}</td>
                              <td className="pr-2">{ORIGEN[(v as any).creationMode || ''] || (v as any).creationMode || '—'}{v.origin ? ` · ${v.origin}` : ''}</td>
                              <td className="pr-2 whitespace-nowrap">{fechaHora(v.createdAt) || '—'}</td>
                              <td className="pr-2">{v.createdByUserEmail || v.createdBy || '—'}</td>
                              <td className="whitespace-nowrap">{fechaHora(v.lastModifiedAt || v.updatedAt) || '—'}{v.lastModifiedBy ? ` · ${v.lastModifiedBy}` : ''}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
              <div>Para quitar el aviso sin tocar los comprobantes: crea en el Plan de Cuentas cada cuenta con el mismo código y nombre.</div>
            </div>
          )}
        </div>
      )}
      {/* Header */}
      <div className="bg-white px-4 py-2.5 rounded-xl border border-slate-200 shadow-xs flex flex-wrap justify-between items-center gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-md bg-indigo-50 flex items-center justify-center text-indigo-700 border border-indigo-200/60">
            <Scale className="w-4 h-4" />
          </div>
          <h3 className="text-sm font-bold text-slate-900 tracking-tight uppercase">Balance Tributario de 8 Columnas</h3>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
            isFullyBalanced 
              ? 'bg-emerald-50 text-emerald-800 border-emerald-300' 
              : 'bg-rose-50 text-rose-800 border-rose-300'
          }`}>
            {isFullyBalanced ? '✓ Cuadrado' : 'Descuadrado'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {onOpenAuditor && (
            <button
              onClick={onOpenAuditor}
              className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors shadow-2xs border border-slate-900 cursor-pointer"
              title="Auditar este Balance de 8 Columnas y emitir Dictamen Oficial"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-slate-300" />
              <span className="hidden sm:inline">Auditar</span>
            </button>
          )}
          {descuadradosCount > 0 && onFixCeecVouchers && (
            <button
              onClick={onFixCeecVouchers}
              className="p-2 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-lg border border-amber-300 flex items-center justify-center transition-colors shadow-2xs cursor-pointer"
              title="Detectar y regularizar automáticamente comprobantes con Crédito Especial Constructora CEEC"
            >
            </button>
          )}
          <button
            onClick={handlePrintOfficialBook}
            disabled={isPrintingOfficial}
            className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors shadow-2xs border border-slate-200 disabled:opacity-50 cursor-pointer"
            title="Emisión de Balance General de 8 Columnas con numeración correlativa y folios timbrados por el SII"
          >
            <Printer className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">{isPrintingOfficial ? 'Emitiendo...' : 'Folios SII'}</span>
          </button>
          <button
            onClick={handleExportCSV}
            className="p-2 bg-white hover:bg-slate-50 text-slate-700 rounded-lg border border-slate-200 flex items-center justify-center transition-colors shadow-2xs cursor-pointer"
            title="Exportar Balance 8 Columnas a CSV / Excel"
          >
            <Download className="w-4 h-4 text-slate-600" />
          </button>
          <button
            onClick={handlePrint}
            className="p-2 bg-white hover:bg-slate-50 text-slate-700 rounded-lg border border-slate-200 flex items-center justify-center transition-colors shadow-2xs cursor-pointer"
            title="Imprimir Balance de 8 Columnas"
          >
            <Printer className="w-4 h-4 text-slate-600" />
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 shadow-xs flex flex-wrap gap-3 items-center justify-between">
        <div className="flex items-center gap-3 flex-wrap text-xs">
          <div className="flex items-center gap-1.5">
            <label className="font-semibold text-slate-700">Período:</label>
            <select
              value={periodFilter}
              onChange={(e) => { handlePeriodChange(e.target.value); if (e.target.value !== 'Todos') onCambiarPeriodoGlobal?.(e.target.value); }}
              className="bg-white border border-slate-300 rounded-md px-2.5 py-1 text-xs font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            >
              <option value="Todos">Todo el Ejercicio</option>
              {availablePeriods.map(p => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label className="font-semibold text-slate-700">Desde:</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => handleDateFromChange(e.target.value)}
              className="bg-white border border-slate-300 rounded-md px-2 py-1 text-xs font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <label className="font-semibold text-slate-700">Hasta:</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => handleDateToChange(e.target.value)}
              className="bg-white border border-slate-300 rounded-md px-2 py-1 text-xs font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-1.5 text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyWithMovements}
              onChange={(e) => setOnlyWithMovements(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span className="font-medium">Solo cuentas con movimiento</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            placeholder="Buscar por código o cuenta..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="bg-white border border-slate-300 rounded-md px-3 py-1 text-xs w-60 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-medium text-slate-500">Total Sumas (Debe/Haber)</span>
          <p className="text-lg font-bold font-mono text-slate-900 mt-0.5 tabular-nums">${subtotals.sumDebit.toLocaleString('es-CL')}</p>
        </div>
        <div className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-medium text-slate-500">Total Saldos (Deudor/Acreedor)</span>
          <p className="text-lg font-bold font-mono text-slate-900 mt-0.5 tabular-nums">${subtotals.balDebit.toLocaleString('es-CL')}</p>
        </div>
        <div className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-medium text-slate-500">Total Activos</span>
          <p className="text-lg font-bold font-mono text-slate-900 mt-0.5 tabular-nums">${subtotals.invAsset.toLocaleString('es-CL')}</p>
        </div>
        <div className={`p-3.5 rounded-lg border shadow-2xs ${result.isUtilidad ? 'bg-emerald-50/60 border-emerald-200 text-emerald-900' : 'bg-rose-50/60 border-rose-200 text-rose-900'}`}>
          <span className="text-[11px] font-medium">{result.label}</span>
          <p className="text-lg font-bold font-mono mt-0.5 tabular-nums">${result.amount.toLocaleString('es-CL')}</p>
        </div>
      </div>

      {/* 8-Column Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            {/* Super Header */}
            <thead>
              <tr className="bg-slate-100 text-slate-800 text-[11px] text-center font-bold border-b border-slate-200">
                <th colSpan={3} className="py-2.5 px-3 border-r border-slate-200">Identificación de Cuenta</th>
                <th colSpan={2} className="py-2.5 px-3 border-r border-slate-200 bg-slate-50 text-slate-900">1. Sumas</th>
                <th colSpan={2} className="py-2.5 px-3 border-r border-slate-200 bg-slate-100/80 text-slate-900">2. Saldos</th>
                <th colSpan={2} className="py-2.5 px-3 border-r border-slate-200 bg-slate-50 text-slate-900">3. Inventario / Balance</th>
                <th colSpan={2} className="py-2.5 px-3 bg-slate-100/80 text-slate-900">4. Resultados</th>
              </tr>
              <tr className="bg-slate-100 text-slate-700 font-bold text-[10px] border-b-2 border-slate-300">
                <th className="py-2 px-2.5 w-24 border-r border-slate-200">Código</th>
                <th className="py-2 px-3 border-r border-slate-200">Cuenta Contable</th>
                <th className="py-2 px-2 w-20 border-r border-slate-200 text-center">Tipo</th>

                {/* Sumas */}
                <th className="py-2 px-2.5 text-right w-24 bg-indigo-50/70 text-indigo-950 border-r border-slate-200">Debe ($)</th>
                <th className="py-2 px-2.5 text-right w-24 bg-indigo-50/70 text-indigo-950 border-r border-slate-200">Haber ($)</th>

                {/* Saldos */}
                <th className="py-2 px-2.5 text-right w-24 bg-slate-50 text-slate-900 border-r border-slate-200">Deudor ($)</th>
                <th className="py-2 px-2.5 text-right w-24 bg-slate-50 text-slate-900 border-r border-slate-200">Acreedor ($)</th>

                {/* Inventario */}
                <th className="py-2 px-2.5 text-right w-24 bg-blue-50/70 text-blue-950 border-r border-slate-200">Activo ($)</th>
                <th className="py-2 px-2.5 text-right w-24 bg-blue-50/70 text-blue-950 border-r border-slate-200">Pasivo ($)</th>

                {/* Resultados */}
                <th className="py-2 px-2.5 text-right w-24 bg-rose-50/70 text-rose-950 border-r border-slate-200">Pérdida ($)</th>
                <th className="py-2 px-2.5 text-right w-24 bg-emerald-50/70 text-emerald-950">Ganancia ($)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-mono text-[11px]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-slate-400 font-sans italic">
                    No hay movimientos registrados para mostrar en el Balance de 8 Columnas.
                  </td>
                </tr>
              ) : (
                rows.map((r, idx) => (
                  <tr key={r.code || idx} className="hover:bg-indigo-50/60 cursor-pointer" title="Ver el detalle de esta cuenta" onClick={() => { const a = accounts.find(x => x.code === r.code); if (a) setDetalleCuenta(a); }}>
                    <td className="py-1.5 px-2.5 font-bold text-slate-800 border-r border-slate-100">{r.code}</td>
                    <td className="py-1.5 px-3 font-sans font-medium text-slate-900 border-r border-slate-100 truncate max-w-xs">{r.name}</td>
                    <td className="py-1.5 px-2 text-center border-r border-slate-100">
                      <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                        {r.type.substring(0, 4)}
                      </span>
                    </td>

                    {/* Sumas */}
                    <td className="py-1.5 px-2.5 text-right border-r border-slate-100 bg-indigo-50/30">
                      {r.sumDebit > 0 ? r.sumDebit.toLocaleString('es-CL') : '-'}
                    </td>
                    <td className="py-1.5 px-2.5 text-right border-r border-slate-100 bg-indigo-50/30">
                      {r.sumCredit > 0 ? r.sumCredit.toLocaleString('es-CL') : '-'}
                    </td>

                    {/* Saldos */}
                    <td className="py-1.5 px-2.5 text-right border-r border-slate-100 font-semibold text-slate-800">
                      {r.balDebit > 0 ? r.balDebit.toLocaleString('es-CL') : '-'}
                    </td>
                    <td className="py-1.5 px-2.5 text-right border-r border-slate-100 font-semibold text-slate-800">
                      {r.balCredit > 0 ? r.balCredit.toLocaleString('es-CL') : '-'}
                    </td>

                    {/* Inventario */}
                    <td className="py-1.5 px-2.5 text-right border-r border-slate-100 bg-blue-50/30 font-semibold text-blue-900">
                      {r.invAsset > 0 ? r.invAsset.toLocaleString('es-CL') : '-'}
                    </td>
                    <td className="py-1.5 px-2.5 text-right border-r border-slate-100 bg-blue-50/30 font-semibold text-blue-900">
                      {r.invLiability > 0 ? r.invLiability.toLocaleString('es-CL') : '-'}
                    </td>

                    {/* Resultados */}
                    <td className="py-1.5 px-2.5 text-right border-r border-slate-100 bg-rose-50/30 font-semibold text-rose-900">
                      {r.resLoss > 0 ? r.resLoss.toLocaleString('es-CL') : '-'}
                    </td>
                    <td className="py-1.5 px-2.5 text-right bg-emerald-50/30 font-semibold text-emerald-900">
                      {r.resGain > 0 ? r.resGain.toLocaleString('es-CL') : '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>

            {/* Subtotals Row */}
            <tfoot className="border-t-2 border-slate-400 font-mono font-bold text-[11px]">
              <tr className="bg-slate-200/90 text-slate-900">
                <td colSpan={3} className="py-2 px-3 text-right font-sans uppercase tracking-wider text-slate-800 border-r border-slate-300">
                  Subtotales:
                </td>
                {/* Sumas */}
                <td className="py-2 px-2.5 text-right border-r border-slate-300 text-indigo-950 bg-indigo-100/50">
                  ${subtotals.sumDebit.toLocaleString('es-CL')}
                </td>
                <td className="py-2 px-2.5 text-right border-r border-slate-300 text-indigo-950 bg-indigo-100/50">
                  ${subtotals.sumCredit.toLocaleString('es-CL')}
                </td>

                {/* Saldos */}
                <td className="py-2 px-2.5 text-right border-r border-slate-300 text-slate-900">
                  ${subtotals.balDebit.toLocaleString('es-CL')}
                </td>
                <td className="py-2 px-2.5 text-right border-r border-slate-300 text-slate-900">
                  ${subtotals.balCredit.toLocaleString('es-CL')}
                </td>

                {/* Inventario */}
                <td className="py-2 px-2.5 text-right border-r border-slate-300 text-blue-950 bg-blue-100/50">
                  ${subtotals.invAsset.toLocaleString('es-CL')}
                </td>
                <td className="py-2 px-2.5 text-right border-r border-slate-300 text-blue-950 bg-blue-100/50">
                  ${subtotals.invLiability.toLocaleString('es-CL')}
                </td>

                {/* Resultados */}
                <td className="py-2 px-2.5 text-right border-r border-slate-300 text-rose-950 bg-rose-100/50">
                  ${subtotals.resLoss.toLocaleString('es-CL')}
                </td>
                <td className="py-2 px-2.5 text-right text-emerald-950 bg-emerald-100/50">
                  ${subtotals.resGain.toLocaleString('es-CL')}
                </td>
              </tr>

              {/* Resultado del Ejercicio Row */}
              <tr className={`border-t border-slate-300 font-black ${result.isUtilidad ? 'bg-emerald-50 text-emerald-950' : 'bg-rose-50 text-rose-950'}`}>
                <td colSpan={3} className="py-2 px-3 text-right font-sans uppercase tracking-wider border-r border-slate-300">
                  {result.label}:
                </td>
                <td className="py-2 px-2.5 text-right border-r border-slate-300">-</td>
                <td className="py-2 px-2.5 text-right border-r border-slate-300">-</td>
                <td className="py-2 px-2.5 text-right border-r border-slate-300">-</td>
                <td className="py-2 px-2.5 text-right border-r border-slate-300">-</td>

                {/* Inventario Balance adjustment */}
                <td className="py-2 px-2.5 text-right border-r border-slate-300">
                  {result.invAsset > 0 ? `$${result.invAsset.toLocaleString('es-CL')}` : '-'}
                </td>
                <td className="py-2 px-2.5 text-right border-r border-slate-300">
                  {result.invLiability > 0 ? `$${result.invLiability.toLocaleString('es-CL')}` : '-'}
                </td>

                {/* Resultados adjustment */}
                <td className="py-2 px-2.5 text-right border-r border-slate-300">
                  {result.resLoss > 0 ? `$${result.resLoss.toLocaleString('es-CL')}` : '-'}
                </td>
                <td className="py-2 px-2.5 text-right">
                  {result.resGain > 0 ? `$${result.resGain.toLocaleString('es-CL')}` : '-'}
                </td>
              </tr>

              {/* Totales Iguales Row */}
              <tr className="bg-slate-900 text-white text-xs font-black border-t-2 border-slate-900">
                <td colSpan={3} className="py-2.5 px-3 text-right font-sans uppercase tracking-wider text-emerald-400 border-r border-slate-700">
                  TOTALES IGUALES:
                </td>
                {/* Sumas */}
                <td className="py-2.5 px-2.5 text-right border-r border-slate-700 text-amber-300">
                  ${finalTotals.sumDebit.toLocaleString('es-CL')}
                </td>
                <td className="py-2.5 px-2.5 text-right border-r border-slate-700 text-amber-300">
                  ${finalTotals.sumCredit.toLocaleString('es-CL')}
                </td>

                {/* Saldos */}
                <td className="py-2.5 px-2.5 text-right border-r border-slate-700 text-emerald-300">
                  ${finalTotals.balDebit.toLocaleString('es-CL')}
                </td>
                <td className="py-2.5 px-2.5 text-right border-r border-slate-700 text-emerald-300">
                  ${finalTotals.balCredit.toLocaleString('es-CL')}
                </td>

                {/* Inventario */}
                <td className="py-2.5 px-2.5 text-right border-r border-slate-700 text-blue-300">
                  ${finalTotals.invAsset.toLocaleString('es-CL')}
                </td>
                <td className="py-2.5 px-2.5 text-right border-r border-slate-700 text-blue-300">
                  ${finalTotals.invLiability.toLocaleString('es-CL')}
                </td>

                {/* Resultados */}
                <td className="py-2.5 px-2.5 text-right border-r border-slate-700 text-rose-300">
                  ${finalTotals.resLoss.toLocaleString('es-CL')}
                </td>
                <td className="py-2.5 px-2.5 text-right text-emerald-300">
                  ${finalTotals.resGain.toLocaleString('es-CL')}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Modal de Impresión y Generación de PDF Formato Apaisado Legal */}
      <BalancePrintModal
        conFirma={conFirma}
        isOpen={showPrintModal}
        onClose={() => setShowPrintModal(false)}
        company={company}
        rows={rows}
        subtotals={subtotals}
        result={result}
        finalTotals={finalTotals}
        periodFilter={periodFilter}
        dateFrom={dateFrom}
        dateTo={dateTo}
        isFullyBalanced={isFullyBalanced}
      />
      {detalleCuenta && (() => {
        const anioP = periodFilter !== 'Todos' ? parseInt(periodFilter.slice(0, 4), 10) : 0;
        const mesP = periodFilter !== 'Todos' ? parseInt(periodFilter.slice(5, 7), 10) : 0;
        // Mismo criterio del balance: con período elegido acumula desde enero; en "Todos", desde la última apertura
        const base = anioP ? `${anioP}-01-01` : inicioAcumuladoVigente(vouchers);
        const desde = dateFrom && dateFrom > base ? dateFrom : base;
        const finMes = anioP ? `${anioP}-${String(mesP).padStart(2, '0')}-${String(new Date(anioP, mesP, 0).getDate()).padStart(2, '0')}` : '';
        const hasta = dateTo && (!finMes || dateTo < finMes) ? dateTo : finMes;
        return (
          <DetalleCuentaModal
            account={detalleCuenta}
            vouchers={vouchers}
            desde={desde || undefined}
            hasta={hasta || undefined}
            empresa={{ studyId: company.studyId, id: company.id }}
            puedeCompensar={puedeCompensar}
            onCompensado={onCompensado}
            onOpenVoucher={onOpenVoucher}
            titulo="Balance de 8 columnas · detalle de cuenta"
            onClose={() => setDetalleCuenta(null)}
          />
        );
      })()}
    </div>
  );
}
