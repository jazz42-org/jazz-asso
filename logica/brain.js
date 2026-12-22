// Brain dell'associazione: i testi dei documenti divisi in pezzi, i pezzi più vicini a una domanda, senza servizi esterni.
// shortcut: punteggio per parole (non semantico); con migliaia di documenti conviene un indice (Vectorize o FTS5).
const VUOTE = new Set('il lo la i gli le un una uno di da in con su per tra fra e o a al allo alla ai agli alle del dello della dei degli delle nel nello nella nei negli nelle che chi come cosa quando dove è sono ha hanno non si ci the of and to in for is'.split(' '));
export const parole = t => [...new Set(String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]{3,}/g) || [])].filter(w => !VUOTE.has(w));

// Pezzi di circa n caratteri, tagliati a fine paragrafo o frase quando si può.
export function pezzi(testo, n = 1200) {
  const t = String(testo || '').replace(/\r/g, '').trim(), out = [];
  for (let i = 0; i < t.length;) {
    let fine = Math.min(i + n, t.length);
    if (fine < t.length) { const p = t.lastIndexOf('\n\n', fine), f = t.lastIndexOf('. ', fine); fine = p > i + n / 2 ? p : f > i + n / 2 ? f + 1 : fine; }
    out.push(t.slice(i, fine).trim()); i = fine;
  }
  return out.filter(Boolean);
}

// I k pezzi migliori tra tutti i documenti: conta le parole della domanda, premia quelle rare e il titolo.
export function migliori(documenti, domanda, k = 8) {
  const q = parole(domanda);
  if (!q.length) return [];
  const tutti = documenti.flatMap(d => pezzi(d.testo).map((testo, i) => ({ ...d, testo, pezzo: i, p: parole(testo + ' ' + (d.nome || '')) })));
  const quanti = Object.fromEntries(q.map(w => [w, tutti.filter(x => x.p.includes(w)).length]));
  return tutti.map(x => ({ ...x, punti: q.reduce((s, w) => s + (x.p.includes(w) ? Math.log(1 + tutti.length / quanti[w]) : 0), 0) + (parole(x.nome).some(w => q.includes(w)) ? 0.5 : 0) }))
    .filter(x => x.punti > 0).sort((a, b) => b.punti - a.punti).slice(0, k).map(({ p, ...x }) => x);
}
