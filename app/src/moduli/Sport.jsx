// Sport: tessere federali o di ente e certificati medici, ognuno con la sua scadenza.
import { useState } from 'react';
import { api } from '../api.js';
import { useOrg, useDati, Stati, Testata, Scrive, Campo, Finestra, useModulo, Errore, Invia, ScegliPersona, Etichetta, Allegati } from '../ui.jsx';
import { CERTIFICATI } from '../../../logica/certificati.js';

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

export default function Sport() {
  const { org } = useOrg();
  const s = useDati(`/org/${org.slug}/sport`);
  const [aperto, setAperto] = useState(null);
  return (
    <>
      <Testata titolo="Sport" sotto="Tessere e certificati medici. Le scadenze compaiono in Scadenze, con il sollecito pronto; per rinnovare, aggiorna la data. Per l'attività ludico-motoria il certificato non è obbligatorio."
        azioni={<Scrive><button type="button" className="btn btn--primario" onClick={() => setAperto('nuovo')}>Aggiungi</button></Scrive>} />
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
