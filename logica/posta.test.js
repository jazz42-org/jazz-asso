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
  assert.match(semplice, /In-Reply-To: <x@mail>\r\nReferences: <x@mail>/); assert.match(semplice, /text\/plain; charset=UTF-8/);
});
test('lettura di un messaggio Gmail e regole della risposta automatica', () => {
  const g = leggiGmail({ id: 'm1', threadId: 't1', internalDate: '1797930000000', payload: { mimeType: 'multipart/mixed', headers: [{ name: 'From', value: '"Pierre Faux" <Pierre@Exemple.fr>' }, { name: 'Subject', value: 'Inscription' }, { name: 'Message-ID', value: '<a@b>' }],
    parts: [{ mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/html', body: { data: b64url(new TextEncoder().encode('<p>Bonjour</p>')) } }, { mimeType: 'text/plain', body: { data: b64url(new TextEncoder().encode('Bonjour, je voudrais m\'inscrire.')) } }] },
      { mimeType: 'application/pdf', filename: 'certificat.pdf', body: { attachmentId: 'att1', size: 900 } }] } });
  assert.equal(g.da, 'pierre@exemple.fr'); assert.equal(g.da_nome, 'Pierre Faux'); assert.equal(g.filo, 'gmail:t1');
  assert.equal(g.testo, 'Bonjour, je voudrais m\'inscrire.'); assert.equal(g.allegati[0].nome, 'certificat.pdf'); assert.equal(g.automatico, false);
  assert.equal(leggiGmail({ id: 'x', threadId: 'y', internalDate: '0', payload: { mimeType: 'text/html', headers: [{ name: 'From', value: 'x@y.it' }], body: { data: b64url(new TextEncoder().encode('Riga 1<br>Riga &amp; 2')) } } }).testo, 'Riga 1\nRiga & 2');
  assert.equal(rispondereDaSoli({ primoDelFilo: true, automatico: false, da: 'pierre@exemple.fr', nostri: ['segreteria@esempio.it'] }), true);
  assert.equal(rispondereDaSoli({ primoDelFilo: false, automatico: false, da: 'pierre@exemple.fr' }), false);
  assert.equal(rispondereDaSoli({ primoDelFilo: true, automatico: true, da: 'pierre@exemple.fr' }), false);
  assert.equal(rispondereDaSoli({ primoDelFilo: true, automatico: false, da: 'no-reply@banca.it' }), false);
  assert.equal(rispondereDaSoli({ primoDelFilo: true, automatico: false, da: 'Segreteria@esempio.it', nostri: ['segreteria@esempio.it'] }), false);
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
  const es = [{ tipo: 'blocca', valore: 'promo.example' }, { tipo: 'blocca', valore: 'x@spam.it' }, { tipo: 'blocca', valore: 'offerta' }, { tipo: 'ammetti', valore: 'amico@promo.example' }];
  assert.equal(escluso({ da: 'news@promo.example' }, es), 'mittente');
  assert.equal(escluso({ da: 'a@mail.promo.example' }, es), 'mittente');
  assert.equal(escluso({ da: 'amico@promo.example' }, es), null, 'gli ammessi entrano sempre');
  assert.equal(escluso({ da: 'X@Spam.it' }, es), 'mittente');
  assert.equal(escluso({ da: 'p@ok.it', oggetto: 'Grande OFFERTA' }, es), 'parola');
  assert.equal(escluso({ da: 'p@ok.it', oggetto: 'Iscrizione' }, es), null);
  assert.equal(valoreEscluso(' Esempio.IT '), 'esempio.it'); assert.equal(valoreEscluso('a'), null); assert.equal(valoreEscluso('<x>'), null);
  assert.equal(cartellaDi(null, 'esce'), 'risposte'); assert.equal(cartellaDi(null, 'entra'), 'rispondere'); assert.equal(cartellaDi('archiviate', 'entra'), 'archiviate');
});
