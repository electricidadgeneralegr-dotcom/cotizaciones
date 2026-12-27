export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const Q = n => 'Q ' + Number(n || 0).toLocaleString('en-US',
  { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const num = v => {
  const n = parseFloat(String(v ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
};
// Redondeo decimal igual al de la base de datos (0.5 hacia arriba).
export const red = (n, d = 2) => {
  const s = Math.sign(n) || 1;
  return s * Number(Math.round(Number(Math.abs(n).toPrecision(15) + 'e' + d)) + 'e-' + d) || 0;
};
export const fecha = f => {
  if (!f) return '';
  const [a, m, d] = String(f).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
};
// Fecha de Guatemala, AAAA-MM-DD
export const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guatemala' }).format(new Date());
export const uuid = () => crypto.randomUUID();
export const plano = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const totalVersion = (partidas, iva) =>
  red(partidas.reduce((a, p) => a + red(p.cantidad * p.precio_unitario), 0) * (iva === 'se_suma' ? 1.12 : 1));

let quitar;
export function avisar(texto, error = false) {
  const a = $('#aviso');
  a.textContent = texto;
  a.className = 'ver' + (error ? ' error' : '');
  clearTimeout(quitar);
  quitar = setTimeout(() => { a.className = ''; }, error ? 7000 : 3500);
}

// Pregunta con botones; devuelve el valor elegido, o null si se cierra.
export function preguntar({ titulo, texto = '', campo, botones }) {
  const d = $('#dialogo');
  d.innerHTML = `<form method="dialog"><h2>${esc(titulo)}</h2>${texto ? `<p>${esc(texto)}</p>` : ''}
    ${campo ? `<label>${esc(campo)}<textarea name="campo" rows="3" required></textarea></label>` : ''}
    <div class="fila">${botones.map(b => `<button value="${esc(b.valor)}" class="${b.clase || ''}"
      ${b.valor === '' ? 'formnovalidate' : ''}>${esc(b.texto)}</button>`).join('')}</div></form>`;
  return new Promise(ok => {
    d.returnValue = '';
    d.onclose = () => ok(d.returnValue
      ? { valor: d.returnValue, texto: $('[name=campo]', d)?.value.trim() } : null);
    d.showModal();
  });
}

// ---------- Campos de formulario ----------
export const campo = (n, t, v = '', extra = '') => `<label>${esc(t)}<input name="${n}" value="${esc(v)}" ${extra}></label>`;
export const area = (n, t, v = '', extra = '') => `<label>${esc(t)}<textarea name="${n}" rows="3" ${extra}>${esc(v)}</textarea></label>`;
export const lista = (n, t, ops, v) => `<label>${esc(t)}<select name="${n}">${ops.map(([k, x]) =>
  `<option value="${esc(k)}"${String(k) === String(v ?? '') ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`;
