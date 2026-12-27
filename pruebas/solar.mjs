// Compara el cálculo solar con resultados de la calculadora web original (precios inventados).
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { calcular, configurar } from '../docs/js/solar.js';
const { precios, casos } = JSON.parse(readFileSync(new URL('./solar-casos.json', import.meta.url)));
const conf = configurar({ precios, parametros: {} });
casos.forEach(({ entradas, da }, i) => {
  const r = calcular(entradas, conf);
  assert.equal(r.ok, !!da, `caso ${i}`);
  if (!da) return;
  assert.ok(!/"(costo|margen)"/.test(JSON.stringify(r)), 'el resultado no lleva costos ni margen');
  const x = { total: r.total, ahorro: r.ahorro, antes: r.antes, pinv: r.pinv, paneles: r.Nf ?? null, strings: r.strTxt ?? null, generacion: r.genMes ?? null,
    bancoKwh: r.bat?.eF ?? null, breakerDC: r.dc?.brk ?? null, breakerAC: r.ac.brk, cableAC: r.ac.cab.awg, estructura: r.est?.precio ?? null, partidas: r.L.length };
  for (const k in da) {
    if (typeof da[k] === 'number') assert.ok(Math.abs(da[k] - x[k]) <= 1e-9 * Math.max(1, Math.abs(da[k])), `caso ${i}, ${k}: ${x[k]} en vez de ${da[k]}`);
    else assert.equal(x[k], da[k], `caso ${i}, ${k}`);
  }
});
assert.throws(() => configurar({ precios: {} }), /le falta/);
console.log(`ok  cálculo solar igual a la calculadora original en ${casos.length} casos`);
