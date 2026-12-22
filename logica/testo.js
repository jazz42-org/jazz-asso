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
  const voci = new Map();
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
      if (e.metodo === 0) return leggi(dati);
      if (e.metodo !== 8) return null;
      return leggi(new Uint8Array(await new Response(new Blob([dati]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()));
    },
  };
}

const entita = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
// Da XML a righe di testo: i paragrafi e le righe di tabella vanno a capo.
const xmlTesto = (x, aCapo, sep = '') => entita(x.replace(aCapo, '\n').replace(/<[^>]+>/g, sep)).replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

async function office(byte, est) {
  const z = await apriZip(byte);
  if (est === 'docx') return xmlTesto(await z.testo('word/document.xml') || '', /<\/w:p>|<w:br\/>|<w:tab\/>/g);
  if (est === 'pptx') {
    const slide = z.nomi.filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => +a.match(/\d+/)[0] - +b.match(/\d+/)[0]);
    return (await Promise.all(slide.map(n => z.testo(n)))).map(x => xmlTesto(x, /<\/a:p>/g)).join('\n\n');
  }
  if (est === 'xlsx') {
    const condivise = [...(await z.testo('xl/sharedStrings.xml') || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => entita(m[1].replace(/<[^>]+>/g, '')));
    const fogli = z.nomi.filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort();
    const righe = [];
    for (const f of fogli) for (const r of (await z.testo(f)).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      righe.push([...r[1].matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(([, a, dentro = '']) => {
        const val = dentro.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? dentro.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? '';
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
