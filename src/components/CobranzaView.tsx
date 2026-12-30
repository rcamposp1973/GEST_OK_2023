import { faltaCuenta } from '../utils/voucherValidation';
import { registrarAsiento, anularAsiento } from '../servicios/finanzas';
import { formatearRut } from '../utils/rutFormato';
import { getNextVoucherNumber } from '../utils/voucherCounter';
import { exigirCuadre } from '../utils/capaContable';
import React, { useState, useEffect, useMemo } from 'react';
import { db, auth } from '../lib/firebase';
import { collection, getDocs, addDoc, updateDoc, deleteDoc, doc, setDoc } from 'firebase/firestore';
import { Company, ChartOfAccount, Auxiliary, RCVDocument, Voucher, CollectionRecord, CollectionItem, FiscalPeriodYear, AccountMatch, MatchedLineRef } from '../types';
import { checkIsPeriodClosed } from '../utils/periodUtils';
import { logAuditEvent } from '../utils/auditLogger';
import PartidasSinDocumento from './PartidasSinDocumento';
import { carteraDesdeLibros, esNotaCredito as isNotaCredito } from '../utils/cartera';
import { cuentasDelLado } from '../utils/saldoDocumentos';
import { hoyISO } from '../utils/observerReports';
import { fechaCL } from '../utils/fechasChile';
import { useCalces } from '../hooks/useCalces';
import { normRut } from '../utils/compensacionGlobal';
import { sanitizeVoucherLines } from '../utils/voucherValidation';
import { getOrganizedPaymentAccounts, isDefaultBankAccount, isFondoFijoOrCaja } from '../utils/paymentAccountUtils';
import PaymentAccountsConfigModal from './PaymentAccountsConfigModal';

const pesos = (n: number) => `${n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('es-CL')}`;

interface CobranzaViewProps {
  studyId: string;
  company: Company;
  accounts: ChartOfAccount[];
  auxiliaries: Auxiliary[];
  rcvDocuments: RCVDocument[];
  vouchers: Voucher[];
  fiscalYears: FiscalPeriodYear[];
  onVouchersUpdated?: () => void;
  onOpenVoucher?: (id: string) => void;
  /** Parámetros RCV: cuenta de clientes por defecto */
  rcvParams?: { defaultCustomerAccountId?: string } | null;
}


const TRAMOS: Record<string, { nombre: string; color: string }> = {
  AL_DIA: { nombre: 'Al día', color: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  '1_30': { nombre: '1 a 30 días', color: 'bg-sky-100 text-sky-800 border-sky-200' },
  '31_60': { nombre: '31 a 60 días', color: 'bg-blue-100 text-blue-800 border-blue-200' },
  '61_90': { nombre: '61 a 90 días', color: 'bg-amber-100 text-amber-800 border-amber-200' },
  MAS_90: { nombre: 'Más de 90 días', color: 'bg-rose-100 text-rose-800 border-rose-200 font-bold' },
  SIN_CONTABILIZAR: { nombre: 'Sin contabilizar', color: 'bg-slate-100 text-slate-700 border-slate-300' },
};

export default function CobranzaView({
  studyId,
  company,
  accounts,
  auxiliaries,
  rcvDocuments,
  vouchers,
  fiscalYears,
  onVouchersUpdated,
  onOpenVoucher,
  rcvParams
}: CobranzaViewProps) {
  const [collectionRecords, setCollectionRecords] = useState<CollectionRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'pendientes' | 'historial' | 'cuentaCorriente'>('pendientes');

  // Filters
  const [agingFilter, setAgingFilter] = useState<string>('Todos');
  const [isAgingCollapsed, setIsAgingCollapsed] = useState<boolean>(false);
  const [customerSearch, setCustomerSearch] = useState<string>('');
  const [selectedCustomerRut, setSelectedCustomerRut] = useState<string>('');

  // Column Specific Filters
  const [colFilterDate, setColFilterDate] = useState<string>('');
  const [colFilterType, setColFilterType] = useState<string>('Todos');
  const [colFilterFolio, setColFilterFolio] = useState<string>('');
  const [colFilterRut, setColFilterRut] = useState<string>('');
  const [colFilterRazon, setColFilterRazon] = useState<string>('');
  const [colFilterDays, setColFilterDays] = useState<string>('');
  const [colFilterAging, setColFilterAging] = useState<string>('Todos');
  const [colFilterAmount, setColFilterAmount] = useState<string>('');

  // New Collection Form
  const [showCollectModal, setShowCollectModal] = useState<boolean>(false);
  const [collectDate, setCollectDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [collectPeriod, setCollectPeriod] = useState<string>(new Date().toISOString().slice(0, 7));
  const [paymentMethod, setPaymentMethod] = useState<'Transferencia' | 'Efectivo' | 'Cheque' | 'Transbank' | 'Compensación' | 'Otro'>('Transferencia');
  const [compensationMode, setCompensationMode] = useState<'SIN_BANCO' | 'MIXTO'>('SIN_BANCO');
  const [selectedDepositAccountId, setSelectedDepositAccountId] = useState<string>('');
  const [collectGloss, setCollectGloss] = useState<string>('Recaudación y cobro de facturas de venta');
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<{ [id: string]: number }>({});
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Configurable Payment/Collection Accounts
  const [customPaymentAccountIds, setCustomPaymentAccountIds] = useState<string[]>(
    company.customPaymentAccountIds || []
  );
  const [showConfigModal, setShowConfigModal] = useState<boolean>(false);
  const [showAllAccounts, setShowAllAccounts] = useState<boolean>(false);

  const companyRef = doc(db, 'studies', studyId, 'companies', company.id);

  // Organized accounts (Default banks vs Custom enabled vs All others)
  const {
    defaultBanks,
    customEnabled,
    allOtherAccounts,
    availableForSelection
  } = useMemo(() => {
    return getOrganizedPaymentAccounts(accounts, customPaymentAccountIds);
  }, [accounts, customPaymentAccountIds]);

  useEffect(() => {
    if (availableForSelection.length > 0 && (!selectedDepositAccountId || !accounts.some(a => a.id === selectedDepositAccountId))) {
      setSelectedDepositAccountId(availableForSelection[0].id);
    }
  }, [availableForSelection, selectedDepositAccountId, accounts]);

  // Fetch Collections
  // Compensaciones: sin ellas no se listan documentos, porque uno ya cerrado se vería pendiente
  const { calces, error: errorCalces, recargar } = useCalces(studyId, company.id, vouchers);

  const fetchCollections = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(companyRef, 'collections'));
      const recs = snap.docs.map(d => ({ id: d.id, ...d.data() } as CollectionRecord));
      recs.sort((a, b) => (b.recordNumber || 0) - (a.recordNumber || 0));
      setCollectionRecords(recs);
    } catch (err) {
      console.error('Error loading collection records:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCollections();
  }, [company.id]);

  // Lo pendiente sale de los libros (auxiliar único), igual que en Auxiliares y Antigüedad de deudas
  const cartera = useMemo(() => (calces && !loading ? carteraDesdeLibros({
    vouchers, matches: calces, accounts, rcv: rcvDocuments, lado: 'COBRAR', hoy: hoyISO(), rutEmpresa: company.rut,
    operaciones: collectionRecords.map(r => ({ nombre: `la recaudación N° ${r.recordNumber}`, anulada: r.status === 'Anulado', voucherId: r.voucherId, items: r.items })),
  }) : { documentos: [], otros: [], sinContabilizar: [], total: 0 }), [calces, loading, vouchers, accounts, rcvDocuments, collectionRecords, company.rut]);
  const invoicesWithAging = useMemo(() => [...cartera.documentos, ...cartera.sinContabilizar].map(d => {
    const agingCategory = d.contabilizado ? d.tramo : 'SIN_CONTABILIZAR';
    return { ...d, customerRut: d.rut, customerName: d.nombre, diffDays: d.dias, agingCategory, agingLabel: d.esNota && d.contabilizado ? 'Rebaja' : TRAMOS[agingCategory].nombre,
      badgeColor: d.esNota && d.contabilizado ? 'bg-rose-100 text-rose-800 border-rose-300 font-bold' : TRAMOS[agingCategory].color };
  }), [cartera]);

  // Por tramo: documentos, menos notas de crédito, más pagos sin documento y saldos a favor. La suma es el saldo del mayor.
  const agingStats = useMemo(() => {
    const tramos: Record<string, { suma: number; docs: number }> = {};
    ['AL_DIA', '1_30', '31_60', '61_90', 'MAS_90'].forEach(k => { tramos[k] = { suma: 0, docs: 0 }; });
    cartera.documentos.forEach(d => { tramos[d.tramo].suma += d.esNota ? -d.montoTotal : d.montoTotal; tramos[d.tramo].docs++; });
    cartera.otros.forEach(o => { tramos[o.tramo].suma += o.saldo; tramos[o.tramo].docs++; });
    return { totalPending: cartera.total, totalCount: cartera.documentos.length, tramos,
      otros: cartera.otros.reduce((t, o) => t + o.saldo, 0), sinContabilizar: cartera.sinContabilizar.reduce((t, d) => t + (d.esNota ? -d.montoTotal : d.montoTotal), 0) };
  }, [cartera]);

  // Partidas sin documento: siguen el mismo filtro de tramo y la búsqueda
  const otrosVisibles = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return cartera.otros.filter(o => (agingFilter === 'Todos' || o.tramo === agingFilter) && (!q || `${o.rut} ${o.nombre} ${o.numero} ${o.glosa}`.toLowerCase().includes(q)));
  }, [cartera, agingFilter, customerSearch]);

  // Filtered Pending Invoices
  const filteredPending = useMemo(() => {
    return invoicesWithAging.filter(inv => {
      if (agingFilter !== 'Todos' && inv.agingCategory !== agingFilter) return false;
      if (customerSearch.trim()) {
        const q = customerSearch.toLowerCase();
        const rutMatch = inv.rut.toLowerCase().includes(q);
        const nameMatch = inv.nombre.toLowerCase().includes(q);
        const folioMatch = String(inv.folio || '').toLowerCase().includes(q);
        if (!rutMatch && !nameMatch && !folioMatch) return false;
      }
      // Column search filters
      if (colFilterDate.trim() && !`${fechaCL(inv.fechaEmision)} ${inv.fechaEmision}`.includes(colFilterDate.toLowerCase().trim())) {
        return false;
      }
      if (colFilterType !== 'Todos') {
        if (colFilterType === '61' && !isNotaCredito(inv.tipoDoc)) return false;
        if (colFilterType !== '61' && String(inv.tipoDoc) !== colFilterType) return false;
      }
      if (colFilterFolio.trim() && !String(inv.folio).toLowerCase().includes(colFilterFolio.toLowerCase().trim())) {
        return false;
      }
      if (colFilterRut.trim() && !inv.rut.toLowerCase().includes(colFilterRut.toLowerCase().trim())) {
        return false;
      }
      if (colFilterRazon.trim() && !inv.nombre.toLowerCase().includes(colFilterRazon.toLowerCase().trim())) {
        return false;
      }
      if (colFilterDays.trim() && !String(inv.diffDays).includes(colFilterDays.trim())) {
        return false;
      }
      if (colFilterAging !== 'Todos' && inv.agingCategory !== colFilterAging) {
        return false;
      }
      if (colFilterAmount.trim() && !String(inv.montoTotal).includes(colFilterAmount.trim())) {
        return false;
      }
      return true;
    });
  }, [invoicesWithAging, agingFilter, customerSearch, colFilterDate, colFilterType, colFilterFolio, colFilterRut, colFilterRazon, colFilterDays, colFilterAging, colFilterAmount]);

  // Toggle selection for collection
  const toggleSelectInvoice = (id: string, total: number) => {
    setSelectedInvoiceIds(prev => {
      const next = { ...prev };
      if (next[id] !== undefined) {
        delete next[id];
      } else {
        next[id] = total;
      }
      return next;
    });
  };

  // Selected invoices for collection
  const selectedItemsToCollect = useMemo(() => {
    const items: CollectionItem[] = [];
    invoicesWithAging.forEach(inv => {
      if (selectedInvoiceIds[inv.id] !== undefined) {
        items.push({
          ...(inv.rcvDocId ? { rcvDocId: inv.rcvDocId } : {}),
          ...(inv.cuentaId ? { cuentaId: inv.cuentaId } : {}),
          rut: inv.rut,
          razonSocial: inv.nombre,
          tipoDoc: inv.tipoDoc,
          folio: inv.folio,
          montoTotal: inv.montoTotal,
          montoCobrado: selectedInvoiceIds[inv.id]
        });
      }
    });

    const facturas = items.filter(it => !isNotaCredito(it.tipoDoc));
    const notasCredito = items.filter(it => isNotaCredito(it.tipoDoc));

    const totalFacturas = facturas.reduce((s, it) => s + Math.abs(it.montoCobrado), 0);
    const totalNC = notasCredito.reduce((s, it) => s + Math.abs(it.montoCobrado), 0);
    const netDifference = totalFacturas - totalNC;

    const hasInvoices = facturas.length > 0;
    const hasNC = notasCredito.length > 0;
    const isCompensation = hasInvoices && hasNC;
    const isExactMatch = isCompensation && totalFacturas === totalNC;
    const compensatedAmount = isCompensation ? Math.min(totalFacturas, totalNC) : 0;

    return {
      items,
      facturas,
      notasCredito,
      totalFacturas,
      totalNC,
      netDifference,
      hasInvoices,
      hasNC,
      isCompensation,
      isExactMatch,
      compensatedAmount,
      total: isCompensation && totalFacturas === totalNC ? 0 : netDifference
    };
  }, [invoicesWithAging, selectedInvoiceIds]);

  // Sync default gloss and payment method when selection changes to/from NC compensation
  useEffect(() => {
    if (showCollectModal && selectedItemsToCollect.isCompensation) {
      const ncFolios = selectedItemsToCollect.notasCredito.map(n => `NC ${n.folio}`).join(', ');
      const facFolios = selectedItemsToCollect.facturas.map(f => `FAC ${f.folio}`).join(', ');
      const clientName = selectedItemsToCollect.items[0]?.razonSocial || 'Cliente';
      setCollectGloss(`Compensación ${ncFolios} con ${facFolios} - ${clientName}`);
      setPaymentMethod('Compensación');
      setCompensationMode('SIN_BANCO');
    }
  }, [showCollectModal, selectedItemsToCollect.isCompensation]);

  // Handle Process Collection & Generate Voucher (Traspaso o Ingreso)
  const handleProcessCollection = async () => {
    if (selectedItemsToCollect.items.length === 0) {
      alert('Seleccione al menos un documento para procesar.');
      return;
    }

    const periodCheck = checkIsPeriodClosed(collectPeriod, fiscalYears);
    if (periodCheck.isClosed) {
      alert(periodCheck.errorMsg);
      return;
    }

    const isComp = selectedItemsToCollect.isCompensation;
    const isExact = selectedItemsToCollect.isExactMatch;
    
    // DETECCIÓN INTELIGENTE: Si es calce exacto de NC con Factura, o el usuario seleccionó modo SIN_BANCO,
    // o el monto neto es 0, o el medio de pago es Compensación, LA LÍNEA DE BANCO NO SE UTILIZA.
    const isBankUsed = !(
      isExact || 
      (isComp && compensationMode === 'SIN_BANCO') || 
      selectedItemsToCollect.total === 0 || 
      paymentMethod === 'Compensación'
    );

    let depositAcc: ChartOfAccount | undefined;
    if (isBankUsed) {
      if (!selectedDepositAccountId) {
        alert('Seleccione la cuenta bancaria o caja de destino para el saldo.');
        return;
      }

      depositAcc = accounts.find(a => a.id === selectedDepositAccountId);
      if (!depositAcc) {
        alert('Cuenta contable no encontrada.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const nextRecordNumber = (collectionRecords.length > 0 ? Math.max(...collectionRecords.map(r => r.recordNumber || 0)) : 0) + 1;
      const nextVoucherNumber = await getNextVoucherNumber(studyId, company.id, 0, vouchers.reduce((m, v) => Math.max(m, v.voucherNumber || 0), 0));

      // Cada documento se rebaja en la cuenta donde está registrado. Si aún no está contabilizado: la de Parámetros RCV o la única de clientes.
      const deClientes = cuentasDelLado(accounts, 'COBRAR');
      const porDefecto = accounts.find(a => a.id === rcvParams?.defaultCustomerAccountId) || (deClientes.length === 1 ? deClientes[0] : undefined);
      const cuentasItems = selectedItemsToCollect.items.map(it => accounts.find(a => a.id === it.cuentaId) || porDefecto || faltaCuenta('Clientes por Cobrar (Parámetros RCV)'));
      const customerReceivableAcc = cuentasItems.every(c => c.id === cuentasItems[0].id) ? cuentasItems[0] : null;
      // Compensación pura con montos distintos: el lado mayor se usa solo hasta lo compensable
      const tope = !isBankUsed && isComp && !isExact ? selectedItemsToCollect.compensatedAmount : Infinity;
      const queda = { nota: tope, factura: tope };

      // 1. Líneas contables de Clientes por Cobrar por cada documento
      const customerLines = selectedItemsToCollect.items.map((it, idx) => {
        const isNC = isNotaCredito(it.tipoDoc);
        const lado = isNC ? 'nota' : 'factura';
        const amount = Math.min(Math.abs(it.montoCobrado), queda[lado]);
        queda[lado] -= amount;
        const cuentaDoc = cuentasItems[idx];

        const docRefStr = `${it.tipoDoc} N° ${it.folio}`;

        return {
          id: `line_cust_${idx + 1}`,
          accountId: cuentaDoc.id,
          accountCode: cuentaDoc.code,
          accountName: cuentaDoc.name,
          auxiliaryRut: it.rut,
          auxiliaryName: it.razonSocial,
          debit: isNC ? amount : 0,
          credit: isNC ? 0 : amount,
          documentRef: docRefStr,
          gloss: isComp
            ? `${isNC ? 'APLICACIÓN NC' : 'COMPENSACIÓN FACTURA'} ${docRefStr} (${it.razonSocial})`
            : `COBRO ${isNC ? 'NC' : 'FACTURA'} ${docRefStr} (${it.razonSocial})`
        };
      }).filter(l => l.debit || l.credit);

      // 2. Línea de Banco: SOLO SI EL BANCO REALMENTE SE UTILIZA
      const rawVoucherLines: any[] = [...customerLines];

      if (isBankUsed && depositAcc) {
        const netCashAmount = selectedItemsToCollect.total;
        if (Math.abs(netCashAmount) > 0) {
          const isFondoOrCaja = isFondoFijoOrCaja(depositAcc);
          const isBank = isDefaultBankAccount(depositAcc);
          const isDebit = netCashAmount > 0;
          const absNet = Math.abs(netCashAmount);

          const bankLine = {
            id: `line_bank_${customerLines.length + 1}`,
            accountId: depositAcc.id,
            accountCode: depositAcc.code,
            accountName: depositAcc.name,
            debit: isDebit ? absNet : 0,
            credit: isDebit ? 0 : absNet,
            documentRef: `Recaudación N° ${nextRecordNumber}`,
            gloss: isFondoOrCaja
              ? `Ingreso Fondo Fijo/Caja Recaudación N° ${nextRecordNumber} (${paymentMethod})`
              : isBank
              ? `Ingreso Bancario Recaudación N° ${nextRecordNumber} (${paymentMethod})`
              : `Ingreso Recaudación N° ${nextRecordNumber} (${depositAcc.name} - ${paymentMethod})`
          };

          rawVoucherLines.unshift(bankLine);
        }
      }

      const voucherLines = sanitizeVoucherLines(rawVoucherLines, accounts);
      const totalDebitVal = voucherLines.reduce((s, l) => s + (l.debit || 0), 0);
      const totalCreditVal = voucherLines.reduce((s, l) => s + (l.credit || 0), 0);

      // 3. Tipo de comprobante: Traspaso (si no hay banco), Ingreso (si entró dinero al banco), Egreso (si salió dinero)
      let voucherType: 'Ingreso' | 'Egreso' | 'Traspaso' = 'Traspaso';
      if (isBankUsed && selectedItemsToCollect.total > 0) {
        voucherType = 'Ingreso';
      } else if (isBankUsed && selectedItemsToCollect.total < 0) {
        voucherType = 'Egreso';
      } else {
        voucherType = 'Traspaso';
      }

      let autoGloss = collectGloss.trim();
      if (isComp) {
        const ncFolios = selectedItemsToCollect.notasCredito.map(n => `NC ${n.folio}`).join(', ');
        const facFolios = selectedItemsToCollect.facturas.map(f => `FAC ${f.folio}`).join(', ');
        const clientName = selectedItemsToCollect.items[0]?.razonSocial || 'Cliente';
        autoGloss = `Compensación ${ncFolios} con ${facFolios} - ${clientName}`;
      } else if (!autoGloss || autoGloss === 'Recaudación y cobro de facturas de venta') {
        autoGloss = `Recaudación N° ${nextRecordNumber} (${paymentMethod}) - Cobro de Facturas`;
      }

      // 4. Crear Comprobante en Firestore
      const newVoucherData = {
        voucherNumber: nextVoucherNumber,
        date: collectDate,
        period: collectPeriod,
        type: voucherType,
        gloss: autoGloss,
        lines: voucherLines,
        totalDebit: totalDebitVal,
        totalCredit: totalCreditVal,
        status: 'Valido',
        createdAt: new Date().toISOString()
      };

      // Finanzas valida y graba (servicios/finanzas.ts)
      const vRef = await registrarAsiento({ studyId, companyId: company.id }, { comprobante: newVoucherData as any });

      // 5. Crear Registro de Cobranza / Compensación
      const finalPaymentMethod = !isBankUsed
        ? 'Compensación / Nota de Crédito'
        : paymentMethod;

      const recordAmount = isComp && !isBankUsed
        ? selectedItemsToCollect.compensatedAmount
        : Math.abs(selectedItemsToCollect.total);

      const newRecordData: Omit<CollectionRecord, 'id'> = {
        recordNumber: nextRecordNumber,
        date: collectDate,
        period: collectPeriod,
        paymentMethod: finalPaymentMethod,
        depositAccountId: isBankUsed && depositAcc ? depositAcc.id : '',
        depositAccountCode: isBankUsed && depositAcc ? depositAcc.code : 'N/A',
        depositAccountName: isBankUsed && depositAcc ? depositAcc.name : 'Compensación de Documentos (Sin Banco)',
        totalAmount: recordAmount,
        gloss: autoGloss,
        status: 'Valido',
        voucherId: vRef.id,
        items: selectedItemsToCollect.items,
        createdAt: new Date().toISOString()
      };

      await addDoc(collection(companyRef, 'collections'), newRecordData);

      // 6. Si es una compensación o aplicación de Nota de Crédito, registrar automáticamente el calce en accountMatches
      if (customerReceivableAcc && (isComp || !isBankUsed)) {
        try {
          const matchId = `match_col_${vRef.id}`;
          const matchedLinesRef: MatchedLineRef[] = voucherLines
            .map((l, lIdx) => ({ l, lIdx })) // la posición es la del comprobante, no la de la lista filtrada
            .filter(({ l }) => l.accountId === customerReceivableAcc.id || l.accountCode === customerReceivableAcc.code)
            .map(({ l, lIdx }) => ({
              voucherId: vRef.id,
              voucherNumber: nextVoucherNumber,
              voucherDate: collectDate,
              voucherPeriod: collectPeriod,
              lineIndex: lIdx,
              accountId: l.accountId || customerReceivableAcc.id,
              accountCode: l.accountCode || customerReceivableAcc.code,
              debit: l.debit || 0,
              credit: l.credit || 0,
              gloss: l.gloss || autoGloss,
              documentRef: l.documentRef,
              auxiliaryRut: l.auxiliaryRut,
              auxiliaryName: l.auxiliaryName
            }));

          if (matchedLinesRef.length >= 2) {
            const compMatch: AccountMatch = {
              id: matchId,
              accountId: customerReceivableAcc.id,
              accountCode: customerReceivableAcc.code,
              accountName: customerReceivableAcc.name,
              matchedLines: matchedLinesRef,
              totalAmount: recordAmount,
              matchDate: new Date().toISOString(),
              matchedBy: auth.currentUser?.email || 'Módulo de Cobranzas / Compensación NC',
              notes: autoGloss,
              creationMode: 'AUTOMATICO',
              status: 'CALZADO'
            };
            await setDoc(doc(companyRef, 'accountMatches', matchId), compMatch);
          }
        } catch (matchErr) {
          console.warn('Advertencia al guardar calce automático de compensación:', matchErr);
        }
      }

      if (!isBankUsed) {
        alert(`Aplicación de Nota de Crédito registrada con éxito.\nSe generó automáticamente el Comprobante de Traspaso N° ${nextVoucherNumber} por $${recordAmount.toLocaleString('es-CL')} (sin línea de banco). Los documentos fueron compensados en cartera.`);
      } else {
        alert(`Recaudación N° ${nextRecordNumber} registrada con éxito.\nSe generó automáticamente el Comprobante de ${voucherType} N° ${nextVoucherNumber} por $${recordAmount.toLocaleString('es-CL')}.`);
      }

      setShowCollectModal(false);
      setSelectedInvoiceIds({});
      fetchCollections();
      recargar();
      if (onVouchersUpdated) onVouchersUpdated();
    } catch (err: any) {
      console.error('Error processing collection:', err);
      alert('Error al registrar operación: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Void Collection Record
  const handleVoidCollection = async (rec: CollectionRecord) => {
    const periodCheck = checkIsPeriodClosed(rec.period || rec.date, fiscalYears);
    if (periodCheck.isClosed) {
      alert(periodCheck.errorMsg);
      return;
    }

    if (!confirm(`¿Está seguro de anular la Recaudación N° ${rec.recordNumber}? Esto anulará el comprobante de ingreso asociado y reabrirá las facturas.`)) {
      return;
    }

    try {
      // Primero Finanzas anula el comprobante (exige período abierto); si no puede, la recaudación queda como estaba
      if (rec.voucherId) {
        await anularAsiento({ studyId, companyId: company.id }, rec.voucherId, `Anulación de Recaudación N° ${rec.recordNumber}`);
      }
      await updateDoc(doc(companyRef, 'collections', rec.id), {
        status: 'Anulado'
      });

      // Audit Log
      await logAuditEvent({
        userId: auth.currentUser?.uid || 'anonymous',
        userEmail: auth.currentUser?.email || 'sistema',
        action: 'ANULAR',
        module: 'PAGOS_COBRANZAS',
        studyId: studyId,
        companyId: company.id,
        companyName: company.name,
        details: `Anulación de Recaudación N° ${rec.recordNumber} por $${rec.totalAmount.toLocaleString('es-CL')}. Anulado comprobante ${rec.voucherId || 'N/A'}. Facturas liberadas.`,
        metadata: {
          action: 'CANCEL',
          documentType: 'RECAUDACION',
          documentId: rec.id,
          recordNumber: rec.recordNumber,
          voucherId: rec.voucherId,
          motivo: `Anulación de Recaudación N° ${rec.recordNumber}`,
          totalAmount: rec.totalAmount,
          date: rec.date,
          period: rec.period
        }
      });

      alert('Recaudación y comprobante anulados exitosamente.');
      fetchCollections();
      if (onVouchersUpdated) onVouchersUpdated();
    } catch (err: any) {
      console.error('Error voiding collection:', err);
      alert('Error al anular: ' + err.message);
    }
  };

  // Delete Collection Record
  const handleDeleteCollection = async (rec: CollectionRecord) => {
    alert('La eliminación permanente está desactivada por normativas de auditoría. Por favor, utilice la opción de "Anular" para revertir esta operación.');
  };

  // Unique customers for Current Account statement
  const customersList = useMemo(() => {
    const map = new Map<string, { rut: string; razonSocial: string; totalPending: number }>();
    const suma = (rut: string, nombre: string, monto: number) => {
      const k = normRut(rut), c = map.get(k) || { rut: k, razonSocial: nombre, totalPending: 0 };
      c.totalPending += monto; map.set(k, c);
    };
    cartera.documentos.forEach(d => suma(d.rut, d.nombre, d.esNota ? -d.montoTotal : d.montoTotal));
    cartera.otros.forEach(o => suma(o.rut, o.nombre, o.saldo));
    return Array.from(map.values()).sort((a, b) => b.totalPending - a.totalPending);
  }, [cartera]);
  // Documentos y otros movimientos del cliente elegido: suman su saldo en el mayor
  const detalleCliente = useMemo(() => [
    ...invoicesWithAging.filter(d => d.contabilizado && normRut(d.rut) === selectedCustomerRut).map(d => ({ ...d, monto: d.esNota ? -d.montoTotal : d.montoTotal })),
    ...cartera.otros.filter(o => normRut(o.rut) === selectedCustomerRut).map(o => ({ id: o.id, fechaEmision: o.fecha, tipoDoc: o.etiqueta, folio: '', diffDays: 0, badgeColor: TRAMOS[o.tramo].color, agingLabel: TRAMOS[o.tramo].nombre, monto: o.saldo })),
  ], [invoicesWithAging, cartera, selectedCustomerRut]);

  // Export aging report to CSV
  const handleExportAgingCSV = () => {
    const headers = ['RUT Cliente', 'Razon Social', 'Tipo Doc', 'Folio', 'Fecha Emision', 'Dias Transcurridos', 'Tramo Antiguedad', 'Monto Pendiente'];
    const rows = invoicesWithAging.map(inv => [
      `"${formatearRut(inv.rut)}"`,
      `"${inv.nombre}"`,
      inv.tipoDoc,
      inv.folio,
      fechaCL(inv.fechaEmision),
      inv.diffDays.toString(),
      `"${inv.agingLabel}"`,
      String(inv.esNota ? -inv.montoTotal : inv.montoTotal)
    ].join(';'));
    cartera.otros.forEach(o => rows.push([`"${o.rut ? formatearRut(o.rut) : ''}"`, `"${o.nombre}"`, 'Sin documento', `Comprobante ${o.numero}`, fechaCL(o.fecha), '', `"${TRAMOS[o.tramo].nombre}"`, String(o.saldo)].join(';')));

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `Reporte_Antiguedad_Saldos_${company.name}_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
  };

  return (
    <div className="space-y-3">
      {/* AGING CARDS / KPIS - COLLAPSIBLE */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black text-slate-800">Antigüedad de saldos</span>
            <span className="text-[11px] font-mono font-bold text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200">
              Total Cartera: {pesos(agingStats.totalPending)} ({agingStats.totalCount} docs{cartera.otros.length > 0 ? ` y ${cartera.otros.length} sin documento` : ''})
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsAgingCollapsed(!isAgingCollapsed)}
              className="px-2.5 py-1 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 rounded-lg border border-slate-200 transition-all flex items-center gap-1 cursor-pointer"
            >
              <span>{isAgingCollapsed ? 'Mostrar Tramos' : 'Comprimir'}</span>
            </button>
          </div>
        </div>

        {!isAgingCollapsed && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 p-3">
            <div className="bg-slate-900 text-white p-2.5 rounded-lg shadow-2xs">
              <span className="text-[9px] text-slate-400 font-bold block">Cartera Total</span>
              <span className="text-base font-black font-mono text-emerald-400 block mt-0.5">
                {pesos(agingStats.totalPending)}
              </span>
              <span className="text-[9px] text-slate-400">{agingStats.totalCount + cartera.otros.length} pendientes</span>
            </div>

            {Object.entries(agingStats.tramos).map(([k, t]) => (
              <button type="button" key={k} data-tramo={k} onClick={() => setAgingFilter(f => (f === k ? 'Todos' : k))}
                className={`text-left p-2.5 rounded-lg border cursor-pointer ${TRAMOS[k].color} ${agingFilter === k ? 'ring-2 ring-indigo-400' : ''}`}>
                <span className="text-[10px] font-bold block">{TRAMOS[k].nombre}</span>
                <span className="text-sm font-black font-mono block mt-0.5">{pesos(t.suma)}</span>
                <span className="text-[10px]">{t.docs} doc.</span>
              </button>
            ))}
          </div>
        )}
        <p className="px-3 pb-2 text-xs text-slate-600" data-nota-cartera>
          {!calces ? (errorCalces ? <span className="text-rose-700">No se pudieron leer las compensaciones ({errorCalces}). Actualiza la página: sin ellas no se muestran documentos.</span> : 'Leyendo las compensaciones…')
            : <>El total es el saldo de las cuentas de clientes en el mayor. Los días cuentan desde el vencimiento o, si no lo trae, desde la emisión.
              {cartera.otros.length > 0 && ` Incluye ${cartera.otros.length} partida(s) sin documento o a favor del cliente por ${pesos(agingStats.otros)}: están en el recuadro amarillo, con su comprobante.`}
              {cartera.sinContabilizar.length > 0 && ` Hay ${cartera.sinContabilizar.length} documento(s) del RCV sin contabilizar por ${pesos(agingStats.sinContabilizar)}: aparecen en la lista y no suman.`}</>}
        </p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 bg-white rounded-t-xl px-3 pt-1.5 gap-2">
        <button
          onClick={() => setActiveTab('pendientes')}
          className={`px-3 py-1.5 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer ${
            activeTab === 'pendientes'
              ? 'border-[#533AFD] text-[#533AFD]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <span> Facturas Pendientes</span>
          <span className="bg-indigo-100 text-[#533AFD] px-1.5 py-0.2 rounded-full text-[10px] font-bold">{invoicesWithAging.length}</span>
        </button>

        <button
          onClick={() => setActiveTab('historial')}
          className={`px-3 py-1.5 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer ${
            activeTab === 'historial'
              ? 'border-[#533AFD] text-[#533AFD]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <span> Historial de Recaudaciones</span>
          <span className="text-slate-700 text-[10px] font-bold">{collectionRecords.length}</span>
        </button>

        <button
          onClick={() => setActiveTab('cuentaCorriente')}
          className={`px-3 py-1.5 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer ${
            activeTab === 'cuentaCorriente'
              ? 'border-[#533AFD] text-[#533AFD]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <span> Cuenta Corriente por Cliente</span>
        </button>
      </div>

      {/* TAB 1: PENDING INVOICES & AGING */}
      {activeTab === 'pendientes' && (
        <div className="bg-white rounded-b-xl border border-slate-200 shadow-xs overflow-hidden space-y-3 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <label className="text-xs font-bold text-slate-600">Filtrar Tramo:</label>
              <select
                value={agingFilter}
                onChange={(e) => setAgingFilter(e.target.value)}
                className="bg-white border border-slate-200 rounded px-2 py-1 text-xs font-medium focus:ring-1 focus:ring-indigo-500 cursor-pointer"
              >
                <option value="Todos">Todos los Tramos</option>
                <option value="AL_DIA">Al día</option>
                <option value="1_30">1 a 30 días</option>
                <option value="31_60">31 a 60 días</option>
                <option value="61_90">61 a 90 días</option>
                <option value="MAS_90">Más de 90 días</option>
                <option value="SIN_CONTABILIZAR">Sin contabilizar</option>
              </select>

              <button
                onClick={() => {
                  const next: { [id: string]: number } = {};
                  filteredPending.forEach(inv => { if (inv.contabilizado && !inv.bloqueo) next[inv.id] = inv.montoTotal; });
                  setSelectedInvoiceIds(next);
                }}
                className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-[#533AFD] text-xs font-bold rounded border border-indigo-200 cursor-pointer"
              >
                Seleccionar Visibles
              </button>
              <button
                onClick={() => setSelectedInvoiceIds({})}
                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded border border-slate-300 cursor-pointer"
              >
                Limpiar
              </button>
            </div>

            {/* Actions: Export Aging CSV & Search Input & Registrar Cobro / Aplicar NC */}
            <div className="flex items-center gap-2 flex-wrap">
              {Object.keys(selectedInvoiceIds).length > 0 && (
                <button
                  onClick={() => setShowCollectModal(true)}
                  className={`px-3 py-1 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer ${
                    selectedItemsToCollect.isCompensation
                      ? 'bg-indigo-700 hover:bg-indigo-800'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                  title={
                    selectedItemsToCollect.isCompensation
                      ? 'Aplicar Nota de Crédito a Factura (Compensación sin banco)'
                      : 'Registrar Cobro e Ingreso'
                  }
                >
                  <span>{selectedItemsToCollect.isCompensation ? '' : ''}</span>
                  <span>
                    {selectedItemsToCollect.isCompensation
                      ? `Aplicar NC a Factura (${Object.keys(selectedInvoiceIds).length})`
                      : `Registrar Cobro (${Object.keys(selectedInvoiceIds).length})`}
                  </span>
                </button>
              )}

              <button
                onClick={handleExportAgingCSV}
                className="px-2.5 py-1 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold rounded-lg border border-slate-200 shadow-2xs transition-colors flex items-center gap-1 cursor-pointer"
                title="Descargar reporte de antigüedad de saldos en formato CSV / Excel"
              >
                <span>Exportar CSV</span>
              </button>

              <input
                type="text"
                placeholder="Buscar cliente, RUT, folio..."
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                className="bg-white border border-slate-200 rounded-lg px-3 py-1 text-xs w-60 md:w-72 focus:ring-1 focus:ring-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <PartidasSinDocumento partidas={otrosVisibles} tramos={Object.fromEntries(Object.entries(TRAMOS).map(([k, t]) => [k, t.nombre]))} onOpenVoucher={onOpenVoucher} />

          <div className="overflow-auto max-h-[500px] border border-slate-200 rounded-lg relative shadow-2xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-[11px] uppercase sticky top-0 z-20 shadow-2xs">
                <tr>
                  <th className="py-2.5 px-3 w-10 text-center bg-slate-100">Sel.</th>
                  <th className="py-2.5 px-2.5 bg-slate-100">Emisión</th>
                  <th className="py-2.5 px-2.5 bg-slate-100">Tipo</th>
                  <th className="py-2.5 px-2.5 bg-slate-100">Folio</th>
                  <th className="py-2.5 px-3 bg-slate-100">RUT Cliente</th>
                  <th className="py-2.5 px-3 bg-slate-100">Razón Social</th>
                  <th className="py-2.5 px-2.5 text-center bg-slate-100" title="Desde el vencimiento o, si no lo trae, desde la emisión">Días de atraso</th>
                  <th className="py-2.5 px-3 bg-slate-100">Antigüedad</th>
                  <th className="py-2.5 px-3 text-right bg-slate-100">Pendiente ($)</th>
                </tr>
                {/* Column Filter Row */}
                <tr className="bg-slate-50 border-b border-slate-200 text-xs normal-case sticky top-[38px] z-10 shadow-2xs font-normal">
                  <th className="p-1 text-center">
                    {(colFilterDate || colFilterType !== 'Todos' || colFilterFolio || colFilterRut || colFilterRazon || colFilterDays || colFilterAging !== 'Todos' || colFilterAmount) && (
                      <button
                        onClick={() => {
                          setColFilterDate('');
                          setColFilterType('Todos');
                          setColFilterFolio('');
                          setColFilterRut('');
                          setColFilterRazon('');
                          setColFilterDays('');
                          setColFilterAging('Todos');
                          setColFilterAmount('');
                        }}
                        className="text-[10px] text-rose-600 hover:text-rose-800 font-bold"
                        title="Limpiar filtros de columna"
                      >
                        ✕
                      </button>
                    )}
                  </th>
                  <th className="p-1">
                    <input
                      type="text"
                      placeholder="Fecha..."
                      value={colFilterDate}
                      onChange={e => setColFilterDate(e.target.value)}
                      className="w-full border border-slate-300 rounded p-1 bg-white font-mono text-[11px]"
                    />
                  </th>
                  <th className="p-1">
                    <select
                      value={colFilterType}
                      onChange={e => setColFilterType(e.target.value)}
                      className="w-full border border-slate-300 rounded p-1 bg-white text-[11px]"
                    >
                      <option value="Todos">Todos</option>
                      <option value="33">33 - Factura</option>
                      <option value="34">34 - Exenta</option>
                      <option value="61">61 - NC</option>
                    </select>
                  </th>
                  <th className="p-1">
                    <input
                      type="text"
                      placeholder="Folio..."
                      value={colFilterFolio}
                      onChange={e => setColFilterFolio(e.target.value)}
                      className="w-full border border-slate-300 rounded p-1 bg-white font-mono text-[11px]"
                    />
                  </th>
                  <th className="p-1">
                    <input
                      type="text"
                      placeholder="RUT..."
                      value={colFilterRut}
                      onChange={e => setColFilterRut(e.target.value)}
                      className="w-full border border-slate-300 rounded p-1 bg-white text-[11px]"
                    />
                  </th>
                  <th className="p-1">
                    <input
                      type="text"
                      placeholder="Razón Social..."
                      value={colFilterRazon}
                      onChange={e => setColFilterRazon(e.target.value)}
                      className="w-full border border-slate-300 rounded p-1 bg-white text-[11px]"
                    />
                  </th>
                  <th className="p-1 text-center">
                    <input
                      type="text"
                      placeholder="Días"
                      value={colFilterDays}
                      onChange={e => setColFilterDays(e.target.value)}
                      className="w-12 border border-slate-300 rounded p-1 bg-white text-[11px] text-center font-mono"
                    />
                  </th>
                  <th className="p-1">
                    <select
                      value={colFilterAging}
                      onChange={e => setColFilterAging(e.target.value)}
                      className="w-full border border-slate-300 rounded p-1 bg-white text-[11px]"
                    >
                      <option value="Todos">Todos</option>
                <option value="AL_DIA">Al día</option>
                <option value="1_30">1 a 30 días</option>
                <option value="31_60">31 a 60 días</option>
                <option value="61_90">61 a 90 días</option>
                <option value="MAS_90">Más de 90 días</option>
                <option value="SIN_CONTABILIZAR">Sin contabilizar</option>
                    </select>
                  </th>
                  <th className="p-1">
                    <input
                      type="text"
                      placeholder="Monto..."
                      value={colFilterAmount}
                      onChange={e => setColFilterAmount(e.target.value)}
                      className="w-full border border-slate-300 rounded p-1 bg-white text-[11px] font-mono text-right"
                    />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-mono text-[11px]">
                {filteredPending.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400 font-sans italic">
                      {otrosVisibles.length > 0 ? 'No hay facturas identificadas en este tramo: su saldo está en las partidas sin documento de arriba.' : 'No hay facturas de venta pendientes de cobro con los filtros seleccionados.'}
                    </td>
                  </tr>
                ) : (
                  filteredPending.map(inv => {
                    const isSelected = selectedInvoiceIds[inv.id] !== undefined;
                    const isNC = isNotaCredito(inv.tipoDoc);
                    const custRut = inv.rut;
                    const custName = inv.nombre;

                    return (
                      <tr
                        key={inv.id}
                        className={
                          isSelected
                            ? isNC
                              ? 'bg-rose-50/80 border-rose-200'
                              : 'bg-indigo-50/60'
                            : isNC
                            ? 'bg-rose-50/25 hover:bg-rose-50/50'
                            : 'hover:bg-slate-50'
                        }
                      >
                        <td className="py-2 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={!!inv.bloqueo}
                            title={inv.bloqueo || undefined}
                            onChange={() => toggleSelectInvoice(inv.id, inv.montoTotal)}
                            className="rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                          />
                        </td>
                        <td className="py-2 px-2.5 text-slate-700">{fechaCL(inv.fechaEmision)}</td>
                        <td className="py-2 px-2.5 font-sans font-semibold">
                          {isNC ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold border border-rose-300 text-[10px]">
                              NC {inv.tipoDoc}
                            </span>
                          ) : (
                            <span className="text-slate-800">
                              {inv.tipoDoc === '33' ? 'Factura Electrónica' : inv.tipoDoc === '34' ? 'Factura Exenta' : inv.tipoDoc}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2.5 font-bold text-indigo-700">{inv.folio}</td>
                        <td className="py-2 px-3 font-semibold text-slate-800">{custRut}</td>
                        <td className="py-2 px-3 font-sans truncate max-w-xs text-slate-900 font-medium" title={custName}>
                          {custName}
                        </td>
                        <td className="py-2 px-2.5 text-center font-bold text-slate-700">{inv.diffDays} d</td>
                        <td className="py-2 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] border ${inv.badgeColor}`}>
                            {inv.agingLabel}
                          </span>
                          {inv.bloqueo && <span className="block font-sans text-[10px] text-rose-700 max-w-xs mt-0.5">{inv.bloqueo}</span>}
                        </td>
                        <td className={`py-2 px-3 text-right font-black ${isNC ? 'text-rose-700 font-bold' : 'text-slate-900'}`}>
                          {isNC ? '-' : ''}${inv.montoTotal.toLocaleString('es-CL')}
                              {inv.montoOriginal ? <span className="block text-[10px] font-normal text-slate-500" title="Pendiente según los libros (abonos, notas de crédito o retención)">de ${Number(inv.montoOriginal).toLocaleString('es-CL')}</span> : null}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: HISTORIAL DE RECAUDACIONES */}
      {activeTab === 'historial' && (
        <div className="bg-white rounded-b-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-900 text-white text-[11px] uppercase tracking-wider font-bold">
                <tr>
                  <th className="py-2.5 px-3">N° Recibo</th>
                  <th className="py-2.5 px-3">Fecha</th>
                  <th className="py-2.5 px-3">Medio de Pago</th>
                  <th className="py-2.5 px-3">Cuenta Destino</th>
                  <th className="py-2.5 px-3">Glosa</th>
                  <th className="py-2.5 px-3 text-center">Facturas</th>
                  <th className="py-2.5 px-3 text-right">Monto Recaudado ($)</th>
                  <th className="py-2.5 px-3 text-center">Estado</th>
                  <th className="py-2.5 px-3 text-center">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-mono text-[11px]">
                {collectionRecords.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400 font-sans italic">
                      No hay registros de recaudaciones o cobranzas procesadas.
                    </td>
                  </tr>
                ) : (
                  collectionRecords.map(rec => (
                    <tr key={rec.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-bold text-emerald-700">REC-N° {rec.recordNumber}</td>
                      <td className="py-2 px-3 text-slate-700">{fechaCL(rec.date)}</td>
                      <td className="py-2 px-3 font-sans font-bold text-slate-800">
                        {rec.paymentMethod === 'Compensación / Nota de Crédito' || rec.paymentMethod === 'Compensación' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold">
                             Compensación NC
                          </span>
                        ) : (
                          rec.paymentMethod
                        )}
                      </td>
                      <td className="py-2 px-3 font-sans text-slate-900">
                        {rec.depositAccountCode === 'N/A' || !rec.depositAccountId ? (
                          <span className="text-slate-500 italic text-[11px] flex items-center gap-1 font-medium">
                            Sin Banco (Compensación)
                          </span>
                        ) : (
                          <>
                            <span className="font-mono font-bold mr-1">{rec.depositAccountCode}</span>
                            {rec.depositAccountName}
                          </>
                        )}
                      </td>
                      <td className="py-2 px-3 font-sans text-slate-600 truncate max-w-xs">{rec.gloss}</td>
                      <td className="py-2 px-3 text-center font-bold text-slate-800">{rec.items?.length || 1}</td>
                      <td className="py-2 px-3 text-right font-black text-emerald-700">
                        ${rec.totalAmount.toLocaleString('es-CL')}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          rec.status === 'Valido'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}>
                          {rec.status}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-center font-sans">
                        <div className="flex items-center justify-center gap-1">
                          {rec.status === 'Valido' && (
                            <button
                              onClick={() => handleVoidCollection(rec)}
                              className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[10px] font-bold rounded border border-amber-200"
                              title="Anular Recaudación"
                            >
                              Anular
                            </button>
                          )}
                          <button
                            onClick={() => handleDeleteCollection(rec)}
                            className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold rounded border border-rose-200"
                            title="Eliminar Recaudación permanentemente"
                          >
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: CUENTA CORRIENTE POR CLIENTE */}
      {activeTab === 'cuentaCorriente' && (
        <div className="bg-white rounded-b-xl border border-slate-200 shadow-xs p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-4 bg-slate-50 p-3 rounded-lg border border-slate-200">
            <div className="flex-1 min-w-[280px]">
              <label className="block text-xs font-bold text-slate-700 mb-1">Seleccionar Cliente para Auditoría:</label>
              <select
                value={selectedCustomerRut}
                onChange={(e) => setSelectedCustomerRut(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded px-3 py-1.5 text-xs font-medium focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">-- Seleccione un Cliente ({customersList.length} con saldo) --</option>
                {customersList.map(c => (
                  <option key={c.rut} value={c.rut}>
                    {formatearRut(c.rut)} - {c.razonSocial} (Saldo: ${c.totalPending.toLocaleString('es-CL')})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedCustomerRut ? (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="p-3 bg-slate-900 text-white flex justify-between items-center">
                <span className="font-bold text-xs">
                  Detalle de Documentos Pendientes del Cliente {selectedCustomerRut}
                </span>
                <span className="text-amber-400 font-mono font-black text-sm">
                  Saldo: {pesos(detalleCliente.reduce((t, x) => t + x.monto, 0))}
                </span>
              </div>

              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3">Fecha Emisión</th>
                    <th className="py-2 px-3">Tipo Doc</th>
                    <th className="py-2 px-3">Folio</th>
                    <th className="py-2 px-3">Días de atraso</th>
                    <th className="py-2 px-3">Tramo</th>
                    <th className="py-2 px-3 text-right">Monto Documento ($)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono text-[11px]">
                  {detalleCliente.map(inv => (
                      <tr key={inv.id} className="hover:bg-slate-50">
                        <td className="py-2 px-3">{fechaCL(inv.fechaEmision)}</td>
                        <td className="py-2 px-3 font-sans font-semibold">{inv.tipoDoc}</td>
                        <td className="py-2 px-3 font-bold text-indigo-700">{inv.folio}</td>
                        <td className="py-2 px-3 font-bold text-slate-700">{inv.diffDays} días</td>
                        <td className="py-2 px-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] border ${inv.badgeColor}`}>
                            {inv.agingLabel}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-black text-slate-900">
                          {pesos(inv.monto)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-12 text-center text-slate-400 italic">
              Seleccione un cliente arriba para ver el detalle de su cuenta corriente y facturas pendientes.
            </div>
          )}
        </div>
      )}

      {/* COLLECT & COMPENSATION MODAL */}
      {showCollectModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full flex flex-col overflow-hidden max-h-[90vh]">
            {/* Header */}
            <div className={`p-4 text-white flex justify-between items-center ${
              selectedItemsToCollect.isCompensation ? 'bg-slate-900 border-b border-indigo-500/30' : 'bg-emerald-700'
            }`}>
              <div>
                <h4 className="text-base font-black tracking-tight uppercase flex items-center gap-2">
                  <span>{selectedItemsToCollect.isCompensation ? '' : ''}</span>
                  <span>
                    {selectedItemsToCollect.isCompensation
                      ? 'Aplicar Nota de Crédito a Factura (Compensación)'
                      : 'Registrar Cobro y Emisión de Ingreso'}
                  </span>
                </h4>
                <p className="text-xs text-slate-200 mt-0.5">
                  {selectedItemsToCollect.isCompensation ? (
                    <>
                      Compensación en Cartera: {selectedItemsToCollect.notasCredito.length} NC (${selectedItemsToCollect.totalNC.toLocaleString('es-CL')}) vs {selectedItemsToCollect.facturas.length} Factura(s) (${selectedItemsToCollect.totalFacturas.toLocaleString('es-CL')})
                    </>
                  ) : (
                    <>
                      {selectedItemsToCollect.items.length} facturas seleccionadas por un total de ${selectedItemsToCollect.total.toLocaleString('es-CL')}
                    </>
                  )}
                </p>
              </div>
              <button
                onClick={() => setShowCollectModal(false)}
                className="text-slate-300 hover:text-white text-lg font-bold px-2 py-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 space-y-4 text-xs overflow-y-auto">
              {/* Intelligent Banner for NC Compensation */}
              {selectedItemsToCollect.isCompensation && (
                <div className="p-3.5 bg-indigo-50/90 border border-indigo-200 rounded-xl space-y-2.5">
                  <div className="flex items-center gap-2">
                    <span className="font-black text-indigo-950 text-xs">
                      Detección: Cruce de Nota de Crédito con Factura
                    </span>
                    <span className={`ml-auto px-2 py-0.5 rounded text-[10px] font-bold border ${
                      selectedItemsToCollect.isExactMatch
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : 'bg-amber-100 text-amber-800 border-amber-300'
                    }`}>
                      {selectedItemsToCollect.isExactMatch ? 'Calce Exacto (100% Compensado)' : 'Montos Parcialmente Distintos'}
                    </span>
                  </div>

                  <p className="text-[11px] text-indigo-900 leading-relaxed">
                    Se detectó la aplicación de <strong>{selectedItemsToCollect.notasCredito.length} Nota(s) de Crédito (${selectedItemsToCollect.totalNC.toLocaleString('es-CL')})</strong> a <strong>{selectedItemsToCollect.facturas.length} Factura(s) de Venta (${selectedItemsToCollect.totalFacturas.toLocaleString('es-CL')})</strong>.
                    {selectedItemsToCollect.isExactMatch ? (
                      <span className="block mt-1 font-semibold text-emerald-800">
                         Los montos calzan al 100%. La línea de Banco NO se utiliza. Se emitirá automáticamente un <strong>Comprobante de Traspaso</strong> cruzando la Factura contra la Nota de Crédito en la cuenta Clientes.
                      </span>
                    ) : (
                      <span className="block mt-1 font-medium text-slate-700">
                        Los montos de NC y Factura no son iguales. Selecciona a continuación si deseas solo compensar la NC sin usar banco (Traspaso), o cobrar la diferencia a través de la cuenta bancaria (Ingreso).
                      </span>
                    )}
                  </p>

                  {/* Mode selector if not exact match */}
                  {!selectedItemsToCollect.isExactMatch && (
                    <div className="pt-2 border-t border-indigo-200 flex flex-col sm:flex-row gap-2">
                      <label className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer text-xs flex-1 transition-colors ${
                        compensationMode === 'SIN_BANCO'
                          ? 'bg-white border-indigo-600 shadow-xs font-bold text-indigo-950'
                          : 'bg-indigo-50/50 border-slate-200 text-slate-600 hover:bg-white'
                      }`}>
                        <input
                          type="radio"
                          name="compMode"
                          checked={compensationMode === 'SIN_BANCO'}
                          onChange={() => setCompensationMode('SIN_BANCO')}
                          className="mt-0.5 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                        <div>
                          <div> Solo Aplicar NC (Sin Banco - Traspaso)</div>
                          <div className="text-[10px] font-normal text-slate-500">
                            Compensa hasta ${selectedItemsToCollect.compensatedAmount.toLocaleString('es-CL')}. Banco NO se utiliza.
                          </div>
                        </div>
                      </label>

                      <label className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer text-xs flex-1 transition-colors ${
                        compensationMode === 'MIXTO'
                          ? 'bg-white border-indigo-600 shadow-xs font-bold text-indigo-950'
                          : 'bg-indigo-50/50 border-slate-200 text-slate-600 hover:bg-white'
                      }`}>
                        <input
                          type="radio"
                          name="compMode"
                          checked={compensationMode === 'MIXTO'}
                          onChange={() => setCompensationMode('MIXTO')}
                          className="mt-0.5 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                        <div>
                          <div> Cobro Mixto (NC + Saldo en Banco)</div>
                          <div className="text-[10px] font-normal text-slate-500">
                            Aplica NC y deposita la diferencia (${Math.abs(selectedItemsToCollect.netDifference).toLocaleString('es-CL')}) en Banco.
                          </div>
                        </div>
                      </label>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Fecha de Operación / Comprobante:</label>
                  <input
                    type="date"
                    value={collectDate}
                    onChange={(e) => {
                      setCollectDate(e.target.value);
                      setCollectPeriod(e.target.value.slice(0, 7));
                    }}
                    className="w-full bg-white border border-slate-300 rounded px-3 py-1.5 font-medium"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Medio de Operación:</label>
                  {selectedItemsToCollect.isCompensation && (selectedItemsToCollect.isExactMatch || compensationMode === 'SIN_BANCO') ? (
                    <div className="w-full bg-indigo-50 border border-indigo-200 rounded px-3 py-1.5 font-bold text-indigo-900 flex items-center justify-between">
                      <span> Compensación / Nota de Crédito</span>
                      <span className="text-[10px] text-indigo-600 font-semibold">(Sin flujo de caja)</span>
                    </div>
                  ) : (
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as any)}
                      className="w-full bg-white border border-slate-300 rounded px-3 py-1.5 font-medium"
                    >
                      <option value="Transferencia">Transferencia Bancaria</option>
                      <option value="Efectivo">Efectivo / Caja</option>
                      <option value="Cheque">Cheque al Día / Fecha</option>
                      <option value="Transbank">Transbank / WebPay</option>
                      {selectedItemsToCollect.isCompensation && (
                        <option value="Compensación">Compensación / Nota de Crédito</option>
                      )}
                      <option value="Otro">Otro</option>
                    </select>
                  )}
                </div>

                {/* Cuenta de Destino: Ocultar o deshabilitar si es compensación pura sin banco */}
                {selectedItemsToCollect.isCompensation && (selectedItemsToCollect.isExactMatch || compensationMode === 'SIN_BANCO') ? (
                  <div className="sm:col-span-2 p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-slate-700 flex items-center gap-1.5">
                        <span>Cuenta Bancaria o Caja:</span>
                      </span>
                      <span className="text-[10px] font-bold text-indigo-700 bg-indigo-100 border border-indigo-200 px-2 py-0.5 rounded">
                         BANCO NO SE UTILIZA
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Operación de compensación pura entre documentos en la cuenta Clientes. No genera línea de banco ni afecta saldos de tesorería.
                    </p>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-bold text-slate-700">Cuenta de Destino (Depósito/Caja):</label>
                      <button
                        type="button"
                        onClick={() => setShowConfigModal(true)}
                        className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 hover:underline flex items-center gap-1 cursor-pointer"
                        title="Habilitar o agregar Fondos Fijos, Cajas Chicas u otras cuentas del plan"
                      >
                        Habilitar Cuentas
                      </button>
                    </div>
                    <select
                      value={selectedDepositAccountId}
                      onChange={(e) => setSelectedDepositAccountId(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded px-3 py-1.5 font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    >
                      <optgroup label="Cuentas Bancarias y Tesorería (Predeterminadas)">
                        {defaultBanks.map(acc => (
                          <option key={acc.id} value={acc.id}>
                            {acc.code} - {acc.name}
                          </option>
                        ))}
                      </optgroup>

                      {customEnabled.length > 0 && (
                        <optgroup label="Fondos Fijos, Cajas y Cuentas Habilitadas">
                          {customEnabled.map(acc => (
                            <option key={acc.id} value={acc.id}>
                              {acc.code} - {acc.name}
                            </option>
                          ))}
                        </optgroup>
                      )}

                      {showAllAccounts && (
                        <optgroup label="Todas las demás Cuentas del Plan">
                          {allOtherAccounts.map(acc => (
                            <option key={acc.id} value={acc.id}>
                              {acc.code} - {acc.name} ({acc.type})
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>

                    <div className="mt-1 flex items-center justify-between text-[11px]">
                      <span className="text-slate-500">
                        {defaultBanks.some(b => b.id === selectedDepositAccountId)
                          ? 'Cuenta Bancaria'
                          : customEnabled.some(c => c.id === selectedDepositAccountId)
                          ? 'Fondo Fijo / Cuenta Habilitada'
                          : 'Cuenta Contable Personalizada'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAllAccounts(!showAllAccounts)}
                        className="text-indigo-600 hover:text-indigo-800 underline cursor-pointer"
                      >
                        {showAllAccounts ? 'Ocultar resto del plan' : 'Ver todo el plan de cuentas'}
                      </button>
                    </div>
                  </div>
                )}

                <div className={selectedItemsToCollect.isCompensation && (selectedItemsToCollect.isExactMatch || compensationMode === 'SIN_BANCO') ? 'sm:col-span-2' : ''}>
                  <label className="block font-bold text-slate-700 mb-1">Glosa del Comprobante:</label>
                  <input
                    type="text"
                    value={collectGloss}
                    onChange={(e) => setCollectGloss(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded px-3 py-1.5 font-medium"
                  />
                </div>
              </div>

              {/* Efecto Contable Automático */}
              {selectedItemsToCollect.isCompensation && (selectedItemsToCollect.isExactMatch || compensationMode === 'SIN_BANCO') ? (
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <span className="text-[11px] font-bold text-indigo-900 uppercase block mb-1">
                    Efecto Contable Automático (Comprobante de Traspaso):
                  </span>
                  <div className="font-mono text-[11px] text-slate-800 space-y-1">
                    <div className="text-rose-700 font-bold">
                      [DEBE] Clientes por Cobrar (Rebaja de Nota de Crédito): +${(selectedItemsToCollect.isExactMatch ? selectedItemsToCollect.totalNC : selectedItemsToCollect.compensatedAmount).toLocaleString('es-CL')}
                    </div>
                    <div className="text-indigo-700 font-bold">
                      [HABER] Clientes por Cobrar (Cancelación Factura de Venta): -${(selectedItemsToCollect.isExactMatch ? selectedItemsToCollect.totalFacturas : selectedItemsToCollect.compensatedAmount).toLocaleString('es-CL')}
                    </div>
                    <div className="text-emerald-800 text-[10px] pt-1 font-sans font-semibold border-t border-slate-200 mt-1 flex items-center gap-1.5">
                      <span>Partida doble cuadrada al 100%. Línea de Banco omitida (Banco no se utiliza).</span>
                    </div>
                  </div>
                </div>
              ) : selectedItemsToCollect.isCompensation ? (
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <span className="text-[11px] font-bold text-slate-700 uppercase block mb-1">
                    Efecto Contable Automático (Cobro Mixto con Banco):
                  </span>
                  <div className="font-mono text-[11px] text-slate-800 space-y-1">
                    <div className="text-rose-700 font-bold">
                      [DEBE] Clientes por Cobrar (Rebaja Nota de Crédito): +${selectedItemsToCollect.totalNC.toLocaleString('es-CL')}
                    </div>
                    <div className="text-emerald-700 font-bold">
                      [DEBE] Banco Seleccionado (Saldo Depositado): +${Math.abs(selectedItemsToCollect.total).toLocaleString('es-CL')}
                    </div>
                    <div className="text-indigo-700 font-bold">
                      [HABER] Clientes por Cobrar (Cancelación Facturas): -${selectedItemsToCollect.totalFacturas.toLocaleString('es-CL')}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <span className="text-[11px] font-bold text-slate-700 uppercase block mb-1">
                    Efecto Contable Automático (Comprobante de Ingreso):
                  </span>
                  <div className="font-mono text-[11px] text-slate-800 space-y-1">
                    <div className="text-emerald-700 font-bold">
                      [DEBE] Cuenta Bancaria / Caja: +${selectedItemsToCollect.total.toLocaleString('es-CL')}
                    </div>
                    <div className="text-indigo-700 font-bold">
                      [HABER] Clientes por Cobrar: -${selectedItemsToCollect.total.toLocaleString('es-CL')}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="p-3 bg-slate-100 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setShowCollectModal(false)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs rounded cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleProcessCollection}
                disabled={isSubmitting}
                className={`px-5 py-2 text-white font-black text-xs rounded shadow-xs cursor-pointer ${
                  selectedItemsToCollect.isCompensation && (selectedItemsToCollect.isExactMatch || compensationMode === 'SIN_BANCO')
                    ? 'bg-indigo-600 hover:bg-indigo-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {isSubmitting
                  ? 'Procesando...'
                  : selectedItemsToCollect.isCompensation && (selectedItemsToCollect.isExactMatch || compensationMode === 'SIN_BANCO')
                  ? 'Confirmar Aplicación de NC (Comprobante de Traspaso)'
                  : 'Confirmar Cobro e Ingreso Contable'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Configuración de Cuentas de Pago y Recaudación */}
      <PaymentAccountsConfigModal
        studyId={studyId}
        company={company}
        accounts={accounts}
        isOpen={showConfigModal}
        onClose={() => setShowConfigModal(false)}
        onAccountsUpdated={(updatedIds) => {
          setCustomPaymentAccountIds(updatedIds);
        }}
      />
    </div>
  );
}
