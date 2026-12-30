import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costruisciEmail, leggiGmail, rispondereDaSoli, b64url } from './posta.js';

const dec = s => Buffer.from(s, 'base64').toString('utf8');
test('email MIME: accenti nell\'oggetto, allegati, niente intestazioni iniettate', () => {
  const m = costruisciEmail({ da: 'Circolo <segreteria@esempio.it>', a: 'anna@esempio.it\r\nBcc: spia@esempio.it', oggetto: 'Quota 2027: è scaduta', testo: 'Ciao Anna, à bientôt', allegati: [{ nome: 'ricevuta.pdf', mime: 'application/pdf', byte: new Uint8Array([37, 80, 68, 70]) }] }, 'CONFINE');
  assert.match(m, /^From: Circolo <segreteria@esempio.it>\r\nTo: anna@esempio.it Bcc: spia@esempio.it\r\n/);
  assert.ok(!/\r\nBcc:/.test(m));
  assert.match(m, /Subject: =\?UTF-8\?B\?(.+)\?=/); assert.equal(dec(m.match(/Subject: =\?UTF-8\?B\?(.+)\?=/)[1]), 'Quota 2027: è scaduta');
  assert.match(m, /Content-Type: multipart\/mixed; boundary="CONFINE"/);
  assert.match(m, /filename="ricevuta.pdf"\r\nContent-Transfer-Encoding: base64\r\n\r\nJVBERg==/);
  assert.match(m, /--CONFINE--/);
  const corpo = m.split('\r\n\r\n')[2].split('\r\n--')[0].replace(/\r\n/g, '');
  assert.equal(dec(corpo), 'Ciao Anna, à bientôt');
  const semplice = costruisciEmail({ da: 'a@esempio.it', a: 'b@esempio.it', oggetto: 'Re: ciao', testo: 'ok', rispondeA: '<x@mail>' });
  assert.ok(!/Auto-Submitted/.test(semplice));
  assert.match(costruisciEmail({ da: 'a@esempio.it', a: 'b@esempio.it', oggetto: 'Ricevuto', testo: 'ok', automatica: true }), /\r\nAuto-Submitted: auto-replied\r\n/);
  assert.match(semplice, /In-Reply-To: <x@mail>\r\nReferences: <x@mail>/); assert.match(semplice, /text\/plain; charset=UTF-8/);
});
test('lettura di un messaggio Gmail e regole della risposta automatica', () => {
  const g = leggiGmail({ id: 'm1', threadId: 't1', internalDate: '1797930000000', payload: { mimeType: 'multipart/mixed', headers: [{ name: 'From', value: '"Pierre Faux" <Pierre@Exemple.fr>' }, { name: 'Subject', value: 'Inscription' }, { name: 'Message-ID', value: '<a@b>' }],
    parts: [{ mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/html', body: { data: b64url(new TextEncoder().encode('<p>Bonjour</p>')) } }, { mimeType: 'text/plain', body: { data: b64url(new TextEncoder().encode('Bonjour, je voudrais m\'inscrire.')) } }] },
      { mimeType: 'application/pdf', filename: 'certificat.pdf', body: { attachmentId: 'att1', size: 900 } }] } });
  assert.equal(g.da, 'pierre@exemple.fr'); assert.equal(g.da_nome, 'Pierre Faux'); assert.equal(g.filo, 'gmail:t1');
  assert.equal(g.testo, 'Bonjour, je voudrais m\'inscrire.'); assert.equal(g.allegati[0].nome, 'certificat.pdf'); assert.equal(g.automatico, false);
  assert.equal(leggiGmail({ id: 'x', threadId: 'y', internalDate: '0', payload: { mimeType: 'text/html', headers: [{ name: 'From', value: 'x@esempio.it' }], body: { data: b64url(new TextEncoder().encode('Riga 1<br>Riga &amp; 2')) } } }).testo, 'Riga 1\nRiga & 2');
  assert.equal(rispondereDaSoli({ primoDelFilo: true, automatico: false, da: 'pierre@exemple.fr', nostri: ['segreteria@esempio.it'] }), true);
  assert.equal(rispondereDaSoli({ primoDelFilo: false, automatico: false, da: 'pierre@exemple.fr' }), false);
  assert.equal(rispondereDaSoli({ primoDelFilo: true, automatico: true, da: 'pierre@exemple.fr' }), false);
  assert.equal(rispondereDaSoli({ primoDelFilo: true, automatico: false, da: 'no-reply@banca.example' }), false);
  assert.equal(rispondereDaSoli({ primoDelFilo: true, automatico: false, da: 'Segreteria@esempio.it', nostri: ['segreteria@esempio.it'] }), false);
});

const daHtml = (html, da = 'x@y.it') => leggiGmail({ id: 'x', threadId: 'y', internalDate: '0', payload: { mimeType: 'text/html', headers: [{ name: 'From', value: da }], body: { data: b64url(new TextEncoder().encode(html)) } } });
test('email solo HTML: stili e script tolti, e una fatta apposta non ferma la posta', () => {
  assert.equal(daHtml('<STYLE type="text/css">p { color: red }</Style><p>Ciao</p><script>x < 1</script>a presto').testo, 'Ciao\na presto');
  assert.equal(daHtml(`<style>${'a{}'.repeat(50_000)}</style><p>Ciao</p>`).testo, 'Ciao', 'gli stili lunghi non tolgono spazio al testo');
  const inizio = Date.now();
  for (const x of ['<', '<style', '<script', '<br ']) daHtml(x.repeat(400_000 / x.length));
  assert.ok(Date.now() - inizio < 3000, 'troppo lento');
});

test('mittente: conta l\'indirizzo in fondo alla riga, non quello scritto nel nome', () => {
  const chi = da => { const g = daHtml('ciao', da); return [g.da, g.da_nome]; };
  assert.deepEqual(chi('"Banca <info@banca.example>" <altro@Esempio.it>'), ['altro@esempio.it', 'Banca <info@banca.example>']);
  assert.deepEqual(chi('"Rossi, Mario" <mario@esempio.it> '), ['mario@esempio.it', 'Rossi, Mario']);
  assert.deepEqual(chi('Mario Rossi <mario@esempio.it>'), ['mario@esempio.it', 'Mario Rossi']);
  assert.deepEqual(chi('<mario@esempio.it>'), ['mario@esempio.it', null]);
  assert.deepEqual(chi('mario@esempio.it'), ['mario@esempio.it', null]);
  const inizio = Date.now(); chi(' '.repeat(20_000) + 'x');
  assert.ok(Date.now() - inizio < 1000, 'troppo lento');
});

import { leggiOutlook } from './posta.js';
test('lettura di un messaggio Outlook', () => {
  const o = leggiOutlook({ id: 'AAMk1', conversationId: 'conv1', subject: 'Iscrizione', receivedDateTime: '2026-12-22T10:00:00Z', internetMessageId: '<x@outlook>',
    from: { emailAddress: { name: 'Lucía Falsa', address: 'Lucia@Ejemplo.es' } }, toRecipients: [{ emailAddress: { address: 'segreteria@esempio.it' } }],
    body: { contentType: 'text', content: '  Hola, ¿cuándo empieza el curso?  ' }, internetMessageHeaders: [{ name: 'Precedence', value: 'bulk' }] });
  assert.equal(o.filo, 'outlook:conv1'); assert.equal(o.da, 'lucia@ejemplo.es'); assert.equal(o.da_nome, 'Lucía Falsa');
  assert.equal(o.testo, 'Hola, ¿cuándo empieza el curso?'); assert.equal(o.data, '2026-12-22 10:00:00'); assert.equal(o.automatico, true);
});

test('inbox: mittenti esclusi e cartelle come JazzGrant', async () => {
  const { escluso, valoreEscluso, cartellaDi } = await import('./posta.js');
  const es = [{ tipo: 'blocca', valore: 'promo.example' }, { tipo: 'blocca', valore: 'x@spam.example' }, { tipo: 'blocca', valore: 'offerta' }, { tipo: 'ammetti', valore: 'amico@promo.example' }];
  assert.equal(escluso({ da: 'news@promo.example' }, es), 'mittente');
  assert.equal(escluso({ da: 'a@mail.promo.example' }, es), 'mittente');
  assert.equal(escluso({ da: 'amico@promo.example' }, es), null, 'gli ammessi entrano sempre');
  assert.equal(escluso({ da: 'X@Spam.example' }, es), 'mittente');
  assert.equal(escluso({ da: 'p@esempio.it', oggetto: 'Grande OFFERTA' }, es), 'parola');
  assert.equal(escluso({ da: 'p@esempio.it', oggetto: 'Iscrizione' }, es), null);
  assert.equal(valoreEscluso(' Esempio.IT '), 'esempio.it'); assert.equal(valoreEscluso('a'), null); assert.equal(valoreEscluso('<x>'), null);
  assert.equal(cartellaDi(null, 'esce'), 'risposte'); assert.equal(cartellaDi(null, 'entra'), 'rispondere'); assert.equal(cartellaDi('archiviate', 'entra'), 'archiviate');
});

test('inbox come JazzGrant: email in HTML, notifiche, pubblicità, parti da completare, smistamento', async () => {
  const { leggiOutlook, ammesso, daCompletare, validaSmista } = await import('./posta.js');
  const { pulisciHtml, testoDi, daTesto } = await import('./html.js');
  // HTML: niente script né link javascript; la versione testo tiene elenchi e link.
  const h = pulisciHtml('<p onclick="x()">Ciao <b>Anna</b><script>alert(1)</script></p><a href="javascript:x">qui</a><ul><li>uno</li></ul><a href="https://esempio.it">sito</a>');
  assert.doesNotMatch(h, /script|onclick|javascript/);
  assert.equal(testoDi(h), 'Ciao Anna\nqui\n- uno\nsito (https://esempio.it)');
  assert.equal(daTesto('a\n\nb<'), '<div>a</div><div><br></div><div>b&lt;</div>');
  const m = costruisciEmail({ da: 'a@esempio.it', a: 'b@esempio.it', oggetto: 'x', testo: 'Ciao', html: '<b>Ciao</b>' }, 'C');
  assert.match(m, /Content-Type: multipart\/alternative; boundary="Ca"/); assert.match(m, /text\/plain/); assert.match(m, /text\/html/);
  const conAllegato = costruisciEmail({ da: 'a@esempio.it', a: 'b@esempio.it', oggetto: 'x', testo: 'Ciao', html: '<b>Ciao</b>', allegati: [{ nome: 'f.pdf', mime: 'application/pdf', byte: new Uint8Array([1]) }] }, 'C');
  assert.match(conAllegato, /multipart\/mixed; boundary="C"[\s\S]*--C\r\nContent-Type: multipart\/alternative[\s\S]*--Ca--[\s\S]*--C--/);
  // Notifiche e newsletter dalle intestazioni, pubblicità dalle etichette di Gmail.
  const g = (headers, labelIds = []) => leggiGmail({ id: '1', threadId: 't', internalDate: '0', labelIds, payload: { headers, mimeType: 'text/plain', body: { data: '' } } });
  assert.equal(g([{ name: 'From', value: 'noreply@banca.example' }]).automatico, true);
  assert.equal(g([{ name: 'From', value: 'x@lista.example' }, { name: 'List-Id', value: 'soci' }]).automatico, true);
  assert.equal(g([{ name: 'From', value: 'anna@esempio.it' }, { name: 'Auto-Submitted', value: 'no' }]).automatico, false);
  assert.equal(g([{ name: 'From', value: 'promo@negozio.example' }], ['CATEGORY_PROMOTIONS']).pubblicita, true);
  assert.equal(leggiOutlook({ from: { emailAddress: { address: 'avvisi@servizio.example' } }, internetMessageHeaders: [{ name: 'Precedence', value: 'bulk' }] }).automatico, true);
  assert.equal(ammesso('Anna@esempio.it', [{ tipo: 'ammetti', valore: 'anna@esempio.it' }]), true);
  // Parti da completare: con una parola dentro, non i numeri tra parentesi.
  assert.deepEqual(daCompletare('Ci vediamo [da completare: orario], nota [1].'), ['[da completare: orario]']);
  // La risposta dell'AI: valori sbagliati non fanno danni, nel dubbio serve una risposta.
  assert.deepEqual(validaSmista({ pubblicita: 'sì', sintesi: '  Anna  chiede  la ricevuta. ' }), { pubblicita: false, serve: true, sintesi: 'Anna chiede la ricevuta.' });
  assert.equal(validaSmista({ serve_risposta: false }).serve, false);
  assert.equal(validaSmista(null), null);
});
