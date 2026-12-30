// Test della logica: libro soci, quote, scadenze, importazione CSV. Dati tutti finti.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ammetti, recedi, sociAl, sociNellAnno, Errore, mostrabile } from './libro.js';
import { centesimi, prossimaRicevuta, avvisoContanti, statoQuote, validaPagamento } from './quote.js';
import { calcolaScadenze } from './scadenze.js';
import { personeDaCsv, scriviCsv, leggiCsv } from './csv.js';
import { moduli } from './ente.js';

test('errori: quelli interni non si mostrano, i nostri sì', t => {
  t.mock.method(console, 'error', () => {});
  assert.equal(mostrabile(new Errore('Account non collegato.', 404)), 'Account non collegato.');
  assert.equal(mostrabile(new Error('dettaglio interno')), 'Errore del server: riprova tra poco.');
});

test('libro soci: numeri progressivi, mai riusati, una sola voce aperta', () => {
  const libro = [];
  libro.push(ammetti(libro, 1, '2026-01-10'));
  libro.push(ammetti(libro, 2, '2026-02-01'));
  assert.deepEqual(libro.map(v => v.numero), [1, 2]);
  assert.throws(() => ammetti(libro, 1, '2026-03-01'), /già socia/);
  libro[0] = recedi(libro[0], '2026-06-30', 'dimissioni');
  const rientro = ammetti(libro, 1, '2026-09-01');
  assert.equal(rientro.numero, 3);
  assert.throws(() => recedi(libro[0], '2026-07-01'), /già registrato/);
  assert.throws(() => recedi(libro[1], '2026-01-01'), /prima dell'ammissione/);
  assert.throws(() => ammetti(libro, 9, '2026-02-30'), /non valida/);
});

test('libro soci: chi è socio in un giorno e in un anno', () => {
  const libro = [
    { persona_id: 1, numero: 1, ammissione: '2025-03-01', recesso: '2026-02-15' },
    { persona_id: 2, numero: 2, ammissione: '2026-12-31', recesso: null },
    { persona_id: 3, numero: 3, ammissione: '2027-01-01', recesso: null },
  ];
  assert.deepEqual(sociAl(libro, '2026-02-15').map(v => v.numero), []);
  assert.deepEqual(sociAl(libro, '2026-02-14').map(v => v.numero), [1]);
  assert.deepEqual(sociNellAnno(libro, 2026).map(v => v.numero), [1, 2]);
  assert.deepEqual(sociNellAnno(libro, 2027).map(v => v.numero), [2, 3]);
});

test('quote: importi, ricevute, contanti, stato', () => {
  assert.equal(centesimi('12,50'), 1250);
  assert.equal(centesimi('1.250,00 €'), 125000);
  assert.equal(centesimi('12.5'), 1250);
  assert.ok(Number.isNaN(centesimi('dieci')));
  assert.throws(() => validaPagamento({ anno: 2026, importo_cent: 0, data: '2026-01-01', metodo: 'bonifico' }), /maggiore di zero/);
  assert.throws(() => validaPagamento({ anno: 2026, importo_cent: 100, data: '2026-01-01', metodo: 'bitcoin' }), /Metodo/);

  const pagamenti = [
    { persona_id: 1, anno: 2026, ricevuta: 1, importo_cent: 2000, annullata: 0 },
    { persona_id: 2, anno: 2026, ricevuta: 2, importo_cent: 2000, annullata: 1 },
    { persona_id: 2, anno: 2025, ricevuta: 7, importo_cent: 2000, annullata: 0 },
  ];
  assert.equal(prossimaRicevuta(pagamenti, 2026), 3, 'le annullate contano');
  assert.equal(prossimaRicevuta(pagamenti, 2027), 1, 'ogni anno riparte da 1');

  assert.match(avvisoContanti({ asd: true }, 100000, 'contanti'), /tracciabili/);
  assert.equal(avvisoContanti({ asd: true }, 99999, 'contanti'), null);
  assert.equal(avvisoContanti({ asd: false }, 500000, 'contanti'), null);
  assert.equal(avvisoContanti({ asd: true }, 500000, 'bonifico'), null);

  const libro = [{ persona_id: 1, numero: 1, ammissione: '2026-01-01' }, { persona_id: 2, numero: 2, ammissione: '2026-01-01' }];
  const s = statoQuote(libro, pagamenti, 2026, 2000);
  assert.equal(s.in_regola, 1);
  assert.equal(s.da_pagare, 1, 'la ricevuta annullata non vale');
  assert.equal(statoQuote(libro, [{ persona_id: 1, anno: 2026, importo_cent: 1000 }], 2026, 2000).da_pagare, 2, 'mezza quota non basta');
  const rientro = [{ persona_id: 1, numero: 1, ammissione: '2026-01-01', recesso: '2026-06-30' }, { persona_id: 1, numero: 3, ammissione: '2026-09-01' }];
  const r = statoQuote(rientro, [], 2026, 2000);
  assert.equal(r.righe.length, 1, 'chi rientra nello stesso anno paga una quota sola');
  assert.equal(r.righe[0].numero, 3);
});

const ets = { tipo: 'ets', runts: 1, chiusura: '12-31', cinque_mille: 'no' };
const asd = { tipo: 'asd', rasd: 1, cinque_mille: 'no' };
const chiavi = l => l.map(s => s.chiave);

test('scadenze RUNTS: rendiconto a 180 giorni, poi l\'anno dopo', () => {
  const [r] = calcolaScadenze({ ente: ets }, new Set(), '2027-03-01');
  assert.equal(r.data, '2027-06-29');
  assert.equal(r.chiave, 'runts-rendiconto-2026-12-31');
  assert.ok(r.fonte.url.includes('normattiva'));
  const [r2] = calcolaScadenze({ ente: ets }, new Set(['runts-rendiconto-2026-12-31']), '2027-03-01');
  assert.equal(r2.data, '2028-06-28');
  // esercizio che chiude il 30 giugno
  const [r3] = calcolaScadenze({ ente: { ...ets, chiusura: '06-30' } }, new Set(), '2027-03-01');
  assert.equal(r3.chiave, 'runts-rendiconto-2026-06-30');
  // senza RUNTS o per un gruppo informale: niente
  assert.equal(calcolaScadenze({ ente: { ...ets, runts: 0 } }, new Set(), '2027-03-01').length, 0);
  assert.equal(calcolaScadenze({ ente: { tipo: 'informale', runts: 1 } }, new Set(), '2027-03-01').length, 0);
});

test('scadenze RUNTS: nomine e statuto entro 30 giorni, solo per eventi recenti', () => {
  const cariche = [
    { id: 4, nome: 'Anna Finta', carica: 'Presidente', dal: '2027-02-10', al: null },
    { id: 5, nome: 'Bruno Finto', carica: 'Tesoriere', dal: '2020-01-01', al: '2027-02-20' },
    { id: 6, nome: 'Carla Finta', carica: 'Consigliera', dal: '2027-05-01', al: null }, // futura: ancora niente
  ];
  const verbali = [{ id: 9, numero: 3, data: '2027-02-15', modifica_statuto: 1, stato: 'approvato' }, { id: 10, numero: 4, data: '2027-02-16', modifica_statuto: 1, stato: 'bozza' }];
  const l = calcolaScadenze({ ente: ets, cariche, verbali }, new Set(), '2027-03-01').filter(s => s.chiave !== 'runts-rendiconto-2026-12-31');
  assert.deepEqual(chiavi(l), ['runts-carica-4-inizio-2027-02-10', 'runts-statuto-9', 'runts-carica-5-fine-2027-02-20']);
  assert.equal(l[0].data, '2027-03-12');
  const dopo = calcolaScadenze({ ente: ets, cariche, verbali }, new Set(['runts-statuto-9']), '2027-03-01');
  assert.ok(!chiavi(dopo).includes('runts-statuto-9'));
});

test('scadenze ASD: registro al 31 gennaio, certificati e tessere', () => {
  const sport = [{ id: 1, tipo: 'certificato', nome: 'Dario Finto', scadenza: '2027-02-01' }, { id: 2, tipo: 'tessera', nome: 'Elena Finta', scadenza: null }];
  const l = calcolaScadenze({ ente: asd, sport }, new Set(), '2027-01-05');
  assert.deepEqual(chiavi(l), ['rasd-2027', 'sport-1-2027-02-01']);
  assert.equal(calcolaScadenze({ ente: asd }, new Set(['rasd-2027']), '2027-01-05')[0].data, '2028-01-31');
  // scaduto e non fatto: resta, in ritardo
  assert.equal(calcolaScadenze({ ente: asd }, new Set(), '2027-03-01')[0].chiave, 'rasd-2027');
  // il certificato rinnovato ha una data nuova, quindi una chiave nuova
  assert.ok(!chiavi(calcolaScadenze({ ente: { tipo: 'ets' }, sport }, new Set(), '2027-01-05')).some(c => c.startsWith('sport')));
});

test('scadenze 5 per mille: 10 aprile, poi 30 settembre in ritardo, poi anno dopo', () => {
  const e = { ...ets, runts: 0, cinque_mille: 'da_chiedere' };
  const al = oggi => calcolaScadenze({ ente: e }, new Set(), oggi)[0];
  assert.equal(al('2027-03-01').data, '2027-04-10');
  assert.match(al('2027-05-01').cosa, /in ritardo/);
  assert.equal(al('2027-05-01').data, '2027-09-30');
  assert.equal(al('2027-10-01').data, '2028-04-10');
  assert.equal(calcolaScadenze({ ente: e }, new Set(['cinque-mille-2027']), '2027-03-01')[0].data, '2028-04-10');
  assert.match(calcolaScadenze({ ente: { ...asd, rasd: 0, cinque_mille: 'da_chiedere' } }, new Set(), '2027-03-01')[0].fonte.url, /agenziaentrate/);
  assert.equal(calcolaScadenze({ ente: { ...e, cinque_mille: 'elenco' } }, new Set(), '2027-03-01').length, 0);
});

test('scadenze: volontari senza polizza, quote da pagare, scadenze a mano', () => {
  const e = { ...ets, runts: 0 };
  const senza = calcolaScadenze({ ente: e, volontari_non_occasionali: 2, polizze: [] }, new Set(), '2027-03-01');
  assert.match(senza[0].cosa, /Nessuna polizza/);
  const scaduta = calcolaScadenze({ ente: e, volontari_non_occasionali: 2, polizze: [{ id: 1, compagnia: 'Finta Assicurazioni', scadenza: '2027-02-01' }] }, new Set(), '2027-03-01');
  assert.equal(scaduta.length, 2);
  const ok = calcolaScadenze({ ente: e, volontari_non_occasionali: 2, polizze: [{ id: 1, compagnia: 'Finta Assicurazioni', scadenza: '2027-12-31' }] }, new Set(['polizza-1-2027-12-31']), '2027-03-01');
  assert.equal(ok.length, 0);
  const q = calcolaScadenze({ ente: { tipo: 'informale' }, quote: { anno: 2027, scadenza: '2027-03-31', da_pagare: 3 }, altre: [{ id: 7, data: '2027-01-15', cosa: 'Festa sociale' }] }, new Set(), '2027-03-01');
  assert.deepEqual(chiavi(q), ['altra-7', 'quote-2027']);
  assert.match(q[1].cosa, /3 soci devono/);
});

test('strutture: fine accordo e ultimo giorno per la disdetta', () => {
  const s = calcolaScadenze({ ente: { tipo: 'asd' }, strutture: [{ id: 1, nome: 'Palestra comunale', controparte: 'Comune finto', scadenza: '2027-06-30', preavviso_giorni: 90 }, { id: 2, nome: 'Campo', scadenza: null }] }, new Set(), '2026-12-22');
  const st = s.filter(x => x.tipo === 'strutture');
  assert.equal(st.length, 2);
  assert.ok(st.some(x => x.data === '2027-06-30' && x.cosa.includes('Comune finto')));
  assert.ok(st.some(x => x.data === '2027-04-01' && x.chiave === 'struttura-1-2027-06-30-disdetta'));
});
test('moduli per tipo di ente', () => {
  assert.deepEqual(moduli({ tipo: 'informale' }), ['scadenze', 'posta', 'rubrica', 'libro', 'quote', 'organi', 'memoria', 'ente']);
  assert.ok(moduli({ tipo: 'ets_asd' }).includes('volontari') && moduli({ tipo: 'ets_asd' }).includes('sport'));
  assert.ok(!moduli({ tipo: 'asd' }).includes('volontari'));
});

test('CSV: punto e virgola di Excel, virgolette, date italiane, errori per riga', () => {
  const csv = '\uFEFFNome;Cognome;E-mail;Data di nascita;Ruolo\r\nAnna;Finta;ANNA@esempio.it;01/02/1990;socio\r\n"Bruno; detto ""Bru""";Finto;;;\r\n;;x@y.z;;\r\nCarla;Finta;non-email;;\r\nDario;Finto;;31/02/1990;\r\nElena;Finta;;;capo\r\n';
  const { persone, errori } = personeDaCsv(csv);
  assert.equal(persone.length, 2);
  assert.deepEqual(persone[0], { nome: 'Anna', cognome: 'Finta', email: 'anna@esempio.it', telefono: null, data_nascita: '1990-02-01', codice_fiscale: null, indirizzo: null, ruolo: 'socio' });
  assert.equal(persone[1].nome, 'Bruno; detto "Bru"');
  assert.equal(persone[1].ruolo, 'contatto');
  assert.deepEqual(errori, ['Riga 4: manca il nome.', 'Riga 5: email non valida.', 'Riga 6: data di nascita non valida.', 'Riga 7: ruolo "capo" sconosciuto (socio, volontario, tesserato, contatto).']);
  assert.match(personeDaCsv('email\na@esempio.it').errori[0], /colonna/);
});

import { validaProprieta, validaValori, chiaveRuolo } from './proprieta.js';
test('proprietà come Notion: tipi, opzioni con colori, valori controllati', () => {
  const p = validaProprieta({ nome: ' Squadra ', tipo: 'scelta', opzioni: [{ valore: 'Under 14', colore: 'blu' }, { valore: 'under 14', colore: 'rosso' }, { valore: 'Senior', colore: 'fucsia' }, { valore: '' }] });
  assert.deepEqual(p, { nome: 'Squadra', tipo: 'scelta', opzioni: [{ valore: 'Under 14', colore: 'blu' }, { valore: 'Senior', colore: 'grigio' }] });
  assert.throws(() => validaProprieta({ nome: 'X', tipo: 'formula' }), /Tipo/);
  assert.throws(() => validaProprieta({ nome: '', tipo: 'testo' }), /nome/);
  const prop = [{ id: 1, nome: 'Squadra', tipo: 'scelta', opzioni: p.opzioni }, { id: 2, nome: 'Taglia', tipo: 'scelte', opzioni: [{ valore: 'M' }, { valore: 'L' }] },
    { id: 3, nome: 'Altezza', tipo: 'numero' }, { id: 4, nome: 'Visita', tipo: 'data' }, { id: 5, nome: 'Privacy', tipo: 'spunta' }, { id: 6, nome: 'Sito', tipo: 'link' }];
  assert.deepEqual(validaValori(prop, { 1: 'Senior', 2: ['M', 'M'], 3: '1,72', 4: '2027-01-10', 5: false, 6: 'https://esempio.it', 99: 'sparisce' }), { 1: 'Senior', 2: ['M'], 3: 1.72, 4: '2027-01-10', 6: 'https://esempio.it' });
  assert.throws(() => validaValori(prop, { 1: 'Junior' }), /Squadra/);
  assert.throws(() => validaValori(prop, { 6: 'javascript:alert(1)' }), /Sito/);
  assert.throws(() => validaValori(prop, { 4: '2027-02-30' }), /Visita/);
  assert.equal(chiaveRuolo('Allenatore Under-14 è'), 'allenatore-under-14-e');
});

import { testoSollecito, linkWhatsapp, calendarioIcs } from './certificati.js';
test('solleciti e calendario .ics', () => {
  assert.match(testoSollecito({ nome: 'Carla', cosa: 'il certificato medico agonistico', scadenza: '2027-01-05', ente: 'Polisportiva Finta' }, '2026-12-22'), /^Ciao Carla, scade il 05\/01\/2027 il certificato/);
  assert.match(testoSollecito({ nome: 'Carla', cosa: 'x', scadenza: '2026-12-01', ente: 'E' }, '2026-12-22'), /è scaduto.*Finché/);
  assert.equal(linkWhatsapp('333 123 4567', 'ciao a te'), 'https://wa.me/393331234567?text=ciao%20a%20te');
  assert.equal(linkWhatsapp('+33 6 12 34 56 78', 'x'), 'https://wa.me/33612345678?text=x');
  assert.equal(linkWhatsapp('', 'x'), null);
  const c = calendarioIcs('Circolo, Finto', [{ chiave: 'rasd-2027', data: '2027-01-31', cosa: 'Registro; attività sportive', fonte: { url: 'https://esempio.it' } }], new Date('2026-12-22T10:00:00Z'));
  assert.match(c, /DTSTART;VALUE=DATE:20270131\r\nDTEND;VALUE=DATE:20270201/);
  assert.match(c, /SUMMARY:Registro\\; attività sportive/);
  assert.match(c, /X-WR-CALNAME:Scadenze Circolo\\, Finto/);
  assert.ok(c.split('\r\n').every(r => r.length <= 75));
});

test('CSV scaricato: un testo che comincia come una formula resta testo', () => {
  const r = leggiCsv(scriviCsv([['Nome', 'Indirizzo'], ['=1+1', '+39'], ['@x', ' -2'], ['Anna; "Finta"', 'Via A-B = 1'], [12, null]]));
  assert.deepEqual(r, [['Nome', 'Indirizzo'], ["'=1+1", "'+39"], ["'@x", "' -2"], ['Anna; "Finta"', 'Via A-B = 1'], ['12', '']]);
});
