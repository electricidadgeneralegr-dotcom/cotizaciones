// Recorre el cálculo solar: técnico sin internet, partidas, costos de gerencia y aprobación.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { URL0, sql, nav, errores, telefono, foto, alDia, actualizar, paso } from './comun.mjs';

// Lista de costos inventada, publicada con 25 % de ganancia
const { precios } = JSON.parse(readFileSync(new URL('./solar-casos.json', import.meta.url)));
const T = await telefono('t@prueba.gt'), G = await telefono('g@prueba.gt');
await T.p.goto(URL0 + '#/nuevo');
await T.p.fill('[name=c_nombre]', 'Casa Solar'); await T.p.fill('[name=nombre]', 'Paneles en techo'); await T.p.selectOption('[name=tipo]', 'solar');
await T.p.click('text=Crear y cotizar');
await T.p.click('text=Hacer el cálculo');
await T.p.getByText('todavía no ha publicado la lista').waitFor();
sql(`insert into listas_costos (id, costos, margen, parametros) values ('00000000-0000-0000-0000-0000000000aa', '${JSON.stringify(precios)}', 25, '{}');
  select set_config('request.uid','00000000-0000-0000-0000-000000000001',false); select publicar_precios('00000000-0000-0000-0000-0000000000aa')`);
await actualizar(T.p); await actualizar(G.p);
paso('sin lista de precios publicada, lo dice y no arma partidas');

await T.ctx.setOffline(true);
await T.p.goto(URL0 + '#/proyectos'); await T.p.locator('.tarjeta').first().click(); await T.p.locator('.tarjeta').first().click();
await T.p.click('text=Hacer el cálculo');
await T.p.fill('[name="recibos.0"]', '300'); await T.p.fill('[name="recibos.1"]', '320');
await T.p.locator('.total').waitFor(); await foto(T.p, '20-solar');
await T.p.selectOption('[name="tipo"]', 'hibrido'); await T.p.locator('.cuadro', { hasText: 'Baterías' }).waitFor();
await T.p.selectOption('[name="modo"]', 'cargas'); await T.p.selectOption('#equipo', '0'); await T.p.selectOption('#equipo', '5');
await T.p.locator('.carga').nth(1).waitFor(); await foto(T.p, '21-solar-cargas');
await T.p.selectOption('[name="modo"]', 'directo'); await T.p.selectOption('[name="tipo"]', 'ongrid');
assert.ok(!/Costo|Ganancia/.test(await T.p.locator('#res').innerText()), 'el técnico no ve costos');
const total = (await T.p.locator('#res .total').innerText()).match(/Q [\d,.]+/)[0];
await T.p.getByText('Guardado en este teléfono.').waitFor();
await T.p.reload();
await T.p.locator('.total', { hasText: total }).waitFor();
assert.equal(await T.p.inputValue('[name="recibos.1"]'), '320');
await T.p.click('text=Pasar a la cotización');
await T.p.locator('#ev').waitFor(); await T.p.locator('.total', { hasText: total }).waitFor();
assert.match(await T.p.inputValue('[name=objetivo]'), /conectado a la red/);
await foto(T.p, '22-cotizacion-solar');
await T.p.click('text=Mandar a revisión'); await T.p.getByText('Gerencia la está revisando').waitFor();
await T.ctx.setOffline(false); await alDia(T.p);
assert.equal('Q ' + Number(sql('select total from versiones')).toLocaleString('en-US', { minimumFractionDigits: 2 }), total);
assert.equal(sql("select iva||materiales_incluidos||(calculo_solar#>>'{entradas,recibos,1}')||(lista_precios_id is not null) from versiones"), 'incluidotrue320true');
paso('el técnico calcula sin internet, pasa las partidas y sube con el mismo total');

await actualizar(G.p); await G.p.goto(URL0 + '#/'); await G.p.locator('.tarjeta').first().click();
await G.p.click('text=Abrir el cálculo');
await G.p.locator('#res', { hasText: 'Ganancia' }).waitFor(); await foto(G.p, '23-solar-gerencia');
await G.p.click('text=Pasar a la cotización'); await G.p.click('dialog .pri');
await G.p.locator('#ev').waitFor(); await G.p.locator('.totales', { hasText: '25 %' }).waitFor(); await alDia(G.p);
assert.equal(sql("select estado||(select count(*)=(select count(*) from partidas) from costos_partida) from versiones"), 'en_revisiontrue');
await G.p.locator('[data-p=precio_unitario]').nth(2).fill('1'); await G.p.getByText('Guardado en este teléfono.').waitFor(); await alDia(G.p);
await G.p.goto(URL0 + '#/'); await G.p.locator('.tarjeta').first().click(); await G.p.getByText('alguna partida cambió').waitFor();
await G.p.click('text=Abrir el cálculo'); await G.p.click('text=Pasar a la cotización'); await G.p.click('dialog .pri'); await G.p.locator('#ev').waitFor();
await G.p.click('text=Aprobar cotización'); await G.p.click('dialog .pri'); await G.p.getByText('Marcar enviada').waitFor();
await foto(G.p, '24-solar-aprobada');
paso('gerencia ve costo y ganancia, los pasa a las partidas y aprueba');

await actualizar(T.p); await T.p.goto(URL0 + '#/'); await T.p.locator('.tarjeta').first().click(); await T.p.getByText('Aprobó').waitFor();
await T.p.locator('summary', { hasText: 'Datos eléctricos' }).click(); await T.p.getByText('Breaker AC').waitFor();
assert.ok(!/costo/i.test(await T.p.locator('#vista').innerText()));
const local = await T.p.evaluate(() => new Promise(ok => { const r = indexedDB.open('egr'); r.onsuccess = () => { const q = r.result.transaction('tablas').objectStore('tablas').getAll(); q.onsuccess = () => ok(JSON.stringify(q.result)); }; }));
assert.ok(!/costo|margen/.test(local), 'nada de costos en el teléfono del técnico');
paso('aprobada: el técnico ve el sistema y ningún costo');
assert.deepEqual(errores, []);
await nav.close();
