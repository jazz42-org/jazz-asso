// Lo scadenzario: calcolato dal server con le regole di logica/scadenze.js, più le scadenze scritte a mano. Elenco o calendario del mese.
import { useState } from 'react';
import { api } from '../api.js';
import { usePercorso, impostaParametro } from '../router.jsx';
import { useOrg, useIo, useDati, Stati, Testata, Etichetta, Scrive, Campo, Finestra, useModulo, Errore, Invia, oggiISO } from '../ui.jsx';
import { testoSollecito, linkWhatsapp } from '../../../logica/certificati.js';

const TIPI = { runts: 'RUNTS', rasd: 'Registro sport', cinque_mille: '5 per mille', sport: 'Sport', strutture: 'Strutture', persone: 'Rubrica', volontari: 'Volontari', quote: 'Quote', altro: 'Altro' };
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const GIORNI = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];

// Il sollecito parte dal telefono o dalla posta di chi lo manda: JazzAsso prepara il testo.
function Sollecito({ x, chiudi }) {
  const { org } = useOrg();
  const p = x.sollecito.persona;
  const [testo, setTesto] = useState(testoSollecito({ nome: p.nome?.split(' ')[0], cosa: x.sollecito.cosa, scadenza: x.data, ente: org.nome }, oggiISO()));
  const [copiato, setCopiato] = useState(false);
  const wa = linkWhatsapp(p.telefono, testo);
  return (
    <div className="modulo">
      <Campo etichetta="Messaggio"><textarea rows={5} value={testo} onChange={e => setTesto(e.target.value)} /></Campo>
      <div className="modulo__azioni">
        {p.email && <a className="btn btn--primario" href={`mailto:${p.email}?subject=${encodeURIComponent(`Rinnovo: ${x.sollecito.cosa}`)}&body=${encodeURIComponent(testo)}`}>Manda per email</a>}
        {wa && <a className="btn" href={wa} target="_blank" rel="noreferrer">Manda con WhatsApp</a>}
        <button type="button" className="btn" onClick={() => navigator.clipboard.writeText(testo).then(() => setCopiato(true))}>{copiato ? 'Copiato' : 'Copia il testo'}</button>
      </div>
      {!p.email && !wa && <p className="tabella__meta">In rubrica mancano email e telefono di {p.nome}: copia il testo e mandalo come preferisci.</p>}
    </div>);
}

function Azioni({ x, fatta, togli, sollecita }) {
  return (<Scrive>
    {x.sollecito && <button type="button" className="btn btn--piccolo" onClick={() => sollecita(x)}>Sollecita</button>}
    {x.tipo === 'altro' ? <button type="button" className="btn btn--piccolo" onClick={() => togli(x.id)}>Fatta</button>
      : ['runts', 'rasd', 'cinque_mille'].includes(x.tipo) ? <button type="button" className="btn btn--piccolo" onClick={() => fatta(x.chiave)}>Fatta</button>
        : <span className="tabella__meta">{x.tipo === 'quote' ? 'Si chiude con i pagamenti' : x.avviso ? 'Si chiude aggiungendo la polizza' : 'Si chiude aggiornando la scadenza'}</span>}
  </Scrive>);
}

// Griglia del mese, da lunedì a domenica; le scadenze passate e non chiuse restano in rosso nel loro giorno.
function Calendario({ lista, mese, sollecita }) {
  const [a, m] = mese.split('-').map(Number), primo = new Date(Date.UTC(a, m - 1, 1)), giorni = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const vuoti = (primo.getUTCDay() + 6) % 7, oggi = oggiISO();
  const caselle = [...Array(vuoti).fill(null), ...Array.from({ length: giorni }, (_, i) => `${mese}-${String(i + 1).padStart(2, '0')}`)];
  const sposta = n => impostaParametro('mese', new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7));
  return (
    <section className="calendario">
      <div className="calendario__testa">
        <button type="button" className="btn btn--piccolo" onClick={() => sposta(-1)} aria-label="Mese prima">‹</button>
        <h2>{MESI[m - 1]} {a}</h2>
        <button type="button" className="btn btn--piccolo" onClick={() => sposta(1)} aria-label="Mese dopo">›</button>
        <button type="button" className="btn btn--piccolo btn--testo" onClick={() => impostaParametro('mese', oggi.slice(0, 7))}>Oggi</button>
      </div>
      <div className="calendario__griglia" role="grid">
        {GIORNI.map(g => <div key={g} className="calendario__giorno-nome" role="columnheader">{g}</div>)}
        {caselle.map((d, i) => d ? (
          <div key={d} role="gridcell" className={'calendario__casella' + (d === oggi ? ' calendario__casella--oggi' : '')}>
            <span className="calendario__numero">{+d.slice(8)}</span>
            {lista.filter(x => x.data === d).map(x => (
              <button key={x.chiave} type="button" title={x.cosa} className={'calendario__voce' + (d < oggi ? ' calendario__voce--scaduta' : '')} onClick={() => x.sollecito && sollecita(x)}>{x.cosa}</button>))}
          </div>) : <div key={'v' + i} className="calendario__casella calendario__casella--vuota" />)}
      </div>
      {lista.some(x => x.data < `${mese}-01`) && <p className="tabella__meta">Ci sono scadenze aperte nei mesi prima: guardale nell'elenco.</p>}
    </section>);
}

// Link segreto .ics per Google Calendar, Outlook, telefono. Solo l'amministratore lo crea o lo spegne.
function LinkCalendario() {
  const { org, elenco } = useOrg();
  const [link, setLink] = useState('');
  const crea = async () => { if (org.ics && !confirm('Il link vecchio smetterà di funzionare. Continuare?')) return; setLink((await api(`/org/${org.slug}/calendario`, { metodo: 'POST' })).link); elenco.ricarica(); };
  const spegni = async () => { await api(`/org/${org.slug}/calendario`, { metodo: 'DELETE' }); setLink(''); elenco.ricarica(); };
  return (
    <section className="foglio modulo">
      <h2 className="sezione__titolo">Nel tuo calendario</h2>
      <p className="tabella__meta">Un link da aggiungere a Google Calendar («Aggiungi da URL»), Outlook o al telefono: le scadenze si aggiornano da sole, con un avviso 7 giorni prima. Contiene anche i nomi delle persone con certificati e tessere in scadenza: chi ha il link li vede. Tienilo per te, e se finisce in giro rifallo.</p>
      {link && <Campo etichetta="Link del calendario (si mostra una volta sola)"><input readOnly value={link} onFocus={e => e.target.select()} /></Campo>}
      <div className="modulo__azioni"><button type="button" className="btn" onClick={crea}>{org.ics ? 'Rifai il link' : 'Crea il link'}</button>
        {org.ics && <button type="button" className="btn btn--testo" onClick={spegni}>Spegni il link</button>}</div>
    </section>);
}

export default function Scadenze() {
  const { org } = useOrg();
  const admin = useIo()?.ruolo === 'admin';
  const { parametri } = usePercorso();
  const vista = parametri.get('vista') || 'elenco', mese = /^\d{4}-\d{2}$/.test(parametri.get('mese') || '') ? parametri.get('mese') : oggiISO().slice(0, 7);
  const s = useDati(`/org/${org.slug}/scadenze`);
  const [nuova, setNuova] = useState(false), [sollecito, setSollecito] = useState(null);
  const fatta = async chiave => { await api(`/org/${org.slug}/scadenze/fatta`, { metodo: 'POST', dati: { chiave } }); s.ricarica(); };
  const togli = async id => { await api(`/org/${org.slug}/altre/${id}`, { metodo: 'DELETE' }); s.ricarica(); };
  const m = useModulo({ data: oggiISO() }, async v => { await api(`/org/${org.slug}/altre`, { metodo: 'POST', dati: v }); setNuova(false); m.setV({ data: oggiISO() }); s.ricarica(); });
  return (
    <>
      <Testata titolo="Scadenze" sotto={org.ets || org.asd ? "Calcolate dai dati dell'ente e dalle regole di legge, con la fonte accanto. Segna «Fatta» quando hai depositato o rinnovato." : 'Le scadenze delle quote, delle tessere e quelle che aggiungi tu.'}
        azioni={<Scrive><button type="button" className="btn" onClick={() => setNuova(true)}>Aggiungi una scadenza</button></Scrive>} />
      <div className="schede" role="tablist">
        {[['elenco', 'Elenco'], ['calendario', 'Calendario']].map(([k, n]) => <button key={k} type="button" role="tab" className="scheda" aria-selected={vista === k} onClick={() => impostaParametro('vista', k === 'elenco' ? '' : k)}>{n}</button>)}
      </div>
      <Stati stato={s} vuoto={<p>Nessuna scadenza aperta. Completa i dati dell'ente (iscrizione al RUNTS o al Registro sport) e le quote per vedere quelle di legge.</p>}>
        {lista => vista === 'calendario' ? <Calendario lista={lista} mese={mese} sollecita={setSollecito} /> : (
          <table className="tabella">
            <thead><tr><th>Quando</th><th>Cosa</th><th>Tipo</th><th><span className="visually-hidden">Azioni</span></th></tr></thead>
            <tbody>{lista.map(x => (
              <tr key={x.chiave}>
                <td><Etichetta data={x.data} /></td>
                <td>{x.cosa}{x.fonte && <span className="tabella__meta">Fonte: <a href={x.fonte.url} target="_blank" rel="noreferrer">{x.fonte.testo}</a></span>}</td>
                <td><span className="tag">{TIPI[x.tipo]}</span></td>
                <td className="azioni"><Azioni x={x} fatta={fatta} togli={togli} sollecita={setSollecito} /></td>
              </tr>))}</tbody>
          </table>)}
      </Stati>
      {admin && <LinkCalendario />}
      <Finestra aperta={!!sollecito} chiudi={() => setSollecito(null)} titolo={sollecito ? `Sollecito a ${sollecito.sollecito.persona.nome}` : ''}>
        {sollecito && <Sollecito key={sollecito.chiave} x={sollecito} />}
      </Finestra>
      <Finestra aperta={nuova} chiudi={() => setNuova(false)} titolo="Nuova scadenza">
        <form className="modulo" onSubmit={m.manda}>
          <Campo etichetta="Cosa"><input {...m.campo('cosa', { required: true, maxLength: 200 })} /></Campo>
          <Campo etichetta="Entro il"><input {...m.campo('data', { type: 'date', required: true })} /></Campo>
          <Errore testo={m.errore} /><div className="modulo__azioni"><Invia attesa={m.attesa}>Aggiungi</Invia><button type="button" className="btn" onClick={() => setNuova(false)}>Annulla</button></div>
        </form>
      </Finestra>
    </>);
}
