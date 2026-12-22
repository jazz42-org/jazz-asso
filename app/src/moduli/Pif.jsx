// PIF dell'ente (facoltativo): dati fissi dall'anagrafica, bozza AI dai documenti, sezioni da rivedere una per una, come in JazzGrant.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { usePercorso, impostaParametro } from '../router.jsx';
import { useOrg, useIo, useDati, Stati, Campo, Errore, Invia, useModulo, usePuoScrivere } from '../ui.jsx';

const MANCA = '[TO COMPLETE]';
const mancano = t => (t.match(/\[TO COMPLETE\]/g) || []).length;

function Sezione({ base, lingua, s, salvata }) {
  const [testo, setTesto] = useState(s.testo);
  const [errore, setErrore] = useState(''), [attesa, setAttesa] = useState(false);
  const puo = usePuoScrivere();
  useEffect(() => setTesto(s.testo), [s.testo]);
  const salva = async stato => { setErrore(''); setAttesa(true); try { salvata(await api(`${base}/${s.chiave}?lingua=${lingua}`, { metodo: 'PUT', dati: { testo, stato } })); } catch (e) { setErrore(e.message); } finally { setAttesa(false); } };
  const n = mancano(testo);
  return (
    <section className="foglio pif__sezione">
      <div className="pif__testa"><h2>{s.titolo}</h2>
        {s.stato === 'rivista' ? <span className="tag tag--verde">Rivista</span> : n ? <span className="tag tag--giallo">{n} da completare</span> : testo.trim() ? <span className="tag">Bozza</span> : <span className="tag">Vuota</span>}</div>
      <p className="tabella__meta">{s.guida}{!s.ai && ' Questa parte non passa dall\'AI.'}</p>
      <textarea rows={Math.min(14, Math.max(4, testo.split('\n').length + 1))} value={testo} onChange={e => setTesto(e.target.value)} readOnly={!puo} aria-label={s.titolo} />
      <Errore testo={errore} />
      {puo && <div className="modulo__azioni">
        <button type="button" className="btn" disabled={attesa || testo === s.testo} onClick={() => salva('bozza')}>Salva</button>
        <button type="button" className="btn btn--primario" disabled={attesa} onClick={() => salva('rivista')}>Salva come rivista</button>
      </div>}
    </section>);
}

function Dati({ base, dati, fatto }) {
  const m = useModulo(dati, async v => { await api(base, { metodo: 'PUT', dati: { ...v, attivo: true } }); fatto(); });
  return (
    <form className="foglio modulo" onSubmit={m.manda}>
      <h2>Dati per il PIF</h2>
      <p className="tabella__meta">OID e PIC si trovano nel portale Funding & Tenders della Commissione europea, alla voce dell'ente.</p>
      <div className="griglia-campi">
        <Campo etichetta="Indirizzo"><input maxLength={300} {...m.campo('indirizzo')} /></Campo>
        <Campo etichetta="Sito"><input maxLength={200} {...m.campo('sito')} /></Campo>
        <Campo etichetta="OID" aiuto="E e 8 cifre"><input maxLength={9} pattern="[Ee][0-9]{8}" {...m.campo('oid')} /></Campo>
        <Campo etichetta="PIC" aiuto="9 cifre"><input maxLength={9} pattern="[0-9]{9}" inputMode="numeric" {...m.campo('pic')} /></Campo>
      </div>
      <Errore testo={m.errore} />
      <div className="modulo__azioni"><Invia attesa={m.attesa}>Salva i dati</Invia></div>
    </form>);
}

export default function Pif() {
  const { org } = useOrg();
  const { parametri } = usePercorso();
  const lingua = parametri.get('lingua') === 'it' ? 'it' : 'en';
  const base = `/org/${org.slug}/pif`;
  const d = useDati(`${base}?lingua=${lingua}`, [org.slug, lingua]);
  const admin = useIo()?.ruolo === 'admin', puo = usePuoScrivere();
  const [bozza, setBozza] = useState({ attesa: false, errore: '' });
  const [pif, setPif] = useState(null);
  useEffect(() => { if (d.dati) setPif(d.dati); }, [d.dati]);
  const scriviBozza = async () => {
    if (!confirm("L'AI riscrive le sezioni non ancora segnate come riviste. Procedo?")) return;
    setBozza({ attesa: true, errore: '' });
    try { setPif(await api(`${base}/bozza?lingua=${lingua}`, { metodo: 'POST', dati: {} })); setBozza({ attesa: false, errore: '' }); }
    catch (e) { setBozza({ attesa: false, errore: e.message }); }
  };
  const testoIntero = p => p.sezioni.map(s => `## ${s.titolo}\n\n${s.testo || MANCA}`).join('\n\n');
  const scarica = p => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([`# PIF, ${org.nome}\n\n${testoIntero(p)}\n`], { type: 'text/markdown' })); a.download = `PIF-${org.slug}-${lingua}.md`; a.click(); URL.revokeObjectURL(a.href); };
  return (
    <>
      <p className="tabella__meta">Partner Information Form per i progetti europei. Non esiste un modello ufficiale: queste sono le sezioni più usate.</p>
      {pif && <div className="azioni pif__barra">
          <label className="campo campo--riga"><span className="campo__etichetta">Lingua</span><select value={lingua} onChange={e => impostaParametro('lingua', e.target.value === 'en' ? null : e.target.value)}><option value="en">English</option><option value="it">Italiano</option></select></label>
          <button type="button" className="btn" onClick={() => scarica(pif)}>Scarica</button>
          <button type="button" className="btn" onClick={() => navigator.clipboard.writeText(testoIntero(pif))}>Copia</button>
          {puo && <button type="button" className="btn btn--primario" disabled={bozza.attesa} aria-busy={bozza.attesa} onClick={scriviBozza}>{bozza.attesa ? 'Scrivo…' : 'Bozza AI'}</button>}
        </div>}
      <Errore testo={bozza.errore} />
      <Stati stato={d}>{() => pif && <>
        {admin && <Dati base={base} dati={pif.dati} fatto={d.ricarica} />}
        {pif.sezioni.map(s => <Sezione key={s.chiave} base={base} lingua={lingua} s={s} salvata={p => setPif(p)} />)}
      </>}</Stati>
    </>);
}
