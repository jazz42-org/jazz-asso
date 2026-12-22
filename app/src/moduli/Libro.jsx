// Libro soci (art. 15 D.Lgs. 117/2017): numeri progressivi, ammissioni e recessi, niente cancellazioni.
import { useState } from 'react';
import { api } from '../api.js';
import { Link } from '../router.jsx';
import { useOrg, useDati, Stati, Testata, Scrive, Campo, Finestra, useModulo, Errore, Invia, ScegliPersona, dataBreve, oggiISO } from '../ui.jsx';
import { useProprieta, ValoreProprieta, CampoProprieta, GestisciProprieta } from '../Proprieta.jsx';

// I valori delle proprietà a scelta di una voce del libro.
function ValoriVoce({ voce, proprieta, fatto }) {
  const { org } = useOrg();
  const m = useModulo({ extra: voce.extra || {} }, async v => { await api(`/org/${org.slug}/libro/${voce.id}/extra`, { metodo: 'PUT', dati: v }); fatto(); });
  return (
    <form className="modulo" onSubmit={m.manda}>
      {proprieta.map(p => <CampoProprieta key={p.id} p={p} valore={m.v.extra[p.id]} cambia={x => m.cambia('extra', { ...m.v.extra, [p.id]: x })} />)}
      <Errore testo={m.errore} /><div className="modulo__azioni"><Invia attesa={m.attesa}>Salva</Invia></div>
    </form>);
}

const csv = righe => righe.map(r => r.map(x => `"${String(x ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');

export default function Libro() {
  const { org } = useOrg();
  const l = useDati(`/org/${org.slug}/libro`);
  const [vedi, setVedi] = useState('attivi');
  const [aperta, setAperta] = useState(null); // 'ammetti' o la voce che recede
  const chiudi = () => setAperta(null);
  const ammetti = useModulo({ data: oggiISO() }, async v => { await api(`/org/${org.slug}/libro`, { metodo: 'POST', dati: v }); chiudi(); ammetti.setV({ data: oggiISO() }); l.ricarica(); });
  const prop = useProprieta('libro'), proprieta = prop.dati || [];
  const recesso = useModulo({ data: oggiISO() }, async v => { await api(`/org/${org.slug}/libro/${aperta.id}/recesso`, { metodo: 'POST', dati: v }); chiudi(); recesso.setV({ data: oggiISO() }); l.ricarica(); });
  const scarica = () => {
    const righe = [['Numero', 'Nome', 'Data di nascita', 'Indirizzo', 'Ammissione', 'Recesso', 'Motivo'], ...(l.dati || []).map(v => [v.numero, v.nome, v.data_nascita, v.indirizzo, v.ammissione, v.recesso, v.motivo])];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv(righe)], { type: 'text/csv' }));
    a.download = `libro-soci-${org.slug}-${oggiISO()}.csv`; a.click();
  };
  return (
    <>
      <Testata titolo="Libro soci" sotto="Ogni socio ha un numero progressivo che non si riusa. Chi esce resta nel libro con la data di recesso."
        azioni={<><Link a="/stampa/libro" className="btn">Stampa o PDF</Link><button type="button" className="btn" onClick={scarica}>Scarica CSV</button>
          <Scrive><button type="button" className="btn" onClick={() => setAperta('colonne')}>Proprietà</button>
            <button type="button" className="btn btn--primario" onClick={() => setAperta('ammetti')}>Ammetti un socio</button></Scrive></>} />
      <div className="schede" role="tablist">
        {[['attivi', 'Soci in carica'], ['tutti', 'Tutto il libro']].map(([k, n]) => <button key={k} type="button" role="tab" className="scheda" aria-selected={vedi === k} onClick={() => setVedi(k)}>{n}</button>)}
      </div>
      <Stati stato={l} vuoto={<p>Il libro è vuoto. Aggiungi le persone in Rubrica, poi ammettile qui con la data della delibera.</p>}>
        {libro => {
          const righe = vedi === 'attivi' ? libro.filter(v => !v.recesso) : libro;
          return (<>
            <p className="conta">{libro.filter(v => !v.recesso).length} soci in carica, {libro.length} voci nel libro</p>
            <div className="tabella__scorri"><table className="tabella">
              <thead><tr><th className="num">N.</th><th>Socio</th><th>Ammissione</th><th>Recesso</th>{proprieta.map(c => <th key={c.id}>{c.nome}</th>)}<th><span className="visually-hidden">Azioni</span></th></tr></thead>
              <tbody>{righe.map(v => (
                <tr key={v.id} className={v.recesso ? 'riga--spenta' : ''}>
                  <td className="num">{v.numero}</td><td>{v.nome}</td><td>{dataBreve(v.ammissione)}</td>
                  <td>{v.recesso ? <>{dataBreve(v.recesso)}{v.motivo && <span className="tabella__meta">{v.motivo}</span>}</> : ''}</td>
                  {proprieta.map(c => <td key={c.id}><ValoreProprieta p={c} valore={v.extra?.[c.id]} /></td>)}
                  <td className="azioni"><Scrive>{proprieta.length > 0 && <button type="button" className="btn btn--piccolo btn--testo" onClick={() => setAperta({ extra: v })}>Proprietà</button>}
                    {!v.recesso && <button type="button" className="btn btn--piccolo btn--testo" onClick={() => setAperta(v)}>Recesso</button>}</Scrive></td>
                </tr>))}</tbody>
            </table></div></>);
        }}
      </Stati>
      <Finestra aperta={aperta === 'colonne'} chiudi={chiudi} titolo="Proprietà del libro soci" larga><GestisciProprieta tabella="libro" cambiate={() => { prop.ricarica(); l.ricarica(); }} /></Finestra>
      <Finestra aperta={!!aperta?.extra} chiudi={chiudi} titolo={`Socio n. ${aperta?.extra?.numero || ''}`}>
        {aperta?.extra && <ValoriVoce key={aperta.extra.id} voce={aperta.extra} proprieta={proprieta} fatto={() => { chiudi(); l.ricarica(); }} />}</Finestra>
      <Finestra aperta={aperta === 'ammetti'} chiudi={chiudi} titolo="Ammetti un socio">
        <form className="modulo" onSubmit={ammetti.manda}>
          <ScegliPersona valore={ammetti.v.persona_id} cambia={x => ammetti.cambia('persona_id', x)} />
          <Campo etichetta="Data di ammissione" aiuto="La data della delibera di ammissione."><input {...ammetti.campo('data', { type: 'date', required: true })} /></Campo>
          <Errore testo={ammetti.errore} /><div className="modulo__azioni"><Invia attesa={ammetti.attesa}>Ammetti</Invia><button type="button" className="btn" onClick={chiudi}>Annulla</button></div>
        </form>
      </Finestra>
      <Finestra aperta={!!aperta?.id} chiudi={chiudi} titolo={`Recesso di ${aperta?.nome || ''}`}>
        <form className="modulo" onSubmit={recesso.manda}>
          <Campo etichetta="Data di recesso"><input {...recesso.campo('data', { type: 'date', required: true })} /></Campo>
          <Campo etichetta="Motivo" aiuto="Per esempio: dimissioni, esclusione, decesso, mancato rinnovo."><input {...recesso.campo('motivo', { maxLength: 200 })} /></Campo>
          <p className="tabella__meta">Il recesso non si annulla: per rientrare, la persona viene ammessa di nuovo con un numero nuovo.</p>
          <Errore testo={recesso.errore} /><div className="modulo__azioni"><Invia attesa={recesso.attesa}>Registra il recesso</Invia><button type="button" className="btn" onClick={chiudi}>Annulla</button></div>
        </form>
      </Finestra>
    </>);
}
