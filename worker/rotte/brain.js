// Brain dell'ente: domande ai documenti caricati (e alle app Jazz collegate), PIF facoltativo come in JazzGrant.
// Le app collegate si parlano con GET /api/v1/brain/cerca?q=..., chiave dell'app nell'header Authorization.
import { Errore, testo, scelta, rotta } from '../http.js';
import { cifra, decifra } from '../segreti.js';
import { migliori, pezzi } from '../../logica/brain.js';
import { SEZIONI, MANCA, sezioniFisse, sezioniDaAi, validaOid, validaPic } from '../../logica/pif.js';
import { chiediAi, salvaMessaggio } from './connettori.js';

const opzioni = org => JSON.parse(org.opzioni || '{}');
const contesto = (orgId, cid) => `org:${orgId}:collegamento:${cid}`;
// shortcut: carica in memoria tutti i testi dell'ente; oltre qualche centinaio di documenti serve un indice (FTS5 o Vectorize).
// Questi documenti non vanno mai all'AI né alle altre app.
const PRIVATI = ['persona', 'pagamento', 'sport', 'posta', 'carica'];
// I primi 200.000 caratteri di ogni documento: centinaia di documenti grandi stanno comunque nella memoria del Worker.
const testiDi = async (db, orgId) => (await db.prepare("SELECT id, nome, ambito, substr(testo, 1, 200000) AS testo FROM documenti WHERE org_id = ? AND length(coalesce(testo, '')) > 20 AND ambito NOT IN (SELECT value FROM json_each(?)) ORDER BY creato DESC LIMIT 400").bind(orgId, JSON.stringify(PRIVATI)).all()).results;

// Chiamata a un'app collegata, con la sua chiave. 5 secondi al massimo.
export async function chiamaApp(env, orgId, c, percorso, dati) {
  const k = await decifra(env, c.chiave, contesto(orgId, c.id));
  return fetch(c.url + percorso, { method: dati ? 'POST' : 'GET', redirect: 'manual', signal: AbortSignal.timeout(5000),
    headers: { authorization: `Bearer ${k.chiave}`, ...(dati && { 'content-type': 'application/json' }) }, ...(dati && { body: JSON.stringify(dati) }) });
}
const quando = d => { const t = Date.parse(d); return Number.isNaN(t) ? null : new Date(t).toISOString().replace('T', ' ').slice(0, 19); };

// Posta delle app collegate nell'inbox unica (protocollo in PROTOCOLLO-POSTA.md). Torna quanti messaggi nuovi.
export async function sincronizzaApp(env, db, org) {
  const { results } = await db.prepare('SELECT * FROM collegamenti WHERE org_id = ?').bind(org.id).all();
  let nuovi = 0;
  for (const c of results) {
    let stato = 'ok', fino = c.posta_dal;
    try {
      const r = await chiamaApp(env, org.id, c, '/api/v1/posta' + (c.posta_dal ? '?dopo=' + encodeURIComponent(c.posta_dal) : ''));
      if (r.status === 404) stato = 'senza posta';
      else if (!r.ok) stato = `errore ${r.status}`;
      else for (const m of ((await r.json()).messaggi || []).slice(0, 100)) {
        const data = quando(m.data), da = m.da ? String(m.da).slice(0, 200) : null;
        if (!m.id || !data) continue;
        const id = await salvaMessaggio(db, org.id, { canale: 'app', conto: c.nome, filo: `app:${c.id}:${String(m.filo || m.id).slice(0, 100)}`, esterno_id: `${c.id}:${String(m.id).slice(0, 100)}`,
          da, da_nome: m.da_nome ? String(m.da_nome).slice(0, 200) : c.nome, email: da?.includes('@') ? da : null, oggetto: m.oggetto ? String(m.oggetto).slice(0, 300) : null,
          testo: String(m.testo || '').slice(0, 50_000), data });
        if (id) nuovi++;
        if (!fino || data > fino) fino = data;
      }
    } catch (e) { stato = e.name === 'TimeoutError' ? 'non risponde' : 'non raggiungibile'; }
    await db.prepare('UPDATE collegamenti SET posta_dal = ?, posta_stato = ? WHERE id = ?').bind(fino, stato, c.id).run();
  }
  return nuovi;
}

// I pezzi delle app collegate: ognuna ha 5 secondi, chi non risponde viene saltato.
async function daCollegate(env, db, org, q) {
  const { results } = await db.prepare('SELECT id, nome, url, chiave FROM collegamenti WHERE org_id = ?').bind(org.id).all();
  const r = await Promise.all(results.map(async c => {
    try {
      const res = await chiamaApp(env, org.id, c, `/api/v1/brain/cerca?q=${encodeURIComponent(q)}`);
      if (!res.ok) return [];
      const j = await res.json();
      return (j.pezzi || []).slice(0, 5).map(p => ({ app: c.nome, nome: String(p.nome || '').slice(0, 200), testo: String(p.testo || '').slice(0, 1500) }));
    } catch { return []; }
  }));
  return r.flat();
}

rotta('POST', '/api/org/:slug/brain/chiedi', 'org', async ({ env, db, org, corpo }) => {
  const domanda = testo(corpo.domanda, 'domanda', { obbligatorio: true, max: 1000 });
  const fonti = [...migliori(await testiDi(db, org.id), domanda, 8).map(p => ({ id: p.id, nome: p.nome, ambito: p.ambito, testo: p.testo })), ...await daCollegate(env, db, org, domanda)];
  if (!fonti.length) return { risposta: null, fonti: [], nota: 'Nessun documento parla di questo. Carica statuto, verbali o regolamenti con il loro testo.' };
  const elenco = fonti.map((f, i) => `[${i + 1}] ${f.nome}${f.app ? ` (da ${f.app})` : ''}\n${f.testo}`).join('\n\n');
  const { testo: risposta, modello } = await chiediAi(env, db, org, {
    sistema: `Sei l'assistente dell'associazione "${org.nome}". Rispondi in italiano semplice, frasi brevi, usando SOLO le fonti numerate. Cita le fonti con [n]. Se le fonti non bastano dillo chiaramente, non inventare.`,
    testo: `Fonti:\n\n${elenco}\n\nDomanda: ${domanda}` });
  return { risposta, modello, fonti: fonti.map((f, i) => ({ n: i + 1, id: f.id || null, nome: f.nome, app: f.app || null, ambito: f.ambito || null, estratto: f.testo.slice(0, 300) })) };
});

// Quello che le altre app Jazz leggono: solo i pezzi migliori, mai i documenti delle persone, dei pagamenti, delle cariche e della posta.
rotta('GET', '/api/v1/brain/cerca', 'app', async ({ db, org, url }) => {
  const q = testo(url.searchParams.get('q'), 'q', { obbligatorio: true, max: 1000 });
  const docs = await testiDi(db, org.id);
  return { ente: org.nome, pezzi: migliori(docs, q, 5).map(p => ({ nome: p.nome, testo: p.testo })) };
}, { ambito: 'memoria' });

// Collegamenti ad altre app Jazz: la chiave si salva cifrata e non torna mai indietro.
const urlValido = u => { let x; try { x = new URL(u); } catch { throw new Errore('Indirizzo non valido.'); }
  if (x.protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(x.hostname)) throw new Errore("Serve un indirizzo https.");
  return x.origin; };
rotta('GET', '/api/org/:slug/collegamenti', 'org', async ({ db, org }) =>
  (await db.prepare('SELECT id, nome, url, creato, posta_dal, posta_stato FROM collegamenti WHERE org_id = ? ORDER BY nome').bind(org.id).all()).results);
rotta('POST', '/api/org/:slug/collegamenti', 'admin', async ({ env, db, org, corpo }) => {
  const nome = testo(corpo.nome, 'nome', { obbligatorio: true, max: 60 }), url = urlValido(String(corpo.url || '').trim());
  const chiave = testo(corpo.chiave, 'chiave', { obbligatorio: true, max: 300 });
  const r = await db.prepare("INSERT INTO collegamenti (org_id, nome, url, chiave) VALUES (?, ?, ?, '') RETURNING id").bind(org.id, nome, url).first();
  await db.prepare('UPDATE collegamenti SET chiave = ? WHERE id = ?').bind(await cifra(env, { chiave }, contesto(org.id, r.id)), r.id).run();
  return { id: r.id };
});
rotta('DELETE', '/api/org/:slug/collegamenti/:cid', 'admin', async ({ db, org, p }) => {
  await db.prepare('DELETE FROM collegamenti WHERE id = ? AND org_id = ?').bind(Number(p.cid), org.id).run();
  return { ok: true };
});

// PIF: facoltativo, per chi partecipa a progetti europei.
async function pifDi(db, org, lingua) {
  const o = opzioni(org).pif || {};
  const salvate = Object.fromEntries((await db.prepare('SELECT chiave, testo, stato, modificato FROM pif_sezioni WHERE org_id = ? AND lingua = ?').bind(org.id, lingua).all()).results.map(r => [r.chiave, r]));
  const fisse = sezioniFisse(org, o, lingua);
  return { attivo: !!o.attivo, lingua, dati: { indirizzo: o.indirizzo || '', sito: o.sito || '', oid: o.oid || '', pic: o.pic || '' },
    sezioni: SEZIONI.map(s => ({ chiave: s.chiave, titolo: lingua === 'it' ? s.it : s.en, guida: s.guida, ai: !!s.ai, testo: salvate[s.chiave]?.testo ?? fisse[s.chiave] ?? '', stato: salvate[s.chiave]?.stato || 'bozza', modificato: salvate[s.chiave]?.modificato || null })) };
}
const lingua = url => scelta(url.searchParams.get('lingua') || 'en', ['it', 'en'], 'Lingua');
rotta('GET', '/api/org/:slug/pif', 'org', async ({ db, org, url }) => pifDi(db, org, lingua(url)));
rotta('PUT', '/api/org/:slug/pif', 'admin', async ({ db, org, corpo }) => {
  const d = { attivo: !!corpo.attivo, indirizzo: testo(corpo.indirizzo, 'indirizzo', { max: 300 }) || '', sito: testo(corpo.sito, 'sito', { max: 200 }) || '',
    oid: (testo(corpo.oid, 'OID', { max: 9 }) || '').toUpperCase(), pic: testo(corpo.pic, 'PIC', { max: 9 }) || '' };
  if (!validaOid(d.oid)) throw new Errore("L'OID è una E seguita da 8 cifre.");
  if (!validaPic(d.pic)) throw new Errore('Il PIC è fatto di 9 cifre.');
  await db.prepare('UPDATE organizzazioni SET opzioni = ? WHERE id = ?').bind(JSON.stringify({ ...opzioni(org), pif: d }), org.id).run();
  return { ok: true };
});
rotta('PUT', '/api/org/:slug/pif/:chiave', 'scrive', async ({ db, org, p, url, corpo }) => {
  scelta(p.chiave, SEZIONI.map(s => s.chiave), 'Sezione');
  const t = testo(corpo.testo, 'testo', { max: 10_000 }) || '', stato = scelta(corpo.stato || 'bozza', ['bozza', 'rivista'], 'Stato'), l = lingua(url);
  await db.prepare(`INSERT INTO pif_sezioni (org_id, lingua, chiave, testo, stato) VALUES (?1, ?2, ?3, ?4, ?5)
    ON CONFLICT (org_id, lingua, chiave) DO UPDATE SET testo = ?4, stato = ?5, modificato = datetime('now')`).bind(org.id, l, p.chiave, t, stato).run();
  return pifDi(db, org, l);
});
// Bozza AI: riscrive solo le sezioni non ancora "rivista", con le fonti dal brain dell'ente.
rotta('POST', '/api/org/:slug/pif/bozza', 'scrive', async ({ env, db, org, url }) => {
  const l = lingua(url), attuale = await pifDi(db, org, l);
  const da = attuale.sezioni.filter(s => s.ai && s.stato !== 'rivista');
  if (!da.length) return attuale;
  const docs = await testiDi(db, org.id);
  const visti = new Map();
  for (const s of SEZIONI.filter(x => x.ai)) for (const p of migliori(docs, `${s.it} ${s.ai}`, 4)) visti.set(`${p.id}:${p.pezzo}`, p);
  // le istruzioni sono in inglese, i documenti spesso in italiano: se le parole non bastano, l'inizio dei documenti più recenti
  for (const d of docs) { if (visti.size >= 8) break; const p = pezzi(d.testo)[0]; if (p) visti.set(`${d.id}:0`, { ...d, testo: p }); }
  const fonti = [...visti.values()].slice(0, 20);
  if (!fonti.length) throw new Errore("Per la bozza servono documenti con testo: statuto, relazioni, verbali.");
  const { testo: r } = await chiediAi(env, db, org, {
    sistema: `You fill a Partner Information Form for the organisation "${org.nome}" (${org.citta || 'Italy'}). Write in ${l === 'it' ? 'Italian' : 'English'}, plain and factual, only from the sources. Never write names of people. When a source does not say it, write ${MANCA}. Answer with JSON only: an object with these keys: ${da.map(s => s.chiave).join(', ')}.`,
    testo: `Sections:\n${SEZIONI.filter(s => da.some(d => d.chiave === s.chiave)).map(s => `- ${s.chiave}: ${s.ai}`).join('\n')}\n\nSources:\n\n${fonti.map(f => `--- ${f.nome} ---\n${f.testo}`).join('\n\n')}` });
  let j; try { j = JSON.parse(r.replace(/^```(json)?|```$/gm, '').trim()); } catch { throw new Errore("L'AI non ha risposto in modo leggibile. Riprova."); }
  const nuove = sezioniDaAi(j);
  for (const s of da) await db.prepare(`INSERT INTO pif_sezioni (org_id, lingua, chiave, testo, stato) VALUES (?1, ?2, ?3, ?4, 'bozza')
    ON CONFLICT (org_id, lingua, chiave) DO UPDATE SET testo = ?4, modificato = datetime('now')`).bind(org.id, l, s.chiave, nuove[s.chiave]).run();
  return pifDi(db, org, l);
});
