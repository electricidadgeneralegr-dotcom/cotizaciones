// Informe técnico con fotos: en el campo sin internet, al volver la señal, cerrado y en papel.
import assert from 'node:assert/strict';
import { URL0, sql, nav, errores, telefono, foto, alDia, actualizar, paso } from './comun.mjs';

sql(`insert into empresa (datos) values ('{"nombre":"Empresa de Prueba (EDP)","giro":["RESIDENCIAL, COMERCIAL,","INDUSTRIAL, MANTENIMIENTO,","ASESORÍA Y CONSTRUCCIÓN","DE LÍNEAS"],"direccion":"Calle 1, lote 10, Col. Ejemplo, zona 0, Ciudad de Prueba.","telefonos":"0000-0000 / 1111-1111","correos":"uno@prueba.gt · dos@prueba.gt","nit":"000000-0"}')`);
const T = await telefono('t@prueba.gt'), G = await telefono('g@prueba.gt'), p = T.p;
// Fotos grandes de mentira, unas acostadas y otras paradas.
const imagen = async (k, w, h) => ({ name: `f${k}.png`, mimeType: 'image/png', buffer: Buffer.from(await p.evaluate(([k, w, h]) => {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d');
  x.fillStyle = `hsl(${k * 70} 45% 45%)`; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = '400px sans-serif'; x.fillText(k, w / 2 - 100, h / 2 + 150);
  return c.toDataURL('image/png').split(',')[1];
}, [k, w, h]), 'base64') });
const fotos = await Promise.all([imagen(1, 2400, 1800), imagen(2, 1800, 2400), imagen(3, 2400, 1800), imagen(4, 1800, 2400), imagen(5, 800, 600)]);

// 1. Sin internet
await T.ctx.setOffline(true);
await p.goto(URL0 + '#/nuevo'); await p.fill('[name=c_nombre]', 'Planta Uno'); await p.fill('[name=nombre]', 'Mantenimiento de motores'); await p.fill('[name=lugar]', 'Bodega 3');
await p.click('text=Crear y cotizar'); await p.locator('#ev').waitFor(); await p.click('.volver'); await p.click('#inf'); await p.locator('#ei').waitFor();
await p.fill('[name=servicio]', 'Mantenimiento preventivo'); await p.fill('[name=objetivo]', 'Verificar el estado de los motores.');
await p.fill('[name=actividades]', 'Motores:\nLimpieza general\nMedición de voltaje\nTableros:\nReapriete de terminales');
await p.setInputFiles('#tomar input', fotos.slice(0, 4));
await p.locator('#fotos figure').nth(3).waitFor(); await p.locator('#fotos img[src]').nth(3).waitFor();
await p.locator('[data-f=grupo]').nth(0).fill('Elevador 1'); await p.locator('[data-f=pie]').nth(0).fill('Motor antes de la limpieza');
await p.locator('[data-f=grupo]').nth(1).fill('Elevador 1'); await p.locator('[data-f=pie]').nth(1).fill('Medición de voltaje en la caja de conexiones, lectura 484 V');
await p.locator('[data-f=grupo]').nth(2).fill('Tablero'); await p.locator('[data-f=grupo]').nth(3).fill('Tablero');
await p.setInputFiles('#tomar input', fotos.slice(4));
await p.locator('#fotos figure').nth(4).waitFor();
assert.equal(await p.locator('[data-f=grupo]').nth(4).inputValue(), 'Tablero', 'la foto nueva hereda el equipo');
await p.click('[data-mas=medicion]'); await p.fill('[data-m=punto]', 'Elevador 1'); await p.fill('[data-m=medida]', 'Voltaje L1-L2'); await p.fill('[data-m=valor]', '484 V');
await p.click('[data-mas=hallazgo]'); await p.fill('[data-h=equipo]', 'Elevador 1'); await p.fill('[data-h=descripcion]', 'Bornera quebrada'); await p.fill('[data-h=accion]', 'Reemplazar la bornera'); await p.selectOption('[data-h=prioridad]', 'alta');
await p.click('[data-mas=hallazgo]'); await p.locator('[data-h=descripcion]').nth(1).fill('Terminal floja');
await p.fill('[name=resultados]', 'Los motores quedaron en buen estado.'); await p.fill('[name=recomendaciones]', 'Mantener la frecuencia del mantenimiento'); await p.fill('[name=conclusion]', 'Se completó el trabajo.');
await p.waitForTimeout(900); await p.reload(); await p.locator('#fotos img[src]').nth(4).waitFor();
assert.equal(await p.locator('[data-f=pie]').nth(0).inputValue(), 'Motor antes de la limpieza');
assert.equal(await p.locator('#hs fieldset').count(), 2);
await foto(p, '30-informe');
paso('sin internet se llena el informe con fotos y sobrevive a cerrar la app');
await p.locator('#fotos [data-quitar=foto]').nth(4).click(); await p.locator('#fotos figure').nth(4).waitFor({ state: 'detached' });
await p.locator('[data-mover="1"]').nth(2).click();

// 2. Vuelve la señal: la primera subida guarda el archivo pero se pierde la respuesta
let corte = 0;
await p.route('**/storage/v1/object/**', async r => { if (r.request().method() === 'POST' && !corte++) { await r.fetch(); return r.abort(); } return r.continue(); });
await T.ctx.setOffline(false);
for (let k = 0; k < 8 && !(await p.locator('.pulso', { hasText: 'Al día' }).count()); k++) { await p.waitForTimeout(1200); await p.evaluate(() => dispatchEvent(new Event('online'))); }
await alDia(p); assert.ok(corte >= 5);
assert.equal(sql("select (select count(*) from archivos)||' '||(select count(*) from hallazgos)||' '||jsonb_array_length(contenido->'fotos')||' '||estado from informes"), '4 2 4 borrador');
assert.ok(Number(sql('select max(bytes) from archivos')) < 600000, 'las fotos suben reducidas');
paso('al volver la señal suben las fotos, sin duplicar la que perdió la respuesta');

// 3. Un hallazgo se cotiza y otra persona ve las fotos
await p.locator('[data-cotizar]').first().click(); await p.locator('#ev').waitFor(); await alDia(p);
assert.equal(sql("select c.titulo||' '||coalesce(c.sufijo,'-') from hallazgos h join cotizaciones c on c.id=h.cotizacion_id"), 'Reemplazar la bornera · Elevador 1 A');
await p.goBack(); await p.locator('#ei').waitFor(); await p.getByText(/Cotización EGR-\d+-001-A/).waitFor();
await actualizar(G.p); await G.p.goto(URL0 + '#/'); await G.p.locator('.tarjeta', { hasText: '4 fotos' }).click(); await G.p.locator('#fotos img[src]').nth(3).waitFor();
paso('un hallazgo se vuelve cotización y las fotos se ven en otro teléfono');

// 4. Conflicto entre dos personas
await T.ctx.setOffline(true); await p.fill('[name=conclusion]', 'La del técnico.'); await p.waitForTimeout(900);
await G.p.fill('[name=conclusion]', 'La de gerencia.'); await G.p.waitForTimeout(900); await alDia(G.p);
await T.ctx.setOffline(false); await p.locator('.pulso', { hasText: 'Revisar cambios' }).click(); await p.click('[data-h=mia]'); await alDia(p);
assert.equal(sql("select contenido->>'conclusion' from informes"), 'La del técnico.');
paso('dos personas cambian el informe: la app pregunta cuál se queda');

// 5. Cerrar, sacar en papel, entregar y hacer la versión 2
const guardar = async (q, d, n) => { const [b] = await Promise.all([q.waitForEvent('download'), q.click(`[data-d=${d}]`)]);
  if (process.env.FOTOS) await b.saveAs(`${process.env.FOTOS}/${b.suggestedFilename()}`); assert.match(b.suggestedFilename(), n); };
await p.goto(URL0 + '#/'); await p.locator('.tarjeta', { hasText: '4 fotos' }).click(); await p.locator('#ei').waitFor();
await guardar(p, 'pdf', /^Informe tecnico EGR-\d+-001 v1 BORRADOR\.pdf$/);
await p.click('[data-cerrar]'); await p.click('dialog .pri'); await p.getByText('Marcar entregado').waitFor(); await p.locator('.fotos img[src]').nth(3).waitFor(); await foto(p, '31-informe-cerrado');
await guardar(p, 'pdf', /v1\.pdf$/); await guardar(p, 'word', /v1\.docx$/);
await p.click('[data-a=entregar]'); await p.locator('.chip', { hasText: /^Entregado/ }).waitFor();
assert.equal(sql("select estado||' '||(fecha_entrega is not null) from informes"), 'final true');
await p.click('[data-a=version]'); await p.locator('#ei').waitFor(); await p.locator('#fotos img[src]').nth(3).waitFor(); await alDia(p);
await p.locator('#fotos [data-quitar=foto]').first().click(); await p.waitForTimeout(300); await alDia(p);
assert.equal(sql("select string_agg(numero||estado||jsonb_array_length(contenido->'fotos'), ',' order by numero)||' '||(select count(*) from archivos) from informes"), '1final4,2borrador3 4', 'la versión 1 conserva sus fotos');
paso('se cierra, sale en PDF y Word, se entrega y la versión nueva no toca la anterior');

assert.deepEqual(errores, []);
await nav.close();
