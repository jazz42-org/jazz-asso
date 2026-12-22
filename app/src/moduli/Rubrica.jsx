// La rubrica comune: soci, volontari, tesserati e contatti dell'ente. Le altre app Jazz la leggono.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { usePercorso, impostaParametro } from '../router.jsx';
import { useOrg, useDati, Stati, Testata, Scrive, Campo, Finestra, useModulo, Errore, Invia, Colore, Allegati, Etichetta, dataBreve } from '../ui.jsx';
import { RUOLI_FISSI as NOMI, useProprieta, useRuoli, nomeRuolo, ValoreProprieta, CampoProprieta, GestisciProprieta, GestisciRuoli } from '../Proprieta.jsx';

const DOCUMENTI = { carta_identita: "Carta d'identità", passaporto: 'Passaporto', patente: 'Patente', permesso_soggiorno: 'Permesso di soggiorno', altro: 'Altro' };
const Ruolo = ({ r, ruoli }) => { const [n, c] = nomeRuolo(r, ruoli); return c ? <Colore colore={c}>{n}</Colore> : <span className="tag tag--attivo">{n}</span>; };
const CONSENSI = [['comunicazioni', 'Comunicazioni dell\'associazione'], ['newsletter', 'Newsletter'], ['foto', 'Foto e video pubblicati']];

function SchedaPersona({ persona, chiudi, salvata, proprieta, ruoli }) {
  const { org } = useOrg();
  const m = useModulo({ ...persona, ruoli: (persona?.ruoli || ['contatto']).filter(r => r !== 'socio'), consensi: persona?.consensi || {}, extra: persona?.extra || {} }, async v => {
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
        {['volontario', 'tesserato', 'contatto', ...ruoli.map(r => r.chiave)].map(r => <label key={r} className="scelta"><input type="checkbox" checked={m.v.ruoli.includes(r)} onChange={e => ruolo(r, e.target.checked)} /><Ruolo r={r} ruoli={ruoli} /></label>)}
        {m.v.ruoli.includes('volontario') && <label className="scelta"><input {...m.spunta('non_occasionale')} />Volontario non occasionale (va nel registro)</label>}
      </fieldset>
      <p className="tabella__meta">Si diventa soci dal Libro soci, con la data di ammissione.</p>
      <fieldset className="scelte scelte--riga"><legend className="campo__etichetta">Consensi</legend>
        {CONSENSI.map(([k, nome]) => <label key={k} className="scelta"><input type="checkbox" checked={m.v.consensi[k] === 1} onChange={e => m.cambia('consensi', { ...m.v.consensi, [k]: e.target.checked ? 1 : 0 })} />{nome}</label>)}
      </fieldset>
      {proprieta.length > 0 && <div className="griglia-campi">{proprieta.map(p =>
        <CampoProprieta key={p.id} p={p} valore={m.v.extra[p.id]} cambia={x => m.cambia('extra', { ...m.v.extra, [p.id]: x })} />)}</div>}
      <details className="dettagli" open={!!(persona?.doc_tipo || persona?.tessera_numero)}><summary>Documento d'identità e tessera</summary>
        <div className="griglia-campi">
          <Campo etichetta="Documento"><select {...m.campo('doc_tipo')}><option value="">—</option>{Object.entries(DOCUMENTI).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
          <Campo etichetta="Numero del documento"><input {...m.campo('doc_numero', { maxLength: 40 })} /></Campo>
          <Campo etichetta="Scadenza del documento"><input {...m.campo('doc_scadenza', { type: 'date' })} /></Campo>
          <Campo etichetta="Numero di tessera"><input {...m.campo('tessera_numero', { maxLength: 40 })} /></Campo>
          <Campo etichetta="Tessera emessa il"><input {...m.campo('tessera_emessa', { type: 'date' })} /></Campo>
          <Campo etichetta="Tessera scade il"><input {...m.campo('tessera_scadenza', { type: 'date' })} /></Campo>
        </div></details>
      <Campo etichetta="Note"><textarea {...m.campo('note', { maxLength: 2000, rows: 3 })} /></Campo>
      {persona?.id ? <Allegati ambito="persona" rif={persona.id} titolo="Documenti della persona" vuoto="Nessun documento: carta d'identità, certificati, moduli firmati." />
        : <p className="tabella__meta">I documenti si caricano dopo aver salvato la persona.</p>}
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
  const q = parametri.get('q') || '', ruolo = parametri.get('ruolo') || '', apri = parametri.get('persona');
  const prop = useProprieta('persone'), ru = useRuoli();
  const proprieta = prop.dati || [], ruoli = ru.dati || [];
  const p = useDati(`/org/${org.slug}/persone?${new URLSearchParams({ ...(q && { q }), ...(ruolo && { ruolo }) })}`);
  const [aperta, setAperta] = useState(null); // null, 'nuova', 'importa', 'colonne' o una persona
  const chiudi = () => { setAperta(null); if (apri) impostaParametro('persona', ''); }, salvata = () => { chiudi(); p.ricarica(); };
  // Arrivando da Cerca (?persona=id) si apre subito la scheda.
  useEffect(() => { const x = apri && p.dati?.find(y => String(y.id) === apri); if (x) setAperta(x); }, [apri, p.dati]);
  const cambiate = () => { prop.ricarica(); ru.ricarica(); p.ricarica(); };
  return (
    <>
      <Testata titolo="Rubrica" sotto="Soci, volontari, tesserati e contatti dell'ente. È la rubrica comune delle app Jazz."
        azioni={<Scrive><button type="button" className="btn" onClick={() => setAperta('colonne')}>Proprietà e ruoli</button>
          <button type="button" className="btn" onClick={() => setAperta('importa')}>Importa da CSV</button>
          <button type="button" className="btn btn--primario" onClick={() => setAperta('nuova')}>Aggiungi una persona</button></Scrive>} />
      <div className="vassoio">
        <Campo etichetta="Cerca"><input type="search" defaultValue={q} placeholder="Nome o email" onChange={e => impostaParametro('q', e.target.value)} /></Campo>
        <Campo etichetta="Ruolo"><select value={ruolo} onChange={e => impostaParametro('ruolo', e.target.value)}>
          <option value="">Tutti</option>{Object.entries(NOMI).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          {ruoli.map(r => <option key={r.chiave} value={r.chiave}>{r.nome}</option>)}</select></Campo>
      </div>
      <Stati stato={p} vuoto={<p>{q || ruolo ? 'Nessuno con questi filtri.' : 'La rubrica è vuota: aggiungi una persona o importa un file.'}</p>}>
        {lista => (<>
          <p className="conta">{lista.length} {lista.length === 1 ? 'persona' : 'persone'}</p>
          <div className="tabella__scorri"><table className="tabella">
            <thead><tr><th>Nome</th><th>Contatti</th><th>Ruoli</th><th>Tessera</th>{proprieta.map(c => <th key={c.id}>{c.nome}</th>)}</tr></thead>
            <tbody>{lista.map(x => (
              <tr key={x.id}>
                <td><button type="button" className="collegamento" onClick={() => setAperta(x)}>{`${x.cognome} ${x.nome}`.trim()}</button>
                  {x.numero_socio && <span className="tabella__meta">Socio n. {x.numero_socio}</span>}</td>
                <td>{x.email}{x.telefono && <span className="tabella__meta">{x.telefono}</span>}</td>
                <td><span className="tags">{x.ruoli.map(r => <Ruolo key={r} r={r} ruoli={ruoli} />)}</span></td>
                <td>{x.tessera_numero}{x.tessera_scadenza && <span className="tabella__meta"><Etichetta data={x.tessera_scadenza} /></span>}</td>
                {proprieta.map(c => <td key={c.id}><ValoreProprieta p={c} valore={x.extra?.[c.id]} /></td>)}
              </tr>))}</tbody>
          </table></div></>)}
      </Stati>
      <Finestra aperta={aperta === 'importa'} chiudi={chiudi} titolo="Importa da CSV"><Importa chiudi={chiudi} fatto={p.ricarica} /></Finestra>
      <Finestra aperta={aperta === 'colonne'} chiudi={chiudi} titolo="Proprietà e ruoli della rubrica" larga>
        <h3>Proprietà</h3><GestisciProprieta tabella="persone" cambiate={cambiate} /><h3>Ruoli</h3><GestisciRuoli cambiate={cambiate} /></Finestra>
      <Finestra aperta={!!aperta?.id || aperta === 'nuova'} chiudi={chiudi} titolo={aperta?.id ? `${aperta.nome} ${aperta.cognome}` : 'Nuova persona'} larga>
        {(aperta?.id || aperta === 'nuova') && <SchedaPersona key={aperta?.id || 'nuova'} persona={aperta?.id ? aperta : null} chiudi={chiudi} salvata={salvata} proprieta={proprieta} ruoli={ruoli} />}
      </Finestra>
    </>);
}
