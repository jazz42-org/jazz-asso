// Quote associative: importo e termine per anno, pagamenti con ricevuta numerata, chi è in regola.
import { useState } from 'react';
import { api } from '../api.js';
import { Link, usePercorso, impostaParametro } from '../router.jsx';
import { useOrg, useDati, Stati, Testata, Scrive, Campo, Finestra, useModulo, Errore, Invia, dataBreve, euro, euroCampo, oggiISO, Allegati } from '../ui.jsx';

const METODI = { contanti: 'Contanti', bonifico: 'Bonifico', carta: 'Carta', altro: 'Altro' };

function Impostazione({ q, anno, salvata }) {
  const { org } = useOrg();
  const m = useModulo({ importo: euroCampo(q.dovuto_cent), scadenza: q.scadenza || '' }, async v => { await api(`/org/${org.slug}/quote/${anno}`, { metodo: 'PUT', dati: v }); salvata(); });
  return (
    <form className="vassoio" onSubmit={m.manda}>
      <Campo etichetta={`Quota ${anno} (€)`}><input {...m.campo('importo', { inputMode: 'decimal', placeholder: '20,00', size: 8 })} /></Campo>
      <Campo etichetta="Da pagare entro"><input {...m.campo('scadenza', { type: 'date' })} /></Campo>
      <Scrive><Invia attesa={m.attesa}>Salva</Invia></Scrive><Errore testo={m.errore} />
    </form>);
}

export default function Quote() {
  const { org } = useOrg();
  const { parametri } = usePercorso();
  const anno = +(parametri.get('anno') || oggiISO().slice(0, 4));
  const q = useDati(`/org/${org.slug}/quote?anno=${anno}`);
  const [chi, setChi] = useState(null); // la riga di chi paga
  const [docPag, setDocPag] = useState(null); // il pagamento di cui si vedono i documenti
  const [avviso, setAvviso] = useState('');
  const chiudi = () => setChi(null);
  const m = useModulo({}, async v => {
    const r = await api(`/org/${org.slug}/pagamenti`, { metodo: 'POST', dati: { ...v, persona_id: chi.persona_id, anno } });
    setAvviso(r.avviso || ''); chiudi(); q.ricarica();
  });
  const paga = r => { m.setV({ importo: euroCampo(Math.max((q.dati.dovuto_cent || 0) - r.pagato_cent, 0)) || '', data: oggiISO(), metodo: 'bonifico' }); setChi(r); };
  const annulla = async g => { if (!confirm(`Annullare la ricevuta n. ${g.ricevuta}/${anno}? Il numero non verrà riusato.`)) return; await api(`/org/${org.slug}/pagamenti/${g.id}/annulla`, { metodo: 'POST' }); q.ricarica(); };
  return (
    <>
      <Testata titolo="Quote" sotto="Chi deve la quota è chi è socio almeno un giorno dell'anno. Le ricevute sono numerate per anno."
        azioni={<label className="campo campo--riga"><span className="campo__etichetta">Anno</span>
          <select value={anno} onChange={e => impostaParametro('anno', e.target.value)}>{Array.from({ length: 6 }, (_, i) => +oggiISO().slice(0, 4) + 1 - i).map(a => <option key={a}>{a}</option>)}</select></label>} />
      {avviso && <p className="nastro nastro--pagina" role="alert">{avviso}</p>}
      <Stati stato={q} vuoto={null}>
        {d => (<>
          <Impostazione key={anno + ':' + d.dovuto_cent + d.scadenza} q={d} anno={anno} salvata={q.ricarica} />
          <section className="sezione">
            <h2>Soci {anno}</h2>
            {!d.righe.length ? <div className="vuoto"><p>Nessun socio nel {anno}. Ammetti i soci dal <Link a="/libro">Libro soci</Link>.</p></div> : (<>
              <p className="conta">{d.in_regola} in regola, {d.da_pagare} da pagare</p>
              <table className="tabella">
                <thead><tr><th className="num">N.</th><th>Socio</th><th className="num">Versato</th><th>Stato</th><th><span className="visually-hidden">Azioni</span></th></tr></thead>
                <tbody>{d.righe.map(r => (
                  <tr key={r.persona_id}><td className="num">{r.numero}</td><td>{r.nome}</td><td className="num">{euro(r.pagato_cent)}</td>
                    <td>{r.in_regola ? <span className="tag tag--fatto">In regola</span> : <span className="tag tag--urgente">Da pagare</span>}</td>
                    <td className="azioni"><Scrive>{!r.in_regola && <button type="button" className="btn btn--piccolo" onClick={() => paga(r)}>Registra pagamento</button>}</Scrive></td></tr>))}</tbody>
              </table></>)}
          </section>
          {d.pagamenti.length > 0 && <section className="sezione">
            <h2>Ricevute {anno}</h2>
            <table className="tabella">
              <thead><tr><th className="num">N.</th><th>Data</th><th>Socio</th><th className="num">Importo</th><th>Metodo</th><th><span className="visually-hidden">Azioni</span></th></tr></thead>
              <tbody>{d.pagamenti.map(g => (
                <tr key={g.id} className={g.annullata ? 'riga--spenta' : ''}><td className="num">{g.ricevuta}/{anno}</td><td>{dataBreve(g.data)}</td><td>{g.nome}</td>
                  <td className="num">{euro(g.importo_cent)}</td><td>{METODI[g.metodo]}{g.annullata ? <span className="tabella__meta">Annullata</span> : ''}</td>
                  <td className="azioni">{!g.annullata && <><Link a={`/stampa/ricevuta/${g.id}`} className="btn btn--piccolo">Ricevuta</Link>
                    <Scrive><button type="button" className="btn btn--piccolo btn--testo" onClick={() => annulla(g)}>Annulla</button></Scrive></>}
                    <button type="button" className="btn btn--piccolo btn--testo" onClick={() => setDocPag(g)}>Documenti</button></td></tr>))}</tbody>
            </table>
          </section>}
        </>)}
      </Stati>
      <section className="sezione"><Allegati key={anno} ambito="quote" rif={anno} titolo={`Documenti delle quote ${anno}`} vuoto="Delibera della quota, estratti conto, elenchi: PDF, Word, Excel, CSV, XML." /></section>
      <Finestra aperta={!!docPag} chiudi={() => setDocPag(null)} titolo={`Ricevuta n. ${docPag?.ricevuta}/${anno}`}>
        {docPag && <Allegati key={docPag.id} ambito="pagamento" rif={docPag.id} titolo="Documenti del pagamento" vuoto="Contabile del bonifico, scontrino POS, altro." />}</Finestra>
      <Finestra aperta={!!chi} chiudi={chiudi} titolo={`Pagamento di ${chi?.nome || ''}`}>
        <form className="modulo" onSubmit={m.manda}>
          <Campo etichetta="Importo (€)"><input {...m.campo('importo', { inputMode: 'decimal', required: true })} /></Campo>
          <Campo etichetta="Data"><input {...m.campo('data', { type: 'date', required: true })} /></Campo>
          <Campo etichetta="Metodo"><select {...m.campo('metodo')}>{Object.entries(METODI).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
          <Errore testo={m.errore} /><div className="modulo__azioni"><Invia attesa={m.attesa}>Registra e crea la ricevuta</Invia><button type="button" className="btn" onClick={chiudi}>Annulla</button></div>
        </form>
      </Finestra>
    </>);
}
