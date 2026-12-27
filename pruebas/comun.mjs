// Piezas comunes de las pruebas en navegador.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const { chromium } = createRequire(process.env.PLAYWRIGHT || import.meta.url)('playwright');
export const URL0 = process.env.URL_PRUEBA || 'http://localhost:8090/';
export const sql = q => { const [c, ...a] = process.env.BASE_PRUEBA.split(' '); return execFileSync(c, [...a, '-c', q]).toString().trim(); };
const fotos = process.env.FOTOS;
export const nav = await chromium.launch();
export const errores = [];
export async function telefono(correo, w = 390) {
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
export const foto = async (p, n) => { if (fotos) await p.screenshot({ path: `${fotos}/${n}.png`, fullPage: true }); };
export const alDia = p => p.locator('.pulso', { hasText: 'Al día' }).waitFor({ timeout: 8000 }).catch(async () => {
  throw new Error('No quedó al día: ' + (await p.locator('.pulso').innerText()) + ' ' + (await p.evaluate(async () => JSON.stringify((await import('./js/datos.js')).cola))));
});
export const actualizar = async p => { await p.goto(URL0 + '#/pendientes'); await p.click('#ya'); await p.getByText('Actualizado', { exact: true }).waitFor(); await alDia(p); };
export const paso = t => console.log('ok  ' + t);
