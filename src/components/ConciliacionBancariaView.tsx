import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { registrarAsiento, liberarConciliaciones } from '../servicios/finanzas';
import { asegurarEnMaestro } from '../servicios/maestroRut';
import { InputNumeroEvento } from './ui/NumeroCL';
import { getNextVoucherNumber, reserveVoucherNumberBatch } from '../utils/voucherCounter';
import BandejaMovimientosModal, { evaluarMovimientos } from './BandejaMovimientosModal';
import ConciliacionOpcionesModal, { ConciliacionConfig, CONFIG_CONCILIACION_POR_DEFECTO } from './ConciliacionOpcionesModal';
import { computeOpenItems, getAccountKind, type OpenAccountItem } from '../utils/openAccountItems';
import { calzarFacturas, formatFriendlyDocumentRef, buscarCuentaRedondeo, proponerCuentaRedondeo, type CalceResult } from '../utils/docCalce';
import { db, auth } from '../lib/firebase';
import { collection, getDocs, getDoc, addDoc, doc, setDoc, updateDoc, deleteDoc, query, where } from 'firebase/firestore';
import {
  Company,
  ChartOfAccount,
  Voucher,
  VoucherLine,
  BankStatementLine,
  BankReconciliation,
  FiscalPeriodYear,
  Auxiliary,
  RCVDocument,
  CostCenterMaster,
  ExpenseItemMaster,
  ProjectMaster,
  ProductMaster,
  CustomAnalysisTableItem
} from '../types';
import { checkIsPeriodClosed, getLatestOpenPeriod, getNextOpenPeriodAndDate } from '../utils/periodUtils';
import { logAuditEvent } from '../utils/auditLogger';
import { sanitizeVoucherLines } from '../utils/voucherValidation';
import { notify } from '../context/ToastContext';
import { classifyMovement, MovementProposal, glossKey } from '../utils/bankMovementClassifier';
import { loadJuniorGlossRules } from '../utils/juniorGlossEngine';
import {
  getPreviousPeriod,
  getNextPeriod,
  recalculateRunningBalances,
  mergeStatementLines,
  sanitizeForFirestore,
  calculateReconciliationMath,
  getDuplicateVouchersMap,
  isMatchingBankReconciliation
} from '../utils/bankReconciliationUtils';
import {
  Filter,
  Calendar,
  Search,
  X,
  AlertTriangle,
  Trash2,
  CheckSquare,
  Square,
  ChevronDown,
  RefreshCw,
  SlidersHorizontal,
  Check,
  ArrowRight,
  Columns,
  Rows,
  PanelRightClose,
  PanelRightOpen,
  Maximize2,
  Minimize2,
  ChevronLeft,
  ChevronRight,
  Landmark,
  Save,
  ExternalLink,
  ArrowRightLeft,
  Bot,
  Sparkles
} from 'lucide-react';
import { ImportCSVModal, ManualMatchModal, QuickVoucherModal } from './BankReconciliationModals';
import AutoRutMatchModal from './AutoRutMatchModal';
import JuniorGlossAutomationModal from './JuniorGlossAutomationModal';
import BankCartolaSmartImportModal from './BankCartolaSmartImportModal';
import PendingItemsReportModal from './PendingItemsReportModal';
import InterbankTransferModal from './InterbankTransferModal';
import Agent1ConciliadorModal from './Agent1ConciliadorModal';
import { AGENTES_CONGELADOS } from '../utils/agentesCongelados';
import { parseChileanNumber } from '../utils/bankCartolaParser';
import { comprobantesVigentes, finDeMes } from '../utils/analisisCuenta';
import { diagnosticarConciliacion, conclusionesDiagnostico, buscarCausasDescuadre } from '../utils/diagnosticoConciliacion';
import CorregirPeriodosModal, { comprobantesPeriodoDistinto } from './CorregirPeriodosModal';

const MONTH_NAMES: { [key: string]: string } = {
  '01': 'Enero',
  '02': 'Febrero',
  '03': 'Marzo',
  '04': 'Abril',
  '05': 'Mayo',
  '06': 'Junio',
  '07': 'Julio',
  '08': 'Agosto',
  '09': 'Septiembre',
  '10': 'Octubre',
  '11': 'Noviembre',
  '12': 'Diciembre'
};

const ALL_MONTHS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];

interface ConciliacionBancariaViewProps {
  periodoGlobal?: string;
  onCambiarPeriodoGlobal?: (periodo: string) => void;
  studyId: string;
  company: Company;
  accounts: ChartOfAccount[];
  vouchers: Voucher[];
  fiscalYears: FiscalPeriodYear[];
  auxiliaries?: Auxiliary[];
  rcvDocuments?: RCVDocument[];
  costCenters?: CostCenterMaster[];
  expenseItems?: ExpenseItemMaster[];
  projects?: ProjectMaster[];
  products?: ProductMaster[];
  customAnalysisItems?: CustomAnalysisTableItem[];
  currentUserRole?: string;
  onVouchersUpdated?: () => void;
  onAccountsUpdated?: () => void;
  onOpenVoucher?: (voucherRef: Voucher | string | number) => void;
  onClose?: () => void;
  isEmbedded?: boolean;
}

export default function ConciliacionBancariaView({
  studyId,
  company,
  accounts,
  vouchers,
  fiscalYears,
  periodoGlobal,
  onCambiarPeriodoGlobal,
  auxiliaries = [],
  rcvDocuments = [],
  costCenters = [],
  expenseItems = [],
  projects = [],
  products = [],
  customAnalysisItems = [],
  onVouchersUpdated,
  onOpenVoucher,
  onClose,
  isEmbedded = true
}: ConciliacionBancariaViewProps) {
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string>('');
  const [selectedPeriod, setSelectedPeriodLocal] = useState<string>(() => periodoGlobal || getLatestOpenPeriod(fiscalYears));
  // Período compartido entre pestañas: lo elegido aquí se recuerda en las demás pantallas
  const setSelectedPeriod = (p: string) => { setSelectedPeriodLocal(p); if (p) onCambiarPeriodoGlobal?.(p); };
  useEffect(() => { if (periodoGlobal) setSelectedPeriodLocal(periodoGlobal); }, [periodoGlobal]);

  // Período por defecto: último período abierto (nunca futuro); se aplica una vez al cargar los períodos
  const periodoInicialAplicado = useRef(false);
  useEffect(() => {
    if (!periodoInicialAplicado.current && fiscalYears && fiscalYears.length > 0) {
      periodoInicialAplicado.current = true;
      if (!periodoGlobal) setSelectedPeriodLocal(getLatestOpenPeriod(fiscalYears));
    }
  }, [fiscalYears]);
  const [statementLines, setStatementLines] = useState<BankStatementLine[]>([]);
  const [config, setConfig] = useState<ConciliacionConfig>(() => ({
    tolerancia: typeof company.bankReconConfig?.tolerancia === 'number' ? company.bankReconConfig.tolerancia : CONFIG_CONCILIACION_POR_DEFECTO.tolerancia,
    autoAprobar: !!company.bankReconConfig?.autoAprobar
  }));
  const [showOpciones, setShowOpciones] = useState<boolean>(false);
  const [autoAprobarPendiente, setAutoAprobarPendiente] = useState<boolean>(false);
  const [bankInitialBalanceInput, setBankInitialBalanceInput] = useState<number>(0);
  const [bankFinalBalanceInput, setBankFinalBalanceInput] = useState<number>(0);
  const [notes, setNotes] = useState<string>('');
  const [savedReconciliations, setSavedReconciliations] = useState<BankReconciliation[]>([]);
  const [diagAbierto, setDiagAbierto] = useState(false);
  const [corregirPeriodosAbierto, setCorregirPeriodosAbierto] = useState(false);
  const [cartolaViewMode, setCartolaViewMode] = useState<'MES_ACTUAL' | 'CARTOLA_HISTORICA_UNIDA'>('MES_ACTUAL');

  // Auto-Save Status Tracking
  const [autoSaveStatus, setAutoSaveStatus] = useState<'SAVED' | 'SAVING' | 'ERROR' | 'IDLE'>('SAVED');
  const [lastSavedTime, setLastSavedTime] = useState<string>(() => new Date().toLocaleTimeString('es-CL'));
  const [saveMessage, setSaveMessage] = useState<string>('');

  // Scopes and filters
  const [voucherPeriodScope, setVoucherPeriodScope] = useState<'PENDIENTES_TODOS' | 'PERIODO_ACTUAL' | 'HASTA_ACTUAL' | 'ANIO_ACTUAL' | 'TODOS'>('PENDIENTES_TODOS');
  const [filterStatement, setFilterStatement] = useState<'Todos' | 'Conciliados' | 'Pendiente' | 'Duplicados'>('Todos');
  const [filterVouchers, setFilterVouchers] = useState<'Todos' | 'Conciliados' | 'Pendiente' | 'EnTransito'>('Todos');
  const [statementSearchQuery, setStatementSearchQuery] = useState<string>('');
  const [voucherSearchQuery, setVoucherSearchQuery] = useState<string>('');

  // Excel-like Filters for Cartola Bancaria
  const [cartolaYearFilter, setCartolaYearFilter] = useState<string>('TODOS');
  const [cartolaSelectedMonths, setCartolaSelectedMonths] = useState<string[]>([]); // Empty means all months
  const [isMonthDropdownOpen, setIsMonthDropdownOpen] = useState<boolean>(false);

  // Modals
  const [isActionsDropdownOpen, setIsActionsDropdownOpen] = useState<boolean>(false);
  const [showImportModal, setShowImportModal] = useState<boolean>(false);
  const [showSmartImportModal, setShowSmartImportModal] = useState<boolean>(false);
  const [showAutoRutModal, setShowAutoRutModal] = useState<boolean>(false);
  const [showJuniorGlossModal, setShowJuniorGlossModal] = useState<boolean>(false);
  const [showInterbankModal, setShowInterbankModal] = useState<boolean>(false);
  const [showPendingReportModal, setShowPendingReportModal] = useState<boolean>(false);
  const [showAgent1Modal, setShowAgent1Modal] = useState<boolean>(false);
  const [pastedCSV, setPastedCSV] = useState<string>('');
  const [importInitialBalance, setImportInitialBalance] = useState<number>(0);

  const [manualMatchLine, setManualMatchLine] = useState<BankStatementLine | null>(null);
  const [modalScope, setModalScope] = useState<'TODOS_PENDIENTES' | 'ESTE_MES' | 'MESES_POSTERIORES' | 'MESES_ANTERIORES'>('TODOS_PENDIENTES');
  const [modalExactOnly, setModalExactOnly] = useState<boolean>(true);
  const [modalSearch, setModalSearch] = useState<string>('');

  const [quickVoucherLine, setQuickVoucherLine] = useState<BankStatementLine | null>(null);
  const [quickExpenseAccountId, setQuickExpenseAccountId] = useState<string>('');
  const juniorRulesCacheRef = useRef<any[] | null>(null);
  const [quickProposal, setQuickProposal] = useState<MovementProposal | null>(null);
  const [quickGloss, setQuickGloss] = useState<string>('');
  const [quickVoucherPeriod, setQuickVoucherPeriod] = useState<string>('');

  // Multi-Selection State for N to 1, 1 to N, and N to M reconciliation
  const [selectedStatementLineIds, setSelectedStatementLineIds] = useState<Set<string>>(new Set());
  const [selectedVoucherKeys, setSelectedVoucherKeys] = useState<Set<string>>(new Set());
  const [showMatchedInModal, setShowMatchedInModal] = useState<boolean>(false);

  // Right Vertical Summary Sidebar State: 'collapsed' | 'normal' | 'expanded'
  const [summaryPanelState, setSummaryPanelState] = useState<'collapsed' | 'normal' | 'expanded'>('normal');

  // Dual Panels Layout: 'side-by-side' (Lado a Lado) | 'stacked' (Arriba / Abajo)
  const [panelsLayout, setPanelsLayout] = useState<'side-by-side' | 'stacked'>('side-by-side');

  // Full Screen Mode
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);

  const companyRef = doc(db, 'studies', studyId, 'companies', company.id);

  // Bank Accounts from chart of accounts
  const bankAccounts = useMemo(() => {
    const list = accounts.filter(acc => {
      if (acc.estado === 'Inactivo') return false;
      const code = (acc.code || '').replace(/-/g, '.');
      const name = (acc.name || '').toLowerCase();
      return (
        acc.requiereConciliacionBancaria ||
        (code.startsWith('1.1.01') && (name.includes('banco') || name.includes('cuenta corriente') || name.includes('caja') || name.includes('tesoreria') || name.includes('transbank')))
      );
    });

    if (list.length === 0) {
      return accounts.filter(acc => {
        if (acc.estado === 'Inactivo') return false;
        const code = (acc.code || '').replace(/-/g, '.');
        const name = (acc.name || '').toLowerCase();
        return code.startsWith('1.1.01') || name.includes('banco') || name.includes('caja');
      });
    }

    return list;
  }, [accounts]);

  // Set default bank account
  useEffect(() => {
    if (bankAccounts.length > 0 && !selectedBankAccountId) {
      setSelectedBankAccountId(bankAccounts[0].id);
    }
  }, [bankAccounts, selectedBankAccountId]);

  const selectedBankAccount = useMemo(() => {
    return accounts.find(a => a.id === selectedBankAccountId);
  }, [accounts, selectedBankAccountId]);

  const previousPeriod = useMemo(() => getPreviousPeriod(selectedPeriod), [selectedPeriod]);

  // Fetch Existing Reconciliations from Firestore and calculate chained balances
  const fetchReconciliations = async (targetPeriod?: string) => {
    try {
      const snap = await getDocs(collection(companyRef, 'bankReconciliations'));
      const recs = snap.docs.map(d => ({ id: d.id, ...d.data() } as BankReconciliation));
      setSavedReconciliations(recs);

      const activePeriod = targetPeriod || selectedPeriod;
      const prevPeriodStr = getPreviousPeriod(activePeriod);

      // Sort all previous reconciliations for this account chronologically
      const prevRec = recs.find(r => isMatchingBankReconciliation(r, selectedBankAccount, selectedBankAccountId) && r.period === prevPeriodStr);
      const autoInitialBalance = prevRec?.bankFinalBalance !== undefined ? prevRec.bankFinalBalance : 0;

      // Load matching reconciliation if exists for current account and period
      const existing = recs.find(r => isMatchingBankReconciliation(r, selectedBankAccount, selectedBankAccountId) && r.period === activePeriod);
      if (existing) {
        setStatementLines(existing.lines || []);
        const initBal = existing.bankInitialBalance !== undefined ? existing.bankInitialBalance : autoInitialBalance;
        setBankInitialBalanceInput(initBal);
        setBankFinalBalanceInput(existing.bankFinalBalance !== undefined ? existing.bankFinalBalance : 0);
        setNotes(existing.notes || '');
      } else {
        setStatementLines([]);
        setBankInitialBalanceInput(autoInitialBalance);
        setBankFinalBalanceInput(autoInitialBalance);
        setNotes('');
      }
    } catch (err) {
      console.error('Error loading bank reconciliations:', err);
    }
  };

  useEffect(() => {
    if (selectedBankAccountId) {
      fetchReconciliations();
    }
  }, [selectedBankAccountId, selectedPeriod, vouchers]);

  const currentRecId = `${selectedBankAccount?.code}_${selectedPeriod}`.replace(/[^a-zA-Z0-9_-]/g, '_');

  // Robust Dual-Key Match Engine: matches vouchers primarily by unique Firestore Doc ID,
  // preventing collisions across periods when different vouchers share the same voucherNumber (e.g., Asiento N° 1)
  const activeAndSavedMatches = useMemo(() => {
    const idMap = new Map<string, {
      period: string;
      voucherNumber?: number;
      voucherId?: string;
      cartolaDesc?: string;
      cartolaDate?: string;
      cartolaAmount?: number;
    }>();
    
    // Map of (voucherNumber + '_' + period) -> match info (ONLY for legacy records without voucherId)
    const legacyNumberPeriodMap = new Map<string, {
      period: string;
      voucherNumber: number;
      cartolaDesc?: string;
      cartolaDate?: string;
      cartolaAmount?: number;
    }>();

    const recordMatch = (l: any, defaultPeriod: string) => {
      const isConciliado = l.matchedStatus === 'Conciliado' || 
                           l.matchedStatus === 'CONCILIADO' || 
                           l.isReconciled || 
                           !!l.matchedVoucherId || 
                           (l.matchedVoucherNumber !== undefined && l.matchedVoucherNumber !== null && String(l.matchedVoucherNumber).trim() !== '');
      
      if (!isConciliado) return;

      const lPeriod = l.date ? l.date.slice(0, 7) : defaultPeriod;
      const cDesc = l.description || l.gloss || '';
      const cDate = l.date || '';
      const cAmt = Number(l.charge || l.cargo || l.payment || l.abono || 0);

      const ids: string[] = [];
      if (Array.isArray(l.matchedVoucherIds)) {
        ids.push(...l.matchedVoucherIds.map(String));
      }
      if (l.matchedVoucherId) {
        String(l.matchedVoucherId).split(',').forEach(s => {
          const trimmed = s.trim();
          if (trimmed) ids.push(trimmed);
        });
      }

      const nums: number[] = [];
      if (Array.isArray(l.matchedVoucherNumbers)) {
        l.matchedVoucherNumbers.forEach(n => {
          const num = Number(n);
          if (!isNaN(num) && num > 0) nums.push(num);
        });
      }
      if (l.matchedVoucherNumber !== undefined && l.matchedVoucherNumber !== null) {
        String(l.matchedVoucherNumber).split(',').forEach(s => {
          const num = Number(s.trim());
          if (!isNaN(num) && num > 0) nums.push(num);
        });
      }

      // CRITICAL: When the cartola line has explicit matched voucher ID(s),
      // we strictly bind ONLY those specific voucher IDs to prevent number collision across periods!
      if (ids.length > 0) {
        ids.forEach(id => {
          idMap.set(id, {
            period: lPeriod,
            voucherNumber: nums[0],
            voucherId: id,
            cartolaDesc: cDesc,
            cartolaDate: cDate,
            cartolaAmount: cAmt
          });
        });
      } else if (nums.length > 0) {
        // Fallback for legacy records without voucherId: scoped strictly by period!
        nums.forEach(num => {
          legacyNumberPeriodMap.set(`${num}_${lPeriod}`, {
            period: lPeriod,
            voucherNumber: num,
            cartolaDesc: cDesc,
            cartolaDate: cDate,
            cartolaAmount: cAmt
          });
        });
      }
    };

    // 1. Process all saved reconciliations for this bank account
    savedReconciliations.forEach(r => {
      if (isMatchingBankReconciliation(r, selectedBankAccount, selectedBankAccountId) && r.lines) {
        r.lines.forEach(l => recordMatch(l, r.period));
      }
    });

    // 2. Active statementLines for selectedPeriod take precedence
    if (statementLines) {
      statementLines.forEach(l => recordMatch(l, selectedPeriod));
    }

    return { idMap, legacyNumberPeriodMap };
  }, [savedReconciliations, statementLines, selectedBankAccount, selectedBankAccountId, selectedPeriod]);

  // All Bank Vouchers in accounting (any period)
  const allBankVouchers = useMemo(() => {
    const list: {
      voucher: Voucher;
      line: any;
      debit: number;
      credit: number;
      date: string;
      period: string;
      gloss: string;
      isMatchedInCurrent: boolean;
      isMatchedInOther: boolean;
      isMatchedInFuture: boolean;
      isMatchedInPast: boolean;
      matchedInOtherPeriod?: string;
      matchedCartolaInfo?: string;
    }[] = [];

    if (!selectedBankAccount) return list;

    vouchers.forEach(v => {
      if (v.status !== 'Anulado') {
        const vDate = v.date || '';
        const vPeriod = v.period || vDate.slice(0, 7) || 'S/P';
        const vNum = Number(v.voucherNumber || (v as any).number || 0);

        v.lines.forEach(l => {
          if (l.accountId === selectedBankAccount.id || l.accountCode === selectedBankAccount.code) {
            // Match primarily by unique Voucher ID; fallback to period-scoped voucherNumber only for legacy entries
            const matchById = activeAndSavedMatches.idMap.get(v.id);
            const matchByNum = !matchById && vNum
              ? activeAndSavedMatches.legacyNumberPeriodMap.get(`${vNum}_${vPeriod}`)
              : undefined;
            const match = matchById || matchByNum;

            const isMatchedInCurrent = !!match && match.period === selectedPeriod;
            const isMatchedInOther = !!match && match.period !== selectedPeriod;
            const isMatchedInFuture = !!match && match.period > selectedPeriod;
            const isMatchedInPast = !!match && match.period < selectedPeriod;

            list.push({
              voucher: v,
              line: l,
              debit: l.debit || 0,
              credit: l.credit || 0,
              date: v.date,
              period: vPeriod,
              gloss: l.gloss || v.gloss,
              isMatchedInCurrent,
              isMatchedInOther,
              isMatchedInFuture,
              isMatchedInPast,
              matchedInOtherPeriod: match?.period,
              matchedCartolaInfo: match?.cartolaDesc ? `${match.cartolaDate ? match.cartolaDate + ' - ' : ''}${match.cartolaDesc}` : undefined
            });
          }
        });
      }
    });

    list.sort((a, b) => b.date.localeCompare(a.date));
    return list;
  }, [vouchers, selectedBankAccount, activeAndSavedMatches, selectedPeriod]);

  // Filtered Vouchers for Right Column view
  const filteredBankVouchers = useMemo(() => {
    let list = allBankVouchers;

    if (voucherPeriodScope === 'PERIODO_ACTUAL') {
      list = list.filter(bv => bv.period === selectedPeriod);
    } else if (voucherPeriodScope === 'HASTA_ACTUAL') {
      list = list.filter(bv => bv.period <= selectedPeriod);
    } else if (voucherPeriodScope === 'ANIO_ACTUAL') {
      const year = selectedPeriod.slice(0, 4);
      list = list.filter(bv => bv.period.startsWith(year));
    } else if (voucherPeriodScope === 'PENDIENTES_TODOS') {
      // Pending vouchers: unmatched anywhere OR matched in a future period (in-transit as of selectedPeriod)
      list = list.filter(bv => !bv.isMatchedInCurrent && (!bv.isMatchedInOther || bv.isMatchedInFuture));
    }

    if (filterVouchers === 'Conciliados') {
      list = list.filter(bv => bv.isMatchedInCurrent || (bv.isMatchedInOther && !bv.isMatchedInFuture));
    } else if (filterVouchers === 'Pendiente') {
      // Include completely pending AND in transit to a future period
      list = list.filter(bv => (!bv.isMatchedInCurrent && !bv.isMatchedInOther) || bv.isMatchedInFuture);
    } else if (filterVouchers === 'EnTransito') {
      list = list.filter(bv => bv.isMatchedInFuture);
    }

    if (voucherSearchQuery.trim()) {
      const q = voucherSearchQuery.toLowerCase().trim();
      list = list.filter(bv =>
        String(bv.voucher.voucherNumber || '').includes(q) ||
        (bv.gloss || '').toLowerCase().includes(q) ||
        (bv.date || '').includes(q) ||
        (bv.period || '').includes(q) ||
        String(bv.debit || 0).includes(q) ||
        String(bv.credit || 0).includes(q)
      );
    }

    return list;
  }, [allBankVouchers, voucherPeriodScope, filterVouchers, voucherSearchQuery, selectedPeriod]);

  // Calculate Book Balance (Saldo según Libro Mayor) for the bank account up to selected period
  const bookFinalBalance = useMemo(() => {
    if (!selectedBankAccount) return 0;
    let totalDebit = 0;
    let totalCredit = 0;

    // Igual que el libro mayor: desde la última apertura vigente al cierre del mes (si no, el saldo de años
    // anteriores se suma dos veces: en sus comprobantes y en la apertura que los resume).
    comprobantesVigentes(vouchers, finDeMes(selectedPeriod)).forEach(v => {
      if (v.status !== 'Anulado') {
        const vPeriod = v.period || v.date.slice(0, 7);
        if (vPeriod <= selectedPeriod) {
          v.lines.forEach(l => {
            if (l.accountId === selectedBankAccount.id || l.accountCode === selectedBankAccount.code) {
              totalDebit += l.debit || 0;
              totalCredit += l.credit || 0;
            }
          });
        }
      }
    });

    return totalDebit - totalCredit;
  }, [vouchers, selectedBankAccount, selectedPeriod]);

  // All Statement Lines across all saved periods plus active period (Deduplicated canonical registry)
  const allStatementLines = useMemo(() => {
    if (!selectedBankAccount) return [];

    const map = new Map<string, BankStatementLine & { period: string }>();

    const getFp = (l: BankStatementLine) =>
      `${(l.date || '').trim()}_${(l.description || '').trim().toLowerCase()}_${l.charge || 0}_${l.deposit || 0}_${(l.documentNumber || '').trim()}`;

    // 1. Process saved reconciliations sorted chronologically
    const sortedRecs = [...savedReconciliations]
      .filter(r => r.bankAccountId === selectedBankAccountId)
      .sort((a, b) => a.period.localeCompare(b.period));

    sortedRecs.forEach(r => {
      (r.lines || []).forEach(l => {
        const key = l.id || getFp(l);
        map.set(key, {
          ...l,
          period: l.date ? l.date.slice(0, 7) : r.period
        });
      });
    });

    // 2. Active statementLines for selectedPeriod take precedence
    if (statementLines) {
      statementLines.forEach(l => {
        const key = l.id || getFp(l);
        map.set(key, {
          ...l,
          period: l.date ? l.date.slice(0, 7) : selectedPeriod
        });
      });
    }

    return Array.from(map.values());
  }, [savedReconciliations, selectedBankAccountId, selectedPeriod, statementLines, selectedBankAccount]);

  // Diagnóstico mes a mes (solo se calcula con la ventana abierta)
  const diagnostico = useMemo(() => {
    if (!diagAbierto || !selectedBankAccount) return null;
    try {
      const filas = diagnosticarConciliacion({
        recs: savedReconciliations.filter(r => r.bankAccountId === selectedBankAccountId),
        lineas: allStatementLines.filter(l => /^\d{4}-\d{2}-\d{2}$/.test(String(l.date || ''))), movLibros: allBankVouchers, vouchers, cuenta: selectedBankAccount, hasta: selectedPeriod,
      });
      // Causas del descuadre: en el primer mes donde aparece o cambia
      const mesCausa = filas.find(f => Math.abs(f.cambio) > 1);
      const causas = mesCausa ? buscarCausasDescuadre({ lineas: allStatementLines.filter(l => /^\d{4}-\d{2}-\d{2}$/.test(String(l.date || ''))), movLibros: allBankVouchers as any, vouchers, cuenta: selectedBankAccount, periodo: mesCausa.periodo, diferencia: mesCausa.cambio }) : [];
      return { filas, conclusiones: conclusionesDiagnostico(filas), mesCausa: mesCausa?.periodo, causas };
    } catch (e: any) {
      console.error('Diagnóstico mes a mes:', e);
      return { filas: [], conclusiones: [`No se pudo completar el diagnóstico (${e?.message || e}). Primero quita los movimientos con fecha inválida.`], mesCausa: undefined as string | undefined, causas: [] as { tipo: string; detalle: string; monto: number }[] };
    }
  }, [diagAbierto, selectedBankAccount, savedReconciliations, selectedBankAccountId, allStatementLines, allBankVouchers, vouchers, selectedPeriod]);

  // Movimientos de cartola pendientes al cierre del mes elegido: por FECHA del movimiento (no por la cartola donde
  // quedaron guardados), igual que el cálculo del descuadre. Un movimiento de mayo nunca es pendiente de abril.
  const pendientesCartolaAlCierre = useMemo(() => {
    const vPer = new Map<string, string>();
    allBankVouchers.forEach(bv => { if (bv.voucher?.id) vPer.set(bv.voucher.id, bv.period); });
    return allStatementLines.filter(l => {
      const per = l.date && l.date.length >= 7 ? l.date.slice(0, 7) : (l.period || selectedPeriod);
      if (per > selectedPeriod || l.matchedStatus === 'No_Corresponde') return false;
      if (l.matchedStatus !== 'Conciliado' || !l.matchedVoucherId) return true;
      const vp = (l as any).matchedVoucherPeriod || vPer.get(l.matchedVoucherId) || '';
      return vp > selectedPeriod;
    });
  }, [allStatementLines, allBankVouchers, selectedPeriod]);

  // Math Reconciliation Summary
  const reconciliationSummary = useMemo(() => {
    return calculateReconciliationMath(
      allStatementLines,
      allBankVouchers,
      bankInitialBalanceInput,
      bankFinalBalanceInput,
      bookFinalBalance,
      selectedPeriod
    );
  }, [allStatementLines, allBankVouchers, bankInitialBalanceInput, bankFinalBalanceInput, bookFinalBalance, selectedPeriod]);

  // Unified Multi-Period Cartola (All months chained consecutively)
  const unifiedHistoricalCartola = useMemo(() => {
    if (!selectedBankAccount) return [];

    const accountRecs = savedReconciliations
      .filter(r => isMatchingBankReconciliation(r, selectedBankAccount, selectedBankAccountId))
      .sort((a, b) => a.period.localeCompare(b.period));

    const currentPeriodExists = accountRecs.some(r => r.period === selectedPeriod);
    const combinedRecs = [...accountRecs];

    // Merge current in-memory period lines
    if (!currentPeriodExists) {
      combinedRecs.push({
        id: currentRecId,
        period: selectedPeriod,
        bankAccountId: selectedBankAccount.id,
        bankAccountCode: selectedBankAccount.code,
        bankAccountName: selectedBankAccount.name,
        statementDate: `${selectedPeriod}-28`,
        bankInitialBalance: bankInitialBalanceInput,
        bankFinalBalance: bankFinalBalanceInput,
        bookFinalBalance,
        unmatchedCharges: reconciliationSummary.unmatchedCharges,
        unmatchedDeposits: reconciliationSummary.unmatchedDeposits,
        outstandingChecks: reconciliationSummary.outstandingChecks,
        depositsInTransit: reconciliationSummary.depositsInTransit,
        reconciledBalance: reconciliationSummary.reconciledStatementBalance,
        calculatedBookBalance: reconciliationSummary.calculatedBookBalance,
        calculatedBankBalance: reconciliationSummary.calculatedBankBalance,
        difference: reconciliationSummary.difference,
        status: reconciliationSummary.isBalanced ? 'Cuadrado' : 'Descuadrado',
        lines: statementLines,
        updatedAt: new Date().toISOString()
      });
    } else {
      const idx = combinedRecs.findIndex(r => r.period === selectedPeriod);
      if (idx >= 0) {
        combinedRecs[idx] = {
          ...combinedRecs[idx],
          lines: statementLines,
          bankInitialBalance: bankInitialBalanceInput,
          bankFinalBalance: bankFinalBalanceInput
        };
      }
    }

    combinedRecs.sort((a, b) => a.period.localeCompare(b.period));

    // Chain all lines across all months with progressive unbroken running balance
    let progressiveBalance = combinedRecs.length > 0 ? (combinedRecs[0].bankInitialBalance || 0) : 0;
    const allLines: (BankStatementLine & { period: string })[] = [];
    const seenUnifiedKeys = new Set<string>();

    combinedRecs.forEach(rec => {
      const lines = [...(rec.lines || [])].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      lines.forEach(l => {
        const fp = `${(l.date || '').trim()}_${(l.description || '').trim().toLowerCase()}_${l.charge || 0}_${l.deposit || 0}_${(l.documentNumber || '').trim()}`;
        const key = l.id || fp;
        if (!seenUnifiedKeys.has(key)) {
          seenUnifiedKeys.add(key);
          progressiveBalance += (l.deposit || 0) - (l.charge || 0);
          allLines.push({
            ...l,
            period: rec.period,
            balance: progressiveBalance
          });
        }
      });
    });

    return allLines;
  }, [
    savedReconciliations,
    selectedBankAccountId,
    selectedPeriod,
    selectedBankAccount,
    currentRecId,
    statementLines,
    bankInitialBalanceInput,
    bankFinalBalanceInput,
    bookFinalBalance,
    reconciliationSummary
  ]);

  // AUTO-SAVE ENGINE: Persists state immediately to Firestore
  const persistReconciliation = useCallback(
    async (
      period: string,
      lines: BankStatementLine[],
      initialBal: number,
      finalBal: number,
      customNotes?: string,
      skipAudit?: boolean
    ) => {
      if (!selectedBankAccount) return;

      // Cartola cerrada: no admite cambios (ni de este mes ni que alteren el saldo inicial de un mes cerrado)
      const prevRec = savedReconciliations.find(r => isMatchingBankReconciliation(r, selectedBankAccount, selectedBankAccountId) && r.period === period);
      if (prevRec?.cerrada) {
        notify.warning(`La cartola de ${period} está cerrada. Ábrela de nuevo si necesitas cambiarla.`, 'Cartola cerrada');
        fetchReconciliations();
        return;
      }
      const nextPeriodCheck = getNextPeriod(period);
      const nextCerrada = savedReconciliations.find(
        r => isMatchingBankReconciliation(r, selectedBankAccount, selectedBankAccountId) && r.period === nextPeriodCheck && r.cerrada
      );
      if (nextCerrada && nextCerrada.bankInitialBalance !== finalBal) {
        notify.warning(`Este cambio movería el saldo inicial de ${nextPeriodCheck}, que está cerrada. Reabre esa cartola primero.`, 'Cartola cerrada');
        fetchReconciliations();
        return;
      }

      setAutoSaveStatus('SAVING');
      try {
        const recId = `${selectedBankAccount.code}_${period}`.replace(/[^a-zA-Z0-9_-]/g, '_');
        
        // Build combined statement lines across all historical periods for math calculation
        const combinedAllLines: (BankStatementLine & { period: string })[] = [];
        savedReconciliations.forEach(r => {
          if (isMatchingBankReconciliation(r, selectedBankAccount, selectedBankAccountId) && r.period !== period && r.lines) {
            r.lines.forEach(l => {
              combinedAllLines.push({
                ...l,
                period: l.date ? l.date.slice(0, 7) : r.period
              });
            });
          }
        });
        lines.forEach(l => {
          combinedAllLines.push({
            ...l,
            period: l.date ? l.date.slice(0, 7) : period
          });
        });

        const summary = calculateReconciliationMath(
          combinedAllLines,
          allBankVouchers,
          initialBal,
          finalBal,
          bookFinalBalance,
          period
        );

        const recData: BankReconciliation = {
          id: recId,
          period,
          bankAccountId: selectedBankAccount.id,
          bankAccountCode: selectedBankAccount.code,
          bankAccountName: selectedBankAccount.name,
          statementDate: `${period}-28`,
          bankInitialBalance: initialBal,
          bankFinalBalance: finalBal,
          bookFinalBalance,
          unmatchedCharges: summary.unmatchedCharges,
          unmatchedDeposits: summary.unmatchedDeposits,
          outstandingChecks: summary.outstandingChecks,
          depositsInTransit: summary.depositsInTransit,
          reconciledBalance: summary.reconciledStatementBalance,
          calculatedBookBalance: summary.calculatedBookBalance,
          calculatedBankBalance: summary.calculatedBankBalance,
          difference: summary.difference,
          status: summary.isBalanced ? 'Cuadrado' : 'Descuadrado',
          notes: customNotes !== undefined ? customNotes : notes,
          lines,
          ...(prevRec?.historialCierre ? { historialCierre: prevRec.historialCierre } : {}),
          updatedAt: new Date().toISOString()
        };

        await setDoc(doc(companyRef, 'bankReconciliations', recId), sanitizeForFirestore(recData));

        // Update local savedReconciliations
        setSavedReconciliations(prev => {
          const idx = prev.findIndex(r => r.id === recId || (isMatchingBankReconciliation(r, selectedBankAccount, selectedBankAccountId) && r.period === period));
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = recData;
            return next;
          }
          return [...prev, recData];
        });

        // Cascade/update initial balance of the subsequent month if it exists
        const nextPeriodStr = getNextPeriod(period);
        const nextRec = savedReconciliations.find(
          r => isMatchingBankReconciliation(r, selectedBankAccount, selectedBankAccountId) && r.period === nextPeriodStr
        );
        if (nextRec && nextRec.bankInitialBalance !== finalBal) {
          const { updatedLines: nextLines, finalBalance: nextFinalBal } = recalculateRunningBalances(
            nextRec.lines || [],
            finalBal
          );
          const nextRecData: BankReconciliation = {
            ...nextRec,
            bankInitialBalance: finalBal,
            bankFinalBalance: nextFinalBal,
            lines: nextLines,
            updatedAt: new Date().toISOString()
          };
          await setDoc(doc(companyRef, 'bankReconciliations', nextRec.id), sanitizeForFirestore(nextRecData));
        }

        const nowStr = new Date().toLocaleTimeString('es-CL');
        setLastSavedTime(nowStr);
        setAutoSaveStatus('SAVED');
        setSaveMessage('Grabado automáticamente');

        if (!skipAudit) {
          logAuditEvent({
            userId: auth.currentUser?.uid || 'anonymous',
            userEmail: auth.currentUser?.email || 'sistema',
            action: 'MODIFICAR',
            module: 'CONCILIACION',
            studyId,
            companyId: company.id,
            companyName: company.name,
            details: `Auto-guardado de Conciliación Bancaria ${selectedBankAccount.name} (${period}) - Saldo Final Cartola: $${finalBal.toLocaleString('es-CL')}.`,
            metadata: {
              action: 'AUTO_SAVE_RECONCILIATION',
              period,
              difference: summary.difference,
              status: recData.status
            }
          });
        }
      } catch (err: any) {
        console.error('Error auto-saving reconciliation:', err);
        setAutoSaveStatus('ERROR');
        setSaveMessage('Error al guardar: ' + err.message);
      }
    },
    [selectedBankAccount, allBankVouchers, bookFinalBalance, notes, companyRef, savedReconciliations, studyId, company]
  );

  // Clear / Anular Cartola for Selected Period with strict Conciliation Validation
  const handleClearCartolaPeriod = async () => {
    if (!selectedBankAccount) return;

    if (statementLines.length === 0) {
      notify.info(`La cartola del período ${selectedPeriod} para ${selectedBankAccount.name} ya se encuentra vacía.`, 'Cartola Vacía');
      return;
    }

    // Security Check: Verify if any line is conciliated
    const conciliatedLines = statementLines.filter(l => l.matchedStatus === 'Conciliado');

    if (conciliatedLines.length > 0) {
      notify.warning(
        `Esta cartola contiene ${conciliatedLines.length} movimiento(s) en estado "Conciliado". Para poder anularla o recargarla, desconcilia primero los movimientos vinculados.`,
        `No se puede anular (${selectedPeriod})`
      );
      return;
    }

    const confirmDelete = window.confirm(
      ` ¿ESTÁS SEGURO DE ANULAR / LIMPIAR LA CARTOLA DEL PERÍODO ${selectedPeriod}?\n\n` +
      `Se eliminarán los ${statementLines.length} movimientos NO conciliados de ${selectedBankAccount.name} en el período ${selectedPeriod}.\n\n` +
      `Esta acción permitirá volver a importar la cartola corregida desde cero.`
    );

    if (!confirmDelete) return;

    try {
      setStatementLines([]);
      setBankFinalBalanceInput(bankInitialBalanceInput);
      await persistReconciliation(selectedPeriod, [], bankInitialBalanceInput, bankInitialBalanceInput);

      notify.success(`Cartola del período ${selectedPeriod} anulada correctamente. Ahora puedes volver a cargar la cartola limpia.`, 'Cartola Anulada');
    } catch (err: any) {
      console.error("Error al anular cartola:", err);
      notify.error("Error al anular la cartola: " + (err.message || 'Error desconocido'));
    }
  };

  // Delete individual unreconciled statement line (e.g. for cleaning duplicated imports)
  const handleDeleteStatementLine = async (lineId: string) => {
    // 1. Check in current active statementLines
    const lineInCurrent = statementLines.find(l => l.id === lineId);
    if (lineInCurrent) {
      if (lineInCurrent.matchedStatus === 'Conciliado') {
        notify.warning('No se puede eliminar un movimiento que ya está conciliado. Desvincula el comprobante contable primero.', 'Movimiento Conciliado');
        return;
      }
      const amt = (lineInCurrent.charge || 0) + (lineInCurrent.deposit || 0);
      if (!window.confirm(`¿Estás seguro de eliminar este movimiento de la cartola?\n\nFecha: ${lineInCurrent.date}\nGlosa: ${lineInCurrent.description}\nMonto: $${amt.toLocaleString('es-CL')}\n\nEsta acción recalculará los saldos de la cartola.`)) {
        return;
      }

      const filtered = statementLines.filter(l => l.id !== lineId);
      const { updatedLines, finalBalance } = recalculateRunningBalances(filtered, bankInitialBalanceInput);
      setStatementLines(updatedLines);
      setBankFinalBalanceInput(finalBalance);
      await persistReconciliation(selectedPeriod, updatedLines, bankInitialBalanceInput, finalBalance);
      await fetchReconciliations();
      notify.success('Movimiento eliminado de la cartola.', 'Cartola Actualizada');
      return;
    }

    // 2. Check across saved reconciliations in other periods
    for (const rec of savedReconciliations) {
      if (rec.bankAccountId === selectedBankAccountId && rec.lines) {
        const lineInRec = rec.lines.find(l => l.id === lineId);
        if (lineInRec) {
          if (lineInRec.matchedStatus === 'Conciliado') {
            notify.warning('No se puede eliminar un movimiento que ya está conciliado. Desvincula el comprobante contable primero.', 'Movimiento Conciliado');
            return;
          }
          const amt = (lineInRec.charge || 0) + (lineInRec.deposit || 0);
          if (!window.confirm(`¿Estás seguro de eliminar este movimiento del período ${rec.period}?\n\nFecha: ${lineInRec.date}\nGlosa: ${lineInRec.description}\nMonto: $${amt.toLocaleString('es-CL')}\n\nEsta acción recalculará los saldos de ese período.`)) {
            return;
          }

          const filtered = rec.lines.filter(l => l.id !== lineId);
          const { updatedLines, finalBalance } = recalculateRunningBalances(filtered, rec.bankInitialBalance || 0);
          await persistReconciliation(rec.period, updatedLines, rec.bankInitialBalance || 0, finalBalance);
          await fetchReconciliations();
          notify.success('Movimiento eliminado del período ' + rec.period, 'Cartola Actualizada');
          return;
        }
      }
    }
  };

  // Limpia movimientos duplicados de la cartola (misma fecha y monto, p. ej. por haber cargado una provisoria y luego la definitiva).
  // Conserva siempre los conciliados; solo elimina movimientos PENDIENTES repetidos.
  // Movimientos con fecha inválida (de cargas con columnas mal leídas): se quitan los pendientes y se recalculan saldos.
  const fechaLineaValida = (l: BankStatementLine) => { const d = String(l.date || ''); const y = Number(d.slice(0, 4)); return /^\d{4}-\d{2}-\d{2}$/.test(d) && y >= 2000 && y <= 2100 && !isNaN(Date.parse(d)); };
  const cartolasConFechaInvalida = useMemo(() => {
    if (!selectedBankAccount) return { lineas: 0, cartolas: [] as BankReconciliation[] };
    const recs = savedReconciliations.filter(r => isMatchingBankReconciliation(r, selectedBankAccount, selectedBankAccountId))
      .filter(r => !/^\d{4}-\d{2}$/.test(String(r.period || '')) || (r.lines || []).some(l => !fechaLineaValida(l)));
    const lineas = recs.reduce((s, r) => s + (!/^\d{4}-\d{2}$/.test(String(r.period || '')) ? (r.lines || []).length : (r.lines || []).filter(l => !fechaLineaValida(l)).length), 0);
    return { lineas, cartolas: recs };
  }, [savedReconciliations, selectedBankAccount, selectedBankAccountId]);
  // Movimientos conciliados con comprobantes que ya no existen o están anulados
  const conciliadosHuerfanos = useMemo(() => {
    const vivos = new Set(vouchers.filter(v => v.status !== 'Anulado').map(v => v.id));
    const ids = new Set<string>();
    const refs: { numero: number; periodo: string }[] = [];
    let lineas = 0;
    savedReconciliations.filter(r => isMatchingBankReconciliation(r, selectedBankAccount, selectedBankAccountId)).forEach(r => (r.lines || []).forEach(l => {
      if (l.matchedStatus === 'Conciliado' && l.matchedVoucherId && !vivos.has(l.matchedVoucherId)) { ids.add(l.matchedVoucherId); lineas++; }
      else if (l.matchedStatus === 'Conciliado' && !l.matchedVoucherId && l.matchedVoucherNumber != null) {
        // Conciliación antigua guardada solo con el N°: se busca el comprobante por N° y período
        const per = (l as any).matchedVoucherPeriod || r.period;
        if (!vouchers.some(v => v.status !== 'Anulado' && Number(v.voucherNumber) === Number(l.matchedVoucherNumber) && (v.period || String(v.date || '').slice(0, 7)) === per)) { refs.push({ numero: Number(l.matchedVoucherNumber), periodo: per }); lineas++; }
      }
    }));
    return { ids: [...ids], refs, lineas };
  }, [vouchers, savedReconciliations, selectedBankAccount, selectedBankAccountId]);
  const handleLiberarHuerfanos = async () => {
    if (!conciliadosHuerfanos.lineas) return;
    if (!window.confirm(`${conciliadosHuerfanos.lineas} movimiento(s) de cartola están conciliados con comprobantes eliminados o anulados. Quedarán como "Pendiente" para volver a conciliarlos. ¿Continuar?`)) return;
    const n = await liberarConciliaciones({ studyId, companyId: company.id }, conciliadosHuerfanos.ids, conciliadosHuerfanos.refs);
    await fetchReconciliations();
    notify.success(`${n} movimiento(s) quedaron pendientes para volver a conciliar.`, 'Conciliación corregida');
  };

  const handleQuitarFechasInvalidas = async () => {
    const { cartolas, lineas } = cartolasConFechaInvalida;
    if (!lineas) return;
    if (!window.confirm(`Se quitarán ${lineas} movimiento(s) de cartola con fecha inválida (filas mal leídas en una carga). Los conciliados no se tocan y los saldos se recalculan. ¿Continuar?`)) return;
    let quitadas = 0, conciliadas = 0;
    for (const r of cartolas) {
      const periodoValido = /^\d{4}-\d{2}$/.test(String(r.period || ''));
      const malas = (r.lines || []).filter(l => !periodoValido || !fechaLineaValida(l));
      const malasConciliadas = malas.filter(l => l.matchedStatus === 'Conciliado');
      conciliadas += malasConciliadas.length;
      const fuera = new Set(malas.filter(l => l.matchedStatus !== 'Conciliado').map(l => l.id));
      quitadas += fuera.size;
      const keep = (r.lines || []).filter(l => !fuera.has(l.id));
      if (!periodoValido) {
        if (keep.length === 0) await deleteDoc(doc(companyRef, 'bankReconciliations', r.id));
        continue;
      }
      const { updatedLines, finalBalance } = recalculateRunningBalances(keep, r.bankInitialBalance || 0);
      await persistReconciliation(r.period, updatedLines, r.bankInitialBalance || 0, finalBalance);
      if (r.period === selectedPeriod) { setStatementLines(updatedLines); setBankFinalBalanceInput(finalBalance); }
    }
    await fetchReconciliations();
    notify.success(`${quitadas} movimiento(s) con fecha inválida quitados.${conciliadas ? ` ${conciliadas} estaban conciliados y no se tocaron: desconcílialos primero.` : ''}`, 'Cartola corregida');
  };

  const handleLimpiarDuplicadosCartola = async () => {
    const periodos = savedReconciliations
      .filter(r => isMatchingBankReconciliation(r, selectedBankAccount, selectedBankAccountId))
      .map(r => ({ period: r.period, lines: (r.period === selectedPeriod ? statementLines : (r.lines || [])), initial: r.period === selectedPeriod ? bankInitialBalanceInput : (r.bankInitialBalance || 0) }));
    if (!periodos.some(p => p.period === selectedPeriod)) {
      periodos.push({ period: selectedPeriod, lines: statementLines, initial: bankInitialBalanceInput });
    }
    const plan: { period: string; initial: number; keep: BankStatementLine[]; removed: BankStatementLine[]; sinCambio: boolean }[] = [];
    for (const p of periodos) {
      const grupos = new Map<string, BankStatementLine[]>();
      p.lines.forEach(l => {
        // Solo es repetido si también coinciden la glosa y el N° de documento: varias transferencias del mismo monto el
        // mismo día (ej.: un pago dividido en tramos de $7.000.000 por el límite del banco) tienen N° distinto y son legítimas.
        const k = `${l.date}|${Math.round(l.charge || 0)}|${Math.round(l.deposit || 0)}|${String(l.description || '').trim().toUpperCase().replace(/\s+/g, ' ')}|${String(l.documentNumber || '').trim()}`;
        if (!grupos.has(k)) grupos.set(k, []);
        grupos.get(k)!.push(l);
      });
      const removed: BankStatementLine[] = [];
      grupos.forEach(arr => {
        if (arr.length < 2) return;
        const conciliados = arr.filter(l => l.matchedStatus === 'Conciliado');
        const pendientes = arr.filter(l => l.matchedStatus !== 'Conciliado');
        // cuántos movimientos reales debería haber: al menos los conciliados; si ninguno, 1
        const mantener = Math.max(conciliados.length, 1);
        const sobrantes = arr.length - mantener;
        if (sobrantes > 0) removed.push(...pendientes.slice(pendientes.length - Math.min(sobrantes, pendientes.length)));
      });
      const idsFuera = new Set(removed.map(l => l.id));
      plan.push({ period: p.period, initial: p.initial, keep: p.lines.filter(l => !idsFuera.has(l.id)), removed, sinCambio: removed.length === 0 });
    }
    const total = plan.reduce((a, p) => a + p.removed.length, 0);
    if (total === 0) {
      notify.info('No se encontraron movimientos pendientes repetidos para limpiar.', 'Sin duplicados');
      return;
    }
    const ejemplo = plan.flatMap(p => p.removed).slice(0, 8).map(l => `• ${l.date}  ${l.description}  $${((l.charge || 0) + (l.deposit || 0)).toLocaleString('es-CL')}`).join('\n');
    if (!window.confirm(`Se eliminarán ${total} movimientos PENDIENTES repetidos (misma fecha, monto, glosa y N° de documento que otro movimiento). Los conciliados no se tocan.\n\nEjemplos:\n${ejemplo}\n\nOJO: si el banco realmente tuvo dos movimientos idénticos el mismo día, revisa antes. ¿Continuar?`)) return;
    for (const p of plan) {
      if (p.sinCambio) continue;
      const { updatedLines, finalBalance } = recalculateRunningBalances(p.keep, p.initial);
      await persistReconciliation(p.period, updatedLines, p.initial, finalBalance);
      if (p.period === selectedPeriod) {
        setStatementLines(updatedLines);
        setBankFinalBalanceInput(finalBalance);
      }
    }
    await fetchReconciliations();
    notify.success(`${total} movimientos repetidos eliminados. Saldos recalculados.`, 'Cartola limpia');
  };

  // 1. Manual change to Initial Balance -> Recalculate + Cascade + Auto-Save
  const handleUpdateInitialBalance = async (newInitial: number) => {
    setBankInitialBalanceInput(newInitial);
    if (statementLines.length > 0) {
      const { updatedLines, finalBalance } = recalculateRunningBalances(statementLines, newInitial);
      setStatementLines(updatedLines);
      setBankFinalBalanceInput(finalBalance);
      await persistReconciliation(selectedPeriod, updatedLines, newInitial, finalBalance);
    } else {
      setBankFinalBalanceInput(newInitial);
      await persistReconciliation(selectedPeriod, [], newInitial, newInitial);
    }
  };

  // 2. Import Pasted CSV Cartola with Automatic Multi-Period Partitioning, Progressive Balance Chaining & Immediate Auto-Save
  const handleImportPastedCSV = async () => {
    if (!pastedCSV.trim()) {
      alert('Pegue el contenido de la cartola bancaria.');
      return;
    }

    const rawLines = pastedCSV.trim().split('\n');
    const parsedLines: { line: BankStatementLine; period: string }[] = [];

    let rechazadas = 0;
    rawLines.forEach((rawLine, idx) => {
      // Separador: punto y coma o tabulación. La coma solo si la línea no trae ninguno de los dos
      // (en Chile la coma aparece en los montos y partiría las columnas).
      const sep = /[;\t]/.test(rawLine) ? /[;\t]/ : /,/;
      const parts = rawLine.split(sep).map(p => p.trim().replace(/^"|"$/g, ''));
      if (parts.length >= 3) {
        let date = parts[0] || '';
        // Normalize date YYYY-MM-DD
        if (date.includes('/')) {
          const dParts = date.split('/');
          if (dParts.length === 3) {
            if (dParts[0].length === 4) date = `${dParts[0]}-${dParts[1].padStart(2, '0')}-${dParts[2].padStart(2, '0')}`;
            else date = `${dParts[2]}-${dParts[1].padStart(2, '0')}-${dParts[0].padStart(2, '0')}`;
          }
        }
        if (/^\d{1,2}-\d{1,2}-\d{4}$/.test(date)) { const q = date.split('-'); date = `${q[2]}-${q[1].padStart(2, '0')}-${q[0].padStart(2, '0')}`; }
        // Solo filas con fecha real (títulos como "MONTO / DESCRIPCIÓN" o totales no son movimientos)
        const anio = Number(date.slice(0, 4));
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || anio < 2000 || anio > 2100 || isNaN(Date.parse(date))) { rechazadas++; return; }
        const periodOfLine = date.slice(0, 7);
        const desc = parts[1] || 'MOVIMIENTO BANCARIO';
        let docNum = '';
        let charge = 0;
        let deposit = 0;
        let directBalance: number | null = null;

        if (parts.length === 3) {
          const val = parseChileanNumber(parts[2]);
          if (val < 0) charge = Math.abs(val); // Negativo es Cargo
          else deposit = val; // Positivo es Abono
        } else if (parts.length === 4) {
          // Column 3: Cargo, Column 4: Abono
          charge = Math.abs(parseChileanNumber(parts[2]));
          deposit = Math.abs(parseChileanNumber(parts[3]));
        } else if (parts.length === 5) {
          // Column 3: N° Doc, Column 4: Cargo, Column 5: Abono
          docNum = parts[2];
          charge = Math.abs(parseChileanNumber(parts[3]));
          deposit = Math.abs(parseChileanNumber(parts[4]));
        } else if (parts.length >= 6) {
          // Column 3: N° Doc, Column 4: Cargo, Column 5: Abono, Column 6: Saldo
          docNum = parts[2];
          charge = Math.abs(parseChileanNumber(parts[3]));
          deposit = Math.abs(parseChileanNumber(parts[4]));
          const balParsed = parseChileanNumber(parts[5]);
          if (balParsed !== 0 || parts[5].includes('0')) directBalance = balParsed;
        }

        parsedLines.push({
          period: periodOfLine,
          line: {
            id: `csv_${Date.now()}_${idx}`,
            date,
            description: desc,
            documentNumber: docNum,
            charge,
            deposit,
            balance: directBalance !== null ? directBalance : 0,
            matchedStatus: 'Pendiente'
          }
        });
      }
    });

    if (parsedLines.length === 0) {
      alert('No se pudieron procesar las líneas. Formato esperado: Fecha (dd/mm/aaaa); Descripción; N° Doc; Cargo; Abono [; Saldo]');
      return;
    }
    // Si muchas filas no traen fecha válida, el formato no es el esperado: no se carga nada
    if (rechazadas > parsedLines.length * 0.2 && rechazadas > 2) {
      alert(`No se cargó la cartola: ${rechazadas} de ${rechazadas + parsedLines.length} filas no tienen una fecha válida en la primera columna. Revisa que el orden sea Fecha; Descripción; N° Doc; Cargo; Abono [; Saldo].`);
      return;
    }

    // Group lines by period
    const periodMap = new Map<string, BankStatementLine[]>();
    parsedLines.forEach(item => {
      if (!periodMap.has(item.period)) {
        periodMap.set(item.period, []);
      }
      periodMap.get(item.period)!.push(item.line);
    });

    const sortedPeriods = Array.from(periodMap.keys()).sort();
    let progressiveBalance = importInitialBalance;
    let totalAddedCount = 0;
    let totalDuplicatesCount = 0;
    let summaryDetail = '';

    for (const p of sortedPeriods) {
      const pNewLines = periodMap.get(p)!;
      let pExistingLines: BankStatementLine[] = [];
      let pInitialBal = 0;
      let foundExisting = false;

      if (p === selectedPeriod && statementLines.length > 0) {
        pExistingLines = [...statementLines];
        pInitialBal = bankInitialBalanceInput;
        foundExisting = true;
      }

      if (!foundExisting && selectedBankAccount) {
        try {
          const cleanCode = (selectedBankAccount.code || '').replace(/[^a-zA-Z0-9_-]/g, '_');
          const docSnap = await getDoc(doc(companyRef, 'bankReconciliations', `${cleanCode}_${p}`));
          if (docSnap.exists()) {
            const data = docSnap.data() as BankReconciliation;
            pExistingLines = data.lines || [];
            pInitialBal = data.bankInitialBalance !== undefined ? data.bankInitialBalance : 0;
            foundExisting = true;
          }
        } catch (e) {
          console.warn('Error fetching direct reconciliation doc:', e);
        }
      }

      if (!foundExisting) {
        const rec = savedReconciliations.find(
          r => isMatchingBankReconciliation(r, selectedBankAccount, selectedBankAccountId) && r.period === p
        );
        if (rec) {
          pExistingLines = rec.lines || [];
          pInitialBal = rec.bankInitialBalance !== undefined ? rec.bankInitialBalance : 0;
          foundExisting = true;
        }
      }

      if (!foundExisting || pExistingLines.length === 0) {
        const prevP = getPreviousPeriod(p);
        const prevRec = savedReconciliations.find(
          r => isMatchingBankReconciliation(r, selectedBankAccount, selectedBankAccountId) && r.period === prevP
        );
        pInitialBal = prevRec?.bankFinalBalance !== undefined ? prevRec.bankFinalBalance : (progressiveBalance || importInitialBalance);
      }

      // Merge new lines with existing lines and skip duplicates
      const { mergedLines, addedCount, duplicateCount } = mergeStatementLines(pExistingLines, pNewLines);
      totalAddedCount += addedCount;
      totalDuplicatesCount += duplicateCount;

      const effectiveInitial = pExistingLines.length > 0 ? pInitialBal : (progressiveBalance || importInitialBalance);
      const { updatedLines, finalBalance } = recalculateRunningBalances(mergedLines, effectiveInitial);
      progressiveBalance = finalBalance;

      // Auto-save this period to Firestore
      await persistReconciliation(p, updatedLines, effectiveInitial, finalBalance);
      summaryDetail += `\n• Período ${p}: ${mergedLines.length} movimientos totales (+${addedCount} añadidos, ${duplicateCount} omitidos) → Saldo Final: $${finalBalance.toLocaleString('es-CL')}`;

      // If this period matches the selected period, update active view state
      if (p === selectedPeriod) {
        setStatementLines(updatedLines);
        setBankInitialBalanceInput(effectiveInitial);
        setBankFinalBalanceInput(finalBalance);
      }
    }

    // If imported period was single and different from selectedPeriod, switch to that period
    if (sortedPeriods.length === 1 && sortedPeriods[0] !== selectedPeriod) {
      setSelectedPeriod(sortedPeriods[0]);
    }

    setShowImportModal(false);
    setPastedCSV('');
    await fetchReconciliations(sortedPeriods[0] || selectedPeriod);

    alert(
      `Cartola importada, fusionada y grabada con éxito:\n• ${totalAddedCount} movimientos incorporados.\n` +
      (totalDuplicatesCount > 0 ? `• ${totalDuplicatesCount} duplicados omitidos.\n` : '') +
      `• Movimientos ordenados cronológicamente.${summaryDetail}\n• Saldo Final: $${progressiveBalance.toLocaleString('es-CL')}.`
    );
    if (config.autoAprobar && totalAddedCount > 0) setAutoAprobarPendiente(true);
  };

  // 3. Auto-Match Algorithm (Current Period + Cross-Period Regularizations) with Duplicate Voucher Prevention + Immediate Auto-Save
  const handleAutoMatch = async () => {
    const matchedVoucherIds = new Set<string>();

    allBankVouchers.forEach(bv => {
      if (bv.isMatchedInOther) {
        matchedVoucherIds.add(bv.voucher.id);
      }
    });

    statementLines.forEach(l => {
      if (l.matchedStatus === 'Conciliado' && l.matchedVoucherId) {
        matchedVoucherIds.add(l.matchedVoucherId);
      }
    });

    let matchedInPeriodCount = 0;
    let matchedCrossPeriodCount = 0;
    const duplicateSkippedReasons: {
      lineDescription: string;
      amount: number;
      type: 'Cargo' | 'Abono';
      duplicateCount: number;
      voucherNumbers: number[];
      scope: string;
    }[] = [];

    // Stage 1: Exact matches within CURRENT period
    const stage1Lines = statementLines.map(line => {
      if (line.matchedStatus === 'Conciliado') return line;

      const isCharge = line.charge > 0;
      const targetAmount = isCharge ? line.charge : line.deposit;

      // Find all matching candidate vouchers in CURRENT period
      const candidateVouchers = allBankVouchers.filter(bv => {
        if (matchedVoucherIds.has(bv.voucher.id)) return false;
        if (bv.period !== selectedPeriod) return false;
        if (isCharge && bv.credit === targetAmount) return true;
        if (!isCharge && bv.debit === targetAmount) return true;
        return false;
      });

      // RULE: If there are 2 or more identical matching vouchers in accounting, DO NOT AUTO-MATCH
      if (candidateVouchers.length >= 2) {
        duplicateSkippedReasons.push({
          lineDescription: line.description,
          amount: targetAmount,
          type: isCharge ? 'Cargo' : 'Abono',
          duplicateCount: candidateVouchers.length,
          voucherNumbers: candidateVouchers.map(c => c.voucher.voucherNumber || 0),
          scope: `Mes Actual (${selectedPeriod})`
        });
        return line; // Leave as Pendiente for manual verification
      }

      if (candidateVouchers.length === 1) {
        // Also verify if there are multiple pending bank lines with this exact same amount in this period
        const matchingPendingLines = statementLines.filter(l => {
          if (l.matchedStatus === 'Conciliado') return false;
          if (isCharge && l.charge === targetAmount) return true;
          if (!isCharge && l.deposit === targetAmount) return true;
          return false;
        });

        if (matchingPendingLines.length === 1) {
          const match = candidateVouchers[0];
          matchedVoucherIds.add(match.voucher.id);
          matchedInPeriodCount++;
          return {
            ...line,
            matchedVoucherId: match.voucher.id,
            matchedVoucherNumber: match.voucher.voucherNumber,
            matchedVoucherPeriod: match.period,
            matchedStatus: 'Conciliado' as const
          };
        }
      }

      return line;
    });

    // Stage 2: Exact cross-period matches for remaining pending lines
    const finalLines = stage1Lines.map(line => {
      if (line.matchedStatus === 'Conciliado') return line;

      const isCharge = line.charge > 0;
      const targetAmount = isCharge ? line.charge : line.deposit;

      // Find all matching candidate vouchers across ANY period
      const candidateVouchers = allBankVouchers.filter(bv => {
        if (matchedVoucherIds.has(bv.voucher.id)) return false;
        if (isCharge && bv.credit === targetAmount) return true;
        if (!isCharge && bv.debit === targetAmount) return true;
        return false;
      });

      // RULE: If 2 or more candidate vouchers exist in accounting, DO NOT AUTO-MATCH
      if (candidateVouchers.length >= 2) {
        const alreadyLogged = duplicateSkippedReasons.some(
          r => r.amount === targetAmount && r.type === (isCharge ? 'Cargo' : 'Abono') && r.lineDescription === line.description
        );
        if (!alreadyLogged) {
          duplicateSkippedReasons.push({
            lineDescription: line.description,
            amount: targetAmount,
            type: isCharge ? 'Cargo' : 'Abono',
            duplicateCount: candidateVouchers.length,
            voucherNumbers: candidateVouchers.map(c => c.voucher.voucherNumber || 0),
            scope: 'Multimes (Histórico)'
          });
        }
        return line; // Leave as Pendiente
      }

      if (candidateVouchers.length === 1) {
        const matchingPendingLines = stage1Lines.filter(l => {
          if (l.matchedStatus === 'Conciliado') return false;
          if (isCharge && l.charge === targetAmount) return true;
          if (!isCharge && l.deposit === targetAmount) return true;
          return false;
        });

        if (matchingPendingLines.length === 1) {
          const match = candidateVouchers[0];
          matchedVoucherIds.add(match.voucher.id);
          matchedCrossPeriodCount++;
          return {
            ...line,
            matchedVoucherId: match.voucher.id,
            matchedVoucherNumber: match.voucher.voucherNumber,
            matchedVoucherPeriod: match.period,
            matchedStatus: 'Conciliado' as const
          };
        }
      }

      return line;
    });

    setStatementLines(finalLines);
    await persistReconciliation(selectedPeriod, finalLines, bankInitialBalanceInput, bankFinalBalanceInput);

    if (duplicateSkippedReasons.length > 0) {
      const detailMsg = `• ${matchedInPeriodCount} partidas conciliadas (${selectedPeriod})\n• ${matchedCrossPeriodCount} cruzadas con otros períodos.\n ${duplicateSkippedReasons.length} omitidas por comprobantes duplicados con igual monto.`;
      notify.warning(detailMsg, 'Match Automático con Observaciones', 6000);
    } else {
      notify.success(
        `• ${matchedInPeriodCount} partidas conciliadas (${selectedPeriod})\n• ${matchedCrossPeriodCount} regularizadas cruzando otros períodos.`,
        'Match Automático Completado'
      );
    }
  };

  // 4. Toggle manual match / unmatch + Immediate Auto-Save
  const handleToggleManualMatch = async (lineId: string) => {
    const inCurrent = statementLines.some(l => l.id === lineId);
    if (inCurrent) {
      const updated = statementLines.map(l => {
        if (l.id === lineId) {
          return {
            ...l,
            matchedStatus: 'Pendiente' as const,
            matchedVoucherId: undefined,
            matchedVoucherNumber: undefined,
            matchedVoucherPeriod: undefined
          };
        }
        return l;
      });
      setStatementLines(updated);
      await persistReconciliation(selectedPeriod, updated, bankInitialBalanceInput, bankFinalBalanceInput);
      return;
    }

    // Check prior periods in savedReconciliations
    for (const rec of savedReconciliations) {
      if (rec.bankAccountId === selectedBankAccountId && rec.lines) {
        const lineIdx = rec.lines.findIndex(l => l.id === lineId);
        if (lineIdx >= 0) {
          const updatedLines = rec.lines.map(l => {
            if (l.id === lineId) {
              return {
                ...l,
                matchedStatus: 'Pendiente' as const,
                matchedVoucherId: undefined,
                matchedVoucherNumber: undefined,
                matchedVoucherPeriod: undefined
              };
            }
            return l;
          });
          await persistReconciliation(rec.period, updatedLines, rec.bankInitialBalance, rec.bankFinalBalance);
          await persistReconciliation(selectedPeriod, statementLines, bankInitialBalanceInput, bankFinalBalanceInput);
          break;
        }
      }
    }
  };

  // 5. Perform manual cross-period match + Immediate Auto-Save
  const handleManualMatch = async (
    voucherId: string,
    voucherNumber: number | string,
    voucherPeriod: string,
    additionalVoucherIds?: string[]
  ) => {
    if (!manualMatchLine) return;

    const targetLineId = manualMatchLine.id;
    const inCurrent = statementLines.some(l => l.id === targetLineId);
    const vIds = additionalVoucherIds && additionalVoucherIds.length > 0 ? additionalVoucherIds : [voucherId];

    if (inCurrent) {
      const updated = statementLines.map(l => {
        if (l.id === targetLineId) {
          return {
            ...l,
            matchedStatus: 'Conciliado' as const,
            matchedVoucherId: vIds.join(','),
            matchedVoucherNumber: voucherNumber as any,
            matchedVoucherPeriod: voucherPeriod,
            matchedVoucherIds: vIds
          };
        }
        return l;
      });
      setStatementLines(updated);
      setManualMatchLine(null);
      await persistReconciliation(selectedPeriod, updated, bankInitialBalanceInput, bankFinalBalanceInput);
      return;
    }

    // Prior period line
    for (const rec of savedReconciliations) {
      if (rec.bankAccountId === selectedBankAccountId && rec.lines) {
        const lineIdx = rec.lines.findIndex(l => l.id === targetLineId);
        if (lineIdx >= 0) {
          const updatedLines = rec.lines.map(l => {
            if (l.id === targetLineId) {
              return {
                ...l,
                matchedStatus: 'Conciliado' as const,
                matchedVoucherId: vIds.join(','),
                matchedVoucherNumber: voucherNumber as any,
                matchedVoucherPeriod: voucherPeriod,
                matchedVoucherIds: vIds
              };
            }
            return l;
          });
          setManualMatchLine(null);
          await persistReconciliation(rec.period, updatedLines, rec.bankInitialBalance, rec.bankFinalBalance);
          await persistReconciliation(selectedPeriod, statementLines, bankInitialBalanceInput, bankFinalBalanceInput);
          break;
        }
      }
    }
  };

  // Helper: Desconciliar todos los movimientos del período activo
  const handleUnmatchAll = async () => {
    if (statementLines.length === 0) {
      notify.info(`La cartola del período ${selectedPeriod} no tiene movimientos.`, 'Sin Movimientos');
      return;
    }
    const conciliated = statementLines.filter(l => l.matchedStatus === 'Conciliado');
    if (conciliated.length === 0) {
      notify.info('No hay movimientos en estado "Conciliado" en este período para desconciliar.', 'Sin Movimientos Conciliados');
      return;
    }
    if (!window.confirm(`¿Estás seguro de desconciliar los ${conciliated.length} movimientos de ${selectedPeriod}?\n\nLos comprobantes contables quedarán liberados como pendientes.`)) {
      return;
    }
    const updated = statementLines.map(l => ({
      ...l,
      matchedStatus: 'Pendiente' as const,
      matchedVoucherId: undefined,
      matchedVoucherNumber: undefined,
      matchedVoucherPeriod: undefined
    }));
    setStatementLines(updated);
    await persistReconciliation(selectedPeriod, updated, bankInitialBalanceInput, bankFinalBalanceInput);
    notify.success(`Se desconciliaron ${conciliated.length} movimientos del período ${selectedPeriod}.`, 'Desconciliación Masiva');
  };

  // Aprendizaje: guarda una regla solo cuando hace falta (el contador eligió/cambió la cuenta
  // o completó auxiliar/centro de costos y todavía no existe una regla para ese movimiento).
  const maybeLearnRule = async (
    line: BankStatementLine,
    voucherLines: VoucherLine[] | undefined,
    counterAccId: string
  ) => {
    try {
      if (!selectedBankAccount) return;
      const nonBank = (voucherLines || []).filter(l => l.accountId && l.accountId !== selectedBankAccount.id);
      // Solo se aprenden contabilizaciones de una contrapartida (los repartos Previred/F29 quedan para después)
      if (voucherLines && voucherLines.length > 0 && new Set(nonBank.map(l => l.accountId)).size !== 1) return;
      const finalAccId = counterAccId || nonBank[0]?.accountId;
      const acc = accounts.find(a => a.id === finalAccId);
      if (!acc) return;
      const key = glossKey(line.description);
      if (!key) return;
      const src = nonBank[0];
      const aux = src?.auxiliaryRut || '';
      const cc = src?.costCenter || '';
      const proposalOk = !!quickProposal && quickProposal.accountId === acc.id;
      const hadRule = quickProposal?.source === 'REGLA';
      const addedExtras = !!aux || !!cc;
      // Si la propuesta fue aceptada tal cual y no hay datos extra, no hay nada nuevo que aprender
      if (proposalOk && !addedExtras) return;
      if (hadRule && proposalOk) return;
      // Evita duplicar una regla que ya existe para esta clave y cuenta
      const existing = (juniorRulesCacheRef.current || []).find(
        (r: any) => r.pattern === key && (r.accountId === acc.id || r.accountCode === acc.code)
      );
      if (existing) return;

      const isCharge = (line.charge || 0) > 0;
      const detalle = `${acc.code} ${acc.name}` + (aux ? `\nAuxiliar: ${src?.auxiliaryName || ''} (${aux})` : '') + (cc ? `\nCentro de costos: ${cc}` : '');
      const ok = window.confirm(
        `¿Recordar esta clasificación para movimientos parecidos?\n\nCuando la glosa contenga "${key}" (${isCharge ? 'cargo' : 'abono'}):\n${detalle}`
      );
      if (!ok) return;

      const now = new Date().toISOString();
      const rule: any = {
        studyId,
        companyId: company.id,
        title: `Aprendida: ${key}`,
        pattern: key,
        matchType: 'CONTAINS',
        movementType: isCharge ? 'CARGO' : 'ABONO',
        accountId: acc.id,
        accountCode: acc.code,
        accountName: acc.name,
        auxiliaryRut: aux || undefined,
        auxiliaryName: src?.auxiliaryName || undefined,
        costCenter: cc || undefined,
        expenseItem: src?.expenseItem || undefined,
        project: src?.project || undefined,
        product: src?.product || undefined,
        isActive: true,
        createdAt: now,
        timesUsed: 0
      };
      const ref = await addDoc(collection(companyRef, 'juniorGlossRules'), sanitizeForFirestore(rule));
      juniorRulesCacheRef.current = [...(juniorRulesCacheRef.current || []), { ...rule, id: ref.id }];
      notify.success(`Regla guardada: "${key}" → ${acc.code} ${acc.name}.`, 'Aprendizaje');
    } catch (e) {
      console.warn('No se pudo guardar la regla aprendida:', e);
    }
  };

  // Cuenta de ajuste por redondeo: usa la existente o, previa confirmación única, crea una hermana de las cuentas de gasto bancario
  const roundingAccountRef = useRef<ChartOfAccount | null>(null);
  const ensureRoundingAccount = async (): Promise<ChartOfAccount | null> => {
    if (roundingAccountRef.current) return roundingAccountRef.current;
    const existente = buscarCuentaRedondeo(accounts);
    if (existente) { roundingAccountRef.current = existente; return existente; }
    const prop = proponerCuentaRedondeo(accounts);
    if (!prop) {
      notify.warning('No pude proponer un código para la cuenta "Ajuste por redondeo". Créala en el plan de cuentas (tipo Gasto).', 'Falta cuenta');
      return null;
    }
    const ok = window.confirm(
      `No existe una cuenta de ajuste por redondeo.\n\n¿Crear "Ajuste por redondeo" con el código ${prop.code} (tipo Gasto)?\n\nSe usará para diferencias de hasta $2 entre el banco y las facturas.`
    );
    if (!ok) return null;
    try {
      const b: any = prop.base || {};
      const nueva: any = {
        code: prop.code,
        name: 'Ajuste por Redondeo',
        type: 'Gasto',
        isImputable: true,
        moneda: b.moneda || 'CLP',
        requiereAuxiliarRUT: false,
        requiereConciliacionBancaria: false,
        requiereDocumento: false,
        requiereVencimiento: false,
        requiereCentroCosto: false,
        estado: 'Activo',
        creationMode: 'AUTOMATICO',
        createdAt: new Date().toISOString(),
        ...(b.parentCode ? { parentCode: b.parentCode } : {}),
        ...(b.blce8Columnas ? { blce8Columnas: b.blce8Columnas } : {}),
        ...(b.codigoIFRS ? { codigoIFRS: b.codigoIFRS } : {}),
        ...(b.rubroResultado ? { rubroResultado: b.rubroResultado } : {})
      };
      const ref = await addDoc(collection(companyRef, 'accounts'), sanitizeForFirestore(nueva));
      const creada = { id: ref.id, ...nueva } as ChartOfAccount;
      roundingAccountRef.current = creada;
      notify.success(`Cuenta creada: ${creada.code} ${creada.name}.`, 'Plan de cuentas');
      return creada;
    } catch (e: any) {
      notify.error('No se pudo crear la cuenta de ajuste: ' + (e?.message || ''));
      return null;
    }
  };

  // Abre el asiento rápido de un movimiento con su propuesta (usado por "+ Asiento" y por la bandeja)
  // --- Opciones de la empresa y cierre de cartola ---
  const recDelPeriodo = (period: string) =>
    savedReconciliations.find(r => isMatchingBankReconciliation(r, selectedBankAccount, selectedBankAccountId) && r.period === period);
  const periodosCerrados = useMemo(
    () => new Set(
      savedReconciliations
        .filter(r => r.cerrada && isMatchingBankReconciliation(r, selectedBankAccount, selectedBankAccountId))
        .map(r => r.period)
    ),
    [savedReconciliations, selectedBankAccount, selectedBankAccountId]
  );
  const cartolaCerrada = periodosCerrados.has(selectedPeriod);

  const guardarConfig = async (c: ConciliacionConfig) => {
    try {
      await updateDoc(companyRef, { bankReconConfig: { tolerancia: c.tolerancia, autoAprobar: c.autoAprobar } });
      setConfig(c);
      logAuditEvent({
        userId: auth.currentUser?.uid || 'anonymous',
        userEmail: auth.currentUser?.email || 'sistema',
        action: 'MODIFICAR',
        module: 'CONCILIACION',
        studyId,
        companyId: company.id,
        companyName: company.name,
        details: `Opciones de conciliación: redondeo hasta $${c.tolerancia}; aprobación automática de movimientos seguros ${c.autoAprobar ? 'activada' : 'desactivada'}.`,
        metadata: { action: 'CONFIG_CONCILIACION', ...c }
      });
      notify.success('Opciones de conciliación guardadas.');
    } catch (e: any) {
      notify.error('No se pudieron guardar las opciones: ' + (e?.message || ''));
      throw e;
    }
  };

  const registrarCierre = async (accion: 'CERRAR' | 'REABRIR', motivo?: string) => {
    const rec = recDelPeriodo(selectedPeriod);
    if (!rec || !selectedBankAccount) return;
    const ahora = new Date().toISOString();
    const usuario = auth.currentUser?.email || 'sistema';
    const historial = [...(rec.historialCierre || []), { accion, fecha: ahora, usuario, ...(motivo ? { motivo } : {}) }];
    const cambios = accion === 'CERRAR'
      ? { cerrada: true, cerradaEn: ahora, cerradaPor: usuario, historialCierre: historial }
      : { cerrada: false, cerradaEn: '', cerradaPor: '', historialCierre: historial };
    await updateDoc(doc(companyRef, 'bankReconciliations', rec.id), cambios);
    setSavedReconciliations(prev => prev.map(r => r.id === rec.id ? { ...r, ...cambios } : r));
    logAuditEvent({
      userId: auth.currentUser?.uid || 'anonymous',
      userEmail: usuario,
      action: 'MODIFICAR',
      module: 'CONCILIACION',
      studyId,
      companyId: company.id,
      companyName: company.name,
      details: `${accion === 'CERRAR' ? 'Cierre' : 'Reapertura'} de la cartola ${selectedBankAccount.name} (${selectedPeriod})${motivo ? ` - Motivo: ${motivo}` : ''}.`,
      metadata: { action: accion === 'CERRAR' ? 'CERRAR_CARTOLA' : 'REABRIR_CARTOLA', period: selectedPeriod, motivo: motivo || '' }
    });
  };

  const handleCerrarCartola = async () => {
    const rec = recDelPeriodo(selectedPeriod);
    if (!rec || (rec.lines || []).length === 0) {
      notify.warning('No hay una cartola guardada para este período.', 'Nada que cerrar');
      return;
    }
    if (rec.status !== 'Cuadrado') {
      notify.warning('Para cerrar la cartola debe estar cuadrada (descuadre $0). Revisa los movimientos pendientes.', 'Cartola descuadrada');
      return;
    }
    const pendientes = (rec.lines || []).filter(l => l.matchedStatus === 'Pendiente').length;
    const ok = window.confirm(
      `¿Cerrar la cartola de ${selectedPeriod}?\n\n` +
      (pendientes > 0 ? `Quedan ${pendientes} movimientos pendientes que no podrás tocar mientras esté cerrada.\n\n` : '') +
      'Mientras esté cerrada no se podrá importar, conciliar ni eliminar movimientos de este mes. Podrás reabrirla indicando un motivo.'
    );
    if (!ok) return;
    try {
      await registrarCierre('CERRAR');
      notify.success(`Cartola de ${selectedPeriod} cerrada.`);
    } catch (e: any) {
      notify.error('No se pudo cerrar la cartola: ' + (e?.message || ''));
    }
  };

  const handleReabrirCartola = async () => {
    const motivo = (window.prompt(`Reabrir la cartola de ${selectedPeriod}.\n\nEscribe el motivo (queda registrado):`) || '').trim();
    if (!motivo) {
      notify.info('La cartola sigue cerrada: falta indicar el motivo.');
      return;
    }
    try {
      await registrarCierre('REABRIR', motivo);
      notify.success(`Cartola de ${selectedPeriod} reabierta.`);
    } catch (e: any) {
      notify.error('No se pudo reabrir la cartola: ' + (e?.message || ''));
    }
  };

  const abrirAsiento = async (l: BankStatementLine) => {
    if (periodosCerrados.has((l.date || '').slice(0, 7))) {
      notify.warning(`La cartola de ${(l.date || '').slice(0, 7)} está cerrada. Ábrela de nuevo para contabilizar este movimiento.`, 'Cartola cerrada');
      return;
    }
    const shift = getNextOpenPeriodAndDate(l.date, fiscalYears);
    setQuickVoucherLine(l);
    setQuickGloss(l.description);
    setQuickVoucherPeriod(shift.period);
    // Limpia la cuenta anterior para no arrastrar una propuesta equivocada
    setQuickExpenseAccountId('');
    setQuickProposal(null);
    try {
      if (!juniorRulesCacheRef.current) {
        juniorRulesCacheRef.current = await loadJuniorGlossRules(studyId, company.id);
      }
      const proposal: MovementProposal | null = classifyMovement(l, {
        accounts,
        vouchers,
        rules: juniorRulesCacheRef.current || [],
        bankAccountId: selectedBankAccount?.id || '',
        auxiliaries
      });
      setQuickProposal(proposal);
      if (proposal && proposal.accountId) {
        setQuickExpenseAccountId(proposal.accountId);
      }
    } catch (e) {
      console.warn('No se pudo calcular la propuesta de cuenta:', e);
    }
  };

  // Bandeja: clasifica todos los pendientes y permite aprobar en lote los que son seguros
  const [showBandeja, setShowBandeja] = useState<boolean>(false);
  const abrirBandeja = async () => {
    try {
      if (!juniorRulesCacheRef.current) {
        juniorRulesCacheRef.current = await loadJuniorGlossRules(studyId, company.id);
      }
    } catch (e) {
      console.warn('No se pudieron cargar las reglas aprendidas:', e);
    }
    setShowBandeja(true);
  };
  const clasificarParaBandeja = useCallback(
    (l: BankStatementLine): MovementProposal | null =>
      classifyMovement(l, {
        accounts,
        vouchers,
        rules: juniorRulesCacheRef.current || [],
        bankAccountId: selectedBankAccount?.id || '',
        auxiliaries
      }),
    [accounts, vouchers, selectedBankAccount, showBandeja, auxiliaries]
  );
  // Misma fuente que la tabla de la cartola: todos los meses, solo los pendientes
  // Calce con facturas pendientes para la bandeja (los documentos abiertos se calculan una vez por cuenta)
  const openItemsCache = useMemo(() => new Map<string, OpenAccountItem[]>(), [vouchers, rcvDocuments]);
  const calzarParaBandeja = useCallback(
    (l: BankStatementLine, proposal: MovementProposal, usados: Set<string>): CalceResult | null => {
      const acc = accounts.find(a => a.id === proposal.accountId);
      if (!acc || !acc.requiereDocumento) return null;
      let items = openItemsCache.get(acc.id);
      if (!items) {
        items = computeOpenItems(acc, getAccountKind(acc, (l.charge || 0) > 0), rcvDocuments, vouchers);
        openItemsCache.set(acc.id, items);
      }
      const disponibles = items.filter(i => !usados.has(i.id));
      const monto = (l.charge || 0) > 0 ? l.charge : l.deposit;
      return calzarFacturas(disponibles, l.description || '', monto, config.tolerancia);
    },
    [accounts, vouchers, rcvDocuments, openItemsCache, config.tolerancia]
  );
  const pendientesBandeja = useMemo(() => {
    const fuente: BankStatementLine[] = unifiedHistoricalCartola.length > 0 ? unifiedHistoricalCartola : statementLines;
    return fuente.filter(l => l.matchedStatus === 'Pendiente' && !periodosCerrados.has((l.date || '').slice(0, 7)));
  }, [unifiedHistoricalCartola, statementLines, periodosCerrados]);

  const handleBatchApprove = async (items: { line: BankStatementLine; proposal: MovementProposal; calce?: CalceResult | null }[], opts?: { automatico?: boolean; onProgreso?: (hecho: number, total: number, etiqueta: string) => void }) => {
    if (!selectedBankAccount) {
      notify.error('Seleccione una cuenta bancaria.');
      return;
    }
    // 1) Período de cada movimiento (si está cerrado se traslada al siguiente abierto)
    const plan = items
      .map(it => {
        const eff = getNextOpenPeriodAndDate(it.line.date, fiscalYears);
        const closed = checkIsPeriodClosed(eff.period, fiscalYears);
        return { ...it, period: eff.period, date: eff.date, closed: closed.isClosed };
      });
    let validos = plan.filter(p => !p.closed);
    let omitidos = plan.length - validos.length;
    // Diferencias de redondeo: se necesita la cuenta de ajuste; si no se obtiene, esos movimientos quedan pendientes
    let cuentaAjuste: ChartOfAccount | null = null;
    if (validos.some(p => p.calce && p.calce.ajuste !== 0)) {
      cuentaAjuste = await ensureRoundingAccount();
      if (!cuentaAjuste) {
        const sinAjuste = validos.filter(p => p.calce && p.calce.ajuste !== 0).length;
        validos = validos.filter(p => !(p.calce && p.calce.ajuste !== 0));
        omitidos += sinAjuste;
      }
    }
    if (validos.length === 0) {
      notify.warning('Todos los movimientos caen en períodos cerrados.', 'Nada que contabilizar');
      return;
    }
    try {
      // 2) Números correlativos de una sola vez (atómico)
      const maxExistente = vouchers.length > 0 ? Math.max(...vouchers.map(v => v.voucherNumber || 0)) : 0;
      const { startNumber } = await reserveVoucherNumberBatch(studyId, company.id, 0, validos.length, maxExistente);

      const resultado = new Map<string, { voucherId: string; number: number; period: string }>();
      let n = startNumber;
      let errores = 0;
      let hechos = 0;
      for (const p of validos) {
        const num = n++;
        opts?.onProgreso?.(hechos++, validos.length, `N° ${num} · ${String(p.line.description || '').slice(0, 40)}`);
        try {
          const isCharge = (p.line.charge || 0) > 0;
          const amount = isCharge ? p.line.charge : p.line.deposit;
          const acc = accounts.find(a => a.id === p.proposal.accountId);
          if (!acc) { errores++; continue; }
          const glosa = p.line.description.toUpperCase();
          const ref = (p.line.documentNumber || 'BANCO').toUpperCase();
          const bankLine: VoucherLine = {
            id: 'line_bank',
            accountId: selectedBankAccount.id,
            accountCode: selectedBankAccount.code,
            accountName: selectedBankAccount.name,
            debit: isCharge ? 0 : amount,
            credit: isCharge ? amount : 0,
            documentRef: ref,
            bankDocRef: ref,
            gloss: glosa
          };
          const comunes = {
            costCenter: p.proposal.costCenter ? p.proposal.costCenter.toUpperCase() : undefined,
            expenseItem: p.proposal.expenseItem ? p.proposal.expenseItem.toUpperCase() : undefined,
            project: p.proposal.project || undefined,
            product: p.proposal.product || undefined
          };
          let counterLines: VoucherLine[];
          let vGloss = glosa;
          const calce = p.calce && p.calce.items.length > 0 ? p.calce : null;
          if (calce) {
            // Pago de facturas: una línea por documento, con RUT, folio y vencimiento del documento
            counterLines = calce.items
              .map((it, idx): VoucherLine => {
                const amtFirmado = calce.amounts[it.id] || 0;
                const esNota = amtFirmado < 0 || !!it.esNotaCredito;
                const amt = Math.abs(amtFirmado);
                // La nota de crédito va al lado contrario de las facturas
                const ladoDebe = esNota ? !isCharge : isCharge;
                let docType = it.docType || '33';
                if (docType === 'Factura' || docType === 'FAC') docType = '33';
                else if (docType === 'Factura Exenta') docType = '34';
                else if (docType === 'Nota de Crédito' || docType === 'NC') docType = '61';
                if (esNota) docType = '61';
                return {
                  id: `line_counter_${idx + 1}`,
                  accountId: acc.id,
                  accountCode: acc.code,
                  accountName: acc.name,
                  debit: ladoDebe ? amt : 0,
                  credit: ladoDebe ? 0 : amt,
                  auxiliaryRut: it.auxiliaryRut ? it.auxiliaryRut.toUpperCase() : undefined,
                  auxiliaryName: it.auxiliaryName ? it.auxiliaryName.toUpperCase() : undefined,
                  documentType: docType,
                  documentRef: formatFriendlyDocumentRef(it.docType, it.docNumber).toUpperCase(),
                  dueDate: it.dueDate || it.issueDate || undefined,
                  costCenter: it.costCenter ? it.costCenter.toUpperCase() : comunes.costCenter,
                  expenseItem: it.expenseItem ? it.expenseItem.toUpperCase() : comunes.expenseItem,
                  project: it.project || comunes.project,
                  product: it.product || comunes.product,
                  gloss: (esNota ? `APLICA NOTA DE CRÉDITO N° ${it.docNumber} - ${glosa}` : `PAGO FACTURA N° ${it.docNumber} - ${glosa}`).toUpperCase()
                };
              })
              .filter(l => (l.debit || 0) > 0 || (l.credit || 0) > 0);
            const primeraFactura = calce.items.find(i => !i.esNotaCredito && (calce.amounts[i.id] || 0) > 0) || calce.items[0];
            vGloss = `PAGO FACTURA N° ${primeraFactura.docNumber} - ${glosa}`.toUpperCase();
          } else if (p.proposal.rutItems && p.proposal.rutItems.length > 0 && p.proposal.source === 'RUT') {
            // Saldo por folio de la persona (remuneraciones, anticipos, préstamos): mismo folio que el original para cerrarlo
            counterLines = p.proposal.rutItems.map((it, idx): VoucherLine => {
              const sumaItems = p.proposal.rutItems!.reduce((s, x) => s + x.amount, 0);
              // el monto del banco manda: si hay diferencia de redondeo, se ajusta el último documento
              const amt = idx === p.proposal.rutItems!.length - 1 ? it.amount + (amount - sumaItems) : it.amount;
              return {
                id: `line_counter_${idx + 1}`,
                accountId: acc.id,
                accountCode: acc.code,
                accountName: acc.name,
                debit: isCharge ? amt : 0,
                credit: isCharge ? 0 : amt,
                auxiliaryRut: p.proposal.auxiliaryRut ? p.proposal.auxiliaryRut.toUpperCase() : undefined,
                auxiliaryName: p.proposal.auxiliaryName ? p.proposal.auxiliaryName.toUpperCase() : undefined,
                documentRef: (it.docRef || ref).toUpperCase(),
                ...comunes,
                gloss: glosa
              };
            }).filter(l => (l.debit || 0) > 0 || (l.credit || 0) > 0);
          } else {
            counterLines = [{
              id: 'line_counter_1',
              accountId: acc.id,
              accountCode: acc.code,
              accountName: acc.name,
              debit: isCharge ? amount : 0,
              credit: isCharge ? 0 : amount,
              auxiliaryRut: acc.requiereAuxiliarRUT && p.proposal.auxiliaryRut ? p.proposal.auxiliaryRut.toUpperCase() : undefined,
              auxiliaryName: acc.requiereAuxiliarRUT && p.proposal.auxiliaryName ? p.proposal.auxiliaryName.toUpperCase() : undefined,
              documentRef: ref,
              ...comunes,
              gloss: glosa
            }];
          }
          if (calce && calce.ajuste !== 0 && cuentaAjuste) {
            const aDebe = isCharge ? calce.ajuste > 0 : calce.ajuste < 0;
            counterLines.push({
              id: 'line_rounding',
              accountId: cuentaAjuste.id,
              accountCode: cuentaAjuste.code,
              accountName: cuentaAjuste.name,
              debit: aDebe ? Math.abs(calce.ajuste) : 0,
              credit: aDebe ? 0 : Math.abs(calce.ajuste),
              documentRef: ref,
              gloss: `AJUSTE POR REDONDEO - ${glosa}`
            });
          }
          const cleaned = sanitizeVoucherLines([bankLine, ...counterLines], accounts);
          const totalDebit = cleaned.reduce((s, l) => s + (Number(l.debit) || 0), 0);
          const totalCredit = cleaned.reduce((s, l) => s + (Number(l.credit) || 0), 0);
          if (Math.round(totalDebit) !== Math.round(totalCredit)) { errores++; continue; }
          // Finanzas valida y graba con el número reservado del contador único
          const docRef = await registrarAsiento({ studyId, companyId: company.id }, { comprobante: sanitizeForFirestore({
            voucherNumber: num,
            date: p.date,
            period: p.period,
            type: isCharge ? 'Egreso' : 'Ingreso',
            gloss: vGloss,
            lines: cleaned,
            totalDebit,
            totalCredit,
            status: 'Valido',
            createdAt: new Date().toISOString()
          }) as any });
          resultado.set(p.line.id, { voucherId: docRef.id, number: num, period: p.period });
          // Marcar como pagadas las facturas del RCV que se cancelaron
          if (calce) {
            for (const it of calce.items) {
              const rcv = rcvDocuments.find(d =>
                d.id === it.id ||
                `rcv_${d.id || d.folio}_${(d.rutEmisor || d.rutReceptor || '').replace(/[^0-9kK]/g, '').toUpperCase()}` === it.id ||
                `unified_${(d.rutEmisor || d.rutReceptor || '').replace(/[^0-9kK]/g, '').toUpperCase()}__${String(d.folio || '').replace(/\D/g, '')}` === it.id
              );
              if (rcv) {
                try {
                  await updateDoc(doc(companyRef, 'rcvDocuments', rcv.id), {
                    estadoPago: 'Pagada', estadoCobranza: 'Pagada', saldoPendiente: 0,
                    voucherId: docRef.id, updatedAt: new Date().toISOString()
                  });
                } catch (rcvErr) {
                  console.warn('No se pudo actualizar estado de pago en RCV:', rcvErr);
                }
              }
            }
          }
        } catch (e) {
          console.error('Error en comprobante de lote:', e);
          errores++;
        }
      }

      // 3) Marcar conciliados y guardar una sola vez
      if (resultado.size > 0) {
        const marcar = (l: BankStatementLine): BankStatementLine => {
          const r = resultado.get(l.id);
          return r
            ? { ...l, matchedStatus: 'Conciliado' as const, matchedVoucherId: r.voucherId, matchedVoucherNumber: r.number, matchedVoucherPeriod: r.period }
            : l;
        };
        // Mes abierto en pantalla
        if (statementLines.some(l => resultado.has(l.id))) {
          const updated = statementLines.map(marcar);
          setStatementLines(updated);
          await persistReconciliation(selectedPeriod, updated, bankInitialBalanceInput, bankFinalBalanceInput);
        }
        // Otros meses ya guardados: se actualiza cada conciliación que contenga movimientos aprobados
        for (const rec of savedReconciliations) {
          if (rec.period === selectedPeriod) continue;
          if (!isMatchingBankReconciliation(rec, selectedBankAccount, selectedBankAccountId) || !rec.lines) continue;
          if (!rec.lines.some(l => resultado.has(l.id))) continue;
          await persistReconciliation(rec.period, rec.lines.map(marcar), rec.bankInitialBalance || 0, rec.bankFinalBalance || 0);
        }
        if (onVouchersUpdated) onVouchersUpdated();
      }
      const partes = [`${resultado.size} contabilizados y conciliados`];
      if (omitidos > 0) partes.push(`${omitidos} omitidos por período cerrado`);
      if (errores > 0) partes.push(`${errores} con error (quedan pendientes)`);
      notify.success(partes.join('; ') + '.', opts?.automatico ? 'Aprobación automática' : 'Aprobación en lote', 6000);
      if (resultado.size > 0) {
        const numeros = Array.from(resultado.values()).map(r => r.number).sort((a, b) => a - b);
        logAuditEvent({
          userId: auth.currentUser?.uid || 'anonymous',
          userEmail: auth.currentUser?.email || 'sistema',
          action: 'CONTABILIZAR',
          module: 'CONCILIACION',
          studyId,
          companyId: company.id,
          companyName: company.name,
          details: `${opts?.automatico ? 'Aprobación automática al importar' : 'Aprobación en lote desde la bandeja'}: ${resultado.size} movimientos de ${selectedBankAccount.name} contabilizados (comprobantes ${numeros[0]} al ${numeros[numeros.length - 1]}).`,
          metadata: { action: opts?.automatico ? 'AUTO_APPROVE_IMPORT' : 'BATCH_APPROVE', cantidad: resultado.size, omitidos, errores, comprobantes: numeros.slice(0, 200) }
        });
      }
    } catch (err: any) {
      console.error('Error en aprobación en lote:', err);
      notify.error('No se pudo completar la aprobación en lote: ' + (err?.message || ''));
    }
  };

  // Aprobación automática de los movimientos seguros, justo después de importar (opción de la empresa)
  useEffect(() => {
    if (!autoAprobarPendiente) return;
    setAutoAprobarPendiente(false);
    (async () => {
      try {
        if (!juniorRulesCacheRef.current) {
          juniorRulesCacheRef.current = await loadJuniorGlossRules(studyId, company.id);
        }
      } catch (e) {
        console.warn('No se pudieron cargar las reglas aprendidas:', e);
      }
      const seguros = evaluarMovimientos(pendientesBandeja, accounts, clasificarParaBandeja, calzarParaBandeja).filter(r => r.aprobable && r.proposal);
      if (seguros.length === 0) {
        notify.info('No hay movimientos seguros para aprobar solos. Revisa la bandeja de pendientes.', 'Aprobación automática');
        return;
      }
      await handleBatchApprove(seguros.map(r => ({ line: r.line, proposal: r.proposal!, calce: r.calce })), { automatico: true });
    })();
  }, [autoAprobarPendiente]);

  // 6. Quick Post Unaccounted Bank Fee or Income + Auto-Match + Immediate Auto-Save
  const handleQuickPostVoucher = async (customData?: {
    period: string;
    date?: string;
    gloss: string;
    counterAccountId: string;
    lines: VoucherLine[];
    newAuxiliaryToSave?: Auxiliary;
    matchedDocIds?: string[];
  }) => {
    if (!quickVoucherLine || !selectedBankAccount) {
      notify.error('Información del movimiento bancario no disponible.');
      return;
    }

    const counterAccId = customData?.counterAccountId || quickExpenseAccountId;
    const counterAcc = accounts.find(a => a.id === counterAccId);
    if (!counterAcc && (!customData?.lines || customData.lines.length === 0)) {
      notify.warning('Seleccione la cuenta de contrapartida (Gasto Bancario / Ingreso).', 'Falta Cuenta');
      return;
    }

    const effective = getNextOpenPeriodAndDate(quickVoucherLine.date, fiscalYears);
    const targetPeriod = customData?.period || (effective.wasShifted ? effective.period : quickVoucherPeriod) || selectedPeriod;
    const targetDate = customData?.date || (effective.wasShifted ? effective.date : quickVoucherLine.date);

    const periodCheck = checkIsPeriodClosed(targetPeriod, fiscalYears);
    if (periodCheck.isClosed) {
      notify.warning(`No puedes registrar comprobantes en un período cerrado: ${periodCheck.errorMsg}`, 'Período Cerrado');
      return;
    }

    // Save new auxiliary on-the-fly if provided
    if (customData?.newAuxiliaryToSave) {
      try {
        // Maestro de RUT: busca el RUT escrito de cualquier forma y no duplica
        await asegurarEnMaestro({ studyId, companyId: company.id }, sanitizeForFirestore(customData.newAuxiliaryToSave) as any);
      } catch (e) {
        console.warn('No se pudo guardar automáticamente el nuevo auxiliar:', e);
      }
    }

    try {
      const nextVoucherNumber = await getNextVoucherNumber(
        studyId, company.id, 0,
        vouchers.length > 0 ? Math.max(...vouchers.map(v => v.voucherNumber || 0)) : 0
      );
      const isCharge = quickVoucherLine.charge > 0;
      const amount = isCharge ? quickVoucherLine.charge : quickVoucherLine.deposit;

      let voucherLines: VoucherLine[] = [];
      if (customData?.lines && customData.lines.length > 0) {
        voucherLines = customData.lines;
      } else if (counterAcc) {
        if (isCharge) {
          voucherLines = [
            {
              id: 'l1',
              accountId: counterAcc.id,
              accountCode: counterAcc.code,
              accountName: counterAcc.name,
              debit: amount,
              credit: 0,
              documentRef: quickVoucherLine.documentNumber || 'BANCO',
              gloss: customData?.gloss || quickGloss || quickVoucherLine.description
            },
            {
              id: 'l2',
              accountId: selectedBankAccount.id,
              accountCode: selectedBankAccount.code,
              accountName: selectedBankAccount.name,
              debit: 0,
              credit: amount,
              documentRef: quickVoucherLine.documentNumber || 'BANCO',
              gloss: customData?.gloss || quickGloss || quickVoucherLine.description
            }
          ];
        } else {
          voucherLines = [
            {
              id: 'l1',
              accountId: selectedBankAccount.id,
              accountCode: selectedBankAccount.code,
              accountName: selectedBankAccount.name,
              debit: amount,
              credit: 0,
              documentRef: quickVoucherLine.documentNumber || 'BANCO',
              gloss: customData?.gloss || quickGloss || quickVoucherLine.description
            },
            {
              id: 'l2',
              accountId: counterAcc.id,
              accountCode: counterAcc.code,
              accountName: counterAcc.name,
              debit: 0,
              credit: amount,
              documentRef: quickVoucherLine.documentNumber || 'BANCO',
              gloss: customData?.gloss || quickGloss || quickVoucherLine.description
            }
          ];
        }
      }

      const cleanedVoucherLines = sanitizeVoucherLines(voucherLines, accounts);
      const totalDebit = cleanedVoucherLines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
      const totalCredit = cleanedVoucherLines.reduce((s, l) => s + (Number(l.credit) || 0), 0);

      const isDocumentPayment = customData?.gloss?.toUpperCase().includes('PAGO') || customData?.lines?.some(l => l.documentRef && (l.documentRef.includes('FACTURA') || l.documentRef.includes('BHE') || l.documentRef.includes('BOLETA') || l.documentRef.includes('DOC')));
      const finalGloss = customData?.gloss 
        ? customData.gloss 
        : (isDocumentPayment 
            ? `PAGO DOCUMENTO - ${quickVoucherLine.description}` 
            : `Ajuste Conciliación Bancaria - ${quickGloss || quickVoucherLine.description}`);

      const newVoucherData = {
        voucherNumber: nextVoucherNumber,
        date: targetDate,
        period: targetPeriod,
        type: isCharge ? 'Egreso' : 'Ingreso',
        gloss: finalGloss.toUpperCase(),
        lines: cleanedVoucherLines,
        totalDebit,
        totalCredit,
        status: 'Valido',
        createdAt: new Date().toISOString()
      };

      const sanitizedVoucher = sanitizeForFirestore(newVoucherData);
      // Finanzas valida y graba (servicios/finanzas.ts)
      const docRef = await registrarAsiento({ studyId, companyId: company.id }, { comprobante: sanitizedVoucher as any });

      // Si se seleccionaron facturas / documentos del RCV, marcarlos como Pagados en Firestore
      if (customData?.matchedDocIds && customData.matchedDocIds.length > 0) {
        for (const mId of customData.matchedDocIds) {
          const matchingRcv = rcvDocuments.find(d => 
            d.id === mId || 
            `rcv_${d.id || d.folio}_${(d.rutEmisor || d.rutReceptor || '').replace(/[^0-9kK]/g, '').toUpperCase()}` === mId ||
            `unified_${(d.rutEmisor || d.rutReceptor || '').replace(/[^0-9kK]/g, '').toUpperCase()}__${String(d.folio || '').replace(/\D/g, '')}` === mId
          );
          if (matchingRcv) {
            try {
              await updateDoc(doc(companyRef, 'rcvDocuments', matchingRcv.id), {
                estadoPago: 'Pagada',
                estadoCobranza: 'Pagada',
                saldoPendiente: 0,
                voucherId: docRef.id,
                updatedAt: new Date().toISOString()
              });
            } catch (rcvErr) {
              console.warn('No se pudo actualizar estado de pago en RCV:', rcvErr);
            }
          }
        }
      }

      const inCurrent = statementLines.some(l => l.id === quickVoucherLine.id);
      if (inCurrent) {
        const updated = statementLines.map(l => {
          if (l.id === quickVoucherLine.id) {
            return {
              ...l,
              matchedStatus: 'Conciliado' as const,
              matchedVoucherId: docRef.id,
              matchedVoucherNumber: nextVoucherNumber,
              matchedVoucherPeriod: targetPeriod
            };
          }
          return l;
        });

        setStatementLines(updated);
        setQuickVoucherLine(null);
        await persistReconciliation(selectedPeriod, updated, bankInitialBalanceInput, bankFinalBalanceInput);
      } else {
        // Line originated from a prior period
        for (const rec of savedReconciliations) {
          if (rec.bankAccountId === selectedBankAccountId && rec.lines) {
            const lineIdx = rec.lines.findIndex(l => l.id === quickVoucherLine.id);
            if (lineIdx >= 0) {
              const updatedLines = rec.lines.map(l => {
                if (l.id === quickVoucherLine.id) {
                  return {
                    ...l,
                    matchedStatus: 'Conciliado' as const,
                    matchedVoucherId: docRef.id,
                    matchedVoucherNumber: nextVoucherNumber,
                    matchedVoucherPeriod: targetPeriod
                  };
                }
                return l;
              });
              setQuickVoucherLine(null);
              await persistReconciliation(rec.period, updatedLines, rec.bankInitialBalance, rec.bankFinalBalance);
              await persistReconciliation(selectedPeriod, statementLines, bankInitialBalanceInput, bankFinalBalanceInput);
              break;
            }
          }
        }
      }

      notify.success(
        effective.wasShifted
          ? `Comprobante N° ${nextVoucherNumber} generado el ${targetDate} (Período ${targetPeriod}, por estar cerrado el mes original ${effective.originalPeriod}), conciliado y guardado automáticamente.`
          : `Comprobante N° ${nextVoucherNumber} generado en período ${targetPeriod} (${targetDate}), conciliado y guardado automáticamente.`,
        'Comprobante Contabilizado y Conciliado',
        4200
      );
      await maybeLearnRule(quickVoucherLine, customData?.lines, counterAccId);
      if (onVouchersUpdated) onVouchersUpdated();
    } catch (err: any) {
      console.error('Error posting quick voucher:', err);
      notify.error('Error al generar comprobante: ' + err.message);
    }
  };

  // Duplicate Vouchers Map (Identifies if 2 or more pending vouchers have the same amount in accounting)
  const duplicateVouchersMap = useMemo(() => {
    return getDuplicateVouchersMap(allBankVouchers);
  }, [allBankVouchers]);

  // Available Years extracted dynamically from fiscalYears, savedReconciliations, and all cartola lines
  const availableYears = useMemo(() => {
    const yearsSet = new Set<string>();
    (fiscalYears || []).forEach(fy => {
      if (fy.year) yearsSet.add(String(fy.year));
    });
    savedReconciliations.forEach(r => {
      if (r.period) yearsSet.add(r.period.slice(0, 4));
    });
    allStatementLines.forEach(l => {
      if (l.date) yearsSet.add(l.date.slice(0, 4));
    });
    yearsSet.add(new Date().getFullYear().toString());
    return Array.from(yearsSet).sort().reverse();
  }, [fiscalYears, savedReconciliations, allStatementLines]);

  // Movement counts by month for the currently selected year (or all years)
  const monthMovementCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    ALL_MONTHS.forEach(m => { counts[m] = 0; });

    const source = unifiedHistoricalCartola.length > 0 ? unifiedHistoricalCartola : allStatementLines;
    source.forEach(l => {
      const d = (l.date || '').trim();
      const linePeriod = (l as any).period || '';
      const yr = d.slice(0, 4) || (linePeriod ? linePeriod.slice(0, 4) : '');
      const mo = d.slice(5, 7) || (linePeriod ? linePeriod.slice(5, 7) : '');
      if (cartolaYearFilter === 'TODOS' || yr === cartolaYearFilter) {
        if (counts[mo] !== undefined) {
          counts[mo] = (counts[mo] || 0) + 1;
        }
      }
    });
    return counts;
  }, [unifiedHistoricalCartola, allStatementLines, cartolaYearFilter]);

  // Duplicate Statement Lines Detection Map (Identifies movements with identical date, charge/deposit, and gloss)
  const statementDuplicatesMap = useMemo(() => {
    const map = new Map<string, { count: number; lineIds: Set<string> }>();
    const source = unifiedHistoricalCartola.length > 0 ? unifiedHistoricalCartola : allStatementLines;

    source.forEach(l => {
      const d = (l.date || '').trim();
      const chg = Math.round(l.charge || 0);
      const dep = Math.round(l.deposit || 0);
      const desc = (l.description || '').toLowerCase().trim().replace(/\s+/g, ' ');
      const amt = chg > 0 ? `C_${chg}` : `D_${dep}`;
      const fp = `${d}__${amt}__${desc}__${String(l.documentNumber || '').trim()}`; // tramos de una transferencia (N° distinto) no son duplicados

      if (!map.has(fp)) {
        map.set(fp, { count: 0, lineIds: new Set() });
      }
      const item = map.get(fp)!;
      item.count += 1;
      item.lineIds.add(l.id);
    });

    return map;
  }, [unifiedHistoricalCartola, allStatementLines]);

  const duplicateLinesCount = useMemo(() => {
    let count = 0;
    statementDuplicatesMap.forEach(v => {
      if (v.count >= 2) count += v.count;
    });
    return count;
  }, [statementDuplicatesMap]);

  // Filtered Cartola Lines with Excel-style multi-dimensional filtering (Year, Months, Status, Search)
  const displayLines = useMemo(() => {
    let source: (BankStatementLine & { period?: string; isPriorPending?: boolean })[] = [];

    // Use unified historical cartola as the single canonical source so any month (e.g. Mayo 2026, Abril 2026, or multi-month) is fully visible
    if (unifiedHistoricalCartola && unifiedHistoricalCartola.length > 0) {
      source = unifiedHistoricalCartola;
    } else {
      source = (statementLines || []).map(l => ({
        ...l,
        period: selectedPeriod,
        isPriorPending: false
      }));
    }

    return source.filter(l => {
      const lineDate = (l.date || '').trim();
      const lineYear = lineDate.slice(0, 4) || (l.period ? l.period.slice(0, 4) : '');
      const lineMonth = lineDate.slice(5, 7) || (l.period ? l.period.slice(5, 7) : '');

      // 1. Year Filter
      if (cartolaYearFilter !== 'TODOS' && lineYear && lineYear !== cartolaYearFilter) {
        return false;
      }

      // 2. Month Filter (Excel multi-select)
      if (cartolaSelectedMonths.length > 0 && lineMonth) {
        if (!cartolaSelectedMonths.includes(lineMonth)) {
          return false;
        }
      }

      // 3. Status Filter (Todos, Conciliados, Pendientes, Duplicados)
      if (filterStatement === 'Conciliados' && l.matchedStatus !== 'Conciliado') return false;
      if (filterStatement === 'Pendiente' && l.matchedStatus !== 'Pendiente') return false;
      if (filterStatement === 'Duplicados') {
        const d = (l.date || '').trim();
        const chg = Math.round(l.charge || 0);
        const dep = Math.round(l.deposit || 0);
        const desc = (l.description || '').toLowerCase().trim().replace(/\s+/g, ' ');
        const amt = chg > 0 ? `C_${chg}` : `D_${dep}`;
        const fp = `${d}__${amt}__${desc}__${String(l.documentNumber || '').trim()}`; // tramos de una transferencia (N° distinto) no son duplicados
        const dup = statementDuplicatesMap.get(fp);
        if (!dup || dup.count < 2) return false;
      }

      // 4. Search Query (matches gloss, document number, date, charge, deposit, balance, or matched voucher)
      if (statementSearchQuery.trim()) {
        const q = statementSearchQuery.toLowerCase().trim();
        const matchesDesc = (l.description || '').toLowerCase().includes(q);
        const matchesDoc = (l.documentNumber || '').toLowerCase().includes(q);
        const matchesDate = (l.date || '').includes(q);
        const matchesCharge = String(l.charge || 0).includes(q);
        const matchesDep = String(l.deposit || 0).includes(q);
        const matchesBalance = String(l.balance || 0).includes(q);
        const matchesVoucher = l.matchedVoucherNumber ? String(l.matchedVoucherNumber).includes(q) : false;
        if (!matchesDesc && !matchesDoc && !matchesDate && !matchesCharge && !matchesDep && !matchesBalance && !matchesVoucher) {
          return false;
        }
      }

      return true;
    });
  }, [
    unifiedHistoricalCartola,
    statementLines,
    selectedPeriod,
    cartolaYearFilter,
    cartolaSelectedMonths,
    filterStatement,
    statementDuplicatesMap,
    statementSearchQuery
  ]);

  // Vouchers available in the Manual Match Modal
  const modalAvailableVouchers = useMemo(() => {
    if (!manualMatchLine) return [];

    const targetAmount = manualMatchLine.charge > 0 ? manualMatchLine.charge : manualMatchLine.deposit;
    const isTargetCharge = manualMatchLine.charge > 0;

    let list = allBankVouchers;
    if (!showMatchedInModal) {
      list = list.filter(bv => !bv.isMatchedInOther && !bv.isMatchedInCurrent);
    }

    if (modalScope === 'ESTE_MES') {
      list = list.filter(bv => bv.period === selectedPeriod);
    } else if (modalScope === 'MESES_POSTERIORES') {
      list = list.filter(bv => bv.period > selectedPeriod);
    } else if (modalScope === 'MESES_ANTERIORES') {
      list = list.filter(bv => bv.period < selectedPeriod);
    }

    if (modalExactOnly) {
      list = list.filter(bv => {
        const amt = isTargetCharge ? bv.credit : bv.debit;
        return amt === targetAmount;
      });
    }

    if (modalSearch.trim()) {
      const q = modalSearch.toLowerCase().trim();
      list = list.filter(bv =>
        String(bv.voucher.voucherNumber || '').includes(q) ||
        (bv.gloss || '').toLowerCase().includes(q) ||
        (bv.date || '').includes(q) ||
        (bv.period || '').includes(q) ||
        String(bv.debit || 0).includes(q) ||
        String(bv.credit || 0).includes(q)
      );
    }

    return list;
  }, [manualMatchLine, allBankVouchers, modalScope, modalExactOnly, modalSearch, selectedPeriod, showMatchedInModal]);

  // --- MULTI-SELECTION AND BATCH RECONCILIATION (N a 1, 1 a N, N a M) ---
  const handleToggleSelectStatementLine = (lineId: string) => {
    setSelectedStatementLineIds(prev => {
      const next = new Set(prev);
      if (next.has(lineId)) next.delete(lineId);
      else next.add(lineId);
      return next;
    });
  };

  const handleSelectAllVisibleStatementLines = () => {
    if (selectedStatementLineIds.size === displayLines.length && displayLines.length > 0) {
      setSelectedStatementLineIds(new Set());
    } else {
      setSelectedStatementLineIds(new Set(displayLines.map(l => l.id)));
    }
  };

  const handleSelectOnlyPendingStatementLines = () => {
    const pendingLines = displayLines.filter(l => l.matchedStatus !== 'Conciliado');
    setSelectedStatementLineIds(new Set(pendingLines.map(l => l.id)));
  };

  const handleToggleSelectVoucher = (key: string) => {
    setSelectedVoucherKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSelectAllVisibleVouchers = () => {
    if (selectedVoucherKeys.size === filteredBankVouchers.length && filteredBankVouchers.length > 0) {
      setSelectedVoucherKeys(new Set());
    } else {
      setSelectedVoucherKeys(new Set(filteredBankVouchers.map((bv, idx) => `${bv.voucher.id}_${bv.line?.id || idx}`)));
    }
  };

  const handleSelectOnlyPendingVouchers = () => {
    const pending = filteredBankVouchers.filter(bv => !bv.isMatchedInCurrent && !bv.isMatchedInOther);
    setSelectedVoucherKeys(new Set(pending.map((bv, idx) => `${bv.voucher.id}_${bv.line?.id || idx}`)));
  };

  const handleClearAllSelections = () => {
    setSelectedStatementLineIds(new Set());
    setSelectedVoucherKeys(new Set());
  };

  const selectedCartolaLines = useMemo(() => {
    return displayLines.filter(l => selectedStatementLineIds.has(l.id));
  }, [displayLines, selectedStatementLineIds]);

  const selectedCartolaCharges = useMemo(() => {
    return selectedCartolaLines.reduce((s, l) => s + (l.charge || 0), 0);
  }, [selectedCartolaLines]);

  const selectedCartolaDeposits = useMemo(() => {
    return selectedCartolaLines.reduce((s, l) => s + (l.deposit || 0), 0);
  }, [selectedCartolaLines]);

  const selectedCartolaTotal = useMemo(() => {
    return selectedCartolaCharges + selectedCartolaDeposits;
  }, [selectedCartolaCharges, selectedCartolaDeposits]);

  const selectedVoucherItems = useMemo(() => {
    return filteredBankVouchers.filter((bv, idx) => {
      const key = `${bv.voucher.id}_${bv.line?.id || idx}`;
      return selectedVoucherKeys.has(key) || selectedVoucherKeys.has(bv.voucher.id);
    });
  }, [filteredBankVouchers, selectedVoucherKeys]);

  const selectedVouchersDebits = useMemo(() => {
    return selectedVoucherItems.reduce((s, bv) => s + (bv.debit || 0), 0);
  }, [selectedVoucherItems]);

  const selectedVouchersCredits = useMemo(() => {
    return selectedVoucherItems.reduce((s, bv) => s + (bv.credit || 0), 0);
  }, [selectedVoucherItems]);

  const selectedVouchersTotal = useMemo(() => {
    return selectedVouchersDebits + selectedVouchersCredits;
  }, [selectedVouchersDebits, selectedVouchersCredits]);

  const selectionDifference = useMemo(() => {
    if (selectedCartolaLines.length === 0 || selectedVoucherItems.length === 0) return 0;
    return Math.abs(selectedCartolaTotal - selectedVouchersTotal);
  }, [selectedCartolaLines, selectedVoucherItems, selectedCartolaTotal, selectedVouchersTotal]);

  const isSelectionBalanced = useMemo(() => {
    return selectedCartolaLines.length > 0 && selectedVoucherItems.length > 0 && selectionDifference === 0;
  }, [selectedCartolaLines, selectedVoucherItems, selectionDifference]);

  // Batch Conciliar N Cartola lines with M Accounting vouchers
  const handleBatchMatchSelection = async () => {
    if (selectedCartolaLines.length === 0) {
      notify.warning('Seleccione al menos un movimiento de la cartola bancaria.');
      return;
    }
    if (selectedVoucherItems.length === 0) {
      notify.warning('Seleccione al menos un comprobante contable.');
      return;
    }

    const uniqueVoucherNumbers = Array.from(
      new Set(selectedVoucherItems.map(v => Number(v.voucher.voucherNumber)).filter(n => !isNaN(n) && n > 0))
    );
    const uniqueVoucherIds = Array.from(new Set(selectedVoucherItems.map(v => v.voucher.id)));
    const targetPeriod = selectedVoucherItems[0]?.period || selectedPeriod;

    const vNumberDisplay = uniqueVoucherNumbers.length > 0 ? (uniqueVoucherNumbers.length === 1 ? uniqueVoucherNumbers[0] : uniqueVoucherNumbers.join(', ')) : 'Asiento';
    const vIdDisplay = uniqueVoucherIds.join(',');

    const selectedIdsSet = new Set(selectedCartolaLines.map(l => l.id));

    // Update active period statement lines
    const updatedCurrent = statementLines.map(l => {
      if (selectedIdsSet.has(l.id)) {
        return {
          ...l,
          matchedStatus: 'Conciliado' as const,
          matchedVoucherId: vIdDisplay,
          matchedVoucherNumber: vNumberDisplay as any,
          matchedVoucherPeriod: targetPeriod,
          matchedVoucherIds: uniqueVoucherIds,
          matchedVoucherNumbers: uniqueVoucherNumbers
        };
      }
      return l;
    });

    setStatementLines(updatedCurrent);
    await persistReconciliation(selectedPeriod, updatedCurrent, bankInitialBalanceInput, bankFinalBalanceInput);

    // Also update any lines belonging to other periods in savedReconciliations
    for (const rec of savedReconciliations) {
      if (rec.bankAccountId === selectedBankAccountId && rec.period !== selectedPeriod && rec.lines) {
        const hasLine = rec.lines.some(l => selectedIdsSet.has(l.id));
        if (hasLine) {
          const updatedRec = rec.lines.map(l => {
            if (selectedIdsSet.has(l.id)) {
              return {
                ...l,
                matchedStatus: 'Conciliado' as const,
                matchedVoucherId: vIdDisplay,
                matchedVoucherNumber: vNumberDisplay as any,
                matchedVoucherPeriod: targetPeriod,
                matchedVoucherIds: uniqueVoucherIds,
                matchedVoucherNumbers: uniqueVoucherNumbers
              };
            }
            return l;
          });
          await persistReconciliation(rec.period, updatedRec, rec.bankInitialBalance, rec.bankFinalBalance);
        }
      }
    }

    notify.success(
      `Conciliación Guardada: ${selectedCartolaLines.length} movimiento(s) de cartola vinculados con ${selectedVoucherItems.length} comprobante(s) (Asiento(s) N° ${vNumberDisplay}).`,
      'Conciliación N a M'
    );

    setSelectedStatementLineIds(new Set());
    setSelectedVoucherKeys(new Set());
  };

  // Batch Desconciliar selection
  const handleBatchUnmatchSelection = async () => {
    if (selectedCartolaLines.length === 0) {
      notify.warning('Seleccione los movimientos de cartola a desconciliar.');
      return;
    }

    const selectedIdsSet = new Set(selectedCartolaLines.map(l => l.id));
    const updatedCurrent = statementLines.map(l => {
      if (selectedIdsSet.has(l.id)) {
        return {
          ...l,
          matchedStatus: 'Pendiente' as const,
          matchedVoucherId: undefined,
          matchedVoucherNumber: undefined,
          matchedVoucherPeriod: undefined,
          matchedVoucherIds: undefined,
          matchedVoucherNumbers: undefined
        };
      }
      return l;
    });

    setStatementLines(updatedCurrent);
    await persistReconciliation(selectedPeriod, updatedCurrent, bankInitialBalanceInput, bankFinalBalanceInput);

    for (const rec of savedReconciliations) {
      if (rec.bankAccountId === selectedBankAccountId && rec.period !== selectedPeriod && rec.lines) {
        const hasLine = rec.lines.some(l => selectedIdsSet.has(l.id));
        if (hasLine) {
          const updatedRec = rec.lines.map(l => {
            if (selectedIdsSet.has(l.id)) {
              return {
                ...l,
                matchedStatus: 'Pendiente' as const,
                matchedVoucherId: undefined,
                matchedVoucherNumber: undefined,
                matchedVoucherPeriod: undefined,
                matchedVoucherIds: undefined,
                matchedVoucherNumbers: undefined
              };
            }
            return l;
          });
          await persistReconciliation(rec.period, updatedRec, rec.bankInitialBalance, rec.bankFinalBalance);
        }
      }
    }

    notify.success(`Se desconciliaron ${selectedCartolaLines.length} movimiento(s) seleccionados.`);
    setSelectedStatementLineIds(new Set());
    setSelectedVoucherKeys(new Set());
  };

  return (
    <div className={isEmbedded ? "flex flex-col w-full h-full overflow-hidden bg-slate-100/70 text-slate-900 relative" : "fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex flex-col w-screen h-screen overflow-hidden animate-in fade-in duration-150"}>
      {/* HEADER DE VENTANA - ESTILO LINEAR / RAMP */}
      <div className="bg-white text-slate-900 px-4 py-2.5 flex items-center justify-between border-b border-slate-200 shrink-0 shadow-2xs z-20">
        {/* Lado Izquierdo: Icono, Título y Nombre Empresa */}
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-slate-900 flex items-center justify-center text-white shadow-2xs shrink-0">
            <Landmark className="w-4 h-4 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold tracking-tight text-slate-900 uppercase">
                Conciliación Bancaria
              </h2>
            </div>
          </div>
        </div>

        {/* Lado Derecho: Auto-guardado, Guardar, Acciones y Botón Cerrar */}
        <div className="flex items-center gap-2">
          {/* Indicador de Auto-guardado en tiempo real */}
          <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-50 text-slate-600 border border-slate-200 shadow-2xs">
            {autoSaveStatus === 'SAVING' && (
              <>
                <span className="text-slate-600 font-medium">Guardando...</span>
              </>
            )}
            {autoSaveStatus === 'SAVED' && (
              <>
                <span className="h-2 w-2 rounded-full bg-emerald-500"></span>
                <span className="text-slate-700 font-medium">Grabado automático ({lastSavedTime})</span>
              </>
            )}
            {autoSaveStatus === 'ERROR' && (
              <>
                <span className="text-rose-600 font-medium">{saveMessage || 'Error al guardar'}</span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowOpciones(true)}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg border border-slate-300 flex items-center gap-1.5 cursor-pointer"
            title="Redondeo y aprobación automática de movimientos seguros"
          >
            <span>Opciones</span>
          </button>

          {cartolaCerrada && (
            <span className="px-2.5 py-1 bg-amber-100 text-amber-900 text-[11px] font-bold rounded-md border border-amber-300">
              Cartola cerrada
            </span>
          )}
          {cartolaCerrada ? (
            <button
              type="button"
              onClick={handleReabrirCartola}
              className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold rounded-lg border border-amber-300 flex items-center gap-1.5 cursor-pointer"
              title="Reabrir la cartola de este mes (queda registrado el motivo)"
            >
              <span>Reabrir cartola</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCerrarCartola}
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg border border-slate-300 flex items-center gap-1.5 cursor-pointer"
              title="Cierra la cartola del mes para que nadie la cambie por error"
            >
              <span>Cerrar cartola</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setDiagAbierto(true)}
            className="px-3 py-1.5 bg-white hover:bg-amber-50 text-amber-800 text-xs font-semibold rounded-lg border border-amber-300 cursor-pointer"
            title="Muestra mes a mes desde la primera cartola en qué mes nace el descuadre y por qué"
          >
            Diagnóstico mes a mes
          </button>

          <button
            onClick={async () => {
              await persistReconciliation(selectedPeriod, statementLines, bankInitialBalanceInput, bankFinalBalanceInput);
              notify.success('Conciliación bancaria verificada y sincronizada.');
            }}
            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg shadow-2xs transition-colors flex items-center gap-1.5 border border-slate-900 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-slate-300" />
            <span>Guardar Acta</span>
          </button>

          {/* Agente 1: Conciliador Autónomo con IA (Gemini 3.8 Flash) */}
          <button
            type="button"
            onClick={abrirBandeja}
            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-2xs flex items-center gap-1.5 cursor-pointer transition-all"
            title="Revisa todos los movimientos pendientes y aprueba en lote los que el sistema tiene claros"
          >
            <span>Bandeja de pendientes</span>
            <span className="bg-white/20 text-white text-[10px] px-1.5 rounded font-mono">{pendientesBandeja.length}</span>
          </button>

          {!AGENTES_CONGELADOS && <button
            type="button"
            onClick={() => setShowAgent1Modal(true)}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg shadow-2xs flex items-center gap-1.5 cursor-pointer transition-all border border-slate-200 group"
            title="Agente 1: Analizar y clasificar la cartola bancaria"
          >
            <Bot className="w-3.5 h-3.5 text-slate-900 group-hover:scale-110 transition-transform" />
            <span>Agente 1: Conciliador IA</span>
          </button>}

          {/* Dedicated Interbank Transfer Button */}
          {bankAccounts.length >= 2 && (
            <button
              type="button"
              onClick={() => setShowInterbankModal(true)}
              className="px-3.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg shadow-2xs flex items-center gap-1.5 cursor-pointer transition-all border border-slate-200"
              title="Detectar y contabilizar automáticamente traspasos entre cuentas bancarias de la misma sociedad (1 a 1, N a 1 y N a M)"
            >
              <ArrowRightLeft className="w-3.5 h-3.5 text-slate-500" />
              <span>Traspaso entre Cuentas</span>
            </button>
          )}

          {/* Consolidated Actions Dropdown */}
          <div className="relative inline-block text-left">
            <button
              type="button"
              onClick={() => setIsActionsDropdownOpen(!isActionsDropdownOpen)}
              className="px-3.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg shadow-2xs flex items-center gap-1.5 cursor-pointer transition-all border border-slate-200"
            >
              <span>Acciones y Herramientas</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
            </button>

            {isActionsDropdownOpen && (
              <>
                <div 
                  className="fixed inset-0 z-40" 
                  onClick={() => setIsActionsDropdownOpen(false)} 
                />
                <div className="absolute right-0 mt-1.5 w-72 rounded-xl bg-white shadow-xl border border-slate-200 py-1.5 z-50 text-xs divide-y divide-slate-100">
                  <div className="px-3 py-1 text-[10px] font-bold text-slate-400">
                    Importación & Plantillas
                  </div>
                  <div className="py-1">
                    <button
                      onClick={() => { setIsActionsDropdownOpen(false); setShowSmartImportModal(true); }}
                      className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-slate-50 font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-slate-800">Importar Cartola Excel / Smart</div>
                        <div className="text-[10px] text-slate-400 font-normal">Lectura inteligente cualquier banco</div>
                      </div>
                    </button>
                    <button
                      onClick={() => { setIsActionsDropdownOpen(false); setImportInitialBalance(bankInitialBalanceInput); setShowImportModal(true); }}
                      className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-slate-50 font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-slate-800">Importar CSV / Pegar Texto</div>
                        <div className="text-[10px] text-slate-400 font-normal">Pegado directo de cartolas</div>
                      </div>
                    </button>
                    <button
                      onClick={() => {
                        setIsActionsDropdownOpen(false);
                        const csvContent = 'data:text/csv;charset=utf-8,\uFEFFFecha;Descripcion;N_Doc;Cargo;Abono;Saldo\n2026-08-01;PAGO PROVEEDOR FACTURA 1024;1024;50000;0;450000\n2026-08-02;ABONO CLIENTE TRANSFERENCIA;TR-12;0;120000;570000\n2026-08-05;COMISION MANTENCION CTA;COM;5500;0;564500';
                        const encodedUri = encodeURI(csvContent);
                        const link = document.createElement('a');
                        link.setAttribute('href', encodedUri);
                        link.setAttribute('download', `Plantilla_Cartola_Bancaria.csv`);
                        document.body.appendChild(link);
                        link.click();
                        document.body.removeChild(link);
                      }}
                      className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-slate-50 font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-slate-800">Descargar Plantilla CSV</div>
                        <div className="text-[10px] text-slate-400 font-normal">Formato modelo estándar</div>
                      </div>
                    </button>
                  </div>

                  <div className="px-3 py-1 text-[10px] font-bold text-slate-400">
                    Agente Tesorería: proponer y contabilizar
                  </div>
                  <div className="py-1">
                    <button
                      onClick={() => { setIsActionsDropdownOpen(false); abrirBandeja(); }}
                      className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-emerald-50 font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-emerald-800">Bandeja de pendientes</div>
                        <div className="text-[10px] text-slate-500 font-normal">Propone la cuenta de cada movimiento (lo aprendido, RUT, historial e IA). Tú apruebas en bloque</div>
                      </div>
                    </button>
                    <button
                      onClick={() => { setIsActionsDropdownOpen(false); handleAutoMatch(); }}
                      className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-slate-50 font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-slate-800">Calzar con lo ya contabilizado</div>
                        <div className="text-[10px] text-slate-400 font-normal">Concilia la cartola con asientos existentes (mismo monto, en el mes o meses vecinos)</div>
                      </div>
                    </button>
                    <button
                      onClick={() => { setIsActionsDropdownOpen(false); setShowAutoRutModal(true); }}
                      className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-slate-50 font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-slate-800">Pagos y cobros por RUT</div>
                        <div className="text-[10px] text-slate-500 font-normal">Calza por RUT con facturas pendientes y genera el asiento</div>
                      </div>
                    </button>
                    <button
                      onClick={() => { setIsActionsDropdownOpen(false); setShowJuniorGlossModal(true); }}
                      className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-slate-50 font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-slate-800">Reglas por glosa</div>
                        <div className="text-[10px] text-slate-500 font-normal">Ver y crear las reglas que el agente aprendió ("si la glosa dice…, va a la cuenta…")</div>
                      </div>
                    </button>
                    {bankAccounts.length >= 2 && (
                      <button
                        onClick={() => { setIsActionsDropdownOpen(false); setShowInterbankModal(true); }}
                        className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-slate-50 font-semibold flex items-center gap-2 cursor-pointer"
                      >
                        <div>
                          <div className="font-bold text-slate-800">Traspaso entre Cuentas (Interbancario)</div>
                          <div className="text-[10px] text-slate-500 font-normal">Cruce y asiento automático entre bancos propios (1 a 1 y N a 1)</div>
                        </div>
                      </button>
                    )}
                  </div>

                  <div className="px-3 py-1 text-[10px] font-bold text-slate-400">
                    Reportes & Mantenimiento
                  </div>
                  <div className="py-1">
                    <button
                      onClick={() => { setIsActionsDropdownOpen(false); setShowPendingReportModal(true); }}
                      className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-slate-50 font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-slate-800">Exportar Informe / Partidas Pendientes</div>
                        <div className="text-[10px] text-slate-400 font-normal">Reporte oficial de conciliación</div>
                      </div>
                    </button>
                    <button
                      onClick={() => { setIsActionsDropdownOpen(false); handleUnmatchAll(); }}
                      className="w-full text-left px-3 py-1.5 text-amber-700 hover:bg-amber-50 font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-amber-800">Desconciliar Todo el Período</div>
                        <div className="text-[10px] text-amber-600 font-normal">Liberar comprobantes del mes</div>
                      </div>
                    </button>
                    <button
                      onClick={() => { setIsActionsDropdownOpen(false); handleClearCartolaPeriod(); }}
                      className="w-full text-left px-3 py-1.5 text-rose-700 hover:bg-rose-50 font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-rose-700">Anular / Limpiar Cartola del Mes</div>
                        <div className="text-[10px] text-rose-500 font-normal">Borrar movimientos no conciliados</div>
                      </div>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Botón Cerrar Modal */}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-600 hover:text-rose-700 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer border border-slate-200 group ml-1 shadow-2xs"
              title="Cerrar ventana emergente de conciliación bancaria"
            >
              <X className="w-4 h-4 text-slate-400 group-hover:text-rose-500" />
              <span>Cerrar</span>
            </button>
          )}
        </div>
      </div>

      {/* ÁREA DE TRABAJO SCROLLABLE */}
      <div className="flex-1 overflow-y-auto bg-slate-100 p-3 md:p-4 space-y-3">

      {/* Control Bar: Account, Period, Cumulative Balance Control */}
      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 shadow-xs grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3 text-xs">
        <div>
          <label className="block font-bold text-slate-700 mb-1">Cuenta Bancaria:</label>
          <select
            value={selectedBankAccountId}
            onChange={(e) => setSelectedBankAccountId(e.target.value)}
            className="w-full bg-white border border-slate-300 rounded-md px-2.5 py-1.5 font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 text-xs"
          >
            {bankAccounts.map(acc => (
              <option key={acc.id} value={acc.id}>
                {acc.code} - {acc.name}
              </option>
            ))}
          </select>
          {selectedBankAccount && (
            <div className="mt-1 text-[10px] text-slate-600 flex items-center gap-1.5 flex-wrap">
              <span className="font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-100">
                {selectedBankAccount.bankInstitution || 'Banco'}
              </span>
              {selectedBankAccount.bankAccountNumber && (
                <span className="font-mono bg-slate-200 px-1 py-0.5 rounded text-slate-800">
                  N° {selectedBankAccount.bankAccountNumber}
                </span>
              )}
            </div>
          )}
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1">Período Conciliación:</label>
          <input
            type="month" max={new Date().toISOString().slice(0, 7)}
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(e.target.value)}
            className="w-full bg-white border border-slate-300 rounded-md px-2.5 py-1.5 font-semibold text-xs"
          />
          <div className="mt-1 text-[10px] text-slate-500 font-sans">
            Mes Anterior: <span className="font-bold text-slate-700">{previousPeriod || 'N/A'}</span>
          </div>
        </div>

        {/* Cumulative Initial Balance (Mes Anterior) */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="font-bold text-slate-700">Saldo Inicial Cartola ($):</label>
            <span className="text-[9px] text-indigo-600 font-bold uppercase">Mes Anterior</span>
          </div>
          <InputNumeroEvento
            value={bankInitialBalanceInput}
            onChange={(e) => handleUpdateInitialBalance(Number(e.target.value))}
            className="w-full bg-white border border-indigo-300 rounded-md px-2.5 py-1.5 font-mono font-bold text-indigo-950 text-xs"
            title="Saldo del mes anterior para calcular el saldo acumulado del mes"
  decimales={4}
/>
          <div className="mt-1 text-[10px] text-slate-500 flex justify-between">
            <span>Saldo Anterior:</span>
            <span className="font-bold font-mono text-indigo-800">${bankInitialBalanceInput.toLocaleString('es-CL')}</span>
          </div>
        </div>

        {/* Final Statement Balance (Saldo Acumulado al cierre del mes) */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="font-bold text-slate-700">Saldo Final Cartola ($):</label>
            <span className="text-[9px] text-emerald-700 font-bold uppercase">Acumulado</span>
          </div>
          <InputNumeroEvento
            value={bankFinalBalanceInput}
            onChange={async (e) => {
              const val = Number(e.target.value);
              setBankFinalBalanceInput(val);
              await persistReconciliation(selectedPeriod, statementLines, bankInitialBalanceInput, val);
            }}
            className="w-full bg-white border border-slate-300 rounded-md px-2.5 py-1.5 font-mono font-black text-slate-900 text-xs"
  decimales={4}
/>
          <div className="mt-1 text-[10px] text-slate-500 flex justify-between font-mono">
            <span>Ini + Mov:</span>
            <span className="font-bold text-slate-800">
              ${(bankInitialBalanceInput + statementLines.reduce((s, l) => s + (l.deposit || 0) - (l.charge || 0), 0)).toLocaleString('es-CL')}
            </span>
          </div>
        </div>

        {/* Book Balance */}
        <div>
          <label className="block font-bold text-slate-700 mb-1">Saldo Libro Mayor ({selectedPeriod}):</label>
          <div className="w-full bg-slate-200 border border-slate-300 rounded-md px-2.5 py-1.5 font-mono font-black text-slate-900 text-xs">
            ${bookFinalBalance.toLocaleString('es-CL')}
          </div>
          <div className="mt-1 text-[10px] text-slate-500">
            Suma movimientos en Mayor al período
          </div>
        </div>
      </div>

      {/* WORKSPACE CONTROLS BAR & QUICK STATUS */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-slate-100/90 border border-slate-200 px-3.5 py-2 rounded-xl text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-bold text-slate-700 text-[11px]">
            Vista de Ventanas:
          </span>
          <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 shadow-2xs">
            <button
              type="button"
              onClick={() => setPanelsLayout('side-by-side')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                panelsLayout === 'side-by-side'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Disposición en 2 columnas paralelas proporcionales"
            >
              <Columns className="w-3.5 h-3.5" />
              <span>Columnas (Lado a Lado)</span>
            </button>
            <button
              type="button"
              onClick={() => setPanelsLayout('stacked')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                panelsLayout === 'stacked'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Disposición en dos ventanas horizontales apiladas"
            >
              <Rows className="w-3.5 h-3.5" />
              <span>Ventanas Horizontales</span>
            </button>
          </div>

          <div className="h-4 w-px bg-slate-300 mx-1 hidden sm:block" />

          {/* Quick status badge */}
          <div
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 ${
              reconciliationSummary.isBalanced
                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                : 'bg-rose-100 text-rose-800 border border-rose-300'
            }`}
          >
            <span>{reconciliationSummary.isBalanced ? '✓' : ''}</span>
            <span>
              {reconciliationSummary.isBalanced
                ? 'Conciliación Cuadrada'
                : `Descuadre: $${reconciliationSummary.difference.toLocaleString('es-CL')}`}
            </span>
          </div>

          {reconciliationSummary.crossPeriodLines.length > 0 && (
            <span className="hidden md:inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200 items-center gap-1">
              <span>{reconciliationSummary.crossPeriodLines.length} Multimes</span>
            </span>
          )}
        </div>

        {/* Right Toggle for Summary Sidebar */}
        <div className="flex items-center gap-2">
          {summaryPanelState === 'collapsed' ? (
            <button
              type="button"
              onClick={() => setSummaryPanelState('normal')}
              className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1 rounded-lg text-xs font-bold shadow-2xs transition-all"
              title="Abrir el panel vertical con el Resumen y Acta de Conciliación"
            >
              <PanelRightOpen className="w-4 h-4" />
              <span>Abrir Resumen Conciliación ➔</span>
            </button>
          ) : (
            <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-lg p-0.5 shadow-2xs">
              <span className="text-[10px] text-slate-500 font-bold px-1.5 uppercase">Panel Resumen:</span>
              <button
                type="button"
                onClick={() => setSummaryPanelState(summaryPanelState === 'expanded' ? 'normal' : 'expanded')}
                className={`p-1 rounded text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 transition-colors ${
                  summaryPanelState === 'expanded' ? 'bg-indigo-100 text-indigo-700 font-bold' : ''
                }`}
                title={summaryPanelState === 'expanded' ? 'Reducir a ancho moderado' : 'Ampliar vista lateral'}
              >
                {summaryPanelState === 'expanded' ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setSummaryPanelState('collapsed')}
                className="p-1 rounded text-slate-600 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                title="Minimizar panel a la derecha"
              >
                <PanelRightClose className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* WORKSPACE: CARTOLA & LIBROS (PROPORTIONAL WINDOWS) + VERTICAL RECONCILIATION SUMMARY */}
      <div className="flex flex-col lg:flex-row gap-4 items-start relative w-full">
        {/* Main Work Area: Dual Windows (Cartola Bancaria vs Movimientos Contables) */}
        <div className="flex-1 min-w-0 w-full">
          <div className={panelsLayout === 'side-by-side' ? 'grid grid-cols-1 xl:grid-cols-2 gap-4' : 'flex flex-col gap-4'}>
            {/* Left Column: Cartola Bancaria (with cumulative balance) */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
          {/* Top Header */}
          <div className="p-3 bg-slate-50 text-slate-900 border-b border-slate-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-xs flex items-center gap-1.5 text-slate-900">
                Cartola Bancaria ({displayLines.length} de {unifiedHistoricalCartola.length > 0 ? unifiedHistoricalCartola.length : statementLines.length})
              </span>

              {/* Quick sync button if a single month is filtered and differs from selectedPeriod */}
              {cartolaSelectedMonths.length === 1 && cartolaSelectedMonths[0] !== selectedPeriod.slice(5, 7) && (
                <button
                  type="button"
                  onClick={() => {
                    const targetYr = cartolaYearFilter !== 'TODOS' ? cartolaYearFilter : selectedPeriod.slice(0, 4);
                    setSelectedPeriod(`${targetYr}-${cartolaSelectedMonths[0]}`);
                  }}
                  className="bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 shadow-2xs transition-colors"
                  title="Sincronizar el Acta de Conciliación y los saldos del Libro Mayor con este mes"
                >
                  <ArrowRight className="w-3 h-3 text-amber-700" />
                  <span>Sincronizar Acta con {MONTH_NAMES[cartolaSelectedMonths[0]]} {cartolaYearFilter !== 'TODOS' ? cartolaYearFilter : selectedPeriod.slice(0, 4)}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleClearCartolaPeriod}
                className="p-1 bg-white hover:bg-rose-50 text-rose-600 hover:text-rose-700 rounded border border-slate-200 transition-colors text-[10px] font-semibold flex items-center gap-1 px-2 shadow-2xs"
                title="Anular / Limpiar la cartola cargada de este período (si no hay movimientos conciliados)"
              >
                <Trash2 className="w-3 h-3 text-rose-500" />
                <span className="hidden sm:inline">Anular Cartola Mes</span>
              </button>
            </div>
          </div>

          {/* Excel-style Toolbar */}
          <div className="p-2.5 bg-slate-100/70 text-slate-800 border-b border-slate-200 flex flex-wrap items-center gap-2 text-xs">
            {/* Year Filter */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-slate-500 font-bold uppercase">Año:</span>
              <select
                value={cartolaYearFilter}
                onChange={(e) => setCartolaYearFilter(e.target.value)}
                className="text-[11px] bg-white text-slate-900 font-bold px-2 py-1 rounded border border-slate-200 hover:border-slate-300 focus:ring-1 focus:ring-slate-400 shadow-2xs"
              >
                <option value="TODOS">Todos los Años</option>
                {availableYears.map(yr => (
                  <option key={yr} value={yr}>{yr}</option>
                ))}
              </select>
            </div>

            {/* Month Multi-Select Filter (Excel-style Popover) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsMonthDropdownOpen(!isMonthDropdownOpen)}
                className={`flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded border font-bold transition-all shadow-2xs ${
                  cartolaSelectedMonths.length > 0 && cartolaSelectedMonths[0] !== '99'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
                title="Filtrar uno o varios meses específicos estilo Excel"
              >
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                <span>
                  {cartolaSelectedMonths.length === 0
                    ? 'Meses: Todos'
                    : cartolaSelectedMonths.length === 1 && cartolaSelectedMonths[0] !== '99'
                    ? `Mes: ${MONTH_NAMES[cartolaSelectedMonths[0]]}`
                    : cartolaSelectedMonths[0] === '99'
                    ? 'Meses: Ninguno'
                    : `Meses: (${cartolaSelectedMonths.length}) ${cartolaSelectedMonths.map(m => MONTH_NAMES[m]?.slice(0, 3)).join(', ')}`}
                </span>
                <ChevronDown className="w-3 h-3 text-slate-400" />
              </button>

              {/* Excel Multi-Month Popover Dropdown */}
              {isMonthDropdownOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setIsMonthDropdownOpen(false)}
                  />
                  <div className="absolute left-0 top-full mt-1.5 z-40 bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 w-80 p-3 space-y-2.5">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                      <div className="flex items-center gap-1.5">
                        <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
                        <span className="font-bold text-xs text-slate-900">Filtro de Meses (Estilo Excel)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsMonthDropdownOpen(false)}
                        className="text-slate-400 hover:text-slate-700 font-bold text-sm px-1.5 py-0.5 rounded hover:bg-slate-100"
                      >
                        ✕
                      </button>
                    </div>

                    {/* Presets */}
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold text-slate-600">Accesos Rápidos:</span>
                      <div className="grid grid-cols-2 gap-1 text-[10.5px]">
                        <button
                          type="button"
                          onClick={() => setCartolaSelectedMonths([])}
                          className="px-2 py-1 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 font-bold rounded text-left"
                        >
                          ✓ Todos los Meses
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const yr = selectedPeriod.slice(0, 4);
                            const mo = selectedPeriod.slice(5, 7);
                            setCartolaYearFilter(yr);
                            setCartolaSelectedMonths([mo]);
                          }}
                          className="px-2 py-1 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 font-bold rounded text-left"
                        >
                           Mes Acta ({selectedPeriod})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCartolaYearFilter('2026');
                            setCartolaSelectedMonths(['05']);
                          }}
                          className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold rounded text-left"
                        >
                           Solo Mayo 2026
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCartolaYearFilter('2026');
                            setCartolaSelectedMonths(['04', '05']);
                          }}
                          className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold rounded text-left"
                        >
                           Abril + Mayo 2026
                        </button>
                      </div>
                    </div>

                    {/* Quick check/uncheck */}
                    <div className="flex items-center justify-between border-t border-b border-slate-100 py-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setCartolaSelectedMonths([])}
                        className="text-indigo-600 hover:text-indigo-800 font-bold hover:underline"
                      >
                        Marcar Todos
                      </button>
                      <button
                        type="button"
                        onClick={() => setCartolaSelectedMonths(['99'])}
                        className="text-slate-500 hover:text-slate-800 font-bold hover:underline"
                      >
                        Desmarcar Todos
                      </button>
                    </div>

                    {/* Month Checkboxes with count badges */}
                    <div className="max-h-52 overflow-y-auto space-y-0.5 divide-y divide-slate-100">
                      {ALL_MONTHS.map(mNum => {
                        const mName = MONTH_NAMES[mNum];
                        const count = monthMovementCounts[mNum] || 0;
                        const isChecked = cartolaSelectedMonths.length === 0 || cartolaSelectedMonths.includes(mNum);
                        return (
                          <label
                            key={mNum}
                            className={`flex items-center justify-between px-2 py-1 rounded cursor-pointer transition-colors ${
                              isChecked ? 'bg-indigo-50/50 font-semibold text-slate-900' : 'text-slate-500 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {
                                  if (cartolaSelectedMonths.length === 0) {
                                    setCartolaSelectedMonths(ALL_MONTHS.filter(m => m !== mNum));
                                  } else if (cartolaSelectedMonths.includes(mNum)) {
                                    const next = cartolaSelectedMonths.filter(m => m !== mNum);
                                    setCartolaSelectedMonths(next.length === 0 ? ['99'] : next);
                                  } else {
                                    const next = [...cartolaSelectedMonths.filter(m => m !== '99'), mNum];
                                    if (next.length === 12) setCartolaSelectedMonths([]);
                                    else setCartolaSelectedMonths(next);
                                  }
                                }}
                                className="rounded text-indigo-600 focus:ring-indigo-500 h-3.5 w-3.5"
                              />
                              <span className="text-xs">{mNum} - {mName}</span>
                            </div>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-mono font-bold ${
                                count > 0 ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-100 text-slate-400'
                              }`}
                            >
                              {count} movs
                            </span>
                          </label>
                        );
                      })}
                    </div>

                    {/* Popover Footer */}
                    <div className="pt-2 border-t border-slate-200 flex justify-end">
                      <button
                        type="button"
                        onClick={() => setIsMonthDropdownOpen(false)}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs px-3 py-1.5 rounded-lg shadow-xs"
                      >
                        Cerrar y Aplicar
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Status Filter */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-slate-300 font-bold uppercase">Estado:</span>
              <select
                value={filterStatement}
                onChange={(e) => setFilterStatement(e.target.value as any)}
                className={`text-[11px] font-bold px-2 py-1 rounded border ${
                  filterStatement === 'Duplicados'
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-900 text-white border-slate-700 hover:border-slate-500'
                }`}
              >
                <option value="Todos">Todos los Estados</option>
                <option value="Pendiente"> Solo Pendientes</option>
                <option value="Conciliados">✓ Solo Conciliados</option>
                <option value="Duplicados">
                   Posibles Duplicados ({duplicateLinesCount})
                </option>
              </select>
              {duplicateLinesCount > 0 && (
                <button
                  type="button"
                  onClick={handleLimpiarDuplicadosCartola}
                  className="text-[11px] font-bold px-2 py-1 rounded border bg-amber-500 text-slate-950 border-amber-400 hover:bg-amber-400 cursor-pointer"
                  title="Elimina los movimientos pendientes repetidos (misma fecha y monto). No toca los conciliados."
                >
                  Limpiar duplicados
                </button>
              )}
            </div>

            {/* Search Input */}
            <div className="relative flex-1 min-w-[150px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-2" />
              <input
                type="text"
                placeholder="Buscar glosa, doc, monto..."
                value={statementSearchQuery}
                onChange={(e) => setStatementSearchQuery(e.target.value)}
                className="text-[11px] bg-slate-900 text-white placeholder-slate-400 pl-7 pr-6 py-1 rounded border border-slate-700 w-full focus:ring-1 focus:ring-indigo-400"
              />
              {statementSearchQuery && (
                <button
                  type="button"
                  onClick={() => setStatementSearchQuery('')}
                  className="absolute right-1.5 top-1.5 text-slate-400 hover:text-white text-xs font-bold"
                  title="Limpiar búsqueda"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Clear all filters button */}
            {(cartolaYearFilter !== 'TODOS' || cartolaSelectedMonths.length > 0 || filterStatement !== 'Todos' || statementSearchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setCartolaYearFilter('TODOS');
                  setCartolaSelectedMonths([]);
                  setFilterStatement('Todos');
                  setStatementSearchQuery('');
                }}
                className="text-[10px] bg-slate-700 hover:bg-slate-600 text-slate-200 px-2 py-1 rounded font-bold flex items-center gap-1 transition-colors"
                title="Restablecer todos los filtros de la cartola"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Restablecer</span>
              </button>
            )}
          </div>

          {/* Excel Totals Bar with Multi-select controls */}
          <div className="bg-slate-100 border-b border-slate-200 px-3 py-1.5 text-[11px] font-mono flex items-center justify-between text-slate-700 flex-wrap gap-2">
            <div className="flex items-center gap-3">
              <span>Filas: <strong className="text-slate-950">{displayLines.length}</strong></span>
              {selectedStatementLineIds.size > 0 && (
                <span className="bg-indigo-100 text-indigo-900 px-1.5 py-0.5 rounded font-bold text-[10px]">
                  ✓ {selectedStatementLineIds.size} marcados (${selectedCartolaTotal.toLocaleString('es-CL')})
                </span>
              )}
              <span>Cargos: <strong className="text-rose-700">${displayLines.reduce((acc, l) => acc + (l.charge || 0), 0).toLocaleString('es-CL')}</strong></span>
              <span>Abonos: <strong className="text-emerald-700">${displayLines.reduce((acc, l) => acc + (l.deposit || 0), 0).toLocaleString('es-CL')}</strong></span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSelectOnlyPendingStatementLines}
                className="text-[10px] text-indigo-700 hover:text-indigo-900 font-sans font-semibold hover:underline"
              >
                Marcar Pendientes
              </button>
              {selectedStatementLineIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedStatementLineIds(new Set())}
                  className="text-[10px] text-slate-500 hover:text-rose-600 font-sans"
                >
                  Desmarcar
                </button>
              )}
            </div>
          </div>

          <div className="overflow-auto max-h-[calc(100vh-270px)] min-h-[480px] flex-1">
            <table className="w-full text-left text-xs border-collapse font-mono">
              <thead className="bg-slate-100 text-slate-700 font-bold sticky top-0 z-10 border-b border-slate-200 text-[11px] shadow-2xs">
                <tr>
                  <th className="py-2 px-2 text-center w-8">
                    <input
                      type="checkbox"
                      checked={displayLines.length > 0 && selectedStatementLineIds.size === displayLines.length}
                      onChange={handleSelectAllVisibleStatementLines}
                      className="rounded text-indigo-600 focus:ring-indigo-500 h-3.5 w-3.5"
                      title="Seleccionar / Deseleccionar todos los movimientos visibles"
                    />
                  </th>
                  <th className="py-2 px-2">Fecha</th>
                  <th className="py-2 px-2">Glosa Banco</th>
                  <th className="py-2 px-1.5 text-right text-rose-700">Cargo ($)</th>
                  <th className="py-2 px-1.5 text-right text-emerald-700">Abono ($)</th>
                  <th className="py-2 px-1.5 text-right text-indigo-900">Saldo ($)</th>
                  <th className="py-2 px-2 text-center">Estado / Asiento</th>
                  <th className="py-2 px-2 text-center">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-[11px]">
                {displayLines.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400 font-sans italic">
                      No hay movimientos de cartola para mostrar con los filtros seleccionados.
                    </td>
                  </tr>
                ) : (
                  displayLines.map(l => {
                    // Check duplicate status
                    const d = (l.date || '').trim();
                    const chg = Math.round(l.charge || 0);
                    const dep = Math.round(l.deposit || 0);
                    const desc = (l.description || '').toLowerCase().trim().replace(/\s+/g, ' ');
                    const amt = chg > 0 ? `C_${chg}` : `D_${dep}`;
                    const fp = `${d}__${amt}__${desc}__${String(l.documentNumber || '').trim()}`; // tramos de una transferencia (N° distinto) no son duplicados
                    const dupInfo = statementDuplicatesMap.get(fp);
                    const isPotentialDuplicate = dupInfo && dupInfo.count >= 2;
                    const isChecked = selectedStatementLineIds.has(l.id);

                    return (
                      <tr
                        key={l.id}
                        className={
                          isChecked
                            ? 'bg-indigo-50/90 ring-1 ring-indigo-400 font-medium'
                            : l.matchedStatus === 'Conciliado'
                            ? 'bg-emerald-50/40 hover:bg-emerald-50/70'
                            : isPotentialDuplicate
                            ? 'bg-amber-50/60 hover:bg-amber-100/50'
                            : 'hover:bg-slate-50'
                        }
                      >
                        <td className="py-2 px-2 text-center">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleSelectStatementLine(l.id)}
                            className="rounded text-indigo-600 focus:ring-indigo-500 h-3.5 w-3.5"
                          />
                        </td>
                        <td className="py-2 px-2 text-slate-700 font-mono text-[11px] whitespace-nowrap">
                          <div>{l.date}</div>
                          {l.date && l.date.slice(5, 7) !== selectedPeriod.slice(5, 7) && (
                            <span className="text-[9px] bg-slate-100 text-slate-600 px-1 rounded font-bold">
                              {MONTH_NAMES[l.date.slice(5, 7)]?.slice(0, 3)} '{l.date.slice(2, 4)}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2 font-sans max-w-[140px] text-slate-900 font-medium" title={l.description}>
                          <div className="truncate">{l.description}</div>
                          {isPotentialDuplicate && (
                            <span
                              className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[8.5px] font-black bg-amber-200 text-amber-950 border border-amber-400 mt-0.5"
                              title={`Existen ${dupInfo.count} movimientos con idéntica fecha, monto y glosa en la cartola.`}
                            >
                              <AlertTriangle className="w-2.5 h-2.5 text-amber-800" />
                              <span>Duplicado ({dupInfo.count}x)</span>
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-1.5 text-right text-rose-700 font-bold">
                          {l.charge > 0 ? `$${l.charge.toLocaleString('es-CL')}` : '-'}
                        </td>
                        <td className="py-2 px-1.5 text-right text-emerald-700 font-bold">
                          {l.deposit > 0 ? `$${l.deposit.toLocaleString('es-CL')}` : '-'}
                        </td>
                        <td className="py-2 px-1.5 text-right font-black text-slate-900 bg-slate-50/50">
                          ${(l.balance || 0).toLocaleString('es-CL')}
                        </td>
                        <td className="py-2 px-2 text-center font-sans">
                          {l.matchedStatus === 'Conciliado' ? (
                            <div className="flex flex-col items-center">
                              {onOpenVoucher ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenVoucher(l.matchedVoucherId || l.matchedVoucherNumber || '')}
                                  className="inline-flex items-center gap-1 font-bold text-[10px] text-emerald-800 hover:text-emerald-950 bg-emerald-100 hover:bg-emerald-200 px-1.5 py-0.5 rounded border border-emerald-300 transition-all cursor-pointer shadow-2xs group"
                                  title="Abrir comprobante conciliado para consultar, modificar o anular"
                                >
                                  <span>✓ N° {l.matchedVoucherNumber || 'Asiento'}</span>
                                  <ExternalLink className="w-2.5 h-2.5 text-emerald-600 group-hover:text-emerald-900" />
                                </button>
                              ) : (
                                <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-100 text-emerald-800">
                                  ✓ N° {l.matchedVoucherNumber || 'Asiento'}
                                </span>
                              )}
                              {l.matchedVoucherPeriod && l.matchedVoucherPeriod !== selectedPeriod && (
                                <span className="text-[9px] text-indigo-700 font-bold bg-indigo-50 px-1 rounded mt-0.5 border border-indigo-200">
                                   Mes: {l.matchedVoucherPeriod}
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="flex flex-col items-center">
                              <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                                 Pendiente
                              </span>
                              {(() => {
                                const isChg = l.charge > 0;
                                const amt = isChg ? l.charge : l.deposit;
                                const key = isChg ? `CREDIT_${amt}` : `DEBIT_${amt}`;
                                const dupGroup = duplicateVouchersMap.get(key);
                                if (dupGroup && dupGroup.count >= 2) {
                                  return (
                                    <span
                                      className="text-[8.5px] font-bold text-amber-900 bg-amber-100/90 px-1 py-0.5 rounded border border-amber-300 mt-0.5 text-center leading-tight"
                                      title={`Existen ${dupGroup.count} comprobantes en libros con este monto (${dupGroup.voucherNumbers.map(n => `N° ${n}`).join(', ')}). No se concilia automáticamente por seguridad.`}
                                    >
                                       {dupGroup.count} asientos en libros
                                    </span>
                                  );
                                }
                                return null;
                              })()}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2 text-center font-sans">
                          <div className="flex items-center justify-center gap-1">
                            {l.matchedStatus === 'Conciliado' ? (
                              <button
                                onClick={() => handleToggleManualMatch(l.id)}
                                className="px-1.5 py-0.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded text-[10px] font-bold"
                                title="Desvincular comprobante"
                              >
                                Desvincular
                              </button>
                            ) : (
                              <>
                                <button
                                  onClick={() => {
                                    setManualMatchLine(l);
                                    setModalExactOnly(true);
                                    setModalSearch('');
                                    setModalScope('TODOS_PENDIENTES');
                                  }}
                                  className="px-1.5 py-0.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded text-[10px]"
                                  title="Vincular con asiento de este o cualquier mes (1 a 1 o 1 a Varios)"
                                >
                                  Match
                                </button>
                                <button
                                  onClick={() => abrirAsiento(l)}
                                  className="px-1.5 py-0.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded text-[10px]"
                                  title="Crear asiento contable rápido"
                                >
                                  + Asiento
                                </button>
                                <button
                                  onClick={() => handleDeleteStatementLine(l.id)}
                                  className="px-1 py-0.5 bg-slate-100 hover:bg-rose-100 text-slate-400 hover:text-rose-700 rounded text-[10px] transition-colors"
                                  title="Eliminar este movimiento individual de la cartola (útil para limpiar duplicados)"
                                >
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column: Movimientos en Libro Mayor (Cross-period view) */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
          <div className="p-3 bg-slate-50 text-slate-900 border-b border-slate-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
            <div className="flex items-center gap-2">
              <span className="font-bold text-xs flex items-center gap-1.5 text-slate-900">
                Asientos en Libros ({filteredBankVouchers.length})
              </span>
              {selectedVoucherKeys.size > 0 && (
                <span className="bg-slate-100 text-slate-700 border border-slate-200 text-[10px] px-1.5 py-0.5 rounded font-bold font-mono">
                  ✓ {selectedVoucherKeys.size} marcados
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={handleSelectOnlyPendingVouchers}
                className="text-[10px] text-slate-600 hover:text-slate-900 font-sans font-semibold underline mr-1 cursor-pointer"
              >
                Marcar Pendientes
              </button>
              <select
                value={voucherPeriodScope}
                onChange={(e) => setVoucherPeriodScope(e.target.value as any)}
                className="text-[10px] bg-white text-slate-800 px-2 py-1 rounded border border-slate-200 font-bold shadow-2xs"
                title="Filtrar alcance de comprobantes"
              >
                <option value="PENDIENTES_TODOS">Todos los Pendientes (Multimes)</option>
                <option value="PERIODO_ACTUAL">Solo Mes Actual ({selectedPeriod})</option>
                <option value="HASTA_ACTUAL">Hasta Mes Actual (≤ {selectedPeriod})</option>
                <option value="ANIO_ACTUAL">Todo el Año ({selectedPeriod.slice(0, 4)})</option>
                <option value="TODOS">Todos Históricos</option>
              </select>

              <select
                value={filterVouchers}
                onChange={(e) => setFilterVouchers(e.target.value as any)}
                className="text-[10px] bg-white text-slate-800 px-2 py-1 rounded border border-slate-200 font-bold shadow-2xs"
              >
                <option value="Todos">Todos</option>
                <option value="Pendiente">Pendientes y En Tránsito</option>
                <option value="EnTransito">Solo En Tránsito (Multimes)</option>
                <option value="Conciliados">Conciliados (Mes y Otros)</option>
              </select>
            </div>
          </div>

          <div className="overflow-auto max-h-[calc(100vh-270px)] min-h-[480px] flex-1">
            <table className="w-full text-left text-xs border-collapse font-mono">
              <thead className="bg-slate-100 text-slate-700 font-bold sticky top-0 z-10 border-b border-slate-200 text-[11px] shadow-2xs">
                <tr>
                  <th className="py-2 px-2 text-center w-8">
                    <input
                      type="checkbox"
                      checked={filteredBankVouchers.length > 0 && selectedVoucherKeys.size === filteredBankVouchers.length}
                      onChange={handleSelectAllVisibleVouchers}
                      className="rounded text-indigo-600 focus:ring-indigo-500 h-3.5 w-3.5"
                      title="Seleccionar / Deseleccionar todos los asientos visibles"
                    />
                  </th>
                  <th className="py-2 px-2">Fecha / Mes</th>
                  <th className="py-2 px-2">N° Asiento</th>
                  <th className="py-2 px-2">Glosa / Concepto</th>
                  <th className="py-2 px-1.5 text-right text-emerald-700">Debe ($)</th>
                  <th className="py-2 px-1.5 text-right text-rose-700">Haber ($)</th>
                  <th className="py-2 px-2 text-center">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-[11px]">
                {filteredBankVouchers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400 font-sans italic">
                      <div>No hay comprobantes contables registrados para esta cuenta en el alcance seleccionado.</div>
                      {reconciliationSummary.depositsInTransit > 0 && (
                        <div className="mt-2 text-indigo-700 not-italic font-medium text-xs">
                           Hay <strong>Depósitos en Tránsito</strong> por{' '}
                          <strong>${reconciliationSummary.depositsInTransit.toLocaleString('es-CL')}</strong> registrados en contabilidad.{' '}
                          <button
                            type="button"
                            onClick={() => {
                              setFilterVouchers('Pendiente');
                              setVoucherPeriodScope('PENDIENTES_TODOS');
                            }}
                            className="text-indigo-900 underline font-bold hover:text-indigo-950 cursor-pointer"
                          >
                            Mostrar Asientos en Tránsito
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredBankVouchers.map((bv, idx) => {
                    const key = `${bv.voucher.id}_${bv.line?.id || idx}`;
                    const isChecked = selectedVoucherKeys.has(key) || selectedVoucherKeys.has(bv.voucher.id);

                    return (
                      <tr
                        key={idx}
                        className={
                          isChecked
                            ? 'bg-indigo-50/90 ring-1 ring-indigo-400 font-medium'
                            : bv.isMatchedInCurrent
                            ? 'bg-emerald-50/50'
                            : bv.isMatchedInFuture
                            ? 'bg-indigo-50/40 text-slate-800'
                            : bv.isMatchedInOther
                            ? 'bg-slate-100/70 text-slate-400'
                            : 'hover:bg-slate-50'
                        }
                      >
                        <td className="py-2 px-2 text-center">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleSelectVoucher(key)}
                            className="rounded text-indigo-600 focus:ring-indigo-500 h-3.5 w-3.5"
                          />
                        </td>
                        <td className="py-2 px-2 text-slate-600 text-[10px]">
                          <div>{bv.date}</div>
                          {bv.period !== selectedPeriod && (
                            <span className="text-[9px] font-sans font-bold bg-purple-100 text-purple-800 px-1 rounded border border-purple-200">
                              Mes {bv.period}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2 font-bold text-indigo-700 font-mono">
                          {onOpenVoucher ? (
                            <button
                              type="button"
                              onClick={() => onOpenVoucher(bv.voucher)}
                              className="inline-flex items-center gap-1 font-bold text-xs text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 px-1.5 py-0.5 rounded border border-indigo-200 transition-all cursor-pointer shadow-2xs group"
                              title="Abrir comprobante para consultar, modificar, anular o eliminar"
                            >
                              <span>N° {bv.voucher.voucherNumber}</span>
                              <ExternalLink className="w-2.5 h-2.5 text-indigo-500 group-hover:text-indigo-800" />
                            </button>
                          ) : (
                            <span>N° {bv.voucher.voucherNumber}</span>
                          )}
                        </td>
                        <td className="py-2 px-2 font-sans truncate max-w-[130px] text-slate-900 font-medium" title={bv.gloss}>
                          {bv.gloss}
                        </td>
                        <td className="py-2 px-1.5 text-right font-bold text-emerald-700">
                          {bv.debit > 0 ? `$${bv.debit.toLocaleString('es-CL')}` : '-'}
                        </td>
                        <td className="py-2 px-1.5 text-right font-bold text-rose-700">
                          {bv.credit > 0 ? `$${bv.credit.toLocaleString('es-CL')}` : '-'}
                        </td>
                        <td className="py-2 px-2 text-center font-sans">
                          {bv.isMatchedInCurrent ? (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                              ✓ Este Mes
                            </span>
                          ) : bv.isMatchedInFuture ? (
                            <span
                              className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-100 text-indigo-900 border border-indigo-300 inline-flex items-center gap-1 shadow-2xs"
                              title={`Depósito/Giro en Tránsito: Registrado en libros en ${bv.period} y calzado en cartola en ${bv.matchedInOtherPeriod}. Partida en tránsito al cierre de ${selectedPeriod}.`}
                            >
                              <span> En Tránsito</span>
                              <span className="text-[8px] bg-indigo-200/90 px-1 rounded font-mono">Cartola {bv.matchedInOtherPeriod}</span>
                            </span>
                          ) : bv.isMatchedInOther ? (
                            <span
                              className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-300"
                              title={bv.matchedCartolaInfo ? `Conciliado con cartola (${bv.matchedInOtherPeriod}): ${bv.matchedCartolaInfo}` : `Conciliado en período ${bv.matchedInOtherPeriod}`}
                            >
                              ✓ Conciliado ({bv.matchedInOtherPeriod})
                            </span>
                          ) : (
                            <div className="flex flex-col items-center">
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 text-amber-800">
                                 Pendiente
                              </span>
                              {(() => {
                                const isDebitDup = bv.debit > 0 && (duplicateVouchersMap.get(`DEBIT_${bv.debit}`)?.count || 0) >= 2;
                                const isCreditDup = bv.credit > 0 && (duplicateVouchersMap.get(`CREDIT_${bv.credit}`)?.count || 0) >= 2;
                                if (isDebitDup || isCreditDup) {
                                  const dupCount = isDebitDup
                                    ? duplicateVouchersMap.get(`DEBIT_${bv.debit}`)?.count
                                    : duplicateVouchersMap.get(`CREDIT_${bv.credit}`)?.count;
                                  return (
                                    <span
                                      className="text-[8.5px] font-bold text-amber-900 bg-amber-100/90 px-1 py-0.5 rounded border border-amber-300 mt-0.5 text-center leading-tight"
                                      title={`Existen ${dupCount} comprobantes con el mismo monto en contabilidad. Posible duplicado registrado por el contador.`}
                                    >
                                       {dupCount} asientos iguales
                                    </span>
                                  );
                                }
                                return null;
                              })()}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    {/* Vertical Reconciliation Summary Panel on the Right */}
    {summaryPanelState === 'collapsed' ? (
      <div
        onClick={() => setSummaryPanelState('normal')}
        className="hidden lg:flex flex-col items-center justify-between bg-white border border-slate-200 hover:border-indigo-300 rounded-xl p-2 shadow-xs shrink-0 self-stretch w-12 py-4 cursor-pointer group transition-all"
        title="Hacer clic para desplegar el Resumen de Conciliación"
      >
        <button
          type="button"
          className="p-1.5 bg-indigo-50 group-hover:bg-indigo-100 text-indigo-700 rounded-lg transition-colors"
          title="Abrir resumen lateral"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="[writing-mode:vertical-lr] rotate-180 font-black text-[11px] tracking-wider flex items-center gap-2 py-4">
          <span className={reconciliationSummary.isBalanced ? 'text-emerald-700' : 'text-rose-700'}>
            {reconciliationSummary.isBalanced ? '✓ ACTA CUADRADA' : `DESCUADRE $${reconciliationSummary.difference.toLocaleString('es-CL')}`}
          </span>
        </div>
        <PanelRightOpen className="w-4 h-4 text-slate-400 group-hover:text-indigo-600 transition-colors" />
      </div>
    ) : (
      <div
        className={`w-full ${
          summaryPanelState === 'expanded' ? 'lg:w-[480px]' : 'lg:w-[360px]'
        } shrink-0 bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden flex flex-col self-stretch transition-all duration-200 sticky top-4`}
      >
        {/* Panel Top Header */}
        <div className="p-3 bg-slate-50 text-slate-900 flex items-center justify-between gap-2 border-b border-slate-200">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-bold text-xs truncate text-slate-900">
               Resumen Conciliación
            </span>
            <span className="text-[10px] text-slate-500 font-mono font-medium">({selectedPeriod})</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSummaryPanelState(summaryPanelState === 'expanded' ? 'normal' : 'expanded')}
              className="p-1 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-200 transition-colors cursor-pointer"
              title={summaryPanelState === 'expanded' ? 'Reducir a tamaño moderado' : 'Ampliar vista hacia el costado'}
            >
              {summaryPanelState === 'expanded' ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setSummaryPanelState('collapsed')}
              className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
              title="Minimizar panel a la derecha"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Panel Body Scrollable Content */}
        <div className="p-3 space-y-3 overflow-y-auto max-h-[calc(100vh-220px)] text-xs font-mono">
          {/* Cuadratura Badge */}
          <div
            className={`p-2.5 rounded-lg border text-center transition-all ${
              reconciliationSummary.isBalanced
                ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                : 'bg-rose-50 text-rose-900 border-rose-300'
            }`}
          >
            <div className="text-[11px] font-black flex items-center justify-center gap-1.5">
              <span>{reconciliationSummary.isBalanced ? '✓' : ''}</span>
              <span>
                {reconciliationSummary.isBalanced
                  ? 'Conciliación Cuadrada'
                  : `Descuadre: $${reconciliationSummary.difference.toLocaleString('es-CL')}`}
              </span>
            </div>
            {reconciliationSummary.crossPeriodLines.length > 0 && (
              <div
                onClick={() => {
                  setFilterVouchers('Pendiente');
                  setVoucherPeriodScope('PENDIENTES_TODOS');
                }}
                className="mt-1 text-[10px] text-indigo-800 font-sans font-bold cursor-pointer hover:underline flex items-center justify-center gap-1 bg-indigo-50 py-0.5 px-1.5 rounded border border-indigo-200"
                title="Haz clic para ver las partidas regularizadas en la tabla"
              >
                <span> {reconciliationSummary.crossPeriodLines.length} partidas regularizadas multimes</span>
                <span className="text-[9px] text-indigo-600">(Ver )</span>
              </div>
            )}
          </div>

          {/* Enfoque 1: Banco -> Contabilidad */}
          <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200 space-y-1.5">
            <div className="font-bold text-slate-900 font-sans border-b pb-1 text-[10.5px] uppercase flex justify-between items-center">
              <span className="text-indigo-950 font-black">Banco → Contabilidad</span>
              <span className="text-[9px] text-indigo-700 bg-indigo-100/80 font-bold px-1.5 py-0.2 rounded">
                Cartola Base
              </span>
            </div>
            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200">
                <span className="font-sans">Saldo Cartola:</span>
                <span className="font-mono text-slate-950">${bankFinalBalanceInput.toLocaleString('es-CL')}</span>
              </div>
              <div className="flex justify-between text-indigo-800 px-1">
                <span className="font-sans">(+) Cargos No Cont.:</span>
                <span className="font-bold">+${reconciliationSummary.unmatchedCharges.toLocaleString('es-CL')}</span>
              </div>
              <div className="flex justify-between text-rose-700 px-1">
                <span className="font-sans">(-) Abonos No Cont.:</span>
                <span className="font-bold">-${reconciliationSummary.unmatchedDeposits.toLocaleString('es-CL')}</span>
              </div>
              <div
                onClick={() => {
                  setFilterVouchers('Pendiente');
                  setVoucherPeriodScope('PENDIENTES_TODOS');
                }}
                className="flex justify-between text-rose-700 px-1 py-0.5 rounded hover:bg-rose-50 cursor-pointer transition-colors group"
                title="Haz clic para ver los cheques en tránsito en la tabla de asientos"
              >
                <span className="font-sans">(-) Cheques en Tránsito:</span>
                <span className="font-bold">-${reconciliationSummary.outstandingChecks.toLocaleString('es-CL')}</span>
              </div>
              <div
                onClick={() => {
                  setFilterVouchers('Pendiente');
                  setVoucherPeriodScope('PENDIENTES_TODOS');
                }}
                className="flex justify-between text-indigo-800 px-1 py-0.5 rounded hover:bg-indigo-100/70 cursor-pointer transition-colors group"
                title="Haz clic para ver los depósitos en tránsito en los asientos de contabilidad"
              >
                <span className="font-sans flex items-center gap-1">
                  <span className="underline decoration-dotted">(+) Depósitos en Tránsito:</span>
                  <span className="text-[9px] bg-indigo-200 text-indigo-900 px-1 rounded font-bold group-hover:bg-indigo-300">Ver </span>
                </span>
                <span className="font-bold">+${reconciliationSummary.depositsInTransit.toLocaleString('es-CL')}</span>
              </div>
              {reconciliationSummary.futureMatchedCharges > 0 && (
                <div className="flex justify-between text-amber-800 text-[10px] bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                  <span className="font-sans">(-) Cargos reg. posterior:</span>
                  <span className="font-bold">-${reconciliationSummary.futureMatchedCharges.toLocaleString('es-CL')}</span>
                </div>
              )}
              {reconciliationSummary.futureMatchedDeposits > 0 && (
                <div className="flex justify-between text-amber-800 text-[10px] bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                  <span className="font-sans">(+) Abonos reg. posterior:</span>
                  <span className="font-bold">+${reconciliationSummary.futureMatchedDeposits.toLocaleString('es-CL')}</span>
                </div>
              )}
            </div>
            <div className="pt-1.5 border-t mt-1">
              <div className="flex justify-between font-black text-slate-900 bg-amber-100 px-2 py-1 rounded border border-amber-300 shadow-2xs text-[10.5px]">
                <span className="font-sans text-slate-950 uppercase">CALCULADO:</span>
                <span className="text-slate-950 font-black">
                  ${reconciliationSummary.calculatedBookBalance.toLocaleString('es-CL')}
                </span>
              </div>
              <div className="flex justify-between items-center text-[10px] text-slate-600 px-1 pt-0.5">
                <span className="font-sans">Mayor Real:</span>
                <span className="font-bold font-mono text-slate-900">${bookFinalBalance.toLocaleString('es-CL')}</span>
              </div>
            </div>
          </div>

          {/* Enfoque 2: Contabilidad -> Banco */}
          <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200 space-y-1.5">
            <div className="font-bold text-slate-900 font-sans border-b pb-1 text-[10.5px] uppercase flex justify-between items-center">
              <span className="text-indigo-950 font-black">Contabilidad → Banco</span>
              <span className="text-[9px] text-emerald-700 bg-emerald-100/80 font-bold px-1.5 py-0.2 rounded">
                Mayor Base
              </span>
            </div>
            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200">
                <span className="font-sans">Saldo Contabilidad:</span>
                <span className="font-mono text-slate-950">${bookFinalBalance.toLocaleString('es-CL')}</span>
              </div>
              <div
                onClick={() => {
                  setFilterVouchers('Pendiente');
                  setVoucherPeriodScope('PENDIENTES_TODOS');
                }}
                className="flex justify-between text-indigo-800 px-1 py-0.5 rounded hover:bg-indigo-50 cursor-pointer transition-colors group"
                title="Haz clic para ver los cheques en tránsito en la tabla de asientos"
              >
                <span className="font-sans">(+) Cheques en Tránsito:</span>
                <span className="font-bold">+${reconciliationSummary.outstandingChecks.toLocaleString('es-CL')}</span>
              </div>
              <div
                onClick={() => {
                  setFilterVouchers('Pendiente');
                  setVoucherPeriodScope('PENDIENTES_TODOS');
                }}
                className="flex justify-between text-rose-700 px-1 py-0.5 rounded hover:bg-rose-100/70 cursor-pointer transition-colors group"
                title="Haz clic para ver los depósitos en tránsito en los asientos de contabilidad"
              >
                <span className="font-sans flex items-center gap-1">
                  <span className="underline decoration-dotted">(-) Depósitos en Tránsito:</span>
                  <span className="text-[9px] bg-rose-200 text-rose-900 px-1 rounded font-bold group-hover:bg-rose-300">Ver </span>
                </span>
                <span className="font-bold">-${reconciliationSummary.depositsInTransit.toLocaleString('es-CL')}</span>
              </div>
              <div className="flex justify-between text-rose-700 px-1">
                <span className="font-sans">(-) Cargos No Cont.:</span>
                <span className="font-bold">-${reconciliationSummary.unmatchedCharges.toLocaleString('es-CL')}</span>
              </div>
              <div className="flex justify-between text-indigo-800 px-1">
                <span className="font-sans">(+) Abonos No Cont.:</span>
                <span className="font-bold">+${reconciliationSummary.unmatchedDeposits.toLocaleString('es-CL')}</span>
              </div>
              {reconciliationSummary.futureMatchedCharges > 0 && (
                <div className="flex justify-between text-amber-800 text-[10px] bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                  <span className="font-sans">(+) Cargos reg. posterior:</span>
                  <span className="font-bold">+${reconciliationSummary.futureMatchedCharges.toLocaleString('es-CL')}</span>
                </div>
              )}
              {reconciliationSummary.futureMatchedDeposits > 0 && (
                <div className="flex justify-between text-amber-800 text-[10px] bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                  <span className="font-sans">(-) Abonos reg. posterior:</span>
                  <span className="font-bold">-${reconciliationSummary.futureMatchedDeposits.toLocaleString('es-CL')}</span>
                </div>
              )}
            </div>
            <div className="pt-1.5 border-t mt-1">
              <div className="flex justify-between font-black text-slate-900 bg-amber-100 px-2 py-1 rounded border border-amber-300 shadow-2xs text-[10.5px]">
                <span className="font-sans text-slate-950 uppercase">CALCULADO:</span>
                <span className="text-slate-950 font-black">
                  ${reconciliationSummary.calculatedBankBalance.toLocaleString('es-CL')}
                </span>
              </div>
              <div className="flex justify-between items-center text-[10px] text-slate-600 px-1 pt-0.5">
                <span className="font-sans">Cartola Real:</span>
                <span className="font-bold font-mono text-slate-900">${bankFinalBalanceInput.toLocaleString('es-CL')}</span>
              </div>
            </div>
          </div>

          {/* Informes y Auditoría Buttons */}
          <div className="pt-1 space-y-1.5 font-sans">
            <button
              type="button"
              onClick={() => setShowPendingReportModal(true)}
              className="w-full py-1.5 px-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>Ver Informe de Partidas Pendientes</span>
            </button>
            <div className="text-[9.5px] text-slate-400 text-center">
              Cuenta: {selectedBankAccount?.code} ({selectedBankAccount?.bankInstitution || 'Banco'})
            </div>
          </div>
        </div>
      </div>
    )}
  </div>

      {/* MODALS */}
      <BankCartolaSmartImportModal
        isOpen={showSmartImportModal}
        onClose={() => setShowSmartImportModal(false)}
        selectedBankAccount={selectedBankAccount}
        selectedPeriod={selectedPeriod}
        existingLines={statementLines}
        allExistingLines={allStatementLines}
        currentInitialBalance={bankInitialBalanceInput}
        onImportComplete={async ({ newLines, initialBalance, finalBalance, bankName }) => {
          // Group new lines by period (YYYY-MM)
          const periodBuckets = new Map<string, BankStatementLine[]>();
          newLines.forEach(line => {
            const p = line.date && line.date.length >= 7 ? line.date.slice(0, 7) : selectedPeriod;
            if (!periodBuckets.has(p)) periodBuckets.set(p, []);
            periodBuckets.get(p)!.push(line);
          });

          const sortedPeriods = Array.from(periodBuckets.keys()).sort();
          let summaryPeriodsText = '';
          let totalAddedAll = 0;
          let totalDuplicatesAll = 0;

          for (const p of sortedPeriods) {
            const pNewLines = periodBuckets.get(p)!;
            
            // Find existing lines for this period
            let pExistingLines: BankStatementLine[] = [];
            let pInitialBalance = 0;
            let foundExisting = false;

            if (p === selectedPeriod && statementLines.length > 0) {
              pExistingLines = [...statementLines];
              pInitialBalance = bankInitialBalanceInput;
              foundExisting = true;
            }

            if (!foundExisting && selectedBankAccount) {
              try {
                const cleanCode = (selectedBankAccount.code || '').replace(/[^a-zA-Z0-9_-]/g, '_');
                const docSnap = await getDoc(doc(companyRef, 'bankReconciliations', `${cleanCode}_${p}`));
                if (docSnap.exists()) {
                  const data = docSnap.data() as BankReconciliation;
                  pExistingLines = data.lines || [];
                  pInitialBalance = data.bankInitialBalance !== undefined ? data.bankInitialBalance : 0;
                  foundExisting = true;
                }
              } catch (e) {
                console.warn('Error fetching direct reconciliation doc in modal import:', e);
              }
            }

            if (!foundExisting) {
              const rec = savedReconciliations.find(
                r => isMatchingBankReconciliation(r, selectedBankAccount, selectedBankAccountId) && r.period === p
              );
              if (rec) {
                pExistingLines = rec.lines || [];
                pInitialBalance = rec.bankInitialBalance !== undefined ? rec.bankInitialBalance : 0;
                foundExisting = true;
              }
            }

            if (!foundExisting || pExistingLines.length === 0) {
              // Find previous period final balance if exists
              const prevP = getPreviousPeriod(p);
              const prevRec = savedReconciliations.find(
                r => isMatchingBankReconciliation(r, selectedBankAccount, selectedBankAccountId) && r.period === prevP
              );
              pInitialBalance = prevRec?.bankFinalBalance !== undefined ? prevRec.bankFinalBalance : (initialBalance || 0);
            }

            // Merge existing lines with new lines
            const { mergedLines, addedCount, duplicateCount } = mergeStatementLines(pExistingLines, pNewLines);
            totalAddedAll += addedCount;
            totalDuplicatesAll += duplicateCount;

            // Determine effective initial balance:
            const effectiveInitial = pExistingLines.length > 0 ? pInitialBalance : (pInitialBalance || initialBalance || 0);

            // Recalculate running balance for all sorted lines
            const { updatedLines, finalBalance: pFinal } = recalculateRunningBalances(mergedLines, effectiveInitial);

            // Persist
            await persistReconciliation(p, updatedLines, effectiveInitial, pFinal);
            summaryPeriodsText += `\n• Período ${p}: ${mergedLines.length} movimientos totales (${addedCount} nuevos añadidos, ${duplicateCount} duplicados omitidos) → Saldo Final: $${pFinal.toLocaleString('es-CL')}`;

            if (p === selectedPeriod) {
              setBankInitialBalanceInput(effectiveInitial);
              setBankFinalBalanceInput(pFinal);
              setStatementLines(updatedLines);
            }
          }

          // If single imported period and different from current selectedPeriod, switch to it
          if (sortedPeriods.length === 1 && sortedPeriods[0] !== selectedPeriod) {
            setSelectedPeriod(sortedPeriods[0]);
          }

          await fetchReconciliations(sortedPeriods[0] || selectedPeriod);

          alert(
            `Cartola de ${bankName} procesada e integrada con éxito:\n` +
            `• ${totalAddedAll} nuevos movimientos incorporados a la cartola.\n` +
            (totalDuplicatesAll > 0 ? `• ${totalDuplicatesAll} movimientos duplicados omitidos.\n` : '') +
            `• Movimientos fusionados y ordenados por fecha cronológica.${summaryPeriodsText}\n` +
            `• Guardado y respaldado automáticamente en Firestore.`
          );
        }}
      />

      {/* BARRA FLOTANTE DE CONCILIACIÓN MULTILÍNEA (N a 1 / 1 a N / N a M) */}
      {(selectedStatementLineIds.size > 0 || selectedVoucherKeys.size > 0) && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 bg-slate-900/95 backdrop-blur-md text-white border-2 border-indigo-500 shadow-2xl rounded-2xl p-3 sm:px-5 sm:py-3.5 max-w-4xl w-[95%] flex flex-col md:flex-row items-center justify-between gap-3 animate-in slide-in-from-bottom-5 duration-200 ring-4 ring-indigo-500/20">
          {/* Lado Izquierdo: Resumen Cartola */}
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-indigo-600/30 text-indigo-300 border border-indigo-400/40">
              <ArrowRightLeft className="w-5 h-5 text-indigo-300" />
            </div>
            <div>
              <div className="text-[11px] text-slate-400 font-bold flex items-center gap-1.5">
                <span> Cartola:</span>
                <strong className="text-white text-xs">{selectedCartolaLines.length} selecc.</strong>
              </div>
              <div className="text-xs font-mono font-bold text-slate-200">
                Total: <span className="text-emerald-400">${selectedCartolaTotal.toLocaleString('es-CL')}</span>
                {selectedCartolaCharges > 0 && selectedCartolaDeposits > 0 && (
                  <span className="text-[10px] text-slate-400 font-sans ml-1">
                    (Cargos: ${selectedCartolaCharges.toLocaleString('es-CL')}, Abonos: ${selectedCartolaDeposits.toLocaleString('es-CL')})
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Centro: Flechas y Cuadratura */}
          <div className="flex flex-col items-center">
            <div className="flex items-center gap-2">
              <span className="text-slate-400 text-xs font-bold">⮂</span>
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-bold font-mono tracking-tight flex items-center gap-1 ${
                  isSelectionBalanced
                    ? 'bg-emerald-500 text-white shadow-sm'
                    : selectedCartolaLines.length > 0 && selectedVoucherItems.length > 0
                    ? 'bg-amber-500 text-slate-950 font-black'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                {isSelectionBalanced ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-white" />
                    <span>✓ Cuadre Exacto ($0)</span>
                  </>
                ) : selectedCartolaLines.length > 0 && selectedVoucherItems.length > 0 ? (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5 text-slate-950" />
                    <span>Diferencia: ${selectionDifference.toLocaleString('es-CL')}</span>
                  </>
                ) : selectedCartolaLines.length === 0 ? (
                  <span> Marca movimientos en Cartola</span>
                ) : (
                  <span> Marca asiento(s) en Libros</span>
                )}
              </span>
              <span className="text-slate-400 text-xs font-bold">⮂</span>
            </div>
          </div>

          {/* Lado Derecho: Resumen Libros y Botones de Acción */}
          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-[11px] text-slate-400 font-bold flex items-center justify-end gap-1.5">
                <span> Libros:</span>
                <strong className="text-white text-xs">{selectedVoucherItems.length} selecc.</strong>
              </div>
              <div className="text-xs font-mono font-bold text-slate-200">
                Total: <span className="text-emerald-400">${selectedVouchersTotal.toLocaleString('es-CL')}</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClearAllSelections}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold transition-colors"
                title="Desmarcar todos"
              >
                ✕
              </button>

              {selectedCartolaLines.some(l => l.matchedStatus === 'Conciliado') && (
                <button
                  type="button"
                  onClick={handleBatchUnmatchSelection}
                  className="px-3 py-1.5 rounded-lg bg-rose-600/80 hover:bg-rose-600 text-white text-xs font-bold transition-all shadow-xs"
                  title="Desconciliar los movimientos seleccionados"
                >
                  Desconciliar
                </button>
              )}

              <button
                type="button"
                disabled={selectedCartolaLines.length === 0 || selectedVoucherItems.length === 0}
                onClick={handleBatchMatchSelection}
                className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-lg flex items-center gap-1.5 ${
                  selectedCartolaLines.length > 0 && selectedVoucherItems.length > 0
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-white cursor-pointer hover:scale-105 active:scale-95'
                    : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed opacity-60'
                }`}
              >
                <span> Conciliar Selección ({selectedCartolaLines.length} ⮂ {selectedVoucherItems.length})</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ImportCSVModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        pastedCSV={pastedCSV}
        setPastedCSV={setPastedCSV}
        importInitialBalance={importInitialBalance}
        setImportInitialBalance={setImportInitialBalance}
        onImport={handleImportPastedCSV}
        currentPeriod={selectedPeriod}
      />

      <ManualMatchModal
        manualMatchLine={manualMatchLine}
        onClose={() => setManualMatchLine(null)}
        modalScope={modalScope}
        setModalScope={setModalScope}
        modalExactOnly={modalExactOnly}
        setModalExactOnly={setModalExactOnly}
        modalSearch={modalSearch}
        setModalSearch={setModalSearch}
        showMatchedInModal={showMatchedInModal}
        setShowMatchedInModal={setShowMatchedInModal}
        availableVouchers={modalAvailableVouchers}
        onMatch={handleManualMatch}
        selectedPeriod={selectedPeriod}
      />

      <QuickVoucherModal
        quickVoucherLine={quickVoucherLine}
        onClose={() => setQuickVoucherLine(null)}
        accounts={accounts}
        auxiliaries={auxiliaries}
        vouchers={vouchers}
        rcvDocuments={rcvDocuments}
        costCenters={costCenters}
        expenseItems={expenseItems}
        projects={projects}
        products={products}
        customAnalysisItems={customAnalysisItems}
        customColumns={company.customAccountColumns || []}
        selectedBankAccount={selectedBankAccount}
        quickExpenseAccountId={quickExpenseAccountId}
        quickProposal={quickProposal}
        setQuickExpenseAccountId={setQuickExpenseAccountId}
        quickGloss={quickGloss}
        setQuickGloss={setQuickGloss}
        quickVoucherPeriod={quickVoucherPeriod}
        setQuickVoucherPeriod={setQuickVoucherPeriod}
        fiscalYears={fiscalYears}
        onPostVoucherWithLines={handleQuickPostVoucher}
        onPost={handleQuickPostVoucher}
        onEnsureRoundingAccount={ensureRoundingAccount}
        toleranciaRedondeo={config.tolerancia}
      />

      <AutoRutMatchModal
        isOpen={showAutoRutModal}
        onClose={() => setShowAutoRutModal(false)}
        studyId={studyId}
        company={company}
        statementLines={statementLines}
        accounts={accounts}
        vouchers={vouchers}
        auxiliaries={auxiliaries}
        rcvDocuments={rcvDocuments}
        selectedBankAccountId={selectedBankAccountId}
        selectedPeriod={selectedPeriod}
        fiscalYears={fiscalYears}
        onApplyMatches={async (updatedLines, count) => {
          setStatementLines(updatedLines);
          await persistReconciliation(selectedPeriod, updatedLines, bankInitialBalanceInput, bankFinalBalanceInput);
        }}
        onVouchersUpdated={onVouchersUpdated}
      />

      <PendingItemsReportModal
        isOpen={showPendingReportModal}
        onClose={() => setShowPendingReportModal(false)}
        company={company}
        bankAccount={selectedBankAccount}
        period={selectedPeriod}
        bankFinalBalance={bankFinalBalanceInput}
        bookFinalBalance={bookFinalBalance}
        unmatchedCharges={pendientesCartolaAlCierre.filter(l => (l.charge || 0) > 0)}
        unmatchedDeposits={pendientesCartolaAlCierre.filter(l => (l.deposit || 0) > 0)}
        outstandingChecks={allBankVouchers.filter(bv => bv.period <= selectedPeriod && ((!bv.isMatchedInCurrent && !bv.isMatchedInOther) || bv.isMatchedInFuture) && (bv.credit || 0) > 0)}
        depositsInTransit={allBankVouchers.filter(bv => bv.period <= selectedPeriod && ((!bv.isMatchedInCurrent && !bv.isMatchedInOther) || bv.isMatchedInFuture) && (bv.debit || 0) > 0)}
        onOpenVoucher={onOpenVoucher}
      />

      <JuniorGlossAutomationModal
        isOpen={showJuniorGlossModal}
        onClose={() => setShowJuniorGlossModal(false)}
        studyId={studyId}
        company={company}
        accounts={accounts}
        vouchers={vouchers}
        auxiliaries={auxiliaries || []}
        fiscalYears={fiscalYears}
        selectedBankAccountId={selectedBankAccountId}
        costCenters={costCenters}
        expenseItems={expenseItems}
        projects={projects}
        products={products}
        customAnalysisItems={customAnalysisItems}
        onSuccess={async () => {
          await fetchReconciliations();
          if (onVouchersUpdated) {
            onVouchersUpdated();
          }
        }}
      />

      <InterbankTransferModal
        isOpen={showInterbankModal}
        onClose={() => setShowInterbankModal(false)}
        studyId={studyId}
        company={company}
        accounts={accounts}
        vouchers={vouchers}
        reconciliations={savedReconciliations}
        fiscalYears={fiscalYears}
        initialPeriod={selectedPeriod}
        onOpenVoucher={onOpenVoucher}
        onSuccess={async () => {
          await fetchReconciliations();
          if (onVouchersUpdated) {
            onVouchersUpdated();
          }
        }}
      />

      <ConciliacionOpcionesModal
        isOpen={showOpciones}
        onClose={() => setShowOpciones(false)}
        config={config}
        onSave={guardarConfig}
      />

      <CorregirPeriodosModal isOpen={corregirPeriodosAbierto} onClose={() => setCorregirPeriodosAbierto(false)} studyId={studyId} companyId={company.id} vouchers={vouchers} />
      {diagAbierto && (
        <div className="fixed inset-0 z-[80] bg-slate-900/50 flex items-center justify-center p-3" onClick={() => setDiagAbierto(false)}>
          <div className="bg-white rounded-2xl w-full max-w-6xl max-h-[90vh] overflow-y-auto p-5 space-y-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">Diagnóstico mes a mes — {selectedBankAccount?.code} {selectedBankAccount?.name}</h2>
                <p className="text-xs text-slate-500">Desde la primera cartola hasta {selectedPeriod.slice(5, 7)}/{selectedPeriod.slice(0, 4)}. Solo lee: no cambia nada.</p>
              </div>
              <button type="button" onClick={() => setDiagAbierto(false)} className="p-1 rounded hover:bg-slate-100 text-slate-500" aria-label="Cerrar"><X className="w-5 h-5" /></button>
            </div>
            {diagnostico && (
              <>
                {conciliadosHuerfanos.lineas > 0 && (
                  <div className="border border-rose-300 bg-rose-50 rounded-xl p-3 text-xs flex items-center justify-between gap-2">
                    <p className="text-rose-900"><span className="font-bold">{conciliadosHuerfanos.lineas} movimiento(s) de cartola están conciliados con comprobantes eliminados o anulados.</span> Eso descuadra la conciliación.</p>
                    <button type="button" onClick={handleLiberarHuerfanos} className="shrink-0 px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold">Dejarlos pendientes</button>
                  </div>
                )}
                {cartolasConFechaInvalida.lineas > 0 && (
                  <div className="border border-rose-300 bg-rose-50 rounded-xl p-3 text-xs flex items-center justify-between gap-2">
                    <p className="text-rose-900"><span className="font-bold">La cartola tiene {cartolasConFechaInvalida.lineas} movimiento(s) con fecha inválida</span> (filas mal leídas en una carga: títulos, montos en la columna de fecha). Hay que quitarlos primero.</p>
                    <button type="button" onClick={handleQuitarFechasInvalidas} className="shrink-0 px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold">Quitar movimientos con fecha inválida</button>
                  </div>
                )}
                {(() => { const n = comprobantesPeriodoDistinto(vouchers).length; return n > 0 ? (
                  <div className="border border-rose-300 bg-rose-50 rounded-xl p-3 text-xs flex items-center justify-between gap-2">
                    <p className="text-rose-900"><span className="font-bold">{n} comprobante(s) de la empresa tienen fecha de un mes y período de otro.</span> Hay que corregirlos primero: descuadran la conciliación y los informes por mes.</p>
                    <button type="button" onClick={() => setCorregirPeriodosAbierto(true)} className="shrink-0 px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold">Revisar y corregir</button>
                  </div>
                ) : null; })()}
                <div className="border border-amber-200 bg-amber-50 rounded-xl p-3 text-xs space-y-1">
                  <p className="font-bold text-amber-900">Qué encontré</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-slate-800">{diagnostico.conclusiones.map((c, i) => <li key={i}>{c}</li>)}</ul>
                </div>
                {diagnostico.mesCausa && (
                  <div className="border border-rose-200 bg-white rounded-xl p-3 text-xs space-y-1">
                    <p className="font-bold text-rose-800">Qué explica el descuadre de {diagnostico.mesCausa.slice(5, 7)}/{diagnostico.mesCausa.slice(0, 4)}</p>
                    {diagnostico.causas.length === 0 ? (
                      <p className="text-slate-600">No encontré una conciliación con montos distintos ni una partida pendiente por el mismo monto. Revisa los movimientos conciliados de ese mes con un comprobante de otro mes, o un saldo inicial o final escrito a mano.</p>
                    ) : (
                      <>
                        <ul className="space-y-1">
                          {diagnostico.causas.slice(0, 30).map((c, i) => (
                            <li key={i} className="flex items-start justify-between gap-3 border-b border-slate-100 pb-1">
                              <span><span className="font-semibold text-slate-800">{c.tipo}:</span> <span className="text-slate-600">{c.detalle}</span></span>
                              <span className="font-mono font-bold text-rose-700 shrink-0">${Math.abs(Math.round(c.monto)).toLocaleString('es-CL')}</span>
                            </li>
                          ))}
                        </ul>
                        {(() => { const t = Math.round(diagnostico.causas.filter(c => !/mismo monto/.test(c.tipo)).reduce((s, c) => s + c.monto, 0)); const d = Math.round(diagnostico.filas.find(f => f.periodo === diagnostico.mesCausa)?.cambio || 0); return t !== 0 ? <p className={`font-bold ${Math.abs(Math.abs(t) - Math.abs(d)) <= 1 ? 'text-emerald-700' : 'text-amber-700'}`}>{Math.abs(Math.abs(t) - Math.abs(d)) <= 1 ? 'Estas diferencias explican todo el descuadre.' : `Estas diferencias suman $${Math.abs(t).toLocaleString('es-CL')}; el descuadre del mes es $${Math.abs(d).toLocaleString('es-CL')}.`}</p> : null; })()}
                      </>
                    )}
                  </div>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px]">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        {['Mes', 'Cartola inicial', 'Abonos', 'Cargos', 'Cartola final', 'Salto de saldo', 'Mayor: debe', 'Mayor: haber', 'Saldo mayor', 'Pend. cartola', 'Descuadre', 'Cambio'].map(h => <th key={h} className="px-2 py-1.5 text-right first:text-left whitespace-nowrap">{h}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {diagnostico.filas.filter(f => f.tieneCartola || f.libroDebe || f.libroHaber || Math.abs(f.diferencia) > 1).map(f => {
                        const $ = (n: number) => n ? `$${n.toLocaleString('es-CL')}` : '-';
                        return (
                          <tr key={f.periodo} className={`border-t border-slate-100 ${Math.abs(f.cambio) > 1 ? 'bg-rose-50' : ''}`}>
                            <td className="px-2 py-1 font-bold">{f.periodo.slice(5, 7)}/{f.periodo.slice(0, 4)}{!f.tieneCartola && <span className="ml-1 text-[9px] text-slate-400">sin cartola</span>}</td>
                            <td className="px-2 py-1 text-right font-mono">{$(f.cartolaInicial)}</td>
                            <td className="px-2 py-1 text-right font-mono">{$(f.abonos)}</td>
                            <td className="px-2 py-1 text-right font-mono">{$(f.cargos)}</td>
                            <td className="px-2 py-1 text-right font-mono">{$(f.cartolaFinal)}</td>
                            <td className={`px-2 py-1 text-right font-mono ${Math.abs(f.saltoSaldo) > 1 ? 'text-rose-700 font-bold' : 'text-slate-400'}`}>{$(f.saltoSaldo)}</td>
                            <td className="px-2 py-1 text-right font-mono">{$(f.libroDebe)}</td>
                            <td className="px-2 py-1 text-right font-mono">{$(f.libroHaber)}</td>
                            <td className="px-2 py-1 text-right font-mono">{$(f.libroSaldo)}</td>
                            <td className="px-2 py-1 text-right">{f.pendCartola || '-'}</td>
                            <td className={`px-2 py-1 text-right font-mono font-bold ${Math.abs(f.diferencia) > 1 ? 'text-rose-700' : 'text-emerald-700'}`}>{Math.abs(f.diferencia) > 1 ? $(f.diferencia) : 'Cuadra'}</td>
                            <td className={`px-2 py-1 text-right font-mono ${Math.abs(f.cambio) > 1 ? 'text-rose-700 font-bold' : 'text-slate-400'}`}>{$(f.cambio)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="text-[10.5px] text-slate-500">Las filas en rojo son los meses donde el descuadre cambia: ahí está lo que hay que revisar. "Salto de saldo" es la diferencia entre el saldo inicial del mes y el saldo final del mes anterior.</p>
              </>
            )}
          </div>
        </div>
      )}

      <BandejaMovimientosModal
        isOpen={showBandeja}
        onClose={() => setShowBandeja(false)}
        lines={pendientesBandeja}
        accounts={accounts}
        classify={clasificarParaBandeja}
        calzar={calzarParaBandeja}
        onApprove={handleBatchApprove}
        onOpenLine={(l) => { abrirAsiento(l); }}
      />

      <Agent1ConciliadorModal
        isOpen={showAgent1Modal && !AGENTES_CONGELADOS}
        onClose={() => setShowAgent1Modal(false)}
        studyId={studyId}
        company={company}
        bankAccount={selectedBankAccount}
        period={selectedPeriod}
        statementLines={statementLines}
        accounts={accounts}
        vouchers={vouchers}
        auxiliaries={auxiliaries}
        fiscalYears={fiscalYears}
        onSuccess={async () => {
          await fetchReconciliations();
          if (onVouchersUpdated) {
            onVouchersUpdated();
          }
        }}
      />
      </div>
    </div>
  );
}
