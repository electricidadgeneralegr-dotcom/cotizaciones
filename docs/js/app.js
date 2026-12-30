import { $, $$, esc, Q, num, red, fecha, hoy, uuid, plano, totalVersion, avisar, preguntar, campo, area, lista } from './util.js';
import * as D from './datos.js';
import { armar, armarInforme, aPdf, aWord, descargar } from './documento.js';
import { pantallaSolar, resumenSolar, detalleSolar } from './pantalla-solar.js';
import { pantallaPrecios, pantallaUsuarios, pantallaRespaldo, faltaRespaldo } from './pantalla-gerencia.js';
import { editarInforme, verInforme, soltarFotos, informeNuevo, nombreInforme, versionDe, periodo, hallazgosDe } from './pantalla-informe.js';

const { estado } = D;
const vista = $('#vista');
const esGerencia = () => estado.perfil?.nivel === 'gerencia';
const ESTADOS = ['Por cotizar', 'Cotizado', 'Enviado', 'Aprobado', 'En ejecución', 'Finalizado', 'Rechazado', 'Histórico'];
const IVA = { no_aplica: 'No lleva IVA', incluido: 'IVA incluido', se_suma: 'Se suma IVA (12 %)' };
const VERSION = { borrador: 'Borrador', en_revision: 'En revisión', devuelta: 'Devuelta', aprobada: 'Aprobada' };
const TIPOS = [['general', 'General'], ['solar', 'Sistema solar']];
const PAGO = '60 % anticipo, 40 % contra entrega';

// ---------- Consultas ----------
const codigo = p => p?.codigo || 'Sin código todavía';
const codigoCot = c => {
  const p = D.uno('proyectos', c.proyecto_id);
  return codigo(p) + (c.sufijo ? '-' + c.sufijo : '');
};
const cliente = p => D.uno('clientes', p?.cliente_id)?.nombre || '';
const usuario = id => D.uno('usuarios', id)?.nombre || '';
const versiones = id => D.todo('versiones').filter(v => v.cotizacion_id === id)
  .sort((a, b) => (b.numero ?? 1e9) - (a.numero ?? 1e9) || (b.creado_en > a.creado_en ? 1 : -1));
const partidas = id => D.todo('partidas').filter(p => p.version_id === id).sort((a, b) => a.orden - b.orden);
const vigente = id => versiones(id).find(v => v.estado === 'aprobada');
const ordenCot = (a, b) => (a.sufijo || '').localeCompare(b.sufijo || '') || (a.creado_en > b.creado_en ? 1 : -1);
const cotizaciones = pid => D.todo('cotizaciones').filter(c => c.proyecto_id === pid).sort(ordenCot);
function vencida(c) {
  const v = vigente(c.id);
  if (c.estado !== 'Enviado' || !c.fecha_envio || !v) return false;
  const f = new Date(c.fecha_envio + 'T00:00:00Z');
  f.setUTCDate(f.getUTCDate() + v.validez_dias);
  return f.toISOString().slice(0, 10) < hoy();
}
const monto = c => vigente(c.id)?.total ?? null;
const nombreVersion = v => v.numero ? `Versión ${v.numero}` : 'Versión nueva';

// ---------- Piezas ----------
const chip = (t, k = t) => `<span class="chip c-${plano(k).replace(/[^a-z]+/g, '-')}">${esc(t)}</span>`;
const chipCot = c => chip(c.estado) + (vencida(c) ? chip('Vencida') : '') + (c._local || D.pendientesDe(c.id) ? chip('Por subir') : '');
const personas = v => [['', 'Sin asignar'], ...D.todo('usuarios').filter(u => u.activo || u.id === v).map(u => [u.id, u.nombre])];
const vacio = t => `<p class="vacio">${esc(t)}</p>`;
const tarjetaCot = c => {
  const p = D.uno('proyectos', c.proyecto_id);
  return `<a class="tarjeta" href="#/cotizacion/${c.id}"><div class="entre"><b>${esc(codigoCot(c))}</b>
    <span class="monto">${monto(c) == null ? '' : Q(monto(c))}</span></div>
    <div>${esc([cliente(p), c.titulo].filter(Boolean).join(' · '))}</div><div class="chips">${chipCot(c)}</div></a>`;
};

const informes = pid => D.todo('informes').filter(i => i.proyecto_id === pid).sort((a, b) => (a.numero ?? 1e9) - (b.numero ?? 1e9) || (a.creado_en > b.creado_en ? 1 : -1));
const tarjetaInf = i => {
  const p = D.uno('proyectos', i.proyecto_id), n = i.contenido?.fotos?.length || 0, falta = i._local || D.cola.some(o => o.datos?.informe_id === i.id);
  return `<a class="tarjeta" href="#/informe/${i.id}"><b>${esc(nombreInforme(i))}</b>
    <div>${esc([codigo(p), cliente(p), periodo(i)].filter(Boolean).join(' · '))}</div><div class="chips">${chip(i.estado === 'final' ? 'Cerrado' : 'Borrador')}
    ${i.fecha_entrega ? chip(`Entregado ${fecha(i.fecha_entrega)}`, 'aprobado') : ''}${n ? chip(n === 1 ? '1 foto' : `${n} fotos`, '') : ''}${falta ? chip('Por subir') : ''}</div></a>`;
};

// ---------- Pantallas ----------
const RUTAS = {
  '': inicio, proyectos, nuevo, proyecto, editar, cotizacion, solar, informe, panel, pendientes, cuenta,
  precios: () => { editor = pantallaPrecios(vista); }, usuarios: () => { editor = pantallaUsuarios(vista); }, respaldo: () => pantallaRespaldo(vista, filasRegistro),
};
const DE_GERENCIA = ['panel', 'precios', 'usuarios', 'respaldo'];
let editor = null;

function dibujar() {
  editor = null; soltarFotos();
  const [ruta = '', id, extra] = location.hash.replace(/^#\//, '').split('/');
  if (ruta === 'invitacion') return invitacion(id, extra);
  if (!estado.perfil) return entrada();
  marco(ruta);
  const f = RUTAS[ruta] || inicio;
  if (DE_GERENCIA.includes(ruta) && !esGerencia()) return inicio();
  f(id);
}
function marco(ruta) {
  $('#barra').hidden = $('#menu').hidden = false;
  pintarBarra();
  const m = [['', 'Inicio'], ['proyectos', 'Proyectos'], ...(esGerencia() ? [['panel', 'Panel']] : []), ['cuenta', 'Cuenta']];
  const activa = ['proyecto', 'cotizacion', 'solar', 'informe', 'nuevo', 'editar'].includes(ruta) ? 'proyectos' : DE_GERENCIA.includes(ruta) ? 'panel' : ruta;
  $('#menu').innerHTML = m.map(([r, t]) => `<a href="#/${r}"${r === activa ? ' aria-current="page"' : ''}>${t}</a>`).join('');
}
function pintarBarra() {
  const n = D.cola.length, mal = D.cola.some(o => o.error || o.conflicto);
  const [k, t] = estado.sesionVencida ? ['mal', 'Vuelve a entrar']
    : mal ? ['mal', 'Revisar cambios']
    : !estado.enLinea ? ['sin', n ? `Sin internet · ${n} por subir` : 'Sin internet']
    : n ? ['sin', `${n} por subir`]
    : estado.sincronizando ? ['ok', 'Actualizando…'] : ['ok', 'Al día'];
  $('#barra').innerHTML = `<a href="#/" class="marca"><img src="img/logo.png" alt=""><b>EGR</b></a>
    <a href="#/${estado.sesionVencida ? 'cuenta' : 'pendientes'}" class="pulso ${k}">${esc(t)}</a>`;
}

function entrada(mensaje = estado.error || '') {
  $('#barra').hidden = $('#menu').hidden = true;
  vista.innerHTML = `<form class="entrada"><img src="img/logo.png" alt="EGR">
    <h1>Cotizaciones EGR</h1>
    ${campo('correo', 'Correo', '', 'type="email" autocomplete="username" required')}
    ${campo('clave', 'Contraseña', '', 'type="password" autocomplete="current-password" required')}
    <p class="error" role="alert">${esc(mensaje)}</p><button class="pri">Entrar</button></form>`;
  $('form', vista).onsubmit = e => { e.preventDefault(); entrarCon(e.target); };
}
async function entrarCon(f) {
  const b = $('button.pri', f);
  b.disabled = true; b.textContent = 'Entrando…'; $('.error', f).textContent = '';
  try {
    await D.entrar(f.correo.value.trim(), f.clave.value);
    if (/^#\/cuenta/.test(location.hash)) location.hash = '#/'; else dibujar();
  } catch (e) {
    $('.error', f).textContent = e.message;
    b.disabled = false; b.textContent = 'Entrar';
  }
}

function invitacion(tipo, token) {
  $('#barra').hidden = $('#menu').hidden = true;
  if (estado.perfil) {
    vista.innerHTML = `<div class="entrada"><h1>Ya hay una sesión abierta</h1><p>Este teléfono está usando la cuenta de ${esc(estado.perfil.nombre)}. Ciérrala antes de abrir el enlace, o ábrelo en otro teléfono.</p><a class="boton pri ancho" href="#/cuenta">Ir a la cuenta</a></div>`;
    return;
  }
  vista.innerHTML = `<form class="entrada"><img src="img/logo.png" alt="EGR"><h1>Elige tu contraseña</h1>
    ${campo('clave', 'Contraseña nueva (8 caracteres o más)', '', 'type="password" autocomplete="new-password" minlength="8" required')}
    ${campo('otra', 'Repítela', '', 'type="password" autocomplete="new-password" required')}
    <p class="error" role="alert"></p><button class="pri">Guardar y entrar</button></form>`;
  const f = $('form', vista), b = $('button.pri', f), error = t => { $('.error', f).textContent = t; };
  editor = { ruta: 'invitacion' };
  f.onsubmit = async e => {
    e.preventDefault();
    if (f.clave.value !== f.otra.value) return error('Las dos contraseñas no son iguales.');
    b.disabled = true; error('');
    try { await D.aceptarInvitacion(tipo === 'recovery' ? 'recovery' : 'invite', token, f.clave.value); location.replace('#/'); }
    catch (x) { error(x.message); b.disabled = false; }
  };
}

function inicio() {
  const dev = D.todo('versiones').filter(v => v.estado === 'devuelta'
    && !versiones(v.cotizacion_id).some(x => x.estado === 'aprobada' && x.numero > v.numero));
  const abiertos = D.todo('informes').filter(i => i.estado === 'borrador').sort((a, b) => (b.creado_en > a.creado_en ? 1 : -1)).slice(0, 4);
  const rev = esGerencia() ? D.todo('versiones').filter(v => v.estado === 'en_revision') : [];
  const rec = D.todo('cotizaciones').sort((a, b) => ((b.actualizado_en || b.creado_en) > (a.actualizado_en || a.creado_en) ? 1 : -1)).slice(0, 6);
  const grupo = (t, vs) => vs.length ? `<h2>${t}</h2>${vs.map(v => D.uno('cotizaciones', v.cotizacion_id)).filter(Boolean).map(tarjetaCot).join('')}` : '';
  vista.innerHTML = `<h1>Hola, ${esc(estado.perfil.nombre.split(' ')[0])}</h1>
    ${esGerencia() && faltaRespaldo() ? '<p class="nota alerta">Hace falta un respaldo de esta semana. <a href="#/respaldo">Descargarlo</a></p>' : ''}
    <a class="boton pri" href="#/nuevo">+ Nuevo proyecto</a>
    ${grupo('Por revisar', rev)}${grupo('Devueltas para corregir', dev)}${abiertos.length ? `<h2>Informes sin cerrar</h2>${abiertos.map(tarjetaInf).join('')}` : ''}
    <h2>Recientes</h2>${rec.map(tarjetaCot).join('') || vacio('Todavía no hay proyectos.')}`;
}

let filtro = { texto: '', estado: '' };
function proyectos() {
  vista.innerHTML = `<div class="entre"><h1>Proyectos</h1><a class="boton pri chico" href="#/nuevo">+ Nuevo</a></div>
    <div class="fila filtros"><input type="search" name="texto" aria-label="Buscar" placeholder="Código, cliente o trabajo" value="${esc(filtro.texto)}">
    <select name="estado" aria-label="Estado"><option value="">Todos los estados</option>${ESTADOS.map(e =>
      `<option${e === filtro.estado ? ' selected' : ''}>${e}</option>`).join('')}</select></div><div id="lista"></div>`;
  const pintar = () => {
    const t = plano(filtro.texto);
    const ps = D.todo('proyectos').filter(p => {
      const cs = cotizaciones(p.id);
      return (!filtro.estado || cs.some(c => c.estado === filtro.estado))
        && plano([codigo(p), cliente(p), p.nombre, ...cs.map(c => c.titulo)].join(' ')).includes(t);
    }).sort((a, b) => (b.codigo || '~').localeCompare(a.codigo || '~'));
    $('#lista').innerHTML = ps.map(p => `<a class="tarjeta" href="#/proyecto/${p.id}"><b>${esc(codigo(p))}</b>
      <div>${esc(cliente(p))} · ${esc(p.nombre)}</div><div class="chips">${cotizaciones(p.id).map(c =>
        chip((c.sufijo ? c.sufijo + ': ' : '') + c.estado, c.estado)).join('')}${p._local ? chip('Por subir') : ''}</div></a>`).join('')
      || vacio(D.todo('proyectos').length ? 'Nada coincide con la búsqueda.' : 'Todavía no hay proyectos.');
  };
  $$('.filtros [name]').forEach(x => { x.oninput = () => { filtro[x.name] = x.value; pintar(); }; });
  pintar();
}

const camposCliente = (c = {}) => campo('c_nombre', 'Nombre del cliente', c.nombre, 'required')
  + campo('c_nit', 'NIT', c.nit) + campo('c_contacto', 'Contacto', c.contacto)
  + campo('c_telefono', 'Teléfono', c.telefono, 'type="tel"') + campo('c_correo', 'Correo', c.correo, 'type="email"')
  + campo('c_direccion', 'Dirección', c.direccion);
const camposProyecto = (p = {}) => campo('nombre', 'Trabajo', p.nombre, 'required placeholder="Ej. Tablero de bombas"')
  + campo('lugar', 'Lugar', p.lugar) + campo('contacto', 'Contacto en el sitio', p.contacto)
  + lista('responsable_id', 'Responsable', personas(p.responsable_id), p.responsable_id ?? estado.perfil.id)
  + campo('carpeta_drive', 'Enlace a la carpeta de Drive', p.carpeta_drive, 'type="url" placeholder="https://drive.google.com/…"')
  + area('descripcion', 'Descripción', p.descripcion);
function leer(form, pref = '') {
  const o = {};
  for (const x of form.elements) if (x.name && x.name.startsWith(pref) && (pref || !x.name.startsWith('c_'))) o[x.name.slice(pref.length)] = x.value.trim() || null;
  return o;
}

function nuevo() {
  const cs = D.todo('clientes').sort((a, b) => a.nombre.localeCompare(b.nombre));
  vista.innerHTML = `<h1>Nuevo proyecto</h1><form>
    <label>Cliente<select name="c_id"><option value="">Cliente nuevo…</option>${cs.map(c => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('')}</select></label>
    <fieldset id="cn"><legend>Cliente nuevo</legend>${camposCliente()}</fieldset>${camposProyecto()}
    ${lista('tipo', 'Tipo de cotización', TIPOS, 'general')}
    <button class="pri">Crear y cotizar</button></form>`;
  const f = $('form', vista);
  if (cs.length) f.c_id.value = cs[0].id;
  const ver = () => { $('#cn').hidden = $('#cn').disabled = !!f.c_id.value; };
  f.c_id.onchange = ver; ver();
  f.onsubmit = async e => {
    e.preventDefault();
    $('button.pri', f).disabled = true;
    const { id: _, ...datosCliente } = leer(f, 'c_');
    const cid = f.c_id.value || await D.crear('clientes', datosCliente);
    const { tipo, ...d } = leer(f);
    const pid = await D.crear('proyectos', { ...d, cliente_id: cid });
    location.replace(`#/cotizacion/${await D.crear('cotizaciones', { proyecto_id: pid, titulo: d.nombre, tipo })}`);
  };
}

function proyecto(id) {
  const p = D.uno('proyectos', id);
  if (!p) { vista.innerHTML = vacio('No se encontró el proyecto.'); return; }
  const c = D.uno('clientes', p.cliente_id) || {};
  const dato = (t, v) => v ? `<dt>${t}</dt><dd>${v}</dd>` : '';
  const drive = /^https:\/\//.test(p.carpeta_drive || '') ? `<a href="${esc(p.carpeta_drive)}" target="_blank" rel="noopener">Abrir carpeta</a>` : '';
  vista.innerHTML = `<div class="entre"><h1>${esc(codigo(p))}</h1><a class="boton chico" href="#/editar/${id}">Editar</a></div>
    ${p.codigo ? '' : '<p class="nota">El código EGR se asigna cuando el proyecto suba.</p>'}
    <h2>${esc(p.nombre)}</h2><dl>${dato('Cliente', esc(c.nombre))}${dato('NIT', esc(c.nit))}
    ${dato('Contacto', esc([p.contacto || c.contacto, c.telefono].filter(Boolean).join(' · ')))}
    ${dato('Lugar', esc(p.lugar || c.direccion))}${dato('Responsable', esc(usuario(p.responsable_id)))}
    ${dato('Drive', drive)}${dato('Descripción', esc(p.descripcion))}</dl>
    <h2>Cotizaciones</h2>${cotizaciones(id).map(tarjetaCot).join('')}
    <form class="fila" id="otra"><input name="titulo" aria-label="Título de otra cotización" placeholder="Otra cotización de este proyecto" required>
      <select name="tipo" aria-label="Tipo de cotización">${TIPOS.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select><button>Agregar</button></form>
    <h2>Informes técnicos</h2>${informes(id).map(tarjetaInf).join('')}<button id="inf">+ Nuevo informe</button>`;
  $('#inf').onclick = async e => {
    e.target.disabled = true;
    location.hash = `#/informe/${await crearInforme(id, informeNuevo(p, p.responsable_id ?? estado.perfil.id), [])}`;
  };
  $('#otra').onsubmit = async e => {
    e.preventDefault();
    $('button', e.target).disabled = true;
    location.hash = `#/cotizacion/${await D.crear('cotizaciones', { proyecto_id: id, titulo: e.target.titulo.value.trim(), tipo: e.target.tipo.value })}`;
  };
}

function editar(id) {
  const p = D.uno('proyectos', id), c = D.uno('clientes', p?.cliente_id);
  if (!p) return proyecto(id);
  editor = { ruta: 'editar' };
  vista.innerHTML = `<h1>Editar ${esc(codigo(p))}</h1><form>${camposProyecto({ ...p, responsable_id: p.responsable_id ?? '' })}
    <fieldset><legend>Cliente (cambia en todos sus proyectos)</legend>${camposCliente(c)}</fieldset><button class="pri">Guardar</button></form>`;
  $('form', vista).onsubmit = async e => {
    e.preventDefault();
    for (const [t, x, d] of [['proyectos', p, leer(e.target)], ['clientes', c, leer(e.target, 'c_')]]) {
      const cambios = Object.fromEntries(Object.entries(d).filter(([k, v]) => (x[k] ?? null) !== v));
      if (Object.keys(cambios).length) await D.cambiar(t, x.id, cambios);
    }
    location.hash = `#/proyecto/${id}`;
  };
}

// ---------- Cotización ----------
let elegida = {};
const versionNueva = () => ({ id: uuid(), estado: 'borrador', numero: null, rev: null, nueva: true });
const sePuedeEditar = v => ['borrador', 'devuelta'].includes(v.estado) || (v.estado === 'en_revision' && esGerencia());
const conCostos = v => partidas(v.id).map(p => ({ ...p, ...D.uno('costos_partida', p.id) }));
// Resumen del cálculo dentro de la cotización; avisa si las partidas ya no salen de él.
function cajaSolar(c, v, total, abierta) {
  if (c.tipo !== 'solar') return '';
  const r = v.calculo_solar?.resultado;
  return `<div class="tarjeta"><h3>Sistema solar</h3>${r ? resumenSolar(r, total) : '<p>Llena el cálculo y las partidas se arman solas.</p>'}
    ${r && total > 0 && Math.abs(total - r.total) > 1 ? `<p class="nota">El cálculo da ${Q(r.total)} y la cotización ${Q(total)}: alguna partida cambió después.</p>` : ''}
    ${abierta ? `<a class="boton${r ? '' : ' pri'}" href="#/solar/${c.id}">${r ? 'Abrir el cálculo' : 'Hacer el cálculo'}</a>` : detalleSolar(r)}</div>`;
}
function solar(id) {
  const c = D.uno('cotizaciones', id), vs = versiones(id), v = vs.find(x => x.id === elegida[id]) || vs[0] || versionNueva();
  if (!c || c.tipo !== 'solar' || !sePuedeEditar(v)) return cotizacion(id);
  editor = pantallaSolar(vista, { c, v, partidas: conCostos(v), titulo: codigoCot(c), gerencia: esGerencia(),
    datosNuevos: { contenido: {}, iva: 'incluido', materiales_incluidos: true, forma_pago: PAGO, plazo_entrega: null, validez_dias: 15,
      firma_id: D.uno('proyectos', c.proyecto_id)?.responsable_id ?? null },
    alTerminar: () => { location.hash = `#/cotizacion/${id}`; } });
}
function cotizacion(id) {
  const c = D.uno('cotizaciones', id);
  if (!c) { vista.innerHTML = vacio('No se encontró la cotización.'); return; }
  const p = D.uno('proyectos', c.proyecto_id), vs = versiones(id);
  let v = vs.find(x => x.id === elegida[id]) || vs[0];
  if (!v) v = versionNueva();
  const abierta = sePuedeEditar(v);
  vista.innerHTML = `<a class="volver" href="#/proyecto/${c.proyecto_id}">‹ ${esc(cliente(p))} · ${esc(p?.nombre || '')}</a>
    <h1>${esc(codigoCot(c))}</h1><p class="sub">${esc(c.titulo)}</p><div class="chips">${chipCot(c)}</div>
    ${c.estado === 'Rechazado' && c.motivo_rechazo ? `<p class="nota">Motivo: ${esc(c.motivo_rechazo)}</p>` : ''}
    <div id="acciones" class="fila"></div><div id="papel"></div>
    ${vs.length > 1 ? lista('version', 'Versión', vs.map(x => [x.id, `${nombreVersion(x)} · ${VERSION[x.estado]} · ${Q(x.total)}`]), v.id)
      : `<h2>${nombreVersion(v)} ${chip(VERSION[v.estado])}</h2>`}
    ${v.estado === 'devuelta' && v.comentario_revision ? `<p class="nota alerta"><b>Gerencia pide:</b> ${esc(v.comentario_revision)}</p>` : ''}
    <div id="cuerpo"></div>`;
  const sel = $('[name=version]', vista);
  if (sel) sel.onchange = async () => { await editor?.guardarYa?.(); elegida[id] = sel.value; dibujar(); };
  if (abierta) editarVersion(c, v); else verVersion(c, v);
  accionesEstado(c, v, vs);
  if (!v.nueva) papel(c, v, p);
}

// ---------- Informe técnico ----------
async function crearInforme(proyecto, datos, hallazgos) {
  const id = uuid();
  await D.guardarInforme({ id, proyecto, rev: null, datos, hallazgos });
  return id;
}
function informe(id) {
  const i = D.uno('informes', id), p = D.uno('proyectos', i?.proyecto_id);
  if (!i) { vista.innerHTML = vacio('No se encontró el informe.'); return; }
  const cerrado = i.estado === 'final', todos = informes(i.proyecto_id);
  const ultima = !todos.some(x => x.contenido?.raiz === (i.contenido?.raiz || i.id) && versionDe(x) > versionDe(i));
  vista.innerHTML = `<a class="volver" href="#/proyecto/${i.proyecto_id}">‹ ${esc(cliente(p))} · ${esc(p?.nombre || '')}</a>
    <h1>Informe ${esc(p?.codigo || 'sin código todavía')}</h1><p class="sub">${esc(nombreInforme(i))}</p><div class="chips">${chip(cerrado ? 'Cerrado' : 'Borrador')}
    ${i.fecha_entrega ? chip(`Entregado ${fecha(i.fecha_entrega)}`, 'aprobado') : ''}</div>
    <div id="acciones" class="fila">${cerrado && !i.fecha_entrega ? '<button data-a="entregar">Marcar entregado</button>' : ''}${cerrado && ultima ? '<button data-a="version">Hacer versión nueva</button>' : ''}</div>
    <div id="papel"></div><div id="cuerpo"></div>`;
  const cotizar = async h => {
    const c = await D.crear('cotizaciones', { proyecto_id: i.proyecto_id, titulo: [h.accion || h.descripcion, h.equipo].filter(Boolean).join(' · ').slice(0, 160), tipo: 'general' });
    await D.cambiar('hallazgos', h.id, { cotizacion_id: c }, { informe: i.id });
    location.hash = `#/cotizacion/${c}`;
  };
  if (cerrado) verInforme($('#cuerpo'), i, { cotizar, codigoDe: codigoCot });
  else editor = editarInforme($('#cuerpo'), i, { personas, cotizar, codigoDe: codigoCot, cerrar: async (b, ed) => {
    const r = await preguntar({ titulo: '¿Cerrar el informe?', texto: 'Queda listo para entregar y ya no se edita. Para corregirlo después se hace una versión nueva.',
      botones: [{ valor: '', texto: 'Cancelar' }, { valor: 'si', texto: 'Cerrar informe', clase: 'pri' }] });
    if (!r) return;
    enLinea(b, async () => {
      await ed.guardarYa();
      await D.sincronizar();
      if (!estado.enLinea) throw new Error('Esto necesita internet.');
      if (D.pendientesDe(id) || D.cola.some(o => o.datos?.informe_id === id)) throw new Error('Todavía hay cambios o fotos sin subir. Toca el aviso de arriba.');
      await D.accionEnLinea(sb => sb.from('informes').update({ estado: 'final' }).eq('id', id).eq('rev', ed.rev).select());
    }, 'Informe cerrado');
  } });
  $('#acciones').onclick = async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.a === 'entregar') return enLinea(b, () => D.accionEnLinea(sb => sb.from('informes').update({ fecha_entrega: hoy() }).eq('id', id).eq('rev', i.rev).select()), 'Marcado como entregado');
    b.disabled = true;
    location.hash = `#/informe/${await crearInforme(i.proyecto_id, { titulo: i.titulo, fecha_inicio: i.fecha_inicio, fecha_fin: i.fecha_fin, firma_id: i.firma_id,
      contenido: { ...i.contenido, raiz: i.contenido?.raiz || i.id, version: versionDe(i) + 1 } },
      hallazgosDe(id).map(({ orden, equipo, descripcion, accion, prioridad }) => ({ id: uuid(), orden, equipo, descripcion, accion, prioridad })))}`;
  };
  if (!p?.codigo) return;
  botonesPapel(cerrado ? '' : 'Sin cerrar sale marcado como borrador.', empresa => {
    const x = D.uno('informes', id), raices = todos.filter(y => !y.contenido?.raiz).map(y => y.id);
    return armarInforme({ codigo: codigo(p), informe: x, orden: raices.indexOf(x.contenido?.raiz || id) + 1, version: versionDe(x), cliente: cliente(p), lugar: p.lugar,
      hallazgos: hallazgosDe(id), firma: D.uno('usuarios', x.firma_id), empresa });
  });
}

// Botones para sacar la cotización en papel membretado
// Si alguien pide los precios por partida, se recuerda mientras la app esté abierta.
const conPrecios = new Set();
function papel(c, v, p) {
  const caja = $('#papel');
  if (!p?.codigo) return;
  // Las cotizaciones anteriores a la app abren su documento original. `version` evita que una versión nueva lo herede.
  const o = v.contenido?.documentos;
  if (o && o.version === v.numero) {
    caja.innerHTML = `<div class="fila">${[['pdf', 'PDF'], ['word', 'Word']].filter(([k]) => /^[\w-]+$/.test(o[k] || '')).map(([k, t]) =>
      `<a class="boton" href="https://drive.google.com/file/d/${o[k]}/view" target="_blank" rel="noopener">${t}</a>`).join('')}</div>
      <p class="nota">Es el documento original y se abre desde Google Drive.</p>`;
    return;
  }
  botonesPapel(v.estado === 'aprobada' ? '' : 'Sin aprobar sale marcada como borrador.', empresa => {
    const x = D.uno('versiones', v.id);
    return armar({ codigo: codigoCot(c), version: x, cliente: cliente(p), contacto: p.contacto || D.uno('clientes', p.cliente_id)?.contacto,
      titulo: c.titulo, partidas: partidas(v.id), firma: D.uno('usuarios', x.firma_id), empresa, parametros: D.uno('listas_precios', x.lista_precios_id)?.parametros, soloTotal: !conPrecios.has(v.id) });
  }, `<label class="marca-check"><input type="checkbox" id="solo-total"${conPrecios.has(v.id) ? '' : ' checked'}> Solo el total, sin precios por partida</label>`);
  $('#solo-total').onchange = e => { conPrecios[e.target.checked ? 'delete' : 'add'](v.id); };
}
function botonesPapel(nota, armarlo, opcion = '') {
  const caja = $('#papel');
  const prueba = new File([''], 'x.pdf', { type: 'application/pdf' });
  caja.innerHTML = `${opcion}<div class="fila"><button data-d="pdf">PDF</button><button data-d="word">Word</button>
    ${navigator.canShare?.({ files: [prueba] }) ? '<button data-d="compartir">Compartir PDF</button>' : ''}</div>
    ${nota ? `<p class="nota">${nota}</p>` : ''}`;
  caja.onclick = async e => {
    const b = e.target.closest('button');
    if (!b) return;
    b.disabled = true;
    try {
      await editor?.guardarYa?.();
      const empresa = D.todo('empresa')[0]?.datos;
      if (!empresa) throw new Error('Faltan los datos del membrete. Actualiza la app con internet.');
      const doc = await armarlo(empresa);
      const archivo = await (b.dataset.d === 'word' ? aWord : aPdf)(doc);
      if (b.dataset.d === 'compartir') await navigator.share({ files: [archivo], title: doc.nombre }).catch(x => { if (x.name !== 'AbortError') throw x; });
      else { descargar(archivo); avisar('Descargada'); }
    } catch (x) { avisar(x.message, true); }
    b.disabled = false;
  };
}

const SIGUIENTE = {
  Cotizado: [['Enviado', 'Marcar enviada', 'pri'], ['Aprobado', 'El cliente aprobó'], ['Rechazado', 'El cliente rechazó']],
  Enviado: [['Aprobado', 'El cliente aprobó', 'pri'], ['Rechazado', 'El cliente rechazó'], ['Cotizado', 'Deshacer envío']],
  Rechazado: [['Cotizado', 'Reabrir']],
  Aprobado: [['En ejecución', 'Iniciar trabajo', 'pri']],
  'En ejecución': [['Finalizado', 'Finalizar trabajo', 'pri']],
  Finalizado: [['En ejecución', 'Reabrir trabajo']],
};
function accionesEstado(c, v, vs) {
  const caja = $('#acciones'), b = [];
  if (esGerencia()) for (const [e, t, k = ''] of SIGUIENTE[c.estado] || []) b.push(`<button class="${k}" data-estado="${e}">${t}</button>`);
  if (vs[0]?.estado === 'aprobada' && !['Finalizado', 'Histórico'].includes(c.estado)) b.push('<button data-nueva>Hacer versión nueva</button>');
  caja.innerHTML = b.join('');
  caja.onclick = async e => {
    const bt = e.target.closest('button');
    if (!bt) return;
    let texto;
    if (bt.dataset.estado === 'Rechazado') {
      const r = await preguntar({ titulo: 'Cotización rechazada', campo: 'Motivo del rechazo',
        botones: [{ valor: '', texto: 'Cancelar' }, { valor: 'si', texto: 'Guardar', clase: 'pri' }] });
      if (!r?.texto) return;
      texto = r.texto;
    }
    enLinea(bt, async () => {
      if (bt.dataset.estado) {
        await D.accionEnLinea(sb => sb.from('cotizaciones').update({ estado: bt.dataset.estado, ...(texto ? { motivo_rechazo: texto } : {}) })
          .eq('id', c.id).eq('estado', c.estado).select());
      } else {
        elegida[c.id] = await D.accionEnLinea(sb => sb.rpc('nueva_version', { p_version: vs[0].id }));
      }
    });
  };
}
async function enLinea(boton, f, listo = 'Listo') {
  boton.disabled = true;
  try { await f(); avisar(listo); dibujar(); }
  catch (e) { avisar(e.message, true); boton.disabled = false; if (!editor) dibujar(); }
}

function resumenCostos(ps) {
  const con = ps.filter(p => p.costo_unitario != null);
  if (!esGerencia() || !con.length) return '';
  const costo = con.reduce((a, p) => a + red(p.cantidad * p.costo_unitario), 0);
  const venta = con.reduce((a, p) => a + red(p.cantidad * p.precio_unitario), 0);
  return `<div class="entre"><span>Costo${con.length < ps.length ? ` (${con.length} de ${ps.length} partidas)` : ''}</span><span>${Q(costo)}</span></div>
    <div class="entre"><span>Ganancia</span><span>${Q(venta - costo)}${costo ? ` · ${red((venta / costo - 1) * 100, 1)} %` : ''}</span></div>`;
}
function totales(ps, iva) {
  const sub = red(ps.reduce((a, p) => a + red(p.cantidad * p.precio_unitario), 0)), t = totalVersion(ps, iva);
  return `${resumenCostos(ps)}${iva === 'se_suma' ? `<div class="entre"><span>Subtotal</span><span>${Q(sub)}</span></div>
    <div class="entre"><span>IVA 12 %</span><span>${Q(t - sub)}</span></div>` : ''}
    <div class="entre total"><span>Total${iva === 'incluido' ? ' con IVA' : ''}</span><span>${Q(t)}</span></div>`;
}

function verVersion(cot, v) {
  const c = v.contenido || {}, ps = conCostos(v);
  const parrafo = (t, x) => x ? `<h3>${t}</h3><p class="texto">${esc(x)}</p>` : '';
  $('#cuerpo').innerHTML = `${v.estado === 'en_revision' ? '<p class="nota">Gerencia la está revisando. Mientras tanto no se puede editar.</p>' : ''}${cajaSolar(cot, v, Number(v.total), false)}
    ${parrafo('Objetivo', c.objetivo)}${parrafo('Alcance', c.alcance)}
    <h3>Partidas</h3>${ps.map(p => `<div class="linea"><div class="entre"><b>${esc(p.descripcion)}</b><span>${Q(red(p.cantidad * p.precio_unitario))}</span></div>${p.detalle ? `<small>${esc(p.detalle)}</small><br>` : ''}
      <small>${esc(`${Number(p.cantidad)} ${p.unidad || ''}`.trim())} × ${Q(p.precio_unitario)}${p.costo_unitario != null ? ` · costo ${Q(p.costo_unitario)}` : ''}</small></div>`).join('')}
    <div class="totales">${totales(ps, v.iva)}</div>
    <dl><dt>IVA</dt><dd>${IVA[v.iva]}</dd><dt>Materiales</dt><dd>${v.materiales_incluidos ? 'Incluidos' : 'No incluidos'}</dd>
    <dt>Forma de pago</dt><dd>${esc(v.forma_pago || '—')}</dd><dt>Entrega</dt><dd>${esc(v.plazo_entrega || '—')}</dd>
    <dt>Validez</dt><dd>${v.validez_dias} días</dd><dt>Firma</dt><dd>${esc(usuario(v.firma_id) || '—')}</dd>
    ${v.aprobado_en ? `<dt>Aprobó</dt><dd>${esc(usuario(v.aprobado_por))} · ${fecha(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guatemala' }).format(new Date(v.aprobado_en)))}</dd>` : ''}</dl>
    ${parrafo('Observaciones', c.observaciones)}`;
}

function editarVersion(c, v) {
  const x = v.contenido || {};
  const ps = conCostos(v);
  if (!ps.length) ps.push({ id: uuid(), descripcion: '', cantidad: 1, unidad: '', precio_unitario: 0 });
  const ger = esGerencia();
  $('#cuerpo').innerHTML = `${cajaSolar(c, v, totalVersion(ps, v.iva), true)}<form id="ev">
    ${area('objetivo', 'Objetivo', x.objetivo)}${area('alcance', 'Alcance (una actividad por línea)', x.alcance, 'rows="5"')}
    <h3>Partidas</h3><div id="ps"></div><button type="button" id="mas">+ Agregar partida</button>
    ${lista('iva', 'IVA', Object.entries(IVA), v.iva || (c.tipo === 'solar' ? 'incluido' : 'no_aplica'))}<div class="totales" id="tot"></div>
    <label class="marca-check"><input type="checkbox" name="materiales_incluidos"${v.materiales_incluidos ? ' checked' : ''}> Los materiales van incluidos</label>
    ${campo('forma_pago', 'Forma de pago', v.nueva ? PAGO : v.forma_pago)}
    ${campo('plazo_entrega', 'Tiempo de entrega', v.plazo_entrega)}
    ${campo('validez_dias', 'Validez (días)', v.validez_dias ?? 15, 'type="number" min="1" max="365" inputmode="numeric"')}
    ${lista('firma_id', 'Firma', personas(v.firma_id), v.nueva ? D.uno('proyectos', c.proyecto_id)?.responsable_id : v.firma_id)}
    ${area('observaciones', 'Observaciones técnicas', x.observaciones)}
    <p class="nota" id="guardado">Los cambios se guardan solos en este teléfono.</p>
    <div class="fila fin">${ger ? `${v.estado === 'en_revision' ? '<button type="button" data-f="devolver">Devolver</button>' : ''}
      <button type="button" class="pri" data-f="aprobar">Aprobar cotización</button>`
      : '<button type="button" class="pri" data-f="revision">Mandar a revisión</button>'}</div></form>`;
  const f = $('#ev');
  const pintar = () => {
    $('#ps').innerHTML = ps.map((p, i) => `<fieldset class="partida" data-i="${i}"><legend>Partida ${i + 1}</legend>
      <label>Descripción<textarea data-p="descripcion" rows="2">${esc(p.descripcion)}</textarea></label>${p.detalle ? `<small>${esc(p.detalle)}</small>` : ''}
      <div class="tres"><label>Cantidad<input data-p="cantidad" inputmode="decimal" value="${esc(Number(p.cantidad))}"></label>
      <label>Unidad<input data-p="unidad" value="${esc(p.unidad)}"></label>
      <label>Precio unitario<input data-p="precio_unitario" inputmode="decimal" value="${esc(Number(p.precio_unitario))}"></label></div>
      ${ger ? `<div class="tres"><label>Costo sin IVA<input data-p="costo_unitario" inputmode="decimal" value="${p.costo_unitario != null ? esc(Number(p.costo_unitario)) : ''}"></label>
      <label>Ganancia %<input data-p="margen" inputmode="decimal" value="${p.margen != null ? esc(Number(p.margen)) : ''}"></label><span></span></div>` : ''}
      <div class="entre"><button type="button" class="texto-boton" data-quitar>Quitar</button><b data-sub></b></div></fieldset>`).join('');
    sumar();
  };
  const sumar = () => {
    $$('#ps [data-sub]').forEach((s, i) => { s.textContent = Q(red(ps[i].cantidad * ps[i].precio_unitario)); });
    $('#tot').innerHTML = totales(ps, f.elements.iva.value);
  };
  const ed = editor = { ruta: 'cotizacion', id: v.id, rev: v.rev, sucio: false, guardando: Promise.resolve() };
  let reloj;
  const escribir = enviar => {
    const t = n => f.elements[n].value.trim() || null;
    const datos = {
      contenido: { ...x, objetivo: t('objetivo'), alcance: t('alcance'), observaciones: t('observaciones') },
      iva: t('iva'), materiales_incluidos: f.elements.materiales_incluidos.checked, forma_pago: t('forma_pago'),
      plazo_entrega: t('plazo_entrega'), validez_dias: Math.max(1, Math.round(num(t('validez_dias')) || 15)), firma_id: t('firma_id'),
      calculo_solar: v.calculo_solar ?? null, lista_precios_id: v.lista_precios_id ?? null,
    };
    const filas = ps.filter(p => p.descripcion.trim() || p.precio_unitario).map((p, i) => ({
      id: p.id, orden: i, descripcion: p.descripcion.trim() || 'Sin descripción', detalle: p.detalle ?? null,
      cantidad: p.cantidad, unidad: p.unidad || null, precio_unitario: p.precio_unitario,
      ...(ger ? { costo_unitario: p.costo_unitario ?? null, margen: p.margen ?? null } : {}),
    }));
    ed.sucio = false;
    ed.guardando = ed.guardando.then(() => D.guardarVersion({ id: v.id, cotizacion: c.id, rev: ed.rev, datos, partidas: filas, enviar }));
    return ed.guardando;
  };
  ed.guardarYa = async (enviar = false) => {
    clearTimeout(reloj);
    if (ed.sucio || enviar) await escribir(enviar); else await ed.guardando;
  };
  const cambio = () => {
    ed.sucio = true;
    clearTimeout(reloj);
    reloj = setTimeout(async () => { await escribir(false); if (editor === ed) $('#guardado').textContent = 'Guardado en este teléfono.'; }, 700);
  };
  f.oninput = e => {
    const k = e.target.dataset.p;
    if (k) {
      const caja = e.target.closest('fieldset'), p = ps[caja.dataset.i], val = e.target.value;
      if (['descripcion', 'unidad'].includes(k)) p[k] = val;
      else if (['costo_unitario', 'margen'].includes(k)) p[k] = val.trim() === '' ? null : Math.max(0, num(val));
      else p[k] = Math.max(0, num(val));
      if (['costo_unitario', 'margen'].includes(k) && p.costo_unitario != null && p.margen != null) {
        p.precio_unitario = red(p.costo_unitario * (1 + p.margen / 100), 4);
        $('[data-p=precio_unitario]', caja).value = p.precio_unitario;
      } else if (k === 'precio_unitario' && p.costo_unitario) {
        p.margen = red((p.precio_unitario / p.costo_unitario - 1) * 100, 3);
        $('[data-p=margen]', caja).value = p.margen;
      }
    }
    sumar(); cambio();
  };
  f.onsubmit = e => e.preventDefault();
  $('#mas').onclick = () => {
    ps.push({ id: uuid(), descripcion: '', cantidad: 1, unidad: '', precio_unitario: 0 });
    pintar(); $$('#ps textarea').at(-1).focus();
  };
  $('#ps').onclick = e => {
    if (!e.target.matches('[data-quitar]')) return;
    ps.splice(e.target.closest('fieldset').dataset.i, 1);
    if (!ps.length) ps.push({ id: uuid(), descripcion: '', cantidad: 1, unidad: '', precio_unitario: 0 });
    pintar(); cambio();
  };
  $('.fin', f).onclick = async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (totalVersion(ps, f.elements.iva.value) <= 0) return avisar('Falta al menos una partida con precio.', true);
    if (b.dataset.f === 'revision') {
      b.disabled = true;
      await ed.guardarYa(true);
      avisar(estado.enLinea ? 'Mandada a revisión' : 'Se mandará a revisión cuando haya internet');
      return dibujar();
    }
    let comentario;
    if (b.dataset.f === 'devolver') {
      const r = await preguntar({ titulo: 'Devolver al técnico', campo: '¿Qué hay que corregir?',
        botones: [{ valor: '', texto: 'Cancelar' }, { valor: 'si', texto: 'Devolver', clase: 'pri' }] });
      if (!r?.texto) return;
      comentario = r.texto;
    } else {
      const r = await preguntar({ titulo: `¿Aprobar por ${Q(totalVersion(ps, f.elements.iva.value))}?`,
        texto: 'La versión queda cerrada. Para cambiarla después se hace una versión nueva.',
        botones: [{ valor: '', texto: 'Cancelar' }, { valor: 'si', texto: 'Aprobar', clase: 'pri' }] });
      if (!r) return;
    }
    enLinea(b, async () => {
      if (v.nueva) ed.sucio = true;
      await ed.guardarYa();
      await D.sincronizar();
      if (D.pendientesDe(v.id)) throw new Error(estado.enLinea ? 'Tus cambios no han podido subir. Toca el aviso de arriba.' : 'Esto necesita internet.');
      await D.accionEnLinea(sb => sb.from('versiones')
        .update(comentario ? { estado: 'devuelta', comentario_revision: comentario } : { estado: 'aprobada' })
        .eq('id', v.id).eq('rev', ed.rev).select());
    }, comentario ? 'Devuelta al técnico' : 'Cotización aprobada');
  };
  pintar();
}

// Las mismas columnas que la hoja de Drive.
const filasRegistro = () => D.todo('cotizaciones').map(c => {
  const p = D.uno('proyectos', c.proyecto_id), v = vigente(c.id);
  const entregas = c.sufijo ? [] : informes(p.id).map(i => i.fecha_entrega).filter(Boolean).sort();
  return [codigoCot(c), cliente(p), c.titulo, usuario(p.responsable_id) || /Responsable: ([^.\n]+)/.exec(p.notas || '')?.[1] || '', c.fecha_cotizacion, v?.total, v ? (v.materiales_incluidos ? 'Sí' : 'No') : '',
    c.estado, c.fecha_envio, c.fecha_inicio, c.fecha_fin, entregas.at(-1), c.notas];
}).sort((a, b) => a[0].localeCompare(b[0]));

// ---------- Panel ----------
let anio = '';
function panel() {
  const anioDe = c => D.uno('proyectos', c.proyecto_id)?.anio || Number(hoy().slice(0, 4));
  const todas = D.todo('cotizaciones'), anios = [...new Set([Number(hoy().slice(0, 4)), ...todas.map(anioDe)])].sort((a, b) => b - a);
  if (!anios.includes(Number(anio))) anio = anios[0];
  const cs = todas.filter(c => anioDe(c) === Number(anio));
  const suma = x => x.reduce((a, c) => a + Number(monto(c) || 0), 0);
  const cuadro = e => {
    const x = cs.filter(c => c.estado === e);
    return x.length ? `<a class="cuadro" href="#/proyectos" data-ver="${e}"><span>${e}</span><b>${Q(suma(x))}</b><small>${x.length} ${x.length === 1 ? 'cotización' : 'cotizaciones'}</small></a>` : '';
  };
  const rev = D.todo('versiones').filter(v => v.estado === 'en_revision').map(v => D.uno('cotizaciones', v.cotizacion_id)).filter(Boolean);
  const ven = cs.filter(vencida);
  const resp = Map.groupBy ? Map.groupBy(cs, c => D.uno('proyectos', c.proyecto_id)?.responsable_id || '')
    : cs.reduce((m, c) => { const k = D.uno('proyectos', c.proyecto_id)?.responsable_id || ''; return m.set(k, [...(m.get(k) || []), c]); }, new Map());
  vista.innerHTML = `<div class="entre"><h1>Panel</h1><select name="anio" aria-label="Año">${anios.map(a => `<option${a === Number(anio) ? ' selected' : ''}>${a}</option>`).join('')}</select></div>
    <div class="cuadros">${ESTADOS.map(cuadro).join('') || vacio('No hay cotizaciones en este año.')}</div>
    <h2>Por revisar</h2>${rev.map(tarjetaCot).join('') || vacio('Nada pendiente de revisión.')}
    ${ven.length ? `<h2>Vencidas sin respuesta</h2>${ven.map(tarjetaCot).join('')}` : ''}
    ${cs.length ? `<h2>Por responsable</h2><dl>${[...resp].map(([u, x]) => `<dt>${esc(usuario(u) || 'Sin asignar')}</dt><dd>${x.length} · ${Q(suma(x))}</dd>`).join('')}</dl>` : ''}`;
  vista.insertAdjacentHTML('beforeend', `<h2>Administrar</h2><div class="fila"><a class="boton" href="#/precios">Precios solares</a><a class="boton" href="#/usuarios">Usuarios</a><a class="boton" href="#/respaldo">Respaldo y Registro</a></div>`);
  $('[name=anio]').onchange = e => { anio = e.target.value; panel(); };
  $$('[data-ver]').forEach(a => { a.onclick = () => { filtro = { texto: '', estado: a.dataset.ver }; }; });
}

// ---------- Cambios por subir ----------
function pendientes() {
  const nombre = o => {
    if (o.tipo === 'version') { const c = D.uno('cotizaciones', o.cotizacion); return `Cotización ${c ? codigoCot(c) + ' · ' + c.titulo : ''}`; }
    if (o.tabla === 'archivos') return o.tipo === 'quitar' ? 'Quitar una foto' : `Foto de ${D.uno('informes', o.datos.informe_id)?.titulo || 'un informe'}`;
    const x = D.uno(o.tabla, o.id) || o.datos;
    return `${{ clientes: 'Cliente', proyectos: 'Proyecto', cotizaciones: 'Cotización', informes: 'Informe', hallazgos: 'Cotización de un hallazgo' }[o.tabla]} ${x.nombre || x.titulo || ''}`;
  };
  vista.innerHTML = `<h1>Cambios por subir</h1>
    <p class="nota">${estado.ultima ? `Última actualización: ${esc(new Date(estado.ultima).toLocaleString('es-GT', { dateStyle: 'short', timeStyle: 'short' }))}` : ''}
    ${D.cola.length ? '<br>Lo que falta subir existe solo en este teléfono: no cierres tu sesión.' : ''}</p>
    ${estado.error ? `<p class="nota alerta">${esc(estado.error)}</p>` : ''}
    <button id="ya">Subir y actualizar ahora</button>
    ${D.cola.map((o, i) => `<div class="tarjeta"><b>${esc(nombre(o))}</b>
      ${o.conflicto ? `<p>Otra persona la cambió antes de que subiera la tuya. ${o.tipo === 'version'
        ? `La de arriba: ${Q(o.conflicto.total)}, ${VERSION[o.conflicto.estado].toLowerCase()}. La tuya: ${Q(totalVersion(o.partidas, o.datos.iva))}.`
        : o.tipo === 'informe' && o.conflicto.estado === 'final' ? 'La de arriba ya está cerrada.' : ''} ¿Cuál se queda?</p>
        <div class="fila">${!['version', 'informe'].includes(o.tipo) || ['borrador', 'devuelta'].includes(o.conflicto.estado) ? `<button data-h="mia" data-i="${i}">La mía</button>` : ''}
        ${['version', 'informe'].includes(o.tipo) ? `<button data-h="version" data-i="${i}">Las dos: la mía como ${o.tipo === 'informe' ? 'otro informe' : 'versión nueva'}</button>` : ''}
        <button data-h="otra" data-i="${i}">La de arriba</button></div>`
      : o.error ? `<p class="error">${esc(o.error)}</p><div class="fila"><button data-h="otra-vez" data-i="${i}">Reintentar</button>
        <button data-h="quitar" data-i="${i}">Descartar mi cambio</button></div>` : '<p>Esperando internet.</p>'}</div>`).join('')
      || vacio('Todo está arriba.')}`;
  $('#ya').onclick = async e => { e.target.disabled = true; await D.sincronizar(); avisar(estado.enLinea ? 'Actualizado' : 'Sigue sin internet', !estado.enLinea); dibujar(); };
  vista.onclick = async e => {
    const b = e.target.closest('[data-h]');
    if (!b) return;
    const o = D.cola[b.dataset.i];
    if (!o) return dibujar();
    if (b.dataset.h === 'quitar') {
      const r = await preguntar({ titulo: '¿Descartar tu cambio?', texto: 'Se borra de este teléfono y no se puede recuperar.',
        botones: [{ valor: '', texto: 'Cancelar' }, { valor: 'si', texto: 'Descartar' }] });
      if (!r) return;
    }
    await { mia: D.usarLaMia, otra: D.usarLaDelServidor, quitar: D.usarLaDelServidor, version: D.comoVersionNueva, 'otra-vez': D.reintentar }[b.dataset.h](o);
    dibujar();
  };
}

function cuenta() {
  const u = estado.perfil;
  if (estado.sesionVencida) {
    vista.innerHTML = `<h1>Vuelve a entrar</h1><p>Tu sesión venció. Lo que guardaste en este teléfono sigue aquí.</p><form>
      ${campo('correo', 'Correo', u.correo, 'type="email" readonly')}${campo('clave', 'Contraseña', '', 'type="password" autocomplete="current-password" required')}
      <p class="error" role="alert"></p><button class="pri">Entrar</button></form>`;
    $('form', vista).onsubmit = e => { e.preventDefault(); entrarCon(e.target); };
    return;
  }
  const instalada = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  vista.innerHTML = `<h1>${esc(u.nombre)}</h1><dl><dt>Correo</dt><dd>${esc(u.correo)}</dd><dt>Nivel</dt><dd>${esGerencia() ? 'Gerencia' : 'Técnico'}</dd></dl>
    ${instalada ? '' : `<h2>Instala la app</h2><p>Así funciona sin internet y no se pierde lo guardado.</p><ul>
      <li><b>Android:</b> menú ⋮ de Chrome, «Agregar a la pantalla principal».</li>
      <li><b>iPhone:</b> botón Compartir de Safari, «Agregar a inicio».</li></ul>`}
    <button id="salir">Cerrar sesión</button>`;
  $('#salir').onclick = async () => {
    const n = D.cola.length;
    const r = await preguntar({ titulo: '¿Cerrar sesión?',
      texto: n ? `Hay ${n} ${n === 1 ? 'cambio' : 'cambios'} sin subir y se perderán para siempre.` : 'Los datos se borran de este teléfono y siguen en la nube.',
      botones: [{ valor: '', texto: 'Cancelar' }, { valor: 'si', texto: n ? 'Perder cambios y salir' : 'Cerrar sesión' }] });
    if (r) await D.salir();
  };
}

// ---------- Arranque ----------
D.alCambiar((tipo, x) => {
  if (tipo === 'salida') { location.hash = '#/'; return dibujar(); }
  if (!estado.perfil) return;
  if (tipo === 'estado') return pintarBarra();
  if (tipo === 'subido') { if (editor?.id === x.id) editor.rev = x.rev; return; }
  pintarBarra();
  // Mientras alguien escribe no se redibuja la pantalla.
  if (tipo === 'datos' && (editor || $('#dialogo').open || vista.contains(document.activeElement) && document.activeElement.matches('input,textarea,select'))) return;
  if (tipo === 'datos' && /^#\/(nuevo|cuenta)/.test(location.hash)) return;
  const y = scrollY;
  dibujar();
  scrollTo(0, y);
});
addEventListener('hashchange', async () => { vista.onclick = null; await editor?.guardarYa?.(); dibujar(); scrollTo(0, 0); });
addEventListener('pagehide', () => editor?.guardarYa?.());
document.addEventListener('visibilitychange', () => { if (document.hidden) editor?.guardarYa?.(); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
await D.iniciar();
dibujar();
D.sincronizar();
