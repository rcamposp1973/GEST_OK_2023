import { formatearRut } from '../utils/rutFormato';
import React, { useEffect, useState, useMemo } from 'react';
import { 
  FileText, Download, CheckCircle2, AlertTriangle, 
  Building2, Users, FileSpreadsheet, ShieldCheck, Sparkles, HelpCircle,
  Printer, Award, ArrowUpRight
} from 'lucide-react';
import { Company, Employee, PayrollSlip, ChartOfAccount, RCVDocument, Voucher } from '../types';
import CertificadosOficialesSiiModal from './CertificadosOficialesSiiModal';
import CuadraturaRetencionesView from './CuadraturaRetencionesView';
import { Dj1887Panel, Dj1879Panel, FactoresEditor, useFactores } from './DdjjRentaPaneles';
import { Dj1887Motor, Dj1879Motor } from './DdjjMotorPaneles';
import { Dj1835Motor } from './DdjjArriendos';
import { Dj1948Motor } from './DdjjRetiros';
import { Dj1909Motor } from './DdjjRechazados';
import { Dj1947Motor } from './DdjjTransparente';
import { Dj1943Motor } from './DdjjPresunta';
import { DdjjResumen } from './DdjjResumen';
import { aplicaDj, VERSIONES, type RegimenDj } from '../ddjj';
import { regimenRes19 } from '../utils/res19/exigibilidad';
import { calcularDj1887, calcularDj1879 } from '../utils/ddjjRenta';

interface DeclaracionesJuradasViewProps {
  studyId?: string;
  company: Company;
  employees: Employee[];
  savedSlips?: PayrollSlip[];
  rcvDocuments?: RCVDocument[];
  accounts: ChartOfAccount[];
  vouchers?: Voucher[];
}

export const DeclaracionesJuradasView: React.FC<DeclaracionesJuradasViewProps> = ({
  studyId,
  company,
  employees = [],
  savedSlips = [],
  rcvDocuments = [],
  accounts = [],
  vouchers = []
}) => {
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getMonth() >= 9 ? new Date().getFullYear() : new Date().getFullYear() - 1); // Año Comercial (AT = año + 1)
  const fact = useFactores(company, selectedYear);
  // Desde el AT 2027 se usa el motor nuevo; los años anteriores quedan con el cálculo que ya tenían
  const conMotor = !!VERSIONES[selectedYear + 1];
  const factoresConfirmados = fact.oficial || fact.guardados;
  const [activeDjTab, setActiveDjTab] = useState<'RESUMEN' | 'DJ_1887' | 'DJ_1879' | 'DJ_1835' | 'DJ_1948' | 'DJ_1909' | 'DJ_1947' | 'DJ_1943' | 'DJ_1847' | 'CUADRATURA'>('RESUMEN');
  // Solo se muestran las DDJJ del régimen de la empresa
  const regimenDe = (x?: string): RegimenDj | null => { const r = regimenRes19(x); return r === 'SIN_DEFINIR' ? null : r; };
  const [regimen, setRegimen] = useState<RegimenDj | null>(() => regimenDe(company.regimenTributario));
  useEffect(() => { setRegimen(regimenDe(company.regimenTributario)); setActiveDjTab('RESUMEN'); }, [company.id, company.regimenTributario]);
  const de1948 = conMotor && (regimen === '14A' || regimen === '14D3') ? regimen : null;
  const ve1947 = conMotor && regimen === '14D8';
  const ve1943 = conMotor && regimen === 'PRESUNTA';
  const ve1847 = aplicaDj('1847', regimen);
  useEffect(() => { if (((activeDjTab === 'DJ_1948' || activeDjTab === 'DJ_1909') && !de1948) || (activeDjTab === 'DJ_1947' && !ve1947) || (activeDjTab === 'DJ_1943' && !ve1943) || (activeDjTab === 'DJ_1847' && !ve1847)) setActiveDjTab('RESUMEN'); }, [activeDjTab, de1948, ve1947, ve1943, ve1847]);

  // Modal de Certificados Oficiales SII
  const [showCertModal, setShowCertModal] = useState<boolean>(false);
  const [certModalType, setCertModalType] = useState<'CERT_6_SUELDOS' | 'CERT_2_HONORARIOS'>('CERT_6_SUELDOS');

  // Conteos para las pestañas (los cálculos completos están en utils/ddjjRenta)
  const n1887 = useMemo(() => calcularDj1887(savedSlips, employees, selectedYear, fact.factores).filas.length, [savedSlips, employees, selectedYear, fact.factores]);
  const n1879 = useMemo(() => calcularDj1879(rcvDocuments, selectedYear, fact.factores).filas.length, [rcvDocuments, selectedYear, fact.factores]);

  // Abrir Certificados
  const handleOpenCertificados = (type: 'CERT_6_SUELDOS' | 'CERT_2_HONORARIOS') => {
    setCertModalType(type);
    setShowCertModal(true);
  };

  return (
    <div className="space-y-6">
      {/* HEADER BANNER OFICIAL */}
      <div className="bg-amber-950 p-6 rounded-2xl text-white shadow-xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-amber-400" />
            <h2 className="text-xl font-black tracking-tight">
              Módulo de Declaraciones Juradas Anuales SII (DDJJ Operación Renta)
            </h2>
          </div>
          <p className="text-xs text-slate-300 mt-1">
            Confección de declaraciones juradas oficiales según el régimen de la empresa, y emisión de certificados legales para trabajadores y profesionales
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 bg-white/10 px-3 py-1.5 rounded-xl border border-white/20">
            <label className="text-xs font-bold text-slate-200">Año Comercial:</label>
            <select
              value={selectedYear}
              onChange={e => setSelectedYear(Number(e.target.value))}
              className="bg-transparent font-extrabold text-white focus:outline-hidden cursor-pointer text-xs"
            >
              {[0, 1, 2, 3].map(d => new Date().getFullYear() - d).map(y => (
                <option key={y} value={y} className="text-slate-900">{y} (AT {y + 1})</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* TABS DE DDJJ */}
      <div className="flex border-b border-slate-200 gap-2 overflow-x-auto whitespace-nowrap">
        <button
          onClick={() => setActiveDjTab('RESUMEN')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer ${
            activeDjTab === 'RESUMEN' ? 'border-slate-900 text-slate-900 font-extrabold' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Las de esta empresa
        </button>
        <button
          onClick={() => setActiveDjTab('CUADRATURA')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer ${
            activeDjTab === 'CUADRATURA' ? 'border-slate-900 text-slate-900 font-extrabold' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Cuadratura 1887 / 1879
        </button>
        <button
          onClick={() => setActiveDjTab('DJ_1887')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
            activeDjTab === 'DJ_1887' ? 'border-indigo-600 text-indigo-950 font-extrabold' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <FileText className="w-4 h-4 text-indigo-600" />
          <span>DJ 1887 - Sueldos y Remuneraciones</span>
          <span className="text-[10px] bg-indigo-100 text-indigo-800 px-1.5 py-0.2 rounded-full font-bold">
            {n1887}
          </span>
        </button>

        <button
          onClick={() => setActiveDjTab('DJ_1879')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
            activeDjTab === 'DJ_1879' ? 'border-amber-600 text-amber-950 font-extrabold' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Award className="w-4 h-4 text-amber-600" />
          <span>DJ 1879 - Retenciones de Honorarios</span>
          <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded-full font-bold">
            {n1879}
          </span>
        </button>

        {conMotor && <button
          onClick={() => setActiveDjTab('DJ_1835')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
            activeDjTab === 'DJ_1835' ? 'border-sky-600 text-sky-950 font-extrabold' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Building2 className="w-4 h-4 text-sky-600" />
          <span>DJ 1835 - Arriendos</span>
        </button>}

        {de1948 && <button
          onClick={() => setActiveDjTab('DJ_1948')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
            activeDjTab === 'DJ_1948' ? 'border-violet-600 text-violet-950 font-extrabold' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-4 h-4 text-violet-600" />
          <span>DJ 1948 - Retiros y dividendos</span>
        </button>}

        {de1948 && <button
          onClick={() => setActiveDjTab('DJ_1909')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
            activeDjTab === 'DJ_1909' ? 'border-violet-600 text-violet-950 font-extrabold' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-4 h-4 text-violet-600" />
          <span>DJ 1909 - Gastos rechazados</span>
        </button>}

        {ve1947 && <button
          onClick={() => setActiveDjTab('DJ_1947')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
            activeDjTab === 'DJ_1947' ? 'border-violet-600 text-violet-950 font-extrabold' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-4 h-4 text-violet-600" />
          <span>DJ 1947 - Propietarios</span>
        </button>}

        {ve1943 && <button
          onClick={() => setActiveDjTab('DJ_1943')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
            activeDjTab === 'DJ_1943' ? 'border-violet-600 text-violet-950 font-extrabold' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-4 h-4 text-violet-600" />
          <span>DJ 1943 - Renta presunta</span>
        </button>}

        {ve1847 && <button
          onClick={() => setActiveDjTab('DJ_1847')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
            activeDjTab === 'DJ_1847' ? 'border-emerald-600 text-emerald-950 font-extrabold' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
          <span>DJ 1847 - Balance 8 Columnas e Inventario</span>
        </button>}
      </div>

      {/* ========================================================================= */}
      {activeDjTab === 'RESUMEN' && <DdjjResumen company={company} regimen={regimen} onRegimen={r => setRegimen(r)} onAbrir={dj => setActiveDjTab(`DJ_${dj}` as 'DJ_1887')} />}
      {activeDjTab === 'DJ_1948' && de1948 && <Dj1948Motor company={company} anio={selectedYear} regimen={de1948} factores={fact.factores} factoresConfirmados={factoresConfirmados} vouchers={vouchers} accounts={accounts} />}
      {activeDjTab === 'DJ_1909' && de1948 && <Dj1909Motor company={company} anio={selectedYear} vouchers={vouchers} accounts={accounts} />}
      {activeDjTab === 'DJ_1943' && ve1943 && <Dj1943Motor company={company} anio={selectedYear} vouchers={vouchers} accounts={accounts} />}
      {activeDjTab === 'DJ_1947' && ve1947 && <Dj1947Motor company={company} anio={selectedYear} vouchers={vouchers} accounts={accounts} />}
      {activeDjTab === 'CUADRATURA' && (
        <CuadraturaRetencionesView
          studyId={studyId} company={company} anio={selectedYear}
          savedSlips={savedSlips} rcvDocuments={rcvDocuments} vouchers={vouchers} accounts={accounts}
        />
      )}

      {/* CONTENIDO TAB DJ 1887 (SUELDOS Y REMUNERACIONES) */}
      {/* ========================================================================= */}
      {(activeDjTab === 'DJ_1887' || activeDjTab === 'DJ_1879' || ((activeDjTab === 'DJ_1835' || activeDjTab === 'DJ_1948') && conMotor)) && (
        <FactoresEditor company={company} anio={selectedYear} factores={fact.factores} setFactores={fact.setFactores} propuesta={fact.propuesta} guardados={fact.guardados} oficial={fact.oficial} />
      )}
      {activeDjTab === 'DJ_1835' && (conMotor
        ? <Dj1835Motor company={company} anio={selectedYear} factores={fact.factores} factoresConfirmados={factoresConfirmados} vouchers={vouchers} accounts={accounts} />
        : <p className="bg-white border border-slate-200 rounded-xl p-4 text-xs text-slate-700">La DJ 1835 está disponible desde el año comercial 2026.</p>)}
      {activeDjTab === 'DJ_1887' && conMotor && (
        <Dj1887Motor company={company} anio={selectedYear} slips={savedSlips} employees={employees} factores={fact.factores} factoresConfirmados={factoresConfirmados} />
      )}
      {activeDjTab === 'DJ_1887' && !conMotor && (
        <Dj1887Panel company={company} anio={selectedYear} slips={savedSlips} employees={employees} factores={fact.factores} />
      )}
      {/* ========================================================================= */}
      {/* CONTENIDO TAB DJ 1879 (HONORARIOS Y RETENCIONES) */}
      {/* ========================================================================= */}
      {activeDjTab === 'DJ_1879' && conMotor && (
        <Dj1879Motor company={company} anio={selectedYear} rcv={rcvDocuments} factores={fact.factores} factoresConfirmados={factoresConfirmados} />
      )}
      {activeDjTab === 'DJ_1879' && !conMotor && (
        <Dj1879Panel company={company} anio={selectedYear} rcv={rcvDocuments} factores={fact.factores} />
      )}
      {/* ========================================================================= */}
      {/* CONTENIDO TAB DJ 1847 (BALANCE 8 COLUMNAS E INVENTARIO) */}
      {/* ========================================================================= */}
      {activeDjTab === 'DJ_1847' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-xs">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 border-b border-slate-100 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm text-slate-900">
                  DJ 1847 - Balance de 8 Columnas e Inventario para la Renta
                </h3>
                <span className="text-[10px] bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded font-bold border border-emerald-200">
                  Art. 14 LIR
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Declaración Anual del Balance Tributario consolidado al 31 de Diciembre del ejercicio {selectedYear}
              </p>
            </div>
          </div>

          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Balance General Consolidado para Declaración Jurada 1847</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              La Declaración Jurada N° 1847 se nutre automáticamente del <strong>Balance de 8 Columnas</strong> generado por el motor de centralización contable. Todas las cuentas de activo, pasivo, patrimonio, resultado y activo fijo se encuentran calculadas para su reporte anual ante el SII.
            </p>
          </div>
        </div>
      )}

      {/* MODAL OFICIAL DE EMISIÓN DE CERTIFICADOS SII */}
      <CertificadosOficialesSiiModal
        isOpen={showCertModal}
        onClose={() => setShowCertModal(false)}
        company={company}
        employees={employees}
        savedSlips={savedSlips}
        rcvDocuments={rcvDocuments}
        accounts={accounts}
        initialCertificateType={certModalType}
        initialYear={selectedYear}
      />
    </div>
  );
};

export default DeclaracionesJuradasView;
