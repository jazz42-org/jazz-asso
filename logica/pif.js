// PIF (Partner Information Form) per chi partecipa a progetti europei, come in JazzGrant (server/brain/pif.mjs).
// Non esiste un modello ufficiale: le sezioni ricalcano quelle più comuni. Le persone si scrivono solo per ruolo, mai per nome, tranne i referenti a mano.
export const MANCA = '[TO COMPLETE]';
export const SEZIONI = [
  { chiave: 'ente', it: "Dati dell'ente", en: 'Organisation details', guida: 'Nome legale, indirizzo, sito, OID e PIC.' },
  { chiave: 'profilo', it: "Profilo dell'ente", en: 'Organisation profile', guida: 'Ente pubblico o no, non profit, dimensioni, anno di nascita.', ai: 'Type of organisation: public body or not, non-profit or not, year of foundation, size (staff, volunteers, members).' },
  { chiave: 'presentazione', it: 'Presentazione e missione', en: 'Background and mission', guida: 'Chi siete e perché esistete, in poche frasi.', ai: 'Short presentation and mission of the organisation.' },
  { chiave: 'attivita', it: 'Attività e destinatari', en: 'Activities and target groups', guida: 'Cosa fate di solito e per chi.', ai: 'Regular activities and the target groups (ages, profiles).' },
  { chiave: 'competenze', it: 'Competenze', en: 'Skills and expertise', guida: 'Cosa sapete fare che serve a un consorzio.', ai: 'Skills, methods and expertise useful to a consortium.' },
  { chiave: 'persone', it: 'Persone chiave', en: 'Key staff', guida: 'Ruoli e competenze, mai nomi.', ai: 'Key staff: roles and competences only, one line per role, never names of people.' },
  { chiave: 'progetti', it: 'Esperienza in progetti UE', en: 'Experience in EU projects', guida: 'Programma, anno, numero, ruolo, titolo.', ai: 'Past EU projects, one line each: programme, year, reference, role, title. Only if a source says it was funded or carried out; otherwise [TO COMPLETE].' },
  { chiave: 'partner', it: 'Partner e reti', en: 'Usual partners and networks', guida: 'Con chi lavorate spesso, reti di cui fate parte.', ai: 'Organisations it has worked with (name and country) and networks it belongs to.' },
  { chiave: 'contributo', it: 'Ruolo in un progetto', en: 'What we can bring to a project', guida: 'Temi e ruolo possibile.', ai: 'Topics of interest and the role it can take in a partnership, based only on documented experience.' },
  { chiave: 'referenti', it: 'Rappresentante legale e referente', en: 'Legal representative and contact person', guida: 'Nome, ruolo, email e telefono: si scrivono a mano.' },
];
const TIPI = { informale: 'Informal group', ets: 'Non-profit association (Third Sector)', asd: 'Amateur sports association', ets_asd: 'Non-profit sports association (Third Sector)' };

// Le parti che non passano dall'AI: dall'anagrafica dell'ente (dati: { indirizzo, sito, oid, pic } in opzioni.pif).
export function sezioniFisse(org, dati = {}, lingua = 'en') {
  const it = lingua === 'it', riga = (i, e, v) => `${it ? i : e}: ${v || MANCA}`;
  const persona = (i, e) => [it ? i : e, riga('Nome', 'Name'), riga('Ruolo', 'Position'), riga('Email', 'Email'), riga('Telefono', 'Phone')].join('\n');
  return {
    ente: [riga('Nome legale', 'Legal name', org.nome), riga('Tipo', 'Type', it ? null : TIPI[org.tipo]), riga('Indirizzo', 'Address', dati.indirizzo), riga('Città', 'City', org.citta),
      riga('Paese', 'Country', it ? 'Italia' : 'Italy'), riga('Sito', 'Website', dati.sito), riga('OID', 'OID', dati.oid), riga('PIC', 'PIC', dati.pic)].join('\n'),
    referenti: [persona('Rappresentante legale', 'Legal representative'), persona('Referente per i progetti', 'Contact person')].join('\n\n'),
  };
}
export const validaOid = v => !v || /^E\d{8}$/.test(v);
export const validaPic = v => !v || /^\d{9}$/.test(v);
// La risposta dell'AI: solo le sezioni con "ai", testo pulito, segnaposto se vuoto.
export function sezioniDaAi(j) {
  const out = {};
  for (const s of SEZIONI.filter(x => x.ai)) out[s.chiave] = String(j?.[s.chiave] ?? '').trim().slice(0, 6000) || MANCA;
  return out;
}
