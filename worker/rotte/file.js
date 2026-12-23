// Documenti e logo: i file stanno in R2, nel database il nome, il tipo e il testo letto (per cercare e per l'AI).
import { estraiTesto, mimeDi, estensione, MAX_FILE } from '../../logica/testo.js';
import { Errore, testo, id, rotta } from '../http.js';
import { token } from '../auth.js';

export const AMBITI = ['ente', 'statuto', 'persona', 'pagamento', 'quote', 'verbale', 'carica', 'sport', 'struttura', 'memoria', 'polizza', 'posta', 'pif'];
// Il testo letto si tiene fino a 300.000 caratteri: sta in una riga di D1 (2 MB) e la Memoria può caricarne centinaia.
const MAX_LOGO = 2 * 1024 * 1024, MAX_TESTO = 300_000;
const CAMPI = 'id, ambito, rif_id, nome, mime, byte, fonte, creato, testo IS NOT NULL AS letto';

// Salva un file in R2 e la sua riga; il testo si legge subito se il formato lo permette. Usata anche da posta e Google Drive.
export async function salvaDocumento(env, org, { ambito, rif_id = null, nome, byte, fonte = 'caricato', utente_id = null, testoGiaLetto = null }) {
  const mime = mimeDi(nome);
  if (!mime) throw new Errore('Formato non accettato: PDF, Word, Excel, PowerPoint, OpenDocument, CSV, XML, testo o immagini.', 415);
  if (byte.length > MAX_FILE) throw new Errore('Il file supera i 20 MB.', 413);
  const chiave = `org/${org.id}/doc/${token()}.${estensione(nome)}`;
  const t = testoGiaLetto ?? await estraiTesto(nome, byte); // prima di salvare il file: se la lettura fallisce non resta un file orfano
  await env.FILE.put(chiave, byte, { httpMetadata: { contentType: mime } });
  return env.DB.prepare(`INSERT INTO documenti (org_id, ambito, rif_id, nome, mime, byte, chiave, testo, fonte, utente_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${CAMPI}`)
    .bind(org.id, ambito, rif_id, nome, mime, byte.length, chiave, t ? t.slice(0, MAX_TESTO) : null, fonte, utente_id).first();
}

const ambito = v => { if (!AMBITI.includes(v)) throw new Errore('Ambito non valido.'); return v; };
const rif = v => (v ? id(v) : null);
const documento = async (db, org, did) => {
  const d = await db.prepare('SELECT * FROM documenti WHERE id = ? AND org_id = ?').bind(id(did), org.id).first();
  if (!d) throw new Errore('Documento non trovato.', 404);
  return d;
};

rotta('GET', '/api/org/:slug/documenti', 'org', async ({ db, org, url }) => {
  const a = url.searchParams.get('ambito'), r = url.searchParams.get('rif');
  return (await db.prepare(`SELECT ${CAMPI} FROM documenti WHERE org_id = ?1 AND (?2 IS NULL OR ambito = ?2) AND (?3 IS NULL OR rif_id = ?3) ORDER BY creato DESC`)
    .bind(org.id, a ? ambito(a) : null, r ? rif(r) : null).all()).results;
});
rotta('POST', '/api/org/:slug/documenti', 'scrive', ({ env, org, url, file, utente }) =>
  salvaDocumento(env, org, { ambito: ambito(url.searchParams.get('ambito')), rif_id: rif(url.searchParams.get('rif')), nome: file.nome, byte: file.byte, utente_id: utente.id }), { file: true });
// Il testo dei PDF lo legge il browser (pdf.js) e lo manda qui: si accetta solo se il server non l'ha già.
rotta('PUT', '/api/org/:slug/documenti/:did/testo', 'scrive', async ({ db, org, p, corpo }) => {
  const d = await documento(db, org, p.did);
  if (d.testo != null) return { ok: true };
  await db.prepare('UPDATE documenti SET testo = ? WHERE id = ?').bind(testo(corpo.testo, 'testo', { max: MAX_TESTO }) || '', d.id).run();
  return { ok: true };
});
rotta('GET', '/api/org/:slug/documenti/:did/file', 'org', async ({ env, db, org, p, url }) => {
  const d = await documento(db, org, p.did), o = await env.FILE.get(d.chiave);
  if (!o) throw new Errore('File non trovato.', 404);
  const vedi = url.searchParams.has('vedi') && /^(application\/pdf|image\/(png|jpeg|webp))$/.test(d.mime);
  return new Response(o.body, { headers: {
    'content-type': d.mime, 'x-content-type-options': 'nosniff', 'content-security-policy': "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
    'content-disposition': `${vedi ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(d.nome)}`, 'cache-control': 'private, max-age=300' } });
});
rotta('GET', '/api/org/:slug/documenti/:did/testo', 'org', async ({ db, org, p }) => ({ testo: (await documento(db, org, p.did)).testo }));
rotta('DELETE', '/api/org/:slug/documenti/:did', 'scrive', async ({ env, db, org, p }) => {
  const d = await documento(db, org, p.did);
  await env.FILE.delete(d.chiave);
  await db.prepare('DELETE FROM documenti WHERE id = ?').bind(d.id).run();
  return { ok: true };
});

// Si saltano dichiarazione, DOCTYPE e commenti uno alla volta: con un'espressione regolare sola il tempo esplode quando i commenti sono tanti.
function eSvg(t) {
  for (t = t.trimStart(); ; t = t.trimStart()) {
    const fine = t.startsWith('<!--') ? '-->' : /^<(\?xml|!DOCTYPE)/i.test(t) ? '>' : null;
    if (!fine) return /^<svg[\s>]/i.test(t);
    const i = t.indexOf(fine, 4);
    if (i < 0) return false;
    t = t.slice(i + fine.length);
  }
}
// Logo dell'ente: PNG, JPG, WebP o SVG fino a 2 MB, riconosciuto dai byte e non dal nome.
export function tipoLogo(b) {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return ['png', 'image/png'];
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ['jpg', 'image/jpeg'];
  const inizio = new TextDecoder('latin1').decode(b.subarray(0, 12));
  if (inizio.startsWith('RIFF') && inizio.slice(8, 12) === 'WEBP') return ['webp', 'image/webp'];
  if (eSvg(new TextDecoder().decode(b.subarray(0, 4096)))) return ['svg', 'image/svg+xml'];
  return null;
}
rotta('POST', '/api/org/:slug/logo', 'scrive', async ({ env, db, org, file, url }) => {
  if (file.byte.length > MAX_LOGO) throw new Errore('Il logo supera i 2 MB.', 413);
  const tipo = tipoLogo(file.byte);
  if (!tipo) throw new Errore('Il logo deve essere PNG, JPG, WebP o SVG.', 415);
  const chiave = `org/${org.id}/logo-${token().slice(0, 12)}.${tipo[0]}`;
  await env.FILE.put(chiave, file.byte, { httpMetadata: { contentType: tipo[1] } });
  if (org.logo) await env.FILE.delete(org.logo);
  await db.prepare('UPDATE organizzazioni SET logo = ?, logo_fondo = ? WHERE id = ?').bind(chiave, url.searchParams.get('fondo') === 'scuro' ? 'scuro' : 'chiaro', org.id).run();
  return { logo: chiave };
}, { file: true });
rotta('GET', '/api/org/:slug/logo', 'org', async ({ env, org }) => {
  const o = org.logo && await env.FILE.get(org.logo);
  if (!o) throw new Errore('Nessun logo.', 404);
  // Un SVG può contenere script: si serve chiuso in una sandbox, senza nulla da fuori.
  return new Response(o.body, { headers: { 'content-type': o.httpMetadata.contentType, 'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'cache-control': 'private, max-age=86400' } });
});
rotta('DELETE', '/api/org/:slug/logo', 'scrive', async ({ env, db, org }) => {
  if (org.logo) await env.FILE.delete(org.logo);
  await db.prepare('UPDATE organizzazioni SET logo = NULL, logo_fondo = NULL WHERE id = ?').bind(org.id).run();
  return { ok: true };
});
