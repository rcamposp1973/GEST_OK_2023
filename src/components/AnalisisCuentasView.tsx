import MarcaCompensada from './MarcaCompensada';
import { claseAuxiliar, CLASES_AUXILIAR, esCuentaAuxiliar, letraAuxiliar, type ClaseAuxiliar } from '../utils/auxiliarUnico';
import { compensadasDespues, fechaDePareo as fechaDelPareo, type CompensadaDespues } from '../utils/analisisCuenta';
import { fechaCL as fechaChile } from '../utils/fechasChile';
import { calcesVigentes } from '../utils/calcesVigentes';
import { formatearRut } from '../utils/rutFormato';
import { registrarAsiento, anularAsiento } from '../servicios/finanzas';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { db, auth } from '../lib/firebase';
import { collection, getDocs, doc, setDoc, deleteDoc, writeBatch, updateDoc } from 'firebase/firestore';
import { getAllOpenPeriods } from '../utils/periodUtils';
import { repartoParcial, pareadoPorLinea } from '../utils/pareoParcial';
import { planCompensacion, LineaComp, PartidaCompensar } from '../utils/compensacion';
import { proponerCompensaciones } from '../utils/compensacionGlobal';
import { componerCuenta, comprobantesVigentes, PREFIJO_AUTO, claveDocumentoLinea } from '../utils/analisisCuenta';
import { CierreMensual, EstadoMes, armarCierre, estadoMes, finDeMes, idCierre, resumenCuentas } from '../utils/analisisMensual';
import * as XLSX from 'xlsx';
import {
  Company,
  ChartOfAccount,
  Voucher,
  Auxiliary,
  RCVDocument,
  FiscalPeriodYear,
  AccountMatch,
  MatchedLineRef
} from '../types';
import { logAuditEvent } from '../utils/auditLogger';
import { triggerIframePrint } from '../utils/printUtils';
import { 
  Search, 
  Filter, 
  CheckCircle2, 
  XCircle, 
  Sparkles, 
  Link2, 
  Unlink, 
  Printer, 
  RefreshCw,
  TrendingUp,
  TrendingDown,
  Scale,
  Calendar,
  AlertCircle,
  FileText,
  User,
  Hash,
  ArrowRightLeft,
  Layers,
  Check,
  Zap,
  ShieldCheck,
  ExternalLink,
  SlidersHorizontal,
  ArrowUpDown,
  CheckSquare,
  Square,
  DollarSign,
  FileSpreadsheet,
  X
} from 'lucide-react';
import PlanillaConsultasDinamicasView from './PlanillaConsultasDinamicasView';

interface AnalisisCuentasViewProps {
  claseInicial?: ClaseAuxiliar | '';
  activa?: boolean;
  studyId: string;
  company: Company;
  accounts: ChartOfAccount[];
  vouchers: Voucher[];
  fiscalYears?: FiscalPeriodYear[];
  auxiliaries?: Auxiliary[];
  rcvDocuments?: RCVDocument[];
  onVouchersUpdated?: () => void;
  onOpenVoucher?: (voucherRef: Voucher | string | number) => void;
  costCenters?: { id: string; code: string; name: string }[];
  expenseItems?: { id: string; code: string; name: string }[];
}

export interface ExtVoucherLine {
  key: string; // voucherId_lineIndex
  voucherId: string;
  voucherNumber: number;
  voucherDate: string;
  voucherPeriod: string;
  voucherType: 'Ingreso' | 'Egreso' | 'Traspaso';
  lineIndex: number;
  accountId: string;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  gloss: string;
  documentRef?: string;
  auxiliaryRut?: string;
  auxiliaryName?: string;
  matchId?: string | null;
  matchGroup?: AccountMatch | null;
  /** Pareo parcial: la partida se muestra en fragmentos (lo pareado y lo que sigue abierto). */
  parcial?: boolean;
  origDebit?: number;
  origCredit?: number;
}

const MarcaPartida: React.FC<{ l: ExtVoucherLine; despues?: CompensadaDespues; clase: ClaseAuxiliar | null }> = ({ l, despues, clase }) => {
  if (!l.matchGroup && !despues) return null;
  const fecha = l.matchGroup ? fechaDelPareo(l.matchGroup) : despues!.fecha;
  const otros = l.matchGroup ? Array.from(new Set(l.matchGroup.matchedLines.filter(r => r.voucherId !== l.voucherId).map(r => r.voucherNumber))) : despues!.comprobantes;
  const con = otros.length ? ` con comprobante N° ${otros.join(', ')}` : '';
  return <MarcaCompensada letra={letraAuxiliar(clase, l.matchGroup ? l.matchGroup.creationMode === 'AUTOMATICO' : despues!.automatica)} tenue={fecha.slice(0, 7) !== (l.voucherDate || '').slice(0, 7)}
    texto={l.matchGroup ? undefined : `${despues!.completa ? '' : 'parte '}${fechaChile(fecha)}`}
    titulo={l.matchGroup ? `Compensada el ${fechaChile(fecha)}${con}` : `Abierta a la fecha consultada. ${despues!.completa ? 'Se compensó' : `Se compensaron $${despues!.monto.toLocaleString('es-CL')}`} el ${fechaChile(fecha)}${con}`} />;
};

export default function AnalisisCuentasView({
  studyId,
  company,
  accounts,
  vouchers,
  fiscalYears = [],
  auxiliaries = [],
  rcvDocuments = [],
  onVouchersUpdated,
  onOpenVoucher,
  costCenters = [],
  expenseItems = [],
  claseInicial = '',
  activa = true,
}: AnalisisCuentasViewProps) {
  // Vista restringida: solo las cuentas de Clientes, Proveedores, Honorarios, Personal u Otros ('' = todo el plan)
  const [claseVista, setClaseVista] = useState<ClaseAuxiliar | ''>(claseInicial);
  useEffect(() => { setClaseVista(claseInicial); }, [claseInicial]);
  // --- ESTADOS DE SELECCIÓN Y FILTRO DE CUENTA ---
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [accountTypeFilter, setAccountTypeFilter] = useState<'TODAS' | 'Activo' | 'Pasivo' | 'Patrimonio' | 'Ingreso' | 'Gasto'>('TODAS');
  const [searchTerm, setSearchTerm] = useState<string>('');
  // Análisis a una fecha de corte ('' = sin corte): una partida cuenta como compensada solo si su pareo ya existía a esa fecha
  const [fechaCorte, setFechaCorte] = useState<string>('');
  const [viewMode, setViewMode] = useState<'PENDIENTES' | 'CALZADAS' | 'TODAS'>('PENDIENTES');
  const [viewModeType, setViewModeType] = useState<'TRADITIONAL' | 'DYNAMIC_SPREADSHEET'>('TRADITIONAL');
  
  // --- FILTROS COMPLETOS DE PARTIDAS ---
  const [filterRut, setFilterRut] = useState<string>('TODOS');
  const [filterRutQuery, setFilterRutQuery] = useState<string>('');
  const [filterDoc, setFilterDoc] = useState<string>('');
  const [filterAmount, setFilterAmount] = useState<string>('');
  const [filterGloss, setFilterGloss] = useState<string>('');
  const [filterVoucherType, setFilterVoucherType] = useState<'TODOS' | 'Ingreso' | 'Egreso' | 'Traspaso'>('TODOS');
  const [filterVoucherNumber, setFilterVoucherNumber] = useState<string>('');
  const [filterMonth, setFilterMonth] = useState<string>('TODOS');
  const [filterDateFrom, setFilterDateFrom] = useState<string>('');
  const [filterDateTo, setFilterDateTo] = useState<string>('');
  const [filterOnlyMatchingAmounts, setFilterOnlyMatchingAmounts] = useState<boolean>(false);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState<boolean>(false);

  // Búsqueda específica e instantánea por tabla
  const [debitSearchQuery, setDebitSearchQuery] = useState<string>('');
  const [creditSearchQuery, setCreditSearchQuery] = useState<string>('');

  // Ordenamiento por columna
  const [debitSortBy, setDebitSortBy] = useState<'date' | 'voucher' | 'amount' | 'rut'>('date');
  const [debitSortDir, setDebitSortDir] = useState<'asc' | 'desc'>('asc');
  const [creditSortBy, setCreditSortBy] = useState<'date' | 'voucher' | 'amount' | 'rut'>('date');
  const [creditSortDir, setCreditSortDir] = useState<'asc' | 'desc'>('asc');

  // --- ESTADOS DE MATCHES Y FIRESTORE ---
  const [matchesGuardados, setMatches] = useState<AccountMatch[]>([]);
  const matches = useMemo(() => calcesVigentes(matchesGuardados, vouchers), [matchesGuardados, vouchers]);
  const [cierres, setCierres] = useState<CierreMensual[]>([]);
  const [loadingMatches, setLoadingMatches] = useState<boolean>(true);
  const [saveStatus, setSaveStatus] = useState<'SAVED' | 'SAVING' | 'ERROR' | 'IDLE'>('SAVED');

  // --- ESTADOS DE CALCE MANUAL ---
  const [selectedDebitKeys, setSelectedDebitKeys] = useState<string[]>([]);
  const [selectedCreditKeys, setSelectedCreditKeys] = useState<string[]>([]);
  const [matchNotes, setMatchNotes] = useState<string>('');

  // --- ESTADOS DE CALCE INTELIGENTE (SUGERENCIAS) ---
  const [isAutoMatching, setIsAutoMatching] = useState<boolean>(false);
  const [suggestedMatches, setSuggestedMatches] = useState<{
    id: string;
    debitLines: ExtVoucherLine[];
    creditLines: ExtVoucherLine[];
    totalAmount: number;
    rule: string;
    /** Compensación de todas las cuentas: nivel de seguridad y cuenta a la que se asocia el pareo. */
    nivel?: 'EXACTO' | 'SUGERENCIA';
    accountId?: string; accountCode?: string; accountName?: string;
    entreCuentas?: boolean;
  }[] | null>(null);

  // --- CARGAR MATCHES DESDE FIRESTORE ---
  const fetchMatches = useCallback(async () => {
    if (!studyId || !company.id) return;
    setLoadingMatches(true);
    try {
      const matchesRef = collection(db, 'studies', studyId, 'companies', company.id, 'accountMatches');
      const snap = await getDocs(matchesRef);
      const loaded: AccountMatch[] = [];
      snap.forEach(docSnap => {
        const data = docSnap.data() as AccountMatch;
        if (data.status !== 'DESCALZADO') {
          loaded.push({ ...data, id: docSnap.id });
        }
      });
      setMatches(loaded);
      const snapC = await getDocs(collection(db, 'studies', studyId, 'companies', company.id, 'analisisMensual'));
      setCierres(snapC.docs.map(d => ({ ...(d.data() as CierreMensual), id: d.id })));
    } catch (err) {
      console.error('Error cargando calces de cuentas:', err);
    } finally {
      setLoadingMatches(false);
    }
  }, [studyId, company.id]);

  // Al volver a la pestaña se releen: pudieron cambiar en Auxiliares, Cobranza o Nóminas
  useEffect(() => {
    if (activa) fetchMatches();
  }, [fetchMatches, activa]);

  // --- CUENTAS IMPUTABLES FILTRADAS ---
  const imputableAccounts = useMemo(() => {
    return accounts.filter(acc => {
      if (!acc.isImputable) return false;
      if (claseVista && !(esCuentaAuxiliar(acc) && claseAuxiliar(acc) === claseVista)) return false;
      if (accountTypeFilter !== 'TODAS' && acc.type !== accountTypeFilter) return false;
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        return acc.code.toLowerCase().includes(term) || acc.name.toLowerCase().includes(term);
      }
      return true;
    }).sort((a, b) => a.code.localeCompare(b.code));
  }, [accounts, accountTypeFilter, searchTerm, claseVista]);
  // Al restringir la vista, la cuenta elegida debe pertenecer a ella
  useEffect(() => {
    if (!claseVista || !selectedAccountId) return;
    const a = accounts.find(x => x.id === selectedAccountId);
    if (!a || !esCuentaAuxiliar(a) || claseAuxiliar(a) !== claseVista) setSelectedAccountId(imputableAccounts[0]?.id || '');
  }, [claseVista, selectedAccountId, accounts, imputableAccounts]);

  // Seleccionar automáticamente la primera cuenta útil o de análisis común al cargar
  useEffect(() => {
    if (!selectedAccountId && imputableAccounts.length > 0) {
      const priorityAcc = imputableAccounts.find(a => 
        a.code.startsWith('1103') || 
        a.name.toLowerCase().includes('iva') || 
        a.requiereConciliacionBancaria ||
        a.type === 'Activo' || 
        a.type === 'Pasivo'
      );
      setSelectedAccountId(priorityAcc ? priorityAcc.id : imputableAccounts[0].id);
    }
  }, [imputableAccounts, selectedAccountId]);

  const selectedAccount = useMemo(() => {
    return accounts.find(a => a.id === selectedAccountId);
  }, [accounts, selectedAccountId]);

  // --- COMPOSICIÓN DE LA CUENTA A LA FECHA (desde la última apertura; pareos vigentes al corte) ---
  const composicion = useMemo(() => {
    if (!selectedAccountId) return null;
    return componerCuenta({
      vouchers, matches, accountId: selectedAccountId,
      accountCode: selectedAccount?.code, accountName: selectedAccount?.name,
      corte: fechaCorte || undefined,
    });
  }, [selectedAccountId, selectedAccount, vouchers, matches, fechaCorte]);
  // Abiertas al corte que se compensaron después (factura de enero pagada en febrero)
  const despues = useMemo(() => (composicion && selectedAccountId
    ? compensadasDespues({ vouchers, matches, accountId: selectedAccountId, accountCode: selectedAccount?.code, accountName: selectedAccount?.name, corte: fechaCorte || undefined }, composicion)
    : new Map<string, CompensadaDespues>()), [composicion, vouchers, matches, selectedAccountId, selectedAccount, fechaCorte]);
  const despuesDe = (l: { voucherId: string; lineIndex: number; matchId?: string | null }) => (l.matchId ? undefined : despues.get(`${l.voucherId}_${l.lineIndex}`));
  const textoDespues = (l: ExtVoucherLine) => { const c = despuesDe(l); return c ? `${c.completa ? '' : `$${c.monto.toLocaleString('es-CL')} el `}${fechaChile(c.fecha)}${c.comprobantes.length ? ` (N° ${c.comprobantes.join(', ')})` : ''}` : ''; };
  const accountLines: ExtVoucherLine[] = useMemo(() => (composicion?.lineas || []) as ExtVoucherLine[], [composicion]);

  // --- TRABAJO MES A MES: estado de cada mes de la cuenta y marca de "mes compuesto" ---
  const [anioAnalisis, setAnioAnalisis] = useState<number>(new Date().getFullYear());
  const [verPanel, setVerPanel] = useState<boolean>(false);
  const mesesCuenta = useMemo(() => {
    if (!selectedAccount) return [] as { periodo: string; estado: EstadoMes; cierre?: CierreMensual }[];
    const hoyStr = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
    return Array.from({ length: 12 }, (_, i) => {
      const periodo = `${anioAnalisis}-${String(i + 1).padStart(2, '0')}`;
      if (`${periodo}-01` > hoyStr) return { periodo, estado: 'SIN_MOVIMIENTO' as EstadoMes };
      const cierre = cierres.find(c => c.id === idCierre(selectedAccount.id, periodo));
      const c = componerCuenta({ vouchers, matches, accountId: selectedAccount.id, accountCode: selectedAccount.code, accountName: selectedAccount.name, corte: finDeMes(periodo) });
      return { periodo, estado: estadoMes(c, cierre), cierre };
    });
  }, [selectedAccount, anioAnalisis, cierres, vouchers, matches]);
  const mesElegido = mesesCuenta.find(m => fechaCorte && finDeMes(m.periodo) === fechaCorte);
  const [guardandoMes, setGuardandoMes] = useState(false);
  const nombreMes = (periodo: string) => new Date(Number(periodo.slice(0, 4)), Number(periodo.slice(5, 7)) - 1, 1).toLocaleDateString('es-CL', { month: 'long', year: 'numeric' });

  const marcarMesCompuesto = async () => {
    if (!selectedAccount || !composicion || !mesElegido) return;
    const previosPendientes = mesesCuenta.filter(m => m.periodo < mesElegido.periodo && (m.estado === 'PENDIENTE' || m.estado === 'REVISAR'));
    const aviso = previosPendientes.length ? `\n\nOjo: ${previosPendientes.length} mes(es) anterior(es) siguen sin componer o para revisar.` : '';
    if (!window.confirm(`Marcar ${nombreMes(mesElegido.periodo)} como compuesto en ${selectedAccount.code} ${selectedAccount.name}.\n\nSaldo $${composicion.saldo.toLocaleString('es-CL')} = ${composicion.lineas.filter(l => !l.matchId).length} partida(s) abierta(s).${aviso}\n\n¿Continuar?`)) return;
    try {
      setGuardandoMes(true);
      const cierre = armarCierre(composicion, selectedAccount, mesElegido.periodo, auth.currentUser?.email || '', new Date().toISOString());
      await setDoc(doc(db, 'studies', studyId, 'companies', company.id, 'analisisMensual', cierre.id), cierre);
      setCierres(prev => [...prev.filter(c => c.id !== cierre.id), cierre]);
      logAuditEvent({ userId: auth.currentUser?.uid || 'user', userEmail: auth.currentUser?.email || '', studyId, companyId: company.id, action: 'MODIFICAR', module: 'ANALISIS_CUENTAS', details: `Mes ${cierre.periodo} compuesto en ${selectedAccount.code}: saldo $${cierre.saldo.toLocaleString('es-CL')} en ${cierre.partidas} partidas` } as any);
    } catch (err: any) {
      alert('No se marcó el mes: ' + (err?.message || err));
    } finally {
      setGuardandoMes(false);
    }
  };

  const reabrirMes = async () => {
    if (!selectedAccount || !mesElegido?.cierre) return;
    if (!window.confirm(`Reabrir ${nombreMes(mesElegido.periodo)} en ${selectedAccount.code}? Se quita la marca de mes compuesto (los pareos no se tocan).`)) return;
    try {
      setGuardandoMes(true);
      await deleteDoc(doc(db, 'studies', studyId, 'companies', company.id, 'analisisMensual', mesElegido.cierre.id));
      setCierres(prev => prev.filter(c => c.id !== mesElegido.cierre!.id));
      logAuditEvent({ userId: auth.currentUser?.uid || 'user', userEmail: auth.currentUser?.email || '', studyId, companyId: company.id, action: 'MODIFICAR', module: 'ANALISIS_CUENTAS', details: `Mes ${mesElegido.periodo} reabierto en ${selectedAccount.code}` } as any);
    } catch (err: any) {
      alert('No se reabrió el mes: ' + (err?.message || err));
    } finally {
      setGuardandoMes(false);
    }
  };

  const panelCuentas = useMemo(() => {
    if (!verPanel) return [];
    const hoy = new Date();
    const hastaMes = anioAnalisis < hoy.getFullYear() ? 12 : hoy.getMonth() + 1;
    return resumenCuentas({ vouchers, matches, accounts, cierres, anio: anioAnalisis, hastaMes });
  }, [verPanel, vouchers, matches, accounts, cierres, anioAnalisis]);

  // Cuánto de cada partida ya está pareado (incluye pareos posteriores a la fecha de corte): evita parear dos veces lo mismo
  const pareadoTotales = useMemo(() => pareadoPorLinea(matches), [matches]);
  const lineaYaPareada = (l: ExtVoucherLine): boolean => {
    const u = pareadoTotales.get(`${l.voucherId}_${l.lineIndex}`);
    if (!u) return false;
    return u.debit + l.debit > (l.origDebit ?? l.debit) + 0.5 || u.credit + l.credit > (l.origCredit ?? l.credit) + 0.5;
  };

  // --- LISTA DE RUTS / AUXILIARES PRESENTES EN ESTA CUENTA ---
  const accountRutsList = useMemo(() => {
    const map = new Map<string, { rut: string; name: string; debitTotal: number; creditTotal: number; count: number; pendingCount: number }>();
    accountLines.forEach(l => {
      const rut = (l.auxiliaryRut || '').trim();
      if (rut) {
        const existing = map.get(rut) || { rut, name: l.auxiliaryName || rut, debitTotal: 0, creditTotal: 0, count: 0, pendingCount: 0 };
        existing.debitTotal += l.debit;
        existing.creditTotal += l.credit;
        existing.count += 1;
        if (!l.matchId) existing.pendingCount += 1;
        if ((!existing.name || existing.name === rut) && l.auxiliaryName) {
          existing.name = l.auxiliaryName;
        }
        map.set(rut, existing);
      }
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [accountLines]);

  // --- DETECCIÓN DE COMPROBANTES DE TRASPASO / COMPENSACIÓN INTERNA PENDIENTES ---
  const pendingIntraVouchers = useMemo(() => {
    const map = new Map<string, { debits: ExtVoucherLine[]; credits: ExtVoucherLine[]; voucherNumber: number; gloss: string; totalAmount: number }>();
    accountLines.filter(l => !l.matchId).forEach(l => {
      const existing = map.get(l.voucherId) || { debits: [], credits: [], voucherNumber: l.voucherNumber, gloss: l.gloss, totalAmount: 0 };
      if (l.debit > 0) existing.debits.push(l);
      if (l.credit > 0) existing.credits.push(l);
      map.set(l.voucherId, existing);
    });

    const list: { voucherId: string; debits: ExtVoucherLine[]; credits: ExtVoucherLine[]; voucherNumber: number; gloss: string; totalAmount: number }[] = [];
    map.forEach((data, vId) => {
      if (data.debits.length > 0 && data.credits.length > 0) {
        const sumD = data.debits.reduce((acc, curr) => acc + curr.debit, 0);
        const sumC = data.credits.reduce((acc, curr) => acc + curr.credit, 0);
        if (sumD === sumC && sumD > 0) {
          list.push({ ...data, voucherId: vId, totalAmount: sumD });
        }
      }
    });
    return list;
  }, [accountLines]);

  const handleApplyAllIntraVouchers = async () => {
    if (pendingIntraVouchers.length === 0 || !selectedAccount) return;
    const formattedSuggestions = pendingIntraVouchers.map(v => ({
      id: `sug_vch_${v.voucherId}_${Date.now()}`,
      debitLines: v.debits,
      creditLines: v.credits,
      totalAmount: v.totalAmount,
      rule: `Comprobante de Traspaso / Compensación Vch #${v.voucherNumber} (${v.gloss || 'Compensación NC vs Factura'})`
    }));
    await handleApplySuggestedMatches(formattedSuggestions);
  };

  // --- MONTOS RECURRENTES PARA FILTRADO DE CALCES EXACTOS ---
  const pendingDebitAmounts = useMemo(() => {
    const set = new Set<number>();
    accountLines.filter(l => !l.matchId && l.debit > 0).forEach(l => set.add(l.debit));
    return set;
  }, [accountLines]);

  const pendingCreditAmounts = useMemo(() => {
    const set = new Set<number>();
    accountLines.filter(l => !l.matchId && l.credit > 0).forEach(l => set.add(l.credit));
    return set;
  }, [accountLines]);

  // --- LÍNEAS FILTRADAS SEGÚN VIEW MODE Y FILTROS GLOBALES ---
  const displayedLines = useMemo(() => {
    let list = accountLines;

    if (viewMode === 'PENDIENTES') {
      list = list.filter(l => !l.matchId);
    } else if (viewMode === 'CALZADAS') {
      list = list.filter(l => !!l.matchId);
    }

    // Filtro por RUT del dropdown
    if (filterRut !== 'TODOS') {
      if (filterRut === '__CON_RUT__') {
        list = list.filter(l => !!(l.auxiliaryRut || '').trim());
      } else if (filterRut === '__SIN_RUT__') {
        list = list.filter(l => !(l.auxiliaryRut || '').trim());
      } else {
        list = list.filter(l => (l.auxiliaryRut || '').trim().toLowerCase() === filterRut.trim().toLowerCase());
      }
    }

    // Filtro por RUT Query (texto libre)
    if (filterRutQuery.trim()) {
      const q = filterRutQuery.toLowerCase().trim();
      list = list.filter(l => 
        (l.auxiliaryRut || '').toLowerCase().includes(q) ||
        (l.auxiliaryName || '').toLowerCase().includes(q)
      );
    }

    // Filtro por Documento / Folio
    if (filterDoc.trim()) {
      const qDoc = filterDoc.toLowerCase().trim().replace(/^#/, '');
      list = list.filter(l => 
        (l.documentRef || '').toLowerCase().includes(qDoc) ||
        l.gloss.toLowerCase().includes(qDoc)
      );
    }

    // Filtro por Tipo de Comprobante
    if (filterVoucherType !== 'TODOS') {
      list = list.filter(l => l.voucherType === filterVoucherType);
    }

    // Filtro por N° Comprobante
    if (filterVoucherNumber.trim()) {
      const vNumQ = filterVoucherNumber.trim().replace(/^#/, '');
      list = list.filter(l => String(l.voucherNumber).includes(vNumQ));
    }

    // Filtro por Monto
    if (filterAmount.trim()) {
      const cleanAmt = filterAmount.replace(/[^0-9]/g, '');
      if (cleanAmt) {
        const numAmt = Number(cleanAmt);
        list = list.filter(l => 
          l.debit === numAmt || 
          l.credit === numAmt || 
          String(l.debit).includes(cleanAmt) || 
          String(l.credit).includes(cleanAmt)
        );
      }
    }

    // Filtro: Sólo partidas que tienen un monto idéntico en el lado contrario
    if (filterOnlyMatchingAmounts) {
      list = list.filter(l => {
        if (l.debit > 0) return pendingCreditAmounts.has(l.debit);
        if (l.credit > 0) return pendingDebitAmounts.has(l.credit);
        return false;
      });
    }

    // Filtro por Glosa General
    if (filterGloss.trim()) {
      const qGloss = filterGloss.toLowerCase().trim();
      list = list.filter(l => 
        l.gloss.toLowerCase().includes(qGloss) ||
        String(l.voucherNumber).includes(qGloss) ||
        (l.auxiliaryName || '').toLowerCase().includes(qGloss)
      );
    }

    // Filtro por Mes
    if (filterMonth !== 'TODOS') {
      list = list.filter(l => 
        (l.voucherPeriod || '').endsWith(`-${filterMonth}`) || 
        (l.voucherDate || '').slice(5, 7) === filterMonth
      );
    }

    // Filtro por Rango de Fechas
    if (filterDateFrom) {
      list = list.filter(l => l.voucherDate >= filterDateFrom);
    }
    if (filterDateTo) {
      list = list.filter(l => l.voucherDate <= filterDateTo);
    }

    return list;
  }, [
    accountLines, 
    viewMode, 
    filterRut, 
    filterRutQuery, 
    filterDoc, 
    filterVoucherType, 
    filterVoucherNumber, 
    filterAmount, 
    filterOnlyMatchingAmounts, 
    filterGloss, 
    filterMonth, 
    filterDateFrom, 
    filterDateTo, 
    pendingDebitAmounts, 
    pendingCreditAmounts
  ]);

  // Dividir líneas mostradas en Cargos (Debes) y Abonos (Haberes) con ordenamiento y búsqueda por columna
  const debitLines = useMemo(() => {
    let list = displayedLines.filter(l => l.debit > 0);
    if (debitSearchQuery.trim()) {
      const q = debitSearchQuery.toLowerCase().trim();
      list = list.filter(l => 
        String(l.voucherNumber).includes(q) ||
        l.gloss.toLowerCase().includes(q) ||
        (l.auxiliaryRut || '').toLowerCase().includes(q) ||
        (l.auxiliaryName || '').toLowerCase().includes(q) ||
        (l.documentRef || '').toLowerCase().includes(q) ||
        String(l.debit).includes(q.replace(/[^0-9]/g, ''))
      );
    }

    return list.sort((a, b) => {
      let comp = 0;
      if (debitSortBy === 'date') comp = (a.voucherDate || '').localeCompare(b.voucherDate || '');
      else if (debitSortBy === 'voucher') comp = a.voucherNumber - b.voucherNumber;
      else if (debitSortBy === 'amount') comp = a.debit - b.debit;
      else if (debitSortBy === 'rut') comp = (a.auxiliaryRut || '').localeCompare(b.auxiliaryRut || '');
      return debitSortDir === 'asc' ? comp : -comp;
    });
  }, [displayedLines, debitSearchQuery, debitSortBy, debitSortDir]);

  const creditLines = useMemo(() => {
    let list = displayedLines.filter(l => l.credit > 0);
    if (creditSearchQuery.trim()) {
      const q = creditSearchQuery.toLowerCase().trim();
      list = list.filter(l => 
        String(l.voucherNumber).includes(q) ||
        l.gloss.toLowerCase().includes(q) ||
        (l.auxiliaryRut || '').toLowerCase().includes(q) ||
        (l.auxiliaryName || '').toLowerCase().includes(q) ||
        (l.documentRef || '').toLowerCase().includes(q) ||
        String(l.credit).includes(q.replace(/[^0-9]/g, ''))
      );
    }

    return list.sort((a, b) => {
      let comp = 0;
      if (creditSortBy === 'date') comp = (a.voucherDate || '').localeCompare(b.voucherDate || '');
      else if (creditSortBy === 'voucher') comp = a.voucherNumber - b.voucherNumber;
      else if (creditSortBy === 'amount') comp = a.credit - b.credit;
      else if (creditSortBy === 'rut') comp = (a.auxiliaryRut || '').localeCompare(b.auxiliaryRut || '');
      return creditSortDir === 'asc' ? comp : -comp;
    });
  }, [displayedLines, creditSearchQuery, creditSortBy, creditSortDir]);

  // Conteo de filtros activos
  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (filterRut !== 'TODOS') count++;
    if (filterRutQuery.trim()) count++;
    if (filterDoc.trim()) count++;
    if (filterAmount.trim()) count++;
    if (filterGloss.trim()) count++;
    if (filterVoucherType !== 'TODOS') count++;
    if (filterVoucherNumber.trim()) count++;
    if (filterMonth !== 'TODOS') count++;
    if (filterDateFrom) count++;
    if (filterDateTo) count++;
    if (filterOnlyMatchingAmounts) count++;
    if (debitSearchQuery.trim()) count++;
    if (creditSearchQuery.trim()) count++;
    return count;
  }, [
    filterRut, filterRutQuery, filterDoc, filterAmount, filterGloss, 
    filterVoucherType, filterVoucherNumber, filterMonth, filterDateFrom, 
    filterDateTo, filterOnlyMatchingAmounts, debitSearchQuery, creditSearchQuery
  ]);

  const resetAllFilters = () => {
    setFilterRut('TODOS');
    setFilterRutQuery('');
    setFilterDoc('');
    setFilterAmount('');
    setFilterGloss('');
    setFilterVoucherType('TODOS');
    setFilterVoucherNumber('');
    setFilterMonth('TODOS');
    setFilterDateFrom('');
    setFilterDateTo('');
    setFilterOnlyMatchingAmounts(false);
    setDebitSearchQuery('');
    setCreditSearchQuery('');
  };

  // --- ACCIÓN RÁPIDA: PAREAR CONTRAPARTIDA POR MONTO (1-CLIC) ---
  const handleQuickMatchLine = (line: ExtVoucherLine) => {
    const isDebit = line.debit > 0;
    const targetAmount = isDebit ? line.debit : line.credit;
    
    // Buscar contraparte idéntica
    const oppositeList = accountLines.filter(l => !l.matchId && (isDebit ? l.credit === targetAmount : l.debit === targetAmount));

    if (oppositeList.length === 0) {
      // Filtrar el monto para que el usuario explore
      setFilterAmount(String(targetAmount));
      return;
    }

    // Si hay una coincidencia con el mismo RUT o única, seleccionarla inmediatamente
    const sameRutMatch = oppositeList.find(l => line.auxiliaryRut && l.auxiliaryRut === line.auxiliaryRut);
    const counterpart = sameRutMatch || (oppositeList.length === 1 ? oppositeList[0] : null);

    if (isDebit) {
      setSelectedDebitKeys([line.key]);
      if (counterpart) {
        setSelectedCreditKeys([counterpart.key]);
      } else {
        // Filtrar la tabla de créditos por este monto
        setCreditSearchQuery(String(targetAmount));
      }
    } else {
      setSelectedCreditKeys([line.key]);
      if (counterpart) {
        setSelectedDebitKeys([counterpart.key]);
      } else {
        // Filtrar la tabla de débitos por este monto
        setDebitSearchQuery(String(targetAmount));
      }
    }
  };

  // Seleccionar todas las partidas de un RUT
  const handleSelectRutLines = (rut: string) => {
    if (!rut) return;
    const debits = accountLines.filter(l => !l.matchId && l.debit > 0 && l.auxiliaryRut === rut).map(l => l.key);
    const credits = accountLines.filter(l => !l.matchId && l.credit > 0 && l.auxiliaryRut === rut).map(l => l.key);
    setSelectedDebitKeys(debits);
    setSelectedCreditKeys(credits);
    setFilterRut(rut);
  };

  // Seleccionar todas las visibles
  // Funciona como interruptor: si ya están todas las visibles marcadas, las desmarca
  const visiblesDe = (side: 'debit' | 'credit') => (side === 'debit' ? debitLines : creditLines).filter(l => !l.matchId).map(l => l.key);
  const todasVisiblesMarcadas = (side: 'debit' | 'credit') => {
    const vis = visiblesDe(side); const sel = new Set(side === 'debit' ? selectedDebitKeys : selectedCreditKeys);
    return vis.length > 0 && vis.every(k => sel.has(k));
  };
  const handleSelectAllVisible = (side: 'debit' | 'credit' | 'both') => {
    for (const lado of (side === 'both' ? ['debit', 'credit'] : [side]) as ('debit' | 'credit')[]) {
      const vis = visiblesDe(lado);
      const setter = lado === 'debit' ? setSelectedDebitKeys : setSelectedCreditKeys;
      if (todasVisiblesMarcadas(lado)) setter(prev => prev.filter(k => !vis.includes(k)));
      else setter(prev => Array.from(new Set([...prev, ...vis])));
    }
  };

  // --- KPIS Y MÉTRICAS DE LA CUENTA ---
  const accountStats = useMemo(() => {
    let totalDebit = 0;
    let totalCredit = 0;
    let pendingDebit = 0;
    let pendingCredit = 0;
    let matchedDebit = 0;
    let matchedCredit = 0;

    accountLines.forEach(l => {
      totalDebit += l.debit;
      totalCredit += l.credit;
      if (l.matchId) {
        matchedDebit += l.debit;
        matchedCredit += l.credit;
      } else {
        pendingDebit += l.debit;
        pendingCredit += l.credit;
      }
    });

    const netLedgerBalance = totalDebit - totalCredit;
    const netPendingBalance = pendingDebit - pendingCredit;
    const totalMatchedAmount = (matchedDebit + matchedCredit) / 2;
    const matchPercentage = (totalDebit + totalCredit) > 0 
      ? Math.round(((matchedDebit + matchedCredit) / (totalDebit + totalCredit)) * 100) 
      : 100;

    return {
      totalLinesCount: accountLines.length,
      pendingCount: accountLines.filter(l => !l.matchId).length,
      matchedCount: accountLines.filter(l => !!l.matchId).length,
      totalDebit,
      totalCredit,
      netLedgerBalance,
      pendingDebit,
      pendingCredit,
      netPendingBalance,
      totalMatchedAmount,
      matchPercentage
    };
  }, [accountLines]);

  // --- COMPENSAR CON OTRAS CUENTAS: partidas abiertas de las cuentas agregadas ---
  const [cuentasExtra, setCuentasExtra] = useState<string[]>([]);
  const [cuentaPorAgregar, setCuentaPorAgregar] = useState<string>('');
  const [buscarExtra, setBuscarExtra] = useState<Record<string, string>>({});
  useEffect(() => { setCuentasExtra(prev => prev.filter(id => id !== selectedAccountId)); }, [selectedAccountId]);
  const lineasExtra = useMemo(() => {
    const out: Record<string, ExtVoucherLine[]> = {};
    for (const id of cuentasExtra) {
      const acc = accounts.find(a => a.id === id);
      if (!acc) continue;
      const c = componerCuenta({ vouchers, matches, accountId: id, accountCode: acc.code, accountName: acc.name });
      out[id] = ((c?.lineas || []) as ExtVoucherLine[]).filter(l => !l.matchId);
    }
    return out;
  }, [cuentasExtra, accounts, vouchers, matches]);
  const todasLasLineas = useMemo(() => [...accountLines, ...Object.values(lineasExtra).flat()], [accountLines, lineasExtra]);

  // --- CÁLCULO DINÁMICO DE SELECCIÓN MANUAL ---
  const selectionMath = useMemo(() => {
    let sumDebits = 0;
    let sumCredits = 0;

    const selectedDebitsList = todasLasLineas.filter(l => selectedDebitKeys.includes(l.key) && l.debit > 0);
    const selectedCreditsList = todasLasLineas.filter(l => selectedCreditKeys.includes(l.key) && l.credit > 0);

    selectedDebitsList.forEach(l => { sumDebits += l.debit; });
    selectedCreditsList.forEach(l => { sumCredits += l.credit; });

    const diff = Math.abs(sumDebits - sumCredits);
    const isMatchedPair = (selectedDebitKeys.length > 0 || selectedCreditKeys.length > 0) && diff === 0 && sumDebits > 0;

    return {
      sumDebits,
      sumCredits,
      diff,
      isMatchedPair,
      selectedDebitsCount: selectedDebitKeys.length,
      selectedCreditsCount: selectedCreditKeys.length,
      selectedDebitsList,
      selectedCreditsList
    };
  }, [todasLasLineas, selectedDebitKeys, selectedCreditKeys]);

  // --- COMPENSAR: solo marcar (misma cuenta y RUT) o comprobante (otro RUT / otra cuenta / diferencia) ---
  type FilaDif = { id: string; accountId: string; lado: 'D' | 'H'; monto: string; rut: string; centro: string; item: string; glosa: string };
  const [filasDif, setFilasDif] = useState<FilaDif[]>([]);
  const [fechaComp, setFechaComp] = useState<string>('');
  const partidasSel: PartidaCompensar[] = useMemo(() => [...selectionMath.selectedDebitsList, ...selectionMath.selectedCreditsList].map(l => ({
    key: l.key, voucherId: l.voucherId, lineIndex: l.lineIndex, voucherNumber: l.voucherNumber, voucherDate: l.voucherDate,
    accountId: l.accountId, accountCode: l.accountCode, accountName: l.accountName, debit: l.debit, credit: l.credit,
    gloss: l.gloss, documentRef: l.documentRef, auxiliaryRut: l.auxiliaryRut, auxiliaryName: l.auxiliaryName,
  })), [selectionMath]);
  const fechaPropuesta = useMemo(() => partidasSel.reduce((mx, p) => ((p.voucherDate || '') > mx ? (p.voucherDate || '') : mx), ''), [partidasSel]);
  useEffect(() => { setFechaComp(fechaPropuesta.slice(0, 10)); }, [fechaPropuesta]);
  const manualesComp: LineaComp[] = useMemo(() => filasDif.filter(f => f.accountId && Number(f.monto) > 0).map(f => {
    const a = accounts.find(x => x.id === f.accountId)!;
    const aux = auxiliaries.find(x => x.rut === f.rut);
    const m = Math.round(Number(f.monto));
    return {
      accountId: a.id, accountCode: a.code, accountName: a.name,
      debit: f.lado === 'D' ? m : 0, credit: f.lado === 'H' ? m : 0, gloss: f.glosa.trim(),
      ...(f.rut ? { auxiliaryRut: f.rut, auxiliaryName: aux?.name || '' } : {}),
      ...(f.centro ? { costCenter: f.centro } : {}),
      ...(f.item ? { expenseItem: f.item } : {}),
    };
  }), [filasDif, accounts, auxiliaries]);
  const glosaComp = (matchNotes.trim() || 'Compensación de partidas').slice(0, 120);
  const lineaOriginal = useCallback((p: PartidaCompensar) => {
    const v = vouchers.find(x => x.id === p.voucherId);
    return v?.lines?.[p.lineIndex] as any;
  }, [vouchers]);
  const planComp = useMemo(
    () => planCompensacion(partidasSel, accounts as any, lineaOriginal, manualesComp, glosaComp),
    [partidasSel, accounts, lineaOriginal, manualesComp, glosaComp]
  );
  // Si queda diferencia, se propone una línea con la cuenta usada la última vez para esta cuenta
  const agregarFilaDif = () => {
    const falta = planComp.falta;
    setFilasDif(prev => [...prev, {
      id: Math.random().toString(36).slice(2), accountId: '', lado: falta >= 0 ? 'D' : 'H',
      monto: String(Math.abs(falta) || ''), rut: '', centro: '', item: '', glosa: '',
    }]);
  };
  const puedeCompensar = partidasSel.length > 0 && selectionMath.sumDebits + selectionMath.sumCredits > 0
    && (planComp.modo === 'SOLO_MARCAR' || planComp.falta === 0)
    && filasDif.every(f => !f.accountId || Number(f.monto) > 0);

  const handleCompensar = async () => {
    if (!puedeCompensar) return;
    const repetida = partidasSel.find(p => { const l = todasLasLineas.find(x => x.key === p.key); return l && lineaYaPareada(l); });
    if (repetida) { window.alert(`La partida del comprobante #${repetida.voucherNumber} ya fue compensada con una fecha posterior. Quita la fecha de corte y revisa ese pareo.`); return; }
    if (planComp.modo === 'SOLO_MARCAR') {
      const cuenta = accounts.find(a => a.id === partidasSel[0].accountId);
      return handleCreateManualMatch(cuenta);
    }
    // Comprobante de compensación
    const fecha = fechaComp || fechaPropuesta.slice(0, 10);
    const periodo = fecha.slice(0, 7);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) { window.alert('Indica la fecha del comprobante de compensación.'); return; }
    if (fiscalYears && fiscalYears.length > 0 && !getAllOpenPeriods(fiscalYears).some(p => p.period === periodo)) {
      window.alert(`El período ${periodo} está cerrado: ábrelo en Configuraciones o elige otra fecha.`);
      return;
    }
    const resumen = planComp.pareos.map(pp => { const a = accounts.find(x => x.id === pp.accountId); return `${a?.code} ${a?.name}: ${pp.partidas.length} partida(s)`; }).join('\n');
    if (!window.confirm(`Se generará un comprobante de compensación (Traspaso) del ${fecha.split('-').reverse().join('/')} con ${planComp.lineas.length} línea(s):\n\n${resumen}${manualesComp.length ? `\nDiferencia: ${manualesComp.length} línea(s) que registraste` : ''}\n\nCada partida queda compensada con su línea de reverso. ¿Continuar?`)) return;
    setSaveStatus('SAVING');
    try {
      const ahora = new Date().toISOString();
      const uid = auth.currentUser?.uid || 'sistema';
      const email = auth.currentUser?.email || '';
      const base = `match_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      const refDe = (p: PartidaCompensar): MatchedLineRef => {
        const l = todasLasLineas.find(x => x.key === p.key)!;
        return { voucherId: l.voucherId, voucherNumber: l.voucherNumber, voucherDate: l.voucherDate, voucherPeriod: l.voucherPeriod,
          lineIndex: l.lineIndex, accountId: l.accountId, accountCode: l.accountCode, debit: l.debit, credit: l.credit,
          gloss: l.gloss, documentRef: l.documentRef, auxiliaryRut: l.auxiliaryRut, auxiliaryName: l.auxiliaryName };
      };
      const armar = (pp: typeof planComp.pareos[number], i: number) => (vid: string, numero: number): AccountMatch => {
        const a = accounts.find(x => x.id === pp.accountId)!;
        const nuevas: MatchedLineRef[] = pp.indicesNuevas.map(ix => {
          const ln = planComp.lineas[ix];
          return { voucherId: vid, voucherNumber: numero, voucherDate: fecha, voucherPeriod: periodo, lineIndex: ix,
            accountId: ln.accountId, accountCode: ln.accountCode, debit: ln.debit, credit: ln.credit, gloss: ln.gloss,
            documentRef: ln.documentRef, auxiliaryRut: ln.auxiliaryRut, auxiliaryName: ln.auxiliaryName } as MatchedLineRef;
        });
        const total = pp.partidas.reduce((t, p) => t + p.debit, 0) + nuevas.reduce((t, n) => t + n.debit, 0);
        return {
          id: `${base}_${i}`, accountId: a.id, accountCode: a.code, accountName: a.name,
          matchedLines: [...pp.partidas.map(refDe), ...nuevas], totalAmount: total,
          matchDate: ahora, fechaPareo: fecha, matchedBy: email || 'Usuario Contable',
          notes: glosaComp, creationMode: 'MANUAL', status: 'CALZADO',
        };
      };
      const reg = await registrarAsiento({ studyId, companyId: company.id, maxNumeroLocal: vouchers.reduce((m, v) => Math.max(m, v.voucherNumber || 0), 0) }, {
        comprobante: {
          date: fecha, period: periodo, type: 'Traspaso', gloss: glosaComp,
          lines: planComp.lineas as any, status: 'Valido', origin: 'COMPENSACION', creationMode: 'SISTEMA' as any,
          createdBy: uid, createdByUserEmail: email, createdAt: ahora, lastModifiedBy: uid, lastModifiedAt: ahora,
        } as any,
        crear: planComp.pareos.map((pp, i) => ({ coleccion: 'accountMatches', id: `${base}_${i}`, datos: armar(pp, i) })),
      });
      const nuevos = planComp.pareos.map((pp, i) => armar(pp, i)(reg.id, reg.voucherNumber));
      setMatches(prev => [...prev, ...nuevos]);
      setSelectedDebitKeys([]); setSelectedCreditKeys([]); setMatchNotes(''); setFilasDif([]);
      setSaveStatus('SAVED');
      onVouchersUpdated?.();
      logAuditEvent({ userId: uid, userEmail: email, studyId, companyId: company.id, action: 'CONTABILIZAR', module: 'PLAN_CUENTAS',
        details: `Compensación con comprobante #${reg.voucherNumber}: ${partidasSel.length} partidas en ${planComp.pareos.length} cuenta(s)${manualesComp.length ? `, diferencia en ${manualesComp.length} línea(s)` : ''}` } as any);
      window.alert(`Compensación registrada en el comprobante N° ${reg.voucherNumber}.`);
    } catch (err: any) {
      console.error('Error al compensar:', err);
      setSaveStatus('ERROR');
      alert(`No se registró la compensación: ${err?.message || err}`);
    }
  };

  // --- PAREO PARCIAL: se parea hasta el monto menor (el lado mayor, de la partida más antigua a la más nueva) y el resto queda abierto ---
  const repartoSel = useMemo(
    () => repartoParcial(selectionMath.selectedDebitsList, selectionMath.selectedCreditsList),
    [selectionMath.selectedDebitsList, selectionMath.selectedCreditsList]
  );
  const puedeParcial = selectionMath.diff > 0 && selectionMath.selectedDebitsList.length > 0 && selectionMath.selectedCreditsList.length > 0 && repartoSel.monto > 0
    && planComp.grupos <= 1 && filasDif.length === 0 && partidasSel.every(p => p.accountId === selectedAccountId); // el pareo parcial es dentro de una misma cuenta y RUT

  const handlePartialMatch = async () => {
    if (!puedeParcial || !selectedAccount) return;
    const seleccion = [...selectionMath.selectedDebitsList, ...selectionMath.selectedCreditsList];
    if (seleccion.some(l => lineaYaPareada(l))) {
      window.alert('Alguna partida ya fue compensada con una fecha posterior. Quita la fecha de corte y revisa el pareo anterior.');
      return;
    }
    const montoPor = new Map<string, number>();
    [...repartoSel.debitos, ...repartoSel.creditos].forEach(a => montoPor.set(a.key, a.monto));
    const refs: MatchedLineRef[] = seleccion
      .filter(l => montoPor.has(l.key))
      .map(l => ({
        voucherId: l.voucherId, voucherNumber: l.voucherNumber, voucherDate: l.voucherDate, voucherPeriod: l.voucherPeriod,
        lineIndex: l.lineIndex, accountId: l.accountId, accountCode: l.accountCode,
        debit: l.debit > 0 ? montoPor.get(l.key)! : 0, credit: l.credit > 0 ? montoPor.get(l.key)! : 0,
        gloss: l.gloss, documentRef: l.documentRef, auxiliaryRut: l.auxiliaryRut, auxiliaryName: l.auxiliaryName,
      }));
    setSaveStatus('SAVING');
    try {
      const matchId = `match_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      const ahora = new Date().toISOString();
      const nuevo: AccountMatch = {
        id: matchId, accountId: selectedAccount.id, accountCode: selectedAccount.code, accountName: selectedAccount.name,
        matchedLines: refs,
        totalAmount: repartoSel.monto,
        matchDate: ahora,
        fechaPareo: refs.reduce((mx, l) => ((l.voucherDate || '') > mx ? (l.voucherDate || '') : mx), ''),
        matchedBy: auth.currentUser?.email || 'Usuario Contable',
        notes: matchNotes.trim() || `Pareo parcial por $${Math.round(repartoSel.monto).toLocaleString('es-CL')}`,
        creationMode: 'MANUAL', status: 'CALZADO',
      };
      await setDoc(doc(db, 'studies', studyId, 'companies', company.id, 'accountMatches', matchId), nuevo);
      setMatches(prev => [...prev, nuevo]);
      setSelectedDebitKeys([]); setSelectedCreditKeys([]); setMatchNotes('');
      setSaveStatus('SAVED');
      logAuditEvent({
        userId: auth.currentUser?.uid || 'user', userEmail: auth.currentUser?.email || 'usuario@gestok.cl', studyId, companyId: company.id,
        action: 'CONTABILIZAR', module: 'PLAN_CUENTAS',
        details: `Pareo parcial en ${selectedAccount.code} por $${Math.round(repartoSel.monto).toLocaleString('es-CL')} (${refs.length} líneas; resto abierto cargos $${Math.round(repartoSel.restoDebitos)} / abonos $${Math.round(repartoSel.restoCreditos)})`,
      } as any);
    } catch (err) {
      console.error('Error al guardar pareo parcial:', err);
      setSaveStatus('ERROR');
    }
  };

  // --- POSICIONES POR IDENTIFICADOR (ej: cada fondo mutuo, cada folio) ---
  const [verPosiciones, setVerPosiciones] = useState<boolean>(true);
  const posiciones = useMemo(() => {
    const m = new Map<string, { id: string; cargos: number; abonos: number; abierto: number; n: number }>();
    accountLines.forEach(l => {
      const id = (l.documentRef || '').trim() || '(sin identificador)';
      const p = m.get(id) || { id, cargos: 0, abonos: 0, abierto: 0, n: 0 };
      p.cargos += l.debit; p.abonos += l.credit; p.n += 1;
      if (!l.matchId) p.abierto += l.debit - l.credit;
      m.set(id, p);
    });
    return Array.from(m.values()).sort((a, b) => a.id.localeCompare(b.id));
  }, [accountLines]);
  const hayIdentificadores = posiciones.some(p => p.id !== '(sin identificador)');

  // --- GUARDAR CALCE MANUAL ---
  const handleCreateManualMatch = async (cuentaPareo?: ChartOfAccount) => {
    const selectedAccount = cuentaPareo || accounts.find(a => a.id === selectedAccountId);
    if (!selectionMath.isMatchedPair || !selectedAccount) return;

    // Con fecha de corte activa hay partidas que se ven abiertas pero ya fueron compensadas después: no se pueden parear dos veces
    const repetida = [...selectionMath.selectedDebitsList, ...selectionMath.selectedCreditsList].find(l => lineaYaPareada(l));
    if (repetida) {
      window.alert(`La partida del comprobante #${repetida.voucherNumber} ya fue compensada con una fecha posterior. Quita la fecha de corte y deshaz ese pareo si quieres rehacerlo.`);
      return;
    }

    setSaveStatus('SAVING');
    try {
      const matchId = `match_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      const matchedLinesRef: MatchedLineRef[] = [
        ...selectionMath.selectedDebitsList.map(l => ({
          voucherId: l.voucherId,
          voucherNumber: l.voucherNumber,
          voucherDate: l.voucherDate,
          voucherPeriod: l.voucherPeriod,
          lineIndex: l.lineIndex,
          accountId: l.accountId,
          accountCode: l.accountCode,
          debit: l.debit,
          credit: l.credit,
          gloss: l.gloss,
          documentRef: l.documentRef,
          auxiliaryRut: l.auxiliaryRut,
          auxiliaryName: l.auxiliaryName
        })),
        ...selectionMath.selectedCreditsList.map(l => ({
          voucherId: l.voucherId,
          voucherNumber: l.voucherNumber,
          voucherDate: l.voucherDate,
          voucherPeriod: l.voucherPeriod,
          lineIndex: l.lineIndex,
          accountId: l.accountId,
          accountCode: l.accountCode,
          debit: l.debit,
          credit: l.credit,
          gloss: l.gloss,
          documentRef: l.documentRef,
          auxiliaryRut: l.auxiliaryRut,
          auxiliaryName: l.auxiliaryName
        }))
      ];

      const newMatch: AccountMatch = {
        id: matchId,
        accountId: selectedAccount.id,
        accountCode: selectedAccount.code,
        accountName: selectedAccount.name,
        matchedLines: matchedLinesRef,
        totalAmount: selectionMath.sumDebits,
        matchDate: new Date().toISOString(),
        fechaPareo: matchedLinesRef.reduce((mx, l) => ((l.voucherDate || '') > mx ? (l.voucherDate || '') : mx), ''),
        matchedBy: auth.currentUser?.email || 'Usuario Contable',
        notes: matchNotes.trim() || 'Compensación de partidas',
        creationMode: 'MANUAL',
        status: 'CALZADO'
      };

      // Firestore persistence
      const matchDocRef = doc(db, 'studies', studyId, 'companies', company.id, 'accountMatches', matchId);
      await setDoc(matchDocRef, newMatch);

      // Actualizar estado local
      setMatches(prev => [...prev, newMatch]);
      setSelectedDebitKeys([]);
      setSelectedCreditKeys([]);
      setMatchNotes('');
      setSaveStatus('SAVED');

      // Auditoría
      logAuditEvent({
        userId: auth.currentUser?.uid || 'user',
        userEmail: auth.currentUser?.email || 'usuario@gestok.cl',
        studyId,
        companyId: company.id,
        action: 'CONTABILIZAR',
        module: 'PLAN_CUENTAS',
        details: `Compensación de cuenta ${selectedAccount.code} - ${selectedAccount.name} por $${selectionMath.sumDebits.toLocaleString('es-CL')} (${matchedLinesRef.length} líneas pareadas)`
      });

    } catch (err) {
      console.error('Error al guardar calce manual:', err);
      setSaveStatus('ERROR');
    }
  };

  // --- DESCALZAR / DESHACER UN CALCE ---
  // Compensaciones de la cuenta: primero las que se pueden deshacer (más recientes arriba), luego las automáticas por documento.
  // Respetan los filtros de RUT, documento, monto y N° de comprobante.
  const gruposCompensados = useMemo(() => {
    const limpio = (r?: string) => String(r || '').replace(/[^0-9kK]/g, '').toUpperCase();
    const pasa = (m: AccountMatch) => m.matchedLines.some(l =>
      (filterRut === 'TODOS' || limpio(l.auxiliaryRut) === limpio(filterRut))
      && (!filterDoc || String(l.documentRef || '').toLowerCase().includes(filterDoc.toLowerCase()))
      && (!filterAmount || String(Math.round((l.debit || 0) + (l.credit || 0))).includes(filterAmount.replace(/[^0-9]/g, '')))
      && (!filterVoucherNumber || String(l.voucherNumber) === filterVoucherNumber.trim()));
    const manuales = matches.filter(m => (m.accountId === selectedAccountId || m.accountCode === selectedAccount?.code) && pasa(m))
      .sort((a, b) => String(b.matchDate || '').localeCompare(String(a.matchDate || '')));
    const automaticos = ((composicion?.automaticos || []) as AccountMatch[]).filter(pasa);
    return { manuales, automaticos, todos: [...manuales, ...automaticos] };
  }, [matches, composicion, selectedAccountId, selectedAccount, filterRut, filterDoc, filterAmount, filterVoucherNumber]);

  const handleUnmatchGroup = async (matchId: string) => {
    if (matchId.startsWith(PREFIJO_AUTO)) {
      alert('Este calce es automático: el cargo y el abono tienen el mismo RUT y número de documento. Para separarlos hay que corregir el documento en el comprobante.');
      return;
    }
    // Si la compensación generó un comprobante (otro RUT, otra cuenta o diferencia), deshacerla = anular ese comprobante
    // y quitar sus pareos en todas las cuentas; si no, solo se quita la marca.
    const grupo = matches.find(m => m.id === matchId);
    const idsComp = new Set((grupo?.matchedLines || []).map(l => l.voucherId));
    const generado = vouchers.find(v => idsComp.has(v.id) && ((v as any).origin === 'COMPENSACION' || (v as any).origin === 'PAREO_DIFERENCIA') && v.status !== 'Anulado');
    if (generado) {
      const hermanos = matches.filter(m => m.matchedLines.some(l => l.voucherId === generado.id));
      const cuentasTxt = Array.from(new Set(hermanos.map(m => `${m.accountCode} ${m.accountName}`))).join(', ');
      if (!window.confirm(`Esta compensación generó el comprobante N° ${generado.voucherNumber} del ${String(generado.date || '').slice(0, 10).split('-').reverse().join('/')}.\n\nPara deshacerla se ANULA ese comprobante y se quitan sus compensaciones en: ${cuentasTxt}.\nLas partidas vuelven a quedar pendientes.\n\n¿Continuar?`)) return;
      setSaveStatus('SAVING');
      try {
        await anularAsiento({ studyId, companyId: company.id }, generado.id, `Se deshizo la compensación ${matchId}`);
        await Promise.all(hermanos.map(m => deleteDoc(doc(db, 'studies', studyId, 'companies', company.id, 'accountMatches', m.id))));
        const fuera = new Set(hermanos.map(m => m.id));
        setMatches(prev => prev.filter(m => !fuera.has(m.id)));
        setSaveStatus('SAVED');
        onVouchersUpdated?.();
        logAuditEvent({ userId: auth.currentUser?.uid || 'user', userEmail: auth.currentUser?.email || '', studyId, companyId: company.id, action: 'MODIFICAR', module: 'PLAN_CUENTAS',
          details: `Compensación deshecha: anulado el comprobante #${generado.voucherNumber} y ${hermanos.length} pareo(s)` } as any);
        window.alert(`Compensación deshecha: el comprobante N° ${generado.voucherNumber} quedó anulado y las partidas volvieron a pendientes.`);
      } catch (err: any) {
        console.error('Error al deshacer compensación:', err);
        setSaveStatus('ERROR');
        alert(`No se deshizo la compensación: ${err?.message || err}`);
      }
      return;
    }
    if (!window.confirm('¿Está seguro de deshacer esta compensación? Las partidas volverán a quedar pendientes en el análisis.')) return;

    setSaveStatus('SAVING');
    try {
      const matchDocRef = doc(db, 'studies', studyId, 'companies', company.id, 'accountMatches', matchId);
      await deleteDoc(matchDocRef);

      setMatches(prev => prev.filter(m => m.id !== matchId));
      setSaveStatus('SAVED');

      logAuditEvent({
        userId: auth.currentUser?.uid || 'user',
        userEmail: auth.currentUser?.email || 'usuario@gestok.cl',
        studyId,
        companyId: company.id,
        action: 'MODIFICAR',
        module: 'PLAN_CUENTAS',
        details: `Descalzado de grupo ${matchId} en cuenta ${selectedAccount?.code}`
      });
    } catch (err) {
      console.error('Error al deshacer calce:', err);
      setSaveStatus('ERROR');
    }
  };

  // --- COMPENSACIÓN DE TODAS LAS CUENTAS DE ACTIVO Y PASIVO (pagos, cobros, notas de crédito/débito) ---
  const handleRunGlobalCompensation = () => {
    // Solo movimientos vigentes: lo anterior a la apertura ya viene arrastrado en ella
    // Lo que tiene el mismo RUT y documento ya se compensa solo: no se propone
    const mismoDoc = (p: { debitLines: any[]; creditLines: any[] }) => {
      const ks = new Set([...p.debitLines, ...p.creditLines].map(l => claveDocumentoLinea(l)));
      return ks.size === 1 && !ks.has('');
    };
    const props = proponerCompensaciones(comprobantesVigentes(vouchers), accounts, matches).filter(p => !mismoDoc(p));
    setSuggestedMatches(props.map(p => ({
      id: p.id,
      debitLines: p.debitLines as unknown as ExtVoucherLine[],
      creditLines: p.creditLines as unknown as ExtVoucherLine[],
      totalAmount: p.totalAmount,
      rule: `${p.accountCode} ${p.accountName} · ${p.regla}`,
      nivel: p.nivel, accountId: p.accountId, accountCode: p.accountCode, accountName: p.accountName, entreCuentas: p.entreCuentas,
    })));
  };

  // --- MOTOR DE CALCE INTELIGENTE (ALGORITMO MULTI-REGLA N-A-1 Y 1-A-1) ---
  const handleRunSmartAutoMatch = () => {
    if (!selectedAccount) return;
    setIsAutoMatching(true);

    const pendingLines = accountLines.filter(l => !l.matchId);
    const pendDebits = pendingLines.filter(l => l.debit > 0);
    const pendCredits = pendingLines.filter(l => l.credit > 0);

    const suggestions: {
      id: string;
      debitLines: ExtVoucherLine[];
      creditLines: ExtVoucherLine[];
      totalAmount: number;
      rule: string;
    }[] = [];

    const usedKeys = new Set<string>();

    // REGLA 0: Comprobantes de Traspaso / Compensación Interna (Debe y Haber en el mismo Comprobante)
    const vouchersMap = new Map<string, { debits: ExtVoucherLine[]; credits: ExtVoucherLine[]; voucherNumber: number; gloss: string }>();
    pendingLines.forEach(l => {
      if (usedKeys.has(l.key)) return;
      const existing = vouchersMap.get(l.voucherId) || { debits: [], credits: [], voucherNumber: l.voucherNumber, gloss: l.gloss };
      if (l.debit > 0) existing.debits.push(l);
      if (l.credit > 0) existing.credits.push(l);
      vouchersMap.set(l.voucherId, existing);
    });

    vouchersMap.forEach((data, vId) => {
      if (data.debits.length > 0 && data.credits.length > 0) {
        const sumD = data.debits.reduce((acc, curr) => acc + curr.debit, 0);
        const sumC = data.credits.reduce((acc, curr) => acc + curr.credit, 0);
        if (sumD === sumC && sumD > 0) {
          data.debits.forEach(d => usedKeys.add(d.key));
          data.credits.forEach(c => usedKeys.add(c.key));
          suggestions.push({
            id: `sug_vch_${vId}_${Date.now()}`,
            debitLines: data.debits,
            creditLines: data.credits,
            totalAmount: sumD,
            rule: `Comprobante de Traspaso / Compensación Vch #${data.voucherNumber} (${data.gloss || 'Compensación NC vs Factura'})`
          });
        }
      }
    });

    // REGLA 1: Match 1 a 1 por RUT + Documento de Referencia
    pendDebits.forEach(d => {
      if (usedKeys.has(d.key)) return;
      if (d.auxiliaryRut && d.documentRef) {
        const matchingCredit = pendCredits.find(c => 
          !usedKeys.has(c.key) &&
          c.auxiliaryRut === d.auxiliaryRut &&
          c.documentRef === d.documentRef &&
          c.credit === d.debit
        );
        if (matchingCredit) {
          usedKeys.add(d.key);
          usedKeys.add(matchingCredit.key);
          suggestions.push({
            id: `sug_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
            debitLines: [d],
            creditLines: [matchingCredit],
            totalAmount: d.debit,
            rule: `RUT (${formatearRut(d.auxiliaryRut)}) + Documento (#${d.documentRef})`
          });
        }
      }
    });

    // REGLA 2: Match 1 a 1 por Monto Exacto dentro del mismo RUT
    pendDebits.forEach(d => {
      if (usedKeys.has(d.key)) return;
      if (d.auxiliaryRut) {
        const matchingCredit = pendCredits.find(c => 
          !usedKeys.has(c.key) &&
          c.auxiliaryRut === d.auxiliaryRut &&
          c.credit === d.debit
        );
        if (matchingCredit) {
          usedKeys.add(d.key);
          usedKeys.add(matchingCredit.key);
          suggestions.push({
            id: `sug_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
            debitLines: [d],
            creditLines: [matchingCredit],
            totalAmount: d.debit,
            rule: `RUT (${formatearRut(d.auxiliaryRut)}) + Monto Exacto ($${d.debit.toLocaleString('es-CL')})`
          });
        }
      }
    });

    // REGLA 3: Match 1 a 1 por Monto Exacto en la misma cuenta
    pendDebits.forEach(d => {
      if (usedKeys.has(d.key)) return;
      const matchingCredit = pendCredits.find(c => 
        !usedKeys.has(c.key) &&
        c.credit === d.debit
      );
      if (matchingCredit) {
        usedKeys.add(d.key);
        usedKeys.add(matchingCredit.key);
        suggestions.push({
          id: `sug_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
          debitLines: [d],
          creditLines: [matchingCredit],
          totalAmount: d.debit,
          rule: `Monto Exacto ($${d.debit.toLocaleString('es-CL')})`
        });
      }
    });

    // REGLA 4: Match por RUT Total Balanceado (Si el saldo deudor del RUT = saldo acreedor del RUT)
    accountRutsList.forEach(r => {
      const rutDebits = pendDebits.filter(d => !usedKeys.has(d.key) && d.auxiliaryRut === r.rut);
      const rutCredits = pendCredits.filter(c => !usedKeys.has(c.key) && c.auxiliaryRut === r.rut);
      if (rutDebits.length > 0 && rutCredits.length > 0) {
        const sumD = rutDebits.reduce((acc, curr) => acc + curr.debit, 0);
        const sumC = rutCredits.reduce((acc, curr) => acc + curr.credit, 0);
        if (sumD === sumC && sumD > 0) {
          rutDebits.forEach(d => usedKeys.add(d.key));
          rutCredits.forEach(c => usedKeys.add(c.key));
          suggestions.push({
            id: `sug_rut_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
            debitLines: rutDebits,
            creditLines: rutCredits,
            totalAmount: sumD,
            rule: `Saldo Total Cuadrado para RUT ${formatearRut(r.rut)} (${rutDebits.length} Debes vs ${rutCredits.length} Haberes)`
          });
        }
      }
    });

    // REGLA 5: Match por Glosa / F29 / Leyes Sociales
    pendDebits.forEach(d => {
      if (usedKeys.has(d.key)) return;
      const cleanGlossD = d.gloss.toLowerCase();
      if (cleanGlossD.includes('f29') || cleanGlossD.includes('impuesto') || cleanGlossD.includes('formulario 29') || cleanGlossD.includes('previred')) {
        const matchingCredit = pendCredits.find(c => {
          if (usedKeys.has(c.key)) return false;
          const cleanGlossC = c.gloss.toLowerCase();
          return (cleanGlossC.includes('f29') || cleanGlossC.includes('impuesto') || cleanGlossC.includes('previred')) && c.credit === d.debit;
        });
        if (matchingCredit) {
          usedKeys.add(d.key);
          usedKeys.add(matchingCredit.key);
          suggestions.push({
            id: `sug_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
            debitLines: [d],
            creditLines: [matchingCredit],
            totalAmount: d.debit,
            rule: `Coincidencia de Glosa Impuestos / F29 / Previsión`
          });
        }
      }
    });

    setSuggestedMatches(suggestions);
    setIsAutoMatching(false);
  };

  // --- APLICAR TODAS O INDIVIDUALES SUGERENCIAS DE CALCE ---
  const handleApplySuggestedMatches = async (toApply = suggestedMatches) => {
    if (!toApply || toApply.length === 0) return;
    if (!selectedAccount && toApply.some(t => !t.accountId)) return;

    setSaveStatus('SAVING');
    try {
      const newMatches: AccountMatch[] = [];

      for (const sug of toApply) {
        const matchId = `match_auto_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
        const matchedLinesRef: MatchedLineRef[] = [
          ...sug.debitLines.map(l => ({
            voucherId: l.voucherId,
            voucherNumber: l.voucherNumber,
            voucherDate: l.voucherDate,
            voucherPeriod: l.voucherPeriod,
            lineIndex: l.lineIndex,
            accountId: l.accountId,
            accountCode: l.accountCode,
            debit: l.debit,
            credit: l.credit,
            gloss: l.gloss,
            documentRef: l.documentRef,
            auxiliaryRut: l.auxiliaryRut,
            auxiliaryName: l.auxiliaryName
          })),
          ...sug.creditLines.map(l => ({
            voucherId: l.voucherId,
            voucherNumber: l.voucherNumber,
            voucherDate: l.voucherDate,
            voucherPeriod: l.voucherPeriod,
            lineIndex: l.lineIndex,
            accountId: l.accountId,
            accountCode: l.accountCode,
            debit: l.debit,
            credit: l.credit,
            gloss: l.gloss,
            documentRef: l.documentRef,
            auxiliaryRut: l.auxiliaryRut,
            auxiliaryName: l.auxiliaryName
          }))
        ];

        const matchObj: AccountMatch = {
          id: matchId,
          accountId: sug.accountId || selectedAccount!.id,
          accountCode: sug.accountCode || selectedAccount!.code,
          accountName: sug.accountName || selectedAccount!.name,
          matchedLines: matchedLinesRef,
          totalAmount: sug.totalAmount,
          matchDate: new Date().toISOString(),
          matchedBy: auth.currentUser?.email || 'Sistema Inteligente Gest_OK',
          notes: `Calce automático: ${sug.rule}`,
          creationMode: 'AUTOMATICO',
          status: 'CALZADO'
        };

        const matchDocRef = doc(db, 'studies', studyId, 'companies', company.id, 'accountMatches', matchId);
        await setDoc(matchDocRef, matchObj);
        newMatches.push(matchObj);
      }

      setMatches(prev => [...prev, ...newMatches]);
      setSuggestedMatches(null);
      setSaveStatus('SAVED');
    } catch (err) {
      console.error('Error aplicando sugerencias de calce:', err);
      setSaveStatus('ERROR');
    }
  };

  // --- EXPORTAR INFORME DE COMPOSICIÓN DE SALDO ---
  const handleExportAccountAnalysis = () => {
    if (!selectedAccount) return;

    const openLines = accountLines.filter(l => !l.matchId);
    const dateStr = new Date().toLocaleDateString('es-CL');

    const htmlContent = `
      <div class="header">
        <h1>ANÁLISIS DE CUENTA CONTABLE: ${selectedAccount.code} - ${selectedAccount.name}</h1>
        <p>Empresa: <strong>${company.name}</strong> (RUT: ${formatearRut(company.rut)}) | Fecha de Emisión: ${dateStr}</p>
      </div>

      <div style="display: flex; gap: 15px; margin-bottom: 20px;">
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; padding: 10px 14px; border-radius: 6px; flex: 1;">
          <div style="font-size: 10px; font-weight: bold; color: #64748b; text-transform: uppercase;">Saldo Libro Mayor al ${fechaCorte ? fechaCorte.split('-').reverse().join('-') : dateStr}</div>
          <div style="font-size: 16px; font-weight: bold; color: #0f172a; margin-top: 4px;">$${accountStats.netLedgerBalance.toLocaleString('es-CL')}</div>
        </div>
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; padding: 10px 14px; border-radius: 6px; flex: 1;">
          <div style="font-size: 10px; font-weight: bold; color: #64748b; text-transform: uppercase;">Composición Saldo Pendiente</div>
          <div style="font-size: 16px; font-weight: bold; color: #0f172a; margin-top: 4px;">$${accountStats.netPendingBalance.toLocaleString('es-CL')}</div>
        </div>
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; padding: 10px 14px; border-radius: 6px; flex: 1;">
          <div style="font-size: 10px; font-weight: bold; color: #64748b; text-transform: uppercase;">Partidas Abiertas</div>
          <div style="font-size: 16px; font-weight: bold; color: #0f172a; margin-top: 4px;">${accountStats.pendingCount} / ${accountStats.totalLinesCount} (${accountStats.matchPercentage}% Conciliado)</div>
        </div>
      </div>

      <h3>Detalle de Partidas Abiertas (Composición del Saldo)</h3>
      <table>
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Voucher</th>
            <th>Tipo</th>
            <th>RUT / Auxiliar</th>
            <th>Documento</th>
            <th>Glosa / Detalle</th>
            <th class="text-right">Cargo (Debe)</th>
            <th class="text-right">Abono (Haber)</th>
            <th>Compensada después</th>
          </tr>
        </thead>
        <tbody>
          ${openLines.map(l => `
            <tr>
              <td>${l.voucherDate}</td>
              <td>#${l.voucherNumber}</td>
              <td>${l.voucherType}</td>
              <td>${l.auxiliaryRut ? `${formatearRut(l.auxiliaryRut)} - ${l.auxiliaryName || ''}` : '-'}</td>
              <td>${l.documentRef || '-'}</td>
              <td>${l.gloss}</td>
              <td class="text-right">${l.debit > 0 ? '$' + l.debit.toLocaleString('es-CL') : '-'}</td>
              <td class="text-right">${l.credit > 0 ? '$' + l.credit.toLocaleString('es-CL') : '-'}</td>
              <td>${textoDespues(l) || '-'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <div class="footer-box">
        <span>Gest_OK Contabilidad Integral Chile &bull; Informe firmado y preparado por departamento contable</span>
      </div>
    `;

    triggerIframePrint({
      title: `Análisis de Cuenta - ${selectedAccount.code} ${selectedAccount.name}`,
      htmlContent
    });
  };

  const handleExportExcel = () => {
    if (!selectedAccount || !composicion) return;
    const abiertas = accountLines.filter(l => !l.matchId);
    const filas: (string | number)[][] = [
      [`Análisis de cuenta ${selectedAccount.code} ${selectedAccount.name}`],
      [`${company.name} · RUT ${formatearRut(company.rut)}`],
      [`Saldo al ${fechaCorte ? fechaCorte.split('-').reverse().join('-') : 'día de hoy'}${composicion.inicio ? ` (desde la apertura del ${composicion.inicio.split('-').reverse().join('-')})` : ''}`],
      [],
      ['Fecha', 'Comprobante', 'Tipo', 'RUT', 'Nombre', 'Documento', 'Glosa', 'Debe', 'Haber', 'Saldo', 'Compensada después'],
    ];
    let acumulado = 0;
    abiertas.forEach(l => {
      acumulado += l.debit - l.credit;
      filas.push([fechaChile(l.voucherDate), l.voucherNumber, l.voucherType, l.auxiliaryRut ? formatearRut(l.auxiliaryRut) : '', l.auxiliaryName || '', l.documentRef || '', l.gloss, Math.round(l.debit), Math.round(l.credit), Math.round(acumulado), textoDespues(l)]);
    });
    filas.push([]);
    filas.push(['', '', '', '', '', '', 'Total partidas abiertas', '', '', composicion.abierto]);
    filas.push(['', '', '', '', '', '', 'Saldo según libro mayor', '', '', composicion.saldo]);
    if (composicion.diferencia !== 0) filas.push(['', '', '', '', '', '', 'Diferencia (pareos descuadrados)', '', '', composicion.diferencia]);
    const ws = XLSX.utils.aoa_to_sheet(filas);
    ws['!cols'] = [{ wch: 11 }, { wch: 11 }, { wch: 9 }, { wch: 13 }, { wch: 28 }, { wch: 14 }, { wch: 40 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 24 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Composición');
    XLSX.writeFile(wb, `Analisis_${selectedAccount.code}_${fechaCorte || new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const monthsList = [
    { code: '01', name: 'Ene' },
    { code: '02', name: 'Feb' },
    { code: '03', name: 'Mar' },
    { code: '04', name: 'Abr' },
    { code: '05', name: 'May' },
    { code: '06', name: 'Jun' },
    { code: '07', name: 'Jul' },
    { code: '08', name: 'Ago' },
    { code: '09', name: 'Sep' },
    { code: '10', name: 'Oct' },
    { code: '11', name: 'Nov' },
    { code: '12', name: 'Dic' }
  ];

  if (viewModeType === 'DYNAMIC_SPREADSHEET') {
    return (
      <PlanillaConsultasDinamicasView
        studyId={studyId}
        company={company}
        accounts={accounts}
        vouchers={vouchers}
        fiscalYears={fiscalYears}
        auxiliaries={auxiliaries}
        rcvDocuments={rcvDocuments}
        onVouchersUpdated={onVouchersUpdated}
        onOpenVoucher={onOpenVoucher}
        initialAccountCode={selectedAccount?.code}
        onBackToTraditionalAnalysis={() => setViewModeType('TRADITIONAL')}
      />
    );
  }

  return (
    <div className="space-y-2">
      {/* --- CABECERA PRINCIPAL --- */}
      <div className="bg-slate-900 text-white px-3 py-1.5 rounded-xl shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-3 border border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <Scale className="w-5 h-5 text-emerald-400" />
            <h2 className="text-base font-bold">Compensar</h2>
            <select aria-label="Vista" value={claseVista} onChange={e => setClaseVista(e.target.value as ClaseAuxiliar | '')} className="ml-2 bg-slate-800 border border-slate-600 rounded-lg px-2 py-1 text-xs">
              <option value="">Todo el plan de cuentas</option>
              {CLASES_AUXILIAR.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </div>
        </div>

        {/* Botones Globales de Acción */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setViewModeType('DYNAMIC_SPREADSHEET')}
            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-bold text-xs flex items-center gap-1.5 transition-colors shadow-sm"
            title="Abrir Planilla de Cálculo Dinámica: Consultas dinámicas estilo Excel/SQL, reportes instantáneos y compensación masiva"
          >
            <FileSpreadsheet className="w-4 h-4 text-blue-200" />
            <span>Planilla Dinámica (Excel Query)</span>
          </button>

          <button
            onClick={() => setVerPanel(v => !v)}
            className={`px-3.5 py-1.5 ${verPanel ? 'bg-white text-slate-900' : 'bg-slate-700 hover:bg-slate-600 text-white'} rounded-lg font-bold text-xs flex items-center gap-1.5 transition-colors shadow-sm`}
            title="Estado mes a mes de todas las cuentas: último mes compuesto, meses por revisar y pendientes"
          >
            <Layers className="w-4 h-4" />
            <span>{verPanel ? 'Cerrar panel' : 'Panel de cuentas'}</span>
          </button>

          <button
            onClick={handleRunSmartAutoMatch}
            disabled={!selectedAccount || accountLines.length === 0}
            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50 shadow-sm"
            title="Ejecutar motor inteligente para compensar automáticamente por RUT, documento, montos exactos y F29"
          >
            <Sparkles className="w-4 h-4 text-emerald-200 animate-pulse" />
            <span>Compensación</span>
          </button>

          <button
            onClick={handleRunGlobalCompensation}
            className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold text-xs flex items-center gap-1.5 transition-colors shadow-sm"
            title="Revisa todas las cuentas de activo y pasivo: compensa pagos, cobros y notas de crédito/débito contra sus partidas, sin importar el banco ni la fecha"
          >
            <Sparkles className="w-4 h-4 text-indigo-200" />
            <span>Compensar todas las cuentas</span>
          </button>

          <button
            onClick={handleExportAccountAnalysis}
            disabled={!selectedAccount || accountLines.length === 0}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white rounded-lg font-semibold text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50"
            title="Exportar informe impreso con la composición detallada del saldo"
          >
            <Printer className="w-4 h-4 text-slate-300" />
            <span>Informe Saldo</span>
          </button>

          <button
            onClick={handleExportExcel}
            disabled={!selectedAccount || accountLines.length === 0}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white rounded-lg font-semibold text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50"
            title="Bajar a Excel las partidas abiertas que componen el saldo, con saldo acumulado"
          >
            <FileSpreadsheet className="w-4 h-4 text-slate-300" />
            <span>Excel</span>
          </button>

          <button
            onClick={fetchMatches}
            className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg border border-slate-700 transition-colors"
            title="Refrescar estado de calces"
          >
            <RefreshCw className={`w-4 h-4 ${loadingMatches ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* --- SELECTOR DE CUENTA Y ACCESOS RÁPIDOS --- */}
      <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-2xs space-y-1.5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end">
          
          {/* Selector principal de cuenta contable */}
          <div className="md:col-span-5">
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Cuenta Contable a Compensar / Analizar
            </label>
            <div className="relative">
              <select
                value={selectedAccountId}
                onChange={(e) => {
                  setSelectedAccountId(e.target.value);
                  setSelectedDebitKeys([]);
                  setSelectedCreditKeys([]);
                }}
                className="w-full pl-3 pr-8 py-2 bg-slate-50 border border-slate-300 rounded-lg font-medium text-xs text-slate-800 focus:bg-white focus:border-indigo-500 focus:outline-none"
              >
                {imputableAccounts.map(acc => (
                  <option key={acc.id} value={acc.id}>
                    {acc.code} - {acc.name} {acc.requiereAuxiliarRUT ? '• [Exige Auxiliar]' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Filtro rápido por tipo de cuenta */}
          <div className="md:col-span-4">
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Grupo de Cuenta
            </label>
            <div className="flex items-center gap-1 overflow-x-auto">
              {(['TODAS', 'Activo', 'Pasivo', 'Patrimonio', 'Ingreso', 'Gasto'] as const).map(type => (
                <button
                  key={type}
                  onClick={() => setAccountTypeFilter(type)}
                  className={`px-2.5 py-1.5 text-[11px] font-bold rounded-md transition-colors ${
                    accountTypeFilter === type
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>

          {/* Buscador de código o nombre de cuenta */}
          <div className="md:col-span-3">
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Buscar en Catálogo
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="Ej: 1103001, IVA, Clientes, Banco..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:bg-white focus:border-indigo-500 focus:outline-none"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            </div>
          </div>

        </div>

        {/* Sugerencias de cuentas típicas para análisis inmediato */}
        <div className="pt-1 border-t border-slate-100 flex items-center gap-1.5 flex-nowrap overflow-x-auto whitespace-nowrap text-xs">
          <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
            <Zap className="w-3.5 h-3.5 text-amber-500" />
            Cuentas Sugeridas:
          </span>
          {imputableAccounts.filter(a => 
            a.code.startsWith('1103') || 
            a.name.toLowerCase().includes('iva') ||
            a.name.toLowerCase().includes('cliente') ||
            a.name.toLowerCase().includes('proveedor') ||
            a.name.toLowerCase().includes('transbank') ||
            a.name.toLowerCase().includes('f29') ||
            a.name.toLowerCase().includes('anticipo') ||
            a.name.toLowerCase().includes('fondo') ||
            a.name.toLowerCase().includes('retencion')
          ).slice(0, 8).map(acc => (
            <button
              key={acc.id}
              onClick={() => {
                setSelectedAccountId(acc.id);
                setSelectedDebitKeys([]);
                setSelectedCreditKeys([]);
              }}
              className={`px-2 py-0.5 rounded-md border text-[11px] font-mono transition-colors ${
                selectedAccountId === acc.id
                  ? 'bg-indigo-50 border-indigo-300 text-indigo-700 font-bold'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {acc.code} - {acc.name}
            </button>
          ))}
        </div>
      </div>

      {/* --- BANNER DE AUTO-COMPENSACIÓN PARA COMPROBANTES DE TRASPASO / NC --- */}
      {pendingIntraVouchers.length > 0 && (
        <div className="bg-emerald-900 text-white p-4 rounded-xl border border-emerald-500/40 shadow-lg flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 animate-fadeIn">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-500/20 rounded-xl text-emerald-300 border border-emerald-500/30">
              <Sparkles className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="font-bold text-sm text-white">
                  ¡Se detectaron {pendingIntraVouchers.length} Comprobante(s) de Compensación / Traspaso con calce cuadrado!
                </h4>
                <span className="px-2 py-0.5 bg-emerald-500/30 text-emerald-200 text-[10px] font-bold rounded-full border border-emerald-400/40">
                  Listo para aplicar
                </span>
              </div>
              <p className="text-xs text-emerald-200/90 mt-0.5">
                Comprobantes como #{pendingIntraVouchers.slice(0, 5).map(v => v.voucherNumber).join(', #')} ya tienen cargos y abonos iguales ({pendingIntraVouchers.reduce((s, v) => s + v.totalAmount, 0).toLocaleString('es-CL')}$). Puedes compensarlos ahora en 1 solo clic.
              </p>
            </div>
          </div>
          <button
            onClick={handleApplyAllIntraVouchers}
            className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-all shadow-md flex items-center gap-1.5 flex-shrink-0 cursor-pointer hover:scale-[1.02]"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Compensar Comprobantes ({pendingIntraVouchers.length})</span>
          </button>
        </div>
      )}

      {/* --- PANEL: TODAS LAS CUENTAS MES A MES --- */}
      {verPanel && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800">Cuentas con movimiento en {anioAnalisis}: mes a mes</span>
            <span className="text-[11px] text-slate-500">Toca una cuenta para trabajarla</span>
          </div>
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-[10px] font-black uppercase text-slate-600 sticky top-0">
                <tr>
                  <th className="p-2">Cuenta</th>
                  <th className="p-2 text-right">Saldo</th>
                  <th className="p-2 text-right">Partidas abiertas</th>
                  <th className="p-2">Último mes compuesto</th>
                  <th className="p-2">Por revisar</th>
                  <th className="p-2">Sin componer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {panelCuentas.map(r => (
                  <tr key={r.accountId} className="hover:bg-indigo-50 cursor-pointer" onClick={() => { setSelectedAccountId(r.accountId); setSelectedDebitKeys([]); setSelectedCreditKeys([]); setVerPanel(false); }}>
                    <td className="p-2"><span className="font-mono text-slate-500 mr-1.5">{r.code}</span><span className="font-semibold text-slate-900">{r.name}</span></td>
                    <td className="p-2 text-right font-mono">${r.saldo.toLocaleString('es-CL')}</td>
                    <td className="p-2 text-right font-mono">{r.abiertas.toLocaleString('es-CL')}</td>
                    <td className="p-2 capitalize">{r.ultimoCompuesto ? nombreMes(r.ultimoCompuesto) : <span className="text-slate-400">Ninguno</span>}</td>
                    <td className="p-2 text-rose-800 font-semibold capitalize">{r.revisar.map(nombreMes).join(', ')}</td>
                    <td className="p-2 text-amber-900">{r.pendientes.length ? `${r.pendientes.length} mes(es)` : <span className="text-emerald-700 font-semibold">Al día</span>}</td>
                  </tr>
                ))}
                {panelCuentas.length === 0 && <tr><td colSpan={6} className="p-4 text-center text-slate-400">Sin cuentas con movimiento.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* --- COMPOSICIÓN DEL SALDO A LA FECHA --- */}
      {selectedAccount && composicion && (
        <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-2xs space-y-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
              Saldo al
              <input
                type="date"
                value={fechaCorte}
                onChange={(e) => setFechaCorte(e.target.value)}
                className="bg-slate-50 border border-slate-300 rounded px-1.5 py-0.5 text-[11px] font-semibold"
              />
              {fechaCorte
                ? <button onClick={() => setFechaCorte('')} className="text-indigo-700 hover:underline font-semibold" title="Ver el saldo de hoy">hoy</button>
                : <span className="font-semibold text-slate-500">(hoy)</span>}
            </label>
            <div className="text-xs">
              <span className="text-slate-500 font-semibold">Saldo libro mayor </span>
              <span className="font-mono font-bold text-slate-900">${composicion.saldo.toLocaleString('es-CL')}</span>
            </div>
            <div className="text-xs">
              <span className="text-amber-800 font-semibold">= Partidas abiertas ({accountStats.pendingCount}) </span>
              <span className="font-mono font-bold text-amber-900">${composicion.abierto.toLocaleString('es-CL')}</span>
            </div>
            <div className="text-xs">
              <span className="text-emerald-800 font-semibold">Compensado ({accountStats.matchedCount}) </span>
              <span className="font-mono font-bold text-emerald-900">${composicion.compensado.toLocaleString('es-CL')}</span>
            </div>
            <span
              className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${composicion.diferencia === 0 ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'}`}
              title="Las partidas abiertas deben sumar el saldo de la cuenta a la fecha"
            >
              {composicion.diferencia === 0 ? 'Cuadra ✓' : `Diferencia $${composicion.diferencia.toLocaleString('es-CL')} (pareos descuadrados)`}
            </span>
          </div>
          {/* Meses de la cuenta: cada mes queda compuesto cuando se revisan sus partidas abiertas */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
            <select value={anioAnalisis} onChange={e => setAnioAnalisis(Number(e.target.value))} className="bg-slate-50 border border-slate-300 rounded px-1.5 py-0.5 text-[11px] font-bold" aria-label="Año del análisis">
              {Array.from({ length: Math.max(4, new Date().getFullYear() - 2022) }, (_, k) => new Date().getFullYear() - k).map(a => <option key={a} value={a}>{a}</option>)}
            </select>
            {mesesCuenta.map(m => {
              const activo = fechaCorte === finDeMes(m.periodo);
              const estilo = m.estado === 'COMPUESTO' ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                : m.estado === 'REVISAR' ? 'bg-rose-50 text-rose-800 border-rose-300'
                : m.estado === 'PENDIENTE' ? 'bg-amber-50 text-amber-900 border-amber-300'
                : 'bg-white text-slate-400 border-slate-200';
              const marca = m.estado === 'COMPUESTO' ? ' ✓' : m.estado === 'REVISAR' ? ' !' : '';
              const titulo = m.estado === 'COMPUESTO' ? `Compuesto por ${m.cierre?.cerradoPor || ''} el ${m.cierre ? new Date(m.cierre.cerradoEn).toLocaleDateString('es-CL') : ''}`
                : m.estado === 'REVISAR' ? 'Cambió algo después de componerlo: revisar' : m.estado === 'PENDIENTE' ? 'Sin componer' : 'Sin movimientos';
              return (
                <button key={m.periodo} type="button" title={titulo}
                  onClick={() => setFechaCorte(activo ? '' : finDeMes(m.periodo))}
                  className={`px-2 py-0.5 rounded-md border text-[11px] font-bold capitalize ${estilo} ${activo ? 'ring-2 ring-indigo-500' : ''}`}>
                  {new Date(anioAnalisis, Number(m.periodo.slice(5, 7)) - 1, 1).toLocaleDateString('es-CL', { month: 'short' }).replace('.', '')}{marca}
                </button>
              );
            })}
            {mesElegido && mesElegido.estado !== 'COMPUESTO' && mesElegido.estado !== 'SIN_MOVIMIENTO' && (
              <button type="button" onClick={marcarMesCompuesto} disabled={guardandoMes || composicion.diferencia !== 0}
                className="ml-1 px-2.5 py-1 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-bold disabled:opacity-50"
                title={composicion.diferencia !== 0 ? 'Primero deben cuadrar las partidas abiertas con el saldo' : 'Guardar la composición del saldo de este mes'}>
                {mesElegido.estado === 'REVISAR' ? 'Volver a marcar compuesto' : 'Marcar mes compuesto'}
              </button>
            )}
            {mesElegido?.cierre && (
              <button type="button" onClick={reabrirMes} disabled={guardandoMes} className="px-2.5 py-1 rounded-md border border-slate-300 bg-white text-[11px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Reabrir mes</button>
            )}
            {mesElegido?.estado === 'REVISAR' && mesElegido.cierre && (
              <span className="text-[11px] text-rose-800 font-semibold">Al componerlo el saldo era ${mesElegido.cierre.saldo.toLocaleString('es-CL')} en {mesElegido.cierre.partidas} partidas; hoy es ${composicion.saldo.toLocaleString('es-CL')}.</span>
            )}
          </div>
          {composicion.automaticos.length > 0 && (
            <div className="text-[11px] text-emerald-800">
              {composicion.automaticos.length} documento(s) compensado(s) solos: el pago, cobro o nota trae el mismo RUT y número de documento.
            </div>
          )}
          {(composicion.inicio || composicion.pareosAntesDeApertura.length > 0) && (
            <div className="text-[11px] text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
              {composicion.inicio && (
                <span>Se cuenta desde la apertura del {composicion.inicio.split('-').reverse().join('-')}: las partidas abiertas del año anterior vienen en ella.</span>
              )}
              {composicion.pareosAntesDeApertura.length > 0 && (
                <span className="text-amber-800 font-semibold">
                  {composicion.pareosAntesDeApertura.length} pareo(s) usan movimientos anteriores a la apertura y no se aplican: vuelve a parearlos contra la línea de apertura.
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* --- SUGERENCIAS DE COMPENSACIÓN INTELIGENTE --- */}
      {suggestedMatches && (
        <div className="bg-indigo-900 text-white p-4 rounded-xl shadow-lg border border-indigo-700 animate-fadeIn">
          <div className="flex justify-between items-center mb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-300 animate-spin" />
              <h3 className="font-bold text-sm">
                Sugerencias del Motor ({suggestedMatches.length} compensaciones encontradas)
              </h3>
            </div>
            <div className="flex items-center gap-2">
              {suggestedMatches.length > 0 && (
                <button
                  onClick={() => handleApplySuggestedMatches()}
                  className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-900 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-colors shadow-sm"
                >
                  <Check className="w-4 h-4" />
                  <span>Compensar Todos ({suggestedMatches.length})</span>
                </button>
              )}
              {suggestedMatches.some(x => x.nivel === 'EXACTO') && suggestedMatches.some(x => x.nivel === 'SUGERENCIA') && (
                <button
                  onClick={() => handleApplySuggestedMatches(suggestedMatches.filter(x => x.nivel === 'EXACTO'))}
                  className="px-3.5 py-1.5 bg-white hover:bg-slate-100 text-slate-900 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-colors shadow-sm"
                  title="Aplica solo las que coinciden exacto (mismo RUT, documento y monto). Las sugerencias las confirmas tú una a una."
                >
                  <Check className="w-4 h-4" />
                  <span>Solo exactos ({suggestedMatches.filter(x => x.nivel === 'EXACTO').length})</span>
                </button>
              )}
              <button
                onClick={() => setSuggestedMatches(null)}
                className="p-1 text-slate-300 hover:text-white"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>
          </div>

          {suggestedMatches.length === 0 ? (
            <p className="text-xs text-indigo-200">
              No se encontraron coincidencias automáticas. Utiliza la barra de filtros inferiores para parear manualmente o por RUT.
            </p>
          ) : (
            <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
              {suggestedMatches.map((sug) => (
                <div key={sug.id} className="bg-indigo-800/80 p-3 rounded-lg border border-indigo-600/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {sug.nivel && (
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${sug.nivel === 'EXACTO' ? 'bg-emerald-400 text-slate-900' : 'bg-amber-300 text-slate-900'}`}>
                          {sug.nivel === 'EXACTO' ? 'Exacto' : 'Revisar'}
                        </span>
                      )}
                      <span className="px-2 py-0.5 bg-indigo-700 text-indigo-200 rounded text-[10px] font-mono font-bold">
                        {sug.rule}
                      </span>
                      <span className="font-bold text-emerald-300 font-mono text-sm">
                        Monto: ${sug.totalAmount.toLocaleString('es-CL')}
                      </span>
                    </div>
                    <div className="text-[11px] text-indigo-200">
                      <strong>Debe:</strong> {sug.debitLines.map(d => `Vch #${d.voucherNumber} (${d.voucherDate}) $${d.debit.toLocaleString('es-CL')}`).join(', ')}
                      {' ↔ '}
                      <strong>Haber:</strong> {sug.creditLines.map(c => `Vch #${c.voucherNumber} (${c.voucherDate}) $${c.credit.toLocaleString('es-CL')}`).join(', ')}
                    </div>
                  </div>

                  <button
                    onClick={() => handleApplySuggestedMatches([sug])}
                    className="px-3 py-1 bg-emerald-500 hover:bg-emerald-400 text-slate-900 rounded font-bold text-[11px] transition-colors flex-shrink-0"
                  >
                    Compensar Este
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* --- BARRA COMPLETA DE FILTROS AVANZADOS DE PARTIDAS --- */}
      <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-2xs space-y-2">
        {/* Fila 1: Pestañas de Vista (Pendientes, Calzadas, Todas) + Toggle de Filtros + Limpiar */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          
          {/* Toggle de Modo de Vista */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg w-full sm:w-auto">
            <button
              onClick={() => setViewMode('PENDIENTES')}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-md text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                viewMode === 'PENDIENTES'
                  ? 'bg-amber-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <AlertCircle className="w-3.5 h-3.5" />
              <span>Partidas Abiertas ({accountStats.pendingCount})</span>
            </button>

            <button
              onClick={() => setViewMode('CALZADAS')}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-md text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                viewMode === 'CALZADAS'
                  ? 'bg-emerald-700 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Compensadas ({accountStats.matchedCount})</span>
            </button>

            <button
              onClick={() => setViewMode('TODAS')}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-md text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                viewMode === 'TODAS'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Todas ({accountLines.length})</span>
            </button>
          </div>

          {/* Acciones de Selección y Reset */}
          <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto justify-end">
            {activeFiltersCount > 0 && (
              <button
                onClick={resetAllFilters}
                className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-md text-[11px] font-bold flex items-center gap-1 transition-colors"
                title="Quitar todos los filtros aplicados"
              >
                <X className="w-3.5 h-3.5" />
                <span>Limpiar Filtros ({activeFiltersCount})</span>
              </button>
            )}

            {(selectedDebitKeys.length > 0 || selectedCreditKeys.length > 0) && (
              <button
                onClick={() => {
                  setSelectedDebitKeys([]);
                  setSelectedCreditKeys([]);
                }}
                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-[11px] font-semibold flex items-center gap-1"
              >
                <XCircle className="w-3.5 h-3.5 text-slate-500" />
                <span>Deseleccionar ({selectedDebitKeys.length + selectedCreditKeys.length})</span>
              </button>
            )}

            <button
              onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
              className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-600" />
              <span>{showAdvancedFilters ? 'Ocultar Filtros' : 'Mostrar Filtros'}</span>
            </button>
          </div>

        </div>

        {/* Fila 2: PANEL COMPLETO DE FILTROS */}
        {showAdvancedFilters && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            
            {/* Filtro 1: Selector de RUT / Auxiliar */}
            <div>
              <label className="block text-[10px] font-bold text-slate-700 mb-1 flex items-center gap-1">
                <User className="w-3 h-3 text-indigo-600" />
                <span>RUT / Auxiliar</span>
              </label>
              <select
                value={filterRut}
                onChange={(e) => {
                  setFilterRut(e.target.value);
                  if (e.target.value !== 'TODOS' && e.target.value !== '__CON_RUT__' && e.target.value !== '__SIN_RUT__') {
                    setFilterRutQuery('');
                  }
                }}
                className="w-full px-2 py-1.5 bg-slate-50 border border-slate-300 rounded text-xs text-slate-800 focus:bg-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="TODOS">Todos los RUTs ({accountRutsList.length})</option>
                <option value="__CON_RUT__">★ Sólo con RUT asignado</option>
                <option value="__SIN_RUT__">∅ Sin RUT / Genéricos</option>
                {accountRutsList.map(r => (
                  <option key={r.rut} value={r.rut}>
                    {formatearRut(r.rut)} - {r.name.slice(0, 20)} ({r.pendingCount} pend)
                  </option>
                ))}
              </select>
            </div>

            {/* Filtro 2: Búsqueda libre RUT o Razón Social */}
            <div>
              <label className="block text-[10px] font-bold text-slate-700 mb-1">
                Buscar RUT / Nombre
              </label>
              <div className="relative">
                <input
                  type="text"
                  placeholder="Ej: 76.123..., Enel, Falabella"
                  value={filterRutQuery}
                  onChange={(e) => setFilterRutQuery(e.target.value)}
                  className="w-full pl-7 pr-2 py-1.5 bg-slate-50 border border-slate-300 rounded text-xs text-slate-800 focus:bg-white focus:border-indigo-500 focus:outline-none"
                />
                <Search className="w-3 h-3 text-slate-400 absolute left-2 top-2.5" />
              </div>
            </div>

            {/* Filtro 3: Documento / Folio / Factura */}
            <div>
              <label className="block text-[10px] font-bold text-slate-700 mb-1 flex items-center gap-1">
                <Hash className="w-3 h-3 text-emerald-600" />
                <span>N° Documento / Folio</span>
              </label>
              <input
                type="text"
                placeholder="Ej: 14502, FAC-88..."
                value={filterDoc}
                onChange={(e) => setFilterDoc(e.target.value)}
                className="w-full px-2 py-1.5 bg-slate-50 border border-slate-300 rounded text-xs text-slate-800 focus:bg-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {/* Filtro 4: Monto / Cantidad */}
            <div>
              <label className="block text-[10px] font-bold text-slate-700 mb-1 flex items-center gap-1">
                <DollarSign className="w-3 h-3 text-amber-600" />
                <span>Monto ($)</span>
              </label>
              <input
                type="text"
                placeholder="Ej: 50000 o 1500000"
                value={filterAmount}
                onChange={(e) => setFilterAmount(e.target.value)}
                className="w-full px-2 py-1.5 bg-slate-50 border border-slate-300 rounded text-xs text-slate-800 font-mono focus:bg-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {/* Filtro 5: N° Comprobante Contable */}
            <div>
              <label className="block text-[10px] font-bold text-slate-700 mb-1 flex items-center gap-1">
                <FileText className="w-3 h-3 text-indigo-600" />
                <span>N° Comprobante</span>
              </label>
              <input
                type="text"
                placeholder="Ej: 42, 108..."
                value={filterVoucherNumber}
                onChange={(e) => setFilterVoucherNumber(e.target.value)}
                className="w-full px-2 py-1.5 bg-slate-50 border border-slate-300 rounded text-xs text-slate-800 font-mono focus:bg-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {/* Filtro 6: Tipo de Comprobante */}
            <div>
              <label className="block text-[10px] font-bold text-slate-700 mb-1">
                Tipo Comprobante
              </label>
              <select
                value={filterVoucherType}
                onChange={(e) => setFilterVoucherType(e.target.value as any)}
                className="w-full px-2 py-1.5 bg-slate-50 border border-slate-300 rounded text-xs text-slate-800 focus:bg-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="TODOS">Todos los Tipos</option>
                <option value="Ingreso">Ingreso</option>
                <option value="Egreso">Egreso</option>
                <option value="Traspaso">Traspaso</option>
              </select>
            </div>

          </div>
        )}

        {/* Fila 3: Filtro por Meses + Toggle de Coincidencias Exactas */}
        {showAdvancedFilters && (
          <div className="pt-2 border-t border-slate-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-2 text-xs">
            
            {/* Selector de Meses */}
            <div className="flex items-center gap-1 flex-wrap">
              <span className="text-[10px] font-bold text-slate-500 uppercase mr-1">Mes:</span>
              <button
                onClick={() => setFilterMonth('TODOS')}
                className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors ${
                  filterMonth === 'TODOS'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Todos
              </button>
              {monthsList.map(m => (
                <button
                  key={m.code}
                  onClick={() => setFilterMonth(m.code)}
                  className={`px-1.5 py-0.5 rounded text-[11px] font-semibold transition-colors ${
                    filterMonth === m.code
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {m.name}
                </button>
              ))}
            </div>

            {/* Toggle: Sólo montos con contraparte idéntica */}
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 cursor-pointer bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200 text-emerald-900 font-semibold text-[11px] hover:bg-emerald-100 transition-colors">
                <input
                  type="checkbox"
                  checked={filterOnlyMatchingAmounts}
                  onChange={(e) => setFilterOnlyMatchingAmounts(e.target.checked)}
                  className="rounded text-emerald-600 focus:ring-emerald-500"
                />
                <span> Mostrar sólo montos con contraparte idéntica</span>
              </label>
            </div>

          </div>
        )}
      </div>

      {/* --- POSICIONES POR IDENTIFICADOR (fondos, folios, contratos) --- */}
      {selectedAccount && hayIdentificadores && (
        <div className="bg-white px-3 py-1.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-700">Posiciones por identificador ({posiciones.length})</span>
            <button onClick={() => setVerPosiciones(v => !v)} className="text-[11px] text-indigo-600 hover:underline">{verPosiciones ? 'Ocultar' : 'Mostrar'}</button>
          </div>
          {verPosiciones && (
            <div className="mt-1 max-h-40 overflow-auto">
              <table className="w-full text-[11px]">
                <thead className="text-slate-500"><tr>
                  <th className="text-left py-0.5">Identificador</th><th className="text-right">Mov.</th>
                  <th className="text-right">Aportes (Debe)</th><th className="text-right">Rescates (Haber)</th><th className="text-right">Saldo abierto</th>
                </tr></thead>
                <tbody>
                  {posiciones.map(p => (
                    <tr key={p.id} className="border-t border-slate-100 hover:bg-indigo-50 cursor-pointer" onClick={() => setFilterDoc(p.id === '(sin identificador)' ? '' : p.id)} title="Filtrar las partidas de este identificador">
                      <td className="py-0.5 font-mono">{p.id}</td>
                      <td className="text-right">{p.n}</td>
                      <td className="text-right font-mono">{Math.round(p.cargos).toLocaleString('es-CL')}</td>
                      <td className="text-right font-mono">{Math.round(p.abonos).toLocaleString('es-CL')}</td>
                      <td className={`text-right font-mono font-bold ${Math.round(p.abierto) === 0 ? 'text-emerald-700' : 'text-amber-700'}`}>{Math.round(p.abierto).toLocaleString('es-CL')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* --- TABLA PRINCIPAL DE MOVIMIENTOS: CARGOS VS ABONOS --- */}
      {viewMode === 'CALZADAS' ? (
        /* VISTA DE MOVIMIENTOS YA COMPENSADOS */
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="p-3.5 bg-slate-50 border-b border-slate-200 font-bold text-xs text-slate-800 flex justify-between items-center">
            <span>Histórico de Compensaciones y Pareos</span>
            <span className="text-slate-500 text-[11px] font-normal">
              {gruposCompensados.manuales.length} hecha(s) por usted o por "Compensar todas" (se pueden deshacer con "Descompensar Partidas") · {gruposCompensados.automaticos.length} automática(s) por mismo RUT y documento
            </span>
          </div>

          <div className="divide-y divide-slate-200 max-h-[550px] overflow-y-auto">
            {gruposCompensados.todos.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs">
                No hay compensaciones {filterRut !== 'TODOS' || filterDoc || filterAmount || filterVoucherNumber ? 'con los filtros actuales' : 'registradas para esta cuenta contable aún'}.
              </div>
            ) : (
              gruposCompensados.todos.map((m) => (
                <div key={m.id} className="p-3.5 hover:bg-slate-50/80 transition-colors">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 font-mono font-bold text-[11px] rounded border border-emerald-300">
                        {m.id.startsWith(PREFIJO_AUTO) ? `Documento ${m.matchedLines[0]?.documentRef || ''}` : `Match ID: ${m.id.substr(0, 14)}`}
                      </span>
                      <span className="text-xs text-slate-500 font-medium">
                        {m.id.startsWith(PREFIJO_AUTO) ? `Al ${(m.fechaPareo || '').split('-').reverse().join('-')} · automático por documento` : `Fecha: ${new Date(m.matchDate).toLocaleDateString('es-CL')} | Por: ${m.matchedBy}`}
                      </span>
                      {(() => { const g = vouchers.find(v => m.matchedLines.some(l => l.voucherId === v.id) && ((v as any).origin === 'COMPENSACION' || (v as any).origin === 'PAREO_DIFERENCIA')); return g ? (
                        <span className="px-1.5 py-0.2 bg-sky-100 text-sky-800 text-[10px] font-bold rounded">Con comprobante N° {g.voucherNumber}</span>
                      ) : null; })()}
                                            {m.creationMode === 'AUTOMATICO' && (
                        <span className="px-1.5 py-0.2 bg-indigo-100 text-indigo-700 text-[10px] font-bold rounded">
                          Automático
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="font-mono font-bold text-slate-900 text-sm">
                        Monto: ${m.totalAmount.toLocaleString('es-CL')}
                      </span>
                      {m.id.startsWith(PREFIJO_AUTO) && (
                        <span className="text-[10px] text-slate-500 max-w-[220px]">Automática: se deshace corrigiendo el RUT o el documento en el comprobante.</span>
                      )}
                      {!m.id.startsWith(PREFIJO_AUTO) && (
                      <button
                        onClick={() => handleUnmatchGroup(m.id)}
                        className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded font-semibold text-[11px] flex items-center gap-1 transition-colors"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                        <span>Descompensar Partidas</span>
                      </button>
                      )}
                    </div>
                  </div>

                  {m.notes && (
                    <div className="text-[11px] text-slate-600 bg-slate-100/70 p-1.5 rounded mb-2 italic">
                      Nota: "{m.notes}"
                    </div>
                  )}

                  {/* Tabla interna de las líneas involucradas */}
                  <div className="overflow-x-auto rounded border border-slate-200">
                    <table className="w-full text-[11px] text-left">
                      <thead className="bg-slate-100 text-slate-600 font-bold uppercase text-[10px]">
                        <tr>
                          <th className="p-1.5">Fecha</th>
                          <th className="p-1.5">Voucher</th>
                          <th className="p-1.5">RUT / Auxiliar</th>
                          <th className="p-1.5">Documento</th>
                          <th className="p-1.5">Glosa</th>
                          <th className="p-1.5 text-right">Cargo (Debe)</th>
                          <th className="p-1.5 text-right">Abono (Haber)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {m.matchedLines.map((l, idx) => (
                          <tr key={idx} className="bg-white hover:bg-slate-50">
                            <td className="p-1.5 font-mono">{l.voucherDate}</td>
                            <td className="p-1.5 font-semibold">
                              <button
                                type="button"
                                onClick={() => onOpenVoucher?.(l.voucherId || l.voucherNumber)}
                                className="inline-flex items-center gap-1 font-bold text-xs text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 px-1.5 py-0.5 rounded border border-indigo-200 transition-all cursor-pointer shadow-2xs group"
                                title="Abrir comprobante"
                              >
                                <span>#{l.voucherNumber}</span>
                                <ExternalLink className="w-2.5 h-2.5 text-indigo-500 group-hover:text-indigo-800" />
                              </button>
                            </td>
                            <td className="p-1.5">{l.auxiliaryRut ? `${formatearRut(l.auxiliaryRut)}` : '-'}</td>
                            <td className="p-1.5">{l.documentRef || '-'}</td>
                            <td className="p-1.5 text-slate-700 max-w-xs truncate">{l.gloss}</td>
                            <td className="p-1.5 text-right font-mono font-bold text-slate-900">
                              {l.debit > 0 ? `$${l.debit.toLocaleString('es-CL')}` : '-'}
                            </td>
                            <td className="p-1.5 text-right font-mono font-bold text-slate-900">
                              {l.credit > 0 ? `$${l.credit.toLocaleString('es-CL')}` : '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        /* VISTA DIVIDIDA 2 COLUMNAS (CARGOS DEBES IZQUIERDA VS ABONOS HABERES DERECHA) */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          
          {/* COLUMNA IZQUIERDA: CARGOS (DEBES) */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
            <div className="p-3 bg-slate-900 text-white font-bold text-xs flex justify-between items-center">
              <div className="flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                <span>Cargos (Debes) ({debitLines.length})</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleSelectAllVisible('debit')}
                  className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded text-[10px] font-semibold flex items-center gap-1 border border-slate-700"
                >
                  <CheckSquare className="w-3 h-3" />
                  <span>{todasVisiblesMarcadas('debit') ? 'Quitar selección' : 'Sel. Visibles'}</span>
                </button>
                <span className="font-mono text-emerald-300">
                  Total: ${debitLines.reduce((acc, curr) => acc + curr.debit, 0).toLocaleString('es-CL')}
                </span>
              </div>
            </div>

            {/* Buscador y Orden de la Tabla Debes */}
            <div className="p-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  placeholder="Buscar en Cargos (RUT, Doc, Glosa, Monto)..."
                  value={debitSearchQuery}
                  onChange={(e) => setDebitSearchQuery(e.target.value)}
                  className="w-full pl-7 pr-2 py-1 bg-white border border-slate-200 rounded text-[11px] focus:outline-none focus:border-indigo-500"
                />
                <Search className="w-3 h-3 text-slate-400 absolute left-2 top-2" />
              </div>

              <div className="flex items-center gap-1 text-[11px]">
                <span className="text-slate-500 text-[10px]">Orden:</span>
                <select
                  value={`${debitSortBy}_${debitSortDir}`}
                  onChange={(e) => {
                    const [by, dir] = e.target.value.split('_');
                    setDebitSortBy(by as any);
                    setDebitSortDir(dir as any);
                  }}
                  className="px-1.5 py-1 bg-white border border-slate-200 rounded text-[11px]"
                >
                  <option value="date_asc">Fecha (Antigua a Reciente)</option>
                  <option value="date_desc">Fecha (Reciente a Antigua)</option>
                  <option value="amount_desc">Monto (Mayor a Menor)</option>
                  <option value="amount_asc">Monto (Menor a Mayor)</option>
                  <option value="voucher_asc">Voucher # (Asc)</option>
                  <option value="rut_asc">RUT (A-Z)</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-300px)] min-h-[260px] flex-1">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px] sticky top-0 z-10 border-b border-slate-200">
                  <tr>
                    <th className="p-2 w-8 text-center">Sel</th>
                    <th className="p-2">Fecha</th>
                    <th className="p-2">Vch</th>
                    <th className="p-2">RUT / Auxiliar</th>
                    <th className="p-2">Doc</th>
                    <th className="p-2">Glosa</th>
                    <th className="p-2" title="D clientes, A proveedores, H honorarios: compensada automáticamente. C: el resto o hecha a mano. Más tenue: en un mes distinto. Con fecha al lado: después de la fecha consultada. Sin letra: abierta.">Comp.</th>
                    <th className="p-2 text-right">Monto Cargo</th>
                    <th className="p-2 text-center w-12">Parear</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {debitLines.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-400 text-xs">
                        No hay movimientos de cargo con los filtros actuales.
                      </td>
                    </tr>
                  ) : (
                    debitLines.map((l) => {
                      const isSelected = selectedDebitKeys.includes(l.key);
                      const hasExactMatch = pendingCreditAmounts.has(l.debit);
                      return (
                        <tr
                          key={l.key}
                          onClick={() => {
                            if (l.matchId) return;
                            setSelectedDebitKeys(prev => 
                              prev.includes(l.key) ? prev.filter(k => k !== l.key) : [...prev, l.key]
                            );
                          }}
                          className={`cursor-pointer transition-colors ${
                            l.matchId 
                              ? 'bg-emerald-50/40 text-slate-400' 
                              : isSelected
                              ? 'bg-amber-100/90 font-medium text-amber-900'
                              : hasExactMatch
                              ? 'hover:bg-emerald-50/60'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="px-2 py-0.5 text-center" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              disabled={!!l.matchId}
                              checked={isSelected}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedDebitKeys(prev => [...prev, l.key]);
                                } else {
                                  setSelectedDebitKeys(prev => prev.filter(k => k !== l.key));
                                }
                              }}
                              className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                            />
                          </td>
                          <td className="px-2 py-0.5 font-mono text-[11px] whitespace-nowrap">{l.voucherDate}</td>
                          <td className="px-2 py-0.5 font-semibold">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenVoucher?.(l.voucherId || l.voucherNumber);
                              }}
                              className="inline-flex items-center gap-1 font-bold text-xs text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 px-1.5 py-0.5 rounded border border-indigo-200 transition-all cursor-pointer shadow-2xs group"
                              title="Abrir comprobante"
                            >
                              <span>#{l.voucherNumber}</span>
                              <ExternalLink className="w-2.5 h-2.5 text-indigo-500 group-hover:text-indigo-800" />
                            </button>
                          </td>
                          <td className="px-2 py-0.5 text-[11px]">
                            {l.auxiliaryRut ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectRutLines(l.auxiliaryRut!);
                                }}
                                className="font-mono bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded border border-indigo-200 transition-colors text-[10px] font-bold"
                                title="Filtrar y seleccionar todo este RUT"
                              >
                                {formatearRut(l.auxiliaryRut)}
                              </button>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="px-2 py-0.5 text-[11px]">
                            {l.documentRef ? (
                              <span className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700 font-mono text-[10px]">
                                #{l.documentRef}
                              </span>
                            ) : '-'}
                          </td>
                          <td className="px-2 py-0.5 max-w-[160px] truncate text-[11px] text-slate-700" title={l.gloss}>
                            {l.gloss}
                          </td>
                          <td className="px-2 py-0.5"><MarcaPartida l={l} despues={despuesDe(l)} clase={selectedAccount ? claseAuxiliar(selectedAccount) : null} /></td>
                          <td className="px-2 py-0.5 text-right font-mono font-bold text-slate-900">
                            ${l.debit.toLocaleString('es-CL')}
                          </td>
                          <td className="px-2 py-0.5 text-center" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => handleQuickMatchLine(l)}
                              className={`p-1 rounded text-[10px] font-bold transition-all ${
                                hasExactMatch
                                  ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800 border border-emerald-300'
                                  : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                              }`}
                              title={hasExactMatch ? "¡Contraparte con monto exacto encontrada! Clic para parear" : "Buscar contraparte por este monto"}
                            >
                              <Zap className={`w-3 h-3 ${hasExactMatch ? 'text-emerald-700 fill-emerald-500' : 'text-slate-500'}`} />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* COLUMNA DERECHA: ABONOS (HABERES) */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
            <div className="p-3 bg-slate-900 text-white font-bold text-xs flex justify-between items-center">
              <div className="flex items-center gap-1.5">
                <TrendingDown className="w-4 h-4 text-amber-400" />
                <span>Abonos (Haberes) ({creditLines.length})</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleSelectAllVisible('credit')}
                  className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded text-[10px] font-semibold flex items-center gap-1 border border-slate-700"
                >
                  <CheckSquare className="w-3 h-3" />
                  <span>{todasVisiblesMarcadas('credit') ? 'Quitar selección' : 'Sel. Visibles'}</span>
                </button>
                <span className="font-mono text-amber-300">
                  Total: ${creditLines.reduce((acc, curr) => acc + curr.credit, 0).toLocaleString('es-CL')}
                </span>
              </div>
            </div>

            {/* Buscador y Orden de la Tabla Haberes */}
            <div className="p-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  placeholder="Buscar en Abonos (RUT, Doc, Glosa, Monto)..."
                  value={creditSearchQuery}
                  onChange={(e) => setCreditSearchQuery(e.target.value)}
                  className="w-full pl-7 pr-2 py-1 bg-white border border-slate-200 rounded text-[11px] focus:outline-none focus:border-indigo-500"
                />
                <Search className="w-3 h-3 text-slate-400 absolute left-2 top-2" />
              </div>

              <div className="flex items-center gap-1 text-[11px]">
                <span className="text-slate-500 text-[10px]">Orden:</span>
                <select
                  value={`${creditSortBy}_${creditSortDir}`}
                  onChange={(e) => {
                    const [by, dir] = e.target.value.split('_');
                    setCreditSortBy(by as any);
                    setCreditSortDir(dir as any);
                  }}
                  className="px-1.5 py-1 bg-white border border-slate-200 rounded text-[11px]"
                >
                  <option value="date_asc">Fecha (Antigua a Reciente)</option>
                  <option value="date_desc">Fecha (Reciente a Antigua)</option>
                  <option value="amount_desc">Monto (Mayor a Menor)</option>
                  <option value="amount_asc">Monto (Menor a Mayor)</option>
                  <option value="voucher_asc">Voucher # (Asc)</option>
                  <option value="rut_asc">RUT (A-Z)</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-300px)] min-h-[260px] flex-1">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px] sticky top-0 z-10 border-b border-slate-200">
                  <tr>
                    <th className="p-2 w-8 text-center">Sel</th>
                    <th className="p-2">Fecha</th>
                    <th className="p-2">Vch</th>
                    <th className="p-2">RUT / Auxiliar</th>
                    <th className="p-2">Doc</th>
                    <th className="p-2">Glosa</th>
                    <th className="p-2" title="D clientes, A proveedores, H honorarios: compensada automáticamente. C: el resto o hecha a mano. Más tenue: en un mes distinto. Con fecha al lado: después de la fecha consultada. Sin letra: abierta.">Comp.</th>
                    <th className="p-2 text-right">Monto Abono</th>
                    <th className="p-2 text-center w-12">Parear</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {creditLines.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-400 text-xs">
                        No hay movimientos de abono con los filtros actuales.
                      </td>
                    </tr>
                  ) : (
                    creditLines.map((l) => {
                      const isSelected = selectedCreditKeys.includes(l.key);
                      const hasExactMatch = pendingDebitAmounts.has(l.credit);
                      return (
                        <tr
                          key={l.key}
                          onClick={() => {
                            if (l.matchId) return;
                            setSelectedCreditKeys(prev => 
                              prev.includes(l.key) ? prev.filter(k => k !== l.key) : [...prev, l.key]
                            );
                          }}
                          className={`cursor-pointer transition-colors ${
                            l.matchId 
                              ? 'bg-emerald-50/40 text-slate-400' 
                              : isSelected
                              ? 'bg-amber-100/90 font-medium text-amber-900'
                              : hasExactMatch
                              ? 'hover:bg-emerald-50/60'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="px-2 py-0.5 text-center" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              disabled={!!l.matchId}
                              checked={isSelected}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedCreditKeys(prev => [...prev, l.key]);
                                } else {
                                  setSelectedCreditKeys(prev => prev.filter(k => k !== l.key));
                                }
                              }}
                              className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                            />
                          </td>
                          <td className="px-2 py-0.5 font-mono text-[11px] whitespace-nowrap">{l.voucherDate}</td>
                          <td className="px-2 py-0.5 font-semibold">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenVoucher?.(l.voucherId || l.voucherNumber);
                              }}
                              className="inline-flex items-center gap-1 font-bold text-xs text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 px-1.5 py-0.5 rounded border border-indigo-200 transition-all cursor-pointer shadow-2xs group"
                              title="Abrir comprobante"
                            >
                              <span>#{l.voucherNumber}</span>
                              <ExternalLink className="w-2.5 h-2.5 text-indigo-500 group-hover:text-indigo-800" />
                            </button>
                          </td>
                          <td className="px-2 py-0.5 text-[11px]">
                            {l.auxiliaryRut ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectRutLines(l.auxiliaryRut!);
                                }}
                                className="font-mono bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded border border-indigo-200 transition-colors text-[10px] font-bold"
                                title="Filtrar y seleccionar todo este RUT"
                              >
                                {formatearRut(l.auxiliaryRut)}
                              </button>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="px-2 py-0.5 text-[11px]">
                            {l.documentRef ? (
                              <span className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700 font-mono text-[10px]">
                                #{l.documentRef}
                              </span>
                            ) : '-'}
                          </td>
                          <td className="px-2 py-0.5 max-w-[160px] truncate text-[11px] text-slate-700" title={l.gloss}>
                            {l.gloss}
                          </td>
                          <td className="px-2 py-0.5"><MarcaPartida l={l} despues={despuesDe(l)} clase={selectedAccount ? claseAuxiliar(selectedAccount) : null} /></td>
                          <td className="px-2 py-0.5 text-right font-mono font-bold text-slate-900">
                            ${l.credit.toLocaleString('es-CL')}
                          </td>
                          <td className="px-2 py-0.5 text-center" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => handleQuickMatchLine(l)}
                              className={`p-1 rounded text-[10px] font-bold transition-all ${
                                hasExactMatch
                                  ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800 border border-emerald-300'
                                  : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                              }`}
                              title={hasExactMatch ? "¡Contraparte con monto exacto encontrada! Clic para parear" : "Buscar contraparte por este monto"}
                            >
                              <Zap className={`w-3 h-3 ${hasExactMatch ? 'text-emerald-700 fill-emerald-500' : 'text-slate-500'}`} />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>


          {/* COMPENSAR CON OTRAS CUENTAS */}
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-2xs p-3 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-800">Compensar con otra cuenta</span>
              <select value={cuentaPorAgregar} onChange={e => setCuentaPorAgregar(e.target.value)} className="border border-slate-300 rounded-md text-xs px-2 py-1 max-w-[320px]">
                <option value="">— Elige la cuenta —</option>
                {accounts.filter(a => a.isImputable && a.id !== selectedAccountId && !cuentasExtra.includes(a.id)).sort((a, b) => a.code.localeCompare(b.code)).map(a => (
                  <option key={a.id} value={a.id}>{a.code} {a.name}</option>
                ))}
              </select>
              <button type="button" disabled={!cuentaPorAgregar} onClick={() => { setCuentasExtra(prev => [...prev, cuentaPorAgregar]); setCuentaPorAgregar(''); }}
                className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded-md text-xs font-bold">Agregar cuenta</button>
              <span className="text-[11px] text-slate-500">Sus partidas abiertas aparecen aquí; marca las que compensas. Con otra cuenta u otro RUT se genera el comprobante de compensación.</span>
            </div>
            {cuentasExtra.map(id => {
              const a = accounts.find(x => x.id === id);
              if (!a) return null;
              const q = (buscarExtra[id] || '').toLowerCase().trim();
              const filas = (lineasExtra[id] || []).filter(l => !q || `${l.auxiliaryRut || ''} ${l.auxiliaryName || ''} ${l.documentRef || ''} ${l.gloss || ''} ${l.debit || l.credit} ${l.voucherNumber}`.toLowerCase().includes(q));
              const marcada = (l: ExtVoucherLine) => (l.debit > 0 ? selectedDebitKeys : selectedCreditKeys).includes(l.key);
              const alternar = (l: ExtVoucherLine) => {
                const set = l.debit > 0 ? setSelectedDebitKeys : setSelectedCreditKeys;
                set(prev => prev.includes(l.key) ? prev.filter(k => k !== l.key) : [...prev, l.key]);
              };
              return (
                <div key={id} className="border border-indigo-200 rounded-lg overflow-hidden">
                  <div className="flex flex-wrap items-center gap-2 bg-indigo-50 px-3 py-2">
                    <span className="text-xs font-bold text-indigo-900">{a.code} {a.name}</span>
                    {a.requiereAuxiliarRUT && <span className="text-[10px] text-indigo-700">[Exige RUT]</span>}
                    <span className="text-[11px] text-slate-500">{(lineasExtra[id] || []).length} partida(s) abierta(s)</span>
                    <input value={buscarExtra[id] || ''} onChange={e => setBuscarExtra(prev => ({ ...prev, [id]: e.target.value }))} placeholder="Buscar RUT, documento, glosa, monto…" className="ml-auto border border-slate-300 rounded-md text-xs px-2 py-1 w-56" />
                    <button type="button" onClick={() => {
                      const keys = new Set((lineasExtra[id] || []).map(l => l.key));
                      setSelectedDebitKeys(prev => prev.filter(k => !keys.has(k)));
                      setSelectedCreditKeys(prev => prev.filter(k => !keys.has(k)));
                      setCuentasExtra(prev => prev.filter(x => x !== id));
                    }} className="text-xs text-red-600 hover:underline">Quitar cuenta</button>
                  </div>
                  <div className="max-h-72 overflow-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-500 sticky top-0">
                        <tr><th className="p-1.5 w-8">Sel</th><th className="p-1.5 text-left">Fecha</th><th className="p-1.5 text-left">VCH</th><th className="p-1.5 text-left">RUT / Auxiliar</th><th className="p-1.5 text-left">Doc</th><th className="p-1.5 text-left">Glosa</th><th className="p-1.5 text-right">Cargo</th><th className="p-1.5 text-right">Abono</th></tr>
                      </thead>
                      <tbody>
                        {filas.length === 0 && <tr><td colSpan={8} className="p-3 text-center text-slate-400">Sin partidas abiertas{q ? ' con esa búsqueda' : ''}.</td></tr>}
                        {filas.map(l => (
                          <tr key={l.key} onClick={() => alternar(l)} className={`cursor-pointer border-t border-slate-100 ${marcada(l) ? 'bg-amber-50' : 'hover:bg-slate-50'}`}>
                            <td className="p-1.5 text-center"><input type="checkbox" readOnly checked={marcada(l)} /></td>
                            <td className="p-1.5 whitespace-nowrap">{(l.voucherDate || '').slice(0, 10).split('-').reverse().join('/')}</td>
                            <td className="p-1.5">#{l.voucherNumber}</td>
                            <td className="p-1.5">{l.auxiliaryRut ? `${formatearRut(l.auxiliaryRut)} ${l.auxiliaryName || ''}` : '—'}</td>
                            <td className="p-1.5">{l.documentRef || ''}</td>
                            <td className="p-1.5 truncate max-w-[240px]">{l.gloss}</td>
                            <td className="p-1.5 text-right font-mono">{l.debit ? `$${l.debit.toLocaleString('es-CL')}` : ''}</td>
                            <td className="p-1.5 text-right font-mono">{l.credit ? `$${l.credit.toLocaleString('es-CL')}` : ''}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* --- PANEL FLOTANTE INFERIOR DE CONFIRMACIÓN DE COMPENSACIÓN --- */}
      {(selectedDebitKeys.length > 0 || selectedCreditKeys.length > 0) && (
        <>
        {/* Espacio para que la banda flotante no tape las últimas filas */}
        <div className="h-40" aria-hidden="true" />
        <div className="fixed bottom-4 right-4 left-4 md:left-64 z-40 bg-slate-900 text-white p-3 rounded-2xl shadow-2xl border border-slate-700 animate-slideUp">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            
            {/* Resumen matemático de la selección */}
            <div className="space-y-1">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-xs font-bold text-slate-300">
                  Compensación Activa
                </span>
                <span className="px-2.5 py-0.5 bg-slate-800 text-emerald-300 rounded-md text-xs font-mono font-bold border border-slate-700">
                  {selectionMath.selectedDebitsCount} Cargo(s): ${selectionMath.sumDebits.toLocaleString('es-CL')}
                </span>
                <span className="text-slate-500 font-bold">↔</span>
                <span className="px-2.5 py-0.5 bg-slate-800 text-amber-300 rounded-md text-xs font-mono font-bold border border-slate-700">
                  {selectionMath.selectedCreditsCount} Abono(s): ${selectionMath.sumCredits.toLocaleString('es-CL')}
                </span>
              </div>

              <div className="text-xs flex items-center gap-2 flex-wrap">
                <span>Diferencia:</span>
                <span className={`font-mono font-bold text-sm px-2.5 py-0.5 rounded-md ${
                  selectionMath.diff === 0 && selectionMath.sumDebits > 0
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                }`}>
                  ${selectionMath.diff.toLocaleString('es-CL')}
                </span>
                {selectionMath.diff === 0 && selectionMath.sumDebits > 0 ? (
                  <span className="text-emerald-400 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-4 h-4" /> Cuadrado Exacto (Listo para compensar)
                  </span>
                ) : (
                  <span className="text-rose-400 text-[11px]">
                    (Faltan ${selectionMath.diff.toLocaleString('es-CL')} para igualar cargos y abonos)
                  </span>
                )}
              </div>
            </div>

            {/* Cómo se compensa: solo marcar, o comprobante (otro RUT / otra cuenta / diferencia) */}
            {partidasSel.length > 0 && (
              <div className="flex flex-col gap-1.5 bg-slate-800 border border-slate-600 rounded-lg px-2.5 py-2 max-h-[45vh] overflow-auto min-w-0">
                {planComp.modo === 'SOLO_MARCAR' ? (
                  <span className="text-[11px] text-emerald-200">Misma cuenta y mismo RUT: se marca como compensado (sin comprobante).</span>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] text-sky-200">
                        {planComp.grupos > 1 ? `Hay ${new Set(partidasSel.map(p => p.accountId)).size > 1 ? 'otra cuenta' : 'otro RUT'}: ` : 'Con diferencia: '}
                        se genera un comprobante de compensación, una línea por partida{planComp.lineas.length ? ` (${planComp.lineas.length} líneas)` : ''}.
                      </span>
                      <label className="text-[11px] text-slate-300 flex items-center gap-1">Fecha
                        <input type="date" value={fechaComp} onChange={e => setFechaComp(e.target.value)} className="bg-slate-900 border border-slate-600 text-white rounded px-1.5 py-0.5 text-[11px]" />
                      </label>
                    </div>
                    {(planComp.diferencia !== 0 || filasDif.length > 0) && (
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-[11px]">
                          <span className={planComp.falta === 0 ? 'text-emerald-300 font-bold' : 'text-amber-200 font-bold'}>
                            {planComp.falta === 0 ? 'Diferencia registrada: compensación en 0' : `Falta registrar $${Math.abs(planComp.falta).toLocaleString('es-CL')} al ${planComp.falta > 0 ? 'Debe' : 'Haber'}`}
                          </span>
                          <button type="button" onClick={agregarFilaDif} className="px-2 py-0.5 bg-amber-500 hover:bg-amber-400 text-slate-900 rounded font-bold">+ Línea de diferencia</button>
                        </div>
                        {filasDif.map(f => {
                          const a = accounts.find(x => x.id === f.accountId);
                          const set = (cambio: Partial<FilaDif>) => setFilasDif(prev => prev.map(x => x.id === f.id ? { ...x, ...cambio } : x));
                          return (
                            <div key={f.id} className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <select value={f.accountId} onChange={e => set({ accountId: e.target.value, rut: '', centro: '', item: '' })} className="bg-slate-900 border border-slate-600 text-white rounded px-1 py-0.5 max-w-[220px]">
                                <option value="">— Cuenta —</option>
                                {accounts.filter(x => x.isImputable).sort((x, y) => x.code.localeCompare(y.code)).map(x => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}
                              </select>
                              <select value={f.lado} onChange={e => set({ lado: e.target.value as 'D' | 'H' })} className="bg-slate-900 border border-slate-600 text-white rounded px-1 py-0.5">
                                <option value="D">Debe</option><option value="H">Haber</option>
                              </select>
                              <input inputMode="numeric" value={f.monto} onChange={e => set({ monto: e.target.value.replace(/[^0-9]/g, '') })} placeholder="Monto" className="bg-slate-900 border border-slate-600 text-white rounded px-1.5 py-0.5 w-24 text-right" />
                              {a?.requiereAuxiliarRUT && (
                                <select value={f.rut} onChange={e => set({ rut: e.target.value })} className="bg-slate-900 border border-slate-600 text-white rounded px-1 py-0.5 max-w-[200px]">
                                  <option value="">— RUT —</option>
                                  {auxiliaries.slice().sort((x, y) => x.name.localeCompare(y.name)).map(x => <option key={x.id} value={x.rut}>{formatearRut(x.rut)} {x.name}</option>)}
                                </select>
                              )}
                              {a?.requiereCentroCosto && (
                                <select value={f.centro} onChange={e => set({ centro: e.target.value })} className="bg-slate-900 border border-slate-600 text-white rounded px-1 py-0.5 max-w-[160px]">
                                  <option value="">— Centro de costo —</option>
                                  {costCenters.map(c => <option key={c.id} value={c.code}>{c.code} {c.name}</option>)}
                                </select>
                              )}
                              {a?.requiereItemGasto && (
                                <select value={f.item} onChange={e => set({ item: e.target.value })} className="bg-slate-900 border border-slate-600 text-white rounded px-1 py-0.5 max-w-[160px]">
                                  <option value="">— Ítem —</option>
                                  {expenseItems.map(c => <option key={c.id} value={c.code}>{c.code} {c.name}</option>)}
                                </select>
                              )}
                              <input value={f.glosa} onChange={e => set({ glosa: e.target.value })} placeholder="Glosa (ej. Corrección monetaria)" className="bg-slate-900 border border-slate-600 text-white rounded px-1.5 py-0.5 w-48" />
                              <button type="button" onClick={() => setFilasDif(prev => prev.filter(x => x.id !== f.id))} className="text-red-300 hover:text-red-200">Quitar</button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Pareo parcial: se compensa hasta el monto menor y el resto queda abierto */}
            {puedeParcial && (
              <div className="flex items-center gap-2 bg-slate-800 border border-sky-500/40 rounded-lg px-2 py-1.5">
                <span className="text-[11px] text-sky-200 max-w-[210px] leading-tight">
                  Parear ${Math.round(repartoSel.monto).toLocaleString('es-CL')} y dejar abierto ${Math.round(selectionMath.sumDebits > selectionMath.sumCredits ? repartoSel.restoDebitos : repartoSel.restoCreditos).toLocaleString('es-CL')} ({selectionMath.sumDebits > selectionMath.sumCredits ? 'cargos' : 'abonos'}, de la partida más antigua a la más nueva)
                </span>
                <button
                  onClick={handlePartialMatch}
                  className="px-3 py-1.5 bg-sky-500 hover:bg-sky-400 text-slate-900 rounded-md font-bold text-[11px] whitespace-nowrap"
                  title="Parea hasta el monto menor; lo que sobra del lado mayor sigue como partida abierta"
                >
                  Parear parcialmente
                </button>
              </div>
            )}

            {/* Ingrese nota y botón final de Compensar */}
            <div className="flex items-center gap-2 w-full md:w-auto">
              <input
                type="text"
                placeholder="Glosa/Nota (ej: Compensación Facturas vs Pago)..."
                value={matchNotes}
                onChange={(e) => setMatchNotes(e.target.value)}
                className="bg-slate-800 border border-slate-700 text-white placeholder-slate-400 text-xs px-3 py-2 rounded-lg focus:outline-none focus:border-amber-400 flex-1 md:w-64"
              />

              <button
                onClick={handleCompensar}
                disabled={!puedeCompensar}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white rounded-lg font-bold text-xs flex items-center gap-2 transition-colors flex-shrink-0 shadow-lg cursor-pointer disabled:cursor-not-allowed"
              >
                <Link2 className="w-4 h-4" />
                <span>Compensar Partidas</span>
              </button>
            </div>

          </div>
        </div>
        </>
      )}

    </div>
  );
}
