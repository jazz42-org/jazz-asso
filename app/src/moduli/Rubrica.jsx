// La rubrica comune: soci, volontari, tesserati e contatti dell'ente. Le altre app Jazz la leggono.
import { useState } from 'react';
import { api } from '../api.js';
import { usePercorso, impostaParametro } from '../router.jsx';
import { useOrg, useDati, Stati, Testata, Scrive, Campo, Finestra, useModulo, Errore, Invia } from '../ui.jsx';

const NOMI = { socio: 'Socio', volontario: 'Volontario', tesserato: 'Tesserato', contatto: 'Contatto' };
const CONSENSI = [['comunicazioni', 'Comunicazioni dell\'associazione'], ['newsletter', 'Newsletter'], ['foto', 'Foto e video pubblicati']];

function SchedaPersona({ persona, chiudi, salvata }) {
  const { org } = useOrg();
  const m = useModulo({ ...persona, ruoli: (persona?.ruoli || ['contatto']).filter(r => r !== 'socio'), consensi: persona?.consensi || {} }, async v => {
    await api(`/org/${org.slug}/persone${persona?.id ? '/' + persona.id : ''}`, { metodo: persona?.id ? 'PUT' : 'POST', dati: v });
    salvata();
  });
  const ruolo = (r, si) => m.cambia('ruoli', si ? [...m.v.ruoli, r] : m.v.ruoli.filter(x => x !== r));
  const togli = async () => {
    if (!confirm(`Cancellare ${persona.nome} ${persona.cognome} dalla rubrica?`)) return;
    try { await api(`/org/${org.slug}/persone/${persona.id}`, { metodo: 'DELETE' }); salvata(); } catch (e) { alert(e.message); }
  };
  return (
    <form className="modulo" onSubmit={m.manda}>
      <div className="griglia-campi">
        <Campo etichetta="Nome"><input {...m.campo('nome', { maxLength: 100, autoFocus: true })} /></Campo>
        <Campo etichetta="Cognome"><input {...m.campo('cognome', { maxLength: 100 })} /></Campo>
        <Campo etichetta="Email"><input {...m.campo('email', { type: 'email' })} /></Campo>
        <Campo etichetta="Telefono"><input {...m.campo('telefono', { type: 'tel', maxLength: 40 })} /></Campo>
        <Campo etichetta="Data di nascita"><input {...m.campo('data_nascita', { type: 'date' })} /></Campo>
        <Campo etichetta="Codice fiscale" aiuto="Serve per tesseramenti e ricevute."><input {...m.campo('codice_fiscale', { maxLength: 16 })} /></Campo>
      </div>
      <Campo etichetta="Indirizzo"><input {...m.campo('indirizzo')} /></Campo>
      <fieldset className="scelte scelte--riga"><legend className="campo__etichetta">Ruoli</legend>
        {['volontario', 'tesserato', 'contatto'].map(r => <label key={r} className="scelta"><input type="checkbox" checked={m.v.ruoli.includes(r)} onChange={e => ruolo(r, e.target.checked)} />{NOMI[r]}</label>)}
        {m.v.ruoli.includes('volontario') && <label className="scelta"><input {...m.spunta('non_occasionale')} />Volontario non occasionale (va nel registro)</label>}
      </fieldset>
      <p className="tabella__meta">Si diventa soci dal Libro soci, con la data di ammissione.</p>
      <fieldset className="scelte scelte--riga"><legend className="campo__etichetta">Consensi</legend>
        {CONSENSI.map(([k, nome]) => <label key={k} className="scelta"><input type="checkbox" checked={m.v.consensi[k] === 1} onChange={e => m.cambia('consensi', { ...m.v.consensi, [k]: e.target.checked ? 1 : 0 })} />{nome}</label>)}
      </fieldset>
      <Campo etichetta="Note"><textarea {...m.campo('note', { maxLength: 2000, rows: 3 })} /></Campo>
      <Errore testo={m.errore} />
      <div className="modulo__azioni"><Invia attesa={m.attesa}>Salva</Invia><button type="button" className="btn" onClick={chiudi}>Annulla</button>
        {persona?.id && <button type="button" className="btn btn--pericolo" onClick={togli}>Cancella</button>}</div>
    </form>);
}

function Importa({ chiudi, fatto }) {
  const { org } = useOrg();
  const [csv, setCsv] = useState(''), [prova, setProva] = useState(null), [esito, setEsito] = useState(null), [errore, setErrore] = useState('');
  const leggi = async f => { setErrore(''); setEsito(null); const t = await f.text(); setCsv(t); try { setProva(await api(`/org/${org.slug}/persone/importa`, { metodo: 'POST', dati: { csv: t, prova: true } })); } catch (e) { setErrore(e.message); } };
  const importa = async () => { try { setEsito(await api(`/org/${org.slug}/persone/importa`, { metodo: 'POST', dati: { csv } })); fatto(); } catch (e) { setErrore(e.message); } };
  return (
    <div className="modulo">
      <p>Un file CSV, anche salvato da Excel. Colonne riconosciute: nome, cognome, email, telefono, data di nascita, codice fiscale, indirizzo, ruolo (socio, volontario, tesserato, contatto).</p>
      <Campo etichetta="File CSV"><input type="file" accept=".csv,text/csv" onChange={e => e.target.files[0] && leggi(e.target.files[0])} /></Campo>
      {prova && !esito && <p><strong>{prova.persone}</strong> persone pronte da importare.{prova.errori.length > 0 && ` ${prova.errori.length} righe saltate:`}</p>}
      {(esito || prova)?.errori?.length > 0 && <ul className="errori">{(esito || prova).errori.slice(0, 20).map(e => <li key={e}>{e}</li>)}</ul>}
      {esito && <p role="status"><strong>{esito.importate}</strong> persone importate.{esito.da_ammettere > 0 && ` ${esito.da_ammettere} indicate come soci: ammettile dal Libro soci con la data vera.`}</p>}
      <Errore testo={errore} />
      <div className="modulo__azioni">
        {!esito && <button type="button" className="btn btn--primario" disabled={!prova?.persone} onClick={importa}>Importa</button>}
        <button type="button" className="btn" onClick={chiudi}>{esito ? 'Chiudi' : 'Annulla'}</button></div>
    </div>);
}

export default function Rubrica() {
  const { org } = useOrg();
  const { parametri } = usePercorso();
  const q = parametri.get('q') || '', ruolo = parametri.get('ruolo') || '';
  const p = useDati(`/org/${org.slug}/persone?${new URLSearchParams({ ...(q && { q }), ...(ruolo && { ruolo }) })}`);
  const [aperta, setAperta] = useState(null); // null, 'nuova', 'importa' o una persona
  const chiudi = () => setAperta(null), salvata = () => { setAperta(null); p.ricarica(); };
  return (
    <>
      <Testata titolo="Rubrica" sotto="Soci, volontari, tesserati e contatti dell'ente. È la rubrica comune delle app Jazz."
        azioni={<Scrive><button type="button" className="btn" onClick={() => setAperta('importa')}>Importa da CSV</button>
          <button type="button" className="btn btn--primario" onClick={() => setAperta('nuova')}>Aggiungi una persona</button></Scrive>} />
      <div className="vassoio">
        <Campo etichetta="Cerca"><input type="search" defaultValue={q} placeholder="Nome o email" onChange={e => impostaParametro('q', e.target.value)} /></Campo>
        <Campo etichetta="Ruolo"><select value={ruolo} onChange={e => impostaParametro('ruolo', e.target.value)}>
          <option value="">Tutti</option>{Object.entries(NOMI).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
      </div>
      <Stati stato={p} vuoto={<p>{q || ruolo ? 'Nessuno con questi filtri.' : 'La rubrica è vuota: aggiungi una persona o importa un file.'}</p>}>
        {lista => (<>
          <p className="conta">{lista.length} {lista.length === 1 ? 'persona' : 'persone'}</p>
          <table className="tabella">
            <thead><tr><th>Nome</th><th>Contatti</th><th>Ruoli</th></tr></thead>
            <tbody>{lista.map(x => (
              <tr key={x.id}>
                <td><button type="button" className="collegamento" onClick={() => setAperta(x)}>{`${x.cognome} ${x.nome}`.trim()}</button>
                  {x.numero_socio && <span className="tabella__meta">Socio n. {x.numero_socio}</span>}</td>
                <td>{x.email}{x.telefono && <span className="tabella__meta">{x.telefono}</span>}</td>
                <td><span className="tags">{x.ruoli.map(r => <span key={r} className={'tag' + (r === 'socio' ? ' tag--attivo' : '')}>{NOMI[r]}</span>)}</span></td>
              </tr>))}</tbody>
          </table></>)}
      </Stati>
      <Finestra aperta={aperta === 'importa'} chiudi={chiudi} titolo="Importa da CSV"><Importa chiudi={chiudi} fatto={p.ricarica} /></Finestra>
      <Finestra aperta={!!aperta && aperta !== 'importa'} chiudi={chiudi} titolo={aperta?.id ? `${aperta.nome} ${aperta.cognome}` : 'Nuova persona'} larga>
        <SchedaPersona key={aperta?.id || 'nuova'} persona={aperta?.id ? aperta : null} chiudi={chiudi} salvata={salvata} />
      </Finestra>
    </>);
}
