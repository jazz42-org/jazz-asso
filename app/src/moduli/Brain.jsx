// Brain dell'ente: domande ai documenti caricati e alle app Jazz collegate, con le fonti; collegamenti e PIF per l'amministratore.
import { useState } from 'react';
import { api } from '../api.js';
import { Link } from '../router.jsx';
import { useOrg, useIo, useDati, Stati, Testata, Campo, CampoPassword, Errore, Invia, useModulo, dataBreve } from '../ui.jsx';

function Chiedi() {
  const { org } = useOrg();
  const [esito, setEsito] = useState(null);
  const m = useModulo({ domanda: '' }, async v => { setEsito(null); setEsito(await api(`/org/${org.slug}/brain/chiedi`, { metodo: 'POST', dati: v })); });
  return (
    <section className="foglio">
      <h2>Chiedi ai documenti</h2>
      <form className="modulo" onSubmit={m.manda}>
        <Campo etichetta="Domanda" aiuto="Per esempio: chi approva il bilancio? Quanto dura il consiglio direttivo?"><textarea rows={2} required maxLength={1000} {...m.campo('domanda')} /></Campo>
        <Errore testo={m.errore} />
        <div className="modulo__azioni"><Invia attesa={m.attesa}>Chiedi</Invia></div>
      </form>
      {esito && <div className="brain__risposta" aria-live="polite">
        {esito.risposta ? <p className="brain__testo">{esito.risposta}</p> : <p className="tabella__meta">{esito.nota}</p>}
        {esito.fonti.length > 0 && <><h3>Fonti</h3><ol className="brain__fonti">{esito.fonti.map(f => (
          <li key={f.n}>{f.id ? <Link a={`/documento/${f.id}`}>{f.nome}</Link> : <strong>{f.nome}</strong>}{f.app && <span className="tag">{f.app}</span>}
            <span className="tabella__meta">{f.estratto}…</span></li>))}</ol></>}
        {esito.modello && <p className="tabella__meta">Risposta di {esito.modello}. Controlla sempre le fonti.</p>}
      </div>}
    </section>);
}

function Documenti() {
  const { org } = useOrg();
  const d = useDati(`/org/${org.slug}/documenti`, [org.slug]);
  return (
    <section className="foglio">
      <h2>Cosa sa il brain</h2>
      <p className="tabella__meta">Ogni file caricato nei moduli entra qui. Le scansioni e le foto senza testo non si leggono ancora: carica il PDF con il testo o il Word.</p>
      <Stati stato={d} vuoto={<p>Nessun documento. Caricane uno in Ente, Organi o Quote.</p>}>{lista => {
        const letti = lista.filter(x => x.letto).length;
        return <><p><strong>{letti} di {lista.length}</strong> documenti hanno il testo leggibile.</p>
          <ul className="brain__documenti">{lista.slice(0, 30).map(x => <li key={x.id}><Link a={`/documento/${x.id}`}>{x.nome}</Link> <span className="tabella__meta">{x.ambito}, {dataBreve(x.creato.slice(0, 10))}</span>{!x.letto && <span className="tag tag--giallo">senza testo</span>}</li>)}</ul></>;
      }}</Stati>
    </section>);
}

function Collegamenti() {
  const { org } = useOrg();
  const d = useDati(`/org/${org.slug}/collegamenti`, [org.slug]);
  const m = useModulo({ nome: '', url: '', chiave: '' }, async v => { await api(`/org/${org.slug}/collegamenti`, { metodo: 'POST', dati: v }); m.setV({ nome: '', url: '', chiave: '' }); d.ricarica(); });
  const togli = async c => { if (!confirm(`Scollegare «${c.nome}»?`)) return; await api(`/org/${org.slug}/collegamenti/${c.id}`, { metodo: 'DELETE' }); d.ricarica(); };
  return (
    <section className="foglio">
      <h2>App Jazz collegate</h2>
      <p className="tabella__meta">Il brain chiede anche a loro e la loro posta arriva nell'inbox di JazzAsso, scheda App Jazz: JazzGrant, JazzDonor, un'altra JazzAsso. Serve l'indirizzo dell'app e una chiave creata lì. Le app collegate vedono solo i documenti dell'ente, mai rubrica e soci.</p>
      <Stati stato={d} vuoto={<p>Nessuna app collegata.</p>}>{l => <ul className="brain__documenti">{l.map(c => <li key={c.id}><strong>{c.nome}</strong> <span className="tabella__meta">{c.url}</span>{c.posta_stato && <span className={'tag' + (c.posta_stato === 'ok' ? ' tag--verde' : '')}>posta: {c.posta_stato}</span>} <button type="button" className="btn btn--piccolo btn--testo" onClick={() => togli(c)}>Scollega</button></li>)}</ul>}</Stati>
      <form className="modulo" onSubmit={m.manda}>
        <div className="griglia-campi">
          <Campo etichetta="Nome"><input required maxLength={60} placeholder="JazzGrant" {...m.campo('nome')} /></Campo>
          <Campo etichetta="Indirizzo"><input required type="url" placeholder="https://…" {...m.campo('url')} /></Campo>
          <CampoPassword etichetta="Chiave" required autoComplete="off" {...m.campo('chiave')} />
        </div>
        <Errore testo={m.errore} />
        <div className="modulo__azioni"><Invia attesa={m.attesa}>Collega</Invia></div>
      </form>
    </section>);
}

function AttivaPif() {
  const { org, elenco } = useOrg();
  const d = useDati(`/org/${org.slug}/pif`, [org.slug]);
  const [errore, setErrore] = useState('');
  const cambia = async attivo => { setErrore(''); try { await api(`/org/${org.slug}/pif`, { metodo: 'PUT', dati: { ...d.dati.dati, attivo } }); d.ricarica(); elenco.ricarica(); } catch (e) { setErrore(e.message); } };
  return (
    <section className="foglio">
      <h2>PIF per i progetti europei</h2>
      <p className="tabella__meta">Il Partner Information Form serve a chi entra in progetti Erasmus+ e simili. Se lo accendi compare nel menu, con la bozza scritta dall'AI dai vostri documenti.</p>
      <Stati stato={d}>{p => <label className="scelta"><input type="checkbox" checked={p.attivo} onChange={e => cambia(e.target.checked)} /> Mostra il modulo PIF</label>}</Stati>
      <Errore testo={errore} />
    </section>);
}

export default function Brain() {
  const admin = useIo()?.ruolo === 'admin';
  return (
    <>
      <Testata titolo="Brain" sotto="Tutto quello che l'ente ha caricato, da interrogare in italiano semplice." />
      <Chiedi />
      <Documenti />
      {admin && <Collegamenti />}
      {admin && <AttivaPif />}
    </>);
}
