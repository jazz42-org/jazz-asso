// Connettori dell'associazione: AI (chiavi cifrate), Telegram, WhatsApp, account Google (Gmail, Drive, Calendar).
// I messaggi che arrivano finiscono in "messaggi", l'inbox condivisa (rotte/posta.js).
import { Errore, testo, scelta, id, rotta } from '../http.js';
import * as auth from '../auth.js';
import { cifra, decifra } from '../segreti.js';
import { FORNITORI, MODELLI, dividi, disponibili, provaChiave, chiedi } from '../ai.js';
import { salvaDocumento, AMBITI } from './file.js';
import { scadenzeDi } from './asso.js';
import { dopoArrivo } from './posta.js';

const AI = Object.keys(FORNITORI).map(f => 'ai_' + f);
const contesto = (orgId, tipo) => `org:${orgId}:${tipo}`;
// shortcut: versione della Graph API di Meta fissata qui; quando Meta la ritira (circa 2 anni) va alzata.
const GRAPH = 'https://graph.facebook.com/v23.0';

export async function leggiConnettore(env, db, orgId, tipo) {
  const r = await db.prepare('SELECT dati, pubblico FROM connettori WHERE org_id = ? AND tipo = ?').bind(orgId, tipo).first();
  return r && { ...(await decifra(env, r.dati, contesto(orgId, tipo))), pubblico: JSON.parse(r.pubblico) };
}
export async function salvaConnettore(env, db, orgId, tipo, dati, pubblico) {
  await db.prepare(`INSERT INTO connettori (org_id, tipo, dati, pubblico) VALUES (?1, ?2, ?3, ?4)
    ON CONFLICT (org_id, tipo) DO UPDATE SET dati = ?3, pubblico = ?4, creato = datetime('now')`)
    .bind(orgId, tipo, await cifra(env, dati, contesto(orgId, tipo)), JSON.stringify(pubblico)).run();
}
// Le chiavi AI dell'ente, pronte per ai.js.
export async function chiaviAi(env, db, orgId) {
  const { results } = await db.prepare("SELECT tipo, dati FROM connettori WHERE org_id = ? AND tipo LIKE 'ai_%'").bind(orgId).all();
  const out = {};
  for (const r of results) out[r.tipo.slice(3)] = await decifra(env, r.dati, contesto(orgId, r.tipo));
  return out;
}
const opzioni = org => JSON.parse(org.opzioni || '{}');
export async function chiediAi(env, db, org, o) { return chiedi(await chiaviAi(env, db, org.id), { ...o, modello: o.modello || opzioni(org).ai_modello }); }

// Elenco: mai i segreti, solo cosa è collegato.
rotta('GET', '/api/org/:slug/connettori', 'org', async ({ db, org }) => (await db.prepare('SELECT tipo, pubblico, creato FROM connettori WHERE org_id = ? ORDER BY tipo').bind(org.id).all())
  .results.map(r => ({ tipo: r.tipo, creato: r.creato, ...JSON.parse(r.pubblico) })));
rotta('DELETE', '/api/org/:slug/connettori/:tipo', 'admin', async ({ env, db, org, p }) => {
  if (p.tipo === 'telegram') { const t = await leggiConnettore(env, db, org.id, 'telegram').catch(() => null); if (t) await fetch(`https://api.telegram.org/bot${t.token}/deleteWebhook`).catch(() => {}); }
  await db.prepare('DELETE FROM connettori WHERE org_id = ? AND tipo = ?').bind(org.id, decodeURIComponent(p.tipo)).run();
  tokens.delete(`${org.id}:${decodeURIComponent(p.tipo)}`); // l'account scollegato non manda più niente, nemmeno col token in memoria
  return { ok: true };
});

// AI: una chiave per fornitore, controllata senza consumare token.
rotta('PUT', '/api/org/:slug/connettori/:tipo', 'admin', async ({ env, db, org, p, corpo, url }) => {
  const tipo = scelta(p.tipo, [...AI, 'telegram', 'whatsapp'], 'Connettore');
  if (tipo.startsWith('ai_')) {
    const f = tipo.slice(3), d = { chiave: testo(corpo.chiave, 'chiave', { max: 300 }) };
    if (f === 'altro') { d.url = testo(corpo.url, 'indirizzo', { obbligatorio: true, max: 300 }); d.modello = testo(corpo.modello, 'modello', { obbligatorio: true, max: 120 }); }
    else if (!d.chiave) throw new Errore('Incolla la chiave.');
    if (f === 'gemini') d.gratuita = !!corpo.gratuita;
    await provaChiave(f, d);
    await salvaConnettore(env, db, org.id, tipo, d, { nome: FORNITORI[f], fine: d.chiave ? '…' + d.chiave.slice(-4) : '', ...(d.url && { url: d.url, modello: d.modello }), ...(f === 'gemini' && { gratuita: d.gratuita }) });
    return { ok: true };
  }
  if (tipo === 'telegram') {
    const token = testo(corpo.token, 'token del bot', { obbligatorio: true, max: 100 });
    if (!/^\d+:[\w-]{30,}$/.test(token)) throw new Errore('Il token del bot ha la forma 123456:ABC…, te lo dà @BotFather.');
    const me = await fetch(`https://api.telegram.org/bot${token}/getMe`).then(r => r.json()).catch(() => ({}));
    if (!me.ok) throw new Errore('Telegram rifiuta questo token: controllalo con @BotFather.');
    const segreto = auth.token().slice(0, 48);
    let webhook = false;
    // Telegram manda i messaggi solo a un indirizzo https pubblico: in locale il bot si collega ma non riceve.
    if (url.protocol === 'https:') {
      const w = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: `${url.origin}/api/webhook/telegram/${org.id}`, secret_token: segreto, allowed_updates: ['message'] }) }).then(r => r.json()).catch(() => ({}));
      webhook = !!w.ok;
    }
    await salvaConnettore(env, db, org.id, 'telegram', { token, segreto }, { nome: 'Telegram', bot: '@' + me.result.username, webhook });
    return { ok: true, webhook };
  }
  // WhatsApp Cloud API di Meta: token di sistema, id del numero, segreto dell'app per controllare la firma dei messaggi.
  const d = { token: testo(corpo.token, 'token', { obbligatorio: true, max: 500 }), numero_id: testo(corpo.numero_id, 'id del numero', { obbligatorio: true, max: 40 }),
    app_segreto: testo(corpo.app_segreto, "segreto dell'app", { obbligatorio: true, max: 100 }), verifica: auth.token().slice(0, 32) };
  if (!/^\d+$/.test(d.numero_id)) throw new Errore("L'id del numero è fatto solo di cifre: lo trovi in Meta, WhatsApp, Configurazione API.");
  const n = await fetch(`${GRAPH}/${d.numero_id}?fields=display_phone_number`, { headers: { authorization: 'Bearer ' + d.token } }).then(r => r.json()).catch(() => ({}));
  if (!n.display_phone_number) throw new Errore('Meta rifiuta token o id del numero: controllali.');
  await salvaConnettore(env, db, org.id, 'whatsapp', d, { nome: 'WhatsApp', numero: n.display_phone_number, webhook: `${url.origin}/api/webhook/whatsapp/${org.id}`, verifica: d.verifica });
  return { ok: true };
});

// Il modello scelto dall'ente, o "auto" (il più economico).
rotta('GET', '/api/org/:slug/ai', 'org', async ({ env, db, org }) => {
  const chiavi = await chiaviAi(env, db, org.id).catch(() => ({}));
  return { scelto: opzioni(org).ai_modello || 'auto', modelli: disponibili(chiavi).map(m => ({ id: m, nome: MODELLI[m]?.nome || dividi(m)[1], fornitore: FORNITORI[dividi(m)[0]], prezzo: MODELLI[m]?.prezzo || null })) };
});
rotta('PUT', '/api/org/:slug/ai', 'admin', async ({ db, org, corpo }) => {
  const m = testo(corpo.modello, 'modello', { max: 160 }) || 'auto';
  await db.prepare('UPDATE organizzazioni SET opzioni = ? WHERE id = ?').bind(JSON.stringify({ ...opzioni(org), ai_modello: m }), org.id).run();
  return { scelto: m };
});
// Una bozza qualsiasi: comunicazione ai soci, risposta, avviso. Chi la usa la rilegge sempre prima di mandarla.
rotta('POST', '/api/org/:slug/ai/bozza', 'scrive', async ({ env, db, org, corpo }) => {
  const richiesta = testo(corpo.richiesta, 'richiesta', { obbligatorio: true, max: 4000 }), lingua = testo(corpo.lingua, 'lingua', { max: 40 }) || 'italiano';
  const sistema = `Scrivi per ${org.nome}, un'associazione italiana. Scrivi in ${lingua}, con frasi brevi e un tono cordiale. Non inventare date, importi o fatti che non sono nella richiesta: se mancano, lascia [da completare]. Rispondi solo con il testo, senza commenti.`;
  return chiediAi(env, db, org, { sistema, testo: richiesta + (corpo.contesto ? `\n\nContesto:\n${String(corpo.contesto).slice(0, 20000)}` : '') });
});

// --- Messaggi in arrivo ---
export async function salvaMessaggio(db, orgId, m) {
  // shortcut: la persona si riconosce per email o per le ultime 9 cifre del telefono, scorrendo la rubrica; con molte migliaia di persone serve una colonna normalizzata.
  let persona = null;
  if (m.email) persona = await db.prepare('SELECT id FROM persone WHERE org_id = ? AND lower(email) = lower(?)').bind(orgId, m.email).first();
  if (!persona && m.telefono) {
    const coda = String(m.telefono).replace(/\D/g, '').slice(-9);
    persona = coda.length === 9 && (await db.prepare('SELECT id, telefono FROM persone WHERE org_id = ? AND telefono IS NOT NULL').bind(orgId).all()).results.find(p => p.telefono.replace(/\D/g, '').endsWith(coda));
  }
  const r = await db.prepare(`INSERT INTO messaggi (org_id, canale, conto, filo, esterno_id, verso, da, da_nome, a, oggetto, testo, data, stato, persona_id, allegati, utente_id, automatico)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, coalesce(?, datetime('now')), ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id`)
    .bind(orgId, m.canale, m.conto || '', m.filo, m.esterno_id ?? null, m.verso || 'entra', m.da ?? null, m.da_nome ?? null, m.a ?? null, m.oggetto ?? null, m.testo || '',
      m.data ?? null, m.stato || 'ricevuto', persona?.id ?? null, JSON.stringify(m.allegati || []), m.utente_id ?? null, m.automatico ? 1 : 0).first();
  return r?.id ?? null;
}

// Telegram: firma = il segreto scelto da noi, rimandato da Telegram in un'intestazione.
rotta('POST', '/api/webhook/telegram/:oid', 'pubblico', async ({ env, db, req, p, corpo }) => {
  const orgId = id(p.oid), t = await leggiConnettore(env, db, orgId, 'telegram').catch(() => null);
  if (!t || !await auth.uguali(req.headers.get('x-telegram-bot-api-secret-token'), t.segreto)) throw new Errore('Non autorizzato.', 401);
  const m = corpo.message;
  const org = await db.prepare('SELECT * FROM organizzazioni WHERE id = ?').bind(orgId).first();
  if (m?.chat && (m.text || m.caption)) await dopoArrivo(env, db, org, await salvaMessaggio(db, orgId, { canale: 'telegram', conto: t.pubblico.bot, filo: `telegram:${m.chat.id}`, esterno_id: `${m.chat.id}:${m.message_id}`,
    da: String(m.chat.id), da_nome: [m.from?.first_name, m.from?.last_name].filter(Boolean).join(' ') || m.chat.title, testo: m.text || m.caption, data: new Date(m.date * 1000).toISOString().replace('T', ' ').slice(0, 19) }));
  return { ok: true };
}, { grezzo: true });

// WhatsApp: GET per la verifica dell'indirizzo, POST firmato con HMAC SHA-256 del segreto dell'app.
rotta('GET', '/api/webhook/whatsapp/:oid', 'pubblico', async ({ env, db, url, p }) => {
  const w = await leggiConnettore(env, db, id(p.oid), 'whatsapp').catch(() => null);
  if (!w || url.searchParams.get('hub.mode') !== 'subscribe' || !await auth.uguali(url.searchParams.get('hub.verify_token'), w.verifica)) throw new Errore('Non autorizzato.', 403);
  return new Response(url.searchParams.get('hub.challenge') || '', { headers: { 'content-type': 'text/plain' } });
});
const hmac = async (segreto, testo) => [...new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', new TextEncoder().encode(segreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), new TextEncoder().encode(testo)))].map(b => b.toString(16).padStart(2, '0')).join('');
rotta('POST', '/api/webhook/whatsapp/:oid', 'pubblico', async ({ env, db, req, p, grezzo, corpo }) => {
  const orgId = id(p.oid), w = await leggiConnettore(env, db, orgId, 'whatsapp').catch(() => null);
  const firma = (req.headers.get('x-hub-signature-256') || '').replace(/^sha256=/, '');
  if (!w || !firma || !await auth.uguali(firma, await hmac(w.app_segreto, grezzo))) throw new Errore('Firma non valida.', 401);
  const org = await db.prepare('SELECT * FROM organizzazioni WHERE id = ?').bind(orgId).first();
  for (const e of corpo.entry || []) for (const c of e.changes || []) {
    const v = c.value || {}, nomi = Object.fromEntries((v.contacts || []).map(x => [x.wa_id, x.profile?.name]));
    for (const m of v.messages || []) {
      const t = m.text?.body || m.image?.caption || m.document?.caption || (m.type !== 'text' ? `[${m.type}]` : '');
      await dopoArrivo(env, db, org, await salvaMessaggio(db, orgId, { canale: 'whatsapp', conto: w.pubblico.numero, filo: `whatsapp:${m.from}`, esterno_id: m.id, da: m.from, da_nome: nomi[m.from], telefono: m.from, testo: t,
        data: new Date(Number(m.timestamp) * 1000).toISOString().replace('T', ' ').slice(0, 19) }));
    }
  }
  return { ok: true };
}, { grezzo: true });

// --- Google: Gmail, Drive, Calendar con OAuth. Servono GOOGLE_ID e GOOGLE_SEGRETO del progetto Google Cloud dell'installazione. ---
const SCOPE = ['openid', 'email', 'https://www.googleapis.com/auth/gmail.modify', 'https://www.googleapis.com/auth/drive.readonly', 'https://www.googleapis.com/auth/calendar.events'];
const ritornoGoogle = url => `${url.origin}/api/google/ritorno`;
rotta('POST', '/api/org/:slug/google/collega', 'admin', async ({ env, db, org, utente, url }) => {
  if (!env.GOOGLE_ID || !env.GOOGLE_SEGRETO) throw new Errore("Google non è configurato su questo server: servono GOOGLE_ID e GOOGLE_SEGRETO (vedi README).", 503);
  const stato = auth.token();
  await db.prepare("INSERT INTO stati_oauth (hash, org_id, utente_id, scade) VALUES (?, ?, ?, datetime('now', '+10 minutes'))").bind(await auth.sha(stato), org.id, utente.id).run();
  const q = new URLSearchParams({ client_id: env.GOOGLE_ID, redirect_uri: ritornoGoogle(url), response_type: 'code', scope: SCOPE.join(' '), access_type: 'offline', prompt: 'consent', state: stato });
  return { url: `https://accounts.google.com/o/oauth2/v2/auth?${q}` };
});
rotta('GET', '/api/google/ritorno', 'utente', async ({ env, db, url, utente }) => {
  const torna = esito => new Response(null, { status: 302, headers: { location: `/impostazioni?google=${esito}` } });
  const s = await db.prepare("DELETE FROM stati_oauth WHERE hash = ? AND utente_id = ? AND scade > datetime('now') RETURNING org_id").bind(await auth.sha(url.searchParams.get('state') || ''), utente.id).first();
  if (!s || !url.searchParams.get('code')) return torna('annullato');
  const t = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ code: url.searchParams.get('code'), client_id: env.GOOGLE_ID, client_secret: env.GOOGLE_SEGRETO, redirect_uri: ritornoGoogle(url), grant_type: 'authorization_code' }) }).then(r => r.json());
  if (!t.refresh_token) return torna('errore');
  const io = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: 'Bearer ' + t.access_token } }).then(r => r.json());
  if (!io.email) return torna('errore');
  await salvaConnettore(env, db, s.org_id, `google:${io.email}`, { refresh: t.refresh_token }, { nome: 'Google', email: io.email, scope: t.scope });
  return torna('ok');
});
// I token d'accesso valgono un'ora: si tengono 50 minuti, così un invio di massa o un giro di posta non ne chiede uno per messaggio.
const tokens = new Map();
const ricordato = (k, f) => { const x = tokens.get(k); if (x && x.scade > Date.now()) return x.t; return f().then(t => { tokens.set(k, { t, scade: Date.now() + 50 * 6e4 }); return t; }); };
// Token di accesso fresco per un account Google collegato.
export const tokenGoogle = (env, db, orgId, email) => ricordato(`${orgId}:google:${email}`, () => tokenGoogleNuovo(env, db, orgId, email));
async function tokenGoogleNuovo(env, db, orgId, email) {
  const g = await leggiConnettore(env, db, orgId, `google:${email}`);
  if (!g) throw new Errore('Account Google non collegato.', 404);
  const t = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ refresh_token: g.refresh, client_id: env.GOOGLE_ID, client_secret: env.GOOGLE_SEGRETO, grant_type: 'refresh_token' }) }).then(r => r.json());
  if (!t.access_token) throw new Errore(`Google ha revocato l'accesso di ${email}: ricollegalo in Impostazioni.`, 409);
  return t.access_token;
}

// Drive: un Google Doc diventa Word, uno Sheet diventa Excel, gli altri file si scaricano così come sono. Poi è un documento come gli altri.
const ESPORTA = { 'application/vnd.google-apps.document': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'],
  'application/vnd.google-apps.spreadsheet': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx'],
  'application/vnd.google-apps.presentation': ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'pptx'] };
export const idDrive = s => String(s || '').match(/\/d\/([\w-]{20,})/)?.[1] || String(s || '').match(/[?&]id=([\w-]{20,})/)?.[1] || (/^[\w-]{20,}$/.test(s) ? s : null);
// Solo l'amministratore: l'account Google collegato potrebbe vedere anche file non dell'ente.
rotta('POST', '/api/org/:slug/documenti/drive', 'admin', async ({ env, db, org, corpo, utente }) => {
  const fid = idDrive(corpo.link);
  if (!fid) throw new Errore('Incolla il link del file di Google Drive.');
  const tk = await tokenGoogle(env, db, org.id, testo(corpo.conto, 'account Google', { obbligatorio: true }));
  const h = { authorization: 'Bearer ' + tk }, base = `https://www.googleapis.com/drive/v3/files/${fid}`;
  const info = await fetch(`${base}?fields=name,mimeType,size&supportsAllDrives=true`, { headers: h }).then(r => r.json());
  if (!info.name) throw new Errore("Il file non si apre con quell'account: controlla il link o i permessi.", 404);
  if (Number(info.size) > 20 * 1024 * 1024) throw new Errore('Il file supera i 20 MB.', 413);
  const e = ESPORTA[info.mimeType];
  if (!e && info.mimeType?.startsWith('application/vnd.google-apps')) throw new Errore('Questo tipo di file Google non si importa: esportalo a mano.');
  const r = await fetch(e ? `${base}/export?mimeType=${encodeURIComponent(e[0])}` : `${base}?alt=media&supportsAllDrives=true`, { headers: h });
  if (!r.ok) throw new Errore('Google non ha dato il file: riprova.', 502);
  const nome = e && !info.name.endsWith('.' + e[1]) ? `${info.name}.${e[1]}` : info.name;
  return salvaDocumento(env, org, { ambito: scelta(corpo.ambito, AMBITI, 'Ambito'), rif_id: corpo.rif ? id(corpo.rif) : null, nome, byte: new Uint8Array(await r.arrayBuffer()), fonte: 'Google Drive', utente_id: utente.id });
});

// Calendar: le scadenze dell'ente dentro il Google Calendar principale dell'account. L'id dell'evento viene dalla scadenza: rimandarle aggiorna, non duplica.
rotta('POST', '/api/org/:slug/google/calendario', 'scrive', async ({ env, db, org, corpo }) => {
  const tk = await tokenGoogle(env, db, org.id, testo(corpo.conto, 'account Google', { obbligatorio: true })), h = { authorization: 'Bearer ' + tk, 'content-type': 'application/json' };
  const base = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
  let fatte = 0;
  for (const s of (await scadenzeDi(db, org)).slice(0, 200)) {
    const eid = 'ja' + (await auth.sha(`${org.id}:${s.chiave}`)).slice(0, 40); // Google accetta lettere a-v e cifre
    const fine = new Date(Date.parse(s.data) + 864e5).toISOString().slice(0, 10);
    const ev = { id: eid, summary: s.cosa, start: { date: s.data }, end: { date: fine }, description: `${org.nome}, da JazzAsso${s.fonte ? `\nFonte: ${s.fonte.url}` : ''}`, reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 7 * 24 * 60 }] } };
    let r = await fetch(`${base}/${eid}`, { method: 'PUT', headers: h, body: JSON.stringify(ev) });
    if (r.status === 404) r = await fetch(base, { method: 'POST', headers: h, body: JSON.stringify(ev) });
    if (r.ok) fatte++;
  }
  return { fatte };
});

// --- Microsoft: Outlook (Microsoft 365 e Outlook.com) con OAuth. Servono MS_ID e MS_SEGRETO dell'app registrata in Microsoft Entra. ---
const MS = 'https://login.microsoftonline.com/common/oauth2/v2.0';
const SCOPE_MS = 'offline_access openid email User.Read Mail.ReadWrite Mail.Send';
const ritornoMs = url => `${url.origin}/api/microsoft/ritorno`;
rotta('POST', '/api/org/:slug/microsoft/collega', 'admin', async ({ env, db, org, utente, url }) => {
  if (!env.MS_ID || !env.MS_SEGRETO) throw new Errore('Outlook non è configurato su questo server: servono MS_ID e MS_SEGRETO (vedi README).', 503);
  const stato = auth.token();
  await db.prepare("INSERT INTO stati_oauth (hash, org_id, utente_id, scade) VALUES (?, ?, ?, datetime('now', '+10 minutes'))").bind(await auth.sha(stato), org.id, utente.id).run();
  const q = new URLSearchParams({ client_id: env.MS_ID, response_type: 'code', redirect_uri: ritornoMs(url), response_mode: 'query', scope: SCOPE_MS, state: stato, prompt: 'select_account' });
  return { url: `${MS}/authorize?${q}` };
});
rotta('GET', '/api/microsoft/ritorno', 'utente', async ({ env, db, url, utente }) => {
  const torna = esito => new Response(null, { status: 302, headers: { location: `/impostazioni?outlook=${esito}` } });
  const s = await db.prepare("DELETE FROM stati_oauth WHERE hash = ? AND utente_id = ? AND scade > datetime('now') RETURNING org_id").bind(await auth.sha(url.searchParams.get('state') || ''), utente.id).first();
  if (!s || !url.searchParams.get('code')) return torna('annullato');
  const t = await fetch(`${MS}/token`, { method: 'POST', body: new URLSearchParams({ client_id: env.MS_ID, client_secret: env.MS_SEGRETO, code: url.searchParams.get('code'), redirect_uri: ritornoMs(url), grant_type: 'authorization_code', scope: SCOPE_MS }) }).then(r => r.json());
  if (!t.refresh_token) return torna('errore');
  const io = await fetch('https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName', { headers: { authorization: 'Bearer ' + t.access_token } }).then(r => r.json());
  const email = String(io.mail || io.userPrincipalName || '').toLowerCase();
  if (!email) return torna('errore');
  await salvaConnettore(env, db, s.org_id, `outlook:${email}`, { refresh: t.refresh_token }, { nome: 'Outlook', email });
  return torna('ok');
});
// Microsoft cambia il refresh token a ogni uso: si salva quello nuovo.
export const tokenOutlook = (env, db, orgId, email) => ricordato(`${orgId}:outlook:${email}`, () => tokenOutlookNuovo(env, db, orgId, email));
async function tokenOutlookNuovo(env, db, orgId, email) {
  const tipo = `outlook:${email}`, o = await leggiConnettore(env, db, orgId, tipo);
  if (!o) throw new Errore('Account Outlook non collegato.', 404);
  const t = await fetch(`${MS}/token`, { method: 'POST', body: new URLSearchParams({ client_id: env.MS_ID, client_secret: env.MS_SEGRETO, refresh_token: o.refresh, grant_type: 'refresh_token', scope: SCOPE_MS }) }).then(r => r.json());
  if (!t.access_token) throw new Errore(`Microsoft ha revocato l'accesso di ${email}: ricollegalo in Impostazioni.`, 409);
  if (t.refresh_token && t.refresh_token !== o.refresh) await salvaConnettore(env, db, orgId, tipo, { refresh: t.refresh_token }, o.pubblico);
  return t.access_token;
}
