import * as AR from '../src/utils/aniosRegistro';
import * as PU from '../src/utils/periodUtils';
import { ORIGEN_CIERRE as ORIGEN_CIERRE_T, ORIGEN_APERTURA as ORIGEN_APERTURA_T } from '../src/utils/cierreAnio';
import * as AP from '../src/utils/gestRta/apertura';
import * as C from '../src/utils/compras';
import * as V from '../src/utils/ventas';
let fallos=0; const ok=(n:string,v:boolean)=>{console.log((v?'OK   ':'FALLA ')+n); if(!v) fallos++;};
const L=(id:string,q:number,p:number,cont:boolean,key:string):any=>({id,code:id,name:id,type:'PRODUCT',unit:'UN',quantity:q,unitPriceNeto:p,[key]:cont,receivedQty:0,deliveredQty:0,accountId:'CTA_'+id});
type Mov={cta:string,d:number,c:number};
const saldo=(m:Mov[],cta:string)=>m.filter(x=>x.cta===cta).reduce((s,x)=>s+x.d-x.c,0);

// ===== COMPRAS =====
{
  const lines=[L('A',10,1000,true,'contabilizaEnRecepcion'),L('B',2,5000,false,'contabilizaEnRecepcion')];
  const oc:any={id:'1',number:7,customerName:'x',supplierName:'Prov',lines,receipts:[],invoices:[]};
  const libro:Mov[]=[];
  const recibir=(qA:number)=>{
    const rl=[{lineId:'A',quantity:qA,amountNeto:C.montoRecepcionLinea(lines[0],qA)}];
    const a=C.armarAsientoRecepcion(oc,rl,l=>l.accountId,'FXR');
    ok(`compras: asiento recepción ${qA} cuadra`,a.lines.reduce((s,l)=>s+l.debit-l.credit,0)===0);
    a.lines.forEach(l=>libro.push({cta:l.accountId,d:l.debit,c:l.credit}));
    lines[0].receivedQty+=qA; oc.receipts.push({totalNeto:a.total});
  };
  recibir(4); recibir(6);
  ok('compras: con B pendiente sigue parcial',C.estadoSegunRecepcion(lines)==='RECIBIDA_PARCIAL');
  lines[1].receivedQty=2; ok('compras: B (sin contabilizar) recibido -> completa',C.estadoSegunRecepcion(lines)==='RECIBIDA'&&C.montoRecepcionLinea(lines[1],2)===0);
  ok('compras: FxR acreedor 10.000',saldo(libro,'FXR')===-10000);
  // factura única por todo (A 10.000 + B 10.000 = 20.000)
  const fxr=C.sugerirFxrNeto(oc,20000);
  ok('compras: factura mixta -> FxR sugerido = lo recibido (10.000)',fxr===10000);
  libro.push({cta:'FXR',d:fxr,c:0},{cta:'GASTO',d:20000-fxr,c:0}); oc.invoices.push({fxrNeto:fxr});
  ok('compras: FxR queda en 0',saldo(libro,'FXR')===0&&C.fxrAbierto(oc)===0);
  // factura que cubre solo A (10.500) en orden mixta: el excedente va a gasto, FxR cierra
  const oc2:any={...oc,invoices:[]};
  ok('compras: factura solo de lo recibido (10.500) -> FxR 10.000',C.sugerirFxrNeto(oc2,10500)===10000);
}
{ // orden sin líneas "con factura": toda la factura va contra FxR y la diferencia queda abierta
  const lines=[L('A',10,1000,true,'contabilizaEnRecepcion')];
  const oc:any={id:'2',number:8,supplierName:'P',lines,receipts:[{totalNeto:10000}],invoices:[]};
  const f=C.sugerirFxrNeto(oc,10500); oc.invoices.push({fxrNeto:f});
  ok('compras: diferencia (+500) queda abierta en FxR',f===10500&&C.fxrAbierto(oc)===-500);
}
// ===== VENTAS =====
{
  const lines=[L('A',10,2000,true,'contabilizaEnEntrega')];
  const oc:any={id:'3',number:3,customerName:'Cli',lines,deliveries:[],invoices:[]};
  const libro:Mov[]=[];
  const entregar=(q:number)=>{
    const rl=[{lineId:'A',quantity:q,amountNeto:V.montoEntregaLinea(lines[0],q)}];
    const a=V.armarAsientoEntrega(oc,rl,l=>l.accountId,'FXE');
    ok(`ventas: asiento entrega ${q} cuadra`,a.lines.reduce((s,l)=>s+l.debit-l.credit,0)===0);
    ok('ventas: Debe es Facturas por Emitir',a.lines[0].accountId==='FXE'&&a.lines[0].debit>0&&a.lines[0].conAuxiliar===true);
    a.lines.forEach(l=>libro.push({cta:l.accountId,d:l.debit,c:l.credit}));
    lines[0].deliveredQty+=q; oc.deliveries.push({totalNeto:a.total});
  };
  entregar(3); ok('ventas: parcial',V.estadoSegunEntrega(lines)==='ENTREGADA_PARCIAL'); entregar(7);
  ok('ventas: estado entregada',V.estadoSegunEntrega(lines)==='ENTREGADA');
  ok('ventas: ingreso devengado 20.000',saldo(libro,'CTA_A')===-20000&&saldo(libro,'FXE')===20000);
  const fxe=V.sugerirFxeNeto(oc,20000);
  libro.push({cta:'CLIENTES',d:23800,c:0},{cta:'FXE',d:0,c:fxe},{cta:'IVA',d:0,c:3800}); oc.invoices.push({fxeNeto:fxe});
  ok('ventas: factura netea FxE a 0 sin duplicar ingreso',saldo(libro,'FXE')===0&&saldo(libro,'CTA_A')===-20000&&V.fxeAbierto(oc)===0);
}
{ // aprobación con dos niveles
  const cfg:any={...V.CONFIG_VENTAS_INICIAL,approvalLevels:2,level1Emails:['a@x.cl'],level2Emails:['b@x.cl']};
  ok('ventas: por defecto sin aprobación',V.estadoAlEnviar(V.CONFIG_VENTAS_INICIAL)==='APROBADA'&&C.estadoAlEnviar(C.CONFIG_COMPRAS_INICIAL)==='APROBADA');
  ok('1 nivel: aprobar N1 -> aprobada',V.estadoTrasAprobar(1,100,{...cfg,approvalLevels:1})==='APROBADA'&&V.estadoAlEnviar({...cfg,approvalLevels:1})==='PENDIENTE_N1');
  ok('config antigua con aprobación y N2 = 2 niveles',V.nivelesAprobacion({approvalRequired:true,level1Emails:['a'],level2Emails:['b']} as any)===2);
  ok('ventas: envío -> N1',V.estadoAlEnviar(cfg)==='PENDIENTE_N1');
  ok('ventas: N1 -> N2 con monto 0',V.estadoTrasAprobar(1,100,cfg)==='PENDIENTE_N2');
  ok('ventas: N2 -> aprobada',V.estadoTrasAprobar(2,100,cfg)==='APROBADA');
  ok('ventas: aprobador equivocado no puede',!V.puedeAprobar('b@x.cl','PENDIENTE_N1',cfg)&&V.puedeAprobar('B@X.cl','PENDIENTE_N2',cfg));
}

// ===== PAREO PARCIAL (compensación) =====
import { repartoParcial, pareadoPorLinea } from '../src/utils/pareoParcial';
{
  const ln=(key:string,date:string,n:number,debit:number,credit:number)=>({key,voucherDate:date,voucherNumber:n,debit,credit});
  const r=repartoParcial([ln('d1','2026-01-01',1,1000,0)],[ln('c1','2026-02-01',2,0,300),ln('c2','2026-03-01',3,0,200)]);
  ok('pareo: parea hasta el menor lado (500)',r.monto===500&&r.restoDebitos===500&&r.restoCreditos===0);
  ok('pareo: el débito mayor queda parcial',r.debitos.length===1&&r.debitos[0].completa===false&&r.debitos[0].monto===500);
  const r2=repartoParcial([ln('d1','2026-01-01',1,100,0),ln('d2','2026-01-05',2,100,0)],[ln('c1','2026-02-01',3,0,150)]);
  ok('pareo: reparte de la más antigua a la más nueva',r2.debitos[0].key==='d1'&&r2.debitos[0].completa&&r2.debitos[1].monto===50);
  ok('pareo: sin contrapartida no parea',repartoParcial([ln('d1','2026-01-01',1,100,0)],[]).monto===0);
  const m=pareadoPorLinea([{matchedLines:[{voucherId:'V1',lineIndex:0,debit:100,credit:0} as any]},{status:'DESCALZADO',matchedLines:[{voucherId:'V1',lineIndex:0,debit:999,credit:0} as any]}]);
  ok('pareo: ignora pareos descalzados',m.get('V1_0')?.debit===100);
}
// ===== NUMERACIÓN: nadie inventa números de comprobante al azar =====
import { fechasAChile } from '../src/utils/fechasChile';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
{
  const archivos:string[]=[]; const rec=(d:string)=>readdirSync(d).forEach(f=>{const p=join(d,f); statSync(p).isDirectory()?rec(p):/\.(ts|tsx)$/.test(f)&&archivos.push(p);});
  rec('src');
  const malos=archivos.filter(f=>/(voucherNumber|nextNum\w*)\s*[:=][^\n]*Math\.random/.test(readFileSync(f,'utf8')));
  ok('numeración: ningún comprobante usa número al azar'+(malos.length?' ('+malos.join(', ')+')':''),malos.length===0);
}
// ===== CAPA CONTABLE ÚNICA =====
import { armarComprobante, reversarLineas, crearComprobante } from '../src/utils/capaContable';
{
  const u={uid:'u1',email:'a@x.cl'};
  const lns:any[]=[{id:'1',accountId:'A',debit:1000,credit:0,gloss:'g'},{id:'2',accountId:'B',debit:0,credit:1000,gloss:'g'}];
  const v=armarComprobante({date:'2026-03-15',gloss:'x',lines:lns,origin:'KARDEX',extra:{companyId:'C1'} as any},5,u,'2026-03-15T00:00:00Z');
  ok('capa: arma comprobante con período, totales y número',v.period==='2026-03'&&v.totalDebit===1000&&v.totalCredit===1000&&v.voucherNumber===5);
  ok('capa: conserva campos extra del módulo y fija origen',(v as any).companyId==='C1'&&v.origin==='KARDEX');
  const lanza=(f:()=>any)=>{try{f();return false}catch{return true}};
  ok('capa: rechaza comprobante descuadrado',lanza(()=>armarComprobante({date:'2026-03-15',gloss:'x',lines:[{...lns[0],debit:1000},{...lns[1],credit:900}]},1,u)));
  ok('capa: rechaza sin líneas / sin fecha / sin número',lanza(()=>armarComprobante({date:'2026-03-15',gloss:'x',lines:[]},1,u))&&lanza(()=>armarComprobante({date:'15-03-2026',gloss:'x',lines:lns},1,u))&&lanza(()=>armarComprobante({date:'2026-03-15',gloss:'x',lines:lns},0,u)));
  const rev=reversarLineas(lns);
  ok('capa: reverso invierte Debe y Haber',rev[0].credit===1000&&rev[1].debit===1000&&rev[0].gloss==='Reverso: g');
  const guardados:any[]=[]; let n=10;
  const ctx={verificarPeriodo:(p:string)=>{if(p==='2026-01')throw new Error('cerrado')},siguienteNumero:async()=>++n,guardar:async(x:any)=>{guardados.push(x);return 'id'+guardados.length},usuario:()=>u};
  const r1=await crearComprobante(ctx,{date:'2026-03-15',gloss:'x',lines:lns});
  ok('capa: crea y devuelve id y número',r1.id==='id1'&&r1.voucherNumber===11&&guardados.length===1);
  let bloqueado=false; try{await crearComprobante(ctx,{date:'2026-01-10',gloss:'x',lines:lns})}catch{bloqueado=true}
  ok('capa: período cerrado no guarda nada',bloqueado&&guardados.length===1);
}
// ===== IMPORTAR DTE XML DE FACTURADORES EXTERNOS =====
import { leerDtesXml } from '../src/utils/dteXmlImport';
{
  const dte=(tipo:string,folio:string,emi:string,rec:string,neto:number,iva:number,tot:number)=>`<DTE><Documento><Encabezado><IdDoc><TipoDTE>${tipo}</TipoDTE><Folio>${folio}</Folio><FchEmis>2026-10-15</FchEmis></IdDoc><Emisor><RUTEmisor>${emi}</RUTEmisor><RznSoc>Emisor &amp; Cía</RznSoc></Emisor><Receptor><RUTRecep>${rec}</RUTRecep><RznSocRecep>Cliente SA</RznSocRecep></Receptor><Totales><MntNeto>${neto}</MntNeto><IVA>${iva}</IVA><MntTotal>${tot}</MntTotal></Totales></Encabezado></Documento></DTE>`;
  const xml=`<?xml version="1.0"?><EnvioDTE><SetDTE>${dte('33','101','76.111.111-1','77.222.222-2',1000,190,1190)}${dte('33','55','78.333.333-3','76.111.111-1',2000,380,2380)}${dte('33','9','70.000.000-0','71.000.000-0',100,19,119)}${dte('33','7','76.111.111-1','77.222.222-2',1000,190,1500)}</SetDTE></EnvioDTE>`;
  const r=leerDtesXml(xml,'76111111-1','Bsale');
  ok('xml: lee 2 documentos válidos',r.documentos.length===2);
  ok('xml: emitido por la empresa = Venta; recibido = Compra',r.documentos[0].tipoRegistro==='Venta'&&r.documentos[1].tipoRegistro==='Compra');
  ok('xml: montos, período, origen y facturador',r.documentos[0].montoTotal===1190&&r.documentos[0].period==='2026-10'&&r.documentos[0].origenDocumento==='FACTURADOR_EXTERNO'&&r.documentos[0].facturadorNombre==='Bsale');
  ok('xml: decodifica caracteres especiales',r.documentos[0].razonSocialEmisor==='Emisor & Cía');
  ok('xml: omite ajeno y descuadrado con motivo',r.omitidos.length===2&&r.omitidos.some(o=>o.folio==='9')&&r.omitidos.some(o=>o.folio==='7'));
}
// ===== AGENTE: ACCESO Y RECLASIFICACIÓN =====
import { validarFiltro, armarPropuesta, armarComprobantesDeReclasificacion } from '../src/utils/agenteReclasificador';
import { cuentaIngresoAux, cuentaGastoAux, repartirCuentaAntigua } from '../src/utils/cuentasAuxiliar';
import { instalarFechasEnPdf } from '../src/utils/instalarFechasChile';
import { leerRolAuxiliar } from '../src/utils/rolAuxiliar';
import { pestanasAuxiliares, auxEnPestana } from '../src/utils/pestanasAuxiliar';
import { movimientoPersonal } from '../src/utils/previred105';
import { limpiarPregunta, temaDePregunta, buscarHabilidades, agenteSugerido, agruparPorTema } from '../src/agentes/nucleo/preguntas';
import { HABILIDADES as HAB_TODAS } from '../src/agentes/equipo';
import { buscarModulos } from '../src/agentes/nucleo/modulosGestOk';
import { glosaComprobante, conceptoAuxiliar } from '../src/utils/glosaComprobante';
import { diagnosticarConciliacion, conclusionesDiagnostico, buscarCausasDescuadre } from '../src/utils/diagnosticoConciliacion';
import { validarComprobante as validarCC } from '../src/utils/capaContable';
import { crearPdfLiquidacion } from '../src/utils/liquidacionPdf';
{
  const cuentas=[{id:'a1',code:'6101',name:'Combustible'},{id:'a2',code:'6205',name:'Movilización'},{id:'a3',code:'1101',name:'Banco'}];
  const L=(acc:any,d:number,c:number,x:any={})=>({accountId:acc.id,accountCode:acc.code,accountName:acc.name,debit:d,credit:c,...x});
  const V=(id:string,n:number,date:string,gloss:string,lines:any[],x:any={})=>({id,voucherNumber:n,date,gloss,lines,status:'Valido',...x});
  const vs:any[]=[
    V('v1',1,'2026-09-10','Bencina camioneta',[L(cuentas[0],10000,0,{auxiliaryRut:'76.111.111-1'}),L(cuentas[2],0,10000)]),
    V('v2',2,'2026-09-20','Bencina reparto',[L(cuentas[0],5000,0),L(cuentas[2],0,5000)]),
    V('v3',3,'2026-10-05','Bencina octubre',[L(cuentas[0],7000,0),L(cuentas[2],0,7000)]),
    V('v4',4,'2026-11-05','Bencina fuera de rango',[L(cuentas[0],9000,0),L(cuentas[2],0,9000)]),
    V('v5',5,'2026-09-12','Devolución',[L(cuentas[2],2000,0),L(cuentas[0],0,2000)]),
  ];
  ok('agente: rechaza cuenta inexistente',!validarFiltro({cuentaOrigen:'9999',cuentaDestino:'6205'},cuentas).ok);
  ok('agente: rechaza origen = destino',!validarFiltro({cuentaOrigen:'6101',cuentaDestino:'6101'},cuentas).ok);
  const fv:any=validarFiltro({cuentaOrigen:'6101',cuentaDestino:'6205',desde:'2026-09-01',hasta:'2026-10-31'},cuentas);
  ok('agente: acepta filtro válido',fv.ok);
  const pr=armarPropuesta(fv.filtro,vs,cuentas);
  ok('agente: respeta rango de fechas (4 líneas, no incluye noviembre)',pr.totalLineas===4&&!pr.lineas.some(l=>l.voucherId==='v4'));
  ok('agente: neto = debe − haber de la cuenta origen (10000+5000+7000−2000)',pr.neto===20000);
  const cs=armarComprobantesDeReclasificacion(pr);
  ok('agente: un comprobante por período, fecha fin de mes',cs.length===2&&cs[0].date==='2026-09-30'&&cs[1].date==='2026-10-31');
  const sum=(ls:any[],k:string)=>ls.reduce((a,l)=>a+l[k],0);
  ok('agente: cada comprobante cuadra',cs.every(c=>sum(c.lines,'debit')===sum(c.lines,'credit')));
  const sept=cs[0].lines; const origSept=sept.filter((l:any)=>l.accountCode==='6101'); const destSept=sept.filter((l:any)=>l.accountCode==='6205');
  ok('agente: efecto neto en septiembre: origen −13000, destino +13000',sum(origSept,'credit')-sum(origSept,'debit')===13000&&sum(destSept,'debit')-sum(destSept,'credit')===13000);
  ok('agente: conserva auxiliar y referencia al comprobante original',sept.some((l:any)=>l.auxiliaryRut==='76.111.111-1'&&/N° 1/.test(l.gloss)));
  const yaHechos:any[]=[...vs,{id:'r1',voucherNumber:9,date:'2026-09-30',gloss:'x',origin:'AGENTE_RECLASIFICACION',lines:[],reclasificadas:cs[0].reclasificadas}];
  const pr2=armarPropuesta(fv.filtro,yaHechos,cuentas);
  ok('agente: no reclasifica dos veces lo ya reclasificado',pr2.lineas.every(l=>l.period==='2026-10')&&pr2.totalLineas===1);
  const fg:any=validarFiltro({cuentaOrigen:'6101',cuentaDestino:'6205',glosaContiene:'reparto'},cuentas);
  ok('agente: filtro por glosa',armarPropuesta(fg.filtro,vs,cuentas).totalLineas===1);
}
{
  const { getNaturaleza } = await import('../src/utils/ifrsClassification');
  ok('balance 8 col: Ventas 3101001 con tipo Patrimonio es Ingreso (Ganancia)', getNaturaleza({code:'3101001',name:'VENTAS',type:'Patrimonio'} as any)==='INGRESO');
  ok('balance 8 col: Capital 2301001 sigue siendo Patrimonio', getNaturaleza({code:'2301001',name:'CAPITAL',type:'Patrimonio'} as any)==='PATRIMONIO');
  ok('balance 8 col: Gasto 4101023 con BLCE ACTIVO por defecto sigue siendo Gasto', getNaturaleza({code:'4101023',name:'HONORARIOS CURSOS',type:'Gasto',blce8Columnas:'ACTIVO'} as any)==='GASTO');
}
{
  const { validarNaturalezaParametros } = await import('../src/utils/validarParametros');
  const plan=[{id:'a',code:'1101001',name:'CAJA',type:'Activo'},{id:'b',code:'3101001',name:'VENTAS',type:'Patrimonio'},{id:'c',code:'4101001',name:'COSTO DE VENTAS',type:'Gasto'},{id:'d',code:'2101001',name:'PROVEEDORES',type:'Pasivo'}];
  ok('parámetros: IVA crédito = Costo de ventas se rechaza', validarNaturalezaParametros({ivaCreditoAccountId:'c'},plan).length===1);
  ok('parámetros: Proveedores = Caja se acepta (compras al contado)', validarNaturalezaParametros({defaultSupplierAccountId:'a'},plan).length===0);
  ok('parámetros: Proveedores = Costo de ventas se rechaza', validarNaturalezaParametros({defaultSupplierAccountId:'c'},plan).length===1);
  ok('parámetros: configuración correcta pasa', validarNaturalezaParametros({defaultCustomerAccountId:'a',defaultSupplierAccountId:'d',defaultSalesIncomeAccountId:'b',defaultCostOrExpenseAccountId:'c'},plan).length===0);
}
{
  const R = await import('../src/utils/rentaAnual');
  const plan=[{id:'caja',code:'1101001',name:'CAJA',type:'Activo'},{id:'prov',code:'2101001',name:'PROVEEDORES',type:'Pasivo'},{id:'cap',code:'2301001',name:'CAPITAL PAGADO',type:'Patrimonio'},{id:'vta',code:'3101001',name:'VENTAS',type:'Patrimonio'},{id:'gto',code:'4101001',name:'GASTOS',type:'Gasto'}];
  const L=(id:string,d:number,c:number)=>({accountId:id,debit:d,credit:c});
  const vs=[
    {date:'2025-06-01',status:'Valido',lines:[L('caja',1000,0),L('cap',0,1000)]},
    {date:'2026-03-01',status:'Valido',lines:[L('caja',5000,0),L('vta',0,5000)]},
    {date:'2026-04-01',status:'Valido',lines:[L('gto',2000,0),L('prov',0,2000)]},
    {date:'2026-05-01',status:'Anulado',lines:[L('caja',999,0),L('vta',0,999)]},
    {date:'2027-01-05',status:'Valido',lines:[L('caja',7,0),L('vta',0,7)]},
  ];
  const d=R.datosContablesDelAnio(vs as any,plan,2026);
  ok('renta: utilidad contable 2026 = 3.000 (excluye anulados y otros años)', d.utilidadContable===3000 && d.ingresos===5000 && d.gastos===2000);
  ok('renta: activos/pasivos al 31-12 con historia previa', d.activos===6000 && d.pasivos===2000 && d.capitalSugerido===1000);
  const h=R.hojaInicial('14_D3_PROPYME_GENERAL', d, 2026); h.ajustes=[{id:'a',concepto:'GR',tipo:'AGREGADO',monto:500},{id:'b',concepto:'DNP',tipo:'DEDUCCION',monto:1500}]; h.ppmPagados=100;
  const r=R.calcularRenta(d,h);
  ok('renta 14D3: RLI 2.000, IDPC 12,5% = 250, saldo 150', r.rli===2000 && r.idpc===250 && r.saldoImpuesto===150);
  ok('renta 14D3: CPT simplificado = capital 1.000 + base 2.000', r.cpt===3000);
  const ra=R.calcularRenta(d,{...R.hojaInicial('14_A_SEMI_INTEGRADO', d, 2026),ajustes:h.ajustes});
  ok('renta 14A: IDPC 27% y CPT = activos - pasivos', ra.idpc===540 && ra.cpt===4000);
  const r8=R.calcularRenta(d,{...R.hojaInicial('14_D8_PROPYME_TRANSPARENTE', d, 2026),ajustes:[{id:'x',concepto:'p',tipo:'DEDUCCION',monto:9000}]});
  ok('renta 14D8: sin IDPC; pérdida tributaria si la base es negativa', r8.idpc===0 && r8.rli===0 && r8.perdidaTributaria===6000);
}
{
  const R = await import('../src/utils/rentaAnual');
  const plan=[{id:'ppm',code:'1105002',name:'PAGOS PROVISIONALES MENSUALES',type:'Activo'},{id:'caja',code:'1101001',name:'CAJA',type:'Activo'}];
  const L=(id:string,d:number,c:number)=>({accountId:id,debit:d,credit:c});
  const vs=[
    {date:'2026-01-01',origin:'APERTURA_ANIO',status:'Valido',lines:[L('ppm',50,0),L('caja',0,50)]},
    {date:'2026-02-20',status:'Valido',lines:[L('ppm',100,0),L('caja',0,100)]},
    {date:'2026-03-20',status:'Valido',lines:[L('ppm',120,0),L('caja',0,120)]},
    {date:'2026-04-20',status:'Anulado',lines:[L('ppm',999,0),L('caja',0,999)]},
    {date:'2027-01-20',status:'Valido',lines:[L('ppm',80,0),L('caja',0,80)]},
  ];
  ok('renta: cuenta PPM sugerida por nombre', R.sugerirCuentaPpm(plan)==='ppm');
  ok('renta: PPM del año = 220 (sin apertura, anulados ni otros años)', R.movimientoCuentaDelAnio(vs as any,plan,'ppm',2026)===220);
}
{
  const C = await import('../src/utils/cuadraturaRetenciones');
  const plan=[{id:'iu',code:'2103002',name:'IMPUESTO UNICO POR PAGAR'},{id:'rh',code:'2101020',name:'RETENCION DE 2° CATEGORIA'}];
  const liq=[{period:'2026-01',impuestoUnicoSegundaCategoria:1000},{period:'2026-01',impuestoUnicoSegundaCategoria:500},{period:'2026-02',impuestoUnicoSegundaCategoria:800}];
  const f29=[{period:'2026-01',retenciones:{impuestoUnicoTrabajadores:1500,retencionHonorarios:0}},{period:'2026-02',retenciones:{impuestoUnicoTrabajadores:700,retencionHonorarios:300}}];
  const vs=[{period:'2026-01',status:'Valido',lines:[{accountId:'iu',debit:0,credit:1500}]},{period:'2026-02',status:'Valido',lines:[{accountId:'iu',debit:1500,credit:800}]}];
  const r=C.cuadratura1887(2026,liq,f29,vs as any,plan[0]);
  ok('cuadratura 1887: enero cuadra (liquidaciones = F29 = contabilidad)', r.filas[0].cuadra && r.filas[0].contabilidad===1500);
  ok('cuadratura 1887: febrero no cuadra (F29 700 vs 800) y el pago al debe no cuenta', !r.filas[1].cuadra && r.filas[1].contabilidad===800 && r.mesesConDiferencia===1);
  const docs=[{period:'2026-02',tipoRegistro:'Honorarios',montoRetencion:300},{period:'2026-03',tipoRegistro:'Honorarios',montoRetencion:200},{period:'2026-03',tipoRegistro:'Compra',montoRetencion:999}];
  const h=C.cuadratura1879(2026,docs,f29,[] as any);
  ok('cuadratura 1879: marzo sin F29 se marca como faltante', h.filas[2].faltaF29 && !h.filas[2].cuadra && h.filas[1].cuadra && h.totalOrigen===500);
  ok('cuadratura: cuentas sugeridas por nombre', C.sugerirCuentaImpuestoUnico(plan)==='iu' && C.sugerirCuentaRetencionHonorarios(plan)==='rh');
}
{
  const K = await import('../src/utils/credencialesSii');
  const cfg:any={rutRepresentante:'11.111.111-1',claveRepLegalSii:'abc',claveEmpresaSii:'••••••••',certificadoB64:'QUJD',siiApiKey:'k1',ambiente:'Producción'};
  const {limpio,secretos,haySecretos}=K.separarCredenciales(cfg);
  ok('credenciales: ninguna clave queda en la empresa', !('claveRepLegalSii' in limpio) && !('certificadoB64' in limpio) && !('siiApiKey' in limpio) && !('claveEmpresaSii' in limpio));
  ok('credenciales: se envían las reales y no la máscara', haySecretos && secretos.claveRepresentante==='abc' && secretos.claveSii==='' && secretos.certificadoB64==='QUJD' && secretos.siiApiKey==='k1');
  ok('credenciales: quedan solo marcas', limpio.claveRepLegalSiiMasked==='••••••••' && limpio.hasCertificadoDigital===true && limpio.ambiente==='Producción');
}
{
  const F = await import('../src/utils/finiquito');
  ok('obra/faena: gradualidad Ley 21.122', F.diasPorMesObraFaena('2018-12-31')===0 && F.diasPorMesObraFaena('2019-03-01')===1 && F.diasPorMesObraFaena('2020-08-01')===1.5 && F.diasPorMesObraFaena('2021-09-01')===2 && F.diasPorMesObraFaena('2026-02-01')===2.5);
  ok('obra/faena: 6 meses y 16 días = 7 meses', F.mesesTrabajadosObra('2026-01-01','2026-07-16').meses===7);
  ok('obra/faena: 6 meses y 15 días = 6 meses', F.mesesTrabajadosObra('2026-01-01','2026-07-15').meses===6);
  ok('obra/faena: menos de un mes no da derecho', !F.mesesTrabajadosObra('2026-03-01','2026-03-20').vigenteUnMesOMas);
  const r=F.calcularFiniquito({hireDate:'2026-01-01',fechaCese:'2026-07-16',contractType:'OBRA_FAENA',requiereIAS:false,requiereAvisoPrevio:false,esConclusionObra:true,conAvisoPrevio:false,baseMensual:900000,ufCese:40000,diasVacacionesTomados:0});
  ok('obra/faena: 7 meses x 2,5 = 17,5 días = $525.000', r.diasIndemnizacionObra===17.5 && r.montoIndemnizacionObra===525000);
  const t=F.calcularFiniquito({hireDate:'2026-01-01',fechaCese:'2026-07-16',contractType:'OBRA_FAENA',requiereIAS:false,requiereAvisoPrevio:false,esConclusionObra:true,conAvisoPrevio:false,baseMensual:5000000,ufCese:40000,diasVacacionesTomados:0});
  ok('obra/faena: base topada en 90 UF', t.baseTopada===3600000 && t.montoIndemnizacionObra===2100000);
  const i=F.calcularFiniquito({hireDate:'2026-01-01',fechaCese:'2026-07-16',contractType:'INDEFINIDO',requiereIAS:false,requiereAvisoPrevio:false,esConclusionObra:true,conAvisoPrevio:false,baseMensual:900000,ufCese:40000,diasVacacionesTomados:0});
  ok('obra/faena: si el contrato no es de obra, avisa y no calcula', i.montoIndemnizacionObra===0 && !!i.avisoObra);
}
{
  const C = await import('../src/utils/contratosLaborales');
  const F = await import('../src/utils/finiquito');
  const base:any={hireDate:'2025-02-01',contractType:'OBRA_FAENA'};
  ok('contratos: ficha antigua se lee como un contrato', C.contratosDe(base).length===1 && C.contratoActual(base)!.fechaInicio==='2025-02-01');
  const t1=C.terminarContrato(base,'2025-08-31','ART_159_CONCLUSION');
  ok('contratos: término queda en el contrato y en la ficha', t1.terminationDate==='2025-08-31' && t1.contratos![0].causalTermino==='ART_159_CONCLUSION');
  let err=''; try { C.nuevoContrato(base,{tipo:'PLAZO_FIJO',fechaInicio:'2025-09-01'}); } catch(e:any){ err=e.message; }
  ok('contratos: no se recontrata sin terminar el vigente', err.includes('término'));
  const r2=C.nuevoContrato(t1,{tipo:'OBRA_FAENA',fechaInicio:'2026-01-05',obraFaena:'Edificio Sur'});
  ok('contratos: recontratación abre contrato nuevo sin término', r2.contratos!.length===2 && r2.hireDate==='2026-01-05' && r2.terminationDate==='');
  const f=F.calcularFiniquito({hireDate:r2.hireDate,fechaCese:'2026-04-04',contractType:r2.contractType,requiereIAS:false,requiereAvisoPrevio:false,esConclusionObra:true,conAvisoPrevio:false,baseMensual:600000,ufCese:40000,diasVacacionesTomados:0});
  ok('contratos: el finiquito cuenta solo el contrato nuevo (3 meses = 7,5 días)', f.mesesObra===3 && f.diasIndemnizacionObra===7.5);
  const s=C.sincronizarFicha({...r2,hireDate:'2026-01-06'});
  ok('contratos: editar la ficha ajusta el contrato actual, no el anterior', s.contratos![1].fechaInicio==='2026-01-06' && s.contratos![0].fechaInicio==='2025-02-01');
}
{
  const F = await import('../src/utils/finiquito');
  const c=F.calcularFiniquito({hireDate:'2026-11-02',fechaCese:'2026-11-24',contractType:'OBRA_FAENA',requiereIAS:false,requiereAvisoPrevio:false,esConclusionObra:true,conAvisoPrevio:false,baseMensual:900000,ufCese:40000,diasVacacionesTomados:0});
  ok('obra 2 al 24 nov: 23 días, sin indemnización ni feriado proporcional', c.diffDays===23 && c.montoIndemnizacionObra===0 && c.montoVacaciones===0 && !!c.avisoFeriado && !!c.avisoObra && c.totalLiquido===0);
}
{
  const P = await import('../src/utils/payrollCalculator');
  const emp:any={id:'e',rut:'1-9',name:'X',hireDate:'2026-11-02',terminationDate:'2026-11-24',contractType:'OBRA_FAENA',baseSalary:900000,pensionSystem:'HABITAT',healthSystem:'FONASA',hasCesantiaAFC:true};
  const prm:any={period:'2026-11'};
  let s:any; try { s=P.calculatePayrollSlip(emp,{...(P as any).getPrevisionalParametersForPeriod?.('2026-11'),period:'2026-11'}); } catch(e){ s=null; }
  ok('liquidación: obra del 2 al 24 de noviembre = 23 días', !!s && s.diasTrabajados===23);
  let s2:any; try { s2=P.calculatePayrollSlip({...emp,hireDate:'2026-10-01',terminationDate:'2026-11-30'},{...(P as any).getPrevisionalParametersForPeriod?.('2026-11'),period:'2026-11'}); } catch(e){ s2=null; }
  ok('liquidación: término el último día del mes = 30 días', !!s2 && s2.diasTrabajados===30);
}
{
  const C = await import('../src/utils/contratosLaborales');
  const w:any={hireDate:'2026-11-02',contractType:'OBRA_FAENA',contratos:[{id:'c1',tipo:'OBRA_FAENA',fechaInicio:'2026-11-02',obraId:'o1'}]};
  const a=C.aplicarCierreObra(w,'o1','2026-11-24');
  ok('cierre de obra: termina el contrato de la obra', !!a && a.terminationDate==='2026-11-24' && a.contratos![0].causalTermino==='ART_159_CONCLUSION');
  ok('cierre de obra: no toca a trabajadores de otra obra', C.aplicarCierreObra(w,'o2','2026-11-24')===null);
  const b=C.aplicarCierreObra(a!,'o1','2026-11-27','2026-11-24');
  ok('cierre de obra: corregir la fecha corrige el contrato', !!b && b.terminationDate==='2026-11-27');
  const r=C.aplicarCierreObra(b!,'o1','','2026-11-27');
  ok('cierre de obra: reabrir la obra reabre el contrato', !!r && r.terminationDate==='' && !r.contratos![0].fechaTermino);
  const renuncia=C.terminarContrato(w,'2026-11-10','ART_159_RENUNCIA');
  ok('cierre de obra: no cambia un contrato terminado por renuncia', C.aplicarCierreObra(renuncia,'o1','2026-11-24')===null);
}
{
  const F = await import('../src/utils/finiquito');
  const r = F.calcularFiniquito({hireDate:'2026-11-02',fechaCese:'2026-11-24',contractType:'OBRA_FAENA',requiereIAS:false,requiereAvisoPrevio:false,esConclusionObra:true,conAvisoPrevio:false,baseMensual:600000,ufCese:0,diasVacacionesTomados:0,sueldoLiquidoPendiente:380000});
  ok('finiquito obra: suma sueldo líquido del mes, sin aviso previo', r.totalLiquido===380000 && r.montoAvisoPrevio===0);
}
{
  const F = await import('../src/utils/finiquito');
  const r = F.calcularFiniquito({hireDate:'2026-11-02',fechaCese:'2026-11-24',contractType:'OBRA_FAENA',requiereIAS:false,requiereAvisoPrevio:false,esConclusionObra:true,conAvisoPrevio:false,baseMensual:553553,ufCese:0,diasVacacionesTomados:0});
  const c = F.cuadroDePago(r,{period:'2026-11',diasTrabajados:23,totalHaberes:520000,totalDescuentosPrevisionales:95000,liquidoAPagar:425000});
  ok('cuadro: obra corta = solo la liquidación, sin filas de finiquito', c.total===425000 && c.totalFiniquito===0 && !c.filas.some(f=>f.seccion==='FINIQUITO') && c.filas.length===2);
  const r2 = F.calcularFiniquito({hireDate:'2020-01-01',fechaCese:'2026-11-24',contractType:'INDEFINIDO',requiereIAS:true,requiereAvisoPrevio:true,esConclusionObra:false,conAvisoPrevio:false,baseMensual:1000000,ufCese:0,diasVacacionesTomados:60});
  const c2 = F.cuadroDePago(r2,null,{descuentoAfc:99999999});
  ok('cuadro: descuento AFC no supera la indemnización por años', c2.totalDescuentos===-r2.montoIAS);
}
{
  const P = await import('../api/sii/portal');
  const r = P.partirRut('76.293.672-0');
  ok('SII propia: RUT partido', r.cuerpo==='76293672' && r.dv==='0' && r.conPuntos==='76.293.672-0');
  const html = "var arr_informe_mensual = new Array();\narr_informe_mensual['nroboleta_1'] = \"55\";\narr_informe_mensual['totalhonorarios_1'] = formatMiles('1300000','.');\nvar xml_values = new Array();\nxml_values['suma'] = 0;\nxml_values['suma'] += 1300000;\n";
  const m = P.leerMapa(html,'arr_informe_mensual'), xv = P.leerMapa(html,'xml_values');
  ok('SII propia: lee mapas en línea (boletas honorarios)', m!.nroboleta_1==='55' && m!.totalhonorarios_1==='1300000' && xv!.suma==='1300000');
  ok('SII propia: página sin mapa = null', P.leerMapa('<html></html>','arr_informe_mensual')===null);
  const o = P.extraerObjeto('<script>var DatosCntrNow = {"contribuyente":{"rut":"76293672","razonSocial":"A {B} C"}}; var x=1;</script>','DatosCntrNow');
  ok('SII propia: extrae DatosCntrNow', o?.contribuyente?.razonSocial==='A {B} C');
  const f = new P.Frasco(); f.aplicar('https://zeusr.sii.cl/x',['TOKEN=abc; Domain=.sii.cl; Path=/','LOCAL=1; Path=/']);
  ok('SII propia: cookies por dominio', f.cabecera('https://www4.sii.cl/a').includes('TOKEN=abc') && !f.cabecera('https://www4.sii.cl/a').includes('LOCAL') && f.cabecera('https://zeusr.sii.cl/b').includes('LOCAL=1'));
}
{
  const P = await import('../api/sii/portal');
  const todos = [
    { periodo:'2026-07', folio:'2', fecha:'2026-08-20', total:5, estadoCodigo:'70' },
    { periodo:'2026-07', folio:'1', fecha:'2026-08-20', total:5, estadoCodigo:'1' },
    { periodo:'2026-09', folio:'3', fecha:'2026-10-20', total:7, estadoCodigo:'70' },
    { periodo:'2026-09', folio:'4', fecha:'2026-10-21', total:8, estadoCodigo:'70' },
  ];
  const r = P.consolidarF29(todos, 2026, 11, { dia20:true, inicio:'2026-07-01', termino:'', hoy:new Date('2026-11-24T12:00:00Z') });
  const per = (p:string) => r.filter((f:any)=>f.periodo===p);
  ok('F29: vigente gana a rechazado', per('2026-07').length===1 && per('2026-07')[0].folio==='1');
  ok('F29: sin vigente, el último rechazado', per('2026-09').length===1 && per('2026-09')[0].folio==='4');
  ok('F29: vencido sin declarar = PENDIENTE', per('2026-08')[0]?.estadoCodigo==='PENDIENTE' && per('2026-10')[0]?.estadoCodigo==='PENDIENTE');
  ok('F29: mes sin vencer y antes del inicio no aparecen', per('2026-11').length===0 && per('2026-06').length===0);
}
{
  const P = await import('../api/sii/portal');
  const R = await import('../src/utils/dteRepresentacion');
  const set = '<SetDTE><Caratula><FchResol>2014-08-22</FchResol><NroResol>80</NroResol></Caratula><DTE version="1.0"><Documento><Encabezado><IdDoc><TipoDTE>110</TipoDTE><Folio>7</Folio><FchEmis>2026-11-03</FchEmis></IdDoc><Emisor><RUTEmisor>77710929-4</RUTEmisor><RznSoc>A &amp; B SPA</RznSoc></Emisor><Receptor><RUTRecep>55555555-5</RUTRecep><RznSocRecep>NUTS LLC</RznSocRecep></Receptor><Transporte><Aduana><CodClauVenta>5</CodClauVenta></Aduana></Transporte><Totales><TpoMoneda>DOLAR USA</TpoMoneda><MntExe>100.5</MntExe><MntTotal>100.5</MntTotal></Totales></Encabezado><Detalle><NroLinDet>1</NroLinDet><NmbItem>Nueces</NmbItem><MontoItem>100.5</MontoItem></Detalle><TED version="1.0">\n <DD><F>7</F></DD>\n</TED></Documento></DTE><DTE version="1.0"><Documento><Encabezado><IdDoc><TipoDTE>33</TipoDTE><Folio>8</Folio><FchEmis>2026-11-04</FchEmis></IdDoc><Totales><MntTotal>119</MntTotal></Totales></Encabezado></Documento></DTE></SetDTE>';
  const ds = P.separarSetDte(set);
  ok('XML SII: separa el SetDTE y lee la resolución', ds.length===2 && ds[0].tipo==='110' && ds[0].nroResol==='80' && ds[1].folio==='8');
  const d = R.leerDte(ds[0].xml);
  ok('XML SII: lee exportación (moneda, aduana, decimales, &amp;)', d.esExportacion && d.totales.moneda==='DOLAR USA' && d.totales.total===100.5 && d.aduana?.CodClauVenta==='5' && d.emisor.razon==='A & B SPA');
  ok('XML SII: texto del timbre sin saltos', R.textoTimbre(d.ted)==='<TED version="1.0"><DD><F>7</F></DD></TED>');
}
{
  const P = await import('../api/sii/portal');
  ok('XML SII: conteo del listado en cualquier orden', P.cantidadListado('<input type="hidden" value="3" name="cant_reg" id="cant_reg">')===3 && P.cantidadListado('<input id=cant_reg value=0>')===0 && P.cantidadListado('<p>No hay resultados</p>')===0 && P.cantidadListado('<p>x</p>')===null);
}
{
  const T = await import('../src/utils/repararTexto');
  ok('repara Ñ y tildes rotas', T.repararTexto('CARMONA NIEMANN Y COMPAÃ‘IA LIMITADA')==='CARMONA NIEMANN Y COMPAÑIA LIMITADA' && T.repararTexto('TelefÃ³nica MÃ³viles Chile S.A.')==='Telefónica Móviles Chile S.A.' && T.repararTexto('ÑUÑOA ÁREA')==='ÑUÑOA ÁREA');
}
{
  const R = await import('../src/utils/rcvIva');
  const h:any = R.normalizarHonorario({ tipoRegistro:'Honorario', montoNeto:862500, montoIva:137500, montoTotal:1000000 });
  ok('honorario antiguo se corrige (tipo y montos)', h.tipoRegistro==='Honorarios' && h.montoNeto===1000000 && h.montoIva===137500 && h.montoTotal===862500 && h.montoLiquido===862500);
}
{
  const R = await import('../src/utils/rcvIva');
  const d:any = R.corregirIvaNoRecFalso({ tipoRegistro:'Compra', montoNeto:34035, montoIva:6467, montoIvaNoRecuperable:3510, codigoIvaNoRec:'1', montoTotal:44012 });
  ok('RCV: otro impuesto no es IVA sin derecho', d.montoIvaNoRecuperable===0 && d.montoOtrosImpuestos===3510 && d.montoIva===6467);
  const real:any = { tipoRegistro:'Compra', montoNeto:10000, montoIva:0, montoIvaNoRecuperable:1900, montoTotal:11900 };
  ok('RCV: IVA sin derecho real se respeta', R.corregirIvaNoRecFalso(real)===real);
  const rep:any = R.corregirIvaNoRecFalso({ tipoRegistro:'Compra', montoNeto:929171, montoExento:75549, montoIva:176542, montoIvaNoRecuperable:176542, codigoIvaNoRec:'1', montoTotal:1181262 });
  ok('RCV: IVA repetido como sin derecho, con total que ya cuadra, se descarta (no pasa a otros impuestos)', rep.montoIvaNoRecuperable===0 && !(Number(rep.montoOtrosImpuestos) > 0));
  ok('RCV: tipos de compra del SII', R.normalizarTipoCompra('Del Giro')==='Giro' && R.normalizarTipoCompra('Supermercados')==='Supermercado' && R.normalizarTipoCompra('IVA Uso Común')==='Uso Común' && R.normalizarTipoCompra('Activo Fijo')==='Activo Fijo');
}
{ const O = await import('../src/utils/otrosImpuestos'); const P = await import('../api/sii/portal');
  const enc = 'Nro;Tipo Doc;Tipo Compra;RUT Proveedor;Razon Social;Folio;Fecha Docto;Fecha Recepcion;Fecha Acuse;Monto Exento;Monto Neto;Monto IVA Recuperable;Monto Iva No Recuperable;Codigo IVA No Rec.;Monto Total;Monto Neto Activo Fijo;IVA Activo Fijo;IVA uso Comun;Impto. Sin Derecho a Credito;IVA No Retenido;Tabacos Puros;Tabacos Cigarrillos;Tabacos Elaborados;NCE o NDE sobre Fact. de Compra;Codigo Otro Impuesto;Valor Otro Impuesto;Tasa Otro Impuesto';
  // Factura de bencina: impuesto a la gasolina informado como sin derecho; factura de botillería con dos ILA en dos filas
  const f1 = '1;33;Del Giro;96.000.000-1;COPEC;111;01/02/2025;;;0;18474;3510;0;;25494;0;0;0;3510;0;0;0;0;;;;';
  const f2a = '2;33;Del Giro;77.000.000-2;BOTILLERIA;222;02/02/2025;;;0;100000;19000;0;;150000;0;0;0;0;0;0;0;0;;24;31500;31,5';
  const f2b = '3;33;Del Giro;77.000.000-2;BOTILLERIA;222;02/02/2025;;;0;100000;19000;0;;150000;0;0;0;0;0;0;0;0;;27;10000;10';
  const m = P.leerImpuestosExportCompras([enc, f1, f2a, f2b]);
  const a = m.get('33|96000000|111') || [], b = m.get('33|77000000|222') || [];
  ok('Otros impuestos: export SII sin derecho', a.length===1 && a[0].sinDerecho===true && a[0].valor===3510);
  ok('Otros impuestos: varias filas = un documento con 2 ILA', b.length===2 && b[0].codigo==='24' && b[0].tasa===31.5 && b[1].codigo==='27' && b[1].valor===10000);
  const idx = O.columnasImpuestosRcv(enc.split(';'));
  const imp = O.impuestosDeFila(f2a.split(';'), idx);
  ok('Otros impuestos: CSV fila', imp.length===1 && imp[0].codigo==='24' && imp[0].valor===31500 && imp[0].tasa===31.5);
  const r1 = O.repartirOtrosImpuestos({ otrosImpuestos: b });
  ok('Otros impuestos: ILA con crédito', r1.credito===41500 && r1.costo===0);
  const r2 = O.repartirOtrosImpuestos({ otrosImpuestos: a });
  ok('Otros impuestos: sin derecho va al costo', r2.costo===3510 && r2.credito===0);
  const dsl = [{ codigo:'28', nombre:'', valor:5000 }];
  ok('Otros impuestos: diésel según empresa', O.repartirOtrosImpuestos({ otrosImpuestos: dsl }).costo===5000 && O.repartirOtrosImpuestos({ otrosImpuestos: dsl }, { recuperaDiesel:true }).credito===5000);
  const r3 = O.repartirOtrosImpuestos({ otrosImpuestos: [{ codigo:'999', nombre:'', valor:100 }] });
  ok('Otros impuestos: código desconocido no se adivina', r3.sinCatalogar===100 && r3.codigosSinCatalogar[0]==='999');
  ok('Otros impuestos: sin detalle = antiguo', O.repartirOtrosImpuestos({ montoOtrosImpuestos: 700 }).sinDetalle===700);
  const c1 = O.completarImpuestosExistente({ tipoRegistro:'Compra', estadoContabilizado:true, montoOtrosImpuestos:0, montoIvaNoRecuperable:3510 }, { otrosImpuestos:a, montoIvaNoRecuperable:0 });
  ok('Otros impuestos: contabilizado sólo agrega detalle', !!c1 && Object.keys(c1).join()==='otrosImpuestos');
  const c2 = O.completarImpuestosExistente({ tipoRegistro:'Compra', estadoContabilizado:false, montoOtrosImpuestos:0, montoIvaNoRecuperable:3510 }, { otrosImpuestos:a, montoIvaNoRecuperable:0 });
  ok('Otros impuestos: no contabilizado corrige montos', !!c2 && c2.montoOtrosImpuestos===3510 && c2.montoIvaNoRecuperable===0);
  const res = O.resumenOtrosImpuestos([{ tipoRegistro:'Compra', tipoDoc:'33', otrosImpuestos:b }, { tipoRegistro:'Compra', tipoDoc:'61', otrosImpuestos:[{ codigo:'24', nombre:'', valor:1500 }] }]);
  ok('Otros impuestos: resumen F29 por código con NC', res.length===2 && res[0].codigo==='24' && res[0].monto===30000 && res[0].documentos===2);
}
{ const C = await import('../src/utils/cuentaPorPagar');
  const accounts: any[] = [{ id:'p1', code:'2101001', name:'Cuentas por pagar comerciales', type:'Pasivo' }, { id:'g1', code:'4101', name:'Gasto', type:'Gasto' }, { id:'h1', code:'2101005', name:'Honorarios por pagar', type:'Pasivo' }];
  const vouchers = [{ status:'Valido', lines:[{ accountId:'g1', debit:14750, auxiliaryRut:'78.866.720-5', documentRef:'33 #930867' }, { accountId:'p1', credit:17553, auxiliaryRut:'78866720-5', documentRef:'33 #930867' }] }];
  const r1 = C.cuentaPorPagarDocumento({ rut:'78.866.720-5', tipoDoc:'33', folio:'930867' }, { accounts, vouchers });
  ok('Nómina pago: usa la cuenta donde quedó registrada la factura', r1?.cuenta.id==='p1' && r1?.origen==='registro');
  const r2 = C.cuentaPorPagarDocumento({ rut:'1-9', tipoDoc:'BHE', folio:'5', esHonorario:true }, { accounts, vouchers, defaultProveedores:'p1', defaultHonorarios:'h1' });
  ok('Nómina pago: honorarios por parámetros', r2?.cuenta.id==='h1' && r2?.origen==='parametros');
  ok('Nómina pago: sin cuenta no adivina', C.cuentaPorPagarDocumento({ rut:'1-9', tipoDoc:'33', folio:'5' }, { accounts, vouchers })===null);
}
{ const R = await import('../src/utils/f29Remanente');
  const decl = [{ period:'2025-01', resumen:{ remanenteParaSiguienteMesUTM: 16.123456 } }, { period:'2024-12', resumen:{ remanenteParaSiguienteMesUTM: 20 } }];
  const a = R.remanenteArrastrado(decl, '2025-02');
  ok('F29 remanente: arrastra del mes anterior', a.origen==='mes_anterior' && a.utm===16.123456 && a.periodoOrigen==='2025-01');
  const b = R.remanenteArrastrado(decl, '2025-04');
  ok('F29 remanente: último guardado con aviso', b.origen==='ultimo_guardado' && b.periodoOrigen==='2025-01' && !!b.advertencia);
  ok('F29 remanente: enero toma diciembre', R.remanenteArrastrado(decl, '2025-01').periodoOrigen==='2024-12');
  ok('F29 remanente: inicial y pesos con UTM del mes', R.remanenteArrastrado([], '2025-01', { utm: 5 }).origen==='inicial' && R.remanenteEnPesos(16.123456, 67429)===1087189);
}
{ const R = await import('../src/utils/f29Remanente'); const V = await import('../src/utils/voucherValidation');
  // 16,123456 UTM; UTM ene 67.429, feb 67.794 -> reajuste = 16,123456 × 365 = 5.885,06 -> 5.885
  const r = R.reajusteRemanente({ utm: 16.123456, utmOrigen: 67429, utmActual: 67794, pesosOrigen: 1087189 });
  ok('F29 reajuste: UTMs × variación UTM, redondeado', r.reajuste === 5885 && r.remanenteMes === 1087189 + 5885 && Number.isInteger(r.remanenteMes));
  const r2 = R.reajusteRemanente({ utm: 10, utmOrigen: 67794, utmActual: 67794 });
  ok('F29 reajuste: sin variación = 0', r2.reajuste === 0 && r2.remanenteMes === 677940);
  const l = V.redondearLineasAPesos([{ debit: 1.09, credit: 0 }, { debit: 0, credit: 1.09 }, { debit: 151949.4, credit: 0 }, { debit: 0, credit: 151949.4 }] as any);
  ok('Asientos sin decimales', l.every((x: any) => Number.isInteger(x.debit) && Number.isInteger(x.credit)) && l.reduce((a: number, x: any) => a + x.debit - x.credit, 0) === 0);
  const l2 = V.redondearLineasAPesos([{ debit: 0.6, credit: 0 }, { debit: 0.6, credit: 0 }, { debit: 0, credit: 1.2 }] as any);
  ok('Asientos sin decimales: cuadra tras redondear', l2.reduce((a: number, x: any) => a + x.debit - x.credit, 0) === 0);
}
{ const R = await import('../src/utils/f29Remanente'); const E = await import('../src/utils/f29Estructura');
  // Caso CFI junio 2025: IVA a pagar 11.455.642 − créditos; PPM y retenciones; CEEC 7.446.167
  const a = R.aplicarCreditosEspeciales({ determinado595: 4058477, ceecMes: 7446167, ceecRemanenteAnterior: 0 });
  ok('CEEC: se rebaja del total determinado y deja remanente 130', a.c571===7446167 && a.total547===4058477-7446167 && a.remanente130===3387690 && a.pagar91===0 && a.ceecImputado===4058477);
  const b = R.aplicarCreditosEspeciales({ determinado595: 1000000, ceecMes: 200000, ceecRemanenteAnterior: 50000 });
  ok('CEEC: con saldo a pagar', b.pagar91===750000 && b.remanente130===0);
  ok('CEEC: diciembre no pasa a enero', R.remanenteCeecArrastrado([{ period:'2025-12', resumen:{ remanenteCeecUTM: 10, remanenteCeec: 690000 } }], '2026-01').utm===0);
  const c = R.remanenteCeecArrastrado([{ period:'2025-06', resumen:{ remanenteCeecUTM: 49.97, remanenteCeec: 3387690 } }], '2025-07');
  ok('CEEC: remanente del mes anterior', c.utm===49.97 && c.pesosOrigen===3387690);
  const lin = E.F29_ESTRUCTURA.flatMap(x => x.lineas);
  ok('F29 estructura: líneas y códigos clave', lin.find(l=>l.linea===23)?.codigos[0].cod==='538' && lin.find(l=>l.linea===131)?.codigos.some(x=>x.cod==='126') && lin.find(l=>l.linea===134)?.codigos[0].cod==='547' && lin.find(l=>l.linea===141)?.codigos[0].cod==='91' && lin.find(l=>l.linea===36)?.codigos[0].cod==='504' && lin.find(l=>l.linea===69)?.codigos.some(x=>x.cod==='115') && lin.find(l=>l.linea===144)?.codigos[0].cod==='94');
  ok('F29 compacto: sólo líneas con monto y totales', E.lineaConValor(lin.find(l=>l.linea===7)!, { '502': 100 }) && !E.lineaConValor(lin.find(l=>l.linea===8)!, {}) && E.lineaConValor(lin.find(l=>l.linea===23)!, {}) && E.lineaConValor(lin.find(l=>l.linea===69)!, {}, new Set(['115'])));
  const nums = lin.map(l=>l.linea).filter((n): n is number => n !== null);
  ok('F29 estructura: líneas 1 a 144 correlativas, sin repetir', nums.length===144 && nums.every((n,i)=>n===i+1));
  const cods = lin.flatMap(l=>l.codigos.map(c=>c.cod));
  ok('F29 estructura: ningún código repetido', new Set(cods).size===cods.length);
}
{ const P = await import('../src/utils/f29Ppm');
  ok('PPM: tasa sugerida por régimen', P.tasaPpmSugerida('14_D3_PROPYME_GENERAL', 2028).tasa===0.25 && P.tasaPpmSugerida('14_D3_PROPYME_GENERAL', 2026).tasa===0.125 && P.tasaPpmSugerida('14_D8_PROPYME_TRANSPARENTE').tasa===0.2 && P.tasaPpmSugerida('14_A_SEMI_INTEGRADO').tasa===null);
  ok('PPM: lee tasas con coma o punto', P.leerNumero('0,125')===0.125 && P.leerNumero('0.5')===0.5 && P.leerNumero('1,5')===1.5);
  ok('Montos: lee miles con punto', P.leerNumero('1.234.567')===1234567 && P.leerNumero('3.387.690')===3387690 && P.leerNumero('$ 12.500')===12500 && P.leerNumero('')===null);
}
{ const T = await import('../src/utils/gestRta/transparente'); const Lc = await import('../src/utils/gestRta/licencia');
  const rcv = [
    { tipoRegistro:'Venta', tipoDoc:'33', folio:'1', fechaEmision:'2026-03-10', rutReceptor:'11.111.111-1', montoNeto:1000000, montoExento:0, montoIva:190000, montoTotal:1190000 },
    { tipoRegistro:'Venta', tipoDoc:'33', folio:'2', fechaEmision:'2026-12-20', rutReceptor:'11.111.111-1', montoNeto:500000, montoExento:0, montoIva:95000, montoTotal:595000 },
    { tipoRegistro:'Venta', tipoDoc:'61', folio:'3', fechaEmision:'2026-05-01', rutReceptor:'11.111.111-1', montoNeto:100000, montoExento:0, montoIva:19000, montoTotal:119000 },
    { tipoRegistro:'Venta', tipoDoc:'33', folio:'9', fechaEmision:'2025-12-15', rutReceptor:'22.222.222-2', montoNeto:200000, montoExento:0, montoIva:38000, montoTotal:238000 },
    { tipoRegistro:'Compra', tipoDoc:'33', folio:'50', fechaEmision:'2026-04-01', rutEmisor:'33.333.333-3', montoNeto:300000, montoExento:0, montoIva:57000, montoTotal:357000, tipoCompra:'Del Giro' },
    { tipoRegistro:'Compra', tipoDoc:'33', folio:'51', fechaEmision:'2026-04-02', rutEmisor:'44.444.444-4', montoNeto:80000, montoExento:0, montoIva:15200, montoTotal:95200, tipoCompra:'Supermercado' },
    { tipoRegistro:'Compra', tipoDoc:'33', folio:'52', fechaEmision:'2026-06-02', rutEmisor:'55.555.555-5', montoNeto:2000000, montoExento:0, montoIva:380000, montoTotal:2380000, tipoCompra:'Activo Fijo' },
    { tipoRegistro:'Compra', tipoDoc:'33', folio:'53', fechaEmision:'2026-07-02', rutEmisor:'96.000.000-1', montoNeto:18474, montoExento:0, montoIva:3510, montoTotal:25494, tipoCompra:'Del Giro', otrosImpuestos:[{codigo:'SD',nombre:'',valor:3510,sinDerecho:true}], montoOtrosImpuestos:3510 },
    { tipoRegistro:'Honorarios', tipoDoc:'BHE', folio:'7', fechaEmision:'2026-08-01', rutEmisor:'66.666.666-6', montoNeto:500000, montoIva:72500, montoTotal:427500 },
    { tipoRegistro:'Venta', tipoDoc:'33', folio:'99', fechaEmision:'2026-08-01', rutReceptor:'1-9', montoNeto:1, montoTotal:1, estado:'Anulado' },
  ];
  const r = T.propuestaTransparente({ anio:2026, rcv: rcv as any,
    pendientesCierre: [{ tipoRegistro:'Venta', tipoDoc:'33', folio:'2', rut:'11111111-1', saldo:595000 }],
    pendientesCierreAnterior: [{ tipoRegistro:'Venta', tipoDoc:'33', folio:'9', rut:'22222222-2', saldo:238000 }],
    remuneraciones: [{ period:'2026-01', costoTotalEmpresa:700000 }, { period:'2025-12', costoTotalEmpresa:999 }],
    perdidaAnterior: 50000, ajustes: { '1622': 10000 } });
  const L = (c: string) => r.lineas.find(l => l.codigo===c)!.final;
  ok('Gest_Rta: ventas percibidas (pendiente y NC)', L('1600')===900000);
  ok('Gest_Rta: ventas año anterior cobradas', L('1819')===200000);
  ok('Gest_Rta: compras giro con impuesto sin derecho, sin supermercado', L('1614')===300000+18474+3510 && r.supermercadoExcluido===80000);
  ok('Gest_Rta: activo fijo, honorarios, remuneraciones, pérdida', L('1618')===2000000 && L('1617')===500000 && L('1616')===700000 && L('1627')===50000);
  ok('Gest_Rta: ajuste manual y totales', L('1622')===10000 && L('1610')===1100000 && L('1629')===300000+21984+2000000+500000+700000+50000+10000 && L('1630')===L('1610')-L('1629'));
  const r2 = T.propuestaTransparente({ anio:2026, rcv: rcv as any, pendientesCierre:null, pendientesCierreAnterior:null, remuneraciones:[], perdidaAnterior:0, ajustes:{}, incluirSupermercado:true });
  ok('Gest_Rta: sin cuentas corrientes avisa y supermercado opcional', r2.avisos.some(a=>a.includes('Parámetros RCV')) && r2.lineas.find(l=>l.codigo==='1614')!.final===300000+21984+80000 && r2.lineas.find(l=>l.codigo==='1600')!.final===1400000);
  const c = T.calcularCptSimplificado({ cptInicial:1000000, aumentosCapital:0, disminucionesCapital:0, retiros:300000, otrasAgregar:0, otrasDeducir:0 }, -200000);
  ok('Gest_Rta: CPT simplificado', c.final===500000 && c.positivo===500000);
  const a = T.asignarPropietarios([{rut:'1',nombre:'A',porcentaje:60},{rut:'2',nombre:'B',porcentaje:40}], 1000000, 50000);
  ok('Gest_Rta: asignación propietarios', a.cuadra && a.filas[0].base===600000 && a.filas[1].ppm===20000);
  const est = { modules:{ gestRta:true }, gestRtaLicencia:{ modalidad:'POR_EMPRESA' as const, vigenciaHasta:'2026-12-31' } };
  ok('Gest_Rta: licencia por empresa', Lc.gestRtaActivo(est, { gestRtaHabilitado:true }, '2026-11-25') && !Lc.gestRtaActivo(est, {}, '2026-11-25'));
  ok('Gest_Rta: licencia vencida o no contratada', !Lc.gestRtaActivo(est, { gestRtaHabilitado:true }, '2027-01-01') && !Lc.gestRtaActivo({ modules:{} }, { gestRtaHabilitado:true }));
  ok('Gest_Rta: todo el estudio y cupo', Lc.gestRtaActivo({ modules:{gestRta:true}, gestRtaLicencia:{ modalidad:'ESTUDIO' } }, {}) && !Lc.quedaCupo({ modalidad:'CUPO_EMPRESAS', cupoEmpresas:2 }, 2) && Lc.quedaCupo({ modalidad:'CUPO_EMPRESAS', cupoEmpresas:2 }, 1));
}
{ const P = await import('../api/sii/portal');
  const set = '<SetDTE><Caratula><NroResol>0</NroResol></Caratula><DTE><Documento><Encabezado><IdDoc><TipoDTE>33</TipoDTE><Folio>29026</Folio><FchEmis>2026-11-11</FchEmis></IdDoc><Emisor><RUTEmisor>78427580-9</RUTEmisor><RznSoc>COMERCIALIZADORA MEPIACHE LTDA</RznSoc></Emisor><Receptor><RUTRecep>77236574-8</RUTRecep><RznSocRecep>CFI</RznSocRecep></Receptor><Totales><MntTotal>77400</MntTotal></Totales></Encabezado></Documento></DTE></SetDTE>';
  const d = P.separarSetDte(set)[0];
  ok('XML recibidos: lee proveedor', d.razonEmisor==='COMERCIALIZADORA MEPIACHE LTDA' && d.rutEmisor==='78427580-9' && d.folio==='29026' && d.total===77400);
}
{ const I = await import('../src/utils/f29Ila');
  const docs = [
    { tipoRegistro: 'Venta', tipoDoc: '33', otrosImpuestos: [{ codigo: '24', valor: 31500 }, { codigo: '27', valor: 1000 }] },
    { tipoRegistro: 'Venta', tipoDoc: '61', otrosImpuestos: [{ codigo: '24', valor: 500 }] },
    { tipoRegistro: 'Compra', tipoDoc: '33', otrosImpuestos: [{ codigo: '24', valor: 20000 }, { codigo: '26', valor: 2050, sinDerecho: true }, { codigo: '28', valor: 7000 }] },
  ];
  const r = I.calcularIlaF29(docs as any, { recuperaDiesel: true, remanenteAnterior: 3000 });
  ok('ILA: débitos por código y NC emitidas', r.codigos['577']===31500 && r.codigos['146']===1000 && r.codigos['546']===500 && r.debitos602===32000);
  ok('ILA: créditos recargado e imputable (sin derecho no imputa)', r.codigos['575']===20000 && r.codigos['576']===20000 && r.codigos['580']===2050 && !r.codigos['149']);
  ok('ILA: 603 con remanente 508 y determinado 506', r.creditos603===23000 && r.determinado506===9000 && r.remanente507===0);
  ok('Diésel: 127 sólo si la empresa recupera', r.diesel127===7000 && I.calcularIlaF29(docs as any, {}).diesel127===0);
  const r2 = I.calcularIlaF29([{ tipoRegistro: 'Compra', tipoDoc: '33', otrosImpuestos: [{ codigo: '25', valor: 4100 }] }] as any);
  ok('ILA: sin ventas queda remanente 507', r2.remanente507===4100 && r2.determinado506===0 && r2.codigos['33']===4100);
}
{ const Lc = await import('../src/utils/gestRta/licencia');
  ok('Licencia: meses gratis corre la fecha de cobro', Lc.cobroDesde({ modalidad: 'ESTUDIO', condicion: 'MESES_GRATIS', mesesGratis: 3, vigenciaDesde: '2026-12-01', precioAcordado: 2 } as any) === '2027-03-01');
  ok('Licencia: sin costo no cobra', Lc.cobroDesde({ modalidad: 'ESTUDIO', condicion: 'SIN_COSTO' } as any) === null && Lc.resumenCondicion({ modalidad: 'ESTUDIO', condicion: 'SIN_COSTO' } as any) === 'Sin costo');
}
{ const P = await import('../src/utils/ppmActualizado');
  const F = P.factoresActualizacion(2025);
  ok('CM PPM: factores oficiales 2025', F.oficial && F.factores[1] === 1.026 && F.factores[11] === 1);
  const cuentas = [{ id: 'ppm', code: '1106004', name: 'PPM' }];
  const vs = [
    { date: '2025-01-28', status: 'Valido', lines: [{ accountId: 'ppm', debit: 100000, credit: 0 }] },
    { date: '2025-12-28', status: 'Valido', lines: [{ accountId: 'ppm', debit: 50000, credit: 0 }] },
    { date: '2025-04-30', status: 'Valido', gloss: 'Imputación F22', lines: [{ accountId: 'ppm', debit: 0, credit: 30000 }] },
  ];
  const r = P.calcularCmPpm(vs as any, cuentas, 'ppm', 2025, F.factores);
  ok('CM PPM: enero pagado en febrero usa 1,026; diciembre no se actualiza', r.detalle[0].factor === 1.026 && r.detalle[11].factor === 1 && r.cmCalculada === 2600 && r.historico === 150000);
  const r2 = P.calcularCmPpm([...vs, { date: '2025-12-31', status: 'Valido', gloss: 'Corrección monetaria PPM', lines: [{ accountId: 'ppm', debit: 2000, credit: 0 }] }] as any, cuentas, 'ppm', 2025, F.factores);
  ok('CM PPM: descuenta la CM ya contabilizada', r2.cmYaContabilizada === 2000 && r2.cmSugerida === 600);
  const E = P.factoresActualizacion(2026, p => ({ '2026-10': 0.5, '2026-11': 0.2 } as any)[p] ?? 0);
  ok('CM PPM: estimación con IPC', !E.oficial && E.factores[9] === 1.007 && E.factores[10] === 1.002 && E.factores[11] === 1);
}
{ const R = await import('../src/utils/gestRta/registros');
  ok('Registros: factor crédito por tasa', R.factorCreditoIdpc(27) === 0.369863 && R.factorCreditoIdpc(12.5) === 0.142857);
  const saldos = { rai: 0, ddan: 0, rex: 1000000, sacConDevolucion: 500000, sacSinDevolucion: 0, capitalAportado: 10000000 };
  const mov = { reajusteInicialPct: 0, aumentosCapital: 0, disminucionesCapital: 0, rexDelAnio: 0, ddanDelAnio: 0, retiros: 3000000 };
  const r = R.calcularRegistros('14_D3', saldos, mov, { cptFinal: 20000000, idpcDelAnio: 800000, tasaIdpc: 12.5 });
  ok('Registros: RAI = CPT + retiros − capital − REX', r.raiDeterminado === 12000000 && r.imputacion.rai === 3000000 && r.finales.rai === 9000000);
  ok('Registros: SAC asignado y IDPC del año al SAC', r.sacAsignado === Math.round(3000000 * 0.142857) && r.finales.sacConDevolucion === 500000 - r.sacAsignado + 800000);
  const r2 = R.calcularRegistros('14_A', saldos, { ...mov, retiros: 15000000 }, { cptFinal: 5000000, idpcDelAnio: 0, tasaIdpc: 27 });
  ok('Registros: orden RAI → REX → capital y exceso', r2.raiDeterminado === 9000000 && r2.imputacion.rai === 9000000 && r2.imputacion.rex === 1000000 && r2.imputacion.capital === 5000000 && r2.imputacion.exceso === 0);
}
{ const P = await import('../src/utils/previred105');
  const slip: any = { employeeId: 'e1', employeeRut: '12.345.678-5', employeeName: 'Juan Andrés Pérez Soto', pensionSystem: 'HABITAT', healthSystem: 'FONASA', diasTrabajados: 30,
    baseImponibleAfp: 1000000, afpMonto: 112700, sisMonto: 15400, saludLegal7: 70000, saludAdicionalIsapre: 0, saludMontoTotal: 70000, baseImponibleAfc: 1000000, afcTrabajadorMonto: 6000, afcEmpleadorMonto: 24000, mutualMonto: 9300, asignacionFamiliar: 0, apvMonto: 0, cotizacionEmpleadorLey21735: 10000 };
  const g = P.generarArchivoPrevired105([slip], [{ id: 'e1', rut: '12.345.678-5', gender: 'M', cargasFamiliares: 0, tramoCargaFamiliar: 'D' } as any], '2025-09', { codigoMutual: '01', codigoCcaf: '00' });
  const c = g.texto.split(';');
  ok('Previred 105: 105 campos, RUT, período mmaaaa y códigos oficiales', c.length === 105 && c[0] === '12345678' && c[1] === '5' && c[8] === '092025' && c[25] === '05' && c[74] === '07');
  ok('Previred 105: Ley 21.735 0,1% al campo 28 y resto al 94; mutual ACHS', c[27] === String(112700 + 1000) && c[93] === '9000' && c[95] === '01' && c[97] === '9300' && c[70] === '0');
  ok('Previred 105: apellidos y nombres', c[2] === 'PEREZ' && c[3] === 'SOTO' && c[4] === 'JUAN ANDRES');
  const l = P.leerArchivoPrevired105(g.texto);
  ok('Previred 105: lectura del archivo y totales por institución', l.filas.length === 1 && l.filas[0].periodo === '2025-09' && l.filas[0].fonasa === 70000 && P.totalesPorInstitucion(l.filas).find(t => t.institucion === 'AFP Habitat')?.monto === 113700);
}
{ const PC = await import('../src/utils/payrollCalculator');
  const emp: any = { baseSalary: 900000, salaryHistory: [
    { startDate: '2025-01-01', endDate: '2025-10-31', baseSalary: 800000 },
    { startDate: '2025-11-01', endDate: null, baseSalary: 900000 } ] };
  ok('Sueldos: el sueldo vigente depende del mes (subir en noviembre no cambia meses anteriores)', PC.sueldoVigenteDelPeriodo(emp, '2025-06') === 800000 && PC.sueldoVigenteDelPeriodo(emp, '2025-11') === 900000 && PC.sueldoVigenteDelPeriodo({ baseSalary: 500000 } as any, '2025-03') === 500000);
}
{ // Facturador gratuito — fase 1 (sólo vista previa)
  const P = await import('../api/sii/portal');
  const t = P.totalesFactura([{ nombre: 'A', cantidad: 3, precio: 3333 }, { nombre: 'B', cantidad: 1, precio: 10000, descuentoPct: 10 }]);
  ok('Factura SII: totales como el formulario (neto, IVA redondeado)', t.lineas[0] === 9999 && t.lineas[1] === 9000 && t.neto === 18999 && t.iva === 3610 && t.total === 22609);
  const base: any = { tipo: '33', fecha: '2026-11-28', formaPago: '1', ciudadEmisor: 'Santiago', receptor: { rut: '76.293.672-0', razonSocial: 'X SpA', giro: 'Servicios', direccion: 'Calle 1', comuna: 'Ñuñoa', ciudad: 'Santiago' }, items: [{ nombre: 'Asesoría', cantidad: 1, precio: 100000 }] };
  ok('Factura SII: datos completos pasan la validación', P.validarFactura(base).length === 0);
  const malo = P.validarFactura({ ...base, ciudadEmisor: '', receptor: { ...base.receptor, rut: '76.293.672-1', giro: '' }, items: [] });
  ok('Factura SII: valida con las palabras del SII', malo.includes('Debe ingresar Ciudad del contribuyente emisor.') && malo.some(m => /RUT del receptor/.test(m)) && malo.some(m => /Giro del contribuyente receptor/.test(m)) && malo.some(m => /primer item/.test(m)));
  ok('Factura SII: dígito verificador', P.dvRut('76293672') === '0' && P.dvRut('11111111') === '1');
  ok('Factura SII: cuerpo en windows-1252 (ñ, tildes, comillas)', P.cuerpoLatin1([['G', 'Diseño gráfico'], ['Q', '‘a’ & b']]) === 'G=Dise%F1o+gr%E1fico&Q=%91a%92+%26+b');
  const form = P.htmlFormulario('<form name="OTRO"><input name="z"></form><FORM NAME="VIEW_EFXP" action="x"><input type="hidden" name="PTDC_CODIGO" value="33"><input type=text name=EFXP_RZN_SOC value=""><input type="checkbox" name="DESCRIP_01"><input type="checkbox" name="C2" checked><input type="button" name="Button_Update" value="Validar"><select name="EFXP_FMA_PAGO"><option value="1">Contado<option value="2" selected>Crédito</select><textarea name="T">a &amp; b</textarea></form>', 'VIEW_EFXP');
  const c = P.camposFormulario(form);
  ok('Factura SII: lee el formulario como un navegador', c.map(x => `${x.nombre}=${x.valor}`).join('|') === 'PTDC_CODIGO=33|EFXP_RZN_SOC=|C2=on|EFXP_FMA_PAGO=2|T=a & b');
  ok('Factura SII: lee el rechazo del SII', P.alertaSii("<title>Redireccionando</title><script>alert('Debe ingresar Ciudad\\nOtro\\n');window.history.go(-1)</script>") === 'Debe ingresar Ciudad | Otro');
  const js = P.valoresAsignadosPorJs("document.VIEW_EFXP.EFXP_GIRO_EMIS.value = 'ASESORIAS CONTABLES';\nf.elements['EFXP_DIR_ORIGEN'].value=\"AV. SIEMPRE VIVA 742\";", ['EFXP_GIRO_EMIS', 'EFXP_DIR_ORIGEN', 'EFXP_ACTECO']);
  ok('Factura SII: datos del emisor que pone el JS de la página', js.EFXP_GIRO_EMIS === 'ASESORIAS CONTABLES' && js.EFXP_DIR_ORIGEN === 'AV. SIEMPRE VIVA 742' && !('EFXP_ACTECO' in js));
  ok('Factura SII: RUT del emisor del recuadro', P.rutEmisorDelFormulario('<div class="well well-sm"><strong>Rut 76.192.083-9</strong> FACTURA') === '76192083-9');
  let bloqueado = false;
  try { await new P.SesionSii().pedir('https://www1.sii.cl/cgi-bin/Portal001/mipeGenXMLFirma.cgi', { method: 'POST', body: 'x=1' }); } catch (e: any) { bloqueado = /Bloqueado/.test(e?.message || ''); }
  ok('Factura SII: firmar/emitir está bloqueado (no sale ninguna petición)', bloqueado);
}
{ // Copia a pruebas: nunca escribe en producción
  const C = await import('../api/admin/copiar-a-pruebas');
  ok('Copia a pruebas: bloqueada en el despliegue de producción', !!C.destinoValido('pruebas', 'production'));
  ok('Copia a pruebas: bloqueada si el destino es la base de producción', !!C.destinoValido('ai-studio-gestor-0fa27d4a-5ce2-4999-afdb-eb28b01c6d8d', 'preview') && !!C.destinoValido('(default)', 'preview'));
  ok('Copia a pruebas: bloqueada sin base de destino', !!C.destinoValido('', 'preview'));
  ok('Copia a pruebas: permitida hacia la base de pruebas fuera de producción', C.destinoValido('pruebas', 'preview') === null);
}
{ // Aviso de versión nueva: reconoce el programa publicado
  const A = await import('../src/components/AvisoVersionNueva');
  ok('Aviso de versión: lee el programa publicado del index', A.programaPublicado('<script type="module" crossorigin src="/assets/index-AbC12_x.js"></script>') === 'index-AbC12_x.js' && A.programaPublicado('<html></html>') === '');
}
{ // Base común: una sola puerta al SII desde las pantallas
  const fs = await import('fs'); const path = await import('path');
  const archivos: string[] = [];
  const recorrer = (d: string) => { for (const f of fs.readdirSync(d)) { const r = path.join(d, f); if (fs.statSync(r).isDirectory()) recorrer(r); else if (/\.(ts|tsx)$/.test(f)) archivos.push(r); } };
  recorrer('src');
  const permitidos = [path.join('src', 'servicios', 'sii.ts'), path.join('src', 'components', 'SuperAdminSystemMonitor.tsx')];
  const fuera = archivos.filter(a => !permitidos.includes(a) && /\/api\/sii\/|simpleapi\.cl|gest_ok_master_api_key/i.test(fs.readFileSync(a, 'utf8')));
  ok(`Conector SII único: ninguna pantalla llama al SII por otro camino${fuera.length ? ' (' + fuera.join(', ') + ')' : ''}`, fuera.length === 0);
}
{ // Base común: bóveda de credenciales (claves y certificado solo en el servidor)
  const P = await import('../api/sii/portal');
  const ficha = { rut: '76192083-9', claveSii: 'vieja1', dteConfig: { claveRepLegalSii: 'rep1', claveEmpresaSii: '••••••••', certificadoB64: 'data:application/x-pkcs12;base64,QUJD', siiApiKey: '' } };
  const e = P.secretosEnClaroEmpresa(ficha);
  ok('Bóveda: reconoce las claves antiguas sin cifrar (y no toma la máscara por clave)', e.claveRepresentante === 'rep1' && e.claveSii === 'vieja1' && e.certificadoB64 === 'QUJD' && e.siiApiKey === '');
  const f = P.porCifrar(e, { claveSiiEncrypted: 'x' });
  ok('Bóveda: no pisa una clave que ya está cifrada (más nueva) con una copia antigua', f.claveSii === '' && f.claveRepresentante === 'rep1' && f.certificadoB64 === 'QUJD');
  ok('Bóveda: detecta campos en claro aunque estén vacíos, y nada en fichas limpias', P.fichaTieneCamposEnClaro({ dteConfig: { siiApiKey: '' } }) && !P.fichaTieneCamposEnClaro({ dteConfig: { claveRepLegalSiiMasked: '••••••••', hasCertificadoDigital: true } }));
  const fs = await import('fs'); const path = await import('path');
  const archivos: string[] = [];
  const recorrer = (d: string) => { for (const x of fs.readdirSync(d)) { const r = path.join(d, x); if (fs.statSync(r).isDirectory()) recorrer(r); else if (/\.(ts|tsx)$/.test(x)) archivos.push(r); } };
  recorrer('src');
  const copia = /\b(?:dte|dteConfig\??)\.(?:claveRepLegalSii|claveEmpresaSii|claveCertificadoDigital|certificadoB64|siiApiKey)\s*\|\|\s*''/;
  const leen = archivos.filter(a => copia.test(fs.readFileSync(a, 'utf8')));
  ok(`Bóveda: ninguna pantalla carga claves o certificado en el navegador${leen.length ? ' (' + leen.join(', ') + ')' : ''}`, leen.length === 0);
  const reglas = fs.readFileSync('firestore.rules', 'utf8');
  ok('Bóveda: las reglas no dejan escribir claves en claro en la ficha de la empresa', /allow create, update: if \(isSuper\(\) \|\| \(inStudy\(studyId\) && canWriteData\(\)\)\) && sinClavesEnClaro\(\);/.test(reglas)
    && ['claveRepLegalSii', 'claveEmpresaSii', 'claveCertificadoDigital', 'certificadoB64', 'siiApiKey', 'claveTributaria'].every(k => reglas.includes(`'${k}'`)));
}
{ // Exportaciones: contabilidad en pesos con el tipo de cambio del documento (la contabilidad manda el documento)
  const F = await import('../src/utils/exportacionFx');
  const c = F.conversionExportacion({ tipoDoc: '110', folio: 23, monedaExportacion: 'USD', montoMonedaExtranjera: 2000, tipoCambioDocumento: 925.25, pesosDocumento: 1850500, montoExento: 1850500 });
  ok('Exportación: se contabiliza con los pesos y el T/C del documento (XML)', c.pesos === 1850500 && c.tipoCambio === 925.25 && c.origen === 'DOCUMENTO');
  const c2 = F.conversionExportacion({ tipoDoc: '110', folio: 24, monedaExportacion: 'USD', montoMonedaExtranjera: 100.5, tipoCambioDocumento: 925.25 });
  ok('Exportación: sin total en pesos, monto × T/C del documento (sin decimales)', c2.pesos === 92988 && c2.tipoCambio === 925.25);
  const c3 = F.conversionExportacion({ tipoDoc: '110', folio: 25, monedaExportacion: 'USD', montoMonedaExtranjera: 1000, montoExento: 925250 });
  ok('Exportación: sin pesos en el XML usa los pesos del RCV del SII', c3.pesos === 925250 && c3.tipoCambio === 925.25 && c3.origen === 'RCV');
  let e1 = ''; try { F.conversionExportacion({ tipoDoc: '110', folio: 1 }); } catch (e: any) { e1 = e.message; }
  ok('Exportación: sin XML no contabiliza (no inventa el monto)', /descarga su XML/.test(e1));
  let e2 = ''; try { F.conversionExportacion({ tipoDoc: '110', folio: 1, montoMonedaExtranjera: 10 }); } catch (e: any) { e2 = e.message; }
  ok('Exportación: sin pesos en el documento ni en el RCV no contabiliza (no inventa el tipo de cambio)', /no trae su equivalente en pesos/.test(e2));
  const xml = '<DTE><Documento><Encabezado><IdDoc><TipoDTE>110</TipoDTE><Folio>23</Folio></IdDoc><Totales><TpoMoneda>DOLAR USA</TpoMoneda><MntExe>2000</MntExe><MntTotal>2000</MntTotal></Totales><OtraMoneda><TpoMoneda>PESO CL</TpoMoneda><TpoCambio>925.25</TpoCambio><MntExeOtrMnda>1850500</MntExeOtrMnda><MntTotOtrMnda>1850500</MntTotOtrMnda></OtraMoneda></Encabezado></Documento></DTE>';
  const d = F.datosMonedaDesdeXml(xml);
  ok('Exportación: lee moneda, monto y T/C del documento desde el XML', !!d && d.monedaExportacion === 'USD' && d.montoMonedaExtranjera === 2000 && d.tipoCambioDocumento === 925.25 && d.pesosDocumento === 1850500);
}
{ // SII: cada sesión se cierra al terminar (el SII limita las sesiones simultáneas por RUT)
  const P = await import('../api/sii/portal');
  const llamadas: string[] = []; const fetchOriginal = globalThis.fetch;
  (globalThis as any).fetch = async (url: any, init: any) => { llamadas.push(`${url}|${init?.headers?.get?.('cookie') || ''}`); return new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }); };
  try {
    const reg: any[] = []; const s = new P.SesionSii(reg);
    s.frasco.aplicar('https://zeusr.sii.cl/cgi_AUT2000/CAutInicio.cgi', ['TOKEN=abc; Domain=.sii.cl; Path=/']);
    reg.push(s);
    await P.cerrarSesiones(reg);
    ok('SII: al terminar cierra la sesión con sus cookies (autTermino.cgi)', llamadas.length === 1 && llamadas[0].startsWith('https://zeusr.sii.cl/cgi_AUT2000/autTermino.cgi|') && llamadas[0].includes('TOKEN=abc') && reg.length === 0);
    await s.cerrar();
    ok('SII: no cierra dos veces la misma sesión', llamadas.length === 1);
    (globalThis as any).fetch = async () => new Response('<p>Usted ha superado el máximo de sesiones autenticadas en el sitio web del SII.</p><p>El código de este mensaje es 27</p>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    let err: any = null; try { await new P.SesionSii().ingresar('76192083-9', 'x'); } catch (e) { err = e; }
    ok('SII: reconoce el máximo de sesiones y lo explica', err?.tipo === 'SESIONES' && /demasiadas sesiones/.test(err?.message || ''));
  } finally { (globalThis as any).fetch = fetchOriginal; }
}
{ // Comercial: acuse de recibo y estado de ventas (solo lectura del RCV)
  const P = await import('../api/sii/portal');
  const pz = P.plazoCompra({ detFchDoc: '25/11/2026', detFecRecepcion: '26/11/2026 10:15:00' }, '2026-12-01');
  ok('Acuse: el plazo de 8 días corre desde la recepción en el SII', pz.vence === '2026-12-04' && pz.diasRestantes === 3 && !pz.aproximado);
  const pz2 = P.plazoCompra({ detFchDoc: '28/11/2026' }, '2026-12-01');
  ok('Acuse: sin fecha de recepción usa la emisión y lo marca como aproximado', pz2.vence === '2026-12-06' && pz2.aproximado);
  ok('Acuse: venta con reclamo, con acuse, vencida sin respuesta y en plazo',
    P.estadoVenta({ detFecReclamado: '22/11/2026' }, '2026-12-01').estado === 'RECLAMADA'
    && P.estadoVenta({ detFecAcuse: '20/11/2026' }, '2026-12-01').estado === 'ACEPTADA'
    && P.estadoVenta({ detFchDoc: '10/11/2026', detFecRecepcion: '10/11/2026' }, '2026-12-01').estado === 'ACEPTADA_POR_PLAZO'
    && P.estadoVenta({ detFchDoc: '29/11/2026', detFecRecepcion: '29/11/2026' }, '2026-12-01').diasRestantes === 6);
  const pedidos: string[] = [];
  const datos: Record<string, any[]> = {
    'getResumen|202611|PENDIENTE|COMPRA': [{ rsmnTipoDocInteger: 33, rsmnTotDoc: 2 }],
    'getDetalleCompra|202611|PENDIENTE|33': [
      { detNroDoc: 11, detRutDoc: 76000000, detDvDoc: '1', detRznSoc: 'Proveedor B', detFchDoc: '29/11/2026', detFecRecepcion: '30/11/2026', detMntTotal: 50000 },
      { detNroDoc: 10, detRutDoc: 76000000, detDvDoc: '1', detRznSoc: 'Proveedor A', detFchDoc: '25/11/2026', detFecRecepcion: '26/11/2026', detMntTotal: 119000 }],
    'getResumen|202611|REGISTRO|VENTA': [{ rsmnTipoDocInteger: 33, rsmnTotDoc: 3 }, { rsmnTipoDocInteger: 110, rsmnTotDoc: 1 }],
    'getDetalleVenta|202611|REGISTRO|33': [
      { detNroDoc: 1, detRutDoc: 77000000, detDvDoc: '2', detRznSoc: 'Cliente 1', detFchDoc: '05/11/2026', detFecAcuse: '06/11/2026', detMntTotal: 10000 },
      { detNroDoc: 2, detRutDoc: 77000000, detDvDoc: '2', detRznSoc: 'Cliente 1', detFchDoc: '06/11/2026', detFecReclamado: '08/11/2026', detMntTotal: 20000 },
      { detNroDoc: 3, detRutDoc: 77000000, detDvDoc: '2', detRznSoc: 'Cliente 2', detFchDoc: '10/11/2026', detFecRecepcion: '10/11/2026', detMntTotal: 30000 }],
  };
  const falsa: any = { token: 't', json: async (url: string, body: any) => {
    const op = url.split('/').pop(); const d = body.data;
    const k = op === 'getResumen' ? `${op}|${d.ptributario}|${d.estadoContab}|${d.operacion}` : `${op}|${d.ptributario}|${d.estadoContab}|${d.codTipoDoc}`;
    pedidos.push(k);
    const filas = datos[k];
    return filas ? { respEstado: { codRespuesta: 0 }, data: filas } : { respEstado: { codRespuesta: 3 }, data: [] };
  } };
  const a = await P.leerAcuse(falsa, '76192083-9', 2026, 11, '2026-12-01');
  ok('Acuse: pendientes del mes actual y anterior, la más urgente primero', a.compras.pendientes.length === 2 && a.compras.pendientes[0].folio === '10' && a.compras.pendientes[0].diasRestantes === 3 && a.resumen.pendientes === 2);
  ok('Acuse: estado de cada factura emitida (exportación y boletas no tienen acuse)', a.ventas.length === 3 && a.resumen.ventasAceptadas === 1 && a.resumen.ventasReclamadas === 1 && a.resumen.ventasAceptadasPorPlazo === 1 && !pedidos.some(x => x.endsWith('|110')));
  ok('Acuse: solo consulta (ninguna petición fuera de las consultas del RCV)', pedidos.every(x => /^(getResumen|getDetalleCompra|getDetalleVenta)\|/.test(x)));
  const V = await import('../src/components/AcuseReciboView');
  ok('Acuse: textos del plazo', V.textoPlazo(0) === 'Vence hoy' && V.textoPlazo(1) === 'Queda 1 día' && V.textoPlazo(3) === 'Quedan 3 días' && V.textoPlazo(-1) === 'Plazo vencido');
}
{ // Finanzas: solicitud de asiento (único camino para grabar comprobantes)
  const C = await import('../src/utils/capaContable');
  const plan = [{ id: 'a1', code: '1101', name: 'Caja' }, { id: 'a2', code: '4101', name: 'Ventas' }, { id: 'g1', code: '11', name: 'Activo circulante', isImputable: false }];
  const abierto = () => null;
  const cerradoNov = (p: string) => (p === '2026-11' ? 'El período 2026-11 está cerrado.' : null);
  const linea = (accountId: string, accountCode: string, debit: number, credit: number) => ({ accountId, accountCode, accountName: '', debit, credit });
  const bueno = { date: '2026-12-01', gloss: 'Venta', lines: [linea('a1', '1101', 1000, 0), linea('a2', '4101', 0, 1000)] };
  ok('Finanzas: un comprobante correcto pasa', C.validarComprobante(bueno, plan, abierto).length === 0);
  ok('Finanzas: rechaza si no cuadra', C.validarComprobante({ ...bueno, lines: [linea('a1', '1101', 1000, 0), linea('a2', '4101', 0, 999)] }, plan, abierto).some(e => /no cuadra: Debe \$1\.000 y Haber \$999/.test(e)));
  ok('Finanzas: un "Descuadrado" del RCV se admite sin cuadrar, pero con todo lo demás', C.validarComprobante({ ...bueno, status: 'Descuadrado', lines: [linea('a1', '1101', 1000, 0), linea('a2', '4101', 0, 999)] }, plan, abierto).length === 0);
  ok('Finanzas: rechaza decimales (pesos enteros)', C.validarComprobante({ ...bueno, lines: [linea('a1', '1101', 1000.5, 0), linea('a2', '4101', 0, 1000.5)] }, plan, abierto).some(e => /sin decimales/.test(e)));
  ok('Finanzas: rechaza cuentas que no existen (no inventa cuentas)', C.validarComprobante({ ...bueno, lines: [linea('zz', '9999', 1000, 0), linea('a2', '4101', 0, 1000)] }, plan, abierto).some(e => /no existe en el plan de cuentas/.test(e)));
  ok('Finanzas: rechaza cuentas de agrupación', C.validarComprobante({ ...bueno, lines: [linea('g1', '11', 1000, 0), linea('a2', '4101', 0, 1000)] }, plan, abierto).some(e => /de agrupación/.test(e)));
  ok('Finanzas: rechaza período cerrado (por fecha o por período)', C.validarComprobante({ ...bueno, date: '2026-11-30' }, plan, cerradoNov).length === 1 && C.validarComprobante({ ...bueno, period: '2026-11' }, plan, cerradoNov).length === 1);
  ok('Finanzas: una línea no va al Debe y al Haber, ni con negativos', C.validarComprobante({ ...bueno, lines: [linea('a1', '1101', 1000, 5), linea('a2', '4101', -5, 1000)] }, plan, abierto).filter(e => /ambos|negativos/.test(e)).length === 2);
  ok('Finanzas: exige glosa, fecha y dos líneas', C.validarComprobante({ date: '01-12-2026', gloss: ' ', lines: [linea('a1', '1101', 1000, 0)] }, plan, abierto).length >= 3);
  // Cada área pide el asiento a Finanzas: no se agregan escrituras directas al libro (las que quedan están por migrar)
  const fs = await import('fs'); const path = await import('path');
  const archivos: string[] = [];
  const recorrer = (d: string) => { for (const x of fs.readdirSync(d)) { const r = path.join(d, x); if (fs.statSync(r).isDirectory()) recorrer(r); else if (/\.(ts|tsx)$/.test(x)) archivos.push(r); } };
  recorrer('src');
  const escritura = /(?:addDoc|setDoc|updateDoc|deleteDoc)\(\s*(?:collection|doc)\([^;]*?'vouchers'|\.(?:set|update|delete)\(\s*doc\([^;]*?'vouchers'|doc\(collection\([^;]*?'vouchers'\)\)|=\s*(?:doc|collection)\(\s*\w+,\s*'vouchers'/g;
  // Única excepción: el generador de la empresa de demostración (datos ficticios, no es contabilidad de un cliente)
  const porMigrar: Record<string, number> = { 'demoFerreteriaGenerator.ts': 2 };
  const exceso = archivos.filter(a => !a.includes(path.join('servicios', 'finanzas')))
    .map(a => ({ a, n: (fs.readFileSync(a, 'utf8').match(escritura) || []).length }))
    .filter(x => x.n > (porMigrar[path.basename(x.a)] || 0)).map(x => `${x.a} (${x.n})`);
  ok(`Finanzas: ningún módulo graba comprobantes por su cuenta (todo pasa por la solicitud de asiento)${exceso.length ? ' — ' + exceso.join(', ') : ''}`, exceso.length === 0);
}
{ // Finanzas: marca visible en los comprobantes revisados
  const M = await import('../src/components/ui/MarcaFinanzas');
  ok('Marca Finanzas: fecha y hora de Chile y qué se revisó', M.fechaHoraChile('2026-12-01T22:05:00.000Z') === '01-12-2026 19:05' && /período abierto, cuentas del plan de la empresa, pesos enteros y cuadre/.test(M.textoMarcaFinanzas('2026-12-01T22:05:00.000Z')));
}
{ // V2: el inicio se ordena por las áreas de negocio acordadas (mapa de microservicios)
  const H = await import('../src/components/HomeModulesView');
  const C = await import('../src/components/cockpit/cockpitTypes');
  const ids = H.AREAS.flatMap(a => a.modulos);
  const sinArea = C.COCKPIT_MODULE_CATALOG.map((m: any) => m.id).filter((id: string) => !ids.includes(id));
  const repetidos = ids.filter((id, i) => ids.indexOf(id) !== i);
  ok(`Áreas V2: las 10 áreas acordadas y cada módulo en una sola${sinArea.length ? ' — sin área: ' + sinArea.join(', ') : ''}${repetidos.length ? ' — repetidos: ' + repetidos.join(', ') : ''}`,
    H.AREAS.map(a => a.titulo).join('|') === 'Base común|Finanzas|Comercial|Personas|Propiedad, planta y equipos|Tributario|Tesorería|Operaciones|Proyectos|Gestión y reportes' && sinArea.length === 0 && repetidos.length === 0);
}
{ // Base común: maestro de RUT (una sola ficha por RUT para todas las áreas)
  const M = await import('../src/servicios/maestroRut');
  ok('Maestro RUT: dígito verificador (módulo 11)', M.dvCorrecto('12.345.678-5') && M.dvCorrecto('11111111-1') && M.dvCorrecto('77.710.929-4') && !M.dvCorrecto('12.345.678-9') && M.dvCorrecto('10.000.013-K') === M.dvCorrecto('10000013k'));
  ok('Maestro RUT: cliente + proveedor = Ambos; no se reemplaza Personal ni Ambos', M.rolCombinado('Deudor', 'Acreedor') === 'Ambos' && M.rolCombinado('Ambos', 'Deudor') === 'Ambos' && M.rolCombinado('Personal', 'Deudor') === 'Personal' && M.rolCombinado(undefined, 'Acreedor') === 'Acreedor');
  const aux: any[] = [
    { id: 'a1', rut: '12.345.678-5', name: 'Uno', role: 'Deudor' },
    { id: 'a2', rut: '123456785', name: 'Uno bis', role: 'Acreedor' },
    { id: 'a3', rut: '12.345.678-9', name: 'Mal escrito', role: 'Acreedor' },
  ];
  const emp: any[] = [{ id: 'e1', rut: '11.111.111-1', name: 'Trabajador' }, { id: 'e2', rut: '12.345.678-5', name: 'Uno' }];
  const rcv: any[] = [
    { tipoRegistro: 'Compra', rutEmisor: '76.000.000-1', razonSocialEmisor: 'Proveedor' },
    { tipoRegistro: 'Venta', rutEmisor: '77.710.929-4', rutReceptor: '76.000.000-1', razonSocialReceptor: 'Proveedor' },
    { tipoRegistro: 'Venta', rutReceptor: '66.666.666-6', razonSocialReceptor: 'Boleta' },
    { tipoRegistro: 'Compra', rutEmisor: '12.345.678-5', razonSocialEmisor: 'Uno' },
  ];
  const r = M.revisarMaestro(aux, emp, rcv, '77.710.929-4');
  ok('Maestro RUT: detecta RUT repetidos escritos distinto', r.duplicados.length === 1 && r.duplicados[0].fichas.length === 2);
  ok('Maestro RUT: detecta dígito verificador incorrecto', r.dvInvalidos.length === 1 && r.dvInvalidos[0].id === 'a3');
  ok('Maestro RUT: trabajadores sin ficha', r.trabajadoresFuera.length === 1 && r.trabajadoresFuera[0].employeeId === 'e1');
  ok('Maestro RUT: contrapartes del RCV sin ficha (sin la empresa ni RUT genéricos; compra y venta = ambos)', r.contrapartesFuera.length === 1 && r.contrapartesFuera[0].role === 'Ambos' && r.contrapartesFuera[0].documentos === 2);
  const fs = await import('fs'); const path = await import('path');
  const archivos: string[] = [];
  const recorrer = (d: string) => { for (const x of fs.readdirSync(d)) { const p = path.join(d, x); if (fs.statSync(p).isDirectory()) recorrer(p); else if (/\.(ts|tsx)$/.test(x)) archivos.push(p); } };
  recorrer('src');
  const crean = archivos.filter(a => !a.includes(path.join('servicios', 'maestroRut')) && /addDoc\(\s*collection\([^;]*?'auxiliaries'/.test(fs.readFileSync(a, 'utf8')));
  ok(`Maestro RUT: ninguna pantalla crea fichas por su cuenta${crean.length ? ' — ' + crean.join(', ') : ''}`, crean.length === 0);
}
{ // Personas: cuenta corriente del personal por documento
  const P = await import('../src/utils/cuentaPersonal');
  const c = P.armarCuotas(100000, 3, '2026-01-31');
  ok('Cuenta personal: cuotas en pesos enteros, la última absorbe la diferencia y vencen fin de mes', c.map(x => x.monto).join(',') === '33333,33333,33334' && c.map(x => x.vencimiento).join(',') === '2026-01-31,2026-02-28,2026-03-31');
  const L = (accountId: string, debit: number, credit: number, extra: any = {}) => ({ accountId, accountCode: '', accountName: '', debit, credit, ...extra });
  const vs: any[] = [
    { id: 'v1', voucherNumber: 10, date: '2026-10-05', status: 'Valido', lines: [
      L('cp', 50000, 0, { auxiliaryRut: '11.111.111-1', auxiliaryName: 'Ana', documentType: 'PRE', documentRef: 'PRE-1', dueDate: '2026-10-31' }),
      L('cp', 50000, 0, { auxiliaryRut: '11.111.111-1', auxiliaryName: 'Ana', documentType: 'PRE', documentRef: 'PRE-1', dueDate: '2026-11-30' }),
      L('banco', 0, 100000)] },
    { id: 'v2', voucherNumber: 11, date: '2026-11-03', status: 'Valido', lines: [
      L('cp', 20000, 0, { auxiliaryRut: '111111111', auxiliaryName: 'Ana', documentType: 'ANT', documentRef: 'ANT-2', dueDate: '2026-11-30' }), L('banco', 0, 20000)] },
    { id: 'v3', voucherNumber: 12, date: '2026-10-31', status: 'Valido', lines: [
      L('cp', 0, 50000, { auxiliaryRut: '11.111.111-1', documentType: 'PRE', documentRef: 'PRE-1' }), L('sueldos', 50000, 0)] },
    { id: 'v4', voucherNumber: 13, date: '2026-09-30', status: 'Valido', lines: [L('cp', 5000, 0, { auxiliaryRut: '11.111.111-1' }), L('banco', 0, 5000)] },
    { id: 'v5', voucherNumber: 14, date: '2026-11-30', status: 'Anulado', lines: [L('cp', 0, 99999, { auxiliaryRut: '11.111.111-1', documentType: 'PRE', documentRef: 'PRE-1' }), L('x', 99999, 0)] },
  ];
  const cc = P.cuentaCorrientePersonal(vs, 'cp', '2026-12-01');
  const ana = cc[0];
  const pre = ana.documentos.find(d => d.ref === 'PRE-1')!;
  ok('Cuenta personal: saldo por documento (los anulados no cuentan; el mismo RUT escrito distinto es el mismo trabajador)', cc.length === 1 && pre.saldo === 50000 && ana.documentos.find(d => d.ref === 'ANT-2')!.saldo === 20000 && ana.sinDocumento === 5000 && ana.saldo === 75000);
  ok('Cuenta personal: el próximo vencimiento es la primera cuota con saldo, y se calcula lo vencido', pre.vencimiento === '2026-11-30' && pre.diasVencido === 1 && ana.vencido === 70000);
  const imp = P.imputarDescuento(ana.documentos, 60000);
  ok('Cuenta personal: el descuento abona primero al documento que vence antes; lo que sobra queda sin documento', imp.imputaciones.length === 2 && imp.imputaciones[0].monto + imp.imputaciones[1].monto === 60000 && imp.sobrante === 0);
  const imp2 = P.imputarDescuento(ana.documentos, 80000);
  ok('Cuenta personal: descuento mayor que los saldos', imp2.sobrante === 10000);
  const sinV3 = P.cuentaCorrientePersonal(vs, 'cp', '2026-12-01', ['v3']);
  ok('Cuenta personal: se excluye la centralización que se va a reemplazar', sinV3[0].documentos.find(d => d.ref === 'PRE-1')!.saldo === 100000);
  const V = await import('../src/utils/voucherValidation');
  const l = V.sanitizeVoucherLine({ accountId: 'cp', accountCode: '1105001', accountName: 'Anticipos', debit: 1, credit: 0, auxiliaryRut: '1-9', documentType: 'PRE', documentRef: 'PRE-1', dueDate: '2026-12-31' } as any, { id: 'cp', code: '1105001', name: 'Anticipos' } as any);
  ok('Cuenta personal: el análisis del documento (RUT, número, vencimiento) no se pierde al grabar', l.auxiliaryRut === '1-9' && l.documentRef === 'PRE-1' && (l as any).dueDate === '2026-12-31');
}
{ // Base común: estado de cuenta por RUT (cliente y proveedor juntos, sin compensar)
  const I = await import('../src/utils/informeRut');
  const acc: any[] = [{ id: 'cli', code: '1103001', name: 'Clientes', type: 'Activo' }, { id: 'pro', code: '2101001', name: 'Proveedores', type: 'Pasivo' }, { id: 'vta', code: '4101', name: 'Ventas', type: 'Ingreso' }];
  const L = (accountId: string, debit: number, credit: number, extra: any = {}) => ({ accountId, accountCode: '', accountName: '', debit, credit, ...extra });
  const vs: any[] = [
    { id: '1', voucherNumber: 1, date: '2026-11-02', status: 'Valido', lines: [L('cli', 119000, 0, { auxiliaryRut: '76.000.000-1', auxiliaryName: 'Mixta SpA', documentType: '33', documentRef: '501', dueDate: '2026-12-02' }), L('vta', 0, 119000)] },
    { id: '2', voucherNumber: 2, date: '2026-11-05', status: 'Valido', lines: [L('vta', 50000, 0), L('pro', 0, 50000, { auxiliaryRut: '760000001', documentType: '33', documentRef: '88' })] },
    { id: '3', voucherNumber: 3, date: '2026-11-20', status: 'Anulado', lines: [L('cli', 0, 119000, { auxiliaryRut: '76.000.000-1', documentType: '33', documentRef: '501' }), L('vta', 119000, 0)] },
    { id: '4', voucherNumber: 4, date: '2026-12-10', status: 'Valido', lines: [L('cli', 0, 19000, { auxiliaryRut: '76.000.000-1', documentType: '33', documentRef: '501' }), L('vta', 19000, 0)] },
  ];
  const r = I.informePorRut(vs, acc, '76.000.000-1', '2026-11-30');
  ok('Estado por RUT: las dos cuentas juntas, por cobrar y por pagar separados (sin compensar)', r.cuentas.length === 2 && r.porCobrar === 119000 && r.porPagar === 50000 && r.netoInformativo === 69000 && r.nombre === 'Mixta SpA');
  ok('Estado por RUT: documentos pendientes con su vencimiento; respeta la fecha de corte y omite anulados', r.cuentas[0].documentos[0].ref === '501' && r.cuentas[0].documentos[0].vencimiento === '2026-12-02' && I.informePorRut(vs, acc, '76000000-1').porCobrar === 100000);
  ok('Estado por RUT: lista de RUT que son cliente y proveedor a la vez', I.rutsConDosLados(vs, acc).length === 1);
}
{ // Base común: partes relacionadas (NIC 24) y cuadratura entre sociedades del estudio
  const R = await import('../src/utils/relacionadas');
  const rcv: any[] = [
    { tipoRegistro: 'Venta', tipoDoc: '33', rutEmisor: '77.710.929-4', rutReceptor: '76.000.000-1', fechaEmision: '2026-03-10', montoTotal: 119000 },
    { tipoRegistro: 'Venta', tipoDoc: '61', rutEmisor: '77.710.929-4', rutReceptor: '760000001', fechaEmision: '2026-03-20', montoTotal: 19000 },
    { tipoRegistro: 'Compra', tipoDoc: '33', rutEmisor: '76.000.000-1', fechaEmision: '2026-04-01', montoTotal: 50000 },
    { tipoRegistro: 'Compra', tipoDoc: '33', rutEmisor: '76.000.000-1', fechaEmision: '2025-12-31', montoTotal: 99999 },
  ];
  const t = R.transaccionesConRelacionada(rcv, '76.000.000-1', '2026-01-01', '2026-12-31');
  ok('Relacionadas: ventas y compras del período con la relacionada (notas de crédito aparte)', t.ventas === 119000 && t.notasVentas === 19000 && t.compras === 50000 && t.documentos === 3);
  const c = R.cuadrarConRelacionada({ porCobrar: 100000, porPagar: 50000 } as any, { porCobrar: 50000, porPagar: 90000 } as any);
  ok('Relacionadas: cuadratura (lo por cobrar en una = lo por pagar en la otra)', !c.cuadra && c.difCobrar === 10000 && c.difPagar === 0 && R.cuadrarConRelacionada({ porCobrar: 5, porPagar: 0 } as any, { porCobrar: 0, porPagar: 5 } as any).cuadra);
}
{ // Base común: alertas de la empresa
  const A = await import('../src/utils/alertas');
  ok('Alertas: período anterior (también en enero)', A.periodoAnterior('2026-12-01') === '2026-11' && A.periodoAnterior('2027-01-15') === '2026-12');
  const vs: any[] = [
    { id: 'd', voucherNumber: 7, date: '2026-11-10', period: '2026-11', status: 'Descuadrado', lines: [] },
    { id: 'r', voucherNumber: 8, date: '2026-11-30', period: '2026-11', status: 'Valido', origin: 'REMUNERACIONES', lines: [] },
  ];
  const rcv: any[] = [{ period: '2026-11', tipoRegistro: 'Compra', estadoContabilizado: false, rutEmisor: '76.000.000-1' }, { period: '2026-11', tipoRegistro: 'Venta', estadoContabilizado: true }];
  const al = A.calcularAlertas({ hoy: '2026-12-16', vouchers: vs, rcv, slips: [{ period: '2026-11' }] as any, auxiliares: [], empleados: [], companyRut: '77.710.929-4' });
  const ids = al.map(a => a.id);
  ok('Alertas: RCV sin contabilizar, F29 por vencer (urgente desde el 15), descuadrados; remuneraciones ya centralizadas no alertan', ids.includes('rcv') && ids.includes('f29') && al.find(a => a.id === 'f29')!.gravedad === 'ALTA' && ids.includes('descuadrados') && !ids.includes('remu') && !ids.includes('previred'));
  ok('Alertas: las urgentes primero', al[0].gravedad === 'ALTA' && al.every((a, i) => i === 0 || ({ ALTA: 0, MEDIA: 1, INFO: 2 } as any)[al[i - 1].gravedad] <= ({ ALTA: 0, MEDIA: 1, INFO: 2 } as any)[a.gravedad]));
  const al2 = A.calcularAlertas({ hoy: '2026-12-05', vouchers: [], rcv: [], slips: [{ period: '2026-11' }] as any, auxiliares: [], empleados: [], companyRut: '' });
  ok('Alertas: remuneraciones sin centralizar y Previred antes del 13', al2.some(a => a.id === 'remu') && al2.some(a => a.id === 'previred'));
}
{ // Propiedad, planta y equipos: mirada financiera (NIC 16) separada de la tributaria (Art. 31 / 41 LIR)
  const D = await import('../src/utils/depreciacion');
  const op = { anio: 2026, ipcPorcentaje: 4, aplicaCM: true };
  ok('PPE: meses por texto, sin corrimiento de zona horaria (compra 1 de enero = 12 meses)', D.mesesDeUso('2026-01-01', 2026).enAnio === 12 && D.mesesDeUso('2024-07-15', 2026).previos === 18 && D.mesesDeUso('2027-02-01', 2026).enAnio === 0);
  const a = D.calcularDepreciacion({ acquisitionDate: '2024-07-15', acquisitionValue: 12000000, usefulLifeIFRSMonths: 84, usefulLifeTributariaMonths: 84, tipoDepreciacionTributaria: 'LINEAL' }, op);
  ok('PPE libros: lineal con corrección monetaria; con la misma vida útil es igual a la tributaria', a.financiero.acumuladaInicial === 2571429 && a.financiero.ejercicio === 1782857 && a.financiero.cmBruto === 480000 && a.financiero.valorLibros === a.tributario.valorNetoFinal);
  ok('PPE tributaria: valor neto reajustado / vida útil restante', a.tributario.valorNetoInicial === 9428571 && a.tributario.reajuste === 377143 && a.tributario.ejercicio === 1782857 && a.tributario.valorNetoFinal === 8022857);
  const ac = D.calcularDepreciacion({ acquisitionDate: '2026-01-10', acquisitionValue: 12000000, usefulLifeIFRSMonths: 72, usefulLifeTributariaMonths: 72, tipoDepreciacionTributaria: 'ACELERADA_UN_TERCIO' }, { ...op, aplicaCM: false });
  ok('PPE: sin diferencia de método no hay ajuste; con acelerada, el ajuste a la RLI es libros menos tributaria', a.diferenciaTemporaria === 0 && a.ajusteRLI === 0 && ac.financiero.ejercicio === 2000000 && ac.tributario.ejercicio === 6000000 && ac.ajusteRLI === -4000000 && ac.diferenciaTemporaria === 4000000);
  const b = D.calcularDepreciacion({ acquisitionDate: '2026-10-01', acquisitionValue: 3600000, usefulLifeIFRSMonths: 36, usefulLifeTributariaMonths: 36 }, op);
  ok('PPE: compra del año (3 meses) con reajuste proporcional', b.financiero.ejercicio === 302000 && b.tributario.reajuste === 24000 && b.tributario.ejercicio === 302000);
  const c = D.calcularDepreciacion({ acquisitionDate: '2020-01-01', acquisitionValue: 1200000, usefulLifeIFRSMonths: 36, usefulLifeTributariaMonths: 36 }, op);
  ok('PPE: se detiene al término de la vida útil (queda en $1)', c.financiero.ejercicio === 0 && c.financiero.valorLibros === 1 && c.tributario.ejercicio === 0 && c.tributario.valorNetoFinal === 1);
  const t = D.calcularDepreciacion({ category: 'TERRENOS', acquisitionDate: '2022-05-01', acquisitionValue: 50000000 }, op);
  ok('PPE: terrenos no se deprecian, pero sí se corrigen', t.financiero.ejercicio === 0 && t.tributario.ejercicio === 0 && t.financiero.valorLibros === 52000000);
  const e = D.calcularDepreciacion({ acquisitionDate: '2026-03-05', acquisitionValue: 5000000, usefulLifeIFRSMonths: 60, tipoDepreciacionTributaria: 'INSTANTANEA_PROPYME' }, { ...op, aplicaCM: false });
  ok('PPE: instantánea Pro Pyme deja $1 y sin corrección monetaria; la financiera sigue su vida útil', e.tributario.ejercicio === 4999999 && e.tributario.reajuste === 0 && e.tributario.valorNetoFinal === 1 && e.financiero.ejercicio === 833333);
  ok('PPE: acelerada = un tercio en años enteros', D.vidaTributariaMeses({ acquisitionDate: '', acquisitionValue: 0, usefulLifeTributariaMonths: 84, tipoDepreciacionTributaria: 'ACELERADA_UN_TERCIO' }) === 24);
  ok('PPE: Pro Pyme no aplica corrección monetaria; 14 A sí', !D.regimenAplicaCM('14_D3_PROPYME_GENERAL') && !D.regimenAplicaCM('14 D8 Pro Pyme Transparente') && D.regimenAplicaCM('14_A_SEMI_INTEGRADO') && D.regimenAplicaCM(undefined));
  const vista = readFileSync('src/components/ActivoFijoView.tsx', 'utf8');
  ok('PPE: la pantalla procesa por mes la financiera y no procesa si hay bloqueos', !/criterioLibros/.test(vista) && /depreciacionLibros: c\.financiero\.ejercicio/.test(vista) && /onProcesarMes\(proceso\.comprobantes, /.test(vista) && /proceso\.bloqueos\.length\) return/.test(vista) && !/new Date\(asset\.acquisitionDate\)/.test(vista));
}
{ // Operaciones: costo de ventas automático (PMP) y aviso de compra
  const K = await import('../src/utils/costoVentas');
  ok('Costo de ventas: PMP ponderado con cada compra (y con stock en cero manda la compra)', K.nuevoPmp(10, 1000, 10, 1200) === 1100 && K.nuevoPmp(0, 900, 5, 1300) === 1300 && K.nuevoPmp(3, 1000, 0, 5000) === 1000);
  const acc: any[] = [{ id: 'cv', code: '510101', name: 'Costo de ventas' }, { id: 'ex', code: '110601', name: 'Mercaderías' }, { id: 'cv2', code: '510102', name: 'Costo repuestos' }];
  const prods: any[] = [{ id: 'p1', name: 'Tornillo' }, { id: 'p2', name: 'Filtro', costOfGoodsAccountId: 'cv2' }];
  const ls: any[] = [
    { productId: 'p1', type: 'PRODUCT', quantity: 3, unitCostNeto: 333.33 },
    { productId: 'p1', type: 'PRODUCT', quantity: 1, unitCostNeto: 100 },
    { productId: 'p2', type: 'PRODUCT', quantity: 2, unitCostNeto: 5000 },
    { productId: 's1', type: 'SERVICE', quantity: 1, unitCostNeto: 99999 },
  ];
  const cl = K.lineasCostoVentas(ls, prods, { costoVentasAccountId: 'cv', inventarioAccountId: 'ex' }, acc, 'Factura #10');
  const deb = cl.reduce((t, l) => t + l.debit, 0), cre = cl.reduce((t, l) => t + l.credit, 0);
  ok('Costo de ventas: agrupa por cuentas (producto o parámetros), pesos enteros y cuadrado; servicios no tienen costo', cl.length === 4 && deb === 11100 && cre === deb && cl[0].debit === 1100 && cl[2].accountId === 'cv2' && cl.every(l => Number.isInteger(l.debit) && Number.isInteger(l.credit)));
  let sinCuenta = false; try { K.lineasCostoVentas(ls, prods, { inventarioAccountId: 'ex' }, acc, 'x'); } catch (e: any) { sinCuenta = /no inventa cuentas/.test(e.message) && /Tornillo/.test(e.message); }
  ok('Costo de ventas: sin cuenta de costo no contabiliza (no se inventa, dice qué producto)', sinCuenta && K.costoTotal(ls) === 11100);
  const bajos = K.productosBajoMinimo([
    { id: 'a', name: 'A', type: 'PRODUCT', currentStock: 2, minStock: 5 },
    { id: 'b', name: 'B', type: 'PRODUCT', currentStock: 5, minStock: 5 },
    { id: 'c', name: 'C', type: 'PRODUCT', currentStock: 9, minStock: 5 },
    { id: 'd', name: 'D', type: 'PRODUCT', currentStock: 0, minStock: 0 },
    { id: 'e', name: 'E', type: 'SERVICE', currentStock: 0, minStock: 3 },
  ] as any);
  ok('Aviso de compra: productos en o bajo el mínimo, el más urgente primero', bajos.length === 2 && bajos[0].id === 'a' && bajos[1].id === 'b');
}
{ // Proyectos: rentabilidad por proyecto / centro de costo con datos reales
  const R = await import('../src/utils/rentabilidad');
  const acc: any[] = [{ id: 'vta', code: '410101', type: 'Ingreso' }, { id: 'cst', code: '510101', type: 'Gasto' }, { id: 'cli', code: '110301', type: 'Activo' }];
  const L = (accountId: string, debit: number, credit: number, extra: any = {}) => ({ accountId, accountCode: '', accountName: '', debit, credit, ...extra });
  const vs: any[] = [
    { id: '1', date: '2026-03-01', status: 'Valido', lines: [L('cli', 1000000, 0), L('vta', 0, 1000000, { project: 'p1' })] },
    { id: '2', date: '2026-03-05', status: 'Valido', lines: [L('cst', 600000, 0, { project: 'OBRA-N' }), L('cli', 0, 600000)] },
    { id: '3', date: '2026-04-01', status: 'Valido', lines: [L('cst', 50000, 0), L('cli', 0, 50000)] },
    { id: '4', date: '2026-04-02', status: 'Anulado', lines: [L('vta', 0, 999999, { project: 'p1' }), L('cli', 999999, 0)] },
    { id: '5', date: '2026-12-31', status: 'Valido', origin: 'CIERRE_ANIO', lines: [L('vta', 1000000, 0, { project: 'p1' }), L('cst', 0, 650000)] },
    { id: '6', date: '2026-05-01', status: 'Valido', lines: [L('cst', 30000, 0, { project: 'X-99' }), L('cli', 0, 30000)] },
    { id: '7', date: '2025-12-31', status: 'Valido', lines: [L('vta', 0, 77777, { project: 'p1' }), L('cli', 77777, 0)] },
  ];
  const r = R.rentabilidad({ vouchers: vs, accounts: acc, dimension: 'PROYECTO', maestro: [{ id: 'p1', code: 'OBRA-N', name: 'Obra Norte' }], desde: '2026-01-01', hasta: '2026-12-31' });
  const p1 = r.filas.find(f => f.clave === 'p1')!;
  ok('Rentabilidad: une id y código del mismo proyecto; margen y % correctos', p1.ingresos === 1000000 && p1.costos === 600000 && p1.margen === 400000 && p1.margenPct === 40 && p1.nombre === 'Obra Norte');
  ok('Rentabilidad: sin anulados, sin cierre, respeta fechas; lo no imputado va aparte', r.sinAsignar.costos === 50000 && r.sinAsignar.lineas === 1 && r.total.ingresos === 1000000 && r.total.costos === 680000);
  const x = r.filas.find(f => f.codigo === 'X-99')!;
  ok('Rentabilidad: proyecto que no está en el maestro se muestra marcado, sin margen %', !!x && !x.enMaestro && x.margen === -30000 && x.margenPct === null);
}
{ // Análisis de cuentas: composición del saldo a una fecha
  const A = await import('../src/utils/analisisCuenta');
  const L = (accountId: string, debit: number, credit: number, extra: any = {}) => ({ accountId, accountCode: accountId, accountName: accountId, debit, credit, ...extra });
  const vs: any[] = [
    { id: 'f1', voucherNumber: 1, date: '2025-03-10', status: 'Valido', type: 'Traspaso', lines: [L('cli', 1000, 0, { documentRef: 'F1' }), L('vta', 0, 1000)] },
    { id: 'f2', voucherNumber: 2, date: '2025-11-05', status: 'Valido', type: 'Traspaso', lines: [L('cli', 500, 0, { documentRef: 'F2' }), L('vta', 0, 500)] },
    { id: 'p1', voucherNumber: 3, date: '2025-04-01', status: 'Valido', type: 'Ingreso', lines: [L('bco', 1000, 0), L('cli', 0, 1000)] },
    { id: 'ap', voucherNumber: 1, date: '2026-01-01', status: 'Valido', type: 'Traspaso', origin: 'APERTURA_ANIO', lines: [L('cli', 500, 0, { documentRef: 'F2' }), L('cap', 0, 500)] },
    { id: 'p2', voucherNumber: 4, date: '2026-02-10', status: 'Valido', type: 'Ingreso', lines: [L('bco', 300, 0), L('cli', 0, 300)] },
    { id: 'x', voucherNumber: 5, date: '2026-02-11', status: 'Anulado', type: 'Ingreso', lines: [L('bco', 999, 0), L('cli', 0, 999)] },
  ];
  const mk = (id: string, lines: [string, number, number, number, string][]) => ({ id, accountId: 'cli', status: 'CALZADO', matchedLines: lines.map(([voucherId, lineIndex, debit, credit, voucherDate]) => ({ voucherId, lineIndex, debit, credit, voucherDate })) }) as any;
  const pareoViejo = mk('m1', [['f1', 0, 1000, 0, '2025-03-10'], ['p1', 1, 0, 1000, '2025-04-01']]);
  const pareoParcial = mk('m2', [['ap', 0, 300, 0, '2026-01-01'], ['p2', 1, 0, 300, '2026-02-10']]);
  const c25 = A.componerCuenta({ vouchers: vs, matches: [pareoViejo], accountId: 'cli', corte: '2025-12-31' });
  ok('Análisis de cuentas: al 31-12 compone el saldo con la factura abierta (sin apertura futura)', c25.inicio === '' && c25.saldo === 500 && c25.abierto === 500 && c25.diferencia === 0);
  const c25b = A.componerCuenta({ vouchers: vs, matches: [pareoViejo], accountId: 'cli', corte: '2025-03-31' });
  ok('Análisis de cuentas: un pareo posterior al corte no compensa a esa fecha', c25b.saldo === 1000 && c25b.abierto === 1000);
  const c26 = A.componerCuenta({ vouchers: vs, matches: [pareoViejo, pareoParcial], accountId: 'cli' });
  ok('Análisis de cuentas: después de la apertura no se duplica el saldo; parcial deja la diferencia abierta', c26.inicio === '2026-01-01' && c26.saldo === 200 && c26.abierto === 200 && c26.diferencia === 0 && c26.lineas.filter(l => !l.matchId).length === 1);
  const cruzado = mk('m3', [['f2', 0, 500, 0, '2025-11-05'], ['p2', 1, 0, 300, '2026-02-10']]);
  const c26b = A.componerCuenta({ vouchers: vs, matches: [cruzado], accountId: 'cli' });
  ok('Análisis de cuentas: pareo con movimientos anteriores a la apertura se informa y no se aplica', c26b.pareosAntesDeApertura.length === 1 && c26b.abierto === 200 && c26b.lineas.every(l => !l.matchId));
  ok('Análisis de cuentas: comprobantes vigentes desde la apertura y sin anulados', A.comprobantesVigentes(vs).map(v => v.id).join(',') === 'ap,p2' && A.comprobantesVigentes(vs, '2025-12-31').length === 3);
  const vista = readFileSync('src/components/AnalisisCuentasView.tsx', 'utf8');
  ok('Análisis de cuentas: la pantalla usa la composición y la compensación global solo lo vigente', /componerCuenta\(/.test(vista) && /proponerCompensaciones\(comprobantesVigentes\(vouchers\)/.test(vista) && !/periodFilter/.test(vista));
}
{ // Estado por RUT y cuenta del personal: la apertura no duplica saldos
  const I = await import('../src/utils/informeRut');
  const acc: any[] = [{ id: 'cli', code: '110301', name: 'Clientes', type: 'Activo' }, { id: 'vta', code: '410101', name: 'Ventas', type: 'Ingreso' }, { id: 'cap', code: '310101', name: 'Capital', type: 'Patrimonio' }];
  const vs: any[] = [
    { id: 'f', date: '2025-06-01', status: 'Valido', lines: [{ accountId: 'cli', debit: 800, credit: 0, auxiliaryRut: '11.111.111-1', documentRef: '15' }, { accountId: 'vta', debit: 0, credit: 800 }] },
    { id: 'ap', date: '2026-01-01', status: 'Valido', origin: 'APERTURA_ANIO', lines: [{ accountId: 'cli', debit: 800, credit: 0, auxiliaryRut: '11.111.111-1', documentRef: '15' }, { accountId: 'cap', debit: 0, credit: 800 }] },
  ];
  const inf = I.informePorRut(vs, acc, '11111111-1');
  const inf25 = I.informePorRut(vs, acc, '11111111-1', '2025-12-31');
  ok('Estado por RUT: después de la apertura la factura cuenta una sola vez (antes, sus movimientos)', inf.porCobrar === 800 && inf25.porCobrar === 800);
}
{ // Tesorería: saldo de cada documento según los libros (cobros y pagos unidos a ventas y compras)
  const S = await import('../src/utils/saldoDocumentos');
  const acc: any[] = [
    { id: 'cli', code: '110301', name: 'Clientes', type: 'Activo' },
    { id: 'pro', code: '210101', name: 'Proveedores', type: 'Pasivo' },
    { id: 'bco', code: '110201', name: 'Banco', type: 'Activo' },
    { id: 'vta', code: '410101', name: 'Ventas', type: 'Ingreso' },
  ];
  const R = '76.123.456-7';
  const vs: any[] = [
    { id: 'f15', date: '2026-05-02', status: 'Valido', lines: [{ accountId: 'cli', debit: 1190, credit: 0, auxiliaryRut: R, documentRef: 'FAC 15', dueDate: '2026-06-01' }, { accountId: 'vta', debit: 0, credit: 1190 }] },
    { id: 'f16', date: '2026-05-03', status: 'Valido', lines: [{ accountId: 'cli', debit: 500, credit: 0, auxiliaryRut: R, documentRef: '16' }, { accountId: 'vta', debit: 0, credit: 500 }] },
    { id: 'f17', date: '2026-05-04', status: 'Valido', lines: [{ accountId: 'cli', debit: 700, credit: 0, auxiliaryRut: R, documentRef: '17' }, { accountId: 'vta', debit: 0, credit: 700 }] },
    { id: 'c15', date: '2026-05-20', status: 'Valido', lines: [{ accountId: 'bco', debit: 400, credit: 0 }, { accountId: 'cli', debit: 0, credit: 400, auxiliaryRut: R, documentRef: '15' }] },
    { id: 'c16', date: '2026-05-21', status: 'Valido', lines: [{ accountId: 'bco', debit: 500, credit: 0 }, { accountId: 'cli', debit: 0, credit: 500, auxiliaryRut: R, gloss: 'Abono cliente 2026' }] },
    { id: 'nc17', date: '2026-05-22', status: 'Valido', lines: [{ accountId: 'vta', debit: 700, credit: 0 }, { accountId: 'cli', debit: 0, credit: 700, auxiliaryRut: R, documentRef: 'NC 17', documentType: '61' }] },
  ];
  const par: any[] = [{ id: 'm', accountId: 'cli', status: 'CALZADO', matchedLines: [{ voucherId: 'f16', lineIndex: 0, debit: 500, credit: 0, voucherDate: '2026-05-03' }, { voucherId: 'c16', lineIndex: 1, debit: 0, credit: 500, voucherDate: '2026-05-21' }] }];
  const sal = S.saldosDocumentos({ vouchers: vs, accounts: acc, matches: par, lado: 'COBRAR' });
  const e15 = S.estadoEnLibros(sal, '76123456-7', 15, 1190);
  ok('Tesorería: abono parcial con referencia deja el resto pendiente, con vencimiento', !e15.pagado && e15.pendiente === 790 && sal.get(S.claveDoc(R, 15))!.vencimiento === '2026-06-01');
  ok('Tesorería: pago sin referencia pareado en el análisis de cuentas salda la factura', S.estadoEnLibros(sal, R, 16, 500).pagado);
  ok('Tesorería: nota de crédito con el mismo folio no salda la factura por error', !S.estadoEnLibros(sal, R, 17, 700).pagado && sal.has(`${'761234567'}|17|NC`));
  ok('Tesorería: documento aún no contabilizado queda pendiente por su total', S.estadoEnLibros(sal, R, 99, 300).pendiente === 300 && !S.estadoEnLibros(sal, R, 99, 300).enLibros);
  const pag = S.saldosDocumentos({ vouchers: [{ id: 'fc', date: '2026-05-02', status: 'Valido', lines: [{ accountId: 'pro', debit: 0, credit: 900, auxiliaryRut: R, documentRef: '8' }, { accountId: 'bco', debit: 900, credit: 0 }] }, { id: 'pg', date: '2026-05-30', status: 'Valido', lines: [{ accountId: 'pro', debit: 900, credit: 0, auxiliaryRut: R, documentRef: '8' }, { accountId: 'bco', debit: 0, credit: 900 }] }] as any, accounts: acc, lado: 'PAGAR' });
  ok('Tesorería: por pagar, el pago con referencia salda la factura del proveedor', S.estadoEnLibros(pag, R, 8, 900).pagado);
  const cob = readFileSync('src/components/CobranzaView.tsx', 'utf8'), nom = readFileSync('src/components/NominasPagoView.tsx', 'utf8');
  ok('Tesorería: cobranza y nóminas usan la misma cartera de los libros y las compensaciones, no la glosa', [cob, nom].every(x => /carteraDesdeLibros\(\{/.test(x) && /useCalces\(/.test(x) && !/canceledOr/.test(x)));
}
{ // Tesorería: remuneraciones por pagar por trabajador
  const S = await import('../src/utils/saldoDocumentos');
  const acc: any[] = [{ id: 'spp', code: '210301', name: 'Remuneraciones por pagar', type: 'Pasivo' }, { id: 'bco', code: '110201', name: 'Banco', type: 'Activo' }];
  const vs: any[] = [
    { id: 'cen', date: '2026-11-30', status: 'Valido', lines: [
      { accountId: 'spp', debit: 0, credit: 650000, auxiliaryRut: '12.345.678-5', auxiliaryName: 'Ana', documentRef: 'REM 202611' },
      { accountId: 'spp', debit: 0, credit: 820000, auxiliaryRut: '9.876.543-3', auxiliaryName: 'Luis', documentRef: 'REM 202611' } ] },
    { id: 'cen10', date: '2025-11-30', status: 'Valido', lines: [{ accountId: 'spp', debit: 0, credit: 600000, auxiliaryRut: '12.345.678-5', documentRef: 'REM 202511' }] },
    { id: 'pag', date: '2026-12-05', status: 'Valido', lines: [{ accountId: 'spp', debit: 650000, credit: 0, auxiliaryRut: '12345678-5', documentRef: 'REM 202611' }, { accountId: 'bco', debit: 0, credit: 650000 }] },
  ];
  const sal = S.saldosDocumentos({ vouchers: vs, accounts: acc, lado: 'PAGAR', cuentaIds: ['spp'] });
  ok('Pago de remuneraciones: saldo por trabajador y mes; el pago rebaja solo a quien se pagó; meses de distintos años no se mezclan',
    sal.get(S.claveDoc('12345678-5', 'REM 202611'))!.saldo === 0 && sal.get(S.claveDoc('9876543-3', 'REM 202611'))!.saldo === 820000 && sal.get(S.claveDoc('12345678-5', 'REM 202511'))!.saldo === 600000);
  const liq = readFileSync('src/components/LiquidacionSueldosView.tsx', 'utf8');
  ok('Centralización de sueldos: líquido por pagar por trabajador; el redondeo nunca toca el líquido', /documentRef: refRem/.test(liq) && /gastoLine\.debit -= difference/.test(liq) && !/sueldosLine\.credit \+= difference/.test(liq));
}
{ // Gestión: presupuesto contra real
  const P = await import('../src/utils/presupuesto');
  const r = P.repartirAnual(1000001);
  ok('Presupuesto: el anual se reparte en 12 meses enteros que suman exacto', r.length === 12 && r.reduce((a, b) => a + b, 0) === 1000001 && r.every(Number.isInteger));
  const acc: any[] = [{ id: 'vta', code: '410101', name: 'Ventas', type: 'Ingreso' }, { id: 'arr', code: '510201', name: 'Arriendo', type: 'Gasto' }, { id: 'cli', code: '110301', name: 'Clientes', type: 'Activo' }];
  const vs: any[] = [
    { id: '1', date: '2026-01-15', status: 'Valido', lines: [{ accountId: 'cli', debit: 1300, credit: 0 }, { accountId: 'vta', debit: 0, credit: 1300 }] },
    { id: '2', date: '2026-02-15', status: 'Valido', lines: [{ accountId: 'arr', debit: 250, credit: 0 }, { accountId: 'cli', debit: 0, credit: 250 }] },
    { id: '3', date: '2026-03-15', status: 'Valido', lines: [{ accountId: 'cli', debit: 900, credit: 0 }, { accountId: 'vta', debit: 0, credit: 900 }] },
    { id: '4', date: '2026-02-20', status: 'Anulado', lines: [{ accountId: 'arr', debit: 999, credit: 0 }, { accountId: 'cli', debit: 0, credit: 999 }] },
    { id: '5', date: '2026-12-31', status: 'Valido', origin: 'CIERRE_ANIO', lines: [{ accountId: 'vta', debit: 2200, credit: 0 }, { accountId: 'arr', debit: 0, credit: 250 }] },
  ];
  const inf = P.presupuestoVsReal({ vouchers: vs, accounts: acc, anio: 2026, hastaMes: 2, presupuesto: { vta: P.repartirAnual(12000), arr: P.repartirAnual(1200) } });
  const v = inf.filas.find(f => f.accountId === 'vta')!, a = inf.filas.find(f => f.accountId === 'arr')!;
  ok('Presupuesto: acumulado al mes, sin anulados ni cierre; variación favorable según ingreso o gasto', v.presupuesto === 2000 && v.real === 1300 && v.favorable === false && a.presupuesto === 200 && a.real === 250 && a.favorable === false && v.variacionPct === -35);
  ok('Presupuesto: resultado presupuestado y real', inf.resultado.presupuesto === 1800 && inf.resultado.real === 1050);
}
{ // Análisis de cuentas: calce automático por documento y cierre mes a mes
  const A = await import('../src/utils/analisisCuenta');
  const M = await import('../src/utils/analisisMensual');
  const R = '76.123.456-7';
  const L = (accountId: string, debit: number, credit: number, extra: any = {}) => ({ accountId, accountCode: accountId, accountName: accountId, debit, credit, ...extra });
  const base: any[] = [
    { id: 'f15', voucherNumber: 1, date: '2026-03-02', status: 'Valido', type: 'Traspaso', lines: [L('cli', 1190, 0, { auxiliaryRut: R, documentRef: '33 #15', dueDate: '2026-04-01' }), L('vta', 0, 1190)] },
    { id: 'f16', voucherNumber: 2, date: '2026-03-03', status: 'Valido', type: 'Traspaso', lines: [L('cli', 500, 0, { auxiliaryRut: R, documentRef: '33 #16' }), L('vta', 0, 500)] },
    { id: 'nc16', voucherNumber: 3, date: '2026-03-04', status: 'Valido', type: 'Traspaso', lines: [L('vta', 500, 0), L('cli', 0, 500, { auxiliaryRut: R, documentRef: '61 #16' })] },
    { id: 'c15', voucherNumber: 4, date: '2026-03-20', status: 'Valido', type: 'Ingreso', lines: [L('bco', 1190, 0), L('cli', 0, 1190, { auxiliaryRut: R, documentRef: '33 N° 15' })] },
    { id: 'f17', voucherNumber: 5, date: '2026-04-02', status: 'Valido', type: 'Traspaso', lines: [L('cli', 800, 0, { auxiliaryRut: R, documentRef: '33 #17' }), L('vta', 0, 800)] },
    { id: 'c17', voucherNumber: 6, date: '2026-04-10', status: 'Valido', type: 'Ingreso', lines: [L('bco', 300, 0), L('cli', 0, 300, { auxiliaryRut: R, documentRef: '33 N° 17' })] },
  ];
  const c = A.componerCuenta({ vouchers: base, matches: [], accountId: 'cli' });
  const abiertas = c.lineas.filter(l => !l.matchId);
  ok('Calce automático: el cobro con el mismo RUT y documento compensa la factura sin ir al calce', c.lineas.filter(l => l.voucherId === 'f15' || l.voucherId === 'c15').every(l => !!l.matchId && l.matchId.startsWith(A.PREFIJO_AUTO)));
  ok('Calce automático: la nota de crédito no compensa sola la factura del mismo folio (otro documento)', abiertas.some(l => l.voucherId === 'f16') && abiertas.some(l => l.voucherId === 'nc16'));
  ok('Calce automático: abono parcial deja abierto el resto de la factura', abiertas.length === 3 && abiertas.find(l => l.voucherId === 'f17')!.debit === 500 && c.saldo === 500 && c.abierto === 500 && c.diferencia === 0);
  const aplicaNC = { id: 'ap', voucherNumber: 7, date: '2026-04-15', status: 'Valido', type: 'Traspaso', lines: [L('cli', 500, 0, { auxiliaryRut: R, documentRef: '61 #16' }), L('cli', 0, 500, { auxiliaryRut: R, documentRef: '33 #16' })] };
  const c2 = A.componerCuenta({ vouchers: [...base, aplicaNC], matches: [], accountId: 'cli' });
  ok('Calce automático: aplicar la nota de crédito a la factura compensa ambas', c2.lineas.filter(l => !l.matchId).length === 1 && c2.abierto === 500);
  const manual: any = { id: 'mm', accountId: 'cli', status: 'CALZADO', matchedLines: [{ voucherId: 'f16', lineIndex: 0, debit: 500, credit: 0, voucherDate: '2026-03-03' }, { voucherId: 'nc16', lineIndex: 1, debit: 0, credit: 500, voucherDate: '2026-03-04' }] };
  const c3 = A.componerCuenta({ vouchers: base, matches: [manual], accountId: 'cli' });
  ok('Calce automático: respeta los pareos manuales y no compensa dos veces', c3.lineas.filter(l => !l.matchId).length === 1 && c3.abierto === 500 && c3.diferencia === 0);
  ok('Calce automático: nota de débito es otro documento', A.claveDocumentoLinea({ auxiliaryRut: R, documentRef: '56 #9' }) === '761234567|9|ND' && A.claveDocumentoLinea({ auxiliaryRut: R, documentRef: '61' }) === '761234567|61');

  ok('Mes a mes: fin de mes por texto (bisiesto incluido)', M.finDeMes('2028-02') === '2028-02-29' && M.finDeMes('2026-11') === '2026-11-30');
  const marzo = A.componerCuenta({ vouchers: base, matches: [], accountId: 'cli', corte: M.finDeMes('2026-03') });
  const cierre = M.armarCierre(marzo, { id: 'cli', code: '110301', name: 'Clientes' }, '2026-03', 'ramon@x.cl', '2026-04-05T10:00:00Z');
  ok('Mes a mes: el cierre guarda saldo, partidas abiertas y quién lo compuso', cierre.saldo === 0 && cierre.partidas === 2 && cierre.cerradoPor === 'ramon@x.cl' && M.estadoMes(marzo, cierre) === 'COMPUESTO');
  const cambiado = base.map(v => v.id === 'f16' ? { ...v, lines: [L('cli', 550, 0, { auxiliaryRut: R, documentRef: '33 #16' }), L('vta', 0, 550)] } : v);
  const marzo2 = A.componerCuenta({ vouchers: cambiado, matches: [], accountId: 'cli', corte: M.finDeMes('2026-03') });
  ok('Mes a mes: si cambia un comprobante del mes compuesto, queda para revisar', M.estadoMes(marzo2, cierre) === 'REVISAR');
  const abril = A.componerCuenta({ vouchers: [...base, { id: 'x', voucherNumber: 8, date: '2026-05-01', status: 'Valido', type: 'Ingreso', lines: [L('bco', 1, 0)] }], matches: [], accountId: 'cli', corte: M.finDeMes('2026-03') });
  ok('Mes a mes: lo de meses posteriores no altera un mes ya compuesto', M.estadoMes(abril, cierre) === 'COMPUESTO');
  let rechaza = false; try { M.armarCierre({ ...marzo, diferencia: 10 }, { id: 'cli', code: '1', name: 'x' }, '2026-03', 'u', 'n'); } catch { rechaza = true; }
  ok('Mes a mes: no se marca compuesto si las partidas no suman el saldo', rechaza);
  const panel = M.resumenCuentas({ vouchers: base, matches: [], accounts: [{ id: 'cli', code: '110301', name: 'Clientes', type: 'Activo' }, { id: 'vta', code: '410101', name: 'Ventas', type: 'Ingreso' }] as any, cierres: [cierre], anio: 2026, hastaMes: 4 });
  const pc = panel.find(r => r.accountId === 'cli')!;
  ok('Panel de cuentas: último mes compuesto, pendientes y todas las cuentas (también resultado)', pc.ultimoCompuesto === '2026-03' && pc.pendientes.join(',') === '2026-04' && pc.saldo === 500 && panel.some(r => r.accountId === 'vta'));
}
{ // Análisis de cuentas: después de la apertura el saldo no se duplica
  const A = await import('../src/utils/analisisCuenta');
  const vs: any[] = [
    { id: 'f', date: '2025-06-01', status: 'Valido', lines: [] },
    { id: 'ap', date: '2026-01-01', status: 'Valido', origin: 'APERTURA_ANIO', lines: [] },
    { id: 'p', date: '2026-02-10', status: 'Valido', lines: [] },
    { id: 'x', date: '2026-02-11', status: 'Anulado', lines: [] },
  ];
  ok('Análisis de cuentas: se cuenta desde la última apertura vigente al corte', A.inicioDesdeApertura(vs) === '2026-01-01' && A.inicioDesdeApertura(vs, '2025-12-31') === '');
  ok('Análisis de cuentas: comprobantes vigentes desde la apertura y sin anulados', A.comprobantesVigentes(vs).map(v => v.id).join(',') === 'ap,p' && A.comprobantesVigentes(vs, '2025-12-31').length === 1);
  const vista = readFileSync('src/components/AnalisisCuentasView.tsx', 'utf8');
  ok('Análisis de cuentas: la pantalla y la compensación global parten desde la apertura', /componerCuenta\(/.test(vista) && /proponerCompensaciones\(comprobantesVigentes\(vouchers\)/.test(vista));
}
{ // Libro mayor entre fechas que cruzan el cierre y la apertura (ej.: 01-01-2025 al 31-03-2026)
  const A = await import('../src/utils/analisisCuenta');
  const vs: any[] = [
    { id: 'ap25', date: '2025-01-01', status: 'Valido', origin: 'APERTURA_ANIO', lines: [{ accountId: 'cli', debit: 100, credit: 0 }] },
    { id: 'pre', date: '2024-12-10', status: 'Valido', lines: [{ accountId: 'cli', debit: 100, credit: 0 }] },
    { id: 'f25', date: '2025-05-01', status: 'Valido', lines: [{ accountId: 'cli', debit: 1000, credit: 0 }] },
    { id: 'p25', date: '2025-08-01', status: 'Valido', lines: [{ accountId: 'cli', debit: 0, credit: 400 }] },
    { id: 'ci25', date: '2025-12-31', status: 'Valido', origin: 'CIERRE_ANIO', lines: [] },
    { id: 'ap26', date: '2026-01-01', status: 'Valido', origin: 'APERTURA_ANIO', lines: [{ accountId: 'cli', debit: 700, credit: 0 }] },
    { id: 'p26', date: '2026-02-15', status: 'Valido', lines: [{ accountId: 'cli', debit: 0, credit: 300 }] },
    { id: 'f26', date: '2026-04-02', status: 'Valido', lines: [{ accountId: 'cli', debit: 50, credit: 0 }] },
  ];
  const suma = (l: any[]) => l.reduce((t, v) => t + v.lines.reduce((a: number, x: any) => a + x.debit - x.credit, 0), 0);
  const r = A.separarPorRango(vs, '2025-01-01', '2026-03-31');
  ok('Mayor 01-01-2025 al 31-03-2026: saldo inicial = apertura 2025; la apertura 2026 no se suma de nuevo; incluye el cierre',
    suma(r.saldoInicial) === 0 && r.movimientos.map(v => v.id).join(',') === 'ap25,f25,p25,ci25,p26' && suma(r.saldoInicial) + suma(r.movimientos) === 400 && r.aperturasOmitidas.map(v => v.id).join(',') === 'ap26');
  const r2 = A.separarPorRango(vs, '2025-06-01', '2026-03-31');
  ok('Mayor desde mitad de año: el saldo inicial trae lo anterior desde la apertura', suma(r2.saldoInicial) === 1100 && suma(r2.saldoInicial) + suma(r2.movimientos) === 400);
  const r3 = A.separarPorRango(vs, '2026-01-01', '2026-03-31');
  ok('Mayor desde el 01-01-2026: parte con la apertura como primera línea', suma(r3.saldoInicial) === 0 && r3.movimientos[0].id === 'ap26' && suma(r3.movimientos) === 400);
  const r4 = A.separarPorRango(vs, undefined, '2026-03-31');
  ok('Mayor de todo el historial: omite las aperturas que repiten movimientos ya listados', r4.aperturasOmitidas.length === 2 && suma(r4.movimientos) === 400);
  const vista = readFileSync('src/components/LibroMayorView.tsx', 'utf8');
  ok('Libro mayor: usa saldo inicial y el rango sin duplicar aperturas', /separarPorRango\(/.test(vista) && /ledger\.initialBalance \+ ledger\.totalDebit/.test(vista));
}
{ // fin de mes
  const A = await import('../src/utils/analisisCuenta');
  ok('Libro mayor: fin de mes por texto (bisiesto incluido)', A.finDeMes('2028-02') === '2028-02-29' && A.finDeMes('2026-11') === '2026-11-30');
}
{ // XML de facturador externo: manda el RCV
  const X = await import('../src/utils/dteXmlImport');
  const D = await import('../src/utils/rcvDuplicados');
  const env = `<EnvioDTE><SetDTE><Caratula><FchResol>2014-08-22</FchResol><NroResol>80</NroResol></Caratula>
<DTE><Documento><Encabezado><IdDoc><TipoDTE>33</TipoDTE><Folio>4521</Folio><FchEmis>2026-01-30</FchEmis></IdDoc>
<Emisor><RUTEmisor>77.888.999-0</RUTEmisor><RznSoc>Proveedor SpA</RznSoc></Emisor><Receptor><RUTRecep>76111111-1</RUTRecep><RznSocRecep>Mi Empresa</RznSocRecep></Receptor>
<Totales><MntNeto>1000</MntNeto><IVA>190</IVA><MntTotal>1190</MntTotal></Totales></Encabezado></Documento></DTE>
<DTE><Documento><Encabezado><IdDoc><TipoDTE>33</TipoDTE><Folio>9</Folio><FchEmis>2026-01-10</FchEmis></IdDoc>
<Emisor><RUTEmisor>11.111.111-1</RUTEmisor></Emisor><Receptor><RUTRecep>22.222.222-2</RUTRecep></Receptor><Totales><MntTotal>10</MntTotal></Totales></Encabezado></Documento></DTE></SetDTE></EnvioDTE>`;
  const dtes = X.separarDtesXml(env, '76.111.111-1');
  ok('XML: separa cada DTE con su XML, lado y resolución', dtes.length === 2 && dtes[0].lado === 'RECIBIDO' && dtes[1].lado === null && dtes[0].nroResol === '80' && dtes[0].xml.startsWith('<DTE>'));
  ok('XML: id igual al de la descarga del SII (cuerpo RUT emisor, tipo, folio)', X.idDteXml('77.888.999-0', '33', '4521') === '77888999_33_4521');
  const rcv: any[] = [
    { id: 'feb', tipoRegistro: 'Compra', rutEmisor: '77888999-0', rutReceptor: '76111111-1', tipoDoc: '33', folio: '4521', period: '2026-02', fechaEmision: '2026-01-30', origenDocumento: 'RCV_SII' },
    { id: 'ene', tipoRegistro: 'Compra', rutEmisor: '77.888.999-0', rutReceptor: '76.111.111-1', tipoDoc: '33', folio: '4521', period: '2026-01', fechaEmision: '2026-01-30', origenDocumento: 'FACTURADOR_EXTERNO' },
  ];
  const enRcv = D.documentoRcvDelXml(rcv, { tipoRegistro: 'Compra', rutEmisor: dtes[0].rutEmisor, rutReceptor: dtes[0].rutReceptor, tipoDoc: '33', folio: '4521' });
  ok('XML: se asocia al documento del RCV aunque la fecha sea de otro mes (toma el mes del RCV)', enRcv?.id === 'feb' && enRcv?.period === '2026-02');
  const r = D.revisarDuplicados(rcv, () => false);
  ok('Duplicados entre meses: la copia creada desde XML sobra y se conserva la del RCV', r.sobran.join(',') === 'ene' && r.conflictos.length === 0);
  const r2 = D.revisarDuplicados([{ ...rcv[0], estadoContabilizado: true }, { ...rcv[1], voucherId: 'v1' }] as any, () => false);
  ok('Duplicados: si los dos están contabilizados no se borra nada', r2.sobran.length === 0 && r2.conflictos.length === 1);
  const r3 = D.revisarDuplicados([rcv[0], { ...rcv[1], voucherId: 'v1' }] as any, () => false);
  ok('Duplicados: el contabilizado se conserva primero', r3.sobran.join(',') === 'feb');
  const dash = readFileSync('src/components/CompanyAccountingDashboard.tsx', 'utf8');
  ok('XML de facturador: no crea documentos en el RCV; guarda el XML para "Ver"', /cargarXmlFacturador\(archivos\)/.test(dash) && !/leerDtesXml\(await f\.text\(\)/.test(dash) && /doc\(companyRef, 'dteXml', idDteXml\(/.test(dash));
}
{ // Carga manual del RCV: no inventa RUT, folio ni columnas
  const dash = readFileSync('src/components/CompanyAccountingDashboard.tsx', 'utf8');
  ok('Carga RCV: sin encabezado del RCV se rechaza el archivo (no se adivinan columnas)', /if \(headerRowIndex === -1\) \{\s*alert\('El archivo no tiene el formato del Registro/.test(dash) && !/headerMap = \{ folio: 0, fecha: 1/.test(dash));
  ok('Carga RCV: un XML se rechaza y se indica "Cargar XML de facturador"', /content\.trimStart\(\)\.startsWith\('<'\)/.test(dash));
  ok('Carga RCV: fila sin RUT válido o sin folio no se carga; el folio nunca se inventa', /rechazadas\.push\(`fila \$\{i \+ 1\}: RUT/.test(dash) && !/\|\| String\(readCount\)/.test(dash));
  ok('Depurar: ofrece eliminar registros con RUT de relleno no contabilizados', /RUT de relleno/.test(dash));
}
{ // RCV: botón Ver solo con XML y filtros de la grilla
  const dash = readFileSync('src/components/CompanyAccountingDashboard.tsx', 'utf8');
  const portal = readFileSync('api/sii/portal.ts', 'utf8');
  ok('RCV: el botón Ver aparece solo si el documento tiene su XML guardado', /\{tieneXmlFila\(docItem\) && \(/.test(dash) && !/\{TIPOS_DTE_CON_XML\.has\(String\(docItem\.tipoDoc\)\) && \(\s*<button type="button" onClick=\{\(\) => verXmlDocumentoRcv/.test(dash));
  ok('RCV: el índice de XML se actualiza al cargar XML y al descargar del SII', /collection\('indices'\)\.doc\('dteXml'\)/.test(portal) && /doc\(companyRef, 'indices', 'dteXml'\), \{ ids: nuevosIdx \}/.test(dash));
  ok('RCV: la grilla y "seleccionar todo" usan los mismos filtros', (dash.match(/\.filter\(pasaFiltrosRcv\)/g) || []).length === 3);
}
{ // XML ↔ RCV pendientes en ambos sentidos
  const dash = readFileSync('src/components/CompanyAccountingDashboard.tsx', 'utf8');
  ok('RCV: XML sin documento en el RCV y documentos sin XML quedan pendientes y se resuelven solos', /XML esperan su documento en el RCV/.test(dash) && /documento\(s\) de este mes sin XML/.test(dash) && /\[\.\.\.xmlIds\]\.filter\(id => !idsRcv\.has\(id\)\)/.test(dash));
}
{ // Compras sin flujo de compras: leer el XML y aprender la contabilización desde la ficha del proveedor
  const C = await import('../src/utils/aprendizajeCompras');
  const xml = `<DTE><Documento><Detalle><NroLinDet>1</NroLinDet><NmbItem>ARRIENDO OFICINA 504</NmbItem><DscItem>Mes de marzo 2026 &amp; gastos</DscItem><MontoItem>850000</MontoItem></Detalle>
<Detalle><NroLinDet>2</NroLinDet><NmbItem>Estacionamiento</NmbItem><MontoItem>50000</MontoItem></Detalle></Documento></DTE>`;
  const items = C.detalleDelXml(xml);
  ok('Compras XML: lee el detalle (ítems y montos)', items.length === 2 && items[0].nombre === 'ARRIENDO OFICINA 504' && items[0].descripcion.includes('& gastos') && items[0].monto === 850000);
  ok('Compras XML: la glosa sale del ítem principal', C.glosaDesdeDetalle(items) === 'ARRIENDO OFICINA 504 Mes de marzo 2026 & gastos y otros');
  ok('Compras XML: palabras clave sin meses, números ni palabras vacías', C.palabrasClave('Arriendo de Oficina 504 mes de marzo 2026').join(',') === 'arriendo,oficina');
  const hoy = '2026-03-31'; let n = 0; const id = () => `r${++n}`;
  let reglas = C.aprender([], items, { accountId: 'arr', costCenter: 'ADM', expenseItem: 'ARRIENDO' }, hoy, id);
  ok('Aprende: la corrección del contador crea una regla con las palabras del ítem principal', reglas.length === 1 && reglas[0].palabras.join(',') === 'arriendo,oficina' && reglas[0].costCenter === 'ADM' && reglas[0].origen === 'APRENDIDA');
  const abril = C.detalleDelXml(`<Detalle><NmbItem>Arriendo oficina 504</NmbItem><DscItem>abril</DscItem><MontoItem>850000</MontoItem></Detalle>`);
  const p = C.proponerContabilizacion({ reglasContables: reglas, defaultExpenseOrIncomeAccountId: 'gen' }, abril);
  ok('Propone: la factura siguiente del mismo proveedor toma cuenta, centro de costo, ítem y glosa', p?.accountId === 'arr' && p?.costCenter === 'ADM' && p?.expenseItem === 'ARRIENDO' && p?.glosa === 'Arriendo oficina 504 abril');
  reglas = C.aprender(reglas, abril, { accountId: 'arr', costCenter: 'ADM', expenseItem: 'ARRIENDO' }, hoy, id);
  ok('Aprende: confirmar la misma cuenta refuerza la regla (no duplica)', reglas.length === 1 && reglas[0].usos === 2);
  const otro = C.detalleDelXml(`<Detalle><NmbItem>Reparación de techumbre</NmbItem><MontoItem>300000</MontoItem></Detalle>`);
  const p2 = C.proponerContabilizacion({ reglasContables: reglas, defaultExpenseOrIncomeAccountId: 'gen', defaultCostCenter: 'OPE' }, otro);
  ok('Propone: si nada calza, usa la cuenta por defecto de la ficha con la glosa del XML', p2?.accountId === 'gen' && p2?.costCenter === 'OPE' && !p2?.regla && p2?.glosa === 'Reparación de techumbre');
  ok('Propone: sin reglas ni cuenta por defecto no inventa', C.proponerContabilizacion({}, otro) === null);
  const corregida = C.aprender(reglas, abril, { accountId: 'arr2', costCenter: 'VTA' }, hoy, id);
  ok('Aprende: si el contador cambia la cuenta para las mismas palabras, la nueva reemplaza a la aprendida', corregida.length === 1 && corregida[0].accountId === 'arr2');
  const g = C.lineaDeGasto([{ accountId: 'iva', debit: 161500 }, { accountId: 'arr', debit: 850000, costCenter: 'ADM' }, { accountId: 'pro', debit: 0 }] as any, new Set(['iva']));
  ok('Aprende: toma la línea de gasto (no IVA ni proveedor)', g?.accountId === 'arr');
  const dash = readFileSync('src/components/CompanyAccountingDashboard.tsx', 'utf8');
  ok('Compras XML: se aplica al contabilizar y se aprende al corregir el comprobante; no aplica contra Facturas por Recibir',
    /enriquecerConXml\(await enriquecerExportacion\(docItem\)\)/.test(dash) && /aprenderDeComprobante\(voucherForm\.createdFromRcvId/.test(dash) && /purchaseFxrNeto\) \|\| 0\) >= /.test(dash));
  ok('Ficha del proveedor: se guardan las reglas (y la glosa por defecto, que antes se perdía)', /reglasContables: auxData\.reglasContables/.test(dash) && /defaultGloss: \(auxData\.defaultGloss/.test(dash));
}
{ // Descontabilizar una factura pagada: el pago no se desconcilia y queda libre para asociarse a la nueva
  const A = await import('../src/utils/analisisCuenta');
  const S = await import('../src/utils/saldoDocumentos');
  const R = '77.888.999-0';
  const L = (accountId: string, debit: number, credit: number, extra: any = {}) => ({ accountId, accountCode: accountId, accountName: accountId, debit, credit, ...extra });
  const pago = { id: 'pg', voucherNumber: 9, date: '2026-03-20', status: 'Valido', type: 'Egreso', lines: [L('pro', 1190, 0, { auxiliaryRut: R, documentRef: '33 N° 15' }), L('bco', 0, 1190)] };
  const nueva = { id: 'fc2', voucherNumber: 12, date: '2026-03-02', status: 'Valido', type: 'Traspaso', lines: [L('gto', 1000, 0), L('iva', 190, 0), L('pro', 0, 1190, { auxiliaryRut: R, documentRef: '33 #15' })] };
  const viejo: any = { id: 'm1', accountId: 'pro', status: 'CALZADO', matchedLines: [{ voucherId: 'fc1', lineIndex: 2, debit: 0, credit: 1190, voucherDate: '2026-03-02' }, { voucherId: 'pg', lineIndex: 0, debit: 1190, credit: 0, voucherDate: '2026-03-20' }] };
  const c = A.componerCuenta({ vouchers: [pago, nueva] as any, matches: [viejo], accountId: 'pro' });
  ok('Descontabilizar y recontabilizar: el pareo con la factura eliminada no vale y el pago se asocia solo a la nueva', c.saldo === 0 && c.abierto === 0 && c.diferencia === 0 && c.lineas.every(l => l.matchId?.startsWith(A.PREFIJO_AUTO)));
  const sal = S.saldosDocumentos({ vouchers: [pago, nueva] as any, accounts: [{ id: 'pro', code: '2101', name: 'Proveedores', type: 'Pasivo' }] as any, matches: [viejo], lado: 'PAGAR' });
  ok('Descontabilizar y recontabilizar: la factura recontabilizada figura pagada', S.estadoEnLibros(sal, R, 15, 1190).pagado);
  const dash = readFileSync('src/components/CompanyAccountingDashboard.tsx', 'utf8');
  ok('Descontabilizar: deshace los pareos de los comprobantes eliminados y no toca pagos ni conciliación', /pareosQuitados\+\+/.test(dash) && /Los pagos y su conciliación bancaria no se tocaron/.test(dash) && /if \(conciliados\.has\(v\.id\)\) return false;/.test(dash));
}
{ // Relacionadas: espejo entre sociedades y consolidación (NIIF 10)
  const R = await import('../src/utils/relacionadas');
  const C = await import('../src/utils/consolidacion');
  const A_RUT = '76.111.111-1', B_RUT = '77.222.222-2';
  const L = (accountId: string, debit: number, credit: number, extra: any = {}) => ({ accountId, accountCode: accountId, accountName: accountId, debit, credit, ...extra });
  const rcvA: any[] = [
    { tipoRegistro: 'Venta', rutEmisor: A_RUT, rutReceptor: B_RUT, tipoDoc: '33', folio: '10', fechaEmision: '2026-03-05', montoNeto: 1000, montoTotal: 1190 },
    { tipoRegistro: 'Venta', rutEmisor: A_RUT, rutReceptor: B_RUT, tipoDoc: '33', folio: '11', fechaEmision: '2026-03-06', montoNeto: 500, montoTotal: 595 },
  ];
  const rcvB: any[] = [{ tipoRegistro: 'Compra', rutEmisor: '76111111-1', rutReceptor: B_RUT, tipoDoc: '33', folio: '10', fechaEmision: '2026-03-05', montoNeto: 1000, montoTotal: 1190 }];
  const faltan = R.documentosSinEspejo(rcvA, rcvB, B_RUT, A_RUT, '2026-01-01', '2026-12-31');
  ok('Espejo: la venta a la relacionada que no está en su RCV de compras se informa', faltan.length === 1 && faltan[0].folio === '11' && faltan[0].lado === 'Venta');
  const vA: any[] = [
    { id: 'a1', voucherNumber: 1, date: '2026-03-10', status: 'Valido', gloss: 'Préstamo a B', lines: [L('ctaB', 300000, 0, { auxiliaryRut: B_RUT }), L('bcoA', 0, 300000)] },
    { id: 'a2', voucherNumber: 2, date: '2026-03-15', status: 'Valido', gloss: 'Traspaso a B', lines: [L('ctaB', 50000, 0, { auxiliaryRut: B_RUT }), L('bcoA', 0, 50000)] },
  ];
  const vB: any[] = [{ id: 'b1', voucherNumber: 7, date: '2026-03-11', status: 'Valido', lines: [L('bcoB', 300000, 0), L('ctaA', 0, 300000, { auxiliaryRut: A_RUT })] }];
  const sin = R.movimientosSinEspejo(vA, vB, B_RUT, A_RUT, '2026-01-01', '2026-12-31');
  ok('Espejo: el préstamo registrado en las dos calza; el traspaso sin espejo se informa', sin.length === 1 && sin[0].voucherNumber === 2 && sin[0].monto === 50000);
  const lin = R.lineasEspejo(sin[0], { id: 'ctaA', code: '2110', name: 'Cta cte A' }, { id: 'bcoB', code: '1102', name: 'Banco B' }, A_RUT, 'Empresa A', 'Empresa A');
  ok('Espejo: el asiento en la otra empresa es el contrario (abona su cuenta conmigo, carga su banco) y cuadra', lin[0].credit === 50000 && lin[0].auxiliaryRut === A_RUT && lin[1].debit === 50000 && lin.reduce((t, l) => t + l.debit - l.credit, 0) === 0);
  const accA: any[] = [{ id: 'ctaB', code: '1150', type: 'Activo' }, { id: 'bcoA', code: '1102', type: 'Activo' }, { id: 'cliA', code: '1103', type: 'Activo' }, { id: 'vtaA', code: '4101', type: 'Ingreso' }, { id: 'capA', code: '3101', type: 'Patrimonio' }];
  const accB: any[] = [{ id: 'ctaA', code: '2110', type: 'Pasivo' }, { id: 'bcoB', code: '1102', type: 'Activo' }, { id: 'proB', code: '2101', type: 'Pasivo' }, { id: 'gtoB', code: '5101', type: 'Gasto' }, { id: 'capB', code: '3101', type: 'Patrimonio' }];
  const gA = { id: 'A', nombre: 'A', rut: A_RUT, accounts: accA, rcv: [rcvA[0]], vouchers: [
    { id: 'x0', date: '2026-01-01', status: 'Valido', lines: [L('bcoA', 1000000, 0), L('capA', 0, 1000000)] },
    { id: 'x1', date: '2026-03-05', status: 'Valido', lines: [L('cliA', 1000, 0, { auxiliaryRut: B_RUT }), L('vtaA', 0, 1000)] }, vA[0]] };
  const gB = { id: 'B', nombre: 'B', rut: B_RUT, accounts: accB, rcv: rcvB, vouchers: [
    { id: 'y0', date: '2026-01-01', status: 'Valido', lines: [L('bcoB', 200000, 0), L('capB', 0, 200000)] },
    { id: 'y1', date: '2026-03-05', status: 'Valido', lines: [L('gtoB', 1000, 0), L('proB', 0, 1000, { auxiliaryRut: A_RUT })] }, vB[0]] };
  const res = C.consolidar([gA, gB] as any, '2026-01-01', '2026-12-31');
  ok('Consolidación: elimina saldos y operaciones entre empresas; sin diferencias, cuadra', res.diferencias.length === 0 && res.descuadre === 0 && res.totalEliminado.Activo === 301000 && res.totalEliminado.Pasivo === 301000 && res.totalEliminado.Ingreso === 1000 && res.totalEliminado.Gasto === 1000 && res.consolidado.Activo === 1200000);
  const res2 = C.consolidar([{ ...gA, vouchers: [...gA.vouchers, vA[1]] }, gB] as any, '2026-01-01', '2026-12-31');
  ok('Consolidación: un movimiento sin espejo aparece como diferencia y el consolidado no cuadra por ese monto', res2.diferencias.length === 1 && res2.diferencias[0].monto === 50000 && Math.abs(res2.descuadre) === 50000);
}
{ // Activo fijo: corrección monetaria con IPC oficial mes a mes (Art. 41)
  const D = await import('../src/utils/depreciacion');
  const ipc: Record<string, number> = { '2025-12': 0.1, '2026-01': 0.5, '2026-02': 0.3, '2026-03': 0.4, '2026-04': 0.3, '2026-05': 0.2, '2026-06': 0.3, '2026-07': 0.2, '2026-08': 0.2, '2026-09': 0.3, '2026-10': 0.4, '2026-11': 0.2 };
  const f = D.factorCM(2026, null, p => ipc[p]);
  const esperado = Object.values(ipc).reduce((t, v) => t * (1 + v / 100), 1);
  ok('CM: saldo inicial con la variación de diciembre a noviembre', f !== null && Math.abs(f - esperado) < 1e-12);
  const fo = D.factorCM(2026, 10, p => ipc[p]);
  ok('CM: compra de octubre se reajusta con octubre y noviembre; compra de diciembre no se reajusta', fo !== null && Math.abs(fo - 1.004 * 1.002) < 1e-12 && D.factorCM(2026, 12, p => ipc[p]) === 1);
  ok('CM: si falta un mes oficial no se inventa (se pide el %)', D.factorCM(2026, null, p => (p === '2026-11' ? undefined : ipc[p])) === null);
  const c = D.calcularDepreciacion({ acquisitionDate: '2024-07-15', acquisitionValue: 12000000, usefulLifeIFRSMonths: 84, usefulLifeTributariaMonths: 84 }, { anio: 2026, ipcPorcentaje: 0, aplicaCM: true, ipcMensual: p => ipc[p] });
  ok('CM: el reajuste usa el IPC oficial exacto', c.tributario.reajuste === Math.round(12000000 * (esperado - 1)) - Math.round(2571429 * (esperado - 1)));
}
{ // LRE (Dirección del Trabajo): formato del Suplemento, códigos oficiales y totales cuadrados
  const E = await import('../src/utils/lre');
  const slip: any = { period: '2026-11', employeeId: 'e1', employeeRut: '12.345.678-5', employeeName: 'Ana Pérez', contractType: 'INDEFINIDO',
    diasTrabajados: 30, sueldoBaseProporcional: 800000, montoHorasExtras50: 50000, gratificacionLegal: 200000, bonosImponibles: 30000, comisionesVentas: 0, otrosImponibles: 0,
    totalHaberesImponibles: 1080000, asignacionColacion: 40000, asignacionMovilizacion: 30000, asignacionFamiliar: 0, viaticos: 0, otrosNoImponibles: 0, totalHaberesNoImponibles: 70000, totalHaberes: 1150000,
    pensionSystem: 'HABITAT', afpMonto: 123012, healthSystem: 'FONASA', saludLegal7: 75600, saludAdicionalIsapre: 0, afcTrabajadorMonto: 6480, apvMonto: 0,
    impuestoUnicoSegundaCategoria: 12000, anticipos: 100000, prestamosEmpresa: 20000, otrosDescuentos: 0, totalDescuentos: 337092, liquidoAPagar: 812908,
    sisMonto: 16092, afcEmpleadorMonto: 25920, mutualMonto: 10044 };
  const emp: any = { id: 'e1', rut: '12345678-5', hireDate: '2024-03-01', hasCesantiaAFC: true, cargasFamiliares: 0, tramoCargaFamiliar: 'D', pensionSystem: 'HABITAT', healthSystem: 'FONASA' };
  const r = E.generarLRE([slip], [emp], '2026-11', '76.111.111-1', { region: 13, comuna: 13123, ccafPrevired: '06', mutualPrevired: '01' });
  const [enc, fila] = r.texto.trim().split('\r\n');
  const cols = enc.split(';');
  const val = (cod: number) => fila.split(';')[cols.findIndex(c => c.endsWith(`(${cod})`))];
  ok('LRE: nombre rutempleador_aaaamm.csv, separado por punto y coma, encabezado con código', r.nombreArchivo === '761111111_202611.csv' && cols[0] === 'Rut trabajador(1101)' && cols.length === E.COLUMNAS_LRE.length && r.errores.length === 0);
  ok('LRE: RUT sin puntos con guion, fecha dd/mm/aaaa y códigos oficiales (Habitat 14, Fonasa 102, 18 de Septiembre 4, ACHS 1, jornada 101)',
    val(1101) === '12345678-5' && val(1102) === '01/03/2024' && val(1141) === '14' && val(1143) === '102' && val(1110) === '4' && val(1152) === '1' && val(1107) === '101' && val(1105) === '13' && val(1106) === '13123');
  ok('LRE: haberes y descuentos en su código; totales cuadran con la liquidación', val(2101) === '800000' && val(2102) === '50000' && val(2106) === '200000' && val(2113) === '30000' && val(2301) === '40000'
    && val(3141) === '123012' && val(3188) === '120000' && val(5201) === '1150000' && val(5301) === '337092' && val(5501) === '812908' && val(5410) === '52056');
  const r2 = E.generarLRE([{ ...slip, healthSystem: 'ESENCIAL' }], [{ ...emp, healthSystem: 'ESENCIAL' }], '2026-11', '76111111-1', { region: 13 });
  ok('LRE: sin comuna o con isapre sin código DT no se genera (no se inventa)', r2.errores.some(e => /comuna/.test(e)) && r2.errores.some(e => /ESENCIAL/.test(e)));
  const r3 = E.generarLRE([slip], [{ ...emp, contratos: [{ id: 'c', tipo: 'INDEFINIDO', fechaInicio: '2024-03-01', fechaTermino: '2026-11-15' }] }], '2026-11', '76111111-1', { region: 13, comuna: 13123 });
  ok('LRE: término en el mes exige la causal de la DT', r3.errores.some(e => /causal/.test(e)));
  ok('LRE: archivo en ANSI (á = 0xE1)', E.aAnsi('á')[0] === 0xe1);
  const sl4: any = { ...slip, baseImponibleAfp: 1080000, cotizacionEmpleadorLey21735: 37800, porcentajeLey21735: 3.5, sisMonto: 19224 };
  const r4 = E.generarLRE([sl4], [emp], '2026-11', '76111111-1', { region: 13, comuna: 13123, tasaSisPercent: 1.78 });
  const [enc4, fila4] = r4.texto.trim().split('\r\n');
  const cols4 = enc4.split(';');
  const v4 = (cod: number) => fila4.split(';')[cols4.findIndex(c => c.endsWith(`(${cod})`))];
  ok('LRE Reforma Previsional (Suplemento dic-2026): 153 columnas con 1122, 1123, 1124, 4158, 4159 y 4160; aporte 3,5% repartido como en Previred y sumado al total aportes',
    cols4.length === 153 && fila4.split(';').length === 153 && v4(1123) === '1' && v4(1124) === '01/08/2025'
    && v4(4160) === '1080' && v4(4158) === '9720' && v4(4159) === String(Math.round(1080000 * (3.5 - 0.1 - 0.9 - 1.78) / 100)) && v4(4155) === '19224'
    && Number(v4(5410)) === 25920 + 10044 + 19224 + 1080 + 9720 + Number(v4(4159)));
}
// ── Balance IFRS: el rubro asignado manda ──
{
  const ifrs = await import('../src/utils/ifrsClassification');
  const base: any = { id: 'x', code: '1101001', name: 'CAJA', type: 'Activo', isImputable: true };
  ok('IFRS: sin rubro, se sugiere por código', ifrs.rubroSugerido(base) === '1101');
  ok('IFRS: sin rubro, la validación lo exige', ifrs.validarRubroCuenta(base) !== null);
  const conRubro: any = { ...base, code: '5101001', name: 'ARRIENDO OFICINA', type: 'Gasto', rubroIFRS: 'GASTO_ADM' };
  ok('IFRS: rubro asignado manda en naturaleza', ifrs.getNaturaleza(conRubro) === 'GASTO');
  ok('IFRS: rubro asignado manda en ER', ifrs.getRubroER(conRubro) === 'GASTO_ADM');
  ok('IFRS: rubro coherente con tipo pasa', ifrs.validarRubroCuenta(conRubro) === null);
  ok('IFRS: rubro incoherente con tipo se rechaza', ifrs.validarRubroCuenta({ ...conRubro, type: 'Activo' }) !== null);
  const codigoEngañoso: any = { id: 'y', code: '1109001', name: 'PRESTAMO BANCARIO LP', type: 'Pasivo', isImputable: true, rubroIFRS: '2201' };
  ok('IFRS: rubro manda sobre el primer dígito del código', ifrs.getNaturaleza(codigoEngañoso) === 'PASIVO' && ifrs.getRubroESF(codigoEngañoso) === '2201');
  ok('IFRS: cuenta con rubro no aparece en revisión', ifrs.revisarClasificacion([codigoEngañoso]).length === 0);
  ok('IFRS: título no exige rubro', ifrs.validarRubroCuenta({ ...base, isImputable: false }) === null);
  ok('IFRS: cuentasSinRubro', ifrs.cuentasSinRubro([base, conRubro]).length === 1);
  ok('IFRS: catálogo sin ids repetidos', new Set(ifrs.OPCIONES_RUBRO.map(o => o.id)).size === ifrs.OPCIONES_RUBRO.length);
  ok('IFRS: impuestos diferidos activo no corriente', ifrs.opcionRubro('1204')?.grupo === 'Activo no corriente');
}

// ── Formato de estados financieros (NIC 1) ──
{
  const F = await import('../src/utils/estadosFinancierosFormato');
  ok('EEFF: negativo entre paréntesis', F.montoEstado(-1234567) === '(1.234.567)');
  ok('EEFF: cero como guion y sin decimales', F.montoEstado(0) === '-' && F.montoEstado(1500.6) === '1.501');
  ok('EEFF: fecha larga', F.fechaLarga('2026-03-31') === '31 de marzo de 2026');
  const r = (code: string, name: string, total: number) => ({ code, name, total, accounts: [{ code: code + '1', name: name + ' CTA', balance: total }] });
  const d: any = {
    activosCorrientes: [r('1101', 'Efectivo', 100), r('1102', 'Deudores', 0)], activosNoCorrientes: [], totalActivosCorrientes: 100, totalActivosNoCorrientes: 0, totalActivos: 100,
    pasivosCorrientes: [r('2101', 'Proveedores', 30)], pasivosNoCorrientes: [], totalPasivosCorrientes: 30, totalPasivosNoCorrientes: 0, totalPasivos: 30,
    patrimonioRubros: [r('2301', 'Capital', 50)], resultadoEjercicio: 20, totalPatrimonioNeto: 70, totalPasivoMasPatrimonio: 100,
  };
  const f = F.filasESF(d, { detalleCuentas: false, codigos: false });
  ok('EEFF: rubro sin saldo no se muestra', !f.some(x => x.texto === 'Deudores'));
  ok('EEFF: orden NIC 1 (activos, luego patrimonio y pasivos)', f.findIndex(x => x.texto === 'TOTAL ACTIVOS') < f.findIndex(x => x.texto === 'PATRIMONIO Y PASIVOS'));
  ok('EEFF: resultado del ejercicio dentro del patrimonio', f.some(x => x.texto === 'Ganancia del ejercicio' && x.monto === 20));
  ok('EEFF: detalle por cuenta opcional', F.filasESF(d, { detalleCuentas: true, codigos: false }).some(x => x.tipo === 'cuenta'));
  const rr = (t: number) => ({ total: t, accounts: [] });
  const er: any = { rubros: { ingresosOperacionales: rr(1000), costosVentas: rr(600), gastosRemuneraciones: rr(0), gastosAdministracion: rr(100), depreciacionAmort: rr(0), ingresosFinancieros: rr(0), costosFinancieros: rr(50), otrosIngresosOp: rr(0), otrosGastosNoOp: rr(0), impuestoRenta: rr(0) },
    totals: { grossMargin: 400, operatingResult: 300, profitBeforeTax: 250, netIncome: 250 } };
  const fe = F.filasER(er, { detalleCuentas: false, codigos: false });
  ok('EEFF: costos restan (paréntesis)', fe.find(x => x.texto === 'Costo de ventas')?.monto === -600);
  ok('EEFF: suma de líneas = ganancia', fe.filter(x => x.tipo === 'rubro').reduce((s, x) => s + (x.monto || 0), 0) === 250 && fe[fe.length - 1].monto === 250);
}

// ── Vitrina de informes ──
{
  const V = await import('../src/utils/vitrinaInformes');
  const K = await import('../src/utils/kpiEngine');
  ok('Vitrina: ids únicos', new Set(V.CATALOGO_VITRINA.map(i => i.id)).size === V.CATALOGO_VITRINA.length);
  ok('Vitrina: incluye todos los KPI', K.KPI_CATALOGO.every(k => V.VITRINA_POR_ID.has('kpi:' + k.id)));
  ok('Vitrina: hay números, gráficos, tablas y mapa', ['Número', 'Gráfico', 'Tabla', 'Mapa'].every(f => V.CATALOGO_VITRINA.some(i => i.formato === f)));
  const accs: any[] = [
    { id: 'v', code: '3101001', name: 'VENTAS', type: 'Ingreso', isImputable: true },
    { id: 'c', code: '1101001', name: 'CAJA', type: 'Activo', isImputable: true },
  ];
  const vch = (id: string, date: string, monto: number, extra: any = {}) => ({ id, date, status: 'Contabilizado', lines: [{ accountId: 'c', debit: monto, credit: 0 }, { accountId: 'v', debit: 0, credit: monto }], ...extra });
  const vs: any[] = [vch('1', '2026-01-10', 1000), vch('2', '2026-02-10', 500), vch('3', '2026-02-11', 999, { status: 'Anulado' }),
    { id: '4', date: '2026-12-31', status: 'Contabilizado', origin: 'CIERRE_ANIO', lines: [{ accountId: 'v', debit: 1500, credit: 0 }] }];
  const m = V.mensualPorRubroER(vs, accs, 2026);
  ok('Vitrina: ventas mensuales sin anulados ni cierre', m.INGRESOS_ORD[0] === 1000 && m.INGRESOS_ORD[1] === 500 && m.INGRESOS_ORD[11] === 0);
  const rcv: any[] = [
    { tipoRegistro: 'Venta', period: '2026-01', tipoDoc: '33', rutEmisor: '76.111.111-1', rutReceptor: '77.222.222-2', razonSocialReceptor: 'CLIENTE A', montoNeto: 1000, montoExento: 0, montoTotal: 1190, montoIva: 190 },
    { tipoRegistro: 'Venta', period: '2026-01', tipoDoc: '61', rutEmisor: '76.111.111-1', rutReceptor: '77.222.222-2', razonSocialReceptor: 'CLIENTE A', montoNeto: 200, montoExento: 0, montoTotal: 238, montoIva: 38 },
  ];
  const ctx = V.prepararContexto({ company: { rut: '76.111.111-1' }, vouchers: vs, accounts: accs, rcv, auxiliaries: [], year: 2026, mes: 3 });
  const top = V.calcularInforme(V.VITRINA_POR_ID.get('ing:top_clientes')!, ctx);
  ok('Vitrina: ranking de clientes resta NC', top.tipo === 'tabla' && top.filas[0][1] === 800);
  const mapa0 = V.calcularInforme(V.VITRINA_POR_ID.get('ing:mapa_regiones')!, ctx);
  ok('Vitrina: mapa sin región no inventa', mapa0.tipo === 'sinDatos');
  const ctx2 = V.prepararContexto({ company: { rut: '76.111.111-1' }, vouchers: vs, accounts: accs, rcv, auxiliaries: [{ id: 'a', rut: '77222222-2', name: 'CLIENTE A', region: 13 } as any], year: 2026, mes: 3 });
  const mapa = V.calcularInforme(V.VITRINA_POR_ID.get('ing:mapa_regiones')!, ctx2);
  ok('Vitrina: mapa por región', mapa.tipo === 'mapa' && mapa.regiones.find(r => r.nombre === 'Metropolitana')?.valor === 800);
  const ventas = V.calcularInforme(V.VITRINA_POR_ID.get('ing:mensual')!, ctx);
  ok('Vitrina: gráfico hasta el mes de corte', ventas.tipo === 'serie' && ventas.etiquetas.length === 3);
}

// ── DDJJ 1887 / 1879 ──
{
  const D = await import('../src/utils/ddjjRenta');
  const ipc: Record<string, number> = { '2026-10': 0.5, '2026-11': 0.2 };
  const fIncompleto = D.factoresDesdeIpc(2026, p => ipc[p]);
  ok('DDJJ: sin IPC de un mes el factor queda vacío (no se inventa)', fIncompleto[0] === null && fIncompleto[11] === 1);
  ok('DDJJ: factor de octubre = IPC oct y nov', fIncompleto[9] === Math.round(1.005 * 1.002 * 1000) / 1000 && fIncompleto[10] === 1.002);
  const todos: Record<string, number> = {}; for (let m = 1; m <= 11; m++) todos[`2026-${String(m).padStart(2, '0')}`] = 0.3;
  const f = D.factoresDesdeIpc(2026, p => todos[p]);
  ok('DDJJ: factores completos', D.factoresCompletos(f) && f[0]! > f[10]!);
  const slip = (mes: number, extra: any = {}) => ({ employeeRut: '12.345.678-5', employeeName: 'JUAN', period: `2026-${String(mes).padStart(2, '0')}`, year: 2026, month: mes, estado: 'APROBADA', rentaAfectaImpuesto: 1000000, impuestoUnicoSegundaCategoria: 20000, totalHaberesNoImponibles: 50000, totalDescuentosPrevisionales: 200000, totalAportesPatronales: 40000, totalHaberesImponibles: 1200000, ...extra });
  const emp: any = { rut: '12345678-5', name: 'JUAN PEREZ', isPartTime: false, contractStatus: 'TERMINADO', terminationDate: '2026-11-30' };
  const r = D.calcularDj1887([slip(10), slip(11), slip(12, { estado: 'BORRADOR' })] as any, [emp], 2026, f);
  ok('DDJJ 1887: borradores fuera', r.filas[0].sinActualizar.rentaNeta === 2000000 && r.avisos.some(a => a.includes('borrador')));
  ok('DDJJ 1887: renta actualizada con factor del mes', r.filas[0].rentaNeta === Math.round(1000000 * f[9]! + 1000000 * f[10]!));
  ok('DDJJ 1887: letras C por mes con renta', r.filas[0].marcas[10] === 'C' && r.filas[0].marcas[9] === 'C' && r.filas[0].marcas[0] === '');
  const rcv: any[] = [
    { tipoRegistro: 'Honorarios', period: '2026-03', rutEmisor: '9.876.543-3', razonSocialEmisor: 'ANA', montoNeto: 100000, montoIva: 15250 },
    { tipoRegistro: 'Honorarios', period: '2026-04', rutEmisor: '9.876.543-3', razonSocialEmisor: 'ANA', montoNeto: 100000, montoIva: 0 },
  ];
  const h = D.calcularDj1879(rcv, 2026, f);
  ok('DDJJ 1879: retención actualizada y mes marcado', h.filas.length === 1 && h.filas[0].retencionActualizada === Math.round(15250 * f[2]!) && h.filas[0].meses[2] && !h.filas[0].meses[3]);
}

// ── Motor de DDJJ (src/ddjj), con datos ficticios ──
{
  const M = await import('../src/ddjj');
  const fs = await import('fs');
  const fac = [1.04, 1.035, 1.03, 1.025, 1.02, 1.018, 1.015, 1.01, 1.008, 1.005, 1.002, 1];
  const dv = (n: number) => '0123456789K'.split('').find(d => M.rutValido(`${n}-${d}`))!;
  const mes = (m: number, x: any = {}) => ({ mes: m, rentaNeta: 1000000, impuestoUnico: 4000, mayorRetencion: 0, noGravada: 80000, exenta: 0, zonaExtrema: 0, cotizacionesTrabajador: 200000, aportesEmpleador: 50000, imponible: 1200000, jornada: 'COMPLETA' as const, ...x });
  const tr = (n: number, meses: any[], x: any = {}) => ({ rut: `${n}-${dv(n)}`, nombre: `FICTICIO ${n}`, meses, ...x });
  const cod = (r: any) => r.observaciones.map((o: any) => o.codigo);
  ok('Motor DDJJ: dígito verificador', M.rutValido('12.345.678-5') && !M.rutValido('12.345.678-4') && M.rutValido('6-K') && !M.rutValido(''));
  const r = M.calcular1887([tr(20000002, [mes(1), mes(12)]), tr(10000001, [mes(3, { jornada: 'PARCIAL', zonaExtrema: 50000 })])], 2026, fac);
  ok('Motor 1887: actualiza cada mes, ordena por RUT y numera', r.filas[0].rut.startsWith('10000001') && r.filas[1].certificado === 2 && r.filas[1].actualizado.rentaNeta === 2040000 && r.filas[1].sinActualizar.rentaNeta === 2000000);
  ok('Motor 1887: ingreso mensual = renta neta + zona extrema, sin actualizar; letras por jornada', r.filas[0].ingresoMensual[2] === 1050000 && r.filas[0].letras[2] === 'P' && r.filas[1].letras[0] === 'C' && r.filas[1].letras[1] === '');
  ok('Motor 1887: totales = suma de las filas', r.totalActualizado.rentaNeta === 2040000 + 1030000 && r.totalSinActualizar.imponible === 3600000);
  ok('Motor 1887: recontratado queda en una sola fila', M.calcular1887([tr(10000001, [mes(1)]), tr(10000001, [mes(5)])], 2026, fac).filas.length === 1);
  ok('Motor 1887: dato desconocido queda pendiente, no en cero', ['EXENTA', 'ZONA_EXTREMA', 'SIN_JORNADA', 'AGRICOLAS', 'ACCESORIAS', 'FACTORES'].every(c => cod(M.calcular1887([tr(1, [mes(1, { exenta: undefined, zonaExtrema: undefined, jornada: undefined })])], 2026, fac)).includes(c)));
  const todo = { accesorias: false, agricolas: false, factoresConfirmados: true };
  const fq = M.calcular1887([tr(1, [mes(1), mes(2)], { terminos: [{ mes: 2, finiquitado: true, noGravada: 3000000, renta: 100000 }] })], 2026, fac, todo);
  ok('Motor 1887: finiquitado lleva F y suma sus montos en el mes', fq.filas[0].letras.slice(0, 3).join('') === 'CF' && fq.totalSinActualizar.noGravada === 3160000 && fq.filas[0].ingresoMensual[1] === 1100000 && fq.lista);
  ok('Motor 1887: término sin respuesta o sin montos queda pendiente; sin finiquito no lleva F', cod(M.calcular1887([tr(1, [mes(1)], { terminos: [{ mes: 1 }] })], 2026, fac, todo)).join() === 'TERMINO' && cod(M.calcular1887([tr(1, [mes(1)], { terminos: [{ mes: 1, finiquitado: true }] })], 2026, fac, todo)).join() === 'FINIQUITO' && M.calcular1887([tr(1, [mes(1)], { terminos: [{ mes: 1, finiquitado: false }] })], 2026, fac, todo).filas[0].letras[0] === 'C');
  const so = M.calcular1887([tr(1, [mes(12, { colacionMovilizacion: 60000 })], { sueldoEmpresarial: true })], 2026, fac, todo);
  ok('Motor 1887: sueldo empresarial lleva colación y movilización a renta neta (C3)', so.totalActualizado.rentaNeta === 1060000 && so.totalActualizado.noGravada === 20000 && so.filas[0].ingresoMensual[11] === 1060000 && M.calcular1887([tr(1, [mes(12, { colacionMovilizacion: 60000 })])], 2026, fac).totalActualizado.noGravada === 80000);
  ok('Motor 1887: leyes sociales, imponible actualizada y totales mensuales', r.leyesSociales === 750000 && r.imponibleActualizada === Math.round(1200000 * (1.04 + 1 + 1.03)) && r.ingresoMensualTotal[2] === 1050000);
  ok('Motor 1887: columnas en el orden del formulario 2027', M.versionDe(2027).columnas['1887'].length === 33 && M.columnas1887(r.filas[0], 2027).every(x => x !== undefined) && M.columnas1887(r.filas[0], 2027)[8 + 2] === 'P' && M.columnas1887(r.filas[0], 2027)[21 + 2] === 1050000);
  ok('Motor 1887: mes sin factor, RUT malo, decimales y negativos son error', cod(M.calcular1887([tr(1, [mes(1)])], 2026, [null, ...fac.slice(1)])).includes('FACTOR_FALTA') && cod(M.calcular1887([{ rut: '1-1', nombre: 'X', meses: [mes(1)] }], 2026, fac)).includes('RUT') && [1.5, -1, NaN].every(n => cod(M.calcular1887([tr(1, [mes(1, { rentaNeta: n })])], 2026, fac)).includes('MONTO')));
  const pg = (n: number, m: number, bruto: number, retencion: number, tipo: any = 'HONORARIO') => ({ rut: `${n}-${dv(n)}`, nombre: `FICTICIO ${n}`, mes: m, bruto, retencion, tipo });
  const h = M.calcular1879([pg(5, 1, 1000000, 152500), pg(5, 12, 1000000, 152500), pg(5, 2, 1000000, 100000, 'DIRECTOR_10'), pg(8, 12, 1000000, 350000, 'DIRECTOR_35'), pg(9, 12, 700000, 0, 'ISLA_PASCUA'), pg(7, 3, 500000, 0)], 2026, fac, { factoresConfirmados: true });
  ok('Motor 1879: una línea por RUT con honorarios, directores 10%, 35% e Isla de Pascua', h.filas.length === 3 && h.filas[0].actualizado.honorarios === 311100 && h.filas[0].actualizado.directores10 === 103500 && h.totalActualizado.directores35 === 350000 && h.totalActualizado.islaPascua === 700000 && h.honorariosSinActualizar === 4700000 && h.filas[2].meses[11] && cod(h).join() === 'SIN_RETENCION' && h.lista);
  ok('Motor 1879: retención fuera de tasa se avisa y no se corrige; sin tipo queda pendiente', (() => { const x = M.calcular1879([{ ...pg(5, 12, 1000000, 145000), tipo: undefined }], 2026, fac); return ['TASA', 'TIPO', 'ISLA_PASCUA'].every(c => cod(x).includes(c)) && x.filas[0].actualizado.honorarios === 145000 && !x.lista; })());
  ok('Motor 1879: columnas en el orden del formulario 2027', M.versionDe(2027).columnas['1879'].join() === 'C0,C2,C3,C4,C5,C12,C13,C14,C15,C16,C17,C18,C19,C20,C21,C22,C23,C25,C11' && M.columnas1879(h.filas[0], 2027).every(x => x !== undefined));
  ok('Motor DDJJ: sin estructura oficial no hay archivo', !!M.motivoSinArchivo(2027, '1887') && !!M.motivoSinArchivo(2027, '1879'));
  const dec = { rut: '97030000-7', razonSocial: 'Comercial Ñandú & Cía. Ltda.', direccion: 'Av. Ficción 123', comuna: 'Ñuñoa', correo: 'prueba@ejemplo.cl', telefono: '+56 9 1234 5678', rutRepresentante: '12345678-5' };
  const cer = { codigoEmpresa: '99', numeroCliente: 1, numeroVersion: 1 };
  const a87 = M.archivo1887(fq, dec, { certificacion: cer, correlativo: 1 }), a79 = M.archivo1879(h, dec, { certificacion: cer, correlativo: 2 });
  const en = (x: string, d: number, h2: number) => x.slice(d - 1, h2);
  ok('Archivo 1887: nombre, 7 registros de 323 caracteres y orden de tipos', a87.nombre === '97030000.887' && a87.registros.every(x => x.length === 323) && a87.registros.map(x => x[0] + (x[0] === '1' || x[0] === '3' ? x[1] : '')).join() === '0,11,12,13,2,31,32');
  ok('Archivo 1887: folio, RUT, montos, letras y totales en su posición oficial', en(a87.registros[0], 54, 60) === '9970301' && en(a87.registros[1], 52, 81) === 'COMERCIAL NANDU CIA. LTDA.'.padEnd(30) && en(a87.registros[4], 24, 32) === '00000001' + dv(1) && Number(en(a87.registros[4], 33, 44)) === fq.filas[0].actualizado.rentaNeta && en(a87.registros[4], 105, 116) === 'CF          ' && Number(en(a87.registros[4], 136, 147)) === 1100000 && Number(en(a87.registros[5], 69, 83)) === 3160000 && Number(en(a87.registros[5], 159, 173)) === 1100000 && en(a87.registros[6], 93, 117) === '0000001' + '00' + '   ' + '0000' + '123456785');
  ok('Archivo 1879: rectificatoria con folio siguiente, año con 00 y totales en su posición', a79.nombre === '97030000.879' && a79.registros.every(x => x.length === 204) && en(a79.registros[1], 3, 21) === '2027001879I9970302R' && en(a79.registros[1], 22, 38) === '970300007M9970301' && en(a79.registros[1], 175, 185) === '56912345678' && Number(en(a79.registros[2], 33, 44)) === 311100 && en(a79.registros[2], 69, 80) === 'XX         X' && Number(en(a79.registros.at(-1)!, 97, 114)) === 4700000 && en(a79.registros.at(-1)!, 124, 132) === '123456785');
  const falla = (f: () => unknown) => { try { f(); return false; } catch { return true; } };
  ok('Archivo DDJJ: no sale con pendientes, sin datos de la empresa, sin código del SII ni con RUT corto', falla(() => M.archivo1887(r, dec, { certificacion: cer, correlativo: 1 })) && falla(() => M.archivo1887(fq, { ...dec, comuna: '' }, { certificacion: cer, correlativo: 1 })) && falla(() => M.archivo1887(fq, dec, { certificacion: { ...cer, codigoEmpresa: '' }, correlativo: 1 })) && falla(() => M.archivo1887(fq, { ...dec, rut: '6-K' }, { certificacion: cer, correlativo: 1 })));
  ok('Validaciones SII: RUT de empresa, 43%, mayor retención, renta cero y RUT propio', cod(M.calcular1887([tr(76000000, [mes(1)])], 2026, fac, todo)).includes('H2989') && cod(M.calcular1887([tr(1, [mes(1, { impuestoUnico: 450000 })])], 2026, fac, todo)).includes('H3093') && cod(M.calcular1887([tr(1, [mes(1, { mayorRetencion: 999999 })])], 2026, fac, todo)).includes('H238') && cod(M.calcular1887([tr(1, [mes(1, { rentaNeta: 0, impuestoUnico: 0 })])], 2026, fac, todo)).includes('RENTA_CERO') && cod(M.calcular1879([pg(5, 1, 1000000, 152500)], 2026, fac, { rutDeclarante: `5-${dv(5)}` })).includes('H2212'));
  const pr = (x: any = {}) => ({ etiqueta: 'Local', manzana: 123, predio: 45, comuna: 98, arrendadores: [{ rut: '12345678-5' }], montos: [100000, ...new Array(10).fill(null), 200000], amoblado: 1, destino: 2, naturaleza: 2, ...x });
  const oa = { tipoDeclarante: 'A' as const, factoresConfirmados: true, rutDeclarante: '97030000-7' };
  const d1 = M.calcular1835([pr()], 2026, fac, oa);
  ok('Motor 1835: actualiza cada mes y marca X solo en los meses arrendados', d1.lista && d1.filas[0].monto === 304000 && d1.filas[0].montoSinActualizar === 300000 && d1.filas[0].letras.join('') === 'XX' && d1.filas[0].comunaNombre === 'SAN BERNARDO');
  const d2 = M.calcular1835([pr({ arrendadores: [{ rut: '12345678-5' }, { rut: `5-${dv(5)}` }] })], 2026, fac, oa);
  ok('Motor 1835: varios arrendadores van en líneas separadas por el monto completo', d2.filas.length === 2 && d2.filas[1].monto === 304000 && d2.total === 608000 && d2.filas[1].numero === 2);
  const d3 = M.calcular1835([pr({ arrendatario: '44.444.446-0', administra: true, mesFirma: 2 })], 2026, fac, { ...oa, tipoDeclarante: 'C' });
  ok('Motor 1835: corredor con A al administrar, S al firmar y arrendatario extranjero', d3.lista && d3.filas[0].letras.slice(0, 2).join('') === 'AS' && d3.filas[0].letras[11] === 'A' && d3.filas[0].arrendatario === '44444446-0');
  ok('Motor 1835: pide lo que falta y valida como el SII', ['ROL', 'H540', 'H596', 'H541', 'H1895', 'H604'].every(c => cod(M.calcular1835([{ etiqueta: 'X', arrendadores: [], montos: new Array(12).fill(50000) }], 2026, fac, oa)).includes(c)) && cod(M.calcular1835([pr()], 2026, fac)).includes('H621') && cod(M.calcular1835([pr({ predio: 1000 })], 2026, fac, oa)).includes('H539') && cod(M.calcular1835([pr({ montos: [10000, ...new Array(11).fill(null)] })], 2026, fac, oa)).includes('H537') && cod(M.calcular1835([pr({ arrendadores: [{ rut: '97030000-7' }] })], 2026, fac, oa)).includes('H536') && cod(M.calcular1835([pr()], 2026, [null, ...fac.slice(1)], oa)).includes('FACTOR_FALTA'));
  ok('Motor 1835: propiedad sin arriendo en el año no se informa', (() => { const x = M.calcular1835([pr({ montos: new Array(12).fill(null) })], 2026, fac, oa); return !x.filas.length && !x.observaciones.length && !x.lista; })());
  const a35 = M.archivo1835(d1, dec, { certificacion: cer, correlativo: 1 }), a35c = M.archivo1835(d3, dec, { certificacion: cer, correlativo: 2 });
  ok('Archivo 1835: 5 registros de 111 caracteres con cada dato en su posición', a35.nombre === '97030000.835' && a35.registros.length === 5 && a35.registros.every(x => x.length === 111) && en(a35.registros[3], 24, 50) === 'A00123045098SAN BERNARDO   ' && en(a35.registros[3], 51, 68) === '123456785         ' && Number(en(a35.registros[3], 69, 83)) === 304000 && en(a35.registros[3], 84, 99) === 'X          X12 2' && Number(en(a35.registros[4], 30, 47)) === 304000 && en(a35.registros[4], 57, 65) === '123456785');
  ok('Archivo 1835: corredor con arrendatario y rectificatoria con folio anterior I', en(a35c.registros[3], 60, 68) === '444444460' && en(a35c.registros[1], 29, 36) === 'I9970301');
  const Ar = await import('../src/utils/arriendos');
  const vo = (n: number, date: string, lines: any[], x: any = {}) => ({ voucherNumber: n, date, lines, ...x });
  const gl = (d: number, rut?: string) => ({ accountId: 'g', debit: d > 0 ? d : 0, credit: d < 0 ? -d : 0, auxiliaryRut: rut }), pl = (rut: string) => ({ accountId: 'p', debit: 0, credit: 1, auxiliaryRut: rut });
  const ac = Ar.arriendoContabilizado([vo(1, '2026-01-05', [gl(500), pl('12.345.678-5')]), vo(2, '2026-01-20', [gl(-100, '12345678-5')]), vo(3, '2026-02-05', [gl(700), pl('12345678-5'), pl(`5-${dv(5)}`)]), vo(4, '2026-03-05', [gl(900), pl('12345678-5')], { status: 'Anulado' }), vo(5, '2026-12-31', [gl(-400, '12345678-5')], { origin: 'CIERRE_ANIO' }), vo(6, '2025-01-05', [gl(1), pl('12345678-5')])] as any, { cuentaId: 'g', reconoce: 'RUT', desfase: 0 }, '12345678-5', 2026);
  ok('Arriendos desde la contabilidad: neto por mes, sin anulados, cierre ni comprobantes con varios RUT', ac.montos[0] === 400 && ac.montos.slice(1).every(x => x === null) && ac.comprobantes.join() === '1,2' && ac.conVariosRut.join() === '3');
  const cen = Ar.arriendoContabilizado([vo(1, '2026-01-31', [{ ...gl(500), costCenter: 'L1' }, { ...gl(900), costCenter: 'L2' }]), vo(2, '2027-01-03', [{ ...gl(600), costCenter: 'L1' }])] as any, { cuentaId: 'g', reconoce: 'CENTRO', centro: 'L1', desfase: -1 }, '', 2026);
  ok('Arriendos: por centro de costo y con el mes anterior, también al cruzar el año', cen.montos[11] === 600 && cen.montos.slice(0, 11).every(x => x === null));
  const con = Ar.arriendoPorContrato({ inicio: '2026-03-15', termino: '2026-05-31', moneda: 'UF', monto: 10.5, diaPago: 31 }, 2026, f => (f === '2026-03-31' ? 40000 : f === '2026-04-30' ? 41000 : 0));
  ok('Arriendos por contrato: respeta vigencia, fin de mes y no inventa la UF', con.montos[1] === null && con.montos[2] === 420000 && con.montos[3] === 430500 && con.montos[4] === null && con.sinUf.join() === '5');
  // DJ 1948
  let sem48 = 11;
  const R = (n: number) => `${n}-${dv(n)}`;
  const u = new Array(12).fill(1), o3: any = { regimen: '14D3', porAcciones: false, sinCreditos2016: true, sinExcesosPrevios: true, factoresConfirmados: true };
  const sd = { ...M.SALDOS_VACIOS, tasaIdpc: 12.5 };
  const rt = (fecha: string, n: number, monto: number) => ({ fecha, rut: R(n), monto, origen: 'comprobante 1' });
  const w = M.calcular1948([rt('2026-06-10', 1, 700000), rt('2026-03-10', 2, 700000)], [], 2026, u, { ...o3, saldos: { ...sd, rai: 1000000, C16: 300000, sacSin: 50000, sacCon: 500000 } });
  ok('Motor 1948: imputa por fecha RAI, luego no renta, y el exceso queda afecto', w.lista && w.filas[0].fecha === '2026-03-10' && w.filas[0].v.C5 === 700000 && w.filas[0].v.C19 === 50000 && w.filas[0].v.C20 === 50000 && w.filas[1].v.C16 === 300000 && w.filas[1].v.C5 === 400000 && w.filas[1].v.C20 === 57143 && cod(w).join() === 'EXCESO');
  const ge = M.calcular1948([rt('2026-06-10', 1, 1000000)], [], 2026, u, { ...o3, regimen: '14A', saldos: { ...sd, rai: 600000, ddan: 400000, sacCon: 73973, tasaIdpc: 27 } });
  ok('Motor 1948: 14 A usa DDAN, crédito con restitución, y sin SAC suficiente separa C5 y C8', ge.filas[0].v.C22 === 73973 && Math.abs(ge.filas[0].v.C5 - 200000) <= 1 && ge.filas[0].v.C5 + ge.filas[0].v.C8 === 1000000 && !ge.filas[0].v.C20);
  const spa = M.calcular1948([], [{ rut: R(1), acciones: 60 }, { rut: R(2), acciones: 40 }], 2026, u, { ...o3, porAcciones: true });
  ok('Motor 1948: la sociedad por acciones declara sus accionistas aunque no reparta dividendos', spa.lista && spa.filas.length === 2 && spa.acciones === 100 && !spa.filas[0].fecha);
  const dv2 = M.calcular1948([rt('2026-02-01', 1, 10), rt('2026-09-01', 1, 10)], [{ rut: R(1), acciones: 60 }], 2026, u, { ...o3, porAcciones: true, saldos: sd });
  ok('Motor 1948: las acciones van una sola vez por accionista y el certificado es uno', dv2.acciones === 60 && dv2.filas[0].acciones === 0 && dv2.filas.every(f => f.certificado === 1));
  ok('Motor 1948: lo que falta queda pendiente', ['SIN_RUT', 'TIPO_SOCIEDAD', 'SALDOS', 'CREDITOS_2016', 'EXCESOS', 'FACTORES'].every(c => cod(M.calcular1948([{ fecha: '2026-01-01', rut: '', monto: 5 }, rt('2026-01-01', 1, 5)], [], 2026, u, { regimen: '14D3' })).includes(c)) && !M.calcular1948([], [], 2026, u, o3).corresponde);
  let cuadra = true;
  for (let c = 0; c < 400; c++) {
    const z = (n: number) => { sem48 = (sem48 * 16807) % 2147483647; return sem48 % n; };
    const ms = Array.from({ length: 1 + z(8) }, () => rt(`2026-0${1 + z(9)}-0${1 + z(3)}`, 1 + z(4), 1 + z(3000000)));
    const x = M.calcular1948(ms, [], 2026, fac, { ...o3, regimen: c % 2 ? '14A' : '14D3', saldos: { C9: z(99999), C12: z(99999), C13: z(99999), rai: z(4000000), ddan: z(999999), C10: z(9999), C11: z(9999), C15: z(99999), C16: z(999999), C32: z(99999), sacSin: z(200000), sacCon: z(400000), tasaIdpc: c % 2 ? 27 : 12.5 } });
    const t = (c % 2 ? 27 / 73 : 12.5 / 87.5);
    if (x.filas.some(f => [...Array.from({ length: 12 }, (_, i) => `C${5 + i}`), 'C32'].reduce((a, k) => a + f.v[k], 0) !== f.actualizado || Object.values(f.v).some(y => y < 0 || !Number.isInteger(y)))) cuadra = false;
    if (Math.abs(x.totales.C5 * t - (x.totales.C19 + x.totales.C20 + x.totales.C21 + x.totales.C22)) > x.filas.length + 1) cuadra = false;
  }
  ok('Motor 1948: 400 casos al azar cuadran al peso por línea y el crédito corresponde a la tasa', cuadra);
  const a48 = M.archivo1948(w, { ...dec, rutElaborador: '12345678-5' }, { certificacion: cer, correlativo: 1 });
  ok('Archivo 1948: 5 registros de 658 caracteres con fecha, RUT, montos y totales en su posición', a48.registros.length === 5 && a48.registros.every(x => x.length === 658) && en(a48.registros[2], 24, 42) === '1100320260000000' + `2${dv(2)}0` && Number(en(a48.registros[2], 58, 75)) === 700000 && Number(en(a48.registros[3], 256, 273)) === 300000 && Number(en(a48.registros[4], 42, 61)) === 1100000 && Number(en(a48.registros[4], 342, 361)) === 107143 && en(a48.registros[4], 650, 658) === '123456785');
  // CSV del Importador de Datos, DJ 1909 y DJ 1947
  const x35: any = { at: 2027, lista: true, filas: [{ manzana: 123, predio: 45, comuna: 301, comunaNombre: 'Ñuñoa', arrendador: '12345678-5', arrendatario: '', monto: 6060000, letras: ['X', ...new Array(11).fill('')], amoblado: 1, destino: 2, naturaleza: 2, dfl2: false }] };
  ok('CSV 1835: 25 columnas, meses vacíos en blanco y lo demás con cero', M.csv1835(x35).contenido === '123;45;301;NUNOA;12345678;5;0;0;6060000;X;;;;;;;;;;;;1;2;0;2\r\n' && M.csvHabilitado(2027, '1947') && !M.csvHabilitado(2027, '1887') && !M.csvHabilitado(2028, '1835'));
  const v48 = M.csv1948(w).contenido.split('\r\n'), c48 = v48[0].split(';');
  ok('CSV 1948: 38 columnas, sin encabezado, fecha DDMMAAAA y sección C vacía', c48.length === 38 && c48[0] === '1' && c48[1] === '10032026' && c48[2] === '2' && c48[6] === '700000' && c48[34] === '1' && c48.slice(35).join('') === '' && v48.length === 3 && v48[2] === '');
  const des = (u: any) => M.beneficioDeUso({ rut: R(1), ...u });
  ok('1909: beneficio mínimo por uso de bienes', des({ clase: 'AUTO', valor: 10000000, depreciacion: 1000000, meses: 6 }) === 1000000 && des({ clase: 'AUTO', valor: 1000000, depreciacion: 900000, meses: 12, pagado: 100000 }) === 800000 && des({ clase: 'RAIZ', valor: 50000000, depreciacion: 99999999, meses: 12 }) === 5500000 && des({ clase: 'GARANTIA', valor: 70 }) === 70 && des({ clase: 'OTRO', valor: 100, meses: 12, pagado: 500 }) === 0);
  const be = [{ rut: R(2), nombre: 'DOS', tipo: 'PN' as const }, { rut: R(1), tipo: 'JE' as const }];
  const n9 = M.calcular1909([{ rut: R(2), monto: 100 }, { rut: R(2), monto: 50 }], [{ rut: R(1), clase: 'RAIZ', valor: 1000, meses: 12 }], be, 2026, true);
  ok('Motor 1909: una línea por beneficiario, ordenada y con totales', n9.lista && n9.filas.length === 2 && n9.filas[0].v.C6 === 110 && n9.filas[1].v.C4 === 150 && n9.totales.C4 === 150);
  ok('Motor 1909: gasto sin revisar y tipo faltante quedan pendientes', ['SIN_BENEFICIARIO', 'H1699', 'OTROS_BENEFICIOS'].every(c => cod(M.calcular1909([{ rut: '', monto: 5 }, { rut: R(1), monto: 5 }], [], [], 2026)).includes(c)));
  const c09 = M.csv1909(n9).contenido.split('\r\n')[0].split(';');
  const a09 = M.archivo1909(n9, dec, { certificacion: cer, correlativo: 1 });
  ok('CSV y archivo 1909 según formato', c09.join(';') === `1;${dv(1)};0;0;JE;0;0;110;0;0;0;1` && a09.registros.every(x => x.length === 204) && en(a09.registros[3], 42, 58) === 'PN000000000000150' && Number(en(a09.registros[4], 34, 51)) === 150);
  const tt = { ...M.TOTALES_1947_VACIOS, C3: 1000, C7: 100, C14: 10 };
  const p47 = [{ rut: R(1), porcentaje: 33.33 }, { rut: R(2), porcentaje: 33.33 }, { rut: R(3), porcentaje: 33.34 }];
  const n7 = M.calcular1947(p47, tt, [{ rut: R(2), monto: 77 }], 2026, '76000000-0');
  ok('Motor 1947: reparte por participación, cuadra al peso y los retiros van a quien los recibió', n7.lista && n7.totales.C3 === 1000 && n7.totales.C7 === 100 && n7.totales.C14 === 10 && n7.filas[1].v.C5 === 77 && n7.filas[0].v.C3 === 333 && n7.filas[2].v.C3 === 334);
  ok('Motor 1947: participación incompleta, retiro ajeno y empresario individual', cod(M.calcular1947([{ rut: R(1), porcentaje: 50 }], tt, [{ rut: R(9), monto: 1 }], 2026, '76000000-0')).filter(c => c === 'SUMA' || c === 'RETIRO_AJENO').length === 2 && cod(M.calcular1947([{ rut: R(1), porcentaje: 100 }], tt, [], 2026, '12345678-5')).includes('H2992') && !M.calcular1947(p47, M.TOTALES_1947_VACIOS, [], 2026, '76000000-0').corresponde);
  const a47 = M.archivo1947(n7, dec, { certificacion: cer, correlativo: 1 });
  ok('CSV y archivo 1947 según formato', M.csv1947(n7).contenido.split('\r\n')[1] === `2;${dv(2)};333;0;77;0;33;0;0;0;0;0;${n7.filas[1].v.C14};2` && a47.registros.every(x => x.length === 271) && Number(en(a47.registros[5], 34, 53)) === 1000 && Number(en(a47.registros[5], 234, 253)) === 10);
  // DJ 1943 y reforma tributaria
  const N = await import('../src/utils/normativaRenta');
  const serie = (r: any) => [2023, 2024, 2026, 2027, 2028, 2029, 2035].map(a => N.tasaIdpc(r, a)).join();
  ok('Tasas de Primera Categoría por año y régimen (Leyes 21.755, 21.850 y 21.866)', serie('14A') === '27,27,27,25.5,24,23,23' && serie('14B') === '25,25,25,25,24,23,23' && serie('14D3') === '10,12.5,12.5,12.5,15,23,23');
  ok('Restitución según el año del crédito y rebaja de PPM', [2026, 2027, 2028, 2029].map(N.restitucionCredito).join() === '35,30,20,0' && [2026, 2027, 2028, 2029, 2030].map(N.rebajaPpmEneroMarzo).join() === '0,5.56,5.88,4.17,0');
  const Pp = await import('../src/utils/f29Ppm');
  ok('PPM: avisa la rebaja de enero a marzo en 14 A y baja Pro Pyme desde 2029', Pp.tasaPpmSugerida('14_A_SEMI_INTEGRADO', 2027).nota.includes('5,56%') && !Pp.tasaPpmSugerida('14_A_SEMI_INTEGRADO', 2026).nota.includes('Enero') && Pp.tasaPpmSugerida('14_D3_PROPYME_GENERAL', 2029).tasa === 0.23);
  const Ra = await import('../src/utils/rentaAnual');
  ok('Renta: la hoja nueva usa la tasa del año que se está viendo', Ra.hojaInicial('14_A_SEMI_INTEGRADO', {} as any, 2027).tasaIdpc === 25.5 && Ra.hojaInicial('14_D3_PROPYME_GENERAL', {} as any, 2024).tasaIdpc === 12.5 && Ra.tasaIdpcSugerida('14_D8_PROPYME_TRANSPARENTE', 2027) === 0);
  const pr43 = [{ rut: R(1), porcentaje: 60 }, { rut: R(2), porcentaje: 40 }];
  const n3 = M.calcular1943({ presunta: true, actividades: [{ clase: 'AGRICOLA', valor: 100000005 }, { clase: 'CARGA', valor: 20000000 }, { clase: 'MINERA', valor: 1000000 }] }, pr43, [{ rut: R(2), monto: 77 }], 2026, '76000000-0');
  ok('Motor 1943: 10 % del avalúo o valor, crédito de 25 % y reparto al peso', n3.lista && n3.totales.C14 === 13000001 && n3.totales.C15 === 3250000 && n3.filas[1].v.C17 === 77 && n3.filas[0].v.C17 === 0 && n3.filas[0].v.C14 + n3.filas[1].v.C14 === 13000001);
  const s3 = M.calcular1943({ simplificada: true, actividades: [{ clase: 'AGRICOLA', valor: 999 }], totales: { C15: 50, C19: 1000, C20: 250 } }, pr43, [], 2026, '76000000-0');
  ok('Motor 1943: contabilidad simplificada no mezcla la renta presunta', s3.lista && s3.totales.C14 === 0 && s3.totales.C15 === 0 && s3.totales.C19 === 1000 && s3.totales.C20 === 250);
  ok('Motor 1943: crédito excedido, repetido, participación y persona natural', cod(M.calcular1943({ presunta: true, actividades: [{ clase: 'AGRICOLA', valor: 1000 }], totales: { C15: 26 } }, pr43, [], 2026, '76000000-0')).includes('H2441') && cod(M.calcular1943({ simplificada: true, totales: { C19: 1 } }, [pr43[0], pr43[0]], [], 2026, '76000000-0')).filter(c => c === 'H2446' || c === 'SUMA').length === 2 && cod(M.calcular1943({}, pr43, [], 2026, '12345678-5')).filter(c => c === 'TIPO' || c === 'PERSONA').length === 2);
  const a43 = M.archivo1943(n3, dec, { certificacion: cer, correlativo: 1 });
  ok('Archivo 1943 según formato', a43.registros.every(x => x.length === 211) && Number(en(a43.registros[3], 69, 86)) === 77 && Number(en(a43.registros[4], 24, 43)) === 13000001 && Number(en(a43.registros[4], 184, 193)) === 2 && !M.csvHabilitado(2027, '1943'));
  // DJ 1847 y DJ 1926
  const mal47 = M.codigosDeReglas();
  ok('Clasificador: todas las propuestas usan códigos del anexo del SII', !mal47.cuentas.length && !mal47.ajustes.length && Object.keys(M.CUENTAS_1847).length === 160 && Object.keys(M.AJUSTES_1926).length === 215);
  const pc = (n: string, t: any) => M.proponerCuenta(n, t)?.clasif;
  ok('Clasificador: propone por nombre y no inventa', pc('BANCO ESTADO', 'ACTIVO') === '1.01.01.00' && pc('BANCO ESTADO', 'PASIVO') === '2.01.01.00' && pc('IVA CRÉDITO FISCAL', 'ACTIVO') === '1.01.59.00' && pc('DEP. ACUMULADA VEHICULOS', 'ACTIVO') === '1.02.90.00' && pc('PROVISIÓN VACACIONES', 'PASIVO') === '2.01.51.00' && M.proponerCuenta('ARRIENDO OFICINA', 'GASTO')?.concepto === 1140 && M.proponerCuenta('XYZ', 'ACTIVO') === null);
  const Bd = await import('../src/utils/balanceDdjj');
  const pl47 = [['b', '1101001', 'BANCO', 'Activo'], ['v', '2105001', 'PROVISION VACACIONES', 'Pasivo'], ['p', '2101001', 'PROVEEDORES', 'Pasivo'], ['k', '2301001', 'CAPITAL', 'Patrimonio'], ['i', '3101001', 'VENTAS', 'Ingreso'], ['g', '4101001', 'SUELDOS', 'Gasto']].map(([id, code, name, type]) => ({ id, code, name, type }));
  const ln = (a: string, d: number, c: number) => ({ accountId: a, debit: d, credit: c });
  const vb: any[] = [
    { voucherNumber: 1, date: '2026-01-01', period: '2026-01', origin: 'APERTURA_ANIO', lines: [ln('b', 1000, 0), ln('k', 0, 1000)] }, { voucherNumber: 2, date: '2026-05-01', period: '2026-05', lines: [ln('b', 500, 0), ln('i', 0, 500)] },
    { voucherNumber: 3, date: '2026-06-01', period: '2026-06', lines: [ln('g', 300, 0), ln('v', 0, 100), ln('p', 0, 200)] }, { voucherNumber: 4, date: '2026-12-31', period: '2026-12', origin: 'CIERRE_ANIO', lines: [ln('i', 500, 0), ln('k', 0, 500)] },
    { voucherNumber: 5, date: '2025-12-01', period: '2025-12', lines: [ln('b', 9, 0), ln('k', 0, 9)] }, { voucherNumber: 6, date: '2026-07-01', period: '2026-07', lines: [ln('b', 7, 0)] }, { voucherNumber: 7, date: '2026-07-01', period: '2026-07', status: 'Anulado', lines: [ln('b', 7, 0), ln('k', 0, 7)] }];
  const b8 = Bd.cuentasDelBalance(vb, pl47 as any, 2026);
  ok('Balance DJ 1847: con apertura, sin cierre, anulados ni descuadrados', b8.cuentas.find(c => c.id === 'b')!.debitos === 1500 && b8.cuentas.find(c => c.id === 'i')!.debitos === 0 && b8.descuadrados.join() === '6' && !b8.sinPlan.length);
  const cl = b8.cuentas.map(c => { const q = M.proponerCuenta(c.nombre, c.naturaleza)!; return { ...c, clasif: q.clasif, concepto: q.concepto }; });
  const o47: any = { actividad: 692000, entidad: 'NO APLICA', folioInicio: 10, folioFinal: 12, ajustesRli: true, vtRevisados: true, cpt: 1300 };
  const d47 = M.calcular1847(cl, 2026, o47);
  ok('Motor 1847: resultado igual a activo menos pasivo, pasivos en negativo y provisión sin valor tributario', d47.lista && d47.resultado === 200 && d47.totales[4] === 1500 && d47.totales[5] === 1300 && d47.totalVt === 1300 && !cod(d47).includes('CPT') && d47.filas.find(f => f.nombre === 'PROVEEDORES')!.vt === -200 && d47.filas.find(f => f.nombre === 'CAPITAL')!.vt === 0);
  ok('Motor 1847: detecta cuenta sin código, código de otra columna y antecedentes faltantes', ['CLASIFICAR', 'H1358', 'H1316', 'H2126', 'ACTIVIDAD', 'VT'].every(x => cod(M.calcular1847(b8.cuentas, 2026, {})).includes(x)) && cod(M.calcular1847(cl.map(c => (c.id === 'b' ? { ...c, clasif: '3.01.01.00' } : c)), 2026, o47)).includes('COLUMNA') && cod(M.calcular1847(cl.map(c => (c.id === 'i' ? { ...c, concepto: undefined } : c)), 2026, o47)).includes('CONCEPTO'));
  const l47 = M.csv1847(d47).contenido.trim().split('\r\n').map(x => x.split(';'));
  ok('CSV 1847: 21 columnas, antecedentes primero y negativos con signo', l47.every(x => x.length === 21) && l47[0].slice(0, 8).join() === '1,1,692000,NO APLICA,0,10,12,1' && l47.find(x => x[10] === 'PROVEEDORES')![20] === '-200' && l47[1][2] === '');
  const a47b = M.archivo1847(d47, dec, { certificacion: cer, correlativo: 1 });
  const pv = a47b.registros.find(x => x.includes('PROVEEDORES'))!;
  ok('Archivo 1847: registros de 382 caracteres y signo en la primera posición', a47b.registros.every(x => x.length === 382) && en(pv, 368, 382) === '-00000000000200' && Number(en(pv, 304, 323)) === 200 && Number(en(a47b.registros[a47b.registros.length - 1], 231, 256)) === 200);
  const aj: any[] = [['Depreciación financiera', 'AGREGADO', 50], ['Depreciación tributaria', 'DEDUCCION', 70], ['Incentivo al ahorro (Art. 14 E)', 'DEDUCCION', 30], ['Corrección monetaria tributaria (neta)', 'DEDUCCION', 400]].map(([concepto, tipo, monto]: any) => { const q = M.proponerAjuste(concepto, tipo)!; return { concepto, tipo, monto, partida: q.partida, cuenta: q.cuenta }; });
  const o26 = { folioInicio: 1, folioFinal: 2, sinAjustesPatrimonio: true, uf: 40000, resultadoBalance: 200 };
  const d26 = M.calcular1926({ resultado: 200, ajustes: aj, rli: -250 }, 2026, o26);
  ok('Motor 1926: cuadra la pérdida tributaria y el 14 E va como tipo 4', d26.lista && d26.rli === -250 && d26.ahorro === 30 && d26.filas[0].tipo === 9 && d26.filas.find(f => f.partida === 1154)!.tipo === 4);
  ok('Motor 1926: renta desactualizada, tipo cruzado, repetidos, tope y sin renta', cod(M.calcular1926({ resultado: 200, ajustes: aj, rli: 1 }, 2026, { ...o26, resultadoBalance: 5 })).filter(x => x === 'H2711' || x === 'RESULTADO').length === 2 && cod(M.calcular1926({ resultado: 0, ajustes: [{ ...aj[0], partida: 1679 }, aj[2], aj[2]], rli: -10 }, 2026, { ...o26, uf: 0.001 })).filter(x => ['H2689', 'H2696', 'H2699'].includes(x)).length === 3 && cod(M.calcular1926(null, 2026, o26)).includes('SIN_RENTA'));
  const a26 = M.archivo1926(d26, dec, { certificacion: cer, correlativo: 1 });
  ok('CSV y archivo 1926 según formato', M.csv1926(d26).contenido.split('\r\n')[1] === '2;;;0;0;0;200;9;;;;;;;' && M.csv1926(d26).contenido.trim().split('\r\n').every(x => x.split(';').length === 15) && a26.registros.every(x => x.length === 269) && en(a26.registros[a26.registros.length - 1], 96, 113) === '-00000000000000250');
  ok('Ajustes: el mismo concepto conserva su clave', Bd.claveAjuste({ concepto: 'Depreciación  Tributaria', tipo: 'DEDUCCION' }) === Bd.claveAjuste({ concepto: 'DEPRECIACION TRIBUTARIA', tipo: 'DEDUCCION' }));
  // DJ 1946
  const b46 = { id: 'b', tipo: 2, pais: 'US', razon: 'Acme Inc.', nit: '12-345', tipoDomicilio: 2, domicilio: '100 Main St', ciudad: 'Miami', paisDomicilio: 'US', relacion: 9 };
  const p46 = { beneficiario: 'b', operacion: 12, renta: 1, bruta: 1000000, tasa: 15, impuesto: 150000, codigoF50: 662, folioF50: 777, fecha: '2026-04-09', moneda: 'USD', tipoCambio: 950.5 };
  const pg46: any = { ...dec, rut: '76000000-0' };
  const n46 = M.calcular1946([p46, { ...p46, renta: 7, tasa: undefined, impuesto: undefined, codigoF50: undefined, folioF50: undefined, moneda: 'CLP', tipoCambio: undefined }], [b46], 2026, pg46);
  ok('Motor 1946: renta líquida, totales y renta exenta sin F50', n46.lista && n46.filas[0].liquida === 850000 && n46.filas[1].liquida === 1000000 && n46.totales.bruta === 2000000 && n46.totales.impuesto === 150000);
  ok('Motor 1946: detecta código F50 cruzado, renta exenta con impuesto, fecha, intermediario igual y datos faltantes', cod(M.calcular1946([{ ...p46, codigoF50: 650 }, { ...p46, renta: 7 }, { ...p46, fecha: '2025-01-01' }], [{ ...b46, agente: { tipo: 2, pais: 'US', razon: 'ACME INC.' } }], 2026, pg46)).filter(x => ['F50', 'H2741', 'H2754', 'H2765'].includes(x)).length === 4 && ['PAGO', 'H2757'].every(x => cod(M.calcular1946([{}], [], 2026, { ...pg46, direccion: '' })).includes(x)) && cod(M.calcular1946([p46], [b46], 2026, { ...pg46, rut: '12345678-5' })).includes('H2500'));
  const c46 = M.csv1946(n46).contenido.split('\r\n').map(x => x.split(';'));
  ok('CSV 1946: 39 columnas, decimales con punto y vacíos en cero', c46[0].length === 39 && c46[0].slice(0, 13).join() === '12,1,1000000,15.00,150000,850000,0,0,662,777,09042026,USD,950.50' && c46[1][3] === '0' && c46[1][12] === '0' && c46[0][22] === '2' && c46[0][23] === 'US' && c46[0][34] === '0');
  const a46 = M.archivo1946(n46, pg46, { certificacion: cer, correlativo: 1 });
  ok('Archivo 1946: 1.260 caracteres, tasa y tipo de cambio con dos decimales implícitos', a46.registros.every(x => x.length === 1260) && en(a46.registros[2], 43, 47) === '01500' && en(a46.registros[2], 137, 142) === '095050' && en(a46.registros[2], 616, 627) === 'USACME INC. ' && Number(en(a46.registros[4], 84, 103)) === 1850000);
  ok('DDJJ por régimen: cada empresa ve solo las suyas', M.ddjjDelRegimen('14D3').map(d => d.dj).join() === '1835,1879,1887,1909,1948,1946' && M.ddjjDelRegimen('14D8').some(d => d.dj === '1947') && !M.aplicaDj('1926', '14D3') && M.aplicaDj('1926', '14A') && !M.aplicaDj('1948', null));
  const Rc = await import('../src/utils/retirosContables');
  const mr = Rc.movimientosDeRetiros([{ id: 'a', voucherNumber: 1, date: '2026-05-01', lines: [{ accountId: 'r', accountCode: '1', accountName: 'R', debit: 100, credit: 0 }, { accountId: 'x', debit: 0, credit: 100 }] }, { id: 'b', voucherNumber: 2, date: '2026-06-01', lines: [{ accountId: 'r', debit: 0, credit: 30, auxiliaryRut: R(1) }] }, { id: 'c', voucherNumber: 3, date: '2026-12-31', origin: 'CIERRE_ANIO', lines: [{ accountId: 'r', debit: 0, credit: 70 }] }] as any, ['r'], 2026, { 'a|0': R(1) });
  ok('Retiros desde la contabilidad: cargos, abonos aparte, sin el cierre y con el RUT indicado', mr.retiros.length === 1 && mr.retiros[0].rut === R(1) && mr.abonos.length === 1 && mr.abonos[0].monto === 30);
  const Ad = await import('../src/utils/ddjjAdaptador');
  const em: any = (n: number, x: any) => ({ rut: `${n}-${dv(n)}`, name: `F${n}`, ...x });
  const fin: any = [{ employeeRut: `1-${dv(1)}`, employeeName: 'F1', fechaCese: '2026-03-31', estado: 'PAGADO', cuadro: { totalFiniquito: 900000 } }, { employeeRut: `4-${dv(4)}`, employeeName: 'F4', fechaCese: '2026-03-31', estado: 'ANULADO' }];
  const ter = Ad.terminosDelAnio([em(1, { terminationDate: '2026-03-31' }), em(2, { contratos: [{ fechaInicio: '2026-01-01', fechaTermino: '2026-02-28' }, { fechaInicio: '2026-03-01' }] }), em(3, { contratos: [{ fechaInicio: '2025-01-01', fechaTermino: '2026-02-28' }, { fechaInicio: '2026-06-01' }] })], fin, 2026);
  ok('DDJJ Gest_OK: términos del año sin duplicar, sin contar la continuidad ni los anulados', ter.map(x => x.nombre).join() === 'F3,F1' && ter[1].finiquitado === true && ter[1].propuesto === 900000);
  const ent = Ad.trabajadoresParaDj([{ employeeRut: `1-${dv(1)}`, period: '2026-03', estado: 'APROBADA', rentaAfectaImpuesto: 10, totalHaberesNoImponibles: 5, asignacionColacion: 3 }, { employeeRut: `1-${dv(1)}`, period: '2026-02', estado: 'BORRADOR' }] as any, [em(1, {})], ter, 2026, { sinExentas: true });
  ok('DDJJ Gest_OK: borradores fuera y respuestas aplicadas', ent.borradores === 1 && ent.trabajadores[0].meses.length === 1 && ent.trabajadores[0].meses[0].exenta === 0 && ent.trabajadores[0].meses[0].zonaExtrema === undefined && ent.trabajadores[0].terminos![0].finiquitado === true && ent.trabajadores[0].terminos![0].noGravada === undefined);
  const pj = Ad.pagosParaDj([{ period: '2026-03', tipoRegistro: 'Honorarios', rutEmisor: '5' + dv(5), montoNeto: 100, montoIva: 15 }] as any, 2026, { restoHonorarios: true, tipoHonorario: { [`5-${dv(5)}`]: 'DIRECTOR_10' } });
  ok('DDJJ Gest_OK: director marcado prevalece sobre el resto', pj[0].tipo === 'DIRECTOR_10' && pj[0].retencion === 15);
  ok('Motor DDJJ: un año no preparado se rechaza', (() => { try { M.calcular1887([], 2027, fac); return false; } catch { return true; } })());
  ok('Motor DDJJ: es independiente del resto de Gest_OK', fs.readdirSync('src/ddjj').every(a => [...fs.readFileSync(`src/ddjj/${a}`, 'utf8').matchAll(/from '([^']+)'/g)].every(x => x[1].startsWith('./'))));
  // Contraste: el motor y el cálculo actual deben dar lo mismo con los mismos datos
  const D = await import('../src/utils/ddjjRenta');
  let sem = 7; const az = (n: number) => { sem = (sem * 16807) % 2147483647; return sem % n; };
  let iguales = true;
  for (let c = 0; c < 300; c++) {
    const ts = Array.from({ length: 1 + az(5) }, (_, i) => tr(10000000 + i * 97 + c, Array.from({ length: 1 + az(12) }, (_, k) => mes(k + 1, { rentaNeta: 1 + az(5000000), impuestoUnico: 0, noGravada: az(300000) }))));
    const slips = ts.flatMap(t => t.meses.map(m => ({ employeeRut: t.rut, employeeName: t.nombre, year: 2026, month: m.mes, period: '', estado: 'APROBADA', rentaAfectaImpuesto: m.rentaNeta, impuestoUnicoSegundaCategoria: 0, totalHaberesNoImponibles: m.noGravada, totalDescuentosPrevisionales: m.cotizacionesTrabajador, totalAportesPatronales: m.aportesEmpleador, totalHaberesImponibles: m.imponible })));
    const a = M.calcular1887(ts, 2026, fac), b = D.calcularDj1887(slips as any, [], 2026, fac);
    if (a.totalActualizado.rentaNeta !== b.totales.rentaNeta || a.totalActualizado.noGravada !== b.totales.noGravada || a.totalSinActualizar.imponible !== b.totales.sinActualizar.imponible || a.filas.some((f, i) => f.actualizado.rentaNeta !== b.filas[i].rentaNeta)) iguales = false;
  }
  ok('Motor 1887: 300 casos al azar cuadran al peso con el cálculo actual', iguales);
}

// ── XML del software del cliente: ZIP y codificación ──
{
  const X = await import('../src/utils/dteXmlImport');
  const JSZip = (await import('jszip')).default;
  const latin = Uint8Array.from([...Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><a>'), 0xd1, 0x61, 0x6e, 0x64, 0xfa, ...Buffer.from('</a>')]);
  ok('XML: ISO-8859-1 conserva ñ y tildes', X.decodificarXml(latin).includes('Ñandú'));
  const interno = new JSZip(); interno.file('b.xml', '<b/>');
  const zip = new JSZip(); zip.file('a.xml', latin); zip.file('nota.pdf', 'x'); zip.file('sub.zip', await interno.generateAsync({ type: 'uint8array' }));
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const r = await X.leerArchivosFacturador([new File([bytes], 'export.zip'), new File(['<c/>'], 'c.xml')]);
  ok('XML: lee ZIP, ZIP dentro de ZIP y sueltos', r.xmls.length === 3 && r.xmls.some(x => x.texto.includes('Ñandú')));
  ok('XML: informa lo omitido', r.omitidos.length === 1 && r.omitidos[0] === 'nota.pdf');
}

// ── Factura MIPYME fase 2: bloqueos y lectura del historial ──
{
  const P = await import('../api/sii/portal');
  const ses = new P.SesionSii();
  let bloqueado = '';
  try { await ses.pedir('https://www1.sii.cl/cgi-bin/Portal001/mipeSendXML.cgi', { method: 'POST', body: 'x=1' }); } catch (e: any) { bloqueado = e?.message || ''; }
  ok('Fase 2: sin permiso de emisión, mipeSendXML está bloqueado', /Bloqueado/.test(bloqueado));
  let bloq2 = '';
  try { await ses.pedir('https://www1.sii.cl/cgi-bin/Portal001/postFirmaDigital.cgi', { method: 'POST', body: 'x=1' }); } catch (e: any) { bloq2 = e?.message || ''; }
  ok('Fase 2: sin permiso, postFirmaDigital está bloqueado', /Bloqueado/.test(bloq2));
  let bloq3 = '';
  ses.permisoEmision = true;
  try { await ses.pedir('https://www1.sii.cl/cgi-bin/Portal001/mipeGrabaBorrador.cgi', { method: 'POST', body: 'x=1' }); } catch (e: any) { bloq3 = e?.message || ''; }
  ok('Fase 2: con permiso, grabar borrador sigue bloqueado', /Bloqueado/.test(bloq3));
  const html = `<table><tr><td>Ver</td><td>RUT</td></tr>
    <tr><td><a href="mipeGesDocEmi.cgi?CODIGO=123456">ver</a></td><td>76123456-7</td><td>CLIENTE &Ntilde;U&Ntilde;OA</td><td>Factura Electr&oacute;nica</td><td>42</td><td>2026-12-03</td><td>119000</td><td>Aceptado</td></tr></table>`;
  const filas = P.leerHistorialEmitidos(html);
  ok('Fase 2: historial con tipo, folio, monto y código', filas.length === 1 && filas[0].tipo === '33' && filas[0].folio === 42 && filas[0].monto === 119000 && filas[0].codigo === '123456');
  let falla = false;
  try { P.leerHistorialEmitidos('<tr><td><a href="mipeGesDocEmi.cgi?CODIGO=1">x</a></td><td>solo</td></tr>'); } catch { falla = true; }
  ok('Fase 2: fila de datos ilegible no se lee como "no hay nada"', falla);
  ok('Fase 2: comentario de firma central delante de <Documento>', P.conComentarioFirma('<DTE><Documento ID="x"></Documento></DTE>').includes('central VERSION: v20190409 -->\n<Documento '));
  const f = P.facturaDesdeCuerpo({ fecha: '2026-12-03', formaPago: '9', receptor: { rut: '1-9' }, items: [{ nombre: 'A', cantidad: '2', precio: 10.6 }] });
  ok('Fase 2: factura desde el cuerpo normaliza datos', f.formaPago === '1' && f.items[0].precio === 11 && f.receptor.giro === '');
}

// ── Comprobantes a Excel (formato de la Carga Masiva) y duplicar ──
{
  const E = await import('../src/utils/comprobantesExcel');
  const v: any = { id: 'abc', voucherNumber: 7, date: '2026-01-31', period: '2026-01', type: 'Traspaso', gloss: 'AJUSTE', status: 'Valido', lines: [
    { id: 'l1', accountId: 'a1', accountCode: '1101', accountName: 'CAJA', debit: 1000, credit: 0, gloss: 'X', auxiliaryRut: '1-9', auxiliaryName: 'ANA', documentRef: 'FACTURA 10', costCenter: 'ADM', customAnalyses: { SUCURSAL: 'NORTE' }, matchId: 'm1' },
    { id: 'l2', accountId: 'a2', accountCode: '2101', accountName: 'PROV', debit: 0, credit: 1000 },
  ] };
  const f = E.filasComprobantes([v], ['SUCURSAL']);
  const h = f[0] as string[];
  ok('Excel de comprobantes: mismas columnas que la Carga Masiva + análisis propios + IdSistema', h[0] === 'NumeroComprobante' && h.includes('CentroCosto') && h.includes('SUCURSAL') && h[h.length - 1] === 'IdSistema');
  ok('Excel de comprobantes: una fila por línea con sus análisis', f.length === 3 && f[1][h.indexOf('TipoDocumento')] === '33' && f[1][h.indexOf('FolioDocumento')] === '10' && f[1][h.indexOf('SUCURSAL')] === 'NORTE' && f[1][h.length - 1] === 'abc');
  ok('Excel de comprobantes: fechas dd/mm/aaaa', f[1][h.indexOf('Fecha')] === '31/01/2026');
  { const rt = (r: string) => { const x = E.separarTipoFolio(r); return E.unirTipoFolio(x.tipo, x.folio); };
    ok('Excel de comprobantes: tipo y folio en columnas separadas y vuelven igual al importar', E.separarTipoFolio('33 #23040').tipo === '33' && E.separarTipoFolio('33 #23040').folio === '23040' && ['33 #23040', 'PTMO 2025', 'OTRO 2025', '03032026', 'HON 202606', 'CUOTA FEBRERO', ''].every(r => rt(r) === r) && rt('FACTURA N° 323') === '33 #323' && rt('´033-00F189695') === '033-00F189695'); }
  { const R = await import('../src/utils/referenciaDocumento');
    const t = (r: string) => { const x = R.separarReferencia(r); return `${x.tipo}|${x.folio}`; };
    ok('Referencias: un solo criterio, cada parte en su columna', t('OTRO 2025') === 'OTRO|2025' && t('PTMO 2025') === 'PTMO|2025' && t('NÓMINA N° 1') === 'NÓMINA|1' && t('ANT #202609') === 'ANT|202609' && t('´070-003500100') === '|070-003500100' && t('03032026') === '|03032026' && t('BH 001 APLICA PAGOS 2025') === '70|001 APLICA PAGOS 2025' && t('FACTURA N° 323') === '33|323'); }
  { const R = await import('../src/utils/referenciaDocumento');
    const t = (r: string) => { const x = R.normalizarReferencia(r); return `${x.tipo}|${x.folio}`; };
    ok('Referencias: reconoce el tipo SII aunque esté escrito de distintas formas', t('FACTURA N° 323') === '33|323' && t('DTE 33 N° 56 #199') === '56|199' && t('DTE 33 N° 33 731') === '33|731' && t('NOTA DE CRÉDITO N° 29296112') === '61|29296112' && t('33# 55144') === '33|55144' && t('BHE #14') === '70|14' && t('BOLETA HONORARIOS N° 1') === '70|1' && t('FACTURA DE EXPORTACIÓN N° 12') === '110|12' && t('DIN 123456') === '914|123456');
    { const fz = readFileSync('src/servicios/finanzas.ts', 'utf8'); const md = readFileSync('src/components/NormalizarReferenciasModal.tsx', 'utf8');
    ok('Ordenar referencias: vista previa con confirmación, respeta períodos cerrados y solo cambia la referencia', /normalizarReferenciasComprobantes/.test(fz) && /periodoCerrado\(/.test(fz.slice(fz.indexOf('normalizarReferenciasComprobantes'))) && /documentRef: l\.a/.test(fz) && /confirmo/.test(md)); }
  ok('Referencias: lo que no reconoce queda igual (no inventa)', t('OTRO 2025') === '|OTRO 2025' && t('HON 202606') === '|HON 202606' && t('BEH #73') === '70|73' && t('CUOTA FEBRERO') === '|CUOTA FEBRERO'); }
  ok('Excel de comprobantes: dos comprobantes separados por fila vacía', E.filasComprobantes([v, { ...v, id: 'b', voucherNumber: 8 }]).some(x => x.length === 0));
  const copia = E.lineasParaCopiar(v.lines);
  ok('Duplicar: copia cuentas, montos y análisis, sin calces', copia[0].costCenter === 'ADM' && !(copia[0] as any).matchId && copia[1].credit === 1000);
  ok('Duplicar: mismo día en el mes siguiente (31-01 → 28-02)', E.mismaFechaEnMes('2026-01-31', '2026-02') === '2026-02-28' && E.mismaFechaEnMes('2026-01-15', '2026-02') === '2026-02-15');
  const unidas = E.unirLineasConOriginal([{ accountId: 'a1', debit: 1500, credit: 0 } as any, { accountId: 'a9', debit: 0, credit: 1500 } as any], v.lines);
  ok('Reemplazo desde Excel: la línea en la misma posición y cuenta conserva su id y su calce; si cambió la cuenta es nueva', unidas[0].id === 'l1' && (unidas[0] as any).matchId === 'm1' && unidas[0].debit === 1500 && unidas[1].id === undefined);
  ok('Duplicados: misma fecha y mismas líneas en otro orden = misma huella', E.firmaComprobante('2026-01-31', v.lines) === E.firmaComprobante('2026-01-31', [...v.lines].reverse()) && E.firmaComprobante('2026-02-28', v.lines) !== E.firmaComprobante('2026-01-31', v.lines));
  const conNueva = E.unirLineasConOriginal([{ accountId: 'a9', debit: 50, credit: 0 } as any, { accountId: 'a1', debit: 1000, credit: 0, auxiliaryRut: '1-9' } as any, { accountId: 'a2', debit: 0, credit: 1050 } as any], v.lines);
  ok('Reemplazo desde Excel: agregar una línea al inicio no hace perder el calce de las demás', conNueva[0].id === undefined && conNueva[1].id === 'l1' && (conNueva[1] as any).matchId === 'm1' && conNueva[2].id === undefined);
  const carga = readFileSync('src/components/CargaMasivaComprobantesView.tsx', 'utf8');
  ok('Carga Masiva: reconoce IdSistema, no confunde FolioDocumento con el número ni TipoCambio con el tipo', /head === 'idsistema'/.test(carga) && /head\.includes\('folio'\) && !head\.includes\('doc'\)/.test(carga) && /!head\.includes\('cambio'\)/.test(carga));
  ok('Carga Masiva: bloquea IdSistema repetido y pide confirmar posibles duplicados', /El mismo IdSistema está en más de un comprobante/.test(carga) && /Posible duplicado del comprobante/.test(carga) && /!confirmoDuplicados/.test(carga));
}

// ── Balance 8 columnas: documentos abiertos cuadran con el saldo ──
{
  const det = readFileSync('src/components/DetalleCuentaModal.tsx', 'utf8');
  ok('Documentos abiertos: incluye partidas sin documento y muestra la cuadratura con el saldo', !/if \(!l\.doc\) return;/.test(det) && /SIN_DOC/.test(det) && /Cuadra con el saldo de la cuenta/.test(det));
  { const pc = readFileSync('src/components/PlanDeCuentasGrid.tsx', 'utf8'); const b8 = readFileSync('src/components/Balance8ColumnasView.tsx', 'utf8');
    ok('Plan de cuentas: borrar una cuenta deja registro de quién y cuándo', /'cuentasBorradas'/.test(pc) && /borradaPor/.test(pc) && pc.indexOf("'cuentasBorradas'") < pc.indexOf("'chartOfAccounts', id))"));
    ok('Balance 8: el aviso de cuentas inexistentes muestra el origen de cada comprobante', /de dónde vienen estos comprobantes/.test(b8) && /'cuentasBorradas'/.test(b8)); }
  { const cd = readFileSync('src/components/CompanyAccountingDashboard.tsx', 'utf8');
    ok('RCV: nunca se graba un asiento descuadrado (partida doble)', /no cuadra: Debe \$/.test(cd) && !/finalStatus = 'Descuadrado'/.test(cd));
    ok('RCV: factura de compra 46 lleva el IVA retenido al Haber y al proveedor solo el total', /esFacturaCompra = \['46', '45'\]/.test(cd) && /IVA Retenido a Terceros/.test(cd) && /ivaRetenidoAccountId/.test(cd));
    ok('RCV: si no sabe la cuenta, pregunta y la recuerda en Parámetros RCV', /class PreguntaCuenta/.test(cd) && /responderPreguntaCuenta/.test(cd) && /\{ merge: true \}/.test(cd.slice(cd.indexOf('const responderPreguntaCuenta')))); }
  { const ag = readFileSync('src/components/agentes/EquipoAgentesView.tsx', 'utf8'); const rl = readFileSync('firestore.rules', 'utf8');
    ok('Agentes: el No corresponde se puede aplicar solo a la empresa o a todo el estudio', /Todas las empresas del estudio/.test(ag) && /'agentesAprendizajeEstudio'/.test(ag) && /match \/agentesAprendizajeEstudio\/\{itemId\}/.test(rl));
    ok('Agentes: lo enseñado en la empresa manda sobre lo del estudio', /deEmpresa\.forEach\(x => mapa\.set/.test(ag) && ag.indexOf('deEstudio.forEach(x => mapa.set') < ag.indexOf('deEmpresa.forEach(x => mapa.set')); }
  { const X = await import('../src/utils/res19/exigibilidad');
    const est = (reg: any, r: any, id: string) => X.evaluarRegistrosRes19(reg, { ...X.RESPUESTAS_VACIAS, ...r }).find(e => e.id === id)!.estado;
    ok('Res. 19: régimen de la empresa se reconoce sin suponer', X.regimenRes19('14_A_SEMI_INTEGRADO') === '14A' && X.regimenRes19('14_D3_PROPYME_GENERAL') === '14D3' && X.regimenRes19('14_D8_PROPYME_TRANSPARENTE') === '14D8' && X.regimenRes19('RENTA_PRESUNTA') === 'PRESUNTA' && X.regimenRes19('') === 'SIN_DEFINIR');
    ok('Res. 19: 14 A sin rentas exentas, sin retiros en exceso y sin devolución de capital queda liberada de RAI/DDAN/REX', est('14A', { rentasExentas: false, retirosExceso2014: false, devolucionCapital: false }, 'RAI_DDAN_REX') === 'LIBERADO' && est('14A', { rentasExentas: false, retirosExceso2014: false, devolucionCapital: false }, 'SAC') === 'EXIGIBLE');
    ok('Res. 19: devolución de capital o retiros en exceso impiden la liberación', est('14A', { rentasExentas: false, retirosExceso2014: false, devolucionCapital: true }, 'RAI_DDAN_REX') === 'EXIGIBLE' && est('14A', { rentasExentas: false, retirosExceso2014: true, devolucionCapital: false }, 'RETIROS_EXCESO') === 'EXIGIBLE');
    ok('Res. 19: 14 A exige RLI, depreciación y partidas art. 21; Pro Pyme las propone', est('14A', {}, 'RLI') === 'EXIGIBLE' && est('14A', {}, 'PARTIDAS_ART21') === 'EXIGIBLE' && est('14D3', {}, 'RLI') === 'PROPUESTO' && est('14D3', {}, 'DEPRECIACION') === 'PROPUESTO');
    ok('Res. 19: transparente y renta presunta no llevan registros', est('14D8', {}, 'RAI_DDAN_REX') === 'NO_APLICA' && est('PRESUNTA', {}, 'SAC') === 'NO_APLICA');
    ok('Res. 19: sin respuestas, el estado de RAI/DDAN/REX es exigible y provisorio', X.evaluarRegistrosRes19('14A', X.RESPUESTAS_VACIAS).find(e => e.id === 'RAI_DDAN_REX')!.faltaResponder === true); }
  { const R = await import('../src/utils/rentaAnual');
    const datos: any = { ingresos: 1000, gastos: 400, utilidadContable: 600, activos: 0, pasivos: 0, patrimonioContable: 0, capitalSugerido: 0, comprobantesUsados: 1, comprobantesDescuadrados: 0 };
    const hoja: any = { ...R.hojaInicial('14_A_SEMI_INTEGRADO', datos, 2026), ajustes: [
      { id: '1', concepto: 'Gastos rechazados', tipo: 'AGREGADO', monto: 100 },
      { id: '2', concepto: 'Depreciación tributaria', tipo: 'DEDUCCION', monto: 200 },
      { id: '3', concepto: 'Incentivo al ahorro (Art. 14 E)', tipo: 'DEDUCCION', monto: 50 } ], pagoVoluntarioIdpc: 30 };
    const e = R.esquemaAnexo2(datos, hoja, 2026);
    ok('Anexo 2: sub total 1, beneficio 14 E aparte, rebaja IDPC voluntario y RLI', e.subtotal1 === 500 && e.beneficio14E === 50 && e.subtotal2 === 450 && e.rebajaVoluntario === 30 && e.rliOPerdida === 420 && R.calcularRenta(datos, hoja).rli === 420);
    const perd = R.esquemaAnexo2({ ...datos, utilidadContable: -1000 }, { ...hoja, ajustes: [], pagoVoluntarioIdpc: 99, retirosPercibidosAfectos: 400, incrementoCreditoPercibidos: 100 }, 2026);
    ok('Anexo 2: con pérdida no hay rebaja voluntaria y desde 2024 la pérdida no se imputa a retiros', perd.rebajaVoluntario === 0 && perd.rliOPerdida === -1000 && perd.imputacion.aplica === false && perd.perdidaEjercicioSiguiente === 1000);
    const p23 = R.esquemaAnexo2({ ...datos, utilidadContable: -1000 }, { ...hoja, ajustes: [], retirosPercibidosAfectos: 400, incrementoCreditoPercibidos: 100 }, 2023);
    ok('Anexo 2: pérdida de 2023 se imputa al 50% de los retiros percibidos', p23.imputacion.imputada === 250 && p23.perdidaEjercicioSiguiente === 750);
    const cd = readFileSync('src/components/CompanyAccountingDashboard.tsx', 'utf8');
    ok('Renta anual incluida para todas las empresas (sin licencia Gest_Rta)', !/Renta anual es parte de Gest_Rta/.test(cd) && /it\.id !== 'gestRta' \|\| gestRtaActivoEmpresa/.test(cd)); }
  { const V = await import('../src/utils/voucherValidation');
    const acc: any = { id: 'g1', code: '4101001', name: 'GASTOS DE ADMINISTRACION', requiereCentroCosto: false, requiereItemGasto: false };
    const l: any = V.sanitizeVoucherLine({ id: 'x', accountId: 'g1', accountCode: '4101001', accountName: 'GASTOS', debit: 100, credit: 0, costCenter: 'A401', expenseItem: 'B2001', project: '', customAnalyses: { AREA: 'ventas' } } as any, acc);
    ok('Comprobantes: el centro de costo, ítem de gasto y análisis ingresados se conservan aunque la cuenta no los exija', l.costCenter === 'A401' && l.expenseItem === 'B2001' && l.project === undefined && l.customAnalyses?.AREA === 'VENTAS');
    const ic = readFileSync('src/components/ExcelImportCenterModal.tsx', 'utf8');
    ok('Importación Excel: valida los datos obligatorios de cada cuenta y reconoce "Ítem de Gasto" con tilde', /validateVoucherLine\(l, acc/.test(ic) && /'itemdegasto'/.test(ic) && /normalize\('NFD'\)/.test(ic)); }
  { const I = await import('../src/utils/informeCentroCosto');
    const ctas: any = [{ id: 'g', code: '4202002', name: 'GASTOS DE ADMINISTRACION', type: 'GASTO' }, { id: 'c', code: '4102001', name: 'COSTO DE VENTAS', type: 'GASTO' }, { id: 'b', code: '1101002', name: 'BANCO', type: 'ACTIVO' }, { id: 'v', code: '5101001', name: 'VENTAS', type: 'INGRESO' }];
    const vs: any = [
      { date: '2026-01-31', status: 'Valido', lines: [{ accountId: 'g', debit: 100, credit: 0, costCenter: 'A1', expenseItem: 'I1' }, { accountId: 'c', debit: 50, credit: 0, costCenter: 'A1', expenseItem: 'I2' }, { accountId: 'b', debit: 0, credit: 150, costCenter: 'A1' }] },
      { date: '2026-02-28', status: 'Valido', lines: [{ accountId: 'g', debit: 30, credit: 0, costCenter: 'A2', expenseItem: 'I1' }, { accountId: 'g', debit: 0, credit: 10, costCenter: 'A2', expenseItem: 'I1' }, { accountId: 'g', debit: 99, credit: 0 }] },
      { date: '2026-02-28', status: 'Anulado', lines: [{ accountId: 'g', debit: 500, credit: 0, costCenter: 'A2' }] },
      { date: '2026-03-31', status: 'Valido', lines: [{ accountId: 'v', debit: 0, credit: 700, customAnalyses: { PAIS: 'CHILE', CIUDAD: 'SANTIAGO' } }, { accountId: 'v', debit: 0, credit: 300, customAnalyses: { PAIS: 'PERU', CIUDAD: 'LIMA' } }] },
    ];
    const base: any = { anio: 2026, alcance: 'GASTO', filas: 'CUENTA', apertura: 'ITEM', filtroDim: 'CC', filtroValores: [], soloClasificadas: true };
    const t = I.calcularInforme(vs, ctas, {}, base);
    ok('Tabla dinámica: gastos clasificados, sin anulados, abono rebaja; por mes', t.total === 170 && t.totalMeses[0] === 150 && t.totalMeses[1] === 20);
    ok('Tabla dinámica: sin "solo clasificadas" aparece lo que falta clasificar', I.calcularInforme(vs, ctas, {}, { ...base, soloClasificadas: false }).total === 269);
    const a1 = I.calcularInforme(vs, ctas, {}, { ...base, filtroValores: ['A1'] });
    ok('Tabla dinámica: filtro por un centro → filas por cuenta abiertas por ítem', a1.grupos.length === 2 && a1.total === 150 && a1.grupos.find(g => g.clave === '4202002')!.aperturas[0].clave === 'I1');
    const pais = I.calcularInforme(vs, ctas, {}, { ...base, alcance: 'INGRESO', filas: 'PROPIO:PAIS', apertura: 'PROPIO:CIUDAD', filtroDim: '', soloClasificadas: true }, ['PAIS', 'CIUDAD']);
    ok('Tabla dinámica: ventas por análisis propios (país y ciudad)', pais.total === 1000 && pais.grupos.map(g => g.clave).join(',') === 'CHILE,PERU' && pais.grupos[0].aperturas[0].clave === 'SANTIAGO' && pais.totalMeses[2] === 1000);
    ok('Tabla dinámica: los análisis propios de la empresa aparecen como dimensiones', I.dimensionesDisponibles(['COMUNA']).some(d => d.id === 'PROPIO:COMUNA')); }
  { const RG = await import('../src/agentes/registro/controles'); const RV = await import('../src/agentes/revisor/controles');
    const ctas: any = [{ id: 'g', code: '4202002', name: 'GASTOS DE ADMINISTRACION', type: 'GASTO' }, { id: 'r', code: '4102001', name: 'COSTO DE VENTAS', type: 'GASTO', requiereCentroCosto: true }];
    const ln = (cc: string, it: string, d: number, acc = 'g') => ({ accountId: acc, debit: d, credit: 0, costCenter: cc, expenseItem: it });
    const vs: any = [1, 2, 3, 4].map(m => ({ id: `v${m}`, voucherNumber: m, date: `2026-0${m}-28`, period: `2026-0${m}`, status: 'Valido', lines: [ln('A1', 'I1', m === 4 ? 300 : 100), ln('A2', 'I1', 100), ln('', '', 50, 'r')] }));
    vs[3].lines.push(ln('', '', 80));
    const ctx: any = { periodo: '2026-04', hoy: '2026-12-07', vouchers: vs, accounts: ctas, rcv: [], liquidaciones: [], f29: [], parametrosRcv: null, parametrosF29: null };
    const sc = RG.gastosSinClasificar(ctx);
    ok('Agente Registro: detecta gastos sin centro de costo cuando la cuenta lo exige o la empresa lo usa', sc.length === 1 && sc[0].lineas === 2 && sc[0].faltaCc === 2);
    const vr = RV.variacionesDelMes(ctx);
    ok('Agente Revisor: detecta una variación fuera de lo normal por centro de costo', vr.evaluado && vr.items.some((x: any) => x.dim === 'CC' && x.clave === 'A1' && Math.round(x.pct * 100) === 200) && !vr.items.some((x: any) => x.clave === 'A2'));
    ok('Agente Revisor: antes de abril no compara', RV.variacionesDelMes({ ...ctx, periodo: '2026-03' }).evaluado === false); }
  { const II = await import('../src/utils/importacionInteligente'); const LT = await import('../src/utils/liquidacionesTalana');
    const H = ['Año', 'Mes', 'Rut de la Empresa', 'Rut del Trabajador', 'Código de Contrato', 'Nombre', 'Apellido Paterno', 'Apellido Materno', 'Días Trabajados', 'Sueldo Base', 'Remuneración Imponible', 'Remuneración No Imponible', 'Remuneración Total', 'Renta Tributable', 'Descuentos Legales', 'Otros Descuentos', 'Impuestos', 'Sueldo Liquido Mas Anticipo', 'Sueldo Liquido A Pago', 'Anticipos', 'Área', 'Centro Costo (cod)', 'Centro Costo', 'Días Licencia', 'Días Ausencia', 'HHs. Extra 50%', 'HHs. Extra 100%', 'Horas a pago por días compensatorios vencidos',
      'Sueldo Base', 'Colación', 'AFP', 'Salud 7% (Fonasa)', 'Seguro Cesantia Trabajador', 'Impuestos', 'Otros Descuentos', 'Capitalización Individual AFP', 'Seguro Invalidez y Supervivencia (SIS)'];
    const F = [2026, 1, '76434554-1', '11752337-3', '001', 'Juana', 'Alarcon', 'Cautivo', 30, 1000000, 1000000, 50000, 1050000, 820000, 180000, 0, 20000, 850000, 850000, 0, '', '1313', 'BECS', 0, 0, 0, 0, 0,
      1000000, 50000, 110000, 70000, 0, 20000, 0, 10000, 15000];
    const lib = II.leerLibroRemuneraciones([H, F]).libro!;
    const r = LT.liquidacionesDesdeLibro(lib, [], '76.434.554-1', 'x.xlsx');
    const l = r.liquidaciones[0];
    ok('Libro de remuneraciones: guarda la liquidación de cada trabajador con los montos del libro', r.liquidaciones.length === 1 && l.rentaAfectaImpuesto === 820000 && l.impuestoUnicoSegundaCategoria === 20000 && l.afpMonto === 110000 && l.saludMontoTotal === 70000 && l.totalAportesPatronales === 25000 && l.liquidoAPagar === 850000 && l.estado === 'CENTRALIZADA' && r.sinFicha.length === 1);
    ok('Libro de remuneraciones: no guarda el libro de otra empresa', !!LT.liquidacionesDesdeLibro(lib, [], '11.111.111-1').error); }
  { const II = await import('../src/utils/importacionInteligente');
    const H = ['Año', 'Mes', 'Rut de la Empresa', 'Rut del Trabajador', 'Código de Contrato', 'Nombre', 'Apellido Paterno', 'Apellido Materno', 'Días Trabajados', 'Sueldo Base', 'Remuneración Imponible', 'Remuneración No Imponible', 'Remuneración Total', 'Renta Tributable', 'Descuentos Legales', 'Otros Descuentos', 'Impuestos', 'Sueldo Liquido Mas Anticipo', 'Sueldo Liquido A Pago', 'Anticipos', 'Área', 'Centro Costo (cod)', 'Centro Costo', 'Días Licencia', 'Días Ausencia', 'HHs. Extra 50%', 'HHs. Extra 100%', 'Horas a pago por días compensatorios vencidos',
      'Sueldo Base', 'Colación', 'AFP', 'Salud 7% (Fonasa)', 'Seguro Cesantia Trabajador', 'Impuestos', 'Otros Descuentos', 'Capitalización Individual AFP', 'Seguro Invalidez y Supervivencia (SIS)'];
    const plan = [
      { code: '4102001', name: 'Costo de ventas', isImputable: true, requiereCentroCosto: true },
      { code: '2104001', name: 'AFP por pagar', isImputable: true },
      { code: '2104002', name: 'Fonasa por pagar (salud)', isImputable: true },
      { code: '2104003', name: 'Impuesto único por pagar', isImputable: true },
      { code: '2104009', name: 'Remuneraciones por pagar', isImputable: true, requiereAuxiliarRUT: true },
      { code: '2100000', name: 'PASIVO CIRCULANTE', isImputable: false },
    ];
    ok('Importación Talana: sugiere la cuenta del plan por el nombre del concepto (solo imputables)', II.sugerirCuentaConcepto('AFP', 'Haber', plan) === '2104001' && II.sugerirCuentaConcepto('Sueldo líquido a pago', 'Haber', plan) === '2104009' && II.sugerirCuentaConcepto('Cuota Sindical', 'Haber', plan) === '');
    const lineas: any[] = [
      { cuenta: '4102001', debe: 100, haber: 0, glosa: 'Sueldo Base' },
      { cuenta: '2100000', debe: 0, haber: 50, glosa: 'AFP' },
      { cuenta: '2104009', debe: 0, haber: 40, glosa: 'Sueldo líquido a pago' },
      { cuenta: '9999999', debe: 0, haber: 5, glosa: 'X' },
      { debe: 0, haber: 5, glosa: 'Cuota Sindical' },
    ];
    const pr = II.revisarContraPlan(lineas, plan);
    const tiene = (t: string) => pr.some(x => x.problema.includes(t));
    ok('Importación Talana: revisa cada línea contra el plan (sin cuenta, no existe, no imputable, exige CC, exige RUT)', tiene('no tiene cuenta') && tiene('no existe') && tiene('no es imputable') && tiene('centro de costo') && tiene('exige RUT'));
    const f = II.filasPlantilla([{ cuenta: '1', debe: 1, haber: 0, glosa: 'g' }], { fecha: '2026-01-31', periodo: '2026-01', glosa: 'R' });
    ok('Importación Talana: las filas no repiten el encabezado (va una sola vez)', f.length === 1 && f[0][0] !== 'NumeroComprobante');
    const reglas = { centros: { '1313|BECS': 'A101' }, cuentaPorPrefijo: { A: { codigo: '4102001', nombre: 'Costo de ventas' } }, items: {}, cuentaPorConcepto: { [II.CLAVE_LIQUIDO]: { codigo: '2104009', nombre: 'Remuneraciones por pagar' } } };
    const F = [2026, 1, '76434554-1', '11752337-3', '001', 'Juana', 'Alarcon', 'Cautivo', 30, 1000000, 1000000, 50000, 1050000, 820000, 180000, 0, 20000, 850000, 850000, 0, '', '1313', 'BECS', 0, 0, 0, 0, 0,
      1000000, 50000, 110000, 70000, 0, 20000, 0, 10000, 15000];
    const lib = II.leerLibroRemuneraciones([H, F]).libro;
    if (lib) {
      const res = II.generarComprobante(lib, reglas as any, plan);
      const liq = res.lineas.find(x => x.glosa === 'Sueldo líquido a pago');
      const afp = res.lineas.find(x => x.glosa === 'AFP');
      ok('Importación Talana: pregunta la cuenta de todo lo que no va por centro, y usa la confirmada o la sugerida', liq?.cuenta === '2104009' && liq?.rut === '11752337-3' && afp?.cuenta === '2104001' && res.pendientes.cuentas.some(c => c.concepto === 'AFP' && c.sugerido === '2104001') && !res.pendientes.cuentas.some(c => c.clave === II.CLAVE_LIQUIDO) && res.debe === res.haber);
    } else ok('Importación Talana: libro de prueba leído', false); }
  { const P = await import('../src/utils/previred105');
    const slip: any = { employeeId: 'e1', employeeRut: '28271447-7', employeeName: 'Felipe Adrian Abril Arias', pensionSystem: 'UNO', healthSystem: 'CRUZ_BLANCA', baseImponibleAfp: 2200000, afpMonto: 230120, sisMonto: 0, cotizacionEmpleadorLey21735: 77000, saludLegal7: 154000, saludMontoTotal: 160828, saludAdicionalIsapre: 6828, baseImponibleAfc: 2200000, afcTrabajadorMonto: 13200, afcEmpleadorMonto: 52800, mutualMonto: 0, diasTrabajados: 30, apvMonto: 0 };
    const emp: any = [{ id: 'e1', rut: '28271447-7', pensionSystem: 'UNO', healthSystem: 'CRUZ_BLANCA' }];
    const { texto } = P.generarArchivoPrevired105([slip], emp, '2026-11', { codigoMutual: '00', tasaSisPercent: 1.79 });
    const r = P.cuadraturaPrevired(P.leerArchivoPrevired105(texto).filas, '00');
    const g = (n: string) => r.grupos.find(x => x.grupo === n)?.subtotal;
    ok('Resumen Previred: igual al Informe de Cuadratura (Seguro Social, AFP con AFC, Isapre)', g('SEGURO SOCIAL') === 74800 && g('AFP') === 298320 && g('ISAPRE') === 160828 && r.total === 533948); }
  { const P = await import('../src/utils/previred105');
    // Caso real HAPPI nov-2026, con los valores que Previred espera
    const slip: any = { employeeId: 'e1', employeeRut: '28271447-7', employeeName: 'Felipe Adrian Abril Arias', employeeDepartment: 'OPERACIONES', pensionSystem: 'UNO', healthSystem: 'CRUZ_BLANCA', baseImponibleAfp: 2297546, afpMonto: 240323, sisMonto: 0, cotizacionEmpleadorLey21735: 80414, porcentajeLey21735: 3.5, saludLegal7: 160828, saludMontoTotal: 160828, saludAdicionalIsapre: 0, baseImponibleAfc: 2297546, afcTrabajadorMonto: 13785, afcEmpleadorMonto: 55141, mutualMonto: 21367, diasTrabajados: 30, apvMonto: 0 };
    const { texto } = P.generarArchivoPrevired105([slip], [{ id: 'e1', rut: '28271447-7', pensionSystem: 'UNO', healthSystem: 'CRUZ_BLANCA' } as any], '2026-11', { codigoMutual: '00', tasaSisPercent: 1.79 });
    const c = texto.split(';');
    ok('Previred: SIS en campo 29, Expectativa de Vida 0,71% en 94 y Rentabilidad Protegida 0,9% en 95 (desde ago-2026)', c[28] === '41126' && c[93] === '16313' && c[94] === '20678' && c[27] === '242621');
    ok('Previred: jornada en campo 93, renta imponible IPS con cotización ISL, sin centro de costo no inscrito', c[92] === '1' && c[63] === '2297546' && c[70] === '21367' && c[104] === ''); }
  { const cd = readFileSync('src/components/CompanyAccountingDashboard.tsx', 'utf8');
    ok('RCV: la cuenta del auxiliar no se cruza entre compras y ventas (auxiliar Ambos)', /auxCuentaCompra = cuentaGastoAux\(aux, accounts\)/.test(cd) && /auxCuentaVenta = cuentaIngresoAux\(aux, accounts\)/.test(cd) && /cuentaGastoId \|\| auxCuentaVenta \|\| rcvParams\?\.defaultSalesIncomeAccountId/.test(cd) && !/aux\?\.defaultExpenseOrIncomeAccountId \|\| rcvParams/.test(cd)); }
  {
    // Auxiliar con Cuenta Ingreso y Cuenta Gasto separadas (v1.53.0)
    const ctas = [
      { id: 'ven', code: '3101001', name: 'Ventas', type: 'Ingreso' },
      { id: 'gas', code: '4101001', name: 'Gastos generales', type: 'Gasto' },
      { id: 'act', code: '1201001', name: 'Maquinarias', type: 'Activo' },
    ];
    const nueva = { defaultIncomeAccountId: 'ven', defaultExpenseAccountId: 'gas' };
    ok('Auxiliar Ambos: ventas usan Cuenta Ingreso', cuentaIngresoAux(nueva, ctas) === 'ven');
    ok('Auxiliar Ambos: compras usan Cuenta Gasto', cuentaGastoAux(nueva, ctas) === 'gas');
    ok('Ficha antigua con cuenta de ingreso: no se usa en compras', cuentaGastoAux({ defaultExpenseOrIncomeAccountId: 'ven' }, ctas) === '' && cuentaIngresoAux({ defaultExpenseOrIncomeAccountId: 'ven' }, ctas) === 'ven');
    ok('Ficha antigua con cuenta de gasto: no se usa en ventas', cuentaIngresoAux({ defaultExpenseOrIncomeAccountId: 'gas' }, ctas) === '' && cuentaGastoAux({ defaultExpenseOrIncomeAccountId: 'gas' }, ctas) === 'gas');
    ok('Los campos nuevos mandan sobre el antiguo', cuentaGastoAux({ defaultExpenseOrIncomeAccountId: 'act', defaultExpenseAccountId: 'gas' }, ctas) === 'gas');
    const rep = repartirCuentaAntigua({ defaultExpenseOrIncomeAccountId: 'gas' }, ctas);
    ok('Repartir ficha antigua por naturaleza', rep.gasto === 'gas' && rep.ingreso === '');
    ok('Auxiliar sin cuentas: queda en blanco (manda Parámetros RCV)', cuentaGastoAux({}, ctas) === '' && cuentaIngresoAux(null, ctas) === '');
  }
  {
    // PDF: con el formato chileno de fechas instalado, los PDF se siguen generando (falla de la v1.42.3)
    instalarFechasEnPdf();
    let okPdf = false, fechaCL = false;
    try {
      const sl: any = { employeeName: 'TRABAJADORA PRUEBA', employeeRut: '11111111-1', diasTrabajados: 30, pensionSystem: 'HABITAT', afpTasa: 11.27, healthSystem: 'FONASA', contractType: 'PLAZO_FIJO', sueldoBasePactado: 500000, sueldoBaseProporcional: 500000, totalHaberesImponibles: 500000, totalHaberes: 500000, afpMonto: 56350, saludLegal7: 35000, totalDescuentos: 91350, liquidoAPagar: 408650, period: '2026-11' };
      const d = crearPdfLiquidacion(sl, { nombre: 'EMPRESA PRUEBA', rut: '1-9', giro: 'Desde 2026-11-30' }, 'Noviembre de 2026', r => r);
      const txt = Buffer.from(d.output('arraybuffer')).toString('latin1');
      okPdf = txt.length > 1000; fechaCL = txt.includes('30/11/2026');
    } catch { okPdf = false; }
    ok('PDF de liquidación se genera con el formato de fechas instalado', okPdf);
    ok('PDF: las fechas AAAA-MM-DD salen dd/mm/aaaa', fechaCL);
  }
  ok('Excel de auxiliares: lee todos los roles', leerRolAuxiliar('Honorarios') === 'Honorarios' && leerRolAuxiliar('Proveedor') === 'Acreedor' && leerRolAuxiliar('Cliente') === 'Deudor'
    && leerRolAuxiliar('Personal') === 'Personal' && leerRolAuxiliar('Trabajador') === 'Personal' && leerRolAuxiliar('Acreedores Varios') === 'Acreedores Varios'
    && leerRolAuxiliar('Deudores varios') === 'Deudores Varios' && leerRolAuxiliar('Ambos') === 'Ambos');
  ok('Excel de auxiliares: rol vacío o desconocido no cambia la ficha', leerRolAuxiliar('') === '' && leerRolAuxiliar('xyz') === '');
  {
    const ps = pestanasAuxiliares(['Deudor', 'Ambos', 'Honorarios', 'Socio']);
    const p = (k: string) => ps.find(x => x.key === k)!;
    ok('Pestañas de auxiliares: Ambos aparece en Proveedores y en Clientes', auxEnPestana('Ambos', p('PROVEEDORES')) && auxEnPestana('Ambos', p('CLIENTES')) && !auxEnPestana('Ambos', p('HONORARIOS')));
    ok('Pestañas de auxiliares: orden Todos, Proveedores, Clientes, Honorarios, Trabajadores, Varios', ps.slice(0, 7).map(x => x.label).join('|') === 'Todos|Proveedores|Clientes|Honorarios|Trabajadores|Deudores Varios|Acreedores Varios');
    ok('Pestañas de auxiliares: un rol nuevo tiene su propia pestaña', ps.some(x => x.label === 'Socio') && auxEnPestana('Socio', ps.find(x => x.label === 'Socio')!));
  }
  {
    const o = movimientoPersonal('2026-11', 'OBRA_FAENA', '2026-11-08', '');
    ok('Previred: contrato por obra que ingresa en el mes = código 7 con fecha desde', o.codigo === '7' && o.desde === '08-11-2026' && o.hasta === '');
    ok('Previred: indefinido que ingresa en el mes = código 1', movimientoPersonal('2026-11', 'INDEFINIDO', '2026-11-12').codigo === '1');
    const t = movimientoPersonal('2026-11', 'OBRA_FAENA', '2026-09-01', '2026-11-19');
    ok('Previred: término en el mes = código 2 con fecha hasta', t.codigo === '2' && t.hasta === '19-11-2026' && t.desde === '');
    const am = movimientoPersonal('2026-11', 'OBRA_FAENA', '2026-11-06', '2026-11-24');
    ok('Previred: obra que ingresa y termina en el mes = código 7 con fecha inicio y término', am.codigo === '7' && am.desde === '06-11-2026' && am.hasta === '24-11-2026' && !am.aviso);
    const n = movimientoPersonal('2026-11', 'INDEFINIDO', '2025-01-01', '', 30);
    ok('Previred: sin cambios en el mes = código 0 sin aviso', n.codigo === '0' && !n.aviso);
    ok('Previred: menos de 30 días sin fechas en el mes = aviso', !!movimientoPersonal('2026-11', 'OBRA_FAENA', '2026-01-01', '', 23).aviso);
  }
  {
    // Nuevas habilidades (Camino 1): movimiento de personal, tasa de honorarios, caja/banco al revés
    const { HABILIDADES_TRIBUTARIO: HT } = await import('../src/agentes/tributario/controles');
    const { CONTROLES_REVISOR: CR } = await import('../src/agentes/revisor/controles');
    const hab = (arr: any[], id: string) => arr.find(h => h.id === id);
    const base: any = { periodo: '2026-11', hoy: '2026-12-11', vouchers: [], accounts: [], rcv: [], liquidaciones: [], f29: [], parametrosRcv: null, parametrosF29: null, conciliaciones: [] };
    const slips = [{ period: '2026-11', employeeId: 'e1', employeeRut: '15460491-K', employeeName: 'BRIONES', diasTrabajados: 19, contractType: 'OBRA_FAENA' },
      { period: '2026-11', employeeId: 'e2', employeeRut: '13037925-7', employeeName: 'VEGA', diasTrabajados: 23, contractType: 'OBRA_FAENA' }];
    const trab = [{ id: 'e1', rut: '15.460.491-K', hireDate: '2026-11-06', terminationDate: '2026-11-24' }, { id: 'e2', rut: '13.037.925-7', hireDate: '2026-01-02' }];
    const hm = hab(HT, 'sueldos.movimientos').ejecutar({ ...base, liquidaciones: slips, trabajadores: trab });
    ok('Agente Tributario: avisa trabajador con menos de 30 días sin fecha que lo explique', hm.some((h: any) => h.estado === 'OBSERVACION' && h.cifras[0].valor === 1 && /VEGA/.test(h.evidencia[0].ref)));
    const hm2 = hab(HT, 'sueldos.movimientos').ejecutar({ ...base, liquidaciones: slips.slice(0, 1), trabajadores: trab });
    ok('Agente Tributario: movimiento listo (código 7 con inicio y término)', hm2.length === 1 && hm2[0].estado === 'OK' && /código 7 desde 06\/11\/2026 hasta 24\/11\/2026/.test(hm2[0].detalle));
    const rcvH = [{ period: '2026-11', tipoRegistro: 'Honorarios', folio: '10', rutEmisor: '11111111-1', montoBruto: 100000, montoRetencion: 15250 },
      { period: '2026-11', tipoRegistro: 'Honorarios', folio: '11', rutEmisor: '22222222-2', montoBruto: 100000, montoRetencion: 13750 }];
    const ht = hab(HT, 'honorarios.tasa').ejecutar({ ...base, rcv: rcvH });
    ok('Agente Tributario: boleta con retención distinta a la tasa del año', ht.length === 1 && ht[0].estado === 'OBSERVACION' && ht[0].cifras[0].valor === 1 && ht[0].cifras[1].valor === 1500);
    const accs = [{ id: 'CJ', code: '1101001', name: 'Caja', isImputable: true }, { id: 'G', code: '4101001', name: 'Gastos', isImputable: true }];
    const vs = [{ status: 'Contabilizado', date: '2026-11-10', period: '2026-11', lines: [{ accountId: 'G', debit: 5000, credit: 0 }, { accountId: 'CJ', debit: 0, credit: 5000 }] }];
    const hc = hab(CR, 'saldos.caja_banco').ejecutar({ ...base, accounts: accs, vouchers: vs });
    ok('Agente Revisor: caja con saldo acreedor es diferencia', hc.length === 1 && hc[0].estado === 'DIFERENCIA' && hc[0].cifras[0].valor === -5000);
  }
  {
    const l = limpiarPregunta('Por qué la factura 45812 de 76.123.456-7 por $1.250.000 no cuadra? escribir a juan@empresa.cl');
    ok('Preguntas a los agentes: se quitan RUT, montos, folios y correos', !/76\.123|1\.250|45812|juan@/.test(l) && /\[RUT\]/.test(l) && /\[monto\]/.test(l));
    ok('Preguntas a los agentes: misma pregunta con otras palabras = mismo tema', temaDePregunta('¿Revisan el impuesto específico a los combustibles?') === temaDePregunta('revisar impuesto especifico combustibles'));
    const c = buscarHabilidades('¿revisan que la retención de honorarios esté bien calculada con la tasa?', HAB_TODAS);
    ok('Preguntas a los agentes: encuentra la habilidad que ya responde', c.length > 0 && c.some(x => x.habilidad.id === 'honorarios.tasa'));
    ok('Preguntas a los agentes: entiende siglas (IVA, F29)', buscarHabilidades('¿cuadra el IVA del RCV con el F29?', HAB_TODAS).some(x => x.habilidad.id === 'iva.f29' || /F29/.test(x.habilidad.nombre)));
    ok('Preguntas a los agentes: "resumen formulario 29 (f.29) enero 2026" lleva al módulo F29', buscarModulos('resumen formulario 29 (f.29) mes de enero 2026')[0]?.id === 'formulario29' && buscarModulos('resuen F.29 enero')[0]?.id === 'formulario29');
    ok('Preguntas a los agentes: el año no se borra como dato', limpiarPregunta('F29 de enero 2026, folio 458122') === 'F29 de enero 2026, folio [número]');
    ok('Preguntas a los agentes: tema nuevo (combustibles) no se manda a un módulo cualquiera', buscarModulos('como aplica el impuesto a los combustibles?').length === 0);
    ok('Preguntas a los agentes: tema desconocido no inventa habilidad', buscarHabilidades('impuesto especifico combustibles diesel camiones', HAB_TODAS).length === 0);
    ok('Preguntas a los agentes: sugiere el agente que debe aprender', agenteSugerido('impuesto especifico combustibles diesel', HAB_TODAS) === 'fiscal');
    const g = agruparPorTema([{ tema: 'a', agente: 'guardian', texto: 'x', estado: 'SIN_RESPUESTA', creadoEn: '', creadoPor: '' } as any, { tema: 'b', agente: 'fiscal', texto: 'y', estado: 'SIN_RESPUESTA', creadoEn: '', creadoPor: '' } as any, { tema: 'b', agente: 'fiscal', texto: 'y2', estado: 'SIN_RESPUESTA', creadoEn: '', creadoPor: '' } as any]);
    ok('Coordinador: agrupa por tema, el más pedido primero', g.length === 2 && g[0].tema === 'b' && g[0].preguntas.length === 2);
  }
  {
    // Tesorería: vencimientos y cuentas por pagar
    const { HABILIDADES_TESORERIA: HTe } = await import('../src/agentes/tesoreria/controles');
    const h = HTe.find(x => x.id === 'pagos.vencimientos')!;
    const accs = [{ id: 'PR', code: '2101001', name: 'Proveedores', isImputable: true }, { id: 'G', code: '4101001', name: 'Gastos', isImputable: true }];
    const ln = (cr: number, rut: string, folio: string, due?: string) => [{ accountId: 'G', debit: cr, credit: 0 }, { accountId: 'PR', debit: 0, credit: cr, auxiliaryRut: rut, auxiliaryName: 'PROV ' + rut, documentRef: '33-' + folio, ...(due ? { dueDate: due } : {}) }];
    const vs = [
      { id: 'v1', voucherNumber: 1, status: 'Valido', date: '2026-11-05', period: '2026-11', lines: ln(100000, '11111111-1', '10', '2026-12-01') },
      { id: 'v2', voucherNumber: 2, status: 'Valido', date: '2026-11-20', period: '2026-11', lines: ln(50000, '22222222-2', '11', '2026-12-15') },
      { id: 'v3', voucherNumber: 3, status: 'Valido', date: '2026-11-25', period: '2026-11', lines: ln(30000, '33333333-3', '12', '2027-01-30') },
      { id: 'v4', voucherNumber: 4, status: 'Valido', date: '2026-11-28', period: '2026-11', lines: ln(20000, '44444444-4', '13') },
    ];
    const r = h.ejecutar({ periodo: '2026-11', hoy: '2026-12-12', vouchers: vs, accounts: accs, rcv: [{ rutEmisor: '44444444-4', folio: '13', fechaVencimiento: '2026-12-18' }], liquidaciones: [], f29: [], parametrosRcv: { defaultSupplierAccountId: 'PR' }, parametrosF29: null, pareos: [], fechaVencimientos: '2026-12-19' } as any);
    const cf = (e: string) => r[0].cifras.find(c => c.etiqueta.startsWith(e))!.valor;
    ok('Tesorería: vencimientos y cuentas por pagar (total, vencido, por vencer a la fecha elegida, sin fecha)', r.length === 1 && cf('Total') === 200000 && cf('Vencido') === 100000 && cf('Vence hasta') === 70000 && cf('Sin fecha') === 0 && /19\/12\/2026/.test(r[0].detalle));
    ok('Preguntas a los agentes: "¿qué vence esta semana?" lleva a Vencimientos', buscarHabilidades('¿qué proveedores vencen esta semana?', HAB_TODAS)[0]?.habilidad.id === 'pagos.vencimientos' && buscarHabilidades('cuentas por pagar', HAB_TODAS)[0]?.habilidad.id === 'pagos.vencimientos');
  }
  ok('Glosa RCV: concepto / F.folio - razón social', glosaComprobante({ concepto: 'ARTS DE ASEO', tipoDoc: '33', folio: '37933', nombre: 'PH SOLUCIONES SPA', tipoRegistro: 'Compra' }) === 'ARTS DE ASEO / F.37933 - PH SOLUCIONES SPA');
  ok('Glosa RCV: exenta FE, nota de crédito NC, honorarios BH', glosaComprobante({ tipoDoc: '34', folio: '5', nombre: 'X', tipoRegistro: 'Compra' }) === 'COMPRA / FE.5 - X'
    && glosaComprobante({ concepto: 'ARTS DE ASEO', tipoDoc: '61', folio: '88', nombre: 'X' }) === 'ARTS DE ASEO / NC.88 - X'
    && glosaComprobante({ tipoDoc: 'BHE', folio: '12', nombre: 'JUAN', tipoRegistro: 'Honorarios' }) === 'HONORARIOS / BH.12 - JUAN');
  ok('Glosa RCV: sin glosa sugerida en venta = VENTA', glosaComprobante({ tipoDoc: '33', folio: '9', nombre: 'CLIENTE', tipoRegistro: 'Venta' }) === 'VENTA / F.9 - CLIENTE');
  {
    const ambos = { role: 'Ambos', defaultGloss: 'SEGUROS DE VIDA', defaultGlossVentas: 'SERVICIO CALL CENTER' };
    ok('Glosa RCV: auxiliar Ambos usa glosa compras y glosa ventas por separado', conceptoAuxiliar(ambos, 'Compra') === 'SEGUROS DE VIDA' && conceptoAuxiliar(ambos, 'Venta') === 'SERVICIO CALL CENTER');
    ok('Glosa RCV: Ambos sin glosa ventas no usa la de compras en ventas', conceptoAuxiliar({ role: 'Ambos', defaultGloss: 'SEGUROS DE VIDA' }, 'Venta') === '');
    ok('Glosa RCV: cliente usa su glosa en ventas; un proveedor no la usa en ventas', conceptoAuxiliar({ role: 'Deudor', defaultGloss: 'ASESORIAS' }, 'Venta') === 'ASESORIAS' && conceptoAuxiliar({ role: 'Acreedor', defaultGloss: 'ARTS DE ASEO' }, 'Venta') === '' && conceptoAuxiliar({ role: 'Deudor', defaultGloss: 'ARTS DE ASEO' }, 'Compra') === 'ARTS DE ASEO');
  }
  {
    // Diagnóstico mes a mes de la conciliación: un salto de saldo en febrero y una línea APERTURA en enero
    const L = (id: string, date: string, desc: string, charge: number, deposit: number, st = 'Pendiente') => ({ id, date, description: desc, charge, deposit, matchedStatus: st } as any);
    const lineas = [L('a', '2026-01-01', 'APERTURA', 0, 1000, 'Conciliado'), L('b', '2026-01-10', 'PAGO', 200, 0), L('c', '2026-02-05', 'DEP', 0, 300)];
    const recs = [{ period: '2026-01', bankInitialBalance: 0, bankFinalBalance: 800 }, { period: '2026-02', bankInitialBalance: 900, bankFinalBalance: 1200 }];
    const f = diagnosticarConciliacion({ recs, lineas, movLibros: [], vouchers: [], cuenta: { id: 'B' }, hasta: '2026-02' });
    const c = conclusionesDiagnostico(f);
    ok('Diagnóstico conciliación: detecta salto de saldo entre meses', f.length === 2 && f[1].saltoSaldo === 100 && c.some(x => /02\/2026: el saldo inicial/.test(x)));
    const vs: any[] = [
      { voucherNumber: 10, status: 'Valido', date: '2026-05-04', period: '2026-01', lines: [{ accountId: 'B', debit: 0, credit: 500 }, { accountId: 'P', debit: 500, credit: 0 }] },
      { voucherNumber: 11, status: 'Valido', date: '2026-01-20', period: '2026-01', lines: [{ accountId: 'B', debit: 0, credit: 300 }, { accountId: 'G', debit: 200, credit: 0 }] },
    ];
    const f2 = diagnosticarConciliacion({ recs, lineas, movLibros: [], vouchers: vs, cuenta: { id: 'B' }, hasta: '2026-01' });
    const c2 = conclusionesDiagnostico(f2);
    ok('Diagnóstico conciliación: comprobante descuadrado que toca el banco y fecha de otro mes', f2[0].descuadrados.length === 1 && f2[0].fechaFueraDePeriodo.length === 1 && c2.some(x => /descuadrado/.test(x)) && c2.some(x => /fecha de otro mes/.test(x)));
    ok('Diagnóstico conciliación: la APERTURA como movimiento con saldo inicial cero es correcta (no avisa)', f[0].lineasApertura.length === 1 && !c.some(x => /APERTURA/.test(x)));
    const f3 = diagnosticarConciliacion({ recs: [{ period: '2026-01', bankInitialBalance: 500, bankFinalBalance: 1300 }], lineas: [L('a', '2026-01-01', 'APERTURA', 0, 1000), L('b', '2026-01-10', 'PAGO', 200, 0)], movLibros: [], vouchers: [], cuenta: { id: 'B' }, hasta: '2026-01' });
    ok('Diagnóstico conciliación: APERTURA con saldo inicial distinto de cero sí avisa (se cuenta dos veces)', conclusionesDiagnostico(f3).some(x => /dos veces/.test(x)));
    const f4 = diagnosticarConciliacion({ recs: [{ period: '2026-03', bankInitialBalance: 0, bankFinalBalance: -14000000 }], lineas: [L('x', '2026-03-05', 'TRANSF', 7000000, 0), L('y', '2026-03-05', 'TRANSF', 7000000, 0)].map((l, i) => ({ ...l, documentNumber: String(100 + i) })), movLibros: [], vouchers: [], cuenta: { id: 'B' }, hasta: '2026-03' });
    ok('Diagnóstico conciliación: tramos de $7.000.000 el mismo día con N° distinto no son repetidos', f4[0].duplicados === 0 && !conclusionesDiagnostico(f4).some(x => /repetido/.test(x)));
  }
  {
    const plan = [{ id: 'A', code: '1', name: 'A', isImputable: true }, { id: 'B', code: '2', name: 'B', isImputable: true }] as any;
    const lin = [{ accountId: 'A', debit: 100, credit: 0 }, { accountId: 'B', debit: 0, credit: 100 }] as any;
    const e1 = validarCC({ date: '2026-05-04', period: '2026-04', gloss: 'x', lines: lin }, plan, () => null);
    const e2 = validarCC({ date: '2026-05-04', period: '2026-05', gloss: 'x', lines: lin }, plan, () => null);
    ok('Comprobante: fecha y período de meses distintos se rechaza', e1.some(x => /mismo mes/.test(x)) && !e2.some(x => /mismo mes/.test(x)));
  }
  {
    const { parseBankCartola } = await import('../src/utils/bankCartolaParser');
    const m = [['Fecha', 'Descripción', 'N° Doc', 'Cargo', 'Abono'], ['-201.057', 'Transf', '', '19', ''], ['MONTO', 'DESCRIPCION MOVIMIENTO', '', '', ''], ['12/05/2026', 'PAGO PROVEEDOR', '7', '', '1656']];
    const res: any = parseBankCartola(m as any, '2026-05', 'AUTO', []);
    ok('Cartola Excel: filas con montos o títulos en la columna de fecha no se cargan', res.newLines.length === 1 && res.newLines[0].date === '2026-05-12');
  }
  ok('Diagnóstico conciliación: una cartola con período inválido no cuelga el diagnóstico', diagnosticarConciliacion({ recs: [{ period: '-201.05' } as any, { period: '2026-05', bankInitialBalance: 0, bankFinalBalance: 0 }], lineas: [], movLibros: [], vouchers: [], cuenta: { id: 'B' }, hasta: '2026-05' }).length === 1);
  {
    const vs: any[] = [{ id: 'v1', voucherNumber: 900, status: 'Valido', date: '2026-06-10', period: '2026-06', gloss: 'Pago', lines: [{ accountId: 'B', debit: 0, credit: 1000000 }, { accountId: 'P', debit: 1000000, credit: 0 }] }];
    const ls: any[] = [{ id: 'l1', date: '2026-06-10', description: 'TRANSF', charge: 1076535, deposit: 0, matchedStatus: 'Conciliado', matchedVoucherId: 'v1' },
      { id: 'l2', date: '2026-06-12', description: 'X', charge: 0, deposit: 5, matchedStatus: 'Conciliado', matchedVoucherId: 'zz', matchedVoucherNumber: 77 }];
    const cs = buscarCausasDescuadre({ lineas: ls, movLibros: [], vouchers: vs, cuenta: { id: 'B' }, periodo: '2026-06', diferencia: 76535 });
    ok('Descuadre: encuentra conciliación con montos distintos y conciliado con comprobante inexistente', cs.some(c => /montos distintos/.test(c.tipo) && Math.abs(c.monto) === 76535) && cs.some(c => /inexistente/.test(c.tipo)));
  }
  { const RR = await import('../src/utils/resumenPorRut');
    const D = [
      { tipoRegistro: 'Venta', tipoDoc: '33', folio: '309', fechaEmision: '2026-11-30', period: '2026-11', rutReceptor: '76.111.111-1', razonSocialReceptor: 'CLIENTE X', montoNeto: 6378779, montoIva: 1211968, montoTotal: 7590747 },
      { tipoRegistro: 'Venta', tipoDoc: '33', folio: '306', fechaEmision: '2026-11-09', period: '2026-11', rutReceptor: '76111111-1', razonSocialReceptor: 'CLIENTE X', montoNeto: 3722974, montoIva: 707365, montoTotal: 4430339 },
      { tipoRegistro: 'Venta', tipoDoc: '33', folio: '303', fechaEmision: '2026-10-20', period: '2026-10', rutReceptor: '76111111-1', razonSocialReceptor: 'CLIENTE X', montoNeto: 7455112, montoIva: 1416471, montoTotal: 8871583 },
      { tipoRegistro: 'Venta', tipoDoc: '33', folio: '303', fechaEmision: '2026-10-20', period: '2026-10', rutReceptor: '76111111-1', razonSocialReceptor: 'CLIENTE X', montoNeto: 7455112, montoIva: 1416471, montoTotal: 8871583 },
      { tipoRegistro: 'Venta', tipoDoc: '61', folio: '12', fechaEmision: '2026-11-15', period: '2026-11', rutReceptor: '76111111-1', razonSocialReceptor: 'CLIENTE X', montoNeto: 100000, montoIva: 19000, montoTotal: 119000 },
      { tipoRegistro: 'Venta', tipoDoc: '33', folio: '400', fechaEmision: '2026-12-01', period: '2026-12', rutReceptor: '76111111-1', razonSocialReceptor: 'CLIENTE X', montoNeto: 1, montoIva: 0, montoTotal: 1 },
      { tipoRegistro: 'Compra', tipoDoc: '33', folio: '5', fechaEmision: '2026-11-01', period: '2026-11', rutEmisor: '76111111-1', razonSocialEmisor: 'CLIENTE X', montoNeto: 10, montoIva: 2, montoTotal: 12 },
      { tipoRegistro: 'Honorarios', tipoDoc: 'BHE', folio: '7', fechaEmision: '2026-11-03', period: '2026-11', rutEmisor: '12345678-5', razonSocialEmisor: 'JUAN', montoBruto: 1000000, montoRetencion: 152500, montoLiquido: 847500 },
    ];
    const r1 = RR.resumenPorRut(D, 'Venta', '76.111.111-1', '2026-10-01', '2026-11-30');
    ok('Resumen por RUT: suma todas las facturas del cliente en el rango (sin duplicados), y la NC resta',
      r1.totales.documentos === 4 && r1.totales.neto === 6378779 + 3722974 + 7455112 - 100000 && r1.totales.total === 7590747 + 4430339 + 8871583 - 119000 && r1.filas[0].folio === '303');
    ok('Resumen por RUT: compras y ventas del mismo RUT van separadas', RR.resumenPorRut(D, 'Compra', '76111111-1', '', '').totales.total === 12);
    const h = RR.resumenPorRut(D, 'Honorarios', '12.345.678-5', '2026-01-01', '2026-12-31');
    ok('Resumen por RUT: honorarios suma bruto, retención y líquido', h.totales.bruto === 1000000 && h.totales.retencion === 152500 && h.totales.liquido === 847500);
    ok('Resumen por RUT: lista de clientes con cantidad de documentos', RR.contrapartes(D, 'Venta').length === 1 && RR.contrapartes(D, 'Venta')[0].documentos === 6);
    ok('Resumen por RUT: la O/C sale de la referencia 801 del XML', RR.ordenesDeCompra('<DTE><Referencia><TpoDocRef>801</TpoDocRef><FolioRef>2731</FolioRef></Referencia><Referencia><TpoDocRef>HES</TpoDocRef><FolioRef>9</FolioRef></Referencia></DTE>').join() === '2731');
    ok('Resumen por RUT: fechas dd/mm/aaaa', RR.fechaCl('2026-11-09') === '09/11/2026'); }
  { const II = await import('../src/utils/importacionInteligente');
    const plan = [{ code: '1104003', name: 'CTA CTE TRABAJADORES', requiereDocumento: true, requiereVencimiento: true }, { code: '1104012', name: 'SOBREGIRO', requiereDocumento: true, requiereCentroCosto: true }];
    const L: any[] = [{ cuenta: '1104003', debe: 0, haber: 10, glosa: 'Descuento Anticipo', rut: '11.752.337-3' }, { cuenta: '1104012', debe: 5, haber: 0, glosa: 'Sobregiro' }];
    const p0 = II.preguntasRequisitos(L, plan);
    ok('Importación inteligente: pregunta una vez por cuenta lo que exige y el libro no trae', p0.length === 2 && p0[0].falta.join() === 'documento,vencimiento' && p0[1].falta.join() === 'documento,centroCosto');
    const req = { '1104003': { documento: { tipo: 'REM', folio: 'rut' as const }, vencimiento: { modo: 'diaMesSiguiente' as const, dia: 10 } }, '1104012': { documento: { tipo: 'REM', folio: 'periodo' as const }, centroCosto: 'A101' } };
    const L2 = II.completarRequisitos(L, plan, req, 2026, 12);
    ok('Importación inteligente: aplica lo aprendido (folio por RUT o período, vencimiento del mes siguiente, CC)',
      L2[0].folioDoc === '11752337' && L2[0].vencimiento === '2027-01-10' && L2[1].folioDoc === '202612' && L2[1].centroCosto === 'A101' && II.preguntasRequisitos(L2, plan).length === 0 && II.revisarContraPlan(L2, plan).length === 0);
    const f = II.filasPlantilla([L2[0]], { fecha: '2026-12-31', periodo: '2026-12', glosa: 'R' });
    ok('Importación inteligente: el Excel trae tipo, N° de documento y vencimiento', f[0][12] === 'REM' && f[0][13] === '11752337' && f[0][14] === '2027-01-10');
    const L3 = II.completarRequisitos([{ cuenta: '1104003', debe: 0, haber: 1, glosa: 'Descuento Anticipo', rut: '1-9' }, { cuenta: '1104003', debe: 0, haber: 1, glosa: 'Descuento préstamo N°1', rut: '1-9' }, { cuenta: '1104003', debe: 0, haber: 1, glosa: 'Otros Descuentos', rut: '1-9' }] as any, plan,
      { '1104003': { documento: { tipo: II.TIPO_SEGUN_CONCEPTO, folio: 'periodo' as const }, vencimiento: { modo: 'finMes' as const } } }, 2026, 6);
    ok('Importación inteligente: el tipo de documento sale del descuento (Anticipo, Préstamo, Otro) y el RUT sigue de auxiliar',
      L3.map(x => x.tipoDoc).join() === 'ANTICIPO,PRESTAMO,OTRO' && L3[0].folioDoc === '202606' && L3[0].vencimiento === '2026-06-30' && L3[0].rut === '1-9');
    ok('Importación inteligente: lo respondido queda en las reglas al guardar', !!II.aprender({ centros: {}, cuentaPorPrefijo: {}, items: {}, requisitos: req } as any, { conceptos: [], trabajadores: [] } as any, {}).requisitos?.['1104003']); }
  { const II = await import('../src/utils/importacionInteligente');
    const C = (nombre: string, seccion: any, total = 100): any => ({ col: 0, nombre, clave: II.norm(nombre), seccion, total });
    const R0: any = { centros: {}, cuentaPorPrefijo: {}, items: {} };
    ok('Importación inteligente: un descuento mezclado con haberes o aportes se reconoce por el nombre (no pide ítem)',
      II.seccionDe(C('Descuento Anticipo', 'haber'), R0) === 'descTrabajador' && II.seccionDe(C('Retencion Judicial 1', 'empleador'), R0) === 'descTrabajador'
      && II.seccionDe(C('Otros Descuentos', 'haber'), R0) === 'descTrabajador' && II.seccionDe(C('Cuota Sindical', 'haber'), R0) === 'descTrabajador');
    ok('Importación inteligente: no confunde aportes del empleador ni rebajas de haberes con descuentos',
      II.seccionDe(C('Seguro Cesantia Empleador', 'empleador'), R0) === 'empleador' && II.seccionDe(C('Descuento Horas Sindicales', 'haber', -81), R0) === 'haber' && II.seccionDe(C('Sueldo Base', 'haber'), R0) === 'haber');
    const LB = (anticipoEnHaber: boolean): any => ({ anio: 2026, mes: 10, trabajadores: [], conceptos: [C('Sueldo Base', 'haber', 1000), C('Descuento Anticipo', 'haber', 100), C('AFP', 'legal', 100)],
      totales: { remuneracionTotal: anticipoEnHaber ? 1100 : 1000, descuentosLegales: 100, otrosDescuentos: anticipoEnHaber ? 0 : 100, impuestos: 0, liquidoMasAnticipo: 0, liquidoAPago: 0, anticipos: 0 } });
    ok('Importación inteligente: si el libro cuadra tal como viene, manda el libro (el nombre no lo cambia)', II.usarNombreEn(LB(true)) === false && II.seccionesDudosas(LB(true), R0).length === 0);
    ok('Importación inteligente: el nombre corrige la posición solo si así el libro cuadra', II.usarNombreEn(LB(false)) === true && II.seccionesDudosas(LB(false), R0).join() === 'descuento anticipo');
    const R1: any = { ...R0, secciones: { 'descuento anticipo': 'descTrabajador' } };
    const ex = II.explicarDescuadre(LB(true), R1, -200);
    ok('Importación inteligente: explica el descuadre por el concepto reclasificado (mueve el doble: sale del Debe y entra al Haber)', ex.cambios.length === 1 && ex.explicado === -200 && ex.resto === 0);
    ok('Importación inteligente: explica cada concepto al preguntar (sobregiro por cobrar, descuento de sobregiro, asignación familiar)',
      /cobrar/.test(II.ayudaConcepto('sobregiro', 'Debe')) && /rebaja/.test(II.ayudaConcepto('descuento sobregiro mes anterior', 'Haber')) && /Fonasa|Caja/.test(II.ayudaConcepto('asignacion familiar retroactiva', 'Debe'))
      && II.sugerirCuentaConcepto('Asignación Familiar', 'Debe', [{ code: '2104002', name: 'Fonasa por pagar', isImputable: true }]) === '2104002');
    ok('Importación inteligente: los conceptos pedidos de nuevo siguen pendientes al guardar reglas (también en otra sesión)',
      (II.aprender({ ...R0, preguntar: ['sobregiro', 'asignacion familiar'] } as any, { conceptos: [], trabajadores: [] } as any, {}).preguntar || []).join() === 'sobregiro,asignacion familiar');
    ok('Importación inteligente: lo que dice el contador manda sobre la posición y el nombre',
      II.seccionDe(C('Descuento Anticipo', 'haber'), { ...R0, secciones: { 'descuento anticipo': 'haber' } }) === 'haber' && II.seccionDe(C('Bono X', 'haber'), { ...R0, secciones: { 'bono x': 'descTrabajador' } }) === 'descTrabajador'); }
  { const PV = await import('../src/servicios/previred');
    const m = PV.mezclarConBase('2026-12', { uf: 30, utm: 72802, topeImponibleAfpUf: 90 });
    ok('Remuneraciones: una UF imposible (ej. 30) nunca se usa: queda la oficial o 0 (sin publicar, el mes no se procesa)', m.uf !== 30 && (m.uf === 0 || PV.ufValida(m.uf)) && m.utm === 72802);
    ok('Remuneraciones: UF y UTM válidas se respetan', PV.mezclarConBase('2026-12', { uf: 41678.5, utm: 72802 }).uf === 41678.5 && !PV.ufValida(30) && PV.ufValida(41678.5) && !PV.utmValida(30)); }
  { const RD = await import('../src/utils/rcvDuplicados');
    const base: any = { tipoRegistro: 'Honorarios', rutEmisor: '20.679.560-3', folio: '10', period: '2026-09', fechaEmision: '2026-09-30' };
    const a1 = { ...base, id: 'a', tipoDoc: 'BH' }, a2 = { ...base, id: 'b', tipoDoc: 'BHE', rutEmisor: '20679560-3' };
    ok('RCV: la boleta de honorarios del SII (BH) y la del archivo (BHE) son el mismo documento: no se duplica',
      RD.claveDte(a1) === RD.claveDte(a2) && RD.revisarDuplicados([a1, a2] as any, () => false).sobran.length === 1 && RD.tipoDocNormalizado('BTE') !== 'BHE'); }
  { const RI = await import('../src/utils/rcvIva');
    const d: any = { tipoRegistro: 'Compra', tipoDoc: '33', montoNeto: 44197, montoExento: 29741, montoIva: 0, montoIvaNoRecuperable: 29741, montoOtrosImpuestos: 59482,
      otrosImpuestos: [{ codigo: '35', nombre: 'Gasolina', valor: 29741 }, { codigo: 'SD', nombre: 'Impto. sin derecho', valor: 29741, sinDerecho: true }], montoTotal: 82335 };
    const c: any = RI.cuadrarCompraContraTotal(d);
    ok('RCV combustible: un impuesto repetido en exento, IVA no recuperable y "sin derecho" queda una sola vez y cuadra con el total',
      c.montoExento === 0 && c.otrosImpuestos.length === 1 && c.otrosImpuestos[0].codigo === '35' && c.montoIvaNoRecuperable === 8397 && 44197 + 8397 + 29741 === 82335 && !!c._ajusteTotal);
    const bien: any = { tipoRegistro: 'Compra', montoNeto: 100000, montoIva: 19000, montoExento: 0, montoTotal: 119000 };
    const sinMarca: any = { ...d, montoIvaNoRecuperable: 0, montoExento: 29741 + 8397 };
    sinMarca.montoExento = 29741; sinMarca.montoTotal = 82335;
    ok('RCV: si el RCV no marcó IVA no recuperable, el sistema no decide que el faltante lo sea', RI.cuadrarCompraContraTotal(sinMarca) === sinMarca);
    ok('RCV: un documento que ya cuadra no se toca', RI.cuadrarCompraContraTotal(bien) === bien);
    const raro: any = { tipoRegistro: 'Compra', montoNeto: 100, montoIva: 0, montoExento: 50, montoTotal: 999, otrosImpuestos: [] };
    ok('RCV: si no se puede explicar con el total, no se inventa nada', RI.cuadrarCompraContraTotal(raro) === raro); }
  { const II = await import('../src/utils/importacionInteligente');
    const plan = [{ code: '2102005', requiereAuxiliarRUT: false }, { code: '2105007' }, { code: '2105005' }, { code: '1104003', requiereAuxiliarRUT: true, requiereDocumento: true }];
    const L: any[] = [
      { cuenta: '2102005', debe: 0, haber: 10000, glosa: 'Descuento Cuenta Dos AFP', rut: '1-9', razonSocial: 'A', centroCosto: 'A101', item: 'X' },
      { cuenta: '2102005', debe: 0, haber: 20000, glosa: 'Descuento Cuenta Dos AFP', rut: '2-7', razonSocial: 'B' },
      { cuenta: '2105007', debe: 0, haber: 5000, glosa: 'Cuota Sindical', rut: '1-9' }, { cuenta: '2105007', debe: 0, haber: 5000, glosa: 'Cuota Sindical', rut: '2-7' },
      { cuenta: '2105005', debe: 0, haber: 70000, glosa: 'Retencion Judicial 1', rut: '1-9', razonSocial: 'A' },
      { cuenta: '1104003', debe: 0, haber: 1000, glosa: 'Descuento Anticipo', rut: '1-9', tipoDoc: 'Préstamo', folioDoc: '202610' },
    ];
    const F = II.aplicarAnalisisDelPlan(L, plan);
    const afp = F.filter(x => x.cuenta === '2102005'), sind = F.filter(x => x.cuenta === '2105007');
    ok('Importación inteligente: manda el plan — cuentas sin análisis van en una línea, sin RUT ni centro de costo (AFP, cuotas sindicales)',
      afp.length === 1 && afp[0].haber === 30000 && !afp[0].rut && !afp[0].centroCosto && !afp[0].item && sind.length === 1 && sind[0].haber === 10000 && !sind[0].rut);
    ok('Importación inteligente: la retención judicial conserva el RUT; la cuenta que exige RUT lo conserva; tipo de documento en MAYÚSCULA sin acentos',
      F.find(x => x.cuenta === '2105005')!.rut === '1-9' && F.find(x => x.cuenta === '1104003')!.rut === '1-9' && F.find(x => x.cuenta === '1104003')!.tipoDoc === 'PRESTAMO'
      && F.reduce((t, x) => t + x.haber, 0) === L.reduce((t, x) => t + x.haber, 0)); }
  { const PC = await import('../src/utils/payrollCalculator');
    const CI = await import('../src/utils/chileanEconomicIndicators');
    const g = (p: string) => PC.getPrevisionalParametersForPeriod(p);
    ok('Indicadores por mes: sueldo mínimo oficial de cada mes (2024 ene $470.000, 2025 ene-abr $510.000, may $529.000, 2026 may $553.553) y 0 si aún no se publica',
      g('2024-03').imm === 470000 && g('2024-07').imm === 500000 && g('2025-03').imm === 510000 && g('2025-06').imm === 529000 && g('2026-05').imm === 553553 && g('2027-02').imm === 0);
    ok('Indicadores por mes: UTM oficial SII (nov-2026 $72.440, dic-2026 $72.802, may-2025 $68.648) y 0 si no está publicada (no se arrastra el mes anterior)',
      g('2026-11').utm === 72440 && g('2026-12').utm === 72802 && g('2025-05').utm === 68648 && g('2027-02').utm === 0);
    ok('Topes imponibles por mes según la Superintendencia (2025: 87,8 / 131,9 UF; ene-2026: 89,9 / 135,1; 2027 sin publicar = 0)',
      g('2025-06').topeImponibleAfpUf === 87.8 && g('2025-06').topeImponibleAfcUf === 131.9 && g('2026-01').topeImponibleAfpUf === 89.9 && g('2026-03').topeImponibleAfcUf === 135.2 && g('2027-03').topeImponibleAfpUf === 0);
    ok('Asignación familiar por período según SUSESO (ene-abr 2025: $21.243 hasta $598.698; jul-2025: $22.007 hasta $620.251)',
      g('2025-02').tramosAsignacionFamiliar.tramoA === 21243 && g('2025-02').tramosAsignacionFamiliar.limiteA === 598698 && g('2025-08').tramosAsignacionFamiliar.limiteA === 620251);
    ok('Retención de honorarios según la Ley 21.133: 15,25% en 2026, 16% en 2027, 17% en 2028',
      CI.getOfficialHonorariosRate('2026-05') === 15.25 && CI.getOfficialHonorariosRate('2027-01') === 16 && CI.getOfficialHonorariosRate('2028-01') === 17); }
  { const DR = await import('../src/utils/rcvDobleRegistro');
    const ya = [{ id: 'v1', voucherNumber: 3050, date: '2026-01-31', lines: [{ auxiliaryRut: '15274913-9', credit: 48816, debit: 0, gloss: 'AUDITORIA LLAMADAS / BH.163 - ADA' }] }];
    const bh = { id: 'd1', tipoRegistro: 'Honorarios', tipoDoc: 'BHE', folio: '163', rutEmisor: '15.274.913-9' };
    ok('Doble registro: una BHE ya registrada en otro comprobante no se vuelve a contabilizar desde el RCV (ni se importa de nuevo por Excel)',
      DR.buscarRegistroPrevio(bh, ya)?.voucherNumber === 3050
      && DR.lineasYaRegistradas([{ voucherNumber: 551, lines: [{ auxiliaryRut: '15.274.913-9', credit: 48816, debit: 0, gloss: 'LÍQUIDO POR PAGAR BHE BHE #163' }] }], ya).length === 1);
    ok('Doble registro: el pago de la boleta, otro folio o el mismo comprobante del documento no cuentan como repetidos',
      DR.lineasYaRegistradas([{ voucherNumber: 9, lines: [{ auxiliaryRut: '15274913-9', debit: 48816, credit: 0, gloss: 'Pago BH.163' }] }], ya).length === 0
      && DR.buscarRegistroPrevio({ ...bh, folio: '1634' }, ya) === null && DR.buscarRegistroPrevio({ ...bh, voucherId: 'v1' }, ya) === null); }
  { const CP = await import('../src/utils/compensacion');
    const cuentas = [{ id: 'cc', requiereAuxiliarRUT: true }, { id: 'prov', requiereAuxiliarRUT: true }, { id: 'banco', requiereAuxiliarRUT: false }];
    const P = (key: string, accountId: string, rut: string, debit: number, credit: number, doc = ''): any => ({ key, voucherId: 'v' + key, lineIndex: 0, voucherNumber: 1, voucherDate: '2026-03-31', accountId, accountCode: accountId, accountName: accountId, debit, credit, auxiliaryRut: rut, documentRef: doc });
    const orig = () => ({ costCenter: 'A101', documentType: 'BHE' });
    const solo = CP.planCompensacion([P('1', 'cc', '1-9', 300, 0, 'A'), P('2', 'cc', '1-9', 0, 300, 'B')], cuentas, orig, [], 'Comp');
    ok('Compensar: misma cuenta y mismo RUT (documentos distintos) con suma cero se marca sin comprobante', solo.modo === 'SOLO_MARCAR' && solo.lineas.length === 0);
    const rutDist = CP.planCompensacion([P('1', 'cc', '1-9', 300, 0), P('2', 'cc', '2-7', 0, 300)], cuentas, orig, [], 'Comp');
    const neto = (ls: any[]) => ls.reduce((t, l) => t + l.debit - l.credit, 0);
    ok('Compensar: otro RUT en la misma cuenta genera comprobante, una línea por partida con su RUT y análisis, cuadrado y compensado',
      rutDist.modo === 'COMPROBANTE' && rutDist.lineas.length === 2 && rutDist.falta === 0 && neto(rutDist.lineas) === 0
      && rutDist.lineas[0].credit === 300 && rutDist.lineas[0].auxiliaryRut === '1-9' && rutDist.lineas[0].costCenter === 'A101' && rutDist.lineas[1].debit === 300 && rutDist.lineas[1].auxiliaryRut === '2-7');
    const otra = CP.planCompensacion([P('1', 'cc', '1-9', 300, 0), P('2', 'prov', '1-9', 0, 290)], cuentas, orig, [], 'Comp');
    const conDif = CP.planCompensacion([P('1', 'cc', '1-9', 300, 0), P('2', 'prov', '1-9', 0, 290)], cuentas, orig,
      [{ accountId: 'gasto', accountCode: '4', accountName: 'CM', debit: 10, credit: 0, gloss: 'Corrección monetaria' }], 'Comp');
    ok('Compensar: con otra cuenta y diferencia no se graba hasta registrar la diferencia; con la línea manual cuadra en 0 y hay un pareo por cuenta',
      otra.falta === 10 && conDif.falta === 0 && neto(conDif.lineas) === 0 && conDif.pareos.length === 2
      && conDif.pareos.every(pp => pp.partidas.reduce((t: number, p: any) => t + p.debit - p.credit, 0) + pp.indicesNuevas.reduce((t: number, i: number) => t + conDif.lineas[i].debit - conDif.lineas[i].credit, 0) === 0));
    const sinRut = CP.planCompensacion([P('1', 'banco', '1-9', 100, 0), P('2', 'banco', '2-7', 0, 100)], cuentas, orig, [], 'Comp');
    ok('Compensar: manda el plan — en una cuenta que no exige RUT, RUT distintos solo se marcan', sinRut.modo === 'SOLO_MARCAR'); }
  { const UP = await import('../src/utils/upgradeContable');
    const plan: any[] = [
      { id: 'g1', code: '4101001', name: 'GASTO A', requiereCentroCosto: true },
      { id: 'g2', code: '4101002', name: 'GASTO B', requiereCentroCosto: false },
      { id: 'p1', code: '2101001', name: 'PROVEEDORES', requiereAuxiliarRUT: true, requiereDocumento: true },
      { id: 'b1', code: '1101001', name: 'BANCO' },
    ];
    const vs: any[] = [
      { id: 'v1', voucherNumber: 10, date: '2026-03-10', period: '2026-03', type: 'Traspaso', lines: [
        { accountId: 'g1', accountCode: '4101001', debit: 1000, credit: 0, costCenter: 'A101', gloss: 'Arriendo' },
        { accountId: 'p1', accountCode: '2101001', debit: 0, credit: 1000, auxiliaryRut: '1-9', documentType: '33', documentRef: '55' }] },
      { id: 'v2', voucherNumber: 11, date: '2026-04-10', period: '2026-04', type: 'Egreso', lines: [
        { accountId: 'p1', accountCode: '2101001', debit: 1000, credit: 0, auxiliaryRut: '1-9', documentType: '33', documentRef: '55' },
        { accountId: 'b1', accountCode: '1101001', debit: 0, credit: 1000 }] },
      { id: 'v3', voucherNumber: 12, date: '2026-03-15', period: '2026-03', type: 'Traspaso', status: 'Anulado', lines: [{ accountId: 'g1', debit: 5, credit: 0 }] },
    ];
    const c1 = UP.lineasCandidatas(vs, { cuentaId: 'g1', desde: '2026-03', hasta: '2026-03' });
    const l1 = UP.armarLineas(c1, { cuentaId: 'g2' }, plan);
    ok('Upgrade contable: toma solo líneas vigentes de la cuenta y el período; al cambiar a una cuenta que no exige centro de costo, se quita (manda el plan)',
      c1.length === 1 && l1.length === 1 && l1[0].despues.accountCode === '4101002' && l1[0].despues.costCenter === undefined && l1[0].despues.debit === 1000 && l1[0].faltan.length === 0);
    const l2 = UP.armarLineas(UP.lineasCandidatas(vs, { cuentaId: 'g2', desde: '2026-03', hasta: '2026-03' }).length ? [] : c1, { cuentaId: 'p1' }, plan);
    ok('Upgrade contable: si la cuenta nueva exige RUT y documento y la línea no los tiene, se pide (bloquea)',
      l2[0].faltan.includes('RUT') && l2[0].faltan.includes('documento') && UP.bloqueosDelLote(l2, [], () => null).length === 1);
    const lp = UP.armarLineas(UP.lineasCandidatas(vs, { cuentaId: 'p1', desde: '2026-03', hasta: '2026-03' }), { auxiliaryRut: '2-7' }, plan);
    const matches = [{ id: 'm1', accountCode: '2101001', matchedLines: [{ voucherId: 'v1', lineIndex: 1, voucherNumber: 10, voucherPeriod: '2026-03' }, { voucherId: 'v2', lineIndex: 0, voucherNumber: 11, voucherPeriod: '2026-04' }] }];
    const abierto = UP.calcesAfectados(lp, matches, [], vs, () => null);
    const cerrado = UP.calcesAfectados(lp, matches, [], vs, p => (p === '2026-04' ? 'El período 2026-04 está cerrado.' : null));
    ok('Upgrade contable: la compensación de una línea corregida se deshace; si toca otro mes se avisa, y si ese mes está cerrado bloquea el lote completo',
      abierto.length === 1 && abierto[0].otroMes && !abierto[0].bloqueo && UP.bloqueosDelLote(lp, abierto, () => null).length === 0
      && cerrado[0].bloqueo && UP.bloqueosDelLote(lp, cerrado, () => null).length === 1);
    const recs = [{ id: 'r1', period: '2026-04', bankAccountId: 'b1', bankAccountCode: '1101001', lines: [{ date: '2026-04-10', description: 'Pago', charge: 1000, deposit: 0, matchedStatus: 'Conciliado', matchedVoucherId: 'v2' }] }];
    const lBanco = UP.armarLineas(UP.lineasCandidatas(vs, { cuentaId: 'b1', desde: '2026-04', hasta: '2026-04' }), { gloss: 'Pago proveedor' }, plan);
    const lProv = UP.armarLineas(UP.lineasCandidatas(vs, { cuentaId: 'p1', desde: '2026-04', hasta: '2026-04' }), { documentRef: '56' }, plan);
    ok('Upgrade contable: la conciliación bancaria se deshace solo si se corrige la línea del banco conciliada',
      UP.calcesAfectados(lBanco, [], recs, vs, () => null).length === 1 && UP.calcesAfectados(lProv, [], recs, vs, () => null).length === 0); }
  { const LR = await import('../src/utils/lre');
    ok('LRE: la causal guardada (ej. Art. 159 N° 5 conclusión de obra) se informa con el código de la DT (7); renuncia 4, necesidades de la empresa 18',
      LR.codigoCausalLre('ART_159_CONCLUSION') === 7 && LR.codigoCausalLre('ART_159_RENUNCIA') === 4 && LR.codigoCausalLre('ART_161_NECESIDADES') === 18 && LR.codigoCausalLre('7') === 7 && LR.codigoCausalLre('') === 0); }
  {
    const VR = await import('../src/utils/vitrinaInformes');
    const OR = await import('../src/utils/observerReports');
    const accs: any[] = [
      { id: 'c1101', code: '1101', name: 'Banco', type: 'Activo' },
      { id: 'c1105', code: '1105', name: 'Clientes', type: 'Activo', requiresRut: true, requiresDoc: true },
      { id: 'c2105', code: '2105', name: 'Proveedores', type: 'Pasivo', requiresRut: true, requiresDoc: true },
      { id: 'c4101', code: '4101', name: 'Ventas', type: 'Ingreso' },
      { id: 'c5101', code: '5101', name: 'Arriendos', type: 'Gasto' },
    ];
    const vs: any[] = [
      { id: 'a', date: '2026-01-10', status: 'Contabilizado', lines: [
        { accountId: 'c1105', accountCode: '1105', debit: 1000, credit: 0, auxiliaryRut: '76543210-3', auxiliaryName: 'Cliente Uno', documentRef: 'FV 1' },
        { accountId: 'c4101', accountCode: '4101', debit: 0, credit: 1000 } ] },
      { id: 'b', date: '2026-02-10', status: 'Contabilizado', lines: [
        { accountId: 'c5101', accountCode: '5101', debit: 300, credit: 0 },
        { accountId: 'c2105', accountCode: '2105', debit: 0, credit: 300, auxiliaryRut: '22222222-2', auxiliaryName: 'Proveedor Dos', documentRef: 'FC 9' } ] },
    ];
    const er: any = VR.resultadosPorCuenta(vs, accs as any, 2026, 2);
    const filas = er.filas || er.rows || [];
    const txt = JSON.stringify(filas);
    ok('Vitrina: estado de resultados aperturado muestra cada cuenta', txt.includes('Ventas') && txt.includes('Arriendos'));
    ok('Vitrina: resultado del ejercicio acumulado = 700', txt.includes('Resultado del ejercicio') && txt.includes('700'));
    ok('Vitrina: estado de resultados con los 12 meses + total', er.columnas.length === 14 && er.columnas[1] === 'Ene' && er.columnas[13] === 'Total');
    const fin: any[] = filas[filas.length - 1];
    ok('Vitrina: resultado por mes (Ene 1.000, Feb −300, total 700)', fin[1] === 1000 && fin[2] === -300 && fin[13] === 700);
    const ab = OR.documentosAbiertos(vs, accs as any, '2026-02-28');
    ok('Portal: por cobrar sale de la contabilidad (FV 1 por 1.000)', ab.some(d => d.tipo === 'Activo' && Math.round(d.saldo) === 1000));
    ok('Portal: por pagar sale de la contabilidad (FC 9 por 300)', ab.some(d => d.tipo === 'Pasivo' && Math.round(d.saldo) === -300));
  }
  {
    const L = await import('../src/utils/limitesIndicadores');
    ok('Indicadores: el 23/12/2026 la UF puede existir hasta el 09/01/2027', L.fechaMaximaIndicador('uf', '2026-12-23') === '2027-01-09');
    ok('Indicadores: el 05/12/2026 la UF solo hasta el 09/12/2026', L.fechaMaximaIndicador('uf', '2026-12-05') === '2026-12-09');
    ok('Indicadores: una UF del 10/04/2027 es imposible hoy', !L.esFechaPosible('uf', '2027-04-10', '2026-12-23'));
    ok('Indicadores: dólar como máximo mañana', L.fechaMaximaIndicador('dolar', '2026-12-31') === '2027-01-01');
    ok('Indicadores: UTM hasta el mes siguiente', L.fechaMaximaIndicador('utm', '2026-12-23') === '2027-01-01');
  }
  {
    const I = await import('../src/utils/ipcOficial');
    const E = await import('../src/utils/chileanEconomicIndicators');
    const D2 = await import('../src/utils/depreciacion');
    const P = await import('../src/utils/ppmActualizado');
    ok('IPC: la tabla calza con el IPC que implica la UTM oficial en todos los meses', Object.entries(I.IPC_MENSUAL_SII).every(([p, v]) => { const d = I.ipcDesdeUtm(p, E.getOfficialUTM); return d === undefined || Math.abs(d - v) < 1e-9; }));
    ok('IPC: noviembre 2026 es 0,6 y el acumulado 5,0', E.ipcMensualOficial('2026-11') === 0.6 && E.getOfficialIPC('2026-11').accumulated === 5);
    ok('IPC: un mes no publicado queda sin dato', E.ipcMensualOficial('2027-06') === undefined);
    const f = P.FACTORES_ACTUALIZACION_OFICIALES;
    ok('CM por puntos: reproduce la tabla oficial del SII 2025 completa', f[2025].every((x, i) => I.factorPorPuntos(2025, i + 1, I.ipcPuntosOficial) === x));
    ok('CM por puntos: reproduce la tabla oficial del SII 2024 (feb a dic)', f[2024].every((x, i) => i === 0 || I.factorPorPuntos(2024, i + 1, I.ipcPuntosOficial) === x));
    ok('CM: activo inicial 2026 se reajusta 4,8% (oficial 12 meses a noviembre)', D2.factorCM(2026, null, E.ipcMensualOficial, I.ipcPuntosOficial) === 1.048);
    ok('UF: el 30/11/2026 es la oficial, 41.439,89', E.getOfficialUF('2026-11-30') === 41439.89);
    ok('Dólar: el 30/11/2026 es el observado oficial, 1.033,62', E.getOfficialDolar('2026-11-30') === 1033.62);
  }
  {
    const A = await import('../api/indicadores/revisar');
    const h = "<div class='meses' id='mes_noviembre'><h3>Noviembre</h3><table><tr><th><strong>1</strong></th><td>&nbsp;</td><th>12</th><td>984.49</td><th>30</th><td>1033.62</td></tr><tr><th></th><td></td><th></th><td></td><th>31</th><td></td></tr></table></div><div id='mes_all'><table><tr><th>30</th><td>1,00</td></tr></table></div>";
    const d = A.leerDiarioSii(h, 2026);
    ok('Agente: lee la tabla diaria del SII y deja vacíos los días sin valor', Object.keys(d).length === 2 && d['2026-11-30'] === 1033.62 && d['2026-11-12'] === 984.49);
    const u = A.leerUtmIpcSii('<tr><th>Noviembre</th><td>72.440</td><td>869.280</td><td>114,77</td><td>0,6</td><td>5,0</td><td>4,8</td></tr><tr><th>Diciembre</th><td>72.802</td><td>873.624</td><td></td><td></td></tr>', 2026);
    ok('Agente: lee UTM e IPC; el IPC no publicado queda sin dato', u.utm['2026-12-01'] === 72802 && u.ipc['2026-11-01'] === 0.6 && u.ipc['2026-12-01'] === undefined);
    const c = A.comparar({ uf: { '2026-11-30': 41439.89 }, dolar: d, ipc: u.ipc }, { '2026-11-30': { uf: 41566.06, dolar: 1009.79 }, '2026-11-12': { dolar: 984.49 } }, '2026-12-26');
    ok('Agente: corrige lo errado, agrega lo que falta y no toca lo correcto', c.length === 3 && c.filter(x => x.antes !== null).length === 2);
    ok('Agente: una UF con salto no se usa', !A.serieConfiable('uf', { '2026-11-29': 41433, '2026-11-30': 41566.06 }) && A.serieConfiable('uf', { '2026-11-29': 41433, '2026-11-30': 41439.89 }));
  }
  {
    // Bienes con saldos de apertura: reproduce el cuadro 2025 hecho por el contador (valor, dep. acum., meses → C.M., C.M. dep., depreciación)
    const D = await import('../src/utils/depreciacion'); const I = await import('../src/utils/ipcOficial'); const E = await import('../src/utils/chileanEconomicIndicators'); const F = await import('../src/utils/activoFijoContable');
    const op = (anio: number) => ({ anio, ipcPorcentaje: 0, aplicaCM: true, ipcMensual: E.ipcMensualOficial, ipcPuntos: I.ipcPuntosOficial });
    const casos = [[1662305, 277051, 60, 56518, 9420, 286470], [2189653, 334530, 61, 74448, 11374, 377350], [65081, 9039, 62, 2213, 307, 11216], [3270400, 317956, 65, 111194, 10810, 563599], [679128, 56594, 66, 23090, 1924, 117036], [3204162, 133507, 69, 108942, 4539, 552184], [11055216, 307089, 70, 375877, 10441, 1905182], [672261, 9337, 71, 22857, 317, 115853], [3188049, 417483, 73, 108394, 14194, 470921], [655200, 85800, 73, 22277, 2917, 96782], [308880, 40449, 73, 10502, 1375, 45626], [1649676, 157112, 76, 56089, 5342, 243681], [224582, 18715, 77, 7636, 636, 33174], [252024, 12001, 80, 8569, 408, 37228], [121440, 4337, 81, 4129, 147, 17938], [1404655, 468218, 24, 47758, 15919, 484138], [417361, 34780, 33, 14190, 1183, 143850], [1346886, 74827, 34, 45794, 2544, 464227], [1927009, 214112, 32, 65518, 7280, 664175], [257500, 64375, 27, 8755, 2189, 88752], [5882221, 1960740, 24, 199996, 66665, 2027406], [1100245, 30562, 35, 37408, 1039, 379218], [1957000, 489250, 27, 66538, 16635, 674512], [128930, 17907, 31, 4384, 609, 44438], [490003, 54445, 32, 16660, 1851, 168888], [3107368, 86316, 35, 105651, 2935, 1071006]];
    const bien = (v: number, d: number, m: number) => ({ acquisitionDate: '2024-01-31', acquisitionValue: v, aperturaAnio: 2024, aperturaValor: v, aperturaDepAcumulada: d, aperturaMesesRestantes: m });
    ok('Activo fijo: desde la apertura reproduce el cuadro 2025 del contador, bien por bien', casos.every(([v, d, m, cm, cd, dep]) => { const t = D.calcularDepreciacion(bien(v, d, m), op(2025)).tributario; return Math.abs(t.cmBruto - cm) <= 1 && Math.abs(t.cmDepAcumulada - cd) <= 1 && Math.abs(t.ejercicio - dep) <= 1; }));
    const agotado = D.calcularDepreciacion({ ...bien(1000, 999, 0) }, op(2026));
    ok('Activo fijo: un bien totalmente depreciado no se deprecia ni se corrige', agotado.tributario.ejercicio === 0 && agotado.tributario.cmBruto === 0 && agotado.financiero.ejercicio === 0 && agotado.tributario.valorNetoFinal === 1);
    const ultimo = D.calcularDepreciacion(bien(1200, 600, 6), op(2025));
    ok('Activo fijo: el último año deja $1', ultimo.tributario.valorNetoFinal === 1);
    const accs: any[] = [{ id: 'v', code: '1201', name: 'VEHICULOS', type: 'Activo', esActivoFijo: true }, { id: 'm', code: '1202', name: 'MAQUINARIAS', type: 'Activo', esActivoFijo: true }, { id: 'd', code: '1209', name: 'DEP ACUM', type: 'Activo', esActivoFijo: true }, { id: 'p', code: '1210', name: 'ACTIVOS EN CURSO', type: 'Activo' }, { id: 'z', code: '1211', name: 'OTROS', type: 'Activo', esActivoFijo: true }, { id: 'g', code: '4105', name: 'DEPRECIACION', type: 'Gasto', requiereCentroCosto: true }, { id: 'h', code: '4102002', name: 'HONORARIOS', type: 'Gasto' }, { id: 'c', code: '3105', name: 'CORRECCION MONETARIA', type: 'Ingreso' }];
    const fila = (id: string, extra: any) => { const activo = { id, code: id, name: id, ...bien(1000000, 200000, 60), ...extra }; return { activo, calculo: D.calcularDepreciacion(activo, op(2025)) }; };
    const f1 = fila('A', { accountAssetId: 'v', accountDepreciationId: 'd', accountExpenseId: 'g', costCenter: 'ADM' }), f2 = fila('B', { accountAssetId: 'm', accountDepreciationId: 'd', accountExpenseId: 'g', costCenter: 'VTA' });
    const cuadraA = (x: any) => x.lineas.reduce((t: number, l: any) => t + l.debit - l.credit, 0) === 0;
    const dep = F.asientoDepreciacion([f1, f2], accs, 'diciembre 2025');
    ok('Activo fijo: la depreciación se separa por cuenta y centro de costo, y cuadra', dep.faltan.length === 0 && dep.lineas.length === 3 && cuadraA(dep) && dep.total === f1.calculo.tributario.ejercicio * 2);
    ok('Activo fijo: sin cuenta no se adivina (no usa la 4102 HONORARIOS)', (() => { const x = F.asientoDepreciacion([fila('A', { accountAssetId: 'v' })], accs, 'diciembre 2025'); return x.faltan.length === 2 && x.lineas.length === 0; })());
    const cmA = F.asientoCorreccion([f1, f2], accs, 'c', 'diciembre 2025');
    ok('Activo fijo: C.M. separada por cuenta de balance, contra la cuenta de C.M., y cuadra', cmA.faltan.length === 0 && cuadraA(cmA) && cmA.lineas.some(l => l.accountId === 'v' && l.debit === 34000) && cmA.lineas.some(l => l.accountId === 'c' && l.credit === 54400));
    const ap: any = { id: 'x', status: 'Valido', date: '2025-01-01', lines: [{ accountId: 'v', debit: 1000000, credit: 0 }, { accountId: 'm', debit: 900000, credit: 0 }, { accountId: 'd', debit: 0, credit: 400000 }] };
    const cu = F.cuadraturaActivoFijo([f1, f2], accs, [ap, { id: 'y', status: 'Valido', origin: 'ACTIVO_FIJO', date: '2025-12-31', lines: dep.lineas } as any], 2025);
    ok('Activo fijo: cuadratura por cuenta contra la contabilidad', cu.find(x => x.accountId === 'v')!.diferencia === 0 && cu.find(x => x.accountId === 'm')!.diferencia === 100000 && cu.find(x => x.accountId === 'd')!.diferencia === 0 && cu.find(x => x.accountId === 'd')!.auxiliar.saldo === -400000 && cu.find(x => x.accountId === 'd')!.contabilidad.saldo === -400000);
    const f3 = fila('C', { accountAssetId: 'p', accountDepreciationId: 'd', accountExpenseId: 'g', costCenter: 'ADM' });
    const cu2 = F.cuadraturaActivoFijo([f1, f2, f3], accs, [{ ...ap, lines: [...ap.lines, { accountId: 'p', debit: 672, credit: 0 }, { accountId: 'z', debit: 50, credit: 0 }] }], 2025);
    ok('Activo fijo: solo cuentan las cuentas marcadas en el plan; una marcada con saldo y sin bienes también aparece', !cu2.some(x => x.accountId === 'p') && cu2.some(x => x.accountId === 'z' && x.diferencia === -50) && F.asientoCorreccion([f3], accs, 'c', 'diciembre 2025').faltan.some(t => t.includes('no está marcada')));
    // Proceso mensual: enero sin reversa; después reversa el anterior y contabiliza el acumulado; diciembre = año completo
    const opM = (mes: number) => ({ ...op(2025), mes });
    const filaM = (mes: number) => [f1, f2].map(x => ({ activo: x.activo, calculo: D.calcularDepreciacion(x.activo, opM(mes)) }));
    ok('Activo fijo mensual: diciembre es igual al cálculo anual', JSON.stringify(D.calcularDepreciacion(f1.activo, opM(12))) === JSON.stringify(f1.calculo));
    ok('Activo fijo mensual: IPC hasta el mes anterior al balance (jun 2025 = may 25 / nov 24)', I.factorPorPuntos(2025, 0, I.ipcPuntosOficial, 6) === Math.round(108.12 / 105.83 * 1000) / 1000 && I.factorPorPuntos(2025, 3, I.ipcPuntosOficial, 6) === Math.round(108.12 / 107.16 * 1000) / 1000 && I.factorPorPuntos(2025, 6, I.ipcPuntosOficial, 6) === 1);
    const libro: any[] = []; let nro = 0; const resumen: string[] = [];
    for (let mes = 1; mes <= 12; mes++) {
      const fs = filaM(mes);
      const pl = F.planProcesoMensual({ vouchers: libro, anio: 2025, mes, depreciacion: F.asientoDepreciacion(fs, accs, 'x'), correccion: F.asientoCorreccion(fs, accs, 'c', 'x') });
      resumen.push(`${pl.comprobantes.filter(c => c.clase === 'REVERSA').length}/${pl.comprobantes.filter(c => c.clase === 'PROCESO').length}/${pl.bloqueos.length}`);
      pl.comprobantes.forEach(c => { nro++; libro.push({ id: 'p' + nro, voucherNumber: nro, status: 'Valido', origin: 'ACTIVO_FIJO', date: c.fecha, lines: c.lineas, tipoActivoFijo: c.tipo, reversaDe: c.reversaDe }); });
    }
    const saldoDe = (id: string, hasta: string) => libro.filter(v => v.date <= hasta).reduce((t, v) => t + v.lines.reduce((n: number, l: any) => n + (l.accountId === id ? l.debit - l.credit : 0), 0), 0);
    ok('Activo fijo mensual: enero (C.M. de enero 2025 es 0) sin reversa; de marzo en adelante reversa y contabiliza ambos', resumen[0] === '0/1/0' && resumen[1] === '1/2/0' && resumen.slice(2).every(x => x === '2/2/0'));
    ok('Activo fijo mensual: el saldo de cada mes es el acumulado y diciembre queda con el año completo', saldoDe('g', '2025-06-30') === filaM(6).reduce((t, x) => t + x.calculo.tributario.ejercicio, 0) && saldoDe('g', '2025-12-31') === dep.total && saldoDe('v', '2025-12-31') === f1.calculo.tributario.cmBruto);
    const vacio = { lineas: [], total: 0, faltan: [] };
    {
      const vac = F.asientoDepreciacion([], accs, ''); const asi = (n: number) => ({ ...vac, lineas: [{ id: 'l1', accountId: 'g', debit: n, credit: 0 }, { id: 'l2', accountId: 'd', debit: 0, credit: n }] as any[], total: n });
      let lib: any[] = []; let num = 0;
      const correr = (mes: number, n: number, deshacer = false) => {
        const pl = F.planProcesoMensual({ vouchers: lib, anio: 2026, mes, depreciacion: asi(n), correccion: null, deshacer });
        const ids = new Map(pl.comprobantes.map(c => [c.clave, `x${++num}`])); const fuera = [...pl.comprobantes.flatMap(c => c.reemplaza), ...pl.anular];
        lib = [...lib.map(v => fuera.includes(v.id) ? { ...v, status: 'Anulado' } : v), ...pl.comprobantes.map(c => ({ id: ids.get(c.clave), voucherNumber: num, status: 'Valido', origin: 'ACTIVO_FIJO', tipoActivoFijo: c.tipo, date: c.fecha, lines: c.lineas, reversaDe: c.reversaDe ? ids.get(c.reversaDe) || c.reversaDe : undefined }))];
        return pl;
      };
      const vivos = () => lib.filter(v => v.status !== 'Anulado').map(v => `${v.date.slice(5)}${v.reversaDe ? 'R' : ''}${v.lines.reduce((t: number, l: any) => t + l.debit, 0)}`).sort().join(' ');
      correr(1, 10); correr(2, 20); correr(3, 30);
      const base = vivos();
      correr(1, 11);
      ok('Activo fijo mensual: reprocesar enero reemplaza su comprobante y su reversa de febrero, y nada más', base === '01-3110 02-01R10 02-2820 03-01R20 03-3130' && vivos() === '01-3111 02-01R11 02-2820 03-01R20 03-3130');
      // Eliminó enero y febrero, pero quedaron las reversas
      lib = lib.filter(v => v.status !== 'Anulado' && (v.reversaDe || v.date === '2026-03-31')); correr(1, 12);
      ok('Activo fijo mensual: si se eliminaron los comprobantes, se contabiliza de nuevo y se anulan las reversas sueltas', vivos() === '01-3112 03-01R12 03-3130');
      correr(2, 22);
      ok('Activo fijo mensual: un mes intermedio mueve la reversa del anterior', vivos() === '01-3112 02-01R12 02-2822 03-01R22 03-3130');
      correr(2, 0, true);
      ok('Activo fijo mensual: deshacer un mes quita su comprobante y acomoda las reversas', vivos() === '01-3112 03-01R12 03-3130');
      correr(3, 0, true);
      ok('Activo fijo mensual: deshacer el último mes quita también la reversa que creó', vivos() === '01-3112' && (correr(1, 0, true), vivos() === ''));
    }
    const re = F.planProcesoMensual({ vouchers: libro, anio: 2025, mes: 12, depreciacion: dep, correccion: cmA });
    ok('Activo fijo mensual: reprocesar reemplaza el del mes y no vuelve a reversar', re.comprobantes.length === 2 && re.comprobantes.every(c => c.clase === 'PROCESO' && c.reemplaza.length === 1));
    ok('Activo fijo mensual: enero del año siguiente no reversa diciembre', F.planProcesoMensual({ vouchers: libro, anio: 2026, mes: 1, depreciacion: vacio, correccion: null }).comprobantes.length === 0);
    // Altas y bajas del auxiliar contra la contabilidad
    const alta = { id: 'N', code: 'N', name: 'N', acquisitionDate: '2025-05-10', acquisitionValue: 500000, usefulLifeTributariaMonths: 60, accountAssetId: 'v', accountDepreciationId: 'd', accountExpenseId: 'g', costCenter: 'ADM' };
    const cuAB = (vs: any[], mes: number, baja?: string) => F.cuadraturaActivoFijo([{ ...f1, activo: { ...f1.activo, bajaFecha: baja } }, f2, { activo: alta, calculo: D.calcularDepreciacion(alta, opM(mes)) }], accs, vs, 2025, mes);
    const ap2: any = { ...ap, lines: ap.lines.map((l: any) => l.accountId === 'm' ? { ...l, debit: 1000000 } : l) };
    const compra: any = { id: 'co', status: 'Valido', date: '2025-05-10', lines: [{ accountId: 'v', debit: 500000, credit: 0 }] };
    const venta: any = { id: 've', status: 'Valido', date: '2025-08-20', lines: [{ accountId: 'v', debit: 0, credit: 1000000 }, { accountId: 'd', debit: 200000, credit: 0 }] };
    const difs = (x: any[]) => x.map(y => y.diferencia).join(',');
    ok('Activo fijo: alta sin contabilizar descuadra desde su mes; contabilizada cuadra', difs(cuAB([ap2], 4)) === '0,0,0' && difs(cuAB([ap2], 5)) === '500000,0,0' && difs(cuAB([ap2, compra], 5)) === '0,0,0');
    ok('Activo fijo: baja en el auxiliar y en los libros cuadra; en uno solo, no', difs(cuAB([ap2, compra, venta], 8, '2025-08-20')) === '0,0,0' && difs(cuAB([ap2, compra], 8, '2025-08-20')) !== '0,0,0' && difs(cuAB([ap2, compra, venta], 8)) !== '0,0,0');
    const movs = (as: any[], mes: number) => F.movimientosDelMes([f1.activo, f2.activo, ...as], accs, [ap2, compra, venta], 2025, mes);
    ok('Activo fijo: los registros del mes muestran lo que falta llevar al auxiliar, solo de ese mes', movs([], 4).length === 0 && movs([], 5).length === 1 && movs([], 5)[0].pendiente === 500000 && movs([], 8).length === 1 && movs([], 8)[0].tipo === 'BAJA');
    ok('Activo fijo: un registro se puede dividir en varios bienes; sin vínculo se reconoce por cuenta, mes y monto', movs([{ ...alta, acquisitionValue: 200000, origenLinea: 'co|0' }], 5)[0].pendiente === 300000 && movs([alta], 5)[0].pendiente === 0);
    // Ajuste a la RLI propuesto
    const acel = { ...f1.activo, aperturaDepAcumuladaTrib: 400000, aperturaMesesRestantesTrib: 24 };
    const fr = [{ activo: acel, calculo: D.calcularDepreciacion(acel, op(2025)) }, f2];
    const depR = F.asientoDepreciacion(fr, accs, 'x');
    const dic: any = { id: 'dic', status: 'Valido', origin: 'ACTIVO_FIJO', date: '2025-12-31', lines: depR.lineas, tipoActivoFijo: 'DEPRECIACION' };
    const pr = F.propuestaRLI(fr, [dic], 2025), sinDic = F.propuestaRLI(fr, [], 2025);
    const c0 = fr[0].calculo;
    ok('RLI: agrega la depreciación de los libros y deduce la tributaria, con la diferencia de C.M.', pr.lista && pr.ajustes.find(x => x.id === 'af-fin')!.monto === depR.total && pr.ajustes.find(x => x.id === 'af-trib')!.tipo === 'DEDUCCION' && pr.neto === c0.ajusteRLI + c0.tributario.reajuste - c0.financiero.reajuste && c0.ajusteRLI < 0);
    ok('RLI: el neto es la variación de la diferencia temporaria', pr.neto === (c0.tributario.valorNetoFinal - c0.financiero.valorLibros) - (c0.tributario.valorNetoInicial - c0.financiero.valorNetoInicial));
    ok('RLI: sin diciembre procesado, o si cambió el cálculo, se propone pero no se aplica', !sinDic.lista && sinDic.motivo.includes('diciembre') && !F.propuestaRLI(fr, [{ ...dic, lines: [{ debit: 1, credit: 0 }, { debit: 0, credit: 1 }] }], 2025).lista);
    // Vida útil: inicial, transcurrida y saldo; cambio solo financiero; agotada no corrige ni deprecia
    const bienVU = { acquisitionDate: '2024-01-01', acquisitionValue: 1200000, aperturaAnio: 2025, aperturaValor: 1200000, aperturaDepAcumulada: 0, aperturaMesesRestantes: 24 } as any;
    const sinCM = { anio: 2026, mes: 6, ipcPorcentaje: 10, aplicaCM: false }, cv = D.calcularDepreciacion({ ...bienVU, cambiosVidaFinanciera: [{ desde: '2026-04', meses: 42 }] }, sinCM);
    ok('Vida útil: el cambio rige hacia adelante, solo en libros', cv.financiero.ejercicio === 150000 + 75000 && cv.financiero.vidaInicial === 24 && cv.financiero.vidaTranscurrida === 6 && cv.financiero.vidaSaldo === 39 && cv.tributario.ejercicio === 300000 && cv.tributario.vidaSaldo === 18);
    ok('Vida útil: antes del mes del cambio no se altera lo ya procesado', D.calcularDepreciacion({ ...bienVU, cambiosVidaFinanciera: [{ desde: '2026-04', meses: 42 }] }, { ...sinCM, mes: 3 }).financiero.ejercicio === D.calcularDepreciacion(bienVU, { ...sinCM, mes: 3 }).financiero.ejercicio);
    const ago = D.calcularDepreciacion({ ...bienVU, aperturaMesesRestantes: 0, aperturaDepAcumulada: 1000000 }, { ...sinCM, aplicaCM: true });
    ok('Vida útil agotada: ni corrige ni deprecia', ago.tributario.cmBruto === 0 && ago.tributario.ejercicio === 0 && ago.tributario.valorNetoFinal === 200000 && ago.diferenciaTemporaria === 0);
    const vt = D.calcularDepreciacion({ ...bienVU, aperturaValorTrib: 2400000 }, sinCM);
    ok('Saldos tributarios propios al inicio', vt.financiero.brutoInicial === 1200000 && vt.tributario.brutoInicial === 2400000 && vt.tributario.ejercicio === 600000);
    ok('Año anterior: arrastra la pérdida y revierte los ajustes temporales; no duplica la pérdida escrita a mano', (() => {
      const sa = { anioInicio: 2026, cptInicial: 5, perdidaArrastre: 1000, ajustesTemporales: [{ id: 'v', concepto: 'Provisión vacaciones', tipo: 'AGREGADO' as const, monto: 300 }] };
      const x = AP.propuestaAnioAnterior({ anio: 2026, base: null, saldos: sa, factor: 1.05, perdidaManual: false });
      return x.length === 2 && x[0].monto === 1050 && x[1].tipo === 'DEDUCCION' && x[1].monto === 300
        && AP.propuestaAnioAnterior({ anio: 2026, base: null, saldos: sa, factor: 1, perdidaManual: true }).length === 1
        && AP.propuestaAnioAnterior({ anio: 2027, base: -70, saldos: sa, factor: 1, perdidaManual: false })[0].monto === 70
        && AP.propuestaAnioAnterior({ anio: 2027, base: 70, saldos: sa, factor: 1, perdidaManual: false }).length === 0;
    })());
    ok('Año anterior: se pide si no está en el sistema ni en los saldos', AP.faltaAnioAnterior(2026, false, null) && !AP.faltaAnioAnterior(2026, true, null) && !AP.faltaAnioAnterior(2026, false, { anioInicio: 2026, cptInicial: 0, perdidaArrastre: 0 }));
    // Valor razonable: solo libros, alza a patrimonio y baja a resultado
    {
      const b0 = { ...bienVU, id: 'z', code: 'Z', name: 'Z', accountAssetId: 'v', accountDepreciationId: 'd', accountExpenseId: 'g', costCenter: 'ADM', expenseItem: 'X1' } as any;
      const cal = (vr: any[], anio: number, mes: number, cm = false) => D.calcularDepreciacion({ ...b0, valoresRazonables: vr }, cm ? { ...op(anio), anio, mes } : { anio, mes, ipcPorcentaje: 0, aplicaCM: false });
      const sube = cal([{ mes: '2026-06', valor: 1800000 }], 2026, 6), dic = cal([{ mes: '2026-06', valor: 1800000 }], 2026, 12);
      ok('Valor razonable: al cierre del mes el libro queda en la tasación, contra patrimonio', sube.financiero.valorLibros === 1800000 && sube.financiero.ejercicio === 300000 && sube.financiero.ajustesVR[0].superavit === 900000 && sube.financiero.ajustesVR[0].resultado === 0);
      ok('Valor razonable: después se deprecia el nuevo valor en la vida que queda; la tributaria no cambia', dic.financiero.ejercicio === 300000 + 600000 && dic.financiero.valorLibros === 1200000 && dic.tributario.valorNetoFinal === 600000 && dic.financiero.ajustesVR[0].monto === 900000);
      const doble = cal([{ mes: '2026-06', valor: 1800000 }, { mes: '2026-12', valor: 200000 }], 2026, 12).financiero.ajustesVR[1];
      ok('Valor razonable: la baja consume primero el superávit y el resto va a pérdida', doble.monto === -1000000 && doble.superavit === -900000 && doble.resultado === -100000);
      const repone = cal([{ mes: '2026-06', valor: 500000 }, { mes: '2027-01', valor: 900000 }], 2027, 1).financiero;
      ok('Valor razonable: el alza repone primero la pérdida de un año anterior', repone.ajustesVR.length === 1 && repone.ajustesVR[0].resultado === 400000 && repone.ajustesVR[0].monto > 400000 && repone.valorLibros === 900000);
      const conCM = cal([{ mes: '2025-06', valor: 1800000 }], 2025, 12, true);
      ok('Valor razonable: con C.M. cuadran el bruto, la depreciación y el neto', (() => { const x = D.calcularDepreciacion({ ...b0, aperturaAnio: 2024, valoresRazonables: [{ mes: '2025-06', valor: 1800000 }] }, op(2025)).financiero; return conCM !== null && x.valorizacion > 0 && x.valorLibros === x.brutoInicial + x.cmBruto + x.valorizacion - x.depAcumuladaInicial - x.cmDepAcumulada - x.ejercicio; })());
      const ctas2 = [...accs, { id: 's', code: '2301', name: 'SUPERAVIT', type: 'Patrimonio' }, { id: 'p', code: '4201', name: 'PERDIDA VR', type: 'Gasto' }] as any[];
      const fila = (vr: any[], mes: number, extra: any = {}) => { const act = { ...b0, valoresRazonables: vr, ...extra }; return { activo: act, calculo: D.calcularDepreciacion(act, { anio: 2026, mes, ipcPorcentaje: 0, aplicaCM: false }) }; };
      const vr1 = [{ mes: '2026-06', valor: 1800000 }], vr2 = [{ mes: '2026-06', valor: 500000 }];
      const as = (f: any, m: number, c: any = { superavit: 's', deterioro: 'p' }) => F.asientoValorRazonable([f], ctas2, c, 2026, m);
      const a1 = as(fila(vr1, 12), 6), a2 = as(fila(vr2, 12), 6);
      const saldo = (x: any, id: string) => x.lineas.filter((l: any) => l.accountId === id).reduce((t: number, l: any) => t + l.debit - l.credit, 0);
      ok('Valor razonable: el asiento cuadra, usa las cuentas elegidas y avisa si faltan', saldo(a1, 'v') === 900000 && saldo(a1, 's') === -900000 && saldo(a2, 'v') === -400000 && saldo(a2, 'p') === 400000 && as(fila(vr1, 12), 6, {}).faltan.length === 1);
      const plan = (vs: any[], mes: number, vr: any[], deshacer = false) => { const f = fila(vr, mes); return F.planProcesoMensual({ vouchers: vs, anio: 2026, mes, depreciacion: F.asientoDepreciacion([f], ctas2, 'x'), correccion: null, valorRazonable: m => as(f, m), deshacer }); };
      const p1 = plan([], 7, vr1), post = p1.comprobantes.map((c, i) => ({ id: `q${i}`, status: 'Valido', origin: 'ACTIVO_FIJO', tipoActivoFijo: c.tipo, date: c.fecha, lines: c.lineas })) as any[];
      ok('Valor razonable: se contabiliza una vez, no se reversa y se rehace solo si cambia', p1.comprobantes.filter(c => c.tipo === 'VALOR_RAZONABLE').length === 1 && !plan(post, 8, vr1).comprobantes.some(c => c.tipo === 'VALOR_RAZONABLE') && plan(post, 8, vr2).comprobantes.find(c => c.tipo === 'VALOR_RAZONABLE')!.reemplaza.length === 1 && plan(post, 8, []).anular.length === 1);
      const pd = plan([], 12, vr2), libroD = pd.comprobantes.map((c, i) => ({ id: `r${i}`, status: 'Valido', origin: 'ACTIVO_FIJO', tipoActivoFijo: c.tipo, date: c.fecha, lines: c.lineas })) as any[];
      const fd = fila(vr2, 12), rl = F.propuestaRLI([fd], libroD, 2026);
      ok('Valor razonable: la pérdida se agrega a la RLI y el CPT vuelve a valor tributario', rl.lista && rl.ajustes.find(x => x.id === 'af-vr')!.monto === 400000 && rl.ajustes.find(x => x.id === 'af-vr')!.tipo === 'AGREGADO' && rl.ajusteCPT === fd.calculo.tributario.valorNetoFinal - fd.calculo.financiero.valorLibros && rl.neto === rl.ajusteCPT && !F.propuestaRLI([fd], libroD.filter(v => v.tipoActivoFijo !== 'VALOR_RAZONABLE'), 2026).lista);
      const up = fila(vr1, 12), rs = F.propuestaRLI([up], plan([], 12, vr1).comprobantes.map((c, i) => ({ id: `t${i}`, status: 'Valido', origin: 'ACTIVO_FIJO', tipoActivoFijo: c.tipo, date: c.fecha, lines: c.lineas })) as any[], 2026);
      ok('Valor razonable: el superávit no pasa por la RLI, solo su mayor depreciación', !rs.ajustes.some(x => x.id === 'af-vr') && rs.neto === 300000 && rs.ajusteCPT === -600000);
      const bajaF = fila(vr1, 12, { bajaFecha: '2026-09-15' }), q = F.cuadraturaActivoFijo([bajaF], ctas2, [], 2026, 12).find(x => x.accountId === 'v')!;
      {
        const c3 = [...ctas2, { id: 'ra', code: '2302', name: 'RESULTADOS ACUMULADOS', type: 'Patrimonio' }] as any[], cu = { superavit: 's', acumulados: 'ra' };
        const t9 = F.asientoTraspasoSuperavit([bajaF], c3, cu, 2026, 9), otro = F.asientoTraspasoSuperavit([bajaF], c3, cu, 2026, 8);
        ok('Baja: el superávit del bien pasa a resultados acumulados en el mes de la baja', t9.total === 900000 && saldo(t9, 's') === 900000 && saldo(t9, 'ra') === -900000 && !otro.lineas.length && F.asientoTraspasoSuperavit([up], c3, cu, 2026, 9).lineas.length === 0 && F.asientoTraspasoSuperavit([bajaF], c3, { superavit: 's' }, 2026, 9).faltan.length === 1);
        const sig = { ...b0, valoresRazonables: vr1, bajaFecha: '2027-03-10' }, f27 = { activo: sig, calculo: D.calcularDepreciacion(sig, { anio: 2027, mes: 3, ipcPorcentaje: 0, aplicaCM: false }) };
        ok('Baja: arrastra el superávit de años anteriores; sin superávit no propone nada', F.asientoTraspasoSuperavit([f27], c3, cu, 2027, 3).total === 900000 && F.asientoTraspasoSuperavit([fila(vr2, 12, { bajaFecha: '2026-09-15' })], c3, cu, 2026, 9).lineas.length === 0);
        const nada = F.asientoDepreciacion([], c3, ''), px = (vs: any[], f: any, deshacer = false) => F.planProcesoMensual({ vouchers: vs, anio: 2026, mes: 9, depreciacion: nada, correccion: null, traspasoSuperavit: m => F.asientoTraspasoSuperavit([f], c3, cu, 2026, m), deshacer });
        const q1 = px([], bajaF), ya = q1.comprobantes.map(c => ({ id: 'ts', status: 'Valido', origin: 'ACTIVO_FIJO', tipoActivoFijo: c.tipo, date: c.fecha, lines: c.lineas })) as any[];
        ok('Baja: el traspaso se contabiliza una vez y se anula si se deshace la baja o el mes', q1.comprobantes.length === 1 && q1.comprobantes[0].fecha === '2026-09-30' && px(ya, bajaF).comprobantes.length === 0 && px(ya, up).anular[0] === 'ts' && px(ya, bajaF, true).anular[0] === 'ts');
      }
      ok('Valor razonable: la baja rebaja también el ajuste del año', q.auxiliar.bajas === -2100000);
    }
    const lee = F.leerPlanillaActivos([['x'], F.COLUMNAS_AF, ['AF-1', 'Camión', 'VEHICULOS', '31/01/2024', 1000, 200, 48], ['AF-1', 'Otro', 'Muebles y útiles', 45322, '1.500', 2000, 0]], [], 2025);
    ok('Activo fijo: lee la planilla, fechas y montos chilenos, e informa las filas malas', lee.filas.length === 2 && lee.filas[0].errores.length === 0 && lee.filas[0].fecha === '2024-01-31' && lee.filas[0].category === 'VEHICULOS' && lee.filas[1].valor === 1500 && lee.filas[1].category === 'MUEBLES_UTILES' && lee.filas[1].errores.length === 2);
    const conCtas = F.leerPlanillaActivos([[...F.COLUMNAS_AF, ...F.COLUMNAS_CUENTAS_AF], ['AF-1', 'A', 'VEHICULOS', '31/01/2024', 1000, 200, 48, 1201, '1209', '4105 DEPRECIACION', 'ADM', 'X1'], ['AF-2', 'B', 'VEHICULOS', '31/01/2024', 1000, 200, 48, 9999, 1209, 4102002, 'ADM', '']], [], 2025);
    const rc = F.resolverCuentasPlanilla(conCtas.filas, accs, [{ code: 'ADM', name: 'ADMINISTRACION' }], [{ code: 'X1', name: 'DEP' }]);
    ok('Activo fijo: la planilla trae las cuentas; centro e ítem solo si la cuenta los exige; lo inexistente se informa', rc.porActivo['AF-1'].accountAssetId === 'v' && rc.porActivo['AF-1'].accountExpenseId === 'g' && rc.porActivo['AF-1'].costCenter === 'ADM' && rc.porActivo['AF-1'].expenseItem === undefined && rc.porActivo['AF-2'].accountAssetId === undefined && rc.porActivo['AF-2'].costCenter === undefined && rc.errores.length === 1 && rc.errores[0].includes('9999'));
  }
  {
    const dash = readFileSync('src/components/CompanyAccountingDashboard.tsx', 'utf8');
    const i = dash.indexOf('const verXmlDocumentoRcv'), f = dash.slice(i, i + 2600);
    ok('Documentos: "Ver" del RCV abre dentro del sistema, no en otra pestaña del navegador', /abrirDocumento\(/.test(f) && !/window\.open/.test(f) && !/window\.open/.test(readFileSync('src/utils/respaldosPrevisionales.ts', 'utf8')));
  }
  {
    const B = await import('../src/utils/boletaHonorariosPdf');
    ok('BHE: el PDF se identifica por RUT del emisor y folio', B.idBoletaHonorarios('12.345.678-K', 'N° 173') === '12345678_173');
    ok('BHE: la glosa es lo escrito por el emisor, sin montos', B.glosaDeBoleta(['BOLETA DE HONORARIOS', 'Por atención profesional:', 'ASESORIA CONTABLE DICIEMBRE 2026 450.000', 'Total Honorarios $: 450.000']) === 'ASESORIA CONTABLE DICIEMBRE 2026');
    ok('BHE: junta la glosa de varias líneas y varios servicios', B.glosaDeBoleta(['Por atención profesional:', 'Mantención de equipos', 'sucursal norte $ 100.000', 'Traslado 20.000', 'Total Honorarios: 120.000']) === 'Mantención de equipos sucursal norte; Traslado');
    ok('BHE: si el PDF no trae las marcas, no inventa glosa', B.glosaDeBoleta(['OTRO DOCUMENTO', 'SERVICIO 10.000']) === '');
    ok('BHE: el concepto va en mayúsculas y no corta palabras', B.conceptoDeBoleta('Servicio de mantención preventiva', 24) === 'SERVICIO DE MANTENCIÓN');
    const por = readFileSync('api/sii/portal.ts', 'utf8');
    ok('BHE: las nulas no se bajan', /if \(f\.estado === 'S'\) \{ anuladas\.push[^}]*\}\); continue; \}/.test(por) && /for \(const d of docs\) \{\s*const id = idBoletaHonorarios/.test(por));
  }
  {
    // Página de una BTE como la entrega el SII (datos ficticios)
    const B = await import('../src/utils/boletaHonorariosPdf'), P = await import('../api/sii/portal');
    const pag = (n: number, rut: string, bruto: string, ret: string, liq: string, extra = '') => `<html><body><table><tr><td><b>EMPRESA DE PRUEBA SPA<br>RUT: 76000000-0</b><br>Giro(s):SERVICIOS</td><td>BOLETA DE PRESTACION DE SERVICIOS DE TERCEROS ELECTRONICA<br>N&deg;${n}</td></tr></table>${extra}
      <b>Fecha:</b> 05 de Marzo del 2026<table><tr><td><b>Se&ntilde;ores:</b> ANA MU&Ntilde;OZ ROJAS</td><td><b>Rut:</b> ${rut}</td></tr><tr><td><b>Domicilio:</b> CALLE 1, SANTIAGO</td></tr></table>Por atenci&oacute;n profesional:
      <table><tr><td>Prestaci&oacute;n</td><td>Valor</td></tr><tr><td>SERVICIOS PRESTADOS</td><td>${bruto}</td></tr></table><table><tr><td><b>Total Honorarios:</b></td><td>${bruto}</td></tr><tr><td><b>15.25% Impuesto Retenido:</b></td><td>${ret}</td></tr><tr><td><b>Total:</b></td><td>${liq}</td></tr></table>
      Fecha / Hora Emisi&oacute;n: 05/03/2026 18:01<br><img src="x">7600000001939${n}123<br>Res. Ex. N&deg;112 de 22/12/2004<input type="button" value="Anular"></body></html>`;
    const fila = { codigo: 'C7600000001939B66D881', folio: '1939', nula: false, fecha: '2026-03-05', rut: '11111111-1', nombre: 'ANA MUÑOZ ROJAS', bruto: 102000, retencion: 15555, liquido: 86445 };
    const b = B.leerBoletaTerceros(pag(1939, '11111111-1', '102.000', '15.555', '86.445'), fila)!;
    ok('BTE: completa la boleta con la glosa, el domicilio y el emisor de su página del SII', b.servicios === 'SERVICIOS PRESTADOS' && b.domicilio === 'CALLE 1, SANTIAGO' && b.tasa === '15.25' && b.emisor[0] === 'EMPRESA DE PRUEBA SPA' && b.emitida === '05/03/2026 18:01' && b.codigo === '7600000001939B66D881' && b.bruto === 102000);
    ok('BTE: se lee aunque la página venga con las tildes dañadas o sin punto y coma', B.leerBoletaTerceros(pag(1939, '11111111-1', '102.000', '15.555', '86.445').replace('N&deg;', 'N\uFFFD').replace('Se&ntilde;ores', 'Se\uFFFDores').replace('atenci&oacute;n', 'atenci\u00c3\u00b3n').replace('Prestaci&oacute;n<', 'Prestaci\uFFFDn<'), fila)?.servicios === 'SERVICIOS PRESTADOS');
    ok('BTE: si la página muestra otro folio u otros montos, no se usa', B.leerBoletaTerceros(pag(1940, '11111111-1', '102.000', '15.555', '86.445'), fila) === null && B.leerBoletaTerceros(pag(1939, '11111111-1', '103.000', '15.555', '86.445'), fila) === null);
    ok('BTE: el registro de fallas no lleva datos de personas', !/MU|ROJAS|11111111|102/.test(B.formaDePagina(pag(1939, '11111111-1', '102.000', '15.555', '86.445'))));
    // Informe mensual con la estructura real del SII
    const cel = (x: string) => `<td><div align="left"><font class="reporte">${x}\n</font></div></td>`;
    const inf = (fs: [string, string, string, string, string, string, string, string][], v: number, n: number, tot: string[]) => `<b>INFORME BTE's EMITIDAS</b><table><tr><td><font class="texto">Total Boletas : ${v + n}\n</font></td><td>Boletas Vigentes : ${v}\n</td><td>Boletas Anuladas : ${n}\n</td><td>P\u00e1gina 1 de 1</td></tr></table><table>
      ${fs.map(f => `<tr>\n<td><div align="center"><a href="/cvc_cgi/bte/bte_indiv_cons3?${f[0]}">\n<img src="html.gif" alt="Ver boleta en formato html"></a></div></td>${cel(f[1])}<td><font class="reporte"><a href="javascript:void(0);" onmouseover="return overlib('x',CAPTION,'Estado',WRAP)">${f[2]}</a></font></td>${cel('05-03-2026')}${cel('76000000-0')}${cel('EMPRESA')}${cel('05-03-2026')}${cel(f[3])}${cel(f[4])}${cel(f[5])}${cel(f[6])}${cel(f[7])}</tr>`).join('\n')}
      <tr><td colspan="9"><b>(*)Totales</b></td>${tot.map(cel).join('')}</tr></table>(*) Los valores totales no consideran los montos de las boletas anuladas.`;
    const c1 = 'C76000000019391111111', c2 = 'C76000000019401E88846', c3 = 'C76000000019413333333';
    const filas: any = [[c1, '1939', 'VIG', '11111111-1', 'ANA MUÑOZ', '102.000', '15.555', '86.445'], [c2, '1940', 'VIG', '22222222-2', 'LUIS SOTO', '87.750', '13.382', '74.368'], [c3, '1941', 'NUL', '11111111-1', 'ANA MUÑOZ', '50.000', '7.625', '42.375']];
    const abiertas: string[] = [];
    const sesion = (mensual: string) => { const s = new P.SesionSii(); (s as any).html = async (u: string) => { if (u.includes('cons2')) return mensual; const c = u.split('?')[1]; abiertas.push(c); return c === c1 ? pag(1939, '11111111-1', '102.000', '15.555', '86.445') : pag(1940, '22222222-2', '87.750', '13.382', '74.368'); }; return s; };
    const nulas: any[] = [], bueno = inf(filas, 2, 1, ['189.750', '28.937', '160.813']);
    const r = await P.leerBteEmitidas(sesion(bueno), '76000000-0', 'EMPRESA', 2026, 3, nulas);
    ok('BTE: entran como honorarios con el prestador como emisor; las nulas no', r.length === 2 && r[0].doc.tipoRegistro === 'Honorarios' && r[0].doc.tipoDoc === '71' && r[0].doc.rutEmisor === '11111111-1' && r[0].doc.fechaEmision === '2026-03-05' && r[0].doc.montoRetencion === 15555 && nulas.length === 1 && nulas[0].folio === '1941');
    ok('BTE: abre cada boleta por su código, aunque lleve letras, y trae su glosa', abiertas.join() === `${c1},${c2}` && r.every(x => x.bte?.servicios === 'SERVICIOS PRESTADOS'));
    ok('BTE: una ya guardada no se vuelve a abrir, pero sigue en el RCV', await P.leerBteEmitidas(sesion(bueno), '76000000-0', 'E', 2026, 3, [], new Set([B.idBoletaHonorarios('11111111-1', '1939', '71')])).then(x => x.length === 2 && !x[0].bte && !!x[1].bte));
    ok('BTE: si no cuadra con el informe del SII, no se registra ninguna', await P.leerBteEmitidas(sesion(inf(filas, 2, 1, ['289.750', '28.937', '160.813'])), '76000000-0', 'E', 2026, 3).then(() => false, (e: any) => /no cuadran/.test(e.message)));
    ok('BTE: un mes sin movimientos queda vacío y una página extraña avisa', (await P.leerBteEmitidas(sesion('NO REGISTRA MOVIMIENTOS PARA LA FECHA SE&Ntilde;ALADA'), '76000000-0', 'E', 2026, 2)).length === 0 && await P.leerBteEmitidas(sesion('<html>Error</html>'), '76000000-0', 'E', 2026, 2).then(() => false, () => true));
    ok('BTE: no se confunde con una boleta recibida del mismo RUT y folio', B.idBoletaHonorarios('11111111-1', 5, '71') !== B.idBoletaHonorarios('11111111-1', 5, 'BH'));
    const d79 = (await import('../src/utils/ddjjRenta')).calcularDj1879(r.map(x => x.doc) as any, 2026, new Array(12).fill(1) as any);
    ok('BTE: suman a la DJ 1879', d79.filas.length === 2 && d79.filas.reduce((t, f) => t + f.retencionActualizada, 0) === 28937);
  }
  {
    const CV = await import('../src/utils/calcesVigentes'), SD = await import('../src/utils/saldoDocumentos');
    const li = (rut: string, doc: string, d: number, c: number) => ({ accountId: 'cli', accountCode: '1104001', debit: d, credit: c, auxiliaryRut: rut, documentRef: doc, documentType: '33' });
    const M = '99289000-2', S = '96524260-0';
    const pagoS = { id: 'p34', voucherNumber: 34, date: '2026-01-16', status: 'Valido', lines: [{ accountId: 'bco', debit: 39275952, credit: 0 }, li(S, '2461', 0, 39275952)] };
    // La compensación se hizo cuando 2461 estaba en la posición 0; después el comprobante de apertura cambió de orden
    const ap = (lines: any[], id = 'ap') => ({ id, voucherNumber: 1, date: '2026-01-01', status: 'Valido', lines });
    const ref = (v: any, i: number, l: any) => ({ voucherId: v.id, voucherNumber: v.voucherNumber, voucherDate: v.date, voucherPeriod: '2026-01', lineIndex: i, accountId: l.accountId, accountCode: l.accountCode, debit: l.debit, credit: l.credit, auxiliaryRut: l.auxiliaryRut, documentRef: l.documentRef });
    const l2461 = li(S, '2461', 39275952, 0), l2449 = li(M, '2449', 72319457, 0);
    const calce: any = [{ id: 'c1', accountId: 'cli', accountCode: '1104001', status: 'CALZADO', matchedLines: [ref(ap([]), 0, l2461), ref(pagoS, 1, pagoS.lines[1])] }];
    const accs: any = [{ id: 'cli', code: '1104001', name: 'CLIENTES POR COBRAR', type: 'Activo', isImputable: true }];
    const saldos = (vs: any[]) => { const m = SD.saldosDocumentos({ vouchers: vs, accounts: accs, matches: calce, lado: 'COBRAR' }); return [m.get(SD.claveDoc(S, '2461'))?.saldo, m.get(SD.claveDoc(M, '2449'))?.saldo]; };
    const corrido: any[] = [ap([l2449, l2461]), pagoS];
    const r = CV.revisarCalces(calce, corrido as any);
    ok('Compensaciones: si el comprobante cambió de orden, la partida vuelve a su documento', r.reubicados === 1 && r.vigentes[0].matchedLines[0].lineIndex === 1 && saldos(corrido).join() === '0,72319457');
    ok('Compensaciones: si el comprobante se rehízo con igual número y fecha, se encuentra la línea', saldos([ap([l2449, l2461], 'ap2'), pagoS]).join() === '0,72319457');
    ok('Compensaciones: si una partida ya no existe, no se rebaja un solo lado', CV.revisarCalces(calce, [ap([l2449]), pagoS] as any).rotos.length === 1 && saldos([ap([l2449]), pagoS])[1] === 72319457);
    const corregida = [ap([{ ...l2461, documentRef: '2462' }, l2449]), pagoS];
    ok('Compensaciones: una línea con el documento corregido sigue siendo la misma', CV.revisarCalces(calce, corregida as any).vigentes[0]?.matchedLines[0].lineIndex === 0);
    ok('Compensaciones: comprobante anulado sin reemplazo, no cuenta', CV.revisarCalces(calce, [{ ...ap([l2461, l2449]), status: 'Anulado' }, pagoS] as any).vigentes.length === 0);
    {
      // 2461 tiene cargo = abono; su abono se compensó además contra 2449. NC cierra parte de 2450.
      const neto = new Map([['2461', 0], ['2449', 72319457], ['2450', 1000], ['NC', -400]]);
      const doc = new Map([['a_0', '2461'], ['a_1', '2449'], ['a_2', '2450'], ['p_0', '2461'], ['n_0', 'NC']]);
      const g = (ls: any[]) => ({ status: 'CALZADO', matchedLines: ls.map(([voucherId, lineIndex, debit, credit]: any) => ({ voucherId, lineIndex, debit, credit })) }) as any;
      const x = CV.crucesEntreDocumentos([g([['a', 1, 39275952, 0], ['p', 0, 0, 39275952]]), g([['a', 2, 400, 0], ['n', 0, 0, 400]]), g([['a', 2, 300, 0], ['fuera', 0, 0, 300]])], neto, doc);
      const saldo = (k: string) => (neto.get(k) || 0) + (x.get(k) || 0);
      ok('Auxiliares: documento con cargo = abono queda en cero aunque su abono se compensara con otro', saldo('2461') === 0 && saldo('2449') === 72319457);
      ok('Auxiliares: compensar dos documentos abiertos rebaja ambos por igual', saldo('2450') === 600 && saldo('NC') === 0);
      ok('Auxiliares: la suma de los saldos es siempre la de la cuenta', [...neto.keys()].reduce((t, k) => t + saldo(k), 0) === [...neto.values()].reduce((t, n) => t + n, 0));
    }
    const vista = readFileSync('src/components/AnalisisAuxiliaresView.tsx', 'utf8');
    ok('Auxiliares: usa las compensaciones verificadas y muestra lo compensado con otro documento', /calcesVigentes\(matches, vouchers\)/.test(vista) && /Compensado con otro doc/.test(vista) && !/Falta por cerrar/.test(vista));
  }
  {
    const AC = await import('../src/utils/analisisCuenta');
    const li = (doc: string, d: number, c: number) => ({ accountId: 'cli', accountCode: '1104001', debit: d, credit: c, auxiliaryRut: '99289000-2', documentRef: doc, documentType: '33' });
    const v = (id: string, n: number, date: string, lines: any[], x: any = {}) => ({ id, voucherNumber: n, date, status: 'Valido', type: 'Traspaso', lines, ...x });
    const vs: any[] = [v('f', 2636, '2026-01-21', [li('2474', 2134860, 0)]), v('p', 131, '2026-02-05', [li('2474', 0, 2134860)]),
      v('g', 2637, '2026-01-22', [li('2475', 1000, 0)]), v('q', 90, '2026-01-25', [li('2475', 0, 300)]), v('r', 140, '2026-03-02', [li('2475', 0, 500)]), v('h', 2638, '2026-01-23', [li('2476', 700, 0)]),
      v('ap', 1, '2027-01-01', [li('2475', 200, 0), li('2476', 700, 0)], { origin: 'APERTURA_ANIO' })];
    const marca = (corte: string) => { const d = { vouchers: vs, matches: [], accountId: 'cli', corte }; const c = AC.componerCuenta(d); return { c, m: AC.compensadasDespues(d, c) }; };
    const e = marca('2026-01-31');
    ok('Compensar: factura de enero pagada en febrero sigue abierta al 31/01 y avisa cuándo se cerró', e.c.abierto === 2134860 + 700 + 700 && e.m.get('f_0')?.fecha === '2026-02-05' && e.m.get('f_0')?.comprobantes.join() === '131' && !!e.m.get('f_0')?.completa);
    ok('Compensar: pago parcial posterior informa solo esa parte; lo no pagado queda sin marca', e.m.get('g_0')?.monto === 500 && !e.m.get('g_0')?.completa && e.m.get('g_0')?.comprobantes.join() === '140' && !e.m.has('h_0'));
    ok('Compensar: al mes del pago ya no hay marca posterior', !marca('2026-02-28').m.has('f_0'));
  }
  {
    const AU = await import('../src/utils/auxiliarUnico'), AC = await import('../src/utils/analisisCuenta');
    const cta = (id: string, code: string, name: string, type: string, x: any = {}): any => ({ id, code, name, type, isImputable: true, requiereAuxiliarRUT: true, requiereDocumento: true, requiereVencimiento: true, ...x });
    const cls = (name: string, type = 'Activo', x: any = {}) => AU.claseAuxiliar(cta('x', '1', name, type, x));
    ok('Auxiliar único: cada cuenta va a su vista', cls('CLIENTES POR VENTAS') === 'CLIENTES' && cls('Proveedores nacionales', 'Pasivo') === 'PROVEEDORES' && cls('Honorarios por pagar', 'Pasivo') === 'HONORARIOS' && cls('ANTICIPO HONORARIOS') === 'HONORARIOS'
      && cls('ANTICIPO TRABAJADORES') === 'PERSONAL' && cls('Remuneraciones por pagar', 'Pasivo') === 'PERSONAL' && cls('Préstamos a socios') === 'OTROS' && cls('FONDOS POR RENDIR') === 'OTROS' && cls('Retención honorarios', 'Pasivo') === 'OTROS');
    ok('Auxiliar único: manda lo que marcó el contador; honorarios marcados antes como proveedor van a su vista', cls('Cuenta rara', 'Activo', { auxiliaryClass: 'EMPLEADO' }) === 'PERSONAL' && cls('Clientes', 'Activo', { auxiliaryClass: 'DEUDOR_VARIO' }) === 'OTROS' && cls('Honorarios por pagar', 'Pasivo', { auxiliaryClass: 'PROVEEDOR' }) === 'HONORARIOS');
    ok('Auxiliar único: solo cuentas que en el plan exigen RUT o documento', !AU.esCuentaAuxiliar(cta('a', '1', 'Clientes', 'Activo', { requiereAuxiliarRUT: false, requiereDocumento: false })) && AU.esCuentaAuxiliar(cta('a', '1', 'Clientes', 'Activo')));
    ok('Compensar: letras D clientes, A proveedores, H honorarios; C el resto o manual', AU.letraAuxiliar('CLIENTES', true) + AU.letraAuxiliar('PROVEEDORES', true) + AU.letraAuxiliar('HONORARIOS', true) + AU.letraAuxiliar('PERSONAL', true) + AU.letraAuxiliar('CLIENTES', false) === 'DAHCC');
    const cli = cta('cli', '1104001', 'CLIENTES', 'Activo');
    const li = (doc: string, d: number, c: number, x: any = {}) => ({ accountId: 'cli', accountCode: '1104001', debit: d, credit: c, auxiliaryRut: '99.289.000-2', auxiliaryName: 'METLIFE', documentRef: doc, documentType: '33', ...x });
    const v = (id: string, n: number, date: string, lines: any[], x: any = {}): any => ({ id, voucherNumber: n, date, status: 'Valido', type: 'Traspaso', lines, ...x });
    const vs = [v('f', 2636, '2026-01-21', [li('2474', 2134860, 0, { dueDate: '2026-02-20' })]), v('p', 131, '2026-02-05', [li('2474', 0, 2134860)]), v('g', 2637, '2026-01-22', [li('2475', 1000, 0)]), v('n', 3, '2026-01-23', [li('88', 0, 400, { documentType: '61' })]), v('s', 9, '2026-01-24', [li('', 0, 100, { documentType: '' })])];
    const ref = (x: any, i = 0, m?: number) => ({ voucherId: x.id, voucherNumber: x.voucherNumber, voucherDate: x.date, voucherPeriod: x.date.slice(0, 7), lineIndex: i, accountId: 'cli', accountCode: '1104001', debit: x.lines[i].debit ? m ?? x.lines[i].debit : 0, credit: x.lines[i].credit ? m ?? x.lines[i].credit : 0, auxiliaryRut: x.lines[i].auxiliaryRut, documentRef: x.lines[i].documentRef });
    const nc: any = { id: 'm', accountId: 'cli', accountCode: '1104001', status: 'CALZADO', creationMode: 'MANUAL', matchedLines: [ref(vs[2], 0, 400), ref(vs[3])] };
    const de = (corte?: string) => { const ds = AU.documentosDeCuenta({ vouchers: vs, matches: [nc], cuenta: cli, corte }); return { ds, d: (e: string) => ds.find(x => x.numero === e)! }; };
    const ene = de('2026-01-31'), hoy = de();
    ok('Auxiliar único: la suma de los saldos es el saldo del mayor', [ene, hoy].every((x, i) => x.ds.reduce((t, d) => t + d.neto, 0) === AC.componerCuenta({ vouchers: vs, matches: [nc], accountId: 'cli', corte: i ? undefined : '2026-01-31' }).saldo));
    ok('Auxiliar único: factura pagada con su documento se compensa sola; antes del pago avisa la fecha', hoy.d('2474').saldo === 0 && hoy.d('2474').automatica && hoy.d('2474').cerrado === '2026-02-05' && ene.d('2474').saldo === 2134860 && ene.d('2474').despues?.fecha === '2026-02-05' && !!ene.d('2474').despues?.automatica && ene.d('2474').vence === '2026-02-20' && !AU.sePuedeCompensar(ene.d('2474')));
    ok('Auxiliar único: compensación manual rebaja ambos documentos y queda como manual', hoy.d('2475').saldo === 600 && hoy.d('88').saldo === 0 && !hoy.d('88').automatica && AU.sePuedeCompensar(hoy.d('2475')) && /^Nota Cr/.test(hoy.d('88').etiqueta));
    ok('Auxiliar único: préstamo y anticipo con el mismo número son documentos distintos', AC.claveDocumentoLinea({ auxiliaryRut: '1-9', documentRef: 'PRE-3' } as any) !== AC.claveDocumentoLinea({ auxiliaryRut: '1-9', documentRef: 'ANT-3' } as any));
    ok('Auxiliar único: pago sin documento aparece aparte, sin inventar número', hoy.ds.some(d => d.numero === '' && d.saldo === -100 && d.etiqueta === 'Sin documento · comprobante 9'));
    const g = AU.agruparAuxiliar(hoy.ds, 'CUENTA', (_r, n) => n, r => r), g2 = AU.agruparAuxiliar(hoy.ds, 'AUXILIAR', (_r, n) => n, r => r);
    ok('Auxiliar único: cuenta y auxiliar aparecen una sola vez, por ambos órdenes', g.length === 1 && g[0].titulo === 'CLIENTES' && g[0].hijos.length === 1 && g[0].hijos[0].documentos.length === hoy.ds.length && g2[0].titulo === 'METLIFE' && g2[0].hijos[0].titulo === 'CLIENTES' && g2[0].neto === g[0].neto);
    ok('Auxiliares: los movimientos se ven de entrada, sin abrir cada documento', /\[conMovs, setConMovs\] = useState\(true\)/.test(readFileSync('src/components/AuxiliarView.tsx', 'utf8')));
    for (const f of ['CobranzaView', 'NominasPagoView']) ok(`${f}: el calce guarda la posición real de la línea en el comprobante`, /\.map\(\(l, lIdx\) => \(\{ l, lIdx \}\)\)/.test(readFileSync(`src/components/${f}.tsx`, 'utf8')));
  }
  { // Etapa 1
    const AG = await import('../src/utils/aging'), FC = await import('../src/utils/flujoCaja'), AB = await import('../src/utils/archivoBanco'), AC = await import('../src/utils/analisisCuenta');
    const cta = (id: string, code: string, name: string, type: string, x: any = {}): any => ({ id, code, name, type, isImputable: true, requiereAuxiliarRUT: true, requiereDocumento: true, requiereVencimiento: true, ...x });
    const accs = [cta('cli', '1104001', 'CLIENTES', 'Activo'), cta('pro', '2102001', 'PROVEEDORES', 'Pasivo'), cta('antp', '1104006', 'ANTICIPO PROVEEDORES', 'Activo'), cta('bco', '1101002', 'BANCO', 'Activo', { requiereAuxiliarRUT: false, requiereDocumento: false }), cta('caja', '1101001', 'CAJA', 'Activo', { requiereAuxiliarRUT: false, requiereDocumento: false })];
    const l = (a: string, d: number, c: number, doc = '', x: any = {}) => ({ accountId: a, accountCode: accs.find(z => z.id === a)!.code, debit: d, credit: c, ...(doc !== '-' ? { auxiliaryRut: '76000001-3', documentRef: doc, documentType: doc ? '33' : '' } : {}), ...x });
    const v = (id: string, n: number, date: string, lines: any[], x: any = {}): any => ({ id, voucherNumber: n, date, status: 'Valido', type: 'Traspaso', gloss: '', lines, ...x });
    const vs = [v('0', 9, '2025-06-01', [l('bco', 5000, 0, '-')]), v('a', 1, '2026-01-10', [l('cli', 1000, 0, '101', { dueDate: '2026-02-10' })]), v('b', 2, '2026-02-15', [l('bco', 1000, 0, '-'), l('cli', 0, 1000, '101')]), v('c', 3, '2026-01-10', [l('cli', 700, 0, '102', { dueDate: '2026-03-01' })]),
      v('d', 4, '2026-02-20', [l('cli', 0, 200, '')]), v('e', 5, '2026-01-05', [l('pro', 0, 400, '55')]), v('f', 6, '2026-01-06', [l('antp', 90, 0, '7')]), v('g', 7, '2026-03-01', [l('caja', 300, 0, '-'), l('bco', 0, 300, '-')])];
    const corte = '2026-03-31', a = AG.agingDesdeLibros({ vouchers: vs, matches: [], accounts: accs, corte, rcv: [{ tipoRegistro: 'Venta', fechaEmision: '2026-03-05', montoTotal: 999 }, { tipoRegistro: 'Venta', fechaEmision: '2026-01-10', montoTotal: 1000, estadoContabilizado: true }] as any });
    ok('Aging: la factura pagada no aparece y la pendiente va en su tramo', !a.cobrar.some(i => i.folio === '101') && a.cobrar.find(i => i.folio === '102')?.bucket === '1_30' && a.cobrar.find(i => i.folio === '102')?.diasMora === 30);
    ok('Aging: el total es el saldo del mayor (pagos sin aplicar restan; anticipos no son deuda)', a.cobrar.reduce((t, i) => t + i.montoPendiente, 0) === 500 && AC.componerCuenta({ vouchers: vs, matches: [], accountId: 'cli', corte }).saldo === 500 && a.pagar.reduce((t, i) => t + i.montoPendiente, 0) === 400);
    ok('Aging: a una fecha anterior al pago, la factura sí se debe; sin vencimiento cuenta desde su fecha', AG.agingDesdeLibros({ vouchers: vs, matches: [], accounts: accs, corte: '2026-01-31' }).cobrar.some(i => i.folio === '101' && i.bucket === 'AL_DIA') && a.pagar[0].diasMora === 85 && a.pagar[0].fechaVencimiento === '');
    ok('Aging: avisa lo que falta contabilizar y no lo suma', a.sinContabilizar === 1);
    const caja = (x: any[], c = corte) => FC.cajaReal({ vouchers: x, esCaja: id => id === 'bco' || id === 'caja', anio: 2026, corte: c });
    const f = caja(vs);
    ok('Flujo de caja: saldo inicial aparte, traspasos propios fuera y saldo igual al mayor', f.saldoInicial === 5000 && f.ingresos[1] === 1000 && f.ingresos[2] === 0 && f.egresos[2] === 0 && f.saldoAlCorte === 6000);
    const conAp = [...vs, v('ap', 1, '2026-01-01', [l('bco', 5000, 0, '-')], { origin: 'APERTURA_ANIO' })];
    ok('Flujo de caja: la apertura no se cuenta como ingreso ni dos veces', caja(conAp).saldoInicial === 5000 && caja(conAp).ingresos[0] === 0 && caja(conAp).saldoAlCorte === 6000 && caja([v('ap', 1, '2026-01-01', [l('bco', 800, 0, '-')], { gloss: 'Asiento de apertura' })]).saldoInicial === 800);
    ok('Flujo de caja: lo posterior al corte no es real', caja(vs, '2026-01-31').saldoAlCorte === 5000 && caja(vs, '2026-01-31').futIngresos[1] === 1000);
    const it = (rut: string, tipoDoc: string, folio: string, montoPagar: number, x: any = {}): any => ({ rut, razonSocial: 'P' + rut, tipoDoc, folio, montoTotal: montoPagar, montoPagar, bancoDestino: 'Banco de Chile', tipoCuentaDestino: 'Corriente', numeroCuentaDestino: '', ...x });
    const mae: any[] = [{ rut: '1-9', banco: 'BCI', tipoCuenta: 'Vista', numeroCuenta: '123' }];
    const b1 = AB.pagosParaBanco([it('1-9', '33', '10', 1000), it('1-9', '61', '3', 300), it('2-7', '33', '11', 500)], mae);
    ok('Archivo del banco: sin cuenta no hay archivo y la nota de crédito rebaja el pago', b1.faltan.length === 1 && /N° de cuenta/.test(b1.faltan[0]) && b1.pagos.length === 1 && b1.pagos[0].monto === 700 && b1.pagos[0].banco === 'BCI');
    ok('Archivo del banco: "00000000" no es una cuenta; el total es la suma de los pagos', AB.pagosParaBanco([it('2-7', '33', '11', 500, { numeroCuentaDestino: '00000000' })], []).faltan.length === 1 && AB.pagosParaBanco([it('1-9', '33', '10', 1000), it('1-9', '33', '12', 50)], mae).total === 1050);
    ok('Archivo del banco: si las notas de crédito cubren las facturas, no hay pago', AB.pagosParaBanco([it('1-9', '33', '10', 100), it('1-9', '61', '3', 300)], mae).sinPago.length === 1);
    const { COCKPIT_MODULE_CATALOG: CAT } = await import('../src/components/cockpit/cockpitTypes');
    ok('Upgrade contable disponible; los módulos de agentes antiguos ya no existen', CAT.some(m => m.id === 'agente') && !CAT.some(m => /agentic|smartNotebooks/.test(m.id)));
    const reglas = readFileSync('firestore.rules', 'utf8');
    ok('Reglas: solo el administrador elimina una empresa', /match \/companies\/\{companyId\} \{[\s\S]*?allow delete: if isSuper\(\) \|\| \(inStudy\(studyId\) && isStudyAdmin\(\)\);/.test(reglas));
    ok('Reglas: la regla general no alcanza a la ficha de la empresa (en v2 {path=**} incluye cero segmentos)', /match \/companies\/\{companyId\}\/\{coleccion\}\/\{path=\*\*\} \{\s*allow read: if isSuper\(\) \|\| inStudy\(studyId\)/.test(reglas));
    const { EQUIPO, HABILIDADES } = await import('../src/agentes/equipo'), { idAgente } = await import('../src/agentes/nucleo/tipos');
    ok('Agentes nuevos: seis, y cada control tiene un responsable activo', EQUIPO.map(a => a.id).join() === 'recolector,registrador,cuadrador,fiscal,guardian,enlace' && HABILIDADES.length === 28 && HABILIDADES.every(h => EQUIPO.find(a => a.id === h.agente)?.estado === 'ACTIVO'));
    ok('Agentes nuevos: se leen los registros guardados con los nombres anteriores', idAgente('tesoreria') === 'cuadrador' && idAgente('revisor') === 'guardian' && idAgente(undefined) === 'guardian' && idAgente('fiscal') === 'fiscal');
    ok('Sin testimonios inventados', !/DEFAULT_INITIAL_TESTIMONIALS|handleSeedDefaults/.test(readFileSync('src/components/TestimonialManager.tsx', 'utf8')));
  }
  { // Facturador externo
    const F = await import('../src/facturador/contrato');
    const b: any = { idIntento: '1', tipo: '33', fecha: '2026-12-29', emisor: { rut: '1-9', razonSocial: 'E' }, receptor: { rut: '2-7', razonSocial: 'R' }, items: [{ nombre: 'x', cantidad: 1, precio: 10 }] };
    let llamadas = 0; const f = (r: any): any => ({ id: 'f', nombre: 'Prueba', tiposQueEmite: ['33', '61'], emitir: async () => { llamadas++; return r; }, estado: async () => ({ estado: 'ENVIADO' }) });
    const falla = async (p: Promise<any>) => { try { await p; return ''; } catch (e: any) { return e.message as string; } };
    const bien = f({ folio: 5, xml: '<DTE/>', estado: 'ENVIADO' });
    ok('Facturador: sin conexión, sin confirmación o con datos incompletos no se emite', F.FACTURADORES.length === 0 && /no tiene un facturador/.test(await falla(F.emitirDocumento(null, b, true))) && /confirmación/.test(await falla(F.emitirDocumento(bien, b, false)))
      && /documento que modifica/.test(await falla(F.emitirDocumento(bien, { ...b, tipo: '61' }, true))) && llamadas === 0);
    ok('Facturador: solo vale con folio y XML', (await F.emitirDocumento(bien, b, true)).folio === 5 && /no entregó folio y XML/.test(await falla(F.emitirDocumento(f({ folio: 0, xml: '' }), b, true))));
    const v = readFileSync('src/components/EmisionDteView.tsx', 'utf8');
    ok('Facturación: ya no hay emisión simulada ni aceptaciones inventadas', !/Aceptado_SII'|SANDBOX-\$|transmitido oficialmente|EMISION_DEMO/.test(v));
  }
  { // Etapa 2: un solo cálculo. Una factura muestra el mismo saldo en todas las pantallas
    const C = await import('../src/utils/cartera'), AU = await import('../src/utils/auxiliarUnico'), AG = await import('../src/utils/aging'), SD = await import('../src/utils/saldoDocumentos'), IR = await import('../src/utils/informeRut');
    const accs: any[] = [
      { id: 'cli', code: '1104001', name: 'Clientes', type: 'Activo', requiereAuxiliarRUT: true, requiereDocumento: true, requiereVencimiento: true },
      { id: 'cli2', code: '1104002', name: 'Clientes relacionados', type: 'Activo' }, // el plan no exige documento
      { id: 'pro', code: '2101001', name: 'Proveedores', type: 'Pasivo', requiereAuxiliarRUT: true, requiereDocumento: true },
      { id: 'hon', code: '2103001', name: 'Honorarios por pagar', type: 'Pasivo', requiereAuxiliarRUT: true, requiereDocumento: true },
      { id: 'bco', code: '1101001', name: 'Banco', type: 'Activo' }, { id: 'vta', code: '4101', name: 'Ventas', type: 'Ingreso' }, { id: 'gas', code: '5101', name: 'Gastos', type: 'Gasto' }];
    const A = '76.111.111-6', B = '77.222.222-2', P = '78.333.333-3';
    let n = 0; const vs: any[] = [];
    const asiento = (date: string, ...ls: [string, number, number, string?, string?, string?][]) => { const id = `v${++n}`; vs.push({ id, voucherNumber: n, date, status: 'Valido', lines: ls.map(([accountId, debit, credit, auxiliaryRut, documentRef, dueDate]) => ({ accountId, accountCode: accs.find(a => a.id === accountId).code, debit, credit, auxiliaryRut, documentRef, dueDate })) }); return id; };
    asiento('2026-01-05', ['cli', 1000, 0, A, '33 N° 10', '2026-02-05'], ['vta', 0, 1000]);
    asiento('2026-01-06', ['cli', 500, 0, A, '33 N° 11'], ['vta', 0, 500]);
    asiento('2026-01-07', ['cli', 0, 200, A, '61 N° 11'], ['vta', 200, 0]);
    const parcial = asiento('2026-02-01', ['bco', 400, 0], ['cli', 0, 400, A, '33 N° 10']);
    asiento('2026-02-02', ['bco', 50, 0], ['cli', 0, 50, B]); // pago sin documento
    asiento('2026-02-03', ['cli2', 700, 0, B, '33 N° 20'], ['vta', 0, 700]); asiento('2026-02-04', ['bco', 700, 0], ['cli2', 0, 700, B, '33 N° 20']);
    asiento('2026-02-05', ['cli2', 300, 0, B, '33 N° 21'], ['vta', 0, 300]);
    asiento('2026-01-10', ['gas', 900, 0, P], ['pro', 0, 900, P, '33 N° 5']); asiento('2026-01-11', ['gas', 100, 0], ['hon', 0, 100, P, 'BHE 7']);
    const mal = asiento('2026-02-10', ['pro', 900, 0, P], ['bco', 0, 900]); // la nómina pagó, pero la línea no trae el documento
    const rcv: any[] = [['a', 'Venta', A, '33', '10', 1000, true], ['b', 'Venta', B, '33', '21', 300, true], ['c', 'Venta', B, '33', '22', 60, false], ['x', 'Venta', B, '33', '19', 80, true], ['p', 'Compra', P, '33', '5', 900, true], ['h', 'Honorarios', P, 'BHE', '7', 100, true]]
      .map(([id, tipoRegistro, rut, tipoDoc, folio, montoTotal, estadoContabilizado]: any) => ({ id, tipoRegistro, tipoDoc, folio, montoTotal, estadoContabilizado, fechaEmision: '2026-01-05', ...(tipoRegistro === 'Venta' ? { rutReceptor: rut, rutEmisor: '76.999.999-9' } : { rutEmisor: rut }) }));
    const base = { vouchers: vs, matches: [] as any[], accounts: accs, rcv, hoy: '2026-03-07', rutEmpresa: '76.999.999-9' };
    const mayor = (...ids: string[]) => vs.flatMap(v => v.lines).filter((l: any) => ids.includes(l.accountId)).reduce((t: number, l: any) => t + l.debit - l.credit, 0);
    const c = C.carteraDesdeLibros({ ...base, lado: 'COBRAR', operaciones: [{ nombre: 'la recaudación N° 1', anulada: false, voucherId: parcial, items: [{ rcvDocId: 'a' }] }] });
    const doc = (f: string, nota = false) => c.documentos.find(d => d.folio === f && d.esNota === nota)!;
    ok('Cobranza: el total es el saldo del mayor (documentos − notas + sin documento)', c.total === mayor('cli', 'cli2') && c.documentos.reduce((t, d) => t + (d.esNota ? -d.montoTotal : d.montoTotal), 0) + c.otros.reduce((t, o) => t + o.saldo, 0) === c.total);
    ok('Cobranza: un cobro parcial deja el resto por cobrar, en la cuenta de la factura y desde su vencimiento', doc('10').montoTotal === 600 && doc('10').montoOriginal === 1000 && !doc('10').bloqueo && doc('10').cuentaId === 'cli' && doc('10').dias === 30 && doc('10').rcvDocId === 'a');
    ok('Cobranza: una factura pagada no aparece aunque la cuenta no exija documento, ni una contabilizada que ya no está en los libros', !doc('20') && !doc('19') && doc('21').montoTotal === 300);
    ok('Cobranza: la nota de crédito rebaja solo su saldo; el documento sin contabilizar va aparte', doc('11', true).montoTotal === 200 && doc('11').montoTotal === 500 && c.sinContabilizar.length === 1 && c.sinContabilizar[0].montoTotal === 60);
    const pag = C.carteraDesdeLibros({ ...base, lado: 'PAGAR', operaciones: [{ nombre: 'la nómina N° 3', anulada: false, voucherId: mal, items: [{ rcvDocId: 'p' }] }] });
    ok('Nóminas: si la nómina no rebajó la factura, no deja pagarla dos veces', /nómina N° 3/.test(pag.documentos.find(d => d.folio === '5')!.bloqueo) && !pag.documentos.find(d => d.folio === '7')!.bloqueo && pag.total === 100);
    ok('Nóminas: al anular la nómina, la factura vuelve a quedar disponible', !C.carteraDesdeLibros({ ...base, vouchers: vs.map(v => (v.id === mal ? { ...v, status: 'Anulado' } : v)), lado: 'PAGAR', operaciones: [{ nombre: 'x', anulada: true, voucherId: mal, items: [{ rcvDocId: 'p' }] }] }).documentos.find(d => d.folio === '5')!.bloqueo);
    const cruzada = [...vs, { id: 'cz', voucherNumber: 90, date: '2026-02-20', status: 'Valido', lines: [{ accountId: 'cli', accountCode: '1104001', debit: 0, credit: 300, auxiliaryRut: B, documentRef: '33 N° 21' }, { accountId: 'bco', accountCode: '1101001', debit: 300, credit: 0 }] }];
    ok('Cobranza: un abono en otra cuenta de clientes avisa y no deja cobrar de nuevo', /otra cuenta \(1104001\)/.test(C.carteraDesdeLibros({ ...base, vouchers: cruzada as any, lado: 'COBRAR' }).documentos.find(d => d.folio === '21')!.bloqueo));
    // Mismo saldo en todas
    const ref = (v: any, i: number, d: number, h: number) => ({ voucherId: v.id, voucherNumber: v.voucherNumber, voucherDate: v.date, lineIndex: i, accountId: 'cli', accountCode: '1104001', debit: d, credit: h, auxiliaryRut: A });
    const calce: any[] = [{ id: 'm', accountId: 'cli', accountCode: '1104001', status: 'CALZADO', matchedLines: [ref(vs[1], 0, 200, 0), ref(vs[2], 0, 0, 200)] }]; // NC 11 contra factura 11
    const con = { ...base, matches: calce };
    const ca = C.carteraDesdeLibros({ ...con, lado: 'COBRAR' }).documentos.find(d => d.folio === '11')!.montoTotal;
    const au = AU.documentosDeCuenta({ vouchers: vs, matches: calce, cuenta: accs[0] }).find(d => d.numero === '11' && !d.clave.endsWith('NC'))!.saldo;
    const an = AG.agingDesdeLibros({ ...con, corte: base.hoy }).cobrar.find(d => d.folio === '11' && d.montoPendiente > 0)!.montoPendiente;
    const te = SD.saldosDocumentos({ vouchers: vs, accounts: accs, matches: calce, lado: 'COBRAR' }).get(SD.claveDoc(A, 11))!.saldo;
    const ru = IR.informePorRut(vs, accs, A, undefined, '', { matches: calce }).cuentas[0].documentos.find(d => d.ref === '11')!.saldo;
    ok('Una factura compensada muestra el mismo saldo en Cobranza, Auxiliares, Antigüedad, Tesorería y Estado por RUT', [ca, au, an, te, ru].every(x => x === 300));
    ok('Estado por RUT: el pago escrito distinto cierra su factura, y una cuenta de gasto no es "por cobrar"', IR.informePorRut(vs, accs, P).porCobrar === 0 && IR.informePorRut(vs, accs, B).cuentas.find(x => x.accountId === 'cli2')!.documentos.map(x => x.ref).join() === '21');
    // Lo que graba Cobranza al compensar NC con factura cierra ambos por igual
    const comp = { id: 'co', voucherNumber: 91, date: '2026-03-01', status: 'Valido', lines: [{ accountId: 'cli', accountCode: '1104001', debit: 0, credit: 200, auxiliaryRut: A, documentRef: '33 N° 11' }, { accountId: 'cli', accountCode: '1104001', debit: 200, credit: 0, auxiliaryRut: A, documentRef: '61 N° 11' }] };
    const cz: any[] = [{ id: 'mc', accountId: 'cli', accountCode: '1104001', status: 'CALZADO', matchedLines: [ref(comp, 0, 0, 200), ref(comp, 1, 200, 0)] }];
    const tras = C.carteraDesdeLibros({ ...base, vouchers: [...vs, comp] as any, matches: cz, lado: 'COBRAR' });
    ok('Cobranza: compensar la nota de crédito cierra la nota y deja la diferencia de la factura', !tras.documentos.some(d => d.esNota) && tras.documentos.find(d => d.folio === '11')!.montoTotal === 300 && tras.total === c.total);
    // Contabilidad al azar: los totales siempre son los del mayor
    let semilla = 7; const az = (k: number) => (semilla = (semilla * 16807) % 2147483647) % k;
    let bien = true;
    for (let v = 0; v < 40; v++) {
      const xs: any[] = Array.from({ length: 40 }, (_, i) => { const m = 1 + az(900), cta = ['cli', 'cli2', 'pro', 'hon'][az(4)], deb = az(2) === 0; return { id: `z${i}`, voucherNumber: i, date: `2026-0${1 + az(6)}-1${az(9)}`, status: az(9) ? 'Valido' : 'Anulado', lines: [{ accountId: cta, accountCode: accs.find(a => a.id === cta).code, debit: deb ? m : 0, credit: deb ? 0 : m, auxiliaryRut: [A, B, P][az(3)], documentRef: az(5) ? `${['33', '61', '56'][az(3)]} N° ${1 + az(5)}` : '' }, { accountId: 'bco', accountCode: '1101001', debit: deb ? 0 : m, credit: deb ? m : 0 }] }; });
      const sal = (ids: string[]) => xs.filter(x => x.status !== 'Anulado').flatMap(x => x.lines).filter((l: any) => ids.includes(l.accountId)).reduce((t: number, l: any) => t + l.debit - l.credit, 0);
      for (const [lado, ids, sg] of [['COBRAR', ['cli', 'cli2'], 1], ['PAGAR', ['pro', 'hon'], -1]] as any) {
        const r = C.carteraDesdeLibros({ ...base, vouchers: xs, rcv: [], lado });
        const suma = r.documentos.reduce((t, d) => t + (d.esNota ? -d.montoTotal : d.montoTotal), 0) + r.otros.reduce((t, o) => t + o.saldo, 0);
        const ag = AG.agingDesdeLibros({ vouchers: xs, matches: [], accounts: accs, corte: '2026-12-31' });
        const sa = (lado === 'COBRAR' ? ag.cobrar : ag.pagar).reduce((t, d) => t + d.montoPendiente, 0);
        if (suma !== r.total || r.total !== sg * sal(ids) || sa !== r.total) bien = false;
      }
    }
    ok('Un solo cálculo: en 40 contabilidades al azar, Cobranza, Nóminas y Antigüedad suman lo mismo que el mayor', bien);
    // Personal
    const PE = await import('../src/utils/cuentaPersonal');
    const L = (debit: number, credit: number, documentRef: string) => ({ accountId: 'cp', accountCode: '1105', debit, credit, auxiliaryRut: '11.111.111-1', documentRef, documentType: documentRef.slice(0, 3), dueDate: '2026-01-31' });
    const pv: any[] = [{ id: 'q1', voucherNumber: 1, date: '2026-01-02', status: 'Valido', lines: [L(100, 0, 'PRE-1')] }, { id: 'q2', voucherNumber: 2, date: '2026-01-03', status: 'Valido', lines: [L(0, 100, 'OTR-2')] }];
    const pm: any[] = [{ id: 'pm', accountId: 'cp', accountCode: '1105', status: 'CALZADO', matchedLines: pv.map((v, i) => ({ voucherId: v.id, voucherNumber: i + 1, voucherDate: v.date, lineIndex: 0, accountId: 'cp', debit: v.lines[0].debit, credit: v.lines[0].credit })) }];
    ok('Cuenta del personal: un préstamo compensado en Auxiliares ya no figura vencido ni se descuenta otra vez', PE.cuentaCorrientePersonal(pv, 'cp', '2026-03-01', [], pm).length === 0 && PE.cuentaCorrientePersonal(pv, 'cp', '2026-03-01')[0].vencido === 100);
  }
  { // Portal del cliente: después de una apertura los saldos no se duplican
    const O = await import('../src/utils/observerReports');
    const ac: any[] = [{ id: 'cli', code: '1104', name: 'Clientes', type: 'Activo' }, { id: 'cap', code: '3101', name: 'Capital', type: 'Patrimonio' }, { id: 'vta', code: '4101', name: 'Ventas', type: 'Ingreso' }];
    const l = (accountId: string, debit: number, credit: number, x: any = {}) => ({ accountId, accountCode: ac.find(a => a.id === accountId).code, debit, credit, ...x }), D = { auxiliaryRut: '76.111.111-6', documentRef: '33 N° 1' };
    const vs: any[] = [{ id: '1', voucherNumber: 1, date: '2026-05-01', status: 'Valido', lines: [l('cli', 800, 0, D), l('vta', 0, 800)] },
      { id: '2', voucherNumber: 2, date: '2026-12-31', status: 'Valido', origin: 'CIERRE_ANIO', lines: [l('vta', 800, 0), l('cap', 0, 800)] },
      { id: '3', voucherNumber: 1, date: '2027-01-01', status: 'Valido', origin: 'APERTURA_ANIO', lines: [l('cli', 800, 0, D), l('cap', 0, 800)] }];
    const b27 = O.balanceALaFecha(vs, ac, '2027-01-31'), b26 = O.balanceALaFecha(vs, ac, '2026-12-31');
    ok('Portal del cliente: con la apertura 2027 los saldos no se duplican', b27.totalActivo === 800 && b27.diferencia === 0 && O.saldosPorContraparte('cobrar', vs, ac, '2027-01-31').total === 800 && O.documentosAbiertos(vs, ac, '2027-01-31').length === 1);
    ok('Portal del cliente: el año cerrado sigue mostrando su resultado', b26.resultadoEjercicio === 800 && b26.totalActivo === 800 && b26.diferencia === 0 && O.resultadosAFecha(vs, ac, '2026-12-31').resultado === 800);
  }
  { // Ventas y Compras: stock y costo con la entrega y la recepción
    const S = await import('../src/utils/stockOrdenes'), VT = await import('../src/utils/ventas'), CV = await import('../src/utils/costoVentas'), OI = await import('../src/utils/ordenVentaImpresion');
    const prod = (x: any = {}) => ({ id: 'p', code: 'P1', name: 'Audífono', type: 'PRODUCT', unitOfMeasure: 'UN', currentStock: 10, purchaseCost: 1000, minStock: 3, stocksByWarehouse: { a: 6, b: 4 }, allowNegativeStock: false, costOfGoodsAccountId: 'cv', inventoryAssetAccountId: 'ex', ...x });
    const base = { companyId: 'c', fecha: '2027-01-10', documento: 'OV-1-E1', rut: '1-9', nombre: 'Cliente', ahora: 'x', bodega: { id: 'a', name: 'Central' } };
    const ent = S.planStock({ ...base, sentido: 'OUT', tipoDocumento: 'ENTREGA', productos: [prod()] as any, items: [{ lineId: 'l1', productId: 'p', cantidad: 4 }, { lineId: 'l2', productId: 'p', cantidad: 2 }, { lineId: 'l3', cantidad: 5 }] });
    ok('Entrega: baja el stock de la bodega y el total, al costo promedio; las líneas libres no mueven stock', !ent.errores.length && ent.movimientos.length === 2 && ent.cambios[0].campos.currentStock === 4 && ent.cambios[0].campos.stocksByWarehouse!.a === 0 && ent.cambios[0].campos.stocksByWarehouse!.b === 4 && ent.movimientos[1].previousStock === 6 && ent.costoPorLinea.l1 === 1000 && ent.cambios[0].campos.purchaseCost === 1000);
    ok('Entrega: no deja sacar más de lo que hay en la bodega', /Audífono: hay 6 UN en Central y se necesitan 7/.test(S.planStock({ ...base, sentido: 'OUT', tipoDocumento: 'ENTREGA', productos: [prod()] as any, items: [{ lineId: 'l', productId: 'p', cantidad: 7 }] }).errores[0]));
    ok('Entrega: avisa el stock mínimo y el producto sin costo', S.planStock({ ...base, bodega: undefined, sentido: 'OUT', tipoDocumento: 'ENTREGA', productos: [prod({ stocksByWarehouse: undefined, purchaseCost: 0 })] as any, items: [{ lineId: 'l', productId: 'p', cantidad: 8 }] }).avisos.length === 1 && S.planStock({ ...base, sentido: 'OUT', tipoDocumento: 'ENTREGA', productos: [prod({ purchaseCost: 0 })] as any, items: [{ lineId: 'l', productId: 'p', cantidad: 1 }] }).sinCosto[0] === 'Audífono');
    const rec = S.planStock({ ...base, sentido: 'IN', tipoDocumento: 'RECEPCION', productos: [prod()] as any, items: [{ lineId: 'l', productId: 'p', cantidad: 10, costo: 2000 }] });
    const tras = { ...prod(), ...rec.cambios[0].campos };
    const anu = S.planStock({ ...base, anulacion: true, sentido: 'OUT', tipoDocumento: 'RECEPCION', productos: [tras] as any, items: [{ lineId: 'l', productId: 'p', cantidad: 10, costo: 2000 }] });
    ok('Recepción: sube el stock y recalcula el costo promedio; al anularla vuelve todo a como estaba', tras.currentStock === 20 && tras.purchaseCost === 1500 && tras.stocksByWarehouse!.a === 16 && anu.cambios[0].campos.currentStock === 10 && anu.cambios[0].campos.purchaseCost === 1000 && anu.cambios[0].campos.stocksByWarehouse!.a === 6);
    const dev = S.planStock({ ...base, anulacion: true, sentido: 'IN', tipoDocumento: 'ENTREGA', productos: [{ ...prod(), ...ent.cambios[0].campos }] as any, items: [{ lineId: 'l1', productId: 'p', cantidad: 4, costo: 1000 }, { lineId: 'l2', productId: 'p', cantidad: 2, costo: 1000 }] });
    ok('Anular una entrega devuelve la mercadería a su bodega y a su costo', dev.cambios[0].campos.currentStock === 10 && dev.cambios[0].campos.stocksByWarehouse!.a === 6 && dev.cambios[0].campos.purchaseCost === 1000 && dev.movimientos.every(m => m.movementReason === 'DEVOLUCION'));
    const ctas: any[] = ['cv', 'ex'].map(id => ({ id, code: id, name: id }));
    const costo = CV.lineasCostoVentas([{ productId: 'p', quantity: 4, unitCostNeto: 1000, type: 'PRODUCT', costCenter: 'CC1' }, { productId: 'p', quantity: 2, unitCostNeto: 1000, type: 'PRODUCT' }], [prod()] as any, null, ctas, 'OV-1-E1');
    ok('Entrega: el costo de venta va por centro de costo y cuadra', costo.length === 4 && costo[0].costCenter === 'CC1' && costo.reduce((t, l) => t + l.debit - l.credit, 0) === 0 && costo.reduce((t, l) => t + l.debit, 0) === 6000);
    const ov: any = { number: 0, quoteNumber: 7, customerName: 'Cliente', customerRut: '1-9', date: '2027-01-02', validUntil: '2027-01-31', status: 'COTIZACION', approvals: [], lines: [{ id: '1', code: '', name: 'Servicio', unit: 'UN', quantity: 1, unitPriceNeto: 100, contabilizaEnEntrega: true, deliveredQty: 0, costCenter: 'CC1', accountId: 'v' }, { id: '2', code: '', name: 'Otro', unit: 'UN', quantity: 1, unitPriceNeto: 50, contabilizaEnEntrega: true, deliveredQty: 0, costCenter: 'CC2', accountId: 'v' }] };
    const h = OI.htmlOrdenVenta(ov, { name: 'E', rut: '1-9' } as any, {} as any);
    ok('Cotización: tiene su propio número y se imprime como cotización con su vigencia', VT.referenciaDe(ov) === 'COT-7' && VT.referenciaDe({ ...ov, number: 3 }) === 'OV-3' && /COTIZACIÓN/.test(h) && /31\/01\/2027/.test(h) && !/ORDEN DE VENTA/.test(h));
    const as = VT.armarAsientoEntrega({ ...ov, number: 3 }, [{ lineId: '1', quantity: 1, amountNeto: 100 }, { lineId: '2', quantity: 1, amountNeto: 50 }], l => l.accountId, 'fxe');
    ok('Entrega: el ingreso se separa por centro de costo', as.lines.length === 3 && as.lines[1].costCenter === 'CC1' && as.lines.reduce((t, l) => t + l.debit - l.credit, 0) === 0);
    const mv = (x: any) => ({ type: 'OUT', date: '2027-01-05', movementReason: 'VENTA', totalCost: 1, ...x });
    ok('Kardex: el costo ya contabilizado con la entrega y los traspasos entre bodegas no se centralizan otra vez', S.salidasSinComprobante([mv({}), mv({ voucherId: 'v' }), mv({ movementReason: 'TRASPASO_BODEGA' }), mv({ date: '2027-02-01' })] as any, '2027-01').length === 1);
    const vv = readFileSync('src/components/VentasView.tsx', 'utf8'), cc = readFileSync('src/components/ComprasView.tsx', 'utf8'), dd = readFileSync('src/components/CompanyAccountingDashboard.tsx', 'utf8');
    ok('Ventas y Compras graban comprobante, stock y orden juntos; Gestión comercial ya no existe', [vv, cc].every(x => (x.match(/moverOrden</g) || []).length === 2 && !/onCreateVoucher/.test(x)) && !/operativaComercial|commercialDocuments/i.test(dd));
  }
  { // Kardex: movimientos manuales sin cuentas adivinadas
    const S = await import('../src/utils/stockOrdenes');
    const producto: any = { id: 'p', code: 'P1', name: 'Audífono', type: 'PRODUCT', unitOfMeasure: 'UN', currentStock: 10, purchaseCost: 1000, stocksByWarehouse: { a: 6, b: 4 }, allowNegativeStock: false };
    const M = (motivo: any, cantidad: number, x: any = {}) => S.planManual({ motivo, producto, cantidad, bodega: { id: 'a', name: 'Central' }, companyId: 'c', fecha: '2027-01-10', ahora: 'x', ...x });
    const st = (r: any) => [r.cambios[0].campos.currentStock, r.cambios[0].campos.stocksByWarehouse.a, r.cambios[0].campos.stocksByWarehouse.b, r.cambios[0].campos.purchaseCost].join();
    const falta = M('CONTEO', 4), sobra = M('CONTEO', 9);
    ok('Kardex: la toma física calcula si falta o sobra, en la bodega y en el total', falta.sentido === 'OUT' && falta.valor === 2000 && st(falta) === '8,4,4,1000' && sobra.sentido === 'IN' && st(sobra) === '13,9,4,1000' && M('CONTEO', 0).cantidad === 6 && M('CONTEO', 6).errores.length === 1);
    ok('Kardex: una merma no puede superar lo que hay en la bodega y sale al costo promedio', st(M('MERMA', 2, { costo: 99999 })) === '8,4,4,1000' && M('MERMA', 2, { costo: 99999 }).valor === 2000 && /hay 6 UN en Central/.test(M('MERMA', 7).errores[0]));
    const tr = M('TRASPASO_BODEGA', 5, { destino: { id: 'b', name: 'Norte' } });
    ok('Kardex: el traspaso no cambia el total ni el costo', st(tr) === '10,1,9,1000' && tr.movimientos.length === 2 && tr.movimientos[1].type === 'IN' && M('TRASPASO_BODEGA', 5).errores.length === 1);
    ok('Kardex: la devolución de un cliente entra y la hecha a un proveedor sale', st(M('DEVOLUCION_CLIENTE', 2, { costo: 1000 })) === '12,8,4,1000' && st(M('DEVOLUCION_PROVEEDOR', 2)) === '8,4,4,1000');
    ok('Kardex: un ingreso recalcula el costo promedio y exige su costo', st(M('COMPRA', 10, { costo: 2000 })) === '20,16,4,1500' && M('COMPRA', 1, { costo: 0 }).errores.length === 1);
    const A = (id: string) => ({ id, code: id, name: id } as any);
    const l1 = S.lineasMovimientoManual({ sentido: 'OUT', valor: 2000, existencias: A('ex'), contra: A('mer'), glosa: 'g', costCenter: 'CC1' }), l2 = S.lineasMovimientoManual({ sentido: 'IN', valor: 500, existencias: A('ex'), contra: A('sob'), glosa: 'g' });
    ok('Kardex: el comprobante va contra la cuenta elegida y cuadra', l1[0].accountId === 'mer' && l1[0].debit === 2000 && l1[0].costCenter === 'CC1' && l1[1].accountId === 'ex' && l1[1].credit === 2000 && l2[0].accountId === 'ex' && l2[1].credit === 500);
    const kv = readFileSync('src/components/StockKardexView.tsx', 'utf8') + readFileSync('src/components/MovimientoKardexModal.tsx', 'utf8');
    ok('Kardex: ninguna cuenta se busca por código o nombre', !/accounts\[0\]|startsWith\('\d|name\.toLowerCase\(\)\.includes\('(merma|capital|insumo)/.test(kv));
  }
  { // Comprobante: líneas que aparecen solas
    const L = await import('../src/utils/lineasComprobante');
    const v = L.lineaVacia('Pago'), ll = (accountId: string, debit: number, credit: number) => ({ ...L.lineaVacia('Pago'), accountId, accountCode: accountId, debit, credit });
    ok('Comprobante: al completar la última línea aparece otra, y no antes', L.conLineaSiguiente([ll('a', 5, 0), ll('b', 0, 5)], 'Pago').length === 3 && L.conLineaSiguiente([ll('a', 5, 0), ll('b', 0, 0)]).length === 2 && L.conLineaSiguiente([ll('a', 5, 0), { ...v, credit: 5 }]).length === 2 && L.conLineaSiguiente([ll('a', 5, 0), v]).length === 2);
    const r = L.revisarLineas([ll('a', 5, 0), v, ll('b', 0, 5), { ...v, debit: 3 }, ll('c', 0, 0), v]);
    ok('Comprobante: las líneas en blanco se quitan solas; un monto sin cuenta se avisa y no se pierde', r.validas.map(x => x.n).join() === '1,3' && r.sinCuenta.join() === '4' && r.sinMonto.join() === '5');
    ok('Comprobante: la línea que cuadra ocupa el lugar de la que está en blanco', L.agregarEscrita([ll('a', 5, 0), v, v], ll('b', 0, 5)).length === 2);
    const f = { date: '2027-01-01', type: 'Traspaso', gloss: 'x', status: 'Valido', lines: [ll('a', 5, 0), ll('b', 0, 5)] };
    ok('Comprobante: la línea en blanco no cuenta como cambio sin guardar', L.huellaComprobante(f) === L.huellaComprobante({ ...f, lines: [...f.lines, v] }) && L.huellaComprobante(f) !== L.huellaComprobante({ ...f, gloss: 'y' }));
    const d = readFileSync('src/components/CompanyAccountingDashboard.tsx', 'utf8');
    ok('Comprobante: se digita en una pestaña y al modificarlo no pierde el tipo de documento ni la moneda', /pestanaViva\('comprobante'\)/.test(d) && /\.\.\.datosOcultos\(l, voucherForm\.id/.test(d)
      && (() => { const o = { ...ll('a', 5, 0), documentRef: '10', documentType: '33', moneda: 'USD', tipoCambio: 950 }; const x = L.datosOcultos({ ...o }, [o]), y = L.datosOcultos({ ...o, debit: 7, documentRef: '11' }, [o]); return x.documentType === '33' && x.moneda === 'USD' && x.tipoCambio === 950 && Object.keys(y).length === 0; })());
  }
  { // Determinaciones de renta para firmar: lo impreso suma lo mismo que la pantalla
    const D = await import('../src/utils/determinacionesRenta'); const R = await import('../src/utils/rentaAnual'); const G = await import('../src/utils/gestRta/registros');
    const az = (t: number) => Math.round((Math.random() * 2 - 1) * t), pos = (t: number) => Math.round(Math.random() * t);
    const suma = (f: any[]) => f.filter(x => x.tipo === 'rubro').reduce((t, x) => t + x.monto, 0);
    const hastaTotal = (f: any[]) => f.slice(0, f.findIndex(x => x.tipo === 'resultado') + 1);
    let malas = 0;
    for (let k = 0; k < 300; k++) for (const regimen of ['14_A_SEMI_INTEGRADO', '14_D3_PROPYME_GENERAL'] as const) {
      const ingresos = pos(9e7), gastos = pos(9e7), datos: any = { ingresos, gastos, utilidadContable: ingresos - gastos, activos: pos(9e7), pasivos: pos(9e7) };
      const auto = [{ id: 'ant-perdida', concepto: 'Pérdida', tipo: 'DEDUCCION' as const, monto: pos(1e6) }];
      const hoja: any = { regimen, tasaIdpc: 27, ajustes: [{ id: 'a', concepto: 'Multas', tipo: 'AGREGADO', monto: pos(1e7) }, { id: 'b', concepto: 'Incentivo 14 E', tipo: 'DEDUCCION', monto: pos(1e6) }, ...auto], ajustesAuto: [...auto, { id: R.ID_AJUSTE_CPT_AF, concepto: 'AF', tipo: 'DEDUCCION', monto: pos(1e6) }],
        ppmPagados: pos(1e6), ppmCm: pos(1e5), otrosCreditos: pos(1e5), ajustesCpt: [{ id: 'c', concepto: 'x', monto: az(1e6) }], capitalAportado: pos(1e7), aumentosCapital: pos(1e6), disminucionesCapital: pos(1e6), utilidadesTributariasAnteriores: az(1e7), retirosDelAnio: pos(1e6), pagoVoluntarioIdpc: pos(1e6) };
      const res = R.calcularRenta(datos, hoja), rli = hastaTotal(D.filasRLI(datos, hoja, res, 2026)), cpt = hastaTotal(D.filasCPT(datos, hoja, res, 2026));
      if (suma(rli) !== rli[rli.length - 1].monto || rli[rli.length - 1].monto !== res.rli - res.perdidaTributaria) malas++;
      if (suma(cpt) !== res.cpt || cpt[cpt.length - 1].monto !== res.cpt) malas++;
    }
    ok('Determinaciones para firmar: en 600 casos al azar, las filas impresas de la RLI y del CPT suman el total de la pantalla', malas === 0);
    const mov = { reajusteInicialPct: 3.4, aumentosCapital: 10, disminucionesCapital: 0, rexDelAnio: 50, ddanDelAnio: 0, retiros: 300 };
    const reg = G.calcularRegistros('14_D3', { rai: 0, ddan: 0, rex: 100, sacConDevolucion: 0, sacSinDevolucion: 0, capitalAportado: 1000 }, mov, { cptFinal: 5000, idpcDelAnio: 100, tasaIdpc: 25 });
    const fr = D.filasRegistros('14_D3', reg, mov, 5000), a = fr.findIndex(x => x.texto === 'Determinación del RAI'), b = fr.findIndex(x => x.texto === 'RAI determinado');
    ok('Determinaciones para firmar: el RAI impreso cuadra y los retiros se imputan completos', suma(fr.slice(a, b)) === reg.raiDeterminado && fr.find(x => x.texto === 'Total retiros')!.monto === 300);
  }
  { // Cobranza: lo que está en el saldo y no tiene RUT o documento se ve, con su comprobante
    const C = await import('../src/utils/cartera');
    const cta: any = { id: 'cli', code: '1102001', name: 'CLIENTES', type: 'Activo', isImputable: true, requiereAuxiliarRUT: true, requiereDocumento: true };
    const v = (id: string, n: number, date: string, debit: number, x: any) => ({ id, voucherNumber: n, date, status: 'Valido', gloss: 'Ventas', lines: [{ accountId: 'cli', accountCode: '1102001', accountName: 'CLIENTES', debit, credit: 0, ...x }] }) as any;
    const r = C.carteraDesdeLibros({ matches: [], accounts: [cta], rcv: [], lado: 'COBRAR', hoy: '2026-12-30', vouchers: [v('a', 7, '2025-12-31', 8330000, {}), v('b', 9, '2026-03-31', 2380000, { auxiliaryRut: '11.111.111-1' }), v('c', 10, '2026-04-30', 100, { auxiliaryRut: '11.111.111-1', documentRef: '5' })] });
    ok('Cobranza: las partidas sin RUT o sin documento se muestran con su comprobante y el motivo, y cuadran con el total', r.otros.map(o => `${o.numero}:${o.voucherId}:${o.saldo}:${o.motivo}`).join('|') === '7:a:8330000:Faltan el RUT y el número de documento|9:b:2380000:Falta el número de documento' && r.documentos.length === 1 && r.total === 10710100
      && ['CobranzaView', 'NominasPagoView'].every(f => /<PartidasSinDocumento/.test(readFileSync(`src/components/${f}.tsx`, 'utf8'))));
  }
  { // Finanzas sin firma, Tributario siempre firmado
    const L = (f: string) => readFileSync(`src/components/${f}.tsx`, 'utf8'), d = L('CompanyAccountingDashboard');
    const E = await import('../src/utils/estadosFinancierosFormato');
    const enc: any = { titulo: 'x', subtitulo: 'y', company: { name: 'E', rut: '76.111.111-6', legalRepName: 'Ana Soto', legalRepRut: '11.111.111-1' } }, op = { detalleCuentas: false, codigos: false };
    const firmas = { representante: { nombre: 'Ana Soto', rut: '11.111.111-1' }, contador: { nombre: 'Pedro Rojas', rut: '11.111.111-1' } };
    const sin = E.htmlEstado(enc, [], op), con = E.htmlEstado({ ...enc, firmas }, [], op);
    ok('Finanzas: los estados financieros salen sin firma ni datos del contador o del representante', !/ANA SOTO|Ana Soto|Representante|Contador/.test(sin) && /ANA SOTO/.test(con) && /PEDRO ROJAS/.test(con)
      && ['BalancePrintModal', 'BalanceIFRSPrintModal', 'EstadoResultadosPrintModal'].every(f => /onFirma \? 'obligatoria' : 'sin'/.test(L(f))) && (d.match(/conFirma/g) || []).length === 1);
  }
  { // Firma personal
    const S = await import('../src/servicios/miFirma');
    const f = { imagen: 'data:x', rut: '11.111.111-1', guardadaEl: '' };
    ok('Mi firma: solo firma su dueño (mismo RUT del contador)', S.firmaCorresponde(f, '111111111') && !S.firmaCorresponde(f, '76.111.111-6') && !S.firmaCorresponde({ ...f, rut: '' }, '') && !S.firmaCorresponde(null, '11.111.111-1'));
    const w = 40, h = 20, px = new Uint8ClampedArray(w * h * 4).fill(235); for (let x = 10; x < 30; x++) { const i = (8 * w + x) * 4; px[i] = px[i + 1] = px[i + 2] = 10; px[i + 3] = 255; }
    const t = S.limpiarTrazo(px, w, h);
    ok('Mi firma: de una foto queda solo el trazo, sin el papel', !!t && t.x === 10 && t.w === 20 && t.y === 8 && t.h === 1 && t.px[3] === 0 && t.px[(8 * w + 15) * 4 + 3] === 255 && S.limpiarTrazo(new Uint8ClampedArray(w * h * 4), w, h) === null);
    ok('Mi firma: se guarda en el espacio privado del usuario', /match \/userPreferences\/\{uid\} \{\s*allow read, write: if signedIn\(\) && request\.auth\.uid == uid;/.test(readFileSync('firestore.rules', 'utf8')));
  }
  { // Quiénes firman los balances
    const F = await import('../src/utils/firmantes');
    const c = (x: any) => ({ id: 'c', studyId: 's', rut: '76.111.111-6', ...x }) as any;
    ok('Firmantes: el representante sale de la ficha y nunca es el RUT de la empresa', F.lineasFirma(F.leerRepresentante(c({ legalRepName: 'Ana Soto', legalRepRut: '111111111' }))).join('|') === 'ANA SOTO|RUT: 11.111.111-1' && F.leerRepresentante(c({ legalRepRut: '761111116' })).rut === '' && F.leerRepresentante(c({ legalRepRut: '761111116', dteConfig: { nombreRepresentante: 'Ana', rutRepresentante: '11.111.111-1' } })).rut === '11.111.111-1');
    ok('Firmantes: un correo no es un nombre; lo que falta se pregunta y un RUT malo se avisa', F.lineasFirma({ nombre: 'a@b.cl', rut: '' }).length === 0 && F.revisarFirmantes({ nombre: '', rut: '' }, { nombre: 'a@b.cl', rut: '11.111.111-2' }).faltan.length === 3 && F.revisarFirmantes({ nombre: 'A', rut: '11.111.111-1' }, { nombre: 'B', rut: '11.111.111-2' }).malos.length === 1);
  }
  { // Años de registro (2023 y 2024): solo estudios habilitados, sin procesos
    const m = (e: number) => Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i + 1, i + 1 <= e ? 'Abierto' : 'Cerrado'])) as any;
    const todos = [{ id: '2023', year: 2023, months: m(2) }, { id: '2026', year: 2026, months: m(12) }] as any[];
    const con = AR.periodosDelEstudio(todos, 2023), sin = AR.periodosDelEstudio(todos, undefined as any);
    ok('Años de registro: estudio habilitado registra en un mes abierto de 2023 y no en uno cerrado', !PU.checkIsPeriodClosed('2023-02', con).isClosed && PU.checkIsPeriodClosed('2023-03', con).isClosed);
    ok('Años de registro: estudio sin habilitar no ve 2023 aunque el año exista', sin.length === 1 && PU.checkIsPeriodClosed('2023-02', sin).isClosed && !PU.checkIsPeriodClosed('2026-05', sin).isClosed);
    ok('Años de registro: 2024 sin crear y 2022 siguen bloqueados', PU.checkIsPeriodClosed('2024-01', con).isClosed && PU.checkIsPeriodClosed('2022-01', [{ id: '2022', year: 2022, months: m(12) }] as any).isClosed);
    ok('Años de registro: el primer año queda entre 2023 y 2025', AR.primerAnioDe(undefined) === 2025 && AR.primerAnioDe('2023') === 2023 && AR.primerAnioDe(2010) === 2023 && AR.primerAnioDe(2030) === 2025);
    ok('Años de registro: años para elegir', AR.aniosDisponibles(2023).join() === '2027,2026,2025,2024,2023' && AR.aniosDisponibles(2025).join() === '2027,2026,2025');
    const r = (origin?: string, date = '2023-05-10', enl: any[] = []) => AR.motivoNoRegistrable({ date, period: date.slice(0, 7), origin }, enl);
    ok('Años de registro: se aceptan digitados, importados, banco, compensación, cierre y apertura', [undefined, '', 'MANUAL', 'BANCO', 'COMPENSACION', ORIGEN_CIERRE_T, ORIGEN_APERTURA_T].every(o => r(o) === null));
    ok('Años de registro: se rechazan los procesos', ['REMUNERACIONES', 'PAGO_REMUNERACIONES', 'PERSONAL', 'ACTIVO_FIJO', 'F29', 'CENTRALIZACION_COMPRAS', 'VENTAS', 'COMPRAS', 'KARDEX', 'RENDICION_GASTOS', 'RENTA'].every(o => !!r(o)));
    ok('Años de registro: contabilizar el RCV se rechaza en 2024 y sigue igual desde 2025', !!r(undefined, '2024-05-10', [{ coleccion: 'rcvDocuments' }]) && r(undefined, '2025-05-10', [{ coleccion: 'rcvDocuments' }]) === null && r('REMUNERACIONES', '2025-01-31') === null);
    ok('Años de registro: los módulos de proceso se cierran solo en 2023 y 2024', AR.procesoBloqueado('liquidaciones', '2023-01') && !AR.procesoBloqueado('liquidaciones', '2025-01') && !['vouchers', 'cierreAnio', 'cobranza', 'nominasPago', 'analisisAuxiliares', 'conciliacionBancaria', 'cargaMasiva'].some(x => AR.procesoBloqueado(x, '2023-01')));
  }
  ok('Fechas chilenas: AAAA-MM-DD se muestra dd/mm/aaaa', fechasAChile('Desde 2026-01-01 hasta 2026-01-31') === 'Desde 01/01/2026 hasta 31/01/2026');
  ok('Fechas chilenas: con hora y sin tocar códigos ni periodos', fechasAChile('2026-12-05T16:20:00.000Z') === '05/12/2026 16:20' && fechasAChile('Periodo 2026-01 · cuenta 1104-01-15 · folio 12026-01-01') === 'Periodo 2026-01 · cuenta 1104-01-15 · folio 12026-01-01' && fechasAChile('2026-13-40') === '2026-13-40');
  ok('Documentos abiertos: los pareos solo descuentan lo que calza dentro del rango', /porKey\.get\(/.test(det) && /Math\.min\(sumD, sumC\)/.test(det) && !/pareado\.get\(`\$\{v\.id\}_\$\{idx\}`\)\?\.credit/.test(det));
}

// ── Factores de actualización oficiales del SII ──
{
  const F = await import('../src/utils/factoresActualizacionSii');
  const D = await import('../src/utils/ddjjRenta');
  ok('Factores SII 2025 completos (enero 1,036; diciembre 1,000)', D.factoresCompletos(F.factoresOficialesSii(2025)!) && F.factoresOficialesSii(2025)![0] === 1.036 && F.factoresOficialesSii(2025)![11] === 1);
  ok('Factores SII 2024 completos (enero 1,047)', D.factoresCompletos(F.factoresOficialesSii(2024)!) && F.factoresOficialesSii(2024)![0] === 1.047);
  ok('Año sin tabla publicada no inventa factores', F.factoresOficialesSii(2026) === null);
}

// ── Agentes: núcleo (verificador, aprendizaje) y Revisor ──
{
  const Ver = await import('../src/agentes/nucleo/verificador');
  const Apr = await import('../src/agentes/nucleo/aprendizaje');
  const Raz = await import('../src/agentes/nucleo/razonador');
  const Rev = await import('../src/agentes/revisor/revisor');
  const Iva = await import('../src/agentes/revisor/ivaRcv');
  const h0: any = { habilidadId: 'x', habilidadVersion: 1, clave: 'x|2026-11|a', estado: 'DIFERENCIA', titulo: 'Dif', detalle: 'd', cifras: [{ etiqueta: 'A', valor: 1500.5, fuente: 'RCV' }], evidencia: [] };
  ok('Agentes: cifra con decimales se rechaza y queda "sin datos"', Ver.verificarHallazgos([h0])[0].estado === 'SIN_DATOS' && Ver.verificarHallazgos([h0])[0].cifras.length === 0);
  const h1: any = { ...h0, cifras: [{ etiqueta: 'IVA RCV', valor: 190000, fuente: 'RCV' }, { etiqueta: 'IVA libros', valor: 185000, fuente: 'Mayor' }], evidencia: [{ tipo: 'CUENTA', ref: 'Cuenta 1-1-06 IVA' }] };
  ok('Agentes: hallazgo con fuente pasa', Ver.verificarHallazgos([h1])[0].estado === 'DIFERENCIA');
  ok('Agentes: texto con cifra inventada se rechaza', !Ver.verificarTextoContraHallazgos('Diferencia de $ 5.000 entre $ 190.000 y $ 187.000', [h1]).ok);
  ok('Agentes: texto con cifras respaldadas pasa', Ver.verificarTextoContraHallazgos('El RCV dice $ 190.000 y libros $ 185.000', [h1]).ok);
  const malo = { id: 'ia', resumir: async () => 'Pagarás $ 999.999 de multa' };
  const r = await Raz.resumirVerificado(malo, [h1], 'noviembre 2026');
  ok('Agentes: razonador con cifra no respaldada cae al determinista', r.razonador === 'determinista-1' && (r.rechazado || []).includes(999999));
  const v: any = { clave: h1.clave, habilidadId: 'x', habilidadVersion: 1, firma: Apr.firmaHallazgo(h1), veredicto: 'NO_CORRESPONDE', motivo: 'ajuste aprobado', periodo: '2026-11', por: 'a', en: '2026-12-01' };
  const ap = Apr.aplicarVeredictos([h1], [v]);
  ok('Agentes: veredicto "no corresponde" se aplica y no cuenta para el semáforo', ap[0].veredicto?.motivo === 'ajuste aprobado' && Rev.semaforo(ap) === 'VERDE');
  const h2 = { ...h1, cifras: [{ etiqueta: 'IVA RCV', valor: 190000, fuente: 'RCV' }, { etiqueta: 'IVA libros', valor: 180000, fuente: 'Mayor' }] };
  ok('Agentes: si cambian las cifras, el veredicto deja de aplicar', !Apr.aplicarVeredictos([h2], [v])[0].veredicto && Rev.semaforo(Apr.aplicarVeredictos([h2], [v])) === 'ROJO');
  ok('Agentes: precisión entera por control', Apr.precisionPorHabilidad([v, { ...v, clave: 'b', veredicto: 'CORRECTO' }, { ...v, clave: 'c', veredicto: 'CORRECTO' }]).x.precision === 67);

  const rcv = [
    { period: '2026-11', tipoRegistro: 'Venta', tipoDoc: '33', folio: '1', montoNeto: 100000, montoIva: 19000, montoExento: 0, montoTotal: 119000, estadoContabilizado: true },
    { period: '2026-11', tipoRegistro: 'Venta', tipoDoc: '61', folio: '2', montoNeto: 10000, montoIva: 1900, montoExento: 0, montoTotal: 11900, estadoContabilizado: true },
    { period: '2026-11', tipoRegistro: 'Venta', tipoDoc: '34', folio: '3', montoNeto: 0, montoIva: 0, montoExento: 50000, montoTotal: 50000, estadoContabilizado: true },
    { period: '2026-11', tipoRegistro: 'Compra', tipoDoc: '33', folio: '9', montoNeto: 50000, montoIva: 9500, montoExento: 0, montoTotal: 59500, estadoContabilizado: false, rutEmisor: '1-9', razonSocialEmisor: 'Prov' },
  ];
  const iv = Iva.ivaRcvMes(rcv, '2026-11');
  ok('Revisor: IVA del RCV (débito 19.000 − NC 1.900; crédito 9.500)', iv.debito === 17100 && iv.credito === 9500);
  const accounts = [{ id: 'D', code: '2-1-05', name: 'IVA Débito Fiscal', isImputable: true }, { id: 'CR', code: '1-1-06', name: 'IVA Crédito Fiscal', isImputable: true }, { id: 'CL', code: '1-1-04', name: 'Clientes', isImputable: true, rubroIFRS: 'OTROS_ING' }];
  const vouchers = [
    { voucherNumber: 1, period: '2026-11', date: '2026-11-30', status: 'Valido', lines: [{ accountId: 'CL', debit: 107100, credit: 0 }, { accountId: 'D', debit: 0, credit: 17100 }, { accountId: 'CL', debit: 0, credit: 90000 }] },
    { voucherNumber: 2, period: '2026-11', date: '2026-11-30', status: 'Valido', lines: [{ accountId: 'CR', debit: 9000, credit: 0 }, { accountId: 'CL', debit: 0, credit: 9000 }] },
    { voucherNumber: 3, period: '2026-11', date: '2026-11-30', status: 'Valido', lines: [{ accountId: 'CL', debit: 100, credit: 0 }] },
  ];
  const res = Rev.ejecutarRevisor({ periodo: '2026-11', hoy: '2026-12-03', vouchers, accounts, rcv, liquidaciones: [], f29: [{ period: '2026-11', status: 'Borrador', debitoFiscal: { totalDebitoFiscal: 17100 }, creditoFiscal: { creditoDelMes: 9500 } }], parametrosRcv: { ivaDebitoAccountId: 'D', ivaCreditoAccountId: 'CR' }, parametrosF29: null, pareos: [], cierresAnalisis: [] });
  const hs = res.controles.flatMap(c => c.hallazgos);
  const por = (clave: string) => hs.find(h => h.clave === clave);
  ok('Revisor: detecta el comprobante descuadrado (N° 3)', por('libro.cuadratura|2026-11|mes')?.estado === 'DIFERENCIA' && por('libro.cuadratura|2026-11|mes')!.evidencia[0].ref === 'Comprobante N° 3');
  ok('Revisor: libro del año descuadrado en $100', por('libro.cuadratura|2026-11|anio')?.estado === 'DIFERENCIA');
  ok('Revisor: RCV con 1 documento sin contabilizar', por('rcv.contabilizado|2026-11|mes')?.estado === 'OBSERVACION');
  ok('Revisor: IVA débito libros = RCV', por('iva.rcv_libros|2026-11|debito')?.estado === 'OK');
  ok('Revisor: IVA crédito libros 9.000 vs RCV 9.500 = diferencia', por('iva.rcv_libros|2026-11|credito')?.estado === 'DIFERENCIA' && por('iva.rcv_libros|2026-11|credito')!.titulo.includes('-$500'));
  ok('Revisor: F29 igual al RCV', por('iva.rcv_f29|2026-11|debito')?.estado === 'OK' && por('iva.rcv_f29|2026-11|credito')?.estado === 'OK');
  ok('Revisor: cuentas de IVA sin rubro asignado no se observan (el sistema las deduce)', por('ifrs.rubros|2026-11|anio')?.estado === 'OK');
  {
    const acc2 = [...accounts, { id: 'RARA', code: '1-1-99', name: 'Cuenta X', type: 'Activo', isImputable: true }];
    const v2 = [...vouchers, { voucherNumber: 4, period: '2026-11', date: '2026-11-30', status: 'Valido', lines: [{ accountId: 'RARA', debit: 10, credit: 0 }, { accountId: 'CL', debit: 0, credit: 10 }] }];
    const rr = Rev.ejecutarRevisor({ periodo: '2026-11', hoy: '2026-12-03', vouchers: v2, accounts: acc2, rcv, liquidaciones: [], f29: [], parametrosRcv: null, parametrosF29: null }).controles.flatMap(c => c.hallazgos).find(h => h.clave === 'ifrs.rubros|2026-11|anio');
    ok('Revisor: cuenta que el sistema no puede clasificar = rubro dudoso', rr?.estado === 'OBSERVACION' && rr.cifras[0].valor === 1 && rr.evidencia[0].clave === 'RARA');
    const conDesc = Rev.ejecutarRevisor({ periodo: '2026-11', hoy: '2026-12-03', vouchers: v2, accounts: acc2, rcv, liquidaciones: [], f29: [], parametrosRcv: null, parametrosF29: null, descartados: new Map([['ifrs.rubros#RARA', { habilidadId: 'ifrs.rubros', clave: 'RARA', motivo: 'el genérico está bien', por: 'x', en: '2026-12-03' }]]) }).controles.flatMap(c => c.hallazgos).find(h => h.clave === 'ifrs.rubros|2026-11|anio');
    ok('Agentes aprenden: un elemento descartado ya no se cuenta y queda constancia', conDesc?.estado === 'OK' && conDesc.detalle.includes('1 elemento(s) descartado(s)'));
  }
  const sinParam = Rev.ejecutarRevisor({ periodo: '2026-11', hoy: '2026-12-03', vouchers, accounts, rcv, liquidaciones: [], f29: [], parametrosRcv: null, parametrosF29: null });
  const s2 = sinParam.controles.flatMap(c => c.hallazgos);
  ok('Revisor: sin cuenta de IVA dice qué falta (no supone)', s2.find(h => h.clave === 'iva.rcv_libros|2026-11|debito')?.estado === 'SIN_DATOS');
  ok('Revisor: sin F29 guardado lo observa', s2.find(h => h.clave === 'iva.rcv_f29|2026-11|existe')?.estado === 'OBSERVACION');
  {
    const T = await import('../src/agentes/tesoreria/controles');
    const accsT = [{ id: 'B', code: '1-1-01-02', name: 'Banco Santander', isImputable: true, requiereConciliacionBancaria: true }, { id: 'CL', code: '1-1-04', name: 'Clientes', isImputable: true }, { id: 'V', code: '3-1-01', name: 'Ventas', isImputable: true }];
    const vT = [
      { id: 'v1', voucherNumber: 10, period: '2026-07', date: '2026-07-10', status: 'Valido', lines: [{ accountId: 'CL', debit: 50000, credit: 0, auxiliaryRut: '12345678-5', auxiliaryName: 'Ana', documentRef: '100' }, { accountId: 'V', debit: 0, credit: 50000 }] },
      { id: 'v2', voucherNumber: 11, period: '2026-11', date: '2026-11-05', status: 'Valido', lines: [{ accountId: 'CL', debit: 70000, credit: 0, auxiliaryRut: '23456789-6', auxiliaryName: 'Beto', documentRef: '200' }, { accountId: 'V', debit: 0, credit: 70000 }] },
      { id: 'v3', voucherNumber: 12, period: '2026-11', date: '2026-11-20', status: 'Valido', lines: [{ accountId: 'B', debit: 70000, credit: 0 }, { accountId: 'CL', debit: 0, credit: 70000, auxiliaryRut: '23456789-6', auxiliaryName: 'Beto' }] },
      { id: 'v4', voucherNumber: 13, period: '2026-11', date: '2026-11-21', status: 'Valido', lines: [{ accountId: 'B', debit: 5000, credit: 0 }, { accountId: 'CL', debit: 0, credit: 5000, auxiliaryRut: '13579246-3', auxiliaryName: 'Caro' }] },
    ];
    const conc = [{ id: 'B_2026-11', period: '2026-11', bankAccountId: 'B', bankAccountCode: '1-1-01-02', bankFinalBalance: 75000, bookFinalBalance: 70000, difference: 0, status: 'Cuadrado', lines: [
      { date: '2026-11-20', description: 'TRANSF BETO', charge: 0, deposit: 70000, matchedStatus: 'Conciliado' },
      { date: '2026-11-28', description: 'COMISION', charge: 3000, deposit: 0, matchedStatus: 'Pendiente' },
    ] }];
    const ctxT: any = { periodo: '2026-11', hoy: '2026-12-03', vouchers: vT, accounts: accsT, rcv: [], liquidaciones: [], f29: [], parametrosRcv: { defaultCustomerAccountId: 'CL' }, parametrosF29: null, pareos: [], cierresAnalisis: [], conciliaciones: conc };
    const resT = Rev.ejecutarAgente('cuadrador', ctxT).controles.flatMap(c => c.hallazgos);
    const pT = (k: string) => resT.find(h => h.clave === k);
    ok('Tesorería: cartola con 1 cargo sin explicar ($3.000)', pT('banco.pendientes|2026-11|B')?.estado === 'OBSERVACION' && pT('banco.pendientes|2026-11|B')!.cifras.find(x => x.etiqueta === 'Cargos sin explicar')?.valor === 3000);
    ok('Tesorería: calce sugerido Beto 70.000 (mismo RUT y monto)', pT('calce.sugerido|2026-11|clientes')?.evidencia[0].ref.includes('N° 11') === true && pT('calce.sugerido|2026-11|clientes')!.evidencia[0].ref.includes('N° 12'));
    ok('Tesorería: partida de Ana con más de 90 días (resumida por RUT)', pT('saldos.auxiliares|2026-11|clientes|antiguas')?.cifras[2].valor === 50000 && pT('saldos.auxiliares|2026-11|clientes|antiguas')!.evidencia[0].ref.includes('Ana (12345678-5) · 1 partida(s)'));
    ok('Tesorería: Caro con saldo al revés', pT('saldos.auxiliares|2026-11|clientes|reves')?.evidencia[0].ref.includes('Caro') === true);
    ok('Tesorería: falta cuenta de proveedores = sin datos', pT('saldos.auxiliares|2026-11|proveedores')?.estado === 'SIN_DATOS');
    const rv = Rev.ejecutarRevisor(ctxT).controles.flatMap(c => c.hallazgos).find(h => h.clave === 'banco.mayor|2026-11|B');
    ok('Revisor: banco cuadrado pero el mayor cambió después de conciliar (70.000 → 75.000)', rv?.estado === 'OBSERVACION' && rv.cifras.some(x => x.valor === 75000));
    const conDescCalce = Rev.ejecutarAgente('cuadrador', { ...ctxT, descartados: new Map([['calce.sugerido#v2:0>v3:1', { habilidadId: 'calce.sugerido', clave: 'v2:0>v3:1', motivo: 'son documentos distintos', por: 'x', en: '2026-12-03' }]]) }).controles.flatMap(c => c.hallazgos);
    ok('Tesorería aprende: calce descartado no se vuelve a sugerir', !conDescCalce.some(h => h.clave === 'calce.sugerido|2026-11|clientes'));
    ok('Tesorería: calce dentro del mismo comprobante va aparte', T.calcesPosibles([{ voucherId: 'ap', lineIndex: 0, auxiliaryRut: '12345678-5', debit: 5, credit: 0 } as any, { voucherId: 'ap', lineIndex: 1, auxiliaryRut: '12345678-5', debit: 0, credit: 5 } as any])[0].mismoComprobante === true);
    ok('Tesorería: RUT genéricos (VARIOS, 99-K, 66.666.666-6)', T.esRutGenerico('99-K') && T.esRutGenerico('66.666.666-6') && T.esRutGenerico('12345678-5', 'VARIOS') && !T.esRutGenerico('12.627.835-7', 'PAGO/ABONO TEF'));
    const sinCartola = Rev.ejecutarRevisor({ ...ctxT, conciliaciones: [{ ...conc[0], lines: [], bankFinalBalance: 0, difference: -75000 }] }).controles.flatMap(c => c.hallazgos).find(h => h.clave === 'banco.mayor|2026-11|B');
    ok('Revisor: conciliación sin cartola lo dice (no "descuadrada")', sinCartola?.estado === 'OBSERVACION' && sinCartola.titulo.includes('sin cartola'));
    ok('Tesorería: dos parejas posibles no se sugieren (ambiguo)', T.calcesPosibles([
      { auxiliaryRut: '12345678-5', debit: 10, credit: 0 } as any, { auxiliaryRut: '12345678-5', debit: 10, credit: 0 } as any, { auxiliaryRut: '12345678-5', debit: 0, credit: 10 } as any]).length === 0);
  }
  {
    const accsR = [{ id: 'ARR', code: '4-1-05', name: 'Arriendos', isImputable: true }, { id: 'CR', code: '1-1-06', name: 'IVA CF', isImputable: true }, { id: 'PRV', code: '2-1-01', name: 'Proveedores', isImputable: true }];
    const rcvR = [
      { id: 'a1', period: '2026-09', tipoRegistro: 'Compra', tipoDoc: '33', folio: '10', rutEmisor: '76.111.111-1', razonSocialEmisor: 'Inmob', estadoContabilizado: true },
      { id: 'a2', period: '2026-10', tipoRegistro: 'Compra', tipoDoc: '33', folio: '11', rutEmisor: '76111111-1', razonSocialEmisor: 'Inmob', estadoContabilizado: true, voucherId: 'w2' },
      { id: 'a3', period: '2026-11', tipoRegistro: 'Compra', tipoDoc: '33', folio: '12', rutEmisor: '76111111-1', razonSocialEmisor: 'Inmob', estadoContabilizado: false },
      { id: 'b1', period: '2026-11', tipoRegistro: 'Compra', tipoDoc: '33', folio: '77', rutEmisor: '77222222-2', razonSocialEmisor: 'Nuevo', estadoContabilizado: false },
      { id: 'd1', period: '2026-10', tipoRegistro: 'Compra', tipoDoc: '33', folio: '500', rutEmisor: '78333333-3', razonSocialEmisor: 'Dup', estadoContabilizado: true },
      { id: 'd2', period: '2026-11', tipoRegistro: 'Compra', tipoDoc: '33', folio: '500', rutEmisor: '78.333.333-3', razonSocialEmisor: 'Dup', estadoContabilizado: true },
    ];
    const lin = (n: number) => [{ accountId: 'ARR', debit: n, credit: 0 }, { accountId: 'CR', debit: 190, credit: 0 }, { accountId: 'PRV', debit: 0, credit: n + 190 }];
    const vR = [
      { id: 'w1', voucherNumber: 1, period: '2026-09', date: '2026-09-30', status: 'Valido', createdFromRcvId: 'a1', lines: lin(1000) },
      { id: 'w2', voucherNumber: 2, period: '2026-10', date: '2026-10-31', status: 'Valido', lines: lin(1000) },
      { id: 'w3', voucherNumber: 3, period: '2026-12', date: '2026-12-01', status: 'Valido', createdFromRcvId: 'd2', lines: lin(500) },
    ];
    const ctxR: any = { periodo: '2026-11', hoy: '2026-12-03', vouchers: vR, accounts: accsR, rcv: rcvR, liquidaciones: [], f29: [], parametrosRcv: { ivaCreditoAccountId: 'CR', defaultSupplierAccountId: 'PRV' }, parametrosF29: null,
      empresaRut: '76999999-9', xmlIndice: { '76111111_33_12': '2026-11', '79444444_33_9': '2026-11' } };
    const hR = Rev.ejecutarAgentes(['recolector', 'registrador'], ctxR).controles.flatMap(c => c.hallazgos);
    const pR = (k: string) => hR.find(h => h.clave === k);
    ok('Registro: propone Arriendos para Inmob (2 de 2 veces)', pR('compras.cuenta_propuesta|2026-11|con_historial')?.evidencia[0].ref.includes('4-1-05 Arriendos (usada 2 de 2 veces)') === true);
    ok('Registro: proveedor nuevo queda "decide tú"', pR('compras.cuenta_propuesta|2026-11|sin_historial')?.evidencia[0].ref.includes('folio 77') === true);
    ok('Registro: misma factura contabilizada dos veces (RUT con y sin puntos)', pR('rcv.duplicados|2026-11|contabilizados')?.estado === 'DIFERENCIA');
    ok('Registro: comprobante en otro mes que el RCV', pR('rcv.periodo_comprobante|2026-11|mes')?.estado === 'DIFERENCIA' && pR('rcv.periodo_comprobante|2026-11|mes')!.evidencia[0].ref.includes('N° 3'));
    ok('Registro: XML sin RCV y RCV sin XML', pR('xml.cruce|2026-11|xml_sin_rcv')?.evidencia[0].ref.includes('folio 9') === true && pR('xml.cruce|2026-11|rcv_sin_xml')?.cifras[0].valor === 2);
    const soloCompras = Rev.ejecutarAgentes(['recolector', 'registrador'], { ...ctxR, rcv: [...rcvR, { id: 'v1', period: '2026-11', tipoRegistro: 'Venta', tipoDoc: '33', folio: '900', rutEmisor: '1-9', estadoContabilizado: true }] }).controles.flatMap(c => c.hallazgos).find(h => h.clave === 'xml.cruce|2026-11|rcv_sin_xml');
    ok('Registro: si solo se cargan XML de compras, no exige XML de ventas', soloCompras?.cifras[0].valor === 2 && !soloCompras.evidencia.some(e => e.ref.includes('folio 900')));
    const conDescProv = Rev.ejecutarAgentes(['recolector', 'registrador'], { ...ctxR, descartados: new Map([['compras.cuenta_propuesta#prov|761111111', { habilidadId: 'compras.cuenta_propuesta', clave: 'prov|761111111', motivo: 'cambió de contrato', por: 'x', en: '2026-12-03' }]]) }).controles.flatMap(c => c.hallazgos);
    ok('Registro aprende: proveedor descartado pasa a "decide tú"', !conDescProv.some(h => h.clave === 'compras.cuenta_propuesta|2026-11|con_historial') && conDescProv.find(h => h.clave === 'compras.cuenta_propuesta|2026-11|sin_historial')!.cifras[0].valor === 2);
    ok('Registro: sin XML cargados no aplica el cruce', !Rev.ejecutarAgentes(['recolector', 'registrador'], { ...ctxR, xmlIndice: null }).controles.flatMap(c => c.hallazgos).some(h => h.habilidadId === 'xml.cruce'));
  }
  {
    const P = await import('../src/utils/plazoPagoF29');
    const plazoNov = P.plazoPagoF29('2026-11').fecha;
    const ctxF: any = { periodo: '2026-11', hoy: '2026-12-03', vouchers: [], accounts: [], rcv: [{ period: '2026-11', tipoRegistro: 'Venta', tipoDoc: '33', folio: '1' }], liquidaciones: [], f29: [], parametrosRcv: null, parametrosF29: null };
    const est = (ctx: any) => Rev.ejecutarAgente('fiscal', ctx).controles.flatMap(c => c.hallazgos).find(h => h.clave === `f29.estado|${ctx.periodo}|estado`);
    ok('Tributario: F29 sin preparar antes del plazo = observación con el vencimiento', est(ctxF)?.estado === 'OBSERVACION' && est(ctxF)!.evidencia[0].ref.startsWith('Vencimiento:'));
    ok('Tributario: F29 sin registrar después del plazo = diferencia', est({ ...ctxF, hoy: plazoNov.slice(0, 8) + '28' })?.estado === 'DIFERENCIA');
    const decl = { ...ctxF, f29: [{ period: '2026-11', status: 'Declarado' }] };
    const hs = Rev.ejecutarAgente('fiscal', decl).controles.flatMap(c => c.hallazgos);
    ok('Tributario: F29 declarado sin comprobante se avisa', hs.find(h => h.clave === 'f29.estado|2026-11|contabilizado')?.estado === 'OBSERVACION');
    const dic: any = { ...ctxF, periodo: '2026-12', activosFijos: [{ id: 'x' }] };
    ok('Tributario: depreciación de diciembre sin contabilizar', Rev.ejecutarAgente('fiscal', dic).controles.flatMap(c => c.hallazgos).some(h => h.clave === 'cierre.depreciacion|2026-12|anio' && h.estado === 'OBSERVACION'));
    ok('Tributario: depreciación no aplica fuera de diciembre', !hs.some(h => h.habilidadId === 'cierre.depreciacion'));
    const conRet: any = { ...ctxF, rcv: [{ period: '2026-03', tipoRegistro: 'Honorario', montoRetencion: 1000, montoTotal: 10000 }], f29: [] };
    ok('Tributario: DJ anuales no se revisan en un mes normal', !Rev.ejecutarAgente('fiscal', conRet).controles.flatMap(c => c.hallazgos).some(h => h.habilidadId === 'ddjj.anual'));
  }
  ok('Agentes: sin nada revisado no hay verde', Rev.semaforo([]) === 'AMARILLO');
  {
    const vacio = Rev.ejecutarAgentes(['recolector', 'registrador'], { periodo: '2026-11', hoy: '2026-12-03', vouchers: [], accounts: [], rcv: [], liquidaciones: [], f29: [], parametrosRcv: null, parametrosF29: null }).controles.flatMap(c => c.hallazgos);
    ok('Registro: mes sin RCV lo dice (no "todo en verde")', vacio.length === 1 && vacio[0].estado === 'SIN_DATOS' && vacio[0].titulo === 'Sin RCV del mes');
  }
  ok('Revisor: control con error no detiene la revisión', Rev.ejecutarRevisor({ periodo: '2026-11', hoy: '2026-12-03', vouchers, accounts, rcv, liquidaciones: [], f29: [], parametrosRcv: null, parametrosF29: null }, [{ id: 'roto', version: 1, agente: 'revisor', nombre: 'Roto', descripcion: '', ejecutar: () => { throw new Error('x'); } }]).controles[0].hallazgos[0].estado === 'SIN_DATOS');
}

{ // Descontabilizar una factura pagada
  const dash = readFileSync('src/components/CompanyAccountingDashboard.tsx', 'utf8');
  const ana = readFileSync('src/utils/analisisCuenta.ts', 'utf8');
  ok('Descontabilizar: deshace los pareos de los comprobantes eliminados y no toca pagos ni conciliación', /pareosQuitados\+\+/.test(dash) && /Los pagos y su conciliación bancaria no se tocaron/.test(dash));
  ok('Análisis de cuentas: ignora pareos con comprobantes eliminados o anulados', /calcesVigentes\(d\.matches, d\.vouchers\)/.test(ana));
}
{ // Ficha del auxiliar: se guardan todos sus campos
  const dash = readFileSync('src/components/CompanyAccountingDashboard.tsx', 'utf8');
  ok('Ficha del auxiliar: se guardan la glosa predeterminada y las cuentas de personal y varios', /defaultGloss: \(auxData\.defaultGloss/.test(dash) && /defaultPersonalAccountId: auxData\.defaultPersonalAccountId/.test(dash) && /defaultOtherCreditorAccountId: auxData\.defaultOtherCreditorAccountId/.test(dash));
}
console.log(fallos?`\n${fallos} FALLAS`:'\nTodas las pruebas OK'); process.exit(fallos?1:0);
