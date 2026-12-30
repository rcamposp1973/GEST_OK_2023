import React, { useEffect, useState } from 'react';
import type { Company } from '../types';
import { formatearRut } from '../utils/rutFormato';
import { guardarContador, guardarRepresentante, leerRepresentante, proponerContador, revisarFirmantes, rutValido, type Firmante } from '../utils/firmantes';
import { borrarMiFirma, firmaCorresponde, guardarMiFirma, leerMiFirma, type MiFirma } from '../servicios/miFirma';
import { logAuditEvent } from '../utils/auditLogger';
import MiFirmaPanel from './MiFirmaPanel';

export interface FirmasDocumento { representante: Firmante; contador: Firmante; imagen?: string }

/**
 * Firmas de un documento: quiénes firman (nombre y RUT) y la firma del contador, que parte SIEMPRE apagada:
 * cada documento se firma solo si el usuario lo autoriza. Lo usan todos los informes que se firman.
 */
export function useFirmas(company: Company, abierto: boolean, documento: string) {
  const vacio: Firmante = { nombre: '', rut: '' };
  const [contador, setContador] = useState<Firmante>(vacio);
  const [representante, setRepresentante] = useState<Firmante>(vacio);
  const [miFirma, setMiFirma] = useState<MiFirma | null>(null);
  const [firmar, setFirmar] = useState(false);
  const [panel, setPanel] = useState(false);
  const studyId = company.studyId;

  useEffect(() => {
    setFirmar(false); setPanel(false);
    if (!abierto) return;
    let vigente = true;
    setRepresentante(leerRepresentante(company));
    leerMiFirma().then(f => { if (vigente) setMiFirma(f); }).catch(() => { if (vigente) setMiFirma(null); });
    proponerContador(studyId).then(c => { if (vigente) setContador(c); });
    return () => { vigente = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, studyId, company.id, documento]);

  const imagen = firmar && firmaCorresponde(miFirma, contador.rut) ? miFirma!.imagen : undefined;
  const firmas: FirmasDocumento = { representante, contador, imagen };
  const cambiarContador = (f: Firmante) => { setContador(f); guardarContador(studyId, f); };
  const cambiarRepresentante = (f: Firmante) => { setRepresentante(f); guardarRepresentante(company, f); };

  /** Pregunta lo que falta. false = no generar. */
  const listas = (): boolean => {
    const { faltan, malos } = revisarFirmantes(representante, contador);
    if (malos.length) { alert(`Revisa antes de generar el documento: ${malos.join(' y ')} no es válido.`); return false; }
    return !faltan.length || window.confirm(`Falta: ${faltan.join(', ')}.\n\nPuedes escribirlo arriba, en "Quiénes firman".\n\n¿Generar el documento igual, con ese espacio en blanco?`);
  };
  const registrarUso = () => {
    if (imagen) logAuditEvent({ studyId, companyId: company.id, companyName: company.name, action: 'EXPORTAR', module: 'REPORTES_ANALITICOS', details: `${documento} de ${company.name} emitido con la firma de ${contador.nombre}, RUT ${contador.rut}` });
  };
  const abrirPanel = () => {
    if (!contador.nombre.trim() || !rutValido(contador.rut)) { alert('Primero escribe el nombre y el RUT del contador: la firma queda asociada a ese RUT.'); return; }
    setPanel(true);
  };
  const eliminar = async () => {
    if (!window.confirm('¿Eliminar tu firma guardada?')) return;
    try { await borrarMiFirma(); setMiFirma(null); setFirmar(false); } catch (e: any) { alert('No se pudo eliminar: ' + (e?.message || e)); }
  };
  const borde = (mal: boolean) => (mal ? 'border-amber-400 bg-amber-50' : 'border-slate-300');

  const barra = (<>
    <div className="px-6 py-2.5 border-b border-slate-200 bg-white flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-700">
      <span className="font-semibold text-slate-900">Quiénes firman</span>
      {([['Representante legal', representante, cambiarRepresentante], ['Contador', contador, cambiarContador]] as const).map(([quien, f, cambiar]) => (
        <div key={quien} className="flex flex-wrap items-center gap-2">
          <span>{quien}</span>
          <input value={f.nombre} onChange={e => cambiar({ ...f, nombre: e.target.value })} placeholder="Escribe el nombre" aria-label={`Nombre: ${quien}`}
            className={`border rounded-lg px-2.5 py-1.5 w-52 max-w-full ${borde(!f.nombre.trim() || f.nombre.includes('@'))}`} />
          <input value={f.rut} onChange={e => cambiar({ ...f, rut: e.target.value })} onBlur={() => cambiar({ ...f, rut: String(formatearRut(f.rut.trim())) })}
            placeholder="Escribe el RUT" aria-label={`RUT: ${quien}`} className={`border rounded-lg px-2.5 py-1.5 w-32 font-mono ${borde(!rutValido(f.rut))}`} />
          {f.rut.trim() && !rutValido(f.rut) && <span className="text-rose-700">RUT no válido</span>}
        </div>
      ))}
    </div>
    <div className="px-6 py-2 border-b border-slate-200 bg-white flex flex-wrap items-center gap-3 text-xs text-slate-700">
      {miFirma ? (<>
        <label className="flex items-center gap-2 font-semibold cursor-pointer">
          <input type="checkbox" checked={!!imagen} onChange={e => {
            if (e.target.checked && !firmaCorresponde(miFirma, contador.rut)) { alert(`Tu firma está asociada al RUT ${miFirma.rut} y el contador indicado tiene otro. Solo puedes firmar como tú mismo.`); return; }
            setFirmar(e.target.checked);
          }} />
          Firmar este documento con mi firma
        </label>
        <img src={miFirma.imagen} alt="Mi firma guardada" className="h-8 max-w-[110px] object-contain" />
        <button type="button" onClick={abrirPanel} className="text-indigo-700 hover:underline">Cambiar</button>
        <button type="button" onClick={eliminar} className="text-rose-700 hover:underline">Eliminar</button>
      </>) : (
        <button type="button" onClick={abrirPanel} className="px-3 py-1.5 border border-indigo-300 text-indigo-700 hover:bg-indigo-50 font-semibold rounded-lg">Agregar mi firma</button>
      )}
    </div>
    {panel && <MiFirmaPanel onCancelar={() => setPanel(false)} onGuardar={async png => { setMiFirma(await guardarMiFirma(png, String(formatearRut(contador.rut)))); setFirmar(false); setPanel(false); }} />}
  </>);
  return { firmas, barra, listas, registrarUso };
}
