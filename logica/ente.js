// Il tipo di ente decide cosa si vede: un gruppo informale non ha obblighi RUNTS, un'ASD ha il registro sportivo.
export const TIPI = {
  informale: { nome: 'Gruppo informale', ets: false, asd: false },
  ets: { nome: 'APS, ODV o altro ETS', ets: true, asd: false },
  asd: { nome: 'ASD o SSD', ets: false, asd: true },
  ets_asd: { nome: 'ETS e ASD insieme', ets: true, asd: true },
};
export const CINQUE_MILLE = ['no', 'da_chiedere', 'elenco']; // elenco = già nell'elenco permanente

export const profilo = ente => ({ ets: !!TIPI[ente?.tipo]?.ets, asd: !!TIPI[ente?.tipo]?.asd });

// I moduli visibili per tipo: lo stesso elenco lo usano il menu e il server.
export function moduli(ente) {
  const { ets, asd } = profilo(ente);
  let pif = false;
  try { pif = !!JSON.parse(ente?.opzioni || '{}').pif?.attivo; } catch { /* opzioni rovinate: niente PIF */ }
  return ['scadenze', 'posta', 'rubrica', 'libro', 'quote', 'organi', ...(ets ? ['volontari'] : []), ...(asd ? ['sport'] : []), 'brain', ...(pif ? ['pif'] : []), 'ente'];
}
