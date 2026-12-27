// Informe técnico: llenarlo en el campo, con fotos y sin internet, y verlo ya cerrado.
import { $, $$, esc, fecha, hoy, uuid, avisar, campo, area, lista } from './util.js';
import * as D from './datos.js';

export const PRIORIDAD = [['', 'Sin prioridad'], ['alta', 'Alta'], ['media', 'Media'], ['baja', 'Baja']];
export const hallazgosDe = id => D.todo('hallazgos').filter(h => h.informe_id === id).sort((a, b) => a.orden - b.orden);
export const versionDe = i => i.contenido?.version || 1;
export const nombreInforme = i => i.titulo + (versionDe(i) > 1 ? ` · v${versionDe(i)}` : '');
export const periodo = i => !i.fecha_inicio ? '' : !i.fecha_fin || i.fecha_fin === i.fecha_inicio ? fecha(i.fecha_inicio) : `${fecha(i.fecha_inicio)} al ${fecha(i.fecha_fin)}`;

// ---------- Fotos ----------
const LADO = 1600;
// Reduce la foto antes de guardarla. El navegador ya la endereza al abrirla.
export async function reducir(archivo, lado = LADO, calidad = 0.8) {
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => { throw new Error('No se pudo leer una de las fotos.'); });
    const k = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', calidad));
    if (!blob) throw new Error('No se pudo reducir una de las fotos.');
    return { blob, ancho: c.width, alto: c.height };
  } finally { URL.revokeObjectURL(url); }
}
let urls = new Map();
export const soltarFotos = () => { urls.forEach(u => URL.revokeObjectURL(u)); urls = new Map(); };
// Llena los <img data-foto> de una caja, de una en una para no cargar el teléfono.
async function mostrarFotos(caja) {
  for (const img of $$('img[data-foto]:not([src])', caja)) {
    const id = img.dataset.foto;
    if (!urls.has(id)) {
      const b = await D.verFoto(id).catch(() => null);
      if (b) urls.set(id, URL.createObjectURL(b));
    }
    if (!img.isConnected) continue;
    if (urls.has(id)) img.src = urls.get(id);
    else img.replaceWith(Object.assign(document.createElement('p'), { className: 'sin-foto', textContent: D.estado.enLinea ? 'Foto no disponible' : 'Se verá con internet' }));
  }
}

// ---------- Ver un informe cerrado ----------
export function verInforme(caja, i, { cotizar, codigoDe }) {
  const c = i.contenido || {}, hs = hallazgosDe(i.id);
  const parrafo = (t, x) => x ? `<h3>${t}</h3><p class="texto">${esc(x)}</p>` : '';
  caja.innerHTML = `<dl>${periodo(i) ? `<dt>Servicio</dt><dd>${periodo(i)}</dd>` : ''}${c.servicio ? `<dt>Tipo</dt><dd>${esc(c.servicio)}</dd>` : ''}
    ${c.equipos ? `<dt>Equipos</dt><dd>${esc(c.equipos)}</dd>` : ''}<dt>Firma</dt><dd>${esc(D.uno('usuarios', i.firma_id)?.nombre || '—')}</dd></dl>
    ${parrafo('Objetivo', c.objetivo)}${parrafo('Actividades', c.actividades)}
    ${c.mediciones?.length ? `<h3>Mediciones</h3>${c.mediciones.map(m => `<div class="linea entre"><span>${esc([m.punto, m.medida].filter(Boolean).join(' · '))}</span><b>${esc(m.valor)}</b></div>`).join('')}` : ''}
    ${parrafo('Resultados', c.resultados)}
    ${hs.length ? `<h3>Hallazgos</h3>${hs.map(h => `<div class="tarjeta"><b>${esc(h.equipo || 'Hallazgo')}</b><div>${esc(h.descripcion)}</div>
      ${h.accion ? `<small>Acción: ${esc(h.accion)}</small>` : ''}${enlace(h, codigoDe)}</div>`).join('')}` : ''}
    ${parrafo('Recomendaciones', c.recomendaciones)}${parrafo('Conclusión', c.conclusion)}
    ${c.fotos?.length ? `<h3>Fotos</h3><div class="fotos">${c.fotos.map((f, k) => `<figure><img data-foto="${esc(f.id)}" alt="${esc(f.pie || `Foto ${k + 1}`)}">
      <figcaption>${esc([f.grupo, f.pie].filter(Boolean).join('. '))}</figcaption></figure>`).join('')}</div>` : ''}`;
  caja.onclick = e => { const b = e.target.closest('[data-cotizar]'); if (b) { b.disabled = true; cotizar(hs.find(h => h.id === b.dataset.cotizar)); } };
  mostrarFotos(caja);
}
const enlace = (h, codigoDe) => {
  const c = h.cotizacion_id && D.uno('cotizaciones', h.cotizacion_id);
  return `<div class="fila">${c ? `<a class="boton chico" href="#/cotizacion/${c.id}">Cotización ${esc(codigoDe(c))}</a>` : `<button type="button" data-cotizar="${h.id}">Cotizar este hallazgo</button>`}</div>`;
};

// ---------- Llenar un borrador ----------
// Devuelve el editor, con la misma forma que el de cotizaciones.
export function editarInforme(caja, i, { personas, cotizar, codigoDe, cerrar }) {
  const x = i.contenido || {};
  const hs = hallazgosDe(i.id).map(h => ({ ...h }));
  const ms = (x.mediciones || []).map(m => ({ ...m }));
  let fs = (x.fotos || []).map(f => ({ ...f }));
  caja.innerHTML = `<form id="ei">
    ${campo('titulo', 'Trabajo realizado', i.titulo, 'required')}
    <div class="dos">${campo('fecha_inicio', 'Inicio del servicio', i.fecha_inicio, 'type="date"')}${campo('fecha_fin', 'Fin', i.fecha_fin, 'type="date"')}</div>
    ${campo('servicio', 'Tipo de servicio', x.servicio, 'placeholder="Ej. Mantenimiento preventivo"')}
    ${campo('equipos', 'Equipos intervenidos', x.equipos)}
    ${area('objetivo', 'Objetivo', x.objetivo)}
    ${area('actividades', 'Actividades (una por línea; si termina en dos puntos, sale como subtítulo)', x.actividades, 'rows="6"')}
    <h3>Fotos</h3><div id="fotos" class="fotos"></div>
    <label class="boton ancho" id="tomar">Tomar o elegir fotos<input type="file" accept="image/*" multiple></label>
    <h3>Mediciones</h3><div id="ms"></div><button type="button" data-mas="medicion">+ Agregar medición</button>
    <h3>Hallazgos</h3><div id="hs"></div><button type="button" data-mas="hallazgo">+ Agregar hallazgo</button>
    ${area('resultados', 'Resultados', x.resultados)}
    ${area('recomendaciones', 'Recomendaciones (una por línea)', x.recomendaciones)}
    ${area('conclusion', 'Conclusión', x.conclusion)}
    ${lista('firma_id', 'Firma', personas(i.firma_id), i.firma_id)}
    <datalist id="grupos"></datalist>
    <p class="nota" id="guardado">Los cambios se guardan solos en este teléfono.</p>
    <div class="fila fin"><button type="button" class="pri" data-cerrar>Cerrar informe</button></div></form>`;
  const f = $('#ei');

  const pintarFotos = () => {
    $('#fotos').innerHTML = fs.map((p, k) => `<figure data-k="${k}"><img data-foto="${esc(p.id)}" alt="Foto ${k + 1}">
      <label>Equipo o área<input data-f="grupo" list="grupos" value="${esc(p.grupo)}"></label>
      <label>Pie de la foto ${k + 1}<textarea data-f="pie" rows="2">${esc(p.pie)}</textarea></label>
      <div class="entre"><span><button type="button" class="mover" data-mover="-1" aria-label="Mover la foto ${k + 1} antes"${k ? '' : ' disabled'}>↑</button>
      <button type="button" class="mover" data-mover="1" aria-label="Mover la foto ${k + 1} después"${k < fs.length - 1 ? '' : ' disabled'}>↓</button></span>
      <button type="button" class="texto-boton" data-quitar="foto">Quitar</button></div></figure>`).join('');
    pintarGrupos();
    mostrarFotos($('#fotos'));
  };
  const pintarGrupos = () => { $('#grupos').innerHTML = [...new Set(fs.map(p => p.grupo).filter(Boolean))].map(g => `<option value="${esc(g)}">`).join(''); };
  const pintarMediciones = () => {
    $('#ms').innerHTML = ms.map((m, k) => `<fieldset data-k="${k}"><legend>Medición ${k + 1}</legend>
      <label>Equipo o punto<input data-m="punto" value="${esc(m.punto)}"></label>
      <div class="dos"><label>Qué se midió<input data-m="medida" value="${esc(m.medida)}" placeholder="Voltaje L1-L2"></label>
      <label>Lectura<input data-m="valor" value="${esc(m.valor)}" placeholder="482 V"></label></div>
      <button type="button" class="texto-boton" data-quitar="medicion">Quitar</button></fieldset>`).join('');
  };
  const pintarHallazgos = () => {
    $('#hs').innerHTML = hs.map((h, k) => `<fieldset data-k="${k}"><legend>Hallazgo ${k + 1}</legend>
      <label>Equipo<input data-h="equipo" value="${esc(h.equipo)}"></label>
      <label>Qué se encontró<textarea data-h="descripcion" rows="2">${esc(h.descripcion)}</textarea></label>
      <label>Acción recomendada<textarea data-h="accion" rows="2">${esc(h.accion)}</textarea></label>
      <label>Prioridad<select data-h="prioridad">${PRIORIDAD.map(([v, t]) => `<option value="${v}"${v === (h.prioridad || '') ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      ${h.descripcion ? enlace(h, codigoDe) : ''}<button type="button" class="texto-boton" data-quitar="hallazgo">Quitar</button></fieldset>`).join('');
  };

  const ed = { ruta: 'informe', id: i.id, rev: i.rev, sucio: false, guardando: Promise.resolve() };
  let reloj;
  const escribir = () => {
    const t = n => f.elements[n].value.trim() || null;
    const datos = { titulo: t('titulo') || i.titulo, fecha_inicio: t('fecha_inicio'), fecha_fin: t('fecha_fin'), firma_id: t('firma_id'),
      contenido: { ...x, servicio: t('servicio'), equipos: t('equipos'), objetivo: t('objetivo'), actividades: t('actividades'), resultados: t('resultados'),
        recomendaciones: t('recomendaciones'), conclusion: t('conclusion'), mediciones: ms.filter(m => m.punto || m.medida || m.valor), fotos: fs.map(p => ({ ...p })) } };
    const filas = hs.filter(h => h.equipo || h.descripcion || h.accion).map((h, k) => ({
      id: h.id, orden: k, equipo: h.equipo || null, descripcion: h.descripcion || 'Sin descripción', accion: h.accion || null, prioridad: h.prioridad || null }));
    ed.sucio = false;
    ed.guardando = ed.guardando.then(() => D.guardarInforme({ id: i.id, proyecto: i.proyecto_id, rev: ed.rev, datos, hallazgos: filas }));
    return ed.guardando;
  };
  ed.guardarYa = async () => { clearTimeout(reloj); if (ed.sucio) await escribir(); else await ed.guardando; };
  const cambio = () => {
    ed.sucio = true;
    clearTimeout(reloj);
    reloj = setTimeout(async () => { await escribir(); const g = $('#guardado'); if (f.isConnected && g) g.textContent = 'Guardado en este teléfono.'; }, 700);
  };

  f.oninput = e => {
    const { f: kf, m: km, h: kh } = e.target.dataset, k = e.target.closest('[data-k]')?.dataset.k;
    if (e.target.type === 'file') return;
    if (kf) { fs[k][kf] = e.target.value; if (kf === 'grupo') pintarGrupos(); }
    if (km) ms[k][km] = e.target.value;
    if (kh) hs[k][kh] = e.target.value;
    cambio();
  };
  f.onsubmit = e => e.preventDefault();
  $('#tomar input').onchange = async e => {
    const archivos = [...e.target.files], b = $('#tomar'), texto = b.firstChild;
    e.target.value = '';
    b.classList.add('ocupado');
    for (const [k, a] of archivos.entries()) {
      texto.data = `Guardando foto ${k + 1} de ${archivos.length}…`;
      try {
        const { blob } = await reducir(a);
        const id = await D.agregarFoto(blob, { proyecto: i.proyecto_id, informe: i.id });
        fs.push({ id, pie: '', grupo: fs.at(-1)?.grupo || '' });
        // Se guarda en cada foto, por si la app se cierra a medio camino.
        ed.sucio = true;
        await ed.guardarYa();
      } catch (x) { avisar(x.name === 'QuotaExceededError' ? 'No hay espacio en el teléfono para más fotos.' : x.message, true); }
    }
    if (!f.isConnected) return;
    texto.data = 'Tomar o elegir fotos';
    b.classList.remove('ocupado');
    pintarFotos();
  };
  f.onclick = async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const k = Number(b.closest('[data-k]')?.dataset.k);
    if (b.dataset.mas === 'medicion') { ms.push({ punto: ms.at(-1)?.punto || '', medida: '', valor: '' }); pintarMediciones(); $$('#ms [data-m=medida]').at(-1).focus(); }
    if (b.dataset.mas === 'hallazgo') { hs.push({ id: uuid(), equipo: '', descripcion: '', accion: '' }); pintarHallazgos(); $$('#hs [data-h=equipo]').at(-1).focus(); }
    if (b.dataset.mover) { const [p] = fs.splice(k, 1); fs.splice(k + Number(b.dataset.mover), 0, p); pintarFotos(); cambio(); }
    if (b.dataset.quitar === 'medicion') { ms.splice(k, 1); pintarMediciones(); cambio(); }
    if (b.dataset.quitar === 'hallazgo') { hs.splice(k, 1); pintarHallazgos(); cambio(); }
    if (b.dataset.quitar === 'foto') {
      const [p] = fs.splice(k, 1);
      pintarFotos();
      ed.sucio = true;
      await ed.guardarYa();
      // Una foto que viene de la versión anterior sigue siendo de aquella.
      if (D.uno('archivos', p.id)?.informe_id === i.id) await D.quitarFoto(p.id);
    }
    if (b.dataset.cotizar) { b.disabled = true; ed.sucio = true; await ed.guardarYa(); cotizar(hs.find(h => h.id === b.dataset.cotizar)); }
    if (b.hasAttribute('data-cerrar')) cerrar(b, ed);
  };
  pintarFotos(); pintarMediciones(); pintarHallazgos();
  return ed;
}

export const informeNuevo = (p, firma) => ({ titulo: p.nombre, fecha_inicio: hoy(), fecha_fin: hoy(), firma_id: firma, contenido: { version: 1, fotos: [], mediciones: [] } });
