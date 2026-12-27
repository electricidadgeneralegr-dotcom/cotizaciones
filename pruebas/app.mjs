// Recorre la app como técnico y como gerencia, con y sin internet.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const { chromium } = createRequire(process.env.PLAYWRIGHT || import.meta.url)('playwright');
const URL0 = 'http://localhost:8090/';
const sql = q => { const [c, ...a] = process.env.BASE_PRUEBA.split(' '); return execFileSync(c, [...a, '-c', q]).toString().trim(); };
const fotos = process.env.FOTOS;
const nav = await chromium.launch();
const errores = [];
async function telefono(correo, w = 390) {
  const ctx = await nav.newContext({ viewport: { width: w, height: 844 }, locale: 'es-GT' });
  const p = await ctx.newPage();
  p.on('pageerror', e => errores.push(e.message));
  await p.goto(URL0);
  await p.fill('[name=correo]', correo); await p.fill('[name=clave]', 'mala'); await p.click('button.pri');
  await p.getByText('no coinciden').waitFor();
  await p.fill('[name=clave]', 'prueba'); await p.click('button.pri');
  await p.getByText('Hola,').waitFor();
  await p.waitForFunction(() => navigator.serviceWorker.controller);
  return { ctx, p };
}
const foto = async (p, n) => { if (fotos) await p.screenshot({ path: `${fotos}/${n}.png`, fullPage: true }); };
const alDia = p => p.locator('.pulso', { hasText: 'Al día' }).waitFor({ timeout: 8000 }).catch(async () => {
  throw new Error('No quedó al día: ' + (await p.locator('.pulso').innerText()) + ' ' + (await p.evaluate(async () => JSON.stringify((await import('./js/datos.js')).cola))));
});
const actualizar = async p => { await p.goto(URL0 + '#/pendientes'); await p.click('#ya'); await p.getByText('Actualizado', { exact: true }).waitFor(); await alDia(p); };
const paso = t => console.log('ok  ' + t);

const T = await telefono('t@prueba.gt'), G = await telefono('g@prueba.gt');
await foto(T.p, '01-inicio');

// 1. Sin internet: crear, cotizar, recargar y mandar a revisión
await T.ctx.setOffline(true);
await T.p.goto(URL0 + '#/nuevo');
await T.p.fill('[name=c_nombre]', 'Cliente <b>Uno</b>'); await T.p.fill('[name=nombre]', 'Tablero de prueba');
await foto(T.p, '02-nuevo');
await T.p.click('text=Crear y cotizar');
await T.p.locator('#ev').waitFor();
await T.p.fill('[name=alcance]', 'Montaje\nConexión');
await T.p.fill('[data-p=descripcion]', 'Mano de obra'); await T.p.fill('[data-p=cantidad]', '3'); await T.p.fill('[data-p=precio_unitario]', '1,250.55');
await T.p.click('#mas');
await T.p.locator('[data-p=descripcion]').nth(1).fill('Cable'); await T.p.locator('[data-p=precio_unitario]').nth(1).fill('0.335');
await T.p.locator('[data-p=cantidad]').nth(1).fill('3');
await T.p.selectOption('[name=iva]', 'se_suma');
await T.p.locator('.total', { hasText: 'Q 4,202.98' }).waitFor();   // (3751.65 + 1.01) × 1.12
assert.equal(await T.p.locator('[data-p=costo_unitario]').count(), 0, 'el técnico no tiene campo de costo');
await T.p.getByText('Guardado en este teléfono.').waitFor();
await T.p.reload();
await T.p.locator('.total', { hasText: 'Q 4,202.98' }).waitFor();
paso('sin internet se crea, se cotiza y sobrevive a cerrar la app');
await foto(T.p, '03-editor');
await T.p.click('text=Mandar a revisión');
await T.p.getByText('Gerencia la está revisando').waitFor();
assert.equal(sql('select count(*) from proyectos'), '0');
await T.p.goto(URL0 + '#/pendientes'); await foto(T.p, '04-pendientes');
await T.ctx.setOffline(false);
await alDia(T.p);
assert.equal(sql("select codigo||' '||v.estado||' '||total from proyectos p join cotizaciones c on c.proyecto_id=p.id join versiones v on v.cotizacion_id=c.id"),
  `EGR-${new Date().getFullYear()}-001 en_revision 4202.98`);
paso('al volver la señal sube todo una vez, con código y el mismo total');

// 2. Gerencia pone costo y devuelve; el técnico corrige; gerencia aprueba
await actualizar(G.p); await G.p.goto(URL0 + '#/panel'); await foto(G.p, '05-panel');
await G.p.locator('.tarjeta', { hasText: 'Tablero' }).click();
await G.p.locator('[data-p=costo_unitario]').first().fill('1000'); await G.p.locator('[data-p=margen]').first().fill('30');
assert.equal(await G.p.locator('[data-p=precio_unitario]').first().inputValue(), '1300');
await foto(G.p, '06-gerencia');
await G.p.click('text=Devolver'); await G.p.fill('dialog textarea', 'Detallar el cable'); await G.p.click('dialog .pri');
await G.p.getByText('Devuelta al técnico').waitFor();
assert.equal(sql('select costo_unitario::int||\' \'||margen::int from costos_partida'), '1000 30');
await actualizar(T.p); await T.p.goto(URL0 + '#/'); await T.p.getByText('Devueltas para corregir').waitFor();
await T.p.locator('.tarjeta').first().click();
await T.p.getByText('Detallar el cable').waitFor(); await foto(T.p, '07-devuelta');
await T.p.locator('[data-p=descripcion]').nth(1).fill('Cable THHN 12'); await T.p.click('text=Mandar a revisión');
await T.p.getByText('Gerencia la está revisando').waitFor(); await alDia(T.p);
const guardado = await T.p.evaluate(() => new Promise(ok => { const r = indexedDB.open('egr'); r.onsuccess = () => { const q = r.result.transaction('tablas').objectStore('tablas').getAll(); q.onsuccess = () => ok(JSON.stringify(q.result)); }; }));
assert.ok(!/costo_unitario|margen/.test(guardado)); assert.equal(sql('select count(*) from costos_partida'), '1');
paso('devolver y corregir; los costos no llegan al teléfono del técnico ni se pierden');
await actualizar(G.p); await G.p.goto(URL0 + '#/'); await G.p.locator('.tarjeta').first().click();
await G.p.click('text=Aprobar cotización'); await foto(G.p, '08-aprobar'); await G.p.click('dialog .pri');
await G.p.getByText('Marcar enviada').waitFor();
await G.p.click('text=Marcar enviada'); await G.p.getByText('Deshacer envío').waitFor(); await foto(G.p, '09-enviada');
assert.equal(sql("select estado||' '||monto from registro"), 'Enviado 4369.13');
await G.p.click('text=El cliente rechazó'); await G.p.fill('dialog textarea', 'Precio'); await G.p.click('dialog .pri'); await G.p.getByText('Motivo: Precio').waitFor();
paso('aprobar, enviar y rechazar con motivo');
await actualizar(T.p); await T.p.goto(URL0 + '#/proyectos'); await T.p.locator('.tarjeta').first().click();
assert.equal(await T.p.locator('h2 b, dd b').count(), 0, 'el nombre del cliente no se interpreta como HTML');
await T.p.locator('.tarjeta').first().click(); await T.p.getByText('Aprobó').waitFor();
assert.equal(await T.p.locator('[data-estado]').count(), 0);
await T.p.click('text=Hacer versión nueva'); await T.p.locator('#ev').waitFor();
assert.equal(sql("select string_agg(numero||estado,',' order by numero) from versiones"), '1aprobada,2borrador');
paso('versión nueva a partir de la aprobada; el técnico no ve los botones de estado');

// 3. Conflicto: dos personas cambian el mismo borrador
await alDia(T.p); await actualizar(G.p);
await T.ctx.setOffline(true);
await T.p.fill('[name=plazo_entrega]', '3 días'); await T.p.getByText('Guardado en este teléfono.').waitFor();
await G.p.goto(URL0 + '#/proyectos'); await G.p.locator('.tarjeta').first().click(); await G.p.locator('.tarjeta').first().click();
await G.p.fill('[name=plazo_entrega]', '9 días'); await G.p.getByText('Guardado en este teléfono.').waitFor(); await alDia(G.p);
await T.ctx.setOffline(false);
await T.p.locator('.pulso', { hasText: 'Revisar cambios' }).click();
await T.p.getByText('Otra persona la cambió').waitFor(); await foto(T.p, '10-conflicto');
assert.equal(sql('select plazo_entrega from versiones where numero=2'), '9 días');
await T.p.click('[data-h=version]'); await alDia(T.p);
assert.equal(sql("select string_agg(numero||coalesce(plazo_entrega,''),',' order by numero) from versiones where numero>1"), '29 días,33 días');
paso('un conflicto no pisa nada: se conservan las dos');

// 4. Respuesta perdida: el servidor guardó, pero el teléfono no se enteró
await T.p.goto(URL0 + '#/'); let cortes = 0;
await T.p.route('**/rest/v1/**', async r => {
  const m = r.request().method(), rpc = r.request().url().includes('guardar_version');
  if (m === 'POST' && (rpc || /clientes|proyectos/.test(r.request().url())) && cortes < 4) { cortes++; await r.fetch(); return r.abort(); }
  return r.continue();
});
await T.p.goto(URL0 + '#/nuevo'); await T.p.selectOption('[name=c_id]', ''); await T.p.fill('[name=c_nombre]', 'Cliente Dos'); await T.p.fill('[name=nombre]', 'Señal mala');
await T.p.click('text=Crear y cotizar'); await T.p.locator('#ev').waitFor(); await T.p.fill('[data-p=descripcion]', 'X'); await T.p.fill('[data-p=precio_unitario]', '10');
for (let i = 0; i < 8 && !(await T.p.locator('.pulso', { hasText: 'Al día' }).count()); i++) {
  await T.p.waitForTimeout(1800); await T.p.evaluate(() => dispatchEvent(new Event('online'))); }
await alDia(T.p); assert.ok(cortes >= 3);
assert.equal(sql("select count(*)||' '||(select count(*) from clientes)||' '||(select count(*) from partidas p join versiones v on v.id=p.version_id join cotizaciones c on c.id=v.cotizacion_id where titulo='Señal mala') from proyectos"), '2 2 1');
paso('si se pierde la respuesta, reintentar no duplica');

// 5. Desactivar a una persona borra los datos de su teléfono
sql("update usuarios set activo=false where correo='t@prueba.gt'");
await T.p.evaluate(() => dispatchEvent(new Event('online')));
await T.p.getByText('Tu acceso está desactivado').waitFor();
assert.equal(await T.p.evaluate(() => new Promise(ok => { const r = indexedDB.open('egr'); r.onsuccess = () => { const q = r.result.transaction('tablas').objectStore('tablas').count(); q.onsuccess = () => ok(q.result); }; })), 0);
paso('usuario desactivado: sale y se borra lo guardado');
await G.p.goto(URL0 + '#/cuenta'); await foto(G.p, '11-cuenta');
assert.deepEqual(errores, []);
await nav.close();
