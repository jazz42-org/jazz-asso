// Scrivere dalla Inbox: nuova email, comunicazione ai soci, scelta dei documenti da allegare.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Link } from '../router.jsx';
import { useOrg, useDati, Campo, Errore } from '../ui.jsx';
import { Logo } from '../Loghi.jsx';

const EMAIL = ['gmail', 'outlook'];

export function ScegliDocumenti({ scelti, cambia }) {
  const { org } = useOrg();
  const d = useDati(`/org/${org.slug}/documenti`);
  return (
    <fieldset className="scelte"><legend className="campo__etichetta">Allega documenti dell'associazione</legend>
      {(d.dati || []).slice(0, 60).map(x => <label key={x.id} className="scelta"><input type="checkbox" checked={scelti.includes(x.id)} onChange={e => cambia(e.target.checked ? [...scelti, x.id] : scelti.filter(y => y !== x.id))} />{x.nome}</label>)}
      {!d.dati?.length && <p className="tabella__meta">Nessun documento caricato.</p>}
    </fieldset>);
}

export function NuovoMessaggio({ conti, chiudi, fatto }) {
  const { org } = useOrg();
  const email = conti.filter(c => EMAIL.includes(c.canale));
  const [v, setV] = useState({ conto: email[0] ? `${email[0].canale}|${email[0].conto}` : '', a: '', oggetto: '', testo: '' }), [allegati, setAllegati] = useState([]), [errore, setErrore] = useState('');
  const manda = async e => {
    e.preventDefault(); setErrore('');
    const [canale, conto] = v.conto.split('|');
    try { await api(`/org/${org.slug}/posta/invia`, { metodo: 'POST', dati: { canale, conto, a: v.a, oggetto: v.oggetto, testo: v.testo, allegati } }); fatto(); } catch (x) { setErrore(x.message); }
  };
  if (!email.length) return <p>Collega prima un account Gmail o Outlook in <Link a="/impostazioni">Impostazioni</Link>.</p>;
  return (
    <form className="modulo" onSubmit={manda}>
      <Campo etichetta="Da"><select value={v.conto} onChange={e => setV({ ...v, conto: e.target.value })}>{email.map(c => <option key={c.canale + c.conto} value={`${c.canale}|${c.conto}`}>{c.conto} ({c.canale === 'gmail' ? 'Gmail' : 'Outlook'})</option>)}</select></Campo>
      <Campo etichetta="A" aiuto="Più indirizzi separati da virgola."><input value={v.a} onChange={e => setV({ ...v, a: e.target.value })} required /></Campo>
      <Campo etichetta="Oggetto"><input value={v.oggetto} onChange={e => setV({ ...v, oggetto: e.target.value })} required maxLength={300} /></Campo>
      <Campo etichetta="Testo"><textarea rows={8} value={v.testo} onChange={e => setV({ ...v, testo: e.target.value })} required /></Campo>
      <ScegliDocumenti scelti={allegati} cambia={setAllegati} />
      <Errore testo={errore} /><div className="modulo__azioni"><button className="btn btn--primario">Manda</button><button type="button" className="btn" onClick={chiudi}>Annulla</button></div>
    </form>);
}

// Una comunicazione a tutti i soci (o volontari, tesserati...): una email per persona, solo a chi ha dato il consenso alle comunicazioni.
export function Comunicazione({ conti, chiudi }) {
  const { org } = useOrg();
  const email = conti.filter(c => EMAIL.includes(c.canale));
  const [v, setV] = useState({ conto: email[0] ? `${email[0].canale}|${email[0].conto}` : '', ruolo: 'socio', oggetto: '', testo: 'Ciao {nome},\n\n' }), [quanti, setQuanti] = useState(null), [esito, setEsito] = useState(null), [errore, setErrore] = useState(''), [attesa, setAttesa] = useState('');
  const dati = () => { const [canale, conto] = v.conto.split('|'); return { ...v, canale, conto }; };
  useEffect(() => { api(`/org/${org.slug}/posta/comunicazione`, { metodo: 'POST', dati: { ...dati(), oggetto: 'x', testo: 'x', prova: true } }).then(r => setQuanti(r.destinatari)).catch(() => setQuanti(null)); }, [v.ruolo]);
  const ai = async () => { setAttesa('ai'); setErrore(''); try { setV({ ...v, testo: (await api(`/org/${org.slug}/ai/bozza`, { metodo: 'POST', dati: { richiesta: `Comunicazione ai ${v.ruolo === 'tutti' ? 'contatti' : v.ruolo}: ${v.oggetto}. Inizia con "Ciao {nome},".` } })).testo }); } catch (x) { setErrore(x.message); } finally { setAttesa(''); } };
  const manda = async e => { e.preventDefault(); if (!confirm(`Mandare a ${quanti} persone?`)) return; setAttesa('invio'); setErrore(''); try { setEsito(await api(`/org/${org.slug}/posta/comunicazione`, { metodo: 'POST', dati: dati() })); } catch (x) { setErrore(x.message); } finally { setAttesa(''); } };
  if (!email.length) return <p>Collega prima un account Gmail o Outlook in <Link a="/impostazioni">Impostazioni</Link>.</p>;
  if (esito) return <div className="modulo"><p role="status"><strong>{esito.inviati}</strong> email mandate.</p>{esito.errori.length > 0 && <ul className="errori">{esito.errori.map(x => <li key={x}>{x}</li>)}</ul>}<button type="button" className="btn" onClick={chiudi}>Chiudi</button></div>;
  return (
    <form className="modulo" onSubmit={manda}>
      <div className="griglia-campi">
        <Campo etichetta="A chi"><select value={v.ruolo} onChange={e => setV({ ...v, ruolo: e.target.value })}>
          {[['socio', 'Soci in carica'], ['volontario', 'Volontari'], ['tesserato', 'Tesserati'], ['contatto', 'Contatti'], ['tutti', 'Tutta la rubrica']].map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
        <Campo etichetta="Da"><select value={v.conto} onChange={e => setV({ ...v, conto: e.target.value })}>{email.map(c => <option key={c.canale + c.conto} value={`${c.canale}|${c.conto}`}>{c.conto}</option>)}</select></Campo>
      </div>
      <p className="tabella__meta">{quanti == null ? '…' : `${quanti} persone con email e consenso alle comunicazioni.`} Ognuna riceve la sua email: nessuno vede gli altri indirizzi.</p>
      <Campo etichetta="Oggetto"><input value={v.oggetto} onChange={e => setV({ ...v, oggetto: e.target.value })} required maxLength={300} /></Campo>
      <Campo etichetta="Testo" aiuto="{nome} diventa il nome di ogni persona."><textarea rows={8} value={v.testo} onChange={e => setV({ ...v, testo: e.target.value })} required /></Campo>
      <Errore testo={errore} />
      <div className="modulo__azioni"><button className="btn btn--primario" disabled={!quanti || !!attesa}>{attesa === 'invio' ? 'Mando…' : 'Manda'}</button>
        <button type="button" className="btn" onClick={ai} disabled={!v.oggetto || !!attesa}><Logo di="ai" />{attesa === 'ai' ? 'Scrivo…' : 'Bozza AI'}</button><button type="button" className="btn" onClick={chiudi}>Annulla</button></div>
    </form>);
}

