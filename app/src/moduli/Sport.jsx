// Sport, in due schede: tessere e certificati medici; strutture e locazioni (affitti, concessioni, convenzioni, licenze d'uso).
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { usePercorso, impostaParametro } from '../router.jsx';
import { useOrg, useDati, Stati, Testata, Scrive, Campo, Finestra, useModulo, Errore, Invia, ScegliPersona, Etichetta, Allegati, euro, euroCampo, dataBreve } from '../ui.jsx';
import { CERTIFICATI, STRUTTURE, PERIODI } from '../../../logica/certificati.js';

function Documento({ doc, chiudi, salvato }) {
  const { org } = useOrg();
  const m = useModulo(doc || { tipo: 'certificato', categoria: 'non_agonistico' }, async v => { await api(`/org/${org.slug}/sport${doc ? '/' + doc.id : ''}`, { metodo: doc ? 'PUT' : 'POST', dati: v }); salvato(); });
  const togli = async () => { if (!confirm('Togliere questo documento?')) return; await api(`/org/${org.slug}/sport/${doc.id}`, { metodo: 'DELETE' }); salvato(); };
  return (
    <form className="modulo" onSubmit={m.manda}>
      <ScegliPersona valore={m.v.persona_id} cambia={x => m.cambia('persona_id', x)} etichetta="Atleta o tesserato" />
      <Campo etichetta="Tipo"><select {...m.campo('tipo')}><option value="certificato">Certificato medico</option><option value="tessera">Tessera</option></select></Campo>
      {m.v.tipo === 'tessera'
        ? <div className="griglia-campi"><Campo etichetta="Federazione o ente"><input {...m.campo('ente', { maxLength: 100 })} /></Campo><Campo etichetta="Numero di tessera"><input {...m.campo('numero', { maxLength: 40 })} /></Campo></div>
        : <Campo etichetta="Tipo di certificato" aiuto={CERTIFICATI[m.v.categoria || 'non_agonistico'] && `${CERTIFICATI[m.v.categoria || 'non_agonistico'].aiuto} Norma: ${CERTIFICATI[m.v.categoria || 'non_agonistico'].norma}.`}>
          <select {...m.campo('categoria')}>{Object.entries(CERTIFICATI).map(([k, c]) => <option key={k} value={k}>{c.nome}</option>)}</select></Campo>}
      <Campo etichetta="Scadenza" aiuto={m.v.tipo === 'certificato' ? 'Di solito un anno dalla visita.' : ''}><input {...m.campo('scadenza', { type: 'date' })} /></Campo>
      {doc?.id && <Allegati ambito="sport" rif={doc.id} titolo="Copia del documento" vuoto="Carica la copia del certificato o della tessera." />}
      <Errore testo={m.errore} /><div className="modulo__azioni"><Invia attesa={m.attesa}>Salva</Invia><button type="button" className="btn" onClick={chiudi}>Annulla</button>
        {doc && <button type="button" className="btn btn--pericolo" onClick={togli}>Togli</button>}</div>
    </form>);
}

function Tessere({ nuovo, setNuovo }) {
  const { org } = useOrg();
  const s = useDati(`/org/${org.slug}/sport`, [org.slug]);
  const [aperto, setAperto] = useState(null);
  useEffect(() => { if (nuovo) { setAperto('nuovo'); setNuovo(false); } }, [nuovo]);
  return (
    <>
      <Stati stato={s} vuoto={<p>Nessuna tessera o certificato. Aggiungi gli atleti in Rubrica, poi i loro documenti qui.</p>}>
        {lista => (
          <table className="tabella">
            <thead><tr><th>Persona</th><th>Documento</th><th>Scadenza</th><th><span className="visually-hidden">Azioni</span></th></tr></thead>
            <tbody>{lista.map(x => <tr key={x.id}><td>{x.nome}</td>
              <td>{x.tipo === 'tessera' ? `Tessera ${x.ente || ''}` : `Certificato ${(CERTIFICATI[x.categoria]?.nome || (x.agonistico ? 'agonistico' : 'non agonistico')).toLowerCase()}`}{x.numero && <span className="tabella__meta">n. {x.numero}</span>}</td>
              <td><Etichetta data={x.scadenza} /></td>
              <td className="azioni"><Scrive><button type="button" className="btn btn--piccolo btn--testo" onClick={() => setAperto(x)}>Modifica</button></Scrive></td></tr>)}</tbody>
          </table>)}
      </Stati>
      <Finestra aperta={!!aperto} chiudi={() => setAperto(null)} titolo={aperto?.id ? `Documento di ${aperto.nome}` : 'Nuovo documento'}>
        <Documento key={aperto?.id || 'n'} doc={aperto?.id ? aperto : null} chiudi={() => setAperto(null)} salvato={() => { setAperto(null); s.ricarica(); }} />
      </Finestra>
    </>);
}

function Struttura({ x, chiudi, salvato }) {
  const { org } = useOrg();
  const m = useModulo(x ? { ...x, importo: euroCampo(x.importo_cent) } : { tipo: 'affitto', periodo: 'mese' }, async v => { await api(`/org/${org.slug}/strutture${x ? '/' + x.id : ''}`, { metodo: x ? 'PUT' : 'POST', dati: v }); salvato(); });
  const togli = async () => { if (!confirm('Togliere questa struttura?')) return; await api(`/org/${org.slug}/strutture/${x.id}`, { metodo: 'DELETE' }); salvato(); };
  return (
    <form className="modulo" onSubmit={m.manda}>
      <div className="griglia-campi">
        <Campo etichetta="Struttura"><input required maxLength={120} placeholder="Palestra della scuola, campo comunale…" {...m.campo('nome')} /></Campo>
        <Campo etichetta="Tipo di accordo"><select {...m.campo('tipo')}>{Object.entries(STRUTTURE).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
        <Campo etichetta="Chi dà la struttura" aiuto="Comune, scuola, società, proprietario."><input maxLength={120} {...m.campo('controparte')} /></Campo>
        <Campo etichetta="Indirizzo"><input maxLength={200} {...m.campo('indirizzo')} /></Campo>
        <Campo etichetta="Inizio"><input type="date" {...m.campo('inizio')} /></Campo>
        <Campo etichetta="Scadenza"><input type="date" {...m.campo('scadenza')} /></Campo>
        <Campo etichetta="Preavviso per la disdetta" aiuto="In giorni. Va in Scadenze come ultimo giorno utile."><input type="number" min={0} max={730} {...m.campo('preavviso_giorni')} /></Campo>
        <Campo etichetta="Costo"><input inputMode="decimal" placeholder="0,00" {...m.campo('importo')} /></Campo>
        <Campo etichetta="Ogni"><select {...m.campo('periodo')}><option value="">—</option>{Object.entries(PERIODI).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
      </div>
      <Campo etichetta="Note" aiuto="Orari, chiavi, pulizie, assicurazione richiesta, deposito cauzionale."><textarea rows={3} maxLength={2000} {...m.campo('note')} /></Campo>
      {x?.id && <Allegati ambito="struttura" rif={x.id} titolo="Contratto e documenti" vuoto="Carica il contratto, la concessione o la convenzione firmata." />}
      <Errore testo={m.errore} /><div className="modulo__azioni"><Invia attesa={m.attesa}>Salva</Invia><button type="button" className="btn" onClick={chiudi}>Annulla</button>
        {x && <button type="button" className="btn btn--pericolo" onClick={togli}>Togli</button>}</div>
    </form>);
}

function Strutture({ nuovo, setNuovo }) {
  const { org } = useOrg();
  const s = useDati(`/org/${org.slug}/strutture`, [org.slug]);
  const [aperto, setAperto] = useState(null);
  useEffect(() => { if (nuovo) { setAperto('nuovo'); setNuovo(false); } }, [nuovo]);
  return (
    <>
      <Stati stato={s} vuoto={<p>Nessuna struttura. Aggiungi la palestra, il campo o la sala che usate, con il contratto o la concessione.</p>}>
        {lista => (
          <table className="tabella">
            <thead><tr><th>Struttura</th><th>Accordo</th><th>Costo</th><th>Scadenza</th><th><span className="visually-hidden">Azioni</span></th></tr></thead>
            <tbody>{lista.map(x => <tr key={x.id}>
              <td>{x.nome}{x.indirizzo && <span className="tabella__meta">{x.indirizzo}</span>}</td>
              <td>{STRUTTURE[x.tipo]}{x.controparte && <span className="tabella__meta">con {x.controparte}</span>}</td>
              <td>{x.importo_cent != null ? `${euro(x.importo_cent)} ${PERIODI[x.periodo] || ''}` : ''}</td>
              <td><Etichetta data={x.scadenza} />{x.preavviso_giorni ? <span className="tabella__meta">disdetta {x.preavviso_giorni} giorni prima</span> : null}{x.inizio && <span className="tabella__meta">dal {dataBreve(x.inizio)}</span>}</td>
              <td className="azioni"><Scrive><button type="button" className="btn btn--piccolo btn--testo" onClick={() => setAperto(x)}>Modifica</button></Scrive></td></tr>)}</tbody>
          </table>)}
      </Stati>
      <Finestra aperta={!!aperto} chiudi={() => setAperto(null)} titolo={aperto?.id ? aperto.nome : 'Nuova struttura'} larga>
        <Struttura key={aperto?.id || 'n'} x={aperto?.id ? aperto : null} chiudi={() => setAperto(null)} salvato={() => { setAperto(null); s.ricarica(); }} />
      </Finestra>
    </>);
}

export default function Sport() {
  const { parametri } = usePercorso();
  const vista = parametri.get('vista') === 'strutture' ? 'strutture' : 'tessere';
  const [nuovo, setNuovo] = useState(false);
  return (
    <>
      <Testata titolo="Sport" sotto={vista === 'tessere'
        ? "Tessere e certificati medici. Le scadenze compaiono in Scadenze, con il sollecito pronto; per rinnovare, aggiorna la data. Per l'attività ludico-motoria il certificato non è obbligatorio."
        : 'Campi, palestre e sale che usate: affitti, concessioni, convenzioni e licenze d\'uso, con contratto, costo e disdetta. Le scadenze vanno in Scadenze.'}
        azioni={<Scrive><button type="button" className="btn btn--primario" onClick={() => setNuovo(true)}>Aggiungi</button></Scrive>} />
      <div className="schede" role="tablist">
        {[['tessere', 'Tessere e certificati medici'], ['strutture', 'Strutture e locazioni']].map(([k, n]) => <button key={k} type="button" role="tab" className="scheda" aria-selected={vista === k} onClick={() => impostaParametro('vista', k === 'tessere' ? '' : k)}>{n}</button>)}
      </div>
      {vista === 'tessere' ? <Tessere nuovo={nuovo} setNuovo={setNuovo} /> : <Strutture nuovo={nuovo} setNuovo={setNuovo} />}
    </>);
}
