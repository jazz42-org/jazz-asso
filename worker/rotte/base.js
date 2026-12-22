// Preferenze dell'utente (tema, ente predefinito) e Cerca ovunque, in tutti gli enti che l'utente può vedere.
import { Errore, rotta } from '../http.js';
import { nomeCompleto } from './asso.js';

rotta('GET', '/api/io/preferenze', 'utente', async ({ db, utente }) =>
  JSON.parse((await db.prepare('SELECT dati FROM preferenze WHERE utente_id = ?').bind(utente.id).first())?.dati || '{}'));
rotta('PUT', '/api/io/preferenze', 'utente', async ({ db, utente, corpo }) => {
  const vecchie = JSON.parse((await db.prepare('SELECT dati FROM preferenze WHERE utente_id = ?').bind(utente.id).first())?.dati || '{}');
  const nuove = { ...vecchie };
  if ('tema' in corpo) { if (!['chiaro', 'scuro', 'sistema'].includes(corpo.tema)) throw new Errore('Tema non valido.'); nuove.tema = corpo.tema; }
  if ('ente' in corpo) nuove.ente = String(corpo.ente || '').slice(0, 60);
  await db.prepare('INSERT INTO preferenze (utente_id, dati) VALUES (?1, ?2) ON CONFLICT (utente_id) DO UPDATE SET dati = ?2').bind(utente.id, JSON.stringify(nuove)).run();
  return nuove;
});

// Ogni modulo può aggiungere il suo pezzo di ricerca: (db, orgIds, parole) => [{ gruppo, nome, sotto, a, ente }]
const cercatori = [];
export const aggiungiCerca = f => cercatori.push(f);
// "%parola%" per ogni parola, tutte presenti nel campo indicato.
export const condizione = (campo, parole, da = 1) => parole.map((_, i) => `lower(${campo}) LIKE ?${da + i}`).join(' AND ');
export const modelli = parole => parole.map(w => `%${w.toLowerCase()}%`);

async function cerca(db, orgIds, parole, sql, mappa) {
  const segnaposti = orgIds.map((_, i) => `?${parole.length + 1 + i}`).join(',');
  const { results } = await db.prepare(sql(segnaposti)).bind(...modelli(parole), ...orgIds).all();
  return results.map(mappa);
}
aggiungiCerca((db, orgIds, parole) => cerca(db, orgIds, parole,
  s => `SELECT p.id, ${nomeCompleto} AS nome, p.email, o.slug, o.nome AS ente FROM persone p JOIN organizzazioni o ON o.id = p.org_id
    WHERE ${condizione(`${nomeCompleto} || ' ' || coalesce(p.email, '') || ' ' || coalesce(p.telefono, '') || ' ' || coalesce(p.note, '') || ' ' || coalesce(p.extra, '')`, parole)} AND p.org_id IN (${s}) LIMIT 5`,
  r => ({ gruppo: 'Persone', nome: r.nome, sotto: [r.email, r.ente].filter(Boolean).join(', '), a: `/rubrica?persona=${r.id}`, ente: r.slug })));
aggiungiCerca((db, orgIds, parole) => cerca(db, orgIds, parole,
  s => `SELECT v.id, v.numero, v.titolo, v.data, o.slug, o.nome AS ente FROM verbali v JOIN organizzazioni o ON o.id = v.org_id
    WHERE ${condizione("v.titolo || ' ' || v.testo", parole)} AND v.org_id IN (${s}) ORDER BY v.data DESC LIMIT 5`,
  r => ({ gruppo: 'Verbali', nome: `n. ${r.numero}, ${r.titolo}`, sotto: `${r.data}, ${r.ente}`, a: `/organi?verbale=${r.id}`, ente: r.slug })));
aggiungiCerca((db, orgIds, parole) => cerca(db, orgIds, parole,
  s => `SELECT d.id, d.nome, d.ambito, o.slug, o.nome AS ente FROM documenti d JOIN organizzazioni o ON o.id = d.org_id
    WHERE ${condizione("d.nome || ' ' || coalesce(d.testo, '')", parole)} AND d.org_id IN (${s}) ORDER BY d.creato DESC LIMIT 5`,
  r => ({ gruppo: 'Documenti', nome: r.nome, sotto: r.ente, a: `/documento/${r.id}`, ente: r.slug })));
aggiungiCerca((db, orgIds, parole) => cerca(db, orgIds, parole,
  s => `SELECT k.id, ${nomeCompleto} AS nome, k.carica, o.slug, o.nome AS ente FROM cariche k JOIN persone p ON p.id = k.persona_id JOIN organizzazioni o ON o.id = k.org_id
    WHERE ${condizione(`${nomeCompleto} || ' ' || k.carica`, parole)} AND k.org_id IN (${s}) LIMIT 5`,
  r => ({ gruppo: 'Cariche', nome: `${r.carica}: ${r.nome}`, sotto: r.ente, a: '/organi', ente: r.slug })));
aggiungiCerca((db, orgIds, parole) => cerca(db, orgIds, parole,
  s => `SELECT a.id, a.cosa, a.data, o.slug, o.nome AS ente FROM scadenze_altre a JOIN organizzazioni o ON o.id = a.org_id
    WHERE ${condizione('a.cosa', parole)} AND a.org_id IN (${s}) ORDER BY a.data LIMIT 5`,
  r => ({ gruppo: 'Scadenze', nome: r.cosa, sotto: `${r.data}, ${r.ente}`, a: '/scadenze', ente: r.slug })));

rotta('GET', '/api/cerca', 'utente', async ({ db, utente, url }) => {
  const parole = (url.searchParams.get('q') || '').trim().split(/\s+/).filter(w => w.length > 1).slice(0, 6);
  if (!parole.length) return [];
  const { results } = utente.ruolo === 'admin' ? await db.prepare('SELECT id FROM organizzazioni').all()
    : await db.prepare('SELECT org_id AS id FROM utenti_org WHERE utente_id = ?').bind(utente.id).all();
  if (!results.length) return [];
  const gruppi = await Promise.all(cercatori.map(f => f(db, results.map(r => r.id), parole).catch(e => { console.error(e); return []; })));
  return gruppi.flat();
});
