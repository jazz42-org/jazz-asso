// Leggere il testo dai documenti senza servizi esterni: gira uguale in Node (test) e su Cloudflare Workers.
// Testo semplice direttamente; Word, Excel, PowerPoint e OpenDocument aprendo lo ZIP; il PDF lo legge il browser (pdf.js).

export const ESTENSIONI = {
  pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', xml: 'application/xml', json: 'application/json', html: 'text/html',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet', odp: 'application/vnd.oasis.opendocument.presentation',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', eml: 'message/rfc822',
};
export const MAX_FILE = 20 * 1024 * 1024;
export const MAX_SCOMPATTATO = 10 * 1024 * 1024, MAX_TOTALE = 3 * MAX_SCOMPATTATO, MAX_SLIDE = 300; // un file dentro lo ZIP, tutti insieme, diapositive
export const estensione = nome => (String(nome).match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
export const mimeDi = nome => ESTENSIONI[estensione(nome)] || null;

const leggi = b => new TextDecoder('utf-8').decode(b);

// ZIP: si legge la directory centrale e si scompattano solo i file che servono (deflate con DecompressionStream).
export async function apriZip(byte) {
  const b = byte instanceof Uint8Array ? byte : new Uint8Array(byte), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let fine = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { fine = i; break; }
  if (fine < 0) throw new Error('Non è un file ZIP.');
  const n = v.getUint16(fine + 10, true); let p = v.getUint32(fine + 16, true);
  const voci = new Map(); let letti = 0;
  // Un contatore solo per tutto lo ZIP: tanti file medi, o lo stesso file elencato tante volte, contano come uno grande.
  const conta = n => { if ((letti += n) > MAX_TOTALE) throw new Error('File scompattato troppo grande.'); };
  for (let k = 0; k < n; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const metodo = v.getUint16(p + 10, true), compresso = v.getUint32(p + 20, true), lunghNome = v.getUint16(p + 28, true);
    const extra = v.getUint16(p + 30, true), commento = v.getUint16(p + 32, true), locale = v.getUint32(p + 42, true);
    voci.set(leggi(b.subarray(p + 46, p + 46 + lunghNome)), { metodo, compresso, locale });
    p += 46 + lunghNome + extra + commento;
  }
  return {
    nomi: [...voci.keys()],
    async testo(nome) {
      const e = voci.get(nome); if (!e) return null;
      const inizio = e.locale + 30 + v.getUint16(e.locale + 26, true) + v.getUint16(e.locale + 28, true);
      const dati = b.subarray(inizio, inizio + e.compresso);
      if (e.metodo === 0) { conta(dati.length); return leggi(dati); }
      if (e.metodo !== 8) return null;
      // Al massimo MAX_SCOMPATTATO: un file piccolo molto compresso (bomba zip) non riempie la memoria del Worker.
      const pezzi = [], r = new Blob([dati]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(); let tot = 0;
      for (let x; !(x = await r.read()).done;) { tot += x.value.length; conta(x.value.length); if (tot > MAX_SCOMPATTATO) { await r.cancel(); throw new Error('File scompattato troppo grande.'); } pezzi.push(x.value); }
      const out = new Uint8Array(tot); let i = 0; for (const p of pezzi) { out.set(p, i); i += p.length; }
      return leggi(out);
    },
  };
}

const entita = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => +n > 0 && +n <= 0x10ffff ? String.fromCodePoint(+n) : '').replace(/&amp;/g, '&');
// Da XML a righe di testo: i paragrafi e le righe di tabella vanno a capo.
const xmlTesto = (x, aCapo, sep = '') => entita(x.replace(aCapo, '\n').replace(/<[^<>]*>/g, sep)).replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

// I pezzi che iniziano con "apre" e finiscono al primo "chiude" (o alla fine): in tempo lineare.
export const dentro = (x, apre, chiude) => x.split(apre).slice(1).map(s => { const i = s.indexOf(chiude); return i < 0 ? s : s.slice(0, i); });
export const tra = (x, a, b) => { const i = x.indexOf(a); if (i < 0) return null; const j = x.indexOf(b, i + a.length); return j < 0 ? null : x.slice(i + a.length, j); };

async function office(byte, est) {
  const z = await apriZip(byte);
  if (est === 'docx') return xmlTesto(await z.testo('word/document.xml') || '', /<\/w:p>|<w:br\/>|<w:tab\/>/g);
  if (est === 'pptx') {
    const slide = z.nomi.filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => +a.match(/\d+/)[0] - +b.match(/\d+/)[0]).slice(0, MAX_SLIDE);
    const testi = [];
    for (const n of slide) testi.push(xmlTesto(await z.testo(n), /<\/a:p>/g)); // una alla volta: in memoria c'è una diapositiva sola
    return testi.join('\n\n');
  }
  if (est === 'xlsx') {
    const condivise = dentro(await z.testo('xl/sharedStrings.xml') || '', /<si>/, '</si>').map(s => entita(s.replace(/<[^<>]*>/g, '')));
    const fogli = z.nomi.filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort();
    const righe = [];
    for (const f of fogli) for (const riga of dentro(await z.testo(f), /<row(?=[\s>])/, '</row>')) {
      righe.push(dentro(riga, /<c(?=[\s>/])/, '</c>').map(cella => {
        const fine = cella.indexOf('>'), a = cella.slice(0, fine), corpo = a.endsWith('/') ? '' : cella.slice(fine + 1);
        const val = tra(corpo, '<v>', '</v>') ?? tra(corpo.replace(/<t[^<>]*>/, '<t>'), '<t>', '</t>') ?? '';
        return /t="s"/.test(a) ? condivise[+val] ?? '' : entita(val);
      }).join('\t'));
    }
    return righe.join('\n');
  }
  if (['odt', 'ods', 'odp'].includes(est)) return xmlTesto(await z.testo('content.xml') || '', /<\/text:p>|<\/text:h>|<\/table:table-row>|<text:line-break\/>/g);
  return '';
}

// Restituisce il testo del documento, oppure null se questo formato non si legge qui (PDF, immagini, vecchi .doc/.xls).
export async function estraiTesto(nome, byte) {
  const est = estensione(nome), b = byte instanceof Uint8Array ? byte : new Uint8Array(byte);
  if (['txt', 'md', 'csv', 'json'].includes(est)) return leggi(b).replace(/^\uFEFF/, '');
  if (['xml', 'html'].includes(est)) return xmlTesto(leggi(b), /<\/(p|div|li|tr|h\d)>|<br\s*\/?>/gi, ' ');
  if (['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'].includes(est)) { try { return await office(b, est); } catch { return null; } }
  return null;
}
