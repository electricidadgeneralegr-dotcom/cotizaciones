// Datos en el teléfono y sincronización con Supabase.
//
// · `servidor`: última copia bajada de cada tabla (IndexedDB).
// · `cola`: cambios hechos aquí que todavía no suben, en orden.
// · `vista`: copia del servidor con la cola aplicada encima; es lo que se muestra.
import { SUPABASE_URL, SUPABASE_CLAVE } from './config.js';
import { uuid, totalVersion, avisar } from './util.js';

export const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_CLAVE);

const TABLAS = ['usuarios', 'clientes', 'proyectos', 'cotizaciones', 'versiones', 'partidas', 'listas_precios', 'empresa', 'informes', 'hallazgos', 'archivos'];
const TABLAS_GERENCIA = ['costos_partida', 'listas_costos'];
const TODAS = [...TABLAS, ...TABLAS_GERENCIA];
const clave = t => t === 'costos_partida' ? 'partida_id' : 'id';

export const estado = {
  perfil: null, sincronizando: false, enLinea: navigator.onLine,
  sesionVencida: false, ultima: null, error: null,
};
const servidor = Object.fromEntries(TODAS.map(t => [t, new Map()]));
let vista = Object.fromEntries(TODAS.map(t => [t, new Map()]));
export let cola = [];
const oyentes = new Set();
export const alCambiar = f => oyentes.add(f);
const avisarCambio = tipo => oyentes.forEach(f => f(tipo));

export const todo = t => [...vista[t].values()];
export const uno = (t, id) => vista[t].get(id);

// ---------- IndexedDB ----------
let bd;
const abrir = () => new Promise((ok, no) => {
  const r = indexedDB.open('egr', 2);
  r.onupgradeneeded = e => {
    if (e.oldVersion < 1) {
      r.result.createObjectStore('tablas');
      r.result.createObjectStore('cola', { keyPath: 'n', autoIncrement: true });
      r.result.createObjectStore('meta');
    }
    r.result.createObjectStore('fotos');
  };
  // Otra pestaña con la app anterior impide preparar los datos.
  r.onblocked = () => avisar('Cierra las otras pestañas de la app para terminar de actualizarla.', true);
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); location.reload(); }; ok(r.result); };
  r.onerror = () => no(r.error);
});
function enBd(almacen, modo, f) {
  return new Promise((ok, no) => {
    const tx = bd.transaction(almacen, modo);
    const r = f(tx.objectStore(almacen));
    tx.oncomplete = () => ok(r?.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}
const guardarMeta = (k, v) => enBd('meta', 'readwrite', s => s.put(v, k));
const guardarOp = async op => {
  const n = await enBd('cola', 'readwrite', s => s.put(op));
  op.n ??= n;
};
const quitarOp = async op => {
  cola = cola.filter(o => o !== op);
  await enBd('cola', 'readwrite', s => s.delete(op.n));
};

export async function iniciar() {
  bd = await abrir();
  for (const t of TODAS) {
    for (const f of await enBd('tablas', 'readonly', s => s.get(t)) || []) servidor[t].set(f[clave(t)], f);
  }
  cola = await enBd('cola', 'readonly', s => s.getAll()) || [];
  estado.perfil = await enBd('meta', 'readonly', s => s.get('perfil')) || null;
  estado.ultima = await enBd('meta', 'readonly', s => s.get('ultima')) || null;
  armarVista();
  navigator.storage?.persist?.();
  addEventListener('online', () => sincronizar());
  addEventListener('offline', () => { estado.enLinea = false; avisarCambio('estado'); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); });
  setInterval(() => { if (!document.hidden) sincronizar(); }, 60000);
}

async function borrarTodo() {
  await Promise.all(['tablas', 'cola', 'meta', 'fotos'].map(a => enBd(a, 'readwrite', s => s.clear())));
  TODAS.forEach(t => servidor[t].clear());
  cola = [];
  Object.assign(estado, { perfil: null, ultima: null, sesionVencida: false, error: null });
  armarVista();
}

// ---------- Vista: servidor + cola ----------
function armarVista() {
  vista = Object.fromEntries(TODAS.map(t => [t, new Map(servidor[t])]));
  for (const op of cola) {
    if (op.tipo === 'version') {
      const antes = vista.versiones.get(op.id);
      vista.versiones.set(op.id, {
        numero: null, estado: 'borrador', rev: null, creado_en: op.creado, ...antes,
        ...op.datos, id: op.id, cotizacion_id: op.cotizacion,
        total: totalVersion(op.partidas, op.datos.iva), _local: true,
        ...(op.enviar ? { estado: 'en_revision' } : {}),
      });
      for (const p of [...vista.partidas.values()]) if (p.version_id === op.id) vista.partidas.delete(p.id);
      for (const { costo_unitario, margen, ...p } of op.partidas) {
        vista.partidas.set(p.id, { ...p, version_id: op.id });
        if (costo_unitario != null) vista.costos_partida.set(p.id, { partida_id: p.id, costo_unitario, margen });
        else if (costo_unitario === null) vista.costos_partida.delete(p.id);
      }
    } else if (op.tipo === 'informe') {
      vista.informes.set(op.id, { numero: null, estado: 'borrador', rev: null, creado_en: op.creado, ...vista.informes.get(op.id),
        ...op.datos, id: op.id, proyecto_id: op.proyecto, _local: true });
      ponerHallazgos(vista, op);
    } else if (op.tipo === 'quitar') {
      vista[op.tabla].delete(op.id);
    } else {
      vista[op.tabla].set(op.id, { creado_en: op.creado, ...(op.tabla === 'cotizaciones' ? { estado: 'Por cotizar' } : {}), ...vista[op.tabla].get(op.id), ...op.datos, _local: true });
    }
  }
}

function ponerHallazgos(donde, op) {
  const antes = new Map(donde.hallazgos);
  for (const h of antes.values()) if (h.informe_id === op.id) donde.hallazgos.delete(h.id);
  for (const h of op.hallazgos) donde.hallazgos.set(h.id, { cotizacion_id: null, ...antes.get(h.id), ...h, informe_id: op.id });
}

// ---------- Cambios hechos en este teléfono ----------
let enVuelo = null, espera;
const subirPronto = () => { clearTimeout(espera); espera = setTimeout(sincronizar, 1500); };

async function encolar(op) {
  op.creado = new Date().toISOString();
  cola.push(op);
  await guardarOp(op);
  armarVista(); avisarCambio('datos'); subirPronto();
}

export async function crear(tabla, datos) {
  const id = uuid();
  await encolar({ tipo: 'insertar', tabla, id, datos: { ...datos, id } });
  return id;
}

export async function cambiar(tabla, id, datos, extra = {}) {
  const previa = cola.find(o => o.tabla === tabla && o.id === id && o !== enVuelo && !o.conflicto);
  if (previa) {
    Object.assign(previa.datos, datos);
    delete previa.error;
    await guardarOp(previa);
    armarVista(); avisarCambio('datos'); subirPronto();
  } else {
    await encolar({ tipo: 'cambiar', tabla, id, datos, rev: servidor[tabla].get(id)?.rev ?? null, ...extra });
  }
}

// Guarda el borrador completo. `rev` es la revisión que la persona tenía a la vista.
export async function guardarVersion({ id, cotizacion, rev, datos, partidas, enviar = false }) {
  const previa = cola.find(o => o.tipo === 'version' && o.id === id && o !== enVuelo && !o.conflicto);
  if (previa) {
    Object.assign(previa, { datos, partidas, enviar, op: uuid() });
    delete previa.error;
    await guardarOp(previa);
    armarVista(); avisarCambio('datos'); subirPronto();
  } else {
    await encolar({ tipo: 'version', tabla: 'versiones', id, cotizacion, rev, datos, partidas, enviar, op: uuid(), intentos: [] });
  }
}

export async function guardarInforme({ id, proyecto, rev, datos, hallazgos }) {
  const previa = cola.find(o => o.tipo === 'informe' && o.id === id && o !== enVuelo && !o.conflicto);
  if (previa) {
    Object.assign(previa, { datos, hallazgos, op: uuid() });
    delete previa.error;
    await guardarOp(previa);
    armarVista(); avisarCambio('datos'); subirPronto();
  } else {
    await encolar({ tipo: 'informe', tabla: 'informes', id, proyecto, rev, datos, hallazgos, op: uuid(), intentos: [] });
  }
}

// ---------- Fotos ----------
// La foto se guarda primero en el teléfono; el archivo sube cuando le toca en la cola.
export async function agregarFoto(blob, { proyecto, informe }) {
  const id = uuid();
  await guardarFoto(id, blob);
  await encolar({ tipo: 'foto', tabla: 'archivos', id,
    datos: { id, proyecto_id: proyecto, informe_id: informe, tipo: 'foto', ruta: `${proyecto}/${informe}/${id}.jpg`, bytes: blob.size } });
  return id;
}
const guardarFoto = async (id, blob) => {
  const datos = await blob.arrayBuffer();
  await enBd('fotos', 'readwrite', s => s.put(datos, id));
};
const fotoLocal = async id => {
  const x = await enBd('fotos', 'readonly', s => s.get(id));
  return x ? new Blob([x], { type: 'image/jpeg' }) : null;
};
// Devuelve la foto, o null si no está en el teléfono y no hay cómo bajarla.
export async function verFoto(id) {
  const local = await fotoLocal(id);
  if (local) return local;
  const a = uno('archivos', id);
  if (!a || !estado.enLinea) return null;
  const { data } = await sb.storage.from('archivos').download(a.ruta);
  if (data) await guardarFoto(id, data).catch(() => {});
  return data || null;
}
export async function quitarFoto(id) {
  const a = uno('archivos', id), op = cola.find(o => o.tipo === 'foto' && o.id === id);
  await enBd('fotos', 'readwrite', s => s.delete(id));
  if (op && op !== enVuelo) { await quitarOp(op); armarVista(); avisarCambio('datos'); return; }
  if (a && (a.creado_por == null || a.creado_por === estado.perfil.id || estado.perfil.nivel === 'gerencia')) {
    await encolar({ tipo: 'quitar', tabla: 'archivos', id, datos: { ruta: a.ruta } });
  }
}
// Si se juntan muchas, se sueltan las que ya subieron y son de informes cerrados.
async function aligerarFotos() {
  const ids = await enBd('fotos', 'readonly', s => s.getAllKeys());
  if (ids.length < 300) return;
  const sobran = ids.filter(id => !cola.some(o => o.id === id) && uno('informes', uno('archivos', id)?.informe_id)?.estado === 'final');
  await enBd('fotos', 'readwrite', s => { sobran.forEach(id => s.delete(id)); });
}

export const pendientesDe = id => cola.some(o => o.id === id);

// ---------- Resolver lo que no pudo subir ----------
export async function usarLaMia(op) {
  op.rev = op.conflicto.rev;
  delete op.conflicto;
  await guardarOp(op);
  await sincronizar();
}
export async function usarLaDelServidor(op) {
  await quitarOp(op);
  if (op.tipo === 'foto') await enBd('fotos', 'readwrite', s => s.delete(op.id));
  armarVista(); avisarCambio('datos'); avisarCambio('reemplazo');
  await sincronizar();
}
export async function comoVersionNueva(op) {
  const id = uuid();
  if (op.tipo === 'informe') {
    await quitarOp(op);
    await guardarInforme({ id, proyecto: op.proyecto, rev: null, datos: op.datos, hallazgos: op.hallazgos.map(h => ({ ...h, id: uuid() })) });
    return id;
  }
  const partidas = op.partidas.map(p => ({ ...p, id: uuid() }));
  await quitarOp(op);
  await guardarVersion({ id, cotizacion: op.cotizacion, rev: null, datos: op.datos, partidas, enviar: op.enviar });
  return id;
}
export async function reintentar(op) {
  delete op.error;
  await guardarOp(op);
  await sincronizar();
}

// ---------- Subir ----------
class SinRed extends Error {}
class SinSesion extends Error {}
function revisar(r) {
  if (!r.error) return r;
  if (!r.status || r.status >= 500 || r.status === 429) throw new SinRed();
  if (r.status === 401) throw new SinSesion();
  return r;
}
const TEXTOS = [
  [/row-level security|permission denied/, 'No tienes permiso, o esto ya no se puede editar.'],
  [/duplicate key/, 'Ese dato ya existe.'],
  [/violates foreign key/, 'Depende de otro dato que no se pudo subir.'],
  [/violates check/, 'Hay un dato con un valor no permitido.'],
];
export const traducir = e => TEXTOS.find(([x]) => x.test(e.message))?.[1] || e.message || 'Error desconocido.';

async function filaServidor(tabla, id) {
  const r = revisar(await sb.from(tabla).select().eq('id', id).maybeSingle());
  if (r.error) throw r.error;
  return r.data;
}

// Los errores de archivos no traen la misma forma que los de las tablas.
function revisarArchivo({ error }) {
  if (!error) return;
  const n = Number(error.statusCode || error.status) || 0;
  if (n === 409 || /already exists/i.test(error.message)) return;
  if (n === 401 || /jwt|exp" claim/i.test(error.message)) throw new SinSesion();
  if (!n || n >= 500 || n === 429) throw new SinRed();
  if (/quota|exceeded/i.test(error.message)) throw new Error('No hay espacio para más fotos en la nube.');
  throw error;
}

// Devuelve la fila guardada, o null si quedó en conflicto. Lanza si hay error.
async function subirOp(op) {
  if (op.tipo === 'quitar') {
    revisarArchivo(await sb.storage.from('archivos').remove([op.datos.ruta]));
    const r = revisar(await sb.from(op.tabla).delete().eq('id', op.id));
    if (r.error) throw r.error;
    return { borrada: true };
  }
  if (op.tipo === 'foto') {
    const blob = await fotoLocal(op.id);
    if (!blob) throw new Error('La foto ya no está en este teléfono.');
    revisarArchivo(await sb.storage.from('archivos').upload(op.datos.ruta, blob, { contentType: 'image/jpeg' }));
    const r = revisar(await sb.from('archivos').insert(op.datos).select().single());
    if (!r.error) return r.data;
    const ya = r.error.code === '23505' ? await filaServidor('archivos', op.id) : null;
    if (!ya) throw r.error;
    return ya;
  }
  if (op.tipo === 'insertar') {
    const r = revisar(await sb.from(op.tabla).insert(op.datos).select().single());
    if (!r.error) return r.data;
    // Si la respuesta anterior se perdió, la fila ya está arriba: se envía como cambio.
    const ya = r.error.code === '23505' ? await filaServidor(op.tabla, op.id) : null;
    if (!ya) throw r.error;
    op.tipo = 'cambiar';
    op.rev = ya.rev;
    await guardarOp(op);
  }
  if (op.tipo === 'cambiar') {
    const q = sb.from(op.tabla).update(op.datos).eq('id', op.id);
    // Los hallazgos no llevan revisión propia: la lleva su informe.
    const r = revisar(await (op.tabla === 'hallazgos' ? q : q.eq('rev', op.rev)).select());
    if (r.error) throw r.error;
    if (r.data.length) return r.data[0];
    const ahora = await filaServidor(op.tabla, op.id);
    if (!ahora) throw new Error('Ese dato ya no existe o no tienes acceso.');
    if (Object.keys(op.datos).every(k => (ahora[k] ?? null) === (op.datos[k] ?? null))) return ahora;
    if (ahora.rev === op.rev) throw new Error('row-level security');
    op.conflicto = ahora;
    await guardarOp(op);
    return null;
  }
  if (!op.intentos.includes(op.op)) { op.intentos.push(op.op); await guardarOp(op); }
  const enviado = op.op;
  const llamar = () => op.tipo === 'informe' ? sb.rpc('guardar_informe', {
    p_id: op.id, p_proyecto: op.proyecto, p_rev: op.rev, p_op: enviado, p_datos: op.datos, p_hallazgos: op.hallazgos,
  }) : sb.rpc('guardar_version', {
    p_id: op.id, p_cotizacion: op.cotizacion, p_rev: op.rev, p_op: enviado,
    p_datos: op.datos, p_partidas: op.partidas, p_enviar: op.enviar,
  });
  let r = revisar(await llamar());
  if (r.error?.code === 'PT409') {
    const ahora = await filaServidor(op.tabla, op.id);
    if (ahora && op.intentos.includes(ahora.ultima_op)) {
      op.rev = ahora.rev;   // el último cambio de arriba es nuestro
      r = revisar(await llamar());
    }
    if (r.error?.code === 'PT409') {
      op.conflicto = ahora;
      await guardarOp(op);
      return null;
    }
  }
  if (r.error) throw r.error;
  return r.data[0];
}

async function subir() {
  const detenidos = new Set();
  let algo = false;
  for (;;) {
    const op = cola.find(o => {
      if (o.error || o.conflicto) { detenidos.add(o.id); return false; }
      const usa = [o.id, o.cotizacion, o.proyecto, o.informe, ...Object.values(o.datos)];
      if (usa.some(x => typeof x === 'string' && detenidos.has(x))) { detenidos.add(o.id); return false; }
      return true;
    });
    if (!op) return algo;
    enVuelo = op;
    try {
      const fila = await subirOp(op);
      if (!fila) { detenidos.add(op.id); algo = true; continue; }
      if (fila.borrada) servidor[op.tabla].delete(op.id); else servidor[op.tabla].set(op.id, fila);
      if (op.tipo === 'informe') ponerHallazgos(servidor, op);
      if (op.tipo === 'version') {
        for (const p of [...servidor.partidas.values()]) if (p.version_id === op.id) servidor.partidas.delete(p.id);
        for (const { costo_unitario, margen, ...p } of op.partidas) {
          servidor.partidas.set(p.id, { ...p, version_id: op.id });
          if (costo_unitario != null) servidor.costos_partida.set(p.id, { partida_id: p.id, costo_unitario, margen });
        }
      }
      for (const o of cola) if (o !== op && o.id === op.id) { o.rev = fila.rev; await guardarOp(o); }
      await quitarOp(op);
      algo = true;
      oyentes.forEach(f => f('subido', { id: op.id, rev: fila.rev }));
    } catch (e) {
      if (e instanceof SinRed || e instanceof SinSesion) throw e;
      op.error = traducir(e);
      await guardarOp(op);
      detenidos.add(op.id);
      algo = true;
    } finally { enVuelo = null; }
  }
}

// ---------- Bajar ----------
async function bajarTabla(t) {
  const filas = [];
  for (let i = 0; ; i += 1000) {
    const r = revisar(await sb.from(t).select().order(clave(t)).range(i, i + 999));
    if (r.error) throw r.error;
    filas.push(...r.data);
    if (r.data.length < 1000) return filas;
  }
}

// Todas las tablas, también las que la app no usa a diario. Solo gerencia.
export async function bajarRespaldo() {
  await sincronizar();
  if (estado.sesionVencida) throw new Error('Tu sesión venció. Vuelve a entrar.');
  if (!estado.enLinea) throw new Error('Esto necesita internet.');
  if (cola.length) throw new Error('Hay cambios sin subir. Toca el aviso de arriba antes de respaldar.');
  const ts = [...TODAS, 'equipos', 'cotizaciones_proveedor', 'partidas_proveedor', 'historial'];
  try { return Object.fromEntries(await Promise.all(ts.map(async t => [t, await bajarTabla(t)]))); }
  catch (e) { throw new Error(e instanceof SinRed ? 'Se perdió la conexión. Intenta de nuevo.' : traducir(e)); }
}

async function bajarPerfil() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    // Sin red, la sesión guardada no se puede renovar: no es lo mismo que haber salido.
    const red = await fetch(SUPABASE_URL + '/auth/v1/settings', { headers: { apikey: SUPABASE_CLAVE } }).then(() => true, () => false);
    throw red ? new SinSesion() : new SinRed();
  }
  const r = revisar(await sb.from('usuarios').select().eq('id', session.user.id).maybeSingle());
  if (r.error) throw r.error;
  return r.data;
}

let actual = null, otraVez = false;
export function sincronizar() {
  if (!bd || !estado.perfil) return Promise.resolve();
  if (actual) { otraVez = true; return actual; }
  actual = (async () => {
    clearTimeout(espera);
    do { otraVez = false; await unaVuelta(); } while (otraVez && estado.enLinea && estado.perfil);
  })().finally(() => { actual = null; });
  return actual;
}

async function unaVuelta() {
  estado.sincronizando = true; avisarCambio('estado');
  try {
    const perfil = await bajarPerfil();
    if (!perfil?.activo) {
      await sb.auth.signOut({ scope: 'local' });
      await borrarTodo();
      estado.error = 'Tu acceso está desactivado. Habla con gerencia.';
      avisarCambio('salida');
      return;
    }
    estado.perfil = perfil;
    await subir();
    const tablas = perfil.nivel === 'gerencia' ? TODAS : TABLAS;
    const filas = await Promise.all(tablas.map(bajarTabla));
    for (const t of TODAS) {
      servidor[t].clear();
      const f = filas[tablas.indexOf(t)] || [];
      f.forEach(x => servidor[t].set(x[clave(t)], x));
      await enBd('tablas', 'readwrite', s => s.put(f, t));
    }
    estado.ultima = new Date().toISOString();
    await guardarMeta('perfil', perfil);
    await guardarMeta('ultima', estado.ultima);
    Object.assign(estado, { enLinea: true, sesionVencida: false, error: null });
    aligerarFotos().catch(() => {});
  } catch (e) {
    if (e instanceof SinSesion) { estado.sesionVencida = true; estado.enLinea = true; }
    else if (e instanceof SinRed || e instanceof TypeError) estado.enLinea = false;
    else estado.error = traducir(e);
  } finally {
    estado.sincronizando = false;
    armarVista();
    avisarCambio('estado'); avisarCambio('datos');
  }
}

// ---------- Entrar y salir ----------
export async function entrar(correo, contrasena) {
  const { data, error } = await sb.auth.signInWithPassword({ email: correo, password: contrasena });
  if (error) {
    throw new Error(!error.status ? 'Necesitas internet para entrar.'
      : error.code === 'invalid_credentials' ? 'El correo o la contraseña no coinciden.' : error.message);
  }
  if (estado.perfil && estado.perfil.id !== data.user.id) await borrarTodo();
  const perfil = await bajarPerfil().catch(() => { throw new Error('No se pudo leer tu usuario. Intenta de nuevo.'); });
  if (!perfil?.activo) {
    await sb.auth.signOut({ scope: 'local' });
    throw new Error('Tu acceso está desactivado. Habla con gerencia.');
  }
  estado.perfil = perfil; estado.sesionVencida = false; estado.error = null;
  await guardarMeta('perfil', perfil);
  await sincronizar();
}
// Quien recibe un enlace elige su contraseña y queda dentro. El enlace se gasta en el primer intento.
let aceptado = null;
export async function aceptarInvitacion(tipo, token, contrasena) {
  if (aceptado !== token) {
    const { error } = await sb.auth.verifyOtp({ token_hash: token, type: tipo });
    if (error) throw new Error(!error.status ? 'Necesitas internet para entrar.' : 'El enlace ya venció o ya se usó. Pide otro a gerencia.');
    aceptado = token;
  }
  const { data, error } = await sb.auth.updateUser({ password: contrasena });
  if (error) throw new Error(!error.status ? 'Se perdió la conexión. Intenta de nuevo.' : error.code === 'same_password' ? 'Elige una contraseña distinta a la anterior.' : error.code === 'weak_password' ? 'Elige una contraseña más larga o más difícil.' : error.message);
  await entrar(data.user.email, contrasena);
}

export async function salir() {
  await sb.auth.signOut({ scope: 'local' }).catch(() => {});
  await borrarTodo();
  avisarCambio('salida');
}

// Acciones que solo se hacen con internet (aprobar, devolver, cambiar estado).
export async function accionEnLinea(f) {
  await sincronizar();
  if (estado.sesionVencida) throw new Error('Tu sesión venció. Vuelve a entrar.');
  if (!estado.enLinea) throw new Error('Esto necesita internet.');
  let r;
  try { r = revisar(await f(sb)); } catch (e) {
    throw new Error(e instanceof SinSesion ? 'Tu sesión venció. Vuelve a entrar.' : 'Se perdió la conexión. Intenta de nuevo.');
  }
  if (r.error) throw new Error(traducir(r.error));
  if (Array.isArray(r.data) && !r.data.length) {
    await sincronizar();
    throw new Error('Alguien la cambió antes que tú. Revisa cómo quedó.');
  }
  await sincronizar();
  return r.data;
}
