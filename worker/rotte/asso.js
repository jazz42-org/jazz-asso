// Le rotte del gestionale: accesso, utenti, enti, rubrica, libro soci, quote, organi, scadenze, chiavi, rubrica per le app.
import { ammetti, recedi } from '../../logica/libro.js';
import { centesimi, validaPagamento, prossimaRicevuta, avvisoContanti, statoQuote } from '../../logica/quote.js';
import { calcolaScadenze } from '../../logica/scadenze.js';
import { personeDaCsv, RUOLI } from '../../logica/csv.js';
import { TIPI, CINQUE_MILLE, moduli, profilo } from '../../logica/ente.js';
import { CERTIFICATI, STRUTTURE, PERIODI, calendarioIcs } from '../../logica/certificati.js';
import { validaProprieta, validaValori, chiaveRuolo, RUOLI_FISSI, COLORI } from '../../logica/proprieta.js';
import { oggiRoma, anno as annoDi } from '../../logica/date.js';
import { Errore, json, testo, data, scelta, id, rotta } from '../http.js';
import * as auth from '../auth.js';

const VERSIONE_RUBRICA = 1; // cresce se cambia la forma della rubrica letta dalle altre app
export const ORGANI = ['assemblea', 'consiglio', 'controllo', 'altro'];
export const CONSENSI = ['comunicazioni', 'newsletter', 'foto'];
// Accesso
// Il primo account, fuori da questo computer, chiede il SEGRETO dell'installazione: chi trova il sito appena pubblicato non diventa amministratore.
const locale = url => ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
rotta('GET', '/api/auth/io', 'pubblico', async ({ db, utente, url }) => {
  const { n } = await db.prepare('SELECT count(*) AS n FROM utenti').first();
  return { utente, primo: n === 0, ...(n === 0 && !locale(url) && { codice: true }) };
});
const entra = async (ctx, utenteId, resta) => {
  const s = await auth.nuovaSessione(ctx.db, utenteId, resta);
  return json({ ok: true }, 200, { 'set-cookie': auth.cookie(s.token, s.maxAge, ctx.url.protocol === 'https:') });
};
rotta('POST', '/api/auth/primo', 'pubblico', async ctx => {
  if (!locale(ctx.url)) {
    if (!ctx.env.SEGRETO || ctx.env.SEGRETO.length < 32) throw new Errore('Prima imposta il segreto SEGRETO del server, almeno 32 caratteri a caso (vedi README).', 503);
    if (!await auth.uguali(ctx.corpo.codice, ctx.env.SEGRETO)) throw new Errore('Codice di installazione sbagliato: è il SEGRETO messo con wrangler secret put.', 403);
  }
  return entra(ctx, await auth.primoUtente(ctx.db, ctx.corpo), true);
});
rotta('POST', '/api/auth/entra', 'pubblico', async ctx => entra(ctx, await auth.accedi(ctx.db, ctx.corpo.email, ctx.corpo.password, ctx.req.headers.get('cf-connecting-ip') || ''), !!ctx.corpo.resta));
rotta('POST', '/api/auth/invito', 'pubblico', async ctx => entra(ctx, await auth.accettaInvito(ctx.db, ctx.corpo), false));
// Cambiare password: serve quella attuale; le altre sessioni (altri computer) si chiudono, questa resta.
rotta('PUT', '/api/io/password', 'utente', async ({ db, utente, corpo, req }) => {
  const u = await db.prepare('SELECT hash FROM utenti WHERE id = ?').bind(utente.id).first();
  if (!await auth.verificaPassword(String(corpo.attuale || ''), u.hash)) throw new Errore('La password attuale non è giusta.', 403);
  auth.controllaPassword(corpo.nuova);
  const questa = await auth.sha(auth.leggiCookie(req) || '');
  await db.batch([db.prepare('UPDATE utenti SET hash = ? WHERE id = ?').bind(await auth.hashPassword(corpo.nuova), utente.id),
    db.prepare('DELETE FROM sessioni WHERE utente_id = ? AND hash != ?').bind(utente.id, questa)]);
  return { ok: true };
});
rotta('POST', '/api/auth/esci', 'pubblico', async ctx => {
  const t = auth.leggiCookie(ctx.req);
  if (t) await ctx.db.prepare('DELETE FROM sessioni WHERE hash = ?').bind(await auth.sha(t)).run();
  return json({ ok: true }, 200, { 'set-cookie': auth.cookie('', 0, ctx.url.protocol === 'https:') });
});

// Utenti e inviti: solo l'amministratore
rotta('GET', '/api/utenti', 'admin', async ({ db }) => {
  const { results } = await db.prepare(`SELECT u.id, u.email, u.nome, u.ruolo, u.attivo, u.ultimo_accesso,
    (SELECT json_group_array(org_id) FROM utenti_org WHERE utente_id = u.id) AS org FROM utenti u ORDER BY u.nome`).all();
  return results.map(u => ({ ...u, org: JSON.parse(u.org) }));
});
rotta('POST', '/api/inviti', 'admin', async ({ db, corpo, url }) => ({ link: `${url.origin}/invito?t=${await auth.creaInvito(db, corpo)}` }));
// Inviti non ancora usati: si vedono e si revocano (il link smette di funzionare).
rotta('GET', '/api/inviti', 'admin', async ({ db }) => (await db.prepare('SELECT id, email, ruolo, scade FROM inviti WHERE usato IS NULL AND scade > ? ORDER BY scade DESC').bind(Date.now()).all()).results);
rotta('DELETE', '/api/inviti/:iid', 'admin', async ({ db, p }) => { await db.prepare('DELETE FROM inviti WHERE id = ? AND usato IS NULL').bind(id(p.iid)).run(); return { ok: true }; });
rotta('PUT', '/api/utenti/:uid', 'admin', async ({ db, corpo, p, utente }) => {
  const uid = id(p.uid);
  if (uid === utente.id && (corpo.ruolo !== 'admin' || !corpo.attivo)) throw new Errore('Non puoi togliere a te stesso il ruolo di amministratore.');
  await db.batch([
    db.prepare('UPDATE utenti SET ruolo = ?, attivo = ? WHERE id = ?').bind(scelta(corpo.ruolo, ['admin', 'membro', 'lettore'], 'Ruolo'), corpo.attivo ? 1 : 0, uid),
    db.prepare('DELETE FROM utenti_org WHERE utente_id = ?').bind(uid),
    ...(corpo.org || []).map(o => db.prepare('INSERT INTO utenti_org (utente_id, org_id) VALUES (?, ?)').bind(uid, id(o))),
    ...(corpo.attivo ? [] : [db.prepare('DELETE FROM sessioni WHERE utente_id = ?').bind(uid)])]);
  return { ok: true };
});

// Organizzazioni
const campiEnte = c => ({
  nome: testo(c.nome, 'nome', { obbligatorio: true }), tipo: scelta(c.tipo, Object.keys(TIPI), 'Tipo di ente'), citta: testo(c.citta, 'città'),
  chiusura: /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(c.chiusura || '12-31') ? c.chiusura || '12-31' : (() => { throw new Errore('Chiusura dell\'esercizio non valida (MM-GG).'); })(),
  runts: c.runts ? 1 : 0, rasd: c.rasd ? 1 : 0, cinque_mille: scelta(c.cinque_mille || 'no', CINQUE_MILLE, '5 per mille'),
});
// L'impronta del calendario non esce: si dice solo se il link esiste.
export const conModuli = o => o && ({ ...o, ics: !!o.ics, moduli: moduli(o), ...profilo(o) });
rotta('GET', '/api/org', 'utente', async ({ db, utente }) => {
  const { results } = utente.ruolo === 'admin'
    ? await db.prepare('SELECT * FROM organizzazioni ORDER BY nome').all()
    : await db.prepare('SELECT o.* FROM organizzazioni o JOIN utenti_org uo ON uo.org_id = o.id WHERE uo.utente_id = ? ORDER BY o.nome').bind(utente.id).all();
  return results.map(conModuli);
});
rotta('POST', '/api/org', 'admin', async ({ db, corpo }) => {
  const e = campiEnte(corpo);
  const base = e.nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'ente';
  let slug = base;
  for (let i = 2; await db.prepare('SELECT 1 FROM organizzazioni WHERE slug = ?').bind(slug).first(); i++) slug = `${base}-${i}`;
  return conModuli(await db.prepare(`INSERT INTO organizzazioni (slug, nome, tipo, citta, chiusura, runts, rasd, cinque_mille) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`)
    .bind(slug, e.nome, e.tipo, e.citta, e.chiusura, e.runts, e.rasd, e.cinque_mille).first());
});
rotta('GET', '/api/org/:slug', 'org', async ({ org }) => conModuli(org));
rotta('PUT', '/api/org/:slug', 'scrive', async ({ db, org, corpo }) => {
  const e = campiEnte(corpo);
  return conModuli(await db.prepare('UPDATE organizzazioni SET nome = ?, tipo = ?, citta = ?, chiusura = ?, runts = ?, rasd = ?, cinque_mille = ? WHERE id = ? RETURNING *')
    .bind(e.nome, e.tipo, e.citta, e.chiusura, e.runts, e.rasd, e.cinque_mille, org.id).first());
});

// Rubrica
export const nomeCompleto = 'trim(p.nome || \' \' || p.cognome)';
export async function elencoPersone(db, orgId, { q, ruolo, personaId } = {}) {
  const { results } = await db.prepare(`SELECT p.*, l.numero AS numero_socio,
      (SELECT json_group_array(json_object('ruolo', ruolo, 'non_occasionale', non_occasionale)) FROM ruoli WHERE persona_id = p.id) AS ruoli,
      (SELECT json_group_object(tipo, dato) FROM consensi WHERE persona_id = p.id) AS consensi
    FROM persone p LEFT JOIN libro_soci l ON l.persona_id = p.id AND l.org_id = p.org_id AND l.recesso IS NULL
    WHERE p.org_id = ?1 AND (?2 IS NULL OR p.id = ?2) AND (?3 IS NULL OR lower(${nomeCompleto} || ' ' || coalesce(p.email, '')) LIKE '%' || lower(?3) || '%')
    ORDER BY p.cognome COLLATE NOCASE, p.nome COLLATE NOCASE`).bind(orgId, personaId ?? null, q || null).all();
  const lista = results.map(p => {
    const r = JSON.parse(p.ruoli);
    return { ...p, extra: JSON.parse(p.extra || '{}'), ruoli: [...(p.numero_socio ? ['socio'] : []), ...r.map(x => x.ruolo)], non_occasionale: !!r.find(x => x.ruolo === 'volontario')?.non_occasionale, consensi: JSON.parse(p.consensi) };
  });
  return ruolo ? lista.filter(p => p.ruoli.includes(ruolo)) : lista;
}
export const DOCUMENTI_IDENTITA = ['carta_identita', 'passaporto', 'patente', 'permesso_soggiorno', 'altro'];
// Proprietà a scelta di una tabella dell'ente, con le opzioni già lette.
export const proprietaDi = async (db, orgId, tabella) => (await db.prepare('SELECT * FROM proprieta WHERE org_id = ? AND tabella = ? ORDER BY ordine, id').bind(orgId, tabella).all())
  .results.map(p => ({ ...p, opzioni: JSON.parse(p.opzioni) }));
const ruoliValidi = async (db, orgId) => [...RUOLI_FISSI, ...(await db.prepare('SELECT chiave FROM ruoli_ente WHERE org_id = ?').bind(orgId).all()).results.map(r => r.chiave)];
const campiPersona = c => ({
  doc_tipo: c.doc_tipo ? scelta(c.doc_tipo, DOCUMENTI_IDENTITA, 'Tipo di documento') : null, doc_numero: testo(c.doc_numero, 'numero del documento', { max: 40 }),
  doc_scadenza: data(c.doc_scadenza, 'scadenza del documento'), tessera_numero: testo(c.tessera_numero, 'numero di tessera', { max: 40 }),
  tessera_emessa: data(c.tessera_emessa, 'emissione della tessera'), tessera_scadenza: data(c.tessera_scadenza, 'scadenza della tessera'),
  nome: testo(c.nome, 'nome', { max: 100 }) || '', cognome: testo(c.cognome, 'cognome', { max: 100 }) || '',
  email: (() => { const e = testo(c.email, 'email')?.toLowerCase() ?? null; if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Errore('Email non valida.'); return e; })(),
  telefono: testo(c.telefono, 'telefono', { max: 40 }), data_nascita: data(c.data_nascita, 'nascita'),
  codice_fiscale: testo(c.codice_fiscale, 'codice fiscale', { max: 16 })?.toUpperCase() || null, indirizzo: testo(c.indirizzo, 'indirizzo'), note: testo(c.note, 'note', { max: 2000 }),
});
function istruzioniRuoli(db, personaId, c, validi) {
  const oggi = oggiRoma(), r = [...new Set(c.ruoli || [])];
  const st = [db.prepare("DELETE FROM ruoli WHERE persona_id = ? AND ruolo != 'socio'").bind(personaId)];
  for (const x of r) if (x !== 'socio') st.push(db.prepare('INSERT INTO ruoli (persona_id, ruolo, dal, non_occasionale) VALUES (?, ?, ?, ?)')
    .bind(personaId, scelta(x, validi, 'Ruolo'), oggi, x === 'volontario' && c.non_occasionale ? 1 : 0));
  for (const [tipo, dato] of Object.entries(c.consensi || {})) st.push(db.prepare(`INSERT INTO consensi (persona_id, tipo, dato, data) VALUES (?1, ?2, ?3, ?4)
    ON CONFLICT (persona_id, tipo) DO UPDATE SET dato = ?3, data = ?4 WHERE dato != ?3`).bind(personaId, scelta(tipo, CONSENSI, 'Consenso'), dato ? 1 : 0, oggi));
  return st;
}
rotta('GET', '/api/org/:slug/persone', 'org', ({ db, org, url }) => elencoPersone(db, org.id, { q: url.searchParams.get('q'), ruolo: url.searchParams.get('ruolo') }));
rotta('POST', '/api/org/:slug/persone', 'scrive', async ({ db, org, corpo }) => {
  const p = campiPersona(corpo);
  if (!p.nome && !p.cognome) throw new Errore('Scrivi almeno il nome o il cognome.');
  p.extra = JSON.stringify(validaValori(await proprietaDi(db, org.id, 'persone'), corpo.extra));
  const validi = await ruoliValidi(db, org.id), k = Object.keys(p);
  const { id: pid } = await db.prepare(`INSERT INTO persone (org_id, ${k.join(', ')}) VALUES (?${', ?'.repeat(k.length)}) RETURNING id`).bind(org.id, ...Object.values(p)).first();
  await db.batch(istruzioniRuoli(db, pid, corpo, validi));
  return (await elencoPersone(db, org.id, { personaId: pid }))[0];
});
rotta('PUT', '/api/org/:slug/persone/:pid', 'scrive', async ({ db, org, corpo, p: { pid } }) => {
  const p = campiPersona(corpo), n = id(pid);
  if (!p.nome && !p.cognome) throw new Errore('Scrivi almeno il nome o il cognome.');
  p.extra = JSON.stringify(validaValori(await proprietaDi(db, org.id, 'persone'), corpo.extra));
  const validi = await ruoliValidi(db, org.id);
  const r = await db.prepare(`UPDATE persone SET ${Object.keys(p).map(c => c + ' = ?').join(', ')}, aggiornata = datetime('now') WHERE id = ? AND org_id = ?`).bind(...Object.values(p), n, org.id).run();
  if (!r.meta.changes) throw new Errore('Persona non trovata.', 404);
  await db.batch(istruzioniRuoli(db, n, corpo, validi));
  return (await elencoPersone(db, org.id, { personaId: n }))[0];
});
// Con la persona se ne vanno anche i suoi documenti (identità, certificati, tessere), nel database e in R2.
rotta('DELETE', '/api/org/:slug/persone/:pid', 'scrive', async ({ env, db, org, p: { pid } }) => {
  const n = id(pid), sport = (await db.prepare('SELECT id FROM sport WHERE persona_id = ? AND org_id = ?').bind(n, org.id).all()).results.map(s => s.id);
  const docs = (await db.prepare(`SELECT id, chiave FROM documenti WHERE org_id = ? AND ((ambito = 'persona' AND rif_id = ?) OR (ambito = 'sport' AND rif_id IN (SELECT value FROM json_each(?))))`).bind(org.id, n, JSON.stringify(sport)).all()).results;
  const r = await db.prepare('DELETE FROM persone WHERE id = ? AND org_id = ?').bind(n, org.id).run();
  if (!r.meta.changes) throw new Errore('Persona non trovata.', 404);
  for (const d of docs) { await db.prepare('DELETE FROM documenti WHERE id = ?').bind(d.id).run(); await env.FILE.delete(d.chiave); }
  return { ok: true };
});
rotta('POST', '/api/org/:slug/persone/importa', 'scrive', async ({ db, org, corpo }) => {
  const { persone, errori } = personeDaCsv(corpo.csv);
  if (corpo.prova) return { persone: persone.length, errori };
  const oggi = oggiRoma();
  for (const p of persone) {
    const { id: pid } = await db.prepare('INSERT INTO persone (org_id, nome, cognome, email, telefono, data_nascita, codice_fiscale, indirizzo) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id')
      .bind(org.id, p.nome, p.cognome, p.email, p.telefono, p.data_nascita, p.codice_fiscale, p.indirizzo).first();
    // "socio" non dà un numero di libro da solo: si ammette dal libro soci, con la data vera.
    if (p.ruolo !== 'socio') await db.prepare('INSERT INTO ruoli (persona_id, ruolo, dal) VALUES (?, ?, ?)').bind(pid, p.ruolo, oggi).run();
  }
  return { importate: persone.length, errori, da_ammettere: persone.filter(p => p.ruolo === 'socio').length };
});

// Libro soci
export const libroDi = async (db, orgId) => (await db.prepare(`SELECT l.*, ${nomeCompleto} AS nome, p.data_nascita, p.indirizzo, p.email, p.tessera_numero, p.tessera_scadenza FROM libro_soci l JOIN persone p ON p.id = l.persona_id
  WHERE l.org_id = ? ORDER BY l.numero`).bind(orgId).all()).results.map(v => ({ ...v, extra: JSON.parse(v.extra || '{}') }));
rotta('GET', '/api/org/:slug/libro', 'org', ({ db, org }) => libroDi(db, org.id));
rotta('POST', '/api/org/:slug/libro', 'scrive', async ({ db, org, corpo }) => {
  const pid = id(corpo.persona_id);
  if (!await db.prepare('SELECT 1 FROM persone WHERE id = ? AND org_id = ?').bind(pid, org.id).first()) throw new Errore('Persona non trovata.', 404);
  const v = ammetti(await libroDi(db, org.id), pid, corpo.data);
  return db.prepare('INSERT INTO libro_soci (org_id, persona_id, numero, ammissione) VALUES (?, ?, ?, ?) RETURNING *').bind(org.id, pid, v.numero, v.ammissione).first();
});
rotta('POST', '/api/org/:slug/libro/:lid/recesso', 'scrive', async ({ db, org, corpo, p: { lid } }) => {
  const voce = await db.prepare('SELECT * FROM libro_soci WHERE id = ? AND org_id = ?').bind(id(lid), org.id).first();
  const v = recedi(voce, corpo.data, testo(corpo.motivo, 'motivo'));
  return db.prepare('UPDATE libro_soci SET recesso = ?, motivo = ? WHERE id = ? RETURNING *').bind(v.recesso, v.motivo, voce.id).first();
});

// Quote
export async function quoteAnno(db, orgId, anno) {
  const imp = await db.prepare('SELECT importo_cent, scadenza FROM quote_anno WHERE org_id = ? AND anno = ?').bind(orgId, anno).first();
  const [libro, { results: pagamenti }] = await Promise.all([libroDi(db, orgId),
    db.prepare(`SELECT g.*, ${nomeCompleto} AS nome FROM pagamenti g JOIN persone p ON p.id = g.persona_id WHERE g.org_id = ? AND g.anno = ? ORDER BY g.ricevuta`).bind(orgId, anno).all()]);
  const stato = statoQuote(libro, pagamenti, anno, imp?.importo_cent);
  const nomi = new Map(libro.map(v => [v.persona_id, v.nome]));
  return { ...stato, scadenza: imp?.scadenza || null, righe: stato.righe.map(r => ({ ...r, nome: nomi.get(r.persona_id) })), pagamenti };
}
const annoValido = a => { const n = Number(a); if (!Number.isInteger(n) || n < 1900 || n > 2200) throw new Errore('Anno non valido.'); return n; };
rotta('GET', '/api/org/:slug/quote', 'org', ({ db, org, url }) => quoteAnno(db, org.id, annoValido(url.searchParams.get('anno') || annoDi(oggiRoma()))));
rotta('PUT', '/api/org/:slug/quote/:anno', 'scrive', async ({ db, org, corpo, p }) => {
  const a = annoValido(p.anno), c = corpo.importo ? centesimi(corpo.importo) : null;
  if (c != null && !(c > 0)) throw new Errore('Importo della quota non valido.');
  await db.prepare('INSERT INTO quote_anno (org_id, anno, importo_cent, scadenza) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (org_id, anno) DO UPDATE SET importo_cent = ?3, scadenza = ?4')
    .bind(org.id, a, c, data(corpo.scadenza, 'termine di pagamento')).run();
  return quoteAnno(db, org.id, a);
});
rotta('POST', '/api/org/:slug/pagamenti', 'scrive', async ({ db, org, corpo }) => {
  const g = { persona_id: id(corpo.persona_id), anno: Number(corpo.anno), importo_cent: centesimi(corpo.importo), data: corpo.data, metodo: corpo.metodo };
  validaPagamento(g);
  if (!await db.prepare('SELECT 1 FROM persone WHERE id = ? AND org_id = ?').bind(g.persona_id, org.id).first()) throw new Errore('Persona non trovata.', 404);
  const { results } = await db.prepare('SELECT anno, ricevuta FROM pagamenti WHERE org_id = ? AND anno = ?').bind(org.id, g.anno).all();
  const pagamento = await db.prepare('INSERT INTO pagamenti (org_id, persona_id, anno, ricevuta, importo_cent, data, metodo) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *')
    .bind(org.id, g.persona_id, g.anno, prossimaRicevuta(results, g.anno), g.importo_cent, g.data, g.metodo).first();
  return { pagamento, avviso: avvisoContanti(profilo(org), g.importo_cent, g.metodo) };
});
rotta('POST', '/api/org/:slug/pagamenti/:gid/annulla', 'scrive', async ({ db, org, p: { gid } }) => {
  const r = await db.prepare('UPDATE pagamenti SET annullata = 1 WHERE id = ? AND org_id = ? AND annullata = 0').bind(id(gid), org.id).run();
  if (!r.meta.changes) throw new Errore('Ricevuta non trovata o già annullata.', 404);
  return { ok: true };
});
rotta('GET', '/api/org/:slug/pagamenti/:gid', 'org', async ({ db, org, p: { gid } }) => {
  const g = await db.prepare(`SELECT g.*, ${nomeCompleto} AS nome, p.codice_fiscale, p.indirizzo FROM pagamenti g JOIN persone p ON p.id = g.persona_id WHERE g.id = ? AND g.org_id = ?`).bind(id(gid), org.id).first();
  if (!g) throw new Errore('Ricevuta non trovata.', 404);
  return { ...g, ente: { nome: org.nome, citta: org.citta } };
});

// Tabelle semplici: cariche, polizze, sport, scadenze a mano. Ognuna con i suoi campi e controlli.
function crud(nome, tabella, campi, { select } = {}) {
  const lista = ({ db, org }) => db.prepare(select || `SELECT * FROM ${tabella} WHERE org_id = ? ORDER BY id`).bind(org.id).all().then(r => r.results);
  const persona = async (db, org, v) => { if ('persona_id' in v && !await db.prepare('SELECT 1 FROM persone WHERE id = ? AND org_id = ?').bind(v.persona_id, org.id).first()) throw new Errore('Persona non trovata.', 404); };
  rotta('GET', `/api/org/:slug/${nome}`, 'org', lista);
  rotta('POST', `/api/org/:slug/${nome}`, 'scrive', async ctx => {
    const v = campi(ctx.corpo); await persona(ctx.db, ctx.org, v);
    const k = Object.keys(v);
    await ctx.db.prepare(`INSERT INTO ${tabella} (org_id, ${k.join(', ')}) VALUES (?${', ?'.repeat(k.length)})`).bind(ctx.org.id, ...Object.values(v)).run();
    return lista(ctx);
  });
  rotta('PUT', `/api/org/:slug/${nome}/:rid`, 'scrive', async ctx => {
    const v = campi(ctx.corpo); await persona(ctx.db, ctx.org, v);
    const r = await ctx.db.prepare(`UPDATE ${tabella} SET ${Object.keys(v).map(c => `${c} = ?`).join(', ')} WHERE id = ? AND org_id = ?`).bind(...Object.values(v), id(ctx.p.rid), ctx.org.id).run();
    if (!r.meta.changes) throw new Errore('Elemento non trovato.', 404);
    return lista(ctx);
  });
  rotta('DELETE', `/api/org/:slug/${nome}/:rid`, 'scrive', async ctx => {
    const r = await ctx.db.prepare(`DELETE FROM ${tabella} WHERE id = ? AND org_id = ?`).bind(id(ctx.p.rid), ctx.org.id).run();
    if (!r.meta.changes) throw new Errore('Elemento non trovato.', 404);
    return lista(ctx);
  });
}
crud('cariche', 'cariche', c => {
  const v = { persona_id: id(c.persona_id), organo: scelta(c.organo, ORGANI, 'Organo'), carica: testo(c.carica, 'carica', { obbligatorio: true }), dal: data(c.dal, 'inizio', true), al: data(c.al, 'fine') };
  if (v.al && v.al < v.dal) throw new Errore("La fine della carica non può essere prima dell'inizio.");
  return v;
}, { select: `SELECT k.*, ${nomeCompleto} AS nome FROM cariche k JOIN persone p ON p.id = k.persona_id WHERE k.org_id = ? ORDER BY k.al IS NOT NULL, k.organo, k.dal` });
crud('polizze', 'polizze', c => ({ compagnia: testo(c.compagnia, 'compagnia', { obbligatorio: true }), scadenza: data(c.scadenza, 'scadenza'), note: testo(c.note, 'note', { max: 1000 }) }));
crud('sport', 'sport', c => {
  const tipo = scelta(c.tipo, ['tessera', 'certificato'], 'Tipo'), categoria = tipo === 'certificato' ? scelta(c.categoria || 'non_agonistico', Object.keys(CERTIFICATI), 'Tipo di certificato') : null;
  return { persona_id: id(c.persona_id), tipo, categoria, ente: testo(c.ente, 'federazione o ente'), numero: testo(c.numero, 'numero', { max: 40 }),
    agonistico: ['agonistico', 'agonistico_disabili'].includes(categoria) ? 1 : 0, scadenza: data(c.scadenza, 'scadenza') };
},
{ select: `SELECT s.*, ${nomeCompleto} AS nome FROM sport s JOIN persone p ON p.id = s.persona_id WHERE s.org_id = ? ORDER BY s.scadenza IS NULL, s.scadenza` });
crud('strutture', 'strutture', c => {
  const v = { nome: testo(c.nome, 'nome della struttura', { obbligatorio: true, max: 120 }), tipo: scelta(c.tipo, Object.keys(STRUTTURE), 'Tipo di accordo'),
    controparte: testo(c.controparte, 'chi dà la struttura', { max: 120 }), indirizzo: testo(c.indirizzo, 'indirizzo', { max: 200 }),
    inizio: data(c.inizio, 'inizio'), scadenza: data(c.scadenza, 'scadenza'), preavviso_giorni: c.preavviso_giorni === '' || c.preavviso_giorni == null ? null : Number(c.preavviso_giorni),
    importo_cent: c.importo === '' || c.importo == null ? null : centesimi(c.importo), periodo: c.periodo ? scelta(c.periodo, Object.keys(PERIODI), 'Periodo') : null, note: testo(c.note, 'note', { max: 2000 }) };
  if (v.preavviso_giorni != null && !(Number.isInteger(v.preavviso_giorni) && v.preavviso_giorni >= 0 && v.preavviso_giorni <= 730)) throw new Errore('Il preavviso va in giorni, da 0 a 730.');
  if (Number.isNaN(v.importo_cent) || v.importo_cent < 0) throw new Errore('Importo non valido.');
  if (v.inizio && v.scadenza && v.scadenza < v.inizio) throw new Errore("La scadenza non può essere prima dell'inizio.");
  return v;
}, { select: 'SELECT * FROM strutture WHERE org_id = ? ORDER BY scadenza IS NULL, scadenza, nome' });
crud('altre', 'scadenze_altre', c => ({ data: data(c.data, 'scadenza', true), cosa: testo(c.cosa, 'cosa', { obbligatorio: true }) }));

// Verbali: numero progressivo per organo; approvato = bloccato (anche nel database, con un trigger).
const campiVerbale = c => ({ organo: scelta(c.organo, ORGANI, 'Organo'), data: data(c.data, 'riunione', true), titolo: testo(c.titolo, 'titolo', { obbligatorio: true }),
  testo: testo(c.testo, 'testo', { max: 100000 }) || '', modifica_statuto: c.modifica_statuto ? 1 : 0 });
rotta('GET', '/api/org/:slug/verbali', 'org', async ({ db, org }) =>
  (await db.prepare('SELECT id, organo, numero, data, titolo, modifica_statuto, stato, approvato FROM verbali WHERE org_id = ? ORDER BY data DESC, numero DESC').bind(org.id).all()).results);
rotta('GET', '/api/org/:slug/verbali/:vid', 'org', async ({ db, org, p: { vid } }) => {
  const v = await db.prepare('SELECT * FROM verbali WHERE id = ? AND org_id = ?').bind(id(vid), org.id).first();
  if (!v) throw new Errore('Verbale non trovato.', 404);
  return { ...v, ente: { nome: org.nome, citta: org.citta } };
});
rotta('POST', '/api/org/:slug/verbali', 'scrive', async ({ db, org, corpo }) => {
  const v = campiVerbale(corpo);
  return db.prepare(`INSERT INTO verbali (org_id, organo, numero, data, titolo, testo, modifica_statuto)
    VALUES (?1, ?2, (SELECT coalesce(max(numero), 0) + 1 FROM verbali WHERE org_id = ?1 AND organo = ?2), ?3, ?4, ?5, ?6) RETURNING *`)
    .bind(org.id, v.organo, v.data, v.titolo, v.testo, v.modifica_statuto).first();
});
rotta('PUT', '/api/org/:slug/verbali/:vid', 'scrive', async ({ db, org, corpo, p: { vid } }) => {
  const v = campiVerbale(corpo);
  const r = await db.prepare('UPDATE verbali SET data = ?, titolo = ?, testo = ?, modifica_statuto = ? WHERE id = ? AND org_id = ? RETURNING *')
    .bind(v.data, v.titolo, v.testo, v.modifica_statuto, id(vid), org.id).first();
  if (!r) throw new Errore('Verbale non trovato.', 404);
  return r;
});
rotta('POST', '/api/org/:slug/verbali/:vid/approva', 'scrive', async ({ db, org, p: { vid } }) => {
  const r = await db.prepare("UPDATE verbali SET stato = 'approvato', approvato = datetime('now') WHERE id = ? AND org_id = ? RETURNING *").bind(id(vid), org.id).first();
  if (!r) throw new Errore('Verbale non trovato.', 404);
  return r;
});
rotta('DELETE', '/api/org/:slug/verbali/:vid', 'scrive', async ({ db, org, p: { vid } }) => {
  await db.prepare('DELETE FROM verbali WHERE id = ? AND org_id = ?').bind(id(vid), org.id).run();
  return { ok: true };
});

// Scadenze: calcolate dalle regole di logica/scadenze.js sui dati dell'ente.
export async function scadenzeDi(db, org) {
  const oggi = oggiRoma(), q = (s, ...b) => db.prepare(s).bind(org.id, ...b).all().then(r => r.results);
  const [cariche, verbali, sport, polizze, altre, fatte, [{ n }], quote, persone, strutture] = await Promise.all([
    q(`SELECT k.*, ${nomeCompleto} AS nome FROM cariche k JOIN persone p ON p.id = k.persona_id WHERE k.org_id = ?`),
    q('SELECT id, numero, data, modifica_statuto, stato FROM verbali WHERE org_id = ?'),
    q(`SELECT s.*, ${nomeCompleto} AS nome, p.email, p.telefono FROM sport s JOIN persone p ON p.id = s.persona_id WHERE s.org_id = ?`),
    q('SELECT * FROM polizze WHERE org_id = ?'), q('SELECT * FROM scadenze_altre WHERE org_id = ?'), q('SELECT chiave FROM scadenze_fatte WHERE org_id = ?'),
    q("SELECT count(*) AS n FROM ruoli r JOIN persone p ON p.id = r.persona_id WHERE p.org_id = ? AND r.ruolo = 'volontario' AND r.non_occasionale = 1"),
    quoteAnno(db, org.id, annoDi(oggi)),
    q(`SELECT p.id, ${nomeCompleto} AS nome, p.email, p.telefono, p.tessera_scadenza, p.doc_scadenza FROM persone p WHERE p.org_id = ? AND (p.tessera_scadenza IS NOT NULL OR p.doc_scadenza IS NOT NULL)`),
    q('SELECT id, nome, controparte, scadenza, preavviso_giorni FROM strutture WHERE org_id = ?')]);
  return calcolaScadenze({ ente: org, cariche, verbali, sport, polizze, altre, volontari_non_occasionali: n, quote, persone, strutture }, new Set(fatte.map(f => f.chiave)), oggi);
}
rotta('GET', '/api/org/:slug/scadenze', 'org', ({ db, org }) => scadenzeDi(db, org));

// Calendario .ics: un link segreto per ente, da aggiungere a Google Calendar, Outlook o al telefono. Rifarlo spegne il vecchio.
rotta('POST', '/api/org/:slug/calendario', 'admin', async ({ db, org, url }) => {
  const t = auth.token();
  await db.prepare('UPDATE organizzazioni SET ics = ? WHERE id = ?').bind(await auth.sha(t), org.id).run();
  return { link: `${url.origin}/api/calendario/${t}.ics` };
});
rotta('GET', '/api/calendario/:file', 'pubblico', async ({ db, p }) => {
  const t = p.file.replace(/\.ics$/, ''), o = /^[\w-]{20,}$/.test(t) && await db.prepare('SELECT * FROM organizzazioni WHERE ics = ?').bind(await auth.sha(t)).first();
  if (!o) throw new Errore('Calendario non trovato.', 404);
  return new Response(calendarioIcs(o.nome, await scadenzeDi(db, o)), { headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'no-store' } });
});
rotta('DELETE', '/api/org/:slug/calendario', 'admin', async ({ db, org }) => { await db.prepare('UPDATE organizzazioni SET ics = NULL WHERE id = ?').bind(org.id).run(); return { ok: true }; });
rotta('POST', '/api/org/:slug/scadenze/fatta', 'scrive', async ({ db, org, corpo }) => {
  await db.prepare('INSERT OR IGNORE INTO scadenze_fatte (org_id, chiave) VALUES (?, ?)').bind(org.id, testo(corpo.chiave, 'chiave', { obbligatorio: true })).run();
  return { ok: true };
});

// Chiavi per le altre app Jazz: si mostrano una volta sola, si salva l'impronta.
// Ogni chiave vale solo per ciò che si sceglie: rubrica (JazzSocial), memoria (domande ai documenti), posta (Inbox unica: legge, risponde, aggiunge messaggi).
export const AMBITI_CHIAVE = ['rubrica', 'memoria', 'posta'];
rotta('GET', '/api/org/:slug/chiavi', 'admin', async ({ db, org }) => (await db.prepare('SELECT id, nome, ambiti, creata, ultimo_uso FROM chiavi_app WHERE org_id = ? ORDER BY id').bind(org.id).all()).results.map(k => ({ ...k, ambiti: JSON.parse(k.ambiti) })));
rotta('POST', '/api/org/:slug/chiavi', 'admin', async ({ db, org, corpo }) => {
  const t = 'jazz_' + auth.token(), ambiti = [...new Set(Array.isArray(corpo.ambiti) ? corpo.ambiti : ['rubrica'])].map(a => scelta(a, AMBITI_CHIAVE, 'Uso della chiave'));
  if (!ambiti.length) throw new Errore('Scegli a cosa serve la chiave.');
  await db.prepare('INSERT INTO chiavi_app (org_id, nome, hash, ambiti) VALUES (?, ?, ?, ?)').bind(org.id, testo(corpo.nome, 'nome', { obbligatorio: true }), await auth.sha(t), JSON.stringify(ambiti)).run();
  return { chiave: t };
});
rotta('DELETE', '/api/org/:slug/chiavi/:kid', 'admin', async ({ db, org, p: { kid } }) => {
  await db.prepare('DELETE FROM chiavi_app WHERE id = ? AND org_id = ?').bind(id(kid), org.id).run();
  return { ok: true };
});

// API della rubrica comune per le altre app Jazz: sola lettura, solo i dati che servono (niente codice fiscale, nascita, indirizzo).
rotta('GET', '/api/v1/rubrica', 'app', async ({ db, org, url }) => {
  const ruolo = url.searchParams.get('ruolo'), consenso = url.searchParams.get('consenso');
  if (ruolo && !RUOLI.includes(ruolo)) throw new Errore('Ruolo non valido.');
  if (consenso && !CONSENSI.includes(consenso)) throw new Errore('Consenso non valido.');
  const persone = (await elencoPersone(db, org.id, { ruolo })).filter(p => !consenso || p.consensi[consenso] === 1)
    .map(p => ({ id: p.id, nome: p.nome, cognome: p.cognome, email: p.email, telefono: p.telefono, ruoli: p.ruoli,
      consensi: Object.fromEntries(CONSENSI.map(c => [c, p.consensi[c] === 1])), aggiornata: p.aggiornata }));
  return { versione: VERSIONE_RUBRICA, ente: { slug: org.slug, nome: org.nome, tipo: org.tipo }, persone };
}, { ambito: 'rubrica' });

// Proprietà a scelta (come Notion) di rubrica e libro soci.
const tabella = v => scelta(v, ['persone', 'libro'], 'Tabella');
rotta('GET', '/api/org/:slug/proprieta/:tab', 'org', ({ db, org, p }) => proprietaDi(db, org.id, tabella(p.tab)));
rotta('POST', '/api/org/:slug/proprieta/:tab', 'scrive', async ({ db, org, p, corpo }) => {
  const v = validaProprieta(corpo), t = tabella(p.tab);
  await db.prepare('INSERT INTO proprieta (org_id, tabella, nome, tipo, opzioni, ordine) VALUES (?1, ?2, ?3, ?4, ?5, (SELECT coalesce(max(ordine), 0) + 1 FROM proprieta WHERE org_id = ?1 AND tabella = ?2))')
    .bind(org.id, t, v.nome, v.tipo, JSON.stringify(v.opzioni)).run();
  return proprietaDi(db, org.id, t);
});
rotta('PUT', '/api/org/:slug/proprieta/:tab/:prid', 'scrive', async ({ db, org, p, corpo }) => {
  const v = validaProprieta(corpo), t = tabella(p.tab);
  const r = await db.prepare('UPDATE proprieta SET nome = ?, tipo = ?, opzioni = ?, ordine = coalesce(?, ordine) WHERE id = ? AND org_id = ? AND tabella = ?')
    .bind(v.nome, v.tipo, JSON.stringify(v.opzioni), Number.isInteger(corpo.ordine) ? corpo.ordine : null, id(p.prid), org.id, t).run();
  if (!r.meta.changes) throw new Errore('Proprietà non trovata.', 404);
  return proprietaDi(db, org.id, t);
});
rotta('DELETE', '/api/org/:slug/proprieta/:tab/:prid', 'scrive', async ({ db, org, p }) => {
  await db.prepare('DELETE FROM proprieta WHERE id = ? AND org_id = ? AND tabella = ?').bind(id(p.prid), org.id, tabella(p.tab)).run();
  return proprietaDi(db, org.id, p.tab);
});

// Ruoli personalizzati dell'ente.
const ruoliEnte = async (db, orgId) => (await db.prepare('SELECT chiave, nome, colore FROM ruoli_ente WHERE org_id = ? ORDER BY nome').bind(orgId).all()).results;
rotta('GET', '/api/org/:slug/ruoli', 'org', ({ db, org }) => ruoliEnte(db, org.id));
rotta('POST', '/api/org/:slug/ruoli', 'scrive', async ({ db, org, corpo }) => {
  const nome = testo(corpo.nome, 'nome del ruolo', { obbligatorio: true, max: 40 }), chiave = chiaveRuolo(nome);
  if (!chiave || [...RUOLI_FISSI, 'socio'].includes(chiave)) throw new Errore('Questo ruolo esiste già.');
  await db.prepare('INSERT INTO ruoli_ente (org_id, chiave, nome, colore) VALUES (?, ?, ?, ?)').bind(org.id, chiave, nome, COLORI.includes(corpo.colore) ? corpo.colore : 'grigio').run();
  return ruoliEnte(db, org.id);
});
rotta('PUT', '/api/org/:slug/ruoli/:chiave', 'scrive', async ({ db, org, p, corpo }) => {
  await db.prepare('UPDATE ruoli_ente SET nome = ?, colore = ? WHERE org_id = ? AND chiave = ?')
    .bind(testo(corpo.nome, 'nome del ruolo', { obbligatorio: true, max: 40 }), COLORI.includes(corpo.colore) ? corpo.colore : 'grigio', org.id, p.chiave).run();
  return ruoliEnte(db, org.id);
});
rotta('DELETE', '/api/org/:slug/ruoli/:chiave', 'scrive', async ({ db, org, p }) => {
  await db.batch([db.prepare('DELETE FROM ruoli WHERE ruolo = ? AND persona_id IN (SELECT id FROM persone WHERE org_id = ?)').bind(p.chiave, org.id),
    db.prepare('DELETE FROM ruoli_ente WHERE org_id = ? AND chiave = ?').bind(org.id, p.chiave)]);
  return ruoliEnte(db, org.id);
});

// Proprietà a scelta di una voce del libro soci.
rotta('PUT', '/api/org/:slug/libro/:lid/extra', 'scrive', async ({ db, org, p, corpo }) => {
  const extra = validaValori(await proprietaDi(db, org.id, 'libro'), corpo.extra);
  const r = await db.prepare('UPDATE libro_soci SET extra = ? WHERE id = ? AND org_id = ?').bind(JSON.stringify(extra), id(p.lid), org.id).run();
  if (!r.meta.changes) throw new Errore('Voce non trovata.', 404);
  return { ok: true };
});
