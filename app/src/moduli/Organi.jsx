// Organi e verbali: chi ricopre cosa e da quando; verbali numerati per organo, bloccati dopo l'approvazione.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Link, usePercorso, impostaParametro } from '../router.jsx';
import { useOrg, useDati, Stati, Testata, Scrive, Campo, Finestra, useModulo, Errore, Invia, ScegliPersona, dataBreve, oggiISO, Allegati } from '../ui.jsx';

export const ORGANI = { assemblea: 'Assemblea dei soci', consiglio: 'Consiglio direttivo', controllo: 'Organo di controllo', altro: 'Altro' };

function Carica({ carica, chiudi, salvata }) {
  const { org } = useOrg();
  const m = useModulo(carica || { organo: 'consiglio', dal: oggiISO() }, async v => {
    await api(`/org/${org.slug}/cariche${carica ? '/' + carica.id : ''}`, { metodo: carica ? 'PUT' : 'POST', dati: v }); salvata();
  });
  return (
    <form className="modulo" onSubmit={m.manda}>
      <ScegliPersona valore={m.v.persona_id} cambia={x => m.cambia('persona_id', x)} />
      <Campo etichetta="Organo"><select {...m.campo('organo')}>{Object.entries(ORGANI).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
      <Campo etichetta="Carica" aiuto="Per esempio: presidente, vicepresidente, tesoriere, consigliere."><input {...m.campo('carica', { required: true, maxLength: 100 })} /></Campo>
      <div className="griglia-campi">
        <Campo etichetta="Dal"><input {...m.campo('dal', { type: 'date', required: true })} /></Campo>
        <Campo etichetta="Al" aiuto="Vuoto se è ancora in carica."><input {...m.campo('al', { type: 'date' })} /></Campo>
      </div>
      {carica?.id && <Allegati ambito="carica" rif={carica.id} titolo="Documenti della carica" vuoto="Accettazione della carica, delibera di nomina." />}
      {org.ets && org.runts ? <p className="tabella__meta">Nomine e cessazioni vanno depositate al RUNTS entro 30 giorni: la scadenza compare da sola.</p> : null}
      <Errore testo={m.errore} /><div className="modulo__azioni"><Invia attesa={m.attesa}>Salva</Invia><button type="button" className="btn" onClick={chiudi}>Annulla</button></div>
    </form>);
}

function Verbale({ verbale, chiudi, salvato }) {
  const { org } = useOrg();
  const v0 = useDati(verbale?.id && `/org/${org.slug}/verbali/${verbale.id}`);
  const bloccato = verbale?.stato === 'approvato';
  const m = useModulo({ organo: 'assemblea', data: oggiISO(), testo: '' }, async v => {
    await api(`/org/${org.slug}/verbali${verbale?.id ? '/' + verbale.id : ''}`, { metodo: verbale?.id ? 'PUT' : 'POST', dati: v }); salvato();
  });
  if (verbale?.id && v0.dati && m.v.id !== v0.dati.id) m.setV(v0.dati);
  const approva = async () => {
    if (!confirm('Dopo l\'approvazione il verbale non si potrà più modificare né cancellare. Approvare?')) return;
    await api(`/org/${org.slug}/verbali/${verbale.id}`, { metodo: 'PUT', dati: m.v });
    await api(`/org/${org.slug}/verbali/${verbale.id}/approva`, { metodo: 'POST' }); salvato();
  };
  const togli = async () => { if (!confirm('Cancellare la bozza?')) return; await api(`/org/${org.slug}/verbali/${verbale.id}`, { metodo: 'DELETE' }); salvato(); };
  if (verbale?.id && !v0.dati) return <Stati stato={v0} righe={4} vuoto={null}>{() => null}</Stati>;
  return (
    <form className="modulo" onSubmit={m.manda}>
      <fieldset disabled={bloccato} className="modulo">
        <div className="griglia-campi">
          <Campo etichetta="Organo"><select {...m.campo('organo')} disabled={!!verbale?.id}>{Object.entries(ORGANI).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
          <Campo etichetta="Data della riunione"><input {...m.campo('data', { type: 'date', required: true })} /></Campo>
        </div>
        <Campo etichetta="Titolo"><input {...m.campo('titolo', { required: true, maxLength: 200, placeholder: 'Approvazione del rendiconto 2026' })} /></Campo>
        <Campo etichetta="Testo del verbale"><textarea {...m.campo('testo', { rows: 14 })} /></Campo>
        {org.ets ? <label className="scelta"><input {...m.spunta('modifica_statuto')} />Questo verbale modifica lo statuto{org.runts ? ' (deposito al RUNTS entro 30 giorni)' : ''}</label> : null}
      </fieldset>
      {verbale?.id ? <Allegati ambito="verbale" rif={verbale.id} titolo="Allegati del verbale" vuoto="Foglio presenze, rendiconto, scansione firmata." /> : <p className="tabella__meta">Gli allegati si caricano dopo aver salvato la bozza.</p>}
      {bloccato && <p className="tabella__meta">Approvato il {dataBreve(verbale.approvato?.slice(0, 10))}: non si modifica più.</p>}
      <Errore testo={m.errore} />
      <div className="modulo__azioni">
        {!bloccato && <Scrive><Invia attesa={m.attesa}>Salva la bozza</Invia>{verbale?.id && <button type="button" className="btn" onClick={approva}>Approva e blocca</button>}</Scrive>}
        {verbale?.id && <Link a={`/stampa/verbale/${verbale.id}`} className="btn">Stampa o PDF</Link>}
        <button type="button" className="btn" onClick={chiudi}>Chiudi</button>
        {verbale?.id && !bloccato && <Scrive><button type="button" className="btn btn--pericolo" onClick={togli}>Cancella</button></Scrive>}
      </div>
    </form>);
}

export default function Organi() {
  const { org } = useOrg();
  const c = useDati(`/org/${org.slug}/cariche`), v = useDati(`/org/${org.slug}/verbali`);
  const [carica, setCarica] = useState(null), [verbale, setVerbaleStato] = useState(null);
  // Arrivando da Cerca (?verbale=id) si apre subito il verbale.
  const apri = usePercorso().parametri.get('verbale');
  useEffect(() => { const x = apri && v.dati?.find(y => String(y.id) === apri); if (x) setVerbaleStato(x); }, [apri, v.dati]);
  const setVerbale = x => { setVerbaleStato(x); if (!x && apri) impostaParametro('verbale', ''); };
  const togliCarica = async k => { if (!confirm(`Togliere la carica di ${k.nome}? Se è solo finita, scrivi la data di fine.`)) return; await api(`/org/${org.slug}/cariche/${k.id}`, { metodo: 'DELETE' }); c.ricarica(); };
  return (
    <>
      <Testata titolo="Organi e verbali" sotto={org.ets ? 'Il libro delle assemblee e quelli degli organi (art. 15 D.Lgs. 117/2017), con le cariche in corso.' : 'Chi ricopre le cariche e i verbali delle riunioni.'} />
      <section className="sezione">
        <div className="sezione__testa"><h2>Cariche</h2><Scrive><button type="button" className="btn" onClick={() => setCarica('nuova')}>Aggiungi una carica</button></Scrive></div>
        <Stati stato={c} righe={3} vuoto={<p>Nessuna carica. Aggiungi presidente e consiglio direttivo.</p>}>
          {lista => (
            <table className="tabella">
              <thead><tr><th>Persona</th><th>Carica</th><th>Organo</th><th>Periodo</th><th><span className="visually-hidden">Azioni</span></th></tr></thead>
              <tbody>{lista.map(k => (
                <tr key={k.id} className={k.al && k.al < oggiISO() ? 'riga--spenta' : ''}><td>{k.nome}</td><td>{k.carica}</td><td>{ORGANI[k.organo]}</td>
                  <td>dal {dataBreve(k.dal)}{k.al ? ` al ${dataBreve(k.al)}` : ''}</td>
                  <td className="azioni"><Scrive><button type="button" className="btn btn--piccolo btn--testo" onClick={() => setCarica(k)}>Modifica</button>
                    <button type="button" className="btn btn--piccolo btn--testo" onClick={() => togliCarica(k)}>Togli</button></Scrive></td></tr>))}</tbody>
            </table>)}
        </Stati>
      </section>
      <section className="sezione">
        <div className="sezione__testa"><h2>Verbali</h2><Scrive><button type="button" className="btn" onClick={() => setVerbale('nuovo')}>Nuovo verbale</button></Scrive></div>
        <Stati stato={v} righe={3} vuoto={<p>Nessun verbale. Il primo di solito è l'assemblea che approva il rendiconto o elegge il consiglio.</p>}>
          {lista => (
            <table className="tabella">
              <thead><tr><th>Data</th><th>Verbale</th><th>Organo</th><th>Stato</th></tr></thead>
              <tbody>{lista.map(x => (
                <tr key={x.id}><td>{dataBreve(x.data)}</td><td><button type="button" className="collegamento" onClick={() => setVerbale(x)}>n. {x.numero}, {x.titolo}</button></td>
                  <td>{ORGANI[x.organo]}</td><td>{x.stato === 'approvato' ? <span className="tag tag--fatto">Approvato</span> : <span className="tag">Bozza</span>}</td></tr>))}</tbody>
            </table>)}
        </Stati>
      </section>
      <Finestra aperta={!!carica} chiudi={() => setCarica(null)} titolo={carica?.id ? `Carica di ${carica.nome}` : 'Nuova carica'}>
        <Carica key={carica?.id || 'n'} carica={carica?.id ? carica : null} chiudi={() => setCarica(null)} salvata={() => { setCarica(null); c.ricarica(); }} />
      </Finestra>
      <Finestra aperta={!!verbale} chiudi={() => setVerbale(null)} titolo={verbale?.id ? `Verbale n. ${verbale.numero}` : 'Nuovo verbale'} larga>
        <Verbale key={verbale?.id || 'n'} verbale={verbale?.id ? verbale : null} chiudi={() => setVerbale(null)} salvato={() => { setVerbale(null); v.ricarica(); }} />
      </Finestra>
    </>);
}
