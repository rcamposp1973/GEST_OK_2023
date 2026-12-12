import { ReglaContable, palabrasClave } from '../utils/aprendizajeCompras';
import React, { useState, useEffect, useMemo } from 'react';
import { REGIONES_LRE } from '../utils/lre';
import { 
  Auxiliary, 
  ChartOfAccount, 
  CostCenterMaster, 
  ExpenseItemMaster, 
  ProjectMaster, 
  ProductMaster, 
  CustomAnalysisTableItem 
} from '../types';
import { formatRut } from '../utils/rutMatcher';
import { repartirCuentaAntigua } from '../utils/cuentasAuxiliar';
import { glosaComprobante, conceptoAuxiliar } from '../utils/glosaComprobante';
import { sugerirConceptoGlosa } from '../utils/sugerirGlosa';
import { 
  X, 
  Building2, 
  User, 
  AlertTriangle, 
  ShieldCheck, 
  Layers, 
  Tag, 
  CheckCircle2, 
  Info,
  DollarSign,
  CreditCard,
  Mail,
  Phone,
  FileText,
  Sparkles,
  Move
} from 'lucide-react';
import { useDraggableModal } from '../hooks/useDraggableModal';

interface AuxiliaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (auxData: Partial<Auxiliary>) => Promise<void>;
  editingAuxiliary: Auxiliary | null;
  accounts: ChartOfAccount[];
  costCenters: CostCenterMaster[];
  expenseItems: ExpenseItemMaster[];
  projects: ProjectMaster[];
  products: ProductMaster[];
  customAccountColumns?: string[];
  customAnalysisItems?: CustomAnalysisTableItem[];
  isReadOnly?: boolean;
  /** Para crear una ficha nueva con RUT, nombre y rol ya escritos (por ejemplo, desde el RCV). */
  nuevoDesde?: { rut: string; name?: string; role?: string } | null;
  /** Estudio y empresa, para leer los XML del auxiliar al sugerir la glosa. */
  studyId?: string;
  companyId?: string;
}

export default function AuxiliaryModal({
  isOpen,
  onClose,
  onSave,
  editingAuxiliary,
  accounts,
  costCenters,
  expenseItems,
  projects,
  products,
  customAccountColumns = [],
  customAnalysisItems = [],
  isReadOnly = false,
  nuevoDesde = null,
  studyId,
  companyId
}: AuxiliaryModalProps) {
  const [rut, setRut] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<'Deudor' | 'Acreedor' | 'Personal' | 'Deudores Varios' | 'Acreedores Varios' | 'Honorarios' | 'Ambos'>('Deudor');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [region, setRegion] = useState<number | ''>('');
  const [banco, setBanco] = useState('');
  const [tipoCuenta, setTipoCuenta] = useState<'Corriente' | 'Vista' | 'Ahorro' | 'RUT' | ''>('');
  const [numeroCuenta, setNumeroCuenta] = useState('');

  const [defaultDebtorAccountId, setDefaultDebtorAccountId] = useState('');
  const [defaultCreditorAccountId, setDefaultCreditorAccountId] = useState('');
  const [defaultPersonalAccountId, setDefaultPersonalAccountId] = useState('');
  const [defaultOtherDebtorAccountId, setDefaultOtherDebtorAccountId] = useState('');
  const [defaultOtherCreditorAccountId, setDefaultOtherCreditorAccountId] = useState('');
  const [defaultIncomeAccountId, setDefaultIncomeAccountId] = useState('');
  const [defaultExpenseAccountId, setDefaultExpenseAccountId] = useState('');
  const [defaultGloss, setDefaultGloss] = useState('');
  const [defaultGlossVentas, setDefaultGlossVentas] = useState('');
  const [sugiriendo, setSugiriendo] = useState(false);
  const [avisoSugerencia, setAvisoSugerencia] = useState('');
  const sugerirGlosa = async (lado: 'Compra' | 'Venta' | 'Honorarios') => {
    setSugiriendo(true); setAvisoSugerencia('');
    const idCta = lado === 'Venta' ? defaultIncomeAccountId : defaultExpenseAccountId;
    const cta = accounts.find(a => a.id === idCta);
    const r = await sugerirConceptoGlosa({ studyId, companyId, rut, nombre: name, lado, cuentaNombre: cta?.name });
    setSugiriendo(false);
    if (!r.concepto) { setAvisoSugerencia(r.motivo || 'No hay datos para proponer un concepto.'); return; }
    if (lado === 'Venta' && role === 'Ambos') setDefaultGlossVentas(r.concepto); else setDefaultGloss(r.concepto);
    setAvisoSugerencia(r.fuente === 'IA' ? 'Propuesta de la IA: revísala antes de guardar.' : `Propuesta tomada ${r.fuente === 'XML' ? 'del detalle de sus facturas (XML)' : 'del nombre de la cuenta'}${r.motivo ? ` (${r.motivo})` : ''}. Revísala antes de guardar.`);
  };

  const [defaultCostCenter, setDefaultCostCenter] = useState('');
  const [defaultExpenseItem, setDefaultExpenseItem] = useState('');
  const [defaultProject, setDefaultProject] = useState('');
  // Contabilización aprendida desde el XML (palabras del detalle → cuenta y análisis)
  const [reglas, setReglas] = useState<ReglaContable[]>([]);
  const [nuevaRegla, setNuevaRegla] = useState({ palabras: '', accountId: '', costCenter: '', glosa: '' });
  const [defaultProduct, setDefaultProduct] = useState('');
  const [defaultCustomAnalyses, setDefaultCustomAnalyses] = useState<{ [key: string]: string }>({});

  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Global F2 keyboard shortcut to save
  useEffect(() => {
    if (!isOpen || isReadOnly) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        e.stopPropagation();
        const formEl = document.querySelector('form[data-aux-modal-form="true"]') as HTMLFormElement | null;
        if (formEl) {
          formEl.requestSubmit();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isReadOnly]);

  // Sincronizar formulario cuando cambia editingAuxiliary o isOpen
  useEffect(() => {
    if (isOpen) {
      if (editingAuxiliary) {
        setRut(editingAuxiliary.rut || '');
        setName(editingAuxiliary.name || '');
        setRole((editingAuxiliary.role as any) || 'Deudor');
        setEmail(editingAuxiliary.email || '');
        setPhone(editingAuxiliary.phone || '');
        setRegion(editingAuxiliary.region || '');
        setBanco(editingAuxiliary.banco || '');
        setTipoCuenta(editingAuxiliary.tipoCuenta || '');
        setNumeroCuenta(editingAuxiliary.numeroCuenta || '');
        setDefaultDebtorAccountId(editingAuxiliary.defaultDebtorAccountId || '');
        setDefaultCreditorAccountId(editingAuxiliary.defaultCreditorAccountId || '');
        setDefaultPersonalAccountId(editingAuxiliary.defaultPersonalAccountId || '');
        setDefaultOtherDebtorAccountId(editingAuxiliary.defaultOtherDebtorAccountId || '');
        setDefaultOtherCreditorAccountId(editingAuxiliary.defaultOtherCreditorAccountId || '');
        // Fichas antiguas con una sola cuenta: se reparte en Ingreso o Gasto según su naturaleza
        const rep = repartirCuentaAntigua(editingAuxiliary, accounts);
        setDefaultIncomeAccountId(rep.ingreso);
        setDefaultExpenseAccountId(rep.gasto);
        setDefaultGloss(editingAuxiliary.defaultGloss || '');
        setDefaultGlossVentas(editingAuxiliary.defaultGlossVentas || '');
        setDefaultCostCenter(editingAuxiliary.defaultCostCenter || '');
        setDefaultExpenseItem(editingAuxiliary.defaultExpenseItem || '');
        setDefaultProject(editingAuxiliary.defaultProject || '');
        setReglas(editingAuxiliary.reglasContables || []);
        setDefaultProduct(editingAuxiliary.defaultProduct || '');
        setDefaultCustomAnalyses(editingAuxiliary.defaultCustomAnalyses || {});
      } else {
        setRut(nuevoDesde?.rut || '');
        setName(nuevoDesde?.name || '');
        setRole(((nuevoDesde?.role as any) || 'Deudor'));
        setEmail('');
        setPhone('');
        setRegion('');
        setBanco('');
        setTipoCuenta('');
        setNumeroCuenta('');
        setDefaultDebtorAccountId('');
        setDefaultCreditorAccountId('');
        setDefaultPersonalAccountId('');
        setDefaultOtherDebtorAccountId('');
        setDefaultOtherCreditorAccountId('');
        setDefaultIncomeAccountId('');
        setDefaultExpenseAccountId('');
        setDefaultGloss('');
        setDefaultGlossVentas('');
        setDefaultCostCenter('');
        setDefaultExpenseItem('');
        setDefaultProject('');
        setReglas([]);
        setDefaultProduct('');
        setDefaultCustomAnalyses({});
      }
      setErrorMessage('');
    }
    setAvisoSugerencia('');
  }, [isOpen, editingAuxiliary]);

  // Analizar requerimientos de la cuenta de Ingreso / Costo seleccionada
  const buscarCta = (id: string) => (id ? accounts.find(a => a.id === id || a.code === id) || null : null);
  const selectedIncomeAcc = useMemo(() => buscarCta(defaultIncomeAccountId), [accounts, defaultIncomeAccountId]);
  const selectedExpenseAcc = useMemo(() => buscarCta(defaultExpenseAccountId), [accounts, defaultExpenseAccountId]);
  // Para el análisis se muestra primero la cuenta de gasto (es la que suele exigir centro de costo e ítem)
  const selectedIncomeExpenseAcc = selectedExpenseAcc || selectedIncomeAcc;

  // Evaluamos si alguna de las cuentas asignadas exige análisis
  const requiresCC = Boolean(selectedExpenseAcc?.requiereCentroCosto || selectedIncomeAcc?.requiereCentroCosto);
  const requiresItem = Boolean(selectedExpenseAcc?.requiereItemGasto || selectedIncomeAcc?.requiereItemGasto);
  const requiresProj = Boolean(selectedExpenseAcc?.requiereProyecto || selectedIncomeAcc?.requiereProyecto);
  const requiresProd = Boolean(selectedExpenseAcc?.requiereProducto || selectedIncomeAcc?.requiereProducto);

  const hasRequiredAnalysis = requiresCC || requiresItem || requiresProj || requiresProd;

  // Ordenar Centros de Costo e Ítems de Gasto alfabéticamente por código
  const sortedCostCenters = useMemo(() => {
    return [...costCenters].sort((a, b) => (a.code || '').localeCompare(b.code || '', undefined, { numeric: true }));
  }, [costCenters]);

  const sortedExpenseItems = useMemo(() => {
    return [...expenseItems].sort((a, b) => (a.code || '').localeCompare(b.code || '', undefined, { numeric: true }));
  }, [expenseItems]);

  // RUT Formatter
  const handleRutChange = (val: string) => {
    setRut(formatRut(val));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;

    if (!rut.trim() || !name.trim()) {
      setErrorMessage('Por favor ingrese RUT y Razón Social / Nombre.');
      return;
    }

    try {
      setSaving(true);
      setErrorMessage('');
      await onSave({
        rut: formatRut(rut),
        name: name.trim().toUpperCase(),
        role,
        email: email.trim().toLowerCase(),
        phone: phone.trim().toUpperCase(),
        region: region ? Number(region) : null as any,
        banco: banco.trim().toUpperCase(),
        tipoCuenta: tipoCuenta || undefined,
        numeroCuenta: numeroCuenta.trim().toUpperCase(),
        defaultDebtorAccountId: defaultDebtorAccountId || undefined,
        defaultCreditorAccountId: defaultCreditorAccountId || undefined,
        defaultPersonalAccountId: defaultPersonalAccountId || undefined,
        defaultOtherDebtorAccountId: defaultOtherDebtorAccountId || undefined,
        defaultOtherCreditorAccountId: defaultOtherCreditorAccountId || undefined,
        defaultIncomeAccountId: defaultIncomeAccountId || undefined,
        defaultExpenseAccountId: defaultExpenseAccountId || undefined,
        defaultExpenseOrIncomeAccountId: '', // el campo antiguo único queda vacío: ahora se usan los dos de arriba
        defaultGloss: defaultGloss.trim() || undefined,
        defaultGlossVentas: role === 'Ambos' ? (defaultGlossVentas.trim() || '') : (editingAuxiliary?.defaultGlossVentas ? '' : undefined),
        defaultCostCenter: defaultCostCenter ? defaultCostCenter.toUpperCase() : undefined,
        defaultExpenseItem: defaultExpenseItem ? defaultExpenseItem.toUpperCase() : undefined,
        defaultProject: defaultProject ? defaultProject.toUpperCase() : undefined,
        defaultProduct: defaultProduct ? defaultProduct.toUpperCase() : undefined,
        defaultCustomAnalyses,
        reglasContables: reglas
      });
      onClose();
    } catch (err: any) {
      console.error('Error guardando auxiliar:', err);
      setErrorMessage(err.message || 'Error al guardar el auxiliar');
    } finally {
      setSaving(false);
    }
  };

  const { dragProps, modalStyle } = useDraggableModal({ isOpen });

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4 overflow-y-auto">
      <div
        style={modalStyle}
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl overflow-hidden my-8"
      >
        
        {/* CABECERA DEL MODAL */}
        <div
          {...dragProps}
          className="bg-slate-900 px-6 py-4 flex items-center justify-between border-b border-slate-800 cursor-grab active:cursor-grabbing select-none"
          title="Haz clic y arrastra para mover esta ventana"
        >
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-600/30 text-indigo-400 rounded-xl border border-indigo-500/30" title="Arrastrar ventana">
              <Move className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                {editingAuxiliary ? 'Modificar Ficha de Auxiliar' : 'Registrar Nuevo Auxiliar (Cliente / Proveedor)'}
              </h2>
              <p className="text-xs text-slate-400">
                Gestión de cuentas corrientes de auxiliares y parámetros por defecto
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* MENSAJE DE ERROR SI EXISTE */}
        {errorMessage && (
          <div className="mx-6 mt-4 p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-rose-800 text-xs">
            <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* FORMULARIO */}
        <form data-aux-modal-form="true" onSubmit={handleSubmit} className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">

          {/* SECCIÓN 1: DATOS IDENTIFICATORIOS */}
          <div className="space-y-4">
            <h3 className="text-xs font-bold text-indigo-700 bg-indigo-50 px-3 py-1.5 rounded-lg border border-indigo-100 flex items-center gap-2">
              <User className="w-4 h-4 text-indigo-600" />
              1. Identificación del Auxiliar
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  RUT * <span className="text-slate-400 font-normal">(Ej: 76.123.456-7)</span>
                </label>
                <input
                  type="text"
                  value={rut}
                  onChange={(e) => handleRutChange(e.target.value)}
                  onBlur={(e) => setRut(formatRut(e.target.value))}
                  placeholder="Ej. 76.123.456-7"
                  required
                  disabled={isReadOnly}
                  className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none bg-slate-50 focus:bg-white"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Razón Social / Nombre Completo *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value.toUpperCase())}
                  placeholder="Ej. COMERCIALIZADORA E INVERSIONES SPA"
                  required
                  disabled={isReadOnly}
                  className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none uppercase"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Clasificación / Rol Principal *
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as any)}
                  disabled={isReadOnly}
                  className="w-full px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none text-slate-900"
                >
                  <option value="Deudor"> Deudor (Clientes del giro)</option>
                  <option value="Acreedor"> Acreedor (Proveedores del giro)</option>
                  <option value="Personal"> Personal (Trabajadores / Anticipos / Préstamos)</option>
                  <option value="Deudores Varios"> Deudores Varios (No relacionados con el giro)</option>
                  <option value="Acreedores Varios"> Acreedores Varios (Bancos / Socios / Previsión)</option>
                  <option value="Honorarios"> Prestador de Honorarios (Boletas de honorarios)</option>
                  <option value="Ambos"> Ambos / Mixto (Cliente y Proveedor simultáneo)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  Email Contacto
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="contacto@empresa.cl"
                  disabled={isReadOnly}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  Teléfono
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+56912345678"
                  disabled={isReadOnly}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1" title="Se usa en los informes de ventas por región">Región</label>
                <select
                  value={region}
                  onChange={(e) => setRegion(e.target.value ? Number(e.target.value) : '')}
                  disabled={isReadOnly}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                >
                  <option value="">Sin región</option>
                  {REGIONES_LRE.map(r => <option key={r.codigo} value={r.codigo}>{r.nombre}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* SECCIÓN 2: CUENTAS CONTABLES Y TESORERÍA */}
          <div className="space-y-4 pt-2 border-t border-slate-200">
            <h3 className="text-xs font-bold text-slate-800 bg-slate-100 px-3 py-1.5 rounded-lg border border-slate-200 flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-slate-600" />
              2. Cuentas Contables Asignadas & Datos Bancarios
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Cuenta Deudor / Clientes
                </label>
                <select
                  value={defaultDebtorAccountId}
                  onChange={(e) => setDefaultDebtorAccountId(e.target.value)}
                  disabled={isReadOnly}
                  className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                >
                  <option value="">(Sin asignar / RCV por defecto)</option>
                  {accounts.map(a => (
                    <option key={a.id} value={a.id}>
                      [{a.code}] {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Cuenta Acreedor / Proveedores
                </label>
                <select
                  value={defaultCreditorAccountId}
                  onChange={(e) => setDefaultCreditorAccountId(e.target.value)}
                  disabled={isReadOnly}
                  className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                >
                  <option value="">(Sin asignar / RCV por defecto)</option>
                  {accounts.map(a => (
                    <option key={a.id} value={a.id}>
                      [{a.code}] {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Cuenta Personal (Anticipo / Préstamo)
                </label>
                <select
                  value={defaultPersonalAccountId}
                  onChange={(e) => setDefaultPersonalAccountId(e.target.value)}
                  disabled={isReadOnly}
                  className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                >
                  <option value="">(Ej. 1104009 Anticipos / 1104003 Préstamos)</option>
                  {accounts.map(a => (
                    <option key={a.id} value={a.id}>
                      [{a.code}] {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Cuenta Deudores Varios (No Giro)
                </label>
                <select
                  value={defaultOtherDebtorAccountId}
                  onChange={(e) => setDefaultOtherDebtorAccountId(e.target.value)}
                  disabled={isReadOnly}
                  className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                >
                  <option value="">(Opcional - Deudores no del giro)</option>
                  {accounts.map(a => (
                    <option key={a.id} value={a.id}>
                      [{a.code}] {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Cuenta Acreedores Varios (Socios / Bancos)
                </label>
                <select
                  value={defaultOtherCreditorAccountId}
                  onChange={(e) => setDefaultOtherCreditorAccountId(e.target.value)}
                  disabled={isReadOnly}
                  className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                >
                  <option value="">(Opcional - Socios / Previsión / Bancos)</option>
                  {accounts.map(a => (
                    <option key={a.id} value={a.id}>
                      [{a.code}] {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-indigo-950 mb-1" title="Se usa cuando le vendes a este auxiliar (RCV ventas)">
                  Cuenta Ingreso (ventas)
                </label>
                <select
                  value={defaultIncomeAccountId}
                  onChange={(e) => setDefaultIncomeAccountId(e.target.value)}
                  disabled={isReadOnly}
                  className="w-full px-2.5 py-2 text-xs font-medium bg-indigo-50/50 border border-indigo-200 rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                >
                  <option value="">(Usar la de Parámetros RCV)</option>
                  {accounts.map(a => (
                    <option key={a.id} value={a.id}>
                      [{a.code}] {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-indigo-950 mb-1" title="Se usa cuando le compras a este auxiliar o te emite boletas de honorarios">
                  Cuenta Gasto (compras y honorarios)
                </label>
                <select
                  value={defaultExpenseAccountId}
                  onChange={(e) => setDefaultExpenseAccountId(e.target.value)}
                  disabled={isReadOnly}
                  className="w-full px-2.5 py-2 text-xs font-medium bg-indigo-50/50 border border-indigo-200 rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                >
                  <option value="">(Usar la de Parámetros RCV)</option>
                  {accounts.map(a => (
                    <option key={a.id} value={a.id}>
                      [{a.code}] {a.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* GLOSA SUGERIDA / PREDETERMINADA */}
            <div className="p-3.5 bg-indigo-50/70 rounded-xl border border-indigo-100 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Glosa Sugerida / Descripción por Defecto para Asientos</span>
                </label>
                <button type="button" disabled={isReadOnly || sugiriendo}
                  onClick={() => sugerirGlosa(role === 'Honorarios' ? 'Honorarios' : role === 'Deudor' || role === 'Deudores Varios' ? 'Venta' : 'Compra')}
                  title="Propone el concepto de la glosa con IA (o con el detalle de sus facturas). Tú lo aceptas o lo corriges."
                  className="text-[10px] text-indigo-700 font-bold bg-white hover:bg-indigo-100 px-2 py-0.5 rounded-full border border-indigo-300 flex items-center gap-1 disabled:opacity-50">
                  <Sparkles className="w-3 h-3 text-indigo-500" />
                  {sugiriendo ? 'Pensando…' : 'Sugerir glosa'}
                </button>
              </div>
              
              {role === 'Ambos' && <p className="text-[11px] font-bold text-indigo-950">Glosa compras (lo que le compras)</p>}
              <div className="relative">
                <input
                  type="text"
                  value={defaultGloss}
                  onChange={(e) => setDefaultGloss(e.target.value)}
                  placeholder="Ej. Servicios de Mantención Mensual, Compra de Insumos Computacionales, Arriendo de Oficina..."
                  disabled={isReadOnly}
                  className="w-full px-3 py-2 text-xs bg-white border border-indigo-200 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none text-slate-800 placeholder-slate-400 font-medium"
                />
                {defaultGloss && (
                  <button
                    type="button"
                    onClick={() => setDefaultGloss('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
                    title="Borrar glosa"
                  >
                    ✕
                  </button>
                )}
              </div>

              {avisoSugerencia && <p className="text-[10.5px] font-semibold text-indigo-800 bg-indigo-100/60 rounded px-2 py-1">{avisoSugerencia}</p>}
              <p className="text-[10.5px] text-slate-500">
                Así quedará la glosa de sus comprobantes del RCV: <span className="font-semibold text-slate-700">{role === 'Honorarios'
                  ? glosaComprobante({ concepto: defaultGloss, tipoDoc: 'BHE', folio: '12345', nombre: name || 'RAZÓN SOCIAL', tipoRegistro: 'Honorarios' })
                  : glosaComprobante({ concepto: conceptoAuxiliar({ role, defaultGloss, defaultGlossVentas }, role === 'Deudor' || role === 'Deudores Varios' ? 'Venta' : 'Compra'), tipoDoc: '33', folio: '12345', nombre: name || 'RAZÓN SOCIAL', tipoRegistro: role === 'Deudor' || role === 'Deudores Varios' ? 'Venta' : 'Compra' })}</span>. Escribe aquí solo el concepto (ej.: ARTS DE ASEO).
              </p>
              {role === 'Ambos' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-bold text-indigo-950">Glosa ventas (lo que le vendes)</p>
                    <button type="button" disabled={isReadOnly || sugiriendo} onClick={() => sugerirGlosa('Venta')} className="text-[10px] text-indigo-700 font-bold bg-white hover:bg-indigo-100 px-2 py-0.5 rounded-full border border-indigo-300 flex items-center gap-1 disabled:opacity-50">
                      <Sparkles className="w-3 h-3 text-indigo-500" /> Sugerir
                    </button>
                  </div>
                  <input type="text" value={defaultGlossVentas} onChange={(e) => setDefaultGlossVentas(e.target.value)} disabled={isReadOnly}
                    placeholder="Ej. SERVICIO CALL CENTER"
                    className="w-full px-3 py-2 text-xs bg-white border border-indigo-200 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none text-slate-800 placeholder-slate-400 font-medium" />
                  <p className="text-[10.5px] text-slate-500">
                    En sus ventas: <span className="font-semibold text-slate-700">{glosaComprobante({ concepto: conceptoAuxiliar({ role, defaultGloss, defaultGlossVentas }, 'Venta'), tipoDoc: '33', folio: '12345', nombre: name || 'RAZÓN SOCIAL', tipoRegistro: 'Venta' })}</span>
                  </p>
                </div>
              )}
              {/* Sugerencias Rápidas */}
              {!isReadOnly && (
                <div className="space-y-1.5 pt-1">
                  <span className="text-[10px] font-bold text-slate-500 block">
                    Sugerencias rápidas (haz clic para insertar):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      'Servicios de Mantención y Soporte',
                      'Honorarios Asesoría Profesional',
                      'Compra de Insumos y Mercaderías',
                      'Arriendo de Oficinas e Instalaciones',
                      'Servicios Básicos y Telecomunicaciones',
                      'Fletes y Servicios de Transporte',
                      'Venta de Mercaderías y Productos',
                      'Servicios de Publicidad y Marketing'
                    ].map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => setDefaultGloss(sug)}
                        className={`text-[10.5px] px-2 py-1 rounded-md border transition-all text-left ${
                          defaultGloss === sug
                            ? 'bg-indigo-600 text-white border-indigo-600 font-bold shadow-xs'
                            : 'bg-white hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border-slate-200 hover:border-indigo-300'
                        }`}
                      >
                        + {sug}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-[10.5px] text-slate-500 leading-relaxed">
                 Al ingresar comprobantes contables manuales, procesar facturas del RCV o realizar conciliaciones bancarias asociadas a este RUT, el sistema precompletará esta glosa automáticamente ahorrándote digitación.
              </p>
            </div>

            {/* DATOS BANCARIOS */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Banco</label>
                <input
                  type="text"
                  value={banco}
                  onChange={(e) => setBanco(e.target.value)}
                  placeholder="Ej. Banco de Chile"
                  disabled={isReadOnly}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:ring-1 focus:ring-indigo-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tipo Cuenta</label>
                <select
                  value={tipoCuenta}
                  onChange={(e) => setTipoCuenta(e.target.value as any)}
                  disabled={isReadOnly}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:ring-1 focus:ring-indigo-500 outline-none"
                >
                  <option value="">Seleccione...</option>
                  <option value="Corriente">Cuenta Corriente</option>
                  <option value="Vista">Cuenta Vista</option>
                  <option value="Ahorro">Cuenta Ahorro</option>
                  <option value="RUT">Cuenta RUT</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">N° Cuenta</label>
                <input
                  type="text"
                  value={numeroCuenta}
                  onChange={(e) => setNumeroCuenta(e.target.value)}
                  placeholder="12345678"
                  disabled={isReadOnly}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:ring-1 focus:ring-indigo-500 outline-none font-mono"
                />
              </div>
            </div>
          </div>

          {/* SECCIÓN 3: CAMPOS DE ANÁLISIS AUTOMÁTICO (DINÁMICO SEGÚN PLAN DE CUENTAS) */}
          <div className="space-y-4 pt-2 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-amber-900 bg-amber-50 px-3 py-1.5 rounded-lg border border-amber-200 flex items-center gap-2">
                <Layers className="w-4 h-4 text-amber-600" />
                3. Campos de Análisis por Defecto
              </h3>
              {hasRequiredAnalysis && (
                <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2.5 py-1 rounded-full border border-amber-300 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 text-amber-600" />
                  La cuenta exige Análisis
                </span>
              )}
            </div>

            {/* CARTEL INFORMATIVO SI LA CUENTA REQUIERE ANÁLISIS */}
            {selectedIncomeExpenseAcc ? (
              hasRequiredAnalysis ? (
                <div className="p-3 bg-amber-50/90 border border-amber-300 rounded-xl text-xs text-amber-900 space-y-1">
                  <div className="font-bold flex items-center gap-1.5 text-amber-950">
                    <Info className="w-4 h-4 text-amber-600 flex-shrink-0" />
                    <span>Configuración de Análisis para [{selectedIncomeExpenseAcc.code}] {selectedIncomeExpenseAcc.name}:</span>
                  </div>
                  <p className="text-[11px] text-amber-800 leading-relaxed">
                    Esta cuenta tiene atributos de análisis habilitados en el Plan de Cuentas. Si los configura aquí, se prellenarán automáticamente al contabilizar el RCV. 
                    <strong className="ml-1 text-amber-950">Si se dejan en blanco, el comprobante generado quedará en estado "PENDIENTE"</strong> para que complete los datos requeridos.
                  </p>
                </div>
              ) : (
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  <span>La cuenta contable seleccionada <strong>[{selectedIncomeExpenseAcc.code}]</strong> no exige campos de análisis obligatorios en el Plan de Cuentas. Puede definir valores opcionales a continuación.</span>
                </div>
              )
            ) : (
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-500">
                Seleccione una Cuenta Contable de Ingreso o Gasto arriba para verificar sus requerimientos de análisis.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* CENTRO DE COSTO */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                  <span>Centro de Costo</span>
                  {requiresCC && (
                    <span className="text-[10px] text-amber-700 font-bold bg-amber-100 px-1.5 py-0.2 rounded border border-amber-300">
                      * Requerido
                    </span>
                  )}
                </label>
                <select
                  value={defaultCostCenter}
                  onChange={(e) => setDefaultCostCenter(e.target.value)}
                  disabled={isReadOnly}
                  className={`w-full px-3 py-2 text-xs bg-slate-50 border rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none ${
                    requiresCC && !defaultCostCenter ? 'border-amber-400 bg-amber-50/30 font-semibold' : 'border-slate-300'
                  }`}
                >
                  <option value="">-- Seleccionar Centro de Costo --</option>
                  {sortedCostCenters.map(cc => (
                    <option key={cc.id} value={cc.code || cc.name}>
                      [{cc.code}] {cc.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* ÍTEM DE GASTO */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                  <span>Ítem de Gasto</span>
                  {requiresItem && (
                    <span className="text-[10px] text-amber-700 font-bold bg-amber-100 px-1.5 py-0.2 rounded border border-amber-300">
                      * Requerido
                    </span>
                  )}
                </label>
                <select
                  value={defaultExpenseItem}
                  onChange={(e) => setDefaultExpenseItem(e.target.value)}
                  disabled={isReadOnly}
                  className={`w-full px-3 py-2 text-xs bg-slate-50 border rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none ${
                    requiresItem && !defaultExpenseItem ? 'border-amber-400 bg-amber-50/30 font-semibold' : 'border-slate-300'
                  }`}
                >
                  <option value="">-- Seleccionar Ítem de Gasto --</option>
                  {sortedExpenseItems.map(item => (
                    <option key={item.id} value={item.code || item.name}>
                      [{item.code}] {item.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* PROYECTO */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                  <span>Proyecto</span>
                  {requiresProj && (
                    <span className="text-[10px] text-amber-700 font-bold bg-amber-100 px-1.5 py-0.2 rounded border border-amber-300">
                      * Requerido
                    </span>
                  )}
                </label>
                <select
                  value={defaultProject}
                  onChange={(e) => setDefaultProject(e.target.value)}
                  disabled={isReadOnly}
                  className={`w-full px-3 py-2 text-xs bg-slate-50 border rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none ${
                    requiresProj && !defaultProject ? 'border-amber-400 bg-amber-50/30 font-semibold' : 'border-slate-300'
                  }`}
                >
                  <option value="">-- Seleccionar Proyecto --</option>
                  {projects.map(p => (
                    <option key={p.id} value={p.code || p.name}>
                      [{p.code}] {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* PRODUCTO */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                  <span>Producto / Servicio</span>
                  {requiresProd && (
                    <span className="text-[10px] text-amber-700 font-bold bg-amber-100 px-1.5 py-0.2 rounded border border-amber-300">
                      * Requerido
                    </span>
                  )}
                </label>
                <select
                  value={defaultProduct}
                  onChange={(e) => setDefaultProduct(e.target.value)}
                  disabled={isReadOnly}
                  className={`w-full px-3 py-2 text-xs bg-slate-50 border rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none ${
                    requiresProd && !defaultProduct ? 'border-amber-400 bg-amber-50/30 font-semibold' : 'border-slate-300'
                  }`}
                >
                  <option value="">-- Seleccionar Producto --</option>
                  {products.map(pr => (
                    <option key={pr.id} value={pr.code || pr.name}>
                      [{pr.code}] {pr.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* TABLAS ADICIONALES DE ANÁLISIS PERSONALIZADAS */}
            {customAccountColumns.length > 0 && (
              <div className="pt-2 space-y-3">
                <h4 className="text-[11px] font-bold text-slate-600">
                  Columnas de Análisis Personalizadas
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {customAccountColumns.map(colName => (
                    <div key={colName}>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">{colName}</label>
                      <input
                        type="text"
                        value={defaultCustomAnalyses[colName] || ''}
                        onChange={(e) => setDefaultCustomAnalyses(prev => ({ ...prev, [colName]: e.target.value }))}
                        placeholder={`Valor por defecto para ${colName}`}
                        disabled={isReadOnly}
                        className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* CONTABILIZACIÓN APRENDIDA DESDE EL XML */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-teal-900 bg-teal-50 px-3 py-1.5 rounded-lg border border-teal-200">
              Contabilización según lo que cobra (lectura del XML)
            </h3>
            <p className="text-[11px] text-slate-600">
              Cuando una factura de este proveedor trae su XML, el sistema lee el detalle y, si calza con estas palabras, propone la cuenta, el centro de costo y la glosa.
              Aprende solo: si corriges el comprobante de una de sus facturas, la cuenta que dejas queda guardada aquí. No aplica a facturas que van contra Facturas por Recibir (flujo de compras).
            </p>
            {reglas.length === 0 ? (
              <p className="text-[11px] text-slate-500 italic">Aún no hay reglas: se usan la cuenta y el centro de costo por defecto de arriba.</p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-[11px]">
                  <thead className="bg-slate-50 text-slate-600 font-bold">
                    <tr><th className="p-2 text-left">Si el detalle dice</th><th className="p-2 text-left">Cuenta</th><th className="p-2 text-left">C. costo / ítem</th><th className="p-2 text-left">Glosa</th><th className="p-2 text-right">Usos</th><th className="p-2"></th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reglas.map(r => {
                      const acc = accounts.find(a => a.id === r.accountId);
                      return (
                        <tr key={r.id}>
                          <td className="p-2">{r.palabras.join(', ')}<span className="ml-1 text-[10px] text-slate-400">{r.origen === 'APRENDIDA' ? '(aprendida)' : '(manual)'}</span></td>
                          <td className="p-2">{acc ? `[${acc.code}] ${acc.name}` : <span className="text-rose-700">Cuenta no existe</span>}</td>
                          <td className="p-2">{[r.costCenter, r.expenseItem, r.project].filter(Boolean).join(' · ') || '—'}</td>
                          <td className="p-2">{r.glosa || <span className="text-slate-400">del XML</span>}</td>
                          <td className="p-2 text-right">{r.usos}</td>
                          <td className="p-2 text-right">
                            {!isReadOnly && <button type="button" onClick={() => setReglas(rs => rs.filter(x => x.id !== r.id))} className="text-rose-700 font-bold hover:underline">Quitar</button>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {!isReadOnly && (
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
                <label className="text-[11px] font-semibold text-slate-700 sm:col-span-2">Si el detalle dice (palabras)
                  <input type="text" value={nuevaRegla.palabras} onChange={e => setNuevaRegla(n => ({ ...n, palabras: e.target.value }))} placeholder="ej: arriendo oficina"
                    className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg" />
                </label>
                <label className="text-[11px] font-semibold text-slate-700">Cuenta
                  <select value={nuevaRegla.accountId} onChange={e => setNuevaRegla(n => ({ ...n, accountId: e.target.value }))} className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg">
                    <option value="">Elegir</option>
                    {accounts.filter(a => a.isImputable !== false).map(a => <option key={a.id} value={a.id}>[{a.code}] {a.name}</option>)}
                  </select>
                </label>
                <label className="text-[11px] font-semibold text-slate-700">Centro de costo
                  <input type="text" value={nuevaRegla.costCenter} onChange={e => setNuevaRegla(n => ({ ...n, costCenter: e.target.value }))} placeholder="opcional"
                    className="w-full px-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg" />
                </label>
                <button type="button"
                  disabled={!nuevaRegla.accountId || palabrasClave(nuevaRegla.palabras).length === 0}
                  onClick={() => {
                    setReglas(rs => [...rs, {
                      id: `r_${Date.now().toString(36)}`, palabras: palabrasClave(nuevaRegla.palabras), accountId: nuevaRegla.accountId,
                      ...(nuevaRegla.costCenter.trim() ? { costCenter: nuevaRegla.costCenter.trim().toUpperCase() } : {}),
                      ...(nuevaRegla.glosa.trim() ? { glosa: nuevaRegla.glosa.trim() } : {}),
                      origen: 'MANUAL', usos: 0, ultimoUso: '',
                    }]);
                    setNuevaRegla({ palabras: '', accountId: '', costCenter: '', glosa: '' });
                  }}
                  className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold disabled:opacity-50">Agregar regla</button>
              </div>
            )}
          </div>

          {/* BOTONES DE ACCIÓN */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-xs font-bold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || isReadOnly}
              className="px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer"
            >
              {saving ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  <span>Guardando...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{editingAuxiliary ? 'Guardar Cambios' : 'Registrar Auxiliar'}</span>
                  <kbd className="ml-1 px-1.5 py-0.5 bg-indigo-800 text-indigo-100 rounded text-[10px] font-mono border border-indigo-400/40 shadow-xs font-bold">F2</kbd>
                </>
              )}
            </button>
          </div>

        </form>
      </div>
    </div>
  );
}
