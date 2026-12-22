// Il guscio di JazzAsso: accesso, barra laterale con i moduli che il tipo di ente prevede, pagina.
import { useEffect, useRef, useState } from 'react';
import { Link, usePercorso, vai } from './router.jsx';
import { api } from './api.js';
import { OrgProvider, IoProvider, useOrg, useDati, Stati, Disco, Campo, CampoPassword, useModulo, Errore, Invia } from './ui.jsx';
import Scadenze from './moduli/Scadenze.jsx';
import Rubrica from './moduli/Rubrica.jsx';
import Libro from './moduli/Libro.jsx';
import Quote from './moduli/Quote.jsx';
import Organi from './moduli/Organi.jsx';
import Volontari from './moduli/Volontari.jsx';
import Sport from './moduli/Sport.jsx';
import Ente, { NuovoEnte } from './moduli/Ente.jsx';
import Impostazioni from './moduli/Impostazioni.jsx';
import Stampa from './moduli/Stampa.jsx';
import './styles/accesso.css';

const CATALOGO = 'JAZZ ———'; // il numero si assegna quando l'app esce (regola del DESIGN.md comune)
const SEZIONI = {
  scadenze: { a: '/scadenze', nome: 'Scadenze', C: Scadenze, i: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4' },
  rubrica: { a: '/rubrica', nome: 'Rubrica', C: Rubrica, i: 'M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14c2 .8 3 3 3 6' },
  libro: { a: '/libro', nome: 'Libro soci', C: Libro, i: 'M4 5c3-1 6-1 8 1c2-2 5-2 8-1v14c-3-1-6-1-8 1c-2-2-5-2-8-1zM12 6v14' },
  quote: { a: '/quote', nome: 'Quote', C: Quote, i: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6' },
  organi: { a: '/organi', nome: 'Organi e verbali', C: Organi, i: 'M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5' },
  volontari: { a: '/volontari', nome: 'Volontari', C: Volontari, i: 'M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z' },
  sport: { a: '/sport', nome: 'Sport', C: Sport, i: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M3.5 9h17M3.5 15h17M12 3c-3 3-3 15 0 18M12 3c3 3 3 15 0 18' },
  ente: { a: '/ente', nome: 'Ente', C: Ente, i: 'M4 21V5l8-2v18M12 9h8v12M8 8v1M8 12v1M8 16v1M16 13v1M16 17v1M3 21h18' },
};
const IMPOSTAZIONI = { a: '/impostazioni', nome: 'Impostazioni', C: Impostazioni, i: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1' };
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

function Accesso({ primo }) {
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
        <Disco className="spazio__disco" /><span className="spazio__nome">Jazz<small>{org?.nome || 'Nessun ente'}</small></span>
        <svg className="icona" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg></button>
      <div className="spazio__menu" id="spazio-menu" hidden={!aperto}>
        {elenco.dati?.length > 1 && <label className="campo"><span className="campo__etichetta">Ente su cui lavori</span>
          <select value={org?.slug || ''} onChange={e => { scegli(e.target.value); setAperto(false); }}>
            {elenco.dati.map(o => <option key={o.slug} value={o.slug}>{o.nome}</option>)}</select></label>}
        {io.ruolo === 'admin' && <Link a="/ente/nuovo" className="btn btn--piccolo" onClick={() => setAperto(false)}>Aggiungi un ente</Link>}
        <div className="utente"><span className="utente__nome">{io.nome}</span><button type="button" className="btn btn--testo btn--piccolo" onClick={esci}>Esci</button></div>
      </div>
    </div>);
}

function Barra({ io, sezioni, sez }) {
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
        <Link a="/scadenze" className="voce voce--app"><Disco className="voce__disco" />Asso<span className="catalogo">{CATALOGO}</span></Link>
        <nav className="viste" aria-label="Viste di JazzAsso">
          {sezioni.map(s => <Link key={s.a} a={s.a} className="voce" aria-current={s === sez ? 'page' : undefined}><Icona d={s.i} />{s.nome}</Link>)}
        </nav>
        <div className="barra__piede">
          {io.ruolo === 'admin' && <Link a="/impostazioni" className="voce" aria-current={sez === IMPOSTAZIONI ? 'page' : undefined}><Icona d={IMPOSTAZIONI.i} />Impostazioni</Link>}
        </div>
      </div>
    </aside>);
}

function Guscio({ io }) {
  const { percorso } = usePercorso();
  const { org, elenco } = useOrg();
  if (elenco.caricamento && !elenco.dati) return null;
  // Nessun ente ancora: l'amministratore lo crea, gli altri aspettano l'invito giusto.
  if (!org || percorso === '/ente/nuovo') return (
    <main className="contenuto"><div className="pagina">
      {io.ruolo === 'admin' ? <NuovoEnte primo={!org} /> : <div className="vuoto"><p>Nessun ente assegnato al tuo account: chiedilo all'amministratore.</p></div>}
    </div></main>);
  if (percorso.startsWith('/stampa/')) return <Stampa />;
  const sezioni = org.moduli.map(m => SEZIONI[m]);
  const sez = (io.ruolo === 'admin' && percorso.startsWith('/impostazioni') && IMPOSTAZIONI) || sezioni.find(s => percorso.startsWith(s.a)) || SEZIONI.scadenze;
  return (
    <div className="guscio">
      <a className="salta" href="#contenuto">Vai al contenuto</a>
      <Barra io={io} sezioni={sezioni} sez={sez} />
      <div className="app">
        <header className="barra-alta">
          <nav className="percorso" aria-label="Percorso"><span>Jazz</span><span aria-hidden="true">/</span><Link a="/scadenze">Asso</Link><span aria-hidden="true">/</span><span aria-current="page">{sez.nome}</span></nav>
        </header>
        {io.ruolo === 'lettore' && <p className="nastro" role="status">Hai accesso in sola lettura: puoi guardare tutto, ma non cambiare nulla.</p>}
        <main id="contenuto" className="contenuto"><div className="pagina"><sez.C key={org.slug} /></div></main>
      </div>
    </div>);
}

export default function App() {
  const { percorso } = usePercorso();
  const io = useDati('/auth/io');
  useEffect(() => { if (io.dati?.utente && percorso === '/') vai('/scadenze', { sostituisci: true }); }, [io.dati, percorso]);
  if (!io.dati) return <main className="contenuto"><div className="pagina"><Stati stato={io} righe={3} vuoto={null}>{() => null}</Stati></div></main>;
  if (!io.dati.utente) return <Accesso primo={io.dati.primo} />;
  return <IoProvider value={io.dati.utente}><OrgProvider><Guscio io={io.dati.utente} /></OrgProvider></IoProvider>;
}
