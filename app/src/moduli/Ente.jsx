// L'ente: tipo, esercizio, iscrizioni ai registri. Il tipo decide quali moduli e scadenze compaiono.
import { api } from '../api.js';
import { vai } from '../router.jsx';
import { useOrg, Testata, Campo, useModulo, Errore, Invia, usePuoScrivere } from '../ui.jsx';

const TIPI = [
  ['informale', 'Gruppo informale', 'Comitato o gruppo non registrato: rubrica, soci, quote, riunioni.'],
  ['ets', 'APS, ODV o altro ETS', 'In più libri sociali, volontari, scadenze RUNTS e 5 per mille.'],
  ['asd', 'ASD o SSD', 'In più tessere, certificati medici e Registro attività sportive.'],
  ['ets_asd', 'ETS e ASD insieme', 'Tutte e due le parti.'],
];

function ModuloEnte({ iniziali, invia, bottone }) {
  const m = useModulo({ tipo: 'informale', chiusura: '12-31', cinque_mille: 'no', ...iniziali }, invia);
  const puo = usePuoScrivere();
  const ets = ['ets', 'ets_asd'].includes(m.v.tipo), asd = ['asd', 'ets_asd'].includes(m.v.tipo);
  return (
    <form className="foglio modulo" onSubmit={m.manda}>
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

export default function Ente() {
  const { org, elenco } = useOrg();
  return (
    <>
      <Testata titolo={org.nome} sotto="I dati dell'ente. Cambiando il tipo cambiano i moduli nella barra a sinistra." />
      <ModuloEnte iniziali={org} bottone="Salva" invia={async v => { await api(`/org/${org.slug}`, { metodo: 'PUT', dati: v }); elenco.ricarica(); }} />
    </>);
}

export function NuovoEnte({ primo }) {
  const { scegli, elenco } = useOrg();
  return (
    <>
      <Testata titolo={primo ? 'Il tuo primo ente' : 'Nuovo ente'} sotto="Associazione, gruppo o società sportiva: potrai cambiare tutto dopo." />
      <ModuloEnte bottone="Crea l'ente" invia={async v => { const o = await api('/org', { metodo: 'POST', dati: v }); scegli(o.slug); elenco.ricarica(); vai('/scadenze'); }} />
    </>);
}
