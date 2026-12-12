/* EU export: statements split as the EU system requires, evidence packs, spreadsheets and backups. */
import { useMemo, useState } from 'preact/hooks';
import * as E from '@plot-passport/engine';
import { L, useApp, view, download, countryName, describe, state } from '../state.js';
import { href } from '../router.js';
import { toast } from '../ui/kit.jsx';
import { commodityName } from './PlotDetail.jsx';
import * as I from '../ui/icons.jsx';

export default function Export() {
  const s = useApp();
  const [layout, setLayout] = useState('multi');
  const [names, setNames] = useState(true);
  const [busy, setBusy] = useState('');
  const live = s.plots.filter(p => !p.conflictOf).map(view);
  const ready = live.filter(v => v.ready && v.st.method !== 'simulated');
  const blocked = live.filter(v => !(v.ready && v.st.method !== 'simulated'));
  const statements = useMemo(() => {
    const geo = ready.map(v => ({ ...E.asGeoPlot(v.st), _key: v.key }));
    return E.planStatements(geo, {});
  }, [s.plots, s.peopleVersion]);
  const opts = { layout, producerNames: names };
  const geojson = (st) => download(st.name + '.geojson', JSON.stringify(E.toEudrGeoJSON(st.plots, opts)), 'application/geo+json');
  const pack = async (st) => {
    setBusy(st.name);
    try {
      const plots = st.plots.map(p => s.plots.find(x => E.plotKey(x) === p._key));
      const { bytes } = await E.evidencePack({ name: st.name, plots, people: s.people, identity: s.identity, layout, producerNames: names, disclose: names });
      download(st.name + '-evidence.zip', new Blob([bytes], { type: 'application/zip' }));
    } catch (e) { toast(e.message); } finally { setBusy(''); }
  };
  const csv = () => download('plot-register.csv', E.registerCSV(s.plots.filter(p => !p.conflictOf), s.people), 'text/csv');
  const backup = () => download(`plot-passport-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(E.exportRegister({ ...E.emptyRegister(), plots: s.plots, people: s.people })));
  return (
    <>
      <div class="page-head"><div><h1>{L('EU export', 'Export UE')}</h1><p>{L('Files for the EU Information System, split the way it requires.', 'Les fichiers pour le système d’information de l’UE, découpés comme il l’exige.')}</p></div></div>
      <div class="card" style="margin-bottom:18px">
        <div class="row wrap between">
          <div class="row wrap">
            <div class="seg"><button aria-pressed={layout === 'multi'} onClick={() => setLayout('multi')}>{L('Several producers', 'Plusieurs producteurs')}</button><button aria-pressed={layout === 'single'} onClick={() => setLayout('single')}>{L('One producer', 'Un producteur')}</button></div>
            <label class="check small"><input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} />{L('Include producer names', 'Inclure les noms des producteurs')}</label>
          </div>
          <span class="small muted">{L('Rules', 'Règles')} {E.RULES_VERSION}</span>
        </div>
      </div>
      {statements.length === 0 ? <div class="empty"><h3>{L('Nothing ready yet', 'Rien de prêt pour l’instant')}</h3><p>{L('Plots appear here once they pass every EU check.', 'Les parcelles apparaissent ici dès qu’elles passent tous les contrôles de l’UE.')}</p></div> : (
        <div class="stack">
          {statements.map(st => (
            <div class="card row wrap between">
              <div>
                <div class="row" style="gap:10px"><b style="font-size:1.05rem">{countryName(st.country)} · {commodityName(st.commodity)}</b>{statements.filter(x => x.country === st.country && x.commodity === st.commodity).length > 1 && <span class="chip">{L('part', 'partie')} {st.part}</span>}</div>
                <div class="small muted">{st.plots.length} {L('plots', 'parcelles')} · {st.producers} {L('producers', 'producteurs')} · {E.fmtBytes(st.bytes)} · <span class="mono">{st.name}</span></div>
              </div>
              <div class="row wrap">
                <button class="btn primary" onClick={() => geojson(st)}><I.IconDownload />GeoJSON</button>
                <button class="btn" disabled={busy === st.name} onClick={() => pack(st)}><I.IconShield />{busy === st.name ? L('Signing…', 'Signature…') : L('Evidence pack (ZIP)', 'Dossier de preuves (ZIP)')}</button>
              </div>
            </div>
          ))}
          <p class="small muted">{L('An evidence pack holds the GeoJSON filed, a spreadsheet, one signed passport per plot and the SHA-256 of every file. Keep it five years.', 'Un dossier de preuves contient le GeoJSON déposé, un tableur, un passeport signé par parcelle et le SHA-256 de chaque fichier. Gardez-le cinq ans.')}</p>
        </div>
      )}
      {blocked.length > 0 && (
        <div class="card" style="margin-top:18px">
          <div class="card-head"><h3>{L('Left out', 'Laissées de côté')}</h3><span class="chip warn">{blocked.length}</span></div>
          <div class="stack s2">{blocked.slice(0, 50).map(v => <a href={href('app/plot/' + encodeURIComponent(v.key))} class="row between" style="text-decoration:none;color:inherit;padding:6px 0;border-bottom:1px solid var(--line)"><span>{v.st.name}</span><span class="small muted" style="text-align:right">{v.st.method === 'simulated' ? L('Training plot', 'Parcelle d’entraînement') : v.st.geometry ? describe(v.issues.find(i => i.level === 'error')) : L('No location', 'Sans position')}</span></a>)}</div>
        </div>
      )}
      <div class="grid two" style="margin-top:18px">
        <div class="card stack"><h3>{L('Spreadsheet', 'Tableur')}</h3><p class="small muted">{L('One row per plot with its evidence, errors and history code.', 'Une ligne par parcelle avec ses preuves, erreurs et code d’historique.')}</p><div><button class="btn" onClick={csv}><I.IconDownload />CSV</button></div></div>
        <div class="card stack"><h3>{L('Full backup', 'Sauvegarde complète')}</h3><p class="small muted">{L('Every history and the names, to restore or merge on another device. Keep it safe: it contains names.', 'Tous les historiques et les noms, pour restaurer ou fusionner sur un autre appareil. Gardez-la à l’abri : elle contient des noms.')}</p><div><button class="btn" onClick={backup}><I.IconDownload />{L('Backup (JSON)', 'Sauvegarde (JSON)')}</button></div></div>
      </div>
    </>
  );
}
