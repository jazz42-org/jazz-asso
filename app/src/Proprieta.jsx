// Proprietà a scelta e ruoli dell'ente, come in Notion: colonne con tipi e opzioni colorate, valori nelle schede.
import { useState } from 'react';
import { api } from './api.js';
import { useOrg, useDati, Campo, Colore, Errore, usePuoScrivere, dataBreve } from './ui.jsx';

export const TIPI = { testo: 'Testo', numero: 'Numero', data: 'Data', scelta: 'Scelta', scelte: 'Più scelte', spunta: 'Spunta', email: 'Email', telefono: 'Telefono', link: 'Link' };
export const COLORI = ['grigio', 'marrone', 'arancio', 'giallo', 'verde', 'blu', 'viola', 'rosa', 'rosso'];
export const RUOLI_FISSI = { socio: 'Socio', volontario: 'Volontario', tesserato: 'Tesserato', contatto: 'Contatto' };

export const useProprieta = tabella => { const { org } = useOrg(); return useDati(`/org/${org.slug}/proprieta/${tabella}`, [org.slug, tabella]); };
export const useRuoli = () => { const { org } = useOrg(); return useDati(`/org/${org.slug}/ruoli`, [org.slug]); };
// Nome e colore di un ruolo, fisso o dell'ente.
export const nomeRuolo = (r, ruoli = []) => { const x = ruoli.find(y => y.chiave === r); return x ? [x.nome, x.colore] : [RUOLI_FISSI[r] || r, r === 'socio' ? null : 'grigio']; };

const coloreDi = (p, v) => p.opzioni.find(o => o.valore === v)?.colore;
export function ValoreProprieta({ p, valore }) {
  if (valore == null || valore === '') return null;
  switch (p.tipo) {
    case 'scelta': return <Colore colore={coloreDi(p, valore)}>{valore}</Colore>;
    case 'scelte': return <span className="tags">{valore.map(v => <Colore key={v} colore={coloreDi(p, v)}>{v}</Colore>)}</span>;
    case 'spunta': return valore ? '✓' : null;
    case 'data': return dataBreve(valore);
    case 'numero': return String(valore).replace('.', ',');
    case 'link': return <a href={valore} target="_blank" rel="noreferrer noopener">{valore.replace(/^https?:\/\//, '')}</a>;
    case 'email': return <a href={`mailto:${valore}`}>{valore}</a>;
    default: return valore;
  }
}

export function CampoProprieta({ p, valore, cambia }) {
  const tipo = { numero: 'number', data: 'date', email: 'email', telefono: 'tel', link: 'url' }[p.tipo] || 'text';
  if (p.tipo === 'spunta') return <label className="scelta"><input type="checkbox" checked={!!valore} onChange={e => cambia(e.target.checked)} />{p.nome}</label>;
  if (p.tipo === 'scelta') return <Campo etichetta={p.nome}><select value={valore || ''} onChange={e => cambia(e.target.value)}><option value="">—</option>
    {p.opzioni.map(o => <option key={o.valore} value={o.valore}>{o.valore}</option>)}</select></Campo>;
  if (p.tipo === 'scelte') return (
    <fieldset className="scelte scelte--riga"><legend className="campo__etichetta">{p.nome}</legend>
      {p.opzioni.map(o => <label key={o.valore} className="scelta"><input type="checkbox" checked={(valore || []).includes(o.valore)}
        onChange={e => cambia(e.target.checked ? [...(valore || []), o.valore] : (valore || []).filter(x => x !== o.valore))} /><Colore colore={o.colore}>{o.valore}</Colore></label>)}
    </fieldset>);
  return <Campo etichetta={p.nome}>{p.tipo === 'testo' ? <textarea rows={1} value={valore || ''} onChange={e => cambia(e.target.value)} maxLength={2000} />
    : <input type={tipo} step="any" value={valore ?? ''} onChange={e => cambia(e.target.value)} />}</Campo>;
}

function ScegliColore({ valore, cambia, nome }) {
  return <select aria-label={`Colore di ${nome || 'questa voce'}`} value={valore} onChange={e => cambia(e.target.value)} className={`tag tag--${valore}`}>
    {COLORI.map(c => <option key={c} value={c}>{c}</option>)}</select>;
}

// Aggiungi, cambia e togli le proprietà di una tabella (persone o libro).
export function GestisciProprieta({ tabella, cambiate }) {
  const { org } = useOrg();
  const puo = usePuoScrivere();
  const d = useProprieta(tabella);
  const vuota = { nome: '', tipo: 'testo', opzioni: [] };
  const [v, setV] = useState(vuota), [errore, setErrore] = useState('');
  const salva = async e => {
    e.preventDefault(); setErrore('');
    try { await api(`/org/${org.slug}/proprieta/${tabella}${v.id ? '/' + v.id : ''}`, { metodo: v.id ? 'PUT' : 'POST', dati: v }); setV(vuota); d.ricarica(); cambiate?.(); } catch (x) { setErrore(x.message); }
  };
  const togli = async p => { if (!confirm(`Togliere «${p.nome}»? I valori scritti in questa colonna spariscono.`)) return; await api(`/org/${org.slug}/proprieta/${tabella}/${p.id}`, { metodo: 'DELETE' }); d.ricarica(); cambiate?.(); };
  const opz = (i, k, x) => setV({ ...v, opzioni: v.opzioni.map((o, j) => j === i ? { ...o, [k]: x } : o) });
  return (
    <div className="modulo">
      {(d.dati || []).length ? <ul className="allegati__lista">{d.dati.map(p => (
        <li key={p.id}><strong>{p.nome}</strong><span className="tabella__meta">{TIPI[p.tipo]}</span>
          {p.opzioni.map(o => <Colore key={o.valore} colore={o.colore}>{o.valore}</Colore>)}
          {puo && <><button type="button" className="btn btn--piccolo" onClick={() => setV(p)}>Cambia</button>
            <button type="button" className="btn btn--piccolo btn--testo" onClick={() => togli(p)}>Togli</button></>}</li>))}</ul>
        : <p className="tabella__meta">Nessuna proprietà. Aggiungine una: squadra, taglia, livello, qualsiasi cosa.</p>}
      {puo && <form className="foglio modulo" onSubmit={salva}>
        <div className="griglia-campi">
          <Campo etichetta={v.id ? 'Nome della proprietà' : 'Nuova proprietà'}><input value={v.nome} maxLength={60} required onChange={e => setV({ ...v, nome: e.target.value })} /></Campo>
          <Campo etichetta="Tipo"><select value={v.tipo} onChange={e => setV({ ...v, tipo: e.target.value })}>{Object.entries(TIPI).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
        </div>
        {['scelta', 'scelte'].includes(v.tipo) && <fieldset className="scelte"><legend className="campo__etichetta">Opzioni</legend>
          {v.opzioni.map((o, i) => <div key={i} className="campo--riga">
            <input aria-label={`Opzione ${i + 1}`} value={o.valore} maxLength={60} onChange={e => opz(i, 'valore', e.target.value)} />
            <ScegliColore valore={o.colore} nome={o.valore} cambia={c => opz(i, 'colore', c)} />
            <button type="button" className="btn btn--piccolo btn--testo" onClick={() => setV({ ...v, opzioni: v.opzioni.filter((_, j) => j !== i) })}>Togli</button></div>)}
          <button type="button" className="btn btn--piccolo" onClick={() => setV({ ...v, opzioni: [...v.opzioni, { valore: '', colore: COLORI[(v.opzioni.length + 5) % COLORI.length] }] })}>Aggiungi un'opzione</button>
        </fieldset>}
        <Errore testo={errore} />
        <div className="modulo__azioni"><button className="btn btn--primario">{v.id ? 'Salva' : 'Aggiungi'}</button>{v.id && <button type="button" className="btn" onClick={() => setV(vuota)}>Annulla</button>}</div>
      </form>}
    </div>);
}

// Ruoli dell'ente oltre a socio, volontario, tesserato e contatto: allenatore, istruttore, genitore...
export function GestisciRuoli({ cambiate }) {
  const { org } = useOrg();
  const puo = usePuoScrivere();
  const d = useRuoli();
  const [nome, setNome] = useState(''), [colore, setColore] = useState('blu'), [errore, setErrore] = useState('');
  const chiama = async (metodo, percorso, dati) => { setErrore(''); try { await api(`/org/${org.slug}/ruoli${percorso}`, { metodo, dati }); d.ricarica(); cambiate?.(); return true; } catch (x) { setErrore(x.message); } };
  return (
    <div className="modulo">
      <p className="tabella__meta">Sempre presenti: {Object.values(RUOLI_FISSI).join(', ')}.</p>
      {(d.dati || []).map(r => <div key={r.chiave} className="campo--riga"><Colore colore={r.colore}>{r.nome}</Colore>
        {puo && <><ScegliColore valore={r.colore} nome={r.nome} cambia={c => chiama('PUT', '/' + r.chiave, { nome: r.nome, colore: c })} />
          <button type="button" className="btn btn--piccolo btn--testo" onClick={() => confirm(`Togliere il ruolo «${r.nome}» a tutti?`) && chiama('DELETE', '/' + r.chiave)}>Togli</button></>}</div>)}
      {puo && <form className="campo--riga" onSubmit={async e => { e.preventDefault(); if (await chiama('POST', '', { nome, colore })) setNome(''); }}>
        <input aria-label="Nome del nuovo ruolo" placeholder="Altro: scrivi il nome del ruolo" value={nome} maxLength={40} required onChange={e => setNome(e.target.value)} />
        <ScegliColore valore={colore} cambia={setColore} /><button className="btn">Aggiungi</button></form>}
      <Errore testo={errore} />
    </div>);
}
