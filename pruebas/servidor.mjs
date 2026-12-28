// Servidor de prueba: sirve docs/, imita la entrada de Supabase y pasa /rest/v1 a PostgREST.
// La app se carga sin cambios, salvo config.js, que apunta aquí.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHmac } from 'node:crypto';
import { extname, join, normalize } from 'node:path';
const [, , PUERTO = '8090', PGRST = '3055'] = process.argv;
const SECRETO = 'clave-de-prueba-local-de-32-caracteres-o-mas';
const USUARIOS = { 'g@prueba.gt': '00000000-0000-0000-0000-000000000001', 't@prueba.gt': '00000000-0000-0000-0000-000000000002', 'n@prueba.gt': '00000000-0000-0000-0000-000000000003' };
const claves = {}, gastados = new Set();
const sesion = correo => ({ access_token: token(USUARIOS[correo]), token_type: 'bearer', expires_in: 3600, refresh_token: 'r-' + correo,
  user: { id: USUARIOS[correo], email: correo, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01' } });
const archivos = new Map();
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = sub => {
  const c = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 });
  return c + '.' + createHmac('sha256', SECRETO).update(c).digest('base64url');
};
http.createServer(async (q, r) => {
  const url = new URL(q.url, 'http://x');
  const trozos = []; for await (const t of q) trozos.push(t);
  const cuerpo = Buffer.concat(trozos);
  const json = (s, o) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
  if (url.pathname === '/auth/v1/token') {
    const d = JSON.parse(cuerpo), correo = d.email || String(d.refresh_token).slice(2), id = USUARIOS[correo];
    if (!id || (d.password !== undefined && d.password !== (claves[correo] || 'prueba'))) return json(400, { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'x' });
    return json(200, sesion(correo));
  }
  // Enlaces de invitación: «enlace-correo», de un solo uso
  if (url.pathname === '/auth/v1/verify') {
    const h = JSON.parse(cuerpo).token_hash, correo = String(h).slice(7);
    if (!USUARIOS[correo] || gastados.has(h)) return json(403, { error_code: 'otp_expired', msg: 'x' });
    gastados.add(h); return json(200, sesion(correo));
  }
  if (url.pathname === '/auth/v1/user' && q.method === 'PUT') {
    const id = JSON.parse(Buffer.from(q.headers.authorization.split('.')[1], 'base64url')).sub, correo = Object.keys(USUARIOS).find(k => USUARIOS[k] === id);
    claves[correo] = JSON.parse(cuerpo).password; return json(200, sesion(correo).user);
  }
  if (url.pathname.startsWith('/auth/')) return json(200, {});
  // Archivos: en memoria, con las mismas respuestas que Supabase.
  if (url.pathname.startsWith('/storage/v1/object/archivos')) {
    const ruta = decodeURIComponent(url.pathname.slice('/storage/v1/object/archivos/'.length));
    if (q.method === 'POST') {
      if (archivos.has(ruta)) return json(400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
      const form = await new Response(cuerpo, { headers: { 'content-type': q.headers['content-type'] } }).formData();
      archivos.set(ruta, Buffer.from(await [...form.values()].find(x => typeof x !== 'string').arrayBuffer()));
      return json(200, { Key: 'archivos/' + ruta, Id: ruta });
    }
    if (q.method === 'DELETE') { const { prefixes } = JSON.parse(cuerpo); return json(200, prefixes.filter(x => archivos.delete(x)).map(name => ({ name }))); }
    if (!archivos.has(ruta)) return json(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
    r.writeHead(200, { 'content-type': 'image/jpeg' }); return r.end(archivos.get(ruta));
  }
  if (url.pathname.startsWith('/rest/v1')) {
    const { host, connection, ...h } = q.headers;
    if (h.authorization === 'Bearer clave') delete h.authorization;
    const s = http.request({ port: PGRST, path: q.url.replace('/rest/v1', ''), method: q.method, headers: h }, x => { r.writeHead(x.statusCode, x.headers); x.pipe(r); });
    s.on('error', () => json(502, {})); return s.end(cuerpo);
  }
  const f = normalize(url.pathname === '/' ? '/index.html' : url.pathname);
  if (f === '/js/config.js') { r.writeHead(200, { 'content-type': 'text/javascript' }); return r.end(`export const SUPABASE_URL = 'http://localhost:${PUERTO}';\nexport const SUPABASE_CLAVE = 'clave';`); }
  try { const b = await readFile(join(import.meta.dirname, '../docs', f)); r.writeHead(200, { 'content-type': TIPOS[extname(f)] || 'application/octet-stream' }); r.end(b); }
  catch { r.writeHead(404); r.end(); }
}).listen(+PUERTO);
