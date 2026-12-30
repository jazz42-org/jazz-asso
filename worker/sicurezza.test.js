// Accesso, inviti, limiti, file e AI: prove delle API sul database in memoria, con dati finti.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaProva } from './prova-db.js';
import { rete } from './auth.js';
import { tipoLogo } from './rotte/file.js';
import { salvaConnettore } from './rotte/connettori.js';
import { inOrdine, disponibili } from './ai.js';

const PW = 'una-password-lunga', PRIMO = { nome: 'Anna Finta', email: 'anna@esempio.it', password: PW };
async function conAdmin() {
  const p = creaProva(), admin = {};
  assert.equal((await p.api('POST', '/auth/primo', { ...PRIMO, codice: p.env.SEGRETO }, { chi: admin })).stato, 200);
  return { ...p, admin };
}

test('accesso: online il primo account chiede il codice, in locale no; due richieste insieme non fanno due amministratori', async () => {
  const p = creaProva();
  assert.deepEqual((await p.api('GET', '/auth/io')).j, { utente: null, primo: true, codice: true });
  assert.equal((await p.api('POST', '/auth/primo', PRIMO)).stato, 403);
  assert.equal((await p.api('POST', '/auth/primo', { ...PRIMO, codice: 'sbagliato' })).stato, 403);
  const due = await Promise.all(['a', 'b'].map(x => p.api('POST', '/auth/primo', { ...PRIMO, email: x + '@esempio.it', codice: p.env.SEGRETO })));
  assert.deepEqual(due.map(x => x.stato).sort(), [200, 409]);
  assert.equal(p.sqlite.prepare('SELECT count(*) AS n FROM utenti').get().n, 1);
  assert.equal((await creaProva(undefined, { SEGRETO: undefined }).api('POST', '/auth/primo', PRIMO)).stato, 503, 'senza SEGRETO nessuno entra');
  assert.equal((await creaProva(undefined, { SEGRETO: 'corto' }).api('POST', '/auth/primo', { ...PRIMO, codice: 'corto' })).stato, 503, 'un SEGRETO corto non vale');
  assert.equal((await creaProva('http://127.0.0.1:8787').api('POST', '/auth/primo', PRIMO)).stato, 200);
});

test('accesso: gli errori di altri non chiudono fuori una persona', async () => {
  const { api } = await conAdmin();
  for (let i = 0; i < 10; i++) assert.equal((await api('POST', '/auth/entra', { email: PRIMO.email, password: 'sbagliata' }, { ip: '198.51.100.7' })).stato, 401);
  assert.equal((await api('POST', '/auth/entra', { email: PRIMO.email, password: PW }, { ip: '198.51.100.7' })).stato, 429);
  assert.equal((await api('POST', '/auth/entra', { email: PRIMO.email, password: PW })).stato, 200);
});

test('accesso: le richieste arrivate insieme si contano tutte, e un accesso riuscito non lascia tentativi', async () => {
  const { api, sqlite } = await conAdmin();
  for (let i = 0; i < 12; i++) assert.equal((await api('POST', '/auth/entra', { email: PRIMO.email, password: PW })).stato, 200);
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM tentativi').get().n, 0);
  const esiti = await Promise.all(Array.from({ length: 25 }, () => api('POST', '/auth/entra', { email: PRIMO.email, password: 'sbagliata' })));
  assert.equal(esiti.filter(x => x.stato === 401).length, 10);
  assert.equal(esiti.filter(x => x.stato === 429).length, 15);
});

test('accesso: gli IPv6 della stessa rete contano come uno, gli IPv4 restano distinti', () => {
  assert.equal(rete('2001:db8:1:2:3:4:5:6'), rete('2001:0DB8:1:2::9'));
  assert.notEqual(rete('2001:db8:1:2::1'), rete('2001:db8:1:3::1'));
  assert.equal(rete('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(rete('::ffff:203.0.113.1'), '203.0.113.1');
  assert.equal(rete('203.0.113.1'), '203.0.113.1');
  assert.equal(rete(''), '');
});

test('accesso: tetto per email da tutti gli indirizzi, che si scioglie in 5 minuti', async () => {
  const { api, sqlite } = await conAdmin(), entra = async (password, ip) => (await api('POST', '/auth/entra', { email: PRIMO.email, password }, { ip })).stato;
  const riga = sqlite.prepare('INSERT INTO tentativi (chiave, quando) VALUES (?, ?)');
  for (let i = 0; i < 99; i++) riga.run('login-email:' + PRIMO.email, Date.now());
  assert.equal(await entra('sbagliata', '198.51.100.7'), 401);
  assert.equal(await entra(PW, '198.51.100.8'), 429);
  sqlite.prepare('UPDATE tentativi SET quando = quando - 301000').run();
  assert.equal(await entra(PW, '198.51.100.8'), 200);
});

test('password: serve quella attuale, le altre sessioni si chiudono e questa resta', async () => {
  const { api, admin } = await conAdmin(), altro = {};
  await api('POST', '/auth/entra', { email: PRIMO.email, password: PW }, { chi: altro });
  assert.equal((await api('PUT', '/io/password', { attuale: 'sbagliata', nuova: 'nuova-password-lunga' }, { chi: admin })).stato, 403);
  assert.equal((await api('PUT', '/io/password', { attuale: PW, nuova: 'corta' }, { chi: admin })).stato, 400);
  assert.equal((await api('PUT', '/io/password', { attuale: PW, nuova: 'nuova-password-lunga' }, { chi: admin })).stato, 200);
  assert.equal((await api('GET', '/org', undefined, { chi: admin })).stato, 200);
  assert.equal((await api('GET', '/org', undefined, { chi: altro })).stato, 401);
  assert.equal((await api('POST', '/auth/entra', { email: PRIMO.email, password: PW })).stato, 401);
});

test('inviti: si vedono e si revocano, solo dall\'amministratore', async () => {
  const { api, admin } = await conAdmin(), membro = {};
  const invita = async email => new URL((await api('POST', '/inviti', { email, ruolo: 'membro', org: [] }, { chi: admin })).j.link).searchParams.get('t');
  const usato = await invita('bruno@esempio.it'), revocato = await invita('carla@esempio.it');
  assert.equal((await api('POST', '/auth/invito', { token: usato, nome: 'Bruno', password: PW }, { chi: membro })).stato, 200);
  const lista = (await api('GET', '/inviti', undefined, { chi: admin })).j;
  assert.deepEqual(lista.map(x => x.email), ['carla@esempio.it']);
  assert.ok(!('hash' in lista[0]));
  assert.equal((await api('DELETE', `/inviti/${lista[0].id}`, undefined, { chi: membro })).stato, 403);
  assert.equal((await api('DELETE', `/inviti/${lista[0].id}`, undefined, { chi: admin })).stato, 200);
  assert.equal((await api('POST', '/auth/invito', { token: revocato, nome: 'Carla', password: PW })).stato, 410);
});

test('corpo: chi non è entrato è rifiutato prima di leggerlo, e senza accesso il massimo è più basso', async () => {
  const { api, admin } = await conAdmin();
  let pezzi = 0;
  const infinito = () => new ReadableStream({ pull(c) { if (++pezzi > 500) c.close(); else c.enqueue(new Uint8Array(65536)); } });
  assert.equal((await api('POST', '/org', undefined, { body: infinito(), duplex: 'half' })).stato, 401);
  assert.ok(pezzi <= 1, `letti ${pezzi} pezzi`);
  assert.equal((await api('POST', '/auth/entra', undefined, { body: infinito(), duplex: 'half' })).stato, 413);
  assert.ok(pezzi <= 5, `letti ${pezzi} pezzi`);
  assert.equal((await api('POST', '/org', undefined, { chi: admin, body: infinito(), duplex: 'half' })).stato, 413);
  assert.equal((await api('POST', '/org', { nome: 'x'.repeat(200_000) }, { chi: admin })).stato, 400, 'con accesso si arriva al controllo dei campi');
  pezzi = 0;
  assert.equal((await api('POST', '/webhook/telegram/1', undefined, { body: infinito(), duplex: 'half' })).stato, 413);
  assert.ok(pezzi <= 60, `letti ${pezzi} pezzi`);
  assert.equal((await api('POST', '/webhook/telegram/1', { message: { text: 'x'.repeat(2_900_000) } })).stato, 401, 'sotto 3 MB si arriva al controllo della firma');
});

test('account di posta: se il fornitore non dice l\'email non si collega niente', async t => {
  const { api, admin, env, sqlite } = await conAdmin();
  const o = (await api('POST', '/org', { nome: 'Amici Finti ODV', tipo: 'ets' }, { chi: admin })).j;
  Object.assign(env, { MS_ID: 'finto', MS_SEGRETO: 'finto', GOOGLE_ID: 'finto', GOOGLE_SEGRETO: 'finto' });
  t.mock.method(globalThis, 'fetch', async u => Response.json(/token$/.test(String(u)) ? { access_token: 'finto', refresh_token: 'finto' } : {}));
  for (const chi of ['microsoft', 'google']) {
    const { j } = await api('POST', `/org/${o.slug}/${chi}/collega`, {}, { chi: admin });
    assert.equal((await api('GET', `/${chi}/ritorno?code=x&state=${new URL(j.url).searchParams.get('state')}`, undefined, { chi: admin })).stato, 302);
  }
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM connettori').get().n, 0);
});

test('sola lettura: chi guarda non fa partire letture della posta né traduzioni', async () => {
  const { api, admin } = await conAdmin(), lettore = {};
  const o = (await api('POST', '/org', { nome: 'Amici Finti ODV', tipo: 'ets' }, { chi: admin })).j;
  const link = (await api('POST', '/inviti', { email: 'bruno@esempio.it', ruolo: 'lettore', org: [o.id] }, { chi: admin })).j.link;
  await api('POST', '/auth/invito', { token: new URL(link).searchParams.get('t'), nome: 'Bruno', password: PW }, { chi: lettore });
  for (const r of ['aggiorna', '1/traduci']) assert.equal((await api('POST', `/org/${o.slug}/posta/${r}`, {}, { chi: lettore })).stato, 403);
  assert.equal((await api('POST', `/org/${o.slug}/posta/aggiorna`, {}, { chi: admin })).stato, 200);
});

test('pagine: il browser ricorda di usare solo https', () => {
  assert.match(readFileSync(new URL('../app/public/_headers', import.meta.url), 'utf8'), /^\/\*\r?\n(  .*\r?\n)*  Strict-Transport-Security: max-age=31536000\r?$/m);
});

test('logo SVG: riconosciuto anche con dichiarazione e commenti, e tanti commenti non rallentano', () => {
  const t = s => tipoLogo(new TextEncoder().encode(s))?.[0];
  assert.equal(t('\uFEFF<?xml version="1.0"?>\n<!-- a --><!DOCTYPE svg>\n<!-- b -->\n<svg xmlns="x"/>'), 'svg');
  assert.equal(t('<svg>'), 'svg');
  assert.equal(t('<!-- <svg> --><html>'), undefined);
  assert.equal(t('<!-- non finisce <svg>'), undefined);
  const inizio = performance.now();
  assert.equal(t('<!---->'.repeat(500) + '<p>'), undefined);
  assert.ok(performance.now() - inizio < 1000);
});

test('AI: la chiave gratuita di Gemini non si usa nemmeno se era stata scelta', () => {
  const gratis = { gemini: { chiave: 'g', gratuita: true } };
  assert.deepEqual(inOrdine(gratis, 10, 'gemini/gemini-3.8-flash'), []);
  assert.deepEqual(inOrdine({ ...gratis, openai: { chiave: 'o' } }, 10, 'gemini/gemini-3.8-flash'), ['openai/gpt-6-luna', 'openai/gpt-6.1-terra']);
  assert.deepEqual(disponibili(gratis), []);
  assert.deepEqual(inOrdine({ gemini: { chiave: 'g' } }, 10, 'gemini/gemini-3.8-flash'), ['gemini/gemini-3.8-flash']);
});

test('Memoria: i documenti privati non arrivano all\'AI', async t => {
  const { api, admin, env, sqlite } = await conAdmin();
  const o = (await api('POST', '/org', { nome: 'Circolo Finto', tipo: 'ets' }, { chi: admin })).j;
  await salvaConnettore(env, env.DB, o.id, 'ai_openai', { chiave: 'finta' }, {});
  const doc = sqlite.prepare("INSERT INTO documenti (org_id, ambito, nome, mime, byte, chiave, testo) VALUES (?, ?, ?, 'text/plain', 1, ?, ?)");
  for (const a of ['statuto', 'persona', 'pagamento', 'sport', 'posta', 'carica']) doc.run(o.id, a, a + '.txt', a, `Il certificato medico si consegna in segreteria: ${a}.`);
  let mandato = '';
  t.mock.method(globalThis, 'fetch', async (u, x) => { mandato += x.body; return Response.json({ choices: [{ message: { content: 'Risposta finta [1]' } }] }); });
  const r = await api('POST', `/org/${o.slug}/brain/chiedi`, { domanda: 'Dove si consegna il certificato medico?' }, { chi: admin });
  assert.deepEqual(r.j.fonti.map(f => f.ambito), ['statuto']);
  assert.match(mandato, /statuto/); assert.doesNotMatch(mandato, /persona|pagamento|sport|posta|carica/);
});
