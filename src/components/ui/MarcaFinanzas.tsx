import React from 'react';

/** Fecha y hora en formato chileno (dd-mm-aaaa hh:mm), en hora de Chile. */
export function fechaHoraChile(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const p = new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
  const v = (t: string) => p.find(x => x.type === t)?.value || '';
  return `${v('day')}-${v('month')}-${v('year')} ${v('hour')}:${v('minute')}`;
}

/** Texto de la marca: qué revisó Finanzas y cuándo. */
export function textoMarcaFinanzas(iso: string): string {
  return `Revisado por Finanzas el ${fechaHoraChile(iso)}: período abierto, cuentas del plan de la empresa, pesos enteros y cuadre.`;
}

/**
 * Marca "✓ Finanzas": el comprobante entró (o fue modificado por última vez) a través de la solicitud de asiento,
 * es decir, pasó la revisión de Finanzas. Los comprobantes anteriores a esa regla no la llevan.
 */
export default function MarcaFinanzas({ en, grande = false }: { en?: string; grande?: boolean }) {
  if (!en) return null;
  return (
    <span
      title={textoMarcaFinanzas(en)}
      aria-label={textoMarcaFinanzas(en)}
      className={`inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 text-emerald-800 font-semibold whitespace-nowrap align-middle ${grande ? 'px-2 py-0.5 text-xs' : 'px-1.5 py-px text-[10px] ml-1.5'}`}
    >
      <svg aria-hidden="true" width={grande ? 12 : 10} height={grande ? 12 : 10} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round"><path d="M4 12.5l5 5L20 6.5" /></svg>
      Finanzas
    </span>
  );
}
