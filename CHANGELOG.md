# Registro de cambios — Gest_OK / Pulso Contable

Formato de versiones: **MAYOR.MENOR.PARCHE** (versionado semántico).
- **PARCHE** (1.1.1): corrige un error, sin cambiar lo que el usuario ve ni hace.
- **MENOR** (1.2.0): agrega una función nueva sin romper lo anterior.
- **MAYOR** (2.0.0): cambio grande que obliga a trabajar distinto o altera los datos de forma incompatible.

Cada versión que pasa a producción queda marcada en GitHub (etiqueta `vX.Y.Z`). En pantalla, la versión aparece con el código del despliegue (ejemplo: `v1.1.0 · 578a157`).

## 1.42.3 — 05/12/2026

- Balance 8 columnas › detalle › Documentos abiertos: los pareos de Análisis de Cuentas solo descuentan lo que calza entre partidas que están dentro del rango. Antes, un pareo que unía un abono del rango con una factura fuera de él (por ejemplo, de un año anterior que aquí viene en la apertura) descontaba el abono completo y el total no cuadraba con el saldo.
- Fechas en formato chileno (dd/mm/aaaa) en todas las pantallas y PDF. Internamente se siguen guardando como AAAA-MM-DD.

## 1.42.4 — 05/12/2026

- Plan de Cuentas: al borrar una cuenta queda un registro de quién la borró, cuándo y con qué datos.
- Balance 8 columnas: el aviso de cuentas que no existen en el plan tiene "Ver de dónde vienen estos comprobantes". Muestra, por cada comprobante, su fecha, glosa, origen (manual, carga masiva, RCV, sistema, duplicado), quién lo creó y cuándo, y la última modificación. Si la cuenta fue borrada del plan, dice quién y cuándo.

## 1.42.5 — 05/12/2026

- Excel de comprobantes: el tipo de documento va en TipoDocumento y el número en FolioDocumento (antes iban juntos en el folio). Al importar se vuelven a unir igual que estaban ("33 #23040").
- Excel de comprobantes: Fecha y FechaVencimiento en formato dd/mm/aaaa.

## 1.43.0 — 05/12/2026

- Excel de comprobantes: TipoDocumento sale con el código SII (33, 34, 46, 56, 61, 70 boleta de honorarios, 71 boleta de terceros, 110-112 exportación, 914 DIN…) y FolioDocumento solo con el número, aunque la referencia esté escrita de otra forma ("FACTURA N° 323", "DTE 33 N° 56 #199", "NOTA CRÉDITO N° 369", "BHE #14"). Lo que no es un documento reconocible ("OTRO 2025", "HON 202606") queda completo en el folio y no se toca.
- Comprobantes › "Ordenar referencias": deja las referencias guardadas en formato estándar ("33 #323"), con vista previa y confirmación. Solo cambia el texto de la referencia; respeta anulados y períodos cerrados.

## 1.43.1 — 06/12/2026

- Excel de comprobantes: un solo criterio para todas las referencias. Documento SII → código y número (33 | 323); cualquier otra palabra seguida de número → esa palabra es el tipo (OTRO | 2025, PTMO | 2025, NÓMINA | 1); solo número o código de banco → tipo vacío y el número en el folio. Se quitan las marcas sueltas al inicio (´070-003500100 → 070-003500100), también en RefBancaria.
- "Ordenar referencias" aplica el mismo criterio a lo guardado.

## 1.43.2 — 06/12/2026

- Referencias: "BEH" se reconoce como boleta de honorarios electrónica (70).

## 1.44.0 — 06/12/2026

- RCV: nunca se graba un asiento descuadrado. Si el documento no cuadra, no se genera comprobante y se informa Debe, Haber y la diferencia.
- Factura de compra (46/45): Debe neto (gasto o costo) e IVA crédito; Haber proveedor solo por el total del documento e IVA retenido por pagar al Fisco.
- El sistema pregunta y aprende: si no sabe qué cuenta usar (p. ej. "IVA retenido por pagar"), pregunta cuál, la guarda en Parámetros RCV y contabiliza. Nuevo parámetro "Cuenta IVA Retenido por Pagar".

## 1.45.0 — 07/12/2026

- Agentes: al marcar "No corresponde" (en una observación o en un elemento) se elige si aplica solo a esta empresa o a todas las empresas del estudio. Lo enseñado para el estudio se ve en todas sus empresas, indicando dónde se enseñó; si una empresa tiene su propio criterio para lo mismo, manda el de la empresa.
- Reglas de seguridad: nueva colección del estudio para ese aprendizaje (hay que publicar las reglas en Producción).

## 1.46.0 — 07/12/2026

- Nueva pantalla "Registros tributarios (Res. 19)" en Tributario, para todas las empresas: según el régimen (14 A, Pro Pyme general, transparente, renta presunta) y seis preguntas de sí o no del año, muestra cada registro (RAI/DDAN/REX, SAC, RLI, saldos iniciales, retiros en exceso, depreciación, término de giro, partidas art. 21, reinversiones) como exigible, propuesto, liberado o no aplica, con la norma que lo explica. Avisa; no bloquea.
- Agente Tributario: nueva habilidad "Registros de rentas empresariales (Res. 19)", de diciembre a abril.

## 1.47.0 — 07/12/2026

- Renta anual (RLI, capital propio, IDPC) queda incluida para todas las empresas; Gest_Rta sigue siendo el módulo adicional.
- Renta anual, régimen 14 A: nuevo "Esquema de la RLI (Anexo N°2, Res. 19)": resultado del balance, agregados, deducciones, sub total 1, beneficio letra E) art. 14 aparte, sub total 2, rebaja por IDPC voluntario (con tope), RLI o pérdida, imputación de la pérdida a retiros percibidos (solo años 2020-2023, art. 27 transitorio Ley 21.210) y pérdida para el ejercicio siguiente. También sale en el Exportar.

## 1.47.1 — 07/12/2026

- Comprobantes: el centro de costo, ítem de gasto, proyecto, producto y análisis personalizados que se ingresan se conservan siempre. Antes se borraban al grabar si la cuenta no los tenía marcados como obligatorios en el Plan de Cuentas.
- Importación de comprobantes desde Excel: no graba un comprobante al que le faltan datos que la cuenta exige (centro de costo, ítem de gasto, RUT, documento…) y dice cuáles; reconoce encabezados con tilde o con "de" ("Ítem de Gasto", "Centro de Costos").

## 1.48.0 — 07/12/2026

- Nuevo informe "Gastos por centro de costo e ítem" (Finanzas): tabla dinámica con los meses en columnas y total. Se elige ver por cuenta (filas por centro de costo, abiertas por ítem), por centro de costo (filas por cuenta, abiertas por ítem) o por ítem (filas por cuenta, abiertas por centro de costo), uno o todos. Suma todas las cuentas de gasto y costo con centro o ítem; el abono rebaja el gasto. Exporta a Excel.

## 1.49.0 — 07/12/2026

- El informe de gastos por centro de costo e ítem pasa a ser una "Tabla dinámica por análisis" (Gestión): gastos y costos o ingresos y ventas; filas, apertura y filtro por cuenta, centro de costo, ítem de gasto, proyecto, producto, cliente o proveedor, o cualquier análisis propio de la empresa (comuna, ciudad, país…), que aparece solo al crearlo. Filtro por uno o varios valores. Las vistas por cuenta, centro de costo e ítem quedan como vistas rápidas.

## 1.50.0 — 07/12/2026

- Agente Registro, habilidad nueva "Gastos sin clasificar": líneas de gasto del mes sin centro de costo o ítem, cuando la cuenta lo exige o la empresa lo usa en la mayoría de las líneas de esa cuenta en el año. Lista los comprobantes con líneas y monto; aprende con "No corresponde" por comprobante.
- Agente Revisor, habilidad nueva "Variaciones fuera de lo normal": desde abril, centros de costo, ítems y análisis propios cuyo gasto del mes se aleja 30% o más de su promedio del año y pesa al menos 3% del gasto clasificado del mes. Aprende con "No corresponde" por centro, ítem o análisis.

## 1.51.0 — 07/12/2026

- Importación inteligente › Libro de remuneraciones (Talana u otro): nuevo paso "Liquidaciones por trabajador (DJ 1887)". Guarda la liquidación de cada trabajador con los montos del libro, tal cual (imponible, no imponible, renta tributable, impuesto único, AFP, salud, cesantía, APV, aportes del empleador, líquido y cada concepto). Quedan como centralizadas (el asiento sale del mismo libro) y alimentan la DJ 1887, la cuadratura del impuesto único con el F29 y los agentes. Avisa los trabajadores sin ficha y no guarda el libro de otra empresa.

## 1.52.0 — 08/12/2026

- Remuneraciones › Previred (.txt): nuevo "Resumen para comparar con Previred", con el mismo orden y montos del Informe de Cuadratura de Previred (Seguro Social; AFP con cotización, 0,1% cuenta individual, SIS, APV y seguro de cesantía; IPS/Fonasa; Isapre; CCAF; Mutual), calculado desde el mismo archivo que se descarga. Incluye el detalle por trabajador con el imponible declarado. Reemplaza las tarjetas que mostraban solo el descuento del trabajador.

## 1.52.1 — 08/12/2026

- Clientes del estudio: botón pequeño "IR" antes del nombre de cada cliente para entrar a su contabilidad (reemplaza el botón "Contabilidad" de la derecha).

## 1.52.2 — 09/12/2026

- Archivo Previred (105 campos), corregido según los errores de validación de Previred (nov-2026):
  - Desde ago-2026, el aporte Ley 21.735 se informa separado: SIS en el campo 29 (tasa del período), Rentabilidad Protegida 0,9% en el campo 95 y Expectativa de Vida (el resto de la tasa, 0,71% en nov-2026) en el campo 94. El 0,1% a la cuenta individual sigue en el campo 28.
  - Campo 93: tipo de jornada (1 completa, 2 parcial).
  - Campo 64: renta imponible IPS cuando hay cotización al ISL o a Fonasa, aunque el trabajador cotice en AFP.
  - Campo 105: el centro de costo ya no se envía (Previred lo rechaza si no está inscrito por el pagador).
- Resumen para comparar con Previred: desde ago-2026 el SIS se muestra dentro del Seguro Social, como en la cuadratura de Previred.

## 1.52.3 — 09/12/2026

- RCV y honorarios: la "Cuenta Ingreso / Gasto" del auxiliar ya no se cruza. Si es una cuenta de ingreso no se usa en sus compras ni honorarios, y si es de gasto no se usa en sus ventas; en ese caso se usa la cuenta de Parámetros RCV. Evita que un auxiliar "Ambos" lleve sus compras a Ventas.

## 1.53.0 — 09/12/2026

- Ficha del auxiliar: la cuenta única "Contrapartida Gasto / Ingreso" se separa en dos: **Cuenta Ingreso (ventas)** y **Cuenta Gasto (compras y honorarios)**. Un auxiliar "Ambos" puede tener una cuenta para lo que se le vende y otra para lo que se le compra.
- Las fichas antiguas no se pierden: al abrirlas, la cuenta que tenían aparece en el lado que corresponde a su naturaleza (ingreso o gasto). Al guardar, queda en los campos nuevos.
- Contabilizar RCV y honorarios usa Cuenta Gasto en compras y honorarios, y Cuenta Ingreso en ventas. Si el auxiliar no tiene la cuenta de ese lado, se usa la de Parámetros RCV.
- Excel de auxiliares (listado y base maestra): las columnas "Cuenta Ingreso" y "Cuenta Gasto" van separadas. Al importar se aceptan las columnas nuevas y también la antigua "Cuenta Ingreso / Gasto".

## 1.53.1 — 10/12/2026

- PDF: vuelven a generarse todos los PDF del sistema (liquidaciones de sueldo y los demás). El cambio de fechas dd/mm/aaaa de la v1.42.3 se aplicaba mal a la librería de PDF y dejaba sin texto cada documento, por eso el botón no hacía nada. Las fechas en los PDF siguen saliendo dd/mm/aaaa.

## 1.53.2 — 10/12/2026

- Excel de auxiliares (Upgrade / Cargar Excel): el rol se lee completo (Honorarios, Personal, Deudores Varios, Acreedores Varios, Ambos, Cliente, Proveedor). Antes, todo rol que no fuera cliente, proveedor o ambos se grababa como "Deudor". Si la celda del rol viene vacía, ya no se cambia el rol que tiene la ficha.
- Se actualiza todo lo que cambió en el Excel: datos de contacto, banco, glosa, las cuatro cuentas, centro de costo, ítem, proyecto y producto. Si una celda viene vacía y el Excel trae esa columna, el dato se borra de la ficha. La vista previa muestra cada cambio antes de aplicarlo.

## 1.54.0 — 10/12/2026

- Maestro de Auxiliares: pestañas por tipo — Todos, Proveedores, Clientes, Honorarios, Trabajadores, Deudores Varios y Acreedores Varios, cada una con su cantidad. Un auxiliar "Ambos" aparece en Proveedores y en Clientes. Si más adelante aparece un rol nuevo, tiene su propia pestaña. Los filtros, la búsqueda y Exportar Excel trabajan sobre la pestaña elegida.

## 1.54.1 — 11/12/2026

- Archivo Previred: informa el movimiento de personal (campos 15, 16 y 17) según las fechas del contrato en la ficha del trabajador. Si ingresó en el mes: código 7 para plazo fijo u obra/faena, código 1 para indefinido, con la fecha de ingreso. Si terminó en el mes: código 2 (retiro), con la fecha de término. Si tiene menos de 30 días y no hay fechas en el mes, avisa antes de subir el archivo.

## 1.54.2 — 11/12/2026

- Archivo Previred: si el trabajador ingresó y terminó en el mismo mes, el movimiento de personal se informa con fecha de inicio (ingreso) y fecha de término.

## 1.55.0 — 11/12/2026

Agentes, Camino 1 (más habilidades), primera entrega:
- Tributario, "Previred: movimiento de personal": revisa a los trabajadores con menos de 30 días que no tengan en la ficha la fecha de ingreso o de término que explica esos días, y avisa las licencias y ausencias que hay que informar a mano en Previred.
- Tributario, "Retención de honorarios con la tasa del año": revisa las boletas del mes cuya retención no es el bruto por la tasa legal del año (15,25% en 2026).
- Revisor, "Caja y bancos con saldo al revés": una caja con saldo acreedor al cierre del mes es una diferencia; un banco con saldo acreedor se avisa.

## 1.56.0 — 12/12/2026

Agentes: preguntas escritas y agente Coordinador (sin IA todavía):
- Equipo de Agentes › "Pregúntale al equipo": se escribe qué se quiere revisar. Si una habilidad ya lo cubre, el sistema la muestra con un botón para ir al agente. Si no, responde "Aún no sé revisar esto" y registra la pregunta sin datos de la empresa: se quitan RUT, montos, folios y correos. La respuesta aparece después en la misma lista.
- Agente Coordinador: junta las preguntas sin respuesta de todos los estudios, agrupadas por tema y de la más pedida a la menos pedida, y sugiere qué agente debe aprenderla. Se responde una vez por tema y la respuesta les llega a todos los que preguntaron. También se puede marcar un tema para convertirlo en habilidad, o cerrarlo.
- Aviso "Coordinador: N temas por enseñar" en cualquier pantalla, para el Súper Admin y para el administrador del estudio maestro. El estudio maestro lo elige el Súper Admin dentro del mismo Coordinador.
- Reglas de seguridad nuevas: hay que publicarlas (Panel Súper Admin › Datos › Publicar reglas en Producción).
- Pendiente, cuando se contrate la API: respuesta provisoria automática con IA.

## 1.56.1 — 12/12/2026

- Pregúntale al equipo: también responde "¿dónde veo…?" o "dame el resumen de…", mostrando el módulo de Gest_OK con un botón para abrirlo. Por ejemplo, "resumen del F29 de enero" lleva a Impuestos F29.
- Entiende "formulario 29", "F.29" y "F 29" como F29 (igual con F22 y Res. 19).
- El año que se escribe en la pregunta (2026) ya no se borra como si fuera un dato de la empresa.

## 1.57.0 — 12/12/2026

- Tesorería, nueva habilidad "Vencimientos y cuentas por pagar": muestra el total por pagar a proveedores y honorarios a hoy, lo vencido, lo que vence hasta la fecha que elijas y lo que no tiene fecha de vencimiento registrada, con el detalle por documento ordenado por fecha. La fecha de vencimiento se toma del comprobante o, si no está, del documento en el RCV; no se suponen plazos.
- En Tesorería y en "Todo el equipo" aparece el campo "Vencimientos hasta" para elegir la fecha (por defecto, una semana desde hoy).
- Pregúntale al equipo: "¿qué vence esta semana?" o "cuentas por pagar" llevan a esta habilidad.

## 1.58.0 — 12/12/2026

- Glosa de los comprobantes del RCV con el formato del contador: CONCEPTO / SIGLA.FOLIO - RAZÓN SOCIAL (ej.: ARTS DE ASEO / F.37933 - PH SOLUCIONES SPA). Todas las líneas del comprobante llevan la misma glosa.
- El concepto es la "Glosa sugerida" de la ficha del auxiliar; si no tiene, va COMPRA, VENTA u HONORARIOS.
- Siglas: F. factura (33), FE factura exenta (34), FC factura de compra (46), NC nota de crédito (61), ND nota de débito (56), BH boleta de honorarios, BOL boleta (39/41), DIN importación (914).
- Se usa la razón social completa.
- Ficha del auxiliar: debajo de la glosa sugerida se ve cómo quedará la glosa de sus comprobantes.
- Rige para los comprobantes que se contabilicen desde ahora; los ya hechos no cambian.

## 1.58.1 — 12/12/2026

- Auxiliar "Ambos" (cliente y proveedor): la ficha tiene "Glosa compras" y "Glosa ventas", cada una con su vista previa. En las ventas se usa la glosa de ventas; si no hay, va VENTA (nunca la glosa de compras). Las compras y los honorarios siguen usando la glosa sugerida.
- Excel de auxiliares: nueva columna "Glosa Ventas" (exportar e importar).

## 1.59.0 — 12/12/2026

- RCV: casilla "Ver año completo" en los filtros de la grilla. Muestra todos los meses del año del período elegido, con el mes de cada documento sobre su fecha de emisión. El resumen superior (documentos, neto, IVA, total) también pasa a ser del año. Contabilizar y las demás acciones del mes siguen siendo del mes elegido.
- Grilla del RCV ordenable por columna (clic en el título, otro clic invierte el orden): mes/fecha de emisión, RUT, razón social, folio, neto, IVA y total. Por defecto se ordena por mes y fecha. El buscador sigue filtrando por RUT, razón social, folio o monto.

## 1.60.0 — 12/12/2026

- RCV: el RUT de cada documento abre su ficha del Maestro de RUT ahí mismo, para ver o cambiar su configuración (rol, cuentas, glosas). Si el RUT no tiene ficha, abre una nueva con el RUT, el nombre y el rol ya escritos.
- RCV: etiqueta "Nuevo" junto a los RUT sin ficha o con ficha sin configurar (sin cuentas ni glosa), como las que se crean solas al cargar el RCV o los honorarios. La casilla "Solo RUT nuevos (N)" deja en la grilla solo sus documentos; al configurar la ficha, la etiqueta desaparece.

## 1.61.0 — 12/12/2026

- Ficha del auxiliar: "Autollenado inteligente" era solo una etiqueta y no hacía nada. Ahora es el botón "Sugerir glosa", que propone el concepto (ej.: SERVICIOS TELEFONIA E INTERNET). En auxiliares "Ambos" hay también "Sugerir" para la glosa de ventas.
- Cómo propone: primero con IA (Claude, modelo económico), usando solo el nombre del auxiliar, el detalle de sus facturas (XML) y el nombre de la cuenta; no se envían montos, folios ni RUT. Si la IA no está conectada o no corresponde, toma el detalle de los XML y, si no hay, el nombre de la cuenta. Siempre es una propuesta: hay que revisarla antes de guardar.
- La IA está activa solo para el Súper Admin y el estudio maestro, y requiere la clave de la API (variable ANTHROPIC_API_KEY en Vercel). Mientras no esté, el botón igual funciona con los XML o con la cuenta.

## 1.62.0 — 12/12/2026

- Pregúntale al equipo, con IA: si ninguna habilidad ni módulo responde, la IA (Claude) contesta al instante con un criterio general, marcado "Respuesta provisoria (IA, aún no validada por Gest_OK)". No ve datos de la empresa (la pregunta va sin RUT, montos, folios ni correos), no calcula cifras y dice cuando no sabe o cuando algo depende del caso.
- La pregunta igual queda registrada para el Coordinador, que ve la respuesta provisoria y puede usarla como base ("Usarla como base") para la respuesta validada que les llega a todos los que preguntaron.
- Por ahora la IA responde solo en el estudio maestro y para el Súper Admin. En los demás estudios sigue como antes: "Aún no sé revisar esto" y se registra la pregunta.

## 1.62.1 — 12/12/2026

- RCV compras: algunas facturas quedaban con "Otros imp. (sin detalle)" igual al IVA. Era un IVA repetido, que una corrección antigua pasaba a otros impuestos aunque el total del SII ya cuadraba con neto + IVA + exento. Con eso el asiento no cuadraba y el sistema, con razón, no lo generaba. Ahora manda el total del SII: si el documento no trae detalle de otros impuestos y el monto informado no calza con el total, se usa la diferencia contra el total (cero si ya cuadra). Al cargar el RCV, ese IVA repetido ya no se convierte en otro impuesto.

## 1.63.0 — 13/12/2026

- Conciliación bancaria: botón "Diagnóstico mes a mes". Muestra, desde la primera cartola hasta el mes elegido, el saldo inicial y final de la cartola, abonos, cargos, salto de saldo contra el mes anterior, movimientos del mayor, saldo del mayor, pendientes y el descuadre de cada mes. Marca en rojo los meses donde el descuadre cambia y explica en palabras qué revisar: saltos de saldo inicial, saldo final que no cuadra con los movimientos, líneas "APERTURA" o "SALDO INICIAL" cargadas como movimiento del banco, duplicados y meses sin cartola. Solo lee: no cambia nada.

## 1.64.0 — 13/12/2026

- Conciliación › Bandeja de pendientes: nuevo botón "Sugerir con IA" para los movimientos sin propuesta (hasta 40 por vez). La IA elige la cuenta contrapartida solo dentro del plan de cuentas de la empresa. Se le envían la glosa (sin RUT ni correos), si es cargo o abono y el plan de cuentas; no se envían montos. Sus propuestas quedan "Por revisar" y nunca se marcan solas: tú las apruebas. Activa solo en el estudio maestro y para el Súper Admin.
- Menú "Acciones y Herramientas" ordenado como agente Tesorería: "Bandeja de pendientes" primero. Nombres en simple: "Calzar con lo ya contabilizado" (antes Auto-Conciliar con IA), "Pagos y cobros por RUT" (antes Nuez Mariposa) y "Reglas por glosa" (antes Junior).

## 1.64.1 — 13/12/2026

- Conciliación › Informe de partidas pendientes: los movimientos de cartola pendientes se toman por la fecha del movimiento, al cierre del mes elegido, igual que el cálculo del descuadre. Antes salían todos los pendientes guardados en la cartola del mes, y aparecían movimientos de mayo en el informe de abril.
- Diagnóstico mes a mes, nuevos avisos: comprobantes descuadrados que tocan el banco (el Balance los excluye y la conciliación no, por eso los saldos no coinciden), comprobantes del banco con período de un mes y fecha de otro, y movimientos guardados en la cartola de un mes con fecha de otro mes.

## 1.65.0 — 13/12/2026

- Regla nueva de Finanzas: la fecha y el período de un comprobante deben ser del mismo mes. Ya no se puede grabar ni modificar un comprobante con fecha de mayo y período de abril (antes se permitía).
- Herramienta para corregir los que ya existen: Conciliación Bancaria › Diagnóstico mes a mes muestra arriba "N comprobante(s) de la empresa tienen fecha de un mes y período de otro" › "Revisar y corregir". Lista los de toda la empresa y los pasa al período de su fecha, sin cambiar montos ni cuentas. Respeta los meses cerrados y vuelve a validar cada comprobante con las reglas de Finanzas; si uno no cumple (por ejemplo, está descuadrado), se informa y los demás se corrigen igual.
- Revisor, nueva habilidad "Fecha y período del mismo mes".
- Diagnóstico mes a mes: oculta los meses sin cartola y sin movimientos del banco.

## 1.65.1 — 13/12/2026

- Conciliación: un movimiento repetido es el que coincide en fecha, monto, glosa y N° de documento. Varias transferencias del mismo monto el mismo día (por ejemplo, un pago dividido en tramos de $7.000.000 por el límite del banco) tienen N° distinto y ya no se marcan como "Posibles Duplicados" ni se borran con "Limpiar duplicados".
- Diagnóstico mes a mes: avisa repetidos solo si el mes no cuadra (saldo inicial + movimientos ≠ saldo final).
- Diagnóstico mes a mes: la APERTURA cargada como movimiento es correcta cuando la contabilidad nace ese mes (saldo inicial en cero); solo se avisa si además hay saldo inicial, porque se contaría dos veces.

## 1.65.2 — 13/12/2026

- Cartola: una carga podía guardar filas mal leídas, con montos o títulos ("MONTO", "-201.057") en la columna de fecha. Ahora "Importar CSV / Pegar texto" y "Importar cartola Excel" solo cargan filas con fecha real (años 2000 a 2100). En el pegado, la coma ya no se usa como separador si la línea trae punto y coma o tabulación. Si más del 20% de las filas no trae fecha válida, no se carga nada y se explica por qué.
- Para limpiar lo que ya quedó mal: Conciliación › Diagnóstico mes a mes muestra "La cartola tiene N movimiento(s) con fecha inválida" › "Quitar movimientos con fecha inválida". Quita esas filas, sin tocar las conciliadas, y recalcula los saldos.

## 1.65.3 — 13/12/2026

- Conciliación › Diagnóstico mes a mes: con una cartola de período inválido (creada por la carga mal leída) el diagnóstico entraba en un ciclo sin fin y la página se caía. Ahora ignora esos períodos, recorre como máximo 10 años y, si algo falla, lo informa en pantalla en vez de caerse. El botón "Quitar movimientos con fecha inválida" queda disponible igual.

## 1.66.0 — 13/12/2026

- Diagnóstico mes a mes: nuevo recuadro "Qué explica el descuadre de MM/AAAA" para el primer mes donde aparece o cambia el descuadre. Lista movimientos de cartola conciliados con un comprobante que no existe o está anulado, conciliaciones donde el monto de la cartola no es igual al del banco en el comprobante, comprobantes conciliados con varios movimientos que no suman lo mismo, y partidas pendientes por el mismo monto del descuadre. Indica si esas diferencias explican todo el descuadre.

## 1.66.1 — 13/12/2026

- Al eliminar o anular un comprobante desde cualquier parte del sistema (libro diario, RCV, cobranza, nóminas, centralizaciones, cierre), Finanzas deja como "Pendiente" los movimientos de cartola conciliados con él. Antes algunos caminos no lo hacían y la conciliación quedaba amarrada a un comprobante que ya no existía, lo que la descuadraba.
- Diagnóstico mes a mes: si hay movimientos conciliados con comprobantes eliminados o anulados, lo muestra arriba con el botón "Dejarlos pendientes" para volver a conciliarlos.
- El borrado individual de un comprobante ya advertía si estaba conciliado; eso se mantiene.

## 1.66.2 — 13/12/2026

- RCV compras: cuando un documento trae impuestos adicionales con derecho a crédito (ILA a las bebidas, licores y otros) y falta su cuenta, el sistema ya no se detiene con un error: pregunta "¿Qué cuenta uso…?", guarda la respuesta en Parámetros RCV y la usa en los siguientes documentos, igual que con el IVA retenido.

## 1.66.3 — 14/12/2026

- Bandeja de pendientes: al contabilizar en bloque se ve una barra de progreso ("Contabilizando 12 de 52", porcentaje y el comprobante que se está generando), así queda claro que el sistema avanza.
- Cada movimiento con propuesta tiene su botón "Contabilizar", junto a "Abrir", para hacerlo de a uno sin marcarlo.
- Ya no viene nada marcado al abrir. El botón "Contabilizar N seleccionado(s)" aparece solo cuando marcas uno o más movimientos.

## 1.66.4 — 14/12/2026

- Conciliación: al eliminar o anular un comprobante, ahora también se liberan las conciliaciones antiguas guardadas solo con el N° del comprobante (sin su identificador). Esas quedaban amarradas y descuadraban.
- Al modificar un comprobante conciliado cambiando cuentas o montos (desde el editor, la carga masiva o cualquier corrección), su conciliación queda pendiente para volver a calzarla. Si solo cambia la glosa o un dato que no afecta montos, se mantiene.
- Diagnóstico mes a mes: "Dejarlos pendientes" también detecta y libera esas conciliaciones antiguas sin comprobante.


## 1.67.0 — Importación de remuneraciones (Talana): pregunta todo y revisa contra el plan
- Pregunta la cuenta de cada descuento, ley social, impuesto, aporte del empleador por pagar, sobregiro, asignación familiar y el sueldo líquido. Sugiere la cuenta del plan por su nombre (botón "Usar las sugeridas") y lo que respondas queda guardado para la empresa.
- Revisión contra el plan de cuentas antes de descargar: cuenta existe, es imputable, y trae centro de costo, ítem o RUT cuando la cuenta lo exige. Si algo no cumple, no deja descargar.
- Si la cuenta del líquido exige RUT, sale una línea por trabajador.
- El Excel ya no repite la fila de títulos.

## 1.67.1 — Carga masiva de comprobantes: dice por qué no importó
- Si un comprobante no se graba, ahora se muestra el motivo (ej: "Cuenta [1102002] exige RUT / Auxiliar obligatorio") en vez de "Proceso finalizado con éxito: 0 registros".
- La tarjeta verde de "comprobantes guardados" solo aparece si se grabó alguno.
- Un comprobante rechazado ya no detiene a los demás.
- Importación de remuneraciones: la revisión contra el plan también exige N° de documento, referencia bancaria y vencimiento cuando la cuenta los pide.

## 1.67.2 — Plan de cuentas: rubro IFRS opcional y cambios al instante
- El rubro IFRS ya no es obligatorio: si falta, se graba igual y los reportes usan el sugerido. Solo se frena si el rubro elegido contradice el tipo de la cuenta.
- Marcar o desmarcar (SI/NO), moneda, balance 8 columnas y rubro IFRS quedan grabados al instante, sin "Guardar Todo" (en cuentas ya guardadas).
- Se quitó la columna "IFRS" (código), queda solo RUBRO IFRS.

## 1.67.3 — RCV: mensaje correcto cuando el SII no responde
- Si la conexión directa al SII (clave tributaria) falla un momento y la empresa no tiene certificado digital, ya no pide "Certificado Digital Requerido": dice que el SII no respondió y que basta con reintentar. El certificado solo lo usa el respaldo.

## 1.68.0 — RCV: Resumen por RUT (clientes, proveedores y honorarios)
- Botón "Resumen por RUT" en el RCV: eliges Clientes, Proveedores u Honorarios, el RUT y el rango de fechas, y muestra cada documento con folio, fecha, neto, exento, IVA y total (honorarios: bruto, retención y líquido), con los totales.
- Las notas de crédito restan. Un documento repetido en el RCV se cuenta una vez.
- Columna O/C leída de la referencia 801 del XML, cuando el XML está en Gest_OK.
- Exportar a Excel con encabezado de la empresa, la contraparte y el rango, listo para enviar.

## 1.68.1 — Panel del estudio: nunca más "0 clientes" por un corte de conexión
- La lista de clientes, usuarios y asignaciones se lee directo del servidor, con 3 reintentos. Si la conexión falla, muestra "No se pudo conectar… tus datos están bien guardados" y un botón Reintentar, en vez de una lista vacía.

## 1.69.0 — Importación inteligente: pregunta lo que cada cuenta exige y lo aprende
- Si una cuenta exige N° de documento, fecha de vencimiento, centro de costo o ítem y el libro no lo trae, ahora pregunta cómo llenarlo (una vez por cuenta), con una propuesta: N° = período, RUT del trabajador o número fijo; vencimiento = último día del mes o un día del mes siguiente.
- "Usar lo propuesto en todas" o "Aplicar" por cuenta. Con "Guardar reglas de esta empresa" queda aprendido para los próximos meses.
- El Excel trae TipoDocumento, FolioDocumento y FechaVencimiento llenos.

## 1.69.1 — Importación inteligente: tipo de documento según el descuento
- Nueva opción (y propuesta por defecto) "Según el descuento": el tipo de documento sale del concepto (Anticipo, Préstamo, Sobregiro, Crédito, Retención judicial u Otro). El RUT del trabajador sigue como auxiliar; se quitó la opción de usarlo como N° de documento.

## 1.70.0 — Importación inteligente: "¿Qué es cada concepto?"
- Nueva pregunta: cada concepto del libro se clasifica como haber, descuento legal, impuesto, descuento al trabajador o aporte del empleador. La primera vez se pide confirmar todo; después solo pregunta lo nuevo o lo dudoso. Queda aprendido con "Guardar reglas".
- Por el nombre, un descuento (Descuento…, Retención judicial, Cuota sindical, Otros descuentos, préstamo, anticipo, colecta) que el libro traiga mezclado con haberes o aportes se marca como descuento al trabajador: no pide ítem ni centro de costo.
- En la lista de ítems, botón "Es un descuento (sin ítem)" por concepto.

## 1.70.1 — Remuneraciones: nunca calcular con una UF imposible
- Diciembre 2026 tenía UF = $30 guardada en los indicadores: el tope AFP/salud quedaba en $2.700 y la AFP, salud, SIS y cesantía salían en cientos de pesos. Ahora una UF o UTM fuera de rango se descarta y se usa la UF oficial al último día del mes (o la base legal), y se vuelve a leer Previred.
- El servidor ya no guarda una UF/UTM fuera de rango, y reemplaza la mala aunque estuviera marcada a mano. El formulario de parámetros no deja grabar UF/UTM imposibles.
- "% AFP" en la planilla mostraba 1046,00%: ahora 10,46%.

## 1.71.0 — Control diario de indicadores previsionales
- La revisión diaria (correo de alertas al Super Admin) ahora compara los indicadores guardados del mes con Previred: UF, UTM, tope AFP, tope cesantía, SIS e ingreso mínimo. Avisa si alguno es imposible o distinto (incluso si fue fijado a mano), si el mes no está guardado o si no se pudo leer Previred.
- También revisa los ajustes por empresa del mes con UF/UTM imposibles o distintas de Previred, con el nombre de la empresa.

## 1.71.1 — Emisión DTE: se bloquea la emisión simulada
- "Nueva Emisión DTE" no estaba conectada al SII: generaba folio, firma y Track ID simulados, pero decía "Producción SII en vivo" y creaba comprobante y registro en el RCV. Ahora el botón queda deshabilitado, un aviso rojo explica que no está conectada, y no se crea nada (ni folio, ni comprobante, ni RCV). Se emite en el facturador del SII y se trae con el RCV o el XML.

## 1.71.2 — RCV: boletas de honorarios no se duplican
- La sincronización con el SII guarda las boletas de honorarios como "BH" y la carga de archivo como "BHE": se tomaban como documentos distintos y la misma boleta quedaba dos veces. Ahora son el mismo documento al cargar y en "Depurar Duplicados" (la BTE de terceros sigue aparte).

## 1.71.3 — RCV: el aviso de asiento descuadrado muestra el detalle
- Cuando un documento no cuadra al contabilizar, el aviso ahora muestra los montos del documento en el RCV (neto, exento, IVA, IVA no recuperable, otros impuestos con su código y total) y cada línea que se armó con su cuenta, para ver qué sobra o falta.

## 1.71.4 — Compras de combustible: montos repetidos se cuadran contra el total del SII
- Algunas facturas de combustible llegan del RCV con el impuesto a la gasolina repetido como cód. 35, como "Impto. sin derecho a crédito", como exento y como IVA no recuperable, y el asiento no cuadraba (ej. Debe $163.161 vs total $82.335). Al contabilizar, el impuesto queda una sola vez (el del código) y, si el faltante es el 19% del neto sin IVA crédito, va como IVA no recuperable. Si aun así no calza con el total, no se graba y se informa.

## 1.71.5 — Compras: el IVA no recuperable lo decide el RCV (el contador), no el sistema
- Al cuadrar contra el total una compra con montos repetidos, el faltante solo se toma como IVA no recuperable si el propio RCV marcó IVA no recuperable. Si el RCV no lo dice, el sistema no asume nada: no graba y avisa.

## 1.72.0 — Importación inteligente: elegir de la lista y confirmar con OK
- Centros de costo, cuentas (por tipo de centro y por concepto) e ítems de gasto ya no se escriben: se eligen de los maestros de la empresa (centros de costo e ítems de Tablas de Análisis, cuentas imputables del plan) y se confirman con OK. Nada se aprende hasta presionar OK; con "Cambiar" se corrige.
- Si la empresa no tiene centros de costo o ítems creados, lo dice y explica dónde crearlos.
- En las preguntas de requisitos (centro de costo / ítem que exige una cuenta) también se elige de la lista.

## 1.72.1 — Importación inteligente: explica el descuadre y deja bajar un borrador
- Si el comprobante no cuadra, un recuadro rojo dice cuánto, hacia qué lado y por qué: lista cada concepto clasificado distinto a como lo trae el libro y cuánto mueve (un haber pasado a descuento mueve el doble).
- Botón "Descargar borrador para revisar (no para cargar)": el Excel con todas las líneas y una hoja "Cuadratura" con totales por cuenta y la explicación.
- Si el libro cuadra tal como viene, manda el libro: el nombre del concepto ya no cambia su clasificación. Solo la corrige cuando el libro no cuadra y con la corrección sí cuadra.

## 1.73.0 — Importación inteligente: "Lo que ya aprendí" con "Preguntar de nuevo"
- Nuevo recuadro "Lo que ya aprendí para esta empresa": muestra cada respuesta guardada (cuenta por concepto, qué es cada concepto, ítems y datos que exigen las cuentas), con buscador y botón "Preguntar de nuevo" por fila. La pregunta vuelve a aparecer y el cambio queda al guardar reglas.
- Al preguntar la cuenta de un concepto se explica qué es: sobregiro = cuenta por cobrar al trabajador (Debe, por RUT); descuento de sobregiro = rebaja esa cuenta (Haber); asignación familiar = la paga el empleador y se rebaja de la cuenta por pagar a Fonasa o la Caja de Compensación (Debe). La sugerencia para asignación familiar busca esas cuentas.

## 1.73.1 — "Lo que ya aprendí" visible sin subir el libro
- El recuadro aparece apenas eliges "Libro de remuneraciones", antes de subir el archivo, con botón "Guardar cambios" propio.
- Solo se aprende lo confirmado con OK: los ítems sugeridos que no se confirmaron ya no se guardan al presionar "Guardar reglas".

## 1.73.2 — "Preguntar de nuevo" por concepto, completo
- "Lo que ya aprendí" ahora va por concepto (qué es · cuenta · ítem). "Preguntar de nuevo" borra todo lo aprendido de ese concepto y lo deja marcado para volver a preguntar, aunque sea en otra sesión.
- Al subir el libro aparece "Me pediste volver a preguntarte por estos conceptos": primero qué es cada uno (con OK) y después su cuenta (y su ítem si es gasto). No deja descargar hasta responder.
- Probado de punta a punta con el libro real: sobregiro, descuento de sobregiro y asignaciones familiares vuelven a preguntarse.

## 1.73.3 — "Lo que ya aprendí": todo modificable
- La lista incluye todo lo aprendido: conceptos (qué es · cuenta · ítem), centros de costo del libro y su código, cuenta por tipo de centro, datos que exigen las cuentas, y los conceptos pendientes de volver a preguntar.
- Si el buscador no encuentra nada (porque ya se quitó o nunca se aprendió), botón "Preguntarme por todo lo que contenga «…» al subir el libro": borra lo aprendido de esos conceptos y los deja pendientes.
- El recuadro aparece siempre al elegir "Libro de remuneraciones", aunque no haya nada aprendido.
- Probado con el libro real: buscar "sobreg" sin nada aprendido → pendiente → al subir, pregunta qué es y la cuenta de Sobregiro, Descuento Sobregiro Mes Anterior y las asignaciones familiares.

## 1.74.0 — Importación inteligente: manda el plan de cuentas en el análisis
- Cada línea lleva solo el análisis que su cuenta exige (RUT, centro de costo, ítem, documento, vencimiento). Lo que la cuenta no pide se quita y las líneas iguales se juntan: AFP, Isapre/Fonasa, CCAF, cuotas sindicales y demás cuentas por pagar van en una línea, sin RUT de trabajadores. Excepción: la retención judicial conserva el RUT.
- El ítem de gasto solo se pregunta si alguna cuenta de gasto elegida lo exige.
- Tipo de documento en MAYÚSCULA y sin acentos (ANTICIPO, PRESTAMO, SOBREGIRO, CREDITO, RETENCION JUDICIAL, OTRO).
- El contador de líneas muestra las líneas reales del Excel.

## 1.74.1 — Importación inteligente: cada OK se guarda al instante
- Antes lo respondido (centros de costo, cuentas, ítems, secciones, requisitos) solo quedaba guardado al apretar "Guardar reglas de esta empresa" al final; si no se apretaba, el mes siguiente volvía a preguntar. Ahora cada OK, cambio o "Preguntar de nuevo" se guarda al momento, con aviso "✓ Guardado".

## 1.74.2 — Importación inteligente: corregir un descuadre con un clic
- En el cuadro rojo de descuadre, cada concepto clasificado distinto al libro tiene el botón "Dejarlo como viene en el libro" (se guarda al instante).
- Botón "Ver y cambiar qué es cada concepto": abre la tabla aunque no quede nada pendiente por preguntar.

## 1.74.3 — F29: las notas de crédito exentas rebajan las ventas exentas
- La parte exenta de las NC emitidas (ej. NC sobre factura exenta 34) ahora rebaja el cód. 142 (y la ND lo aumenta), como en el RCV y la propuesta del SII. Antes la NC se contaba en el cód. 509 pero no rebajaba nada. También corrige la base del PPM (cód. 563).

## 1.75.0 — Diagnóstico: valores oficiales por mes, F29 como la propuesta del SII y asistente corregido
- Remuneraciones: cada mes usa sus propios indicadores oficiales (UF, UTM, sueldo mínimo, topes). Si aún no están publicados valen 0, se muestra aviso y el mes no se procesa (antes se arrastraba el mes anterior). Previred sigue mandando sobre la base.
- Valores corregidos según fuente oficial: sueldo mínimo 2020-2026 mes a mes (2024 ene $470.000; 2025 $510.000 y $529.000 desde mayo), UTM (mar/abr 2021, oct 2023, may 2025, nov y dic 2026; ene 2027 $73.239), topes 2025 (87,8 / 131,8-131,9 UF), SIS 2025 (1,78% abr-jun, 1,88% jul-dic), tramos de asignación familiar 2024-2026 (SUSESO). Se eliminan tablas de UF inicio de mes e IPC que no eran oficiales.
- F29: la retención de honorarios es la que indica cada boleta (se quita una regla fija por folio/"notario" y el detalle ya no calcula retenciones). Línea 27 (cód. 584/562): facturas exentas recibidas, como la propuesta del SII. El impuesto único (cód. 48) sale de las liquidaciones del mes y ya no se hereda del mes anterior.
- Retención de honorarios por año según la Ley 21.133 (16% en 2027, 17% desde 2028) al importar boletas sin retención informada, en certificados y centralizaciones.
- Asistente Junior: tasa de honorarios del año, resumen de IVA con las mismas reglas del F29 y del último mes del RCV, sin PPM inventado ni códigos de cuenta inventados; las reglas aprendidas con una tasa de honorarios distinta a la legal quedan marcadas y no se usan.
- Contabilización RCV: se elimina la regla antigua que exigía RUT y documento por el número de cuenta; manda el plan de cuentas.

## 1.75.1 — Nunca dos veces el mismo documento
- Contabilizar desde el RCV se detiene si el documento (RUT + folio, mismo lado) ya está en otro comprobante vigente, e indica cuál.
- La importación de comprobantes por Excel se bloquea si alguna línea repite un documento ya registrado, con la lista.
- Auxiliares: aviso "Registrado 2 veces" en el documento que está en más de un comprobante del mismo lado.
- Auxiliares: si la línea no trae el tipo de documento, se toma del RCV del SII (RUT + folio); ya no se asume "Factura (33)".

## 1.75.2 — Análisis de cuentas: "Sel. Visibles" también desmarca
- El botón funciona como interruptor: si todas las líneas visibles están marcadas, pasa a "Quitar selección" y las desmarca. Si hay una búsqueda, solo afecta a lo que se ve.

## 1.76.0 — "Compensar": misma cuenta, entre RUT y con otras cuentas
- "Cuentas" (Finanzas) pasa a llamarse "Compensar".
- Misma cuenta y mismo RUT (aunque sean documentos distintos) con suma cero: solo se marca como compensado. En cuentas que no exigen RUT, manda el plan: también solo se marca.
- RUT distinto en la misma cuenta, o partidas de otra cuenta (botón "Agregar cuenta", con sus partidas abiertas en la misma pantalla): se genera un comprobante de compensación (Traspaso) con una línea por partida que la revierte con su mismo RUT, documento, centro de costo e ítem; cada partida queda compensada con su reverso (diferencia 0 por cuenta).
- Fecha del comprobante: propuesta con la fecha más reciente de las partidas, modificable; se valida que el período esté abierto.
- Diferencia (ej. corrección monetaria): el contador agrega una o más líneas (cuenta, Debe/Haber, monto, RUT/centro/ítem si la cuenta los exige, glosa). No se graba hasta que la compensación quede en 0. Reemplaza el antiguo "Compensar y registrar diferencia" de una sola cuenta.
- El pareo parcial queda solo para partidas de una misma cuenta y RUT.

## 1.76.1 — Compensar: deshacer una compensación con comprobante
- "Descompensar Partidas" en una compensación que generó comprobante (otro RUT, otra cuenta o diferencia) anula ese comprobante y quita sus compensaciones en todas las cuentas; las partidas vuelven a pendientes. Antes solo se quitaba la marca y el comprobante seguía compensando.
- En "Compensadas" se indica "Con comprobante N° …" en esas compensaciones.

## 1.76.2 — Compensar: encontrar y deshacer compensaciones
- En "Compensadas" aparecen primero las compensaciones que se pueden deshacer (las más recientes arriba) y después las automáticas por mismo RUT y documento; antes las automáticas iban primero y escondían el botón "Descompensar Partidas".
- La lista respeta los filtros de RUT, documento, monto y N° de comprobante, y el encabezado indica cuántas hay de cada tipo.
- Las automáticas explican cómo se deshacen (corrigiendo el RUT o el documento en el comprobante).

## 1.77.0 — Upgrade contable (reemplaza al Agente de reclasificación)
- Solo el administrador del estudio con la empresa asignada. Corrige cuenta, RUT, documento, vencimiento, centro de costo, ítem o glosa de líneas ya contabilizadas, en el mismo comprobante (sin anular ni crear otro). Montos y fechas no cambian.
- Filtros: cuenta, mes desde/hasta, RUT, documento, glosa, centro de costo, monto, N° y tipo de comprobante; se marcan o desmarcan movimientos.
- Manda el plan de cuentas: lo que la cuenta final no exige se quita; si exige algo que falta, se bloquea hasta indicarlo.
- Revisión obligatoria antes de aplicar: antes → después de cada línea y lista de calces que se deshacen (compensaciones, conciliación bancaria), avisando los de otro mes. Si un calce toca un mes cerrado o una cartola cerrada, o algún mes del lote está cerrado, no se aplica nada (todo o nada).
- Motivo obligatorio; cada upgrade queda en "Historial" con el antes y después y se puede deshacer mientras los meses sigan abiertos y nadie haya cambiado esas líneas (los calces deshechos no se rehacen solos).
- Se retira el Agente de reclasificación (asiento de reclasificación aparte).

## 1.77.1 — LRE: la causal de término se informa con el código de la DT
- La causal guardada en el contrato (ej. Art. 159 N° 5) se traduce al código del LRE (cód. 1104 del Suplemento de la DT: 159 N°1→3, N°2→4, N°3→5, N°4→6, N°5→7, N°6→8, 160 grave→16, 161 inc. 1°→18, inc. 2°→19, 163 bis→20). Antes el LRE decía "falta la causal" aunque estuviera registrada.

## 1.78.0 — LRE con los campos de la Reforma Previsional (Suplemento DT diciembre 2026)
- El archivo LRE pasa de 147 a 153 columnas: 1122 (base imponible FAPP durante licencia), 1123 (trabajador afecto al Seguro Social), 1124 (fecha de incorporación al Seguro Social), 4158 (Rentabilidad Protegida), 4159 (Compensación por Expectativa de Vida) y 4160 (Capitalización Individual Ley 21.735). La DT rechazaba el archivo anterior por "cantidad de columnas".
- El aporte del empleador Ley 21.735 se reparte igual que en el archivo Previred (función única): 0,1% capitalización individual; desde ago-2026 Rentabilidad Protegida 0,9% y Expectativa de Vida = resto descontado el SIS; el SIS sigue en 4155. El total de aportes (5410) los incluye.
- 1124 se informa con la fecha de la ficha si existe; si no, 01/08/2025 (o la fecha de inicio si es posterior), con aviso para revisarla. Con licencia médica se avisa completar 1122.
## 1.78.1 — 23/12/2026
- Portal observador: Ventas, Gastos y los indicadores ahora leen bien el RCV (antes salían en cero); las notas de crédito restan y se suma lo exento.
- Cuentas por cobrar y por pagar del portal salen de la contabilidad (documentos abiertos al cierre del mes), con su cuenta.
- Vitrina: el estado de resultados viene aperturado por cuenta, con mes, acumulado y subtotales.

## 1.78.2 — 23/12/2026
- Indicadores UF/dólar: no se guarda ningún valor con fecha imposible (UF solo hasta el 9 del mes siguiente, dólar/euro hasta mañana, UTM hasta el mes siguiente, IPC a mes vencido). La sincronización corrige los que ya estaban guardados con fecha futura.
- Monitor: muestra "UF publicada hasta" y "dólar al", y avisa si hay fechas imposibles.
- Centro de indicadores: ya no se cae cuando un día no tiene dólar, euro o UTM (muestra —); sin valores de ejemplo inventados en el formulario manual; fechas dd/mm/aaaa.

## 1.78.3 — 23/12/2026
- Vitrina: el estado de resultados muestra los 12 meses (enero a diciembre, hasta el mes de corte) y el total, aperturado por cuenta, a todo el ancho.

## 1.79.0 — 23/12/2026 (limpiezas)
- Rescate RCV: el mensaje dice "Rescate RCV + Honorarios exitoso", muestra los nuevos documentos por Compras, Ventas y Honorarios, y los nuevos auxiliares por Proveedores, Clientes y Honorarios. Sin "vía API".
- Se quitó toda mención a "Firestore" en pantallas y mensajes.
- Observador: arriba dice "Usuario" y "Estudio contable" con los datos reales; ya no ve el ID del estudio, el plan ni la versión. En el portal de la empresa también aparecen usuario y estudio, y el giro solo si la empresa lo tiene.
- Portal observador: botones "Imprimir / PDF" (lo que se ve en la pestaña, en hoja horizontal) y "Excel" (todas las tablas de la pestaña, una hoja por informe).

## 1.80.0 — 26/12/2026
- Agente diario de indicadores (8:30 en horario de verano): compara UF, dólar, UTM e IPC con el SII y el euro con el Banco Central, y corrige lo que falte o difiera, para todos los estudios.
- Un valor oficial ya publicado no se puede cambiar a mano: el sistema avisa cuál es el oficial.
- 30/11/2026: tenía guardados la UF, el dólar y el euro del 17/12/2026. Se usan los oficiales. El IPC de noviembre es 0,6% (figuraba 0%).
- Corrección monetaria: se calcula con los puntos del IPC, igual que el SII (2026: 4,8% para el activo inicial).
- Centro de indicadores: muestra el mes completo, con UTM, IPC mensual y acumulado. El formulario ya no arrastra valores de otra fecha ni guarda ceros.

## 1.81.0 — 26/12/2026
- Activo fijo: cada bien tiene categoría, cuenta de balance, depreciación acumulada y gasto. Se puede editar.
- Carga desde Excel de bienes que vienen de años anteriores, con valor, depreciación acumulada y meses por depreciar. No genera comprobantes y compara con la apertura.
- La depreciación se contabiliza separada por cuenta y ya no busca cuentas por código o nombre: si falta alguna, avisa y no contabiliza.
- Corrección monetaria del activo fijo y de su depreciación acumulada, en comprobante aparte (libros con criterio tributario y régimen que la aplica).
- Cuadratura por cuenta entre los bienes y la contabilidad.

## 1.81.1 — 26/12/2026
- Activo fijo: la cuenta de gasto, el centro de costo y el ítem se eligen por cada activo (no por grupo), con opción de marcar varios y aplicarles lo mismo. A los bienes ya depreciados no se les exige cuenta de gasto.

## 1.81.2 — 26/12/2026
- Carga de activo fijo: la plantilla trae cuenta de activo, depreciación acumulada, gasto, centro de costo e ítem, más hojas con el plan de cuentas, centros, ítems y grupos de la empresa. En pantalla solo se revisa y se graba.
- Los códigos que no existen se informan con su fila. Se puede descargar la planilla con lo avanzado.

## 1.81.3 — 26/12/2026
- Activo fijo: el informe se agrupa por cuenta contable, con subtotales y total general; cada cuenta se abre o cierra. Buscador y filtros por cuenta, categoría, centro de costo y estado. El Excel sale igual, agrupado y con los filtros aplicados.
- Activo fijo: solo considera las cuentas marcadas "Activo fijo = SI" en el plan de cuentas, al elegirlas, cargar la planilla, contabilizar y cuadrar. Avisa qué bienes están en cuentas no marcadas.

## 1.81.4 — 26/12/2026
- Activo fijo: la depreciación acumulada se muestra en negativo (saldo acreedor) en el informe, el Excel, la cuadratura y la carga de planilla.

## 1.82.0 — 27/12/2026
- Activo fijo: depreciación y corrección monetaria mensuales. Cada mes reversa lo contabilizado del mes anterior y contabiliza el acumulado desde enero; enero no lleva reversa y diciembre queda con el año completo. Todo se graba en una sola operación.
- No se puede procesar si el auxiliar no cuadra con la contabilidad (saldo inicial, altas y bajas por cuenta), si falta una cuenta o el IPC, o si hay un mes posterior ya procesado.
- Baja de activos (venta, siniestro, desuso) con los montos que se deben rebajar en la contabilidad. El bien sale del proceso desde el mes de la baja.
- La corrección monetaria usa el IPC hasta el mes anterior al del proceso.

## 1.82.1 — 27/12/2026
- Activo fijo mes a mes: parte en el primer mes sin procesar y, al procesar, pasa al siguiente. Marca los meses que no cuadran.
- Muestra los registros del mes en las cuentas de activo fijo y permite llevarlos al auxiliar desde ahí: "Agregar al auxiliar" con fecha, monto, cuenta y proveedor ya puestos, o elegir el bien dado de baja. Un registro se puede dividir en varios bienes.
- Avisa si un alta o baja cae en un mes ya procesado.

## 1.82.2 — 27/12/2026
- Activo fijo: el informe separa la corrección monetaria del activo y la de su depreciación acumulada (antes mostraba solo el neto), con valor inicial, valor actualizado, depreciación del período, acumulada y valor neto. Se puede ver la mirada tributaria o la financiera sin cambiar el criterio de los libros. El Excel sale con las mismas columnas.

## 1.83.0 — 27/12/2026
- Activo fijo: a los libros va una sola depreciación, la financiera: lineal y con corrección monetaria si el régimen la aplica. Se eliminó la elección de criterio. La tributaria (normal, acelerada o instantánea) corre en paralelo y no se contabiliza.
- Renta anual: propone sola el ajuste a la RLI del activo fijo (agrega la de los libros, deduce la tributaria). Se aplica cuando diciembre está procesado y se puede excluir.
- Informe de activo fijo: vistas Libros, Tributaria y Comparación RLI, con vida útil inicial, transcurrida y saldo.
- Activo fijo: cambios de vida útil financiera desde un mes, saldos de apertura tributarios propios (también en la planilla) y aviso de si libros y tributario cuadran. Agotada la vida útil, no se corrige ni se deprecia.
- Activo fijo: cualquier mes se puede volver a procesar. Reemplaza su comprobante y su reversa del mes siguiente, y si fueron eliminados los contabiliza de nuevo. Botón para deshacer un mes.
- Renta: si falta el año anterior, se piden sus determinaciones (RLI o pérdida, CPT, registros y ajustes temporales) o se marca empresa nueva; sin eso no se cierra el año. La pérdida y las reversas se proponen solas. Gest_Rta parte con el régimen de la empresa.
- Ventanas: eliminar, anular, reactivar y duplicar comprobante quedan sobre el comprobante. En todo el sistema, la última ventana abierta queda encima.

## 1.84.0 — 27/12/2026
- Activo fijo: valor razonable (tasación) por activo, al cierre de un mes. El alza va a una cuenta de patrimonio y la baja a una de resultado; el alza repone antes una pérdida previa y la baja consume antes el superávit del bien. Se contabiliza con el proceso del mes, no se reversa y no toca la tributaria.
- Renta: la pérdida por valor razonable se agrega sola a la RLI. En 14 A, el capital propio lleva solo el activo fijo de valor en libros a valor tributario.

## 1.84.1 — 27/12/2026
- Activo fijo: al dar de baja un bien con superávit por valor razonable, el proceso del mes propone pasar ese saldo a resultados acumulados. Si se deshace la baja o el mes, el traspaso se anula.

## 1.84.2 — 27/12/2026
- Ventanas: ninguna se sale de la pantalla. Si el contenido es más alto, se desplaza por dentro y la cabecera con su botón Cerrar queda siempre visible. Vale para todo el sistema.

## 1.85.0 — 27/12/2026
- Documentos: "Ver" en el RCV y los respaldos previsionales se abren dentro del sistema, en una ventana flotante que se mueve, agranda, minimiza y maximiza. No bloquea el módulo, admite varios documentos en pestañas y sigue abierta al cambiar de módulo.

## 1.86.0 — 28/12/2026
- Boletas de honorarios: baja del SII el PDF de cada boleta recibida, mes por mes, y lo deja en su fila del RCV con el botón "Ver". Las nulas no se bajan; si una nula sigue en el RCV, avisa. El mes se baja solo al sincronizar y el año completo con "Boletas de honorarios (PDF)".
- Boletas de honorarios: lee la glosa del PDF, la muestra en el RCV y la usa como concepto del comprobante al contabilizar.

## 1.87.0 — 28/12/2026
- Honorarios: se incorporan las boletas de prestación de servicios de terceros (BTE) que emite la empresa. Entran al RCV al sincronizar, con su glosa y versión en PDF, y suman a las retenciones del F29 y a la DJ 1879. Las nulas no entran. Cada mes debe cuadrar con el informe del SII; si no, no se registra ninguna y se avisa.
- RCV: el resumen de la sincronización informa si alguna parte no se pudo traer.

## 1.87.1 — 28/12/2026
- Boletas de terceros (BTE): corrige la lectura de cada boleta en el SII. Queda guardada con su glosa, la página original del SII y su PDF con el mismo formato, incluido el código de barras.
- SII: si una consulta se corta por la red, se intenta una vez más (los envíos nunca se repiten).
- RCV: el botón "Cargar CSV/TXT Manual" ahora se llama "Cargar archivos (Excel/CSV)".

## 1.87.2 — 28/12/2026
- Compensaciones: si un comprobante se modificó después de compensar, cada partida vuelve a su documento en vez de rebajar otro. Si una partida ya no existe, la compensación no cuenta. Aplica a Auxiliares, Compensar, detalle de cuenta, cobranza, nóminas, planilla y cierre de año. No cambia los registros guardados.
- Auxiliares: el saldo de cada documento es cargos − abonos. Si son iguales queda en $0, aunque su abono se haya usado en Compensar contra otro documento. La suma de los saldos es siempre el saldo de la cuenta.
- Auxiliares: el Excel sale con fechas dd/mm/aaaa y la fecha de corte es la de Chile.
- Auxiliares: nueva columna "Compensado con otro documento" (también en Excel y PDF), para que cargos, abonos y saldo siempre se expliquen. "Falta por cerrar" ahora se llama "Saldo".

## 1.88.0 — 28/12/2026
- Compensar: marca "C" (naranja sobre verde botella) en cargos y abonos compensados. Si a la fecha consultada estaba abierta y se compensó después, lleva la fecha al lado. Sin C: abierta. El saldo a la fecha no cambia. El Excel y el informe de partidas abiertas traen la fecha y el comprobante de la compensación posterior.

## 1.88.1 — 28/12/2026
- Compensar: la C se ve más tenue cuando la partida se compensó en un mes distinto al suyo.

## 1.89.0 — 29/12/2026
- Auxiliares y compensación: un solo módulo con vistas de Clientes, Proveedores, Honorarios, Personal y Otros. Cada vista muestra solo sus cuentas (las que en el plan exigen RUT o documento).
- Informe simple: cuenta, auxiliar, documento, vencimiento y saldo, sin repetir datos; se puede partir por cuenta o por auxiliar. El detalle de comprobantes se abre en cada documento. PDF y Excel.
- Compensar desde el mismo informe: marcar documentos, parcial, con comprobante si son RUT o cuentas distintas, propuestas del sistema y deshacer.
- Letras: D clientes, A proveedores, H honorarios (compensación automática); C el resto o hecha a mano. También en Compensar.
- Compensar detalle se puede restringir a una vista. Las pantallas anteriores siguen disponibles desde el módulo nuevo.
- Cobranza y Nóminas: el calce de notas de crédito guarda la posición correcta de la línea.

## 1.89.1 — 29/12/2026
- Auxiliares: los movimientos se ven de entrada, una línea cada uno (fecha, comprobante, glosa, cargo, abono), sin abrir documento por documento. "Ver movimientos" permite dejar solo los saldos. El PDF sale igual que la pantalla y el Excel agrega la hoja Movimientos.

## 1.90.0 — 29/12/2026 (Etapa 1: confianza)
- Aging: los saldos salen de los libros. Una factura pagada o compensada ya no aparece como deuda. Avisa cuántos documentos del RCV faltan por contabilizar.
- Flujo de caja: lo real sale solo de los comprobantes. El saldo inicial va aparte, los traspasos entre cuentas propias no son ingreso ni egreso y las facturas sin contabilizar no se suman.
- Nóminas de pago: no se genera el archivo del banco si a un proveedor le falta banco, tipo o número de cuenta. Las notas de crédito rebajan el pago de su proveedor.
- Upgrade contable vuelve a estar disponible para el administrador (no usa IA).
- LRE: la ficha del trabajador tiene la fecha de incorporación al Seguro Social (1124). Si falta, el sistema pide confirmar antes de descargar.
- Clave olvidada: el mensaje ya no revela si un correo está registrado.
- Se eliminaron los testimonios de demostración.

## 1.91.0 — 29/12/2026 (Etapa 1: agentes y permisos)
- Se retiraron los agentes anteriores: Auditoría Agéntica 2040, Hub Pyme 2040, Agente 1 Conciliador, Cuadernos de Inteligencia, Copiloto y Asistente IA.
- Equipo nuevo, definido por resultado: Recolector, Registrador, Cuadrador, Fiscal y Guardián, activos con los 28 controles que ya existían; Enlace queda en preparación. Lo aprendido y la bitácora se conservan.
- Eliminar una empresa: solo el administrador del estudio, y escribiendo su nombre.
- Reglas de la base (se publican con el botón del Súper Administrador): la regla general ya no anula la de la ficha de la empresa. Corrige quién puede eliminar y activa la protección de claves del SII.

## 1.92.0 — 29/12/2026 (Etapa 1: facturación lista para conectar)
- Facturación electrónica: se eliminó la emisión simulada (folios, aceptaciones, "modo producción" y prueba de conexión que no eran reales).
- Queda definido cómo se conecta un facturador autorizado: Gest_OK prepara el documento, el facturador lo emite y devuelve folio y XML. Exige confirmación, y la contabilidad sigue saliendo del RCV. Falta elegir el facturador.

---

## 1.108.0 — 01/01/2027

**DJ 1946, pagos a personas sin residencia en Chile**

- Ficha de cada beneficiario en el exterior, que queda para los años siguientes, y una línea por pago con sus datos del F50.
- Los pagos se pueden traer desde las cuentas donde se contabilizan; avisa los que falta informar.
- Solo ofrece los códigos del F50 que el SII admite para cada operación. Entrega el CSV para el Importador de Datos.

---

## 1.107.0 — 01/01/2027

**DJ 1847 y DJ 1926 (régimen general 14 A)**

- DJ 1847: toma el Balance de 8 Columnas, propone el código del SII y el concepto de resultado de cada cuenta, y el contador los confirma una vez. Propone los valores tributarios y los compara con el capital propio de Gest_Rta.
- DJ 1926: toma los ajustes guardados en Gest_Rta, propone sus códigos y comprueba que la renta líquida cuadre con el balance y con lo guardado.
- Ambas entregan el CSV para el Importador de Datos del SII.
- Gest_Rta guarda el detalle de la renta líquida. Las rentas guardadas antes de esta versión se deben abrir y guardar otra vez.

---

## 1.106.0 — 01/01/2027

**DJ 1943 y tasas de la reforma tributaria (Leyes 21.850 y 21.866)**

- DJ 1943 para renta presunta y contabilidad simplificada: calcula la renta por predio o vehículo, propone el crédito, reparte por participación e informa los retiros. Queda fuera para personas naturales y empresarios individuales.
- Tasa de Primera Categoría por año comercial en una sola tabla: 14 A 27 % en 2026, 25,5 % en 2027, 24 % en 2028 y 23 % desde 2029. Pro Pyme General pasa a 23 % desde 2029.
- Corregido: Pro Pyme General 2024 sugería 10 % y es 12,5 %. Una hoja de Renta nueva usa la tasa del año que se está viendo.
- Renta avisa si la tasa guardada no es la legal del año. El F29 avisa la rebaja del PPM de enero a marzo en 14 A.

---

## 1.105.0 — 01/01/2027

**CSV para el Importador de Datos del SII, DJ 1909 y DJ 1947**

- Descargar CSV para el SII en la 1835, 1909, 1947 y 1948. No requiere certificación: el contador lo sube y confirma en sii.cl. La 1887 y la 1879 esperan que el SII publique el formato 2027.
- DJ 1909 (14 A y 14 D N° 3): lee los gastos rechazados de la contabilidad, pregunta a quién benefició cada uno y calcula el beneficio mínimo por uso de bienes.
- DJ 1947 (14 D N° 8): trae base imponible, PPM y propietarios de Gest_Rta, reparte por participación y suma los retiros de cada uno.

---

## 1.104.0 — 01/01/2027

**DDJJ según el régimen, DJ 1948 y configuración de arriendos**

- Declaraciones Juradas parte en "Las de esta empresa": muestra solo las que corresponden a su régimen, con condición y plazo. Si el régimen no está definido, lo pregunta.
- DJ 1948 de retiros, remesas y dividendos para 14 A y 14 D N° 3: se configuran las cuentas, avisa si no exigen RUT, lee los movimientos, imputa por fecha contra los registros y calcula el crédito. Informa accionistas aunque no haya dividendos.
- DJ 1835: cada propiedad define su cuenta, cómo se reconoce (RUT, centro de costo o cuenta exclusiva) y a qué mes corresponde el comprobante. Avisa diferencias con la contabilidad.
- DJ 1835: contrato por propiedad, con archivo en PDF o foto, y cálculo de los montos en pesos o UF.
- La configuración pasa al año siguiente; las respuestas y los montos no.

---

## 1.103.0 — 01/01/2027

**DJ 1835: bienes raíces arrendados (AT 2027)**

- Nueva pestaña en Declaraciones Juradas: ficha por propiedad con rol, comuna, arrendadores, destino y arriendo de cada mes. La ficha queda guardada y cada año solo se agregan los montos.
- Propone los montos desde la contabilidad, según la cuenta de arriendo y el RUT del arrendador.
- Sirve para la empresa arrendataria y para el corredor de propiedades.
- Aplica las validaciones del SII y arma el archivo con el formato oficial. El archivo sigue bloqueado hasta la certificación.

---

## 1.102.0 — 01/01/2027

**DJ 1887 y 1879: archivo con el formato oficial AT 2027 y validaciones del SII**

- Generador del archivo para el SII según el Formato de Registro AT 2027. Sigue bloqueado en pantalla hasta tener la certificación como casa de software.
- Se revisan validaciones publicadas por el SII antes de declarar: RUT de empresa, impuesto sobre 43%, mayor retención, renta en cero y RUT propio.
- Avisa qué datos faltan en la ficha de la empresa para el archivo.
- 1879: los pagos por Isla de Pascua marcan su mes y suman en los honorarios sin actualizar, como lo valida el SII.

---

## 1.101.0 — 31/12/2026

**DJ 1887 y 1879 según las instrucciones AT 2027 del SII**

- Las pantallas de la 1887 y la 1879 del año comercial 2026 usan el motor nuevo, con los códigos del formulario 2027. Los años anteriores quedan como estaban.
- 1887: letra F para finiquitados, montos del finiquito, colación y movilización del sueldo empresarial como renta neta, ingreso mensual sin actualizar, leyes sociales e imponible actualizada.
- 1879: una línea por RUT, directores con tasa 10% y 35%, y total de honorarios sin actualizar.
- El sistema muestra lo que falta confirmar y guarda las respuestas del contador por empresa y año.
- Planilla de revisión con los códigos del formulario. El archivo para el SII sigue bloqueado.

---

## 1.100.1 — 31/12/2026

**DDJJ de renta: archivo antiguo bloqueado y motor nuevo**

- DJ 1887: se bloquea la descarga del archivo para el SII, porque generaba un formato antiguo. Los montos siguen como borrador.
- Base del motor de DDJJ (1887 y 1879), separado de Gest_OK y con una ficha por año tributario. Todavía no está conectado a las pantallas.
- El motor no supone datos: lo que falta queda pendiente y, sin estructura oficial del SII, no entrega archivo.

---

## 1.100.0 — 31/12/2026

**Años de registro 2023 y 2024, por estudio**

- Nuevo dato en Súper Admin → ficha del estudio: "Primer año contable" (2025, 2024 o 2023). Sin cambiarlo, todo sigue desde 2025.
- En 2023 y 2024 se digitan o importan comprobantes y se trabajan auxiliares, cobros, pagos, conciliaciones, compensaciones y cierre/apertura de año.
- Los procesos no operan en esos años: sueldos, RCV, centralizaciones, F29, activo fijo, rendiciones, compras, ventas, inventario y renta. El módulo lo avisa y Finanzas rechaza el asiento.
- Los años nuevos se crean con sus 12 meses cerrados; se abren en Períodos Contables.
- Al cambiar el año arriba, el mes de trabajo cambia también a ese año (antes quedaba en el año anterior).

---

## 1.99.1 — 30/12/2026

**Cobranza y Nóminas: se ven las partidas sin documento**

- Lo que está en el saldo de clientes o proveedores y no tiene RUT o número de documento, o es un saldo a favor, ahora aparece en un recuadro con fecha, comprobante, glosa, motivo, antigüedad y monto. Antes sumaba en las tarjetas y la lista salía vacía.
- El número de comprobante lo abre directamente para completarlo. También salen en la exportación CSV de Cobranza.

---

## 1.99.0 — 30/12/2026

**Estados financieros: sin firma en Finanzas, siempre firmados en Tributario**

- Finanzas: balance de 8 columnas, balance IFRS y estado de resultados salen sin firma ni datos del contador o del representante legal.
- Tributario: módulo nuevo "Estados financieros firmados" con los mismos tres informes (mismas pantallas y cifras). Solo salen firmados: al descargar o imprimir, el contador autoriza su firma; si no la autoriza, no se genera nada. El archivo termina en "_Firmado".
- Un usuario sin firma guardada, o cuya firma no corresponde al RUT del contador indicado, no puede emitirlos. El perfil de solo lectura tampoco.

---

## 1.98.0 — 30/12/2026

**Firma del contador en el balance IFRS, el estado de resultados acumulado y las determinaciones de renta**

- Balance IFRS y estado de resultados acumulado: nombre y RUT de quienes firman (se pregunta lo que falte) y "Firmar este documento con mi firma", siempre desmarcado al abrir.
- Renta anual y Gest_Rta: botón "PDF y firma" (antes solo se exportaban a Excel). RLI e impuesto, capital propio y registros empresariales (14 A y 14 D N° 3); base imponible, capital propio simplificado y propietarios (14 D N° 8). Cada documento se autoriza por separado; en Gest_Rta avisa si el año sigue en borrador.
- La firma sale más grande, en proporción a la línea del contador, y la cruza un poco como al firmar a mano.
- Las firmas quedan siempre en la misma hoja que los totales.

---

## 1.97.0 — 30/12/2026

**Mi firma: el balance de 8 columnas sale firmado por el contador desde el sistema**

- En la ventana de impresión del balance: "Agregar mi firma" (dibujada con dedo o mouse, o desde una foto en papel blanco). Se guarda en el espacio privado del usuario: ningún otro usuario la ve ni la usa.
- "Firmar este balance con mi firma" parte apagado en cada documento. Solo funciona si el RUT del contador es el del dueño de la firma, y cada uso queda en el registro de auditoría.
- Es la imagen de la firma, no una firma electrónica avanzada.

---

## 1.96.2 — 30/12/2026

**Quiénes firman el balance: el sistema pregunta lo que falta**

- La ventana de impresión del balance de 8 columnas muestra nombre y RUT del representante legal y del contador. El representante se toma de la ficha de la empresa; lo que falte se pide ahí mismo y se recuerda en ese navegador.
- Un correo ya no se usa como nombre. Si falta un dato, el sistema avisa antes de generar; si un RUT no es válido, no genera.

---

## 1.96.1 — 30/12/2026

**Firmas en los balances**

- El contador que firma se indica en la ventana de impresión del balance de 8 columnas (nombre y RUT). Se propone el administrador del estudio, se puede cambiar y queda recordado en ese navegador; también sale en el balance IFRS y en el estado de resultados.
- PDF del balance de 8 columnas: las firmas quedan siempre en la misma hoja que los totales (antes podían quedar solas en una hoja en blanco).
- Balance de 8 columnas, balance IFRS y estado de resultados: bajo la firma van el nombre y el RUT del representante legal registrados en la ficha de la empresa. Si no están registrados, no se pone nada (antes salía el RUT de la empresa).
- En la vista previa del balance de 8 columnas las firmas ya no se salen de la hoja.

---

## 1.96.0 — 30/12/2026

**El comprobante contable se digita en su propia pestaña**

- Crear o modificar un comprobante ya no abre una ventana encima: abre una pestaña. Se puede ir a mirar el Mayor u otro módulo y volver sin perder lo digitado.
- Parte con dos líneas. Al completar la última (cuenta y monto) aparece otra sola.
- Las líneas en blanco se quitan solas al guardar. Un monto sin cuenta se avisa con su número de línea y no se guarda nada hasta corregirlo.
- Teclado: Enter avanza al campo siguiente y, después del monto, a la línea de abajo; flechas arriba y abajo cambian de línea. Siguen Ins (agregar línea) y F2 (guardar). Enter ya no guarda el comprobante.
- Antes de cerrar o reemplazar un comprobante con cambios sin guardar, el sistema pregunta.
- Al modificar un comprobante se conservan el tipo de documento y la moneda de las líneas que no cambiaron (antes se perdían).

---

## 1.95.0 — 29/12/2026 · Kardex: sin cuentas adivinadas

- Movimientos manuales: la contrapartida la elige el usuario y el sistema propone la última que usó. Antes la buscaba por código o nombre, y podía caer en cualquier cuenta.
- Toma física: se escribe lo contado y el sistema calcula si sobra o falta. Antes solo sumaba, y en la bodega restaba.
- Devolución de cliente (entra) y a proveedor (sale) por separado. Las compras y devoluciones a proveedor se contabilizan con su documento del RCV.
- No se puede sacar ni traspasar más de lo que hay en la bodega. Lo que sale va al costo promedio.
- Movimiento, stock y comprobante se graban juntos.

---

## 1.94.0 — 29/12/2026 · Gestión comercial se une a Ventas y Compras

- Se retiró Gestión comercial: contabilizaba cotizaciones y órdenes como si fueran facturas. Sus registros, si los hubiera, no se borran.
- Ventas: cotización con número, vigencia e impresión propios. No contabiliza; cuando el cliente acepta, pasa a orden de venta.
- La entrega baja el stock y registra el costo de venta al costo promedio; la recepción sube el stock y recalcula ese costo. Al anular, todo vuelve a como estaba.
- Comprobante, stock y orden se graban juntos: si algo no cumple, no se graba nada. Si otra persona cambió la orden, avisa.
- Bodega, control de stock insuficiente, aviso de stock mínimo, centro de costo e ítem por línea en Ventas y Compras.
- Kardex: el costo que ya registró una entrega, y los traspasos entre bodegas, no se centralizan otra vez. Usa las cuentas de Parámetros RCV. Un ingreso manual recalcula el costo promedio en vez de reemplazarlo.
- Las facturas entran por el RCV. Las empresas sin Ventas o Compras las registran directo, como siempre.

---

## 1.93.1 — 29/12/2026 · Portal del cliente con el mismo cálculo

- Portal del cliente (balance, saldos por cobrar y pagar, cuenta corriente, vencimientos y vitrina): después de una apertura de año los saldos se sumaban dos veces. Ahora parten desde la apertura.
- El resultado de un año ya cerrado se sigue mostrando: antes, el asiento de cierre lo dejaba en cero.
- Antigüedad por cobrar y por pagar de la vitrina: mismo cálculo que Antigüedad de deudas; incluye lo que vence a más de 30 días.
- Un documento sin vencimiento ya no recibe un plazo supuesto de 30 días: se cuenta desde su fecha.

---

## 1.93.0 — 29/12/2026 · Etapa 2: un solo cálculo de saldos

- Cobranza, Nóminas de pago, Pago de remuneraciones, Cuenta del personal, Estado de cuenta por RUT y Antigüedad de deudas usan el auxiliar único. Una factura muestra el mismo saldo en todas, y el total es el del mayor.
- Cobranza y Nóminas: lo pendiente sale de los libros, no del RCV. Los documentos sin contabilizar se ven aparte y no suman. Las notas de crédito rebajan solo su saldo.
- Protección contra pagos o cobros repetidos: se bloquea el documento que ya está en una nómina o recaudación que no lo rebajó, o que tiene un abono en otra cuenta. No se puede pagar más que lo pendiente.
- Cobranza rebaja la cuenta donde está cada factura; antes tomaba la primera cuenta de clientes que encontraba.
- Los días de atraso cuentan desde el vencimiento o, si no lo trae, desde la emisión.
- Estado de cuenta por RUT: el pago escrito de otra forma cierra su factura, y las cuentas de resultado ya no aparecen "por cobrar" ni "por pagar".
- "Aging de Deudas" ahora se llama "Antigüedad de deudas".

---

## 1.42.2 — 2026-12-05
- Balance de 8 columnas › detalle de cuenta › Documentos abiertos: ahora incluye las partidas sin documento (pagos, abonos o ajustes sin referencia) en su propio grupo por auxiliar. Antes se dejaban fuera, y los documentos abiertos mostraban solo los cargos (por ejemplo, Clientes con 482.596.225 abiertos cuando el saldo era 73.892.806). Se agrega el total abierto y un aviso de si cuadra con el saldo de la cuenta.

---

## 1.42.1 — 2026-12-04
Carga Masiva de Comprobantes, protección contra duplicados:
- Bloquea un archivo donde el mismo IdSistema aparece en más de un comprobante (se pisarían entre sí).
- Avisa en amarillo cada comprobante nuevo igual a uno existente (misma fecha, cuentas, montos, RUT y documento) o a otro del mismo archivo; para guardar hay que quitarlos o marcar "Confirmo que no son duplicados".
- La vista previa dice cuántos comprobantes reemplazan y cuántos son nuevos.
- Al reemplazar, cada línea busca su original por cuenta, montos y RUT (aunque se haya movido de lugar por agregar o borrar líneas), y conserva sus calces y conciliación.

---

## 1.42.0 — 2026-12-03
**Conciliación bancaria**
- El saldo según libros de la conciliación ahora parte desde la última apertura, igual que el libro mayor. Antes sumaba todos los comprobantes desde el inicio y, si existían los años anteriores además de la apertura, el saldo quedaba duplicado.

**Agentes (aprenden y son más fáciles de usar)**
- Cada elemento de una observación (una partida, un RUT, un calce sugerido, un movimiento de cartola, un proveedor, una cuenta) se puede marcar "No corresponde" con su motivo. El agente lo recuerda en todos los meses, deja de contarlo y dice cuántos descartó. En "Lo que los agentes aprenden de ti" se ven todos y se pueden volver a considerar.
- "Todo el equipo": corre los cuatro agentes de una vez y entrega un solo informe.
- Se ven todos los elementos de cada observación ("Ver los N"), no solo los primeros.
- Tesorería: para cada movimiento de cartola sin explicar muestra la cuenta que propone el sistema (regla guardada, RUT de la glosa, historial o diccionario); partidas antiguas resumidas por RUT; RUT genéricos (VARIOS, 99-K) aparte; calces dentro del mismo comprobante (apertura) aparte; conciliación creada sin cartola se informa como tal.
- Revisor: conciliación sin cartola dice eso y no "descuadrada"; rubros IFRS: solo avisa las cuentas que el sistema no puede clasificar con seguridad.
- Registro: XML exigidos solo del lado que la empresa carga (compras, ventas o ambos); si una propuesta de cuenta no corresponde para un proveedor, ya no se le propone.

---

## 1.41.0 — 2026-12-03
- **Comprobantes a Excel**: botón "Exportar Excel" en la lista de comprobantes (exporta los filtrados) y botón "Excel" en cada comprobante. Mismo formato de la Carga Masiva, con todos los análisis (auxiliar, documento, vencimiento, centro de costo, ítem, proyecto, producto, referencia bancaria, divisas y columnas propias) y la columna IdSistema.
- **Volver a cargar el Excel modificado**: en Carga Masiva, las filas con IdSistema reemplazan el mismo comprobante (mismo número, validado por Finanzas, período abierto). Las líneas que siguen en la misma posición y cuenta conservan sus calces y conciliación. Sin IdSistema, el archivo sirve de modelo para comprobantes nuevos. Los montos exportados no se reconvierten de divisas.
- **Duplicar comprobante**: botón "Duplicar" con fecha nueva (propone el mismo día del mes siguiente) y glosa editable; copia cuentas, montos y análisis, sin calces ni conciliación.
- Corregido en la Carga Masiva: la columna FolioDocumento se tomaba como número de comprobante y TipoCambio como tipo de comprobante.

---

## 1.40.1 — 2026-12-03
- Panel Súper Admin > Datos: "Reglas de seguridad de la base de Producción". Muestra si Producción tiene las reglas al día y las publica con confirmación (incluye la protección que impide guardar claves SII sin cifrar). Guarda las reglas anteriores y permite volver a ellas con un botón.

---

## 1.40.0 — 2026-12-03
Paso a producción de V2 (a pedido de Ramón, sin pruebas adicionales; mejoras y cambios se piden en producción).
- **Base común**: solicitud de asiento (todo comprobante pasa por Finanzas), maestro de RUT, conector SII único con SimpleAPI de respaldo, Previred e indicadores como servicio común, alertas con PDF, inicio ordenado por áreas.
- **Claves SII**: se copian cifradas a la bóveda del servidor la primera vez que se usan; en esta etapa no se borran de la ficha (la vuelta atrás sigue funcionando).
- **Finanzas**: análisis de cuentas con calce automático y meses compuestos; Balance IFRS con rubro por cuenta y estados para imprimir.
- **Comercial**: contabilización de compras aprendida desde el XML, XML y ZIP del software del cliente (tildes corregidas), acuse de recibo y estado de ventas (solo lectura), factura MIPYME fase 1 y fase 2 (la emisión real sigue apagada por empresa).
- **Personas**: Previred 105, centralización, LRE, cuenta corriente del personal.
- **Tributario**: F29 con ILA, Gest_Rta 14 D3 / 14 A, DDJJ 1887/1879 (letras C/P), certificados N° 6 y N° 2 con factores oficiales del SII 2024 y 2025.
- **Otros**: depreciación financiera y tributaria, cobros y pagos unidos, costo de ventas, rentabilidad por proyecto, presupuesto contra real, Vitrina de informes.
- **Equipo de agentes** (solo leen y proponen): Registro, Tesorería, Tributario y cierre, Revisor; tablero de cartera del estudio. Los agentes antiguos siguen congelados.
- Corregido: pantallas que se caían al abrir (certificados N° 6 y N° 2, informe de partidas pendientes).

---

## 1.39.13 — 2026-12-03
- Agentes de IA congelados (fuera de operación) por decisión del dueño: agente de reclasificación, Agente 1 conciliador IA, centros agénticos 2040 y copiloto IA de los cuadernos; el formato agéntico 2040 se comporta como el normal. No se ven, no se abren y el servidor rechaza sus llamadas. Interruptor único: `src/utils/agentesCongelados.ts` y `AGENTES_CONGELADOS_SRV` en `api/index.ts`.

---

## 1.39.12 — 2026-12-02
- Descontabilizar desde el RCV una factura ya pagada: el pago y su conciliación bancaria no se tocan (como antes), y ahora se deshacen los pareos del análisis de cuentas que usaban la factura eliminada. El pago queda libre para parearse con la factura cuando se vuelva a contabilizar (antes seguía "calzado" con una factura inexistente y la nueva quedaba como impaga).
- El análisis de cuentas ignora los pareos que apuntan a comprobantes eliminados o anulados, incluidos los que ya existían.
- Ficha del auxiliar: la glosa predeterminada y las cuentas de personal, deudores varios y acreedores varios ahora se guardan (se ingresaban pero se perdían al grabar).

## 1.39.11 — 2026-12-02
- Manda el RCV: "Cargar XML de facturador" ya no crea documentos en el RCV. Cada XML se asocia a su documento del RCV por RUT, tipo y folio, en el mes del RCV aunque la fecha de emisión sea de otro mes. Un XML sin documento en el RCV queda guardado y se informa. Volver a cargar el mismo XML no duplica: solo actualiza su registro, y el aviso lo dice.
- Botón "Ver": aparece solo en los documentos que tienen su XML guardado (cargado o descargado del SII).
- Pendientes en ambos sentidos: un XML cargado cuyo documento aún no está en el RCV queda esperando (aviso "XML esperan su documento en el RCV") y se asocia solo cuando el documento aparece; los documentos del mes sin su XML se muestran con un clic.
- Filtros en la grilla del RCV: buscar por RUT, razón social, folio o monto; por tipo de documento; pendientes o contabilizados; con o sin XML.
- Duplicados entre meses: la misma factura en dos meses se reconoce como duplicada; se conserva la contabilizada o la del RCV del SII. Al cargar XML se ofrece eliminar las copias que dejó una carga anterior en otro mes (solo no contabilizadas). Depurar duplicados pide confirmación y nunca borra si hay más de una contabilizada.
- Carga manual del RCV: un archivo sin el formato del RCV del SII, o un XML, se rechaza completo; las filas sin RUT válido o sin folio se omiten y se informan (antes se creaban registros con RUT 66.666.666-6, monto $0 y folio inventado). Depurar duplicados ofrece eliminar esos registros de relleno no contabilizados.

## 1.39.10 — 2026-12-02
- Libro mayor: al pedir un período o un rango de fechas ahora muestra el saldo inicial (antes partía siempre en $0) y el saldo final lo incluye, también en el PDF.
- Libro mayor: un rango que cruza el cierre de año (ej.: 01-01-2025 al 31-03-2026) ya no duplica los saldos: la apertura que cae dentro del rango no se vuelve a sumar, porque sus partidas ya están en el listado; el cierre sí se muestra.
- Aparecen también las cuentas con saldo aunque no tengan movimientos en el rango.

## 1.39.9 — 2026-12-02
- Análisis de cuentas: en empresas con apertura de año, el saldo de la cuenta salía duplicado (se sumaban los movimientos del año anterior y además la apertura, que ya los trae). Ahora se cuenta desde la última apertura vigente a la fecha de análisis. Los pareos que usan movimientos anteriores a la apertura ya no se aplican: esa partida viene en la apertura y se parea contra ella.
- Compensar todas las cuentas: solo considera los movimientos desde la apertura.

## 1.39.8 — 2026-12-01
- Exportaciones (110, 111, 112): se contabilizan en pesos con el tipo de cambio del documento (XML), el mismo con que el SII las registró en el RCV. El cliente extranjero guarda la moneda, el monto en moneda extranjera y el tipo de cambio. Si el XML no trae pesos se usan los del RCV; sin ninguno no se contabiliza.
- RCV: las notas de crédito (61 y 112) restan en los totales del período y la tarjeta de exportaciones muestra su monto.

## 1.39.7 — 2026-12-01
- SII: Gest_OK cierra la sesión en el SII al terminar cada consulta (RCV, XML, F29, datos de la empresa). El SII limita las sesiones abiertas a la vez por RUT y estaba rechazando el ingreso con "superado el máximo de sesiones autenticadas".
- Si el SII igual rechaza por ese motivo, el mensaje lo explica en palabras simples.

## 1.39.6 — 2026-11-30
- Emisión DTE: la pestaña "Documentos emitidos" muestra los documentos reales del SII por año (descarga mes a mes), incluida la exportación con su moneda y su equivalente en pesos, y el estado contable según el RCV. Antes consultaba sólo enero y decía que no había documentos.
- Se eliminó el rescate antiguo que completaba datos inventados y el botón que borraba todo el RCV de la empresa.
- Las credenciales del SII y el certificado se configuran sólo en el panel del estudio (botón de llave), ya no dentro del módulo.
- Documentos emitidos del RCV: el total ya no suma dólares como pesos; la exportación va en su propia línea.

## 1.39.5 — 2026-11-29
- Nuevo logo de Gest_OK: "Gest_" con el timbre OK naranja. Grande en la pantalla de ingreso y la portada; discreto (más chico y transparente) dentro del sistema. También en la pestaña del navegador.
- Panel del estudio: se quitó la marca repetida; ahora muestra el nombre del estudio.

## 1.39.4 — 2026-11-28
- RCV: al sincronizar compras y ventas, Gest_OK descarga solo (en segundo plano) los XML de los documentos del mes y de hasta dos meses antes, y los deja guardados; un aviso abajo a la derecha muestra el avance.
- RCV: botón "Ver" en cada documento que abre la factura en PDF desde el XML guardado (sin volver a descargar del SII).

## 1.39.3 — 2026-11-28
- Indicadores previsionales para TODO el sistema desde previred.com: el servidor lee la página oficial (UF al último día, UTM/UTA, topes AFP/IPS/AFC, rentas mínimas, tasas AFP, SIS, seguro social, AFC, asignación familiar) y los guarda en la colección global. Se actualiza solo cada día y cuando un mes no tiene indicadores; todas las empresas usan los mismos.
- Prioridad: indicadores globales (Previred o corregidos a mano por el Super Admin, que la lectura automática no pisa) → ajuste de una empresa sólo si se fijó para ella.
- Super Admin: botón "Traer de Previred (mes vigente)".

## 1.39.2 — 2026-11-28
- Formato chileno (miles con punto, decimales con coma) en todos los casilleros numéricos del sistema: remuneraciones (incluidos los indicadores del mes y los parámetros de cada trabajador), ventas, compras, activo fijo, bancos y demás módulos. Sólo los años quedan sin separador.
- Remuneraciones: la UF del mes es la oficial del ÚLTIMO DÍA del mes (la que usa Previred), sincronizada con el Banco Central/SII; ya no se usan valores estimados para meses sin publicar. Si la UF guardada para el mes no coincide con la oficial, se avisa con un botón para corregirla. "Restablecer oficiales" sincroniza antes de cargar.

## 1.39.1 — 2026-11-28
- Remuneraciones: cada mes es independiente.
  - Las novedades del mes (sueldo del mes, días, horas extras, bonos, descuentos) se graban en la base del estudio y se ven en línea; si no se pueden grabar, se avisa (antes podían quedar sólo en el navegador). Se migran las novedades guardadas con la versión anterior.
  - Estados del mes: Vista previa → Procesado (liquidaciones grabadas, se puede corregir y reprocesar) → Cerrado (liquidaciones fijas). Botones "Procesar mes", "Cerrar mes" y "Reabrir".
  - Al procesar o cerrar, el sueldo base usado queda fijo en ese mes: subir un sueldo después no cambia los meses anteriores.
  - Un mes procesado ya no se recalcula solo con los datos actuales de la ficha; un mes cerrado no se puede modificar ni limpiar sin reabrirlo.
  - Nuevo "Aplicar desde este mes": registra el nuevo sueldo en la ficha con vigencia desde el mes elegido.

## 1.39.0 — 2026-11-27
- **Compras: XML de los documentos recibidos desde el facturador gratuito del SII.** Botón "Documentos recibidos (XML)" en el RCV: descarga los XML del mes (respaldo de documentos recibidos del portal MIPYME), los guarda y muestra la versión impresa en pantalla, PDF y XML. Sólo están los documentos que llegaron a la casilla del SII.
- En los recibidos no se imprime resolución ni unidad del SII del proveedor (el respaldo no las trae; no se inventan).

## 1.38.0 — 2026-11-25

## 1.38.4 — 2026-11-27
- Firmas del contador sin la mención al Colegio de Contadores (en Chile no es obligatorio colegiarse): Balance 8 columnas, Balance IFRS y Estado de Resultados, en impresión y PDF.

## 1.38.3 — 2026-11-27
- Renta anual y Gest_Rta: casillero de corrección monetaria (reajuste) de los PPM; PPM actualizados como crédito y en la asignación a propietarios.
- Balance 8 columnas: firmas centradas en la impresión y en el PDF; si no caben en la última hoja, van en una página nueva.

## 1.38.2 — 2026-11-27
- Formato chileno en los casilleros numéricos de Renta anual, Gest_Rta, licencia Gest_Rta y F29: miles con punto y decimales con coma (77.000.000 · 12,5%). Se puede escribir o pegar con o sin puntos.

## 1.38.1 — 2026-11-27
- Renta anual y Gest_Rta se actualizan en línea con la contabilidad, igual que el Balance de 8 columnas:
  - Renta anual: el capital aportado sigue a las cuentas de capital (salvo que el contador lo fije a mano; botón "Seguir a la contabilidad").
  - Gest_Rta: el CPT inicial sigue al CPT final del año anterior o a los saldos de apertura (salvo ajuste manual); el año anterior y los saldos de apertura se escuchan en tiempo real.
  - Liquidaciones de sueldo, trabajadores y parámetros RCV ahora se actualizan en tiempo real en toda la empresa.

## 1.38.0 — 2026-11-27
- **Gest_Rta (módulo adicional de Renta anual), fase 1: Pro Pyme Transparente (14 D N° 8).**
  - Propuesta del Recuadro N° 22 del F22 (códigos 1600 a 1630): ingresos percibidos y egresos pagados desde el RCV, cuentas corrientes de clientes/proveedores/honorarios al 31-12, liquidaciones de sueldo y pérdida de arrastre. Cada línea muestra su fuente y el detalle por documento; el contador ajusta cualquier línea con su motivo.
  - Supermercados fuera por defecto (como la propuesta del SII), con opción de incluirlos.
  - CPT simplificado, asignación a propietarios con PPM (base DJ 1947), saldos de apertura, cierre/reapertura con historial y exportación a Excel.
- Licencia Gest_Rta en el Super Admin: contratado sí/no, modalidad (todo el estudio, por empresa o cupo de empresas), precio negociado (UF/CLP), periodicidad, vigencia y notas. El administrador del estudio lo activa por empresa respetando el cupo.
- Reglas Firestore: los módulos contratados y la licencia sólo los cambia el super usuario (requiere publicar firestore.rules).

## 1.37.6 — 2026-11-26
- F29 Gest_OK: misma estructura del F29 del SII (líneas 1 a 144, con sus códigos y signos), con diseño propio en tonos naranjos, pasteles y turquesa. Encabezado con período, RUT, razón social y folio.
- Tasa PPM modificable directamente en el formulario (acepta coma decimal, permite 0). Al cambiar de régimen se propone su tasa, salvo que el contador haya fijado otra.
- Remanentes del mes anterior modificables en el formulario: crédito fiscal IVA (504) y crédito empresas constructoras (128), con opción de volver al arrastre automático.

## 1.37.5 — 2026-11-26
- **Crédito Especial Empresas Constructoras (CEEC) corregido.** Ya no rebaja el débito IVA: va en Créditos especiales (Cód. 126 del mes + 128 remanente anterior reajustado = 571) y se imputa contra PPM, retenciones e IVA (Cód. 547). Lo que sobra queda como remanente CEEC (Cód. 130), separado del remanente de IVA; el de diciembre se recupera en la Renta y no pasa a enero.
- Asiento del F29: reajuste del remanente CEEC y su imputación (primero contra PPM/retenciones, luego contra IVA por pagar); pide la cuenta "Crédito especial empresas constructoras" la primera vez.
- **F29 Gest_OK:** nueva pestaña con la estructura del F29 del SII (secciones, líneas y códigos) con diseño propio. Compacto = sólo lo que afecta a la empresa; Completo = todo el formulario.

## 1.37.4 — 2026-11-26
- F29: el reajuste del remanente (Art. 27 DL 825) = UTMs que se arrastran × variación de la UTM entre el mes de origen y el mes declarado, redondeado a pesos. El remanente del mes = lo registrado en el F29 anterior + reajuste.
- Asiento del F29: el crédito del mes se rebaja de IVA Crédito Fiscal y el remanente anterior reajustado de la cuenta Remanente (antes se rebajaba todo de IVA Crédito).
- Contabilidad sin decimales: todo asiento se registra en pesos enteros (los cálculos pueden usar decimales).

## 1.37.3 — 2026-11-26
- F29: el remanente (Cód. 504) se arrastra siempre del F29 del mes anterior, actualizado con la UTM del mes; también en borradores ya guardados. Se respeta lo declarado/pagado y el remanente fijado a mano (con botón para volver al arrastre). Avisa si falta guardar un mes intermedio.

## 1.37.2 — 2026-11-26
- **Pestañas como hojas de Excel:** cada módulo abierto en una pestaña queda vivo mientras la pestaña exista; al ir a otra pestaña y volver conserva su período, filtros y lo que se estaba trabajando. Se descarta al cerrar la pestaña.
- F29: el período elegido se recuerda durante la sesión, también al salir y volver a la empresa.

## 1.37.1 — 2026-11-25
- Nóminas de pago: cada documento se cancela contra la cuenta por pagar donde quedó registrado (o la del auxiliar, o la de Parámetros RCV). Ya no se busca la cuenta por nombre; si no hay cuenta definida, avisa qué documentos y no contabiliza.

## 1.37.0 — 2026-11-25
- **Otros impuestos del Registro de Compras, con su detalle.** IVA sin derecho, impuestos a combustibles, ILA, Art. 37 y tabacos se leen tal como los informa el SII (código, valor, tasa y si va como "Impto. Sin Derecho a Crédito"), por CSV y por la API propia (`getDetalleCompraExport`). Un documento con varios impuestos (varias filas) queda como un solo documento.
- Corrección: la columna "Impto. Sin Derecho a Credito" del CSV del SII se leía como "IVA sin derecho". Ahora va separada.
- Contabilización de compras: impuestos con derecho a crédito (ILA, Art. 37, diésel si la empresa lo recupera) a la cuenta de impuestos adicionales; sin derecho (gasolina, sin derecho, tabacos) al costo. Un código sin catalogar NO se contabiliza.
- Parámetros RCV: opción "La empresa recupera el impuesto específico al diésel" (F29 [127]).
- F29: tabla informativa de otros impuestos del período por código (no suman al crédito fiscal IVA).
- Al volver a sincronizar o cargar el CSV, los documentos ya cargados reciben el detalle (si están contabilizados no se tocan sus montos).

## 1.36.0 — 2026-11-25
- F29, crédito fiscal: un documento con "IVA sin derecho" perdía también su IVA recuperable (se excluía completo del cód. 520). Ahora cada casillero se alimenta como en el RCV del SII: el IVA recuperable va al crédito según el tipo de compra; el IVA sin derecho es informativo y no rebaja el recuperable.
- RCV: la diferencia entre el total y neto + IVA + exento se registraba como "IVA sin derecho, Cód. 1" aunque fuera otro impuesto (combustibles, ILA). Ahora es "otros impuestos" salvo que el IVA recuperable venga en 0. Las compras ya guardadas con ese error se corrigen solas al abrir el RCV. Supermercados ya no se trata como IVA sin derecho.
- F29: casilleros con sus códigos correctos: 519/520 facturas del giro, 524/525 activo fijo, 527/528 notas de crédito, 531/532 notas de débito, 761/762 supermercados, 765/766 bienes inmuebles, 564/521 sin derecho (informativo), 504 remanente. Cantidades de documentos por casillero. Boletas 35 y comprobantes 48 (POS) van a boletas. Exportación del resumen con los códigos reales (502, 111, 513, 510, 020, 142, 563…).
- API propia del SII y carga CSV: se guardan tipo de compra, IVA no recuperable y su código, IVA activo fijo, IVA uso común y otros impuestos, cada uno en su campo.
- Remanente en UTM para el mes siguiente se guarda sin redondear a 2 decimales.

## 1.35.0 — 2026-11-25
- F29: cada concepto que mueve una cuenta (IVA débito, IVA crédito, IVA por pagar, remanente, corrección monetaria, IVA postergado, PPM, retención honorarios, impuesto único, impuestos por pagar) usa SOLO la cuenta que el usuario le asignó. La primera vez, y cada vez que aparece un concepto nuevo, el sistema pide la cuenta antes de contabilizar (con una sugerencia de su plan, que hay que confirmar) y la deja guardada para los meses siguientes. Sin cuenta, no se contabiliza.
- Los parámetros de cuentas del F29 ya no se rellenan solos con cuentas adivinadas; los vacíos dicen "Sin asignar (se pedirá al contabilizar)".

## 1.34.0 — 2026-11-25
- Regla general: el sistema NO inventa cuentas. Ningún comprobante puede llevar una cuenta que no exista en el plan de la empresa; si falta, se detiene y dice cuál crear o asignar.
- F29 (centralización): ya no crea cuentas 1-1-07-01, 1-1-07-02, 1-1-07-03, 2-1-03-03, etc. Usa la cuenta de Parámetros F29, luego la de Parámetros RCV (IVA, retención), luego una cuenta de detalle del plan con nombre y naturaleza correctos (sin importar tildes, ej. "IVA CREDITO FICAL"). Si no hay, avisa.
- F29: las retenciones (honorarios e impuesto único) ahora se traspasan a "Impuestos por pagar" (Debe retención / Haber impuestos por pagar). Antes quedaban solo al Haber y el asiento se "cuadraba" contra PPM. Ya no se cuadra a la fuerza: solo se ajusta redondeo hasta $10.
- Mismo resguardo en Activo Fijo (depreciación), Rendición de Gastos, Kardex (costo de ventas), Cobranza, Nóminas de Pago y Reliquidaciones, y en la validación común de líneas de comprobantes.
- Balance de 8 columnas: aviso rojo con los comprobantes que tienen cuentas que no existen en el plan, para eliminarlos o corregirlos.

## 1.33.1 — 2026-11-25
- Boletas de honorarios traídas desde el SII (API propia y SimpleAPI) quedaban como tipo "Honorario" (sin s) y con los montos invertidos, por lo que no aparecían en la pestaña Honorarios. Corregido en la descarga, y las ya guardadas se corrigen solas al abrir el RCV (neto = bruto, IVA = retención, total = líquido).
- Maestro de Auxiliares: nuevo rol "Prestador de Honorarios" (filtro, contador y color propios). La contabilización de boletas usa su cuenta acreedora (honorarios por pagar) y su contrapartida de gasto; si no tiene, las de Parámetros RCV.

## 1.33.0 — 2026-11-25
- RCV: botón "Descontabilizar". Con documentos marcados (uno, varios o todos con la casilla del encabezado) descontabiliza solo esos; sin marcados, todo el período. Elimina los comprobantes generados desde el RCV y deja los documentos como Pendientes; los documentos no se borran. Pide confirmación. No toca comprobantes manuales, conciliados con el banco ni los que agrupan documentos no incluidos. Queda en la auditoría.

## 1.32.5 — 2026-11-24
- Facturas exentas de compra (por ejemplo, peajes): se usaba una sola cuenta "Exento / No Gravado" para compras y ventas, que no puede ser gasto e ingreso a la vez, y la compra exenta quedaba sin contabilizar. Ahora el monto exento de una compra va primero a la cuenta de gasto del proveedor (ficha del auxiliar), luego a la nueva "Cuenta Compras Exentas" de Parámetros RCV, y si no, a la cuenta de gastos por defecto. Las ventas exentas tienen su propia cuenta.

## 1.32.4 — 2026-11-24
- RCV "Contabilizar todos los pendientes": un documento que ya tenía comprobante pero había quedado como "Pendiente" (contabilización interrumpida) se saltaba en silencio y el aviso decía "0 documentos". Ahora queda enlazado a su comprobante (sin duplicar) y el aviso lo informa. Si un documento no se puede contabilizar (por ejemplo, falta una cuenta), se informa cuál y se continúa con los demás.

## 1.32.3 — 2026-11-24
- Comprobante contable: agregar línea con la tecla Insert (Ins), con Alt+L (para notebooks sin tecla Insert) o con Enter en el Debe/Haber de la última línea. El cursor queda en la cuenta de la línea nueva. Aparece en la guía de atajos (F1).

## 1.32.2 — 2026-11-24
- Maestro de Auxiliares, carga por Excel: no reconocía las columnas de cuentas del Excel que exporta la propia grilla ("Cuenta Deudor (Cliente)", "Cuenta Acreedor (Proveedor)", "Cuenta Ingreso / Gasto") y las ignoraba en silencio. Ahora las lee con cualquier nombre razonable (código solo, código con nombre, o plantilla).
- Si un código de cuenta no existe en el plan de la empresa, se avisa en la vista previa en vez de ignorarlo.
- Los nombres con tildes y Ñ rotas ("COMPAÃ‘IA", "TelefÃ³nica") se corrigen al cargar el Excel.

## 1.32.1 — 2026-11-24
- XML del facturador SII: el SII responde "más de 20 documentos" también cuando un día no tiene documentos. Ahora se lee bien el conteo del listado y esos días se tratan como vacíos (antes aparecía una larga lista de "pendientes" falsos y la descarga tardaba más). El aviso de pendientes reales es corto.

## 1.32.0 — 2026-11-24
- Documentos emitidos (XML): descarga desde el facturador gratuito del SII los XML de las ventas del mes (de a 7 días, partiendo por día y tipo cuando el SII pone su tope de 20 documentos). Se guardan en studies/{s}/companies/{c}/dteXml. Si la cuenta de la empresa no está autorizada en el facturador, entra con el representante.
- Representación impresa del DTE desde el XML: recuadro rojo con RUT, tipo y folio; unidad del SII; emisor, receptor, detalle, descuentos, referencias, totales y Timbre Electrónico (PDF417 del TED) con la resolución. Copia cedible con acuse de recibo (Ley 19.983) para facturas y guías. Se ve en pantalla y se descarga en PDF; el XML también se descarga.
- Documentos de exportación (110, 111, 112): datos de aduana y transporte (modalidad y cláusula de venta, vía, nave, puertos, países, pesos, bultos, flete, seguro), moneda extranjera con decimales y total en otra moneda.
- Se retiró del repositorio un enlace a node_modules que no correspondía.

## 1.31.2 — 2026-11-24
- Boletas y comprobantes POS (resumen mensual del RCV): al volver a sincronizar se reemplaza el resumen anterior. Se corrigió que, si el resumen nuevo traía la misma cantidad de documentos, quedaba borrado el anterior y el nuevo se saltaba como duplicado.
- Registro en el servidor de cuántas boletas de honorarios informa el SII por mes, para verificar la lectura.

## 1.31.1 — 2026-11-24
- F29 desde el SII: un registro por mes. Si hay uno vigente se muestra ese; si no, el último rechazado por pago inconcluso; si un mes ya vencido (día 12 o 20 del mes siguiente) no tiene nada, aparece "PENDIENTE" en rojo y negrita. Se leen todos los registros (quedan en "todos").

## 1.31.0 — 2026-11-24
- "Sincronizar con SII" usa la API propia de Gest_OK (directo al SII con la clave tributaria de la empresa). Si la empresa no tiene clave tributaria guardada o el SII no responde, usa SimpleAPI como respaldo.
- Si la descarga falla, ya no dice "con éxito / sin documentos": muestra qué falló.

## 1.30.0 — 2026-11-24
- API propia de Gest_OK para el SII (primera versión, en prueba): entra al portal del SII con el RUT y la clave tributaria de la empresa, sin SimpleAPI. Lee los datos de la empresa (Mi SII), el RCV del mes (compras, ventas y resúmenes de boletas), las boletas de honorarios recibidas y los F29 presentados del año. Solo lectura.
- Botón "API propia SII (prueba)" en el RCV, visible solo para Super Admin, para validarla empresa por empresa antes de reemplazar a SimpleAPI.

## 1.29.0 — 2026-11-24
- RCV desde el SII: un mes cerrado no se vuelve a descargar, también bloqueado en el servidor (no gasta cupo de SimpleAPI).
- Contador interno de consultas SimpleAPI del mes (todas las empresas), en systemUsage/simpleApi_AAAA-MM. No se muestra al usuario: la descarga no tiene avisos de costo ni de cupo.

## 1.28.0 — 2026-11-24
- Los finiquitos generados quedan guardados (antes solo se descargaba el PDF y no quedaba registro). Se guardan al generar el PDF, individual o masivo por obra, en studies/{s}/companies/{c}/finiquitos.
- Nueva pestaña "Finiquitos generados": volver a descargar el PDF idéntico, marcar Generado / Firmado / Pagado / Anulado y Corregir. Si se corrige y se vuelve a generar, la versión anterior queda en el historial (hasta 10 versiones).

## 1.27.0 — 2026-11-24
- Liquidación de sueldo como PDF real (texto nítido, letra Helvetica, sin imagen): siempre 1 hoja carta, columnas Haberes y Descuentos lado a lado, solo conceptos con monto. Nombre de archivo AAAAMM_Nombre_Apellido.pdf.
- Nuevo botón "Todas en un PDF": todas las liquidaciones del período en un solo archivo, una hoja por trabajador.

## 1.26.2 — 2026-11-24
- Liquidación en 1 hoja (corrección): al imprimir, las columnas Haberes y Descuentos se apilaban una debajo de la otra (la hoja es más angosta que la pantalla) y la firma pasaba a la segunda hoja. Ahora se mantienen lado a lado también al imprimir.

## 1.26.1 — 2026-11-24
- Liquidación de sueldo impresa: siempre en 1 sola hoja tamaño carta. Se mide con el ancho real de la hoja y se reduce hasta que quepa completa.

## 1.26.0 — 2026-11-24
- Cuadro de pago al término: A) liquidación del mes (haberes, cotizaciones, impuesto, anticipos, líquido), B) pagos por término y C) descuentos del finiquito, con el total a pagar. Solo aparecen los conceptos que corresponden; si no hay pagos por finiquito, lo dice y explica por qué.
- Nuevas causales: Art. 159 N° 3 (muerte), N° 6 (caso fortuito), Art. 163 bis (liquidación concursal).
- Campos para otros haberes, préstamos, otros descuentos y aporte AFC del empleador imputable a la indemnización por años de servicio (Art. 13 Ley 19.728, con tope en esa indemnización).
- El aviso previo solo se pregunta cuando la causal lo exige. La antigüedad se cuenta desde el inicio del contrato vigente.

## 1.25.1 — 2026-11-24
- Personal → Cálculo de Finiquitos usaba un simulador antiguo que cobraba siempre unos 10 días de vacaciones y no conocía la obra o faena. Ahora muestra la misma calculadora legal de Remuneraciones (individual y masiva por obra, con sueldo líquido del mes y PDF del finiquito).

## 1.25.0 — 2026-11-23
- Finiquito por obra o faena: suma el sueldo líquido de la liquidación del mes de término más el feriado proporcional (y la indemnización del Art. 163 inc. 3° cuando corresponde). Sin aviso previo. Si falta la liquidación del mes, lo avisa.
- El sistema redacta el finiquito completo en PDF (cláusulas de término, liquidación, cotizaciones, declaración del trabajador, ratificación ante ministro de fe), individual o masivo por obra (un PDF con todos los seleccionados).

## 1.24.2 — 2026-11-23
- Cierre de obra: al poner la fecha de término en Proyectos / Obras, se cierran automáticamente los contratos por obra o faena de esa obra (Art. 159 N° 5), previa confirmación con la lista de trabajadores. Si se corrige la fecha, se corrigen los contratos; si se borra, se reabren. No toca contratos terminados por otro motivo.
- Las liquidaciones del mes del cierre siguen editables (bonos, ausencias, licencias, vacaciones); solo cambian las fechas del contrato.
- Finiquito masivo: al elegir una obra cerrada, muestra también a los trabajadores que el cierre ya terminó.
## [1.24.1] - Obras solo para contratos por obra o faena
- La obra se asigna únicamente a contratos "Por obra o faena"; en los demás tipos aparece "No aplica".
- El término masivo muestra solo trabajadores con contrato por obra o faena.

## [1.24.0] - Obras con fechas, trabajadores por obra y liquidación hasta el término
- Proyectos / Obras tiene fecha de inicio y de término.
- Cada contrato del trabajador se asocia a una obra del maestro (o texto libre si la empresa no tiene obras).
- Término masivo: se filtra por obra y la fecha de término se toma de la obra.
- La liquidación de sueldo cuenta los días hasta la fecha de término del contrato (antes solo consideraba la fecha de ingreso). Terminar el último día del mes = mes completo.
- Contratos de 30 días o menos: el finiquito no calcula feriado proporcional (Art. 44 inc. 4°) y lo avisa.

## [1.23.0] - Historial de contratos del trabajador
- La ficha del trabajador tiene una sección "Contratos": cada contrato con su tipo, obra o faena, fecha de inicio, fecha de término y causal. "Registrar término" cierra el contrato vigente; "Nuevo contrato" registra una recontratación (por obra, plazo fijo o indefinido).
- Al recontratar, la antigüedad y el finiquito se calculan solo sobre el contrato que termina: no se acumulan contratos anteriores ya finiquitados. El cambio de tipo de contrato rige desde el inicio del nuevo contrato para las liquidaciones.
- El término masivo de obra o faena puede registrarse directamente en las fichas (con confirmación), y la búsqueda incluye el nombre de la obra.

## [1.22.0] - Finiquito por término de obra o faena
- La causal Art. 159 N° 5 ahora calcula la indemnización del Art. 163 inc. 3° (Ley 21.122): días por mes trabajado y fracción superior a 15 días, según la fecha del contrato (1 / 1,5 / 2 / 2,5 días), con tope de 90 UF. Al elegir un trabajador por obra o faena se propone esa causal.
- Nuevo modo "Término de obra o faena (varios)": marca varios trabajadores, una fecha de término, y obtén indemnización, feriado proporcional y total de cada uno; exporta a Excel/CSV y abre el finiquito PDF individual.
- El cálculo de finiquitos pasa a un módulo con pruebas automáticas.

## [1.21.3] - Sincronización del RCV más rápida
- Ventas, compras y honorarios se consultan al SII en paralelo (antes, una tras otra) y la función tiene hasta 5 minutos. Se registra el tiempo de cada sincronización para diagnosticar.

## [1.21.2] - API general sin depender del Super Admin
- La API de SimpleAPI guardada en cualquier empresa se adopta como API general aunque sincronice un administrador de estudio.

## [1.21.1] - Una sola clave de SimpleAPI para todo el sistema
- La clave de SimpleAPI es general: si una empresa la tiene guardada y el Super Admin sincroniza, queda como clave general cifrada y sirve para todas las empresas de todos los estudios. Antes, cada empresa necesitaba la suya.

## [1.21.0] - Claves del SII cifradas
- Las claves del SII (representante y empresa), el certificado digital y su clave, y la clave de SimpleAPI ya no se guardan en el documento de la empresa: se envían al servidor y se guardan cifradas (AES-256-GCM) en una colección que el navegador no puede leer. En la empresa solo queda la marca "clave guardada".
- La sincronización del RCV ocurre completa en el servidor: el navegador solo indica empresa y período; ya no recibe ni envía claves ni certificado.
- Las credenciales antiguas sin cifrar se cifran solas al sincronizar el RCV o al guardar la empresa, y el Super Admin puede protegerlas todas de una vez (Monitor del sistema > Datos > "Proteger claves del SII"), con revisión previa.
- La clave general de SimpleAPI que estaba solo en el navegador del Super Admin se guarda cifrada en el servidor la primera vez que él sincroniza; desde ahí sirve a todos los estudios.

## [1.20.0] - Cuadratura de DJ 1887 y 1879
- Nueva pestaña "Cuadratura 1887 / 1879" en Declaraciones Juradas: compara mes a mes el impuesto único (liquidaciones vs F29 código 48 vs contabilidad) y la retención de honorarios (boletas del RCV vs F29 código 151 vs contabilidad). Marca los meses con diferencia o sin F29.
- El año comercial de Declaraciones Juradas parte en el año que corresponde a la próxima Operación Renta.

## [1.19.1] - Renta anual: PPM desde la contabilidad
- Los PPM pagados se leen de la cuenta contable donde se registran (sugerida por nombre "PPM" o "Pagos provisionales"; se puede cambiar o volver a ingreso manual). Toma los movimientos del 1-1 al 31-12, sin apertura ni anulados.

## [1.19.0] - Renta anual: hoja de trabajo de RLI y capital propio
- Nuevo módulo en Impuestos: parte del resultado contable del año, permite agregados y deducciones (con sugerencias por régimen), calcula RLI o base imponible, Primera Categoría (27 % general, 12,5 % Pro Pyme, editable), saldo referencial contra PPM y créditos, y capital propio tributario (activos − pasivos en 14 A; simplificado en Pro Pyme). Se guarda por empresa y año tributario y se exporta a CSV. Es referencial: no reemplaza al F22.

## [1.18.6] - La validación de parametrización avisa, no prohíbe
- Si una cuenta de la parametrización parece no corresponder (p. ej. IVA crédito en una cuenta de gasto), el sistema muestra un aviso y pregunta "¿Guardar de todos modos?". Si confirmas, se guarda tal cual. Antes lo impedía.

## [1.18.5] - El "Tipo" de la cuenta sigue la convención por código
- El Balance de 8 columnas muestra el Tipo según el código de la cuenta (Ventas 3xxx = Ingreso), no un valor antiguo guardado ("Patrimonio").
- Al guardar el plan de cuentas, el tipo de las cuentas 1-4 se corrige solo según el código.

## [1.18.4] - Parametrización contable valida la naturaleza de las cuentas
- Al guardar la parametrización (Parám. RCV y Matriz Maestra), el sistema rechaza errores claros: IVA crédito o Clientes que no sean de Activo, IVA débito de otra naturaleza, Ingresos por ventas que no sean de Ingresos, Gasto por defecto que no sea Gasto o Costo. Proveedores acepta Pasivo o Caja/Banco (compras al contado).

## [1.18.3] - Centralización del RCV ya no adivina cuentas
- Si falta una cuenta (por ejemplo Clientes) al centralizar un documento del RCV, el sistema antes elegía en silencio "cualquier cuenta del mismo tipo" o la primera del plan (p. ej. Caja). Ahora se detiene y avisa qué cuenta falta; no genera el comprobante.
- La búsqueda por palabra clave solo considera cuentas de la naturaleza correcta (ya no confunde "Costo de ventas" con Ventas).

## [1.18.2] - Balance de 8 columnas clasifica por código de cuenta
- El Balance Tributario de 8 columnas usaba el "tipo" interno de la cuenta, y una cuenta 3xxx (Ventas) con tipo Patrimonio caía en Pasivo, dando una pérdida falsa. Ahora usa la misma convención que los demás informes (1 Activo, 2 Pasivo, 23 Patrimonio, 3 Ingresos, 4 Gastos).

## [1.18.1] - Sin comprobantes duplicados al contabilizar el RCV
- Al contabilizar o centralizar un documento del RCV, el sistema ahora revisa en la base de datos que ese documento no tenga ya un comprobante (doble clic, pantalla desactualizada u otra pestaña). Si ya lo tiene, no crea otro.

## [1.18.0] - Agente de reclasificación (piloto, solo Pruebas)
- Nuevo agente: escribes qué reclasificar ("gastos de combustible de septiembre y octubre a movilización"); la IA solo interpreta la instrucción, y el sistema selecciona los movimientos, calcula los montos y muestra una vista previa. Nada se crea hasta que apruebas.
- Al aprobar crea un comprobante de reclasificación por mes (Debe y Haber invertidos entre las dos cuentas), con cuadre obligatorio, contador único y registro de auditoría. Los comprobantes originales no se tocan y una misma reclasificación no se aplica dos veces.
- Acceso: fase piloto. Solo Super Admin y campos.ramon@gmail.com (y este último solo en estudios a los que el Super Admin asignó el agente, en la matriz de módulos). Está listo el esquema para abrirlo después: el administrador del estudio podrá asignarlo a sus analistas y contadores (casilla "Puede usar el Agente de IA" en la ficha del usuario).
- El servidor vuelve a comprobar el acceso; no basta con ocultar el botón.

## [1.17.4] - Menos píldoras
- Las píldoras neutras (contadores, etiquetas informativas) pasan a texto simple en 16 lugares. Se mantienen las que indican estado (éxito, alerta, error).

## [1.17.3] - Login más limpio
- Se quitan la pastilla "ERP" y la versión en recuadro; textos más cortos ("Iniciar sesión", "Conexión cifrada"); autoría al pie.

## [1.17.2] - Pantallas más limpias
- Etiquetas pequeñas ya no van en MAYÚSCULAS con espaciado (287 lugares en 64 archivos); se mantienen en las cabeceras de tabla.
- Las frases explicativas largas bajo los títulos (21 pantallas) pasaron a un cuadro de ayuda: aparecen al dejar el mouse sobre el título. Los avisos de módulo restringido/deshabilitado se dejan visibles.
- Sin cambios en datos ni en contabilidad.

## [1.17.1] - Página de bienvenida
- Pie de página con la autoría: pensado y desarrollado por Ramón Campos, con el apoyo de Claude, de Anthropic.

## [1.17.0] - Preparado para facturadores externos
- Registro de Compras y Ventas: nuevo botón "Cargar XML de facturador" para cargar los DTE (XML) emitidos o recibidos desde cualquier facturador autorizado (Bsale, Nubox, Haulmer, SimpleFactura, portal del SII). Decide solo si es Venta o Compra según el RUT de la empresa, omite lo que no cuadra o no pertenece y avisa por qué. No duplica documentos ya cargados.
- Cada documento del RCV guarda su origen (digitado, RCV del SII, facturador externo, demostración) y el nombre del facturador.
- "Emisión DTE" muestra aviso de MODO DEMOSTRACIÓN: es una simulación sin validez ante el SII.

## [1.16.6] - Orden técnico: más módulos con numeración única
- Cobranza, Nóminas de pago, Formulario 29 y la contabilización de documentos del RCV ahora numeran con el contador único (antes "mayor número + 1", que podía repetirse si dos personas guardaban a la vez).
- Cobranza, Nóminas y F29 rechazan un comprobante descuadrado con un mensaje claro.
- Se deja sin tocar lo más delicado (Conciliación, DTE, importaciones masivas) para hacerlo de a uno con pruebas.

## [1.16.5] - Etapa 2 del orden técnico: capa contable única (primera parte)
- Nuevo `src/utils/capaContable.ts`: un solo lugar que valida que el comprobante cuadre, calcula período y totales, revisa período cerrado y pide el número al contador único.
- Ya la usan: Compras/Ventas (recepciones, entregas y reversos), Kardex, Activo fijo y Rendición de gastos.
- Efecto visible: un comprobante descuadrado ahora se rechaza con un mensaje claro en esos módulos (antes se guardaba).
- Pendiente (siguientes entregas): migrar RCV, Conciliación, DTE, Nóminas, F29, Cobranza, Libro Banco, Importaciones.

## [1.16.4] - Etapa 3 del orden técnico: numeración única
- Kardex, Activo fijo, Rendición de gastos y Gestión Comercial ya no inventan el número del comprobante al azar: usan el contador único de la empresa (no repite ni retrocede respecto de los existentes).
- Ajustes de Kardex y operaciones comerciales también pasan por ese contador.
- Nueva prueba automática que impide volver a numerar al azar.

## [1.16.3] - Etapa 1 del orden técnico: red de seguridad
- Nuevo `npm test`: pruebas automáticas de asientos de compras/ventas, aprobación y compensación parcial.
- Nuevo `npm run typecheck`: revisa tipos en cada despliegue y falla solo si aparecen errores NUEVOS (los 50 antiguos quedan en `scripts/tsc-baseline.txt` y se irán eliminando).
- Sin cambios visibles para el usuario ni en la contabilidad.

## 1.16.2 — 19 de noviembre de 2026 — Aprobación de Compras y Ventas: sin aprobación por defecto, 1 o 2 niveles a elección [solo Pruebas]

- Las órdenes de compra y de venta parten sin aprobación: al emitirlas quedan aprobadas.
- En Configuración, cada empresa elige: Sin aprobación, 1 nivel o 2 niveles, y los correos de los aprobadores de cada nivel (se exige al menos uno por nivel elegido). Un administrador del estudio siempre puede aprobar.
- Se eliminó el monto mínimo para el nivel 2: ahora el nivel lo define la empresa.
- Las configuraciones ya guardadas siguen funcionando.

---

## 1.16.1 — 19 de noviembre de 2026 — Compras y Ventas son módulos adicionales por plan [solo Pruebas]

- Compras y Ventas ahora se contratan aparte: aparecen en la matriz de módulos del estudio (Super Administrador) y ningún plan los incluye por defecto.
- La casilla de la ficha de la empresa solo se puede marcar si el estudio tiene contratado el módulo. Si el estudio deja de tenerlo, el módulo se oculta aunque la empresa lo tuviera marcado.
- Ajuste: en órdenes con líneas que "se contabilizan solo con la factura", la factura sugiere aplicar contra Facturas por Recibir/Emitir solo lo pendiente en la cuenta puente.

---

## 1.16.0 — 17 de noviembre de 2026 — Módulo opcional de Ventas (Orden de Venta → Entrega → Factura) [solo Pruebas]

- Se activa por empresa: ficha de la empresa › casilla "Módulo de Ventas". Sin la casilla no aparece nada.
- Es un módulo de ventas, no de facturación: el sistema no emite facturas electrónicas. La factura se emite por fuera (o con el facturador que se contrate después) y se asocia a la orden desde el RCV de ventas.
- Orden de Venta con productos o servicios, cliente, condiciones de pago y entrega, neto/exento/IVA/total, aprobación opcional en dos niveles e impresión en formato estándar (indica que no es documento tributario).
- Entregas totales o parciales: si el producto tiene marcada "Devengar ingreso al entregar", la entrega genera el comprobante (Debe Facturas por Emitir, Haber ingreso). La cuenta Facturas por Emitir la elige el contador del plan de cuentas.
- Al contabilizar en RCV la factura de venta asociada, el ingreso ya devengado se netea contra Facturas por Emitir con la referencia OV-N; si el monto facturado difiere de lo entregado, la diferencia queda abierta en esa cuenta.
- Anular una entrega genera comprobante de reverso.
- Pendiente (anotado): el costo de venta y la salida de inventario al entregar, y la nota de crédito referenciada a la O/V.

---

## 1.15.2 — 17 de noviembre de 2026 — El sistema ya no crea ni borra datos por su cuenta (solo Pruebas)

- Bodega Central: ya no se guarda sola en la base; se muestra una bodega virtual hasta que el usuario cree o edite una.
- Cuadernos: ya no se crea el "Cuaderno Cierre Mensual" de ejemplo (traía tareas marcadas como hechas).
- RCV: al abrir una empresa ya no se borran ni modifican documentos "duplicados" en la base de datos; solo se ocultan en pantalla. Borrar duplicados queda solo en el botón Depurar duplicados.
- Super Administradores: ya no se crea un usuario de ejemplo (con clave de prueba) ni se borran usuarios al abrir la pantalla.
- Centro de entrenamiento Junior: ya no se precarga conocimiento por defecto.

---

## 1.15.1 — 17 de noviembre de 2026 — Se acabaron los productos de ejemplo automáticos

- Corregido: cuando una empresa no tenía productos, el sistema creaba solos dos de ejemplo ("Asesoría y Consultoría Contable Mensual" y "Resma Papel Carta") y los guardaba en la base de datos. Por eso aparecían productos que nadie había creado (caso Mundo Call). Ya no se crean.
- El catálogo de Productos / Servicios parte vacío y solo muestra lo que el usuario crea. Los dos ejemplos ya guardados en empresas existentes no se tocan: se eliminan desde el Catálogo y ya no vuelven.

---

## 1.15.0 — 17 de noviembre de 2026 — Compensar desde el detalle de cuenta

- En el detalle de cuenta (Balance de 8 columnas › Documentos abiertos) ahora se puede compensar sin salir de la pantalla: se abre el documento, se marcan los cargos y abonos y se pulsa "Compensar". Hay casillas por partida, por documento y por auxiliar.
- Si cargos y abonos cuadran en $0, se compensan completos. Si no cuadran, se ofrece el pareo parcial (hasta el monto menor; el resto queda abierto), igual que en Análisis de Cuentas.
- Reglas: solo partidas de un mismo auxiliar a la vez; una partida ya compensada no se vuelve a usar mientras no se descompense; no disponible para perfiles Analista ni Observador. Queda registrado en la auditoría y se ve igual en Análisis de Cuentas y Auxiliares.

---

## 1.14.0 — 17 de noviembre de 2026 — Módulo opcional de Compras (Orden de Compra → Recepción → Factura)

- Se activa por empresa en el panel del estudio: ficha de la empresa › casilla "Módulo de Compras". Si no está marcada, no aparece nada y la empresa trabaja las compras como siempre.
- Órdenes de Compra con productos o servicios, numeración correlativa, condiciones de pago y entrega, neto/exento/IVA/total. Se imprimen o guardan como PDF en formato estándar (datos de la empresa, proveedor, líneas, totales, observaciones, firmas).
- Aprobación en dos niveles (correos de aprobadores y monto desde el cual se exige el nivel 2, ambos configurables) o sin aprobación si se desmarca.
- Recepciones totales o parciales. Cada producto/servicio tiene la casilla "Contabilizar al recibir": si está marcada, la recepción genera el comprobante (Debe gasto o existencia, Haber Facturas por Recibir, por el neto). La cuenta Facturas por Recibir la elige el contador entre las del plan de cuentas; el sistema no crea ninguna.
- La factura del proveedor se asocia a la O/C desde la misma pantalla y, al contabilizarla en RCV, netea Facturas por Recibir con la misma referencia (OC-N). Si el monto facturado difiere de lo recibido, la diferencia queda abierta en esa cuenta y se muestra como saldo abierto.
- Anular una recepción genera un comprobante de reverso; no se borra nada.

---

## 1.13.1 — 17 de noviembre de 2026 — Resumen de ventas por mes para enviar por correo

- Nuevo informe "Resumen de ventas por mes": nombre y RUT de la empresa, y una tabla mes a mes con el monto neto del año elegido contra el año anterior, más el total. Se ve en Indicadores Financieros › KPIs (contador) y en el Resumen del cliente observador.
- Botón "Copiar para correo": copia la tabla con su formato (colores y filas) para pegarla directo en un mail.
- Fuente: Registro de Ventas del SII. Monto neto = neto afecto + exento; las notas de crédito restan.

---

## 1.13.0 — 16 de noviembre de 2026 — Auxiliares: clasificación "Empleados" por cuenta

- Auxiliares: el botón "Personal / Trabajadores" pasa a llamarse "Empleados" y agrupa todas las cuentas clasificadas como empleado (anticipos, préstamos, sueldos, finiquitos…).
- Nuevo botón "Clasificar cuentas": el contador elige para cada cuenta de auxiliares si es Cliente, Proveedor, Empleado, Deudor vario o Acreedor vario (o "Automático"). Se guarda en el Plan de Cuentas (campo nuevo y opcional `auxiliaryClass`; no cambia ningún dato existente).
- Mejor deducción automática (cuando una cuenta está en "Automático"): ahora se guía primero por el nombre y después por el código. Antes todo lo que empezaba con 1104 se trataba como personal, aunque fuera "Clientes por ventas". Honorarios ya no se consideran empleados. "Anticipo a proveedores" cuenta como deudor y "Anticipo de clientes" como acreedor.
- Aviso en la ventana: lista las cuentas que parecen de personal pero no piden auxiliar (RUT), y por eso no aparecen en Auxiliares.

---

## 1.12.5 — 15 de noviembre de 2026 — Una partida compensada no se compensa dos veces

- Pizarra Dinámica: si entre las partidas elegidas hay una que ya está compensada, el sistema no permite compensar y avisa que primero hay que descompensar la anterior. (Compensación de Cuentas ya tenía esta protección.)

---

## 1.12.4 — 15 de noviembre de 2026 — Auxiliares respeta la Compensación de Cuentas

- Análisis de Auxiliares: las partidas ya compensadas en "Compensación de Cuentas" se consideran cerradas y se netean entre sí, aunque tengan distinto número de documento, tipo o vencimiento. Un documento compensado aparece como "Compensado ($0)" y, con el filtro "Solo con saldo pendiente", se oculta.
- Si una partida se compensó solo en parte, el documento muestra únicamente lo que sigue abierto.
- Los totales de cargos, abonos y saldo por RUT y por cuenta no cambian: solo cambia qué documentos se consideran por cerrar.

---

## 1.12.3 — 15 de noviembre de 2026 — RUT con puntos en todas las pantallas

- Todas las pantallas que muestran un RUT (auxiliares, libros, informes, DTE, remuneraciones, certificados, cobranza, etc.) ahora lo muestran siempre como 11.111.111-1, aunque el registro antiguo esté guardado sin puntos.
- Los datos nuevos ya se guardan con esa regla; los antiguos se corrigen en la base con Super Administrador › Datos.

---

## 1.12.2 — 15 de noviembre de 2026 — RUT con puntos también en Auxiliares

- Análisis de Auxiliares: los RUT siempre se muestran como 11.111.111-1, aunque el registro antiguo esté guardado sin puntos (la corrección definitiva de la base de datos se hace en Super Administrador › Datos).

---

## 1.12.1 — 15 de noviembre de 2026 — Auxiliares: sin repetir la cuenta

- Análisis por RUT: cuando el RUT tiene una sola cuenta (por ejemplo al filtrar por una cuenta), ya no se muestra de nuevo la cuenta: al abrir el RUT salen directo sus documentos, con los pendientes primero.

---

## 1.12.0 — 15 de noviembre de 2026 — Todos los RUT en formato 11.111.111-1 (solo en Pruebas)

- Regla única: todo RUT se guarda como 11.111.111-1, sin importar si se digitó 111111111, 11111111-1 o 11.111.111-1. Se aplica en una sola capa por la que pasan todas las escrituras a la base de datos (formularios, importación del SII, cargas masivas, comprobantes, auxiliares, empresas, trabajadores…).
- Campos cubiertos: RUT de empresa, estudio, auxiliares, representante legal, emisor/receptor de documentos, contraparte, trabajadores y RUT en las líneas de comprobantes.
- Valores que no parecen un RUT (texto, "SIN RUT", largos imposibles) no se tocan.
- Nueva herramienta (Super Administrador › Datos): revisa y corrige los registros antiguos de TODOS los estudios y empresas. Primero "Revisar" (no cambia nada), luego "Aplicar". Cada cambio queda respaldado y se puede devolver con un botón.

---

## 1.11.6 — 15 de noviembre de 2026 — Auxiliares más fáciles de leer

- Análisis de Auxiliares: al abrir, se ven las cuentas y cada RUT cerrado, con su saldo; el detalle de documentos se abre solo al pulsar la fila (antes todo salía desplegado y era muy largo).
- Textos en lenguaje simple: "Nos deben" / "Debemos" según la cuenta, "Cargos" y "Abonos" en vez de Débito/Crédito, "Falta por cerrar" por documento y "N doc. por cerrar" por RUT.
- Dentro de cada RUT, los documentos pendientes aparecen primero.
- Nueva franja "Cómo leer esta pantalla" con la explicación en tres líneas.

---

## 1.11.5 — 15 de noviembre de 2026 — Asignar empresas a observadores

- La ficha de la empresa (pestaña Personal Asignado) ahora también lista a los observadores, marcados como "Observador", además de contadores y analistas. Antes no aparecían y no se les podía asignar empresa.
- La pestaña "Asignaciones" estaba vacía: ahora tiene un formulario para asignar una empresa a un usuario (contador, analista u observador) y una tabla con todas las asignaciones, con botón para quitarlas.
- Corregido un aviso de error falso que podía aparecer después de crear un usuario o una asignación correctamente.

---

## 1.11.4 — 15 de noviembre de 2026 — Ajustes al resumen del F29

- El PPM se muestra como cálculo: Base imponible, Tasa PPM y, separado por una línea, Impuesto determinado (PPM). Ya no parece una suma.
- El plazo de pago ya no repite la fecha: la explicación solo aparece cuando el día 20 se corre por fin de semana o feriado. El campo de fecha se ve completo.

---

## 1.11.3 — 15 de noviembre de 2026 — Resumen del F29 para el cliente, completo y correcto

- Compras primero, luego ventas y, al final, exportaciones solo si el cliente las tiene (lo mismo en el texto para WhatsApp y en la imagen).
- Las compras muestran su neto y su exento completos, también cuando el IVA no da derecho a crédito. Ese IVA aparece aparte, como "IVA sin crédito".
- El PPM ahora muestra cómo se calcula: ingresos del mes (ventas afectas + exentas + exportaciones), la tasa y el monto a pagar.
- El plazo de pago se calcula solo: día 20 del mes siguiente al período declarado. Si cae sábado, domingo o feriado, pasa al siguiente día hábil, y el informe explica por qué. Se puede escribir otra fecha a mano, y al cambiar de período se recalcula.

---

## 1.11.2 — 13 de noviembre de 2026 — Corrección urgente

- Corregido un error que mostraba "Ocurrió un error inesperado" al entrar al panel del estudio (un orden incorrecto en el código de la ventana de configuración de clientes).

---

## 1.11.1 — 13 de noviembre de 2026 — Clientes del estudio en grilla de cristal

- La pantalla principal del estudio ahora es una grilla de clientes, estilo planilla con los colores y letras del sistema y efecto vidrio: buscar por nombre, RUT, giro o contador; filtrar por estado, SII y contador; ordenar por columna.
- Cada cliente tiene su flecha "Contabilidad" (también con doble clic), y para el administrador, íconos de Configuración y Credenciales SII.
- Registrar y administrar empresas, contadores y asignaciones ahora está en una ventana, con el botón "Registrar y administrar".
- Los contadores y analistas ven la misma grilla, solo con sus empresas asignadas.
- El panel asistente del observador (1.10.0) queda visible solo en Pruebas; en producción está oculto hasta que se apruebe.

- Corrección: al configurar un cliente (engranaje o llave) la ventana muestra solo a ese cliente, sin las pestañas ni la lista de las demás empresas; al guardar o cancelar se cierra sola. Desactivar y eliminar quedaron dentro de la ficha de la empresa.

---

## 1.10.0 — 13 de noviembre de 2026 — Panel asistente para el observador

- Nuevo panel conversacional a la derecha en el portal del Cliente Observador (se puede cerrar y abrir).
- Informes con un botón, que preguntan lo que falta: Balance (pregunta la fecha), Estado de resultados (a una fecha), Cuenta corriente (pide nombre o RUT, sea cliente o proveedor), Por cobrar, Por pagar, Vencimientos e IVA del período.
- También entiende frases simples escritas, como "balance al 31-10-2026" o "saldo de Nubox".
- Todo se calcula con las cifras del sistema, sin inteligencia artificial: no tiene costo por consulta. Es solo de lectura.

---

## 1.9.11 — 13 de noviembre de 2026 — RCV: IVA crédito e IVA sin derecho ya no se duplican

- Una compra no puede mostrar IVA crédito y a la vez el mismo IVA como "sin derecho a crédito". Ahora, si ambos suman más que el total, lo que está sin derecho se descuenta del IVA crédito (en pantalla, en el comprobante, en el resumen y al importar o editar).
- El IVA sin derecho a crédito se carga al gasto, en la misma cuenta del valor neto (el exento sigue en su cuenta de exentos).
- Para corregir un comprobante ya generado con el error, basta abrir "Editar" en la factura y guardar: el comprobante se rehace cuadrado.

---

## 1.9.10 — 13 de noviembre de 2026 — RCV: la factura y su comprobante quedan amarrados

- Al editar una factura ya contabilizada (por ejemplo, marcar IVA sin derecho a crédito), el sistema te advierte, muestra el comprobante y, al guardar, lo actualiza para que factura y contabilidad queden iguales.
- Si el comprobante tiene partidas ya compensadas o conciliadas, no lo toca: te pide descalzarlas primero. Si el período está cerrado, también lo bloquea.
- En lugar de "Registrado", cada factura contabilizada muestra un botón "Comp. N° X" que abre su comprobante.
- Nueva columna "Exento" en la tabla del RCV: las facturas exentas ahora muestran su monto igual que en el SII.

---

## 1.9.9 — 13 de noviembre de 2026 — Compensación de partidas en todas las cuentas

- Nuevo botón "Compensar todas las cuentas" en Análisis de Cuentas: revisa a la vez todas las cuentas de activo y pasivo (proveedores, clientes, honorarios, anticipos, etc.) y propone compensar cada partida contra su pago, cobro o nota de crédito/débito, sin importar la cuenta del banco ni la fecha.
- Niveles de seguridad: "Exacto" (mismo RUT y documento dentro de la misma cuenta, y el debe y el haber suman igual) y "Revisar" (documento escrito distinto, partidas del mismo RUT entre cuentas distintas, o un cargo y un abono del mismo monto). Hay un botón "Solo exactos" y cada propuesta se puede aplicar por separado.
- Las cuentas con conciliación bancaria quedan fuera (se concilian contra la cartola), igual que los RUT y documentos genéricos (apertura, "otro").
- No cambia nada hasta que se aplica una propuesta; los pagos parciales todavía no se proponen.

## 1.9.8 — 11 de noviembre de 2026 — Liquidación en una sola hoja

- La liquidación de sueldo se ajusta de tamaño para imprimirse en una hoja. Si tiene demasiados ítems (más del límite legible), continúa en una segunda hoja.

## 1.9.7 — 11 de noviembre de 2026 — Impresión de la liquidación (refuerzo)

- La ventana de impresión ahora copia directamente el diseño ya cargado en pantalla, sin volver a descargarlo.

## 1.9.6 — 11 de noviembre de 2026 — Impresión de la liquidación

- Corrige la impresión de la liquidación de sueldo: salía sin diseño (textos pegados, sin cuadros ni colores). Ahora se imprime igual que se ve en pantalla.

## 1.9.5 — 11 de noviembre de 2026 — Liquidación de sueldo más limpia

- Se quitó de la liquidación el recuadro de "Aportes del empleador / Costo Empresa" (no es exigido en la liquidación).
- El giro que se imprime ahora es el de la empresa empleadora (antes salía un texto fijo). Si la empresa no tiene giro, no se muestra.
- Se quitó la referencia "Ley N° 18.018 y Art. 54 Código del Trabajo" del encabezado.
- Títulos simplificados: "Haberes" y "Descuentos" (también en la planilla de remuneraciones).

## 1.9.4 — 11 de noviembre de 2026 — Remuneraciones con menos repetición

- **Una sola fila de cifras** en la nómina: imponible, retenciones al trabajador, líquido a pagar y costo para la empresa, con nombres distintos. Se quitaron las tarjetas duplicadas del encabezado ("Leyes sociales totales" se confundía con "Leyes sociales y retenciones").
- **Período una sola vez**: en el selector. Se quitó de la insignia junto al título, de los botones ("Reprocesar", "Procesar") y del título de la planilla.
- Se quitó el botón "Guardar liquidaciones" de la planilla: hacía exactamente lo mismo que "Procesar" del encabezado.
- **Resumen compacto**: las cuatro cifras en una sola franja baja, y se quitó el aviso amarillo "Período sin procesar" (repetía el botón Procesar de arriba); ahora basta una marca "Vista previa, sin procesar" junto al título de la planilla.
- **Parámetros del período** (UF, UTM, ingreso mínimo, tope, SIS) en una línea discreta en vez de una franja negra.
- Se quitaron las líneas descriptivas y la insignia "Capa 1: Módulo Operativo" del encabezado de los módulos.

## 1.9.3 — 11 de noviembre de 2026 — Panel del Super Administrador, alertas por correo y página de inicio

- **Panel rediseñado para teléfono**: tarjetas en vez de tablas, botones grandes, pestañas deslizables (también en la barra superior del Super Administrador).
- **Sin consultas automáticas**: antes leía toda la base cada 30 segundos y mantenía un flujo en vivo. Ahora carga una vez al abrir (o usa una copia de hasta 10 minutos) y solo consulta de nuevo al pulsar "Actualizar". Los totales usan consultas de conteo, mucho más baratas que leer cada registro. La actividad detallada se lee solo al abrir esa pestaña.
- **Estado del sistema real**: servidor, base de datos, sesión, indicadores UF/dólar (fecha del último valor) y clave SII, con aviso si algo falla. Antes eran etiquetas fijas "ONLINE 100 %".
- **Cifras exactas de actividad** (hoy, 7 y 30 días) en vez del tope de 800 registros.
- **Alertas por correo**: revisión diaria (9:00 hora de Chile) que escribe solo si hay algo por revisar: indicadores UF/dólar sin actualizar, estudios sin actividad por 7 días y estudios cerca de su límite de plan. Botón "Enviar correo de prueba" en el panel. Requiere configurar en Vercel `RESEND_API_KEY`, `ALERT_EMAIL_TO` y `CRON_SECRET`.
- **Página de inicio rediseñada**: más limpia y moderna, con un solo mensaje, las funciones en lista, planes en UF (desde el panel) y formulario de contacto. Se quitaron las demostraciones con pestañas (sus cifras de ejemplo no cuadraban), los testimonios inactivos, el campo de correo del portada y las insignias. Una sola escucha a la base de datos (planes) en vez de dos.
- Se quitaron textos que confundían: "propagada a todos los estudios", proveedor y endpoint que no hacían nada, "alta disponibilidad", insignias y banners de relleno. La clave del SII se declara tal como funciona: se guarda solo en este navegador.

## 1.9.2 — 9 de noviembre de 2026 — Cambios previsionales registrados por el contador

- Al guardar la ficha de un trabajador, si cambió AFP, salud (Fonasa/Isapre), tipo o valor del plan o tipo de contrato, el sistema pide registrarlo: desde qué mes rige, el motivo y, opcionalmente, el respaldo (FUN de Isapre, carta de AFP, anexo). Ya no se cambia en silencio. También se puede marcar como corrección de un dato mal ingresado.
- Cada cambio guarda quién lo registró y cuándo, y el respaldo se puede abrir desde la ficha. Tamaño máximo del respaldo: 700 KB (PDF o imagen).

## 1.9.1 — 9 de noviembre de 2026 — Sueldos: vigencias por fecha y seguro de cesantía

- **Cambios con vigencia (desde / hasta)** en la ficha del trabajador: AFP, Isapre/Fonasa y plan, tipo de contrato, bonos, colación, movilización, cuotas de préstamo, seguros y otros descuentos. Se pueden registrar varios cambios sucesivos (cambio de AFP, paso de Fonasa a Isapre y de vuelta, etc.). Los meses anteriores no se alteran.
- **Seguro de cesantía según contrato**: indefinido y part time 0,6 % trabajador + 2,4 % empleador; plazo fijo y obra o faena 0 % + 3,0 %; con 11 años de servicio en contrato indefinido el trabajador deja de cotizar y el empleador sigue con 0,8 %; pensionados sin seguro. Antes el part time se trataba como plazo fijo.
- **Casos de prueba de sueldos** en `tests/payrollCases.ts` (se ejecutan con `npx tsx tests/payrollCases.ts`).
- **AFP Uno**: la comisión correcta es 0,46 % (total 10,46 %); se corrigió la etiqueta de 10,49 % y se ignora ese valor antiguo guardado en fichas.

## 1.9.0 — 8 de noviembre de 2026 — Reportes alineados con la contabilidad, pareo parcial e informe mensual

- **Informe mensual (foto fija)**: nuevo módulo en Indicadores. Congela las cifras de un mes (resultados, situación financiera e indicadores) junto con los comentarios del contador. Si después la contabilidad cambia, avisa qué cifras difieren de la foto; la foto no se modifica sola. Se imprime a PDF y en modo presentación los comentarios se muestran como texto.
- Reportes Analíticos y panel Analytics HUD: ahora clasifican las cuentas con la clasificación IFRS del plan (no con el primer dígito del código), excluyen comprobantes anulados, descuadrados y el de cierre de año. Se corrigió que la fuente "Contabilidad" del análisis de ventas tomaba las cuentas que parten en 4 (gastos) como ventas; ahora usa los ingresos de actividades ordinarias.
- Balance IFRS: cada rubro tiene un botón para abrir el saldo mes a mes (acumulado), por cuenta y auxiliar, con saldo inicial si corresponde. Balance de 8 columnas: clic en una cuenta abre su detalle. En ambos, el detalle acumula como el informe (desde enero o desde la última apertura).
- Análisis de Cuentas: **pareo parcial**. Si cargos y abonos seleccionados no suman lo mismo (aportes y rescates parciales de un fondo mutuo, pagos parciales de una factura), el botón "Parear parcialmente" compensa hasta el monto menor, repartiendo el lado mayor de la partida más antigua a la más nueva; lo que sobra queda como partida abierta. La partida se muestra en fragmentos (lo pareado y lo abierto) y se puede deshacer como cualquier pareo. El cierre y apertura de año arrastra solo el resto abierto. La planilla de consultas dinámicas no da por compensada una partida pareada solo en parte.
- Detalle de cuenta › Documentos abiertos: descuenta lo pareado en Análisis de Cuentas (total o parcial) con su fecha de pareo respecto del corte, además de reconocer el documento por tipo y número.
- Detalles (Resultados, Balance IFRS, Balance 8 columnas, KPIs, informe de gastos, regla 80/20): el número de comprobante abre el comprobante completo. Estado de Resultados: cada rubro muestra el movimiento del mes frente al mes anterior y el período acumulado frente al mismo período del año anterior, con variación (se puede ocultar).

## 1.8.0 — 7 de noviembre de 2026 — Detalle navegable, Cierre y apertura de año
- Regla 80/20 (antes "Pareto"): ahora explica el saldo por cobrar (clientes) y por pagar (proveedores) al mes de corte, con la misma regla del Balance IFRS (rubros 1102 y 2101, acumulado desde la última apertura). Muestra el saldo contable total, saldos a favor y sin auxiliar, y las cuentas incluidas; cada fila abre los documentos abiertos y movimientos del auxiliar. Principio: la contabilidad manda.
- Indicadores Financieros › Informe de gastos: ahora usa la misma base que el Estado de Resultados (neto debe-haber, solo comprobantes cuadrados) y cada fila abre la tabla dinámica (centro de costo ⇄ ítem, por mes). El panel muestra "código - nombre" de centros de costo e ítems.
- KPIs: cada tarjeta se abre y muestra de qué cifras sale (con su fórmula), cada cifra se despliega en sus componentes y cuentas, y las de resultado abren la tabla dinámica por centro de costo, ítem y mes.
- Estado de Resultados: al hacer clic en un rubro o cuenta se abre un panel tipo tabla dinámica (filas por centro de costo / ítem / cuenta / auxiliar, columnas por mes); clic en una fila baja un nivel, clic en un mes llega a los movimientos; ruta de navegación para volver.
- Nuevo módulo **Cierre y apertura de año** (Finanzas): revisión previa, comprobante de cierre de resultados (31-12) y comprobante de apertura del año siguiente (01-01) con los saldos; las cuentas con auxiliar o documento se abren partida por partida (solo lo pendiente). Se puede revertir.
- Balance IFRS, Balance de 8 columnas y Estado de Resultados ignoran el comprobante de cierre para no vaciar el resultado del año.
- Las cuentas sin auxiliar que se analizan con pareos se abren partida por partida (solo lo no pareado al 31-12).
- Botón para cerrar los 12 meses del año tras el cierre (deja abierto enero del año siguiente).
- "Todo el ejercicio" en los balances no suma años anteriores a la última apertura generada (evita duplicar saldos).
- **Modo presentación** (botón "Presentación" arriba): oculta la barra lateral, los avisos internos y los botones de auditoría para mostrar los estados al cliente.
- Análisis de Auxiliares: el Excel exportado incluye la fecha de corte.
- Cuentas: **Compensar y registrar diferencia**: si cargos y abonos marcados no cuadran (ej: aporte vs rescate de un fondo mutuo), crea el comprobante con la diferencia contra la cuenta de resultado elegida (se sugiere la financiera) y compensa todo el grupo; recuerda la cuenta elegida.
- Cuentas: panel **Posiciones por identificador** (aportes, rescates y saldo abierto por cada fondo/folio); un clic filtra sus partidas.
- **Detalle navegable**: en el Balance IFRS y el Estado de Resultados, un clic en una cuenta abre un panel con sus movimientos y, según los datos de la cuenta, auxiliares, documentos abiertos, centros de costo, ítems, proyectos y productos, al período mostrado.

---

## 1.7.0 — 7 de noviembre de 2026
**Análisis de cuentas a fecha de corte y pantalla Cuentas más compacta.**
- Análisis de Cuentas: campo **Analizar a la fecha**. Una partida cuenta como compensada solo si su pareo ya existía a esa fecha (fecha de pareo = la del movimiento más nuevo del grupo). Muestra el control: saldo de la cuenta a la fecha vs partidas abiertas.
- Cuentas: la banda flotante de compensación ya no tapa las últimas partidas; filas más bajas, tablas que usan la altura de la ventana y filtros avanzados plegados por defecto.

---

## 1.6.1 — 7 de noviembre de 2026
**Período por pestaña.**
- Cada pestaña recuerda su propio mes: Balance de 8 columnas, Balance IFRS, Estado de Resultados y Conciliación bancaria ya no vuelven al último mes al cambiar de pestaña. El mes elegido en una no cambia las otras, y se olvida al cerrar la pestaña. Al abrir una pestaña parte en el período de arriba (último abierto).
- Los selectores de mes del Balance IFRS y del Balance de 8 columnas ofrecen también los períodos recién abiertos en Configuraciones (antes solo los meses con movimientos).

---

## 1.6.0 — 7 de noviembre de 2026
**Importaciones, Importación inteligente y vistas compactas.**
- El aviso de clasificación del Balance IFRS aparece solo cuando hay cuentas realmente dudosas; ya no queda pegado cuando todo está bien resuelto.
- Balance IFRS y Estado de Resultados más compactos: más información visible sin desplazarse.
- El grupo "CARGA (SII)" pasa a llamarse **Importaciones** y reúne RCV, parámetros, carga masiva y plantillas.
- **Importación inteligente** (nuevo): subes el libro de remuneraciones, el agente revisa que cuadre, te pregunta lo que no sabe (centros de costo, cuenta de gasto, ítems) y entrega el comprobante cuadrado en formato de carga masiva. Las respuestas quedan guardadas por empresa.

---

## 1.5.3 — 7 de noviembre de 2026
- **Corrección**: en el Estado de Resultados, cada cuenta ahora respeta el mes de corte elegido (antes mostraba el año completo y no coincidía con el total del rubro).

---

## 1.5.2 — 7 de noviembre de 2026
- **Corrección**: cuentas con código propio (ej: 5101001) ahora se clasifican en Balance y Estado de Resultados según su clasificación IFRS (ej: 3101 = ingreso).

---

## 1.5.1 — 6 de noviembre de 2026
- Página de inicio: la sección de testimonios queda inactiva hasta contar con opiniones reales de clientes (se reactiva cambiando un interruptor en `LandingHome.tsx`). Ya no aparecen testimonios de ejemplo.

---

## 1.5.0 — 6 de noviembre de 2026
**Conciliación bancaria: propuestas más inteligentes.**
- Abono parcial: si el pago del banco no calza con facturas completas, propone aplicarlo como abono a la factura más antigua (queda en amarillo para revisión).
- Propuestas según el tipo de RUT del auxiliar: proveedor, cliente, trabajador u honorarios (por ejemplo, pago a proveedor sin documento sugiere anticipo a proveedores; a trabajador, anticipo o préstamo).

---

## 1.4.1 — 6 de noviembre de 2026
**Módulo Personal: parámetros legales y cálculos corregidos.**
- Tasa SIS según Previred de cada mes (1,54 % ene-mar, 1,62 % abr-jun, 2,00 % jul; desde agosto integrada en la cotización del empleador, Ley 21.735).
- UF del último día del mes (Previred) para los topes imponibles; tope de enero 89,9 UF.
- Sueldo mínimo $553.553 y asignación familiar nueva ($22.601 / $13.870 / $4.382) desde mayo 2026.
- Horas extras con la fórmula de la Dirección del Trabajo y jornada legal de 42 horas.
- Finiquito: indemnización por años de servicio solo con 1 año o más, tope de 90 UF con la UF real y base de cálculo según Art. 172.
- Centralización de sueldos: cuadra con todos los descuentos (APV, anticipos, préstamos, judiciales) y ya no usa cuentas al azar.
- Sin valores de UF/UTM inventados: si falta el dato oficial, el sistema lo avisa.

---

## 1.4.0 — 6 de noviembre de 2026

### Nuevo
- KPIs de clientes para Startup: clientes activos, churn, ingreso por cliente, CAC, LTV, LTV/CAC y recuperación del CAC, a partir de "Datos del negocio" que ingresa el contador por año.
- Catálogo de módulos único: "Todas las Aplicaciones", "+ Nueva Pestaña" y Alt+T abren Inicio. Se elimina el catálogo oscuro duplicado.

### Mejora
- Las pestañas de Indicadores Financieros usan la misma clasificación que los informes.

---

## 1.3.0 — 5 de noviembre de 2026

### Nuevo
- **Mis KPIs** (Indicadores Financieros): 34 indicadores (liquidez, endeudamiento, rentabilidad, márgenes, actividad, crecimiento y caja para Startup), calculados con la misma clasificación y comprobantes que los informes.
- Paquetes listos por industria (Básico, Comercio, Servicios, Construcción, Restaurantes) y Startup. El contador puede elegir paquete o marcar los KPIs que ve cada empresa.

### Corrección
- El Estado de Resultados ahora excluye los comprobantes descuadrados, igual que el Balance de 8 columnas y el Balance IFRS, para que el resultado coincida en los tres informes.
- Balance IFRS: préstamos bancarios y tarjetas de crédito se clasifican como pasivos financieros, y AFP, salud, remuneraciones y similares como provisiones laborales, según el nombre de la cuenta.

---

## 1.2.1 — 4 de noviembre de 2026

### Corrección
- "Contabilizar y Conciliar en 1 Clic" (Libro Banco) fallaba con "addDoc() called with invalid data. Unsupported field value: undefined" cuando el RUT auxiliar o la referencia iban vacíos. Ahora los campos vacíos se omiten al guardar (en toda la aplicación).
- El número de comprobante de ese flujo usa el correlativo atómico, para evitar repetidos si se crean comprobantes en paralelo.

## 1.2.0 — 4 de noviembre de 2026

### Plantillas de plan de cuentas alineadas a la convención
- Plan de cuentas por defecto, plan inicial del tablero, plantilla Excel y empresa demo: 1 Activo · 2 Pasivo · 23 Patrimonio · 3 Ingresos · 4 Gastos (antes: 3 Patrimonio, 4 Ingresos, 5 Gastos / 5 Ingresos).
- Búsquedas de cuentas de ventas, costo y gastos (centralizaciones, DTE, productos, operativa comercial) usan los códigos nuevos y siguen reconociendo los antiguos.
- Al crear una cuenta, el Tipo se asigna por la convención (23 = Patrimonio, 3 = Ingreso, 4 = Gasto).
- El Auditor de Estados Financieros usa el mismo motor de clasificación que el Balance IFRS y el Estado de Resultados.
- Las empresas ya creadas no se renumeran.

### Corrección: la naturaleza de la cuenta la define el código
- Balance IFRS y Estado de Resultados clasifican por el primer dígito del código: 1 Activo · 2 Pasivo (23 = Patrimonio) · 3 Ingresos · 4 Gastos. El "Tipo" de la cuenta solo se usa si el código no entra en la convención (p. ej. planes antiguos con 5).
- Corregido: cuentas de Patrimonio (23…) con Tipo "Pasivo" aparecían dentro de los pasivos.
- El rubro dentro de cada sección se toma del nombre de la cuenta (o del rubro escrito en ella), no de subcódigos, porque cada plan de cuentas es distinto.
- El resultado del ejercicio (Ingresos − Gastos) se mantiene dentro del Patrimonio.

### Estado de Resultados: vista NIIF 18
- Selector "NIC 1 (vigente) / NIIF 18 (desde 2027)" en el Estado de Resultados.
- Vista NIIF 18: categorías Operación, Inversión y Financiamiento, con los subtotales "Resultado Operacional" y "Resultado antes de Financiamiento e Impuestos", impuestos y resultado del ejercicio, más nota de gastos por naturaleza (personal, depreciación).
- Es una vista preliminar: el cierre 2025 se presenta en NIC 1. La matriz de 12 meses, la exportación y la impresión siguen en NIC 1.

### Estados financieros IFRS: una sola clasificación
- Nuevo motor único de clasificación para Balance IFRS y Estado de Resultados (antes cada uno tenía reglas propias y se contradecían: el código 5 era gasto en uno e ingreso en el otro).
- Naturaleza de la cuenta: primero su Tipo; luego la convención 1 Activo · 2 Pasivo · 23 Patrimonio · 3 Ingresos · 4 Gastos.
- Rubros con denominaciones NIC 1 / CMF (Efectivo, Deudores comerciales, Activos por impuestos corrientes, Otros pasivos financieros, Ganancias acumuladas, Costo de ventas, Costos financieros, etc.).
- Corregido: "Gastos bancarios e intereses" de la plantilla caía como depreciación; ahora va a Costos financieros. IVA y retenciones, remuneraciones y préstamos se ordenan por nombre y estructura.
- Nuevo panel "Revisión de clasificación" en el Balance IFRS con las cuentas que no calzan con la convención o no tienen Tipo.

### Cartola: sin duplicados al cargar provisoria + definitiva
- Al importar una cartola, un movimiento se considera ya existente si coincide fecha y monto (la glosa puede cambiar entre provisoria y definitiva), o mismo N° de documento y monto, o mismo monto y glosa con pocos días de diferencia.
- Movimientos legítimos idénticos dentro de una misma cartola ya no se descartan.
- Nuevo botón "Limpiar duplicados" para eliminar movimientos pendientes repetidos ya cargados (no toca los conciliados).

### Períodos ordenados
- Al entrar a una empresa, todas las pantallas (Centralizaciones, Conciliación, F29, etc.) parten en el último período abierto, nunca uno futuro.
- Ya no se recuerda un período antiguo de otra sesión/empresa: el usuario puede ir a uno anterior, pero al volver a entrar parte en el último abierto.
- Los selectores de mes no permiten elegir períodos futuros.

### Indicadores económicos oficiales (sin valores inventados)
- El servidor copia UF, Dólar, Euro y UTM desde la fuente oficial (mindicador.cl, que replica Banco Central y SII) y los publica en un solo lugar (`globalExchangeRates`). Todas las pantallas leen de ahí.
- La UF se toma completa según se publica (un mes por adelantado junto con el IPC); no se proyecta ni se estima.
- Eliminados todos los valores de respaldo inventados (UF 38.250, dólar 955, yen, UTM proyectada) y el generador de valores aleatorios por empresa.
- Si un dato no existe, se muestra "No disponible" en lugar de un número falso.

## 1.1.0 — 3 de noviembre de 2026

### Conciliación bancaria
- **Bandeja de pendientes:** lista todos los movimientos de la cartola sin contabilizar, con semáforo (seguro, por revisar, sin propuesta), cuenta propuesta y motivo. Permite aprobar en lote los movimientos seguros; cada uno genera su comprobante y queda conciliado.
- **Filtros por columna** en la bandeja (fecha, glosa, cargo/abono y monto, propuesta) y selección de todos los seguros visibles.
- **Propuesta automática de cuenta** en "+ Asiento": por reglas aprendidas, historial de la empresa y conceptos típicos (comisiones, IVA de comisión, Previred, F29, Transbank, servicios básicos), siempre dentro del plan de cuentas de la empresa. No inventa cuentas.
- **Aprendizaje:** al corregir una cuenta, el sistema ofrece recordar la regla para movimientos parecidos.
- **Calce con facturas pendientes:** por monto exacto o suma exacta de varias facturas del mismo proveedor o cliente. Usa el RUT que el Santander escribe en la glosa (validado con módulo 11) y el nombre como respaldo.
- **Clasificación por RUT:** para trabajadores y otras personas con saldos (remuneraciones por pagar, anticipos, préstamos, fondos por rendir), propone la cuenta según sus saldos pendientes y movimientos anteriores, y cierra el saldo del mismo folio.
- **Ajuste por redondeo:** diferencias de hasta $2 entre el banco y las facturas van a una cuenta de ajuste (se crea con confirmación si no existe).
- **Opciones de conciliación por empresa:** diferencia de redondeo configurable (0 a $50; antes fija en $2) y aprobación automática de los movimientos seguros al importar la cartola, con registro de auditoría de cada lote.
- **Cierre de cartola:** una cartola cuadrada se puede cerrar para que nadie la cambie por error; para reabrirla hay que indicar un motivo, que queda registrado.
- **Notas de crédito** al aplicar un pago: aparecen con saldo negativo, rebajan lo que se paga o cobra y quedan en el comprobante del lado contrario de las facturas. El calce automático las incluye (facturas menos notas de crédito = monto del banco).
- **Vencimiento** tomado desde el documento; botón **Desmarcar todo** en facturas pendientes.
- **Importador de cartola:** ignora filas que no son movimientos (por ejemplo, el "saldo final") y se corrigió el error al abrir la importación inteligente.

### Seguridad y consistencia
- **Numeración de comprobantes atómica** en los flujos del banco: evita números repetidos si dos personas graban a la vez.
- Los endpoints de IA quedan preparados en el servidor de producción (se activan al configurar la clave).
- Se retiró el botón de purga "Diagon" del panel de Super Admin.

### Navegación
- **Pantalla de inicio de la empresa:** ahora es el panel de accesos a los módulos (con buscador), en lugar del listado de comprobantes. Los comprobantes pasan a ser un módulo más.
- **Buscador de Comprobantes** (Finanzas): busca por N° de comprobante, N° de factura, proveedor o cliente (nombre o RUT), glosa, cuenta o monto, con filtros de tipo, estado y fechas; al hacer clic abre el comprobante.
- **Tecla ESC** cierra la ventana abierta.

### Interfaz
- Se retiraron 1.039 emojis, se reemplazaron los degradados por colores sólidos y se quitaron textos grandilocuentes e insignias técnicas.
- El nombre de la empresa aparece solo en la barra superior (se mantiene en los documentos imprimibles).
- Se corrigió la versión que se mostraba duplicada ("vv").

### Versionado
- Se adopta versionado semántico, este registro de cambios y etiquetas en GitHub.

---

## 1.0.0 — punto de partida

Punto de partida de la numeración. Contiene la revisión de seguridad y normativa, la migración a Vercel y el ingreso con permisos por usuario. Se usó como prueba de conexión entre el desarrollo y producción.
