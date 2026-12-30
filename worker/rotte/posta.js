// Inbox condivisa: Gmail (più account), Telegram, WhatsApp, note interne Jazz e messaggi delle altre app Jazz, in un solo posto.
import { Errore, testo, scelta, id, rotta } from '../http.js';
import { mostrabile } from '../../logica/libro.js';
import { sincronizzaApp, chiamaApp } from './brain.js';
import { costruisciEmail, leggiGmail, leggiOutlook, rispondereDaSoli, b64url, escluso, ammesso, valoreEscluso, cartellaDi, daCompletare, SMISTA, validaSmista } from '../../logica/posta.js';
import { pulisciHtml, testoDi, daTesto } from '../../logica/html.js';
import { leggiConnettore, tokenGoogle, tokenOutlook, chiediAi, salvaMessaggio } from './connettori.js';
import { nomeCompleto } from './asso.js';

const MAX_COMUNICAZIONE = 40, MAX_NUOVI = 10; // limiti per stare nelle 50 richieste esterne del piano gratuito Cloudflare
export const CANALI = ['gmail', 'outlook', 'telegram', 'whatsapp', 'jazz', 'app'];
const GRAPH_MS = 'https://graph.microsoft.com/v1.0/me';
const b64 = byte => { let s = ''; for (let i = 0; i < byte.length; i += 0x8000) s += String.fromCharCode(...byte.subarray(i, i + 0x8000)); return btoa(s); };
const GRAPH = 'https://graph.facebook.com/v23.0';
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const MAX_ALLEGATI = 20 * 1024 * 1024;

async function documentiDa(env, db, orgId, ids = []) {
  const out = [];
  for (const did of ids.slice(0, 10)) {
    const d = await db.prepare('SELECT nome, mime, chiave FROM documenti WHERE id = ? AND org_id = ?').bind(id(did), orgId).first();
    if (!d) throw new Errore('Allegato non trovato.', 404);
    const o = await env.FILE.get(d.chiave);
    out.push({ nome: d.nome, mime: d.mime, byte: new Uint8Array(await o.arrayBuffer()) });
  }
  if (out.reduce((s, f) => s + f.byte.length, 0) > MAX_ALLEGATI) throw new Errore('Gli allegati superano i 20 MB insieme.');
  return out;
}

// La firma delle email, come in JazzGrant: quella che l'indirizzo ha in Gmail, una scritta in JazzAsso, o nessuna. La scelta si ricorda per indirizzo.
// Outlook non dà le sue firme alle app: lì si sceglie tra quella scritta qui e nessuna.
const inHtml = s => String(s).replace(/[&<>"]/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[x]).replace(/\r?\n/g, '<br>\n');
// Le firme di Gmail si rileggono al massimo ogni 5 minuti: un invio a 40 persone non le chiede 40 volte.
const firmeLette = new Map();
async function firmeGmail(env, db, org, conto) {
  const k = `${org.id}:${conto}`, x = firmeLette.get(k);
  if (x && x.scade > Date.now()) return x.firme;
  const firme = await firmeGmailNuove(env, db, org, conto);
  firmeLette.set(k, { firme, scade: Date.now() + 5 * 6e4 });
  return firme;
}
async function firmeGmailNuove(env, db, org, conto) {
  const r = await fetch(`${GMAIL}/settings/sendAs`, { headers: { authorization: 'Bearer ' + await tokenGoogle(env, db, org.id, conto) } }).then(x => x.json());
  if (r.error) throw new Errore(`Gmail non dà le firme: ${r.error.message}`, 502);
  return (r.sendAs || []).filter(s => testoDi(s.signature || '') || /<img\b/i.test(s.signature || '')).map(s => ({ id: 'gmail:' + s.sendAsEmail.toLowerCase(), indirizzo: s.sendAsEmail, html: pulisciHtml(s.signature) }));
}
async function firmeDi(env, db, org, canale, conto) {
  const firme = canale === 'gmail' ? await firmeGmail(env, db, org, conto) : [], mia = opzioni(org).firme?.[conto.toLowerCase()];
  const valida = mia && (['mia', 'nessuna'].includes(mia.scelta) || firme.some(f => f.id === mia.scelta));
  return { firme, testo: mia?.testo || '', scelta: valida ? mia.scelta : firme.some(f => f.id === 'gmail:' + conto.toLowerCase()) ? 'gmail:' + conto.toLowerCase() : 'nessuna' };
}
// La firma che parte: { html, testo }, o null. Se Gmail non risponde l'email parte senza firma, piuttosto che non partire.
async function firmaPer(env, db, org, canale, conto) {
  const { firme, testo: t, scelta } = await firmeDi(env, db, org, canale, conto).catch(() => ({ firme: [], testo: '', scelta: 'nessuna' })), f = firme.find(x => x.id === scelta);
  return f ? { html: f.html, testo: testoDi(f.html) } : scelta === 'mia' && t.trim() ? { html: inHtml(t.trim()), testo: t.trim() } : null;
}

// Manda un messaggio sul suo canale e lo salva nell'inbox. m: { canale, conto, a, oggetto, testo, html, filo, allegati: [id documenti], utente_id, rispondeA }
export async function invia(env, db, org, m) {
  const allegati = await documentiDa(env, db, org.id, m.allegati);
  let esterno = null, filo = m.filo;
  const email = m.canale === 'gmail' || m.canale === 'outlook', firma = email && await firmaPer(env, db, org, m.canale, m.conto);
  const html = email && (m.html || firma) ? `<div dir="ltr">${m.html || inHtml(m.testo)}</div>${firma ? `<br>\n<div class="gmail_signature">${firma.html}</div>` : ''}` : null;
  const testoFirmato = firma ? `${m.testo}\n\n-- \n${firma.testo}` : m.testo;
  if (m.canale === 'gmail') {
    const raw = costruisciEmail({ da: `${org.nome} <${m.conto}>`, a: m.a, oggetto: m.oggetto || `Messaggio da ${org.nome}`, testo: testoFirmato, html, rispondeA: m.rispondeA, allegati, automatica: m.automatica });
    const r = await fetch(`${GMAIL}/messages/send`, { method: 'POST', headers: { authorization: 'Bearer ' + await tokenGoogle(env, db, org.id, m.conto), 'content-type': 'application/json' },
      body: JSON.stringify({ raw: b64url(new TextEncoder().encode(raw)), ...(filo?.startsWith('gmail:') ? { threadId: filo.slice(6) } : {}) }) }).then(x => x.json());
    if (!r.id) throw new Errore(`Gmail non ha mandato il messaggio: ${r.error?.message || 'riprova'}.`, 502);
    esterno = r.id; filo = `gmail:${r.threadId}`;
  } else if (m.canale === 'outlook') {
    const h = { authorization: 'Bearer ' + await tokenOutlook(env, db, org.id, m.conto), 'content-type': 'application/json' };
    const att = allegati.map(f => ({ '@odata.type': '#microsoft.graph.fileAttachment', name: f.nome, contentType: f.mime, contentBytes: b64(f.byte) }));
    // In un filo esistente si risponde all'ultimo messaggio arrivato, così Outlook tiene la conversazione insieme.
    const ultimo = filo?.startsWith('outlook:') && await db.prepare("SELECT esterno_id FROM messaggi WHERE org_id = ? AND filo = ? AND verso = 'entra' AND esterno_id IS NOT NULL ORDER BY data DESC LIMIT 1").bind(org.id, filo).first();
    const r = ultimo ? await fetch(`${GRAPH_MS}/messages/${ultimo.esterno_id}/reply`, { method: 'POST', headers: h, body: JSON.stringify({ comment: html || m.testo, message: { attachments: att } }) })
      : await fetch(`${GRAPH_MS}/sendMail`, { method: 'POST', headers: h, body: JSON.stringify({ saveToSentItems: true, message: { subject: m.oggetto || `Messaggio da ${org.nome}`, body: html ? { contentType: 'HTML', content: html } : { contentType: 'Text', content: m.testo },
        toRecipients: String(m.a).split(',').map(x => ({ emailAddress: { address: x.trim() } })), attachments: att } }) });
    if (!r.ok) throw new Errore(`Outlook non ha mandato il messaggio: ${(await r.json().catch(() => ({}))).error?.message || r.status}.`, 502);
    filo ||= `outlook:nuovo-${crypto.randomUUID()}`; // il conversationId vero arriva con la prossima sincronizzazione
  } else if (m.canale === 'telegram') {
    const t = await leggiConnettore(env, db, org.id, 'telegram'), chat = (filo || '').replace(/^telegram:/, '') || m.a;
    if (!t) throw new Errore('Telegram non è collegato.', 409);
    const r = await fetch(`https://api.telegram.org/bot${t.token}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: m.testo }) }).then(x => x.json());
    if (!r.ok) throw new Errore(`Telegram: ${r.description || 'messaggio non mandato'}.`, 502);
    for (const f of allegati) {
      const fd = new FormData(); fd.append('chat_id', chat); fd.append('document', new Blob([f.byte], { type: f.mime }), f.nome);
      await fetch(`https://api.telegram.org/bot${t.token}/sendDocument`, { method: 'POST', body: fd });
    }
    esterno = `${chat}:${r.result.message_id}`; filo = `telegram:${chat}`;
  } else if (m.canale === 'whatsapp') {
    const w = await leggiConnettore(env, db, org.id, 'whatsapp'), a = (filo || '').replace(/^whatsapp:/, '') || String(m.a || '').replace(/\D/g, '');
    if (!w) throw new Errore('WhatsApp non è collegato.', 409);
    const manda = corpo => fetch(`${GRAPH}/${w.numero_id}/messages`, { method: 'POST', headers: { authorization: 'Bearer ' + w.token, 'content-type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', to: a, ...corpo }) }).then(x => x.json());
    const r = await manda({ type: 'text', text: { body: m.testo } });
    // WhatsApp accetta messaggi liberi solo entro 24 ore dall'ultimo messaggio della persona: dopo servono i modelli approvati da Meta.
    if (!r.messages) throw new Errore(`WhatsApp: ${r.error?.error_data?.details || r.error?.message || 'messaggio non mandato'}.`, 502);
    for (const f of allegati) {
      const fd = new FormData(); fd.append('messaging_product', 'whatsapp'); fd.append('type', f.mime); fd.append('file', new Blob([f.byte], { type: f.mime }), f.nome);
      const up = await fetch(`${GRAPH}/${w.numero_id}/media`, { method: 'POST', headers: { authorization: 'Bearer ' + w.token }, body: fd }).then(x => x.json());
      if (up.id) await manda({ type: 'document', document: { id: up.id, filename: f.nome } });
    }
    esterno = r.messages[0].id; filo = `whatsapp:${a}`;
  } else if (m.canale === 'app') {
    // Risposta a un filo di un'app collegata: la manda l'app stessa (JazzGrant, JazzDonor), con i suoi canali.
    const [, cid, suo] = (filo || '').match(/^app:(\d+):(.+)$/) || [];
    const c = cid && await db.prepare('SELECT * FROM collegamenti WHERE id = ? AND org_id = ?').bind(Number(cid), org.id).first();
    if (!c) throw new Errore("Questa app non riceve risposte da qui: collegala in Memoria, App Jazz collegate.", 409);
    let r; try { r = await chiamaApp(env, org.id, c, '/api/v1/posta/rispondi', { filo: suo, testo: m.testo, oggetto: m.oggetto }); } catch { throw new Errore(`${c.nome} non risponde: riprova tra poco.`, 502); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.id) throw new Errore(`${c.nome} non ha mandato la risposta: ${j.errore || r.status}.`, 502);
    esterno = `${c.id}:${j.id}`; m.conto = c.nome;
  } else if (m.canale !== 'jazz') throw new Errore('Da qui non si scrive su questo canale.');
  // Le note interne (canale jazz) restano nel filo: le vede solo la squadra. Una risposta vera chiude la bozza e riporta il filo in "Risposte".
  if (m.canale !== 'jazz' && filo) await db.prepare('DELETE FROM fili WHERE org_id = ? AND filo = ?').bind(org.id, filo).run();
  return salvaMessaggio(db, org.id, { canale: m.canale, conto: m.conto || '', filo: filo || `jazz:${crypto.randomUUID()}`, esterno_id: esterno, verso: 'esce', a: m.a, oggetto: m.oggetto, testo: m.testo,
    stato: 'inviato', utente_id: m.utente_id, allegati: (m.allegati || []).map(Number) });
}

const opzioni = org => JSON.parse(org.opzioni || '{}');
const segna = (db, orgId, filo, campi) => db.prepare(`INSERT INTO fili (org_id, filo, cartella, motivo, controllata) VALUES (?1, ?2, ?3, ?4, ?5)
  ON CONFLICT (org_id, filo) DO UPDATE SET cartella = ?3, motivo = ?4, controllata = ?5, modificato = datetime('now')`).bind(orgId, filo, campi.cartella ?? null, campi.motivo ?? null, campi.controllata ? 1 : 0).run();

// Dopo un messaggio che entra, come in JazzGrant: mittenti esclusi tra le Scartate, notifiche e newsletter in "Altra corrispondenza",
// il resto in "Da rispondere" (la bozza vecchia non vale più). Risposta automatica una volta a settimana alla stessa persona.
export async function dopoArrivo(env, db, org, mid, { automatico = false, pubblicita = false } = {}) {
  if (!mid) return;
  const m = await db.prepare('SELECT * FROM messaggi WHERE id = ?').bind(mid).first();
  const esclusi = (await db.prepare('SELECT tipo, valore FROM esclusi WHERE org_id = ?').bind(org.id).all()).results;
  const motivo = escluso(m, esclusi), fidato = ammesso(m.da, esclusi);
  if (motivo) return segna(db, org.id, m.filo, { cartella: 'scartate', motivo });
  if (pubblicita && !fidato) return segna(db, org.id, m.filo, { cartella: 'scartate', motivo: 'pubblicita' });
  await db.prepare('UPDATE fili SET bozza = NULL, bozza_it = NULL, bozza_lingua = NULL, bozza_allegati = ? WHERE org_id = ? AND filo = ?').bind('[]', org.id, m.filo).run();
  if (automatico) return segna(db, org.id, m.filo, { cartella: 'altra' });
  // Con una chiave AI: sintesi per l'elenco, pubblicità tra le Scartate, notifiche e ringraziamenti in "Altra corrispondenza". Senza, tutto in "Da rispondere".
  // Solo email: in chat newsletter e pubblicità non arrivano, e chiunque scriva al bot non deve poter far spendere l'AI all'ente.
  const s = (m.canale === 'gmail' || m.canale === 'outlook') && await chiediAi(env, db, org, { sistema: SMISTA, testo: `Da: ${m.da_nome || ''} <${m.da || ''}>\nOggetto: ${m.oggetto || ''}\n\n${String(m.testo).slice(0, 8000)}` })
    .then(r => validaSmista(JSON.parse(r.testo.slice(r.testo.indexOf('{'), r.testo.lastIndexOf('}') + 1))), () => null);
  if (s?.sintesi) await db.prepare('UPDATE messaggi SET sintesi = ? WHERE id = ?').bind(s.sintesi, mid).run();
  if (s?.pubblicita && !fidato) return segna(db, org.id, m.filo, { cartella: 'scartate', motivo: 'pubblicita' });
  if (s && !s.serve) return segna(db, org.id, m.filo, { cartella: 'altra' });
  await segna(db, org.id, m.filo, {});
  const auto = opzioni(org).auto;
  if (!auto?.attiva || !auto.it) return;
  const nostri = (await db.prepare("SELECT pubblico FROM connettori WHERE org_id = ? AND (tipo LIKE 'google:%' OR tipo LIKE 'outlook:%')").bind(org.id).all()).results.map(r => JSON.parse(r.pubblico).email);
  const { n } = await db.prepare("SELECT count(*) AS n FROM messaggi WHERE org_id = ? AND filo = ? AND verso = 'entra'").bind(org.id, m.filo).first();
  if (!rispondereDaSoli({ primoDelFilo: n === 1, automatico, da: m.da, nostri })) return;
  const recente = await db.prepare("SELECT 1 FROM messaggi WHERE org_id = ? AND verso = 'esce' AND lower(a) = lower(?) AND automatico = 1 AND data > datetime('now', '-7 days')").bind(org.id, m.da).first();
  if (recente) return;
  // shortcut: la lingua si conosce solo dopo la traduzione; finché manca, il testo per le altre lingue va sotto quello italiano.
  const testoAuto = auto.altre ? `${auto.it}\n\n---\n\n${auto.altre}` : auto.it;
  const id = await invia(env, db, org, { canale: m.canale, conto: m.conto, a: m.da, oggetto: `Abbiamo ricevuto il tuo messaggio, ${org.nome}`, testo: testoAuto, filo: m.filo, automatica: true }).catch(e => console.error('[risposta automatica]', e.message));
  // segnata automatica: non conta come risposta, il filo resta "Da rispondere"
  if (id) await db.prepare('UPDATE messaggi SET automatico = 1 WHERE id = ?').bind(id).run();
}

// Gmail: gli ultimi messaggi in arrivo, senza doppioni. Gira ogni 5 minuti (Cron) e quando qualcuno preme «Aggiorna».
export async function sincronizzaGmail(env, db, org, conto) {
  const h = { authorization: 'Bearer ' + await tokenGoogle(env, db, org.id, conto) };
  const lista = await fetch(`${GMAIL}/messages?maxResults=25&q=${encodeURIComponent('in:inbox newer_than:7d')}`, { headers: h }).then(r => r.json());
  let nuovi = 0;
  for (const { id: gid } of lista.messages || []) {
    if (await db.prepare("SELECT 1 FROM messaggi WHERE org_id = ? AND canale = 'gmail' AND esterno_id = ?").bind(org.id, gid).first()) continue;
    const g = leggiGmail(await fetch(`${GMAIL}/messages/${gid}?format=full`, { headers: h }).then(r => r.json()));
    const mid = await salvaMessaggio(db, org.id, { canale: 'gmail', conto, ...g, email: g.da, allegati: g.allegati.map(a => ({ ...a, conto })) });
    if (mid) { nuovi++; await dopoArrivo(env, db, org, mid, { automatico: g.automatico, pubblicita: g.pubblicita }); }
    if (nuovi >= MAX_NUOVI) break; // gli altri al prossimo giro
  }
  return nuovi;
}
// Outlook: gli ultimi messaggi della posta in arrivo, corpo in testo semplice.
export async function sincronizzaOutlook(env, db, org, conto) {
  const h = { authorization: 'Bearer ' + await tokenOutlook(env, db, org.id, conto), prefer: 'outlook.body-content-type="text"' };
  const q = '$top=25&$orderby=receivedDateTime desc&$select=id,conversationId,subject,from,toRecipients,receivedDateTime,body,bodyPreview,internetMessageId,internetMessageHeaders,hasAttachments,inferenceClassification';
  const lista = await fetch(`${GRAPH_MS}/mailFolders/inbox/messages?${q}`, { headers: h }).then(r => r.json());
  let nuovi = 0;
  for (const x of lista.value || []) {
    if (await db.prepare("SELECT 1 FROM messaggi WHERE org_id = ? AND canale = 'outlook' AND esterno_id = ?").bind(org.id, x.id).first()) continue;
    const o = leggiOutlook(x);
    if (x.hasAttachments) o.allegati = ((await fetch(`${GRAPH_MS}/messages/${x.id}/attachments?$select=id,name,contentType,size`, { headers: h }).then(r => r.json())).value || [])
      .map(a => ({ nome: a.name, mime: a.contentType, id: a.id, byte: a.size, conto }));
    const mid = await salvaMessaggio(db, org.id, { canale: 'outlook', conto, ...o, email: o.da });
    if (mid) { nuovi++; await dopoArrivo(env, db, org, mid, { automatico: o.automatico, pubblicita: o.pubblicita }); }
    if (nuovi >= MAX_NUOVI) break;
  }
  return nuovi;
}
export async function sincronizzaTutto(env) {
  const { results: ms } = await env.DB.prepare("SELECT c.tipo, o.* FROM connettori c JOIN organizzazioni o ON o.id = c.org_id WHERE c.tipo LIKE 'outlook:%'").all();
  for (const r of ms) await sincronizzaOutlook(env, env.DB, r, r.tipo.slice(8)).catch(e => console.error('[outlook]', r.slug, e.message));
  const { results } = await env.DB.prepare("SELECT c.tipo, o.* FROM connettori c JOIN organizzazioni o ON o.id = c.org_id WHERE c.tipo LIKE 'google:%'").all();
  for (const r of results) await sincronizzaGmail(env, env.DB, r, r.tipo.slice(7)).catch(e => console.error('[gmail]', r.slug, e.message));
  const { results: app } = await env.DB.prepare('SELECT DISTINCT o.* FROM collegamenti c JOIN organizzazioni o ON o.id = c.org_id').all();
  for (const o of app) await sincronizzaApp(env, env.DB, o).catch(e => console.error('[app]', o.slug, e.message));
}

// --- Rotte ---
// Le conversazioni, come le email in JazzGrant: cartella, fonte, casella, ultimo messaggio, bozza pronta, note, lingua.
// La cartella "Da rispondere" o "Risposte" si calcola dall'ultimo messaggio vero (non note interne, non risposte automatiche).
rotta('GET', '/api/org/:slug/posta', 'org', async ({ env, db, org }) => {
  const { results } = await db.prepare(`SELECT m.filo, m.data, m.testo, f.sintesi, f.fonte, f.conto_filo, f.n, f.note, f.da_leggere, f.con_file, f.oggetto, f.da, f.da_nome, f.lingua, f.verso, f.auto_il,
      x.cartella, x.motivo, x.controllata, x.bozza IS NOT NULL AS bozza, ${nomeCompleto} AS persona
    FROM (SELECT filo, max(CASE WHEN canale != 'jazz' THEN id END) AS ultimo, count(*) AS n, sum(canale = 'jazz') AS note, sum(letto = 0 AND verso = 'entra') AS da_leggere,
        max(allegati != '[]') AS con_file, coalesce(min(CASE WHEN canale != 'jazz' THEN canale END), 'jazz') AS fonte, coalesce(max(CASE WHEN canale != 'jazz' THEN conto END), '') AS conto_filo,
        max(persona_id) AS pid, max(CASE WHEN automatico = 1 AND verso = 'esce' THEN data END) AS auto_il,
        (SELECT oggetto FROM messaggi o WHERE o.org_id = ?1 AND o.filo = g.filo AND oggetto IS NOT NULL ORDER BY data LIMIT 1) AS oggetto,
        (SELECT da FROM messaggi o WHERE o.org_id = ?1 AND o.filo = g.filo AND verso = 'entra' ORDER BY data DESC LIMIT 1) AS da,
        (SELECT coalesce(da_nome, da) FROM messaggi o WHERE o.org_id = ?1 AND o.filo = g.filo AND verso = 'entra' ORDER BY data DESC LIMIT 1) AS da_nome,
        (SELECT lingua FROM messaggi o WHERE o.org_id = ?1 AND o.filo = g.filo AND verso = 'entra' AND lingua IS NOT NULL ORDER BY data DESC LIMIT 1) AS lingua,
        (SELECT sintesi FROM messaggi o WHERE o.org_id = ?1 AND o.filo = g.filo AND verso = 'entra' AND sintesi IS NOT NULL ORDER BY data DESC LIMIT 1) AS sintesi,
        (SELECT verso FROM messaggi o WHERE o.org_id = ?1 AND o.filo = g.filo AND canale != 'jazz' AND automatico = 0 ORDER BY data DESC, id DESC LIMIT 1) AS verso
      FROM messaggi g WHERE org_id = ?1 GROUP BY filo) f
    JOIN messaggi m ON m.id = f.ultimo
    LEFT JOIN fili x ON x.org_id = ?1 AND x.filo = f.filo
    LEFT JOIN persone p ON p.id = f.pid
    ORDER BY m.data DESC LIMIT 500`).bind(org.id).all();
  const conti = [...new Set(results.filter(r => r.fonte !== 'app').map(r => `${r.fonte}|${r.conto_filo}`))].map(k => { const [fonte, conto] = k.split('|'); return { fonte, conto }; });
  const ai = !!(await db.prepare("SELECT 1 FROM connettori WHERE org_id = ? AND tipo LIKE 'ai_%'").bind(org.id).first());
  return { ai, conti, fili: results.map(r => ({ ...r, cartella: r.fonte === 'app' ? 'jazz' : cartellaDi(r.cartella, r.verso), testo: r.testo.slice(0, 240), bozza: !!r.bozza, con_file: !!r.con_file, controllata: !!r.controllata })) };
});
rotta('GET', '/api/org/:slug/posta/filo/:f', 'org', async ({ db, org, p }) => {
  const filo = decodeURIComponent(p.f);
  const { results } = await db.prepare(`SELECT m.*, u.nome AS autore FROM messaggi m LEFT JOIN utenti u ON u.id = m.utente_id WHERE m.org_id = ? AND m.filo = ? ORDER BY m.data, m.id`).bind(org.id, filo).all();
  if (!results.length) throw new Errore('Conversazione non trovata.', 404);
  await db.prepare("UPDATE messaggi SET letto = 1 WHERE org_id = ? AND filo = ? AND letto = 0").bind(org.id, filo).run();
  const persona = results.find(m => m.persona_id)?.persona_id, x = await db.prepare('SELECT * FROM fili WHERE org_id = ? AND filo = ?').bind(org.id, filo).first();
  const ultimoVero = [...results].reverse().find(m => m.canale !== 'jazz' && !m.automatico);
  return { filo, messaggi: results.map(m => ({ ...m, allegati: JSON.parse(m.allegati) })), cartella: results.some(m => m.canale === 'app') ? 'jazz' : cartellaDi(x?.cartella, ultimoVero?.verso),
    motivo: x?.motivo || null, controllata: !!x?.controllata, bozza: x?.bozza || '', bozza_it: x?.bozza_it || null, bozza_lingua: x?.bozza_lingua || null, bozza_allegati: JSON.parse(x?.bozza_allegati || '[]'),
    persona: persona ? await db.prepare(`SELECT p.id, ${nomeCompleto} AS nome, p.email, p.telefono FROM persone p WHERE p.id = ?`).bind(persona).first() : null };
});
// Salva la bozza senza mandarla.
rotta('PUT', '/api/org/:slug/posta/filo/:f', 'scrive', async ({ db, org, p, corpo }) => {
  const filo = decodeURIComponent(p.f), b = testo(corpo.bozza, 'bozza', { max: 50_000 }) || null;
  if (!await db.prepare('SELECT 1 FROM messaggi WHERE org_id = ? AND filo = ?').bind(org.id, filo).first()) throw new Errore('Conversazione non trovata.', 404);
  await db.prepare(`INSERT INTO fili (org_id, filo, bozza, bozza_allegati) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (org_id, filo) DO UPDATE SET bozza = ?3, bozza_allegati = ?4, modificato = datetime('now')`)
    .bind(org.id, filo, b, JSON.stringify((Array.isArray(corpo.allegati) ? corpo.allegati : []).map(Number).filter(Number.isInteger))).run();
  return { ok: true };
});
// Azioni su una o più conversazioni, come "/posta/blocco" di JazzGrant.
const AZIONI = ['archivia', 'ripristina', 'scarta', 'conferma', 'entra', 'risposto', 'blocca', 'elimina'];
rotta('POST', '/api/org/:slug/posta/blocco', 'scrive', async ({ db, org, corpo }) => {
  const azione = scelta(corpo.azione, AZIONI, 'Azione'), fili = (Array.isArray(corpo.fili) ? corpo.fili : []).map(x => testo(x, 'conversazione', { max: 200 })).filter(Boolean);
  if (!fili.length || fili.length > 500) throw new Errore('Scegli da 1 a 500 conversazioni.');
  for (const filo of fili) {
    const da = (await db.prepare("SELECT da FROM messaggi WHERE org_id = ? AND filo = ? AND verso = 'entra' AND da IS NOT NULL ORDER BY data DESC LIMIT 1").bind(org.id, filo).first())?.da?.toLowerCase();
    if (azione === 'archivia') await segna(db, org.id, filo, { cartella: 'archiviate' });
    else if (azione === 'risposto') await segna(db, org.id, filo, { cartella: 'risposte' });
    else if (azione === 'scarta') await segna(db, org.id, filo, { cartella: 'scartate', motivo: 'mano' });
    else if (azione === 'conferma') await db.prepare("UPDATE fili SET controllata = 1 WHERE org_id = ? AND filo = ? AND cartella = 'scartate'").bind(org.id, filo).run();
    else if (azione === 'ripristina') await segna(db, org.id, filo, {});
    else if (azione === 'elimina') { await db.prepare('DELETE FROM messaggi WHERE org_id = ? AND filo = ?').bind(org.id, filo).run(); await db.prepare('DELETE FROM fili WHERE org_id = ? AND filo = ?').bind(org.id, filo).run(); }
    else if (azione === 'entra') {
      await segna(db, org.id, filo, {});
      // chi non andava scartato da ora entra sempre
      if (da?.includes('@')) { await db.prepare("DELETE FROM esclusi WHERE org_id = ? AND tipo = 'blocca' AND valore = ?").bind(org.id, da).run(); await db.prepare("INSERT OR IGNORE INTO esclusi (org_id, tipo, valore) VALUES (?, 'ammetti', ?)").bind(org.id, da).run(); }
    } else if (azione === 'blocca') {
      await segna(db, org.id, filo, { cartella: 'scartate', motivo: 'mittente' });
      if (da?.includes('@')) { await db.prepare("INSERT OR IGNORE INTO esclusi (org_id, tipo, valore) VALUES (?, 'blocca', ?)").bind(org.id, da).run(); await db.prepare("DELETE FROM esclusi WHERE org_id = ? AND tipo = 'ammetti' AND valore = ?").bind(org.id, da).run(); }
    }
  }
  return { ok: true };
});
// Mittenti esclusi e ammessi.
const esclusiDi = async (db, orgId) => { const r = (await db.prepare('SELECT tipo, valore FROM esclusi WHERE org_id = ? ORDER BY valore').bind(orgId).all()).results;
  return { bloccati: r.filter(x => x.tipo === 'blocca').map(x => x.valore), ammessi: r.filter(x => x.tipo === 'ammetti').map(x => x.valore) }; };
rotta('GET', '/api/org/:slug/posta/filtri', 'org', ({ db, org }) => esclusiDi(db, org.id));
rotta('POST', '/api/org/:slug/posta/filtri', 'scrive', async ({ db, org, corpo }) => {
  const tipo = scelta(corpo.tipo, ['blocca', 'ammetti'], 'Tipo'), valore = valoreEscluso(corpo.valore);
  if (!valore) throw new Errore('Scrivi un indirizzo, un dominio o una parola (da 2 a 200 caratteri).');
  if (corpo.togli) { await db.prepare('DELETE FROM esclusi WHERE org_id = ? AND tipo = ? AND valore = ?').bind(org.id, tipo, valore).run(); return { scartate: 0 }; }
  await db.prepare('INSERT OR IGNORE INTO esclusi (org_id, tipo, valore) VALUES (?, ?, ?)').bind(org.id, tipo, valore).run();
  let scartate = 0;
  if (tipo === 'blocca') {
    const regole = (await db.prepare('SELECT tipo, valore FROM esclusi WHERE org_id = ?').bind(org.id).all()).results;
    const { results } = await db.prepare("SELECT filo, da, oggetto FROM messaggi WHERE org_id = ? AND verso = 'entra' GROUP BY filo").bind(org.id).all();
    for (const m of results) { const motivo = escluso(m, regole); if (motivo) { await segna(db, org.id, m.filo, { cartella: 'scartate', motivo }); scartate++; } }
  }
  return { scartate };
});
// Lingue di risposta e risposta automatica dell'ente.
rotta('GET', '/api/org/:slug/posta/impostazioni', 'org', async ({ org }) => { const o = opzioni(org); return { lingue: o.lingue_posta || ['it'], auto: o.auto || { attiva: false, it: '', altre: '' } }; });
rotta('PUT', '/api/org/:slug/posta/impostazioni', 'scrive', async ({ db, org, corpo }) => {
  const o = opzioni(org);
  if (corpo.lingue) {
    const l = [...new Set((Array.isArray(corpo.lingue) ? corpo.lingue : []).map(x => String(x).toLowerCase()))];
    if (!l.length || l.length > 20 || !l.every(x => /^[a-z]{2,3}$/.test(x))) throw new Errore('Lingue non valide.');
    o.lingue_posta = l;
  }
  if (corpo.auto) o.auto = { attiva: !!corpo.auto.attiva, it: testo(corpo.auto.it, 'testo in italiano', { max: 3000, obbligatorio: !!corpo.auto.attiva }) || '', altre: testo(corpo.auto.altre, 'testo per le altre lingue', { max: 3000 }) || '' };
  await db.prepare('UPDATE organizzazioni SET opzioni = ? WHERE id = ?').bind(JSON.stringify(o), org.id).run();
  return { lingue: o.lingue_posta || ['it'], auto: o.auto || { attiva: false, it: '', altre: '' } };
});
rotta('GET', '/api/org/:slug/posta/firma/:conto', 'org', async ({ env, db, org, p, url }) =>
  firmeDi(env, db, org, url.searchParams.get('canale') === 'outlook' ? 'outlook' : 'gmail', decodeURIComponent(p.conto)));
rotta('PUT', '/api/org/:slug/posta/firma/:conto', 'scrive', async ({ db, org, p, corpo }) => {
  const conto = decodeURIComponent(p.conto).toLowerCase(), scelta = testo(corpo.scelta, 'firma', { obbligatorio: true, max: 220 }), t = testo(corpo.testo, 'testo della firma', { max: 2000 }) || '';
  if (!/^(mia|nessuna|gmail:\S+@\S+)$/.test(scelta)) throw new Errore('Firma non valida.');
  if (scelta === 'mia' && !t) throw new Errore('Scrivi la firma.');
  if (!await db.prepare("SELECT 1 FROM connettori WHERE org_id = ? AND tipo IN (?, ?)").bind(org.id, 'google:' + conto, 'outlook:' + conto).first()) throw new Errore('Casella non collegata.', 404);
  const o = opzioni(org), prima = o.firme?.[conto];
  o.firme = { ...o.firme, [conto]: { scelta, testo: t || prima?.testo || '' } };
  await db.prepare('UPDATE organizzazioni SET opzioni = ? WHERE id = ?').bind(JSON.stringify(o), org.id).run();
  return { ok: true };
});
rotta('POST', '/api/org/:slug/posta/invia', 'scrive', async ({ env, db, org, corpo, utente }) => {
  const canale = scelta(corpo.canale, ['gmail', 'outlook', 'telegram', 'whatsapp', 'jazz', 'app'], 'Canale');
  const m = { canale, conto: testo(corpo.conto, 'account', { max: 200 }), a: testo(corpo.a, 'destinatario', { max: 500 }), oggetto: testo(corpo.oggetto, 'oggetto', { max: 300 }),
    testo: corpo.html ? '' : testo(corpo.testo, 'testo', { obbligatorio: true, max: 50_000 }), filo: testo(corpo.filo, 'conversazione', { max: 200 }), allegati: Array.isArray(corpo.allegati) ? corpo.allegati : [],
    utente_id: utente.id, rispondeA: testo(corpo.rispondeA, 'messaggio', { max: 500 }) };
  const email = canale === 'gmail' || canale === 'outlook';
  // Il testo formattato si ripulisce qui: la versione solo testo è quella che leggono chat, AI e ricerca.
  if (corpo.html) { m.html = email ? pulisciHtml(testo(corpo.html, 'testo', { max: 2_000_000 })) : null; m.testo = testoDi(corpo.html); if (!m.testo) throw new Errore('Scrivi il testo.'); }
  const manca = canale === 'jazz' ? [] : daCompletare(m.testo);
  if (manca.length) throw new Errore(`Prima di inviare completa o cancella le parti tra parentesi quadre: ${manca.join(', ')}.`);
  if (email && (!m.conto || (!m.a && !m.filo))) throw new Errore("Scegli l'account e scrivi a chi mandarla.");
  if (email && m.a && !m.a.split(',').every(x => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(x.trim()))) throw new Errore('Indirizzo email non valido.');
  return { id: await invia(env, db, org, m) };
});
rotta('POST', '/api/org/:slug/posta/aggiorna', 'scrive', async ({ env, db, org }) => {
  let nuovi = 0;
  for (const r of (await db.prepare("SELECT tipo FROM connettori WHERE org_id = ? AND (tipo LIKE 'google:%' OR tipo LIKE 'outlook:%')").bind(org.id).all()).results)
    nuovi += r.tipo.startsWith('google:') ? await sincronizzaGmail(env, db, org, r.tipo.slice(7)) : await sincronizzaOutlook(env, db, org, r.tipo.slice(8));
  nuovi += await sincronizzaApp(env, db, org);
  return { nuovi };
});
// Allegato di un'email arrivata: si prende da Gmail solo quando serve.
rotta('GET', '/api/org/:slug/posta/:mid/allegato/:i', 'org', async ({ env, db, org, p }) => {
  const m = await db.prepare("SELECT canale, esterno_id, allegati FROM messaggi WHERE id = ? AND org_id = ? AND canale IN ('gmail', 'outlook')").bind(id(p.mid), org.id).first();
  const a = m && JSON.parse(m.allegati)[Number(p.i)];
  if (!a?.id) throw new Errore('Allegato non trovato.', 404);
  const d = m.canale === 'gmail'
    ? (await fetch(`${GMAIL}/messages/${m.esterno_id}/attachments/${a.id}`, { headers: { authorization: 'Bearer ' + await tokenGoogle(env, db, org.id, a.conto) } }).then(r => r.json())).data?.replace(/-/g, '+').replace(/_/g, '/')
    : (await fetch(`${GRAPH_MS}/messages/${m.esterno_id}/attachments/${a.id}`, { headers: { authorization: 'Bearer ' + await tokenOutlook(env, db, org.id, a.conto) } }).then(r => r.json())).contentBytes;
  if (!d) throw new Errore('Il servizio di posta non ha dato il file.', 502);
  return new Response(Uint8Array.from(atob(d), c => c.charCodeAt(0)), { headers: { 'content-type': 'application/octet-stream',
    'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(a.nome)}`, 'x-content-type-options': 'nosniff', 'content-security-policy': 'sandbox' } });
});

// --- AI: traduzione accanto e bozza nella lingua di chi scrive, con gli allegati giusti ---
const jsonDa = t => { try { return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch { throw new Errore("L'AI ha risposto in un formato non valido: riprova.", 502); } };
rotta('POST', '/api/org/:slug/posta/:mid/traduci', 'scrive', async ({ env, db, org, p }) => {
  const m = await db.prepare('SELECT * FROM messaggi WHERE id = ? AND org_id = ?').bind(id(p.mid), org.id).first();
  if (!m) throw new Errore('Messaggio non trovato.', 404);
  if (m.lingua) return { lingua: m.lingua, traduzione: m.traduzione };
  const r = jsonDa((await chiediAi(env, db, org, { sistema: 'Riconosci la lingua del messaggio e traducilo in italiano. Rispondi solo con JSON: {"lingua": "codice ISO 639-1", "nome_lingua": "nome in italiano", "traduzione": "testo in italiano, vuoto se è già italiano"}.', testo: `${m.oggetto ? 'Oggetto: ' + m.oggetto + '\n\n' : ''}${m.testo.slice(0, 20000)}` })).testo);
  const lingua = String(r.lingua || '').slice(0, 5).toLowerCase(), traduzione = lingua === 'it' ? null : String(r.traduzione || '').slice(0, 50_000);
  await db.prepare('UPDATE messaggi SET lingua = ?, traduzione = ? WHERE id = ?').bind(lingua, traduzione, m.id).run();
  return { lingua, nome_lingua: r.nome_lingua, traduzione };
});
rotta('POST', '/api/org/:slug/posta/filo/:f/bozza', 'scrive', async ({ env, db, org, p, corpo }) => {
  const m = await db.prepare("SELECT * FROM messaggi WHERE org_id = ? AND filo = ? AND verso = 'entra' ORDER BY data DESC LIMIT 1").bind(org.id, decodeURIComponent(p.f)).first();
  if (!m) throw new Errore('In questa conversazione non c\'è un messaggio a cui rispondere.', 404);
  const lingue = opzioni(org).lingue_posta || ['it'];
  const firma = (m.canale === 'gmail' || m.canale === 'outlook') && await firmaPer(env, db, org, m.canale, m.conto);
  const filo = (await db.prepare('SELECT verso, da_nome, testo FROM messaggi WHERE org_id = ? AND filo = ? AND canale != ? ORDER BY data DESC LIMIT 6').bind(org.id, m.filo, 'jazz').all()).results.reverse();
  const docs = (await db.prepare("SELECT id, nome, ambito FROM documenti WHERE org_id = ? AND ambito IN ('ente', 'statuto', 'quote') ORDER BY creato DESC LIMIT 40").bind(org.id).all()).results;
  const statuto = (await db.prepare("SELECT testo FROM documenti WHERE org_id = ? AND ambito = 'statuto' AND testo IS NOT NULL ORDER BY creato DESC LIMIT 1").bind(org.id).first())?.testo;
  const tipo = (await db.prepare('SELECT nome, testo FROM risposte_tipo WHERE org_id = ? LIMIT 20').bind(org.id).all()).results;
  const sistema = `Sei la segreteria di ${org.nome}, un'associazione italiana. Scrivi la risposta all'ultimo messaggio ricevuto: nella lingua di chi scrive se è tra queste: ${lingue.join(', ')}; altrimenti in ${lingue[0]}.
Tono cordiale e breve. Usa solo fatti presenti nei dati qui sotto: se manca un'informazione scrivi tra parentesi quadre cosa va completato, in italiano, per esempio [da completare: orario] e non inventarla.${firma ? ' La firma si aggiunge da sola: chiudi con la formula di saluto, senza nomi né contatti.' : ' Firma con il nome dell\'associazione.'} Se un documento dell'elenco serve a chi scrive, mettine l'id tra gli allegati.
Rispondi solo con JSON: {"lingua": "codice ISO 639-1", "testo": "la risposta", "testo_it": "la stessa risposta in italiano, vuoto se è già italiano", "allegati": [id dei documenti]}.`;
  const dati = [`Conversazione (dal più vecchio):\n${filo.map(x => `${x.verso === 'entra' ? (x.da_nome || 'Lui/lei') : org.nome}: ${x.testo.slice(0, 4000)}`).join('\n---\n')}`,
    docs.length ? `Documenti che si possono allegare:\n${docs.map(d => `${d.id}: ${d.nome} (${d.ambito})`).join('\n')}` : '',
    tipo.length ? `Risposte tipo dell'associazione:\n${tipo.map(t => `${t.nome}: ${t.testo}`).join('\n')}` : '',
    statuto ? `Estratto dello statuto:\n${statuto.slice(0, 6000)}` : '', corpo.attuale ? `Bozza attuale, da riscrivere:\n${String(corpo.attuale).slice(0, 8000)}` : '', corpo.istruzioni ? `Indicazioni di chi risponde: ${String(corpo.istruzioni).slice(0, 2000)}` : ''].filter(Boolean).join('\n\n');
  const r = await chiediAi(env, db, org, { sistema, testo: dati }), j = jsonDa(r.testo);
  const validi = new Set(docs.map(d => d.id));
  const b = { lingua: String(j.lingua || '').slice(0, 5) || null, testo: daTesto(String(j.testo || '').slice(0, 50_000)), testo_it: j.testo_it ? String(j.testo_it).slice(0, 50_000) : null, allegati: (j.allegati || []).map(Number).filter(x => validi.has(x)) };
  await db.prepare(`INSERT INTO fili (org_id, filo, bozza, bozza_it, bozza_lingua, bozza_allegati) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
    ON CONFLICT (org_id, filo) DO UPDATE SET bozza = ?3, bozza_it = ?4, bozza_lingua = ?5, bozza_allegati = ?6, modificato = datetime('now')`).bind(org.id, m.filo, b.testo, b.testo_it, b.lingua, JSON.stringify(b.allegati)).run();
  return { ...b, modello: r.modello };
});

// --- Risposte tipo, anche automatiche ---
const risposte = async (db, orgId) => (await db.prepare('SELECT * FROM risposte_tipo WHERE org_id = ? ORDER BY nome').bind(orgId).all()).results.map(r => ({ ...r, canali: JSON.parse(r.canali) }));
const campiRisposta = c => ({ nome: testo(c.nome, 'nome', { obbligatorio: true, max: 100 }), testo: testo(c.testo, 'testo', { obbligatorio: true, max: 5000 }), automatica: c.automatica ? 1 : 0,
  canali: JSON.stringify((Array.isArray(c.canali) ? c.canali : []).map(x => scelta(x, ['gmail', 'telegram', 'whatsapp'], 'Canale'))) });
rotta('GET', '/api/org/:slug/risposte', 'org', ({ db, org }) => risposte(db, org.id));
rotta('POST', '/api/org/:slug/risposte', 'scrive', async ({ db, org, corpo }) => {
  const r = campiRisposta(corpo);
  await db.prepare('INSERT INTO risposte_tipo (org_id, nome, testo, automatica, canali) VALUES (?, ?, ?, ?, ?)').bind(org.id, r.nome, r.testo, r.automatica, r.canali).run();
  return risposte(db, org.id);
});
rotta('PUT', '/api/org/:slug/risposte/:rid', 'scrive', async ({ db, org, corpo, p }) => {
  const r = campiRisposta(corpo);
  await db.prepare('UPDATE risposte_tipo SET nome = ?, testo = ?, automatica = ?, canali = ? WHERE id = ? AND org_id = ?').bind(r.nome, r.testo, r.automatica, r.canali, id(p.rid), org.id).run();
  return risposte(db, org.id);
});
rotta('DELETE', '/api/org/:slug/risposte/:rid', 'scrive', async ({ db, org, p }) => { await db.prepare('DELETE FROM risposte_tipo WHERE id = ? AND org_id = ?').bind(id(p.rid), org.id).run(); return risposte(db, org.id); });

// --- Comunicazioni a soci, volontari, tesserati: una email per persona (nessuno vede gli indirizzi degli altri), solo a chi ha dato il consenso. ---
rotta('POST', '/api/org/:slug/posta/comunicazione', 'scrive', async ({ env, db, org, corpo, utente }) => {
  const conto = testo(corpo.conto, 'account', { obbligatorio: true }), oggetto = testo(corpo.oggetto, 'oggetto', { obbligatorio: true, max: 300 }), t = testo(corpo.testo, 'testo', { obbligatorio: true, max: 20_000 });
  const ruolo = testo(corpo.ruolo, 'a chi', { obbligatorio: true, max: 60 });
  const { results } = await db.prepare(`SELECT p.id, p.nome, p.email FROM persone p WHERE p.org_id = ?1 AND p.email IS NOT NULL
    AND EXISTS (SELECT 1 FROM consensi c WHERE c.persona_id = p.id AND c.tipo = 'comunicazioni' AND c.dato = 1)
    AND (?2 = 'tutti' OR (?2 = 'socio' AND EXISTS (SELECT 1 FROM libro_soci l WHERE l.persona_id = p.id AND l.recesso IS NULL)) OR EXISTS (SELECT 1 FROM ruoli r WHERE r.persona_id = p.id AND r.ruolo = ?2))`).bind(org.id, ruolo).all();
  if (corpo.prova) return { destinatari: results.length };
  // shortcut: al massimo 40 per volta: nel piano gratuito Cloudflare un Worker fa 50 richieste esterne per chiamata, e Gmail e Outlook hanno limiti giornalieri. Per liste grandi serve JazzSocial con un servizio di newsletter.
  if (results.length > MAX_COMUNICAZIONE) throw new Errore(`Sono ${results.length} persone: al massimo ${MAX_COMUNICAZIONE} per volta. Scegli un gruppo più piccolo.`);
  let inviati = 0; const errori = [];
  for (const p of results) {
    try { await invia(env, db, org, { canale: corpo.canale === 'outlook' ? 'outlook' : 'gmail', conto, a: p.email, oggetto, testo: t.replaceAll('{nome}', p.nome || ''), utente_id: utente.id, allegati: corpo.allegati }); inviati++; }
    catch (e) { errori.push(`${p.email}: ${mostrabile(e)}`); }
  }
  return { inviati, errori };
});

// --- Messaggi dalle altre app Jazz (chiave in Impostazioni, Rubrica per le app) ---
rotta('POST', '/api/v1/messaggi', 'app', async ({ db, org, corpo }) => {
  const app = testo(corpo.app, 'app', { obbligatorio: true, max: 60 });
  if (!/^[\p{L}]/u.test(app)) throw new Errore("Il nome dell'app deve iniziare con una lettera.");
  const mid = await salvaMessaggio(db, org.id, { canale: 'app', conto: app, filo: `app:${app}:${testo(corpo.filo, 'filo', { max: 100 }) || crypto.randomUUID()}`, da_nome: app,
    oggetto: testo(corpo.oggetto, 'oggetto', { max: 300 }), testo: testo(corpo.testo, 'testo', { obbligatorio: true, max: 20_000 }), email: testo(corpo.email, 'email', { max: 200 }) });
  return { id: mid };
}, { ambito: 'posta' });

// Lo stesso protocollo dal lato di chi dà la posta (PROTOCOLLO-POSTA.md): un'altra app Jazz legge i messaggi arrivati e risponde.
// Non passa i messaggi che vengono a loro volta da app collegate, così due app non si rimandano la stessa posta.
rotta('GET', '/api/v1/posta', 'app', async ({ db, org, url }) => {
  const dopo = url.searchParams.get('dopo') || '0000';
  const { results } = await db.prepare(`SELECT id, filo, canale, da, da_nome, oggetto, testo, data FROM messaggi
    WHERE org_id = ? AND verso = 'entra' AND canale NOT IN ('app', 'jazz') AND data > ? ORDER BY data LIMIT 100`).bind(org.id, dopo).all();
  return { messaggi: results.map(m => ({ ...m, id: String(m.id) })) };
}, { ambito: 'posta' });
rotta('POST', '/api/v1/posta/rispondi', 'app', async ({ env, db, org, corpo }) => {
  const filo = testo(corpo.filo, 'filo', { obbligatorio: true, max: 200 });
  const ultimo = await db.prepare("SELECT canale, conto, da FROM messaggi WHERE org_id = ? AND filo = ? AND canale NOT IN ('app', 'jazz') ORDER BY data DESC LIMIT 1").bind(org.id, filo).first();
  if (!ultimo) throw new Errore('Conversazione non trovata.', 404);
  return { id: String(await invia(env, db, org, { canale: ultimo.canale, conto: ultimo.conto, a: ultimo.da, filo, testo: testo(corpo.testo, 'testo', { obbligatorio: true, max: 50_000 }),
    oggetto: testo(corpo.oggetto, 'oggetto', { max: 300 }) })) };
}, { ambito: 'posta' });
