// Pezzi comuni del server: risposte JSON, controlli sui dati in ingresso, registro delle rotte.
import { Errore } from '../logica/libro.js';
import { valida } from '../logica/date.js';
export { Errore };

export const json = (dati, stato = 200, headers = {}) => new Response(JSON.stringify(dati), { status: stato, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

// --- Controlli sui dati che arrivano dal browser ---
export const testo = (v, nome, { max = 200, obbligatorio = false } = {}) => {
  const s = String(v ?? '').trim();
  if (obbligatorio && !s) throw new Errore(`Manca: ${nome}.`);
  if (s.length > max) throw new Errore(`${nome}: al massimo ${max} caratteri.`);
  return s || null;
};
export const data = (v, nome, obbligatoria = false) => {
  if (!v) { if (obbligatoria) throw new Errore(`Manca la data: ${nome}.`); return null; }
  if (!valida(v)) throw new Errore(`Data non valida: ${nome}.`);
  return v;
};
export const scelta = (v, elenco, nome) => { if (!elenco.includes(v)) throw new Errore(`${nome} non valido.`); return v; };
export const id = v => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw new Errore('Identificativo non valido.'); return n; };

// Registro delle rotte: ogni file in worker/rotte/ aggiunge le sue.
export const rotte = [];
// opz.file: la rotta riceve un file (corpo grezzo) invece di JSON.
export const rotta = (metodo, schema, livello, f, opz = {}) => rotte.push({ metodo, re: new RegExp('^' + schema.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), livello, f, ...opz });
