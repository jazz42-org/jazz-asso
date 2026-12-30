// Libro soci (art. 15 D.Lgs. 117/2017): numero progressivo mai riusato, lo storico non si cancella.
import { valida } from './date.js';

export class Errore extends Error { constructor(m, stato = 400) { super(m); this.stato = stato; } }
// Quello che si può mostrare a chi usa l'app: i nostri messaggi sì, gli errori interni solo nel registro del server.
export const mostrabile = e => { if (e instanceof Errore || Number.isInteger(e?.stato)) return e.message; console.error(e); return 'Errore del server: riprova tra poco.'; };

const attiva = v => !v.recesso;

// Nuova voce: una persona può avere una sola voce aperta; se rientra dopo un recesso prende un numero nuovo.
export function ammetti(libro, personaId, data) {
  if (!valida(data)) throw new Errore('Data di ammissione non valida.');
  if (libro.some(v => v.persona_id === personaId && attiva(v))) throw new Errore('Questa persona è già socia.');
  const numero = libro.reduce((m, v) => Math.max(m, v.numero), 0) + 1;
  return { persona_id: personaId, numero, ammissione: data, recesso: null, motivo: null };
}

export function recedi(voce, data, motivo = '') {
  if (!voce) throw new Errore('Voce del libro soci non trovata.', 404);
  if (!attiva(voce)) throw new Errore('Il recesso è già registrato.');
  if (!valida(data)) throw new Errore('Data di recesso non valida.');
  if (data < voce.ammissione) throw new Errore("Il recesso non può essere prima dell'ammissione.");
  return { ...voce, recesso: data, motivo: String(motivo || '').trim() || null };
}

// Soci in carica in un giorno: ammessi entro quel giorno e non ancora usciti.
export const sociAl = (libro, data) => libro.filter(v => v.ammissione <= data && (!v.recesso || v.recesso > data));

// Soci che devono la quota di un anno: in carica almeno un giorno di quell'anno.
export const sociNellAnno = (libro, a) => libro.filter(v => v.ammissione <= `${a}-12-31` && (!v.recesso || v.recesso >= `${a}-01-01`));
