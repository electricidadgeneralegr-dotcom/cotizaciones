// Pantallas de gerencia: precios, usuarios, invitación, Registro en Excel y respaldo.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { URL0, sql, nav, errores, telefono, foto, alDia, actualizar, paso } from './comun.mjs';

const { precios } = JSON.parse(readFileSync(new URL('./solar-casos.json', import.meta.url)));
sql(`with l as (insert into listas_precios (precios, parametros) select jsonb_object_agg(k, v::numeric * 1.25), '{}' from jsonb_each_text('${JSON.stringify(precios)}') e(k, v) returning id)
  insert into listas_costos (costos, margen, lista_precios_id) select '${JSON.stringify(precios)}', 25, id from l;
  insert into empresa (datos) values ('{"nombre":"Prueba","giro":["A"],"direccion":"B","telefonos":"0","correos":"c","nit":"0"}');
  insert into clientes (id, nombre) values ('90000000-0000-0000-0000-000000000001', 'Señor & <Cía>');
  insert into proyectos (anio, consecutivo, cliente_id, nombre, notas) values (2025, 7, '90000000-0000-0000-0000-000000000001', 'Tablero', 'Responsable: Pedro Pérez');
  insert into cotizaciones (proyecto_id, titulo, notas) select id, 'Tablero "nuevo"', 'Nota' from proyectos;`);
const G = await telefono('g@prueba.gt'), T = await telefono('t@prueba.gt'), g = G.p;
const bajar = async (q, sel) => { const [b] = await Promise.all([q.waitForEvent('download'), q.click(sel)]); if (process.env.FOTOS) await b.saveAs(`${process.env.FOTOS}/${b.suggestedFilename()}`); return b; };

// 1. El técnico no entra a estas pantallas
for (const r of ['precios', 'usuarios', 'respaldo']) { await T.p.goto(URL0 + '#/' + r); await T.p.getByText('Hola,').waitFor(); }
paso('el técnico no abre precios, usuarios ni respaldo');

// 2. Precios: cambiar un costo, quitar un modelo, confirmar y publicar
await g.goto(URL0 + '#/panel'); await g.click('text=Precios solares'); await g.locator('#pr').waitFor();
await g.locator('summary').evaluateAll(x => x.forEach(s => { s.parentElement.open = true; }));
await foto(g, '40-precios');
await g.fill('[name="c:rielM"]', '80'); assert.ok(await g.isChecked('[name="ok:rielM"]'), 'escribir un costo lo confirma');
await g.locator('[data-k=rielM]', { hasText: 'Venta Q 100.00' }).waitFor();
await g.fill('[name="c:inv:GW700-XS-30"]', ''); await g.fill('[name="t:btss.e"]', '1.5');
await g.fill('[name="c:dado"]', ''); await g.click('#publicar'); await g.getByText('Falta el costo de: Dado').waitFor(); await g.fill('[name="c:dado"]', '87');
await g.fill('[name=margen]', '30'); await g.click('#publicar'); await g.getByText('Cambian 2 costos y la ganancia pasa de 25 % a 30 %').waitFor(); await g.click('dialog .pri');
await g.getByText('Lista publicada').waitFor();
assert.equal(sql(`select count(*)||' '||(select (precios->>'rielM')::numeric||' '||(precios ? 'inv:GW700-XS-30')||' '||(parametros#>>'{tar,btss,e}')||' '||(parametros#>>'{tar,btsa,d}')||' '||(parametros->'ejemplo' ? 'rielM')||(parametros->'ejemplo' ? 'dado')
  from listas_precios order by vigente_desde desc limit 1) from listas_precios`), '2 104.0000 false 1.5 0.263923 falsefalse');
assert.equal(sql('select count(*) from listas_costos where lista_precios_id is null'), '0');
await actualizar(T.p);
assert.equal(await T.p.evaluate(async () => { const D = await import('./js/datos.js'); return D.todo('listas_precios').length + ' ' + D.todo('listas_costos').length; }), '2 0');
paso('gerencia publica una lista nueva; el técnico recibe solo la venta');

// 3. Usuarios: invitar, elegir contraseña y entrar; no se puede quedar sin gerencia
await g.route('**/functions/v1/invitar', async r => {
  const d = r.request().postDataJSON(), correo = d.correo || sql(`select correo from usuarios where id='${d.id}'`);
  if (!d.id) sql(`insert into auth.users values ('00000000-0000-0000-0000-000000000003','${d.correo}','{"nombre":"${d.nombre}"}'); update usuarios set activo=true, nivel='${d.nivel}', cargo='${d.cargo}' where correo='${d.correo}'`);
  await r.fulfill({ status: correo ? 200 : 400, contentType: 'application/json', body: JSON.stringify({ tipo: d.id ? 'recovery' : 'invite', token: 'enlace-' + correo, nombre: d.nombre || 'Nora' }) });
});
await g.goto(URL0 + '#/usuarios'); await g.click('#nueva summary'); await g.fill('#nueva [name=nombre]', 'Nora Nueva'); await g.fill('#nueva [name=correo]', 'N@prueba.gt'); await g.fill('#nueva [name=cargo]', 'Electricista');
await g.click('#nueva button.pri'); await g.getByText('Enlace para Nora Nueva').waitFor(); await foto(g, '41-usuarios');
const enlace = (await g.inputValue('#enlace textarea')).split('\n')[1];
await T.p.goto(enlace); await T.p.getByText('Ya hay una sesión abierta').waitFor();
const ctx = await nav.newContext({ viewport: { width: 390, height: 844 } }), n = await ctx.newPage();
n.on('pageerror', e => errores.push(e.message));
await n.goto(enlace); await n.fill('[name=clave]', 'clave-nueva'); await n.fill('[name=otra]', 'otra'); await n.click('button.pri'); await n.getByText('no son iguales').waitFor();
await n.fill('[name=otra]', 'clave-nueva'); await foto(n, '42-invitacion'); await n.click('button.pri'); await n.getByText('Hola, Nora').waitFor();
assert.ok(!n.url().includes('enlace-'), 'el enlace no queda en la dirección');
const otro = await (await nav.newContext()).newPage(); await otro.goto(enlace); await otro.fill('[name=clave]', 'clave-robada'); await otro.fill('[name=otra]', 'clave-robada'); await otro.click('button.pri');
await otro.getByText('ya venció o ya se usó').waitFor();
paso('la persona invitada elige su contraseña y entra; el enlace no sirve dos veces');
await actualizar(g); await g.goto(URL0 + '#/usuarios');
const yo = g.locator('details[data-id]', { hasText: 'g@prueba.gt' }); await yo.locator('summary').click(); await yo.locator('[name=activo]').uncheck(); await yo.locator('button.pri').click();
await g.getByText('Debe quedar al menos una persona de gerencia').waitFor();
await g.goto(URL0 + '#/panel'); await g.goto(URL0 + '#/usuarios');
const ella = g.locator('details[data-id]', { hasText: 'n@prueba.gt' }); await ella.locator('summary').click(); await ella.locator('[name=telefono]').fill('5555'); await ella.locator('[name=activo]').uncheck(); await ella.locator('button.pri').click();
await g.getByText('Desactivado').waitFor(); assert.equal(sql("select telefono||' '||activo||' '||cargo from usuarios where correo='n@prueba.gt'"), '5555 false Electricista');
paso('gerencia edita y desactiva personas, pero nunca se queda sin gerencia');

// 4. Registro en Excel y respaldo
await g.goto(URL0 + '#/'); await g.getByText('Hace falta un respaldo').waitFor(); await g.click('text=Descargarlo');
assert.match((await bajar(g, '#excel')).suggestedFilename(), /^Registro de proyectos EGR .*\.xlsx$/);
const r = await bajar(g, '#bajar'), t = JSON.parse(readFileSync(await r.path())).tablas;
await g.getByText('El último se descargó el').waitFor(); await foto(g, '43-respaldo');
assert.equal(Object.keys(t).length, 17); assert.equal(t.proyectos.length, 1); assert.equal(t.listas_costos.length, 2); assert.ok(t.historial.length > 5);
await alDia(g); await g.goto(URL0 + '#/'); await g.getByText('Hola,').waitFor(); assert.equal(await g.getByText('Hace falta un respaldo').count(), 0);
assert.equal(sql("select datos->>'nombre' from empresa"), 'Prueba');
paso('el respaldo lleva las 17 tablas y apaga el aviso; el Registro sale en Excel');

assert.deepEqual(errores, []);
await nav.close();
