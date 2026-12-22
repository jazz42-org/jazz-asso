// Lo scadenzario: tutte le regole in un posto solo, ognuna con la sua fonte ufficiale.
// Ogni scadenza ha una chiave stabile: segnarla come fatta fa comparire la successiva.
import { CERTIFICATI } from './certificati.js';
import { piuGiorni, anno } from './date.js';
import { profilo } from './ente.js';

const NORMATTIVA = 'https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:';
export const FONTI = {
  runts_rendiconto: { testo: 'art. 48 c.3 D.Lgs. 117/2017', url: NORMATTIVA + '2017-07-03;117~art48' },
  runts_modifiche: { testo: 'art. 48 c.2 D.Lgs. 117/2017', url: NORMATTIVA + '2017-07-03;117~art48' },
  rasd: { testo: 'art. 6 D.Lgs. 39/2021 e Regolamento RASD art. 7', url: NORMATTIVA + '2021-02-28;39~art6' },
  cinque_mille_ets: { testo: 'Ministero del Lavoro, 5 per mille', url: 'https://www.lavoro.gov.it/temi-e-priorita/terzo-settore-e-responsabilita-sociale-delle-imprese/focus/cinque-mille/pagine/anno-2026' },
  cinque_mille_asd: { testo: 'Agenzia delle Entrate, 5 per mille ASD', url: 'https://www.agenziaentrate.gov.it/portale/contributo-del-5-per-mille-anno-2026/associazioni-sportive-dilettantistiche' },
  assicurazione: { testo: 'art. 18 D.Lgs. 117/2017', url: NORMATTIVA + '2017-07-03;117~art18' },
};

const RENDICONTO_GIORNI = 180, MODIFICHE_GIORNI = 30, STORIA_GIORNI = 365;

// Prima occorrenza non fatta tra quelle candidate (in ordine di data).
const primaAperta = (candidati, fatte) => candidati.find(c => !fatte.has(c.chiave));

// Ultima chiusura dell'esercizio prima di oggi; chiusura in formato MM-DD, di solito 12-31.
function ultimaChiusura(chiusura, oggi) {
  const a = anno(oggi), c = `${a}-${chiusura}`;
  return c < oggi ? c : `${a - 1}-${chiusura}`;
}
const unAnnoDopo = d => `${anno(d) + 1}${d.slice(4)}`;

/**
 * dati: { ente, cariche, verbali, sport, polizze, volontari_non_occasionali, quote, altre }
 * fatte: chiavi già chiuse. Restituisce le scadenze aperte, in ordine di data.
 */
export function calcolaScadenze(dati, fatte = new Set(), oggi) {
  const { ente } = dati, { ets, asd } = profilo(ente), out = [];
  const metti = (s, fonte) => out.push({ ...s, fonte: fonte && FONTI[fonte] });

  if (ets && ente.runts) {
    const c = ultimaChiusura(ente.chiusura || '12-31', oggi);
    const occ = d => ({ chiave: `runts-rendiconto-${d}`, data: piuGiorni(d, RENDICONTO_GIORNI), cosa: `Deposito al RUNTS del rendiconto dell'esercizio chiuso il ${d.split('-').reverse().join('/')}`, tipo: 'runts' });
    const s = primaAperta([occ(c), occ(unAnnoDopo(c))], fatte); if (s) metti(s, 'runts_rendiconto');

    // Ogni nomina, cessazione o modifica dello statuto va depositata entro 30 giorni.
    const eventi = [
      ...(dati.cariche || []).flatMap(k => [
        { chiave: `runts-carica-${k.id}-inizio-${k.dal}`, d: k.dal, cosa: `Deposito al RUNTS della nomina: ${k.nome}, ${k.carica}` },
        ...(k.al ? [{ chiave: `runts-carica-${k.id}-fine-${k.al}`, d: k.al, cosa: `Deposito al RUNTS della fine carica: ${k.nome}, ${k.carica}` }] : [])]),
      ...(dati.verbali || []).filter(v => v.modifica_statuto && v.stato === 'approvato')
        .map(v => ({ chiave: `runts-statuto-${v.id}`, d: v.data, cosa: `Deposito al RUNTS dello statuto modificato (verbale n. ${v.numero})` })),
    ];
    for (const e of eventi) if (e.d && e.d <= oggi && piuGiorni(e.d, STORIA_GIORNI) >= oggi && !fatte.has(e.chiave))
      metti({ chiave: e.chiave, data: piuGiorni(e.d, MODIFICHE_GIORNI), cosa: e.cosa, tipo: 'runts' }, 'runts_modifiche');
  }

  if (asd && ente.rasd) {
    const a = anno(oggi);
    const occ = y => ({ chiave: `rasd-${y}`, data: `${y}-01-31`, cosa: `Aggiornamento del Registro attività sportive (dati e attività del ${y - 1})`, tipo: 'rasd' });
    const s = primaAperta([occ(a), occ(a + 1)], fatte); if (s) metti(s, 'rasd');
  }

  if (ente.cinque_mille === 'da_chiedere' && (ets || asd)) {
    const a = anno(oggi), fonte = ets ? 'cinque_mille_ets' : 'cinque_mille_asd';
    const cosa = ets ? 'Accreditamento al 5 per mille nella pratica RUNTS, con IBAN' : "Domanda del 5 per mille all'Agenzia delle Entrate";
    // Entro il 10 aprile; fino al 30 settembre si può ancora, con 250 € di sanzione; dopo, si passa all'anno dopo.
    const y = fatte.has(`cinque-mille-${a}`) || `${a}-09-30` < oggi ? a + 1 : a;
    const ritardo = `${y}-04-10` < oggi;
    metti({ chiave: `cinque-mille-${y}`, data: ritardo ? `${y}-09-30` : `${y}-04-10`, cosa: ritardo ? `${cosa}: in ritardo, con 250 € di sanzione` : cosa, tipo: 'cinque_mille' }, fonte);
  }

  const persona = d => ({ id: d.persona_id, nome: d.nome, email: d.email, telefono: d.telefono });
  if (asd) for (const d of dati.sport || []) if (d.scadenza) {
    const chiave = `sport-${d.id}-${d.scadenza}`;
    const cosa = d.tipo === 'tessera' ? `la tessera${d.ente ? ' ' + d.ente : ''}` : `il certificato medico${CERTIFICATI[d.categoria] ? ' ' + CERTIFICATI[d.categoria].nome.toLowerCase() : ''}`;
    if (!fatte.has(chiave)) metti({ chiave, data: d.scadenza, cosa: `${cosa[3].toUpperCase()}${cosa.slice(4)} di ${d.nome}`, tipo: 'sport', sollecito: { cosa, persona: persona(d) } });
  }

  // Strutture: fine dell'accordo e, se c'è un preavviso, l'ultimo giorno per dare disdetta (o chiedere il rinnovo).
  for (const s of dati.strutture || []) if (s.scadenza) {
    const chiave = `struttura-${s.id}-${s.scadenza}`;
    if (fatte.has(chiave)) continue;
    metti({ chiave, data: s.scadenza, cosa: `Finisce l'accordo per ${s.nome}${s.controparte ? ` con ${s.controparte}` : ''}`, tipo: 'strutture' });
    if (s.preavviso_giorni) metti({ chiave: `${chiave}-disdetta`, data: piuGiorni(s.scadenza, -s.preavviso_giorni), cosa: `Ultimo giorno per disdire o rinnovare ${s.nome} (preavviso di ${s.preavviso_giorni} giorni)`, tipo: 'strutture' });
  }

  // Tessera dell'associazione e documento d'identità scritti nella scheda della persona.
  for (const p of dati.persone || []) for (const [campo, cosa] of [['tessera_scadenza', 'la tessera dell\'associazione'], ['doc_scadenza', 'il documento d\'identità']]) if (p[campo]) {
    const chiave = `persona-${p.id}-${campo}-${p[campo]}`;
    if (!fatte.has(chiave)) metti({ chiave, data: p[campo], cosa: `${cosa[3].toUpperCase()}${cosa.slice(4)} di ${p.nome}`, tipo: 'persone', sollecito: { cosa, persona: persona({ ...p, persona_id: p.id }) } });
  }

  if (ets) {
    for (const p of dati.polizze || []) if (p.scadenza) {
      const chiave = `polizza-${p.id}-${p.scadenza}`;
      if (!fatte.has(chiave)) metti({ chiave, data: p.scadenza, cosa: `Rinnovo della polizza volontari ${p.compagnia}`, tipo: 'volontari' }, 'assicurazione');
    }
    const coperti = (dati.polizze || []).some(p => !p.scadenza || p.scadenza >= oggi);
    if ((dati.volontari_non_occasionali || 0) > 0 && !coperti)
      metti({ chiave: `polizza-mancante-${oggi}`, data: oggi, cosa: 'Nessuna polizza attiva per i volontari: è obbligatoria', tipo: 'volontari', avviso: true }, 'assicurazione');
  }

  const q = dati.quote;
  if (q?.scadenza && q.da_pagare > 0) {
    const chiave = `quote-${q.anno}`;
    if (!fatte.has(chiave)) metti({ chiave, data: q.scadenza, cosa: `Quote ${q.anno}: ${q.da_pagare} ${q.da_pagare === 1 ? 'socio deve' : 'soci devono'} ancora pagare`, tipo: 'quote' });
  }

  for (const a of dati.altre || []) {
    const chiave = `altra-${a.id}`;
    if (!fatte.has(chiave)) metti({ chiave, data: a.data, cosa: a.cosa, tipo: 'altro', id: a.id });
  }

  return out.sort((x, y) => x.data.localeCompare(y.data) || x.cosa.localeCompare(y.cosa));
}
