// Función «invitar»: crea el enlace personal con el que alguien elige su contraseña.
// Solo la usa gerencia. La clave secreta la pone Supabase; nunca se escribe aquí.
import { createClient } from 'npm:@supabase/supabase-js@2';

const claves = Deno.env.get('SUPABASE_SECRET_KEYS');
const admin = createClient(Deno.env.get('SUPABASE_URL')!,
  (claves && JSON.parse(claves)['default']) || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const responder = (estado: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return responder(405, { error: 'Método no permitido.' });
  try {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
    const { data: quien } = await admin.auth.getUser(token);
    if (!quien?.user) return responder(401, { error: 'Vuelve a entrar.' });
    const { data: yo } = await admin.from('usuarios').select('nivel, activo').eq('id', quien.user.id).maybeSingle();
    if (!yo?.activo || yo.nivel !== 'gerencia') return responder(403, { error: 'Solo gerencia invita.' });

    const d = await req.json();
    // A quien ya tiene cuenta se le da un enlace para elegir otra contraseña, sin tocar su nivel ni su acceso.
    let u = null;
    if (d.id) u = (await admin.from('usuarios').select('id, nombre, correo, activo').eq('id', String(d.id)).maybeSingle()).data;
    if (d.id && !u) return responder(404, { error: 'No se encontró a esa persona.' });
    if (u) {
      if (!u.activo) return responder(400, { error: 'Primero activa a esa persona.' });
      const r = await admin.auth.admin.generateLink({ type: 'recovery', email: u.correo });
      if (r.error) throw r.error;
      return responder(200, { tipo: 'recovery', token: r.data.properties.hashed_token, nombre: u.nombre });
    }

    const nombre = String(d.nombre || '').trim(), correo = String(d.correo || '').trim().toLowerCase(), cargo = String(d.cargo || '').trim();
    if (!nombre || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || !['tecnico', 'gerencia'].includes(d.nivel)) return responder(400, { error: 'Revisa el nombre, el correo y el nivel.' });
    const { data: ya } = await admin.from('usuarios').select('id').eq('correo', correo).maybeSingle();
    if (ya) return responder(400, { error: 'Ese correo ya está en la lista. Usa «Enlace para contraseña nueva».' });
    const r = await admin.auth.admin.generateLink({ type: 'invite', email: correo, options: { data: { nombre } } });
    if (r.error) throw r.error;
    const g = await admin.from('usuarios').update({ nombre, cargo: cargo || null, nivel: d.nivel, activo: true }).eq('id', r.data.user.id).select('id');
    if (g.error || !g.data.length) throw g.error || new Error('No se creó el usuario.');
    return responder(200, { tipo: 'invite', token: r.data.properties.hashed_token, nombre });
  } catch (e) {
    console.error(e);
    return responder(500, { error: 'No se pudo crear el enlace. Intenta de nuevo.' });
  }
});
