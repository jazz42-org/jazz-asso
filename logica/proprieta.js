// Proprietà a scelta come in Notion: ogni ente aggiunge le sue colonne a rubrica e libro soci.
import { valida } from './date.js';
import { Errore } from './libro.js';

export const TIPI_PROPRIETA = { testo: 'Testo', numero: 'Numero', data: 'Data', scelta: 'Scelta', scelte: 'Più scelte', spunta: 'Spunta', email: 'Email', telefono: 'Telefono', link: 'Link' };
// Gli stessi nomi di colore di Notion; i valori veri stanno nel CSS, chiaro e scuro.
export const COLORI = ['grigio', 'marrone', 'arancio', 'giallo', 'verde', 'blu', 'viola', 'rosa', 'rosso'];
export const RUOLI_FISSI = ['volontario', 'tesserato', 'contatto'];

const pulito = (v, max) => String(v ?? '').trim().slice(0, max);

export function validaProprieta({ nome, tipo, opzioni = [] }) {
  nome = pulito(nome, 60);
  if (!nome) throw new Errore('Dai un nome alla proprietà.');
  if (!TIPI_PROPRIETA[tipo]) throw new Errore('Tipo di proprietà non valido.');
  let o = [];
  if (tipo === 'scelta' || tipo === 'scelte') {
    if (!Array.isArray(opzioni)) throw new Errore('Opzioni non valide.');
    const viste = new Set();
    o = opzioni.map(x => ({ valore: pulito(x?.valore, 60), colore: COLORI.includes(x?.colore) ? x.colore : 'grigio' }))
      .filter(x => x.valore && !viste.has(x.valore.toLowerCase()) && viste.add(x.valore.toLowerCase()));
    if (o.length > 100) throw new Errore('Al massimo 100 opzioni.');
  }
  return { nome, tipo, opzioni: o };
}

// Tiene solo i valori delle proprietà che esistono, ognuno controllato secondo il suo tipo. Un valore vuoto si toglie.
export function validaValori(proprieta, extra = {}) {
  const out = {};
  for (const p of proprieta) {
    const v = extra?.[p.id] ?? extra?.[String(p.id)];
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) continue;
    const valori = new Set((p.opzioni || []).map(o => o.valore));
    const errore = () => { throw new Errore(`Valore non valido per «${p.nome}».`); };
    switch (p.tipo) {
      case 'testo': out[p.id] = pulito(v, 2000); break;
      case 'numero': { const n = Number(String(v).replace(',', '.')); if (!Number.isFinite(n)) errore(); out[p.id] = n; break; }
      case 'data': if (!valida(v)) errore(); out[p.id] = v; break;
      case 'scelta': if (!valori.has(v)) errore(); out[p.id] = v; break;
      case 'scelte': { if (!Array.isArray(v) || v.some(x => !valori.has(x))) errore(); out[p.id] = [...new Set(v)]; break; }
      case 'spunta': if (v === true || v === 1 || v === 'true') out[p.id] = true; break;
      case 'email': { const e = pulito(v, 200).toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) errore(); out[p.id] = e; break; }
      case 'telefono': out[p.id] = pulito(v, 40); break;
      case 'link': { const l = pulito(v, 500); if (!/^https?:\/\/[^\s]+$/i.test(l)) errore(); out[p.id] = l; break; }
    }
  }
  return out;
}

// Chiave di un ruolo personalizzato dal suo nome: "Allenatore under 14" → "allenatore-under-14".
export const chiaveRuolo = nome => pulito(nome, 40).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
