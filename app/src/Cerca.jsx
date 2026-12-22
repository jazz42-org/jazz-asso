// Cerca ovunque, come in JazzGrant: Ctrl K o il pulsante nella barra. Trova sezioni, persone, verbali, documenti, cariche e scadenze in tutti gli enti.
import { useEffect, useState } from 'react';
import { vai } from './router.jsx';
import { api } from './api.js';
import { useOrg } from './ui.jsx';

export default function Cerca({ dialogo, sezioni }) {
  const { org, scegli } = useOrg();
  const [q, setQ] = useState(''), [risultati, setRisultati] = useState([]), [scelto, setScelto] = useState(0), [carica, setCarica] = useState(false);

  useEffect(() => {
    const parola = q.trim().toLowerCase();
    const sez = parola ? sezioni.filter(s => s.nome.toLowerCase().includes(parola)).map(s => ({ gruppo: 'Sezioni', nome: s.nome, a: s.a })) : [];
    setRisultati(sez); setScelto(0);
    if (parola.length < 2) return;
    setCarica(true);
    // Aspetta che si smetta di scrivere, poi chiede al server.
    const t = setTimeout(() => api('/cerca?q=' + encodeURIComponent(q)).then(r => setRisultati([...sez, ...r])).catch(() => {}).finally(() => setCarica(false)), 200);
    return () => clearTimeout(t);
  }, [q]);

  const apri = r => {
    if (!r) return;
    if (r.ente && r.ente !== org?.slug) scegli(r.ente);
    dialogo.current.close(); setQ('');
    vai(r.a);
  };
  const tasti = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setScelto(i => Math.min(i + 1, risultati.length - 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setScelto(i => Math.max(i - 1, 0)); }
    if (e.key === 'Enter') { e.preventDefault(); apri(risultati[scelto]); }
  };

  let gruppo = '';
  return (
    <dialog ref={dialogo} className="finestra cerca" aria-label="Cerca" onClick={e => e.target === dialogo.current && dialogo.current.close()}>
      <input className="cerca__campo" type="search" autoFocus placeholder="Cerca persone, verbali, documenti, sezioni…" value={q} onChange={e => setQ(e.target.value)} onKeyDown={tasti}
        role="combobox" aria-expanded={risultati.length > 0} aria-controls="cerca-lista" aria-activedescendant={risultati.length ? `cerca-${scelto}` : undefined} />
      <ul id="cerca-lista" className="cerca__lista" role="listbox">
        {risultati.map((r, i) => {
          const testa = r.gruppo !== gruppo && (gruppo = r.gruppo);
          return [testa && <li key={'g' + i} className="cerca__gruppo" role="presentation">{r.gruppo}</li>,
            <li key={i} id={`cerca-${i}`} role="option" aria-selected={i === scelto} className="cerca__voce" onMouseEnter={() => setScelto(i)} onClick={() => apri(r)}>
              <span>{r.nome}</span>{r.sotto && <small>{r.sotto}</small>}</li>];
        })}
      </ul>
      {q.trim().length > 1 && !carica && !risultati.length && <p className="tabella__meta cerca__vuoto">Niente trovato per «{q}».</p>}
      <p className="cerca__piede"><kbd>↑</kbd> <kbd>↓</kbd> per scegliere, <kbd>Invio</kbd> per aprire, <kbd>Esc</kbd> per chiudere</p>
    </dialog>);
}
