// Il guscio di JazzAsso: accesso, barra laterale con i moduli che il tipo di ente prevede, pagina.
import { useEffect, useRef, useState } from 'react';
import { Link, usePercorso, vai } from './router.jsx';
import { api } from './api.js';
import { OrgProvider, IoProvider, useOrg, useDati, Stati, Disco, Campo, CampoPassword, useModulo, Errore, Invia, Logo, applicaTema } from './ui.jsx';
import Cerca from './Cerca.jsx';
import Scadenze from './moduli/Scadenze.jsx';
import Rubrica from './moduli/Rubrica.jsx';
import Posta from './moduli/Posta.jsx';
import Libro from './moduli/Libro.jsx';
import Quote from './moduli/Quote.jsx';
import Organi from './moduli/Organi.jsx';
import Volontari from './moduli/Volontari.jsx';
import Sport from './moduli/Sport.jsx';
import Memoria from './moduli/Memoria.jsx';
import Ente, { NuovoEnte } from './moduli/Ente.jsx';
import Impostazioni from './moduli/Impostazioni.jsx';
import Stampa from './moduli/Stampa.jsx';
import './styles/accesso.css';

const CATALOGO = 'JAZZ ———'; // il numero si assegna quando l'app esce (regola del DESIGN.md comune)
const SEZIONI = {
  scadenze: { a: '/scadenze', nome: 'Scadenze', C: Scadenze, i: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4' },
  posta: { a: '/posta', nome: 'Inbox', C: Posta, i: 'M3 6h18v13H3zM3 7l9 7 9-7' },
  rubrica: { a: '/rubrica', nome: 'Rubrica', C: Rubrica, i: 'M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14c2 .8 3 3 3 6' },
  libro: { a: '/libro', nome: 'Libro soci', C: Libro, i: 'M4 5c3-1 6-1 8 1c2-2 5-2 8-1v14c-3-1-6-1-8 1c-2-2-5-2-8-1zM12 6v14' },
  quote: { a: '/quote', nome: 'Quote', C: Quote, i: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6' },
  organi: { a: '/organi', nome: 'Organi e verbali', C: Organi, i: 'M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5' },
  volontari: { a: '/volontari', nome: 'Volontari', C: Volontari, i: 'M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z' },
  sport: { a: '/sport', nome: 'Sport', C: Sport, i: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v3M8 21h8M9 17h6v4H9z' },
  memoria: { a: '/memoria', nome: 'Memoria', C: Memoria, i: 'M9 4a3 3 0 0 0-3 3a3 3 0 0 0-2 5a3 3 0 0 0 2 5a3 3 0 0 0 6 1V5a2 2 0 0 0-3-1zM15 4a3 3 0 0 1 3 3a3 3 0 0 1 2 5a3 3 0 0 1-2 5a3 3 0 0 1-6 1' },
  ente: { a: '/ente', nome: 'Ente', C: Ente, i: 'M4 21V5l8-2v18M12 9h8v12M8 8v1M8 12v1M8 16v1M16 13v1M16 17v1M3 21h18' },
};
// L'ingranaggio, lo stesso di JazzGrant.
const IMPOSTAZIONI = { a: '/impostazioni', nome: 'Impostazioni', C: Impostazioni, i: 'M9.9 5.3L10.2 2.6L13.8 2.6L14.1 5.3L15.3 5.8L17.4 4.1L19.9 6.6L18.2 8.7L18.7 9.9L21.4 10.2L21.4 13.8L18.7 14.1L18.2 15.3L19.9 17.4L17.4 19.9L15.3 18.2L14.1 18.7L13.8 21.4L10.2 21.4L9.9 18.7L8.7 18.2L6.6 19.9L4.1 17.4L5.8 15.3L5.3 14.1L2.6 13.8L2.6 10.2L5.3 9.9L5.8 8.7L4.1 6.6L6.6 4.1L8.7 5.8zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6' };
export const CERCA = 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14M20 20l-4-4';
const Icona = ({ d }) => <svg className="icona" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;

// --- Schermate senza sessione ---
function PaginaAccesso({ titolo, sotto, children }) {
  return (
    <main className="accesso">
      <div className="accesso__copertina" aria-hidden="true"><Disco className="accesso__grande" /></div>
      <div className="accesso__foglio">
        <p className="accesso__marchio"><Disco className="accesso__disco" /><span>JazzAsso</span><span className="catalogo">{CATALOGO}</span></p>
        <h1>{titolo}</h1>
        {sotto && <p className="accesso__sotto">{sotto}</p>}
        {children}
      </div>
    </main>);
}
const ricarica = () => { location.href = '/'; };

function Accesso({ primo, codice }) {
  const invito = new URLSearchParams(location.search).get('t');
  const m = useModulo({ resta: true }, async v => {
    if (!primo && !invito) { await api('/auth/entra', { metodo: 'POST', dati: v }); return ricarica(); }
    if (v.password !== v.conferma) throw new Error('Le due password non sono uguali.');
    await api(primo ? '/auth/primo' : '/auth/invito', { metodo: 'POST', dati: { ...v, token: invito } });
    ricarica();
  });
  const nuova = primo || invito;
  return (
    <PaginaAccesso titolo={primo ? 'Crea il primo account' : invito ? 'Accetta l\'invito' : 'Entra'}
      sotto={primo ? "Sarai l'amministratore: potrai creare gli enti e invitare le altre persone." : invito ? 'Scegli il tuo nome e una password.' : 'Soci, quote, libri e scadenze della tua associazione.'}>
      <form className="accesso__modulo" onSubmit={m.manda}>
        {nuova && <Campo etichetta="Nome e cognome"><input {...m.campo('nome', { required: true, autoComplete: 'name' })} /></Campo>}
        {primo && codice && <Campo etichetta="Codice di installazione" aiuto="È il SEGRETO che hai messo con wrangler secret put: così solo chi ha installato JazzAsso crea l'amministratore."><input {...m.campo('codice', { required: true, type: 'password', autoComplete: 'off' })} /></Campo>}
        {!invito && <Campo etichetta="Email"><input {...m.campo('email', { type: 'email', required: true, autoComplete: 'email' })} /></Campo>}
        <CampoPassword etichetta="Password" aiuto={nuova ? 'Almeno 12 caratteri.' : ''} {...m.campo('password', { required: true, minLength: nuova ? 12 : undefined, autoComplete: nuova ? 'new-password' : 'current-password' })} />
        {nuova && <CampoPassword etichetta="Conferma la password" {...m.campo('conferma', { required: true, autoComplete: 'new-password' })} />}
        {!nuova && <label className="accesso__spunta"><input {...m.spunta('resta')} /> Resta connesso per 30 giorni</label>}
        <Errore testo={m.errore} />
        <Invia attesa={m.attesa}>{nuova ? 'Crea e entra' : 'Entra'}</Invia>
      </form>
    </PaginaAccesso>);
}

// --- Il guscio ---
function Spazio({ io }) {
  const { org, elenco, scegli } = useOrg();
  const [aperto, setAperto] = useState(false);
  const radice = useRef(null);
  useEffect(() => {
    if (!aperto) return;
    const fuori = e => { if (!radice.current?.contains(e.target)) setAperto(false); };
    const tasto = e => { if (e.key === 'Escape') setAperto(false); };
    document.addEventListener('pointerdown', fuori); document.addEventListener('keydown', tasto);
    return () => { document.removeEventListener('pointerdown', fuori); document.removeEventListener('keydown', tasto); };
  }, [aperto]);
  const esci = async () => { await api('/auth/esci', { metodo: 'POST' }).catch(() => {}); ricarica(); };
  return (
    <div className="spazio" ref={radice}>
      <button type="button" className="spazio__pulsante" aria-expanded={aperto} aria-controls="spazio-menu" onClick={() => setAperto(!aperto)}>
        {org?.logo ? <Logo org={org} className="spazio__disco spazio__logo" /> : <Disco className="spazio__disco" />}<span className="spazio__nome">Jazz<small>{org?.nome || 'Nessun ente'}</small></span>
        <svg className="icona" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg></button>
      <div className="spazio__menu" id="spazio-menu" hidden={!aperto}>
        {elenco.dati?.length > 0 && <div className="spazio__enti"><span className="campo__etichetta">Associazione su cui lavori</span>
          {elenco.dati.map(o => <button key={o.slug} type="button" className="spazio__ente" aria-current={o.slug === org?.slug || undefined} onClick={() => { scegli(o.slug); setAperto(false); }}>
            <Logo org={o} /><span>{o.nome}</span></button>)}</div>}
        {io.ruolo === 'admin' && <Link a="/ente/nuovo" className="btn btn--piccolo" onClick={() => setAperto(false)}>Aggiungi un ente</Link>}
        <div className="utente"><span className="utente__nome">{io.nome}</span><button type="button" className="btn btn--testo btn--piccolo" onClick={esci}>Esci</button></div>
      </div>
    </div>);
}

function Barra({ io, sezioni, sez, apriCerca }) {
  const [aperta, setAperta] = useState(false);
  const { percorso } = usePercorso();
  useEffect(() => setAperta(false), [percorso]);
  return (
    <aside className="barra" aria-label="JazzAsso">
      <div className="barra__testa">
        <Spazio io={io} />
        <button type="button" className="barra__menu" aria-expanded={aperta} aria-controls="barra-corpo" onClick={() => setAperta(!aperta)}>
          <Icona d="M4 7h16M4 12h16M4 17h16" /><span className="visually-hidden">Menu</span></button>
      </div>
      <div className="barra__corpo" id="barra-corpo" data-aperta={aperta}>
        <button type="button" className="voce" onClick={apriCerca}><Icona d={CERCA} />Cerca<kbd>Ctrl K</kbd></button>
        <Link a="/scadenze" className="voce voce--app"><Disco className="voce__disco" />Asso<span className="catalogo">{CATALOGO}</span></Link>
        <nav className="viste" aria-label="Viste di JazzAsso">
          {sezioni.map(s => <Link key={s.a} a={s.a} className="voce" aria-current={s === sez ? 'page' : undefined}><Icona d={s.i} />{s.nome}</Link>)}
        </nav>
        <div className="barra__piede">
          <Link a="/impostazioni" className="voce" aria-current={sez === IMPOSTAZIONI ? 'page' : undefined}><Icona d={IMPOSTAZIONI.i} />Impostazioni</Link>
        </div>
      </div>
    </aside>);
}

function Guscio({ io }) {
  const { percorso } = usePercorso();
  const { org, elenco, scegli } = useOrg();
  const cerca = useRef(null);
  const apriCerca = () => cerca.current?.showModal();
  useEffect(() => {
    const tasti = e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (cerca.current && !cerca.current.open) apriCerca(); } };
    addEventListener('keydown', tasti); return () => removeEventListener('keydown', tasti);
  }, []);
  // Un documento trovato con Cerca si apre in una scheda nuova; la pagina torna dov'era.
  useEffect(() => { const m = percorso.match(/^\/documento\/(\d+)$/); if (m && org) { open(`/api/org/${org.slug}/documenti/${m[1]}/file?vedi`, '_blank'); history.back(); } }, [percorso, org?.slug]);
  if (elenco.caricamento && !elenco.dati) return null;
  // Nessun ente ancora: l'amministratore lo crea, gli altri aspettano l'invito giusto.
  if (!org || percorso === '/ente/nuovo') return (
    <main className="contenuto"><div className="pagina">
      {io.ruolo === 'admin' ? <NuovoEnte primo={!org} /> : <div className="vuoto"><p>Nessun ente assegnato al tuo account: chiedilo all'amministratore.</p></div>}
    </div></main>);
  if (percorso.startsWith('/stampa/')) return <Stampa />;
  const sezioni = org.moduli.map(m => SEZIONI[m]);
  const sez = (percorso.startsWith('/impostazioni') && IMPOSTAZIONI) || sezioni.find(s => percorso.startsWith(s.a)) || SEZIONI.scadenze;
  return (
    <div className="guscio">
      <a className="salta" href="#contenuto">Vai al contenuto</a>
      <Barra io={io} sezioni={sezioni} sez={sez} apriCerca={apriCerca} />
      <div className="app">
        <header className="barra-alta">
          <nav className="percorso" aria-label="Percorso"><span>Jazz</span><span aria-hidden="true">/</span><Link a="/scadenze">Asso</Link><span aria-hidden="true">/</span><span aria-current="page">{sez.nome}</span></nav>
        </header>
        {io.ruolo === 'lettore' && <p className="nastro" role="status">Hai accesso in sola lettura: puoi guardare tutto, ma non cambiare nulla.</p>}
        <main id="contenuto" className="contenuto"><div className="pagina"><sez.C key={org.slug} /></div></main>
      </div>
      <Cerca dialogo={cerca} sezioni={[...sezioni, IMPOSTAZIONI]} />
    </div>);
}

export default function App() {
  const { percorso } = usePercorso();
  const io = useDati('/auth/io');
  const pref = useDati(io.dati?.utente ? '/io/preferenze' : null, [io.dati?.utente?.id]);
  useEffect(() => { if (pref.dati?.tema && pref.dati.tema !== localStorage.getItem('jazz-tema')) applicaTema(pref.dati.tema); }, [pref.dati?.tema]);
  useEffect(() => { if (io.dati?.utente && percorso === '/') vai('/scadenze', { sostituisci: true }); }, [io.dati, percorso]);
  if (!io.dati) return <main className="contenuto"><div className="pagina"><Stati stato={io} righe={3} vuoto={null}>{() => null}</Stati></div></main>;
  if (!io.dati.utente) return <Accesso primo={io.dati.primo} codice={io.dati.codice} />;
  return <IoProvider value={io.dati.utente}><OrgProvider><Guscio io={io.dati.utente} /></OrgProvider></IoProvider>;
}
