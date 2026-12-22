// Impostazioni, Connettori e AI: chiavi dei fornitori AI, Google (Gmail, Drive, Calendar), Telegram, WhatsApp.
// I segreti vanno al server e lì restano cifrati: qui si vede solo cosa è collegato.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { usePercorso } from '../router.jsx';
import { useOrg, useIo, useDati, Campo, CampoPassword, Errore } from '../ui.jsx';
import { Logo } from '../Loghi.jsx';

const AI = [['claude', 'Claude', 'console.anthropic.com'], ['openai', 'OpenAI', 'platform.openai.com'], ['gemini', 'Gemini', 'aistudio.google.com'], ['openrouter', 'OpenRouter', 'openrouter.ai'], ['altro', 'Servizio compatibile con OpenAI', 'Ollama, Mistral, LM Studio…']];

function Collega({ tipo, campi, aiuto, fatto }) {
  const { org } = useOrg();
  const [v, setV] = useState({}), [errore, setErrore] = useState(''), [attesa, setAttesa] = useState(false);
  const manda = async e => {
    e.preventDefault(); setErrore(''); setAttesa(true);
    try { await api(`/org/${org.slug}/connettori/${tipo}`, { metodo: 'PUT', dati: v }); setV({}); fatto(); } catch (x) { setErrore(x.message); } finally { setAttesa(false); }
  };
  return (
    <form className="modulo" onSubmit={manda}>
      {aiuto && <p className="tabella__meta">{aiuto}</p>}
      <div className="griglia-campi">{campi.map(([k, nome, tipoCampo]) => tipoCampo === 'spunta'
        ? <label key={k} className="scelta"><input type="checkbox" checked={!!v[k]} onChange={e => setV({ ...v, [k]: e.target.checked })} />{nome}</label>
        : tipoCampo === 'segreto' ? <CampoPassword key={k} etichetta={nome} value={v[k] || ''} onChange={e => setV({ ...v, [k]: e.target.value })} autoComplete="off" />
          : <Campo key={k} etichetta={nome}><input value={v[k] || ''} onChange={e => setV({ ...v, [k]: e.target.value })} autoComplete="off" /></Campo>)}</div>
      <Errore testo={errore} />
      <div className="modulo__azioni"><button className="btn btn--primario" disabled={attesa}>{attesa ? 'Controllo…' : 'Collega'}</button></div>
    </form>);
}

function Voce({ logo, titolo, collegato, dettaglio, togli, children, admin }) {
  const [aperta, setAperta] = useState(false);
  return (
    <li className="connettore">
      <div className="connettore__testa"><Logo di={logo} /><strong>{titolo}</strong>
        {collegato ? <span className="tag tag--verde">Collegato</span> : <span className="tag">Da collegare</span>}
        {dettaglio && <span className="tabella__meta">{dettaglio}</span>}
        {admin && <span className="connettore__azioni">{collegato ? <button type="button" className="btn btn--piccolo btn--testo" onClick={togli}>Scollega</button>
          : children && <button type="button" className="btn btn--piccolo" aria-expanded={aperta} onClick={() => setAperta(!aperta)}>{aperta ? 'Chiudi' : 'Collega'}</button>}</span>}
      </div>
      {aperta && !collegato && children}
    </li>);
}

function SceltaModello({ c }) {
  const { org } = useOrg();
  const ai = useDati(`/org/${org.slug}/ai`, [c.dati?.length]);
  const [richiesta, setRichiesta] = useState('Un avviso breve per i soci: assemblea ordinaria per approvare il rendiconto.'), [bozza, setBozza] = useState(''), [errore, setErrore] = useState(''), [attesa, setAttesa] = useState(false);
  if (!ai.dati?.modelli.length) return <p className="tabella__meta">Collega almeno un fornitore AI per scegliere il modello e scrivere bozze.</p>;
  const scegli = async m => { await api(`/org/${org.slug}/ai`, { metodo: 'PUT', dati: { modello: m } }); ai.ricarica(); };
  const prova = async () => { setErrore(''); setAttesa(true); try { setBozza((await api(`/org/${org.slug}/ai/bozza`, { metodo: 'POST', dati: { richiesta } })).testo); } catch (x) { setErrore(x.message); } finally { setAttesa(false); } };
  return (
    <div className="modulo">
      <Campo etichetta="Modello" aiuto="«Automatico» sceglie ogni volta il più economico tra quelli collegati; se uno non risponde passa al prossimo.">
        <select value={ai.dati.scelto} onChange={e => scegli(e.target.value)}>
          <option value="auto">Automatico, il più economico</option>
          {ai.dati.modelli.map(m => <option key={m.id} value={m.id}>{m.nome} ({m.fornitore}){m.prezzo ? `, ${m.prezzo[0]}/${m.prezzo[1]} $ per milione di token` : ''}</option>)}
        </select></Campo>
      <Campo etichetta="Prova: chiedi una bozza"><textarea rows={2} value={richiesta} onChange={e => setRichiesta(e.target.value)} /></Campo>
      <div className="modulo__azioni"><button type="button" className="btn" onClick={prova} disabled={attesa}>{attesa ? 'Scrivo…' : 'Scrivi la bozza'}</button></div>
      <Errore testo={errore} />
      {bozza && <pre className="bozza">{bozza}</pre>}
    </div>);
}

export default function Connettori() {
  const { org } = useOrg();
  const admin = useIo()?.ruolo === 'admin';
  const { parametri } = usePercorso();
  const c = useDati(`/org/${org.slug}/connettori`);
  const [errore, setErrore] = useState(''), [esito, setEsito] = useState('');
  const di = t => (c.dati || []).find(x => x.tipo === t);
  const google = (c.dati || []).filter(x => x.tipo.startsWith('google:')), outlook = (c.dati || []).filter(x => x.tipo.startsWith('outlook:'));
  const togli = async t => { if (!confirm('Scollegare? Le chiavi vengono cancellate.')) return; await api(`/org/${org.slug}/connettori/${encodeURIComponent(t)}`, { metodo: 'DELETE' }); c.ricarica(); };
  const collegaGoogle = async () => { setErrore(''); try { location.href = (await api(`/org/${org.slug}/google/collega`, { metodo: 'POST' })).url; } catch (x) { setErrore(x.message); } };
  const collegaOutlook = async () => { setErrore(''); try { location.href = (await api(`/org/${org.slug}/microsoft/collega`, { metodo: 'POST' })).url; } catch (x) { setErrore(x.message); } };
  const calendario = async conto => { setErrore(''); setEsito('Mando le scadenze…'); try { setEsito(`${(await api(`/org/${org.slug}/google/calendario`, { metodo: 'POST', dati: { conto } })).fatte} scadenze nel calendario di ${conto}.`); } catch (x) { setEsito(''); setErrore(x.message); } };
  useEffect(() => {
    const g = parametri.get('google'), o = parametri.get('outlook');
    if (g) setEsito({ ok: 'Account Google collegato.', annullato: 'Collegamento a Google annullato.', errore: 'Google non ha dato il permesso: riprova.' }[g] || '');
    if (o) setEsito({ ok: 'Account Outlook collegato.', annullato: 'Collegamento a Outlook annullato.', errore: 'Microsoft non ha dato il permesso: riprova.' }[o] || '');
  }, []);
  const tg = di('telegram'), wa = di('whatsapp');
  return (
    <section className="foglio modulo">
      <h2 className="sezione__titolo">Connettori e AI</h2>
      <p className="tabella__meta">Ogni associazione usa i suoi account e le sue chiavi. Le chiavi restano cifrate sul server e non si rivedono più.{!admin && ' Solo l\'amministratore li collega.'}</p>
      {esito && <p className="nastro" role="status">{esito}</p>}
      <Errore testo={errore} />
      <h3>AI</h3>
      <ul className="connettori">{AI.map(([f, nome, dove]) => {
        const x = di('ai_' + f);
        return <Voce key={f} logo="ai" titolo={nome} admin={admin} collegato={!!x} dettaglio={x ? (x.url ? `${x.modello} su ${x.url}` : `chiave ${x.fine}${x.gratuita ? ', gratuita: non si usa per i dati dei soci' : ''}`) : dove} togli={() => togli('ai_' + f)}>
          <Collega tipo={'ai_' + f} fatto={c.ricarica} campi={f === 'altro' ? [['url', 'Indirizzo (https://…/v1)'], ['modello', 'Nome del modello'], ['chiave', 'Chiave, se serve', 'segreto']]
            : [['chiave', 'Chiave', 'segreto'], ...(f === 'gemini' ? [['gratuita', 'È una chiave del piano gratuito', 'spunta']] : [])]}
            aiuto={f === 'gemini' ? 'Con il piano gratuito Google può usare i testi per migliorare i suoi modelli: JazzAsso allora non la usa per posta e dati dei soci.' : null} />
        </Voce>; })}</ul>
      <SceltaModello c={c} />
      <h3>Google: Gmail, Drive, Calendar</h3>
      <ul className="connettori">
        {google.map(g => <Voce key={g.tipo} logo="google" titolo={g.email} admin={admin} collegato dettaglio="Gmail nell'inbox, file da Drive, scadenze nel Calendar" togli={() => togli(g.tipo)} />)}
        {google.map(g => <li key={'c' + g.tipo} className="connettore connettore--azione"><Logo di="calendar" /><span>Scadenze nel Google Calendar di {g.email}</span>
          <button type="button" className="btn btn--piccolo" onClick={() => calendario(g.email)}>Manda ora</button></li>)}
      </ul>
      {admin && <div className="modulo__azioni"><button type="button" className="btn" onClick={collegaGoogle}><Logo di="google" />{google.length ? 'Collega un altro account Google' : 'Collega un account Google'}</button></div>}
      <p className="tabella__meta">Più account insieme: per esempio segreteria@ e presidente@. In alternativa al Calendar c'è il link .ics in Scadenze.</p>
      <h3>Outlook</h3>
      <ul className="connettori">
        {outlook.map(o => <Voce key={o.tipo} logo="outlook" titolo={o.email} admin={admin} collegato dettaglio="email in arrivo e in uscita nell'inbox" togli={() => togli(o.tipo)} />)}
      </ul>
      {admin && <div className="modulo__azioni"><button type="button" className="btn" onClick={collegaOutlook}><Logo di="outlook" />{outlook.length ? 'Collega un altro account Outlook' : 'Collega un account Outlook'}</button></div>}
      <p className="tabella__meta">Microsoft 365 o Outlook.com, anche più account insieme e insieme a Gmail.</p>
      <h3>Messaggi</h3>
      <ul className="connettori">
        <Voce logo="telegram" titolo="Telegram" admin={admin} collegato={!!tg} dettaglio={tg ? `${tg.bot}${tg.webhook ? '' : ', riceve i messaggi solo quando JazzAsso è online'}` : 'un bot creato con @BotFather'} togli={() => togli('telegram')}>
          <Collega tipo="telegram" fatto={c.ricarica} campi={[['token', 'Token del bot', 'segreto']]} aiuto="Su Telegram scrivi a @BotFather, /newbot, poi incolla qui il token che ti dà." />
        </Voce>
        <Voce logo="whatsapp" titolo="WhatsApp" admin={admin} collegato={!!wa} dettaglio={wa ? wa.numero : 'WhatsApp Business, Cloud API di Meta'} togli={() => togli('whatsapp')}>
          <Collega tipo="whatsapp" fatto={c.ricarica} campi={[['token', 'Token di accesso', 'segreto'], ['numero_id', 'Id del numero di telefono'], ['app_segreto', "Segreto dell'app", 'segreto']]}
            aiuto="Da developers.facebook.com: app di tipo Business, prodotto WhatsApp, Configurazione API. Serve un numero solo per l'associazione." />
        </Voce>
        {wa && admin && <li className="connettore connettore--azione"><span className="tabella__meta">In Meta, Webhook: indirizzo <code>{wa.webhook}</code>, token di verifica <code>{wa.verifica}</code>, campo «messages».</span></li>}
      </ul>
    </section>);
}
