// Lo scadenzario: calcolato dal server con le regole di logica/scadenze.js, più le scadenze scritte a mano.
import { useState } from 'react';
import { api } from '../api.js';
import { useOrg, useDati, Stati, Testata, Etichetta, Scrive, Campo, Finestra, useModulo, Errore, Invia, oggiISO } from '../ui.jsx';

const TIPI = { runts: 'RUNTS', rasd: 'Registro sport', cinque_mille: '5 per mille', sport: 'Sport', volontari: 'Volontari', quote: 'Quote', altro: 'Altro' };

export default function Scadenze() {
  const { org } = useOrg();
  const s = useDati(`/org/${org.slug}/scadenze`);
  const [nuova, setNuova] = useState(false);
  const fatta = async chiave => { await api(`/org/${org.slug}/scadenze/fatta`, { metodo: 'POST', dati: { chiave } }); s.ricarica(); };
  const togli = async id => { await api(`/org/${org.slug}/altre/${id}`, { metodo: 'DELETE' }); s.ricarica(); };
  const m = useModulo({ data: oggiISO() }, async v => { await api(`/org/${org.slug}/altre`, { metodo: 'POST', dati: v }); setNuova(false); m.setV({ data: oggiISO() }); s.ricarica(); });
  return (
    <>
      <Testata titolo="Scadenze" sotto={org.ets || org.asd ? "Calcolate dai dati dell'ente e dalle regole di legge, con la fonte accanto. Segna «Fatta» quando hai depositato o rinnovato." : 'Le scadenze delle quote e quelle che aggiungi tu.'}
        azioni={<Scrive><button type="button" className="btn" onClick={() => setNuova(true)}>Aggiungi una scadenza</button></Scrive>} />
      <Stati stato={s} vuoto={<p>Nessuna scadenza aperta. Completa i dati dell'ente (iscrizione al RUNTS o al Registro sport) e le quote per vedere quelle di legge.</p>}>
        {lista => (
          <table className="tabella">
            <thead><tr><th>Quando</th><th>Cosa</th><th>Tipo</th><th><span className="visually-hidden">Azioni</span></th></tr></thead>
            <tbody>{lista.map(x => (
              <tr key={x.chiave}>
                <td><Etichetta data={x.data} /></td>
                <td>{x.cosa}{x.fonte && <span className="tabella__meta">Fonte: <a href={x.fonte.url} target="_blank" rel="noreferrer">{x.fonte.testo}</a></span>}</td>
                <td><span className="tag">{TIPI[x.tipo]}</span></td>
                <td className="azioni"><Scrive>
                  {x.tipo === 'altro' ? <button type="button" className="btn btn--piccolo" onClick={() => togli(x.id)}>Fatta</button>
                    : ['runts', 'rasd', 'cinque_mille'].includes(x.tipo) ? <button type="button" className="btn btn--piccolo" onClick={() => fatta(x.chiave)}>Fatta</button>
                      : <span className="tabella__meta">{x.tipo === 'quote' ? 'Si chiude con i pagamenti' : x.avviso ? 'Si chiude aggiungendo la polizza' : 'Si chiude aggiornando la scadenza'}</span>}
                </Scrive></td>
              </tr>))}</tbody>
          </table>)}
      </Stati>
      <Finestra aperta={nuova} chiudi={() => setNuova(false)} titolo="Nuova scadenza">
        <form className="modulo" onSubmit={m.manda}>
          <Campo etichetta="Cosa"><input {...m.campo('cosa', { required: true, maxLength: 200 })} /></Campo>
          <Campo etichetta="Entro il"><input {...m.campo('data', { type: 'date', required: true })} /></Campo>
          <Errore testo={m.errore} /><div className="modulo__azioni"><Invia attesa={m.attesa}>Aggiungi</Invia><button type="button" className="btn" onClick={() => setNuova(false)}>Annulla</button></div>
        </form>
      </Finestra>
    </>);
}
