// Pezzi comuni ai moduli, presi da JazzGrant: stati dei dati, etichetta di scadenza, campi, ente attivo, finestre.
import { createContext, useCallback, useContext, useEffect, useRef, useState, useId } from 'react';
import { api } from './api.js';

// Carica dati e tiene i quattro stati: caricamento, errore, vuoto, pieno.
export function useDati(percorso, dipendenze = []) {
  const [stato, setStato] = useState({ caricamento: true, dati: null, errore: null });
  const ricarica = useCallback(() => {
    if (!percorso) return setStato({ caricamento: false, dati: null, errore: null });
    setStato(s => ({ ...s, caricamento: true, errore: null }));
    api(percorso).then(dati => setStato({ caricamento: false, dati, errore: null }),
      e => setStato({ caricamento: false, dati: null, errore: e.message }));
  }, [percorso, ...dipendenze]);
  useEffect(ricarica, [ricarica]);
  return { ...stato, ricarica };
}

export function Stati({ stato, vuoto, righe = 6, children }) {
  if (stato.errore) return (
    <div className="avviso" role="alert">
      <p><strong>Non sono riuscito a caricare i dati.</strong> {stato.errore}</p>
      <button type="button" className="btn btn--piccolo" onClick={stato.ricarica}>Riprova</button>
    </div>);
  if (stato.caricamento && !stato.dati) return <div className="scheletro" aria-busy="true" aria-label="Caricamento">{Array.from({ length: righe }, (_, i) => <span key={i} />)}</div>;
  const d = stato.dati;
  if (!d || (Array.isArray(d) && d.length === 0)) return <div className="vuoto">{vuoto}</div>;
  return children(d);
}

const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
export const dataBreve = d => { if (!d) return ''; const [a, m, g] = d.split('-'); return `${+g} ${MESI[+m - 1]} ${a}`; };
export const dataLunga = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
export const oggiISO = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
export const giorniA = d => d ? Math.round((new Date(d) - new Date(oggiISO())) / 864e5) : null;
export const euro = c => c == null ? '' : new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' }).format(c / 100);
export const euroCampo = c => c == null ? '' : (c / 100).toFixed(2).replace('.', ',');

// Etichetta di scadenza: urgente entro 7 giorni, scaduta in rosso, sempre con la parola accanto.
export function Etichetta({ data }) {
  if (!data) return <span className="etichetta etichetta--muta">Senza scadenza</span>;
  const g = giorniA(data);
  const quando = g < 0 ? (g === -1 ? 'scaduta ieri' : `scaduta da ${-g} giorni`) : g === 0 ? 'oggi' : g === 1 ? 'domani' : `tra ${g} giorni`;
  return (
    <span className={'etichetta' + (g <= 7 ? ' etichetta--urgente' : '')}>
      <span className="etichetta__data">{dataBreve(data)}</span><span className="etichetta__resto">{quando}</span>
    </span>);
}

// Il disco della famiglia Jazz: vinile, etichetta crema, centro blu dell'app.
export function Disco({ className }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="23.5" fill="#0b1a33" /><circle cx="24" cy="24" r="21" fill="none" stroke="#fff" strokeOpacity=".12" />
      <circle cx="24" cy="24" r="18.5" fill="none" stroke="#fff" strokeOpacity=".12" /><circle cx="24" cy="24" r="12.5" fill="#f4efe3" />
      <circle cx="24" cy="24" r="9" fill="#13284a" /><circle cx="24" cy="24" r="2.2" fill="#f4efe3" />
    </svg>);
}

export function Campo({ etichetta, aiuto, children }) {
  return <label className="campo"><span className="campo__etichetta">{etichetta}</span>{children}<span className="campo__aiuto">{aiuto}</span></label>;
}

export function CampoPassword({ etichetta, aiuto, children, ...attr }) {
  const id = useId();
  const [vedi, setVedi] = useState(false);
  return (
    <div className="campo"><label className="campo__etichetta" htmlFor={id}>{etichetta}</label>
      <span className="campo__password"><input id={id} {...attr} type={vedi ? 'text' : 'password'} autoCapitalize="none" spellCheck={false} />
        <button type="button" className="btn btn--testo btn--piccolo" aria-pressed={vedi} aria-label="Mostra la password" onClick={() => setVedi(!vedi)}>{vedi ? 'Nascondi' : 'Mostra'}</button></span>
      {children}<span className="campo__aiuto">{aiuto}</span></div>);
}

export function Testata({ titolo, sotto, azioni }) {
  return (
    <header className="testata">
      <div><h1>{titolo}</h1>{sotto && <p className="testata__sotto">{sotto}</p>}</div>
      {azioni && <div className="testata__azioni">{azioni}</div>}
    </header>);
}

// L'ente su cui si lavora: scelto in alto, ricordato nel browser.
const OrgCtx = createContext(null);
export function OrgProvider({ children }) {
  const elenco = useDati('/org');
  const [attiva, setAttiva] = useState(() => localStorage.getItem('ja-org') || '');
  const scegli = s => { localStorage.setItem('ja-org', s || ''); setAttiva(s || ''); };
  const org = elenco.dati?.find(o => o.slug === attiva) || elenco.dati?.[0] || null;
  return <OrgCtx.Provider value={{ org, elenco, scegli }}>{children}</OrgCtx.Provider>;
}
export const useOrg = () => useContext(OrgCtx);

// Chi può scrivere: il server resta la vera barriera (403), qui si nascondono le azioni che fallirebbero.
const IoCtx = createContext(null);
export const IoProvider = IoCtx.Provider;
export const useIo = () => useContext(IoCtx);
export const usePuoScrivere = () => useIo()?.ruolo !== 'lettore';
export const Scrive = ({ children }) => usePuoScrivere() ? children : null;

// Finestra di dialogo nativa: si apre quando aperta è vera, Esc o clic fuori chiudono.
export function Finestra({ aperta, chiudi, titolo, children, larga }) {
  const r = useRef(null);
  useEffect(() => { const d = r.current; if (aperta && !d.open) d.showModal(); if (!aperta && d.open) d.close(); }, [aperta]);
  return (
    <dialog ref={r} className={'finestra finestra--modulo' + (larga ? ' finestra--larga' : '')} aria-label={titolo} onClose={chiudi}
      onClick={e => { if (e.target === e.currentTarget) chiudi(); }}>
      {aperta && <div className="finestra__dentro"><h2>{titolo}</h2>{children}</div>}
    </dialog>);
}

// Modulo con stato di attesa ed errore: invia(valori) può lanciare, l'errore si mostra sotto.
export function useModulo(iniziali, invia) {
  const [v, setV] = useState(iniziali);
  const [errore, setErrore] = useState('');
  const [attesa, setAttesa] = useState(false);
  const cambia = (k, x) => setV(s => ({ ...s, [k]: x }));
  const manda = async e => {
    e?.preventDefault(); setErrore(''); setAttesa(true);
    try { await invia(v); } catch (err) { setErrore(err.message); } finally { setAttesa(false); }
  };
  const campo = (k, attr = {}) => ({ value: v[k] ?? '', onChange: e => cambia(k, e.target.value), name: k, ...attr });
  const spunta = k => ({ checked: !!v[k], onChange: e => cambia(k, e.target.checked), name: k, type: 'checkbox' });
  return { v, setV, cambia, campo, spunta, manda, errore, attesa };
}
export const Errore = ({ testo }) => testo ? <p className="errore-campo" role="alert">{testo}</p> : null;
export const Invia = ({ attesa, children }) => <button className="btn btn--primario" disabled={attesa} aria-busy={attesa}>{attesa ? 'Un momento…' : children}</button>;

// Scelta di una persona della rubrica.
export function ScegliPersona({ valore, cambia, ruolo, etichetta = 'Persona' }) {
  const { org } = useOrg();
  const p = useDati(org && `/org/${org.slug}/persone${ruolo ? `?ruolo=${ruolo}` : ''}`, [org?.slug]);
  return (
    <Campo etichetta={etichetta} aiuto={p.dati && !p.dati.length ? 'La rubrica è vuota: aggiungi prima la persona.' : ''}>
      <select value={valore || ''} onChange={e => cambia(e.target.value)} required>
        <option value="">Scegli…</option>
        {(p.dati || []).map(x => <option key={x.id} value={x.id}>{`${x.cognome} ${x.nome}`.trim()}</option>)}
      </select>
    </Campo>);
}
