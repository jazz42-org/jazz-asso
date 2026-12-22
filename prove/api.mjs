import { createServer } from 'node:http';
// Prova da capo a fondo delle API, su un database locale vuoto: node prove/api.mjs [indirizzo]
// Avvio: npm run dev in un altro terminale. Dati tutti finti. Si ferma al primo errore.
import assert from 'node:assert/strict';

const BASE = process.argv[2] || 'http://127.0.0.1:8790';
let cookie = '';
async function chiama(metodo, percorso, dati, { atteso = 200, senzaCookie = false, headers = {} } = {}) {
  const r = await fetch(BASE + '/api' + percorso, { method: metodo, headers: { ...(dati !== undefined && { 'content-type': 'application/json' }), ...(!senzaCookie && cookie && { cookie }), ...headers }, body: dati === undefined ? undefined : JSON.stringify(dati) });
  const c = r.headers.get('set-cookie'); if (c && !senzaCookie) cookie = c.split(';')[0];
  const d = await r.json().catch(() => ({}));
  assert.equal(r.status, atteso, `${metodo} ${percorso}: ${r.status} ${JSON.stringify(d)}`);
  return d;
}
const passo = t => console.log('✔', t);

// Accesso
assert.equal((await chiama('GET', '/auth/io')).primo, true, 'il database deve essere vuoto: cancella .wrangler/state e rilancia npm run db');
await chiama('POST', '/auth/primo', { nome: 'Anna Finta', email: 'anna@esempio.it', password: 'corta' }, { atteso: 400 });
await chiama('POST', '/auth/primo', { nome: 'Anna Finta', email: 'anna@esempio.it', password: 'una-password-lunga' });
assert.equal((await chiama('GET', '/auth/io')).utente.ruolo, 'admin');
await chiama('POST', '/auth/primo', { nome: 'Altro', email: 'x@esempio.it', password: 'una-password-lunga' }, { atteso: 409 });
await chiama('GET', '/org', undefined, { senzaCookie: true, atteso: 401 });
const r = await fetch(BASE + '/api/org', { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: 'nome=x' });
assert.equal(r.status, 415, 'un modulo di un altro sito non passa');
passo('accesso: primo amministratore, password corta rifiutata, niente secondo primo, CSRF');

// Ente
const ente = await chiama('POST', '/org', { nome: 'Circolo Finto Città', tipo: 'ets_asd', runts: true, rasd: true, cinque_mille: 'da_chiedere', chiusura: '12-31' });
assert.equal(ente.slug, 'circolo-finto-citta');
assert.ok(ente.moduli.includes('volontari') && ente.moduli.includes('sport'));
const O = `/org/${ente.slug}`;
passo('ente ETS e ASD creato, con tutti i moduli');

// Rubrica
const anna = await chiama('POST', `${O}/persone`, { nome: 'Anna', cognome: 'Finta', email: 'ANNA@esempio.it', ruoli: ['volontario'], non_occasionale: true, consensi: { newsletter: 1, foto: 0 } });
assert.equal(anna.email, 'anna@esempio.it');
assert.deepEqual(anna.ruoli, ['volontario']);
await chiama('POST', `${O}/persone`, { nome: '', cognome: '' }, { atteso: 400 });
const imp = await chiama('POST', `${O}/persone/importa`, { csv: 'Nome;Cognome;Email;Ruolo\nBruno;Finto;bruno@esempio.it;socio\nCarla;Finta;;tesserato\n;;;\nDario;;non-email;' });
assert.equal(imp.importate, 2); assert.equal(imp.da_ammettere, 1); assert.equal(imp.errori.length, 1);
const persone = await chiama('GET', `${O}/persone`);
const id = n => persone.find(p => p.nome === n).id;
assert.equal(persone.length, 3);
assert.equal((await chiama('GET', `${O}/persone?q=bruno`)).length, 1);
passo('rubrica: persona con ruoli e consensi, importazione CSV con righe sbagliate saltate, ricerca');

// Libro soci
const l1 = await chiama('POST', `${O}/libro`, { persona_id: id('Bruno'), data: '2026-01-10' });
const l2 = await chiama('POST', `${O}/libro`, { persona_id: id('Anna'), data: '2026-02-01' });
assert.deepEqual([l1.numero, l2.numero], [1, 2]);
await chiama('POST', `${O}/libro`, { persona_id: id('Bruno'), data: '2026-03-01' }, { atteso: 400 });
await chiama('POST', `${O}/libro/${l1.id}/recesso`, { data: '2025-01-01' }, { atteso: 400 });
await chiama('POST', `${O}/libro/${l1.id}/recesso`, { data: '2026-06-30', motivo: 'dimissioni' });
const l3 = await chiama('POST', `${O}/libro`, { persona_id: id('Bruno'), data: '2026-09-01' });
assert.equal(l3.numero, 3);
await chiama('DELETE', `${O}/persone/${id('Bruno')}`, undefined, { atteso: 409 });
assert.deepEqual((await chiama('GET', `${O}/persone?ruolo=socio`)).map(p => p.nome).sort(), ['Anna', 'Bruno']);
passo('libro soci: numeri 1-2-3, doppione e recesso sbagliato rifiutati, socio nel libro non si cancella');

// Quote
await chiama('PUT', `${O}/quote/2026`, { importo: '20,00', scadenza: '2026-03-31' });
const g = await chiama('POST', `${O}/pagamenti`, { persona_id: id('Anna'), anno: 2026, importo: '20', data: '2026-02-01', metodo: 'bonifico' });
assert.equal(g.pagamento.ricevuta, 1); assert.equal(g.avviso, null);
const c = await chiama('POST', `${O}/pagamenti`, { persona_id: id('Bruno'), anno: 2026, importo: '1.000,00', data: '2026-02-02', metodo: 'contanti' });
assert.match(c.avviso, /tracciabili/);
await chiama('POST', `${O}/pagamenti/${c.pagamento.id}/annulla`, {});
await chiama('POST', `${O}/pagamenti/${c.pagamento.id}/annulla`, {}, { atteso: 404 });
const q = await chiama('GET', `${O}/quote?anno=2026`);
assert.equal(q.in_regola, 1); assert.equal(q.da_pagare, 1);
assert.equal((await chiama('POST', `${O}/pagamenti`, { persona_id: id('Bruno'), anno: 2026, importo: '20', data: '2026-09-02', metodo: 'carta' })).pagamento.ricevuta, 3);
assert.equal((await chiama('GET', `${O}/pagamenti/${g.pagamento.id}`)).ente.nome, ente.nome);
await chiama('POST', `${O}/pagamenti`, { persona_id: id('Bruno'), anno: 2026, importo: '0', data: '2026-09-02', metodo: 'carta' }, { atteso: 400 });
passo('quote: ricevute 1-2-3 anche con annullata, avviso contanti ASD, stato in regola');

// Organi e verbali
const k = await chiama('POST', `${O}/cariche`, { persona_id: id('Anna'), organo: 'consiglio', carica: 'Presidente', dal: '2026-12-01' });
assert.equal(k[0].nome, 'Anna Finta');
await chiama('POST', `${O}/cariche`, { persona_id: id('Anna'), organo: 'consiglio', carica: 'X', dal: '2026-12-01', al: '2026-01-01' }, { atteso: 400 });
const v = await chiama('POST', `${O}/verbali`, { organo: 'assemblea', data: '2026-12-05', titolo: 'Modifica dello statuto', testo: 'Testo finto.', modifica_statuto: true });
assert.equal(v.numero, 1);
await chiama('POST', `${O}/verbali/${v.id}/approva`, {});
await chiama('PUT', `${O}/verbali/${v.id}`, { organo: 'assemblea', data: '2026-12-05', titolo: 'Cambiato', testo: '' }, { atteso: 409 });
await chiama('DELETE', `${O}/verbali/${v.id}`, undefined, { atteso: 409 });
assert.equal((await chiama('POST', `${O}/verbali`, { organo: 'assemblea', data: '2026-12-10', titolo: 'Secondo' })).numero, 2);
passo('organi: carica con date controllate, verbale approvato non si modifica né si cancella');

// Sport, polizze, scadenze
await chiama('POST', `${O}/sport`, { persona_id: id('Carla'), tipo: 'certificato', agonistico: true, scadenza: '2027-01-15' });
const scad = await chiama('GET', `${O}/scadenze`);
const tipi = scad.map(s => s.chiave.split('-')[0]);
for (const t of ['runts', 'rasd', 'cinque', 'sport', 'polizza']) assert.ok(tipi.includes(t), `manca la scadenza ${t}: ${JSON.stringify(scad.map(s => s.chiave))}`);
assert.ok(scad.some(s => s.chiave === `runts-statuto-${v.id}`), 'deposito dello statuto');
assert.ok(scad.some(s => s.chiave.startsWith('runts-carica-')), 'deposito della nomina');
await chiama('POST', `${O}/polizze`, { compagnia: 'Finta Assicurazioni', scadenza: '2027-12-31' });
assert.ok(!(await chiama('GET', `${O}/scadenze`)).some(s => s.avviso), 'con la polizza l\'avviso sparisce');
await chiama('POST', `${O}/scadenze/fatta`, { chiave: `runts-statuto-${v.id}` });
assert.ok(!(await chiama('GET', `${O}/scadenze`)).some(s => s.chiave === `runts-statuto-${v.id}`));
passo('scadenze: RUNTS, registro sport, 5 per mille, certificato, polizza mancante; «fatta» le chiude');

// Inviti e ruoli
const { link } = await chiama('POST', '/inviti', { email: 'elena@esempio.it', ruolo: 'lettore', org: [ente.id] });
const t = new URL(link).searchParams.get('t');
const admin = cookie; cookie = '';
await chiama('POST', '/auth/invito', { token: t, nome: 'Elena Finta', password: 'altra-password-lunga' });
assert.equal((await chiama('GET', '/org')).length, 1);
await chiama('POST', `${O}/persone`, { nome: 'Nuovo' }, { atteso: 403 });
await chiama('GET', '/utenti', undefined, { atteso: 403 });
cookie = '';
await chiama('POST', '/auth/invito', { token: t, nome: 'Di nuovo', password: 'altra-password-lunga' }, { atteso: 410 });
for (let i = 0; i < 10; i++) await chiama('POST', '/auth/entra', { email: 'elena@esempio.it', password: 'sbagliata!!!!' }, { atteso: 401 });
await chiama('POST', '/auth/entra', { email: 'elena@esempio.it', password: 'altra-password-lunga' }, { atteso: 429 });
cookie = admin;
passo('inviti: il lettore vede solo il suo ente e non scrive, invito monouso, blocco dopo 10 tentativi');

// Rubrica per le altre app
const { chiave } = await chiama('POST', `${O}/chiavi`, { nome: 'JazzSocial' });
await chiama('GET', '/v1/rubrica', undefined, { senzaCookie: true, atteso: 401 });
const ru = await chiama('GET', '/v1/rubrica?consenso=newsletter', undefined, { senzaCookie: true, headers: { authorization: `Bearer ${chiave}` } });
// La chiave della rubrica non apre la posta né la memoria.
await chiama('GET', '/v1/posta', undefined, { senzaCookie: true, headers: { authorization: `Bearer ${chiave}` }, atteso: 403 });
await chiama('POST', '/v1/posta/rispondi', { filo: 'x', testo: 'x' }, { senzaCookie: true, headers: { authorization: `Bearer ${chiave}` }, atteso: 403 });
await chiama('GET', '/v1/brain/cerca?q=x', undefined, { senzaCookie: true, headers: { authorization: `Bearer ${chiave}` }, atteso: 403 });
assert.equal(ru.versione, 1);
assert.deepEqual(ru.persone.map(p => p.nome), ['Anna']);
assert.ok(!('codice_fiscale' in ru.persone[0]) && !('data_nascita' in ru.persone[0]));
assert.deepEqual(ru.persone[0].ruoli, ['socio', 'volontario']);
const [kk] = await chiama('GET', `${O}/chiavi`);
await chiama('DELETE', `${O}/chiavi/${kk.id}`);
await chiama('GET', '/v1/rubrica', undefined, { senzaCookie: true, headers: { authorization: `Bearer ${chiave}` }, atteso: 401 });
passo('rubrica per le app: chiave, filtro sul consenso, niente dati sensibili, revoca');

// Preferenze, file, logo, Cerca
await chiama('PUT', '/io/preferenze', { tema: 'viola' }, { atteso: 400 });
assert.equal((await chiama('PUT', '/io/preferenze', { tema: 'scuro' })).tema, 'scuro');
assert.equal((await chiama('GET', '/io/preferenze')).tema, 'scuro');
const manda = async (percorso, nome, corpo, tipo, atteso = 200) => {
  const r = await fetch(BASE + '/api' + percorso, { method: 'POST', headers: { cookie, 'x-jazz-file': encodeURIComponent(nome), 'content-type': tipo }, body: corpo });
  const d = await r.json().catch(() => ({})); assert.equal(r.status, atteso, `file ${nome}: ${r.status} ${JSON.stringify(d)}`); return d;
};
const doc = await manda(`${O}/documenti?ambito=statuto`, 'statuto finto.xml', '<statuto><art>Scopo: musica jazzistica</art><art>Sede: Città Finta</art></statuto>', 'text/xml');
assert.ok(doc.id);
await manda(`${O}/documenti?ambito=statuto`, 'virus.exe', 'MZ', 'application/octet-stream', 415);
assert.equal((await chiama('GET', `${O}/documenti?ambito=statuto`)).length, 1);
assert.match((await chiama('GET', `${O}/documenti/${doc.id}/testo`)).testo, /jazzistica Sede/);
const scarica = await fetch(`${BASE}/api${O}/documenti/${doc.id}/file`, { headers: { cookie } });
assert.equal(scarica.status, 200); assert.match(scarica.headers.get('content-disposition'), /attachment/); assert.match(await scarica.text(), /<statuto>/);
const trovati = await chiama('GET', '/cerca?q=jazzistica');
assert.ok(trovati.some(x => x.gruppo === 'Documenti' && x.a === `/documento/${doc.id}`));
assert.ok((await chiama('GET', '/cerca?q=finta')).some(x => x.gruppo === 'Persone'));
const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
await manda(`${O}/logo`, 'logo.png', 'non sono un png', 'image/png', 415);
await manda(`${O}/logo?fondo=scuro`, 'logo.png', png, 'image/png');
const conLogo = (await chiama('GET', '/org')).find(o => o.slug === ente.slug);
assert.ok(conLogo.logo); assert.equal(conLogo.logo_fondo, 'scuro');
assert.equal((await fetch(`${BASE}/api${O}/logo`, { headers: { cookie } })).status, 200);
await chiama('DELETE', `${O}/documenti/${doc.id}`);
assert.equal((await chiama('GET', `${O}/documenti?ambito=statuto`)).length, 0);
passo('preferenze, statuto XML con testo letto, file vietato, download, Cerca nel testo, logo PNG controllato');

// Rubrica come Notion
await chiama('POST', `${O}/proprieta/persone`, { nome: 'Squadra', tipo: 'scelta', opzioni: [{ valore: 'Under 14', colore: 'blu' }, { valore: 'Senior', colore: 'verde' }] });
const [squadra] = await chiama('GET', `${O}/proprieta/persone`);
assert.equal(squadra.opzioni[0].colore, 'blu');
const ruoli = await chiama('POST', `${O}/ruoli`, { nome: 'Allenatore', colore: 'viola' });
assert.equal(ruoli[0].chiave, 'allenatore');
await chiama('POST', `${O}/ruoli`, { nome: 'Volontario' }, { atteso: 400 });
const carla = (await chiama('GET', `${O}/persone`)).find(p => p.nome === 'Carla');
await chiama('PUT', `${O}/persone/${carla.id}`, { ...carla, extra: { [squadra.id]: 'Junior' } }, { atteso: 400 });
await chiama('PUT', `${O}/persone/${carla.id}`, { ...carla, ruoli: ['inventato'] }, { atteso: 400 });
const c2 = await chiama('PUT', `${O}/persone/${carla.id}`, { ...carla, ruoli: ['tesserato', 'allenatore'], extra: { [squadra.id]: 'Senior' },
  doc_tipo: 'carta_identita', doc_numero: 'FINTO000', doc_scadenza: '2030-05-01', tessera_numero: 'T-1', tessera_emessa: '2026-09-01', tessera_scadenza: '2027-08-31' });
assert.equal(c2.extra[squadra.id], 'Senior'); assert.equal(c2.tessera_scadenza, '2027-08-31');
assert.deepEqual(c2.ruoli.sort(), ['allenatore', 'tesserato']);
assert.equal((await chiama('GET', `${O}/persone?ruolo=allenatore`)).length, 1);
await chiama('POST', `${O}/proprieta/libro`, { nome: 'Quota agevolata', tipo: 'spunta' });
const [agev] = await chiama('GET', `${O}/proprieta/libro`);
const voce = (await chiama('GET', `${O}/libro`)).find(v => !v.recesso);
await chiama('PUT', `${O}/libro/${voce.id}/extra`, { extra: { [agev.id]: true } });
assert.equal((await chiama('GET', `${O}/libro`)).find(v => v.id === voce.id).extra[agev.id], true);
await chiama('DELETE', `${O}/ruoli/allenatore`);
assert.equal((await chiama('GET', `${O}/persone?ruolo=allenatore`)).length, 0);
passo('proprietà con colori, ruoli personalizzati, documento e tessera, proprietà del libro soci');

// Certificati, solleciti, calendario
await chiama('POST', `${O}/sport`, { persona_id: carla.id, tipo: 'certificato', categoria: 'inventato', scadenza: '2027-03-01' }, { atteso: 400 });
await chiama('POST', `${O}/sport`, { persona_id: carla.id, tipo: 'certificato', categoria: 'elevato_impegno', scadenza: '2027-03-01' });
const sc = await chiama('GET', `${O}/scadenze`);
const cert = sc.find(x => x.cosa.startsWith('Certificato medico elevato impegno'));
assert.ok(cert, 'il tipo di certificato compare nella scadenza');
assert.equal(cert.sollecito.persona.id, carla.id);
assert.ok(sc.some(x => x.tipo === 'persone' && x.data === '2027-08-31'), 'la tessera della rubrica è una scadenza');
assert.ok(sc.some(x => x.tipo === 'persone' && x.data === '2030-05-01'), "il documento d'identità è una scadenza");
const { link: linkIcs } = await chiama('POST', `${O}/calendario`, {});
const cal = await fetch(linkIcs);
assert.equal(cal.status, 200); assert.match(cal.headers.get('content-type'), /text\/calendar/);
const ics = await cal.text();
assert.match(ics, /BEGIN:VCALENDAR/); assert.match(ics, /SUMMARY:Certificato medico elevato impegno/);
assert.equal((await chiama('GET', '/org')).find(o => o.slug === ente.slug).ics, true);
await chiama('POST', `${O}/calendario`, {});
assert.equal((await fetch(linkIcs)).status, 404, 'rifare il link spegne il vecchio');
passo('certificati per tipo, solleciti pronti, tessere e documenti in scadenza, calendario .ics con link segreto');

// AI e connettori (senza chiavi vere: si prova quello che si può senza servizi esterni)
assert.deepEqual(await chiama('GET', `${O}/connettori`), []);
await chiama('PUT', `${O}/connettori/ai_altro`, { url: 'http://127.0.0.1:1', modello: 'x' }, { atteso: 400 });
await chiama('PUT', `${O}/connettori/telegram`, { token: 'sbagliato' }, { atteso: 400 });
await chiama('PUT', `${O}/connettori/whatsapp`, { token: 't', numero_id: 'abc', app_segreto: 's' }, { atteso: 400 });
await chiama('PUT', `${O}/connettori/posta_piccione`, {}, { atteso: 400 });
assert.deepEqual(await chiama('GET', `${O}/ai`), { scelto: 'auto', modelli: [] });
await chiama('POST', `${O}/ai/bozza`, { richiesta: 'Avviso assemblea' }, { atteso: 503 });
await chiama('POST', `${O}/google/collega`, {}, { atteso: 503 });
await chiama('POST', '/webhook/telegram/1', {}, { atteso: 401, senzaCookie: true });
await chiama('GET', '/webhook/whatsapp/1?hub.mode=subscribe&hub.verify_token=x&hub.challenge=1', undefined, { atteso: 403, senzaCookie: true });
const CARTELLA = process.argv[3];
if (CARTELLA) {
  await chiama('PUT', `${O}/persone/${carla.id}`, { ...c2, ruoli: ['tesserato'], telefono: '333 000 0000' });
  // Connettori finti scritti nel database di prova, cifrati con lo stesso SEGRETO del server (.dev.vars).
  const { readFileSync } = await import('node:fs'), { execFileSync } = await import('node:child_process'), { cifra } = await import('../worker/segreti.js');
  const env = { SEGRETO: readFileSync('.dev.vars', 'utf8').match(/SEGRETO=(\S+)/)[1] };
  const tg = await cifra(env, { token: '1:finto', segreto: 'segreto-telegram-finto' }, 'org:1:telegram');
  const wa = await cifra(env, { token: 'finto', numero_id: '1', app_segreto: 'app-finta', verifica: 'verifica-finta' }, 'org:1:whatsapp');
  const sql = `INSERT INTO connettori (org_id, tipo, dati, pubblico) VALUES (1, 'telegram', '${tg}', '{"bot":"@finto_bot"}'), (1, 'whatsapp', '${wa}', '{"numero":"+39 000"}')`;
  execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', 'jazzasso', '--local', '--persist-to', CARTELLA, '--command', sql], { stdio: 'ignore', env: { ...process.env, CI: '1' } });
  const webhook = (percorso, corpo, headers) => fetch(BASE + '/api' + percorso, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: corpo });
  const msgTg = JSON.stringify({ message: { message_id: 7, date: 1797930000, chat: { id: 555 }, from: { first_name: 'Dario', last_name: 'Finto' }, text: 'Ciao, quando è la prossima assemblea?' } });
  assert.equal((await webhook('/webhook/telegram/1', msgTg, { 'x-telegram-bot-api-secret-token': 'sbagliato' })).status, 401);
  assert.equal((await webhook('/webhook/telegram/1', msgTg, { 'x-telegram-bot-api-secret-token': 'segreto-telegram-finto' })).status, 200);
  assert.equal((await webhook('/webhook/telegram/1', msgTg, { 'x-telegram-bot-api-secret-token': 'segreto-telegram-finto' })).status, 200, 'lo stesso messaggio due volte non si duplica');
  const v = await fetch(BASE + '/api/webhook/whatsapp/1?hub.mode=subscribe&hub.verify_token=verifica-finta&hub.challenge=42');
  assert.equal(await v.text(), '42');
  const { createHmac } = await import('node:crypto');
  const msgWa = JSON.stringify({ entry: [{ changes: [{ value: { contacts: [{ wa_id: '393330000000', profile: { name: 'Carla' } }], messages: [{ id: 'wamid.finto', from: '393330000000', timestamp: '1797930000', type: 'text', text: { body: 'Hola, ¿puedo inscribirme?' } }] } }] }] });
  assert.equal((await webhook('/webhook/whatsapp/1', msgWa, { 'x-hub-signature-256': 'sha256=' + 'a'.repeat(64) })).status, 401);
  assert.equal((await webhook('/webhook/whatsapp/1', msgWa, { 'x-hub-signature-256': 'sha256=' + createHmac('sha256', 'app-finta').update(msgWa).digest('hex') })).status, 200);
  const conn = await chiama('GET', `${O}/connettori`);
  assert.deepEqual(conn.map(c => c.tipo), ['telegram', 'whatsapp']); assert.ok(!JSON.stringify(conn).includes('app-finta'), 'i segreti non escono');
}
if (CARTELLA) {
  // Inbox condivisa
  const { fili, conti } = await chiama('GET', `${O}/posta`);
  assert.deepEqual(fili.map(x => x.fonte).sort(), ['telegram', 'whatsapp']);
  assert.ok(fili.every(x => x.da_leggere === 1 && x.cartella === 'rispondere'), 'i messaggi nuovi sono da rispondere');
  assert.equal(fili.find(x => x.fonte === 'whatsapp').persona, 'Carla Finta', 'il numero di WhatsApp riconosce la persona in rubrica');
  assert.equal(conti.length, 2);
  const tg = fili.find(x => x.fonte === 'telegram'), wa = fili.find(x => x.fonte === 'whatsapp');
  const filo = await chiama('GET', `${O}/posta/filo/${encodeURIComponent(tg.filo)}`);
  assert.equal(filo.messaggi[0].da_nome, 'Dario Finto'); assert.equal(filo.cartella, 'rispondere');
  tg.id = filo.messaggi[0].id;
  await chiama('POST', `${O}/posta/invia`, { canale: 'jazz', filo: tg.filo, testo: 'Rispondo io domani. (nota interna)' });
  const dopoNota = (await chiama('GET', `${O}/posta`)).fili.find(x => x.filo === tg.filo);
  assert.equal(dopoNota.note, 1); assert.equal(dopoNota.cartella, 'rispondere', 'una nota interna non conta come risposta'); assert.equal(dopoNota.da_leggere, 0, 'aperto il filo, è letto');
  await chiama('PUT', `${O}/posta/filo/${encodeURIComponent(tg.filo)}`, { bozza: 'Ciao Dario, a febbraio.', allegati: [] });
  assert.equal((await chiama('GET', `${O}/posta/filo/${encodeURIComponent(tg.filo)}`)).bozza, 'Ciao Dario, a febbraio.');
  assert.ok((await chiama('GET', `${O}/posta`)).fili.find(x => x.filo === tg.filo).bozza, 'bozza pronta in elenco');
  const cart = async f => (await chiama('GET', `${O}/posta`)).fili.find(x => x.filo === f).cartella;
  await chiama('POST', `${O}/posta/blocco`, { azione: 'archivia', fili: [tg.filo] }); assert.equal(await cart(tg.filo), 'archiviate');
  await chiama('POST', `${O}/posta/blocco`, { azione: 'ripristina', fili: [tg.filo] }); assert.equal(await cart(tg.filo), 'rispondere');
  await chiama('POST', `${O}/posta/blocco`, { azione: 'risposto', fili: [tg.filo, wa.filo] }); assert.equal(await cart(wa.filo), 'risposte');
  await chiama('POST', `${O}/posta/blocco`, { azione: 'scarta', fili: [wa.filo] }); assert.equal(await cart(wa.filo), 'scartate');
  await chiama('POST', `${O}/posta/blocco`, { azione: 'conferma', fili: [wa.filo] });
  assert.ok((await chiama('GET', `${O}/posta`)).fili.find(x => x.filo === wa.filo).controllata);
  await chiama('POST', `${O}/posta/blocco`, { azione: 'entra', fili: [wa.filo] }); assert.equal(await cart(wa.filo), 'rispondere');
  await chiama('POST', `${O}/posta/blocco`, { azione: 'vola', fili: [wa.filo] }, { atteso: 400 });
  await chiama('POST', `${O}/posta/blocco`, { azione: 'archivia', fili: [] }, { atteso: 400 });
  // mittenti esclusi: un dominio sposta subito tra le Scartate ciò che è già arrivato
  await chiama('POST', `${O}/posta/filtri`, { tipo: 'blocca', valore: 'x' }, { atteso: 400 });
  await chiama('POST', `${O}/posta/filtri`, { tipo: 'blocca', valore: 'Newsletter.Example' });
  assert.deepEqual((await chiama('GET', `${O}/posta/filtri`)).bloccati, ['newsletter.example']);
  await chiama('POST', `${O}/posta/filtri`, { tipo: 'blocca', valore: 'newsletter.example', togli: true });
  assert.deepEqual((await chiama('GET', `${O}/posta/filtri`)).bloccati, []);
  // lingue di risposta e risposta automatica
  assert.deepEqual((await chiama('GET', `${O}/posta/impostazioni`)).lingue, ['it']);
  await chiama('PUT', `${O}/posta/impostazioni`, { lingue: ['it', 'xx yy'] }, { atteso: 400 });
  await chiama('PUT', `${O}/posta/impostazioni`, { auto: { attiva: true, it: '' } }, { atteso: 400 });
  const imp = await chiama('PUT', `${O}/posta/impostazioni`, { lingue: ['it', 'en', 'fr'], auto: { attiva: true, it: 'Grazie, abbiamo ricevuto il messaggio.', altre: 'Thank you, we got your message.' } });
  assert.deepEqual(imp.lingue, ['it', 'en', 'fr']); assert.equal(imp.auto.attiva, true);
  await chiama('PUT', `${O}/posta/impostazioni`, { auto: { attiva: false, it: 'Grazie.' } });
  await chiama('POST', `${O}/posta/invia`, { canale: 'gmail', testo: 'x' }, { atteso: 400 });
  await chiama('POST', `${O}/posta/invia`, { canale: 'outlook', testo: 'x' }, { atteso: 400 });
  await chiama('POST', `${O}/microsoft/collega`, {}, { atteso: 503 });
  await chiama('POST', `${O}/posta/invia`, { canale: 'gmail', conto: 'segreteria@esempio.it', a: 'non-email', testo: 'x' }, { atteso: 400 });
  await chiama('POST', `${O}/posta/${tg.id}/traduci`, {}, { atteso: 503 });
  await chiama('POST', `${O}/posta/filo/${encodeURIComponent(tg.filo)}/bozza`, {}, { atteso: 503 });
  const rt = await chiama('POST', `${O}/risposte`, { nome: 'Grazie', testo: 'Grazie, ti rispondiamo presto.', automatica: true, canali: ['telegram', 'whatsapp'] });
  assert.deepEqual(rt[0].canali, ['telegram', 'whatsapp']);
  await chiama('POST', `${O}/risposte`, { nome: 'X', testo: 'y', canali: ['piccione'] }, { atteso: 400 });
  assert.equal(typeof (await chiama('POST', `${O}/posta/comunicazione`, { conto: 'segreteria@esempio.it', ruolo: 'socio', oggetto: 'Assemblea', testo: 'Ciao {nome}', prova: true })).destinatari, 'number');
  const { chiave: kApp } = await chiama('POST', `${O}/chiavi`, { nome: 'JazzDonor', ambiti: ['posta'] });
  await chiama('POST', '/v1/messaggi', { app: '3', testo: 'finto' }, { senzaCookie: true, headers: { authorization: `Bearer ${kApp}` }, atteso: 400 });
  await chiama('POST', '/v1/messaggi', { app: 'JazzDonor', oggetto: 'Nuova donazione', testo: 'Pierre Faux ha donato 50,00 €' }, { senzaCookie: true, headers: { authorization: `Bearer ${kApp}` } });
  assert.ok((await chiama('GET', `${O}/posta`)).fili.find(x => x.fonte === 'app' && x.cartella === 'jazz').testo.includes('50,00'));
  // Editor: la nota in HTML si salva come testo; le parti da completare fermano l'invio; la firma si sceglie solo per una casella collegata.
  const nota = await chiama('POST', `${O}/posta/invia`, { canale: 'jazz', filo: 'jazz:editor', html: '<p>Chiamare <b>Anna</b></p><script>x</script><ul><li>entro venerdì</li></ul>' });
  const conNota = await chiama('GET', `${O}/posta/filo/jazz%3Aeditor`);
  assert.equal(conNota.messaggi.find(m => m.id === nota.id).testo, 'Chiamare Anna\n- entro venerdì');
  const bloccata = await chiama('POST', `${O}/posta/invia`, { canale: 'telegram', filo: 'telegram:1', html: '<p>Ci vediamo [da completare: orario]</p>' }, { atteso: 400 });
  assert.match(bloccata.errore, /parentesi quadre/);
  await chiama('PUT', `${O}/posta/firma/nessuno%40esempio.it`, { scelta: 'mia', testo: 'Circolo' }, { atteso: 404 });
  await chiama('PUT', `${O}/posta/firma/nessuno%40esempio.it`, { scelta: 'javascript:x' }, { atteso: 400 });
  assert.ok('sintesi' in (await chiama('GET', `${O}/posta`)).fili[0]);
  passo('inbox come JazzGrant: cartelle, editor in HTML, parti da completare, firma, bozza salvata, azioni su più conversazioni, scarto confermato, mittenti esclusi, lingue, risposta automatica, comunicazioni col consenso, messaggi da altre app');
}
passo('AI e connettori: chiavi controllate, AI spenta senza chiavi, webhook Telegram e WhatsApp con firma, segreti mai mostrati');

// Brain e PIF: senza chiavi AI la domanda trova le fonti ma l'AI risponde 503; le app collegate leggono solo documenti.
await manda(`${O}/documenti?ambito=ente`, 'regolamento finto.csv', 'articolo;testo\n1;Lo scopo del circolo è la musica jazzistica per tutti\n2;Le prove si tengono il sabato', 'text/csv');
assert.equal((await chiama('POST', `${O}/brain/chiedi`, { domanda: 'zebra ornitorinco' })).risposta, null);
await chiama('POST', `${O}/brain/chiedi`, { domanda: 'qual è lo scopo della musica jazzistica?' }, { atteso: 503 });
const { chiave: kBrain } = await chiama('POST', `${O}/chiavi`, { nome: 'JazzGrant', ambiti: ['memoria'] });
const pz = await chiama('GET', '/v1/brain/cerca?q=musica%20jazzistica', undefined, { senzaCookie: true, headers: { authorization: `Bearer ${kBrain}` } });
assert.ok(pz.pezzi[0].testo.includes('jazzistica'));
await chiama('GET', '/v1/brain/cerca?q=musica', undefined, { senzaCookie: true, atteso: 401 });
await chiama('POST', `${O}/collegamenti`, { nome: 'X', url: 'http://esempio.it', chiave: 'k' }, { atteso: 400 });
await chiama('POST', `${O}/collegamenti`, { nome: 'JazzGrant finto', url: 'https://grant.esempio.invalid/qualcosa', chiave: 'chiave-finta' });
const col = await chiama('GET', `${O}/collegamenti`);
assert.equal(col[0].url, 'https://grant.esempio.invalid'); assert.ok(!('chiave' in col[0]));
assert.equal((await chiama('GET', `${O}/pif`)).attivo, false);
await chiama('PUT', `${O}/pif`, { attivo: true, oid: '1234' }, { atteso: 400 });
await chiama('PUT', `${O}/pif`, { attivo: true, oid: 'e12345678', sito: 'https://esempio.it' });
const pif = await chiama('GET', `${O}/pif`);
assert.match(pif.sezioni[0].testo, /OID: E12345678/);
const pif2 = await chiama('PUT', `${O}/pif/presentazione?lingua=it`, { testo: 'Circolo finto di musica.', stato: 'rivista' });
assert.equal(pif2.sezioni.find(s => s.chiave === 'presentazione').stato, 'rivista');
assert.equal((await chiama('GET', `${O}/pif`)).sezioni.find(s => s.chiave === 'presentazione').testo, '', 'le lingue sono separate');
await chiama('PUT', `${O}/pif/inventata`, { testo: 'x' }, { atteso: 400 });
await chiama('POST', `${O}/pif/bozza`, {}, { atteso: 503 });
passo('brain: domande con fonti, app collegate con chiave, collegamenti cifrati; PIF facoltativo con OID controllato e sezioni per lingua');

// Strutture: accordo con disdetta, controlli, scadenze.
await chiama('POST', `${O}/strutture`, { nome: 'Palestra', tipo: 'furto' }, { atteso: 400 });
await chiama('POST', `${O}/strutture`, { nome: 'Palestra', tipo: 'affitto', inizio: '2027-01-01', scadenza: '2026-01-01' }, { atteso: 400 });
const st = await chiama('POST', `${O}/strutture`, { nome: 'Palestra finta', tipo: 'concessione', controparte: 'Comune finto', scadenza: '2027-06-30', preavviso_giorni: '90', importo: '1.200,50', periodo: 'anno' });
assert.equal(st[0].importo_cent, 120050);
const scStr = await chiama('GET', `${O}/scadenze`);
assert.ok(scStr.some(s => s.chiave === `struttura-${st[0].id}-2027-06-30-disdetta` && s.data === '2027-04-01'));
await chiama('DELETE', `${O}/strutture/${st[0].id}`);
passo('strutture e locazioni: tipo e date controllati, costo in centesimi, fine accordo e disdetta in Scadenze');

// Inbox unica: una finta JazzGrant che parla il protocollo (PROTOCOLLO-POSTA.md), e JazzAsso che lo dà a sua volta.
const risposte = [];
const finta = createServer((req, res) => {
  const fine = (s, j) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
  if (req.headers.authorization !== 'Bearer chiave-grant') return fine(401, {});
  if (req.method === 'GET' && req.url.startsWith('/api/v1/posta')) return fine(200, { messaggi: [{ id: 'g1', filo: 'gmail:t9', da: 'partner@esempio.eu', da_nome: 'Partner Finto', oggetto: 'Erasmus+ KA2', testo: 'Ciao, entrate nel consorzio?', data: '2026-12-21T09:00:00Z' }] });
  if (req.method === 'POST' && req.url === '/api/v1/posta/rispondi') { let s = ''; req.on('data', c => s += c); req.on('end', () => { risposte.push(JSON.parse(s)); fine(200, { id: 'r1' }); }); return; }
  fine(404, {});
});
await new Promise(r => finta.listen(0, '127.0.0.1', r));
await chiama('POST', `${O}/collegamenti`, { nome: 'JazzGrant', url: `http://127.0.0.1:${finta.address().port}`, chiave: 'chiave-grant' });
assert.ok((await chiama('POST', `${O}/posta/aggiorna`, {})).nuovi >= 1);
assert.equal((await chiama('POST', `${O}/posta/aggiorna`, {})).nuovi, 0, 'lo stesso messaggio non si duplica');
const fg = (await chiama('GET', `${O}/posta`)).fili.find(x => x.fonte === 'app' && x.conto_filo === 'JazzGrant');
assert.match(fg.filo, /^app:\d+:gmail:t9$/);
await chiama('POST', `${O}/posta/invia`, { canale: 'app', filo: fg.filo, testo: 'Sì, volentieri.' });
assert.deepEqual(risposte[0], { filo: 'gmail:t9', testo: 'Sì, volentieri.', oggetto: null });
assert.equal((await chiama('GET', `${O}/posta/filo/${encodeURIComponent(fg.filo)}`)).messaggi.length, 2);
const stati = await chiama('GET', `${O}/collegamenti`);
assert.equal(stati.find(c => c.nome === 'JazzGrant').posta_stato, 'ok');
assert.equal(stati.find(c => c.nome === 'JazzGrant finto').posta_stato, 'non raggiungibile');
finta.close();
await chiama('GET', '/v1/posta', undefined, { senzaCookie: true, headers: { authorization: `Bearer ${kBrain}` }, atteso: 403 });
const { chiave: kPosta } = await chiama('POST', `${O}/chiavi`, { nome: 'JazzGrant posta', ambiti: ['posta'] });
await chiama('POST', `${O}/chiavi`, { nome: 'Niente', ambiti: ['tutto'] }, { atteso: 400 });
const data = await chiama('GET', '/v1/posta', undefined, { senzaCookie: true, headers: { authorization: `Bearer ${kPosta}` } });
assert.ok(data.messaggi.every(m => m.canale !== 'app' && m.canale !== 'jazz'), 'non ripassa la posta delle app');
passo('inbox unica con le app Jazz: chiavi valide solo per il loro uso, posta letta da una finta JazzGrant senza doppioni, risposta che torna all\'app, stato del collegamento');

await chiama('POST', '/auth/esci', {});
await chiama('GET', '/org', undefined, { atteso: 401 });
passo('uscita');
console.log('\nTutto a posto.');
