// Recorre la app como técnico y como gerencia, con y sin internet.
import assert from 'node:assert/strict';
import { URL0, sql, nav, errores, telefono, foto, alDia, actualizar, paso } from './comun.mjs';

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
await T.p.click('[data-d=pdf]'); await T.p.getByText('Faltan los datos del membrete').waitFor();
sql(`insert into empresa (datos) values ('{"nombre":"Empresa de Prueba","giro":["RESIDENCIAL"],"direccion":"Calle 1.","telefonos":"0000","correos":"uno@prueba.gt","nit":"0"}')`);
await actualizar(T.p); await T.p.goBack(); await T.p.getByText('Aprobó').waitFor();
const [baja] = await Promise.all([T.p.waitForEvent('download'), T.p.click('[data-d=pdf]')]);
if (process.env.FOTOS) await baja.saveAs(`${process.env.FOTOS}/general.pdf`);
const bajar = async (tipo, final) => { const [x] = await Promise.all([T.p.waitForEvent('download'), T.p.click(`[data-d=${tipo}]`)]);
  assert.ok(x.suggestedFilename().endsWith(final), x.suggestedFilename()); if (process.env.FOTOS) await x.saveAs(`${process.env.FOTOS}/${x.suggestedFilename()}`); };
await bajar('word', '-001 v1.docx'); await foto(T.p, '13-solo-total');
await T.p.uncheck('#solo-total'); await bajar('pdf', '-001 v1 con precios.pdf'); await bajar('word', '-001 v1 con precios.docx');
// Ningún precio de partida llega al documento del cliente; la cotización guardada los conserva.
const docs = await T.p.evaluate(async () => {
  const { armar } = await import('./js/documento.js');
  const hacer = (soloTotal, iva, cantidad) => armar({ codigo: 'X', cliente: 'C', titulo: 'T', empresa: {}, soloTotal, version: { numero: 1, iva, total: 4202.98, validez_dias: 15, estado: 'aprobada' },
    partidas: [{ descripcion: 'Obra', cantidad, precio_unitario: 1250.55 }, { descripcion: 'Cable', cantidad: 1, precio_unitario: 333.33 }] }).bloques;
  return [1, 3].flatMap(k => ['incluido', 'se_suma', 'no_aplica'].map(i => [JSON.stringify(hacer(true, i, k)), JSON.stringify(hacer(false, i, k))]));
});
for (const [sin, con] of docs) {
  assert.deepEqual(sin.match(/Q [\d,.]+\d/g), ['Q 4,202.98']); assert.ok(sin.includes('Obra') && sin.includes('Cable'));
  assert.ok(con.includes('Q 1,250.55') && con.includes('Q 333.33'));
}
assert.equal(sql("select string_agg(precio_unitario::float::text, ' ' order by orden) from partidas"), '1300 0.335');
paso('al cliente sale solo el total; con un toque salen los precios por partida');
assert.equal(await T.p.locator('[data-estado]').count(), 0);
sql(`update versiones set contenido = contenido || '{"documentos":{"version":1,"pdf":"abc-1_","word":"def"}}' where numero=1`);
const deDrive = T.p.locator('#papel a');
await T.p.evaluate(async () => (await import('./js/datos.js')).sincronizar()); await deDrive.first().waitFor();
assert.deepEqual(await deDrive.evaluateAll(x => x.map(a => a.textContent + ' ' + a.href)), ['PDF https://drive.google.com/file/d/abc-1_/view', 'Word https://drive.google.com/file/d/def/view']);
await foto(T.p, '12-documentos-drive');
await T.p.click('text=Hacer versión nueva'); await T.p.locator('#ev').waitFor(); await T.p.locator('[data-d=word]').waitFor();
assert.equal(await deDrive.count(), 0, 'la versión nueva no hereda los documentos de la anterior');
assert.equal(sql("select string_agg(numero||estado,',' order by numero) from versiones"), '1aprobada,2borrador');
paso('versión nueva a partir de la aprobada; el técnico no ve los botones de estado');
paso('una cotización anterior a la app abre su documento de Drive');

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
