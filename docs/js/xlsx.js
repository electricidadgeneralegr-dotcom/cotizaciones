// Hoja de Excel mínima: una tabla con encabezado, sin bibliotecas.
const xml = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const letra = i => (i > 25 ? letra(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
const dia = f => Math.round((Date.parse(f + 'T00:00:00Z') - Date.UTC(1899, 11, 30)) / 86400000);

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
// ZIP sin comprimir, que es lo que un .xlsx lleva por fuera.
function zip(archivos) {
  const partes = [], indice = [];
  let pos = 0;
  for (const [nombre, texto] of archivos) {
    const n = new TextEncoder().encode(nombre), d = new TextEncoder().encode(texto), suma = crc(d);
    const cab = (firma, extra) => {
      const v = new DataView(new ArrayBuffer(extra ? 46 : 30));
      let p = 0;
      const u2 = x => { v.setUint16(p, x, true); p += 2; }, u4 = x => { v.setUint32(p, x, true); p += 4; };
      u4(firma); if (extra) u2(20);
      u2(20); u2(0x800); u2(0); u2(0); u2(0x21); u4(suma); u4(d.length); u4(d.length); u2(n.length); u2(0);
      if (extra) { u2(0); u2(0); u2(0); u4(0); u4(pos); }
      return new Uint8Array(v.buffer);
    };
    indice.push(cab(0x02014b50, true), n);
    const c = cab(0x04034b50, false);
    partes.push(c, n, d);
    pos += c.length + n.length + d.length;
  }
  const largo = indice.reduce((a, x) => a + x.length, 0), f = new DataView(new ArrayBuffer(22));
  f.setUint32(0, 0x06054b50, true); f.setUint16(8, archivos.length, true); f.setUint16(10, archivos.length, true); f.setUint32(12, largo, true); f.setUint32(16, pos, true);
  return [...partes, ...indice, new Uint8Array(f.buffer)];
}

// columnas: [{ t: título, tipo: 'texto' | 'monto' | 'fecha', ancho }]; filas: valores en el mismo orden.
export function hojaExcel(nombre, hoja, columnas, filas) {
  const celda = (v, i, r) => {
    const c = letra(i) + r;
    if (v == null || v === '') return '';
    if (columnas[i].tipo === 'monto') return `<c r="${c}" s="2"><v>${Number(v)}</v></c>`;
    if (columnas[i].tipo === 'fecha') return `<c r="${c}" s="3"><v>${dia(v)}</v></c>`;
    return `<c r="${c}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  };
  const cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006';
  const rango = `A1:${letra(columnas.length - 1)}${filas.length + 1}`;
  const partes = zip([
    ['[Content_Types].xml', `${cab}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `${cab}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${cab}<workbook xmlns="${M}" xmlns:r="${R}"><sheets><sheet name="${xml(hoja)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${cab}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${cab}<styleSheet xmlns="${M}"><numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;Q&quot;\\ #,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F3864"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/></cellXfs></styleSheet>`],
    ['xl/worksheets/sheet1.xml', `${cab}<worksheet xmlns="${M}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columnas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.ancho || 16}" customWidth="1"/>`).join('')}</cols><sheetData><row r="1">${columnas.map((c, i) => `<c r="${letra(i)}1" s="1" t="inlineStr"><is><t>${xml(c.t)}</t></is></c>`).join('')}</row>${filas.map((f, r) => `<row r="${r + 2}">${f.map((v, i) => celda(v, i, r + 2)).join('')}</row>`).join('')}</sheetData><autoFilter ref="${rango}"/></worksheet>`],
  ]);
  return new File(partes, nombre, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
