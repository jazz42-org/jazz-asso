// Importazione della rubrica da CSV (anche salvato da Excel con il punto e virgola).
import { valida } from './date.js';

const CAMPI = {
  nome: ['nome', 'first name', 'firstname'],
  cognome: ['cognome', 'last name', 'lastname', 'surname'],
  email: ['email', 'e-mail', 'mail', 'posta elettronica'],
  telefono: ['telefono', 'cellulare', 'tel', 'phone', 'mobile'],
  data_nascita: ['data di nascita', 'data nascita', 'nascita', 'data_nascita', 'birthday'],
  codice_fiscale: ['codice fiscale', 'cf', 'codice_fiscale'],
  indirizzo: ['indirizzo', 'residenza', 'address'],
  ruolo: ['ruolo', 'tipo', 'role'],
};
export const RUOLI = ['socio', 'volontario', 'tesserato', 'contatto'];

export function leggiCsv(testo) {
  testo = String(testo || '').replace(/^\uFEFF/, '');
  const prima = testo.split(/\r?\n/, 1)[0];
  const sep = (prima.match(/;/g) || []).length > (prima.match(/,/g) || []).length ? ';' : ',';
  const righe = []; let riga = [], campo = '', virgolette = false;
  for (let i = 0; i < testo.length; i++) {
    const c = testo[i];
    if (virgolette) {
      if (c === '"' && testo[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') virgolette = false;
      else campo += c;
    } else if (c === '"') virgolette = true;
    else if (c === sep) { riga.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && testo[i + 1] === '\n') i++; riga.push(campo); righe.push(riga); riga = []; campo = ''; }
    else campo += c;
  }
  if (campo || riga.length) { riga.push(campo); righe.push(riga); }
  return righe.filter(r => r.some(x => x.trim()));
}

// Per Excel in italiano: punto e virgola, tutto tra virgolette. Un testo che comincia come una formula riceve un apostrofo davanti, così il foglio non la esegue.
export const scriviCsv = righe => righe.map(r => r.map(x => `"${String(x ?? '').replace(/^(?=\s*[=+\-@\t\r])/, "'").replace(/"/g, '""')}"`).join(';')).join('\r\n');

// 01/02/1990 o 1990-02-01 → 1990-02-01
const data = s => {
  s = s.trim(); if (!s) return null;
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  const d = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : s;
  return valida(d) ? d : undefined;
};

// Restituisce le persone pronte da salvare e gli errori riga per riga (numero di riga del file).
export function personeDaCsv(testo) {
  const [testa, ...corpo] = leggiCsv(testo);
  if (!testa) return { persone: [], errori: ['Il file è vuoto.'] };
  const indice = {};
  testa.forEach((h, i) => { const k = Object.keys(CAMPI).find(c => CAMPI[c].includes(h.trim().toLowerCase())); if (k && !(k in indice)) indice[k] = i; });
  if (!('nome' in indice) && !('cognome' in indice)) return { persone: [], errori: ['Manca una colonna "nome" o "cognome".'] };
  const persone = [], errori = [];
  corpo.forEach((r, i) => {
    const v = k => (k in indice ? (r[indice[k]] || '').trim() : '');
    const n = i + 2, p = { nome: v('nome'), cognome: v('cognome'), email: v('email').toLowerCase() || null, telefono: v('telefono') || null,
      data_nascita: data(v('data_nascita')), codice_fiscale: v('codice_fiscale').toUpperCase() || null, indirizzo: v('indirizzo') || null,
      ruolo: v('ruolo').toLowerCase() || 'contatto' };
    if (!p.nome && !p.cognome) return errori.push(`Riga ${n}: manca il nome.`);
    if (p.data_nascita === undefined) return errori.push(`Riga ${n}: data di nascita non valida.`);
    if (p.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) return errori.push(`Riga ${n}: email non valida.`);
    if (!RUOLI.includes(p.ruolo)) return errori.push(`Riga ${n}: ruolo "${p.ruolo}" sconosciuto (${RUOLI.join(', ')}).`);
    persone.push(p);
  });
  return { persone, errori };
}
