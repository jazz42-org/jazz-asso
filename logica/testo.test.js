// Test della lettura del testo: si costruiscono in memoria piccoli file Office e OpenDocument finti.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estraiTesto, mimeDi } from './testo.js';

// ZIP minimo: ogni file compresso con deflate, come fanno Word e LibreOffice.
async function zip(file) {
  const enc = new TextEncoder(), parti = [], centrale = []; let pos = 0;
  for (const [nome, contenuto] of Object.entries(file)) {
    const n = enc.encode(nome), crudo = enc.encode(contenuto);
    const dati = new Uint8Array(await new Response(new Blob([crudo]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    const loc = new DataView(new ArrayBuffer(30));
    loc.setUint32(0, 0x04034b50, true); loc.setUint16(8, 8, true); loc.setUint32(18, dati.length, true); loc.setUint32(22, crudo.length, true); loc.setUint16(26, n.length, true);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(10, 8, true); cen.setUint32(20, dati.length, true); cen.setUint32(24, crudo.length, true); cen.setUint16(28, n.length, true); cen.setUint32(42, pos, true);
    parti.push(new Uint8Array(loc.buffer), n, dati); centrale.push(new Uint8Array(cen.buffer), n);
    pos += 30 + n.length + dati.length;
  }
  const dim = centrale.reduce((s, x) => s + x.length, 0), fine = new DataView(new ArrayBuffer(22));
  fine.setUint32(0, 0x06054b50, true); fine.setUint16(8, Object.keys(file).length, true); fine.setUint16(10, Object.keys(file).length, true); fine.setUint32(12, dim, true); fine.setUint32(16, pos, true);
  return new Uint8Array(await new Blob([...parti, ...centrale, new Uint8Array(fine.buffer)]).arrayBuffer());
}

test('Word: paragrafi a capo, entità decodificate', async () => {
  const docx = await zip({ 'word/document.xml': '<w:document><w:body><w:p><w:r><w:t>Statuto dell&apos;Associazione Finta</w:t></w:r></w:p><w:p><w:r><w:t>Art. 1 &amp; 2</w:t></w:r></w:p></w:body></w:document>' });
  assert.equal(await estraiTesto('statuto.docx', docx), "Statuto dell'Associazione Finta\nArt. 1 & 2");
});

test('Excel: celle con testi condivisi e numeri', async () => {
  const xlsx = await zip({
    'xl/sharedStrings.xml': '<sst><si><t>Nome</t></si><si><t>Quota</t></si><si><t>Anna</t></si></sst>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>20</v></c></row></sheetData></worksheet>',
  });
  assert.equal(await estraiTesto('soci.xlsx', xlsx), 'Nome\tQuota\nAnna\t20');
});

test('OpenDocument, testo semplice, XML, formati non leggibili', async () => {
  const odt = await zip({ 'content.xml': '<office:document-content><text:h>Verbale</text:h><text:p>Presenti 12 soci</text:p></office:document-content>' });
  assert.equal(await estraiTesto('verbale.odt', odt), 'Verbale\nPresenti 12 soci');
  assert.equal(await estraiTesto('note.txt', new TextEncoder().encode('\uFEFFciao')), 'ciao');
  assert.equal(await estraiTesto('dati.xml', new TextEncoder().encode('<socio><nome>Anna</nome></socio><socio><nome>Bruno</nome></socio>')), 'Anna Bruno');
  assert.equal(await estraiTesto('scansione.pdf', new Uint8Array([1, 2, 3])), null);
  assert.equal(await estraiTesto('rotto.docx', new Uint8Array([1, 2, 3])), null, 'un file rotto non fa cadere niente');
  assert.equal(mimeDi('Foto.JPG'), 'image/jpeg');
  assert.equal(mimeDi('virus.exe'), null);
});

test('PowerPoint: diapositive in ordine; troppe o troppo grandi tutte insieme si fermano', async () => {
  const slide = (n, t) => [`ppt/slides/slide${n}.xml`, `<p:sld><a:p><a:t>${t}</a:t></a:p></p:sld>`];
  assert.equal(await estraiTesto('corso.pptx', await zip(Object.fromEntries([slide(10, 'dieci'), slide(2, 'due'), slide(1, 'uno')]))), 'uno\n\ndue\n\ndieci');
  assert.equal((await estraiTesto('lungo.pptx', await zip(Object.fromEntries(Array.from({ length: 310 }, (_, i) => slide(i + 1, 'x')))))).split('\n\n').length, 300);
  assert.equal(await estraiTesto('bomba.pptx', await zip(Object.fromEntries(Array.from({ length: 8 }, (_, i) => slide(i + 1, ' '.repeat(5 * 1024 * 1024)))))), null);
});

test('file ostili: bomba zip, tag non chiusi, entità enormi', async () => {
  // 12 MB di spazi compressi in pochi KB: la lettura si ferma e il testo non c'è, senza riempire la memoria.
  assert.equal(await estraiTesto('bomba.docx', await zip({ 'word/document.xml': ' '.repeat(12 * 1024 * 1024) })), null);
  // Migliaia di <row e <c non chiusi: tempo lineare, non quadratico.
  const inizio = Date.now();
  await estraiTesto('righe.xlsx', await zip({ 'xl/worksheets/sheet1.xml': '<row><c>'.repeat(200_000) }));
  assert.ok(Date.now() - inizio < 3000, 'troppo lento');
  // Tanti "<" senza chiusura, nel testo semplice e nelle celle.
  assert.equal(await estraiTesto('x.html', new TextEncoder().encode('<'.repeat(200_000) + 'p>ciao')), '<'.repeat(199_999) + ' ciao');
  await estraiTesto('testi.xlsx', await zip({ 'xl/sharedStrings.xml': '<si>' + '<'.repeat(200_000), 'xl/worksheets/sheet1.xml': '<row><c>' + '<t'.repeat(100_000) }));
  assert.ok(Date.now() - inizio < 3000, 'troppo lento');
  assert.equal(await estraiTesto('x.xml', new TextEncoder().encode('<p>a&#99999999;b&#233;</p>')), 'abé');
});
