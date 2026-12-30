// Arma la cotización en papel membretado y la entrega en PDF o en Word.
// `armar` produce una sola lista de bloques; `aPdf` y `aWord` la dibujan igual.
import { Q, red, hoy } from './util.js';
import { verFoto } from './datos.js';
import { reducir } from './pantalla-informe.js';
import { TIPO_N, TECHO_N, FICHAS, fichaPanel } from './solar.js';

const AZUL = [31, 56, 100], CELESTE = [220, 230, 241];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fechaLarga = f => { const [a, m, d] = f.split('-').map(Number); return `${d} de ${MESES[m - 1]} de ${a}`; };
const n = (x, d = 0) => Number(x || 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const lineas = t => String(t || '').split('\n').map(x => x.replace(/^\s*[-•*]\s+/, '').trim()).filter(Boolean);
// «**texto**» sale en negrita.
const trozos = t => String(t).split('**').map((texto, i) => ({ texto, negrita: i % 2 === 1 })).filter(x => x.texto);

// d: { codigo, version, cliente, contacto, titulo, partidas, firma, empresa, lista, parametros, soloTotal }
// Con `soloTotal` las partidas salen sin ningún precio y al final va el total del proyecto.
export function armar(d) {
  const v = d.version, c = v.contenido || {}, r = v.calculo_solar?.resultado, b = [];
  const emision = v.aprobado_en ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guatemala' }).format(new Date(v.aprobado_en)) : hoy();
  let seccion = 0;
  const titulo = t => b.push({ t: 'titulo', texto: `${++seccion}. ${t}` });
  const p = (texto, x = {}) => b.push({ t: 'parrafo', texto, ...x });
  p(`Guatemala, ${fechaLarga(emision)}`, { alinear: 'right', junto: true });
  p(`**Cotización ${d.codigo}${v.numero > 1 ? `, versión ${v.numero}` : ''}**`, { alinear: 'right' });
  p('Señores', { junto: true });
  p(`**${d.cliente.toUpperCase()}**`, { junto: true });
  if (d.contacto) p(`Atención: ${d.contacto}`, { junto: true });
  p('Presente');
  p(`**Asunto: ${d.titulo}**`);
  p('Por medio de la presente les enviamos un cordial saludo, y a la vez les hacemos llegar nuestra oferta económica para el siguiente trabajo.', { justificar: true });
  lineas(c.objetivo).forEach(x => p(x, { justificar: true }));

  if (lineas(c.alcance).length) { titulo('Alcance de los trabajos'); b.push({ t: 'lista', items: lineas(c.alcance) }); }
  if (r) { titulo('Sistema propuesto'); b.push({ t: 'datos', filas: datosSistema(r, v.total) }); }
  titulo('Materiales');
  p(v.materiales_incluidos ? 'La oferta **incluye material y mano de obra**.' : 'Los materiales **no están incluidos** en esta oferta.');

  titulo('Oferta económica');
  const unitario = d.partidas.some(x => Number(x.cantidad) !== 1);
  const sub = red(d.partidas.reduce((a, x) => a + red(x.cantidad * x.precio_unitario), 0));
  const cuantos = x => `${n(x.cantidad, Number.isInteger(Number(x.cantidad)) ? 0 : 2)}${x.unidad ? ' ' + x.unidad : ''}`;
  const que = x => x.descripcion + (x.detalle && !unitario ? `. ${x.detalle}` : '');
  if (d.soloTotal) b.push({ t: 'tabla', anchos: unitario ? [0.77, 0.23] : [1], anchoTotal: 0.23, cabeza: unitario ? ['Descripción', 'Cantidad'] : ['Descripción'],
    filas: d.partidas.map(x => unitario ? [que(x), cuantos(x)] : [que(x)]), totales: [[v.iva === 'no_aplica' ? 'TOTAL' : 'TOTAL (incluye IVA)', Q(v.total)]] });
  else b.push({ t: 'tabla', anchos: unitario ? [0.46, 0.16, 0.19, 0.19] : [0.77, 0.23],
    cabeza: unitario ? ['Descripción', 'Cantidad', 'P. unitario', 'Monto'] : ['Descripción', 'Monto'],
    filas: d.partidas.map(x => {
      const m = Q(red(x.cantidad * x.precio_unitario));
      return unitario ? [que(x), cuantos(x), red(x.precio_unitario) === Number(x.precio_unitario) ? Q(x.precio_unitario) : `Q ${n(x.precio_unitario, 4)}`, m] : [que(x), m];
    }),
    totales: v.iva === 'se_suma' ? [['Subtotal', Q(sub)], ['IVA 12 %', Q(v.total - sub)], ['TOTAL', Q(v.total)]]
      : [[v.iva === 'incluido' ? 'TOTAL (incluye IVA)' : 'TOTAL', Q(v.total)]] });

  titulo('Condiciones comerciales');
  b.push({ t: 'lista', items: [
    v.forma_pago && `**Forma de pago:** ${v.forma_pago}.`,
    v.plazo_entrega && `**Tiempo de entrega:** ${v.plazo_entrega}.`,
    `**Precio:** ${{ incluido: 'el monto incluye IVA', se_suma: 'el total incluye IVA', no_aplica: 'el monto no incluye IVA; se adicionará si se requiere factura' }[v.iva]}.`,
    `**Validez de la oferta:** ${v.validez_dias} días calendario a partir de la fecha de emisión.`,
    r && 'Cálculo preliminar, sujeto a visita técnica y a la confirmación de la estructura del techo.',
    r && !r.modoBat && `Producción${r.tipo === 'offgrid' ? '' : ' y ahorro'} con radiación promedio de ${n(r.hsp, 1)} horas de sol pico${r.tipo === 'offgrid' ? '' : ' y tarifas vigentes'}; ${r.tipo === 'offgrid' ? 'puede' : 'pueden'} variar con el clima${r.tipo === 'offgrid' ? '' : ' y los ajustes tarifarios'}.`,
  ].filter(Boolean).map(x => x.replace(/\.\.$/, '.')) });
  if (lineas(c.observaciones).length) { titulo('Observaciones'); b.push({ t: 'lista', items: lineas(c.observaciones) }); }
  b.push({ t: 'firma', despedida: 'Quedamos a sus órdenes para cualquier consulta.', nombre: d.firma?.nombre || '', cargo: d.firma?.cargo || '', empresa: d.empresa.nombre });

  const fichas = r ? fichasTecnicas(r, d.parametros) : [];
  if (fichas.length) {
    b.push({ t: 'salto' }, { t: 'titulo', texto: 'Especificaciones técnicas de los equipos' });
    fichas.forEach(x => b.push({ t: 'subtitulo', texto: x.titulo }, { t: 'datos', filas: x.filas }, ...(x.enlace ? [{ t: 'enlace', texto: 'Ficha técnica del fabricante', url: x.enlace }] : [])));
    p('Datos de las fichas técnicas de los fabricantes; pueden cambiar sin previo aviso.');
  }
  return { bloques: b, borrador: v.estado !== 'aprobada', empresa: d.empresa, nombre: `Cotizacion ${d.codigo} v${v.numero || 1}${d.soloTotal ? '' : ' con precios'}${v.estado === 'aprobada' ? '' : ' BORRADOR'}` };
}

// d: { codigo, informe, orden, version, cliente, lugar, hallazgos, firma, empresa }
export async function armarInforme(d) {
  const i = d.informe, c = i.contenido || {}, b = [], final = i.estado === 'final';
  let seccion = 0, sub = 0;
  const titulo = t => { sub = 0; b.push({ t: 'titulo', texto: `${++seccion}. ${t}` }); };
  const subtitulo = t => b.push({ t: 'subtitulo', texto: `${seccion}.${++sub} ${t}` });
  const p = (texto, x = {}) => b.push({ t: 'parrafo', texto, justificar: true, ...x });
  const parrafos = (t, x) => { if (lineas(x).length) { titulo(t); lineas(x).forEach(y => p(y)); } };
  const ini = i.fecha_inicio, fin = i.fecha_fin && i.fecha_fin !== ini ? i.fecha_fin : null;
  b.push({ t: 'portada', texto: 'INFORME TÉCNICO', bajo: i.titulo });
  b.push({ t: 'datos', fondo: true, filas: [['Proyecto', d.codigo], ['Cliente', d.cliente], d.lugar && ['Lugar', d.lugar], c.servicio && ['Tipo de servicio', c.servicio],
    c.equipos && ['Equipos intervenidos', c.equipos], ini && ['Fecha del servicio', fin ? `Del ${fechaLarga(ini)} al ${fechaLarga(fin)}` : fechaLarga(ini)],
    ['Fecha del informe', fechaLarga(i.fecha_entrega || (final && i.actualizado_en ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guatemala' }).format(new Date(i.actualizado_en)) : hoy()))],
    d.version > 1 && ['Versión', String(d.version)], ['Elaborado por', d.empresa.nombre]].filter(Boolean) });
  parrafos('Objetivo', c.objetivo);
  if (lineas(c.actividades).length) {
    titulo('Actividades realizadas');
    let items = [];
    const soltar = () => { if (items.length) b.push({ t: 'lista', items }); items = []; };
    for (const x of lineas(c.actividades)) if (/:$/.test(x)) { soltar(); subtitulo(x.slice(0, -1)); } else items.push(x);
    soltar();
  }
  if (c.mediciones?.length) {
    titulo('Mediciones');
    b.push({ t: 'tabla', texto: true, anchos: [0.42, 0.33, 0.25], cabeza: ['Equipo o punto', 'Medición', 'Lectura'], filas: c.mediciones.map(m => [m.punto || '', m.medida || '', m.valor || '']), totales: [] });
  }
  if (lineas(c.resultados).length || d.hallazgos.length) {
    titulo(d.hallazgos.length && !lineas(c.resultados).length ? 'Hallazgos' : 'Resultados');
    lineas(c.resultados).forEach(x => p(x));
    if (d.hallazgos.length) {
      const pr = d.hallazgos.some(h => h.prioridad);
      b.push({ t: 'tabla', texto: true, anchos: pr ? [0.07, 0.22, 0.29, 0.28, 0.14] : [0.08, 0.26, 0.34, 0.32], cabeza: ['No.', 'Equipo', 'Hallazgo', 'Acción recomendada', ...(pr ? ['Prioridad'] : [])],
        filas: d.hallazgos.map((h, k) => [String(k + 1), h.equipo || '', h.descripcion, h.accion || '', ...(pr ? [{ alta: 'Alta', media: 'Media', baja: 'Baja' }[h.prioridad] || ''] : [])]), totales: [] });
    }
  }
  if (lineas(c.recomendaciones).length) { titulo('Recomendaciones'); b.push({ t: 'lista', items: lineas(c.recomendaciones) }); }
  parrafos('Conclusión', c.conclusion);
  b.push({ t: 'firma', nombre: d.firma?.nombre || '', cargo: d.firma?.cargo || '', empresa: d.empresa.nombre });
  if (c.fotos?.length) {
    b.push({ t: 'salto' });
    titulo('Registro fotográfico');
    const grupos = new Map();
    for (const f of c.fotos) { const g = (f.grupo || '').trim(); grupos.set(g, [...(grupos.get(g) || []), f]); }
    let k = 0;
    for (const [g, fotos] of grupos) {
      if (grupos.size > 1 || g) subtitulo(g || 'Otras fotos');
      const items = [];
      for (const f of fotos) {
        const blob = await verFoto(f.id).catch(() => null);
        if (!blob) throw new Error('Faltan fotos en este teléfono. Conéctate a internet e intenta otra vez.');
        const x = await reducir(blob, 1000, 0.75);
        const pie = (f.pie || '').trim();
        items.push({ datos: new Uint8Array(await x.blob.arrayBuffer()), ancho: x.ancho, alto: x.alto, pie: `Foto ${++k}.${pie ? ` ${pie}${/[.!?]$/.test(pie) ? '' : '.'}` : ''}` });
      }
      b.push({ t: 'fotos', items });
    }
  }
  return { bloques: b, borrador: !final, marca: 'BORRADOR', empresa: d.empresa,
    nombre: `Informe tecnico ${d.codigo}${d.orden > 1 ? ` No. ${d.orden}` : ''} v${d.version}${final ? '' : ' BORRADOR'}` };
}

function datosSistema(r, total) {
  const ahorro = !r.modoBat && r.tipo !== 'offgrid' && r.ahorro > 0;
  return [
    ['Tipo de sistema', r.modoBat ? 'Baterías para el sistema solar existente' : TIPO_N[r.tipo]],
    !r.modoBat && ['Potencia solar', `${n(r.kwpF, 2)} kWp, ${r.Nf} paneles`],
    ['Inversor', r.invEx ? 'Se usa el inversor existente' : `${n(r.pinv, 1)} kW${r.modelo ? `, ${r.modelo[0]} ${r.modelo[2]}` : ''}`],
    r.bat?.n && ['Baterías', `${n(r.bat.eF, 2)} kWh, ${r.bat.lfp ? 'litio LiFePO4' : 'plomo-ácido'}`],
    r.modoBat && r.horas > 0 && ['Respaldo de cargas críticas', `${n(r.horas, 1)} horas aproximadamente`],
    ['Consumo', `${n(r.kwhMes)} kWh al mes`],
    !r.modoBat && ['Generación estimada', `${n(r.genMes)} kWh al mes`],
    r.est && ['Montaje', `${TECHO_N[r.est.t]}, ${n(r.est.huella, 1)} m²`],
    ahorro && ['Factura mensual estimada', `${Q(r.antes)} hoy; ${Q(r.desp)} con el sistema`],
    ahorro && ['Ahorro mensual estimado', Q(r.ahorro)],
    ahorro && ['Retorno de la inversión', `${n(total / (r.ahorro * 12), 1)} años`],
  ].filter(Boolean);
}
function fichasTecnicas(r, parametros) {
  const x = [];
  if (!r.modoBat) {
    const p = fichaPanel(parametros);
    x.push({ titulo: 'Panel solar', enlace: p.link, filas: [['Marca y modelo', p.modelo], p.tec && ['Tecnología', p.tec], ['Potencia máxima', `${p.wp} W`],
      p.eff && ['Eficiencia', `${p.eff} %`], ['Voltaje en circuito abierto', `${p.voc} V`], ['Corriente de cortocircuito', `${p.isc} A`],
      ['Voltaje y corriente a máxima potencia', `${p.vmp} V, ${p.imp} A`], ['Dimensiones y peso', `${n(p.largo * 1000)} × ${n(p.ancho * 1000)} mm, ${p.peso} kg`],
      ['Cantidad', `${r.Nf} paneles`]].filter(Boolean) });
  }
  if (r.modelo) {
    const [marca, serie, modelo, kw, mppt, amp] = r.modelo, s = { ...FICHAS[serie], ...FICHAS[modelo] };
    x.push({ titulo: 'Inversor', enlace: s.link, filas: [['Marca y modelo', `${marca} ${modelo}`], ['Potencia nominal', `${kw} kW`], ['Seguidores MPPT', `${mppt}, hasta ${amp} A cada uno`],
      s.vmax && ['Voltaje máximo de entrada', `${s.vmax} V`], s.mppt && ['Rango MPPT', s.mppt], s.eff && ['Eficiencia máxima', s.eff], s.ip && ['Protección', s.ip], s.peso && ['Peso', s.peso],
      ['Salida', `${r.ac.vac} V, ${n(r.ac.iac, 1)} A`]].filter(Boolean) });
  }
  return x;
}

// ---------- Carga de bibliotecas (solo al generar) ----------
const cargadas = {};
const cargar = src => cargadas[src] ??= new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = src; s.onload = ok; s.onerror = () => { delete cargadas[src]; no(new Error('No se pudo cargar el generador. Abre la app con internet una vez.')); };
  document.head.append(s);
});
const membrete = () => fetch('img/membrete.png').then(r => r.arrayBuffer()).then(b => new Uint8Array(b));

// ---------- PDF (carta, medidas en mm) ----------
const HOJA = { ancho: 215.9, alto: 279.4, izq: 30, der: 185.9, arriba: 58, abajo: 248 };
const ANCHO = HOJA.der - HOJA.izq, PT = 0.3528;
// Las fuentes propias del PDF solo traen letras latinas.
const latino = t => String(t).replace(/≈\s*/g, 'aprox. ').replace(/[−‑]/g, '-').replace(/≤/g, 'hasta').replace(/≥/g, 'desde')
  .replace(/[^\n\u0020-\u007e\u00a0-\u00ff–—‘’“”•…€]/g, '');

// Cada foto cabe en 70 × 48 mm, tres filas por hoja, sin deformarse.
const medidaFoto = x => { const k = Math.min(70 / x.ancho, 48 / x.alto); return [x.ancho * k, x.alto * k]; };

export async function aPdf(doc) {
  await cargar('vendor/jspdf-4.2.1.js');
  const logo = await membrete();
  const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'letter', compress: true });
  pdf.setProperties({ title: doc.nombre, author: doc.empresa.nombre });
  let y = HOJA.arriba;
  const fuente = (tam, negrita = false, color = [0, 0, 0]) => { pdf.setFont('times', negrita ? 'bold' : 'normal'); pdf.setFontSize(tam); pdf.setTextColor(...color); };
  const pagina = () => { pdf.addPage(); y = HOJA.arriba; };
  const caber = alto => { if (y + alto > HOJA.abajo) pagina(); };

  // Ancho sin ajuste entre letras, que es como el PDF las dibuja.
  const medir = t => [...t].reduce((a, ch) => a + pdf.getTextWidth(ch), 0);

  // Texto con negritas: se parte en palabras para medir, alinear y justificar.
  function partir(texto, ancho, tam) {
    const filas = [[]]; let usado = 0;
    for (const z of trozos(latino(texto))) for (const pieza of z.texto.split(/(\s+)/)) {
      if (!pieza) continue;
      fuente(tam, z.negrita);
      const w = medir(pieza), espacio = /^\s+$/.test(pieza);
      if (!espacio && usado + w > ancho && filas.at(-1).length) {
        // Se devuelve lo que va pegado a la palabra (por ejemplo, el paréntesis antes de una negrita).
        const fila = filas.at(-1), pegado = [];
        while (fila.length > 1 && !fila.at(-1).espacio) pegado.unshift(fila.pop());
        if (fila.length === 1 && !fila[0].espacio && pegado.length) { fila.push(...pegado); pegado.length = 0; }
        while (fila.at(-1)?.espacio) fila.pop();
        filas.push(pegado); usado = pegado.reduce((a, q) => a + q.w, 0);
      }
      if (espacio && !filas.at(-1).length) continue;
      filas.at(-1).push({ pieza: espacio ? ' ' : pieza, w: espacio ? medir(' ') : w, negrita: z.negrita, espacio });
      usado += filas.at(-1).at(-1).w;
    }
    while (filas.at(-1).at(-1)?.espacio) filas.at(-1).pop();
    return filas.filter(f => f.length);
  }
  function escribir(filas, x, ancho, tam, { alinear, justificar, color, saltar = true } = {}) {
    const alto = tam * PT * 1.17;
    filas.forEach((fila, i) => {
      if (saltar) caber(alto);
      const w = fila.reduce((a, q) => a + q.w, 0), huecos = fila.filter(q => q.espacio).length;
      const extra = justificar && i < filas.length - 1 && huecos ? (ancho - w) / huecos : 0;
      let cx = x + (alinear === 'right' ? ancho - w : alinear === 'center' ? (ancho - w) / 2 : 0);
      for (const q of fila) {
        if (!q.espacio) { fuente(tam, q.negrita, color); pdf.text(q.pieza, cx, y + tam * PT * 0.9); }
        cx += q.w + (q.espacio ? extra : 0);
      }
      y += alto;
    });
  }
  function fila(celdas, anchos, { tam = 11, negrita = false, fondo, fondos = [], color, alineado = [] } = {}) {
    const m = 1.8, xs = anchos.map((_, i) => HOJA.izq + anchos.slice(0, i).reduce((a, b) => a + b, 0) * ANCHO);
    const textos = celdas.map((c, i) => partir(negrita ? `**${c}**` : c, anchos[i] * ANCHO - 2 * m, tam));
    const alto = Math.max(1, ...textos.map(t => t.length)) * tam * PT * 1.17 + 2.4;
    caber(alto);
    const y0 = y;
    celdas.forEach((_, i) => {
      const w = anchos[i] * ANCHO;
      pdf.setDrawColor(130); pdf.setLineWidth(0.2);
      const relleno = fondos[i] || fondo;
      if (relleno) { pdf.setFillColor(...relleno); pdf.rect(xs[i], y0, w, alto, 'FD'); } else pdf.rect(xs[i], y0, w, alto);
      y = y0 + 1.2;
      escribir(textos[i], xs[i] + m, w - 2 * m, tam, { alinear: alineado[i], color, saltar: false });
    });
    y = y0 + alto;
  }

  doc.bloques.forEach((b, i) => {
    if (b.t === 'parrafo') { escribir(partir(b.texto, ANCHO, 11), HOJA.izq, ANCHO, 11, b); y += b.junto ? 0.5 : 3; }
    if (b.t === 'titulo' || b.t === 'subtitulo') {
      const sig = doc.bloques[i + 1];
      caber(sig?.t === 'fotos' ? 68 : sig?.t === 'subtitulo' ? 28 + (doc.bloques[i + 2]?.t === 'fotos' ? 48 : 0) : sig?.t === 'tabla' ? 32 : 20); y += 1.5;
      escribir(partir(`**${b.texto}**`, ANCHO, b.t === 'titulo' ? 12 : 11), HOJA.izq, ANCHO, b.t === 'titulo' ? 12 : 11, { color: AZUL }); y += 1.5;
    }
    if (b.t === 'lista') {
      for (const item of b.items) {
        const filas = partir(item, ANCHO - 9, 11);
        caber(Math.min(filas.length, 2) * 11 * PT * 1.17);
        fuente(11); pdf.text('•', HOJA.izq + 4, y + 11 * PT * 0.9);
        escribir(filas, HOJA.izq + 9, ANCHO - 9, 11, { justificar: true }); y += 1.2;
      }
      y += 1.8;
    }
    if (b.t === 'datos') { b.filas.forEach(f => fila([`**${f[0]}**`, f[1]], b.fondo ? [0.29, 0.71] : [0.38, 0.62], { tam: 10.5, fondos: b.fondo ? [CELESTE] : [] })); y += 4; }
    if (b.t === 'tabla') {
      const der = b.cabeza.map((_, k) => k && !b.texto ? 'right' : undefined);
      const cabeza = () => fila(b.cabeza, b.anchos, { negrita: true, fondo: AZUL, color: [255, 255, 255], alineado: b.cabeza.map(() => 'center') });
      cabeza();
      b.filas.forEach(f => {
        const alto = Math.max(...f.map((t, k) => partir(t, b.anchos[k] * ANCHO - 3.6, 11).length)) * 11 * PT * 1.17 + 2.4;
        if (y + alto > HOJA.abajo) { pagina(); cabeza(); }
        fila(f, b.anchos, { alineado: der });
      });
      const ult = b.anchoTotal || b.anchos.at(-1);
      caber(b.totales.length * 7);
      b.totales.forEach((f, k) => fila(f, [1 - ult, ult], { negrita: k === b.totales.length - 1, fondo: k === b.totales.length - 1 ? CELESTE : undefined, alineado: ['right', 'right'] }));
      y += 4;
    }
    if (b.t === 'enlace') { caber(6); fuente(10, false, [5, 99, 193]); pdf.textWithLink(b.texto, HOJA.izq, y + 3, { url: b.url }); y += 8; }
    if (b.t === 'portada') {
      escribir(partir(`**${b.texto}**`, ANCHO, 16), HOJA.izq, ANCHO, 16, { alinear: 'center', color: AZUL }); y += 1;
      escribir(partir(`**${b.bajo}**`, ANCHO, 12), HOJA.izq, ANCHO, 12, { alinear: 'center' }); y += 4;
    }
    if (b.t === 'fotos') {
      const w = ANCHO / 2;
      for (let k = 0; k < b.items.length; k += 2) {
        const par = b.items.slice(k, k + 2), pies = par.map(x => partir(x.pie, w - 6, 10));
        const alto = Math.max(...par.map(x => medidaFoto(x)[1])), altoPie = Math.max(...pies.map(x => x.length)) * 10 * PT * 1.17;
        caber(alto + altoPie + 6);
        const y0 = y;
        par.forEach((x, j) => {
          const [fw, fh] = medidaFoto(x), x0 = HOJA.izq + j * w;
          pdf.addImage(x.datos, 'JPEG', x0 + (w - fw) / 2, y0 + alto - fh, fw, fh, undefined, 'FAST');
          y = y0 + alto + 1.5;
          escribir(pies[j], x0 + 3, w - 6, 10, { alinear: 'center', saltar: false });
        });
        y = y0 + alto + altoPie + 6;
      }
    }
    if (b.t === 'firma') {
      if (b.despedida) { caber(46); escribir(partir(b.despedida, ANCHO, 11), HOJA.izq, ANCHO, 11); y += 1; escribir(partir('Atentamente,', ANCHO, 11), HOJA.izq, ANCHO, 11); } else caber(38);
      y += 16;
      pdf.setDrawColor(0); pdf.setLineWidth(0.25); pdf.line(HOJA.ancho / 2 - 30, y, HOJA.ancho / 2 + 30, y); y += 1;
      for (const t of [b.nombre && `**${b.nombre}**`, b.cargo, b.empresa].filter(Boolean)) escribir(partir(t, ANCHO, 11), HOJA.izq, ANCHO, 11, { alinear: 'center' });
    }
    if (b.t === 'salto') pagina();
  });

  const e = doc.empresa, total = pdf.getNumberOfPages();
  for (let k = 1; k <= total; k++) {
    pdf.setPage(k);
    pdf.addImage(logo, 'PNG', 6.7, 4.2, 114.7, 45.2, 'logo', 'FAST');
    fuente(14); e.giro.forEach((t, j) => pdf.text(latino(t), 163, 23 + j * 6, { align: 'center' }));
    if (doc.borrador) { fuente(12, true, [179, 38, 30]); pdf.text(doc.marca || 'BORRADOR SIN APROBAR', 163, 51, { align: 'center' }); }
    pdf.setDrawColor(0); pdf.setLineWidth(0.35); pdf.line(HOJA.izq, 252.5, HOJA.der, 252.5);
    fuente(10); pdf.text(latino(`${e.direccion} Teléfonos: ${e.telefonos}`), HOJA.ancho / 2, 257, { align: 'center' });
    pdf.text(latino(`E-mail: ${e.correos}`), HOJA.ancho / 2, 261.2, { align: 'center' });
    pdf.text(`NIT: ${e.nit}`, HOJA.izq, 265.4); pdf.text(`Página ${k} de ${total}`, HOJA.der, 265.4, { align: 'right' });
  }
  return new File([pdf.output('blob')], doc.nombre + '.pdf', { type: 'application/pdf' });
}

// ---------- Word ----------
export async function aWord(doc) {
  await cargar('vendor/docx-9.21.0.js');
  const D = window.docx, logo = await membrete(), e = doc.empresa;
  const hex = c => c.map(x => x.toString(16).padStart(2, '0')).join('');
  const TIMES = 'Times New Roman', cm = x => Math.round(x * 567), A = D.AlignmentType, UTIL = cm(15.59);
  const letras = (t, x = {}) => trozos(t).map(z => new D.TextRun({ text: z.texto, bold: z.negrita, font: TIMES, size: 22, ...x }));
  const parrafo = (t, x = {}, l = {}) => new D.Paragraph({ children: letras(t, l), spacing: { after: 120 }, ...x });
  const linea = { style: D.BorderStyle.SINGLE, size: 4, color: '828282' }, bordes = { top: linea, bottom: linea, left: linea, right: linea };
  const celda = (t, ancho, { alinear, fondo, color, span, negrita, tam = 22 } = {}) => new D.TableCell({ width: { size: ancho, type: D.WidthType.DXA }, borders: bordes, columnSpan: span,
    margins: { top: 50, bottom: 50, left: 100, right: 100 }, ...(fondo ? { shading: { type: D.ShadingType.CLEAR, fill: hex(fondo), color: 'auto' } } : {}),
    children: [parrafo(negrita ? `**${t}**` : t, { alignment: alinear, spacing: { after: 0 } }, { size: tam, ...(color ? { color: hex(color) } : {}) })] });
  const tabla = (anchos, filas) => new D.Table({ width: { size: UTIL, type: D.WidthType.DXA }, columnWidths: anchos, layout: D.TableLayoutType.FIXED, rows: filas });
  const aire = () => new D.Paragraph({ children: [], spacing: { after: 60 } });

  const hijos = doc.bloques.flatMap(b => {
    if (b.t === 'parrafo') return [parrafo(b.texto, { alignment: b.alinear === 'right' ? A.RIGHT : b.justificar ? A.JUSTIFIED : A.LEFT, spacing: { after: b.junto ? 20 : 160 } })];
    if (b.t === 'titulo' || b.t === 'subtitulo') return [parrafo(`**${b.texto}**`, { heading: b.t === 'titulo' ? D.HeadingLevel.HEADING_1 : D.HeadingLevel.HEADING_2, keepNext: true, spacing: { before: 120, after: 80 } }, { size: b.t === 'titulo' ? 24 : 22, color: hex(AZUL) })];
    if (b.t === 'lista') return b.items.map(x => parrafo(x, { numbering: { reference: 'puntos', level: 0 }, alignment: A.JUSTIFIED, spacing: { after: 60 } }));
    if (b.t === 'datos') {
      const uno = Math.round(UTIL * (b.fondo ? 0.29 : 0.38)), w = [uno, UTIL - uno];
      return [tabla(w, b.filas.map(f => new D.TableRow({ cantSplit: true, children: [celda(f[0], w[0], { negrita: true, tam: 21, fondo: b.fondo && CELESTE }), celda(f[1], w[1], { tam: 21 })] }))), aire()];
    }
    if (b.t === 'tabla') {
      // Una sola columna ocupa las dos de la fila del total.
      const una = b.anchos.length === 1, w = (una ? [1 - b.anchoTotal, b.anchoTotal] : b.anchos).map(x => Math.round(x * UTIL)), ancho = i => una ? UTIL : w[i], span = una ? 2 : undefined;
      w[0] += UTIL - w.reduce((a, x) => a + x, 0);
      return [tabla(w, [
        new D.TableRow({ tableHeader: true, cantSplit: true, children: b.cabeza.map((t, i) => celda(t, ancho(i), { span, alinear: A.CENTER, fondo: AZUL, color: [255, 255, 255], negrita: true })) }),
        ...b.filas.map(f => new D.TableRow({ cantSplit: true, children: f.map((t, i) => celda(t, ancho(i), { span, alinear: i && !b.texto ? A.RIGHT : A.LEFT })) })),
        ...b.totales.map(([t, m], i) => { const x = i === b.totales.length - 1 ? { negrita: true, fondo: CELESTE } : {};
          return new D.TableRow({ cantSplit: true, children: [celda(t, UTIL - w.at(-1), { alinear: A.RIGHT, span: w.length - 1, ...x }), celda(m, w.at(-1), { alinear: A.RIGHT, ...x })] }); }),
      ]), aire()];
    }
    if (b.t === 'enlace') return [new D.Paragraph({ spacing: { after: 160 }, children: [new D.ExternalHyperlink({ link: b.url, children: letras(b.texto, { size: 20, color: '0563C1', underline: {} }) })] })];
    if (b.t === 'portada') return [parrafo(`**${b.texto}**`, { alignment: A.CENTER, spacing: { after: 60 } }, { size: 32, color: hex(AZUL) }), parrafo(`**${b.bajo}**`, { alignment: A.CENTER, spacing: { after: 200 } }, { size: 24 })];
    if (b.t === 'fotos') {
      const w = [Math.floor(UTIL / 2), Math.ceil(UTIL / 2)], nada = { style: D.BorderStyle.NONE, size: 0, color: 'FFFFFF' }, sin = { top: nada, bottom: nada, left: nada, right: nada }, px = mm => Math.round(mm * 96 / 25.4), filas = [];
      for (let k = 0; k < b.items.length; k += 2) filas.push(new D.TableRow({ cantSplit: true, children: [0, 1].map(j => {
        const x = b.items[k + j];
        return new D.TableCell({ width: { size: w[j], type: D.WidthType.DXA }, borders: sin, verticalAlign: D.VerticalAlign.BOTTOM, margins: { top: 60, bottom: 100, left: 100, right: 100 }, children: x ? [
          new D.Paragraph({ alignment: A.CENTER, keepNext: true, spacing: { after: 60 }, children: [new D.ImageRun({ type: 'jpg', data: x.datos, transformation: { width: px(medidaFoto(x)[0]), height: px(medidaFoto(x)[1]) } })] }),
          parrafo(x.pie, { alignment: A.CENTER, spacing: { after: 0 } }, { size: 20 })] : [new D.Paragraph({ children: [] })] });
      }) }));
      return [new D.Table({ width: { size: UTIL, type: D.WidthType.DXA }, columnWidths: w, layout: D.TableLayoutType.FIXED, borders: { ...sin, insideHorizontal: nada, insideVertical: nada }, rows: filas }), aire()];
    }
    if (b.t === 'firma') return [...(b.despedida ? [parrafo(b.despedida, { keepNext: true, spacing: { before: 120, after: 20 } }), parrafo('Atentamente,', { keepNext: true, spacing: { after: 700 } })] : [parrafo(' ', { keepNext: true, spacing: { after: 700 } })]), parrafo('_______________________________', { alignment: A.CENTER, keepNext: true, spacing: { after: 0 } }),
      ...[b.nombre && `**${b.nombre}**`, b.cargo, b.empresa].filter(Boolean).map((t, i, x) => parrafo(t, { alignment: A.CENTER, keepNext: i < x.length - 1, spacing: { after: 0 } }))];
    return [new D.Paragraph({ children: [new D.PageBreak()] })];
  });

  const EMU = 36000, sinAire = { spacing: { after: 0 } };
  const cabecera = new D.Header({ children: [
    new D.Paragraph({ ...sinAire, children: [new D.ImageRun({ type: 'png', data: logo, transformation: { width: 433, height: 171 }, floating: {
      horizontalPosition: { relative: D.HorizontalPositionRelativeFrom.PAGE, offset: 6.7 * EMU }, verticalPosition: { relative: D.VerticalPositionRelativeFrom.PAGE, offset: 4.2 * EMU },
      wrap: { type: D.TextWrappingType.NONE }, behindDocument: true } })] }),
    ...e.giro.map(t => parrafo(t, { alignment: A.CENTER, indent: { left: cm(9.4), right: cm(-2) }, ...sinAire }, { size: 28 })),
    parrafo(doc.borrador ? `**${doc.marca || 'BORRADOR SIN APROBAR'}**` : ' ', { alignment: A.CENTER, indent: { left: cm(9.4), right: cm(-2) }, spacing: { after: 120 } }, { size: 24, color: 'B3261E' }),
  ] });
  const pie = new D.Footer({ children: [
    parrafo(`${e.direccion} Teléfonos: ${e.telefonos}`, { alignment: A.CENTER, border: { top: { style: D.BorderStyle.SINGLE, size: 8, color: '000000', space: 4 } }, ...sinAire }, { size: 20 }),
    parrafo(`E-mail: ${e.correos}`, { alignment: A.CENTER, ...sinAire }, { size: 20 }),
    new D.Paragraph({ ...sinAire, tabStops: [{ type: D.TabStopType.RIGHT, position: UTIL }], children: [new D.TextRun({ font: TIMES, size: 20, children: [`NIT: ${e.nit}`, '\t', 'Página ', D.PageNumber.CURRENT, ' de ', D.PageNumber.TOTAL_PAGES] })] }),
  ] });
  const archivo = new D.Document({ title: doc.nombre, creator: e.nombre, styles: { default: { document: { run: { font: TIMES, size: 22 } } } },
    numbering: { config: [{ reference: 'puntos', levels: [{ level: 0, format: D.LevelFormat.BULLET, text: '•', alignment: A.LEFT, style: { paragraph: { indent: { left: 510, hanging: 280 } } } }] }] },
    sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: cm(5.8), bottom: cm(2.9), left: cm(3), right: cm(3), header: cm(1.25), footer: cm(1.25) } } },
      headers: { default: cabecera }, footers: { default: pie }, children: hijos }] });
  const blob = await D.Packer.toBlob(archivo);
  return new File([blob], doc.nombre + '.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

export function descargar(archivo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(archivo);
  a.download = archivo.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
