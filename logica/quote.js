// Quote associative: importi in centesimi, ricevute numerate per anno, mai riusate.
import { valida } from './date.js';
import { sociNellAnno, Errore } from './libro.js';

export const METODI = ['contanti', 'bonifico', 'carta', 'altro'];
export const SOGLIA_CONTANTI = 100000; // 1.000,00 €: art. 25 c.5 L. 133/1999, per ASD e SSD

// "12,50", "1.250,00" e "12.50" valgono tutti come importi in euro.
export const centesimi = v => {
  const s = String(v ?? '').trim().replace(/\s|€/g, '');
  const n = Math.round(Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s) * 100);
  return Number.isFinite(n) ? n : NaN;
};

export function validaPagamento({ anno, importo_cent, data, metodo }) {
  if (!Number.isInteger(anno) || anno < 1900 || anno > 2200) throw new Errore('Anno non valido.');
  if (!Number.isInteger(importo_cent) || importo_cent <= 0) throw new Errore("L'importo deve essere maggiore di zero.");
  if (!valida(data)) throw new Errore('Data del pagamento non valida.');
  if (!METODI.includes(metodo)) throw new Errore('Metodo di pagamento non valido.');
}

// Il numero di ricevuta conta anche le annullate: un numero dato non torna mai.
export const prossimaRicevuta = (pagamenti, anno) => pagamenti.filter(p => p.anno === anno).reduce((m, p) => Math.max(m, p.ricevuta), 0) + 1;

// Per le ASD e SSD i pagamenti da 1.000 € in su vanno tracciati.
export const avvisoContanti = (ente, importoCent, metodo) =>
  ente.asd && metodo === 'contanti' && importoCent >= SOGLIA_CONTANTI
    ? 'Per ASD e SSD gli incassi da 1.000 € in su vanno fatti con strumenti tracciabili (art. 25 c.5 L. 133/1999).' : null;

// Chi deve la quota dell'anno e quanto ha versato. Le ricevute annullate non contano.
export function statoQuote(libro, pagamenti, anno, dovutoCent) {
  const versato = new Map();
  for (const p of pagamenti) if (p.anno === anno && !p.annullata) versato.set(p.persona_id, (versato.get(p.persona_id) || 0) + p.importo_cent);
  // Chi esce e rientra nello stesso anno ha due voci nel libro ma una quota sola: vale l'ultima voce.
  const perPersona = new Map(sociNellAnno(libro, anno).map(v => [v.persona_id, v]));
  const righe = [...perPersona.values()].sort((x, y) => x.numero - y.numero).map(v => {
    const pagato = versato.get(v.persona_id) || 0;
    return { persona_id: v.persona_id, numero: v.numero, pagato_cent: pagato, in_regola: dovutoCent ? pagato >= dovutoCent : pagato > 0 };
  });
  return { anno, dovuto_cent: dovutoCent || null, righe, in_regola: righe.filter(r => r.in_regola).length, da_pagare: righe.filter(r => !r.in_regola).length };
}
