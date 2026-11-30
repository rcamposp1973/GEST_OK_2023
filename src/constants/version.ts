/** Versión de la plataforma (versionado semántico MAYOR.MENOR.PARCHE). El detalle de cada versión está en CHANGELOG.md. */
declare const __APP_VERSION__: string | undefined;
/** Sale de package.json (campo "version"); para cambiar la versión se edita solo ese archivo. */
export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__ ? `v${__APP_VERSION__}` : 'v1.2.1';
export const APP_BUILD_NAME = 'Gest_OK Corporate';

declare const __BUILD_ID__: string | undefined;
/** Código corto del despliegue (commit de Git); permite saber exactamente qué código está en uso. */
export const BUILD_ID: string = typeof __BUILD_ID__ !== 'undefined' && __BUILD_ID__ ? __BUILD_ID__ : '';
/** Ej.: "v1.1.0 · 578a157" (en desarrollo local, solo la versión). */
export const APP_VERSION_FULL = BUILD_ID ? `${APP_VERSION} · ${BUILD_ID}` : APP_VERSION;

declare const __BUILD_BRANCH__: string | undefined;
/** Rama del despliegue (main, Pruebas, V2…). Vacía fuera de Vercel. */
export const BUILD_BRANCH: string = typeof __BUILD_BRANCH__ !== 'undefined' && __BUILD_BRANCH__ ? __BUILD_BRANCH__ : '';
