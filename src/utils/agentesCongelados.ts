// Agentes CONGELADOS (fuera de operación) por decisión del dueño, mientras se rediseña el equipo de agentes.
// Con true: no se ven, no se abren y el servidor rechaza sus llamadas. Para reactivar, poner false (y en api/index.ts).
export const AGENTES_CONGELADOS = true;
/** ("Upgrade contable" no usa IA: queda fuera de esta lista.) Módulos de agentes que se esconden mientras estén congelados. */
export const MODULOS_AGENTE = new Set(['agenticStudy2040', 'agenticPyme2040']);
export const MENSAJE_AGENTES_CONGELADOS = 'Los agentes de IA están congelados (fuera de operación) mientras se rediseñan.';
