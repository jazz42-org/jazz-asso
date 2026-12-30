// Accesso: password con PBKDF2 (Web Crypto, il massimo che Workers accetta è 100.000 giri), sessioni con cookie.
import { Errore } from '../logica/libro.js';

export const COOKIE = 'ja_sessione';
export const PASSWORD_MIN = 12, PASSWORD_MAX = 72; // come il login comune Jazz su Supabase
const GIRI = 100000, DURATA = 30 * 864e5, DURATA_BREVE = 12 * 36e5, DURATA_INVITO = 7 * 864e5;
const TENTATIVI = 10, FINESTRA = 15 * 6e4;
const TENTATIVI_EMAIL = 100, FINESTRA_EMAIL = 5 * 6e4;

const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const daHex = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));
export const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
// Confronto a tempo costante di due testi qualsiasi: si confrontano le loro impronte, che hanno sempre la stessa lunghezza.
export async function uguali(a, b) {
  const [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', enc.encode(String(s ?? ''))).then(d => new Uint8Array(d))));
  let diff = 0; for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0 && a != null && b != null;
}
export const token = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const normaEmail = e => String(e || '').trim().toLowerCase();
const emailValida = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

async function derivata(password, sale, giri) {
  const chiave = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sale, iterations: giri }, chiave, 256));
}
export async function hashPassword(password) {
  const sale = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${GIRI}$${hex(sale)}$${hex(await derivata(password, sale, GIRI))}`;
}
export async function verificaPassword(password, salvato) {
  const [tipo, giri, sale, h] = String(salvato || '').split('$');
  if (tipo !== 'pbkdf2' || !sale || !h) return false;
  const a = await derivata(String(password), daHex(sale), +giri), b = daHex(h);
  let diff = a.length ^ b.length; for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
const FINTO = 'pbkdf2$100000$00000000000000000000000000000000$' + '0'.repeat(64); // stessi tempi quando l'email non esiste

export function controllaPassword(p) {
  if (typeof p !== 'string' || p.length < PASSWORD_MIN) throw new Errore(`La password deve avere almeno ${PASSWORD_MIN} caratteri.`);
  if (p.length > PASSWORD_MAX) throw new Errore(`La password può avere al massimo ${PASSWORD_MAX} caratteri.`);
}

export const leggiCookie = req => (req.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
export const cookie = (valore, maxAge, sicuro) =>
  `${COOKIE}=${valore}; Path=/; HttpOnly; SameSite=Lax${sicuro ? '; Secure' : ''}${maxAge != null ? `; Max-Age=${maxAge}` : ''}`;

export async function utenteDaRichiesta(db, req) {
  const t = leggiCookie(req); if (!t) return null;
  return db.prepare(`SELECT u.id, u.email, u.nome, u.ruolo FROM sessioni s JOIN utenti u ON u.id = s.utente_id
    WHERE s.hash = ? AND s.scade > ? AND u.attivo = 1`).bind(await sha(t), Date.now()).first();
}

export async function nuovaSessione(db, utenteId, resta) {
  const t = token(), durata = resta ? DURATA : DURATA_BREVE;
  await db.batch([
    db.prepare('DELETE FROM sessioni WHERE scade < ?').bind(Date.now()),
    db.prepare('INSERT INTO sessioni (hash, utente_id, scade) VALUES (?, ?, ?)').bind(await sha(t), utenteId, Date.now() + durata),
    db.prepare("UPDATE utenti SET ultimo_accesso = datetime('now') WHERE id = ?").bind(utenteId)]);
  return { token: t, maxAge: resta ? DURATA / 1000 : null };
}

// Una connessione IPv6 ha a disposizione un'intera rete /64: si conta la rete, non il singolo indirizzo. Gli IPv4 restano interi, anche scritti come ::ffff:1.2.3.4.
export function rete(ip) {
  if (!/^[0-9a-f:]*:[0-9a-f:]*$/i.test(ip)) return ip.replace(/^::ffff:/i, '');
  const [a, b] = ip.split('::').map(x => x.split(':').filter(Boolean));
  const gruppi = b ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b] : a;
  return gruppi.slice(0, 4).map(x => parseInt(x, 16).toString(16)).join(':') + '::/64';
}

// Troppi tentativi sbagliati: 10 sulla stessa email dallo stesso indirizzo, o 50 dallo stesso indirizzo; si aspetta 15 minuti.
// La coppia email+indirizzo impedisce a chi sta altrove di chiudere fuori l'amministratore.
// In più 100 in 5 minuti sulla stessa email da tutti gli indirizzi insieme: servono almeno 10 reti diverse per arrivarci, si sblocca da solo in 5 minuti e chi è già dentro resta dentro.
export async function accedi(db, email, password, ip = '') {
  email = normaEmail(email);
  ip = rete(ip);
  const chiave = `login:${email}|${ip}`, daIp = 'ip:' + ip, perEmail = 'login-email:' + email, da = Date.now() - FINESTRA;
  // Il tentativo si segna prima di verificare la password, controllo e inserimento in un passo solo: anche le richieste arrivate insieme si contano tutte. Chi è già al limite non aggiunge righe.
  const { results: segnati } = await db.prepare(`INSERT INTO tentativi (chiave, quando) SELECT value, ? FROM json_each(?)
    WHERE (SELECT count(*) FROM tentativi WHERE chiave = ? AND quando > ?) < ? AND (SELECT count(*) FROM tentativi WHERE chiave = ? AND quando > ?) < ?
      AND (SELECT count(*) FROM tentativi WHERE chiave = ? AND quando > ?) < ? RETURNING rowid AS riga`)
    .bind(Date.now(), JSON.stringify([chiave, daIp, perEmail]), chiave, da, TENTATIVI, daIp, da, TENTATIVI * 5, perEmail, Date.now() - FINESTRA_EMAIL, TENTATIVI_EMAIL).all();
  if (!segnati.length) throw new Errore('Troppi tentativi: riprova tra 15 minuti.', 429);
  const u = await db.prepare('SELECT id, hash FROM utenti WHERE email = ? AND attivo = 1').bind(email).first();
  const ok = await verificaPassword(password, u?.hash || FINTO);
  if (!u || !ok) {
    await db.prepare('DELETE FROM tentativi WHERE quando < ?').bind(da).run();
    throw new Errore('Email o password sbagliate.', 401);
  }
  // Andata bene: gli errori di questa persona si azzerano e questo accesso non conta nemmeno per l'indirizzo.
  await db.prepare('DELETE FROM tentativi WHERE chiave = ? OR rowid IN (SELECT value FROM json_each(?))').bind(chiave, JSON.stringify(segnati.map(r => r.riga))).run();
  return u.id;
}

// Il primo utente: solo quando non ce n'è nessuno, diventa amministratore. Controllo e inserimento in un passo solo: due richieste insieme non fanno due admin.
export async function primoUtente(db, { nome, email, password }) {
  const { n } = await db.prepare('SELECT count(*) AS n FROM utenti').first();
  if (n > 0) throw new Errore("L'amministratore esiste già: entra con il tuo account.", 409);
  return creaUtente(db, { nome, email, password, ruolo: 'admin', soloSePrimo: true });
}

export async function creaUtente(db, { nome, email, password, ruolo, soloSePrimo = false }) {
  email = normaEmail(email); nome = String(nome || '').trim();
  if (!nome) throw new Errore('Scrivi il tuo nome.');
  if (!emailValida(email)) throw new Errore('Email non valida.');
  controllaPassword(password);
  if (await db.prepare('SELECT 1 FROM utenti WHERE email = ?').bind(email).first()) throw new Errore('Esiste già un account con questa email.', 409);
  const r = await db.prepare(`INSERT INTO utenti (email, nome, ruolo, hash) SELECT ?, ?, ?, ?${soloSePrimo ? ' WHERE NOT EXISTS (SELECT 1 FROM utenti)' : ''} RETURNING id`).bind(email, nome, ruolo, await hashPassword(password)).first();
  if (!r) throw new Errore("L'amministratore esiste già: entra con il tuo account.", 409);
  return r.id;
}

export async function creaInvito(db, { email, ruolo, org }) {
  email = normaEmail(email);
  if (!emailValida(email)) throw new Errore('Email non valida.');
  if (!['admin', 'membro', 'lettore'].includes(ruolo)) throw new Errore('Ruolo non valido.');
  const t = token();
  await db.prepare('INSERT INTO inviti (hash, email, ruolo, org, scade) VALUES (?, ?, ?, ?, ?)')
    .bind(await sha(t), email, ruolo, JSON.stringify(ruolo === 'admin' ? [] : (org || []).map(Number)), Date.now() + DURATA_INVITO).run();
  return t;
}

export async function accettaInvito(db, { token: t, nome, password }) {
  const inv = await db.prepare('SELECT * FROM inviti WHERE hash = ? AND usato IS NULL AND scade > ?').bind(await sha(String(t || '')), Date.now()).first();
  if (!inv) throw new Errore('Invito non valido o scaduto: chiedine uno nuovo.', 410);
  const id = await creaUtente(db, { nome, email: inv.email, password, ruolo: inv.ruolo });
  await db.batch([
    db.prepare("UPDATE inviti SET usato = datetime('now') WHERE id = ?").bind(inv.id),
    ...JSON.parse(inv.org).map(o => db.prepare('INSERT OR IGNORE INTO utenti_org (utente_id, org_id) VALUES (?, ?)').bind(id, o))]);
  return id;
}
