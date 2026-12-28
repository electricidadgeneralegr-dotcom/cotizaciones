// Calculadora solar de EGR: dimensiona el sistema y arma las partidas a precio de venta.
// Mismo cálculo que la calculadora web y el Excel; pruebas/solar.mjs lo comprueba.
//
// Este archivo es público. Los precios NO van aquí: llegan de la lista que publica gerencia
// (`listas_precios.precios`), y `parametros` puede reemplazar cualquier valor de BASE.
import { num } from './util.js';

const f = (n, d = 0) => (Number.isFinite(n) ? n : 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const stdUp = (v, arr) => arr.find(a => a >= v - 1e-9) ?? Math.ceil(v);
const clon = o => JSON.parse(JSON.stringify(o));
export function mezclar(base, cambios) {
  const o = clon(base);
  for (const k of Object.keys(cambios || {})) {
    const v = cambios[k];
    if (v === undefined) continue;
    o[k] = o[k] && v && typeof o[k] === 'object' && !Array.isArray(o[k]) ? mezclar(o[k], v) : clon(v);
  }
  return o;
}

const BASE = {
  diag: { ok: 90, rev: 75 },
  panel: {
    modelo: 'Trina Vertex N TSM-NEG19RC.70',
    wp: 630,
    voc: 48.9,
    isc: 16.38,
    vmp: 40.68,
    imp: 15.49,
    largo: 2.382,
    ancho: 1.134,
    peso: 33,
    tec: 'N-type i-TOPCon, bifacial doble vidrio',
    eff: 23.3,
    link: 'https://www-cdn.trinasolar.com/wwwstorage/sites/3/DT-M-0113-G-EN_A_Datasheet_Vertex_NEG19RC.70_2025_A.pdf',
    cVoc: -0.24,
    cVmp: -0.3,
  },
  est: {
    riel: 4.2,
    gap: 0.02,
    borde: 0.05,
    gapFila: 0.05,
    maxFila: 8,
    sepLamina: 1.2,
    sepTeja: 1.2,
    sepLosa: 1.6,
    sepSuelo: 2,
    tornLamina: 2,
    tornTeja: 2,
    pernosLosa: 4,
    pernosSuelo: 4,
    pesoEst: 3,
    solDis: 35,
  },
  f: { pr: 80, sobreInv: 25, arranque: 3, dcac: 1.2, simult: 80, fMesOff: 90, etaInv: 93, tmin: 5, tcell: 70, mpptImax: 20 },
  red: { vdcMax: 560, vmin: 60 },
  off: { vdcMax: 450, vmin: 60 },
  lfp: { dod: 90, eta: 95, ah: 100, c: 0.5 },
  pb: { dod: 50, eta: 85, ah: 200, c: 0.2 },
  bos: 12, // material eléctrico: % sobre los equipos
  // Tarifas EEGSA nov 2026 – ene 2027, sin IVA
  tar: {
    btss: { cf: 12.02631, e: 1.419407 },
    bts: { cf: 14.107605, e: 1.435235 },
    btsa: { cf: 14.107605, e: 1.117854, d: 0.263923, p: 0.053458 },
    limSocial: 300,
    iva: 12,
    tasa: 10,
    autoRed: 40,
    autoHib: 75,
    esc: 3,
    degr: 0.5,
    vida: 25,
  },
  // [marca, serie, modelo, kW, MPPT, A por MPPT]; el precio llega con la clave «inv:MODELO»
  cat: [
    ...[
      ['700', 0.7],
      ['1000', 1],
      ['1500', 1.5],
      ['2000', 2],
      ['2500', 2.5],
      ['3000', 3],
      ['3300', 3.3],
    ].map(([n, k]) => ['GoodWe', 'XS G3', `GW${n}-XS-30`, k, 1, 16]),
    ...[3, 3.6, 4.2, 5, 6].map(k => ['GoodWe', 'DNS G4', `GW${k}K-DNS-G40`, k, 2, 20]),
    ...[7.5, 8, 8.5, 10].map(k => ['GoodWe', 'MS G4', `GW${k}K-MS-G40`, k, 3, 20]),
  ],
};
const PRECIOS = ['panelU', 'invRed', 'invHib', 'invOff', 'batLfp', 'batPb', 'moWp', 'moBat', 'tramite', 'desmontaje'];
const PRECIOS_EST = [
  'rielM',
  'empalme',
  'grapaMid',
  'grapaEnd',
  'lfoot',
  'tornillo',
  'sellador',
  'gancho',
  'triangulo',
  'taco',
  'soporteSuelo',
  'dado',
  'tierra',
];

export const TARIFAS_BASE = BASE.tar, BOS_BASE = BASE.bos, CATALOGO = BASE.cat;
// Precios que todavía son de ejemplo. La primera lista no lo anotaba: solo el panel y los inversores eran reales.
export const sinConfirmar = l => l?.parametros?.ejemplo ?? [...PRECIOS, ...PRECIOS_EST].filter(k => k !== 'panelU');

// Une los valores técnicos con una lista de precios publicada. Un inversor sin precio no se ofrece.
export function configurar(lista, sumaIva = false) {
  const p = lista?.precios || {},
    falta = [...PRECIOS, ...PRECIOS_EST].filter(k => !(p[k] > 0));
  if (falta.length) throw new Error('A la lista de precios le falta: ' + falta.join(', '));
  const c = mezclar(BASE, lista.parametros);
  const tomar = ks => Object.fromEntries(ks.map(k => [k, Number(p[k])]));
  return {
    ...c,
    sumaIva,
    precio: { ...tomar(PRECIOS), bos: c.bos },
    pest: tomar(PRECIOS_EST),
    cat: c.cat.filter(m => p['inv:' + m[2]] > 0).map(m => [...m.slice(0, 6), Number(p['inv:' + m[2]])]),
  };
}

export const ENTRADAS = {
  sitio: {
    depto: 'Guatemala',
    hsp: 5,
    servicio: '120/240',
    sombra: '0',
    distDC: 15,
    distAC: 10,
    distBat: 2,
    techo: 'lamina',
    orient: 'portrait',
    filas: 'auto',
    incl: '15',
    largoT: '',
    anchoT: '',
  },
  tipo: 'ongrid',
  cob: '100',
  modo: 'directo',
  recibos: ['', '', '', '', '', ''],
  tarifa: 'auto',
  cargas: [],
  crec: '',
  bat: { tec: 'lfp', autH: '4', autD: '1', crit: '50', pcrit: 1500, motor: '', v: 'auto' },
  ex: {
    tiene: 'no',
    accion: 'ampliacion',
    acople: 'ac',
    anos: '',
    usaApp: false,
    inv: [{ marca: '', modelo: '', kw: '', q: 1 }],
    pan: [{ marca: '', w: '', q: '' }],
    bat: { tiene: false, tec: 'lfp', kwh: '' },
    ent: ['', '', '', '', '', ''],
    rec: ['', '', '', '', '', ''],
    gen: ['', '', '', '', '', ''],
  },
};

export const HSP = {
  'Alta Verapaz': 4.3,
  'Baja Verapaz': 5.0,
  Chimaltenango: 5.0,
  Chiquimula: 5.4,
  'El Progreso': 5.5,
  Escuintla: 5.3,
  Guatemala: 5.0,
  Huehuetenango: 5.0,
  Izabal: 4.5,
  Jalapa: 5.2,
  Jutiapa: 5.4,
  Petén: 4.8,
  Quetzaltenango: 5.0,
  Quiché: 4.9,
  Retalhuleu: 5.1,
  Sacatepéquez: 5.0,
  'San Marcos': 4.9,
  'Santa Rosa': 5.3,
  Sololá: 5.0,
  Suchitepéquez: 5.1,
  Totonicapán: 5.0,
  Zacapa: 5.6,
};
// [nombre, W, horas/día, motor, crítica]
export const PRESETS = [
  ['Refrigeradora', 150, 8, 1, 1],
  ['Foco LED', 9, 5, 0, 1],
  ['TV LED', 100, 5, 0, 0],
  ['Router / módem', 15, 24, 0, 1],
  ['Ventilador', 60, 8, 1, 0],
  ['Bomba de agua 1/2 HP', 375, 1, 1, 1],
  ['Bomba de agua 1 HP', 750, 1, 1, 1],
  ['Licuadora', 400, 0.2, 1, 0],
  ['Microondas', 1200, 0.3, 0, 0],
  ['Plancha', 1000, 0.5, 0, 0],
  ['Lavadora', 500, 1, 1, 0],
  ['Ducha eléctrica', 3500, 0.5, 0, 0],
  ['Computadora', 150, 4, 0, 1],
  ['Laptop', 65, 4, 0, 1],
  ['Cargador de celular', 10, 3, 0, 1],
  ['Aire acondicionado 12,000 BTU', 1100, 8, 1, 0],
  ['Aire acondicionado inverter 12,000 BTU', 800, 8, 1, 0],
  ['Congelador', 200, 8, 1, 1],
  ['Cafetera', 800, 0.3, 0, 0],
  ['Olla arrocera', 700, 0.5, 0, 0],
  ['Secadora de pelo', 1500, 0.2, 0, 0],
  ['Portón eléctrico', 400, 0.1, 1, 1],
  ['Cámaras CCTV (DVR)', 40, 24, 0, 1],
];
const INV = [0.5, 1, 1.5, 2, 3, 3.6, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30];
const BRK_AC = [15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 125, 150, 175, 200, 225, 250];
const BRK_DC = [10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500];
const FUS_PV = [10, 12, 15, 20, 25, 30];
const PV_CAB = [
  [4, 32, '12 AWG'],
  [6, 41, '10 AWG'],
  [10, 57, '8 AWG'],
  [16, 76, '6 AWG'],
];
// [AWG, mm², ampacidad 75 °C, breaker máx]
const AWG = [
  ['14', 2.08, 20, 15],
  ['12', 3.31, 25, 20],
  ['10', 5.26, 35, 30],
  ['8', 8.37, 50, 50],
  ['6', 13.3, 65, 65],
  ['4', 21.2, 85, 85],
  ['3', 26.7, 100, 100],
  ['2', 33.6, 115, 115],
  ['1', 42.4, 130, 130],
  ['1/0', 53.5, 150, 150],
  ['2/0', 67.4, 175, 175],
  ['3/0', 85, 200, 200],
  ['4/0', 107, 230, 230],
  ['250 kcmil', 127, 255, 255],
  ['300 kcmil', 152, 285, 285],
  ['350 kcmil', 177, 310, 310],
  ['500 kcmil', 253, 380, 380],
];
const RHO = 0.0217; // Ω·mm²/m cobre a 75 °C
export const TIPO_N = { ongrid: 'On-grid (a red)', hibrido: 'Híbrido con baterías', offgrid: 'Off-grid (aislado)' };
function pickAWG(minAmp, L, I, V, maxPct, fac) {
  for (const a of AWG) {
    const drop = ((fac * L * I * RHO) / a[1] / V) * 100;
    if (a[2] >= minAmp && drop <= maxPct) return { awg: a[0] + ' AWG', mm2: a[1], drop };
  }
  const a = AWG[AWG.length - 1];
  return { awg: a[0], mm2: a[1], drop: ((fac * L * I * RHO) / a[1] / V) * 100, over: true };
}
function pickPV(minAmp, L, I, V, maxPct) {
  for (const c of PV_CAB) {
    const drop = ((2 * L * I * RHO) / c[0] / V) * 100;
    if (c[1] >= minAmp && drop <= maxPct) return { t: c[0] + ' mm² PV (' + c[2] + ')', drop };
  }
  const c = PV_CAB[PV_CAB.length - 1];
  return { t: c[0] + ' mm² PV (' + c[2] + ')', drop: ((2 * L * I * RHO) / c[0] / V) * 100, over: true };
}
function egc(brk) {
  return brk <= 15
    ? '14 AWG'
    : brk <= 20
      ? '12 AWG'
      : brk <= 60
        ? '10 AWG'
        : brk <= 100
          ? '8 AWG'
          : brk <= 200
            ? '6 AWG'
            : brk <= 300
              ? '4 AWG'
              : '3 AWG';
}

/* ===== ESTRUCTURA ===== */
export const TECHO_N = {
  lamina: 'Lámina troquelada / acanalada',
  teja: 'Teja',
  losa: 'Losa de concreto (soporte inclinado)',
  suelo: 'Suelo / estructura metálica',
};
function estructura(N, s, c, warn) {
  const P = c.panel,
    E = c.est,
    pe = c.pest,
    cl = s.sitio,
    t = cl.techo || 'lamina',
    port = cl.orient !== 'landscape';
  const dimFila = port ? P.ancho : P.largo,
    dimProf = port ? P.largo : P.ancho;
  const incl = t === 'losa' || t === 'suelo',
    ang = incl ? num(cl.incl) : 0;
  const largoT = num(cl.largoT),
    anchoT = num(cl.anchoT);
  let maxFila = E.maxFila;
  if (largoT > 0) maxFila = Math.max(1, Math.floor((largoT - 2 * E.borde + E.gap) / (dimFila + E.gap)));
  let filas = cl.filas === 'auto' ? Math.ceil(N / maxFila) : Math.max(1, Math.min(N, num(cl.filas) || 1));
  const base = Math.floor(N / filas),
    extra = N % filas,
    rows = [];
  for (let i = 0; i < filas; i++) rows.push(base + (i < extra ? 1 : 0));
  const sep = { lamina: E.sepLamina, teja: E.sepTeja, losa: E.sepLosa, suelo: E.sepSuelo }[t];
  let piezas = 0,
    empalmes = 0,
    rielM = 0,
    mid = 0,
    end = 0,
    apoyos = 0,
    lineas = 0,
    Lmax = 0;
  rows.forEach(n => {
    const L = n * dimFila + (n - 1) * E.gap + 2 * E.borde;
    Lmax = Math.max(Lmax, L);
    const pz = Math.ceil(L / E.riel - 1e-9);
    piezas += 2 * pz;
    empalmes += 2 * (pz - 1);
    rielM += 2 * L;
    mid += 2 * (n - 1);
    end += 4;
    lineas += 2;
    const a = Math.ceil(L / sep - 1e-9) + 1;
    apoyos += incl ? a : 2 * a;
  });
  const rad = (ang * Math.PI) / 180,
    H = dimProf * Math.sin(rad),
    proj = incl ? dimProf * Math.cos(rad) : dimProf;
  const sepFilas = incl ? H / Math.tan((E.solDis * Math.PI) / 180) : E.gapFila;
  const prof = filas * proj + (filas - 1) * sepFilas,
    huella = Lmax * prof;
  if (largoT > 0 && Lmax > largoT + 1e-6)
    warn.push(`La fila más larga mide ${f(Lmax, 2)} m y el techo tiene ${f(largoT, 2)} m de largo útil. Aumenta el número de filas.`);
  if (anchoT > 0 && prof > anchoT + 1e-6)
    warn.push(`Las ${filas} filas ocupan ${f(prof, 2)} m hacia la pendiente y el techo tiene ${f(anchoT, 2)} m de ancho útil.`);
  const it = [
    ['Riel de aluminio ' + f(E.riel, 2) + ' m', piezas, E.riel * pe.rielM],
    ['Empalme de riel', empalmes, pe.empalme],
    ['Grapa intermedia', mid, pe.grapaMid],
    ['Grapa final', end, pe.grapaEnd],
  ];
  if (t === 'lamina') {
    it.push(
      ['L-foot con empaque EPDM', apoyos, pe.lfoot],
      ['Tornillo autorroscante con arandela EPDM', apoyos * E.tornLamina, pe.tornillo],
      ['Sellador para lámina', Math.ceil(apoyos / 20), pe.sellador],
    );
  } else if (t === 'teja') {
    it.push(['Gancho para teja', apoyos, pe.gancho], ['Tornillo para madera / costanera', apoyos * E.tornTeja, pe.tornillo]);
  } else if (t === 'losa') {
    it.push(
      [`Soporte triangular ${ang}°`, apoyos, pe.triangulo],
      ['Taco expansivo 3/8"', apoyos * E.pernosLosa, pe.taco],
      ['Sellador / impermeabilizante', Math.ceil((apoyos * E.pernosLosa) / 20), pe.sellador],
    );
  } else {
    it.push(
      [`Soporte de suelo ${ang}° (pata delantera y trasera)`, apoyos, pe.soporteSuelo],
      ['Dado de concreto', apoyos * 2, pe.dado],
      ['Perno de anclaje', apoyos * E.pernosSuelo, pe.taco],
    );
  }
  it.push(['Terminal de tierra para riel', lineas, pe.tierra]);
  const items = it.filter(x => x[1] > 0),
    precio = items.reduce((a, x) => a + x[1] * x[2], 0);
  const peso = (P.peso + E.pesoEst) * N,
    carga = peso / (N * P.largo * P.ancho);
  const apoyoN = t === 'lamina' ? 'L-feet' : t === 'teja' ? 'ganchos' : t === 'losa' ? 'triángulos' : 'soportes';
  return {
    t,
    port,
    incl,
    ang,
    filas,
    rows,
    maxFila,
    sep,
    Lmax,
    rielM,
    piezas,
    empalmes,
    mid,
    end,
    apoyos,
    apoyoN,
    lineas,
    H,
    hTras: incl ? H + 0.1 : 0,
    proj,
    sepFilas,
    prof,
    huella,
    items,
    precio,
    peso,
    carga,
    distrib: rows.join(' + '),
  };
}

/* ===== SISTEMA EXISTENTE (modo avanzado) ===== */
export const ACC_N = { ampliacion: 'Ampliación', reemplazo: 'Reemplazo', baterias: 'Agregar baterías' };
function existente(c, s, eff) {
  const x = s.ex,
    T = c.tar;
  const kwp = x.pan.reduce((a, p) => a + num(p.w) * num(p.q), 0) / 1000,
    nPan = x.pan.reduce((a, p) => a + num(p.q), 0);
  const kwInv = x.inv.reduce((a, i) => a + num(i.kw) * num(i.q), 0),
    nInv = x.inv.reduce((a, i) => a + num(i.q), 0);
  const k = Math.pow(1 - T.degr / 100, num(x.anos)),
    genEst = kwp * k * eff * 30.4;
  let n = 0,
    sE = 0,
    sR = 0,
    sG = 0,
    nApp = 0,
    sApp = 0;
  for (let i = 0; i < 6; i++) {
    const e = num(x.ent[i]),
      r = num(x.rec[i]);
    if (!(e > 0 || r > 0)) continue;
    n++;
    sE += e;
    sR += r;
    const g = num(x.gen[i]);
    const app = x.usaApp && g > 0;
    if (app) {
      nApp++;
      sApp += g;
    }
    sG += app ? g : genEst;
  }
  const ent = n ? sE / n : 0,
    rec = n ? sR / n : 0,
    gen = n ? sG / n : genEst;
  const consReal = n ? ent + gen - rec : 0,
    noReg = n ? Math.max(0, gen - rec) : 0;
  const fact = sin => sin * (1 + T.iva / 100) + (sin * T.tasa) / 100;
  const factura = n ? fact(T.btsa.cf + Math.max(0, ent - rec) * T.btsa.e + ent * (T.btsa.d + T.btsa.p)) : 0;
  const genApp = nApp ? sApp / nApp : 0,
    ratio = nApp && genEst > 0 ? genApp / genEst : null;
  const estado = ratio == null ? null : ratio * 100 >= c.diag.ok ? 'Normal' : ratio * 100 >= c.diag.rev ? 'Revisar' : 'Falla probable';
  const bx = x.bat.tiene ? (x.bat.tec === 'lfp' ? c.lfp : c.pb) : null,
    exBat = x.bat.tiene ? num(x.bat.kwh) : 0,
    exUtil = bx ? (exBat * bx.dod) / 100 : 0;
  return {
    kwp,
    nPan,
    kwInv,
    nInv,
    k,
    genEst,
    n,
    ent,
    rec,
    gen,
    consReal,
    noReg,
    factura,
    genApp,
    nApp,
    ratio,
    estado,
    libre: kwInv * c.f.dcac - kwp,
    exBat,
    exUtil,
    fuente: nApp ? 'app del inversor' : 'estimada',
  };
}
function calcBat(o) {
  const { c, s, warn, notes, EX, kwhMes, kwhDia, critFrac, kwhCritDia, pCont, pMotor, pSurge, hsp, sombra, eff, nRec } = o,
    T = c.tar,
    pz = c.precio;
  const acop = s.ex.acople === 'hibrido' ? 'hibrido' : 'ac',
    sob = 1 + c.f.sobreInv / 100,
    bt = s.bat.tec === 'lfp' ? c.lfp : c.pb;
  const pinvReq =
    acop === 'ac' ? Math.max((pCont * sob) / 1000, pSurge / 2000, 0.5) : Math.max(EX.kwp / c.f.dcac, (pCont * sob) / 1000, pSurge / 2000);
  const pinv = stdUp(pinvReq, INV);
  if (!(pCont > 0)) warn.push('Falta la potencia simultánea de las cargas a respaldar; el inversor puede quedar corto.');
  if (pSurge > pinv * 2000)
    warn.push('El pico de arranque supera 2 veces la potencia del inversor. Verifica la capacidad de sobrecarga del equipo elegido.');
  const vb = s.bat.v === 'auto' ? 48 : num(s.bat.v),
    lfp = s.bat.tec === 'lfp',
    vNom = lfp ? (vb * 16) / 15 : vb;
  const eReq = (kwhCritDia * num(s.bat.autH)) / 24,
    eUtil = Math.max(0, eReq - EX.exUtil);
  const eNom = eUtil / (((bt.dod / 100) * c.f.etaInv) / 100),
    iBat = (pinv * 1000) / ((vNom * c.f.etaInv) / 100);
  const pDesc = pCont > 0 ? Math.min(pinv * 1000, pCont * sob) : pinv * 1000,
    iDesc = pDesc / ((vNom * c.f.etaInv) / 100);
  let bat;
  if (eUtil <= 0) {
    bat = { vb, vNom, lfp, eUtil: 0, eNom: 0, iBat, serie: 0, paral: 0, n: 0, ahF: 0, eF: 0, modulo: '—' };
    notes.push('Las baterías existentes ya cubren la autonomía pedida; solo se cotiza el inversor híbrido.');
  } else {
    const ahE = (eNom * 1000) / vNom,
      ahI = iDesc / bt.c,
      ahReq = Math.max(ahE, ahI),
      serie = lfp ? 1 : vb / 12,
      paral = Math.max(1, Math.ceil(ahReq / bt.ah)),
      ahF = paral * bt.ah;
    if (ahI > ahE) notes.push(`El banco se aumentó por la corriente de descarga de las cargas (${f(iDesc, 0)} A; máx. ${bt.c} C).`);
    bat = {
      vb,
      vNom,
      lfp,
      eUtil,
      eNom,
      iBat,
      ahReq,
      serie,
      paral,
      n: serie * paral,
      ahF,
      eF: (vNom * ahF) / 1000,
      modulo: lfp ? `${f(vNom, 1)} V ${bt.ah} Ah (${f((vNom * bt.ah) / 1000, 2)} kWh)` : `12 V ${bt.ah} Ah`,
    };
  }
  if (EX.exBat > 0)
    notes.push(
      `Se descontaron ${f(EX.exUtil, 2)} kWh útiles de las baterías existentes. Verifica que sean compatibles con el inversor híbrido nuevo.`,
    );
  if (acop === 'ac')
    notes.push('Acople AC: el inversor de red existente se queda; el híbrido se conecta en el lado AC y respalda las cargas críticas.');
  else
    notes.push(
      `El inversor híbrido toma los ${f(EX.kwp, 2)} kWp existentes: verifica que el Voc de los strings actuales quepa en su rango de entrada.`,
    );
  const tri = s.sitio.servicio === '208',
    vac = tri ? 208 : pinv >= 2 ? 240 : 120,
    iac = (pinv * 1000) / (vac * (tri ? Math.sqrt(3) : 1)),
    brkAC = stdUp(1.25 * iac, BRK_AC);
  const acO = {
    vac,
    iac,
    brk: brkAC,
    polos: tri ? '3 polos' : vac === 240 ? '2 polos' : '1 polo',
    cab: pickAWG(brkAC, num(s.sitio.distAC), iac, vac, 2, tri ? Math.sqrt(3) : 2),
    egc: egc(brkAC),
    spd: tri ? 'Tipo 2, 3F 150/275 V' : vac === 240 ? 'Tipo 2, 2 polos 150 V L-N' : 'Tipo 2, 150 V',
  };
  const bb = stdUp(iBat * 1.25, BRK_DC),
    bp = { brk: bb, cab: pickAWG(bb, num(s.sitio.distBat), iBat, vNom, 1, 2), egc: egc(bb) };
  const L = [['Inversor híbrido' + (acop === 'ac' ? ' (acople AC)' : ''), `${f(pinv, 1)} kW`, pinv * pz.invHib]];
  if (bat.n > 0)
    L.push(['Banco de baterías ' + (lfp ? 'LiFePO4' : 'plomo-ácido'), `${bat.n} u · ${f(bat.eF, 2)} kWh`, bat.eF * (lfp ? pz.batLfp : pz.batPb)]);
  const equipos = L.reduce((a, l) => a + l[2], 0);
  L.push(['Material eléctrico, protecciones y canalización', 'Global', (equipos * pz.bos) / 100]);
  L.push(['Instalación y puesta en marcha', 'Global', pz.moBat]);
  const venta = L.reduce((a, l) => a + l[2], 0),
    iva = c.sumaIva ? (venta * T.iva) / 100 : 0,
    total = venta + iva;
  const horas = kwhCritDia > 0 ? ((((bat.eF * bt.dod) / 100) * c.f.etaInv) / 100 + EX.exUtil) / (kwhCritDia / 24) : 0;
  return {
    ok: true,
    modoBat: true,
    acop,
    tipo: 'hibrido',
    hsp,
    sombra,
    eff,
    kwhMes,
    kwhDia,
    critFrac,
    kwhCritDia,
    nRec,
    pCont,
    pMotor,
    pSurge,
    pinv,
    pinvReq,
    bat,
    ac: acO,
    bp,
    L,
    venta,
    iva,
    total,
    EX,
    eReq,
    horas,
    warn,
    notes,
    antes: EX.factura,
    desp: EX.factura,
    ahorro: 0,
    ta: 'btsa',
  };
}
export function calcular(s, c) {
  const warn = [],
    notes = [],
    T = c.tar,
    P = c.panel;
  const tipo = s.tipo,
    hsp = num(s.sitio.hsp) || 5,
    sombra = num(s.sitio.sombra) / 100;
  const crec = 1 + num(s.crec) / 100;
  const pr = c.f.pr / 100,
    eff = hsp * pr * (1 - sombra);
  const exA = s.ex.tiene === 'si',
    acc = exA ? s.ex.accion : null,
    EX = exA ? existente(c, s, eff) : null;
  let base = 0,
    critFrac = 1,
    pCont = 0,
    pMotor = 0,
    nRec = 0,
    kwhCritDia = 0;
  if (s.modo === 'directo') {
    const v = s.recibos.map(num).filter(x => x > 0);
    nRec = v.length;
    base = nRec ? v.reduce((a, b) => a + b, 0) / nRec : 0;
    if (EX && EX.n > 0) {
      base = EX.consReal;
      nRec = EX.n;
    }
    if (tipo === 'hibrido' || acc === 'baterias') critFrac = num(s.bat.crit) / 100;
    pCont = num(s.bat.pcrit);
    pMotor = num(s.bat.motor);
  } else {
    let tot = 0,
      cr = 0;
    s.cargas.forEach(l => {
      const e = (num(l.w) * num(l.q) * num(l.h)) / 1000;
      tot += e;
      if (l.crit) cr += e;
    });
    base = tot * 30.4;
    critFrac = tipo === 'hibrido' || acc === 'baterias' ? (tot ? cr / tot : 0) : 1;
    const rel = s.cargas.filter(l => (tipo === 'offgrid' && acc !== 'baterias') || l.crit);
    pCont = (rel.reduce((a, l) => a + num(l.w) * num(l.q), 0) * c.f.simult) / 100;
    pMotor = rel.filter(l => l.motor).reduce((m, l) => Math.max(m, num(l.w)), 0);
  }
  const kwhMes = base * crec,
    kwhDia = kwhMes / 30.4;
  kwhCritDia = kwhDia * critFrac;
  if (EX && s.modo === 'directo' && EX.n > 0 && EX.consReal <= 0)
    return {
      ok: false,
      msg: 'Los datos del sistema existente dan un consumo real de cero o negativo. Revisa la energía entregada, la recibida y la generación.',
      EX,
    };
  if (!(kwhMes > 0))
    return {
      ok: false,
      msg: exA && s.modo === 'directo' ? 'Falta la energía entregada y recibida de los recibos BTSA (paso «Sistema existente»).' : null,
      EX,
    };
  const pSurge = pCont + pMotor * (c.f.arranque - 1);
  if (EX && EX.kwp <= 0) warn.push('Faltan los paneles del sistema existente.');
  if (acc === 'baterias')
    return calcBat({ c, s, warn, notes, EX, kwhMes, kwhDia, critFrac, kwhCritDia, pCont, pMotor, pSurge, hsp, sombra, eff, nRec });
  const bt = s.bat.tec === 'lfp' ? c.lfp : c.pb;
  let kwp = tipo === 'offgrid' ? kwhDia / ((((eff * c.f.fMesOff) / 100) * bt.eta) / 100) : (kwhDia * num(s.cob)) / 100 / eff;
  if (acc === 'ampliacion') {
    const falta = (kwhMes * num(s.cob)) / 100 - EX.gen;
    if (falta <= kwhMes * 0.02)
      return {
        ok: false,
        msg: `El sistema actual genera ${f(EX.gen, 0)} kWh/mes y ya cubre el ${f((EX.gen / kwhMes) * 100, 0)} % del consumo real (${f(kwhMes, 0)} kWh/mes). No hace falta ampliar; considera la opción de agregar baterías.`,
        EX,
      };
    kwp = falta / (eff * 30.4);
  }
  let N = Math.max(1, Math.ceil((kwp * 1000) / P.wp));
  // Strings
  const lim = tipo === 'offgrid' ? c.off : c.red;
  const vocMax = P.voc * (1 + (P.cVoc / 100) * (c.f.tmin - 25));
  const vmpHot = P.vmp * (1 + (P.cVmp / 100) * (c.f.tcell - 25));
  const ppsMax = Math.max(1, Math.floor(lim.vdcMax / vocMax));
  const ppsMin = Math.max(1, Math.ceil(lim.vmin / vmpHot));
  if (ppsMin > ppsMax) warn.push('El rango de voltaje DC del inversor no es compatible con el panel de referencia. Consulta con gerencia.');
  if (N < ppsMin) {
    notes.push(
      `Se subió de ${N} a ${ppsMin} paneles: es el mínimo en serie para que arranque el MPPT (${lim.vmin} V con calor). Alternativa: microinversores.`,
    );
    N = ppsMin;
  }
  let strPorMppt = Math.max(1, Math.floor(c.f.mpptImax / P.imp));
  const nStr = Math.ceil(N / ppsMax),
    pps = Math.ceil(N / nStr);
  const desig = strPorMppt === 1 && nStr > 1 && N % nStr !== 0 && pps - 1 >= ppsMin;
  const Nf = desig ? N : nStr * pps,
    nHi = desig ? N - (pps - 1) * nStr : nStr,
    ppsLo = desig ? pps - 1 : pps;
  const strTxt = desig ? `${nHi} × ${pps} + ${nStr - nHi} × ${ppsLo}` : `${nStr} × ${pps}`;
  if (Nf > N) notes.push(`Se ajustó de ${N} a ${Nf} paneles para formar ${nStr} string(s) iguales de ${pps}.`);
  const kwpF = (Nf * P.wp) / 1000;
  let par = Math.min(strPorMppt, nStr),
    nMppt = Math.ceil(nStr / strPorMppt);
  // Inversor
  const sob = 1 + c.f.sobreInv / 100;
  let pinvReq;
  if (tipo === 'ongrid') pinvReq = kwpF / c.f.dcac;
  else if (tipo === 'hibrido') pinvReq = Math.max(kwpF / c.f.dcac, (pCont * sob) / 1000, pSurge / 2000);
  else pinvReq = Math.max((pCont * sob) / 1000, pSurge / 2000, 0.5);
  const invEx = acc === 'ampliacion' && EX.kwInv > 0 && kwpF <= EX.libre + 1e-9;
  if (invEx)
    notes.push(
      `Los ${f(kwpF, 2)} kWp nuevos caben en la capacidad libre del inversor existente (${f(EX.libre, 2)} kWp): no se cotiza inversor. Verifica que tenga entradas MPPT libres y que el voltaje del string sea compatible.`,
    );
  else if (acc === 'ampliacion' && EX.kwInv > 0)
    notes.push(
      `El inversor existente solo tiene ${f(Math.max(0, EX.libre), 2)} kWp libres; se agrega un inversor para los ${f(kwpF, 2)} kWp nuevos.`,
    );
  let modelo = null;
  if (tipo === 'ongrid' && !invEx) {
    const ok = c.cat.filter(m => num(m[3]) >= pinvReq - 1e-9 && num(m[4]) >= nStr && num(m[5]) >= P.imp);
    if (ok.length) {
      const kmin = Math.min(...ok.map(m => num(m[3])));
      modelo = ok.filter(m => num(m[3]) === kmin).sort((a, b) => num(a[6]) - num(b[6]))[0];
    } else notes.push(`Ningún inversor del catálogo cubre ${f(pinvReq, 2)} kW con ${nStr} string(s); se cotiza un inversor de red genérico por kW.`);
  }
  const pinv = invEx ? EX.kwInv : modelo ? num(modelo[3]) : stdUp(pinvReq, INV);
  if (modelo) {
    strPorMppt = Math.max(1, Math.floor(num(modelo[5]) / P.imp));
    par = Math.min(strPorMppt, nStr);
    nMppt = Math.ceil(nStr / strPorMppt);
  }
  if (tipo !== 'ongrid' && !(pCont > 0)) warn.push('Falta la potencia simultánea de las cargas a respaldar; el inversor puede quedar corto.');
  if (tipo !== 'ongrid' && pSurge > pinv * 2000)
    warn.push('El pico de arranque supera 2 veces la potencia del inversor. Verifica la capacidad de sobrecarga del equipo elegido.');
  if (tipo === 'offgrid' && kwpF > pinv * 1.3) notes.push(`El MPPT (controlador de carga) debe aceptar al menos ${f(kwpF, 2)} kWp de paneles.`);
  // Baterías
  let bat = null;
  if (tipo !== 'ongrid') {
    const vb = s.bat.v === 'auto' ? (tipo === 'hibrido' ? 48 : pinv <= 1 ? 12 : pinv <= 3 ? 24 : 48) : num(s.bat.v);
    const lfp = s.bat.tec === 'lfp',
      vNom = lfp ? (vb * 16) / 15 : vb;
    const eUtil = tipo === 'hibrido' ? (kwhCritDia * num(s.bat.autH)) / 24 : kwhDia * num(s.bat.autD);
    const eNom = eUtil / (((bt.dod / 100) * c.f.etaInv) / 100);
    const iBat = (pinv * 1000) / ((vNom * c.f.etaInv) / 100); // corriente máx. (protección y cable)
    const pDesc = pCont > 0 ? Math.min(pinv * 1000, pCont * sob) : pinv * 1000;
    const iDesc = pDesc / ((vNom * c.f.etaInv) / 100); // corriente de la carga respaldada
    const ahE = (eNom * 1000) / vNom,
      ahI = iDesc / bt.c,
      ahReq = Math.max(ahE, ahI);
    const serie = lfp ? 1 : vb / 12,
      paral = Math.max(1, Math.ceil(ahReq / bt.ah));
    const ahF = paral * bt.ah,
      eF = (vNom * ahF) / 1000;
    if (ahI > ahE)
      notes.push(`El banco se aumentó por la corriente de descarga de las cargas (${f(iDesc, 0)} A; máx. ${bt.c} C para esta tecnología).`);
    if (!lfp && paral > 3)
      warn.push(`Banco de plomo con ${paral} ramas en paralelo: no se recomiendan más de 3. Considera baterías de mayor Ah o litio.`);
    bat = {
      vb,
      vNom,
      lfp,
      eUtil,
      eNom,
      iBat,
      ahReq,
      serie,
      paral,
      n: serie * paral,
      ahF,
      eF,
      modulo: lfp ? `${f(vNom, 1)} V ${bt.ah} Ah (${f((vNom * bt.ah) / 1000, 2)} kWh)` : `12 V ${bt.ah} Ah`,
    };
  }
  // Protecciones DC
  const iscPar = P.isc * par,
    vStr = vocMax * pps;
  const dc = {
    brk: stdUp(1.56 * iscPar, BRK_DC),
    vRat: vStr <= 550 ? '600 VDC' : '1000 VDC',
    fus: par >= 3 ? stdUp(1.56 * P.isc, FUS_PV) + ' A gPV' : 'No requerido (≤ 2 strings en paralelo por MPPT)',
    cab: pickPV(1.56 * iscPar, num(s.sitio.distDC), P.imp * par, P.vmp * pps, 1.5),
    spd: vStr <= 550 ? 'Tipo 2, 600 VDC' : 'Tipo 2, 1000 VDC',
  };
  dc.egc = egc(dc.brk);
  if (dc.cab.over) warn.push('La caída de tensión DC supera 1.5 % aun con 16 mm². Acorta la distancia o divide strings.');
  // Protecciones AC
  const tri = s.sitio.servicio === '208';
  const vac = tri ? 208 : pinv >= 2 ? 240 : 120;
  const iac = (pinv * 1000) / (vac * (tri ? Math.sqrt(3) : 1));
  const brkAC = stdUp(1.25 * iac, BRK_AC);
  const cabAC = pickAWG(brkAC, num(s.sitio.distAC), iac, vac, 2, tri ? Math.sqrt(3) : 2);
  const ac = {
    vac,
    iac,
    brk: brkAC,
    polos: tri ? '3 polos' : vac === 240 ? '2 polos' : '1 polo',
    cab: cabAC,
    egc: egc(brkAC),
    spd: tri ? 'Tipo 2, 3F 150/275 V' : vac === 240 ? 'Tipo 2, 2 polos 150 V L-N' : 'Tipo 2, 150 V',
  };
  if (cabAC.over) warn.push('La caída de tensión AC es alta para la distancia indicada.');
  let bp = null;
  if (bat) {
    const ib = bat.iBat * 1.25;
    const brk = stdUp(ib, BRK_DC);
    bp = { brk, cab: pickAWG(brk, num(s.sitio.distBat), bat.iBat, bat.vNom, 1, 2) };
    bp.egc = egc(brk);
  }
  // Generación
  const genMes = kwpF * eff * 30.4,
    area = Nf * P.largo * P.ancho;
  const est = estructura(Nf, s, c, warn);
  // Cotización
  const pz = c.precio,
    invP = tipo === 'ongrid' ? pz.invRed : tipo === 'hibrido' ? pz.invHib : pz.invOff;
  const invNom = modelo
    ? `Inversor de red ${modelo[0]} ${modelo[2]}`
    : 'Inversor ' + (tipo === 'ongrid' ? 'de red' : tipo === 'hibrido' ? 'híbrido' : 'off-grid');
  const L = [['Paneles solares ' + (P.modelo || ''), `${Nf} × ${P.wp} Wp`, Nf * pz.panelU, Nf, 'u']];
  if (!invEx) L.push([invNom, `${f(pinv, 1)} kW` + (modelo ? ` · ${modelo[4]} MPPT` : ''), modelo ? num(modelo[6]) : pinv * invP]);
  if (bat)
    L.push([
      'Banco de baterías ' + (bat.lfp ? 'LiFePO4' : 'plomo-ácido'),
      `${bat.n} u · ${f(bat.eF, 2)} kWh`,
      bat.eF * (bat.lfp ? pz.batLfp : pz.batPb),
    ]);
  const equipos = L.reduce((a, l) => a + l[2], 0);
  L.push(['Estructura de montaje y anclajes', `${TECHO_N[est.t].split(' (')[0]} · ${est.filas} fila(s)`, est.precio]);
  L.push(['Material eléctrico, protecciones y canalización', 'Global', (equipos * pz.bos) / 100]);
  L.push(['Instalación y puesta en marcha', 'Global', kwpF * 1000 * pz.moWp + (bat ? pz.moBat : 0)]);
  if (acc === 'reemplazo') L.push(['Desmontaje del sistema existente', `${EX.nPan} paneles · ${EX.nInv} inversor(es)`, EX.nPan * pz.desmontaje]);
  if (tipo !== 'offgrid' && pz.tramite > 0)
    L.push([exA ? 'Actualización del trámite de autoproductor' : 'Trámite de usuario autoproductor', 'Global', pz.tramite]);
  const venta = L.reduce((a, l) => a + l[2], 0);
  const iva = c.sumaIva ? (venta * T.iva) / 100 : 0,
    total = venta + iva;
  // Ahorro
  const fact = sin => sin * (1 + T.iva / 100) + (sin * T.tasa) / 100;
  let ta = s.tarifa === 'auto' ? (kwhMes <= T.limSocial ? 'btss' : 'bts') : s.tarifa;
  let antes = fact(T[ta].cf + kwhMes * T[ta].e);
  let desp = 0,
    A = 0,
    R = 0,
    E = 0,
    Nn = 0,
    cred = 0;
  if (EX && tipo !== 'offgrid') {
    ta = 'btsa';
    const faD = (tipo === 'hibrido' ? T.autoHib : T.autoRed) / 100;
    const A0 = EX.n > 0 ? Math.max(0, EX.gen - EX.rec) : Math.min(EX.gen * faD, kwhMes);
    if (EX.n > 0) antes = EX.factura;
    else {
      const E0 = kwhMes - A0;
      antes = fact(T.btsa.cf + Math.max(0, E0 - (EX.gen - A0)) * T.btsa.e + E0 * (T.btsa.d + T.btsa.p));
    }
    const gT = acc === 'ampliacion' ? EX.gen + genMes : genMes;
    A = Math.min(kwhMes, Math.max(acc === 'ampliacion' ? A0 : 0, gT * faD));
    R = gT - A;
    E = kwhMes - A;
    Nn = E - R;
    if (Nn < 0) {
      cred = -Nn;
      Nn = 0;
    }
    desp = fact(T.btsa.cf + Nn * T.btsa.e + E * (T.btsa.d + T.btsa.p));
  } else if (tipo !== 'offgrid') {
    const fa = (tipo === 'hibrido' ? T.autoHib : T.autoRed) / 100;
    A = Math.min(genMes * fa, kwhMes);
    R = genMes - A;
    E = kwhMes - A;
    Nn = E - R;
    if (Nn < 0) {
      cred = -Nn;
      Nn = 0;
    }
    desp = fact(T.btsa.cf + Nn * T.btsa.e + E * (T.btsa.d + T.btsa.p));
  }
  const ahorro = antes - desp;
  let a25 = 0,
    g25 = 0;
  for (let y = 0; y < T.vida; y++) {
    const k = Math.pow(1 - T.degr / 100, y);
    a25 += ahorro * 12 * Math.pow(1 + T.esc / 100, y) * k;
    g25 += genMes * 12 * k;
  }
  const roi = ahorro > 0 ? total / (ahorro * 12) : null;
  if (tipo !== 'offgrid' && ta === 'btss' && kwhMes > T.limSocial) warn.push('El consumo supera el límite de la tarifa social.');
  return {
    ok: true,
    tipo,
    hsp,
    sombra,
    eff,
    kwhMes,
    kwhDia,
    critFrac,
    kwhCritDia,
    nRec,
    pCont,
    pMotor,
    pSurge,
    kwp,
    N,
    Nf,
    kwpF,
    nStr,
    pps,
    ppsMin,
    ppsMax,
    par,
    nMppt,
    strPorMppt,
    vocMax,
    vmpHot,
    vStr,
    vmpStr: P.vmp * pps,
    impStr: P.imp,
    EX,
    acc,
    invEx,
    pinv,
    pinvReq,
    modelo,
    invNom,
    strTxt,
    ppsLo,
    bat,
    dc,
    ac,
    bp,
    genMes,
    area,
    est,
    cob: (genMes + (acc === 'ampliacion' ? EX.gen : 0)) / kwhMes,
    L,
    venta,
    iva,
    total,
    ta,
    antes,
    desp,
    ahorro,
    A,
    R,
    E,
    Nn,
    cred,
    a25,
    roi,
    lcoe: total / g25,
    warn,
    notes,
  };
}

// ---------- Datos de fabricante para la cotización ----------
export const fichaPanel = parametros => mezclar(BASE.panel, parametros?.panel);
// Por serie; una entrada con el modelo exacto corrige a la de su serie.
export const FICHAS = {
  'XS G3': { vmax: 600, mppt: '40–450 V (0.7–2 kW), 40–550 V (2.5–3.3 kW)', eff: '97.6 %', ip: 'IP66', peso: '4.6 kg', link: 'https://en.goodwe.com/xs-g3' },
  'DNS G4': { vmax: 600, mppt: '40–560 V', eff: '98.1 %', ip: 'IP66', peso: '9.2 kg', link: 'https://solarproof.com.au/datasheets/inverter_datasheet_GW_DNS-G4_Datasheet-EN.pdf' },
  'MS G4': { vmax: 600, mppt: '40–560 V', eff: '97.8–97.9 %', ip: 'IP66', peso: '16 kg', link: 'https://shop.krannich-solar.com/en-au/product-downloads/6665048/GW10K-MS-G40/Datasheet-EN.pdf' },
  // La ficha del fabricante no trae el modelo de 8 kW: no se afirma su eficiencia ni su peso.
  'GW8K-MS-G40': { eff: '', peso: '', link: '' },
};
