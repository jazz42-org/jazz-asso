// Certificati medici sportivi, solleciti di rinnovo e calendario .ics.
// Fonti: i decreti indicati in "norma", controllati il 2026-12-22 su federazioni, regioni e Gazzetta Ufficiale. Non è una consulenza: in caso di dubbio decide il medico dello sport.
export const CERTIFICATI = {
  non_agonistico: { nome: 'Non agonistico', norma: 'DM 24 aprile 2013 e linee guida DM 8 agosto 2014', aiuto: 'Attività sportiva organizzata non agonistica: tesserati che non gareggiano, allievi dei corsi.' },
  agonistico: { nome: 'Agonistico', norma: 'DM 18 febbraio 1982', aiuto: 'Chi gareggia nelle federazioni o negli enti di promozione. Lo rilascia il medico dello sport.' },
  elevato_impegno: { nome: 'Elevato impegno cardiovascolare', norma: 'DM 24 aprile 2013, art. 4', aiuto: 'Manifestazioni non agonistiche ma molto faticose, per esempio granfondo e maratone.' },
  agonistico_disabili: { nome: 'Agonistico per atleti con disabilità', norma: 'DM 4 marzo 1993 (GU n. 64 del 18 marzo 1993)', aiuto: 'Idoneità agonistica con protocolli dedicati.' },
};

const dataIt = d => d.split('-').reverse().join('/');

// Il testo del sollecito: corto, da mandare per email o WhatsApp dal telefono di chi lo invia.
export function testoSollecito({ nome, cosa, scadenza, ente }, oggi) {
  const scaduto = scadenza < oggi;
  return `Ciao ${nome || ''}`.trim() + `, ${scaduto ? 'è scaduto' : 'scade'} il ${dataIt(scadenza)} ${cosa}. ` +
    `${scaduto ? 'Finché non lo rinnovi non puoi partecipare alle attività.' : 'Ricordati di rinnovarlo in tempo.'} Quando ce l'hai, mandalo a ${ente}. Grazie!`;
}

// Link "manda con WhatsApp": solo cifre, prefisso italiano se manca.
export function linkWhatsapp(telefono, testo) {
  let n = String(telefono || '').replace(/[^\d+]/g, '');
  if (!n) return null;
  n = n.startsWith('+') ? n.slice(1) : n.startsWith('00') ? n.slice(2) : n.length <= 10 ? '39' + n : n;
  return `https://wa.me/${n}?text=${encodeURIComponent(testo)}`;
}

// Calendario .ics (RFC 5545): un evento di un giorno per scadenza.
const ics = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const piega = r => { const out = []; let s = r; while (s.length > 74) { out.push(s.slice(0, 74)); s = ' ' + s.slice(74); } out.push(s); return out.join('\r\n'); };
export function calendarioIcs(nome, scadenze, adesso = new Date()) {
  const stamp = adesso.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const righe = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Jazz42//JazzAsso//IT', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${ics(`Scadenze ${nome}`)}`];
  for (const s of scadenze) {
    const d = s.data.replace(/-/g, ''), fine = new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6) + 1)).toISOString().slice(0, 10).replace(/-/g, '');
    righe.push('BEGIN:VEVENT', `UID:${ics(s.chiave)}@jazzasso`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${fine}`, `SUMMARY:${ics(s.cosa)}`,
      ...(s.fonte?.url ? [`URL:${s.fonte.url}`] : []), 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${ics(s.cosa)}`, 'TRIGGER:-P7D', 'END:VALARM', 'END:VEVENT');
  }
  righe.push('END:VCALENDAR');
  return righe.map(piega).join('\r\n') + '\r\n';
}

// Strutture usate per lo sport: che rapporto c'è con chi dà il posto.
export const STRUTTURE = { affitto: 'Affitto o locazione', concessione: 'Concessione (di solito comunale)', convenzione: 'Convenzione con una scuola o un ente', comodato: 'Comodato gratuito', licenza: "Licenza d'uso a ore", altro: 'Altro accordo' };
export const PERIODI = { ora: "all'ora", mese: 'al mese', anno: "all'anno", stagione: 'a stagione', una_tantum: 'una tantum' };
