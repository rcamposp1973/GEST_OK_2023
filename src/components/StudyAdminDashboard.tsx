import { separarCredenciales, guardarSecretosSii } from '../utils/credencialesSii';
import { licenciaVigente, quedaCupo, type LicenciaGestRta } from '../utils/gestRta/licencia';
import { formatearRut } from '../utils/rutFormato';
import React, { useState, useEffect } from 'react';
import { abrirConfigInactividad } from './InactividadGuard';
import { provisionAuthUser } from '../utils/adminApi';
import { db } from '../lib/firebase';
import { collection, getDocs, getDoc, addDoc, updateDoc, deleteDoc, doc, setDoc } from 'firebase/firestore';
import { getDocsSeguro } from '../lib/lecturaSegura';
import { puedeAsignarAgente } from '../utils/agenteAcceso';
import { User, Company, UserRole, Assignment, Study, ChartOfAccount, Voucher, RCVDocument, BankReconciliation, FiscalPeriodYear, DTEConfig } from '../types';
import CompanyAccountingDashboard from './CompanyAccountingDashboard';
import ClientExecutiveManagementView from './ClientExecutiveManagementView';
import { ShieldAlert, Users, Building2, UserCheck, Shield, Key, LogOut, Trash2, RefreshCw, AlertTriangle, CheckCircle2, Lock, Eye, EyeOff, FileText, Upload, Sparkles, Server, Check, ArrowRight, Activity, X, Timer } from 'lucide-react';
import ChangePasswordModal from './ChangePasswordModal';
import ClientesGrid from './ClientesGrid';
import TableroCartera from './agentes/TableroCartera';
import { isTestStudy, executeTestStudyDataPurge, TestStudyPurgeStats } from '../utils/testStudyPurgeUtils';
import DemoFerreteriaManagerModal from './DemoFerreteriaManagerModal';
import { DEMO_COMPANY_NAME, DEMO_COMPANY_RUT, isDemoFerreteriaCompany } from '../utils/demoFerreteriaGenerator';
import { formatRut } from '../utils/rutMatcher';
import { useSystemFormat } from '../context/SystemFormatContext';
import { getSystemFormat } from '../constants/systemFormats';

export interface StudyAdminDashboardProps {
  studyId: string;
  currentUserRole?: UserRole | null;
  currentUserId?: string | null;
  currentUserEmail?: string | null;
  isSupportMode?: boolean;
  onExitSupportMode?: () => void;
  onCompanyChange?: (company: Company | null) => void;
  onLogout?: () => void;
}

export default function StudyAdminDashboard({
  studyId,
  currentUserRole = UserRole.STUDY_ADMIN,
  currentUserId,
  currentUserEmail,
  isSupportMode = false,
  onExitSupportMode,
  onCompanyChange,
  onLogout
}: StudyAdminDashboardProps) {
  const { setAssignedFormat, formatInfo, isAgentic } = useSystemFormat();
  const isSuperUser = currentUserRole === UserRole.SUPER_USER;
  const isStudyAdmin = currentUserRole === UserRole.STUDY_ADMIN;
  const isAccountant = currentUserRole === UserRole.ACCOUNTANT;
  const isAnalyst = currentUserRole === UserRole.ANALYST;
  const isObserver = currentUserRole === UserRole.OBSERVER;
  const isRestrictedWorker = isAccountant || isAnalyst || isObserver;

  // Observer mode loaded data
  const [observerAccounts, setObserverAccounts] = useState<ChartOfAccount[]>([]);
  const [observerVouchers, setObserverVouchers] = useState<Voucher[]>([]);
  const [observerRcvDocs, setObserverRcvDocs] = useState<RCVDocument[]>([]);
  const [observerBankRecs, setObserverBankRecs] = useState<BankReconciliation[]>([]);
  const [observerFiscalYears, setObserverFiscalYears] = useState<FiscalPeriodYear[]>([]);
  const [loadingObserverData, setLoadingObserverData] = useState<boolean>(false);

  const [showChangePassModal, setShowChangePassModal] = useState(false);

  const [activeTab, setActiveTab] = useState<'users' | 'companies' | 'assignments' | 'demoPurge'>('companies');
  const [users, setUsers] = useState<User[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [studyData, setStudyData] = useState<Study | null>(null);

  const isCurrentStudyTest = isTestStudy(studyId, studyData?.name);
  const comprasContratado = studyData?.modules?.compras === true;
  const ventasContratado = studyData?.modules?.ventas === true;
  const agenteContratado = studyData?.modules?.agente === true;
  const gestRtaLic = ((studyData as any)?.gestRtaLicencia as LicenciaGestRta | undefined) || undefined;
  const gestRtaContratado = studyData?.modules?.gestRta === true && licenciaVigente(gestRtaLic);
  const gestRtaTodoEstudio = gestRtaContratado && gestRtaLic?.modalidad === 'ESTUDIO';
  const puedeAsignarAgenteAhora = puedeAsignarAgente(currentUserRole as string, agenteContratado);

  // Test Study Purge states
  const [isTestPurging, setIsTestPurging] = useState(false);
  const [testPurgeTargetCompanyId, setTestPurgeTargetCompanyId] = useState<string>('ALL');
  const [testPurgeConfirmation, setTestPurgeConfirmation] = useState('');
  const [testPurgeSuccessMessage, setTestPurgeSuccessMessage] = useState<string | null>(null);
  const [testPurgeErrorMessage, setTestPurgeErrorMessage] = useState<string | null>(null);
  const [lastTestPurgeStats, setLastTestPurgeStats] = useState<TestStudyPurgeStats | null>(null);
  const [showDemoFerreteriaModal, setShowDemoFerreteriaModal] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);

  const handleExecuteTestPurge = async () => {
    if (!isCurrentStudyTest) {
      alert("Acción bloqueada: Esta herramienta es exclusiva para demostraciones en 'ESTUDIO DE PRUEBA'.");
      return;
    }
    if (testPurgeConfirmation.trim().toUpperCase() !== 'PURGAR_DEMO') {
      alert('Debes escribir "PURGAR_DEMO" para confirmar el reinicio de datos de demostración.');
      return;
    }

    setIsTestPurging(true);
    setTestPurgeErrorMessage(null);
    setTestPurgeSuccessMessage(null);

    try {
      const stats = await executeTestStudyDataPurge(
        studyId,
        studyData?.name || 'ESTUDIO DE PRUEBA',
        testPurgeTargetCompanyId === 'ALL' ? undefined : testPurgeTargetCompanyId,
        currentUserEmail || undefined,
        currentUserId || undefined
      );
      setLastTestPurgeStats(stats);
      setTestPurgeSuccessMessage(
        `Purga de datos de demostración completada con éxito. Se eliminaron ${stats.totalDeleted} registros en ${stats.purgedCompaniesCount} empresa(s). Las empresas y usuarios se mantienen intactos.`
      );
      setTestPurgeConfirmation('');
      await fetchData();
    } catch (err: any) {
      console.error("Error executing test purge:", err);
      setTestPurgeErrorMessage("Error al ejecutar purga: " + err.message);
    } finally {
      setIsTestPurging(false);
    }
  };

  // In-flight saving guards (Anti-Double Click Protection)
  const [isSavingUser, setIsSavingUser] = useState(false);
  const [isSavingCompany, setIsSavingCompany] = useState(false);
  const [isSavingAssignment, setIsSavingAssignment] = useState(false);

  // Editing states
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [modalSolo, setModalSolo] = useState(false); // true: ventana solo para configurar UNA empresa
  const closeAdmin = () => { setShowAdminModal(false); setEditingCompany(null); setModalSolo(false); };
  useEffect(() => {
    // En la ventana de una sola empresa, al guardar o cancelar la edición se cierra sola
    if (showAdminModal && modalSolo && !editingCompany) { setShowAdminModal(false); setModalSolo(false); }
  }, [showAdminModal, modalSolo, editingCompany]);
  const [editingAssignment, setEditingAssignment] = useState<Assignment | null>(null);

  // Selected company for accounting dashboard with localStorage persistence
  const [loading, setLoading] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [selectedCompanyForAccounting, setSelectedCompanyForAccounting] = useState<Company | null>(null);

  // Company form section tabs & controlled state to preserve inputs across tabs
  const [companySection, setCompanySection] = useState<'society' | 'legal' | 'sii' | 'assigned'>('society');
  const [showRepPass, setShowRepPass] = useState(false);
  const [showCompPass, setShowCompPass] = useState(false);
  const [showCertPass, setShowCertPass] = useState(false);

  const emptyCompanyFormData = {
    name: '',
    fantasyName: '',
    rut: '',
    giro: '',
    address: '',
    comuna: '',
    email: '',
    phone: '',
    legalRepName: '',
    legalRepRut: '',
    legalRepEmail: '',
    contactName: '',
    contactPhone: '',
    estado: 'Activo' as 'Activo' | 'Inactivo',
    assignedAccountantIds: [] as string[],
    // Credenciales SII y Certificado Digital
    rutRepresentanteSii: '',
    claveRepLegalSii: '',
    claveEmpresaSii: '',
    claveCertificadoDigital: '',
    siiApiProvider: 'DIRECT_SII' as 'DIRECT_SII' | 'SIMPLE_API' | 'OPEN_FACTURA' | 'LIBRE_DTE' | 'CUSTOM_API',
    siiApiKey: '',
    siiApiUrl: '',
    ambiente: 'Producción' as 'Producción' | 'Certificación' | 'SANDBOX',
    certificadoNombre: '',
    certificadoB64: '',
    hasCertificadoDigital: false,
    comprasHabilitado: false,
    ventasHabilitado: false,
    gestRtaHabilitado: false,
  };
  const [companyFormData, setCompanyFormData] = useState(emptyCompanyFormData);
  /** Si la empresa en edición ya tiene esa clave guardada (cifrada en el servidor o, en fichas antiguas, aún sin cifrar). Nunca devuelve la clave. */
  const claveGuardada = (cual: 'rep' | 'empresa' | 'cert'): boolean => {
    const d: any = editingCompany?.dteConfig || {};
    if (cual === 'rep') return !!(d.claveRepLegalSiiMasked || d.claveSiiMasked || d.claveRepLegalSii);
    if (cual === 'empresa') return !!(d.claveEmpresaSiiMasked || d.claveEmpresaSii);
    return !!(d.claveCertificadoMasked || d.claveCertificadoDigital);
  };

  const handleUploadCompanyPfx = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const res = ev.target?.result as string;
      if (res) {
        const base64 = res.includes(',') ? res.split(',')[1] : res;
        setCompanyFormData(prev => ({
          ...prev,
          certificadoNombre: file.name,
          certificadoB64: base64,
          hasCertificadoDigital: true,
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    if (editingCompany) {
      const dte = (editingCompany.dteConfig || {}) as Partial<DTEConfig>;
      setCompanyFormData({
        name: editingCompany.name || '',
        fantasyName: editingCompany.fantasyName || '',
        rut: editingCompany.rut || '',
        giro: editingCompany.giro || '',
        address: editingCompany.address || '',
        comuna: editingCompany.comuna || '',
        email: editingCompany.email || '',
        phone: editingCompany.phone || '',
        legalRepName: editingCompany.legalRepName || dte.nombreRepresentante || '',
        legalRepRut: editingCompany.legalRepRut || dte.rutRepresentante || '',
        legalRepEmail: editingCompany.legalRepEmail || '',
        contactName: editingCompany.contactName || '',
        contactPhone: editingCompany.contactPhone || '',
        estado: editingCompany.estado || 'Activo',
        assignedAccountantIds: editingCompany.assignedAccountantIds || [],
        // SII & DTE Credentials
        rutRepresentanteSii: dte.rutRepresentante || editingCompany.legalRepRut || '',
        // Las claves nunca vuelven al navegador: el formulario parte vacío y solo muestra si hay una guardada en el servidor.
        claveRepLegalSii: '',
        claveEmpresaSii: '',
        claveCertificadoDigital: '',
        siiApiProvider: (dte.siiApiProvider as any) || 'DIRECT_SII',
        siiApiKey: '',
        siiApiUrl: dte.siiApiUrl || '',
        ambiente: (dte.ambiente as any) || 'Producción',
        certificadoNombre: dte.certificadoNombre || '',
        certificadoB64: '',
        hasCertificadoDigital: !!(dte.hasCertificadoDigital || dte.certificadoB64),
        comprasHabilitado: !!editingCompany.comprasHabilitado,
        ventasHabilitado: !!editingCompany.ventasHabilitado,
        gestRtaHabilitado: !!(editingCompany as any).gestRtaHabilitado,
      });
    } else {
      setCompanyFormData(emptyCompanyFormData);
    }
  }, [editingCompany]);

  const studyRef = doc(db, 'studies', studyId);

  const fetchData = async () => {
    setLoading(true);
    setFetchError(null);
    try {
      // 1. Fetch study document
      const studySnap = await getDoc(studyRef);
      if (studySnap.exists()) {
        const sData = { id: studySnap.id, ...studySnap.data() } as Study;
        setStudyData(sData);
        if (sData.appFormat) {
          setAssignedFormat(sData.appFormat);
        }
      }

      const usersSnap = await getDocsSeguro(collection(studyRef, 'users'));
      const fetchedUsers = usersSnap.docs.map(d => ({ id: d.id, ...d.data() } as User));
      setUsers(fetchedUsers);

      const companiesSnap = await getDocsSeguro(collection(studyRef, 'companies'));
      const fetchedCompanies = companiesSnap.docs.map(d => ({ id: d.id, ...d.data() } as Company));
      setCompanies(fetchedCompanies);

      const assignmentsSnap = await getDocsSeguro(collection(studyRef, 'assignments'));
      const fetchedAssignments = assignmentsSnap.docs.map(d => ({ id: d.id, ...d.data() } as Assignment));
      setAssignments(fetchedAssignments);

      // Find current user object
      const currUserObj = fetchedUsers.find(u =>
        u.id === currentUserId ||
        (currentUserEmail && u.email?.toLowerCase() === currentUserEmail.toLowerCase())
      );
      const activeUserId = currUserObj?.id || currentUserId;
      const activeUserEmail = (currUserObj?.email || currentUserEmail || '').toLowerCase();

      // Restore active company from localStorage if saved
      const savedCompanyId = localStorage.getItem(`activeCompanyId_${studyId}`);
      if (savedCompanyId) {
        const found = fetchedCompanies.find(c => c.id === savedCompanyId);
        if (found) {
          const isAssigned = !isRestrictedWorker || (
            (found.assignedAccountantIds && activeUserId && found.assignedAccountantIds.includes(activeUserId)) ||
            (found.assignedAccountantEmails && activeUserEmail && found.assignedAccountantEmails.some(e => e.toLowerCase() === activeUserEmail)) ||
            fetchedAssignments.some(a => a.companyId === found.id && (a.userId === activeUserId || a.userId === currentUserId))
          );

          if (isRestrictedWorker && !isAssigned) {
            console.warn("Acceso no autorizado a empresa no asignada:", found.name);
            localStorage.removeItem(`activeCompanyId_${studyId}`);
            setSelectedCompanyForAccounting(null);
            onCompanyChange?.(null);
          } else if (!selectedCompanyForAccounting) {
            setSelectedCompanyForAccounting(found);
            onCompanyChange?.(found);
          }
        }
      }
    } catch (err: any) {
      console.error("Error fetching study data:", err);
      setFetchError(err.message || 'Error al cargar los datos del estudio');
    } finally {
      setLoading(false);
    }
  };


  useEffect(() => {
    fetchData();
  }, [studyId]);

  const handleSelectCompany = (comp: Company | null) => {
    if (comp && isRestrictedWorker) {
      const currUserObj = users.find(u =>
        u.id === currentUserId ||
        (currentUserEmail && u.email?.toLowerCase() === currentUserEmail.toLowerCase())
      );
      const activeUserId = currUserObj?.id || currentUserId;
      const activeUserEmail = (currUserObj?.email || currentUserEmail || '').toLowerCase();

      const isAssigned = (
        (comp.assignedAccountantIds && activeUserId && comp.assignedAccountantIds.includes(activeUserId)) ||
        (comp.assignedAccountantEmails && activeUserEmail && comp.assignedAccountantEmails.some(e => e.toLowerCase() === activeUserEmail)) ||
        assignments.some(a => a.companyId === comp.id && (a.userId === activeUserId || a.userId === currentUserId))
      );

      if (!isAssigned) {
        alert(`Acceso Denegado: No tienes asignada la empresa "${comp.name}". Solicita al Administrador de tu Estudio que te asigne en la ficha de la empresa.`);
        return;
      }
    }

    setSelectedCompanyForAccounting(comp);
    onCompanyChange?.(comp);
    if (comp) {
      localStorage.setItem(`activeCompanyId_${studyId}`, comp.id);
      if (isObserver) {
        // Load company data for observer dashboard
        (async () => {
          setLoadingObserverData(true);
          try {
            const compRef = doc(db, 'studies', studyId, 'companies', comp.id);
            const [accSnap, vouSnap, rcvSnap, recSnap, fisSnap] = await Promise.all([
              getDocs(collection(compRef, 'chartOfAccounts')),
              getDocs(collection(compRef, 'vouchers')),
              getDocs(collection(compRef, 'rcvDocuments')),
              getDocs(collection(compRef, 'bankReconciliations')),
              getDocs(collection(compRef, 'fiscalYears'))
            ]);
            setObserverAccounts(accSnap.docs.map(d => ({ id: d.id, ...d.data() } as ChartOfAccount)));
            setObserverVouchers(vouSnap.docs.map(d => ({ id: d.id, ...d.data() } as Voucher)));
            setObserverRcvDocs(rcvSnap.docs.map(d => ({ id: d.id, ...d.data() } as RCVDocument)));
            setObserverBankRecs(recSnap.docs.map(d => ({ id: d.id, ...d.data() } as BankReconciliation)));
            setObserverFiscalYears(fisSnap.docs.map(d => ({ id: d.id, ...d.data() } as FiscalPeriodYear)));
          } catch (err) {
            console.error('Error fetching observer data:', err);
          } finally {
            setLoadingObserverData(false);
          }
        })();
      }
    } else {
      localStorage.removeItem(`activeCompanyId_${studyId}`);
    }
  };

  // User CRUD
  const handleSaveUser = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSavingUser) return; // Anti-double click protection

    if (isRestrictedWorker) {
      alert('Acceso Denegado: Los perfiles Contador y Analista no tienen permisos para administrar usuarios.');
      return;
    }
    const formEl = e.currentTarget;
    const formData = new FormData(formEl);
    const name = formData.get('name') as string;
    const email = formData.get('email') as string;
    const password = formData.get('password') as string;
    const role = (formData.get('role') as UserRole) || UserRole.ACCOUNTANT;
    const agenteHabilitado = formData.get('agenteHabilitado') === 'on';
    const estado = (formData.get('estado') as 'Activo' | 'Inactivo') || 'Activo';

    if (!name || !email) {
      alert('Por favor completa los campos obligatorios.');
      return;
    }

    // Limit check
    const userLimit = studyData?.maxUsers || 5;
    if (!editingUser && users.length >= userLimit) {
      alert(`Límite Alcanzado: El estudio ha completado el cupo máximo de ${userLimit} usuarios. Para aumentar el cupo, contacta al Administrador de Sistema.`);
      return;
    }

    if (!editingUser && !password) {
      alert('La contraseña es obligatoria para nuevos usuarios.');
      return;
    }

    if (password && password.length < 6) {
      alert('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    if (!editingUser && users.some(u => u.email.toLowerCase() === email.toLowerCase())) {
      alert('Ya existe un usuario con este correo electrónico en este estudio.');
      return;
    }

    setIsSavingUser(true);
    try {
      // Cuenta de acceso (Firebase Auth) + rol/estudio, necesaria para iniciar sesion
      await provisionAuthUser({ email, password: password || undefined, name, role, studyId });
      if (editingUser) {
        const updateData: any = { name, email, role, estado };
        if (puedeAsignarAgenteAhora) updateData.agenteHabilitado = agenteHabilitado;
        if (password) updateData.password = password;
        await updateDoc(doc(studyRef, 'users', editingUser.id), updateData);
        alert('Usuario actualizado exitosamente.');
        setEditingUser(null);
      } else {
        await addDoc(collection(studyRef, 'users'), {
          studyId,
          name,
          email,
          password,
          role,
          estado: 'Activo',
          ...(puedeAsignarAgenteAhora ? { agenteHabilitado } : {}),
          createdAt: new Date()
        });
        alert('Usuario registrado exitosamente.');
      }
      formEl.reset();
      await fetchData();
    } catch (err: any) {
      console.error("Error saving user:", err);
      alert('Error al guardar usuario: ' + (err.message || err));
    } finally {
      setIsSavingUser(false);
    }
  };

  const handleToggleUserEstado = async (u: User) => {
    if (isRestrictedWorker) {
      alert('Acceso Denegado: No tienes permisos para modificar el estado de usuarios.');
      return;
    }
    const nuevoEstado = u.estado === 'Inactivo' ? 'Activo' : 'Inactivo';
    try {
      await updateDoc(doc(studyRef, 'users', u.id), { estado: nuevoEstado });
      await fetchData();
    } catch (err: any) {
      console.error("Error updating user status:", err);
      alert('Error al actualizar estado: ' + (err.message || err));
    }
  };

  const handleDeleteUser = async (id: string) => {
    if (isRestrictedWorker) {
      alert('Acceso Denegado: No tienes permisos para eliminar usuarios.');
      return;
    }
    if (window.confirm('¿Eliminar este usuario?')) {
      try {
        await deleteDoc(doc(studyRef, 'users', id));
        await fetchData();
      } catch (err: any) {
        console.error("Error deleting user:", err);
        alert('Error al eliminar usuario: ' + (err.message || err));
      }
    }
  };

  // Company CRUD
  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingCompany) return; // Anti-double click protection

    if (isRestrictedWorker) {
      alert('Acceso Denegado: Los usuarios con perfil Contador o Analista no tienen permisos para crear ni modificar empresas.');
      return;
    }
    const name = companyFormData.name.trim();
    const fantasyName = companyFormData.fantasyName.trim();
    const rut = formatRut(companyFormData.rut);
    const giro = companyFormData.giro.trim();
    const address = companyFormData.address.trim();
    const comuna = companyFormData.comuna.trim();
    const email = companyFormData.email.trim();
    const phone = companyFormData.phone.trim();

    const legalRepName = companyFormData.legalRepName.trim();
    const legalRepRut = formatRut(companyFormData.legalRepRut);
    const legalRepEmail = companyFormData.legalRepEmail.trim();

    const contactName = companyFormData.contactName.trim();
    const contactPhone = companyFormData.contactPhone.trim();
    const estado = companyFormData.estado || 'Activo';

    const assignedAccountantIds = companyFormData.assignedAccountantIds || [];
    const assignedAccountantEmails = users
      .filter(u => assignedAccountantIds.includes(u.id))
      .map(u => (u.email || '').toLowerCase());

    if (!name || !rut) {
      alert('Por favor completa los campos obligatorios (Razón Social y RUT) en la pestaña "1. Datos de la Sociedad".');
      setCompanySection('society');
      return;
    }

    // Limit check for new companies
    const companyLimit = studyData?.maxCompanies || 10;
    if (!editingCompany && companies.length >= companyLimit) {
      alert(`Límite Alcanzado: El estudio ha completado el cupo máximo de ${companyLimit} empresas permitidas. Para ampliar el cupo, contacta al Administrador de Sistema.`);
      return;
    }

    if (!editingCompany && companies.some(c => c.rut === rut || c.name.toLowerCase() === name.toLowerCase())) {
      alert('Ya existe una empresa con este RUT o Razón Social en este estudio.');
      return;
    }

    setIsSavingCompany(true);
    try {
      const existingDteConfig = (editingCompany?.dteConfig || {}) as Partial<DTEConfig>;
      const repRutClean = formatRut(companyFormData.rutRepresentanteSii || legalRepRut || rut);
      const repClaveClean = companyFormData.claveRepLegalSii.trim();
      const compClaveClean = companyFormData.claveEmpresaSii.trim();
      const certClaveClean = companyFormData.claveCertificadoDigital.trim();

      const dteConfigPayload: DTEConfig = {
        rutEmisor: rut,
        rutRepresentante: repRutClean,
        nombreRepresentante: legalRepName || companyFormData.legalRepName || '',
        claveRepLegalSii: repClaveClean || existingDteConfig.claveRepLegalSii || '',
        claveEmpresaSii: compClaveClean || existingDteConfig.claveEmpresaSii || '',
        claveCertificadoDigital: certClaveClean || existingDteConfig.claveCertificadoDigital || '',
        claveRepLegalSiiMasked: (repClaveClean || existingDteConfig.claveRepLegalSii) ? '••••••••' : '',
        claveEmpresaSiiMasked: (compClaveClean || existingDteConfig.claveEmpresaSii) ? '••••••••' : '',
        claveSiiMasked: (repClaveClean || existingDteConfig.claveRepLegalSii) ? '••••••••' : '',
        siiApiProvider: companyFormData.siiApiProvider || existingDteConfig.siiApiProvider || 'DIRECT_SII',
        siiApiKey: companyFormData.siiApiKey?.trim() || existingDteConfig.siiApiKey || '',
        siiApiUrl: companyFormData.siiApiUrl?.trim() || existingDteConfig.siiApiUrl || '',
        ambiente: companyFormData.ambiente || existingDteConfig.ambiente || 'Producción',
        hasCertificadoDigital: companyFormData.hasCertificadoDigital || !!companyFormData.certificadoB64 || !!existingDteConfig.hasCertificadoDigital,
        certificadoNombre: companyFormData.certificadoNombre || existingDteConfig.certificadoNombre || '',
        certificadoB64: companyFormData.certificadoB64 || existingDteConfig.certificadoB64 || '',
        defaultCiudadEmisor: comuna || 'Santiago',
        defaultComunaEmisor: comuna || 'Santiago',
        siiConnectionStatus: (repClaveClean || existingDteConfig.claveRepLegalSii || companyFormData.hasCertificadoDigital || existingDteConfig.hasCertificadoDigital) ? 'Conectado' : 'No Configurado',
      };

      // Las claves del SII y el certificado no se guardan en la empresa: van cifradas al servidor.
      const credSeparadas = separarCredenciales(dteConfigPayload);
      // Conserva las marcas de "clave guardada" de credenciales ya cifradas en el servidor
      for (const k of ['claveRepLegalSiiMasked', 'claveEmpresaSiiMasked', 'claveSiiMasked', 'claveCertificadoMasked', 'siiApiKeyMasked'] as const) {
        (credSeparadas.limpio as any)[k] = (credSeparadas.limpio as any)[k] || (existingDteConfig as any)[k] || '';
      }
      if ((existingDteConfig as any).claveRepLegalSiiMasked && credSeparadas.limpio.siiConnectionStatus === 'No Configurado') {
        credSeparadas.limpio.siiConnectionStatus = 'Conectado';
      }

      const companyPayload = {
        studyId,
        name,
        fantasyName,
        rut,
        giro,
        address,
        comuna,
        ciudad: comuna || 'Santiago',
        email,
        phone,
        legalRepName,
        legalRepRut,
        legalRepEmail,
        contactName,
        contactPhone,
        estado: editingCompany ? (editingCompany.estado || 'Activo') : estado,
        assignedAccountantIds,
        assignedAccountantEmails,
        dteConfig: credSeparadas.limpio,
        dteModuleEnabled: true,
        comprasHabilitado: !!companyFormData.comprasHabilitado && comprasContratado,
        ventasHabilitado: !!companyFormData.ventasHabilitado && ventasContratado,
        gestRtaHabilitado: !!companyFormData.gestRtaHabilitado && gestRtaContratado,
        updatedAt: new Date()
      };

      let targetCompanyId = editingCompany?.id;

      if (editingCompany) {
        await updateDoc(doc(studyRef, 'companies', editingCompany.id), companyPayload);
        alert('Empresa y asignación de usuarios actualizadas exitosamente.');
        setEditingCompany(null);
      } else {
        const compRef = await addDoc(collection(studyRef, 'companies'), {
          ...companyPayload,
          createdAt: new Date()
        });
        targetCompanyId = compRef.id;

        // Inicializar todos los períodos contables 2025-2027 CERRADOS por defecto
        const defaultClosedMonths: { [m: number]: 'Abierto' | 'Cerrado' } = {};
        for (let m = 1; m <= 12; m++) {
          defaultClosedMonths[m] = 'Cerrado';
        }
        for (const yr of [2025, 2026, 2027]) {
          await setDoc(doc(compRef, 'fiscalPeriods', String(yr)), {
            id: String(yr),
            year: yr,
            months: defaultClosedMonths
          });
        }

        alert('Empresa registrada exitosamente. Todos los períodos contables 2025-2027 han sido inicializados cerrados por defecto.');
      }

      if (targetCompanyId && credSeparadas.haySecretos) {
        try {
          await guardarSecretosSii(studyId, targetCompanyId, credSeparadas.secretos);
        } catch (e: any) {
          alert('La empresa se guardó, pero las credenciales del SII no: ' + (e?.message || e) + '\n\nVuelve a ingresarlas.');
        }
      }

      // Synchronize with 'assignments' collection
      if (targetCompanyId) {
        const currentCompanyAssignments = assignments.filter(a => a.companyId === targetCompanyId);
        const currentAssignedUserIds = currentCompanyAssignments.map(a => a.userId);

        // Add missing assignments
        for (const uid of assignedAccountantIds) {
          if (!currentAssignedUserIds.includes(uid)) {
            await addDoc(collection(studyRef, 'assignments'), {
              studyId,
              userId: uid,
              companyId: targetCompanyId,
              createdAt: new Date()
            });
          }
        }

        // Delete unselected assignments
        for (const assignObj of currentCompanyAssignments) {
          if (!assignedAccountantIds.includes(assignObj.userId)) {
            await deleteDoc(doc(studyRef, 'assignments', assignObj.id));
          }
        }
      }

      setCompanyFormData(emptyCompanyFormData);
      setCompanySection('society');
      await fetchData();
    } catch (err: any) {
      console.error("Error saving company:", err);
      alert('Error al guardar empresa: ' + (err.message || err));
    } finally {
      setIsSavingCompany(false);
    }
  };

  const handleToggleCompanyEstado = async (c: Company) => {
    if (isRestrictedWorker) {
      alert('Acceso Denegado: No tienes permisos para cambiar el estado de la empresa.');
      return;
    }
    const nuevoEstado = c.estado === 'Inactivo' ? 'Activo' : 'Inactivo';
    try {
      await updateDoc(doc(studyRef, 'companies', c.id), { estado: nuevoEstado });
      setEditingCompany(prev => (prev && prev.id === c.id ? { ...prev, estado: nuevoEstado } : prev));
      await fetchData();
    } catch (err: any) {
      console.error("Error updating company status:", err);
      alert('Error al actualizar estado: ' + (err.message || err));
    }
  };

  const handleDeleteCompany = async (id: string) => {
    if (isRestrictedWorker) {
      alert('Acceso Denegado: No tienes permisos para eliminar empresas.');
      return;
    }
    const nombreEmp = companies.find(c => c.id === id)?.name || 'esta empresa';
    if (window.confirm(`¿Eliminar la empresa "${nombreEmp}"?\n\nEsta acción no se puede deshacer. Si solo quieres dejar de trabajar con ella, usa "Desactivar empresa".`)) {
      try {
        await deleteDoc(doc(studyRef, 'companies', id));
        setEditingCompany(prev => (prev && prev.id === id ? null : prev));
        await fetchData();
      } catch (err: any) {
        console.error("Error deleting company:", err);
        alert('Error al eliminar empresa: ' + (err.message || err));
      }
    }
  };

  // Assignment CRUD
  const handleSaveAssignment = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isRestrictedWorker) {
      alert('Acceso Denegado: No tienes permisos para crear ni modificar asignaciones.');
      return;
    }
    const formEl = e.currentTarget;
    const formData = new FormData(formEl);
    const userId = formData.get('userId') as string;
    const companyId = formData.get('companyId') as string;

    if (!userId || !companyId) {
      alert('Selecciona un usuario y una empresa.');
      return;
    }

    if (!editingAssignment && assignments.some(a => a.userId === userId && a.companyId === companyId)) {
      alert('Esta asignación ya existe.');
      return;
    }

    try {
      if (editingAssignment) {
        if (editingAssignment.companyId !== companyId) {
          const oldComp = companies.find(c => c.id === editingAssignment.companyId);
          if (oldComp) {
            const updatedOldIds = (oldComp.assignedAccountantIds || []).filter(uid => uid !== editingAssignment.userId);
            const userObj = users.find(u => u.id === editingAssignment.userId);
            const updatedOldEmails = userObj
              ? (oldComp.assignedAccountantEmails || []).filter(em => em.toLowerCase() !== userObj.email.toLowerCase())
              : oldComp.assignedAccountantEmails || [];
            await updateDoc(doc(studyRef, 'companies', oldComp.id), {
              assignedAccountantIds: updatedOldIds,
              assignedAccountantEmails: updatedOldEmails
            });
          }
        }
        await updateDoc(doc(studyRef, 'assignments', editingAssignment.id), { userId, companyId });
        alert('Asignación actualizada exitosamente.');
        setEditingAssignment(null);
      } else {
        await addDoc(collection(studyRef, 'assignments'), {
          studyId,
          userId,
          companyId,
          createdAt: new Date()
        });
        alert('Asignación creada exitosamente.');
      }

      // Sync company doc
      const targetComp = companies.find(c => c.id === companyId);
      const targetUser = users.find(u => u.id === userId);
      if (targetComp && targetUser) {
        const currentIds = targetComp.assignedAccountantIds || [];
        const currentEmails = targetComp.assignedAccountantEmails || [];
        if (!currentIds.includes(userId)) {
          const updatedIds = [...currentIds, userId];
          const updatedEmails = Array.from(new Set([...currentEmails, targetUser.email.toLowerCase()]));
          await updateDoc(doc(studyRef, 'companies', companyId), {
            assignedAccountantIds: updatedIds,
            assignedAccountantEmails: updatedEmails
          });
        }
      }

      formEl.reset();
      await fetchData();
    } catch (err: any) {
      console.error("Error saving assignment:", err);
      alert('Error al guardar asignación: ' + (err.message || err));
    }
  };

  const handleDeleteAssignment = async (id: string) => {
    const targetAssign = assignments.find(a => a.id === id);
    if (window.confirm('¿Eliminar esta asignación?')) {
      try {
        await deleteDoc(doc(studyRef, 'assignments', id));
        if (targetAssign) {
          const targetComp = companies.find(c => c.id === targetAssign.companyId);
          if (targetComp) {
            const updatedIds = (targetComp.assignedAccountantIds || []).filter(uid => uid !== targetAssign.userId);
            const targetUser = users.find(u => u.id === targetAssign.userId);
            const updatedEmails = targetUser
              ? (targetComp.assignedAccountantEmails || []).filter(em => em.toLowerCase() !== targetUser.email.toLowerCase())
              : targetComp.assignedAccountantEmails || [];
            await updateDoc(doc(studyRef, 'companies', targetComp.id), {
              assignedAccountantIds: updatedIds,
              assignedAccountantEmails: updatedEmails
            });
          }
        }
        await fetchData();
      } catch (err: any) {
        console.error("Error deleting assignment:", err);
        alert('Error al eliminar asignación: ' + (err.message || err));
      }
    }
  };

  if (loading) {
    return (
      <div className="p-12 text-center text-slate-500 text-sm flex items-center justify-center gap-3">
        <div className="w-5 h-5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
        <span>Cargando panel de administración del estudio y empresas...</span>
      </div>
    );
  }

  if (fetchError) {
    return (
      <div className="p-8 max-w-lg mx-auto bg-white border border-rose-200 rounded-xl shadow-sm text-center space-y-4">
        <div className="w-12 h-12 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto">
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
        <h3 className="text-base font-bold text-slate-900">No se pudo cargar el estudio</h3>
        <p className="text-xs text-slate-500">{fetchError}</p>
        <button
          onClick={fetchData}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-sm"
        >
          Reintentar
        </button>
      </div>
    );
  }


  // Calculate visible companies based on role and assignments (Contador & Analista are restricted to assigned companies)
  const currentUserObj = users.find(u =>
    u.id === currentUserId ||
    (currentUserEmail && u.email?.toLowerCase() === currentUserEmail.toLowerCase())
  );
  const actualUserId = currentUserObj?.id || currentUserId;
  const actualUserEmail = (currentUserObj?.email || currentUserEmail || '').toLowerCase();

  const visibleCompanies = isRestrictedWorker
    ? companies.filter(c => {
        const hasDirectId = Boolean(c.assignedAccountantIds && actualUserId && c.assignedAccountantIds.includes(actualUserId));
        const hasDirectEmail = Boolean(c.assignedAccountantEmails && actualUserEmail && c.assignedAccountantEmails.some(e => e.toLowerCase() === actualUserEmail));
        const hasCollectionAssignment = assignments.some(a =>
          a.companyId === c.id && (a.userId === actualUserId || a.userId === currentUserId)
        );
        return hasDirectId || hasDirectEmail || hasCollectionAssignment;
      })
    : companies;

  if (selectedCompanyForAccounting) {
    const isCompanyAssigned = !isRestrictedWorker || visibleCompanies.some(c => c.id === selectedCompanyForAccounting.id);

    if (!isCompanyAssigned) {
      return (
        <div className="p-8 max-w-lg mx-auto bg-white border border-rose-200 rounded-2xl shadow-lg text-center space-y-4 my-8">
          <div className="w-14 h-14 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto">
            <ShieldAlert className="w-8 h-8 stroke-[1.75]" />
          </div>
          <h3 className="text-lg font-bold text-slate-900">Acceso Restringido por Seguridad</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            No tienes asignada la empresa <strong>{selectedCompanyForAccounting.name}</strong> (RUT: {formatearRut(selectedCompanyForAccounting.rut)}).
          </p>
          <div className="text-xs text-slate-500 bg-slate-50 p-3 rounded-lg border border-slate-100 space-y-1 text-left">
            <p className="font-semibold text-slate-700"> Control de Acceso del Estudio:</p>
            <p>
              Como {isAnalyst ? 'Analista' : 'Contador'}, únicamente puedes ingresar a las empresas clientes que el Administrador de tu Estudio te haya asignado en la ficha de la empresa.
            </p>
          </div>
          <button
            onClick={() => handleSelectCompany(null)}
            className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl shadow transition-colors"
          >
            &larr; Volver a Mis Empresas Asignadas
          </button>
        </div>
      );
    }

    if (isObserver) {
      if (loadingObserverData) {
        return (
          <div className="p-12 text-center text-slate-500 text-sm flex items-center justify-center gap-3">
            <div className="w-5 h-5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
            <span>Cargando panel ejecutivo y de gestión para {selectedCompanyForAccounting.name}...</span>
          </div>
        );
      }

      return (
        <ClientExecutiveManagementView
          studyId={studyId}
          company={selectedCompanyForAccounting}
          accounts={observerAccounts}
          vouchers={observerVouchers}
          rcvDocuments={observerRcvDocs}
          bankReconciliations={observerBankRecs}
          fiscalYears={observerFiscalYears}
          auxiliaries={[]}
          nombreUsuario={currentUserObj?.name || currentUserEmail || ''}
          nombreEstudio={studyData?.name || ''}
          onBack={() => handleSelectCompany(null)}
        />
      );
    }

    return (
      <CompanyAccountingDashboard
        studyId={studyId}
        studyName={studyData?.name}
        company={selectedCompanyForAccounting}
        currentUserRole={currentUserRole}
        currentUserEmail={currentUserEmail}
        onLogout={onLogout}
        onBack={() => handleSelectCompany(null)}
      />
    );
  }

  const tabs: { id: 'users' | 'companies' | 'assignments' | 'demoPurge'; label: string }[] = [
    { id: 'companies', label: 'Empresas' },
    { id: 'users', label: 'Contadores y Usuarios' },
    { id: 'assignments', label: 'Asignaciones' },
    ...(isSuperUser && isCurrentStudyTest ? [{ id: 'demoPurge'as const, label: 'Sociedad Demo (2026)' }] : [])
  ];

  return (
    <div className="space-y-6">
      {/* Banner de Modo Soporte / SuperAdmin */}
      {isSupportMode && (
        <div className="bg-purple-900 text-white px-4 py-2.5 rounded-xl shadow flex items-center justify-between font-medium text-xs border border-purple-700">
          <div className="flex items-center gap-2">
            <span className="bg-purple-700 text-purple-100 font-bold px-2 py-0.5 rounded text-[10px]">AUDITORÍA GLOBAL (SUPER ADMIN)</span>
            <span>Estás explorando este estudio en modo <strong>Super Administrador (Solo Lectura)</strong>.</span>
          </div>
          {onExitSupportMode && (
            <button
              onClick={onExitSupportMode}
              className="bg-white text-purple-950 hover:bg-purple-50 px-3 py-1 rounded text-xs font-semibold transition-colors"
            >
              &larr; Volver al Panel Global
            </button>
          )}
        </div>
      )}

      {/* Header del Estudio con Estilo Linear / Mercury */}
      <div className="bg-white text-slate-900 p-4 sm:p-5 rounded-xl shadow-2xs flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border border-slate-200">
        <div className="flex items-center gap-3">
          {/* La marca Gest_OK va sólo en la cabecera superior; aquí se muestra el estudio */}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-base text-slate-900 tracking-tight">
                {studyData?.name || 'Estudio'}
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded font-mono font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                {isAnalyst ? 'Analista' : isObserver ? 'Cliente Observador' : isAccountant ? 'Contador' : isSuperUser ? 'Super Admin (Lectura)' : 'Administración Estudio'}
              </span>
              {!isObserver && <span className={`text-[10px] font-medium px-2 py-0.5 rounded font-mono flex items-center gap-1 border ${
                formatInfo.isAgentic
                  ? 'bg-slate-900 text-white border-slate-800'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}>
                {formatInfo.isAgentic && <Sparkles className="w-2.5 h-2.5 text-amber-300" />}
                <span>{formatInfo.badgeTitle}</span>
              </span>}
            </div>
            <h2 className="text-xs font-semibold text-slate-600 mt-0.5">
              {isRestrictedWorker ? 'Mis Empresas Asignadas' : 'Panel de Gestión y Operación Contable'}
            </h2>
            {isObserver ? (
              <p className="text-slate-500 text-[11px] mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span>Usuario: <strong className="text-slate-800">{currentUserObj?.name || currentUserEmail || '—'}</strong></span>
                <span>Estudio contable: <strong className="text-slate-800">{studyData?.name || '—'}</strong></span>
              </p>
            ) : (
            <p className="text-slate-400 text-[11px] mt-0.5 flex items-center gap-1.5">
              <span>Estudio ID:</span>
              <span className="font-mono bg-slate-50 px-1.5 py-0.2 rounded text-slate-700 border border-slate-200 font-medium">{studyId}</span>
              {studyData?.planName && (
                <>
                  <span className="text-slate-300">&bull;</span>
                  <span className="font-medium text-slate-700">{studyData.planName}</span>
                </>
              )}
            </p>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto">
          <div className="bg-slate-50 p-2 rounded-lg border border-slate-200 flex items-center gap-2 flex-1 sm:flex-initial">
            <div className="flex-1">
              <label className="block text-[10px] font-bold text-slate-500 mb-1">
                {isRestrictedWorker ? 'Ingresar a Empresa' : 'Selector de Empresa Activa'}
              </label>
              <select
                onChange={(e) => {
                  const found = visibleCompanies.find(c => c.id === e.target.value);
                  if (found) handleSelectCompany(found);
                }}
                value={selectedCompanyForAccounting?.id || ''}
                className="bg-white text-slate-900 text-xs p-1.5 rounded font-semibold w-full sm:w-64 border border-slate-200 shadow-2xs focus:border-slate-900 focus:outline-none"
              >
                <option value="" disabled>Seleccione empresa cliente...</option>
                {visibleCompanies.map(c => (
                  <option key={c.id} value={c.id}>{c.name} (RUT: {formatearRut(c.rut)})</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Botón Demo Comercial Showroom (1-Clic) - Exclusivo para Super Admin */}
            {isSuperUser && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const demoComp = companies.find(c => isDemoFerreteriaCompany(c));
                    if (demoComp) {
                      setSelectedCompanyForAccounting(demoComp);
                      onCompanyChange?.(demoComp);
                    } else {
                      setShowDemoFerreteriaModal(true);
                    }
                  }}
                  className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
                  title="Abrir de inmediato la Empresa Modelo 'Ferretería Don Alí KT Ltda' con ciclo contable completo cuadrado"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>Demo Showroom</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowDemoFerreteriaModal(true)}
                  className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg border border-slate-200 transition-colors cursor-pointer"
                  title="Configurar o regenerar datos de la Empresa Modelo"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {currentUserEmail && (
              <button
                type="button"
                onClick={() => setShowChangePassModal(true)}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg border border-slate-200 flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
                title="Cambiar contraseña de acceso"
              >
                <Key className="w-3.5 h-3.5 text-slate-500" />
                <span>Clave</span>
              </button>
            )}

            <button
              type="button"
              onClick={abrirConfigInactividad}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg border border-slate-200 flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
              title="Cierre de sesión por inactividad"
            >
              <Timer className="w-3.5 h-3.5 text-slate-500" />
              <span>Inactividad</span>
            </button>

            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="px-3 py-2 bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 text-xs font-medium rounded-lg border border-slate-200 hover:border-rose-200 flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
                title="Cerrar sesión segura"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Salir</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {showChangePassModal && currentUserEmail && (
        <ChangePasswordModal
          userEmail={currentUserEmail}
          onClose={() => setShowChangePassModal(false)}
        />
      )}

      {/* BANNER INFORMATIVO MODO AGÉNTICO 2040 */}
      {isAgentic && (
        <div className="bg-white text-slate-900 p-3.5 rounded-xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
              <Sparkles className="w-4 h-4 text-blue-600" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-xs text-slate-900 font-mono">
                  {formatInfo.title}
                </span>
                <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 text-[9px] font-semibold px-2 py-0.2 rounded-md">
                  Agentes Autónomos Activos 2040
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5 max-w-3xl leading-relaxed">
                Este estudio cuenta con la suite del 2040: Auditor Autónomo continuo de vouchers y descuadres, Copiloto Tributario F29 con cruce RCV, y Conciliación Bancaria con Inteligencia Artificial.
              </p>
            </div>
          </div>

          <span className="text-[10px] font-mono text-slate-600 bg-slate-100 px-2 py-1 rounded border border-slate-200 self-end sm:self-center">
            {formatInfo.badgeTitle}
          </span>
        </div>
      )}

      {/* Si es contador o analista, mostrar únicamente sus empresas asignadas */}
      {!isObserver && (isRestrictedWorker ? visibleCompanies : companies).length > 0 && (
        <TableroCartera studyId={studyId} companies={isRestrictedWorker ? visibleCompanies : companies} onAbrir={(c) => handleSelectCompany(c)} />
      )}
      {isRestrictedWorker ? (
        <ClientesGrid
          title="Empresas asignadas a tu cuenta"
          subtitle="Presiona IR o haz doble clic en un cliente para abrir sus libros, F29 y conciliación."
          companies={visibleCompanies}
          users={users}
          assignments={assignments}
          canManage={false}
          onOpenAccounting={handleSelectCompany}
        />
      ) : (
        <>
        <ClientesGrid
          title="Clientes del estudio"
          companies={companies}
          users={users}
          assignments={assignments}
          canManage={!isSupportMode}
          onOpenAccounting={handleSelectCompany}
          onManage={() => { setEditingCompany(null); setModalSolo(false); setActiveTab('companies'); setCompanySection('society'); setShowAdminModal(true); }}
          onConfigure={(c) => { setEditingCompany(c); setModalSolo(true); setActiveTab('companies'); setCompanySection('society'); setShowAdminModal(true); }}
          onCredentials={(c) => { setEditingCompany(c); setModalSolo(true); setActiveTab('companies'); setCompanySection('sii'); setShowAdminModal(true); }}
        />
        {showAdminModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/35 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) closeAdmin(); }}>
        <div className="relative w-full max-w-6xl max-h-[92vh] overflow-y-auto rounded-3xl border border-white/70 bg-white/80 backdrop-blur-2xl shadow-2xl p-4 sm:p-6">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 tracking-tight">{modalSolo && editingCompany ? `Configuración de ${editingCompany.name}` : 'Administrar el estudio'}</h2>
            <p className="text-xs text-slate-500">{modalSolo ? 'Datos, representante, credenciales SII y personal asignado de este cliente.' : 'Crea empresas clientes, contadores y asignaciones.'}</p>
          </div>
          <button type="button" onClick={closeAdmin} className="w-9 h-9 rounded-xl bg-white/80 hover:bg-slate-100 border border-slate-200 text-slate-600 flex items-center justify-center" title="Cerrar"><X className="w-4 h-4" /></button>
        </div>
        <div className="space-y-6">
          {!modalSolo && (
          <div className="bg-slate-100/90 p-1 rounded-lg border border-slate-200 inline-flex flex-wrap gap-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-md font-semibold text-xs transition-all cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-white text-slate-900 shadow-2xs font-bold border border-slate-200/90'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          )}

          {activeTab === 'users' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm">
                <h3 className="text-lg font-medium text-slate-900 mb-4">
                  {editingUser ? 'Modificar Usuario del Estudio' : 'Registrar Nuevo Usuario del Estudio'}
                </h3>
                <form onSubmit={handleSaveUser} key={editingUser?.id || 'new-user'} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Nombre Completo</label>
                    <input name="name" defaultValue={editingUser?.name || ''} placeholder="Ej. Juan Pérez" required className="border border-slate-300 p-2.5 w-full rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Correo Electrónico</label>
                    <input type="email" name="email" defaultValue={editingUser?.email || ''} placeholder="usuario@estudio.cl" required className="border border-slate-300 p-2.5 w-full rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      {editingUser ? 'Nueva Contraseña (dejar en blanco para mantener)' : 'Contraseña (Mín. 6 caracteres)'}
                    </label>
                    <input type="password" name="password" placeholder="••••••••" minLength={6} required={!editingUser} className="border border-slate-300 p-2.5 w-full rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Rol / Perfil</label>
                    <select name="role" defaultValue={editingUser?.role || UserRole.ACCOUNTANT} required className="border border-slate-300 p-2.5 w-full rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none">
                      <option value={UserRole.ACCOUNTANT}>Contador (Operación Contable y Tributaria)</option>
                      <option value={UserRole.ANALYST}>Analista (Operación Contable sin Indicadores/KPIs)</option>
                      <option value={UserRole.OBSERVER}>Cliente Final / Observador (KPIs, CxC, CxP, Gastos, Ventas y Conciliación Bancaria)</option>
                      <option value={UserRole.STUDY_ADMIN}>Administrador de Estudio (Gestión Completa)</option>
                    </select>
                  </div>
                  {puedeAsignarAgenteAhora && (
                    <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                      <input type="checkbox" name="agenteHabilitado" defaultChecked={!!(editingUser as any)?.agenteHabilitado} className="w-4 h-4" />
                      Puede usar el Agente de IA
                    </label>
                  )}
                  <div className="flex gap-2 pt-2">
                    <button type="submit" className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-4 py-2.5 rounded-lg transition-colors">
                      {editingUser ? 'Guardar Cambios' : 'Registrar Usuario'}
                    </button>
                    {editingUser && (
                      <button type="button" onClick={() => setEditingUser(null)} className="border border-slate-300 text-slate-700 px-4 py-2.5 rounded-lg hover:bg-slate-50">
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <div className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm">
                <h3 className="text-lg font-medium text-slate-900 mb-4">Usuarios Registrados ({users.length})</h3>
                {users.length === 0 ? (
                  <p className="text-slate-500 text-sm">No hay usuarios registrados en este estudio.</p>
                ) : (
                  <div className="space-y-3 max-h-[450px] overflow-y-auto pr-1">
                    {users.map(u => (
                      <div key={u.id} className="flex items-center justify-between p-3 border border-slate-100 bg-slate-50 rounded-lg">
                        <div>
                          <p className="font-medium text-slate-900">{u.name}</p>
                          <p className="text-sm text-slate-500">{u.email}</p>
                          <div className="flex items-center gap-2 mt-1">
                            <span className={`text-xs px-2 py-0.5 rounded font-bold ${
                              u.role === UserRole.ANALYST ? 'bg-amber-100 text-amber-800 border border-amber-300' :
                              u.role === UserRole.OBSERVER ? 'bg-sky-100 text-sky-800 border border-sky-300' :
                              u.role === UserRole.STUDY_ADMIN ? 'bg-purple-100 text-purple-800 border border-purple-300' :
                              'bg-indigo-100 text-indigo-700 border border-indigo-300'
                            }`}>
                              {u.role === UserRole.ANALYST ? 'Analista' : u.role === UserRole.OBSERVER ? 'Observador' : u.role === UserRole.STUDY_ADMIN ? 'Admin Estudio' : 'Contador'}
                            </span>
                            <span className={`text-xs px-2 py-0.5 rounded font-medium ${u.estado === 'Inactivo' ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
                              {u.estado || 'Activo'}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button onClick={() => setEditingUser(u)} className="text-indigo-600 hover:text-indigo-800 text-sm font-medium">
                            Editar
                          </button>
                          <button onClick={() => handleToggleUserEstado(u)} className="text-amber-600 hover:text-amber-800 text-sm font-medium">
                            {u.estado === 'Inactivo' ? 'Activar' : 'Desactivar'}
                          </button>
                          <button onClick={() => handleDeleteUser(u.id)} className="text-red-500 hover:text-red-700 text-sm font-medium">
                            Eliminar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'companies' && (
            <div className="grid grid-cols-1 gap-6">
              <div className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-lg font-medium text-slate-900">
                    {editingCompany ? `Modificar Empresa: ${editingCompany.name}` : 'Registrar Empresa Cliente (Ficha Completa)'}
                  </h3>
                  {editingCompany && (
                    <div className="flex items-center gap-3 text-sm">
                      <button type="button" onClick={() => handleToggleCompanyEstado(editingCompany)} className="text-amber-700 hover:text-amber-900 font-semibold">
                        {editingCompany.estado === 'Inactivo' ? 'Activar empresa' : 'Desactivar empresa'}
                      </button>
                      <button type="button" onClick={() => { handleDeleteCompany(editingCompany.id); }} className="text-red-600 hover:text-red-800 font-semibold">
                        Eliminar
                      </button>
                      <button type="button" onClick={() => setEditingCompany(null)} className="text-slate-500 hover:text-slate-800 underline">
                        Cancelar Edición
                      </button>
                    </div>
                  )}
                </div>
                
                {/* Form Sections Navigation */}
                <div className="flex border-b border-slate-200 mb-6 gap-2 overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setCompanySection('society')}
                    className={`py-2 px-3 font-medium text-xs border-b-2 flex items-center gap-1.5 whitespace-nowrap ${companySection === 'society' ? 'border-indigo-600 text-indigo-600 font-bold' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
                  >
                    <span>1. Datos Sociedad</span>
                    {companyFormData.name && companyFormData.rut && (
                      <span className="w-2 h-2 rounded-full bg-emerald-500" title="Datos obligatorios completos"></span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompanySection('legal')}
                    className={`py-2 px-3 font-medium text-xs border-b-2 flex items-center gap-1.5 whitespace-nowrap ${companySection === 'legal' ? 'border-indigo-600 text-indigo-600 font-bold' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
                  >
                    <span>2. Rep. Legal & Contacto</span>
                    {companyFormData.legalRepName && (
                      <span className="w-2 h-2 rounded-full bg-indigo-400" title="Datos ingresados"></span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompanySection('sii')}
                    className={`py-2 px-3 font-medium text-xs border-b-2 flex items-center gap-1.5 whitespace-nowrap ${companySection === 'sii' ? 'border-indigo-600 text-indigo-600 font-bold' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
                  >
                    <Key className="w-3.5 h-3.5" />
                    <span>3. Credenciales SII & Certificado</span>
                    {(companyFormData.claveRepLegalSii || claveGuardada('rep') || companyFormData.hasCertificadoDigital) && (
                      <span className="w-2 h-2 rounded-full bg-emerald-500" title="Credenciales SII configuradas"></span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompanySection('assigned')}
                    className={`py-2 px-3 font-medium text-xs border-b-2 flex items-center gap-1.5 whitespace-nowrap ${companySection === 'assigned' ? 'border-indigo-600 text-indigo-600 font-bold' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
                  >
                    <span>4. Personal Asignado</span>
                    {companyFormData.assignedAccountantIds && companyFormData.assignedAccountantIds.length > 0 && (
                      <span className="w-2 h-2 rounded-full bg-indigo-600" title="Contadores asignados"></span>
                    )}
                  </button>
                </div>

                <form onSubmit={handleSaveCompany} className="space-y-4">
                  {companySection === 'society' && (
                    <div className="space-y-4 animate-fadeIn">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Razón Social *</label>
                          <input
                            name="name"
                            value={companyFormData.name}
                            onChange={(e) => setCompanyFormData(prev => ({ ...prev, name: e.target.value }))}
                            placeholder="Ej. Empresa SpA"
                            required
                            className="border border-slate-300 p-2.5 w-full rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Nombre Fantasía</label>
                          <input
                            name="fantasyName"
                            value={companyFormData.fantasyName}
                            onChange={(e) => setCompanyFormData(prev => ({ ...prev, fantasyName: e.target.value }))}
                            placeholder="Ej. Mi Empresa"
                            className="border border-slate-300 p-2.5 w-full rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">RUT Sociedad *</label>
                          <input
                            name="rut"
                            value={companyFormData.rut}
                            onChange={(e) => setCompanyFormData(prev => ({ ...prev, rut: formatRut(e.target.value) }))}
                            onBlur={(e) => setCompanyFormData(prev => ({ ...prev, rut: formatRut(e.target.value) }))}
                            placeholder="Ej. 76.123.456-7"
                            required
                            className="border border-slate-300 p-2.5 w-full rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Giro / Actividad Económica</label>
                          <input
                            name="giro"
                            value={companyFormData.giro}
                            onChange={(e) => setCompanyFormData(prev => ({ ...prev, giro: e.target.value }))}
                            placeholder="Ej. Servicios Informáticos"
                            className="border border-slate-300 p-2.5 w-full rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Dirección Tributaria</label>
                          <input
                            name="address"
                            value={companyFormData.address}
                            onChange={(e) => setCompanyFormData(prev => ({ ...prev, address: e.target.value }))}
                            placeholder="Ej. Av. Providencia 1234"
                            className="border border-slate-300 p-2.5 w-full rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Comuna</label>
                          <input
                            name="comuna"
                            value={companyFormData.comuna}
                            onChange={(e) => setCompanyFormData(prev => ({ ...prev, comuna: e.target.value }))}
                            placeholder="Ej. Providencia"
                            className="border border-slate-300 p-2.5 w-full rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Email Empresa</label>
                          <input
                            type="email"
                            name="email"
                            value={companyFormData.email}
                            onChange={(e) => setCompanyFormData(prev => ({ ...prev, email: e.target.value }))}
                            placeholder="contacto@empresa.cl"
                            className="border border-slate-300 p-2.5 w-full rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Teléfono</label>
                          <input
                            name="phone"
                            value={companyFormData.phone}
                            onChange={(e) => setCompanyFormData(prev => ({ ...prev, phone: e.target.value }))}
                            placeholder="+56912345678"
                            className="border border-slate-300 p-2.5 w-full rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                          />
                        </div>
                      </div>

                      {(() => {
                        const activasOtras = companies.filter(c => (c as any).gestRtaHabilitado && c.id !== editingCompany?.id).length;
                        const sinCupo = !quedaCupo(gestRtaLic, activasOtras);
                        const marcado = gestRtaTodoEstudio || (!!companyFormData.gestRtaHabilitado && gestRtaContratado);
                        return (
                          <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={marcado}
                              disabled={!gestRtaContratado || gestRtaTodoEstudio || (!companyFormData.gestRtaHabilitado && sinCupo)}
                              onChange={(e) => setCompanyFormData(prev => ({ ...prev, gestRtaHabilitado: e.target.checked }))}
                              className="mt-1 h-4 w-4 accent-indigo-600"
                            />
                            <span>
                              <span className="block text-sm font-semibold text-slate-800">Gest_Rta · Renta anual (adicional)</span>
                              {!gestRtaContratado && <span className="block text-xs font-semibold text-amber-700">No está contratado (o la licencia no está vigente). Se contrata con el administrador del sistema.</span>}
                              {gestRtaTodoEstudio && <span className="block text-xs text-emerald-700">Contratado para todo el estudio: activo en todas las empresas.</span>}
                              {gestRtaContratado && gestRtaLic?.modalidad === 'CUPO_EMPRESAS' && <span className="block text-xs text-slate-600">Cupo: {activasOtras + (companyFormData.gestRtaHabilitado ? 1 : 0)} de {gestRtaLic?.cupoEmpresas ?? 0} empresas.{sinCupo && !companyFormData.gestRtaHabilitado ? ' Sin cupo disponible.' : ''}</span>}
                              <span className="block text-xs text-slate-500">Base imponible, capital propio, asignación a propietarios y propuesta F22.</span>
                            </span>
                          </label>
                        );
                      })()}

                      <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={!!companyFormData.comprasHabilitado && comprasContratado}
                          disabled={!comprasContratado}
                          onChange={(e) => setCompanyFormData(prev => ({ ...prev, comprasHabilitado: e.target.checked }))}
                          className="mt-1 h-4 w-4 accent-indigo-600"
                        />
                        <span>
                          <span className="block text-sm font-semibold text-slate-800">Módulo de Compras (adicional)</span>
                          {!comprasContratado && <span className="block text-xs font-semibold text-amber-700">No está contratado en el plan de este estudio. Se contrata con el administrador del sistema.</span>}
                          <span className="block text-xs text-slate-500">Órdenes de compra, aprobación, recepción de lo comprado y factura referenciada a la O/C. Si no se marca, la empresa trabaja las compras como hasta hoy.</span>
                        </span>
                      </label>

                      <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={!!companyFormData.ventasHabilitado && ventasContratado}
                          disabled={!ventasContratado}
                          onChange={(e) => setCompanyFormData(prev => ({ ...prev, ventasHabilitado: e.target.checked }))}
                          className="mt-1 h-4 w-4 accent-indigo-600"
                        />
                        <span>
                          <span className="block text-sm font-semibold text-slate-800">Módulo de Ventas (adicional)</span>
                          {!ventasContratado && <span className="block text-xs font-semibold text-amber-700">No está contratado en el plan de este estudio. Se contrata con el administrador del sistema.</span>}
                          <span className="block text-xs text-slate-500">Órdenes de venta, aprobación, entrega y factura emitida asociada a la O/V. No emite facturas electrónicas: la factura se emite por fuera y se asocia desde el RCV.</span>
                        </span>
                      </label>

                      <div className="flex justify-between items-center pt-4 border-t border-slate-100">
                        <button
                          type="submit"
                          className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium px-5 py-2.5 rounded-lg transition-colors shadow-xs"
                        >
                          {editingCompany ? 'Guardar Cambios' : 'Guardar Empresa Ahora'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCompanySection('legal')}
                          className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-6 py-2.5 rounded-lg transition-colors"
                        >
                          Siguiente: Rep. Legal & Contacto &rarr;
                        </button>
                      </div>
                    </div>
                  )}

                  {companySection === 'legal' && (
                    <div className="space-y-4 animate-fadeIn">
                      <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                        <h4 className="text-xs font-bold text-slate-800 mb-2">1. Representante Legal</h4>
                        <div className="space-y-3">
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">Nombre Completo Rep. Legal</label>
                            <input
                              name="legalRepName"
                              value={companyFormData.legalRepName}
                              onChange={(e) => setCompanyFormData(prev => ({ ...prev, legalRepName: e.target.value }))}
                              placeholder="Ej. María González"
                              className="border border-slate-300 p-2 w-full rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white"
                            />
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-slate-700 mb-1">RUT Rep. Legal</label>
                              <input
                                name="legalRepRut"
                                value={companyFormData.legalRepRut}
                                onChange={(e) => setCompanyFormData(prev => ({ ...prev, legalRepRut: formatRut(e.target.value), rutRepresentanteSii: prev.rutRepresentanteSii || formatRut(e.target.value) }))}
                                onBlur={(e) => setCompanyFormData(prev => ({ ...prev, legalRepRut: formatRut(e.target.value), rutRepresentanteSii: prev.rutRepresentanteSii || formatRut(e.target.value) }))}
                                placeholder="Ej. 12.345.678-9"
                                className="border border-slate-300 p-2 w-full rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none font-mono bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-700 mb-1">Email Rep. Legal</label>
                              <input
                                type="email"
                                name="legalRepEmail"
                                value={companyFormData.legalRepEmail}
                                onChange={(e) => setCompanyFormData(prev => ({ ...prev, legalRepEmail: e.target.value }))}
                                placeholder="mgonzalez@empresa.cl"
                                className="border border-slate-300 p-2 w-full rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white"
                              />
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                        <h4 className="text-xs font-bold text-slate-800 mb-2">2. Contacto Operativo</h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">Persona de Contacto</label>
                            <input
                              name="contactName"
                              value={companyFormData.contactName}
                              onChange={(e) => setCompanyFormData(prev => ({ ...prev, contactName: e.target.value }))}
                              placeholder="Ej. Carlos Soto"
                              className="border border-slate-300 p-2 w-full rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">Teléfono Contacto</label>
                            <input
                              name="contactPhone"
                              value={companyFormData.contactPhone}
                              onChange={(e) => setCompanyFormData(prev => ({ ...prev, contactPhone: e.target.value }))}
                              placeholder="+56987654321"
                              className="border border-slate-300 p-2 w-full rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex justify-between items-center pt-4 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => setCompanySection('society')}
                          className="border border-slate-300 text-slate-700 font-medium px-5 py-2 rounded-lg hover:bg-slate-50 transition-colors text-xs"
                        >
                          &larr; Anterior
                        </button>
                        <div className="flex items-center gap-3">
                          <button
                            type="submit"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium px-5 py-2 rounded-lg transition-colors shadow-xs text-xs"
                          >
                            {editingCompany ? 'Guardar Cambios' : 'Guardar Empresa'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setCompanySection('sii')}
                            className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-6 py-2 rounded-lg transition-colors text-xs flex items-center gap-1.5"
                          >
                            <span>Siguiente: Credenciales SII</span>
                            <Key className="w-3.5 h-3.5" />
                            <span>&rarr;</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {companySection === 'sii' && (
                    <div className="space-y-4 animate-fadeIn">
                      <div className="p-3.5 bg-amber-50 rounded-xl border border-amber-200 flex items-start gap-3">
                        <div className="p-2 bg-amber-500 text-white rounded-lg shrink-0 mt-0.5 shadow-xs">
                          <Key className="w-5 h-5" />
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-amber-950">Acceso Oficial al SII y Facturación DTE</h4>
                          <p className="text-xs text-amber-800 leading-relaxed mt-0.5">
                            Ingresa las credenciales tributarias del Representante Legal o de la Empresa y el Certificado Digital para sincronizar compras/ventas (RCV), consultar folios y emitir documentos tributarios electrónicos en vivo.
                          </p>
                        </div>
                      </div>

                      <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-4 shadow-xs">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              RUT Representante Legal (SII) *
                            </label>
                            <input
                              type="text"
                              value={companyFormData.rutRepresentanteSii || companyFormData.legalRepRut}
                              onChange={(e) => setCompanyFormData(prev => ({ ...prev, rutRepresentanteSii: formatRut(e.target.value) }))}
                              onBlur={(e) => setCompanyFormData(prev => ({ ...prev, rutRepresentanteSii: formatRut(e.target.value) }))}
                              placeholder="Ej. 12.345.678-9"
                              className="w-full border border-slate-300 rounded-lg p-2.5 text-sm font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                            />
                            <p className="text-[11px] text-slate-500 mt-1">RUT personal del titular o apoderado ante el SII.</p>
                          </div>

                          <div>
                            <div className="flex justify-between items-center mb-1">
                              <label className="text-xs font-bold text-slate-700">
                                Clave Tributaria SII Rep. Legal *
                              </label>
                              <button
                                type="button"
                                onClick={() => setShowRepPass(!showRepPass)}
                                className="text-[11px] text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1"
                              >
                                {showRepPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                <span>{showRepPass ? 'Ocultar' : 'Mostrar'}</span>
                              </button>
                            </div>
                            <div className="relative">
                              <input
                                type={showRepPass ? 'text' : 'password'}
                                value={companyFormData.claveRepLegalSii}
                                onChange={(e) => setCompanyFormData(prev => ({ ...prev, claveRepLegalSii: e.target.value }))}
                                placeholder={claveGuardada('rep') ? 'Guardada en el servidor. Escribe una nueva solo para cambiarla' : 'Clave secreta SII (sii.cl)'}
                                className="w-full border border-slate-300 rounded-lg p-2.5 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none font-mono"
                              />
                            </div>
                            <p className="text-[11px] text-slate-500 mt-1">Clave de acceso al portal del SII para consulta de RCV y DTE.</p>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                          <div>
                            <div className="flex justify-between items-center mb-1">
                              <label className="text-xs font-bold text-slate-700">
                                Clave SII Empresa / Sociedad (Opcional)
                              </label>
                              <button
                                type="button"
                                onClick={() => setShowCompPass(!showCompPass)}
                                className="text-[11px] text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1"
                              >
                                {showCompPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                <span>{showCompPass ? 'Ocultar' : 'Mostrar'}</span>
                              </button>
                            </div>
                            <input
                              type={showCompPass ? 'text' : 'password'}
                              value={companyFormData.claveEmpresaSii}
                              onChange={(e) => setCompanyFormData(prev => ({ ...prev, claveEmpresaSii: e.target.value }))}
                              placeholder={claveGuardada('empresa') ? 'Guardada en el servidor. Escribe una nueva solo para cambiarla' : 'Clave tributaria del RUT empresa'}
                              className="w-full border border-slate-300 rounded-lg p-2.5 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none font-mono"
                            />
                            <p className="text-[11px] text-slate-500 mt-1">Para sociedades que cuenten con clave directa ante el SII.</p>
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Ambiente de Operación SII
                            </label>
                            <select
                              value={companyFormData.ambiente}
                              onChange={(e) => setCompanyFormData(prev => ({ ...prev, ambiente: e.target.value as any }))}
                              className="w-full border border-slate-300 rounded-lg p-2.5 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white font-medium"
                            >
                              <option value="Producción"> Producción Oficial (Emisión Real SII)</option>
                              <option value="Certificación"> Certificación / Pruebas (Sandbox SII)</option>
                            </select>
                            <p className="text-[11px] text-slate-500 mt-1">Selecciona Producción para sincronización real de libros y DTE.</p>
                          </div>
                        </div>
                      </div>

                      {/* Certificado Digital Section */}
                      <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <FileText className="w-4 h-4 text-indigo-600" />
                            <h4 className="text-xs font-bold text-slate-900">
                              Certificado Digital de Firma Electrónica (.pfx / .p12)
                            </h4>
                          </div>
                          {companyFormData.hasCertificadoDigital ? (
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold border border-emerald-300 flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Certificado Cargado
                            </span>
                          ) : (
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-medium">
                              Sin Certificado
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              Cargar Archivo .PFX o .P12
                            </label>
                            <input
                              type="file"
                              accept=".pfx,.p12"
                              onChange={handleUploadCompanyPfx}
                              className="w-full text-xs text-slate-500 file:mr-2 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 border border-slate-200 bg-white rounded-lg p-1.5"
                            />
                            {companyFormData.certificadoNombre && (
                              <p className="text-[11px] text-indigo-700 font-mono mt-1 font-medium truncate">
                                 {companyFormData.certificadoNombre}
                              </p>
                            )}
                          </div>

                          <div>
                            <div className="flex justify-between items-center mb-1">
                              <label className="text-xs font-medium text-slate-700">
                                Clave del Certificado Digital
                              </label>
                              <button
                                type="button"
                                onClick={() => setShowCertPass(!showCertPass)}
                                className="text-[11px] text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1"
                              >
                                {showCertPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                <span>{showCertPass ? 'Ocultar' : 'Mostrar'}</span>
                              </button>
                            </div>
                            <input
                              type={showCertPass ? 'text' : 'password'}
                              value={companyFormData.claveCertificadoDigital}
                              onChange={(e) => setCompanyFormData(prev => ({ ...prev, claveCertificadoDigital: e.target.value }))}
                              placeholder={claveGuardada('cert') ? 'Guardada en el servidor. Escribe una nueva solo para cambiarla' : 'Clave de la firma digital'}
                              className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none font-mono bg-white"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex justify-between items-center pt-4 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => setCompanySection('legal')}
                          className="border border-slate-300 text-slate-700 font-medium px-5 py-2 rounded-lg hover:bg-slate-50 transition-colors text-xs"
                        >
                          &larr; Anterior
                        </button>
                        <div className="flex items-center gap-3">
                          <button
                            type="submit"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium px-5 py-2 rounded-lg transition-colors shadow-xs text-xs"
                          >
                            {editingCompany ? 'Guardar Cambios' : 'Guardar Empresa'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setCompanySection('assigned')}
                            className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-6 py-2 rounded-lg transition-colors text-xs"
                          >
                            Siguiente: Personal Asignado &rarr;
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {companySection === 'assigned' && (
                    <div className="space-y-4 animate-fadeIn">
                      <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                        <div className="flex items-center gap-2">
                          <Users className="w-5 h-5 text-indigo-600" />
                          <h4 className="text-sm font-bold text-slate-900">
                            Contadores, analistas y observadores de esta empresa
                          </h4>
                        </div>
                        <p className="text-xs text-slate-500">
                          Marca quién puede entrar a <strong>{companyFormData.name || 'esta empresa'}</strong>. Los contadores y analistas operan la contabilidad; los observadores (clientes) solo ven informes y no pueden modificar nada.
                        </p>

                        {users.filter(u => u.role === UserRole.ACCOUNTANT || u.role === UserRole.ANALYST || u.role === UserRole.OBSERVER).length === 0 ? (
                          <div className="p-4 text-center bg-white rounded-lg border border-slate-200 text-xs text-slate-500 italic">
                            No hay contadores, analistas ni observadores registrados en este estudio. Puedes crearlos en la pestaña "Contadores y Usuarios".
                          </div>
                        ) : (
                          <div className="space-y-2 max-h-60 overflow-y-auto bg-white p-3 rounded-lg border border-slate-200">
                            {users.filter(u => u.role === UserRole.ACCOUNTANT || u.role === UserRole.ANALYST || u.role === UserRole.OBSERVER).map(u => {
                              const isChecked = (companyFormData.assignedAccountantIds || []).includes(u.id);
                              return (
                                <label key={u.id} className="flex items-center justify-between p-2.5 rounded-lg border border-slate-100 hover:bg-slate-50 cursor-pointer transition-colors">
                                  <div className="flex items-center gap-3">
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={(e) => {
                                        const checked = e.target.checked;
                                        setCompanyFormData(prev => {
                                          const current = prev.assignedAccountantIds || [];
                                          const updated = checked
                                            ? [...current, u.id]
                                            : current.filter(id => id !== u.id);
                                          return { ...prev, assignedAccountantIds: updated };
                                        });
                                      }}
                                      className="w-4 h-4 text-indigo-600 rounded focus:ring-indigo-500 cursor-pointer"
                                    />
                                    <div>
                                      <p className="text-xs font-bold text-slate-900">{u.name}</p>
                                      <p className="text-[11px] text-slate-500">{u.email}</p>
                                    </div>
                                  </div>
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${u.role === UserRole.ANALYST ? 'bg-amber-100 text-amber-800 border border-amber-200' : u.role === UserRole.OBSERVER ? 'bg-sky-100 text-sky-800 border border-sky-300' : 'bg-indigo-100 text-indigo-800 border border-indigo-200'}`}>
                                    {u.role === UserRole.ANALYST ? 'Analista' : u.role === UserRole.OBSERVER ? 'Observador' : 'Contador'}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="flex justify-between items-center pt-4 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => setCompanySection('sii')}
                          className="border border-slate-300 text-slate-700 font-medium px-6 py-2.5 rounded-lg hover:bg-slate-50 transition-colors text-xs"
                        >
                          &larr; Anterior
                        </button>
                        <button
                          type="submit"
                          className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-8 py-2.5 rounded-lg transition-colors shadow-sm flex items-center gap-2 text-xs"
                        >
                          <span>{editingCompany ? 'Guardar Cambios de Empresa' : 'Registrar Empresa Cliente'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </form>
              </div>

            </div>
          )}

          {activeTab === 'assignments' && (
            <div className="space-y-5">
              <form onSubmit={handleSaveAssignment} className="bg-white p-5 rounded-lg border border-slate-200 shadow-sm space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900" title="Sirve para contadores, analistas y observadores. Un observador solo verá las empresas que le asignes aquí.">Asignar una empresa a un usuario</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
                  <label className="text-xs font-semibold text-slate-600 space-y-1 block">
                    <span>Usuario</span>
                    <select name="userId" defaultValue="" className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs bg-white">
                      <option value="" disabled>Elige un usuario…</option>
                      {users.filter(u => u.role === UserRole.ACCOUNTANT || u.role === UserRole.ANALYST || u.role === UserRole.OBSERVER).map(u => (
                        <option key={u.id} value={u.id}>{u.name} · {u.role === UserRole.OBSERVER ? 'Observador' : u.role === UserRole.ANALYST ? 'Analista' : 'Contador'} · {u.email}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600 space-y-1 block">
                    <span>Empresa</span>
                    <select name="companyId" defaultValue="" className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs bg-white">
                      <option value="" disabled>Elige una empresa…</option>
                      {companies.map(c => <option key={c.id} value={c.id}>{c.name} · {formatearRut(c.rut)}</option>)}
                    </select>
                  </label>
                  <button type="submit" className="px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold">Asignar</button>
                </div>
              </form>

              <div className="bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-slate-900 text-white text-[11px] uppercase tracking-wide">
                    <tr>
                      <th className="text-left px-3 py-2.5">Usuario</th>
                      <th className="text-left px-3 py-2.5">Perfil</th>
                      <th className="text-left px-3 py-2.5">Empresa</th>
                      <th className="text-right px-3 py-2.5 w-24">Quitar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {assignments.length === 0 && (
                      <tr><td colSpan={4} className="px-3 py-8 text-center text-slate-500 italic">Aún no hay asignaciones.</td></tr>
                    )}
                    {assignments.map(a => {
                      const u = users.find(x => x.id === a.userId);
                      const c = companies.find(x => x.id === a.companyId);
                      return (
                        <tr key={a.id} className="border-t border-slate-100 hover:bg-slate-50">
                          <td className="px-3 py-2"><p className="font-semibold text-slate-900">{u?.name || 'Usuario eliminado'}</p><p className="text-[10px] text-slate-500">{u?.email}</p></td>
                          <td className="px-3 py-2">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${u?.role === UserRole.OBSERVER ? 'bg-sky-100 text-sky-800 border-sky-300' : u?.role === UserRole.ANALYST ? 'bg-amber-100 text-amber-800 border-amber-200' : 'bg-indigo-100 text-indigo-800 border-indigo-200'}`}>
                              {u?.role === UserRole.OBSERVER ? 'Observador' : u?.role === UserRole.ANALYST ? 'Analista' : 'Contador'}
                            </span>
                          </td>
                          <td className="px-3 py-2"><p className="font-semibold text-slate-900">{c?.name || 'Empresa eliminada'}</p><p className="text-[10px] font-mono text-slate-500">{formatearRut(c?.rut)}</p></td>
                          <td className="px-3 py-2 text-right"><button type="button" onClick={() => handleDeleteAssignment(a.id)} className="text-red-600 hover:text-red-800 font-semibold">Quitar</button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'demoPurge' && (
            <div className="space-y-6">
              {/* Card Destacada: Sociedad de Demostración 2026 */}
              <div className="bg-amber-500/10 p-6 rounded-3xl border border-amber-300 shadow-sm space-y-4">
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-amber-500 text-white">
                        Sociedad Demo Exclusiva
                      </span>
                      <span className="text-xs font-mono font-bold text-amber-900">
                        RUT: 77.654.321-K
                      </span>
                    </div>
                    <h3 className="text-xl font-black text-slate-900" title="Diseñada especialmente para realizar demostraciones comerciales de alto nivel a potenciales clientes. Contiene 10 transacciones diarias por todo 2026 (ventas, compras, honorarios, gastos), nómina de 10 trabajadores con cálculo de Impuesto Único de Segunda Categoría (IUSC), cartolas bancarias 100% conciliables, formularios de IVA F29 mensuales, declaraciones juradas de renta, F.22 y RLI.">
                      FERRETERIA DON ALI KT LTDA (Ejercicio 2026)
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowDemoFerreteriaModal(true)}
                    className="px-6 py-3 bg-amber-500 hover:bg-amber-600 text-white font-bold text-sm rounded-2xl shadow-lg shadow-orange-500/25 transition-all flex items-center gap-2 cursor-pointer shrink-0"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Cargar / Resetear Demo 2026</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                  <div className="bg-white/80 backdrop-blur-xs p-3 rounded-xl border border-amber-200/80">
                    <p className="text-[10px] font-bold text-slate-500 uppercase">Transacciones Diarias</p>
                    <p className="text-sm font-black text-slate-800">10 / día (3.650 año)</p>
                  </div>
                  <div className="bg-white/80 backdrop-blur-xs p-3 rounded-xl border border-amber-200/80">
                    <p className="text-[10px] font-bold text-slate-500 uppercase">Trabajadores Activos</p>
                    <p className="text-sm font-black text-slate-800">10 con IUSC</p>
                  </div>
                  <div className="bg-white/80 backdrop-blur-xs p-3 rounded-xl border border-amber-200/80">
                    <p className="text-[10px] font-bold text-slate-500 uppercase">Conciliación Bancaria</p>
                    <p className="text-sm font-black text-slate-800">12 meses (100%)</p>
                  </div>
                  <div className="bg-white/80 backdrop-blur-xs p-3 rounded-xl border border-amber-200/80">
                    <p className="text-[10px] font-bold text-slate-500 uppercase">Impuestos & Renta</p>
                    <p className="text-sm font-black text-slate-800">F29, DDJJ, RLI, F22</p>
                  </div>
                </div>
              </div>

              {/* Panel de Purga de Datos de Prueba */}
              <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center font-bold text-base border border-rose-100">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900" title="Elimina únicamente los documentos contables y transaccionales del estudio de prueba para reiniciar el ambiente sin tocar empresas ni usuarios.">
                      Purga Segura de Datos de Demostración
                    </h3>
                  </div>
                </div>

                {testPurgeSuccessMessage && (
                  <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-medium">
                    {testPurgeSuccessMessage}
                  </div>
                )}
                {testPurgeErrorMessage && (
                  <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 font-medium">
                    {testPurgeErrorMessage}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Empresa Objetivo a Purgar:
                    </label>
                    <select
                      value={testPurgeTargetCompanyId}
                      onChange={(e) => setTestPurgeTargetCompanyId(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs font-semibold focus:ring-2 focus:ring-rose-500"
                    >
                      <option value="ALL">Todas las empresas del Estudio de Prueba</option>
                      {companies.map(c => (
                        <option key={c.id} value={c.id}>{c.name} ({c.rut})</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Confirmación de Seguridad (Escribe <span className="font-mono text-rose-600">PURGAR_DEMO</span>):
                    </label>
                    <input
                      type="text"
                      value={testPurgeConfirmation}
                      onChange={(e) => setTestPurgeConfirmation(e.target.value)}
                      placeholder="PURGAR_DEMO"
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs font-mono font-bold uppercase focus:ring-2 focus:ring-rose-500"
                    >
                    </input>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={handleExecuteTestPurge}
                    disabled={isTestPurging || testPurgeConfirmation.trim().toUpperCase() !== 'PURGAR_DEMO'}
                    className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 text-white font-bold text-xs rounded-xl transition-all flex items-center gap-2 cursor-pointer shadow-sm"
                  >
                    {isTestPurging ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Purgando datos de prueba...</span>
                      </>
                    ) : (
                      <>
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Ejecutar Purga de Prueba</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
        </div>
        </div>
        )}
        </>
      )}

      {/* Modal de Demostración FERRETERIA DON ALI KT LTDA */}
      <DemoFerreteriaManagerModal
        isOpen={showDemoFerreteriaModal}
        onClose={() => setShowDemoFerreteriaModal(false)}
        studyId={studyId}
        currentCompany={companies.find(c => isDemoFerreteriaCompany(c)) || selectedCompanyForAccounting}
        userEmail={currentUserEmail || undefined}
        userId={currentUserId || undefined}
        onSuccess={() => {
          fetchData();
        }}
      />
    </div>
  );
}
