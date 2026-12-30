// Inbox come in JazzGrant: cartelle a sinistra (Da rispondere, Altra corrispondenza, Risposte, Scartate, Archiviate, Messaggi di Jazz),
// caselle, risposte tipo, lingue, risposta automatica, mittenti esclusi. Le risposte partono solo con "Approva e invia".
import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { Link, usePercorso, vai } from '../router.jsx';
import { useOrg, useDati, Stati, Testata, Campo, Finestra, Errore, usePuoScrivere, dataBreve, oggiISO, caricaFile } from '../ui.jsx';
import { Editor } from './Editor.jsx';
import { testoDi } from '../../../logica/html.js';
import { daCompletare } from '../../../logica/posta.js';
import { Logo } from '../Loghi.jsx';
import { ScegliDocumenti, NuovoMessaggio, Comunicazione } from './PostaScrivi.jsx';
import '../styles/inbox.css';

const EMAIL = ['gmail', 'outlook'];
const NOMI = { gmail: 'Gmail', outlook: 'Outlook', whatsapp: 'WhatsApp', telegram: 'Telegram', app: 'App Jazz', jazz: 'Nota interna' };
const LINGUE = new Intl.DisplayNames(['it'], { type: 'language' });
const lingua = l => { try { return LINGUE.of(l); } catch { return l; } };
const quando = d => d?.slice(0, 10) === oggiISO() ? d.slice(11, 16) : `${dataBreve(d?.slice(0, 10))}, ${d?.slice(11, 16)}`;
// [chiave nell'indirizzo, nome, cartella del server, testo quando è vuota, filtro in più]
const CARTELLE = [
  ['', 'Da rispondere', 'rispondere', 'Niente da rispondere. La posta si controlla ogni 5 minuti.'],
  ['altra', 'Altra corrispondenza', 'altra', 'Qui vanno newsletter, notifiche e ringraziamenti: i messaggi che non chiedono una risposta.'],
  ['risposte', 'Risposte', 'risposte', 'Qui restano le conversazioni a cui avete risposto.'],
  ['scartate', 'Scartate', 'scartate', 'Niente da controllare. Qui arrivano i mittenti esclusi e ciò che scartate a mano.', f => !f.controllata],
  ['controllate', 'Scarto confermato', 'scartate', 'Qui restano le conversazioni che avete confermato di scartare.', f => f.controllata],
  ['archiviate', 'Archiviate', 'archiviate', 'Nessuna conversazione archiviata.'],
  ['jazz', 'Messaggi di Jazz', 'jazz', 'Nessun messaggio dalle app Jazz collegate (JazzGrant, JazzDonor). Si collegano in Ente, Collegamenti.'],
];
const VISTE = ['tipo', 'lingue', 'auto', 'filtri'];
const MOTIVI = { mittente: 'Mittente escluso', parola: 'Parola esclusa', mano: 'Scartata da voi', pubblicita: 'Pubblicità o spam' };
const STATO = f => f.cartella === 'scartate' ? MOTIVI[f.motivo] || 'Scartata' : f.cartella === 'risposte' ? 'Risposto' : f.cartella === 'archiviate' ? 'Archiviata'
  : f.cartella === 'jazz' ? 'Da un\'app Jazz' : f.bozza ? 'Bozza pronta' : f.cartella === 'altra' ? 'Nessuna risposta' : 'Da rispondere';
const tag = f => 'tag' + (f.bozza && f.cartella === 'rispondere' ? ' tag--attivo' : f.cartella === 'risposte' ? ' tag--fatto' : '');
// Più filtri insieme, con una voce di cronologia: "indietro" torna all'elenco.
const apri = nuovi => { const p = new URLSearchParams(location.search); for (const [k, v] of Object.entries(nuovi)) v ? p.set(k, v) : p.delete(k); vai('/posta' + (p.toString() ? '?' + p : '')); };
const Fonte = ({ di }) => <span className="posta__fonte" title={NOMI[di]}><Logo di={di} /></span>;

function Messaggio({ m, org, ai }) {
  const puo = usePuoScrivere();
  const [tr, setTr] = useState(m.lingua && m.lingua !== 'it' && m.traduzione ? m : null), [errore, setErrore] = useState(''), [attesa, setAttesa] = useState(false);
  const traduci = async () => { setErrore(''); setAttesa(true); try { setTr(await api(`/org/${org.slug}/posta/${m.id}/traduci`, { metodo: 'POST' })); } catch (x) { setErrore(x.message); } finally { setAttesa(false); } };
  const nostro = m.verso === 'esce';
  return (
    <div className="posta__messaggio">
      <p className="tabella__meta"><Fonte di={m.canale} /><strong>{nostro ? (m.automatico ? 'Risposta automatica' : `${org.nome}${m.autore ? `, ${m.autore}` : ''}`) : (m.da_nome || m.da)}</strong>, {quando(m.data)}</p>
      <div className={tr?.traduzione ? 'posta__affianco' : undefined}>
        <section><h3>Originale{tr?.lingua && tr.lingua !== 'it' ? `, ${lingua(tr.lingua)}` : ''}</h3><div className="posta__originale" tabIndex={0} lang={tr?.lingua || undefined}>{m.testo || 'Messaggio senza testo.'}</div></section>
        {tr?.traduzione && <section><h3>In italiano</h3><div className="posta__originale" tabIndex={0} lang="it">{tr.traduzione}</div></section>}
      </div>
      {m.allegati?.length > 0 && <p className="tabella__meta">Allegati: {m.allegati.map((a, i) => typeof a === 'number'
        ? <a key={i} href={`/api/org/${org.slug}/documenti/${a}/file?vedi`} target="_blank" rel="noreferrer">documento {i + 1} </a>
        : <a key={i} href={`/api/org/${org.slug}/posta/${m.id}/allegato/${i}`}>{a.nome} </a>)}</p>}
      {puo && !nostro && ai && m.canale !== 'app' && !tr && <button type="button" className="btn btn--piccolo posta__traduci" onClick={traduci} disabled={attesa} aria-busy={attesa}>{attesa ? 'Traduco…' : 'Traduci in italiano'}</button>}
      {tr && !tr.traduzione && <p className="campo__aiuto">È già in italiano.</p>}
      <Errore testo={errore} />
    </div>);
}

// Le note interne: le vede solo la squadra, non partono mai.
function Note({ filo, note, onCambio }) {
  const { org } = useOrg();
  const [t, setT] = useState(''), [errore, setErrore] = useState('');
  const aggiungi = async e => { e.preventDefault(); setErrore(''); try { await api(`/org/${org.slug}/posta/invia`, { metodo: 'POST', dati: { canale: 'jazz', filo, testo: t } }); setT(''); onCambio(); } catch (x) { setErrore(x.message); } };
  return (
    <section className="note" aria-labelledby="note-titolo">
      <h3 id="note-titolo">Note interne</h3>
      {note.length > 0 && <ul className="note__elenco">{note.map(n => <li key={n.id}><p className="tabella__meta">{n.autore || 'Squadra'}, {quando(n.data)}</p><p className="note__testo">{n.testo}</p></li>)}</ul>}
      <form className="posta__modulo" onSubmit={aggiungi}>
        <Campo etichetta="Aggiungi una nota" aiuto="La vede solo la squadra: per esempio, chi se ne occupa."><textarea rows={2} maxLength={5000} value={t} onChange={e => setT(e.target.value)} required /></Campo>
        <button className="btn btn--piccolo">Salva la nota</button>
      </form>
      <Errore testo={errore} />
    </section>);
}

// La firma della casella da cui parte la risposta: quella di Gmail, una scritta qui, o nessuna. Come in JazzGrant.
function Firma({ canale, conto, bloccato }) {
  const { org } = useOrg();
  const url = `/org/${org.slug}/posta/firma/${encodeURIComponent(conto)}?canale=${canale}`;
  const d = useDati(url, [url]);
  const [scrivo, setScrivo] = useState(null), [errore, setErrore] = useState(''), [lavoro, setLavoro] = useState(false);
  const casella = NOMI[canale];
  async function salva(dati) {
    setLavoro(true); setErrore('');
    try { await api(url, { metodo: 'PUT', dati }); setScrivo(null); d.ricarica(); } catch (e) { setErrore(e.message); } finally { setLavoro(false); }
  }
  if (d.errore) return <p className="errore-campo" role="alert">{`Non riesco a leggere le firme da ${casella}:`} {d.errore.message || String(d.errore)}</p>;
  if (!d.dati) return <p className="campo__aiuto">{`Leggo le firme da ${casella}…`}</p>;
  const x = d.dati, scelta = scrivo != null ? 'mia' : x.scelta, html = x.firme.find(y => y.id === scelta)?.html;
  return (
    <div className="risposta__firma">
      <Campo etichetta="Firma" aiuto={`Si aggiunge in fondo. La scelta vale per tutte le email che partono da ${conto}.`}>
        <select value={scelta} disabled={bloccato || lavoro} onChange={e => e.target.value === 'mia' ? setScrivo(x.testo) : salva({ scelta: e.target.value })}>
          {x.firme.map(y => <option key={y.id} value={y.id}>Firma Gmail di {y.indirizzo}</option>)}
          <option value="mia">Firma scritta in JazzAsso</option>
          <option value="nessuna">Nessuna firma</option>
        </select></Campo>
      {canale === 'outlook' && <p className="campo__aiuto">Outlook non condivide le sue firme: scrivi qui quella da usare.</p>}
      {html && <iframe title="Anteprima della firma" sandbox="" srcDoc={`<!doctype html><body style="margin:8px;font:14px Arial,sans-serif;background:#fff;color:#222">${html}`} />}
      {scelta === 'mia' && scrivo == null && <><div className="posta__originale">{x.testo}</div><button type="button" className="btn btn--piccolo" disabled={bloccato} onClick={() => setScrivo(x.testo)}>Modifica la firma</button></>}
      {scrivo != null && <>
        <Campo etichetta="Testo della firma"><textarea value={scrivo} maxLength={2000} onChange={e => setScrivo(e.target.value)} /></Campo>
        <div className="zona__azioni"><button type="button" className="btn" disabled={lavoro || !scrivo.trim()} aria-busy={lavoro} onClick={() => salva({ scelta: 'mia', testo: scrivo })}>Salva la firma</button>
          <button type="button" className="btn btn--testo" disabled={lavoro} onClick={() => setScrivo(null)}>Annulla</button></div></>}
      {errore && <p className="errore-campo" role="alert">{errore}</p>}
    </div>);
}

function Aperta({ f, ai, onCambio }) {
  const { org } = useOrg();
  const url = `/org/${org.slug}/posta/filo/${encodeURIComponent(f)}`;
  const d = useDati(url, [f]);
  const [scritta, setScritta] = useState(''), [allegati, setAllegati] = useState([]), [istruzioni, setIstruzioni] = useState(''), [prima, setPrima] = useState('');
  const [bozzaIt, setBozzaIt] = useState(null), [lavoro, setLavoro] = useState(''), [errore, setErrore] = useState(''), [situazione, setSituazione] = useState(''), [tipoSalvata, setTipoSalvata] = useState(false);
  useEffect(() => { if (d.dati) { setScritta(d.dati.bozza || ''); setAllegati(d.dati.bozza_allegati || []); setBozzaIt(d.dati.bozza_it); } }, [d.dati]);
  const puo = usePuoScrivere(), comandi = useRef({}), [manca, setManca] = useState([]);
  // I file trascinati o scelti nell'editor diventano documenti dell'ente (ambito posta) e si allegano.
  const allega = async lista => { setErrore(''); try { for (const x of lista) { const doc = await caricaFile(`/org/${org.slug}/documenti?ambito=posta`, x); setAllegati(a => [...a, doc.id]); } } catch (e) { setErrore(e.message); } };
  async function fai(chi, fn, dopo = d.ricarica) { setLavoro(chi); setErrore(''); try { await fn(); dopo(); onCambio(); } catch (e) { setErrore(e.message); } finally { setLavoro(''); } }
  const blocco = azione => fai(azione, () => api(`/org/${org.slug}/posta/blocco`, { metodo: 'POST', dati: { azione, fili: [f] } }), () => apri({ filo: '' }));
  return (
    <section className="posta__aperta" aria-label="Conversazione aperta">
      <div><button type="button" className="btn btn--testo btn--piccolo" onClick={() => apri({ filo: '' })}>Torna all'elenco</button></div>
      <Stati stato={d} righe={5} vuoto={<p>Conversazione non trovata.</p>}>
        {p => {
          const veri = p.messaggi.filter(m => m.canale !== 'jazz'), note = p.messaggi.filter(m => m.canale === 'jazz');
          const ultimo = [...veri].reverse().find(m => m.verso === 'entra') || veri.at(-1), fonte = veri[0]?.canale || 'jazz';
          const rispondibile = fonte !== 'app' || /^app:\d+:/.test(f);
          const conto = veri.find(m => m.conto)?.conto, email = EMAIL.includes(fonte);
          const solo = testoDi(scritta);
          const manda = () => { const m = daCompletare(solo); setManca(m); if (!m.length) fai('invia', () => api(`/org/${org.slug}/posta/invia`, { metodo: 'POST', dati: { canale: fonte, conto, a: ultimo?.da, filo: f, html: scritta, allegati,
            oggetto: email && ultimo?.oggetto ? `Re: ${ultimo.oggetto.replace(/^re:\s*/i, '')}` : null } }), () => apri({ filo: '' })); };
          const prepara = () => { setPrima(scritta); fai('ai', async () => { const b = await api(`${url}/bozza`, { metodo: 'POST', dati: { istruzioni, attuale: solo } }); setIstruzioni(''); setScritta(b.testo); setAllegati(b.allegati); setManca([]); setBozzaIt(b.testo_it); }, () => {}); };
          return <>
            <h2>{veri.find(m => m.oggetto)?.oggetto || ultimo?.da_nome || ultimo?.da || 'Conversazione'}</h2>
            <dl className="dl"><dt>Da</dt><dd>{ultimo?.da_nome && ultimo.da_nome !== ultimo.da ? `${ultimo.da_nome}${ultimo.da ? `, ${ultimo.da}` : ''}` : ultimo?.da || ultimo?.da_nome}</dd>
              {p.persona && <><dt>In rubrica</dt><dd><Link a={`/rubrica?persona=${p.persona.id}`}>{p.persona.nome}</Link></dd></>}
              <dt>Arrivata con</dt><dd><Fonte di={fonte} />{NOMI[fonte]}</dd>{conto && <><dt>Arrivata a</dt><dd>{conto}, {quando(ultimo?.data)}</dd></>}
              {ultimo?.lingua && <><dt>Lingua</dt><dd>{lingua(ultimo.lingua)}</dd></>}
              {p.cartella === 'scartate' && p.motivo && <><dt>Scartata perché</dt><dd>{MOTIVI[p.motivo]}</dd></>}
              {veri.length > 1 && <><dt>Messaggi</dt><dd>{veri.length}</dd></>}</dl>
            {veri.length > 1 && <details><summary>Messaggi precedenti ({veri.length - 1})</summary>{veri.slice(0, -1).map(m => <Messaggio key={m.id} m={m} org={org} ai={ai} />)}</details>}
            {veri.at(-1) && <Messaggio key={veri.at(-1).id} m={veri.at(-1)} org={org} ai={ai} />}
            {puo && p.cartella !== 'scartate' && rispondibile && <>
              <div className="campo"><span className="campo__etichetta">Risposta</span>
                <Editor valore={scritta} cambia={v => { setScritta(v); setManca([]); }} lingua={d.dati?.bozza_lingua || undefined} comandi={comandi} allega={allega} bloccato={!!lavoro} />
                <span className="campo__aiuto">{conto ? `Parte da ${conto}, nella stessa conversazione.` : 'Parte nella stessa conversazione.'}{!email && ' La formattazione non arriva: parte solo il testo.'}</span></div>
              {manca.length > 0 && <div className="risposta__manca" role="alert"><p>Non è partita: completa o cancella le parti in rosso.</p>
                {manca.map((x, i) => <button key={i} type="button" className="btn btn--piccolo" onClick={() => comandi.current.vaiA?.(i)}>{x}</button>)}</div>}
              {email && conto && <Firma canale={fonte} conto={conto} bloccato={!!lavoro} />}
              {email && <div className="posta__allegati"><h3>Allegati</h3><details open={allegati.length > 0}><summary>{allegati.length ? `${allegati.length} documenti allegati` : 'Allega un documento'}</summary><div className="posta__modulo"><ScegliDocumenti scelti={allegati} cambia={setAllegati} /></div></details></div>}
              {ai && <div className="posta__riscrivi">
                <Campo etichetta={solo ? 'Non ti convince? Cosa cambiare' : "Cosa deve dire la risposta scritta dall'AI"} aiuto={solo ? 'Facoltativo: per esempio, più breve, o chiedi di spostare a marzo.' : 'Facoltativo: per esempio, accetta ma chiedi il certificato medico.'}><input value={istruzioni} maxLength={1000} onChange={e => setIstruzioni(e.target.value)} /></Campo>
                <div className="zona__azioni"><button type="button" className="btn" disabled={!!lavoro} aria-busy={lavoro === 'ai'} onClick={prepara}>{lavoro === 'ai' ? 'Scrivo…' : solo ? 'Riscrivi la bozza' : 'Prepara la bozza'}</button>
                  {prima.trim() && prima !== scritta && !lavoro && <button type="button" className="btn btn--testo" onClick={() => setScritta(prima)}>Torna alla bozza di prima</button>}</div></div>}
              {bozzaIt && <details><summary>La bozza in italiano</summary><div className="posta__originale" tabIndex={0}>{bozzaIt}</div></details>}
              <div className="zona__azioni">
                <button type="button" className="btn btn--primario" disabled={!!lavoro || !solo} aria-busy={lavoro === 'invia'} onClick={manda}>{lavoro === 'invia' ? 'Invio…' : 'Approva e invia'}</button>
                <button type="button" className="btn" disabled={!!lavoro || (scritta === (p.bozza || '') && JSON.stringify(allegati) === JSON.stringify(p.bozza_allegati))} onClick={() => fai('salva', () => api(url, { metodo: 'PUT', dati: { bozza: scritta, allegati } }))}>Salva la bozza</button>
                {p.cartella !== 'risposte' && <button type="button" className="btn btn--testo" disabled={!!lavoro} onClick={() => blocco('risposto')}>Ho già risposto io</button>}
              </div></>}
            {errore && <p className="errore-campo" role="alert">{errore}</p>}
            {puo && <Note filo={f} note={note} onCambio={d.ricarica} />}
            {puo && solo && p.cartella !== 'scartate' && <details><summary>Usa come risposta tipo</summary><div className="posta__modulo">
              {tipoSalvata ? <p className="coll__fatto" role="status">Salvata: le prossime bozze in questa situazione la seguiranno.</p> : <>
                <Campo etichetta="Quando vale" aiuto="Per esempio: un genitore chiede come iscrivere un figlio. La risposta qui sopra diventa il modello: togli prima i nomi e le date che cambiano."><input value={situazione} maxLength={100} onChange={e => setSituazione(e.target.value)} /></Campo>
                <button type="button" className="btn" disabled={!!lavoro || !situazione.trim()} onClick={() => fai('tipo', () => api(`/org/${org.slug}/risposte`, { metodo: 'POST', dati: { nome: situazione, testo: solo } }), () => setTipoSalvata(true))}>Salva come risposta tipo</button></>}</div></details>}
            {puo && (p.cartella === 'scartate' ? <>
              <div className="zona__azioni"><button type="button" className="btn btn--primario" disabled={!!lavoro} onClick={() => blocco('entra')}>Non andava scartata</button>
                {!p.controllata && <button type="button" className="btn" disabled={!!lavoro} onClick={() => blocco('conferma')}>Va bene scartarla</button>}
                <button type="button" className="btn" disabled={!!lavoro} onClick={() => confirm('Eliminare questa conversazione da JazzAsso? Non si può annullare. Nella casella di posta resta.') && blocco('elimina')}>Elimina</button></div>
              <p className="campo__aiuto">Se non andava scartata, torna tra i messaggi e quelli di questo mittente da ora entrano sempre.</p></>
              : <div className="zona__azioni">{p.cartella === 'archiviate' ? <button type="button" className="btn btn--piccolo" disabled={!!lavoro} onClick={() => blocco('ripristina')}>Riporta in elenco</button>
                : <button type="button" className="btn btn--piccolo" disabled={!!lavoro} onClick={() => blocco('archivia')}>Archivia</button>}
                {p.cartella !== 'jazz' && <button type="button" className="btn btn--piccolo" disabled={!!lavoro} onClick={() => blocco('scarta')}>Scarta</button>}
                {email && ultimo?.da && <button type="button" className="btn btn--piccolo" disabled={!!lavoro} onClick={() => confirm(`I messaggi di ${ultimo.da_nome || ultimo.da} non entreranno più in Inbox. Continuare?`) && blocco('blocca')}>Escludi il mittente</button>}</div>)}
          </>;
        }}
      </Stati>
    </section>);
}

// Le situazioni che si ripetono e come risponde l'ente: l'AI le segue quando prepara le bozze.
function RisposteTipo() {
  const { org } = useOrg();
  const d = useDati(`/org/${org.slug}/risposte`);
  const [v, setV] = useState({ nome: '', testo: '' }), [errore, setErrore] = useState('');
  const puo = usePuoScrivere();
  const salva = async e => { e.preventDefault(); setErrore(''); try { await api(`/org/${org.slug}/risposte`, { metodo: 'POST', dati: v }); setV({ nome: '', testo: '' }); d.ricarica(); } catch (x) { setErrore(x.message); } };
  const elimina = async t => { if (!confirm(`Eliminare la risposta tipo "${t.nome}"?`)) return; await api(`/org/${org.slug}/risposte/${t.id}`, { metodo: 'DELETE' }); d.ricarica(); };
  return (
    <section className="posta__aperta" aria-labelledby="tipo-titolo">
      <h2 id="tipo-titolo">Risposte tipo</h2>
      <p className="coll__testo">Situazioni che si ripetono e come rispondete di solito. Quando arriva un messaggio così, la bozza segue la vostra risposta, nella lingua giusta. Parte solo dopo "Approva e invia".</p>
      {d.dati?.length > 0 && <ul className="coll__elenco">{d.dati.map(t => <li key={t.id}><div className="coll__riga"><strong>{t.nome}</strong>{puo && <button type="button" className="btn btn--testo btn--piccolo" onClick={() => elimina(t)}>Elimina</button>}</div><p className="posta__modello">{t.testo}</p></li>)}</ul>}
      {puo && <form className="posta__modulo" onSubmit={salva}>
        <Campo etichetta="Quando" aiuto="Per esempio: qualcuno chiede gli orari dei corsi."><input required maxLength={100} value={v.nome} onChange={e => setV({ ...v, nome: e.target.value })} /></Campo>
        <Campo etichetta="Come rispondiamo" aiuto="I passaggi, o un testo intero da usare come modello."><textarea required maxLength={5000} value={v.testo} onChange={e => setV({ ...v, testo: e.target.value })} /></Campo>
        <button type="submit" className="btn btn--primario">Salva la risposta tipo</button>
      </form>}
      <Errore testo={errore} />
    </section>);
}

const SCELTE_LINGUE = ['it', 'en', 'fr', 'es', 'de', 'pt', 'ro', 'ar', 'uk', 'ru', 'sq', 'pl', 'zh', 'nl', 'el', 'tr'];
function Lingue({ imp, salva }) {
  const [prima, ...altre] = imp.lingue;
  const [errore, setErrore] = useState('');
  const cambia = async dati => { setErrore(''); try { await salva(dati); } catch (e) { setErrore(e.message); } };
  const nomi = SCELTE_LINGUE.map(l => [l, lingua(l)]).sort((a, b) => a[1].localeCompare(b[1], 'it'));
  return (
    <section className="posta__aperta" aria-labelledby="lingue-titolo">
      <h2 id="lingue-titolo">Lingue di risposta</h2>
      <p className="coll__testo">La bozza è nella lingua del messaggio, se è tra quelle qui sotto. A chi scrive in un'altra lingua si risponde nella predefinita. I messaggi non in italiano si traducono accanto all'originale.</p>
      <fieldset className="posta__lingue"><legend>Lingue</legend>
        <Campo etichetta="Lingua predefinita"><select value={prima} onChange={e => cambia({ lingue: [e.target.value, ...imp.lingue.filter(l => l !== e.target.value)] })}>{nomi.map(([l, n]) => <option key={l} value={l}>{n}</option>)}</select></Campo>
        <Campo etichetta="Aggiungi una lingua"><select value="" onChange={e => cambia({ lingue: [...imp.lingue, e.target.value] })}><option value="">Scegli</option>{nomi.filter(([l]) => !imp.lingue.includes(l)).map(([l, n]) => <option key={l} value={l}>{n}</option>)}</select></Campo>
        <div className="tags"><span className="tag tag--attivo">{lingua(prima)}, predefinita</span>{altre.map(l => <button key={l} type="button" className="btn btn--piccolo" aria-label={`Togli ${lingua(l)}`} onClick={() => cambia({ lingue: imp.lingue.filter(x => x !== l) })}>{lingua(l)}, togli</button>)}</div>
      </fieldset>
      <Errore testo={errore} />
    </section>);
}

function Automatica({ imp, salva }) {
  const { org } = useOrg();
  const [v, setV] = useState(imp.auto), [esito, setEsito] = useState({});
  const invia = async e => {
    e.preventDefault(); setEsito({});
    if (v.attiva && !imp.auto.attiva && !confirm(`Da ora questo testo parte da solo, senza approvazione, a chi scrive a ${org.nome}. Accendere?`)) return;
    try { const x = await salva({ auto: v }); setEsito({ ok: x.auto.attiva ? 'Salvata e accesa.' : 'Salvata, spenta.' }); } catch (err) { setEsito({ errore: err.message }); }
  };
  return (
    <section className="posta__aperta" aria-labelledby="auto-titolo">
      <h2 id="auto-titolo">Risposta automatica</h2>
      <p className="coll__testo">Per esempio, per dire che il messaggio è arrivato e che risponderete presto. Parte solo per le conversazioni nuove, al massimo una volta a settimana alla stessa persona. Mai a notifiche, newsletter e mittenti esclusi. La risposta vera resta da approvare.</p>
      <form className="posta__modulo posta__auto" onSubmit={invia}>
        <div className="coll__riga"><h3>{org.nome}</h3><span className={'tag' + (imp.auto.attiva ? ' tag--attivo' : '')}>{imp.auto.attiva ? 'Accesa' : 'Spenta'}</span></div>
        <Campo etichetta="Testo in italiano"><textarea maxLength={3000} required={v.attiva} value={v.it} onChange={e => setV({ ...v, it: e.target.value })} /></Campo>
        <Campo etichetta="Testo per chi scrive in un'altra lingua" aiuto="Di solito in inglese. Va sotto quello in italiano."><textarea maxLength={3000} value={v.altre} onChange={e => setV({ ...v, altre: e.target.value })} /></Campo>
        <label className="posta__tutte"><input type="checkbox" checked={v.attiva} onChange={e => setV({ ...v, attiva: e.target.checked })} /> Inviala da sola</label>
        <div className="zona__azioni"><button type="submit" className="btn btn--primario">Salva</button></div>
        {esito.errore && <p className="errore-campo" role="alert">{esito.errore}</p>}{esito.ok && <p className="coll__fatto" role="status">{esito.ok}</p>}
      </form>
    </section>);
}

// Chi non entra in Inbox: indirizzi, domini, parole. E chi entra sempre.
function Filtri({ onCambio }) {
  const { org } = useOrg();
  const d = useDati(`/org/${org.slug}/posta/filtri`);
  const [valore, setValore] = useState(''), [esito, setEsito] = useState({});
  const manda = async dati => {
    setEsito({});
    try { const x = await api(`/org/${org.slug}/posta/filtri`, { metodo: 'POST', dati }); setEsito({ ok: x.scartate ? `Fatto. Conversazioni spostate tra le Scartate: ${x.scartate}.` : 'Fatto. Vale dai prossimi messaggi.' }); setValore(''); } catch (e) { setEsito({ errore: e.message }); }
    d.ricarica(); onCambio();
  };
  const elenco = (voci, tipo) => <ul className="coll__elenco">{voci.map(v => <li key={v}><div className="coll__riga"><strong>{v}</strong><button type="button" className="btn btn--testo btn--piccolo" aria-label={`Togli ${v}`} onClick={() => manda({ tipo, valore: v, togli: true })}>Togli</button></div></li>)}</ul>;
  return (
    <section className="posta__aperta" aria-labelledby="filtri-titolo">
      <h2 id="filtri-titolo">Mittenti esclusi</h2>
      <p className="coll__testo">I loro messaggi non entrano in Inbox: finiscono tra le Scartate e non vengono mai cancellati dalla casella di posta.</p>
      <form className="posta__modulo" onSubmit={e => { e.preventDefault(); manda({ tipo: 'blocca', valore }); }}>
        <Campo etichetta="Escludi un indirizzo, un dominio o una parola" aiuto="Un indirizzo esclude quel mittente, un dominio come esempio.it tutti i suoi. Una parola esclude i messaggi che l'hanno nell'oggetto."><input required minLength={2} maxLength={200} value={valore} onChange={e => setValore(e.target.value)} /></Campo>
        <button type="submit" className="btn btn--primario">Escludi</button>
      </form>
      {esito.errore && <p className="errore-campo" role="alert">{esito.errore}</p>}{esito.ok && <p className="coll__fatto" role="status">{esito.ok}</p>}
      <Stati stato={d} vuoto={null}>{x => <>
        {x.bloccati.length > 0 && <div><h3>Esclusi da voi</h3>{elenco(x.bloccati, 'blocca')}</div>}
        {x.ammessi.length > 0 && <div><h3>Entrano sempre</h3><p className="coll__testo">Mittenti che avete recuperato dalle Scartate.</p>{elenco(x.ammessi, 'ammetti')}</div>}
        {!x.bloccati.length && !x.ammessi.length && <p className="campo__aiuto">Nessun mittente escluso.</p>}
      </>}</Stati>
    </section>);
}

function Elenco({ lista, cartella, onCambio }) {
  const { org } = useOrg();
  const [scelte, setScelte] = useState([]), [errore, setErrore] = useState('');
  const puo = usePuoScrivere();
  const [chiave, , , vuota] = cartella, ids = lista.map(e => e.filo), valide = scelte.filter(x => ids.includes(x)), ferma = !valide.length;
  async function blocco(azione) {
    setErrore('');
    try { await api(`/org/${org.slug}/posta/blocco`, { metodo: 'POST', dati: { azione, fili: valide } }); setScelte([]); } catch (e) { setErrore(e.message); }
    onCambio();
  }
  if (!lista.length) return <div className="vuoto"><p>{vuota}</p></div>;
  return (
    <>
      {puo && <div className="posta__blocco">
        <label className="posta__tutte"><input type="checkbox" checked={valide.length === ids.length} onChange={e => setScelte(e.target.checked ? ids : [])} /> {ferma ? 'Seleziona tutte' : valide.length === 1 ? 'Una selezionata' : `${valide.length} selezionate`}</label>
        {['scartate', 'controllate'].includes(chiave) ? <>{chiave === 'scartate' && <button type="button" className="btn btn--piccolo" disabled={ferma} onClick={() => blocco('conferma')}>Va bene scartarle</button>}
          <button type="button" className="btn btn--piccolo" disabled={ferma} onClick={() => blocco('entra')}>Non andavano scartate</button>
          <button type="button" className="btn btn--piccolo" disabled={ferma} onClick={() => confirm(`Eliminare ${valide.length === 1 ? 'questa conversazione' : `queste ${valide.length} conversazioni`} da JazzAsso? Non si può annullare.`) && blocco('elimina')}>Elimina</button></>
          : chiave === 'archiviate' ? <button type="button" className="btn btn--piccolo" disabled={ferma} onClick={() => blocco('ripristina')}>Riporta in elenco</button>
          : <>{chiave === '' && <button type="button" className="btn btn--piccolo" disabled={ferma} onClick={() => blocco('risposto')}>Segna come già risposte</button>}
            <button type="button" className="btn btn--piccolo" disabled={ferma} onClick={() => blocco('archivia')}>Archivia</button>
            {chiave !== 'jazz' && <><button type="button" className="btn btn--piccolo" disabled={ferma} onClick={() => blocco('scarta')}>Scarta</button>
              <button type="button" className="btn btn--piccolo" disabled={ferma} onClick={() => confirm('I messaggi di questi mittenti non entreranno più in Inbox. Continuare?') && blocco('blocca')}>Escludi i mittenti</button></>}</>}
      </div>}
      {errore && <p className="errore-campo" role="alert">{errore}</p>}
      <ul className="posta__elenco">{lista.map(e => (
        <li key={e.filo}>{puo && <input type="checkbox" aria-label={`Seleziona la conversazione di ${e.persona || e.da_nome || e.da || 'senza nome'}`} checked={valide.includes(e.filo)} onChange={x => setScelte(x.target.checked ? [...valide, e.filo] : valide.filter(i => i !== e.filo))} />}
          <button type="button" className={'posta__voce' + (e.da_leggere ? ' posta__voce--nuova' : '')} onClick={() => apri({ filo: e.filo })}>
            <span className="posta__testa"><span className="posta__da"><Fonte di={e.fonte} />{e.persona || e.da_nome || e.da || e.conto_filo || 'Senza nome'}</span><span className="tabella__meta">{quando(e.data)}</span></span>
            {e.oggetto && <span className="posta__oggetto">{e.oggetto}</span>}
            <span className="posta__sintesi">{e.sintesi || e.testo}</span>
            <span className="tags"><span className={tag(e)}>{STATO(e)}</span>{e.auto_il && <span className="tag">Risposta automatica inviata</span>}{e.con_file && <span className="tag">Con allegato</span>}{e.note > 0 && <span className="tag">{e.note === 1 ? 'Una nota' : `${e.note} note`}</span>}{e.lingua && e.lingua !== 'it' && <span className="tag">{lingua(e.lingua)}</span>}</span>
          </button></li>))}</ul>
    </>);
}

const Voce = ({ attiva, n, dentro, filtri, children }) => (
  <button type="button" className={'posta__cartella' + (dentro ? ' posta__cartella--dentro' : '')} aria-current={attiva ? 'true' : undefined} onClick={() => apri({ filo: '', ...(VISTE.includes(new URLSearchParams(location.search).get('cartella')) && { cartella: '' }), ...filtri })}>
    <span>{children}</span>{n > 0 && <span className="posta__n">{n}</span>}</button>);

export default function Posta() {
  const { org } = useOrg();
  const { parametri } = usePercorso();
  const puo = usePuoScrivere();
  const d = useDati(`/org/${org.slug}/posta`, [org.slug]), imp = useDati(`/org/${org.slug}/posta/impostazioni`, [org.slug]);
  const conn = useDati(`/org/${org.slug}/connettori`, [org.slug]);
  useEffect(() => { const t = setInterval(d.ricarica, 60_000); return () => clearInterval(t); }, [d.ricarica]);
  const [finestra, setFinestra] = useState(''), [aggiorna, setAggiorna] = useState('');
  const casella = parametri.get('casella') || '', vista = parametri.get('cartella') || '', filo = parametri.get('filo');
  const contiEmail = (conn.dati || []).filter(c => /^(google|outlook):/.test(c.tipo)).map(c => ({ canale: c.tipo.startsWith('google:') ? 'gmail' : 'outlook', conto: c.email }));
  const ricevi = async () => { setAggiorna('…'); try { const r = await api(`/org/${org.slug}/posta/aggiorna`, { metodo: 'POST', dati: {} }); setAggiorna(r.nuovi ? `Messaggi nuovi: ${r.nuovi}.` : 'Niente di nuovo.'); d.ricarica(); } catch (e) { setAggiorna(e.message); } };
  const salvaImp = async dati => { const x = await api(`/org/${org.slug}/posta/impostazioni`, { metodo: 'PUT', dati }); imp.ricarica(); return x; };
  return (
    <>
      <Testata titolo="Inbox" sotto="Email e messaggi dell'associazione, con una risposta già pronta da approvare, e i messaggi delle app Jazz."
        azioni={<><Link a="/impostazioni" className="btn">Caselle collegate</Link>{puo && <button type="button" className="btn" onClick={ricevi} aria-busy={aggiorna === '…'}>{aggiorna === '…' ? 'Controllo…' : 'Controlla ora'}</button>}
          {puo && <><button type="button" className="btn" onClick={() => setFinestra('comunicazione')}>Comunicazione ai soci</button><button type="button" className="btn btn--primario" onClick={() => setFinestra('nuova')}>Nuova email</button></>}</>} />
      {aggiorna && aggiorna !== '…' && <p className="brain__nota" role="status">{aggiorna}</p>}
      <Stati stato={d} vuoto={null}>
        {s => {
          const collegata = contiEmail.length || s.conti.length;
          if (!collegata && !s.fili.length && !VISTE.includes(vista)) return <div className="vuoto"><p>Nessuna casella da leggere. Collega un account Gmail o Outlook, WhatsApp o Telegram in Impostazioni, Connettori e AI.</p>
            <div className="zona__azioni"><Link a="/impostazioni" className="btn btn--primario">Vai ai collegamenti</Link><button type="button" className="btn" onClick={() => apri({ cartella: 'tipo' })}>Risposte tipo</button><button type="button" className="btn" onClick={() => apri({ cartella: 'lingue' })}>Lingue di risposta</button></div></div>;
          const nellaCasella = s.fili.filter(e => !casella || `${e.fonte}|${e.conto_filo}` === casella);
          const inCartella = c => nellaCasella.filter(e => e.cartella === c[2] && (!c[4] || c[4](e)));
          const cartella = CARTELLE.find(c => c[0] === vista) || CARTELLE[0];
          const daFare = fn => s.fili.filter(e => e.cartella === 'rispondere' && fn(e)).length;
          return <>
            {!s.ai && collegata && <p className="brain__nota">I messaggi si raccolgono. Bozze e traduzioni partono quando c'è una chiave AI in Impostazioni, Connettori e AI.</p>}
            <div className="posta">
              <nav className="posta__nav" aria-label="Cartelle e caselle">
                <div>{CARTELLE.map(c => <Voce key={c[0]} dentro={c[0] === 'controllate'} attiva={cartella === c && !VISTE.includes(vista)} n={inCartella(c).length} filtri={{ cartella: c[0] }}>{c[1]}</Voce>)}</div>
                <div><p className="posta__gruppo">Caselle</p>
                  <Voce attiva={!casella && !VISTE.includes(vista)} n={daFare(() => true)} filtri={{ casella: '' }}>Tutte insieme</Voce>
                  {s.conti.map(c => { const k = `${c.fonte}|${c.conto}`; return <Voce key={k} dentro attiva={casella === k && !VISTE.includes(vista)} n={daFare(e => `${e.fonte}|${e.conto_filo}` === k)} filtri={{ casella: k }}><Fonte di={c.fonte} />{c.conto || NOMI[c.fonte]}</Voce>; })}</div>
                <div><Voce attiva={vista === 'tipo'} filtri={{ cartella: 'tipo' }}>Risposte tipo</Voce><Voce attiva={vista === 'lingue'} filtri={{ cartella: 'lingue' }}>Lingue di risposta</Voce><Voce attiva={vista === 'auto'} filtri={{ cartella: 'auto' }}>Risposta automatica</Voce><Voce attiva={vista === 'filtri'} filtri={{ cartella: 'filtri' }}>Mittenti esclusi</Voce></div>
              </nav>
              <div className="posta__corpo">
                {filo ? <Aperta key={filo} f={filo} ai={s.ai} onCambio={d.ricarica} />
                  : vista === 'tipo' ? <RisposteTipo />
                  : vista === 'lingue' ? (imp.dati && <Lingue imp={imp.dati} salva={salvaImp} />)
                  : vista === 'auto' ? (imp.dati && <Automatica key={JSON.stringify(imp.dati.auto)} imp={imp.dati} salva={salvaImp} />)
                  : vista === 'filtri' ? <Filtri onCambio={d.ricarica} />
                    : <Elenco key={[vista, casella].join()} lista={inCartella(cartella)} cartella={cartella} onCambio={d.ricarica} />}
              </div>
            </div>
          </>;
        }}
      </Stati>
      <Finestra aperta={finestra === 'nuova'} chiudi={() => setFinestra('')} titolo="Nuova email" larga><NuovoMessaggio conti={contiEmail} chiudi={() => setFinestra('')} fatto={() => { setFinestra(''); d.ricarica(); }} /></Finestra>
      <Finestra aperta={finestra === 'comunicazione'} chiudi={() => setFinestra('')} titolo="Comunicazione ai soci" larga><Comunicazione conti={contiEmail} chiudi={() => setFinestra('')} /></Finestra>
    </>);
}
