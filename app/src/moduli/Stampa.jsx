// Pagine da stampare o salvare in PDF dal browser: libro soci, ricevuta, verbale. Niente librerie PDF.
import { usePercorso, Link } from '../router.jsx';
import { useOrg, useDati, Stati, dataBreve, dataLunga, euro, oggiISO } from '../ui.jsx';
import { ORGANI } from './Organi.jsx';

const METODI = { contanti: 'in contanti', bonifico: 'con bonifico', carta: 'con carta', altro: '' };

function LibroSoci({ org }) {
  const l = useDati(`/org/${org.slug}/libro`);
  return (
    <Stati stato={l} vuoto={<p>Il libro è vuoto.</p>}>
      {libro => (<>
        <h1>Libro soci</h1><p className="stampa__sotto">{org.nome}{org.citta ? `, ${org.citta}` : ''}. Estratto del {dataLunga(oggiISO())}.</p>
        <table className="tabella tabella--stampa">
          <thead><tr><th className="num">N.</th><th>Socio</th><th>Nato il</th><th>Indirizzo</th><th>Ammissione</th><th>Recesso</th></tr></thead>
          <tbody>{libro.map(v => <tr key={v.id}><td className="num">{v.numero}</td><td>{v.nome}</td><td>{dataBreve(v.data_nascita)}</td><td>{v.indirizzo}</td>
            <td>{dataBreve(v.ammissione)}</td><td>{dataBreve(v.recesso)}{v.motivo ? ` (${v.motivo})` : ''}</td></tr>)}</tbody>
        </table></>)}
    </Stati>);
}

function Ricevuta({ org, id }) {
  const r = useDati(`/org/${org.slug}/pagamenti/${id}`);
  return (
    <Stati stato={r} vuoto={null}>
      {g => (<>
        <h1>Ricevuta n. {g.ricevuta}/{g.anno}</h1>
        <p className="stampa__sotto">{g.ente.nome}{g.ente.citta ? `, ${g.ente.citta}` : ''}</p>
        <div className="prosa stampa__corpo">
          <p>{g.ente.nome} dichiara di aver ricevuto da <strong>{g.nome}</strong>{g.codice_fiscale ? `, codice fiscale ${g.codice_fiscale}` : ''}, la somma di <strong>{euro(g.importo_cent)}</strong> {METODI[g.metodo]} il {dataLunga(g.data)}, a titolo di quota associativa per l'anno {g.anno}.</p>
        </div>
        <p className="stampa__firma">Luogo e data ______________________<br /><br />Firma ______________________</p></>)}
    </Stati>);
}

function Verbale({ org, id }) {
  const v = useDati(`/org/${org.slug}/verbali/${id}`);
  return (
    <Stati stato={v} vuoto={null}>
      {x => (<>
        <h1>Verbale n. {x.numero}: {x.titolo}</h1>
        <p className="stampa__sotto">{ORGANI[x.organo]} di {x.ente.nome}, riunione del {dataLunga(x.data)}. {x.stato === 'approvato' ? `Approvato il ${dataBreve(x.approvato.slice(0, 10))}.` : 'Bozza, non approvata.'}</p>
        <div className="stampa__testo">{x.testo}</div>
        <p className="stampa__firma">Il presidente ______________________<br /><br />Il segretario ______________________</p></>)}
    </Stati>);
}

export default function Stampa() {
  const { org } = useOrg();
  const { percorso } = usePercorso();
  const [, , cosa, id] = percorso.split('/');
  const indietro = { libro: '/libro', ricevuta: '/quote', verbale: '/organi' }[cosa] || '/scadenze';
  return (
    <main className="stampa">
      <p className="stampa__comandi"><Link a={indietro} className="btn">Indietro</Link><button type="button" className="btn btn--primario" onClick={() => print()}>Stampa o salva in PDF</button></p>
      {cosa === 'libro' && <LibroSoci org={org} />}
      {cosa === 'ricevuta' && <Ricevuta org={org} id={id} />}
      {cosa === 'verbale' && <Verbale org={org} id={id} />}
    </main>);
}
