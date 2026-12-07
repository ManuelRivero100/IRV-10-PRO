// ===== STORAGE =====
function getH(){ return JSON.parse(localStorage.getItem('pm_v4')||'[]'); }
function setH(d){ localStorage.setItem('pm_v4',JSON.stringify(d)); }
// Devuelve, con sus índices originales, los partes de una orden concreta (pedido+centro)
// dentro de h, ordenados por fecha real (más antiguo primero) — nunca por el orden en que
// se guardaron localmente, que puede no coincidir si un parte se sincroniza o se crea
// fuera de orden cronológico. No modifica h ni localStorage, solo lee y devuelve una copia.
function _partesDeOrdenOrdenados(pedido, centro, h){
  return h.map(function(r,idx){ return {r:r,idx:idx}; })
    .filter(function(x){ return x.r.pedido===pedido && x.r.centro===centro; })
    .sort(function(a,b){ return (a.r.fecha||'').localeCompare(b.r.fecha||''); });
}
function getHVisible(){
  var h=getH();
  if(window._sesion && window._sesion.rol==='tecnico'){
    var miNombre=window._sesion.nombre.toLowerCase();
    h=h.filter(function(r){ return r.tecnicos && r.tecnicos.some(function(t){ return t.toLowerCase()===miNombre; }); });
  }
  return h;
}

// ===== AGENDA DE TIENDAS (Mercadona por ahora) =====
function getAgenda(){ return JSON.parse(localStorage.getItem('pm_agenda')||'{}'); }
function setAgenda(d){ localStorage.setItem('pm_agenda',JSON.stringify(d)); }
// Materiales flotantes: introducidos por un admin (o un técnico con el permiso activado)
// cuando el material no existe en el catálogo — quedan pendientes de que un admin los
// asigne a una sección/subsección concreta, momento en el que pasan a ser parte real y
// permanente del catálogo. Mientras están pendientes, se guardan aquí como copia local
// (espejo de la colección materialesFlotantes en Firestore), para que la búsqueda de
// materiales los reconozca al instante sin depender de una consulta en el momento.
function getMaterialesFlotantes(){ return JSON.parse(localStorage.getItem('pm_mat_flotante')||'[]'); }
function setMaterialesFlotantes(d){ localStorage.setItem('pm_mat_flotante',JSON.stringify(d)); }
function agendaKey(clienteId,centro){ return (clienteId||'mercadona')+'_'+(centro||''); }
// ID fijo para una incidencia (centro+pedido, SIN cliente): el número de pedido/IRV es
// irrepetible sin importar el cliente (lo genera la propia app para sustituir la falta de un
// número oficial), así que la clave no debe distinguir por cliente — si dos clientes acabaran
// compartiendo el mismo número por error, deben verse como la misma incidencia, no como dos
// independientes. Además, con un ID fijo, guardar dos veces (p.ej. tras un corte de conexión
// que hizo fallar el primer intento) siempre aterriza en el MISMO documento — nunca puede
// crear una incidencia paralela.
function incidenciaId(centro,pedido){ return ((centro||'')+'_'+(pedido||'')).replace(/[\/\s]/g,'-'); }
// Registro simple de última modificación (quién/cuándo/por qué) para poder investigar más
// tarde un estado inesperado en una incidencia, sin necesitar un historial completo — solo
// se guarda el último cambio, se sobreescribe en cada escritura.
function _marcaModificacion(razon){
  return {
    ultimaModificacionPor: (window._sesion&&window._sesion.nombre)||'',
    ultimaModificacionFecha: Date.now(),
    ultimaModificacionRazon: razon
  };
}
function agendaBuscar(clienteId,centro){
  if(!centro) return null;
  var a=getAgenda();
  return a[agendaKey(clienteId,centro)]||null;
}
// Valor de km / desplazamiento para la Agenda: el 0 es un dato valido (p. ej. la nave, que somos nosotros) y se guarda como "0";
// solo null, undefined y "" son "sin dato". Un numero distinto de 0 se guarda como siempre.
function _agendaValor(v){ return (v===0||v==='0') ? '0' : (v||''); }
function _completarAgendaFaltantes(clienteId, centro, km, tr){
  if(!centro || _agendaValor(km)==='') return; // nada que completar (el 0 si es un dato)
  if(typeof _db === 'undefined' || !_db) return;
  clienteId=clienteId||'mercadona';
  var k=agendaKey(clienteId,centro);
  var local=getAgenda();
  var entry=local[k];
  if(!entry) return; // si no existe la entrada, la crea _subirAgendaEntry por separado
  if(entry.km) return; // ya tiene km — nunca sobreescribir un dato que ya está correcto
  var docId=k.replace(/[\/\s]/g,'-');
  // Se completa ya en el móvil y se apunta para enviarlo: antes, sin internet, no se completaba en ningún sitio y se perdía.
  entry.km=_agendaValor(km); entry.tr=_agendaValor(tr); local[k]=entry; setAgenda(local);
  _outboxApuntar('agendaKm',k,{k:k,docId:docId,km:entry.km,tr:entry.tr});
  _outboxEnviarTodo();
}
function _subirAgendaEntry(clienteId,centro,tienda,dir,tel,km,tr){
  clienteId=clienteId||'mercadona';
  if(!centro) return;
  if(!dir && !tel) return; // sin datos útiles, no merece la pena crear la entrada
  if(typeof _db === 'undefined' || !_db) return;
  var k=agendaKey(clienteId,centro);
  var local=getAgenda();
  if(local[k]) return; // ya la tenemos local, no hace falta ni consultar Firestore
  var docId=k.replace(/[\/\s]/g,'-');
  var esAdmin=window._sesion && window._sesion.rol==='admin';
  var data={clienteId:clienteId,centro:centro,tienda:tienda||'',dir:dir||'',tel:tel||'',km:_agendaValor(km),tr:_agendaValor(tr),creadoPor:(window._sesion&&window._sesion.nombre)||'',fechaCreacion:Date.now(),estado:esAdmin?'aceptada':'pendiente',vistaAdmin:false};
  // Se guarda ya en el móvil (sale en la Agenda aunque no haya internet) y se apunta para enviarlo: antes, sin internet, la consulta previa
  // al servidor fallaba y la tienda nueva no se guardaba en ningún sitio. Al enviarla se comprueba antes si ya existía en el servidor (en
  // ese caso se adopta la del servidor, como siempre).
  local[k]=data; setAgenda(local);
  _outboxApuntar('agenda',k,{k:k,docId:docId,data:data});
  _outboxEnviarTodo();
}

// Km/despl. entre dos tiendas concretas cuando se va de una a otra "Con enlace" — dato
// exclusivo de esa PAREJA de tiendas (no de cada tienda por separado, eso ya lo tiene la
// Agenda). Es el mismo en los dos sentidos, así que la clave usa los dos centros ordenados:
// A→B y B→A siempre caen en la misma ficha, sin duplicar ni tener que guardarlo dos veces.
function getEnlaces(){ return JSON.parse(localStorage.getItem('pm_enlaces')||'{}'); }
function setEnlaces(d){ localStorage.setItem('pm_enlaces',JSON.stringify(d)); }
function parEnlaceKey(clienteId,centroA,centroB){
  clienteId=clienteId||'mercadona';
  var par=[String(centroA||'').trim(), String(centroB||'').trim()].sort();
  return (clienteId+'_'+par[0]+'_'+par[1]).replace(/[\/\s]/g,'-');
}
function enlaceBuscar(clienteId,centroA,centroB){
  if(!centroA||!centroB) return null;
  var e=getEnlaces();
  return e[parEnlaceKey(clienteId,centroA,centroB)]||null;
}
function _sincronizarEnlacesDesdeFirestore(){
  if(typeof _db === 'undefined' || !_db) return;
  _db.collection('enlacesTiendas').get().then(function(snap){
    var e=getEnlaces();
    var cambiado=false;
    snap.forEach(function(doc){
      var d=doc.data();
      if(JSON.stringify(e[doc.id])!==JSON.stringify(d)){ e[doc.id]=d; cambiado=true; }
    });
    if(cambiado) setEnlaces(e);
  }).catch(_fallo('_sincronizarEnlacesDesdeFirestore'));
}
function _subirEnlaceEntry(clienteId,centroA,centroB,tiendaDestino,km,tr){
  clienteId=clienteId||'mercadona';
  if(!centroA||!centroB) return;
  if(typeof _db === 'undefined' || !_db) return;
  var k=parEnlaceKey(clienteId,centroA,centroB);
  var local=getEnlaces();
  if(local[k]) return; // ya la tenemos, no sobreescribir una pareja ya guardada
  var data={clienteId:clienteId,centroA:centroA,centroB:centroB,tiendaDestino:tiendaDestino||'',km:km||'',tr:tr||'',creadoPor:(window._sesion&&window._sesion.nombre)||'',fechaCreacion:Date.now()};
  // Igual que la Agenda: se guarda ya en el móvil y se apunta para enviarlo (antes, sin internet, se perdía).
  local[k]=data; setEnlaces(local);
  _outboxApuntar('enlace',k,{k:k,data:data});
  _outboxEnviarTodo();
}

// ===== CAMBIOS PENDIENTES DE ENVIAR (agenda, enlaces entre tiendas, solicitud de reabrir, material flotante) =====
// Lo que el técnico hace sin internet se guarda ya en el móvil y se apunta aquí. Se envía solo en cuanto vuelve la conexión (o al abrir la app)
// y se quita de esta lista ÚNICAMENTE cuando el servidor lo confirma; si el servidor lo rechaza de forma definitiva, se descarta para no
// reintentar eternamente. Cada envío escribe siempre sobre el mismo documento (o comprueba antes si ya llegó), así que repetirlo no duplica nada.
var OUTBOX_KEY = 'pm_outbox';
function _outboxLeer(){ try { return JSON.parse(localStorage.getItem(OUTBOX_KEY) || '[]'); } catch(e){ return []; } }
function _outboxGuardar(l){
  try { localStorage.setItem(OUTBOX_KEY, JSON.stringify(l)); } catch(e){ _fallo('_outboxGuardar')(e); }
  if(typeof _pintarPendientesEnvio === 'function') _pintarPendientesEnvio();
}
function _outboxHay(tipo, clave){ return _outboxLeer().some(function(x){ return x.tipo===tipo && x.clave===clave; }); }
function _outboxApuntar(tipo, clave, datos){
  var l = _outboxLeer().filter(function(x){ return !(x.tipo===tipo && x.clave===clave); });
  l.push({tipo:tipo, clave:clave, datos:datos, ts:Date.now()});
  _outboxGuardar(l);
}
function _outboxQuitar(tipo, clave){ _outboxGuardar(_outboxLeer().filter(function(x){ return !(x.tipo===tipo && x.clave===clave); })); }
var _outboxEnviando = {};
function _outboxEnviarTodo(){
  if(typeof _db === 'undefined' || !_db || !window._sesion) return;
  // Sin conexión no se envía nada: el envío normal solo se queda esperando en memoria y no se debe dar por bueno algo que el servidor no ha recibido.
  if(navigator.onLine === false) return;
  _outboxLeer().forEach(function(it){
    var id = it.tipo + '|' + it.clave;
    if(_outboxEnviando[id]) return;
    var enviar = _OUTBOX_ENVIAR[it.tipo];
    if(!enviar){ _outboxQuitar(it.tipo, it.clave); return; }
    _outboxEnviando[id] = true;
    var p; try { p = enviar(it.datos); } catch(e){ p = Promise.reject(e); }
    Promise.resolve(p).then(function(){ _outboxQuitar(it.tipo, it.clave); }).catch(function(err){
      if(err && err.code === 'permission-denied') _outboxQuitar(it.tipo, it.clave); // el servidor lo rechaza: no se reintenta
      else _fallo('_outboxEnviar ' + id)(err);
    }).then(function(){ _outboxEnviando[id] = false; });
  });
}
var _OUTBOX_ENVIAR = {
  // Tienda nueva: si ya existe en el servidor se adopta esa; si no, se crea.
  agenda: function(d){
    var ref = _db.collection('agenda').doc(d.docId);
    return ref.get().then(function(snap){
      if(snap.exists){ var a=getAgenda(); a[d.k]=snap.data(); setAgenda(a); return; }
      return ref.set(d.data).then(function(){ var a=getAgenda(); a[d.k]=d.data; setAgenda(a); });
    });
  },
  // km y desplazamiento que faltaban en una tienda de la Agenda
  agendaKm: function(d){
    return _db.collection('agenda').doc(d.docId).update({km:d.km, tr:d.tr}).then(function(){
      var a=getAgenda(); if(a[d.k]){ a[d.k].km=d.km; a[d.k].tr=d.tr; setAgenda(a); }
    });
  },
  // Pareja de tiendas con su km/desplazamiento
  enlace: function(d){
    return _db.collection('enlacesTiendas').doc(d.k).set(d.data).then(function(){ var e=getEnlaces(); e[d.k]=d.data; setEnlaces(e); });
  },
  // Solicitud del técnico para reabrir una incidencia cerrada
  reabrir: function(d){
    return _db.collection('incidencias').where('pedido','==',d.pedido).get().then(function(snap){
      if(snap.empty) return; // esa incidencia ya no existe en el servidor: no hay a quién pedírselo
      return snap.docs[0].ref.update(Object.assign({ solicitudReabrir:{tecnico:d.tecnico, fecha:d.fecha}, vistaAdmin:false }, _marcaModificacion('Técnico solicitó reabrir')))
        .then(function(){ if(typeof _toast === 'function') _toast('Solicitud de reabrir enviada.'); });
    });
  },
  // Material que no estaba en el catálogo (el id lo pone el móvil, así repetir el envío no lo duplica)
  matFlotante: function(d){ return _db.collection('materialesFlotantes').doc(d.id).set(d.doc); }
};

// Siguiente número IRV global (único en toda la app, sin importar el cliente).
// Además del historial local de este móvil, se tiene en cuenta un contador compartido en
// Firestore (config/contadorIRV) que se sincroniza periódicamente — así, aunque este
// dispositivo lleve tiempo sin sincronizar, no repite un número que otro técnico ya usó
// desde otro móvil. Sigue funcionando sin conexión igual que siempre (usa la última copia
// local del contador que tenga).
function nextIRV(){
  var h=getH();
  var max=0;
  h.forEach(function(r){
    if(r.pedido&&r.pedido.startsWith('IRV-')){
      var n=parseInt(r.pedido.replace('IRV-',''),10)||0;
      if(n>max) max=n;
    }
    if(r.actObras&&r.actObras.startsWith('IRV-')){
      var n2=parseInt(r.actObras.replace('IRV-',''),10)||0;
      if(n2>max) max=n2;
    }
  });
  var siguienteGlobal = +(localStorage.getItem('pm_siguiente_irv')||0);
  var next = Math.max(max+1, siguienteGlobal);
  return 'IRV-'+('000'+next).slice(-4);
}

// Sincroniza hacia este móvil el contador compartido del siguiente número IRV disponible.
function _sincronizarContadorIRV(){
  if(typeof _db === 'undefined' || !_db) return;
  _db.collection('config').doc('contadorIRV').get().then(function(doc){
    if(!doc.exists) return;
    var remoto = doc.data().siguiente||0;
    var local = +(localStorage.getItem('pm_siguiente_irv')||0);
    // El contador del servidor manda: el móvil copia su valor tanto si sube como si baja (el servidor lo baja al borrarse la última orden y
    // ya nada usa su número). nextIRV() sigue sin dar un número ya usado en el historial de este móvil (toma el mayor de los dos).
    if(remoto>0 && remoto!==local) localStorage.setItem('pm_siguiente_irv', String(remoto));
  }).catch(_fallo('_sincronizarContadorIRV config.get'));
}

// Avisa a Firestore de que se ha usado un número IRV, para adelantar el contador
// compartido si hace falta (nunca lo retrocede). Transacción atómica: si dos técnicos
// avisan casi a la vez, no se pisan entre sí. No bloquea el guardado del parte — se llama
// igual que _actualizarIncidenciaPorOrden, en segundo plano.
function _avanzarContadorIRV(pedidoIRV){
  if(typeof _db === 'undefined' || !_db || !pedidoIRV) return;
  var n = parseInt(pedidoIRV.replace('IRV-',''),10);
  if(!n) return;
  var ref = _db.collection('config').doc('contadorIRV');
  _db.runTransaction(function(t){
    return t.get(ref).then(function(doc){
      var actual = (doc.exists && doc.data().siguiente) || 0;
      if(n+1>actual) t.set(ref, {siguiente:n+1});
    });
  }).then(function(){
    var local = +(localStorage.getItem('pm_siguiente_irv')||0);
    if(n+1>local) localStorage.setItem('pm_siguiente_irv', String(n+1));
  }).catch(_fallo('_avanzarContadorIRV'));
}

