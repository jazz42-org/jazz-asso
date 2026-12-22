// Volontari (art. 17 e 18 D.Lgs. 117/2017): registro dei non occasionali e polizza assicurativa obbligatoria.
import { useState } from 'react';
import { api } from '../api.js';
import { Link } from '../router.jsx';
import { useOrg, useDati, Stati, Testata, Scrive, Campo, Finestra, useModulo, Errore, Invia, Etichetta } from '../ui.jsx';

function Polizza({ polizza, chiudi, salvata }) {
  const { org } = useOrg();
  const m = useModulo(polizza || {}, async v => { await api(`/org/${org.slug}/polizze${polizza ? '/' + polizza.id : ''}`, { metodo: polizza ? 'PUT' : 'POST', dati: v }); salvata(); });
  const togli = async () => { if (!confirm('Togliere la polizza?')) return; await api(`/org/${org.slug}/polizze/${polizza.id}`, { metodo: 'DELETE' }); salvata(); };
  return (
    <form className="modulo" onSubmit={m.manda}>
      <Campo etichetta="Compagnia o rete associativa"><input {...m.campo('compagnia', { required: true, maxLength: 200 })} /></Campo>
      <Campo etichetta="Scadenza"><input {...m.campo('scadenza', { type: 'date' })} /></Campo>
      <Campo etichetta="Note" aiuto="Cosa copre: infortuni, malattia, responsabilità civile verso terzi."><textarea {...m.campo('note', { rows: 3, maxLength: 1000 })} /></Campo>
      <Errore testo={m.errore} /><div className="modulo__azioni"><Invia attesa={m.attesa}>Salva</Invia><button type="button" className="btn" onClick={chiudi}>Annulla</button>
        {polizza && <button type="button" className="btn btn--pericolo" onClick={togli}>Togli</button>}</div>
    </form>);
}

export default function Volontari() {
  const { org } = useOrg();
  const v = useDati(`/org/${org.slug}/persone?ruolo=volontario`), p = useDati(`/org/${org.slug}/polizze`);
  const [aperta, setAperta] = useState(null);
  return (
    <>
      <Testata titolo="Volontari" sotto="Il registro dei volontari non occasionali e la polizza che li copre. I volontari si segnano in Rubrica." />
      <section className="sezione">
        <h2>Registro dei volontari</h2>
        <Stati stato={v} righe={3} vuoto={<p>Nessun volontario. In <Link a="/rubrica">Rubrica</Link> apri una persona e spunta «Volontario».</p>}>
          {lista => (
            <table className="tabella">
              <thead><tr><th>Volontario</th><th>Contatti</th><th>Registro</th></tr></thead>
              <tbody>{lista.map(x => <tr key={x.id}><td>{`${x.cognome} ${x.nome}`.trim()}</td><td>{x.email}</td>
                <td>{x.non_occasionale ? <span className="tag tag--attivo">Non occasionale</span> : <span className="tag">Occasionale</span>}</td></tr>)}</tbody>
            </table>)}
        </Stati>
      </section>
      <section className="sezione">
        <div className="sezione__testa"><h2>Polizze</h2><Scrive><button type="button" className="btn" onClick={() => setAperta('nuova')}>Aggiungi una polizza</button></Scrive></div>
        <Stati stato={p} righe={2} vuoto={<p>Nessuna polizza. Per legge i volontari vanno assicurati contro infortuni e malattie e per la responsabilità civile verso terzi.</p>}>
          {lista => (
            <table className="tabella">
              <thead><tr><th>Compagnia</th><th>Scadenza</th><th><span className="visually-hidden">Azioni</span></th></tr></thead>
              <tbody>{lista.map(x => <tr key={x.id}><td>{x.compagnia}{x.note && <span className="tabella__meta">{x.note}</span>}</td><td><Etichetta data={x.scadenza} /></td>
                <td className="azioni"><Scrive><button type="button" className="btn btn--piccolo btn--testo" onClick={() => setAperta(x)}>Modifica</button></Scrive></td></tr>)}</tbody>
            </table>)}
        </Stati>
      </section>
      <Finestra aperta={!!aperta} chiudi={() => setAperta(null)} titolo={aperta?.id ? 'Polizza' : 'Nuova polizza'}>
        <Polizza key={aperta?.id || 'n'} polizza={aperta?.id ? aperta : null} chiudi={() => setAperta(null)} salvata={() => { setAperta(null); p.ricarica(); }} />
      </Finestra>
    </>);
}
