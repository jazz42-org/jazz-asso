// L'ente: tipo, esercizio, iscrizioni ai registri. Il tipo decide quali moduli e scadenze compaiono.
import { api } from '../api.js';
import { vai, usePercorso, impostaParametro } from '../router.jsx';
import Pif from './Pif.jsx';
import { Carica, Documenti, Collegamenti } from './Memoria.jsx';
import { useState } from 'react';
import { useOrg, useIo, Testata, Campo, useModulo, Errore, Invia, usePuoScrivere, Logo, Allegati, caricaFile } from '../ui.jsx';
import { Link } from '../router.jsx';

const TIPI = [
  ['informale', 'Gruppo informale', 'Comitato o gruppo non registrato: rubrica, soci, quote, riunioni.'],
  ['ets', 'APS, ODV o altro ETS', 'In più libri sociali, volontari, scadenze RUNTS e 5 per mille.'],
  ['asd', 'ASD o SSD', 'In più tessere, certificati medici e Registro attività sportive.'],
  ['ets_asd', 'ETS e ASD insieme', 'Tutte e due le parti.'],
];

function ModuloEnte({ iniziali, invia, bottone, titolo }) {
  const m = useModulo({ tipo: 'informale', chiusura: '12-31', cinque_mille: 'no', ...iniziali }, invia);
  const puo = usePuoScrivere();
  const ets = ['ets', 'ets_asd'].includes(m.v.tipo), asd = ['asd', 'ets_asd'].includes(m.v.tipo);
  return (
    <form className="foglio modulo" onSubmit={m.manda}>
      {titolo && <h2 className="sezione__titolo">{titolo}</h2>}
      <fieldset disabled={!puo} className="modulo">
        <Campo etichetta="Nome dell'ente"><input {...m.campo('nome', { required: true, maxLength: 200 })} /></Campo>
        <Campo etichetta="Città"><input {...m.campo('citta', { maxLength: 100 })} /></Campo>
        <fieldset className="scelte"><legend className="campo__etichetta">Tipo di ente</legend>
          {TIPI.map(([k, nome, aiuto]) => <label key={k} className="scelta"><input type="radio" name="tipo" value={k} checked={m.v.tipo === k} onChange={() => m.cambia('tipo', k)} />
            <span><strong>{nome}</strong><span className="tabella__meta">{aiuto}</span></span></label>)}
        </fieldset>
        <Campo etichetta="Chiusura dell'esercizio (mese-giorno)" aiuto="Di solito 12-31: l'esercizio coincide con l'anno solare.">
          <input {...m.campo('chiusura', { pattern: '(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])', placeholder: '12-31' })} /></Campo>
        {ets && <label className="scelta"><input {...m.spunta('runts')} /><span>Iscritto al RUNTS<span className="tabella__meta">Attiva le scadenze di deposito: rendiconto a 180 giorni, nomine e statuto a 30 giorni.</span></span></label>}
        {asd && <label className="scelta"><input {...m.spunta('rasd')} /><span>Iscritto al Registro attività sportive<span className="tabella__meta">Attiva l'aggiornamento annuale entro il 31 gennaio.</span></span></label>}
        {(ets || asd) && <Campo etichetta="5 per mille">
          <select {...m.campo('cinque_mille')}><option value="no">Non lo chiediamo</option><option value="da_chiedere">Da chiedere ogni anno</option><option value="elenco">Già nell'elenco permanente</option></select></Campo>}
        <Errore testo={m.errore} />
        {puo && <div className="modulo__azioni"><Invia attesa={m.attesa}>{bottone}</Invia></div>}
      </fieldset>
    </form>);
}

// Come la pagina Organizzazione di JazzGrant: cambio ente, titolo con logo, quattro schede.
const VISTE = [['anagrafica', 'Anagrafica'], ['documenti', 'Documenti e memoria'], ['collegamenti', 'Collegamenti'], ['pif', 'PIF']];
export default function Ente() {
  const { org, elenco, scegli } = useOrg();
  const admin = useIo()?.ruolo === 'admin';
  const p = usePercorso().parametri.get('vista');
  const vista = VISTE.some(([k]) => k === p) ? p : 'anagrafica';
  const tutte = elenco.dati || [];
  const apri = k => { impostaParametro('lingua', ''); impostaParametro('vista', k === 'anagrafica' ? '' : k); };
  return (
    <>
      {tutte.length > 1 && <nav className="cambia-ente" aria-label="Cambia ente">{tutte.map(x =>
        <a key={x.id} href={`/ente${vista === 'anagrafica' ? '' : '?vista=' + vista}`} aria-current={x.slug === org.slug ? 'page' : undefined} onClick={e => { e.preventDefault(); scegli(x.slug); }}><Logo org={x} />{x.nome}</a>)}</nav>}
      <Testata titolo={<><Logo org={org} className="logo--titolo" />{org.nome}</>} sotto={[TIPI.find(([k]) => k === org.tipo)?.[1], org.citta].filter(Boolean).join(', ')}
        azioni={admin && <Link a="/ente/nuovo" className="btn">Aggiungi un altro ente</Link>} />
      <div className="schede" role="tablist" aria-label="Viste dell'ente">
        {VISTE.map(([k, n]) => <button key={k} type="button" role="tab" className="scheda" aria-selected={vista === k} onClick={() => apri(k)}>{n}</button>)}
      </div>
      {vista === 'anagrafica' && <>
        <section className="foglio modulo"><h2 className="sezione__titolo">Logo</h2><CaricaLogo /></section>
        <ModuloEnte key={org.slug} iniziali={org} titolo="Dati dell'ente" bottone="Salva" invia={async v => { await api(`/org/${org.slug}`, { metodo: 'PUT', dati: v }); elenco.ricarica(); }} />
      </>}
      {vista === 'documenti' && <>
        <section className="foglio modulo"><h2 className="sezione__titolo">Statuto e atto costitutivo</h2>
          <p className="tabella__meta">Lo statuto in vigore. L'AI lo usa per le bozze delle risposte e Cerca lo trova anche dentro il testo.</p>
          <Allegati ambito="statuto" titolo="Statuto" vuoto="Nessuno statuto caricato." />
          <Allegati ambito="ente" titolo="Atto costitutivo e altri documenti dell'ente" vuoto="Nessun documento." /></section>
        <Carica />
        <Documenti />
        <p className="tabella__meta">Per fare domande ai documenti apri <Link a="/memoria">Memoria</Link>.</p>
      </>}
      {vista === 'collegamenti' && (admin ? <Collegamenti /> : <div className="vuoto"><p>Le app Jazz collegate le gestisce l'amministratore.</p></div>)}
      {vista === 'pif' && <Pif />}
    </>);
}

// Il logo come in JazzGrant: PNG, JPG, WebP o SVG fino a 2 MB, con lo sfondo chiaro o scuro.
function CaricaLogo() {
  const { org, elenco } = useOrg();
  const puo = usePuoScrivere();
  const [errore, setErrore] = useState(''), [fondo, setFondo] = useState(org.logo_fondo || 'chiaro');
  const carica = async f => { setErrore(''); try { await caricaFile(`/org/${org.slug}/logo?fondo=${fondo}`, f); elenco.ricarica(); } catch (e) { setErrore(e.message); } };
  const togli = async () => { await api(`/org/${org.slug}/logo`, { metodo: 'DELETE' }); elenco.ricarica(); };
  return (<>
    {org.logo ? <Logo org={org} className="logo--grande" /> : <p className="tabella__meta">Nessun logo. Compare nella barra a sinistra e sulle stampe.</p>}
    {puo && <div className="azioni">
      <label className="campo campo--riga"><span className="campo__etichetta">Sfondo</span>
        <select value={fondo} onChange={e => setFondo(e.target.value)}><option value="chiaro">Chiaro</option><option value="scuro">Scuro</option></select></label>
      <label className="btn">{org.logo ? 'Cambia logo' : 'Carica il logo'}<input type="file" hidden accept=".png,.jpg,.jpeg,.webp,.svg" onChange={e => { e.target.files[0] && carica(e.target.files[0]); e.target.value = ''; }} /></label>
      {org.logo && <button type="button" className="btn btn--testo" onClick={togli}>Togli</button>}</div>}
    <Errore testo={errore} /></>);
}

export function NuovoEnte({ primo }) {
  const { scegli, elenco } = useOrg();
  return (
    <>
      <Testata titolo={primo ? 'Il tuo primo ente' : 'Nuovo ente'} sotto="Associazione, gruppo o società sportiva: potrai cambiare tutto dopo." />
      <ModuloEnte bottone="Crea l'ente" invia={async v => { const o = await api('/org', { metodo: 'POST', dati: v }); scegli(o.slug); elenco.ricarica(); vai('/scadenze'); }} />
    </>);
}
