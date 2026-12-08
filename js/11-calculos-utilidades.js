// ===== FRANJAS =====

// ===== DISPONIBILIDAD DE TÉCNICOS Y AYUDANTE HABITUAL =====
// Un técnico no puede estar en dos partes a la vez. El selector solo ofrece a los técnicos libres a esas horas (fecha, llegada y salida
// del formulario); al generar se vuelve a comprobar en vivo (solo con internet; sin internet no se bloquea y se revisa al sincronizar);
// y si un solape llega a guardarse (sin internet, o dos técnicos a la vez) el administrador recibe un aviso para verificarlo.
// El "ayudante habitual" de cada principal sale de sus partes de los últimos 30 días; elegir a otro pide confirmación.
var _dispDia={fecha:null, partes:[], enLinea:false, ts:0};
var _ayuConf={};
var DISP_DIAS_HABITUAL=30, DISP_MIN_PARTES=3, DISP_PCT_HABITUAL=0.30;
function _hmDisp(s){ var m=String(s==null?'':s).match(/^(\d{1,2}):(\d{2})/); return m ? (+m[1])*60+(+m[2]) : null; }
function _ivDisp(p){ var a=_hmDisp(p.arr), b=p.lea?_hmDisp(p.lea):((typeof p.fin==='number')?p.fin:null); if(a===null||b===null) return null; if(b<=a) b+=1440; return [a,b]; }
// Id del documento del parte en Firestore. Los partes de siempre: cliente_fecha_centro_pedido. Los partes NUEVOS de una orden abierta a todos llevan además
// «docKey» (el técnico principal) para que dos técnicos que trabajan el mismo día en la misma obra no se pisen el parte. Un parte que ya existe conserva su clave.
function _docIdParte(p){ return ((p.clienteId||'mercadona')+'_'+p.fecha+'_'+p.centro+'_'+p.pedido+(p.docKey?'_'+p.docKey:'')).replace(/[\/\s]/g,'-'); }
// ¿Son el mismo parte? Misma fecha, centro y pedido, y misma clave propia (los partes de siempre no tienen).
function _mismoParte(a,b){ return !!(a && b) && a.fecha===b.fecha && a.pedido===b.pedido && a.centro===b.centro && (a.docKey||'')===(b.docKey||''); }
// Clave propia de un parte nuevo: el técnico principal, sin acentos ni símbolos.
function _docKeyDeTecnico(nombre){ return String(nombre||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,''); }
function _docIdDisp(p){ return _docIdParte(p); }
function _igualDisp(a,b){ return String(a||'').trim().toLowerCase()===String(b||'').trim().toLowerCase(); }
// Selectores con el estilo de la app: todo <select> nativo del movil se oculta y se sustituye por un boton + lista propia (su .value, onchange y opciones siguen funcionando igual).
var _selAppActual=null;
function _selAppRefrescar(sel){
  var b=sel._selBtn; if(!b) return;
  var o=sel.options[sel.selectedIndex], t=o?o.text:'';
  if(b._t!==t){ b._t=t; b.firstChild.textContent=t||' '; }
  b.style.display=(sel.style.display==='none')?'none':'';
  b.disabled=sel.disabled;
}
function _selAppMejorar(sel){
  if(sel._selBtn||sel.id==='statsCliente'||sel.getAttribute('data-nativo')==='1') return;
  var b=document.createElement('button'); b.type='button';
  b.className=(sel.className?sel.className+' ':'')+'sel-app-btn';
  b.style.cssText=sel.style.cssText;
  b.innerHTML='<span class="sel-app-txt"></span><span class="sel-app-flecha">&#9662;</span>';
  b.onclick=function(){ _selAppAbrir(sel); };
  sel.parentNode.insertBefore(b,sel.nextSibling);
  sel._selBtn=b; sel.classList.add('sel-app-oculto');
  sel.addEventListener('change',function(){ _selAppRefrescar(sel); });
  _selAppRefrescar(sel);
}
function _selAppTodos(){
  var l=document.querySelectorAll('select');
  for(var i=0;i<l.length;i++){ if(l[i]._selBtn) _selAppRefrescar(l[i]); else _selAppMejorar(l[i]); } _fhTodos();
}
function _selAppAbrir(sel){
  if(sel.disabled) return;
  _selAppActual=sel;
  var d=document.getElementById('dlgSelApp');
  if(!d){
    d=document.createElement('div'); d.className='dialogo'; d.id='dlgSelApp';
    d.onclick=function(e){ if(e.target===d) _selAppCerrar(); };
    d.innerHTML='<div class="dialogo-box"><div class="dialogo-titulo" id="dlgSelAppTit"></div><div class="opc-lista" id="dlgSelAppLista"></div><button type="button" class="btn btn-s btn-full" style="margin-top:12px;" onclick="_selAppCerrar()">Cancelar</button></div>';
  }
  document.body.appendChild(d);
  var f=sel.closest?sel.closest('.field'):null, lb=f?f.querySelector('label'):null, o0=sel.options[0];
  document.getElementById('dlgSelAppTit').textContent=lb?lb.textContent:((o0&&o0.value==='')?o0.text:'Elegir');
  document.getElementById('dlgSelAppLista').innerHTML=Array.prototype.map.call(sel.options,function(o,i){
    var on=(i===sel.selectedIndex);
    return '<div class="opc-item'+(on?' sel':'')+'" onclick="_selAppElegir('+i+')"><span>'+escHtml(o.text)+'</span>'+(on?'<span>&#10003;</span>':'')+'</div>';
  }).join('');
  d.classList.add('show');
}
function _selAppElegir(i){
  var sel=_selAppActual; _selAppCerrar(); if(!sel) return;
  if(sel.selectedIndex!==i){ sel.selectedIndex=i; sel.dispatchEvent(new Event('change',{bubbles:true})); }
  _selAppTodos();
}
function _selAppCerrar(){ var d=document.getElementById('dlgSelApp'); if(d) d.classList.remove('show'); _selAppActual=null; }
(function(){
  try{ new MutationObserver(function(){ _selAppTodos(); }).observe(document.documentElement,{childList:true,subtree:true}); }catch(e){}
  setInterval(_selAppTodos,500);
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',_selAppTodos); else _selAppTodos();
})();
// Fechas, horas y archivos con el estilo de la app: cada <input type=date|time|file> nativo del movil se oculta y se sustituye por un boton + calendario / selector de hora propios (su .value, oninput/onchange, min y max siguen funcionando igual).
var _FH_MES=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
var _fhS={inp:null,vista:null,hh:0,mm:0};
function _fhP2(n){ return (n<10?'0':'')+n; }
function _fhISO(d){ return d.getFullYear()+'-'+_fhP2(d.getMonth()+1)+'-'+_fhP2(d.getDate()); }
function _fhParse(v){ var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(v||''); return m?new Date(+m[1],+m[2]-1,+m[3]):null; }
function _fhRefrescar(inp){
  var b=inp._fhBtn; if(!b) return;
  var tp=inp.type, v=inp.value, t='', ph='Elegir fecha';
  if(tp==='date'){ var d=_fhParse(v); t=d?(_fhP2(d.getDate())+'/'+_fhP2(d.getMonth()+1)+'/'+d.getFullYear()):''; }
  else if(tp==='time'){ t=v?String(v).slice(0,5):''; ph='Elegir hora'; }
  else { t=(inp.files&&inp.files[0])?inp.files[0].name:''; ph='Elegir archivo...'; }
  var k=t||ph;
  if(b._t!==k){ b._t=k; var s=b.firstChild; s.textContent=k; s.className='fh-txt'+(t?'':' fh-vacio'); }
  b.style.display=(inp.style.display==='none')?'none':'';
  b.disabled=!!(inp.disabled||inp.readOnly);
}
function _fhMejorar(inp){
  if(inp._fhBtn||inp.getAttribute('data-nativo')==='1') return;
  var tp=inp.type, ico=(tp==='date')?'&#128197;':((tp==='time')?'&#128336;':'&#128206;');
  var b=document.createElement('button'); b.type='button';
  b.className=(inp.className?inp.className+' ':'')+'fh-app-btn';
  b.style.cssText=inp.style.cssText;
  b.innerHTML='<span class="fh-txt"></span><span class="fh-ico">'+ico+'</span>';
  b.onclick=function(){ if(tp==='date') _fhAbrirFecha(inp); else if(tp==='time') _fhAbrirHora(inp); else inp.click(); };
  inp.parentNode.insertBefore(b,inp.nextSibling);
  inp._fhBtn=b; inp.classList.add('sel-app-oculto');
  inp.addEventListener('change',function(){ _fhRefrescar(inp); });
  _fhRefrescar(inp);
}
function _fhTodos(){
  var l=document.querySelectorAll('input[type=date],input[type=time],input[type=file]');
  for(var i=0;i<l.length;i++){ if(l[i]._fhBtn) _fhRefrescar(l[i]); else _fhMejorar(l[i]); }
}
function _fhPoner(inp,v){
  if(inp.value!==v){
    inp.value=v;
    inp.dispatchEvent(new Event('input',{bubbles:true}));
    inp.dispatchEvent(new Event('change',{bubbles:true}));
  }
  _fhTodos();
}
function _fhTitulo(inp,porDefecto){
  var f=inp.closest?inp.closest('.field'):null, lb=f?f.querySelector('label'):null;
  var t=lb?String(lb.textContent).replace(/\*/g,'').replace(/\s+/g,' ').trim():'';
  return t||porDefecto;
}
function _fhObligatorio(inp){ var f=inp.closest?inp.closest('.field'):null; return !!(f&&f.querySelector('.req')); }
function _fhDialogo(id,html){
  var d=document.getElementById(id);
  if(!d){
    d=document.createElement('div'); d.className='dialogo'; d.id=id;
    d.onclick=function(e){ if(e.target===d) _fhCerrar(); };
    d.innerHTML='<div class="dialogo-box">'+html+'</div>';
  }
  document.body.appendChild(d);
  return d;
}
function _fhCerrar(){
  ['dlgFhFecha','dlgFhHora'].forEach(function(i){ var d=document.getElementById(i); if(d) d.classList.remove('show'); });
  _fhS.inp=null;
}
// ----- Calendario -----
function _fhAbrirFecha(inp){
  if(inp.disabled||inp.readOnly) return;
  _fhS.inp=inp;
  var d=_fhDialogo('dlgFhFecha',
    '<div class="dialogo-titulo" id="fhFTit"></div>'
    +'<div class="fh-cab"><button type="button" onclick="_fhMes(-12)">&#171;</button><button type="button" onclick="_fhMes(-1)">&#8249;</button><div class="fh-mes" id="fhMes"></div><button type="button" onclick="_fhMes(1)">&#8250;</button><button type="button" onclick="_fhMes(12)">&#187;</button></div>'
    +'<div class="fh-sem"><div>L</div><div>M</div><div>X</div><div>J</div><div>V</div><div>S</div><div>D</div></div>'
    +'<div class="fh-dias" id="fhDias"></div>'
    +'<div class="fh-fila"><button type="button" class="btn btn-s" id="fhHoy" onclick="_fhHoy()">Hoy</button><button type="button" class="btn btn-s" id="fhQuitarF" onclick="_fhQuitar()">Quitar fecha</button></div>'
    +'<div class="fh-fila"><button type="button" class="btn btn-s" onclick="_fhCerrar()">Cancelar</button></div>');
  document.getElementById('fhFTit').textContent=_fhTitulo(inp,'Fecha');
  var cur=_fhParse(inp.value)||_fhParse(_fhISO(new Date()));
  _fhS.vista=new Date(cur.getFullYear(),cur.getMonth(),1);
  document.getElementById('fhQuitarF').style.display=(_fhObligatorio(inp)||!inp.value)?'none':'';
  _fhPintarCal();
  d.classList.add('show');
}
function _fhFuera(iso){ var inp=_fhS.inp; return !!(inp&&((inp.min&&iso<inp.min)||(inp.max&&iso>inp.max))); }
function _fhPintarCal(){
  var v=_fhS.vista, inp=_fhS.inp; if(!v||!inp) return;
  document.getElementById('fhMes').textContent=_FH_MES[v.getMonth()]+' '+v.getFullYear();
  var primero=(new Date(v.getFullYear(),v.getMonth(),1).getDay()+6)%7, n=new Date(v.getFullYear(),v.getMonth()+1,0).getDate();
  var hoy=_fhISO(new Date()), h='', i, d, iso, dow, cl;
  for(i=0;i<primero;i++) h+='<div class="fh-d vacio"></div>';
  for(d=1;d<=n;d++){
    iso=v.getFullYear()+'-'+_fhP2(v.getMonth()+1)+'-'+_fhP2(d);
    dow=new Date(v.getFullYear(),v.getMonth(),d).getDay();
    cl='fh-d'+(iso===inp.value?' sel':'')+(iso===hoy?' hoy':'')+((dow===0||dow===6)?' finde':'');
    if(_fhFuera(iso)) h+='<div class="'+cl+' off">'+d+'</div>';
    else h+='<div class="'+cl+'" onclick="_fhDia('+d+')">'+d+'</div>';
  }
  document.getElementById('fhDias').innerHTML=h;
  document.getElementById('fhHoy').disabled=_fhFuera(hoy);
}
function _fhMes(n){ var v=_fhS.vista; if(!v) return; _fhS.vista=new Date(v.getFullYear(),v.getMonth()+n,1); _fhPintarCal(); }
function _fhDia(d){
  var inp=_fhS.inp, v=_fhS.vista; if(!inp||!v) return;
  var iso=v.getFullYear()+'-'+_fhP2(v.getMonth()+1)+'-'+_fhP2(d);
  _fhCerrar(); _fhPoner(inp,iso);
}
function _fhHoy(){ var inp=_fhS.inp; if(!inp) return; var iso=_fhISO(new Date()); if(_fhFuera(iso)) return; _fhCerrar(); _fhPoner(inp,iso); }
function _fhQuitar(){ var inp=_fhS.inp; if(!inp) return; _fhCerrar(); _fhPoner(inp,''); }
// ----- Hora -----
function _fhAbrirHora(inp){
  if(inp.disabled||inp.readOnly) return;
  _fhS.inp=inp;
  var hs='<div class="fh-t">Hora</div>', ms='<div class="fh-t">Minutos</div>', i;
  for(i=0;i<24;i++) hs+='<div class="fh-i" data-n="'+i+'" onclick="_fhElegirHora('+i+')">'+_fhP2(i)+'</div>';
  for(i=0;i<60;i+=15) ms+='<div class="fh-i" data-n="'+i+'" onclick="_fhElegirMin('+i+')">'+_fhP2(i)+'</div>';
  var d=_fhDialogo('dlgFhHora',
    '<div class="dialogo-titulo" id="fhHTit"></div>'
    +'<div class="fh-grande" id="fhHG"></div>'
    +'<div class="fh-cols"><div class="fh-col" id="fhCH"></div><div class="fh-col" id="fhCM"></div></div>'
    +'<div class="fh-fila"><button type="button" class="btn btn-s" onclick="_fhCerrar()">Cancelar</button><button type="button" class="btn btn-s" id="fhQuitarH" onclick="_fhQuitar()">Quitar hora</button><button type="button" class="btn btn-p" onclick="_fhAceptarHora()">Aceptar</button></div>');
  document.getElementById('fhCH').innerHTML=hs; document.getElementById('fhCM').innerHTML=ms;
  document.getElementById('fhHTit').textContent=_fhTitulo(inp,'Hora');
  var m=/^(\d{1,2}):(\d{2})/.exec(inp.value||''), ahora=new Date();
  _fhS.hh=m?+m[1]:ahora.getHours(); _fhS.mm=m?+m[2]:Math.floor(ahora.getMinutes()/15)*15;
  document.getElementById('fhQuitarH').style.display=(_fhObligatorio(inp)||!inp.value)?'none':'';
  d.classList.add('show');
  _fhPintarHora(true);
}
function _fhPintarHora(centrar){
  document.getElementById('fhHG').textContent=_fhP2(_fhS.hh)+':'+_fhP2(_fhS.mm);
  [['fhCH',_fhS.hh],['fhCM',_fhS.mm]].forEach(function(c){
    var col=document.getElementById(c[0]), its=col.querySelectorAll('.fh-i'), k, on;
    for(k=0;k<its.length;k++){ on=(+its[k].getAttribute('data-n')===c[1]); its[k].classList.toggle('sel',on); if(on&&centrar) col.scrollTop=its[k].offsetTop-col.clientHeight/2+its[k].offsetHeight/2; }
  });
}
function _fhElegirHora(n){ _fhS.hh=n; _fhPintarHora(false); }
function _fhElegirMin(n){ _fhS.mm=n; _fhPintarHora(false); }
function _fhAceptarHora(){ var inp=_fhS.inp; if(!inp) return; var v=_fhP2(_fhS.hh)+':'+_fhP2(_fhS.mm); _fhCerrar(); _fhPoner(inp,v); }

function _avisoDisp(msg){ if(typeof _toast==='function') _toast(msg,'var(--red)'); else alert(msg); }
// Identidad del parte que se está llenando (para no compararlo consigo mismo al editarlo o reemplazarlo)
function _idParteEnFormDisp(){
  var ie=(typeof _editIdx!=='undefined' && _editIdx!==null && _editIdx!==undefined)?_editIdx:window._editIdxBackup;
  if(ie!==null && ie!==undefined){ var o=getH()[ie]; if(o) return _docIdDisp(o); }
  var ped=($('pedido').value||'').trim()||((typeof _pedidoNoMerc!=='undefined' && _pedidoNoMerc)||'');
  return _docIdDisp({clienteId:curCliente?curCliente.id:'mercadona', fecha:$('fecha').value, centro:($('centro').value||'').trim(), pedido:ped});
}
function _partesDiaDisp(fecha){ return (_dispDia.fecha===fecha) ? _dispDia.partes : getH().filter(function(r){ return r.fecha===fecha; }); }
// ¿Ya está este técnico en otro parte del día con horas que se pisan con las del formulario? Devuelve el parte en conflicto o null.
function _conflictoDisp(nombre){
  var fecha=$('fecha').value, a=_hmDisp($('arr').value), b=_hmDisp($('lea').value);
  if(!fecha || a===null || b===null || !nombre) return null;
  if(b<=a) b+=1440;
  var yo=_idParteEnFormDisp(), hallado=null;
  _partesDiaDisp(fecha).forEach(function(p){
    if(hallado) return;
    if((p._docId||_docIdDisp(p))===yo) return;
    if(!(p.tecnicos||[]).some(function(t){ return _igualDisp(t,nombre); })) return;
    var iv=_ivDisp(p); if(!iv) return;
    if(a<iv[1] && iv[0]<b) hallado={pedido:p.pedido, centro:p.centro, desde:p.arr, hasta:p.lea, con:(p.tecnicos||[]).filter(function(t){ return !_igualDisp(t,nombre); })};
  });
  return hallado;
}
function _textoSolapeDisp(nombre,c){
  var con=c.con.length ? c.con.join(' y ') : '';
  return nombre+' ya está en el parte de la orden '+(c.pedido||'')+' de '+c.desde+' a '+c.hasta+(con?' con '+con:'')+'. Si crees que hay un error, confírmalo'+(con?' con '+con:'')+' antes de guardar tu parte.';
}
// Partes del día: en vivo desde Firestore (máx. 4 s) y, si no hay internet o tarda, la copia local
function _cargarPartesDiaDisp(fecha, cb){
  var local=getH().filter(function(r){ return r.fecha===fecha; });
  if(typeof _db==='undefined' || !_db || !window._sesion || navigator.onLine===false){ cb(local,false); return; }
  var hecho=false, t=setTimeout(function(){ if(hecho) return; hecho=true; cb(local,false); }, 4000);
  _db.collection('partes').where('fecha','==',fecha).get().then(function(snap){
    if(hecho) return; hecho=true; clearTimeout(t);
    var l=[]; snap.forEach(function(d){ l.push(Object.assign({_docId:d.id}, d.data())); });
    cb(l,true);
  }).catch(function(){ if(hecho) return; hecho=true; clearTimeout(t); cb(local,false); });
}
var _dispTimer=null;
// Actualiza las opciones de los desplegables y el aviso SIN repintar el formulario (repintarlo cerraría el desplegable que está abierto)
function _actualizarListasDisp(){
  for(var i=0;i<4;i++){ var d=$('tecDrop'+i); if(d) d.innerHTML=_itemsDropDisp(i); }
  _pintarAvisoDisp();
}
// Partes del día en vivo: solo si es otra fecha o los datos tienen más de 60 s
function _refrescarDispDisp(){
  clearTimeout(_dispTimer);
  _dispTimer=setTimeout(function(){
    var f=$('fecha') ? $('fecha').value : ''; if(!f) return;
    if(_dispDia.fecha===f && Date.now()-(_dispDia.ts||0)<60000) return;
    _cargarPartesDiaDisp(f,function(l,en){
      _dispDia={fecha:f, partes:l, enLinea:en, ts:Date.now()};
      _actualizarListasDisp();
    });
  },300);
}
document.addEventListener('change',function(e){ var id=e.target&&e.target.id; if(id==='fecha'||id==='arr'||id==='lea'){ _actualizarListasDisp(); _refrescarDispDisp(); } });
document.addEventListener('input',function(e){ var id=e.target&&e.target.id; if(id==='arr'||id==='lea'){ _actualizarListasDisp(); _refrescarDispDisp(); } });
// Ayudantes habituales de un principal: los que, en sus partes de los últimos 30 días, suponen al menos el 30 % de los días con ayudante.
// Con menos de 3 partes en esa ventana no hay base y no se pide confirmación.
function _habitualesDisp(principal){
  var d=new Date(); d.setDate(d.getDate()-DISP_DIAS_HABITUAL);
  var desde=d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);
  var partes=getH().filter(function(x){ return x.fecha>=desde && x.tecnicos && x.tecnicos[0] && _igualDisp(x.tecnicos[0],principal); });
  var diasAyu={}, porAyu={};
  partes.forEach(function(x){ var ay=x.tecnicos.slice(1); if(!ay.length) return; diasAyu[x.fecha]=1; ay.forEach(function(n){ (porAyu[n]=porAyu[n]||{})[x.fecha]=1; }); });
  var total=Object.keys(diasAyu).length, hab=[];
  Object.keys(porAyu).forEach(function(n){ if(total && Object.keys(porAyu[n]).length/total>=DISP_PCT_HABITUAL) hab.push(n); });
  return {base:partes.length>=DISP_MIN_PARTES, habituales:hab};
}
function _claveAyuDisp(principal,ayudante){ return ($('fecha').value||'')+'|'+String(principal).toLowerCase()+'|'+String(ayudante).toLowerCase(); }
// Texto de la confirmación si el ayudante no es el habitual del principal (o null si no hace falta preguntar)
function _preguntaAyudanteDisp(principal, ayudante){
  if(!principal || !ayudante || _igualDisp(principal,ayudante)) return null;
  if(_ayuConf[_claveAyuDisp(principal,ayudante)]) return null;
  var h=_habitualesDisp(principal); if(!h.base) return null;
  if(h.habituales.some(function(n){ return _igualDisp(n,ayudante); })) return null;
  var yo=window._sesion && window._sesion.nombre, esYo=!!(yo && _igualDisp(yo,principal));
  return 'Normalmente '+(esYo?'no trabajas':principal+' no trabaja')+' con '+ayudante+'. ¿Confirmas que hoy trabajaron juntos?';
}
// Técnicos que se ofrecen en el hueco i: activos, del tipo de trabajo, sin repetir en este parte y libres a esas horas
function _itemsDropDisp(i){
  var usados=wNames.filter(function(n,ni){ return ni!==i && n && n.trim(); });
  var propio=(wNames[i]||'').trim();
  var tecs=getTecnicos().filter(function(t){
    if(t.activo===false) return false;
    if(t.jobs && t.jobs.length && t.jobs.indexOf(curJob)<0) return false;
    if(usados.indexOf(t.nombre)>=0) return false;
    if(_igualDisp(t.nombre,propio)) return true;
    return !_conflictoDisp(t.nombre);
  });
  return tecs.map(function(t){
    return '<div onmousedown="tecSeleccionar('+i+',\''+t.nombre.replace(/\'/g,'\\\'')+'\')" style="padding:10px 14px;font-size:.88rem;cursor:pointer;border-bottom:1px solid var(--border2);">'+t.nombre+'</div>';
  }).join('');
}
// Explicación (solo si el técnico que falta es un ayudante habitual de quien llena el parte): que no parezca un fallo de la app
function _pintarAvisoDisp(){
  var el=$('tecDispAviso'); if(!el) return;
  var principal=(wNames[0]||'').trim(), msgs=[];
  if(principal){
    var h=_habitualesDisp(principal);
    if(h.base) h.habituales.forEach(function(n){
      if(wNames.some(function(x){ return _igualDisp(x,n); })) return;
      var t=getTecnicos().find(function(t){ return _igualDisp(t.nombre,n); }); if(!t || t.activo===false) return;
      var c=_conflictoDisp(n); if(c) msgs.push(_textoSolapeDisp(n,c));
    });
  }
  el.innerHTML=msgs.map(function(m){ return '<div style="font-size:.8rem;color:var(--amber);margin-top:8px;">'+escHtml(m)+'</div>'; }).join('');
}
function tecMostrarDrop(i){
  var d=$('tecDrop'+i); if(!d) return;
  d.innerHTML=_itemsDropDisp(i);
  d.style.display='block';
  _refrescarDispDisp();
}
function tecOcultarDrop(i){
  setTimeout(function(){ var d=$('tecDrop'+i); if(d) d.style.display='none'; },150);
}
function tecSeleccionar(i,nombre){
  var aplicar=function(){
    wNames[i]=nombre;
    var inp=$('wInp'+i); if(inp) inp.value=nombre;
    renderWorkers();
    if(i===0) checkAutoEnlace(); // el técnico principal determina el enlace, reevaluar
  };
  var principal=(wNames[0]||'').trim();
  var q=(i>0 && principal) ? _preguntaAyudanteDisp(principal,nombre) : null;
  if(!q){ aplicar(); return; }
  _confirmarApp(q, function(){ _ayuConf[_claveAyuDisp(principal,nombre)]=true; aplicar(); }, function(){ renderWorkers(); });
}
// Al generar: 1) verificación final en vivo del solape (con internet), 2) confirmación de los ayudantes no habituales que falten por confirmar
function _verificarSolapeDisp(seguir){
  var fecha=$('fecha').value;
  var nombres=wNames.filter(function(n){ return n && n.trim(); }).map(function(n){ return n.trim(); });
  var ie=(typeof _editIdx!=='undefined' && _editIdx!==null && _editIdx!==undefined)?_editIdx:window._editIdxBackup;
  if(ie!==null && ie!==undefined){
    var o=getH()[ie];
    // Editando sin cambiar fecha, horas ni técnicos: nada que comprobar (no se bloquea el cierre de partes antiguos)
    if(o && o.fecha===fecha && o.arr===$('arr').value && o.lea===$('lea').value && JSON.stringify(o.tecnicos||[])===JSON.stringify(nombres)){ seguir(); return; }
  }
  _cargarPartesDiaDisp(fecha,function(partes,enLinea){
    _dispDia={fecha:fecha, partes:partes, enLinea:enLinea, ts:Date.now()};
    if(!enLinea){ seguir(); return; } // sin internet no se puede verificar: no se bloquea (se revisa al sincronizar y se avisa al administrador)
    for(var k=0;k<nombres.length;k++){
      var c=_conflictoDisp(nombres[k]);
      if(c){ showMsg('msgForm',_textoSolapeDisp(nombres[k],c),'error'); return; }
    }
    seguir();
  });
}
function _confirmarAyudantesDisp(seguir){
  var principal=(wNames[0]||'').trim();
  var pend=wNames.slice(1).map(function(n){ return (n||'').trim(); }).filter(function(n){ return n && _preguntaAyudanteDisp(principal,n); });
  var paso=function(k){
    if(k>=pend.length){ seguir(); return; }
    var n=pend[k], q=_preguntaAyudanteDisp(principal,n);
    if(!q){ paso(k+1); return; }
    _confirmarApp(q, function(){ _ayuConf[_claveAyuDisp(principal,n)]=true; paso(k+1); }, function(){ showMsg('msgForm','Revisa el ayudante: '+n+'.','warn'); });
  };
  paso(0);
}
function _verificarAntesDeGenerarDisp(){ _verificarSolapeDisp(function(){ _confirmarAyudantesDisp(_generarPaso2); }); }
// Tras guardar (o reenviar tras volver la conexión): si el parte se pisa con otro del mismo técnico, aviso al administrador
var _RAZONES_SOLAPE_DISP=/^(Parte nuevo|Parte editado|Parte reemplazado|Reintento tras fallo|Terminado de guardar)/;
function _revisarSolapeTrasGuardarDisp(parte, razon){
  if(typeof _db==='undefined' || !_db || !window._sesion || !parte || !parte.fecha || !parte.arr) return;
  if(razon && !_RAZONES_SOLAPE_DISP.test(razon)) return;
  var a=_ivDisp(parte); if(!a) return;
  var yo=_docIdDisp(parte);
  _db.collection('partes').where('fecha','==',parte.fecha).get().then(function(snap){
    snap.forEach(function(d){
      if(d.id===yo) return;
      var o=d.data(), b=_ivDisp(o);
      if(!b || !(a[0]<b[1] && b[0]<a[1])) return;
      var comunes=(parte.tecnicos||[]).filter(function(t){ return (o.tecnicos||[]).some(function(x){ return _igualDisp(x,t); }); });
      if(!comunes.length) return;
      var nid='solape_'+[yo,d.id].sort().join('__');
      _db.collection('notificacionesTecnico').doc(nid).set({
        tipo:'solape', fecha:Date.now(), dia:parte.fecha, tecnicos:comunes, generadoPor:(window._sesion&&window._sesion.nombre)||'',
        partes:[
          {id:yo, pedido:parte.pedido||'', centro:parte.centro||'', desde:parte.arr||'', hasta:parte.lea||'', tecnicos:parte.tecnicos||[]},
          {id:d.id, pedido:o.pedido||'', centro:o.centro||'', desde:o.arr||'', hasta:o.lea||'', tecnicos:o.tecnicos||[]}
        ]
      }).catch(_fallo('_revisarSolapeTrasGuardarDisp'));
      if(window._sesion.rol==='tecnico') _avisoDisp('Tu parte coincide en horas con otro ('+comunes.join(', ')+'). El administrador lo revisará.');
    });
  }).catch(_fallo('_revisarSolapeTrasGuardarDisp'));
}
// Pantalla de verificación del administrador (aviso "Solape de horas")
function _dlgSolapeDisp(){
  var d=$('dlgSolapeDisp');
  if(!d){
    d=document.createElement('div'); d.className='dialogo'; d.id='dlgSolapeDisp';
    d.innerHTML='<div class="dialogo-box"><div class="dialogo-titulo">&#9201;&#65039; Solape de horas</div><div class="dialogo-sub" id="dlgSolapeCuerpo" style="margin-bottom:14px;white-space:pre-line;"></div><div id="dlgSolapeBtns"></div><div class="brow"><button class="btn btn-s" style="flex:1;justify-content:center" onclick="document.getElementById(\'dlgSolapeDisp\').classList.remove(\'show\')">Cerrar</button></div></div>';
    document.body.appendChild(d);
  }
  return d;
}
function verSolapeDisp(id){
  if(typeof _db==='undefined' || !_db) return;
  _db.collection('notificacionesTecnico').doc(id).get().then(function(doc){
    if(!doc.exists){ _avisoDisp('Este aviso ya no existe.'); if(typeof renderAsgAdmin==='function') renderAsgAdmin(); return; }
    var n=doc.data(), d=_dlgSolapeDisp(), fF=(n.dia||'').split('-').reverse().join('/');
    var lineas=(n.partes||[]).map(function(p){ return '• Orden '+(p.pedido||'')+' · Centro '+(p.centro||'')+' · '+p.desde+' – '+p.hasta+'\n   '+(p.tecnicos||[]).join(' · '); }).join('\n');
    document.getElementById('dlgSolapeCuerpo').textContent=(n.tecnicos||[]).join(' y ')+' aparece en dos partes el '+fF+' con horas que se pisan:\n'+lineas;
    var h=(n.partes||[]).map(function(p){ return '<div class="brow" style="margin-bottom:8px;"><button class="btn btn-p" style="flex:1;justify-content:center" onclick="abrirParteSolapeDisp(\''+escHtml(p.id)+'\')">Abrir parte (orden '+escHtml(p.pedido||'')+')</button></div>'; }).join('');
    h+='<div class="brow" style="margin-bottom:8px;"><button class="btn btn-s" style="flex:1;justify-content:center" onclick="revisadoSolapeDisp(\''+doc.id+'\')">&#10003; Marcar como revisado</button></div>';
    document.getElementById('dlgSolapeBtns').innerHTML=h;
    d.classList.add('show');
  }).catch(function(){ _avisoDisp('No se pudo abrir el aviso. Comprueba tu conexión.'); });
}
function abrirParteSolapeDisp(docId){
  var idx=getH().findIndex(function(x){ return _docIdDisp(x)===docId; });
  if(idx<0){ _avisoDisp('Ese parte todavía no está en este dispositivo.'); return; }
  document.getElementById('dlgSolapeDisp').classList.remove('show');
  verParte(idx);
}
function revisadoSolapeDisp(id){
  _db.collection('notificacionesTecnico').doc(id).delete().then(function(){
    document.getElementById('dlgSolapeDisp').classList.remove('show');
    if(typeof renderAsgAdmin==='function') renderAsgAdmin();
  }).catch(function(){ _avisoDisp('No se pudo marcar. Comprueba tu conexión.'); });
}
function renderWorkers(){
  var w=Math.max(1,Math.min(4,+$('w').value||0));
  var _esAdminEditando = window._sesion && window._sesion.rol === 'admin' && window._editIdx !== null;
  var _campoW = $('w'); if(_campoW) _campoW.disabled = !!_esAdminEditando;
  if(!w){ $('workersRol').style.display='none'; wRoles=[]; wNames=[]; return; }
  $('workersRol').style.display='block';
  var nr=curJob==='Climatización';
  while(wRoles.length<w) wRoles.push('Oficial');
  wRoles=wRoles.slice(0,w); wRoles[0]='Oficial';
  while(wNames.length<w) wNames.push('');
  wNames=wNames.slice(0,w);
  var html='';
  // Técnicos disponibles filtrados por job activo — los desactivados no deben salir como
  // sugerencia para trabajo nuevo, pero siguen apareciendo en el histórico de sus partes
  // ya guardados, ya que ese histórico lee el nombre directamente del parte, no de aquí
  var _allTecs=getTecnicos().filter(function(t){
    return t.activo!==false && (!t.jobs||!t.jobs.length||t.jobs.indexOf(curJob)>=0);
  });
  for(var i=0;i<w;i++){
    var _dropId='tecDrop'+i;
    var _dropItems=_itemsDropDisp(i); // solo técnicos libres a esas horas (ver DISPONIBILIDAD DE TÉCNICOS)
    var _dropHtml='<div id="'+_dropId+'" style="display:none;position:absolute;left:0;right:0;top:100%;z-index:99;background:var(--surface);border:1.5px solid var(--green);border-radius:var(--r-sm);max-height:160px;overflow-y:auto;box-shadow:0 4px 12px rgba(0,0,0,.4);">'+_dropItems+'</div>';
    var _inp = _esAdminEditando
      ? '<span style="flex:1;min-width:120px;padding:5px 9px;font-size:.85rem;color:var(--text);display:inline-block;">'+(wNames[i]||'—')+'</span>'
      : '<input type="text" id="wInp'+i+'" readonly placeholder="Elegir técnico" style="flex:1;min-width:120px;padding:5px 9px;font-size:.85rem;width:100%;cursor:pointer;" value="'+(wNames[i]||'')+'" onfocus="tecMostrarDrop('+i+')" onclick="tecMostrarDrop('+i+')" onblur="tecOcultarDrop('+i+')">'; // solo se elige de la lista: no se escribe a mano
    if(nr&&i===0){
      html+='<div class="worker-row" style="flex-wrap:wrap;gap:6px"><span class="worker-label">Trabajador 1<span class="wbadge wbadge-auto">Oficial</span></span><div style="position:relative;flex:1;min-width:120px;">'+_inp+_dropHtml+'</div></div>';
    } else if(nr){
      var rol=wRoles[i]||'Oficial';
      html+='<div class="worker-row" style="flex-wrap:wrap;gap:6px"><span class="worker-label">Trabajador '+(i+1)+'<span class="wbadge wbadge-sel" id="wb'+i+'">'+rol+'</span></span><div style="position:relative;flex:1;min-width:120px;">'+_inp+_dropHtml+'</div><div class="worker-tgl"><button onclick="setWR('+i+',\'Oficial\',this)" class="'+(rol==='Oficial'?'active':'')+'">Oficial</button><button onclick="setWR('+i+',\'Pe\u00f3n\',this)" class="'+(rol==='Peón'?'active':'')+'">Pe&oacute;n</button></div></div>';
    } else {
      html+='<div class="worker-row" style="flex-wrap:wrap;gap:6px"><span class="worker-label">Trabajador '+(i+1)+'</span><div style="position:relative;flex:1;min-width:120px;">'+_inp+_dropHtml+'</div></div>';
    }
  }
  $('workersList').innerHTML=html+'<div id="tecDispAviso"></div>';
  _pintarAvisoDisp();
  if(_dispDia.fecha!==$('fecha').value) _refrescarDispDisp(); // partes del día en vivo (una sola vez por fecha)
}

function refreshCounts(){
  var ej=getOrdenes('en-ejecucion').length;
  var fi=getOrdenes('terminado').length;
  $('cntEj').textContent=ej+' '+(ej===1?'orden activa':'órdenes activas');
  $('cntFin').textContent=fi+' '+(fi===1?'orden cerrada':'órdenes cerradas');
}

var _secActual='';

function adaptarFormularioACliente(){
  var esMerc=curCliente&&curCliente.tipo==='mercadona';
  if(esMerc){
    $('labelPedido').innerHTML='N&ordm; orden <span class="req">*</span>';
    $('pedido').placeholder='Ej: 119137';
    $('pedido').style.display='block';
    $('pedidoGenDisplay').style.display='none';
    $('labelCentro').textContent='Nº centro';
    $('labelCentro').style.cssText='';
    $('centro').placeholder='Ej: 2721';
    $('centro').inputMode='numeric';
    $('fieldCentro').style.display='block';
    $('centro').style.display='block';
    $('centro').style.display='block';
    $('labelTienda').innerHTML='Tienda <span class="req">*</span>';
    $('tienda').placeholder='Mercadona SAN JAVIER 2721';
  } else {
    $('labelPedido').innerHTML='N&ordm; orden (generado)';
    $('pedido').style.display='none';
    $('pedidoGenDisplay').style.display='block';
    $('pedidoGenDisplay').textContent='Se generará al guardar';
    $('centro').value=curCliente?curCliente.nombre:'';
    $('fieldCentro').style.display='block';
    $('labelCentro').textContent=curCliente?curCliente.nombre.toUpperCase():'';
    $('labelCentro').style.cssText='font-size:.95rem;font-weight:700;color:var(--text);text-transform:uppercase;letter-spacing:.04em;';
    $('centro').style.display='none';
    $('labelTienda').innerHTML='Referencia <span class="req">*</span>';
    $('tienda').placeholder='Ej: Baños planta 1, Instalación split...';
  }
}

function calcMin(ini,fin,td){
  var r={Normal:0,Extra:0,Nocturna:0,Festiva:0};
  franjas(td).forEach(function(f){ var m=ov(ini,fin,f.i,f.f); if(m>0) r[f.t]=(r[f.t]||0)+m; });
  return r;
}

// ===== CODIGOS =====
var COD={
  'Conductos':{ 'H. Normal':{c:'MF9404',r:false},'H. Extra':{c:'MF9405',r:false},'H. Nocturna':{c:'MF9406',r:false},'H. Festiva':{c:'MF9407',r:false},'D. Normal':{c:'MK9OVB',r:false},'D. Extra':{c:'MB8723',r:false},'D. Nocturno':{c:'MB8725',r:false},'D. Festivo':{c:'MB8724',r:false},'Km':{c:'MF9412',r:false},'Dieta':{c:'MF9896',r:false} },
  'Climatizacion':{ 'H. Normal':{c:{Oficial:'MF9344',Peón:'MF9348'},r:true},'H. Extra':{c:{Oficial:'MF9345',Peón:'MF9349'},r:true},'H. Nocturna':{c:{Oficial:'MF9346',Peón:'MF9350'},r:true},'H. Festiva':{c:{Oficial:'MF9347',Peón:'MF9351'},r:true},'D. Normal':{c:'M71077',r:false},'D. Extra':{c:'MB8726',r:false},'D. Nocturno':{c:'MB8728',r:false},'D. Festivo':{c:'MB8727',r:false},'Km':{c:'MF9352',r:false},'Dieta':{c:'MF9895',r:false} },
  'Obras':{ 'H. Normal':{c:'MA4836',r:false},'H. Extra':{c:'M71088',r:false},'H. Nocturna':{c:'MA4837',r:false},'H. Festiva':{c:'MA4838',r:false},'D. Normal':{c:'M71077',r:false},'D. Extra':{c:'MB8726',r:false},'D. Nocturno':{c:'MB8728',r:false},'D. Festivo':{c:'MB8727',r:false},'Km':{c:'MA4841',r:false},'Dieta':{c:'MA4839',r:false} },
  // Obras de CONDUCTOS (Mercadona > Obras > boton "Conductos"): sus propios codigos de hora, kilometraje y media dieta; los desplazamientos son los mismos que Conductos.
  'ObrasConductos':{ 'H. Normal':{c:'MD1477',r:false},'H. Extra':{c:'MD1478',r:false},'H. Nocturna':{c:'MA4956',r:false},'H. Festiva':{c:'MA4957',r:false},'D. Normal':{c:'MK9OVB',r:false},'D. Extra':{c:'MB8723',r:false},'D. Nocturno':{c:'MB8725',r:false},'D. Festivo':{c:'MB8724',r:false},'Km':{c:'MA4960',r:false},'Dieta':{c:'MA4958',r:false} }
};

var FN=['01-01','01-06','05-01','08-15','10-12','11-01','12-06','12-08','12-25'];
var FF=['2026-04-03','2026-04-02'];
function esFN(f){ if(!f) return false; if(FF.indexOf(f)!==-1) return true; var p=f.split('-'); return FN.indexOf(p[1]+'-'+p[2])!==-1; }

function showMsg(id,txt,type){
  type=type||'error';
  var m=$(id);
  if(!m) return;
  m.innerHTML='<span>'+(type==='error'?'✕':type==='success'?'✓':'!')+'</span><span>'+txt+'</span>';
  m.className='msg show '+type;
  setTimeout(function(){ m.className='msg'; },5000);
}
// Aviso con el estilo de la app (sustituye a las ventanas alert() del navegador). Verde por defecto; para errores y avisos, _AVISO_ROJO.
// Dura más cuanto más largo es el mensaje, y un aviso nuevo sustituye al anterior.
var _AVISO_ROJO='var(--red)';
function _toast(msg, color){
  var viejo=document.querySelector('.irv-toast'); if(viejo) viejo.remove();
  var t=document.createElement('div');
  t.className='irv-toast';
  t.style.cssText='position:fixed;bottom:20px;left:50%;transform:translateX(-50%);max-width:88%;background:'+(color||'var(--green)')+';color:#fff;padding:10px 18px;border-radius:20px;font-size:.85rem;font-weight:600;z-index:10000;text-align:center;box-shadow:0 4px 12px rgba(0,0,0,.3);';
  t.textContent=msg;
  document.body.appendChild(t);
  setTimeout(function(){ t.remove(); }, Math.max(3500, Math.min(9000, String(msg).length*65)));
}

// ===== UTILS =====

function fmtH(v){
  var r=Math.round(v*100)/100;
  var w=Math.floor(r); var d=Math.round((r-w)*100)/100;
  var f={0.25:'1/4',0.5:'1/2',0.75:'3/4'}[d]||'';
  if(f) return w?w+'h '+f:f+'h';
  return w+'h';
}

function checkAutoEnlace(){
  if(curLink==='Si') return; // nunca sobrescribir un enlace manual ya elegido por el técnico
  if(curLink==='Auto') return; // ya está en modo Auto — no repetir el autorrelleno de kmA/trA,
                                 // que sobrescribiría un valor que el técnico ya corrigió a mano
  var fecha=$('fecha').value;
  if(!fecha){ resetAE(); return; }
  // Servicios y Reparaciones: trabajos puntuales, nunca se auto-enlazan
  if(curCliente&&curCliente.id==='c_1779744364343'){ resetAE(); return; }
  // El enlace es siempre por técnico: dos técnicos distintos no pueden compartir
  // un enlace aunque coincidan en cliente, fecha y horario — cada uno hace su propio trayecto
  var tecPrincipal=(wNames[0]||'').trim().toLowerCase();
  if(!tecPrincipal){ resetAE(); return; }
  // Busca en TODOS los partes del día (cualquier cliente) del mismo técnico principal
  var curCid=curCliente?curCliente.id:'mercadona';
  var same=getH().filter(function(x){ return x.fecha===fecha && (x.clienteId||'mercadona')===curCid && x.tecnicos && x.tecnicos[0] && x.tecnicos[0].toLowerCase()===tecPrincipal; });
  if(!same.length){ resetAE(); return; }
  var last=same[same.length-1];
  if(!last.linkType||last.linkType==='No'){ resetAE(); return; }

  // 1) El parte anterior ya anunció con enlace manual hacia una tienda destino concreta: si el
  // Nº de centro de este parte coincide, enlazar al instante — sin mirar la hora de llegada. Un
  // enlace declarado por número de tienda es más fiable que una ventana de tiempo fija, sobre
  // todo en trayectos largos donde el margen de 15 min no es realista (caso real Espinardo ->
  // La Loma, 09/09/2026: 75 min de trayecto declarado, 30 min de diferencia real con la hora
  // estimada, fuera del margen de 15 min que había antes).
  var centroActual=($('centro').value||'').trim();
  if(last.linkType==='Si' && last.enlaceDestinoCentro && centroActual && last.enlaceDestinoCentro===centroActual){
    _activarEnlaceAuto(last); return;
  }

  // 2) Si no hay tienda destino anunciada o no coincide, respaldo de siempre: margen de 15 min
  // sobre la hora de llegada estimada del parte anterior.
  var arrVal=$('arr').value;
  if(!arrVal){ resetAE(); return; }
  if(!last.horaEnlace){ resetAE(); return; }
  if(Math.abs(tm(arrVal)-last.horaEnlace)<=15){ _activarEnlaceAuto(last); } else { resetAE(); }
}
function _activarEnlaceAuto(last){
    $('lnkToggleDiv').style.display='none'; $('modeNo').style.display='none'; $('modeSi').style.display='none'; $('modeAuto').style.display='block';
    $('link').value='Auto'; curLink='Auto';
    var origen=last.tienda||last.centro||'parte anterior';
    $('abn').classList.add('show'); $('abnTxt').textContent='Enlace autom\u00e1tico desde '+origen+'. Indica solo km y despl. de salida.';
    // El regreso desde esta tienda es el mismo trayecto que la ida ya conocida de ESTE
    // parte (no del anterior) - trasladarlo antes de ocultar km/tr, en vez de dejar
    // kmA/trA vacios pidiendo un dato que el formulario ya tenia
    if(!$('kmA').value) $('kmA').value=$('km').value||'';
    if(!$('trA').value) $('trA').value=$('tr').value||'';
    _bloquearCamposAutorrellenados();
    aeData={kmDif:last.kmDif||0,trDif:last.trDif||0};
    _aplicarTrayecto();
    // Con enlace, el km/despl. de salida del segundo parte es el trayecto REAL de regreso
    // — nunca debe sugerirse con un dato del parte anterior (eso sería aplicar la lógica
    // de "sin enlace" a un caso con enlace). El técnico introduce el valor real.
}

function franjas(td){
  if(td==='festivo') return [{t:'Festiva',i:0,f:1440}];
  if(td==='sabado') return [{t:'Nocturna',i:0,f:360},{t:'Extra',i:360,f:1320},{t:'Nocturna',i:1320,f:1440}];
  return [{t:'Nocturna',i:0,f:360},{t:'Extra',i:360,f:480},{t:'Normal',i:480,f:1140},{t:'Extra',i:1140,f:1320},{t:'Nocturna',i:1320,f:1440}];
}

function getOrdenes(filtro){
  var h=getHVisible();
  // filtrar por cliente activo
  if(curCliente) h=h.filter(function(r){ return (r.clienteId||'mercadona')===curCliente.id; });
  var q=($('busca')?($('busca').value||''):'').toLowerCase();
  var qf=$('buscaF')?($('buscaF').value||''):'';
  var grupos={};
  h.forEach(function(r,idx){
    var okQ=!q||(r.centro||'').toLowerCase().includes(q)||(r.tienda||'').toLowerCase().includes(q)||(r.pedido||'').includes(q)||(r.numParte||'').toLowerCase().includes(q);
    var okF=!qf||(r.fecha===qf);
    if(!okQ||!okF) return;
    var k=getGrupKey(r);
    if(!grupos[k]) grupos[k]={pedido:r.pedido,centro:r.centro,tienda:r.tienda,job:r.job,actObras:r.actObras||null,partes:[],fechaMin:r.fecha,fechaMax:r.fecha};
    grupos[k].partes.push({r:r,idx:idx});
    if(r.fecha<grupos[k].fechaMin) grupos[k].fechaMin=r.fecha;
    if(r.fecha>grupos[k].fechaMax){
      grupos[k].fechaMax=r.fecha;
      grupos[k].tienda=r.tienda; // usar tienda del parte más reciente
    }
  });
  var res=[];
  Object.keys(grupos).forEach(function(k){
    var g=grupos[k];
    g.partes.sort(function(a,b){return a.r.fecha.localeCompare(b.r.fecha);});
    // Usar estado de incidencia de Firestore si está disponible, si no usar el último parte
    var _estadoInc = _getEstadoIncidencia(g.pedido, g.centro);
    g.estado = _estadoInc || g.partes[g.partes.length-1].r.estado || 'terminado';
    if(!filtro||g.estado===filtro) res.push(g);
  });
  return res.sort(function(a,b){ return b.fechaMax.localeCompare(a.fechaMax); });
}

function getTD(fecha){
  if(!fecha) return 'normal';
  if(esFestivo) return 'festivo';
  var dow=new Date(fecha+'T12:00:00').getDay();
  if(dow===0) return 'festivo';
  if(dow===6) return 'sabado';
  return 'normal';
}

function mostrarDlgInicioOrden(){
  var clienteId=curCliente?curCliente.id:'mercadona';
  var h=getH();
  var esTecnico=window._sesion && window._sesion.rol==='tecnico';
  var miNombre=esTecnico?window._sesion.nombre.toLowerCase():null;
  var activas=[];
  var seen={};
  for(var i=h.length-1;i>=0;i--){
    var r=h[i];
    if((r.clienteId||'mercadona')!==clienteId) continue;
    var estadoReal=_getEstadoIncidencia(r.pedido, r.centro) || r.estado || 'terminado';
    if(estadoReal!=='en-ejecucion') continue;
    if(esTecnico && !_ordenAbiertaATodos(r.pedido, r.clienteId||'mercadona')){
      var reg=_registroGlobal(r.pedido, r.clienteId||'mercadona');
      var esMio = reg ? (reg.tecnicoPrincipal && reg.tecnicoPrincipal.toLowerCase()===miNombre)
                       : (r.tecnicos && r.tecnicos[0] && r.tecnicos[0].toLowerCase()===miNombre);
      if(!esMio) continue;
    }
    var k=r.pedido+'||'+r.centro;
    if(seen[k]) continue;
    seen[k]=true;
    activas.push({r:r,idx:i});
  }
  // Técnico: incluir también órdenes reasignadas a él en el registro global que aún no tiene en su historial local
  if(esTecnico){
    try {
      var regGlobal=JSON.parse(localStorage.getItem('pm_registro_global')||'{}');
      Object.keys(regGlobal).forEach(function(key){
        var g=regGlobal[key];
        var pedido=g.pedido; if(!pedido) return;
        if(!_ordenAbiertaATodos(pedido, g.clienteId) && (!g.tecnicoPrincipal || g.tecnicoPrincipal.toLowerCase()!==miNombre)) return;
        if(g.estado!=='en-ejecucion') return;
        if((g.clienteId||'mercadona')!==clienteId) return;
        var k=pedido+'||'+g.centro;
        if(seen[k]) return;
        seen[k]=true;
        activas.push({r:{pedido:pedido,centro:g.centro,clienteId:g.clienteId,tienda:g.tienda||'',fecha:''},idx:null});
      });
    } catch(e) { _fallo('mostrarDlgInicioOrden')(e); }
  }
  var esMerc=curCliente&&curCliente.tipo==='mercadona';
  $('dlgInicioSub').textContent=activas.length
    ?'Tienes '+activas.length+' orden'+(activas.length>1?'es':'')+(esMerc?' activa':'s activas')+'. ¿Continúas con alguna?'
    :'No hay órdenes activas. ¿Orden nueva?';
  var lista=$('dlgOrdenesActivas');
  if(!activas.length){
    lista.style.display='none';
  } else {
    lista.style.display='block';
    lista.innerHTML=activas.map(function(x){
      var r=x.r;
      var fF=r.fecha?r.fecha.split('-').reverse().join('/'):'--';
      var subTitle=r.actObras?r.actObras:esMerc?'Orden '+r.pedido:'IRV '+r.pedido;
      var click=(x.idx===null)
        ?"seleccionarOrdenInicioFormPedido('"+r.pedido.replace(/'/g,"\\'")+"','"+(r.centro||'').replace(/'/g,"\\'")+"')"
        :'seleccionarOrdenInicioForm('+x.idx+')';
      return '<div class="act-list-item" onclick="'+click+'">'
        +'<div style="flex:1">'
        +'<div class="act-info">'+(r.tienda||r.centro||'')+'</div>'
        +'<div class="act-sub">'+subTitle+' &middot; '+fF+'</div>'
        +'</div>'
        +'<span style="color:var(--text3);">&#8250;</span>'
        +'</div>';
    }).join('');
  }
  $('dlgInicioOrden').classList.add('show');
}

function setJob(v,btn){
  curJob=v; $('job').value=v;
  document.querySelectorAll('#jobTgl button').forEach(function(b){ b.classList.remove('active'); });
  if(btn) btn.classList.add('active');
  renderWorkers();
  // Sistema ms* de materiales por secciones
  _MS.modo='parte';
  $('cardMatFormWrap').style.display='block';
  $('cardMatForm').style.display='none';
  var bm=$('btnMateriales'); if(bm) bm.textContent='\u{1F4E6} Materiales';
  var esObras=v==='Obras';
  var tgl=$('obrasMatTipoTgl');
  if(esObras){
    tgl.style.display='flex';
    if(!_MS.catJob){ _MS.catJob='Climatización'; }
    document.querySelectorAll('#obrasMatTipoTgl button').forEach(function(b){
      b.classList.toggle('active', b.textContent===_MS.catJob);
    });
  } else {
    tgl.style.display='none';
    _MS.catJob=null;
  }
  _cdActualizar();
  msRender('parteMatCard');
  // Mostrar/ocultar campo pedido vs actuación obras
  var esMercadona=curCliente&&curCliente.tipo==='mercadona';
  $('fieldPedido').style.display=(esMercadona&&esObras)?'none':'block';
  $('fieldActObras').style.display=(esMercadona&&esObras)?'block':'none';
  // El código IRV de Obras es de uso interno — el técnico nunca lo escribe. Se genera solo
  // en cuanto se elige Obras (a menos que ya venga asignado de una actuación existente,
  // p.ej. desde "¿Cómo seguimos?", "Ejecutar asignación" o al editar un parte guardado).
  if(esMercadona&&esObras){
    if(!_actObrasSeleccionada) _actObrasSeleccionada=nextIRV();
    var ad=$('actObrasDisplay');
    if(ad){ ad.textContent=_actObrasSeleccionada; ad.style.display='block'; }
    var ah=$('actObrasHint'); if(ah) ah.style.display='none';
  }
}
function setObrasMatTipo(tipo,btn){
  _MS.catJob=tipo;
  document.querySelectorAll('#obrasMatTipoTgl button').forEach(function(b){ b.classList.remove('active'); });
  if(btn) btn.classList.add('active');
  _cdActualizar();
  msRender('parteMatCard');
}

function setWR(i,rol,btn){
  wRoles[i]=rol;
  btn.closest('.worker-row').querySelectorAll('.worker-tgl button').forEach(function(b){ b.classList.remove('active'); });
  btn.classList.add('active');
  var wb=$('wb'+i); if(wb) wb.textContent=rol;
}

// ===== ACTUACION OBRAS =====
// (_actObrasSeleccionada y _pedidoNoMerc ya declaradas arriba)

function verOrden(enc){
  var dec=decodeURIComponent(enc); var pp=dec.split('||'); var pedido=pp[0]; var centro=pp[1];
  var h=getH();
  var esTecnico=window._sesion && window._sesion.rol==='tecnico';
  var miNombre=esTecnico?window._sesion.nombre.toLowerCase():null;
  // Lista completa de la orden (todos los técnicos) — necesaria para calcular bloques de
  // certificación correctamente aunque el técnico que mira solo vea su propio subconjunto.
  var partesTodas=h.map(function(r,i){ return {r:r,idx:i}; }).filter(function(x){
    return x.r.pedido===pedido && x.r.centro===centro;
  }).sort(function(a,b){ return (a.r.fecha||'').localeCompare(b.r.fecha||''); });
  // En una orden abierta a todos el técnico ve los partes donde figura en cualquier posición; en una orden normal, los suyos como principal.
  var _ordenAbierta=esTecnico && _ordenAbiertaATodos(pedido, (partesTodas[0] && partesTodas[0].r.clienteId)||'mercadona');
  var partes=esTecnico
    ?partesTodas.filter(function(x){ return _ordenAbierta ? _tecnicoEnParte(x.r,miNombre) : (x.r.tecnicos && x.r.tecnicos[0] && x.r.tecnicos[0].toLowerCase()===miNombre); })
    :partesTodas;
  if(!partes.length) return;
  // De dónde se abre la orden, para que "Atrás" vuelva allí (ver volverSec): una lista del historial, la búsqueda o un aviso.
  // Desde la lista de incidencias de un centro lo fija selIncidencia, y al repintar la orden (certificar, cerrar…) se conserva.
  if($('secView').style.display==='block') _ordenDesde='lista';
  else if($('histOpts').style.display!=='none') _ordenDesde='';
  $('secView').style.display='none'; $('ordenView').style.display='block'; $('parteView').style.display='none';
  var g=partes[0].r;
  var lastEstado=_getEstadoIncidencia(pedido,centro) || (partes[partes.length-1].r.estado||'terminado');
  var badge=lastEstado==='en-ejecucion'?'<span class="badge badge-a">En ejecuci&oacute;n</span>':'<span class="badge badge-g">Finalizado</span>';
  var f1=partes[0].r.fecha.split('-').reverse().join('/');
  var fN=partes[partes.length-1].r.fecha.split('-').reverse().join('/');
  var fr=f1===fN?f1:f1+' → '+fN;

  var codAcum={};
  // Agrupar por código+etiqueta, no solo por código — así Oficial y Peón (mismo código en
  // clientes sin código propio como no-Mercadona, pero con etiqueta ".Of"/".Pn" distinta)
  // no se mezclan en un único total.
  function sumarCodigo(cod,lab,v,u){ var k=cod+'|'+lab; if(!codAcum[k]) codAcum[k]={rc:cod,rl:lab,v:0,u:u}; codAcum[k].v+=v; }
  partes.forEach(function(p){
    (p.r.codigos||parsearCodigos(p.r.detalle||'', p.r.roles||[])).forEach(function(c){ sumarCodigo(c.cod,c.lab,c.v,c.u); });
  });

  function fmtVal(v,u){ if(u==='km') return Math.round(v)+' km'; if(u==='dieta'||u==='ud') return ''+Math.round(v); if(u==='sin') return ''; return fmtH(v); }

  var matAcum={};
  partes.forEach(function(p){
    (p.r.materiales||[]).forEach(function(m){ if(m.cantidad&&+m.cantidad>0) matAcum[m.nombre]=(matAcum[m.nombre]||0)+(+m.cantidad); });
  });

  // Bloques certificados presentes, en orden cronológico de certificación (ascendente).
  // Color alternado verde/blanco contando HACIA ATRÁS desde el último bloque certificado
  // (que siempre es verde) — la cola sin certificar nunca entra en esta alternancia.
  // Calculado sobre partesTodas (la orden completa), no sobre `partes` (que puede estar
  // filtrada a un solo técnico) — si no, un técnico que solo ve parte de una orden con
  // varios técnicos vería colores/etiquetas mal calculados contra el vecino equivocado.
  var _bloques=[];
  partesTodas.forEach(function(p){ var b=p.r.bloqueCertificado; if(b && _bloques.indexOf(b)===-1) _bloques.push(b); });
  var _colorPorBloque={};
  _bloques.forEach(function(b,_bi){
    var _desdeElFinal=_bloques.length-1-_bi;
    _colorPorBloque[b]=(_desdeElFinal%2===0)?'#4ade80':'';
  });
  var _esUltimoDelBloquePorIdx={};
  var _idxUltimoParteOrden=partesTodas.length?partesTodas[partesTodas.length-1].idx:null;
  partesTodas.forEach(function(p,pi){
    var b=p.r.bloqueCertificado;
    if(b){
      var esUltimo=(pi===partesTodas.length-1)||partesTodas[pi+1].r.bloqueCertificado!==b;
      _esUltimoDelBloquePorIdx[p.idx]=esUltimo;
    }
  });

  // Lista de datos del resumen: la pantalla y el PDF salen de aquí, así que siempre dicen lo mismo
  var modeloPartes=[];
  var partesHTML=partes.map(function(p,pi){
    var fF=p.r.fecha.split('-').reverse().join('/');
    var _arrM=p.r.arr?tm(p.r.arr):0, _leaM=p.r.lea?tm(p.r.lea):p.r.fin;
    var dur=fmtH((_leaM<_arrM?1440-_arrM+_leaM:_leaM-_arrM)/60);
    var _bloque=p.r.bloqueCertificado;
    var _color=_bloque?_colorPorBloque[_bloque]:'';
    var _esUltimoParteOrden=(p.idx===_idxUltimoParteOrden);
    var _esUltimoDelBloque=!!_esUltimoDelBloquePorIdx[p.idx];
    var _etiqueta='', _fechaCertHTML='', _etiquetaTxt='', _certTxt='';
    if(_esUltimoParteOrden && lastEstado==='terminado' && _bloques.length){
      _etiqueta=' <span style="font-size:.68rem;font-weight:700;color:var(--text3);">&middot; Cerrada</span>';
      _etiquetaTxt='Cerrada';
    } else if(_esUltimoDelBloque){
      _etiqueta=' <span style="font-size:.68rem;font-weight:700;color:#4ade80;">&middot; Certificados</span>';
      _etiquetaTxt='Certificados';
      // fechaCertificado es el campo propio de la certificación; en partes certificados antes
      // de que existiera ese campo, se cae a fechaModificacion (que en su momento coincidía).
      var _msCert=p.r.fechaCertificado||p.r.fechaModificacion;
      if(_msCert){
        _certTxt='Certificado el '+_fmtFechaHora(_msCert);
        _fechaCertHTML='<div style="font-size:.72rem;color:#4ade80;margin-top:1px;">'+_certTxt+'</div>';
      }
    }
    modeloPartes.push({ n:pi+1, numParte:p.r.numParte||'', fecha:fF, etiqueta:_etiquetaTxt, certificadoEl:_certTxt, color:_color,
      horario:(p.r.arr||'--')+' – '+(p.r.lea||'--')+' · '+dur, tecnicos:(p.r.tecnicos||[]).join(' · ') });
    var _tituloStyle='font-size:.85rem;font-weight:600;'+(_color?('color:'+_color+';'):'');
    return '<div class="orden-parte-item" onclick="verParte('+p.idx+')"><div><div style="'+_tituloStyle+'">Parte '+(pi+1)+(p.r.numParte?' ('+p.r.numParte+')':'')+' &middot; '+fF+_etiqueta+'</div><div style="font-size:.76rem;color:var(--text2);">'+(p.r.arr||'--')+' – '+(p.r.lea||'--')+' &middot; '+dur+'</div>'+((p.r.tecnicos&&p.r.tecnicos.length)?'<div style="font-size:.76rem;color:var(--text2);">'+p.r.tecnicos.map(escHtml).join(' &middot; ')+'</div>':'')+_fechaCertHTML+'</div><span style="color:var(--text3);">&#8250;</span></div>';
  }).join('');

  var codHTML=Object.values(codAcum).length
    ?Object.values(codAcum).map(function(c){ return '<div class="acum-row"><span>'+c.rc+' &middot; '+c.rl+'</span><span style="font-weight:600;">'+fmtVal(c.v,c.u)+'</span></div>'; }).join('')
    :'<div style="font-size:.82rem;color:var(--text3);padding:6px 0;">Sin datos.</div>';
  var modeloCodigos=Object.values(codAcum).map(function(c){ return {cod:c.rc, lab:c.rl, valor:fmtVal(c.v,c.u)}; });
  var modeloTotal=null;
  // Añadir TOTAL con precio si cliente de cobro
  var _conPrecios=curCliente&&curCliente.precios===true;
  if(_conPrecios&&Object.values(codAcum).length){
    var _hTot=0,_precioTot=0;
    Object.values(codAcum).forEach(function(c){
      if(c.u==='h'&&c.rl.indexOf('Dsp')===-1) _hTot+=c.v;
      _precioTot+=getPrecioPorCod(c.rc,c.rl,g.job)*c.v;
    });
    if(_precioTot>0){
      modeloTotal={horas:_hTot>0?fmtH(_hTot):'', precio:fmtPrecio(_precioTot)};
      codHTML+='<div class="acum-row" style="border-top:1px solid var(--border);margin-top:6px;padding-top:6px;font-weight:700;color:#4ade80;">'+
        '<span>TOTAL</span>'+
        '<span>'+(_hTot>0?fmtH(_hTot)+'&nbsp;&nbsp;':'')+fmtPrecio(_precioTot)+'</span></div>';
    }
  }

  var matHTML=Object.keys(matAcum).length
    ?Object.keys(matAcum).map(function(n){ return '<div class="acum-row"><span>'+n+'</span><span style="font-weight:600;">'+matAcum[n]+'</span></div>'; }).join('')
    :'<div style="font-size:.82rem;color:var(--text3);padding:6px 0;">Sin materiales registrados.</div>';

  window._ordenActual={ tienda:g.tienda, pedido:pedido, job:g.job, centro:g.centro, clienteId:g.clienteId||'mercadona', actObras:g.actObras||null,
    fechas:partes.map(function(p){ return p.r.fecha.split('-').reverse().join('/'); }),
    estado:lastEstado, codAcum:codAcum, matAcum:matAcum, partes:partes,
    // Lo que dice la pantalla de la orden, en datos: el PDF resumen lo dibuja desde aquí (ver pdfOrden)
    resumen:{ tienda:g.tienda, titulo:(g.actObras?g.actObras+' · '+g.job:'Orden '+pedido+' · '+g.job), estado:lastEstado, fechas:fr,
      nPartes:partes.length, partes:modeloPartes, codigos:modeloCodigos, total:modeloTotal,
      materiales:Object.keys(matAcum).map(function(n){ return {nombre:n, cantidad:matAcum[n]}; }) } };

  var _sinCertOrden=partesTodas.filter(function(p){ return !p.r.bloqueCertificado; }).length;
  var _mostrarCertBtn=_esAdmin() && lastEstado==='en-ejecucion' && _sinCertOrden>=4;
  // En una orden abierta a todos solo el administrador cierra y reabre
  var _soloAdmin=_ordenAbiertaATodos(pedido, g.clienteId||'mercadona') && !_esAdmin();

  var ordenTitle=g.actObras?g.actObras+' &middot; '+g.job:'Orden '+pedido+' &middot; '+g.job;

  $('ordenBody').innerHTML=
    '<div class="card">'+
    '<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px;">'+
    '<div><div style="font-weight:700;font-size:.95rem;">'+escHtml(g.tienda)+'</div>'+
    '<div style="font-size:.76rem;color:var(--text2);margin-top:2px;">'+ordenTitle+'</div></div>'+badge+'</div>'+
    '<div class="rrow info-row"><span class="rc">Fechas</span><span class="rl">'+fr+'</span><span class="rv"></span></div>'+
    '<div class="rrow info-row"><span class="rc">Partes</span><span class="rl">'+partes.length+' parte'+(partes.length===1?'':'s')+'</span><span class="rv"></span></div>'+
    '</div>'+
    '<div style="font-size:.68rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--text3);margin-bottom:7px;">Partes de esta orden</div>'+
    partesHTML+
    '<div style="font-size:.68rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--text3);margin:14px 0 7px;">C&oacute;digos acumulados</div>'+
    '<div class="acum-block">'+codHTML+'</div>'+
    '<div style="font-size:.68rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--text3);margin:14px 0 7px;">Materiales acumulados</div>'+
    '<div class="acum-block">'+matHTML+'</div>'+
    '<div class="brow" style="margin-top:10px;">'+
    (lastEstado==='terminado'?'<button class="btn btn-p btn-sm" onclick="pdfOrden()">&#128196; PDF resumen</button>'+(_soloAdmin?'':'<button class="btn btn-s btn-sm" id="btnReabrirOrden">&#128275; Reabrir incidencia</button>'):((_mostrarCertBtn?'<button class="btn btn-p btn-sm" id="btnCertificarOrden" style="background:var(--green);">&#9989; Certificar</button>':'')+(_soloAdmin?'':'<button class="btn btn-p btn-sm" id="btnCerrarOrden" style="background:var(--green);">&#9989; Cerrar incidencia</button>')))+
    '<button class="btn btn-s btn-sm" onclick="compartirOrden()">&#128203; Compartir resumen</button>'+
    '</div>';
  var btnC=document.getElementById('btnCerrarOrden');
  if(btnC) btnC.addEventListener('click', cerrarIncidenciaActual);
  var btnR=document.getElementById('btnReabrirOrden');
  if(btnR) btnR.addEventListener('click', reabrirIncidenciaActual);
  var btnCert=document.getElementById('btnCertificarOrden');
  if(btnCert) btnCert.addEventListener('click', certificarOrdenActual);
}

function resetAE(){
  $('lnkToggleDiv').style.display='block'; $('modeAuto').style.display='none'; $('abn').classList.remove('show');
  var isSi=curLink==='Si';
  $('modeNo').style.display=isSi?'none':'block'; $('modeSi').style.display=isSi?'block':'none';
  if(curLink==='Auto'){ curLink='No'; $('link').value='No'; }
  _aplicarTrayecto();
  aeData=null;
}


// ===== CAMBIO DEL NÚMERO DE ORDEN (solo administrador, editando el PRIMER parte de la orden) =====
// El número de orden forma parte del identificador de la orden y de cada uno de sus partes, así que no se puede editar el campo sin más:
// se crean los documentos con el número nuevo y se borran los viejos, todo en UNA sola operación (si algo falla no cambia nada), con una
// copia previa en la papelera. Se cambia en: la orden, sus partes (campo, identificador, hoja de resumen y texto pegado), los partes de OTRAS
// órdenes que enlazan con esta (enlaceOrigenPedido), los partes sin guardar y los avisos de solape. El cambio queda anotado en
// config/renombresOrden para que cada móvil corrija también su copia local al sincronizar (si no, el móvil podría volver a subir el número viejo).
function _escRegDisp(s){ return String(s).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); }
function _reemplazaNumDisp(txt, viejo, nuevo){
  if(typeof txt!=='string' || !txt) return txt;
  var re=new RegExp('(^|[^A-Za-z0-9.,])'+_escRegDisp(viejo)+'(?![A-Za-z0-9]|[.,][0-9])','g');
  return txt.replace(re, function(m,p){ return p+nuevo; });
}
// Copia del parte con el número de ESTA orden cambiado en todos sus campos
function _renombrarDatosParteDisp(d, viejo, nuevo){
  var o=Object.assign({}, d);
  if(o.pedido===viejo) o.pedido=nuevo;
  if(o.actObras===viejo) o.actObras=nuevo;
  if(typeof o.detalle==='string') o.detalle=_reemplazaNumDisp(o.detalle, viejo, nuevo);
  if(typeof o.raw==='string') o.raw=_reemplazaNumDisp(o.raw, viejo, nuevo);
  var en=o.entrada;
  if(en && typeof en==='object'){
    if(en.pedido===viejo){ en=Object.assign({}, en); en.pedido=nuevo; o.entrada=en; }
  } else if(typeof en==='string'){
    try { var j=JSON.parse(en); if(j && j.pedido===viejo){ j.pedido=nuevo; o.entrada=JSON.stringify(j); } } catch(e){ _fallo('_renombrarDatosParteDisp')(e); }
  }
  return o;
}
function _idParteConPedidoDisp(p, pedido){ return _docIdParte(Object.assign({}, p, {pedido:pedido})); }
// ¿Es el parte h[idx] el primero de su orden? Primero = fecha más antigua; si coinciden, hora de llegada, nº de parte y posición.
function _esPrimerParteDeOrdenDisp(idx, h){
  var r=h[idx]; if(!r) return false;
  var cid=r.clienteId||'mercadona';
  var serie=[];
  h.forEach(function(x,i){ if(x.pedido===r.pedido && x.centro===r.centro && (x.clienteId||'mercadona')===cid) serie.push({x:x,i:i}); });
  serie.sort(function(a,b){
    return String(a.x.fecha||'').localeCompare(String(b.x.fecha||'')) || String(a.x.arr||'').localeCompare(String(b.x.arr||'')) ||
           String(a.x.numParte||'').localeCompare(String(b.x.numParte||'')) || (a.i-b.i);
  });
  return !!serie.length && serie[0].i===idx;
}

// Hace el cambio. alTerminar(true, "texto") o alTerminar(false, "motivo"). Si falla algo ANTES de escribir, no se toca nada; la escritura
// es un único lote atómico.
function _renombrarOrden(cid, centro, viejo, nuevo, alTerminar){
  function fin(ok, t){ if(alTerminar) alTerminar(ok, t); }
  if(typeof _db==='undefined' || !_db || !window._sesion || !_esAdmin()){ fin(false,'Solo un administrador con conexión puede cambiar el número.'); return; }
  var delCliente=function(d){ return ((d.clienteId||'mercadona')===cid); };
  Promise.all([
    _db.collection('incidencias').where('pedido','==',viejo).where('centro','==',centro).get(),
    _db.collection('partes').where('pedido','==',viejo).where('centro','==',centro).get(),
    _db.collection('incidencias').where('pedido','==',nuevo).where('centro','==',centro).get(),
    _db.collection('partes').where('pedido','==',nuevo).where('centro','==',centro).get(),
    _db.collection('incidencias').doc(incidenciaId(centro,nuevo)).get(),
    _db.collection('partes').where('enlaceOrigenPedido','==',viejo).get(),
    _db.collection('partesSinGuardar').get(),
    _db.collection('notificacionesTecnico').get()
  ]).then(function(r){
    var incV=r[0].docs.filter(function(x){ return delCliente(x.data()); });
    var parV=r[1].docs.filter(function(x){ return delCliente(x.data()); });
    if(!incV.length && !parV.length){ fin(false,'No se encontró la orden '+viejo+' (centro '+centro+').'); return; }
    // El número nuevo no puede existir ya en ese centro
    var choque=r[2].docs.filter(function(x){ return delCliente(x.data()); }).length || r[3].docs.filter(function(x){ return delCliente(x.data()); }).length || r[4].exists;
    if(choque){ fin(false,'Ya existe una orden '+nuevo+' en el centro '+centro+'. No se ha cambiado nada.'); return; }

    var ahora=Date.now(), quien=(window._sesion&&window._sesion.nombre)||'';
    var razon='Cambio de nº de orden '+viejo+' → '+nuevo;
    var op=[];   // {tipo:'set'|'delete'|'update', ref, data}
    var copias=[]; // [coleccion, docOriginal]
    var mapaIdPartes={};  // id viejo -> id nuevo (para los avisos de solape)
    var hecho={};         // evita tocar dos veces el mismo documento

    incV.forEach(function(x){
      var d=x.data(), nid=(x.id===incidenciaId(centro,viejo))?incidenciaId(centro,nuevo):x.id;
      var nd=Object.assign({}, d, {pedido:nuevo}, _marcaModificacion(razon));
      copias.push(['incidencias',x]); hecho['incidencias/'+x.id]=1;
      if(nid===x.id) op.push({tipo:'set', ref:_db.collection('incidencias').doc(nid), data:nd});
      else { op.push({tipo:'set', ref:_db.collection('incidencias').doc(nid), data:nd}); op.push({tipo:'delete', ref:x.ref}); }
    });
    parV.forEach(function(x){
      var d=x.data(), nid=(x.id===_idParteConPedidoDisp(d,viejo))?_idParteConPedidoDisp(d,nuevo):x.id;
      var nd=_renombrarDatosParteDisp(d, viejo, nuevo);
      nd.fechaModificacion=ahora; nd.ultimaModificacionRazon=razon;
      mapaIdPartes[x.id]=nid; copias.push(['partes',x]); hecho['partes/'+x.id]=1;
      op.push({tipo:'set', ref:_db.collection('partes').doc(nid), data:nd});
      if(nid!==x.id) op.push({tipo:'delete', ref:x.ref});
    });
    // Partes de OTRAS órdenes que enlazan con esta (solo cambia el número al que apuntan)
    r[5].docs.forEach(function(x){
      var d=x.data();
      if(hecho['partes/'+x.id] || d.enlaceOrigenCentro!==centro) return;
      copias.push(['partes',x]); hecho['partes/'+x.id]=1;
      op.push({tipo:'update', ref:x.ref, data:{enlaceOrigenPedido:nuevo, fechaModificacion:ahora, ultimaModificacionRazon:razon}});
    });
    // Partes generados y aún sin guardar
    r[6].docs.forEach(function(x){
      var d=x.data();
      if(d.pedido!==viejo || d.centro!==centro || !delCliente(d)) return;
      var nid=(x.id===_idParteConPedidoDisp(d,viejo))?_idParteConPedidoDisp(d,nuevo):x.id;
      copias.push(['partesSinGuardar',x]);
      op.push({tipo:'set', ref:_db.collection('partesSinGuardar').doc(nid), data:_renombrarDatosParteDisp(d,viejo,nuevo)});
      if(nid!==x.id) op.push({tipo:'delete', ref:x.ref});
    });
    // Avisos de solape que mencionan esta orden
    r[7].docs.forEach(function(x){
      var d=x.data();
      if(!d.partes || !d.partes.some(function(p){ return p.pedido===viejo && p.centro===centro; })) return;
      var np=d.partes.map(function(p){
        var q=Object.assign({}, p);
        if(mapaIdPartes[p.id]) q.id=mapaIdPartes[p.id];
        if(p.pedido===viejo && p.centro===centro) q.pedido=nuevo;
        return q;
      });
      var nid=(x.id.indexOf('solape_')===0)?('solape_'+np.map(function(p){ return p.id; }).sort().join('__')):x.id;
      copias.push(['notificacionesTecnico',x]);
      op.push({tipo:'set', ref:_db.collection('notificacionesTecnico').doc(nid), data:Object.assign({}, d, {partes:np})});
      if(nid!==x.id) op.push({tipo:'delete', ref:x.ref});
    });

    var total=op.length+copias.length+1;
    if(total>450){ fin(false,'La orden tiene demasiados documentos ('+total+') para cambiarla de una vez. No se ha cambiado nada.'); return; }

    var batch=_db.batch();
    // 1) copia de lo que se va a cambiar o borrar. Los documentos que se BORRAN se guardan con el nombre normal de la papelera
    //    (coleccion__id), igual que _moverAPapelera: así la copia instantánea a la app nueva sabe que fue un borrado explícito y
    //    borra también allí el documento viejo (si no, en la nueva quedaría el número viejo junto al nuevo).
    var _borrados={}; op.forEach(function(o){ if(o.tipo==='delete') _borrados[o.ref.path]=1; });
    copias.forEach(function(c){
      var _idPap=_borrados[c[1].ref.path] ? (c[0]+'__'+c[1].id) : ('renombre-'+ahora+'__'+c[0]+'__'+c[1].id);
      batch.set(_db.collection('papelera').doc(_idPap), {
        coleccionOriginal:c[0], docIdOriginal:c[1].id, datos:c[1].data(), eliminadoPor:quien, eliminadoFecha:ahora, eliminadoRazon:razon
      });
    });
    // 2) los cambios
    op.forEach(function(o){
      if(o.tipo==='set') batch.set(o.ref, o.data);
      else if(o.tipo==='update') batch.update(o.ref, o.data);
      else batch.delete(o.ref);
    });
    // 3) anotación para que cada móvil corrija su copia local
    var entrada={de:viejo, a:nuevo, centro:centro, clienteId:cid, ts:ahora, por:quien};
    batch.set(_db.collection('config').doc('renombresOrden'), {lista:firebase.firestore.FieldValue.arrayUnion(entrada)}, {merge:true});
    return batch.commit().then(function(){
      _aplicarRenombreLocal(entrada);
      try { localStorage.setItem('pm_renombres_ts', String(ahora)); } catch(e){ _fallo('_renombrarOrden')(e); }
      if(typeof _sincronizarRegistroGlobal==='function') _sincronizarRegistroGlobal();
      fin(true,'Orden cambiada a '+nuevo+' ('+parV.length+' parte'+(parV.length===1?'':'s')+').');
    });
  }).catch(function(e){
    _fallo('_renombrarOrden')(e);
    fin(false,'No se pudo cambiar el número ('+((e&&e.code)||'error')+'). No se ha modificado nada.');
  });
}

// Corrige la copia local (este móvil) de una orden cambiada: partes guardados, estados y banderas pendientes. Un parte local más nuevo que
// el cambio no se toca (podría ser una orden distinta que reutiliza el número viejo).
function _aplicarRenombreLocal(e){
  try {
    var h=getH(), cambiado=false;
    h.forEach(function(r,i){
      if((r.clienteId||'mercadona')!==e.clienteId) return;
      var fm=r._fm||r.fechaModificacion||0;
      if(r.pedido===e.de && r.centro===e.centro && fm<=e.ts){
        var _flags={_fm:r._fm, _pendienteSync:r._pendienteSync, _pendienteIncidencia:r._pendienteIncidencia};
        var nr=_renombrarDatosParteDisp(r, e.de, e.a);
        Object.keys(_flags).forEach(function(k){ if(_flags[k]===undefined) delete nr[k]; else nr[k]=_flags[k]; });
        h[i]=nr; cambiado=true;
      } else if(r.enlaceOrigenPedido===e.de && r.enlaceOrigenCentro===e.centro){
        r.enlaceOrigenPedido=e.a; cambiado=true;
      }
    });
    if(cambiado) setH(h);
    var est=JSON.parse(localStorage.getItem('pm_incidencias_estados')||'{}');
    var kv=(e.de||'')+'||'+(e.centro||'');
    if(est[kv]!==undefined){ est[(e.a||'')+'||'+(e.centro||'')]=est[kv]; delete est[kv]; localStorage.setItem('pm_incidencias_estados', JSON.stringify(est)); }
  } catch(x){ _fallo('_aplicarRenombreLocal')(x); }
}
// Cada móvil aplica, antes de sincronizar y de reenviar partes pendientes, los cambios de número hechos desde que sincronizó por última vez.
function _aplicarRenombresPendientes(cb){
  if(typeof _db==='undefined' || !_db || !window._sesion){ if(cb) cb(); return; }
  _db.collection('config').doc('renombresOrden').get().then(function(doc){
    var lista=(doc.exists && doc.data().lista) || [];
    var desde=+localStorage.getItem('pm_renombres_ts')||0, max=desde;
    lista.filter(function(e){ return e.ts>desde; }).sort(function(a,b){ return a.ts-b.ts; }).forEach(function(e){
      _aplicarRenombreLocal(e); if(e.ts>max) max=e.ts;
    });
    if(max>desde) localStorage.setItem('pm_renombres_ts', String(max));
  }).catch(_fallo('_aplicarRenombresPendientes')).then(function(){ if(cb) cb(); });
}

