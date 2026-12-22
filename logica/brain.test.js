import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pezzi, migliori, parole } from './brain.js';
import { sezioniFisse, sezioniDaAi, validaOid, validaPic, MANCA, SEZIONI } from './pif.js';
test('brain: pezzi e ricerca per parole', () => {
  assert.deepEqual(parole('Qual è la quota annuale?'), ['qual', 'quota', 'annuale']);
  const lungo = 'Primo paragrafo. '.repeat(80) + '\n\n' + 'Secondo. '.repeat(50);
  const p = pezzi(lungo, 1200);
  assert.ok(p.length >= 2 && p.every(x => x.length <= 1200));
  const docs = [{ id: 1, nome: 'statuto.pdf', testo: 'Art. 5. La quota associativa annuale è stabilita dal consiglio direttivo.' },
    { id: 2, nome: 'verbale.docx', testo: 'Il concerto di gennaio si terrà in sede.' }, { id: 3, nome: 'vuoto.txt', testo: '' }];
  const m = migliori(docs, 'chi decide la quota annuale?');
  assert.equal(m[0].id, 1); assert.equal(m.length, 1);
  assert.deepEqual(migliori(docs, 'il di la'), []);
});
test('PIF: parti fisse, controllo OID e PIC, risposta AI pulita', () => {
  const f = sezioniFisse({ nome: 'Circolo Finto', tipo: 'ets', citta: 'Città Finta' }, { sito: 'https://esempio.it', oid: 'E12345678' });
  assert.match(f.ente, /Legal name: Circolo Finto\nType: Non-profit association/); assert.match(f.ente, /OID: E12345678\nPIC: \[TO COMPLETE\]/);
  assert.match(sezioniFisse({ nome: 'X' }, {}, 'it').referenti, /^Rappresentante legale\nNome: \[TO COMPLETE\]/);
  assert.ok(validaOid('E12345678') && !validaOid('12345678') && validaPic('123456789') && !validaPic('12345'));
  const s = sezioniDaAi({ profilo: ' Non-profit, 2015. ', inventata: 'x' });
  assert.equal(s.profilo, 'Non-profit, 2015.'); assert.equal(s.presentazione, MANCA); assert.ok(!('inventata' in s) && !('ente' in s));
  assert.equal(SEZIONI.filter(x => x.ai).length, Object.keys(s).length);
});
