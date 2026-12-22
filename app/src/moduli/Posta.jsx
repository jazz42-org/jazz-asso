// Posta: l'inbox condivisa dell'associazione. Gmail e Outlook (più account), WhatsApp, Telegram, note interne e messaggi delle altre app Jazz.
// Ogni fonte ha il suo logo; la traduzione sta accanto all'originale; la bozza AI è nella lingua di chi scrive, con gli allegati giusti.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Link, usePercorso, impostaParametro } from '../router.jsx';
import { useOrg, useDati, Stati, Testata, Scrive, Campo, Finestra, Errore, Allegati, usePuoScrivere, dataBreve, oggiISO } from '../ui.jsx';
import { Logo } from '../Loghi.jsx';

const FONTI = [['', 'Tutto'], ['gmail', 'Gmail'], ['outlook', 'Outlook'], ['whatsapp', 'WhatsApp'], ['telegram', 'Telegram'], ['jazz', 'Note interne'], ['app', 'App Jazz']];
const EMAIL = ['gmail', 'outlook'];
const LINGUE = { es: 'spagnolo', fr: 'francese', en: 'inglese', ar: 'arabo', de: 'tedesco', pt: 'portoghese', ro: 'rumeno', uk: 'ucraino', ru: 'russo', zh: 'cinese', sq: 'albanese', pl: 'polacco' };
const fonteDi = filo => filo.split(':')[0];
const quando = d => d?.slice(0, 10) === oggiISO() ? d.slice(11, 16) : dataBreve(d?.slice(0, 10));

function Messaggio({ m, org }) {
  const [tr, setTr] = useState(m.lingua && m.lingua !== 'it' ? { traduzione: m.traduzione, lingua: m.lingua } : null), [errore, setErrore] = useState(''), [attesa, setAttesa] = useState(false);
  const traduci = async () => { setErrore(''); setAttesa(true); try { setTr(await api(`/org/${org.slug}/posta/${m.id}/traduci`, { metodo: 'POST' })); } catch (x) { setErrore(x.message); } finally { setAttesa(false); } };
  const nostro = m.verso === 'esce';
  return (
    <article className={'messaggio' + (nostro ? ' messaggio--nostro' : '') + (m.canale === 'jazz' ? ' messaggio--nota' : '')}>
      <header className="messaggio__testa"><Logo di={m.canale} /><strong>{nostro ? (m.canale === 'jazz' ? `Nota di ${m.autore || 'squadra'}` : `${org.nome}${m.autore ? `, ${m.autore}` : ''}`) : (m.da_nome || m.da)}</strong>
        {!nostro && m.da_nome && m.da && <span className="tabella__meta">{m.da}</span>}<span className="tabella__meta messaggio__quando">{quando(m.data)}</span></header>
      {m.oggetto && <p className="messaggio__oggetto">{m.oggetto}</p>}
      <div className={tr?.traduzione ? 'messaggio__doppio' : ''}>
        <div className="messaggio__testo">{m.testo}</div>
        {tr?.traduzione && <div className="messaggio__testo messaggio__traduzione"><span className="campo__etichetta">Traduzione in italiano{tr.lingua ? `, dal ${LINGUE[tr.lingua] || tr.nome_lingua || tr.lingua}` : ''}</span>{tr.traduzione}</div>}
      </div>
      {m.allegati?.length > 0 && <ul className="allegati__lista">{m.allegati.map((a, i) => typeof a === 'number'
        ? <li key={i}><a href={`/api/org/${org.slug}/documenti/${a}/file?vedi`} target="_blank" rel="noreferrer">Allegato {i + 1}</a></li>
        : <li key={i}><a href={`/api/org/${org.slug}/posta/${m.id}/allegato/${i}`}>{a.nome}</a></li>)}</ul>}
      {!nostro && m.canale !== 'app' && !tr && <button type="button" className="btn btn--piccolo btn--testo" onClick={traduci} disabled={attesa}>{attesa ? 'Traduco…' : 'Traduci'}</button>}
      {tr && !tr.traduzione && <span className="tabella__meta">È già in italiano.</span>}
      <Errore testo={errore} />
    </article>);
}

function ScegliDocumenti({ scelti, cambia }) {
  const { org } = useOrg();
  const d = useDati(`/org/${org.slug}/documenti`);
  return (
    <fieldset className="scelte"><legend className="campo__etichetta">Allega documenti dell'associazione</legend>
      {(d.dati || []).slice(0, 60).map(x => <label key={x.id} className="scelta"><input type="checkbox" checked={scelti.includes(x.id)} onChange={e => cambia(e.target.checked ? [...scelti, x.id] : scelti.filter(y => y !== x.id))} />{x.nome}</label>)}
      {!d.dati?.length && <p className="tabella__meta">Nessun documento caricato.</p>}
    </fieldset>);
}

function Rispondi({ filo, ultimo, fatto }) {
  const { org } = useOrg();
  const fonte = fonteDi(filo.filo), rispondibile = fonte !== 'jazz' && (fonte !== 'app' || /^app:\d+:/.test(filo.filo)), risposte = useDati(`/org/${org.slug}/risposte`);
  const [testo, setTesto] = useState(''), [nota, setNota] = useState(!rispondibile), [allegati, setAllegati] = useState([]), [vediDoc, setVediDoc] = useState(false);
  const [bozza, setBozza] = useState(null), [errore, setErrore] = useState(''), [attesa, setAttesa] = useState('');
  const conto = filo.messaggi.find(m => m.canale !== 'jazz')?.conto, a = [...filo.messaggi].reverse().find(m => m.verso === 'entra' && m.canale !== 'jazz')?.da;
  const ai = async () => {
    setErrore(''); setAttesa('bozza');
    try { const b = await api(`/org/${org.slug}/posta/${ultimo.id}/bozza`, { metodo: 'POST' }); setTesto(b.testo); setBozza(b); setAllegati(b.allegati); if (b.allegati.length) setVediDoc(true); }
    catch (x) { setErrore(x.message); } finally { setAttesa(''); }
  };
  const manda = async e => {
    e.preventDefault(); setErrore(''); setAttesa('invio');
    try {
      const oggetto = ultimo.oggetto && !nota ? `Re: ${ultimo.oggetto.replace(/^re:\s*/i, '')}` : null;
      await api(`/org/${org.slug}/posta/invia`, { metodo: 'POST', dati: { canale: nota ? 'jazz' : fonte, conto, a, oggetto, testo, filo: filo.filo, allegati } });
      setTesto(''); setAllegati([]); setBozza(null); fatto();
    } catch (x) { setErrore(x.message); } finally { setAttesa(''); }
  };
  return (
    <form className="rispondi" onSubmit={manda}>
      <div className="rispondi__barra">
        {rispondibile && <div className="schede schede--piccole" role="tablist">
          <button type="button" role="tab" className="scheda" aria-selected={!nota} onClick={() => setNota(false)}><Logo di={fonte} />Rispondi</button>
          <button type="button" role="tab" className="scheda" aria-selected={nota} onClick={() => setNota(true)}><Logo di="jazz" />Nota interna</button></div>}
        {!nota && <button type="button" className="btn btn--piccolo" onClick={ai} disabled={!!attesa}><Logo di="ai" />{attesa === 'bozza' ? 'Scrivo…' : 'Bozza AI'}</button>}
        {!nota && risposte.dati?.length > 0 && <select aria-label="Risposta tipo" value="" onChange={e => { const r = risposte.dati.find(x => String(x.id) === e.target.value); if (r) setTesto(r.testo); }}>
          <option value="">Risposta tipo…</option>{risposte.dati.map(r => <option key={r.id} value={r.id}>{r.nome}</option>)}</select>}
      </div>
      <div className={bozza?.testo_it ? 'messaggio__doppio' : ''}>
        <textarea rows={6} value={testo} onChange={e => setTesto(e.target.value)} placeholder={nota ? 'La vede solo la squadra.' : 'Scrivi la risposta…'} required />
        {bozza?.testo_it && <div className="messaggio__testo messaggio__traduzione"><span className="campo__etichetta">La bozza in italiano, per controllarla</span>{bozza.testo_it}</div>}
      </div>
      {bozza && <p className="tabella__meta">Bozza scritta da {bozza.modello}{bozza.lingua && bozza.lingua !== 'it' ? ` nella lingua di chi scrive (${bozza.lingua})` : ''}: rileggila prima di mandarla.</p>}
      {!nota && fonte !== 'app' && <>
        <button type="button" className="btn btn--piccolo btn--testo" aria-expanded={vediDoc} onClick={() => setVediDoc(!vediDoc)}>Allegati{allegati.length ? ` (${allegati.length})` : ''}</button>
        {vediDoc && <ScegliDocumenti scelti={allegati} cambia={setAllegati} />}</>}
      <Errore testo={errore} />
      <div className="modulo__azioni"><button className="btn btn--primario" disabled={!!attesa}>{attesa === 'invio' ? 'Mando…' : nota ? 'Salva la nota' : 'Manda'}</button></div>
    </form>);
}

function Filo({ f, ricarica }) {
  const { org } = useOrg();
  const d = useDati(`/org/${org.slug}/posta/filo/${encodeURIComponent(f)}`, [f]);
  const archivia = async no => { await api(`/org/${org.slug}/posta/filo/${encodeURIComponent(f)}/archivia`, { metodo: 'POST', dati: { no } }); ricarica(); if (!no) impostaParametro('filo', ''); };
  return (
    <Stati stato={d} vuoto={null}>{filo => {
      const ultimo = [...filo.messaggi].reverse().find(m => m.verso === 'entra') || filo.messaggi.at(-1), archiviato = filo.messaggi.some(m => m.stato === 'archiviato');
      return (<>
        <div className="filo__testa">
          <h2>{filo.messaggi.find(m => m.oggetto)?.oggetto || ultimo.da_nome || ultimo.da || 'Conversazione'}</h2>
          {filo.persona && <Link a={`/rubrica?persona=${filo.persona.id}`} className="tag tag--blu">In rubrica: {filo.persona.nome}</Link>}
          <Scrive><button type="button" className="btn btn--piccolo" onClick={() => archivia(archiviato)}>{archiviato ? 'Riporta in arrivo' : 'Archivia'}</button></Scrive>
        </div>
        <div className="filo__messaggi">{filo.messaggi.map(m => <Messaggio key={m.id} m={m} org={org} />)}</div>
        <Scrive><Rispondi key={f} filo={{ ...filo, filo: f }} ultimo={ultimo} fatto={() => { d.ricarica(); ricarica(); }} /></Scrive>
      </>);
    }}</Stati>);
}

function NuovoMessaggio({ conti, chiudi, fatto }) {
  const { org } = useOrg();
  const email = conti.filter(c => EMAIL.includes(c.canale));
  const [v, setV] = useState({ conto: email[0] ? `${email[0].canale}|${email[0].conto}` : '', a: '', oggetto: '', testo: '' }), [allegati, setAllegati] = useState([]), [errore, setErrore] = useState('');
  const manda = async e => {
    e.preventDefault(); setErrore('');
    const [canale, conto] = v.conto.split('|');
    try { await api(`/org/${org.slug}/posta/invia`, { metodo: 'POST', dati: { canale, conto, a: v.a, oggetto: v.oggetto, testo: v.testo, allegati } }); fatto(); } catch (x) { setErrore(x.message); }
  };
  if (!email.length) return <p>Collega prima un account Gmail o Outlook in <Link a="/impostazioni">Impostazioni</Link>.</p>;
  return (
    <form className="modulo" onSubmit={manda}>
      <Campo etichetta="Da"><select value={v.conto} onChange={e => setV({ ...v, conto: e.target.value })}>{email.map(c => <option key={c.canale + c.conto} value={`${c.canale}|${c.conto}`}>{c.conto} ({c.canale === 'gmail' ? 'Gmail' : 'Outlook'})</option>)}</select></Campo>
      <Campo etichetta="A" aiuto="Più indirizzi separati da virgola."><input value={v.a} onChange={e => setV({ ...v, a: e.target.value })} required /></Campo>
      <Campo etichetta="Oggetto"><input value={v.oggetto} onChange={e => setV({ ...v, oggetto: e.target.value })} required maxLength={300} /></Campo>
      <Campo etichetta="Testo"><textarea rows={8} value={v.testo} onChange={e => setV({ ...v, testo: e.target.value })} required /></Campo>
      <ScegliDocumenti scelti={allegati} cambia={setAllegati} />
      <Errore testo={errore} /><div className="modulo__azioni"><button className="btn btn--primario">Manda</button><button type="button" className="btn" onClick={chiudi}>Annulla</button></div>
    </form>);
}

// Una comunicazione a tutti i soci (o volontari, tesserati...): una email per persona, solo a chi ha dato il consenso alle comunicazioni.
function Comunicazione({ conti, chiudi }) {
  const { org } = useOrg();
  const email = conti.filter(c => EMAIL.includes(c.canale));
  const [v, setV] = useState({ conto: email[0] ? `${email[0].canale}|${email[0].conto}` : '', ruolo: 'socio', oggetto: '', testo: 'Ciao {nome},\n\n' }), [quanti, setQuanti] = useState(null), [esito, setEsito] = useState(null), [errore, setErrore] = useState(''), [attesa, setAttesa] = useState('');
  const dati = () => { const [canale, conto] = v.conto.split('|'); return { ...v, canale, conto }; };
  useEffect(() => { api(`/org/${org.slug}/posta/comunicazione`, { metodo: 'POST', dati: { ...dati(), oggetto: 'x', testo: 'x', prova: true } }).then(r => setQuanti(r.destinatari)).catch(() => setQuanti(null)); }, [v.ruolo]);
  const ai = async () => { setAttesa('ai'); setErrore(''); try { setV({ ...v, testo: (await api(`/org/${org.slug}/ai/bozza`, { metodo: 'POST', dati: { richiesta: `Comunicazione ai ${v.ruolo === 'tutti' ? 'contatti' : v.ruolo}: ${v.oggetto}. Inizia con "Ciao {nome},".` } })).testo }); } catch (x) { setErrore(x.message); } finally { setAttesa(''); } };
  const manda = async e => { e.preventDefault(); if (!confirm(`Mandare a ${quanti} persone?`)) return; setAttesa('invio'); setErrore(''); try { setEsito(await api(`/org/${org.slug}/posta/comunicazione`, { metodo: 'POST', dati: dati() })); } catch (x) { setErrore(x.message); } finally { setAttesa(''); } };
  if (!email.length) return <p>Collega prima un account Gmail o Outlook in <Link a="/impostazioni">Impostazioni</Link>.</p>;
  if (esito) return <div className="modulo"><p role="status"><strong>{esito.inviati}</strong> email mandate.</p>{esito.errori.length > 0 && <ul className="errori">{esito.errori.map(x => <li key={x}>{x}</li>)}</ul>}<button type="button" className="btn" onClick={chiudi}>Chiudi</button></div>;
  return (
    <form className="modulo" onSubmit={manda}>
      <div className="griglia-campi">
        <Campo etichetta="A chi"><select value={v.ruolo} onChange={e => setV({ ...v, ruolo: e.target.value })}>
          {[['socio', 'Soci in carica'], ['volontario', 'Volontari'], ['tesserato', 'Tesserati'], ['contatto', 'Contatti'], ['tutti', 'Tutta la rubrica']].map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
        <Campo etichetta="Da"><select value={v.conto} onChange={e => setV({ ...v, conto: e.target.value })}>{email.map(c => <option key={c.canale + c.conto} value={`${c.canale}|${c.conto}`}>{c.conto}</option>)}</select></Campo>
      </div>
      <p className="tabella__meta">{quanti == null ? '…' : `${quanti} persone con email e consenso alle comunicazioni.`} Ognuna riceve la sua email: nessuno vede gli altri indirizzi.</p>
      <Campo etichetta="Oggetto"><input value={v.oggetto} onChange={e => setV({ ...v, oggetto: e.target.value })} required maxLength={300} /></Campo>
      <Campo etichetta="Testo" aiuto="{nome} diventa il nome di ogni persona."><textarea rows={8} value={v.testo} onChange={e => setV({ ...v, testo: e.target.value })} required /></Campo>
      <Errore testo={errore} />
      <div className="modulo__azioni"><button className="btn btn--primario" disabled={!quanti || !!attesa}>{attesa === 'invio' ? 'Mando…' : 'Manda'}</button>
        <button type="button" className="btn" onClick={ai} disabled={!v.oggetto || !!attesa}><Logo di="ai" />{attesa === 'ai' ? 'Scrivo…' : 'Bozza AI'}</button><button type="button" className="btn" onClick={chiudi}>Annulla</button></div>
    </form>);
}

function RisposteTipo() {
  const { org } = useOrg();
  const d = useDati(`/org/${org.slug}/risposte`);
  const vuota = { nome: '', testo: '', automatica: false, canali: [] };
  const [v, setV] = useState(vuota), [errore, setErrore] = useState('');
  const salva = async e => { e.preventDefault(); setErrore(''); try { await api(`/org/${org.slug}/risposte${v.id ? '/' + v.id : ''}`, { metodo: v.id ? 'PUT' : 'POST', dati: v }); setV(vuota); d.ricarica(); } catch (x) { setErrore(x.message); } };
  const togli = async r => { if (!confirm(`Togliere «${r.nome}»?`)) return; await api(`/org/${org.slug}/risposte/${r.id}`, { metodo: 'DELETE' }); d.ricarica(); };
  return (
    <div className="modulo">
      <ul className="allegati__lista">{(d.dati || []).map(r => <li key={r.id}><strong>{r.nome}</strong>{r.automatica ? <span className="tag tag--viola">Automatica: {r.canali.join(', ')}</span> : null}
        <button type="button" className="btn btn--piccolo" onClick={() => setV({ ...r, automatica: !!r.automatica })}>Cambia</button><button type="button" className="btn btn--piccolo btn--testo" onClick={() => togli(r)}>Togli</button></li>)}</ul>
      <form className="foglio modulo" onSubmit={salva}>
        <Campo etichetta="Nome"><input value={v.nome} onChange={e => setV({ ...v, nome: e.target.value })} required maxLength={100} placeholder="Iscrizioni ai corsi" /></Campo>
        <Campo etichetta="Testo"><textarea rows={4} value={v.testo} onChange={e => setV({ ...v, testo: e.target.value })} required /></Campo>
        <label className="scelta"><input type="checkbox" checked={v.automatica} onChange={e => setV({ ...v, automatica: e.target.checked })} />Mandala da sola al primo messaggio di una conversazione</label>
        {v.automatica && <fieldset className="scelte scelte--riga"><legend className="campo__etichetta">Su quali canali</legend>
          {[['gmail', 'Gmail'], ['outlook', 'Outlook'], ['whatsapp', 'WhatsApp'], ['telegram', 'Telegram']].map(([k, n]) => <label key={k} className="scelta"><input type="checkbox" checked={v.canali.includes(k)} onChange={e => setV({ ...v, canali: e.target.checked ? [...v.canali, k] : v.canali.filter(x => x !== k) })} /><Logo di={k} />{n}</label>)}</fieldset>}
        <p className="tabella__meta">Mai a risposte automatiche, newsletter o indirizzi no-reply.</p>
        <Errore testo={errore} /><div className="modulo__azioni"><button className="btn btn--primario">{v.id ? 'Salva' : 'Aggiungi'}</button>{v.id && <button type="button" className="btn" onClick={() => setV(vuota)}>Annulla</button>}</div>
      </form>
    </div>);
}

export default function Posta() {
  const { org } = useOrg();
  const puo = usePuoScrivere();
  const { parametri } = usePercorso();
  const canale = parametri.get('canale') || '', conto = parametri.get('conto') || '', q = parametri.get('q') || '', archivio = parametri.get('archivio') === '1', filo = parametri.get('filo');
  const p = useDati(`/org/${org.slug}/posta?${new URLSearchParams({ ...(canale && { canale }), ...(conto && { conto }), ...(q && { q }), ...(archivio && { archivio: '1' }) })}`);
  const [aperta, setAperta] = useState(null), [stato, setStato] = useState('');
  const conti = p.dati?.conti || [];
  // Gli account email collegati, anche prima che arrivi il primo messaggio.
  const conn = useDati(`/org/${org.slug}/connettori`, [org.slug]);
  const contiEmail = (conn.dati || []).filter(c => /^(google|outlook):/.test(c.tipo)).map(c => ({ canale: c.tipo.startsWith('google:') ? 'gmail' : 'outlook', conto: c.email }));
  const aggiorna = async () => { setStato('Controllo la posta…'); try { const r = await api(`/org/${org.slug}/posta/aggiorna`, { metodo: 'POST' }); setStato(r.nuovi ? `${r.nuovi} messaggi nuovi.` : 'Nessun messaggio nuovo.'); p.ricarica(); } catch (x) { setStato(x.message); } };
  return (
    <>
      <Testata titolo="Posta" sotto="Email, WhatsApp, Telegram e messaggi delle app Jazz di tutta la squadra, in un posto solo."
        azioni={<><button type="button" className="btn" onClick={aggiorna}>Aggiorna</button>
          {puo && <><button type="button" className="btn" onClick={() => setAperta('risposte')}>Risposte tipo</button><button type="button" className="btn" onClick={() => setAperta('comunicazione')}>Comunicazione ai soci</button>
            <button type="button" className="btn btn--primario" onClick={() => setAperta('nuovo')}>Nuova email</button></>}</>} />
      {stato && <p className="nastro" role="status">{stato}</p>}
      <div className="schede" role="tablist">{FONTI.map(([k, n]) => <button key={k} type="button" role="tab" className="scheda" aria-selected={canale === k} onClick={() => { impostaParametro('conto', ''); impostaParametro('canale', k); }}>{k && <Logo di={k} />}{n}</button>)}</div>
      <div className="vassoio">
        <Campo etichetta="Cerca"><input type="search" defaultValue={q} placeholder="Nome, oggetto, testo" onChange={e => impostaParametro('q', e.target.value)} /></Campo>
        {conti.filter(c => !canale || c.canale === canale).length > 1 && <Campo etichetta="Account"><select value={conto} onChange={e => impostaParametro('conto', e.target.value)}>
          <option value="">Tutti</option>{conti.filter(c => !canale || c.canale === canale).map(c => <option key={c.canale + c.conto} value={c.conto}>{c.conto || c.canale}</option>)}</select></Campo>}
        <label className="scelta"><input type="checkbox" checked={archivio} onChange={e => impostaParametro('archivio', e.target.checked ? '1' : '')} />Archivio</label>
      </div>
      <div className={'posta' + (filo ? ' posta--aperta' : '')}>
        <div className="posta__elenco">
          <Stati stato={p} vuoto={null}>{d => !d.fili.length ? <div className="vuoto"><p>{q || canale ? 'Nessun messaggio con questi filtri.' : 'La posta è vuota. Collega Gmail, Outlook, WhatsApp o Telegram in Impostazioni, Connettori e AI.'}</p></div> : (
            <ul className="fili">{d.fili.map(x => (
              <li key={x.filo}><button type="button" className={'filo' + (x.da_leggere ? ' filo--nuovo' : '')} aria-current={x.filo === filo || undefined} onClick={() => impostaParametro('filo', x.filo)}>
                <Logo di={x.fonte} />
                <span className="filo__chi">{x.persona || x.da_nome || x.da || (x.canale === 'jazz' ? 'Nota interna' : x.a) || 'Senza nome'}{x.n > 1 && <span className="tabella__meta"> {x.n}</span>}</span>
                <span className="filo__quando">{quando(x.data)}</span>
                <span className="filo__oggetto">{x.oggetto || x.testo.slice(0, 120)}</span>
                {x.da_leggere > 0 && <span className="filo__pallino" aria-label={`${x.da_leggere} da leggere`} />}
              </button></li>))}</ul>)}</Stati>
        </div>
        <div className="posta__filo">
          {filo ? <><button type="button" className="btn btn--piccolo btn--testo posta__indietro" onClick={() => impostaParametro('filo', '')}>‹ Torna all'elenco</button><Filo key={filo} f={filo} ricarica={p.ricarica} /></>
            : <div className="vuoto"><p>Scegli una conversazione.</p></div>}
        </div>
      </div>
      <Finestra aperta={aperta === 'nuovo'} chiudi={() => setAperta(null)} titolo="Nuova email" larga>{aperta === 'nuovo' && <NuovoMessaggio conti={contiEmail} chiudi={() => setAperta(null)} fatto={() => { setAperta(null); p.ricarica(); }} />}</Finestra>
      <Finestra aperta={aperta === 'comunicazione'} chiudi={() => setAperta(null)} titolo="Comunicazione ai soci" larga>{aperta === 'comunicazione' && <Comunicazione conti={contiEmail} chiudi={() => { setAperta(null); p.ricarica(); }} />}</Finestra>
      <Finestra aperta={aperta === 'risposte'} chiudi={() => setAperta(null)} titolo="Risposte tipo" larga>{aperta === 'risposte' && <RisposteTipo />}</Finestra>
    </>);
}
