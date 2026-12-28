// Pantalla del cálculo solar y su resumen dentro de la cotización.
import { $, esc, Q, red, uuid, avisar, preguntar, campo, lista } from './util.js';
import * as D from './datos.js';
import { calcular, configurar, mezclar, ENTRADAS, HSP, PRESETS, TECHO_N, TIPO_N, sinConfirmar } from './solar.js';

const n = (x, d = 0) => Number(x || 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const TARIFAS = { btss: 'BTSS social', bts: 'BTS no social', btsa: 'BTSA autoproductor' };
const ACCIONES = [['ampliacion', 'Ampliarlo'], ['reemplazo', 'Reemplazarlo'], ['baterias', 'Agregarle baterías']];
const cuadro = (t, v, s = '') => `<div class="cuadro"><span>${t}</span><b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`;
const dato = (t, v) => v ? `<dt>${t}</dt><dd>${v}</dd>` : '';

export const listaVigente = () => D.todo('listas_precios').sort((a, b) => b.vigente_desde > a.vigente_desde ? 1 : -1)[0];
export const listaCostos = l => l && D.todo('listas_costos').find(x => x.lista_precios_id === l.id);

// Resumen del cálculo. `total` es el de la cotización, que puede haber cambiado a mano.
export function resumenSolar(r, total) {
  if (!r?.ok) return '';
  const b = r.bat, ahorro = !r.modoBat && r.tipo !== 'offgrid' && r.ahorro > 0;
  const horas = r.modoBat ? r.horas : null;
  return `<div class="cuadros">
    ${r.modoBat ? cuadro('Inversor híbrido', `${n(r.pinv, 1)} kW`) : `${cuadro('Potencia solar', `${n(r.kwpF, 2)} kWp`, `${r.Nf} paneles`)}
      ${cuadro('Inversor', r.invEx ? 'El existente' : `${n(r.pinv, 1)} kW`, esc(r.modelo?.[2] || ''))}
      ${cuadro('Generación', `${n(r.genMes)} kWh/mes`, `${n(r.cob * 100)} % del consumo`)}`}
    ${b?.n ? cuadro('Baterías', `${n(b.eF, 2)} kWh`, `${b.n} × ${esc(b.modulo)}`) : ''}
    ${horas ? cuadro('Respaldo', `≈ ${n(horas, 1)} h`, 'cargas críticas') : ''}
    ${ahorro ? cuadro('Ahorro mensual', Q(r.ahorro), `de ${Q(r.antes)} a ${Q(r.desp)}`) + cuadro('Retorno', `${n(total / (r.ahorro * 12), 1)} años`) : ''}</div>`;
}

export function detalleSolar(r) {
  if (!r?.ok) return '';
  const e = r.est;
  return `<details><summary>Datos eléctricos</summary><dl>
    ${r.modoBat ? '' : dato('Strings', `${esc(r.strTxt)} paneles, ${n(r.vStr)} V máx.`) + dato('MPPT usados', String(r.nMppt))
      + dato('Breaker DC', `${r.dc.brk} A, ${r.dc.vRat}`) + dato('Fusible', esc(r.dc.fus))
      + dato('Cable DC', `${esc(r.dc.cab.t)}, caída ${n(r.dc.cab.drop, 2)} %`) + dato('Tierra DC', r.dc.egc) + dato('DPS DC', esc(r.dc.spd))}
    ${dato('Salida AC', `${r.ac.vac} V, ${n(r.ac.iac, 1)} A`)}${dato('Breaker AC', `${r.ac.brk} A, ${r.ac.polos}`)}
    ${dato('Cable AC', `${esc(r.ac.cab.awg)}, caída ${n(r.ac.cab.drop, 2)} %`)}${dato('Tierra AC', r.ac.egc)}${dato('DPS AC', esc(r.ac.spd))}
    ${r.bp && r.bat?.n ? dato('Breaker de baterías', `${r.bp.brk} A`) + dato('Cable de baterías', `${esc(r.bp.cab.awg)}, caída ${n(r.bp.cab.drop, 2)} %`) : ''}</dl></details>
  ${e ? `<details><summary>Estructura</summary><dl>${dato('Montaje', `${TECHO_N[e.t]}, paneles ${e.port ? 'verticales' : 'horizontales'}`)}
    ${dato('Filas', `${e.filas} (${esc(e.distrib)} paneles)`)}${dato('Medidas', `${n(e.Lmax, 2)} × ${n(e.prof, 2)} m`)}
    ${dato('Peso', `${n(e.peso)} kg, ${n(e.carga, 1)} kg/m²`)}${e.incl ? dato('Inclinación', `${e.ang}°`) : ''}
    ${e.items.map(x => dato(esc(x[0]), String(x[1]))).join('')}</dl></details>` : ''}
  ${r.modoBat || r.tipo === 'offgrid' ? '' : `<details><summary>Energía y tarifa</summary><dl>${dato('Consumo', `${n(r.kwhMes)} kWh/mes`)}
    ${dato('Tarifa actual', TARIFAS[r.ta])}${dato('Solar usada directo', `${n(r.A)} kWh`)}${dato('Inyectada a la red', `${n(r.R)} kWh`)}
    ${dato('Entregada por la red', `${n(r.E)} kWh`)}${dato('Neta facturada', `${n(r.Nn)} kWh`)}${r.cred ? dato('Crédito', `${n(r.cred)} kWh`) : ''}
    ${dato('Ahorro acumulado', Q(r.a25))}</dl></details>`}`;
}

const ruta = (o, k) => k.split('.').reduce((a, x) => a?.[x], o);
function poner(o, k, v) {
  const ks = k.split('.'), ultimo = ks.pop();
  ks.reduce((a, x) => a[x], o)[ultimo] = v;
}

// ctx: { c, v, partidas, titulo, gerencia, datosNuevos, alTerminar }. Devuelve el editor activo.
export function pantallaSolar(vista, ctx) {
  const { c, v, gerencia } = ctx;
  const s = mezclar(ENTRADAS, v.calculo_solar?.entradas), precios = listaVigente(), costos = gerencia && listaCostos(precios);
  let filas = ctx.partidas, r = null, conf = null, falla = '';
  const datos = { ...ctx.datosNuevos, ...Object.fromEntries(Object.keys(ctx.datosNuevos).filter(k => !v.nueva).map(k => [k, v[k] ?? null])) };
  try { conf = precios && configurar(precios, datos.iva === 'se_suma'); } catch (e) { falla = e.message; }

  // Piezas del formulario: el nombre de cada campo es su ruta dentro de `s`.
  const inp = (k, t, extra = 'inputmode="decimal"') => campo(k, t, ruta(s, k), extra);
  const sel = (k, t, ops) => lista(k, t, ops, ruta(s, k));
  const check = (k, t) => `<label class="marca-check"><input type="checkbox" name="${k}"${ruta(s, k) ? ' checked' : ''}> ${t}</label>`;
  const nums = (...xs) => xs.map(x => [String(x), String(x)]);
  const seccion = (t, x) => `<fieldset><legend>${t}</legend>${x}</fieldset>`;

  function formulario() {
    const ex = s.ex.tiene === 'si', bat = ex && s.ex.accion === 'baterias', conBat = s.tipo !== 'ongrid' || bat, off = s.tipo === 'offgrid' && !bat;
    const recibosEx = ex && s.modo === 'directo';
    $('#fs').innerHTML = seccion('Sistema', `
        ${sel('ex.tiene', '¿Ya tiene un sistema solar?', [['no', 'No'], ['si', 'Sí']])}
        ${ex ? sel('ex.accion', '¿Qué se va a hacer?', ACCIONES) : ''}
        ${bat ? sel('ex.acople', 'Cómo se agregan', [['ac', 'Acople AC: se queda su inversor'], ['hibrido', 'Cambiar a inversor híbrido']])
          : sel('tipo', 'Tipo de sistema', Object.entries(TIPO_N))}
        ${off || bat ? '' : sel('cob', 'Consumo a cubrir con solar', [50, 70, 80, 90, 100, 110].map(x => [String(x), `${x} %`]))}`)
      + (ex ? seccion('Sistema existente', `
        ${s.ex.inv.map((_, i) => `<div class="tres">${inp(`ex.inv.${i}.modelo`, 'Inversor', '')}${inp(`ex.inv.${i}.kw`, 'kW')}${inp(`ex.inv.${i}.q`, 'Cantidad')}</div>`).join('')}
        <button type="button" data-mas="inv">+ Inversor</button>
        ${s.ex.pan.map((_, i) => `<div class="tres">${inp(`ex.pan.${i}.marca`, 'Panel', '')}${inp(`ex.pan.${i}.w`, 'W')}${inp(`ex.pan.${i}.q`, 'Cantidad')}</div>`).join('')}
        <button type="button" data-mas="pan">+ Panel</button>
        ${inp('ex.anos', 'Antigüedad (años)')}${check('ex.bat.tiene', 'Tiene baterías')}
        ${s.ex.bat.tiene ? `<div class="tres">${sel('ex.bat.tec', 'Tecnología', [['lfp', 'Litio'], ['pb', 'Plomo']])}${inp('ex.bat.kwh', 'kWh')}</div>` : ''}`) : '')
      + seccion('Consumo', `${sel('modo', 'Cómo se calcula', [['directo', 'Con los recibos'], ['cargas', 'Estimando por equipos']])}
        ${recibosEx ? `<p class="nota">Recibos BTSA: energía entregada y recibida de cada mes, en «Lecturas, Resultado».</p>${check('ex.usaApp', 'Tengo la generación de la app del inversor')}
          ${s.ex.ent.map((_, i) => `<div class="tres">${inp(`ex.ent.${i}`, `Mes ${i + 1}: entregada`)}${inp(`ex.rec.${i}`, 'Recibida')}${s.ex.usaApp ? inp(`ex.gen.${i}`, 'Generada') : '<span></span>'}</div>`).join('')}`
        : s.modo === 'directo' ? `<p class="nota">kWh de cada recibo. Se usa el promedio de los meses que llenes.</p><div class="tres">${s.recibos.map((_, i) => inp(`recibos.${i}`, `Mes ${i + 1}`)).join('')}</div>`
        : `${s.cargas.map((x, i) => `<div class="carga"><div class="entre"><b>${esc(x.n)}</b><button type="button" class="texto-boton" data-quita="${i}">Quitar</button></div>
            <div class="tres">${inp(`cargas.${i}.w`, 'W')}${inp(`cargas.${i}.q`, 'Cantidad')}${inp(`cargas.${i}.h`, 'Horas al día')}</div>
            <div class="fila">${check(`cargas.${i}.motor`, 'Tiene motor')}${check(`cargas.${i}.crit`, 'Necesita respaldo')}</div></div>`).join('')}
          <label>Agregar equipo<select id="equipo"><option value="">Elige…</option>${PRESETS.map((p, i) => `<option value="${i}">${esc(p[0])}</option>`).join('')}<option value="otro">Otro…</option></select></label>`}
        ${ex ? '' : sel('tarifa', 'Tarifa actual', [['auto', 'Automática: social hasta 300 kWh'], ['btss', 'BTSS, social'], ['bts', 'BTS, no social']])}
        ${inp('crec', 'Crecimiento previsto del consumo (%)')}`)
      + (conBat ? seccion('Baterías y respaldo', `${sel('bat.tec', 'Tecnología', [['lfp', 'Litio LiFePO4'], ['pb', 'Plomo-ácido o gel']])}
        ${off ? sel('bat.autD', 'Días de autonomía', nums(1, 1.5, 2, 3)) : sel('bat.autH', 'Horas de respaldo', nums(2, 4, 6, 8, 12, 24))}
        ${s.modo === 'cargas' ? '<p class="nota">La potencia se toma de los equipos marcados arriba.</p>' : `${off ? '' : sel('bat.crit', 'Consumo que necesita respaldo', [20, 30, 40, 50, 60, 75, 100].map(x => [String(x), `${x} %`]))}
          ${inp('bat.pcrit', 'Potencia encendida a la vez (W)')}${inp('bat.motor', 'Motor más grande (W)')}`}
        ${sel('bat.v', 'Voltaje del banco', [['auto', 'Automático'], ...nums(12, 24, 48).map(([k, t]) => [k, `${t} V`])])}`) : '')
      + seccion('Sitio', `${sel('sitio.depto', 'Departamento', Object.keys(HSP).map(k => [k, k]))}${inp('sitio.hsp', 'Horas de sol pico al día')}
        ${sel('sitio.servicio', 'Servicio eléctrico', [['120/240', 'Monofásico 120/240 V'], ['208', 'Trifásico 120/208 V']])}
        ${sel('sitio.sombra', 'Sombra', [['0', 'Sin sombra'], ['10', 'Parcial: −10 %'], ['20', 'Fuerte: −20 %']])}
        <div class="tres">${bat ? '' : inp('sitio.distDC', 'Paneles a inversor (m)')}${inp('sitio.distAC', 'Inversor a tablero (m)')}${conBat ? inp('sitio.distBat', 'Baterías a inversor (m)') : ''}</div>`)
      + (bat ? '' : seccion('Techo', `${sel('sitio.techo', 'Montaje', Object.entries(TECHO_N))}
        ${sel('sitio.orient', 'Paneles', [['portrait', 'Verticales'], ['landscape', 'Horizontales']])}
        ${sel('sitio.filas', 'Filas', [['auto', 'Automático'], ...nums(1, 2, 3, 4, 5, 6)])}
        ${['losa', 'suelo'].includes(s.sitio.techo) ? sel('sitio.incl', 'Inclinación', nums(10, 15, 20, 25, 30).map(([k]) => [k, `${k}°`])) : ''}
        <div class="tres">${inp('sitio.largoT', 'Largo útil (m)')}${inp('sitio.anchoT', 'Ancho útil (m)')}</div>
        <p class="nota">Opcional. El largo va en la dirección de las filas.</p>`));
  }

  function resultado() {
    r = conf ? calcular(s, conf) : null;
    const suma = r?.ok ? r.L.reduce((a, l) => a + l[2], 0) : 0, costo = costos ? suma / (1 + costos.margen / 100) : 0;
    $('#res').innerHTML = `<h2>Resultado</h2>${!precios ? '<p class="nota alerta">Gerencia todavía no ha publicado la lista de precios solares.</p>'
      : falla ? `<p class="nota alerta">${esc(falla)}</p>`
      : !r.ok ? `<p class="nota">${esc(r.msg || 'Falta el consumo.')}</p>`
      : `${sinConfirmar(precios).length ? '<p class="nota alerta">La lista todavía tiene precios de ejemplo. Gerencia debe confirmarlos antes de enviar esta cotización.</p>' : ''}${r.warn.map(x => `<p class="nota alerta">${esc(x)}</p>`).join('')}${resumenSolar(r, r.total)}
        ${r.notes.map(x => `<p class="nota">${esc(x)}</p>`).join('')}
        <h3>Partidas</h3>${r.L.map(l => `<div class="linea"><div class="entre"><b>${esc(l[0])}</b><span class="monto">${Q(l[2])}</span></div>${l[1] === 'Global' ? '' : `<small>${esc(l[1])}</small>`}</div>`).join('')}
        <div class="totales">${costos ? `<div class="entre"><span>Costo</span><span>${Q(costo)}</span></div><div class="entre"><span>Ganancia</span><span>${Q(suma - costo)}</span></div>` : ''}
        <div class="entre total"><span>Total</span><span>${Q(r.total)}</span></div></div>${detalleSolar(r)}`}`;
    $('#pasar').disabled = !r?.ok;
  }

  vista.innerHTML = `<a class="volver" href="#/cotizacion/${c.id}">‹ ${esc(ctx.titulo)}</a><h1>Cálculo solar</h1>
    <form id="solar"><div id="fs"></div></form><div id="res"></div>
    <p class="nota" id="guardado">Los cambios se guardan solos en este teléfono.</p>
    <button class="pri ancho" id="pasar">Pasar a la cotización</button>`;
  const ed = { ruta: 'solar', id: v.id, rev: v.rev, sucio: false, guardando: Promise.resolve() };
  let reloj;
  const escribir = () => {
    ed.sucio = false;
    const calculo = JSON.parse(JSON.stringify({ v: 1, entradas: s, resultado: r?.ok ? r : null }));
    const d = { ...datos, contenido: { ...datos.contenido }, calculo_solar: calculo, lista_precios_id: precios?.id ?? null };
    const ps = filas.map(p => ({ id: p.id, orden: p.orden, descripcion: p.descripcion, detalle: p.detalle ?? null, cantidad: p.cantidad,
      unidad: p.unidad ?? null, precio_unitario: p.precio_unitario, ...(gerencia ? { costo_unitario: p.costo_unitario ?? null, margen: p.margen ?? null } : {}) }));
    ed.guardando = ed.guardando.then(() => D.guardarVersion({ id: v.id, cotizacion: c.id, rev: ed.rev, datos: d, partidas: ps }));
    return ed.guardando;
  };
  ed.guardarYa = async () => { clearTimeout(reloj); if (ed.sucio) await escribir(); else await ed.guardando; };
  const cambio = () => {
    resultado();
    ed.sucio = true;
    clearTimeout(reloj);
    reloj = setTimeout(async () => { await escribir(); const g = $('#guardado'); if (g) g.textContent = 'Guardado en este teléfono.'; }, 700);
  };
  const f = $('#solar');
  const redibujar = nombre => { formulario(); if (nombre) f.elements[nombre]?.focus(); };
  f.onsubmit = e => e.preventDefault();
  f.oninput = e => {
    const x = e.target;
    if (x.id === 'equipo') {
      if (!x.value) return;
      const p = PRESETS[x.value] || ['Otro equipo', 100, 1, 0, 0];
      s.cargas.push({ n: p[0], w: p[1], h: p[2], q: 1, motor: !!p[3], crit: !!p[4] });
      redibujar(`cargas.${s.cargas.length - 1}.q`);
      return cambio();
    }
    if (!x.name) return;
    poner(s, x.name, x.type === 'checkbox' ? x.checked : x.value.trim().replace(/,/g, ''));
    if (x.name === 'sitio.depto') { s.sitio.hsp = HSP[x.value]; f.elements['sitio.hsp'].value = s.sitio.hsp; }
    if (x.tagName === 'SELECT' && ['tipo', 'modo', 'ex.tiene', 'ex.accion', 'sitio.techo'].includes(x.name) || ['ex.usaApp', 'ex.bat.tiene'].includes(x.name)) redibujar(x.name);
    cambio();
  };
  f.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.mas) s.ex[b.dataset.mas].push(b.dataset.mas === 'inv' ? { marca: '', modelo: '', kw: '', q: 1 } : { marca: '', w: '', q: '' });
    if (b.dataset.quita) s.cargas.splice(b.dataset.quita, 1);
    redibujar(); cambio();
  };
  $('#pasar').onclick = async () => {
    if (filas.some(p => p.descripcion || p.precio_unitario > 0)) {
      const x = await preguntar({ titulo: '¿Reemplazar las partidas?', texto: 'Las partidas que ya tiene la cotización se cambian por las de este cálculo.',
        botones: [{ valor: '', texto: 'Cancelar' }, { valor: 'si', texto: 'Reemplazar', clase: 'pri' }] });
      if (!x) return;
    }
    filas = r.L.map(([descripcion, detalle, precio, cantidad = 1, unidad = 'global'], orden) => {
      const unitario = red(precio / cantidad, 4);
      return { id: uuid(), orden, descripcion, detalle: detalle === 'Global' ? null : detalle, cantidad, unidad, precio_unitario: cantidad === 1 ? red(unitario) : unitario,
        ...(costos ? { costo_unitario: red(precio / cantidad / (1 + costos.margen / 100), 4), margen: Number(costos.margen) } : {}) };
    });
    const x = datos.contenido ||= {};
    if (!x.objetivo) x.objetivo = objetivo(r, s);
    if (!x.alcance) x.alcance = alcance(r, s);
    datos.materiales_incluidos = true;
    ed.sucio = true;
    await ed.guardarYa();
    avisar('Partidas listas');
    ctx.alTerminar();
  };
  formulario(); resultado();
  return ed;
}

function objetivo(r, s) {
  if (r.modoBat) return `Agregar respaldo con baterías de ${n(r.bat.eF, 2)} kWh e inversor híbrido de ${n(r.pinv, 1)} kW al sistema solar existente.`;
  const que = s.ex.tiene === 'si' ? (s.ex.accion === 'ampliacion' ? 'Ampliar el sistema solar existente con' : 'Reemplazar el sistema solar existente por') : 'Suministrar e instalar';
  return `${que} un sistema solar ${{ ongrid: 'conectado a la red', hibrido: 'híbrido con baterías', offgrid: 'aislado con baterías' }[r.tipo]} de ${n(r.kwpF, 2)} kWp, con una generación estimada de ${n(r.genMes)} kWh al mes.`;
}
function alcance(r, s) {
  return [
    r.acc === 'reemplazo' && 'Desmontaje del sistema existente',
    !r.modoBat && `Suministro e instalación de ${r.Nf} paneles solares con su estructura de montaje`,
    r.invEx ? 'Conexión de los paneles nuevos al inversor existente' : `Suministro e instalación de inversor de ${n(r.pinv, 1)} kW`,
    r.bat?.n && `Suministro e instalación de banco de baterías de ${n(r.bat.eF, 2)} kWh`,
    'Cableado, protecciones, canalización y puesta a tierra',
    'Pruebas y puesta en marcha',
    !r.modoBat && r.tipo !== 'offgrid' && (s.ex.tiene === 'si' ? 'Actualización del trámite de autoproductor' : 'Trámite de usuario autoproductor'),
  ].filter(Boolean).join('\n');
}
