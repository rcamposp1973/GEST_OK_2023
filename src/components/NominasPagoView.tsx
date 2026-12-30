import { cuentaPorPagarDocumento } from '../utils/cuentaPorPagar';
import { registrarAsiento, anularAsiento } from '../servicios/finanzas';
import { formatearRut } from '../utils/rutFormato';
import { pagosParaBanco } from '../utils/archivoBanco';
import { getNextVoucherNumber } from '../utils/voucherCounter';
import { exigirCuadre } from '../utils/capaContable';
import React, { useState, useEffect, useMemo } from 'react';
import { InputNumeroEvento } from './ui/NumeroCL';
import { db, auth } from '../lib/firebase';
import { collection, getDocs, addDoc, updateDoc, deleteDoc, doc, setDoc } from 'firebase/firestore';
import { Company, ChartOfAccount, Auxiliary, RCVDocument, Voucher, PaymentBatch, PaymentItem, FiscalPeriodYear, AccountMatch, MatchedLineRef } from '../types';
import { checkIsPeriodClosed } from '../utils/periodUtils';
import { logAuditEvent } from '../utils/auditLogger';
import PartidasSinDocumento from './PartidasSinDocumento';
import { carteraDesdeLibros, esNotaCredito as isNotaCredito } from '../utils/cartera';
import { normRut } from '../utils/compensacionGlobal';
import { hoyISO } from '../utils/observerReports';
import { fechaCL } from '../utils/fechasChile';
import { useCalces } from '../hooks/useCalces';
import { sanitizeVoucherLines } from '../utils/voucherValidation';
import { getOrganizedPaymentAccounts, isDefaultBankAccount, isFondoFijoOrCaja } from '../utils/paymentAccountUtils';
import PaymentAccountsConfigModal from './PaymentAccountsConfigModal';

const pesos = (n: number) => `${n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('es-CL')}`;

interface NominasPagoViewProps {
  studyId: string;
  company: Company;
  accounts: ChartOfAccount[];
  auxiliaries: Auxiliary[];
  rcvDocuments: RCVDocument[];
  vouchers: Voucher[];
  fiscalYears: FiscalPeriodYear[];
  onVouchersUpdated?: () => void;
  onOpenVoucher?: (id: string) => void;
  /** Parámetros RCV: cuentas por defecto de proveedores y honorarios por pagar */
  rcvParams?: { defaultSupplierAccountId?: string; defaultHonorariosAccountId?: string } | null;
}



export default function NominasPagoView({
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
}: NominasPagoViewProps) {
  const [paymentBatches, setPaymentBatches] = useState<PaymentBatch[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [selectedBatch, setSelectedBatch] = useState<PaymentBatch | null>(null);
  const [periodFilter, setPeriodFilter] = useState<string>('Todos');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Column search filters for pending invoices
  const [colFilterEmision, setColFilterEmision] = useState<string>('');
  const [colFilterTipo, setColFilterTipo] = useState<string>('Todos');
  const [colFilterFolio, setColFilterFolio] = useState<string>('');
  const [colFilterRut, setColFilterRut] = useState<string>('');
  const [colFilterRazon, setColFilterRazon] = useState<string>('');
  const [colFilterMontoDoc, setColFilterMontoDoc] = useState<string>('');

  // New Batch Form State
  const [batchDate, setBatchDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [batchPeriod, setBatchPeriod] = useState<string>(new Date().toISOString().slice(0, 7));
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string>('');
  const [batchGloss, setBatchGloss] = useState<string>('Pago masivo a proveedores según nómina');
  const [selectedPendingIds, setSelectedPendingIds] = useState<{ [id: string]: number }>({}); // docId -> amount to pay
  const [customPayItems, setCustomPayItems] = useState<PaymentItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Manual Item Form
  const [showManualForm, setShowManualForm] = useState<boolean>(false);
  const [manualRut, setManualRut] = useState<string>('');
  const [manualRazon, setManualRazon] = useState<string>('');
  const [manualTipoDoc, setManualTipoDoc] = useState<string>('33');
  const [manualFolio, setManualFolio] = useState<string>('');
  const [manualMonto, setManualMonto] = useState<number>(0);
  const [manualBanco, setManualBanco] = useState<string>('');
  const [manualTipoCta, setManualTipoCta] = useState<string>('Corriente');
  const [manualNumCta, setManualNumCta] = useState<string>('');
  const [manualEmail, setManualEmail] = useState<string>('');

  // Configurable Payment Accounts (Bancos, Fondos Fijos, Rendiciones, etc.)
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
    availableForSelection,
    allActiveAccounts
  } = useMemo(() => {
    return getOrganizedPaymentAccounts(accounts, customPaymentAccountIds);
  }, [accounts, customPaymentAccountIds]);

  // Set default account if available
  useEffect(() => {
    if (availableForSelection.length > 0 && (!selectedBankAccountId || !accounts.some(a => a.id === selectedBankAccountId))) {
      setSelectedBankAccountId(availableForSelection[0].id);
    }
  }, [availableForSelection, selectedBankAccountId, accounts]);

  // Auxiliaries Map
  const auxMap = useMemo(() => {
    const map = new Map<string, Auxiliary>();
    auxiliaries.forEach(a => {
      if (a.rut) map.set(a.rut.toUpperCase().replace(/\./g, '').trim(), a);
    });
    return map;
  }, [auxiliaries]);

  const auxPorRut = useMemo(() => new Map(auxiliaries.filter(a => a.rut).map(a => [normRut(a.rut), a] as const)), [auxiliaries]);

  // Fetch Payment Batches
  // Compensaciones: sin ellas no se listan documentos, porque uno ya pagado se vería pendiente
  const { calces, error: errorCalces, recargar } = useCalces(studyId, company.id, vouchers);

  const fetchBatches = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(companyRef, 'paymentBatches'));
      const batches = snap.docs.map(d => ({ id: d.id, ...d.data() } as PaymentBatch));
      batches.sort((a, b) => (b.batchNumber || 0) - (a.batchNumber || 0));
      setPaymentBatches(batches);
    } catch (err) {
      console.error('Error loading payment batches:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBatches();
  }, [company.id]);

  // Lo pendiente sale de los libros (auxiliar único), igual que en Auxiliares y Antigüedad de deudas
  const cartera = useMemo(() => (calces && !loading ? carteraDesdeLibros({
    vouchers, matches: calces, accounts, rcv: rcvDocuments, lado: 'PAGAR', hoy: hoyISO(), rutEmpresa: company.rut,
    operaciones: paymentBatches.map(b => ({ nombre: `la nómina N° ${b.batchNumber}`, anulada: b.status === 'Anulado', voucherId: b.voucherId, items: b.items })),
  }) : { documentos: [], otros: [], sinContabilizar: [], total: 0 }), [calces, loading, vouchers, accounts, rcvDocuments, paymentBatches, company.rut]);
  const pendingInvoices = useMemo(() => [...cartera.documentos, ...cartera.sinContabilizar].map(d => ({
    ...d, rutEmisor: d.rut, razonSocialEmisor: d.nombre, auxiliaryData: auxMap.get((d.rut || '').toUpperCase().replace(/\./g, '').trim()) || auxPorRut.get(normRut(d.rut)),
  })), [cartera, auxMap, auxPorRut]);

  // Filtered Pending Invoices based on column headers
  const filteredPendingInvoices = useMemo(() => {
    return pendingInvoices.filter(inv => {
      if (colFilterEmision.trim() && !`${fechaCL(inv.fechaEmision)} ${inv.fechaEmision}`.includes(colFilterEmision.toLowerCase().trim())) {
        return false;
      }
      if (colFilterTipo !== 'Todos') {
        if (colFilterTipo === '61' && !isNotaCredito(inv.tipoDoc)) return false;
        if (colFilterTipo !== '61' && String(inv.tipoDoc) !== colFilterTipo) return false;
      }
      if (colFilterFolio.trim() && !String(inv.folio).toLowerCase().includes(colFilterFolio.toLowerCase().trim())) {
        return false;
      }
      if (colFilterRut.trim() && !inv.rutEmisor.toLowerCase().includes(colFilterRut.toLowerCase().trim())) {
        return false;
      }
      if (colFilterRazon.trim() && !inv.razonSocialEmisor.toLowerCase().includes(colFilterRazon.toLowerCase().trim())) {
        return false;
      }
      if (colFilterMontoDoc.trim() && !String(inv.montoTotal).includes(colFilterMontoDoc.trim())) {
        return false;
      }
      return true;
    });
  }, [pendingInvoices, colFilterEmision, colFilterTipo, colFilterFolio, colFilterRut, colFilterRazon, colFilterMontoDoc]);

  // Handle toggle selection for an invoice
  const toggleSelectInvoice = (id: string, total: number) => {
    setSelectedPendingIds(prev => {
      const next = { ...prev };
      if (next[id] !== undefined) {
        delete next[id];
      } else {
        next[id] = total;
      }
      return next;
    });
  };

  // Add Manual Custom Pay Item
  const handleAddManualItem = () => {
    if (!manualRut.trim() || !manualFolio.trim() || manualMonto <= 0) {
      alert('Por favor ingrese RUT, Folio y un Monto válido mayor a 0.');
      return;
    }

    const newItem: PaymentItem = {
      rut: manualRut.trim().toUpperCase(),
      razonSocial: manualRazon.trim() || 'PROVEEDOR MANUAL',
      tipoDoc: manualTipoDoc,
      folio: manualFolio.trim(),
      montoTotal: manualMonto,
      montoPagar: manualMonto,
      bancoDestino: manualBanco,
      tipoCuentaDestino: manualTipoCta,
      numeroCuentaDestino: manualNumCta,
      emailAviso: manualEmail
    };

    setCustomPayItems(prev => [...prev, newItem]);
    setManualRut('');
    setManualRazon('');
    setManualFolio('');
    setManualMonto(0);
    setManualNumCta('');
    setManualEmail('');
    setShowManualForm(false);
  };

  // Total amount calculated for the new batch
  const { totalBatchAmount, totalItemsCount, combinedItems } = useMemo(() => {
    const items: PaymentItem[] = [];

    // Selected from RCV
    pendingInvoices.forEach(inv => {
      if (selectedPendingIds[inv.id] !== undefined) {
        const payAmount = selectedPendingIds[inv.id];
        const aux = inv.auxiliaryData;
        items.push({
          ...(inv.rcvDocId ? { rcvDocId: inv.rcvDocId } : {}),
          ...(inv.cuentaId ? { cuentaId: inv.cuentaId } : {}),
          rut: inv.rutEmisor,
          razonSocial: inv.razonSocialEmisor,
          tipoDoc: inv.tipoDoc,
          folio: inv.folio,
          montoTotal: inv.montoTotal,
          montoPagar: payAmount,
          bancoDestino: aux?.banco || '',
          tipoCuentaDestino: aux?.tipoCuenta || '',
          numeroCuentaDestino: aux?.numeroCuenta || '',
          emailAviso: aux?.email || ''
        });
      }
    });

    // Custom items
    items.push(...customPayItems);

    const total = items.reduce((sum, it) => {
      const isNC = isNotaCredito(it.tipoDoc);
      return sum + (isNC ? -Math.abs(it.montoPagar) : Math.abs(it.montoPagar));
    }, 0);
    return {
      totalBatchAmount: total,
      totalItemsCount: items.length,
      combinedItems: items
    };
  }, [pendingInvoices, selectedPendingIds, customPayItems]);

  // Create Batch & Generate Accounting Voucher (Comprobante de Egreso)
  const handleCreateBatch = async () => {
    if (combinedItems.length === 0) {
      alert('Debe seleccionar al menos una factura o agregar un ítem a la nómina de pago.');
      return;
    }

    const periodCheck = checkIsPeriodClosed(batchPeriod, fiscalYears);
    if (periodCheck.isClosed) {
      alert(periodCheck.errorMsg);
      return;
    }

    const excedidos = pendingInvoices.filter(d => selectedPendingIds[d.id] !== undefined && Math.round(selectedPendingIds[d.id]) > d.montoTotal);
    if (excedidos.length) {
      alert(`El monto a pagar supera lo pendiente:\n\n${excedidos.slice(0, 8).map(d => `• ${d.tipoDoc} N° ${d.folio} (${d.nombre}): pendiente $${d.montoTotal.toLocaleString('es-CL')}`).join('\n')}`);
      return;
    }

    const isBankUsed = Math.abs(totalBatchAmount) > 0;
    let selectedBankAcc: ChartOfAccount | undefined;

    if (isBankUsed) {
      if (!selectedBankAccountId) {
        alert('Seleccione la cuenta bancaria de origen para el pago.');
        return;
      }

      selectedBankAcc = accounts.find(a => a.id === selectedBankAccountId);
      if (!selectedBankAcc) {
        alert('Cuenta bancaria no encontrada.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const nextBatchNumber = (paymentBatches.length > 0 ? Math.max(...paymentBatches.map(b => b.batchNumber || 0)) : 0) + 1;
      const nextVoucherNumber = await getNextVoucherNumber(studyId, company.id, 0, vouchers.reduce((m, v) => Math.max(m, v.voucherNumber || 0), 0));

      // 1. Prepare Voucher Lines for Egreso/Traspaso (Individual lines per document with RUT, Name and DocumentRef)
      // Cada documento se cancela contra la cuenta donde quedó registrado (o la del auxiliar / Parámetros RCV).
      // Si no hay cuenta definida, no se contabiliza: el sistema no adivina ni inventa cuentas.
      const sinCuenta: string[] = [];
      const cuentasItems = combinedItems.map(it => {
        const enLibros = it.cuentaId && accounts.find(a => a.id === it.cuentaId);
        if (enLibros) return enLibros;
        const doc = it.rcvDocId ? rcvDocuments.find(d => d.id === it.rcvDocId) : undefined;
        const aux = auxMap.get((it.rut || '').toUpperCase().replace(/\./g, '').trim());
        const r = cuentaPorPagarDocumento(
          { rut: it.rut, tipoDoc: String(it.tipoDoc), folio: String(it.folio), esHonorario: doc?.tipoRegistro === 'Honorarios', esNotaCredito: isNotaCredito(it.tipoDoc) },
          { accounts, vouchers, cuentaAcreedorAuxiliar: (aux as any)?.defaultCreditorAccountId, defaultProveedores: rcvParams?.defaultSupplierAccountId, defaultHonorarios: rcvParams?.defaultHonorariosAccountId },
        );
        if (!r) sinCuenta.push(`${it.tipoDoc} N° ${it.folio} (${it.razonSocial})`);
        return r?.cuenta;
      });
      if (sinCuenta.length) {
        throw new Error(`No se sabe contra qué cuenta por pagar cancelar: ${sinCuenta.slice(0, 5).join('; ')}${sinCuenta.length > 5 ? ` y ${sinCuenta.length - 5} más` : ''}. Estos documentos no tienen registro contable y falta la cuenta "Proveedores por pagar" (u "Honorarios por pagar") en Parámetros Contables RCV. Configúrala y vuelve a intentar. El sistema no inventa cuentas.`);
      }

      const supplierLines = combinedItems.map((it, idx) => {
        const isNC = isNotaCredito(it.tipoDoc);
        const amount = Math.abs(it.montoPagar);
        const docRefStr = `${it.tipoDoc} N° ${it.folio}`;
        const supplierAcc = cuentasItems[idx]!;

        return {
          id: `line_supp_${idx + 1}`,
          accountId: supplierAcc.id,
          accountCode: supplierAcc.code,
          accountName: supplierAcc.name,
          auxiliaryRut: it.rut,
          auxiliaryName: it.razonSocial,
          debit: isNC ? 0 : amount,
          credit: isNC ? amount : 0,
          documentRef: docRefStr,
          gloss: `Pago ${isNC ? 'NC' : 'Factura'} ${docRefStr} (${it.razonSocial})`
        };
      });

      const rawVoucherLines: any[] = [...supplierLines];

      if (isBankUsed && selectedBankAcc) {
        const isFondoOrCaja = isFondoFijoOrCaja(selectedBankAcc);
        const isBank = isDefaultBankAccount(selectedBankAcc);

        const bankLine = {
          id: `line_bank_${supplierLines.length + 1}`,
          accountId: selectedBankAcc.id,
          accountCode: selectedBankAcc.code,
          accountName: selectedBankAcc.name,
          debit: totalBatchAmount < 0 ? Math.abs(totalBatchAmount) : 0,
          credit: totalBatchAmount > 0 ? totalBatchAmount : 0,
          documentRef: `Nómina N° ${nextBatchNumber}`,
          gloss: isFondoOrCaja
            ? `Egreso Fondo Fijo/Caja Nómina N° ${nextBatchNumber}`
            : isBank
            ? `Egreso Bancario Nómina N° ${nextBatchNumber}`
            : `Egreso Nómina N° ${nextBatchNumber} (${selectedBankAcc.name})`
        };
        rawVoucherLines.push(bankLine);
      }

      const voucherLines = sanitizeVoucherLines(rawVoucherLines, accounts);
      const totalDebitVal = voucherLines.reduce((s, l) => s + (l.debit || 0), 0);
      const totalCreditVal = voucherLines.reduce((s, l) => s + (l.credit || 0), 0);

      const voucherType: 'Ingreso' | 'Egreso' | 'Traspaso' = !isBankUsed
        ? 'Traspaso'
        : totalBatchAmount > 0
        ? 'Egreso'
        : 'Ingreso';

      // 2. Create Voucher in Firestore
      const newVoucherData = {
        voucherNumber: nextVoucherNumber,
        date: batchDate,
        period: batchPeriod,
        type: voucherType,
        gloss: !isBankUsed
          ? `Compensación de Documentos Proveedores N° ${nextBatchNumber} - ${batchGloss}`
          : `Nómina de Pago N° ${nextBatchNumber} - ${batchGloss}`,
        lines: voucherLines,
        totalDebit: totalDebitVal,
        totalCredit: totalCreditVal,
        status: 'Valido',
        createdAt: new Date().toISOString()
      };

      // Finanzas valida y graba (servicios/finanzas.ts)
      const voucherDocRef = await registrarAsiento({ studyId, companyId: company.id }, { comprobante: newVoucherData as any });

      // 3. Create Payment Batch in Firestore
      const newBatchData: Omit<PaymentBatch, 'id'> = {
        batchNumber: nextBatchNumber,
        date: batchDate,
        period: batchPeriod,
        bankAccountId: isBankUsed && selectedBankAcc ? selectedBankAcc.id : '',
        bankAccountCode: isBankUsed && selectedBankAcc ? selectedBankAcc.code : 'N/A',
        bankAccountName: isBankUsed && selectedBankAcc ? selectedBankAcc.name : 'Compensación de Documentos (Sin Banco)',
        totalAmount: totalBatchAmount,
        itemsCount: totalItemsCount,
        status: 'Procesado',
        gloss: batchGloss,
        voucherId: voucherDocRef.id,
        items: combinedItems,
        createdAt: new Date().toISOString()
      };

      await addDoc(collection(companyRef, 'paymentBatches'), newBatchData);

      // 4. Si es compensación pura sin banco, registrar en accountMatches (cuando todo se canceló contra una misma cuenta)
      const supplierAcc = cuentasItems.every(c => c!.id === cuentasItems[0]!.id) ? cuentasItems[0]! : null;
      if (!isBankUsed && supplierAcc) {
        try {
          const matchId = `match_pay_${voucherDocRef.id}`;
          const matchedLinesRef: MatchedLineRef[] = voucherLines
            .map((l, lIdx) => ({ l, lIdx })) // la posición es la del comprobante, no la de la lista filtrada
            .filter(({ l }) => l.accountId === supplierAcc.id || l.accountCode === supplierAcc.code)
            .map(({ l, lIdx }) => ({
              voucherId: voucherDocRef.id,
              voucherNumber: nextVoucherNumber,
              voucherDate: batchDate,
              voucherPeriod: batchPeriod,
              lineIndex: lIdx,
              accountId: l.accountId || supplierAcc.id,
              accountCode: l.accountCode || supplierAcc.code,
              debit: l.debit || 0,
              credit: l.credit || 0,
              gloss: l.gloss || batchGloss,
              documentRef: l.documentRef,
              auxiliaryRut: l.auxiliaryRut,
              auxiliaryName: l.auxiliaryName
            }));

          if (matchedLinesRef.length >= 2) {
            const compMatch: AccountMatch = {
              id: matchId,
              accountId: supplierAcc.id,
              accountCode: supplierAcc.code,
              accountName: supplierAcc.name,
              matchedLines: matchedLinesRef,
              totalAmount: totalBatchAmount,
              matchDate: new Date().toISOString(),
              matchedBy: auth.currentUser?.email || 'Módulo de Nóminas / Compensación NC',
              notes: batchGloss,
              creationMode: 'AUTOMATICO',
              status: 'CALZADO'
            };
            await setDoc(doc(companyRef, 'accountMatches', matchId), compMatch);
          }
        } catch (matchErr) {
          console.warn('Advertencia al guardar calce automático de proveedores:', matchErr);
        }
      }

      if (!isBankUsed) {
        alert(`Compensación N° ${nextBatchNumber} procesada con éxito.\nSe generó automáticamente el Comprobante de Traspaso N° ${nextVoucherNumber} (sin línea de banco). Documentos compensados en cartera de proveedores.`);
      } else {
        alert(`Nómina N° ${nextBatchNumber} procesada con éxito.\nSe generó automáticamente el Comprobante de ${voucherType} N° ${nextVoucherNumber} por $${totalBatchAmount.toLocaleString('es-CL')}.`);
      }

      // Reset form
      setIsCreating(false);
      setSelectedPendingIds({});
      setCustomPayItems([]);
      fetchBatches();
      recargar();
      if (onVouchersUpdated) onVouchersUpdated();
    } catch (err: any) {
      console.error('Error creating payment batch:', err);
      alert('Error al guardar la nómina: ' + (err.message || 'Intente nuevamente'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Void / Anular Batch
  const handleVoidBatch = async (batch: PaymentBatch) => {
    const periodCheck = checkIsPeriodClosed(batch.period || batch.date, fiscalYears);
    if (periodCheck.isClosed) {
      alert(periodCheck.errorMsg);
      return;
    }

    if (!confirm(`¿Está seguro de anular la Nómina de Pago N° ${batch.batchNumber}? Esto anulará el comprobante contable asociado y liberará las facturas a pendientes.`)) {
      return;
    }

    try {
      // 1. Finanzas anula el comprobante (exige período abierto); si no puede, la nómina queda como estaba
      if (batch.voucherId) {
        await anularAsiento({ studyId, companyId: company.id }, batch.voucherId, `Anulación de Nómina de Pago N° ${batch.batchNumber}`);
      }

      // 2. Update Payment Batch status
      await updateDoc(doc(companyRef, 'paymentBatches', batch.id), {
        status: 'Anulado'
      });

      // 3. Register Audit Log
      await logAuditEvent({
        userId: auth.currentUser?.uid || 'anonymous',
        userEmail: auth.currentUser?.email || 'sistema',
        action: 'ANULAR',
        module: 'PAGOS_COBRANZAS',
        studyId: studyId,
        companyId: company.id,
        companyName: company.name,
        details: `Anulación de Nómina de Pago N° ${batch.batchNumber} por $${batch.totalAmount.toLocaleString('es-CL')}. Descontabilizado comprobante ${batch.voucherId || 'N/A'}. Documentos liberados a pendientes.`,
        metadata: {
          action: 'CANCEL',
          documentType: 'NOMINA_PAGO',
          documentId: batch.id,
          batchNumber: batch.batchNumber,
          voucherId: batch.voucherId,
          motivo: `Anulación de Nómina de Pago N° ${batch.batchNumber}`,
          totalAmount: batch.totalAmount,
          itemsCount: batch.itemsCount,
          date: batch.date,
          period: batch.period
        }
      });

      alert(`Nómina N° ${batch.batchNumber} y su comprobante contable fueron anulados con éxito.\nLas facturas asociadas han retornado a estado pendiente.`);
      fetchBatches();
      if (onVouchersUpdated) onVouchersUpdated();
    } catch (err: any) {
      console.error('Error voiding batch:', err);
      alert('Error al anular nómina: ' + err.message);
    }
  };

  // Delete / Eliminar Batch
  const handleDeleteBatch = async (batch: PaymentBatch) => {
    alert('La eliminación permanente está desactivada por normativas de auditoría. Por favor, utilice la opción de "Anular" para revertir esta operación.');
  };

  // Export Bank Transfer File (Standard Chilean formats)
  const handleExportBankFile = (batch: PaymentBatch, format: 'Santander' | 'BancoDeChile' | 'BCI' | 'GenericoCSV') => {
    if (!batch.items || batch.items.length === 0) {
      alert('No hay ítems en la nómina para exportar.');
      return;
    }

    // Sin datos supuestos: si falta la cuenta de un proveedor, no hay archivo. Las notas de crédito rebajan su pago.
    const { pagos, faltan, sinPago, total } = pagosParaBanco(batch.items, auxiliaries);
    if (faltan.length) {
      alert(`No se generó el archivo: faltan datos bancarios.\n\n• ${faltan.join('\n• ')}\n\nComplétalos en el Maestro de RUT y vuelve a intentarlo.`);
      return;
    }
    if (!pagos.length) { alert('No hay montos por pagar: las notas de crédito cubren las facturas de esta nómina.'); return; }
    if (!window.confirm(`Archivo con ${pagos.length} pago(s) por $${total.toLocaleString('es-CL')}.${sinPago.length ? `\n\nNo llevan pago, porque sus notas de crédito cubren las facturas: ${sinPago.join(', ')}.` : ''}\n\nEl formato aún no está validado con el banco: antes de autorizar, revisa que el banco muestre la misma cantidad y el mismo total.\n\n¿Descargar?`)) return;

    let fileContent = '';
    let fileName = `Nomina_${batch.batchNumber}_${format}_${batch.date}.txt`;

    if (format === 'BancoDeChile') {
      // Formato Banco de Chile / Edwards TXT: RUT;Nombre;Banco;TipoCta;NumCta;Monto;Email;Glosa
      fileContent = pagos.map(p => [p.rut.replace(/[^0-9kK]/g, ''), p.nombre.substring(0, 30), p.banco, p.tipoCuenta, p.cuenta, String(p.monto), p.email, p.detalle.substring(0, 20)].join(';')).join('\r\n');
    } else if (format === 'Santander') {
      // Formato Santander TXT plano
      fileContent = pagos.map(p => [p.rut.padEnd(12, ' '), p.nombre.padEnd(40, ' ').substring(0, 40), p.banco.padEnd(20, ' ').substring(0, 20), p.cuenta.padEnd(20, ' '), String(p.monto).padStart(12, '0'), p.email.padEnd(40, ' ')].join('')).join('\r\n');
    } else {
      // Formato Genérico CSV
      fileName = `Nomina_Transferencias_${batch.batchNumber}_${batch.date}.csv`;
      const headers = ['RUT', 'Razon Social', 'Folios', 'Monto a Pagar', 'Banco Destino', 'Tipo Cuenta', 'Numero Cuenta', 'Email Aviso', 'Glosa'];
      const rows = pagos.map(p => [`"${formatearRut(p.rut)}"`, `"${p.nombre}"`, `"${p.folios.join(' ')}"`, String(p.monto), `"${p.banco}"`, `"${p.tipoCuenta}"`, `"${p.cuenta}"`, `"${p.email}"`, `"${p.detalle}"`].join(';'));
      fileContent = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
    }

    const blob = new Blob([fileContent], { type: 'text/plain;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = fileName;
    link.click();
  };

  // Filtered Batches
  const filteredBatches = useMemo(() => {
    return paymentBatches.filter(b => {
      if (periodFilter !== 'Todos' && b.period !== periodFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const numMatch = b.batchNumber.toString().includes(q);
        const bankMatch = b.bankAccountName.toLowerCase().includes(q);
        const glossMatch = (b.gloss || '').toLowerCase().includes(q);
        if (!numMatch && !bankMatch && !glossMatch) return false;
      }
      return true;
    });
  }, [paymentBatches, periodFilter, searchQuery]);

  return (
    <div className="space-y-3">
      {/* CREATE NEW PAYMENT BATCH VIEW */}
      {isCreating ? (
        <div className="space-y-3">
          {/* Top Back Action */}
          <div className="flex items-center justify-between bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-xs">
            <button
              onClick={() => setIsCreating(false)}
              className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg border border-slate-300 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <span>← Volver al Listado</span>
            </button>
            <span className="text-xs font-extrabold text-slate-800">
              Generar Nueva Nómina de Pago
            </span>
          </div>

          {/* Top Form Parameters */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-4">
            <h4 className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
              Parámetros de la Nómina y Egreso Contable
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Fecha de Pago:</label>
                <input
                  type="date"
                  value={batchDate}
                  onChange={(e) => {
                    setBatchDate(e.target.value);
                    setBatchPeriod(e.target.value.slice(0, 7));
                  }}
                  className="w-full bg-white border border-slate-300 rounded-md px-3 py-1.5 font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Período Contable:</label>
                <input
                  type="month"
                  value={batchPeriod}
                  onChange={(e) => setBatchPeriod(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-md px-3 py-1.5 font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-semibold text-slate-700">Cuenta de Pago (Origen):</label>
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
                  value={selectedBankAccountId}
                  onChange={(e) => setSelectedBankAccountId(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-md px-3 py-1.5 font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-none"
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
                    {defaultBanks.some(b => b.id === selectedBankAccountId)
                      ? 'Cuenta Bancaria'
                      : customEnabled.some(c => c.id === selectedBankAccountId)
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

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Glosa del Comprobante:</label>
                <input
                  type="text"
                  value={batchGloss}
                  onChange={(e) => setBatchGloss(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-md px-3 py-1.5 font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Pending Invoices Selection Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-3 bg-slate-50 border-b border-slate-200 flex justify-between items-center flex-wrap gap-2">
              <div>
                <h4 className="text-xs font-bold text-slate-800">
                  Facturas y Honorarios Pendientes de Pago ({cartera.documentos.length})
                </h4>
                <p className="text-xs text-slate-600" data-nota-cartera>
                  {!calces ? (errorCalces ? <span className="text-rose-700">No se pudieron leer las compensaciones ({errorCalces}). Actualiza la página: sin ellas no se muestran documentos.</span> : 'Leyendo las compensaciones…')
                    : <>Saldo de proveedores y honorarios en el mayor: {pesos(cartera.total)}. Marca los documentos que vas a pagar.
                      {cartera.otros.length > 0 && ` Hay ${cartera.otros.length} partida(s) sin documento o a favor de la empresa por ${pesos(cartera.otros.reduce((t, o) => t + o.saldo, 0))}: están en el recuadro amarillo, con su comprobante.`}
                      {cartera.sinContabilizar.length > 0 && ` ${cartera.sinContabilizar.length} documento(s) del RCV están sin contabilizar: aparecen en la lista y no suman.`}</>}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const next: { [id: string]: number } = {};
                    filteredPendingInvoices.forEach(inv => { if (inv.contabilizado && !inv.bloqueo) next[inv.id] = inv.montoTotal; });
                    setSelectedPendingIds(next);
                  }}
                  className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold rounded border border-indigo-200"
                >
                  Seleccionar visibles
                </button>
                <button
                  onClick={() => setSelectedPendingIds({})}
                  className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold rounded border border-slate-300"
                >
                  Deseleccionar
                </button>
                <button
                  onClick={() => setShowManualForm(!showManualForm)}
                  className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-bold rounded border border-emerald-300"
                >
                  + Pago Manual
                </button>
              </div>
            </div>

            {cartera.otros.length > 0 && <div className="p-3"><PartidasSinDocumento partidas={cartera.otros} onOpenVoucher={onOpenVoucher}
              tramos={{ AL_DIA: 'Al día', '1_30': '1 a 30 días', '31_60': '31 a 60 días', '61_90': '61 a 90 días', MAS_90: 'Más de 90 días' }} /></div>}

            {/* Manual Payment Item Input Modal/Panel */}
            {showManualForm && (
              <div className="p-3 bg-emerald-50/50 border-b border-emerald-200 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                <div>
                  <label className="font-semibold text-slate-700">RUT Proveedor:</label>
                  <input
                    type="text"
                    placeholder="12.345.678-9"
                    value={manualRut}
                    onChange={(e) => setManualRut(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded px-2 py-1"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">Razón Social:</label>
                  <input
                    type="text"
                    placeholder="Nombre Empresa"
                    value={manualRazon}
                    onChange={(e) => setManualRazon(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded px-2 py-1"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">Folio Doc:</label>
                  <input
                    type="text"
                    placeholder="12345"
                    value={manualFolio}
                    onChange={(e) => setManualFolio(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded px-2 py-1"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">Monto a Pagar ($):</label>
                  <InputNumeroEvento
                    value={manualMonto}
                    onChange={(e) => setManualMonto(Number(e.target.value))}
                    className="w-full bg-white border border-slate-300 rounded px-2 py-1 font-mono font-bold"
  decimales={4}
/>
                </div>
                <div>
                  <label className="font-semibold text-slate-700">Banco Destino:</label>
                  <input
                    type="text"
                    value={manualBanco}
                    onChange={(e) => setManualBanco(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded px-2 py-1"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">N° Cuenta:</label>
                  <input
                    type="text"
                    value={manualNumCta}
                    onChange={(e) => setManualNumCta(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded px-2 py-1"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">Email Aviso:</label>
                  <input
                    type="email"
                    value={manualEmail}
                    onChange={(e) => setManualEmail(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded px-2 py-1"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    onClick={handleAddManualItem}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-1 px-3 rounded shadow-xs"
                  >
                    Agregar a la Nómina
                  </button>
                </div>
              </div>
            )}

            <div className="overflow-auto max-h-[500px] border border-slate-200 rounded-lg relative shadow-2xs">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-700 font-bold sticky top-0 z-20 border-b border-slate-200 shadow-2xs">
                  <tr>
                    <th className="py-2 px-3 w-10 text-center bg-slate-100">Sel.</th>
                    <th className="py-2 px-2.5 bg-slate-100">Emisión</th>
                    <th className="py-2 px-2.5 bg-slate-100">Tipo</th>
                    <th className="py-2 px-2.5 bg-slate-100">Folio</th>
                    <th className="py-2 px-3 bg-slate-100">RUT Proveedor</th>
                    <th className="py-2 px-3 bg-slate-100">Razón Social</th>
                    <th className="py-2 px-3 text-right bg-slate-100">Total Doc ($)</th>
                    <th className="py-2 px-3 text-right bg-slate-100">Monto a Pagar ($)</th>
                  </tr>
                  {/* Column Filters */}
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs normal-case sticky top-[33px] z-10 shadow-2xs font-normal">
                    <th className="p-1 text-center">
                      {(colFilterEmision || colFilterTipo !== 'Todos' || colFilterFolio || colFilterRut || colFilterRazon || colFilterMontoDoc) && (
                        <button
                          onClick={() => {
                            setColFilterEmision('');
                            setColFilterTipo('Todos');
                            setColFilterFolio('');
                            setColFilterRut('');
                            setColFilterRazon('');
                            setColFilterMontoDoc('');
                          }}
                          className="text-[10px] text-rose-600 hover:text-rose-800 font-bold"
                          title="Limpiar filtros"
                        >
                          ✕
                        </button>
                      )}
                    </th>
                    <th className="p-1">
                      <input
                        type="text"
                        placeholder="Fecha..."
                        value={colFilterEmision}
                        onChange={e => setColFilterEmision(e.target.value)}
                        className="w-full border border-slate-300 rounded p-1 bg-white font-mono text-[11px]"
                      />
                    </th>
                    <th className="p-1">
                      <select
                        value={colFilterTipo}
                        onChange={e => setColFilterTipo(e.target.value)}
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
                    <th className="p-1">
                      <input
                        type="text"
                        placeholder="Monto..."
                        value={colFilterMontoDoc}
                        onChange={e => setColFilterMontoDoc(e.target.value)}
                        className="w-full border border-slate-300 rounded p-1 bg-white text-[11px] font-mono text-right"
                      />
                    </th>
                    <th className="p-1 text-right text-slate-400 font-sans text-[10px]">
                      Ajuste Pago
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono text-[11px]">
                  {filteredPendingInvoices.length === 0 && customPayItems.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400 font-sans italic">
                        No hay facturas o documentos pendientes de pago que coincidan con los filtros.
                      </td>
                    </tr>
                  ) : (
                    <>
                      {filteredPendingInvoices.map(inv => {
                        const isSelected = selectedPendingIds[inv.id] !== undefined;
                        const payVal = selectedPendingIds[inv.id] || inv.montoTotal;
                        const isNC = isNotaCredito(inv.tipoDoc);
                        return (
                          <tr key={inv.id} className={isSelected ? (isNC ? 'bg-amber-50/70' : 'bg-indigo-50/50') : 'hover:bg-slate-50'}>
                            <td className="py-2 px-3 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                disabled={!!inv.bloqueo}
                                title={inv.bloqueo || undefined}
                                onChange={() => toggleSelectInvoice(inv.id, inv.montoTotal)}
                                className="rounded text-indigo-600 focus:ring-indigo-500"
                              />
                            </td>
                            <td className="py-2 px-2.5 text-slate-700">{fechaCL(inv.fechaEmision)}</td>
                            <td className="py-2 px-2.5 font-sans font-semibold">
                              {isNC ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold border border-amber-300 text-[10px]">
                                  NC {inv.tipoDoc}
                                </span>
                              ) : (
                                <span className="text-slate-800">
                                  {inv.tipoDoc === '33' ? 'Factura Electrónica' : inv.tipoDoc === '34' ? 'Factura Exenta' : inv.tipoDoc}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2.5 font-bold text-indigo-700">{inv.folio}</td>
                            <td className="py-2 px-3 font-semibold text-slate-800">{formatearRut(inv.rutEmisor)}</td>
                            <td className="py-2 px-3 font-sans truncate max-w-xs text-slate-900 font-medium">
                              {inv.razonSocialEmisor}
                              {!inv.contabilizado && <span className="ml-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px]">Sin contabilizar</span>}
                              {inv.bloqueo && <span className="block whitespace-normal text-[10px] text-rose-700">{inv.bloqueo}</span>}
                            </td>
                            <td className={`py-2 px-3 text-right font-bold ${isNC ? 'text-amber-700' : 'text-slate-900'}`}>
                              {isNC ? '-' : ''}${inv.montoTotal.toLocaleString('es-CL')}
                              {inv.montoOriginal ? <span className="block text-[10px] font-normal text-slate-500" title="Pendiente según los libros (abonos, notas de crédito o retención)">de ${Number(inv.montoOriginal).toLocaleString('es-CL')}</span> : null}
                            </td>
                            <td className="py-2 px-3 text-right">
                              {isSelected ? (
                                <div className="flex items-center justify-end gap-1">
                                  {isNC && <span className="text-amber-700 font-bold">-</span>}
                                  <InputNumeroEvento
                                    value={payVal}
                                    onChange={(e) => {
                                      const val = Number(e.target.value);
                                      setSelectedPendingIds(prev => ({ ...prev, [inv.id]: val }));
                                    }}
                                    className={`w-24 bg-white border rounded px-1.5 py-0.5 text-right font-bold ${
                                      isNC ? 'border-amber-400 text-amber-900' : 'border-indigo-300 text-indigo-900'
                                    }`}
  decimales={4}
/>
                                </div>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}

                      {/* Custom items */}
                      {customPayItems.map((c, idx) => (
                        <tr key={`custom_${idx}`} className="bg-emerald-50/40">
                          <td className="py-2 px-3 text-center">
                            <span className="text-emerald-700 font-bold">✓</span>
                          </td>
                          <td className="py-2 px-2.5 text-slate-700">{batchDate}</td>
                          <td className="py-2 px-2.5 font-sans font-semibold text-emerald-800">Manual ({c.tipoDoc})</td>
                          <td className="py-2 px-2.5 font-bold text-emerald-700">{c.folio}</td>
                          <td className="py-2 px-3 font-semibold text-slate-800">{formatearRut(c.rut)}</td>
                          <td className="py-2 px-3 font-sans text-slate-900 font-medium">{c.razonSocial}</td>
                          <td className="py-2 px-3 text-right font-bold text-slate-900">
                            ${c.montoTotal.toLocaleString('es-CL')}
                          </td>
                          <td className="py-2 px-3 text-right font-bold text-emerald-900">
                            ${c.montoPagar.toLocaleString('es-CL')}
                          </td>
                        </tr>
                      ))}
                    </>
                  )}
                </tbody>
              </table>
            </div>

            {/* Bottom Summary Bar & Action Button */}
            <div className="p-4 bg-slate-900 text-white flex flex-col sm:flex-row justify-between items-center gap-4">
              <div className="flex items-center gap-6 text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Documentos Seleccionados</span>
                  <span className="text-lg font-black text-emerald-400">{totalItemsCount} pagos</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">Total a Pagar (Egreso)</span>
                  <span className="text-2xl font-black text-amber-400 font-mono">${totalBatchAmount.toLocaleString('es-CL')}</span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={() => setIsCreating(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-lg transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleCreateBatch}
                  disabled={isSubmitting || totalItemsCount === 0}
                  className={`px-5 py-2 text-xs font-bold rounded-lg flex items-center gap-2 shadow-sm transition-colors ${
                    isSubmitting || totalItemsCount === 0
                      ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                      : 'bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-black'
                  }`}
                >
                  <span>{isSubmitting ? 'Procesando Egreso...' : 'Generar Nómina y Comprobante de Egreso'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* BATCHES LIST / HISTORY VIEW */
        <div className="space-y-3">
          {/* Filters & Actions Bar */}
          <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-xs flex flex-wrap gap-2.5 items-center justify-between">
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <button
                onClick={() => setIsCreating(true)}
                className="px-3 py-1.5 bg-[#533AFD] hover:bg-[#4326EB] text-white text-xs font-bold rounded-lg flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
              >
                <span>Nueva Nómina de Pago</span>
              </button>

              <div className="h-4 w-px bg-slate-200 hidden sm:block"></div>

              <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-0.5 rounded-lg border border-slate-200">
                <label className="font-bold text-slate-600 text-[11px]">Período:</label>
                <select
                  value={periodFilter}
                  onChange={(e) => setPeriodFilter(e.target.value)}
                  className="bg-white border border-slate-200 rounded px-2 py-0.5 text-xs font-medium focus:ring-1 focus:ring-indigo-500 focus:outline-none cursor-pointer"
                >
                  <option value="Todos">Todos los Períodos</option>
                  {Array.from(new Set(paymentBatches.map(b => b.period))).sort().reverse().map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>

              <span className="text-slate-400">|</span>
              <span className="text-slate-600 font-bold text-[11px]">{filteredBatches.length} nóminas registradas</span>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Buscar por N° nómina, banco, glosa..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-white border border-slate-200 rounded-lg px-3 py-1 text-xs w-64 md:w-80 focus:ring-1 focus:ring-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Batches Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-900 text-white text-[11px] uppercase tracking-wider font-bold">
                  <tr>
                    <th className="py-2.5 px-3">N° Nómina</th>
                    <th className="py-2.5 px-3">Fecha</th>
                    <th className="py-2.5 px-3">Período</th>
                    <th className="py-2.5 px-3">Cuenta Bancaria</th>
                    <th className="py-2.5 px-3">Glosa</th>
                    <th className="py-2.5 px-3 text-center">Proveedores</th>
                    <th className="py-2.5 px-3 text-right">Monto Total ($)</th>
                    <th className="py-2.5 px-3 text-center">Estado</th>
                    <th className="py-2.5 px-3 text-center">Acciones / Exportar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono text-[11px]">
                  {filteredBatches.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400 font-sans italic">
                        No hay nóminas de pago registradas. Haga clic en "Nueva Nómina de Pago" para emitir una.
                      </td>
                    </tr>
                  ) : (
                    filteredBatches.map(b => (
                      <tr key={b.id} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-bold text-indigo-700">N° {b.batchNumber}</td>
                        <td className="py-2 px-3 text-slate-700">{fechaCL(b.date)}</td>
                        <td className="py-2 px-3 font-semibold text-slate-800">{b.period}</td>
                        <td className="py-2 px-3 font-sans text-slate-900">
                          <span className="font-mono font-bold text-slate-800 mr-1">{b.bankAccountCode}</span>
                          {b.bankAccountName}
                        </td>
                        <td className="py-2 px-3 font-sans text-slate-600 truncate max-w-xs">{b.gloss}</td>
                        <td className="py-2 px-3 text-center font-bold text-slate-800">{b.itemsCount}</td>
                        <td className="py-2 px-3 text-right font-black text-slate-900">
                          ${b.totalAmount.toLocaleString('es-CL')}
                        </td>
                        <td className="py-2 px-3 text-center">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            b.status === 'Procesado'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}>
                            {b.status}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-center font-sans">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => setSelectedBatch(b)}
                              className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[10px] font-bold rounded border border-indigo-200"
                              title="Ver Detalle"
                            >
                               Ver
                            </button>

                            {b.status !== 'Anulado' && (
                              <>
                                <button
                                  onClick={() => handleExportBankFile(b, 'BancoDeChile')}
                                  className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10px] font-bold rounded border border-blue-200"
                                  title="Exportar archivo TXT Banco de Chile"
                                >
                                   Bco Chile
                                </button>
                                <button
                                  onClick={() => handleExportBankFile(b, 'Santander')}
                                  className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold rounded border border-rose-200"
                                  title="Exportar archivo TXT Santander"
                                >
                                   Santander
                                </button>
                                <button
                                  onClick={() => handleExportBankFile(b, 'GenericoCSV')}
                                  className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-bold rounded border border-emerald-200"
                                  title="Exportar CSV"
                                >
                                   CSV
                                </button>
                                <button
                                  onClick={() => handleVoidBatch(b)}
                                  className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[10px] font-bold rounded border border-amber-200"
                                  title="Anular Nómina y Descontabilizar"
                                >
                                  Anular
                                </button>
                              </>
                            )}

                            <button
                              onClick={() => handleDeleteBatch(b)}
                              className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold rounded border border-rose-200"
                              title="Eliminar Nómina permanentemente"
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
        </div>
      )}

      {/* DETAIL MODAL */}
      {selectedBatch && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="p-4 bg-slate-900 text-white flex justify-between items-center">
              <div>
                <h4 className="text-base font-black tracking-tight uppercase">
                  Detalle de Nómina de Pago N° {selectedBatch.batchNumber}
                </h4>
                <p className="text-xs text-slate-400">
                  Fecha: {selectedBatch.date} | Cuenta: {selectedBatch.bankAccountCode} - {selectedBatch.bankAccountName} | Estado: {selectedBatch.status}
                </p>
              </div>
              <button
                onClick={() => setSelectedBatch(null)}
                className="text-slate-400 hover:text-white text-lg font-bold px-2 py-1"
              >
                ✕
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4 flex-1 text-xs">
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 flex justify-between items-center">
                <div>
                  <span className="text-slate-500 font-semibold block">Glosa del Egreso:</span>
                  <span className="text-slate-900 font-bold">{selectedBatch.gloss}</span>
                </div>
                <div className="text-right">
                  <span className="text-slate-500 font-semibold block">Total Nómina:</span>
                  <span className="text-lg font-black text-indigo-700 font-mono">${selectedBatch.totalAmount.toLocaleString('es-CL')}</span>
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">RUT Proveedor</th>
                      <th className="py-2 px-3">Razón Social</th>
                      <th className="py-2 px-2.5">Tipo Doc</th>
                      <th className="py-2 px-2.5">Folio</th>
                      <th className="py-2 px-3">Banco / Tipo Cta</th>
                      <th className="py-2 px-3">N° Cuenta</th>
                      <th className="py-2 px-3 text-right">Monto Pagado ($)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono text-[11px]">
                    {selectedBatch.items && selectedBatch.items.map((it, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-semibold text-slate-800">{formatearRut(it.rut)}</td>
                        <td className="py-2 px-3 font-sans text-slate-900 font-medium">{it.razonSocial}</td>
                        <td className="py-2 px-2.5">{it.tipoDoc}</td>
                        <td className="py-2 px-2.5 font-bold text-indigo-700">{it.folio}</td>
                        <td className="py-2 px-3 font-sans text-slate-600">{it.bancoDestino} ({it.tipoCuentaDestino})</td>
                        <td className="py-2 px-3 text-slate-800">{it.numeroCuentaDestino || '-'}</td>
                        <td className="py-2 px-3 text-right font-black text-slate-900">
                          ${it.montoPagar.toLocaleString('es-CL')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleExportBankFile(selectedBatch, 'BancoDeChile')}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded"
                >
                  Descargar TXT Banco de Chile
                </button>
                <button
                  onClick={() => handleExportBankFile(selectedBatch, 'Santander')}
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded"
                >
                  Descargar TXT Santander
                </button>
              </div>
              <button
                onClick={() => setSelectedBatch(null)}
                className="px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs rounded"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Configuración de Cuentas de Pago y Rendiciones */}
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
