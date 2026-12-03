import { formatearRut } from '../utils/rutFormato';
import React, { useState, useMemo } from 'react';
import { 
  FileText, Download, CheckCircle2, AlertTriangle, 
  Building2, Users, FileSpreadsheet, ShieldCheck, Sparkles, HelpCircle,
  Printer, Award, ArrowUpRight
} from 'lucide-react';
import { Company, Employee, PayrollSlip, ChartOfAccount, RCVDocument, Voucher } from '../types';
import * as XLSX from 'xlsx';
import CertificadosOficialesSiiModal from './CertificadosOficialesSiiModal';
import CuadraturaRetencionesView from './CuadraturaRetencionesView';
import { Dj1887Panel, Dj1879Panel, FactoresEditor, useFactores } from './DdjjRentaPaneles';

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
  const [activeDjTab, setActiveDjTab] = useState<'DJ_1887' | 'DJ_1879' | 'DJ_1847' | 'CUADRATURA'>('CUADRATURA');

  // Modal de Certificados Oficiales SII
  const [showCertModal, setShowCertModal] = useState<boolean>(false);
  const [certModalType, setCertModalType] = useState<'CERT_6_SUELDOS' | 'CERT_2_HONORARIOS'>('CERT_6_SUELDOS');

  // =========================================================================
  // 1. PROCESAMIENTO DJ 1887 (Sueldos y Remuneraciones Art. 42 N° 1)
  // =========================================================================
  const dj1887Data = useMemo(() => {
    return employees.map(emp => {
      // Filtrar liquidaciones del año comercial seleccionado
      const empSlips = savedSlips.filter(s => {
        const pYear = s.period ? parseInt(s.period.split('-')[0], 10) : 0;
        return pYear === selectedYear && (s.employeeId === emp.id || s.employeeRut === emp.rut);
      });

      const totalRentasAfectas = empSlips.reduce((sum, s) => sum + (s.rentaAfectaImpuesto || s.totalHaberesImponibles || s.sueldoBaseProporcional || 0), 0);
      const totalImpuestoUnico = empSlips.reduce((sum, s) => sum + (s.impuestoUnicoSegundaCategoria || 0), 0);
      const totalLeyesSociales = empSlips.reduce((sum, s) => sum + (s.totalDescuentosPrevisionales || 0), 0);
      const totalNoGravadas = empSlips.reduce((sum, s) => sum + (s.totalHaberesNoImponibles || (s.asignacionColacion || 0) + (s.asignacionMovilizacion || 0)), 0);

      return {
        rut: emp.rut,
        nombre: emp.name || emp.rut,
        cargo: emp.position || 'Colaborador',
        mesesTrabajados: empSlips.length || 12,
        rentasAfectas: totalRentasAfectas,
        impuestoUnico: totalImpuestoUnico,
        leyesSociales: totalLeyesSociales,
        noGravadas: totalNoGravadas,
        rebajaZonasExtremas: 0
      };
    });
  }, [employees, savedSlips, selectedYear]);

  const totalsDj1887 = useMemo(() => {
    return dj1887Data.reduce((acc, row) => ({
      rentasAfectas: acc.rentasAfectas + row.rentasAfectas,
      impuestoUnico: acc.impuestoUnico + row.impuestoUnico,
      leyesSociales: acc.leyesSociales + row.leyesSociales,
      noGravadas: acc.noGravadas + row.noGravadas
    }), { rentasAfectas: 0, impuestoUnico: 0, leyesSociales: 0, noGravadas: 0 });
  }, [dj1887Data]);

  // Exportar TXT Estándar SII para DJ 1887
  const handleExportDJ1887Txt = () => {
    let txt = `1887;${formatearRut(company.rut)};${selectedYear + 1};${dj1887Data.length}\n`;
    dj1887Data.forEach((row, idx) => {
      txt += `${idx + 1};${formatearRut(row.rut)};${row.rentasAfectas};${row.impuestoUnico};${row.leyesSociales};${row.noGravadas}\n`;
    });

    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `DJ1887_${company.rut.replace(/[^0-9kK]/g, '')}_AT${selectedYear + 1}.txt`;
    link.click();
  };

  // =========================================================================
  // 2. PROCESAMIENTO DJ 1879 (Retenciones de Honorarios Art. 42 N° 2)
  // =========================================================================
  const dj1879Data = useMemo(() => {
    const honDocs = rcvDocuments.filter(d => {
      const pYear = d.period ? parseInt(d.period.split('-')[0], 10) : 0;
      const isHon = d.tipoRegistro === 'Honorarios' || d.tipoDoc === 'BHE' || d.tipoDoc === '900' || d.tipoDoc === '901' || (d.nombreTipoDoc || '').toLowerCase().includes('honorario');
      return pYear === selectedYear && isHon;
    });

    const grouped: { [rut: string]: { rut: string; name: string; count: number; bruto: number; retencion: number; retPrestamo: number; liquido: number } } = {};

    honDocs.forEach(d => {
      const rut = (d.rutEmisor || 'SIN_RUT').trim();
      const name = d.razonSocialEmisor || 'Profesional Independiente';
      const bruto = d.montoTotal || d.montoExento || d.montoNeto || 0;
      const ret = d.montoRetencion || 0;
      const prestamo = (d as any).montoRetencionPrestamo || 0;
      const liq = d.montoLiquido || Math.max(0, bruto - ret - prestamo);

      if (!grouped[rut]) {
        grouped[rut] = { rut, name, count: 0, bruto: 0, retencion: 0, retPrestamo: 0, liquido: 0 };
      }
      grouped[rut].count += 1;
      grouped[rut].bruto += bruto;
      grouped[rut].retencion += ret;
      grouped[rut].retPrestamo += prestamo;
      grouped[rut].liquido += liq;
    });

    return Object.values(grouped);
  }, [rcvDocuments, selectedYear]);

  const totalsDj1879 = useMemo(() => {
    return dj1879Data.reduce((acc, row) => ({
      count: acc.count + row.count,
      bruto: acc.bruto + row.bruto,
      retencion: acc.retencion + row.retencion,
      retPrestamo: acc.retPrestamo + row.retPrestamo,
      liquido: acc.liquido + row.liquido
    }), { count: 0, bruto: 0, retencion: 0, retPrestamo: 0, liquido: 0 });
  }, [dj1879Data]);

  // Exportar TXT Estándar SII para DJ 1879
  const handleExportDJ1879Txt = () => {
    let txt = `1879;${formatearRut(company.rut)};${selectedYear + 1};${dj1879Data.length}\n`;
    dj1879Data.forEach((row, idx) => {
      txt += `${idx + 1};${formatearRut(row.rut)};${row.bruto};${row.retencion};${row.retPrestamo};${row.liquido}\n`;
    });

    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `DJ1879_${company.rut.replace(/[^0-9kK]/g, '')}_AT${selectedYear + 1}.txt`;
    link.click();
  };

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
            Confección de declaraciones juradas oficiales (DJ 1887, DJ 1879, DJ 1847) y emisión de certificados legales para trabajadores y profesionales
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
      <div className="flex border-b border-slate-200 gap-2">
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
            {dj1887Data.length}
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
            {dj1879Data.length}
          </span>
        </button>

        <button
          onClick={() => setActiveDjTab('DJ_1847')}
          className={`pb-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
            activeDjTab === 'DJ_1847' ? 'border-emerald-600 text-emerald-950 font-extrabold' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
          <span>DJ 1847 - Balance 8 Columnas e Inventario</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {activeDjTab === 'CUADRATURA' && (
        <CuadraturaRetencionesView
          studyId={studyId} company={company} anio={selectedYear}
          savedSlips={savedSlips} rcvDocuments={rcvDocuments} vouchers={vouchers} accounts={accounts}
        />
      )}

      {/* CONTENIDO TAB DJ 1887 (SUELDOS Y REMUNERACIONES) */}
      {/* ========================================================================= */}
      {(activeDjTab === 'DJ_1887' || activeDjTab === 'DJ_1879') && (
        <FactoresEditor company={company} anio={selectedYear} factores={fact.factores} setFactores={fact.setFactores} propuesta={fact.propuesta} guardados={fact.guardados} />
      )}
      {activeDjTab === 'DJ_1887' && (
        <Dj1887Panel company={company} anio={selectedYear} slips={savedSlips} employees={employees} factores={fact.factores} />
      )}
      {/* ========================================================================= */}
      {/* CONTENIDO TAB DJ 1879 (HONORARIOS Y RETENCIONES) */}
      {/* ========================================================================= */}
      {activeDjTab === 'DJ_1879' && (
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
