// Factores de actualización directos oficiales del SII (hechos ocurridos en cada mes del año comercial),
// usados para actualizar al 31 de diciembre las rentas y retenciones de los certificados N° 6 y N° 2 y las DJ 1887 y 1879.
// Se agregan aquí apenas el SII publica la tabla del año (enero del año siguiente). Fuente de cada año en FUENTE_FACTORES_SII.
export const FACTORES_SII: Record<string, number[]> = {
  // Fuente: SII, Valores y fechas, Renta 2025, Porcentajes y factores de actualización directos (año comercial 2024).
  '2024': [1.047, 1.040, 1.034, 1.030, 1.025, 1.022, 1.023, 1.016, 1.013, 1.012, 1.003, 1.000],
  // Fuente: SII, Valores y fechas, Renta 2026, Porcentajes y factores de actualización directos (año comercial 2025).
  '2025': [1.036, 1.026, 1.022, 1.016, 1.014, 1.012, 1.017, 1.008, 1.007, 1.003, 1.003, 1.000],
};

export const FUENTE_FACTORES_SII: Record<string, string> = {
  '2024': 'https://www.sii.cl/valores_y_fechas/renta/2025/grandes_contribuyentes.html',
  '2025': 'https://www.sii.cl/valores_y_fechas/renta/2026/grandes_contribuyentes.html',
};

export const factoresOficialesSii = (anio: number): number[] | null => FACTORES_SII[String(anio)] || null;
