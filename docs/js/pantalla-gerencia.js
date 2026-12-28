// Pantallas de gerencia: precios, usuarios y respaldo.
import { $, $$, esc, Q, num, red, hoy, avisar, preguntar, campo, lista } from './util.js';
import * as D from './datos.js';
import { TARIFAS_BASE, BOS_BASE, CATALOGO, sinConfirmar } from './solar.js';
import { listaVigente, listaCostos } from './pantalla-solar.js';
import { descargar } from './documento.js';
import { hojaExcel } from './xlsx.js';

const cuando = f => new Intl.DateTimeFormat('es-GT', { dateStyle: 'medium', timeZone: 'America/Guatemala' }).format(new Date(f));
const NIVEL = [['tecnico', 'Técnico'], ['gerencia', 'Gerencia']];

// ---------- Precios ----------
const GRUPOS = [
  ['Panel', [['panelU', 'Panel solar, cada uno']]],
  ...[...new Set(CATALOGO.map(m => m[1]))].map(s => [`Inversores de red ${CATALOGO.find(m => m[1] === s)[0]} ${s}`, CATALOGO.filter(m => m[1] === s).map(m => ['inv:' + m[2], `${m[2]}, ${m[3]} kW`])]),
  ['Otros inversores', [['invRed', 'De red fuera del catálogo, por kW'], ['invHib', 'Híbrido, por kW'], ['invOff', 'Off-grid, por kW']]],
  ['Baterías', [['batLfp', 'Litio, por kWh'], ['batPb', 'Plomo-ácido, por kWh']]],
  ['Mano de obra y trámite', [['moWp', 'Instalación, por Wp'], ['moBat', 'Instalación de baterías, global'], ['tramite', 'Trámite de autoproductor'], ['desmontaje', 'Desmontaje, por panel']]],
  ['Estructura', [['rielM', 'Riel de aluminio, por metro'], ['empalme', 'Empalme de riel'], ['grapaMid', 'Grapa intermedia'], ['grapaEnd', 'Grapa final'], ['lfoot', 'L-foot con empaque'],
    ['tornillo', 'Tornillo autorroscante'], ['sellador', 'Sellador'], ['gancho', 'Gancho para teja'], ['triangulo', 'Soporte triangular'], ['taco', 'Taco expansivo o perno'],
    ['soporteSuelo', 'Soporte de suelo'], ['dado', 'Dado de concreto'], ['tierra', 'Terminal de tierra']]],
];
const TARIFAS = [['btss.cf', 'BTSS social: cargo fijo'], ['btss.e', 'BTSS social: energía, por kWh'], ['bts.cf', 'BTS: cargo fijo'], ['bts.e', 'BTS: energía, por kWh'],
  ['btsa.cf', 'BTSA: cargo fijo'], ['btsa.e', 'BTSA: energía, por kWh'], ['btsa.d', 'BTSA: distribución, por kWh'], ['btsa.p', 'BTSA: potencia, por kWh'], ['iva', 'IVA (%)'], ['tasa', 'Tasa municipal (%)'], ['esc', 'Alza anual de la tarifa (%)']];
const leerRuta = (o, k) => k.split('.').reduce((a, x) => a?.[x], o);

export function pantallaPrecios(vista) {
  const l = listaVigente(), c = listaCostos(l), costos = { ...c?.costos }, p = l?.parametros || {};
  const falta = new Set(sinConfirmar(l)), tar = k => leerRuta(p.tar, k) ?? leerRuta(TARIFAS_BASE, k);
  const margen = Number(c?.margen ?? 25);
  const decimal = 'inputmode="decimal" autocomplete="off"';
  vista.innerHTML = `<a class="volver" href="#/panel">‹ Panel</a><h1>Precios solares</h1>
    <p class="nota">${l ? `Lista vigente desde el ${cuando(l.vigente_desde)}.` : 'Todavía no hay una lista publicada.'} Los técnicos ven solo el precio de venta.</p>
    <form id="pr">${campo('margen', 'Ganancia para todos los precios (%)', margen, decimal)}
    ${GRUPOS.map(([t, ks]) => `<details${ks.some(([k]) => falta.has(k)) ? '' : ' data-listo'}><summary>${esc(t)}<small data-cuenta></small></summary>${ks.map(([k, n]) => `<div class="precio" data-k="${esc(k)}">
      <label>${esc(n)}<input name="c:${esc(k)}" ${decimal} value="${costos[k] ?? ''}"></label><small data-venta></small>
      ${k.startsWith('inv:') ? '' : `<label class="marca-check"><input type="checkbox" name="ok:${esc(k)}"${falta.has(k) ? '' : ' checked'}> Es precio real</label>`}</div>`).join('')}
      ${t.startsWith('Inversores') ? '<p class="nota">Un modelo sin costo deja de ofrecerse.</p>' : ''}</details>`).join('')}
    <details data-listo><summary>Tarifas EEGSA y material eléctrico</summary>${campo('bos', 'Material eléctrico (% sobre los equipos)', p.bos ?? BOS_BASE, decimal)}
      ${TARIFAS.map(([k, n]) => campo('t:' + k, n, tar(k), decimal)).join('')}<p class="nota">Tarifas sin IVA, en quetzales.</p></details>
    <button class="pri" id="publicar">Publicar lista nueva</button></form>`;
  const f = $('#pr'), ks = GRUPOS.flatMap(g => g[1].map(x => x[0]));
  const pintar = () => {
    const m = num(f.elements.margen.value);
    $$('.precio', f).forEach(d => { const v = num(f.elements['c:' + d.dataset.k].value); $('[data-venta]', d).textContent = v > 0 ? `Venta ${Q(red(v * (1 + m / 100)))}` : 'Sin precio'; });
    $$('details', f).forEach(d => { const n = $$('[name^="ok:"]:not(:checked)', d).length, x = $('[data-cuenta]', d); if (x) x.textContent = n ? ` · ${n} de ejemplo` : ''; });
  };
  f.oninput = e => {
    if (e.target.name?.startsWith('c:')) { const x = f.elements['ok:' + e.target.name.slice(2)]; if (x) x.checked = true; }
    pintar();
  };
  f.onsubmit = async e => {
    e.preventDefault();
    const nuevos = {}, m = num(f.elements.margen.value), malos = [];
    for (const k of ks) {
      const v = num(f.elements['c:' + k].value);
      if (v > 0) nuevos[k] = v; else if (!k.startsWith('inv:')) malos.push(GRUPOS.flatMap(g => g[1]).find(x => x[0] === k)[1]);
    }
    if (malos.length) return avisar(`Falta el costo de: ${malos.slice(0, 3).join('; ')}${malos.length > 3 ? '…' : '.'}`, true);
    if (!(m >= 0 && m <= 300) || f.elements.margen.value.trim() === '') return avisar('Revisa el porcentaje de ganancia.', true);
    const t = JSON.parse(JSON.stringify({ ...TARIFAS_BASE, ...p.tar }));
    for (const [k] of TARIFAS) {
      const v = f.elements['t:' + k].value.trim();
      if (v === '' || num(v) < 0) return avisar('Hay una tarifa vacía o negativa.', true);
      const r = k.split('.'), u = r.pop();
      r.reduce((a, x) => a[x], t)[u] = num(v);
    }
    const parametros = { ...p, bos: num(f.elements.bos.value), tar: t, ejemplo: ks.filter(k => f.elements['ok:' + k] && !f.elements['ok:' + k].checked) };
    const cambios = [...new Set([...ks, ...Object.keys(costos)])].filter(k => Number(costos[k] ?? 0) !== (nuevos[k] ?? 0)).length;
    const r = await preguntar({ titulo: '¿Publicar la lista nueva?', texto: `${cambios === 1 ? 'Cambia 1 costo' : `Cambian ${cambios} costos`}${m !== margen ? ` y la ganancia pasa de ${margen} % a ${m} %` : ''}. Las cotizaciones aprobadas no se mueven; los borradores usan la lista nueva al abrir su cálculo.`,
      botones: [{ valor: '', texto: 'Cancelar' }, { valor: 'si', texto: 'Publicar', clase: 'pri' }] });
    if (!r) return;
    const b = $('#publicar');
    b.disabled = true;
    try {
      await D.sincronizar();
      if (listaVigente()?.id !== l?.id) throw new Error('Otra persona publicó una lista mientras editabas. Abre de nuevo esta pantalla.');
      await D.accionEnLinea(async sb => {
        const a = await sb.from('listas_costos').insert({ costos: nuevos, margen: m, parametros }).select('id').single();
        return a.error ? a : sb.rpc('publicar_precios', { p_lista_costos: a.data.id });
      });
      avisar('Lista publicada');
      pantallaPrecios(vista);
      scrollTo(0, 0);
    } catch (x) { avisar(x.message, true); b.disabled = false; }
  };
  pintar();
  return { ruta: 'precios' };
}

// ---------- Usuarios ----------
export function pantallaUsuarios(vista) {
  const us = D.todo('usuarios').sort((a, b) => b.activo - a.activo || a.nombre.localeCompare(b.nombre));
  vista.innerHTML = `<a class="volver" href="#/panel">‹ Panel</a><h1>Usuarios</h1><div id="enlace"></div>
    <details id="nueva"><summary>+ Invitar a alguien</summary><form>${campo('nombre', 'Nombre', '', 'required')}${campo('correo', 'Correo', '', 'type="email" required autocomplete="off"')}
      ${campo('cargo', 'Cargo, como sale en la firma', '')}${lista('nivel', 'Nivel', NIVEL, 'tecnico')}<button class="pri">Crear enlace</button></form></details>
    ${us.map(u => `<details class="tarjeta" data-id="${u.id}"><summary>${esc(u.nombre)}<br><small>${esc(u.correo)} · ${u.nivel === 'gerencia' ? 'Gerencia' : 'Técnico'}${u.activo ? '' : ' · Desactivado'}</small></summary>
      <form>${campo('nombre', 'Nombre', u.nombre, 'required')}${campo('cargo', 'Cargo, como sale en la firma', u.cargo)}${campo('telefono', 'Teléfono', u.telefono, 'type="tel"')}
      ${lista('nivel', 'Nivel', NIVEL, u.nivel)}<label class="marca-check"><input type="checkbox" name="activo"${u.activo ? ' checked' : ''}> Puede entrar a la app</label>
      <div class="fila fin"><button type="button" data-clave>Enlace para contraseña nueva</button><button class="pri">Guardar</button></div></form></details>`).join('')}`;
  const pedir = async (b, datos) => {
    b.disabled = true;
    try {
      const r = await D.accionEnLinea(async sb => {
        const { data, error } = await sb.functions.invoke('invitar', { body: datos });
        if (!error) return { data };
        const m = await error.context?.json?.().catch(() => null);
        if (!m && !error.context?.status) throw error;
        return { error: { message: m?.error || 'No se pudo crear el enlace.' }, status: 400 };
      });
      const url = `${location.origin}${location.pathname}#/invitacion/${r.tipo}/${r.token}`, texto = `Hola, ${r.nombre}. Con este enlace entras a la app de EGR y eliges tu contraseña. Vence en una hora:\n${url}`;
      pantallaUsuarios(vista);
      $('#enlace').innerHTML = `<div class="tarjeta"><h3>Enlace para ${esc(r.nombre)}</h3><p>Es personal, sirve una sola vez y vence en una hora. Mándalo solo a esa persona.</p>
        <label>Mensaje<textarea rows="5" readonly>${esc(texto)}</textarea></label><div class="fila"><button type="button" class="pri" data-copiar>Copiar mensaje</button>${navigator.share ? '<button type="button" data-compartir>Compartir</button>' : ''}</div></div>`;
      $('[data-copiar]').onclick = () => navigator.clipboard.writeText(texto).then(() => avisar('Copiado'), () => { $('#enlace textarea').select(); avisar('Cópialo del cuadro', true); });
      if (navigator.share) $('[data-compartir]').onclick = () => navigator.share({ text: texto }).catch(() => {});
      scrollTo(0, 0);
    } catch (x) { avisar(x.message, true); b.disabled = false; }
  };
  $('#nueva form').onsubmit = e => {
    e.preventDefault();
    const v = n => e.target.elements[n].value.trim();
    pedir($('button', e.target), { nombre: v('nombre'), correo: v('correo').toLowerCase(), cargo: v('cargo'), nivel: v('nivel') });
  };
  $$('details[data-id]').forEach(d => {
    const u = us.find(x => x.id === d.dataset.id), f = $('form', d);
    $('[data-clave]', d).onclick = e => pedir(e.target, { id: u.id });
    f.onsubmit = async e => {
      e.preventDefault();
      const datos = { nombre: f.elements.nombre.value.trim(), cargo: f.elements.cargo.value.trim() || null, telefono: f.elements.telefono.value.trim() || null, nivel: f.elements.nivel.value, activo: f.elements.activo.checked };
      const b = $('button.pri', f);
      b.disabled = true;
      try { await D.accionEnLinea(sb => sb.from('usuarios').update(datos).eq('id', u.id).select()); avisar('Guardado'); if (D.estado.perfil?.nivel === 'gerencia') pantallaUsuarios(vista); else location.hash = '#/'; }
      catch (x) { avisar(x.message, true); b.disabled = false; }
    };
  });
  return { ruta: 'usuarios' };
}

// ---------- Respaldo y Registro ----------
const ultimoRespaldo = () => D.todo('empresa')[0]?.datos?.respaldo_en;
export const faltaRespaldo = () => { const u = ultimoRespaldo(); return D.todo('proyectos').length > 0 && (!u || Date.now() - Date.parse(u) > 7 * 86400000); };

export function pantallaRespaldo(vista, filasRegistro) {
  const u = ultimoRespaldo(), fotos = D.todo('archivos'), mb = fotos.reduce((a, x) => a + Number(x.bytes || 0), 0) / 1e6;
  vista.innerHTML = `<a class="volver" href="#/panel">‹ Panel</a><h1>Respaldo y Registro</h1>
    <h2>Respaldo</h2><p>${u ? `El último se descargó el ${cuando(u)}.` : 'Todavía no se ha descargado ninguno.'} Guárdalo en Drive cada semana.</p>
    ${faltaRespaldo() ? '<p class="nota alerta">Hace falta un respaldo: el plan gratis de Supabase no guarda copias.</p>' : ''}
    <button class="pri" id="bajar">Descargar respaldo</button>
    <p class="nota">Lleva todos los datos, también costos y ganancias: no lo compartas con técnicos ni clientes. Las fotos no van en el archivo.</p>
    <h2>Registro de proyectos</h2><button id="excel">Descargar en Excel</button>
    <h2>Espacio para fotos</h2><p>${fotos.length === 1 ? '1 foto' : `${fotos.length} fotos`}, ${red(mb, 1)} MB de 1,000 MB.</p><progress max="1000" value="${mb}" aria-label="Espacio usado"></progress>
    ${mb > 800 ? '<p class="nota alerta">Queda poco espacio para fotos.</p>' : ''}`;
  $('#excel').onclick = () => {
    descargar(hojaExcel(`Registro de proyectos EGR ${hoy()}.xlsx`, 'Registro', [{ t: 'Código', ancho: 17 }, { t: 'Cliente', ancho: 28 }, { t: 'Proyecto', ancho: 48 }, { t: 'Responsable', ancho: 22 },
      { t: 'Fecha cotización', tipo: 'fecha' }, { t: 'Monto cotizado (Q)', tipo: 'monto', ancho: 19 }, { t: 'Materiales incluidos', ancho: 20 }, { t: 'Estado', ancho: 14 }, { t: 'Fecha envío', tipo: 'fecha' },
      { t: 'Fecha inicio', tipo: 'fecha' }, { t: 'Fecha fin', tipo: 'fecha' }, { t: 'Informe entregado', tipo: 'fecha', ancho: 18 }, { t: 'Notas', ancho: 60 }], filasRegistro()));
    avisar('Descargado');
  };
  $('#bajar').onclick = async e => {
    e.target.disabled = true;
    try {
      const tablas = await D.bajarRespaldo();
      descargar(new File([JSON.stringify({ app: 'Cotizaciones EGR', formato: 1, fecha: new Date().toISOString(), tablas })], `Respaldo EGR ${hoy()}.json`, { type: 'application/json' }));
      const em = tablas.empresa[0];
      if (em) await D.accionEnLinea(sb => sb.from('empresa').update({ datos: { ...em.datos, respaldo_en: new Date().toISOString() } }).eq('id', em.id).select());
      avisar(`Respaldo descargado: ${tablas.proyectos.length} ${tablas.proyectos.length === 1 ? 'proyecto' : 'proyectos'}`);
      pantallaRespaldo(vista, filasRegistro);
    } catch (x) { avisar(x.message, true); e.target.disabled = false; }
  };
}
