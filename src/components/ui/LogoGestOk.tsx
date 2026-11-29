import React from 'react';

// Logo oficial de Gest_OK: "Gest_" + el timbre OK naranja (inclinado, con ticket y sombra petróleo).
// Colores de marca: naranja #FF8A2B y petróleo #0C3B42.
export const NARANJA_OK = '#FF8A2B';
export const PETROLEO_OK = '#0C3B42';
const SOMBRA_OK = '#07292E';
const FUENTE = "'Plus Jakarta Sans', 'Segoe UI', Arial, sans-serif";

/** Sólo el timbre OK. `alto` = alto del timbre en px. Úsalo donde no cabe el logo completo. */
export function TimbreOk({ alto = 28, conTicket = true, sutil = false, className = '' }: { alto?: number; conTicket?: boolean; sutil?: boolean; className?: string }) {
  const letra = Math.round(alto * 0.74);
  const ticket = Math.round(alto * 0.5);
  return (
    <span
      role="img"
      aria-label="Gest_OK"
      className={`${sutil ? 'opacity-60 hover:opacity-100 transition-opacity' : ''} ${className}`}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: Math.max(2, Math.round(alto * 0.1)),
        height: alto, boxSizing: 'border-box', padding: `0 ${Math.round(alto * 0.26)}px 0 ${Math.round(alto * (conTicket ? 0.18 : 0.26))}px`,
        background: NARANJA_OK, color: PETROLEO_OK, borderRadius: Math.round(alto * 0.22),
        transform: 'rotate(-5deg)', boxShadow: sutil ? 'none' : `0 ${Math.max(2, Math.round(alto * 0.09))}px 0 ${SOMBRA_OK}`,
        fontFamily: FUENTE, fontWeight: 800, fontSize: letra, lineHeight: 1, letterSpacing: -Math.round(letra * 0.035), flexShrink: 0,
      }}
    >
      {conTicket && (
        <svg aria-hidden="true" width={ticket} height={ticket} viewBox="0 0 24 24" fill="none" stroke={PETROLEO_OK} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 12.5l5 5L20 6.5" />
        </svg>
      )}
      <span style={{ marginTop: -Math.round(alto * 0.04) }}>OK</span>
    </span>
  );
}

/** Logo completo: "Gest_" + timbre OK. `tono` = fondo sobre el que va (claro: letras petróleo; oscuro: letras blancas). */
/** `sutil`: versión discreta para dentro del sistema (más transparente, sin sombra; se aviva al pasar el mouse). */
export default function LogoGestOk({ alto = 28, tono = 'claro', sutil = false, className = '' }: { alto?: number; tono?: 'claro' | 'oscuro'; sutil?: boolean; className?: string }) {
  return (
    <span role="img" aria-label="Gest_OK" className={`${sutil ? 'opacity-60 hover:opacity-100 transition-opacity' : ''} ${className}`} style={{ display: 'inline-flex', alignItems: 'center', gap: Math.round(alto * 0.22), flexShrink: 0 }}>
      <span aria-hidden="true" style={{ fontFamily: FUENTE, fontWeight: 800, fontSize: Math.round(alto * 0.66), lineHeight: 1, letterSpacing: -Math.round(alto * 0.02), color: tono === 'oscuro' ? '#FFFFFF' : PETROLEO_OK }}>
        Gest_
      </span>
      <span aria-hidden="true" style={{ display: 'inline-flex' }}><TimbreOk alto={alto} sutil={sutil} className="!opacity-100" /></span>
    </span>
  );
}
