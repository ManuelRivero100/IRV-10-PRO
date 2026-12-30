// ===== RESÚMENES DE HORAS (para enviar) =====
// Cada resumen guarda una FOTO de los días del periodo (fecha, sitio, horas por tipo y dieta): si luego se corrige un día, el resumen
// guardado no cambia. No guarda precios: el administrador ve los importes calculados al momento con el tabulador (los técnicos no los ven).
// Se guarda primero en el móvil (pm_resumenes, _pendienteSync) y se sube a la colección resumenesHoras cuando hay conexión.
var RES_KEY='pm_resumenes';
var _resSubiendo={};
var _res={tecnico:null, admin:false, paso:'lista', id:null, borrador:null, volver:null};
var RES_TIPOS=['Normal','Extra','Nocturna','Festiva'];
var RES_DIAS=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];

function _resGet(){
  try { return JSON.parse(localStorage.getItem(RES_KEY)||'{}'); }
  catch(e){ console.warn('Resumenes: copia local ilegible', e); return {}; }
}
function _resSet(o){ localStorage.setItem(RES_KEY, JSON.stringify(o)); }

function _resFechaDia(f){ return RES_DIAS[new Date(f+'T12:00:00').getDay()]+' '+(+f.slice(8,10))+' '+HORAS_MESES_C[+f.slice(5,7)-1]; }
function _resFechaCorta(f){ return (+f.slice(8,10))+' '+HORAS_MESES_C[+f.slice(5,7)-1]; }
function _resFechaLarga(f){ return _resFechaCorta(f)+' '+f.slice(0,4); }
function _resEuro(cent){
  var s=cent%100 ? (cent/100).toFixed(2) : String(cent/100);
  var p=s.split('.');
  p[0]=p[0].replace(/\B(?=(\d{3})+(?!\d))/g,'.');
  return p.join(',')+' €';
}

// Foto de los días del periodo. regs sale de _horasRegsDe (ya trae la dieta / regreso calculados como en toda la app).
function _resDias(regs, desde, hasta){
  return regs.filter(function(r){ return r.fecha>=desde && r.fecha<=hasta; })
    .sort(function(a,b){ return a.fecha<b.fecha?-1:1; })
    .map(function(r){
      var d={};
      RES_TIPOS.forEach(function(k){ d[k]=(r.desglose && r.desglose[k]) || 0; });
      return {fecha:r.fecha, lugar:r.lugar||'', adicionalesMin:r.adicionalesMin||0, desglose:d, dieta:r._dieta||''};
    });
}

function _resTotales(dias){
  var t={min:0, desglose:{Normal:0, Extra:0, Nocturna:0, Festiva:0}, dietas:0};
  dias.forEach(function(x){
    t.min+=x.adicionalesMin;
    if(x.dieta) t.dietas++;
    RES_TIPOS.forEach(function(k){ t.desglose[k]+=x.desglose[k]||0; });
  });
  return t;
}

// Los resúmenes guardados antes llevan el reparto antiguo: se les aplica la regla de pago actual al mostrarlos (lo guardado no se toca)
function _resDiasPago(dias){ return dias.map(function(x){ return Object.assign({}, x, {desglose:horasDesglosePago(x.fecha, x.desglose)}); }); }

// Importes por tipo con el mismo cálculo que el resto de la app (precio vigente cada día). Solo administrador.
function _resImportes(res){
  var imp={Normal:0, Extra:0, Nocturna:0, Festiva:0, Dieta:0, total:0, sinTab:0};
  _resDiasPago(res.dias).forEach(function(x){
    var i=_horasImporteDia({tecnico:res.tecnico, fecha:x.fecha, desglose:x.desglose, _dieta:x.dieta});
    if(!i.tab){ imp.sinTab++; return; }
    i.lineas.forEach(function(l){
      if(l.txt.indexOf('Dieta')===0) imp.Dieta+=l.cent;
      else RES_TIPOS.forEach(function(k){ if(l.txt.indexOf(' '+k+' × ')>=0) imp[k]+=l.cent; });
      imp.total+=l.cent;
    });
  });
  return imp;
}

// El texto para enviar: cada día con horas adicionales (fecha, sitio y horas, sin precios) y los totales al final.
function _resTexto(res, conImportes){
  var dias=_resDiasPago(res.dias);
  var bloques=dias.filter(function(x){ return x.adicionalesMin>0; }).map(function(x){
    var sitio=String(x.lugar||'').split('\n').map(function(s){ return s.replace(/\s+/g,' ').trim(); }).filter(Boolean);
    var horas=RES_TIPOS.filter(function(k){ return x.desglose[k]>0; }).map(function(k){ return horasFmt(x.desglose[k])+' '+k; }).join(' · ');
    return [_resFechaDia(x.fecha)].concat(sitio, [horas]).join('\n');
  });
  var t=_resTotales(dias), imp=conImportes ? _resImportes(res) : null, total=['TOTAL'];
  RES_TIPOS.forEach(function(k){
    if(t.desglose[k]>0) total.push(horasFmt(t.desglose[k])+' '+k+(imp ? ' · '+_resEuro(imp[k]) : ''));
  });
  var dietas=t.dietas+(t.dietas===1?' dieta':' dietas');
  if(t.dietas){
    if(!imp) total.push(dietas);
    else if(imp.Dieta>0) total.push(dietas+' · '+_resEuro(imp.Dieta));
  }
  bloques.push(total.join('\n'));
  if(imp) bloques.push('TOTAL GENERAL · '+_resEuro(imp.total));
  return bloques.join('\n\n');
}

// ----- Guardado y sincronización -----
function _resSubir(id){
  if(typeof _db==='undefined' || !_db || _resSubiendo[id]) return;
  var reg=_resGet()[id];
  if(!reg || !reg._pendienteSync) return;
  var datos=Object.assign({}, reg);
  delete datos._pendienteSync;
  _resSubiendo[id]=true;
  _db.collection('resumenesHoras').doc(id).set(datos).then(function(){
    _resSubiendo[id]=false;
    var t=_resGet();
    if(t[id]){ delete t[id]._pendienteSync; _resSet(t); }
    _resRefrescar();
  }).catch(function(e){
    _resSubiendo[id]=false;
    console.warn('Resumenes: no se pudo subir, queda pendiente', e);
  });
}
function resReintentar(){
  var t=_resGet();
  Object.keys(t).forEach(function(id){ if(t[id]._pendienteSync) _resSubir(id); });
}
function resTraer(nombre){
  if(typeof _db==='undefined' || !_db || !nombre) return;
  _db.collection('resumenesHoras').where('tecnico','==',nombre).get().then(function(snap){
    var t=_resGet(), cambiado=false;
    snap.forEach(function(doc){
      var l=t[doc.id];
      if(!l){ t[doc.id]=Object.assign({id:doc.id}, doc.data()); cambiado=true; }
    });
    if(cambiado){ _resSet(t); _resRefrescar(); }
  }).catch(function(e){ console.warn('Resumenes: no se pudieron traer', e); });
}
window.addEventListener('online', resReintentar);
document.addEventListener('visibilitychange', function(){ if(document.visibilityState==='visible') resReintentar(); });

function _resDeTecnico(nombre){
  var t=_resGet();
  return Object.keys(t).map(function(k){ return t[k]; })
    .filter(function(r){ return r.tecnico===nombre; })
    .sort(function(a,b){ return a.hasta!==b.hasta ? (a.hasta<b.hasta?1:-1) : (b.creado||0)-(a.creado||0); });
}

// ----- Pantallas -----
function _resAbrirPantalla(){
  horasMostrar('res');
  _res.paso='lista'; _res.id=null; _res.borrador=null;
  resPintar();
  resReintentar();
  resTraer(_res.tecnico);
}
function resAbrirMio(){
  if(!window._sesion || _horasEsAdmin()) return;
  _res={tecnico:window._sesion.nombre, admin:false, paso:'lista', id:null, borrador:null, volver:null};
  horasTraer();
  _resAbrirPantalla();
}
// Desde Equipo: el administrador ve y genera los resúmenes del técnico que tiene abierto.
function resAbrirEquipo(){
  var nombre=_horasEqNombres[_horasEq.tec];
  if(!_horasEsAdmin() || !nombre) return;
  _res={tecnico:nombre, admin:true, paso:'lista', id:null, borrador:null, volver:Object.assign({}, _horasEq)};
  _resAbrirPantalla();
}
// El administrador necesita los registros del equipo y el tabulador (por ejemplo al recuperar la pantalla al reabrir la app).
function _resCargarEquipo(){
  if(!_res.admin || (_horasEquipoDatos && _horasEquipoTar) || typeof _db==='undefined' || !_db) return;
  Promise.all([_db.collection('horasAdicionales').get(), _db.collection('tabuladores').get(), _db.collection('tabuladorTecnicos').get()]).then(function(r){
    var d={}, tabs={}, asig={};
    r[0].forEach(function(doc){ d[doc.id]=Object.assign({id:doc.id}, doc.data()); });
    r[1].forEach(function(doc){ tabs[doc.id]=doc.data(); });
    r[2].forEach(function(doc){ asig[doc.id]=doc.data(); });
    _horasEquipoTar={tabs:tabs, asig:asig};
    _horasEquipoDatos=d;
    _resRefrescar();
  }).catch(function(e){ console.warn('Resumenes: no se pudo consultar el equipo', e); });
}

function _resRefrescar(){
  var w=$('w-horas');
  if(!w || !w.classList.contains('active') || _horasVista!=='res') return;
  if(_res.paso!=='nuevo') resPintar();   // con el formulario abierto no se toca lo que está eligiendo
}

function resNuevo(){
  var ult=_resDeTecnico(_res.tecnico)[0], desde=hoy().slice(0,8)+'01';
  if(ult){
    var d=new Date(ult.hasta+'T12:00:00'); d.setDate(d.getDate()+1);
    desde=d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);
  }
  if(desde>hoy()) desde=hoy();
  _res.paso='nuevo'; _res.borrador={desde:desde, hasta:hoy()};
  resPintar(); window.scrollTo(0,0);
}
function resVerBorrador(){
  var desde=$('resDesde').value, hasta=$('resHasta').value;
  if(!desde || !hasta){ showMsg('resMsg','Falta: las dos fechas.','error'); return; }
  if(desde>hasta){ showMsg('resMsg','«Desde» no puede ser posterior a «Hasta».','error'); return; }
  if(_res.admin && !_horasEquipoDatos){ showMsg('resMsg','Todavía no se han podido consultar los registros. Necesitas conexión a internet.','error'); return; }
  var regs=_horasRegsDe(_res.admin ? _horasEquipoDatos : _horasGet(), _res.tecnico);
  var dias=_resDias(regs, desde, hasta);
  if(!dias.length){ showMsg('resMsg','No hay horas adicionales ni dietas en esas fechas.','error'); return; }
  _res.borrador={desde:desde, hasta:hasta, dias:dias};
  _res.paso='previa';
  resPintar(); window.scrollTo(0,0);
}
function resGuardar(){
  var b=_res.borrador;
  if(!b || !b.dias || !window._sesion) return;
  var ahora=Date.now(), id=horasId(_res.tecnico, b.hasta)+'_'+ahora, t=_resGet();
  t[id]={id:id, tecnico:_res.tecnico, desde:b.desde, hasta:b.hasta, dias:b.dias,
    creado:ahora, creadoPor:window._sesion.nombre, fechaModificacion:ahora, _pendienteSync:true};
  _resSet(t);
  _resSubir(id);
  _toast('Resumen guardado.');
  _res.paso='ver'; _res.id=id; _res.borrador=null;
  resPintar(); window.scrollTo(0,0);
}
function resVer(i){
  var r=_resDeTecnico(_res.tecnico)[i];
  if(!r) return;
  _res.paso='ver'; _res.id=r.id;
  resPintar(); window.scrollTo(0,0);
}
function _resTextoEnPantalla(){ var el=$('resTexto'); return el ? el.textContent : ''; }
function resCopiar(){
  var txt=_resTextoEnPantalla();
  var aMano=function(){
    var a=document.createElement('textarea'); a.value=txt; a.style.position='fixed'; a.style.opacity='0';
    document.body.appendChild(a); a.select();
    var ok=false; try { ok=document.execCommand('copy'); } catch(e) { _fallo('resCopiar')(e); }
    a.remove();
    _toast(ok ? 'Resumen copiado.' : 'No se pudo copiar: selecciona el texto y cópialo.');
  };
  if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function(){ _toast('Resumen copiado.'); }, aMano);
  else aMano();
}
function resCompartir(){
  if(!navigator.share){ resCopiar(); return; }
  navigator.share({text:_resTextoEnPantalla()}).catch(function(e){ if(!e || e.name!=='AbortError') resCopiar(); });
}

function resAtras(){
  if(_res.paso==='previa'){ _res.paso='nuevo'; resPintar(); return; }
  if(_res.paso!=='lista'){ _res.paso='lista'; _res.id=null; _res.borrador=null; resPintar(); window.scrollTo(0,0); return; }
  if(_res.admin){
    var v=_res.volver;
    horasMostrar('equipo');
    if(v){ _horasEq=v; horasRenderEquipo(); }
    return;
  }
  horasMostrar('menu');
}

function resPintar(){
  var tit=$('hResTitulo'), cont=$('hResCuerpo'), h='';
  if(!cont || !_res.tecnico) return;
  _resCargarEquipo();
  tit.textContent='\u{1F4C4} Resúmenes'+(_res.admin ? ' · '+_res.tecnico : '');
  var boton=function(clase, onclick, texto){ return '<button class="btn '+clase+'" style="flex:1;justify-content:center" onclick="'+onclick+'">'+texto+'</button>'; };
  var caja=function(r){
    var conImportes=_res.admin && !!_horasEquipoTar;
    var sinTab=conImportes ? _resImportes(r).sinTab : 0;
    return (sinTab ? '<div style="font-size:.8rem;font-weight:600;color:var(--amber);margin-bottom:6px;">'+sinTab+(sinTab===1?' día':' días')+' sin tabulador: no suman en los importes.</div>' : '')
      +'<div id="resTexto" style="white-space:pre-wrap;user-select:text;background:var(--surface2);border:1.5px solid var(--border);border-radius:var(--r-sm);padding:11px 13px;font-size:.85rem;margin-bottom:10px;">'+escHtml(_resTexto(r, conImportes))+'</div>';
  };
  if(_res.paso==='nuevo'){
    h='<div class="g2"><div class="field"><label>Desde</label><input id="resDesde" type="date" value="'+_res.borrador.desde+'" max="'+hoy()+'"></div>'
      +'<div class="field"><label>Hasta</label><input id="resHasta" type="date" value="'+_res.borrador.hasta+'" max="'+hoy()+'"></div></div>'
      +'<div class="msg" id="resMsg"></div>'
      +'<div class="brow">'+boton('btn-p','resVerBorrador()','Ver resumen')+'</div>';
  } else if(_res.paso==='previa'){
    var b=_res.borrador;
    h='<div style="font-size:.85rem;font-weight:700;margin-bottom:8px;">Del '+_resFechaLarga(b.desde)+' al '+_resFechaLarga(b.hasta)+' (sin guardar)</div>'
      +caja({tecnico:_res.tecnico, dias:b.dias})
      +'<div class="brow">'+boton('btn-p','resGuardar()','&#128190; Guardar resumen')+boton('btn-s','resAtras()','Cambiar fechas')+'</div>';
  } else if(_res.paso==='ver'){
    var r=_resGet()[_res.id];
    if(!r){ _res.paso='lista'; return resPintar(); }
    h='<div style="font-size:.85rem;font-weight:700;margin-bottom:8px;">Del '+_resFechaLarga(r.desde)+' al '+_resFechaLarga(r.hasta)+'</div>'
      +(r._pendienteSync ? '<div style="font-size:.78rem;color:var(--amber);font-weight:600;margin-bottom:6px;">Pendiente de subir (sin conexión)</div>' : '')
      +caja(r)
      +'<div class="brow">'+boton('btn-p','resCopiar()','Copiar')+boton('btn-s','resCompartir()','Compartir')+'</div>';
  } else {
    var lista=_resDeTecnico(_res.tecnico);
    h='<div class="brow" style="margin-bottom:10px;">'+boton('btn-p','resNuevo()','&#10133; Nuevo resumen')+'</div>';
    if(!lista.length) h+='<p style="font-size:.85rem;color:var(--text2);margin:0;">Todavía no hay resúmenes guardados.</p>';
    lista.forEach(function(r, i){
      var t=_resTotales(r.dias);
      h+='<div onclick="resVer('+i+')" style="cursor:pointer;background:var(--surface2);border:1.5px solid var(--border);border-radius:var(--r-sm);padding:11px 13px;margin-bottom:8px;">'
        +'<div style="display:flex;justify-content:space-between;gap:10px;"><b>Al '+_resFechaLarga(r.hasta)+'</b><b>'+horasFmt(t.min)+' &rsaquo;</b></div>'
        +'<div style="font-size:.8rem;color:var(--text2);margin-top:3px;">'+_resFechaCorta(r.desde)+' – '+_resFechaCorta(r.hasta)
        +(t.dietas ? ' · '+t.dietas+(t.dietas===1?' dieta':' dietas') : '')+'</div>'
        +(r._pendienteSync ? '<div style="font-size:.74rem;color:var(--amber);font-weight:600;margin-top:2px;">Pendiente de subir (sin conexión)</div>' : '')+'</div>';
    });
  }
  cont.innerHTML=h;
}
