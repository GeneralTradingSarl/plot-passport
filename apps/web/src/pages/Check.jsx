/* File checker: checks an EUDR geolocation file against every rule, repairs it and splits it.
 * Runs entirely in the browser. */
import { useMemo, useState } from 'preact/hooks';
import * as E from '@plot-passport/engine';
import { L, useApp, describe, area, countryName, download, importPlots, state } from '../state.js';
import { go, href } from '../router.js';
import { FileDrop, IssueList, MapView, Modal, toast } from '../ui/kit.jsx';
import * as I from '../ui/icons.jsx';

const readText = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsText(file); });

export default function Check() {
  const s = useApp();
  const [files, setFiles] = useState([]);
  const [plots, setPlots] = useState(null);
  const [problems, setProblems] = useState([]);
  const [changes, setChanges] = useState(0);
  const [sel, setSel] = useState(0);
  const [filter, setFilter] = useState('all');
  const [layout, setLayout] = useState('multi');
  const [names, setNames] = useState(true);
  const [utmFor, setUtmFor] = useState(null);
  const [limit, setLimit] = useState(150);

  const load = async (list) => {
    const all = [], probs = [];
    for (const f of list) {
      try {
        if (f.size > 120 * 1024 * 1024) throw new Error(L('This file is larger than 120 MB.', 'Ce fichier dépasse 120 Mo.'));
        const text = await readText(f);
        const r = E.parseAny(text, f.name);
        r.plots.forEach(p => all.push({ ...p, _file: f.name }));
        r.problems.forEach(p => probs.push({ ...p, file: f.name }));
      } catch (e) { probs.push({ code: 'unreadable', file: f.name, message: e.message }); }
    }
    setFiles(list.map(f => f.name)); setPlots(all); setProblems(probs); setChanges(0); setSel(0); setLimit(150);
    if (!all.length) toast(L('No plots found in this file.', 'Aucune parcelle trouvée dans ce fichier.'));
  };
  const sample = () => {
    const r = E.parseGeoJSON(E.messyGeoJSON());
    setFiles(['cooperative-sample.geojson']); setPlots(r.plots.map(p => ({ ...p, _file: 'cooperative-sample.geojson' }))); setProblems([]); setChanges(0); setSel(0);
  };

  const opts = { multiProducer: layout === 'multi', splitHolesOnExport: true };
  const per = useMemo(() => (plots || []).map(p => E.checkPlot(p, opts)), [plots, layout, s.lang, s.version]);
  const batch = useMemo(() => (plots ? E.checkBatch(plots) : []), [plots]);
  const report = useMemo(() => (plots ? E.fileReport(plots, { layout, producerNames: names }) : null), [plots, layout, names]);
  const readyIdx = per.map((l, i) => (!l.some(x => x.level === 'error') ? i : -1)).filter(i => i >= 0);
  const statements = useMemo(() => (plots ? E.planStatements(readyIdx.map(i => plots[i]), {}) : []), [plots, per]);

  const applyAll = () => {
    let n = 0;
    setPlots(plots.map(p => { const r = E.repairPlot(p, ['safe']); n += r.changes.length; return { ...r.plot, _file: p._file }; }));
    setChanges(c => c + n);
    toast(n ? L(`${n} safe repairs applied`, `${n} réparations sûres appliquées`) : L('Nothing left to repair safely', 'Plus rien à réparer sans risque'));
  };
  const fixOne = (i, fix, extra) => {
    if (fix === 'from-utm' && !extra) return setUtmFor(i);
    const r = E.repairPlot(plots[i], [fix], extra || {});
    const next = plots.slice(); next[i] = { ...r.plot, _file: plots[i]._file };
    setPlots(next); setChanges(c => c + r.changes.length);
    r.changes.forEach(c => toast(E.describeChange(c, state.lang)));
  };
  const fixAllOfKind = (fix) => {
    let n = 0;
    setPlots(plots.map((p, i) => per[i].some(x => x.fix === fix) ? (n++, { ...E.repairPlot(p, [fix]).plot, _file: p._file }) : p));
    setChanges(c => c + n);
    toast(L(`Applied to ${n} plots`, `Appliqué à ${n} parcelles`));
  };

  const exportOne = (list, name) => download(name + '.geojson', JSON.stringify(E.toEudrGeoJSON(list, { layout, producerNames: names })), 'application/geo+json');
  const reportCSV = () => {
    const rows = [['plot', 'name', 'producer', 'country', 'level', 'code', 'message']];
    plots.forEach((p, i) => per[i].forEach(x => rows.push([i + 1, p.name || '', p.producer && p.producer.name || '', p.producer && p.producer.country || '', x.level, x.code, describe(x)])));
    batch.forEach(x => rows.push([(x.plots || []).map(n => n + 1).join(' & '), '', '', '', x.level, x.code, describe(x)]));
    download('eudr-check-report.csv', rows.map(r => r.map(v => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v).join(',')).join('\n') + '\n', 'text/csv');
  };
  const addToRegister = async () => {
    if (!state.identity) { toast(L('Set up the app first, then add the plots.', 'Préparez d’abord l’appli, puis ajoutez les parcelles.')); return go('app'); }
    const made = await importPlots({ plots }, files.join(', '));
    toast(L(`${made.length} plots added to your register`, `${made.length} parcelles ajoutées à votre registre`));
    go('app');
  };

  if (!plots) {
    return (
      <div class="container section tight">
        <div style="max-width:780px" class="fade-in">
          <p class="eyebrow">{L('EUDR file checker', 'Vérificateur de fichier EUDR')}</p>
          <h1 class="display h-lg" style="margin:12px 0 14px">{L('Will the EU system accept your file?', 'Le système de l’UE acceptera-t-il votre fichier ?')}</h1>
          <p class="lede" style="max-width:60ch">{L(`We check every plot against ${E.RULES.length} rules: the EU format, what goes wrong in the field, and problems between plots. Nothing is uploaded: the check runs on this device.`, `Nous vérifions chaque parcelle selon ${E.RULES.length} règles : le format de l’UE, ce qui se passe mal sur le terrain, et les problèmes entre parcelles. Rien n’est envoyé : la vérification tourne sur cet appareil.`)}</p>
        </div>
        <div style="margin-top:32px" class="stack s4">
          <FileDrop onFiles={load} accept=".geojson,.json,.kml,.gpx,.csv,.txt,.wkt" title={L('Drop your files here', 'Déposez vos fichiers ici')} sub={L('GeoJSON, KML, GPX, CSV (with coordinates or KoboToolbox and ODK shapes) or WKT. Several files at once is fine.', 'GeoJSON, KML, GPX, CSV (avec coordonnées ou formes KoboToolbox et ODK) ou WKT. Plusieurs fichiers à la fois, c’est possible.')} />
          <div class="row wrap"><button class="btn" onClick={sample}><I.IconSpark />{L('Try a messy sample file', 'Essayer un fichier d’exemple plein d’erreurs')}</button><span class="small muted">{L('13 plots with the mistakes that really happen.', '13 parcelles avec les erreurs qui arrivent vraiment.')}</span></div>
        </div>
      </div>
    );
  }

  const errorsTotal = per.reduce((n, l) => n + l.filter(x => x.level === 'error').length, 0);
  const warnTotal = per.reduce((n, l) => n + l.filter(x => x.level === 'warning').length, 0) + batch.filter(x => x.level === 'warning').length;
  const fixKinds = {};
  per.forEach(l => l.forEach(x => { if (x.fix && E.REVIEWED_FIXES.includes(x.fix) && x.fix !== 'from-utm') fixKinds[x.fix] = (fixKinds[x.fix] || 0) + 1; }));
  const safeLeft = per.some(l => l.some(x => x.fix && E.SAFE_FIXES.includes(x.fix)));
  const shown = plots.map((p, i) => i).filter(i => filter === 'all' || (filter === 'errors' ? per[i].some(x => x.level === 'error') : filter === 'warnings' ? per[i].some(x => x.level === 'warning') : !per[i].some(x => x.level === 'error')));
  const cur = plots[sel];
  const related = batch.filter(b => (b.plots || []).includes(sel)).flatMap(b => b.plots).filter(n => n !== sel);

  return (
    <div class="container" style="padding-top:28px;padding-bottom:64px">
      <div class="page-head">
        <div>
          <a class="back" href={href('check')} onClick={(e) => { e.preventDefault(); setPlots(null); }}><I.IconBack />{L('Another file', 'Autre fichier')}</a>
          <h1 class="display" style="font-size:clamp(1.8rem,3vw,2.4rem);font-weight:500">{files.length === 1 ? files[0] : L(`${files.length} files`, `${files.length} fichiers`)}</h1>
          <p class="muted">{L('Checked on this device with rules', 'Vérifié sur cet appareil avec les règles')} {E.RULES_VERSION}{changes ? ' · ' + L(`${changes} repairs made`, `${changes} réparations faites`) : ''}</p>
        </div>
        <div class="row wrap">
          <button class="btn" onClick={reportCSV}><I.IconDownload />{L('Report (CSV)', 'Rapport (CSV)')}</button>
          <button class="btn" onClick={addToRegister}><I.IconPlus />{L('Add to my plots', 'Ajouter à mes parcelles')}</button>
        </div>
      </div>

      <div class="grid four" style="margin-bottom:20px">
        <div class="tile"><div class="k">{L('Plots', 'Parcelles')}</div><div class="v">{plots.length}</div><div class="s">{report.producers} {L('producers', 'producteurs')}</div></div>
        <div class="tile"><div class="k">{L('Ready', 'Prêtes')}</div><div class="v" style="color:var(--ok)">{readyIdx.length}</div><div class="s">{Math.round(100 * readyIdx.length / Math.max(1, plots.length))}% {L('of the file', 'du fichier')}</div></div>
        <div class="tile"><div class="k">{L('Errors', 'Erreurs')}</div><div class="v" style={errorsTotal ? 'color:var(--danger)' : ''}>{errorsTotal}</div><div class="s">{warnTotal} {L('warnings', 'avertissements')}</div></div>
        <div class="tile"><div class="k">{L('EU file size', 'Taille du fichier UE')}</div><div class="v">{E.fmtBytes(report.bytes)}</div><div class="s">{L('limit 25 MB per statement', 'limite 25 Mo par déclaration')}</div></div>
      </div>

      {(safeLeft || Object.keys(fixKinds).length > 0) && (
        <div class="card" style="margin-bottom:20px">
          <div class="card-head"><h3>{L('Repairs', 'Réparations')}</h3></div>
          <div class="row wrap">
            {safeLeft && <button class="btn primary" onClick={applyAll}><I.IconWand />{L('Apply every safe repair', 'Appliquer toutes les réparations sûres')}</button>}
            {Object.entries(fixKinds).map(([fix, n]) => <button class="btn" onClick={() => fixAllOfKind(fix)}>{E.fixLabel(fix, state.lang)} <span class="chip">{n}</span></button>)}
          </div>
          <p class="small muted" style="margin-top:10px">{L('Safe repairs only change the format (closing rings, decimals, ring direction, number types). The others reshape a boundary: look at the map before applying them to every plot.', 'Les réparations sûres ne changent que le format (anneaux fermés, décimales, sens, types). Les autres modifient une limite : regardez la carte avant de les appliquer à toutes les parcelles.')}</p>
        </div>
      )}

      {problems.length > 0 && <div class="note warn" style="margin-bottom:20px"><I.IconAlert /><div>{problems.slice(0, 6).map(p => <div>{p.file}: {p.message || (p.code === 'skipped-row' ? L(`row ${p.row} has no location and was skipped`, `la ligne ${p.row} n’a pas de position et a été ignorée`) : p.code === 'crs' ? L('the file declares a coordinate system other than WGS 84', 'le fichier déclare un autre système que WGS 84') : p.code)}</div>)}</div></div>}

      <div class="detail">
        <div class="stack s4">
          <MapView features={[{ geometry: cur && cur.geometry, main: true }].concat(related.map(n => ({ geometry: plots[n].geometry, color: '#b8562e' })))} />
          <div class="card">
            <div class="card-head">
              <div><h3>{cur ? (cur.name || L('Plot', 'Parcelle') + ' ' + (sel + 1)) : ''}</h3><div class="small muted">{cur && [cur.producer && cur.producer.name, countryName(cur.producer && cur.producer.country), cur.geometry && cur.geometry.type, cur.geometry && cur.geometry.type !== 'Point' ? area(E.areaHa(cur.geometry)) : cur && cur.declaredArea ? area(Number(cur.declaredArea)) : ''].filter(Boolean).join(' · ')}</div></div>
              <span class="chip">#{sel + 1}</span>
            </div>
            {cur && <IssueList issues={per[sel].concat(batch.filter(b => (b.plots || []).includes(sel)))} onFix={(fix) => fixOne(sel, fix)} />}
          </div>
        </div>
        <div class="stack">
          <div class="row wrap between">
            <div class="seg">
              {[['all', L('All', 'Toutes')], ['errors', L('Errors', 'Erreurs')], ['warnings', L('Warnings', 'Avert.')], ['ready', L('Ready', 'Prêtes')]].map(([k, t]) => <button aria-pressed={filter === k} onClick={() => setFilter(k)}>{t}</button>)}
            </div>
            <span class="small muted">{shown.length}</span>
          </div>
          <div class="table-wrap" style="max-height:560px;overflow:auto">
            <table class="t">
              <thead><tr><th>#</th><th>{L('Plot', 'Parcelle')}</th><th class="num">{L('Area', 'Surface')}</th><th></th></tr></thead>
              <tbody>
                {shown.slice(0, limit).map(i => {
                  const p = plots[i], e = per[i].filter(x => x.level === 'error').length, w = per[i].filter(x => x.level === 'warning').length;
                  return (
                    <tr class="click" onClick={() => setSel(i)} style={i === sel ? 'background:var(--brand-soft)' : ''}>
                      <td class="muted">{i + 1}</td>
                      <td><div style="font-weight:560;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{p.name || '—'}</div><div class="tiny muted">{p.producer && p.producer.name}</div></td>
                      <td class="num">{p.geometry && p.geometry.type !== 'Point' && p.geometry.type !== 'LineString' ? area(E.areaHa(p.geometry)) : p.declaredArea ? area(Number(String(p.declaredArea).replace(',', '.'))) : '—'}</td>
                      <td>{e ? <span class="chip danger">{e}</span> : w ? <span class="chip warn">{w}</span> : <span class="chip ok"><I.IconCheck style="width:12px;height:12px" /></span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {shown.length > limit && <div style="padding:12px;text-align:center"><button class="btn sm" onClick={() => setLimit(limit + 300)}>{L('Show more', 'Voir plus')}</button></div>}
          </div>
          {batch.length > 0 && (
            <div class="card">
              <div class="card-head"><h3>{L('Between plots', 'Entre parcelles')}</h3><span class="chip warn">{batch.length}</span></div>
              <ul class="issues">{batch.slice(0, 30).map(b => <li class={'issue ' + b.level}><span class="lvl">!</span><div class="msg">{describe(b)}<div class="row wrap" style="margin-top:6px;gap:6px">{(b.plots || []).map(n => <button class="btn sm" onClick={() => setSel(n)}>#{n + 1}</button>)}</div></div></li>)}</ul>
            </div>
          )}
          <div class="card">
            <div class="card-head"><h3>{L('Download for the EU system', 'Télécharger pour le système de l’UE')}</h3></div>
            <div class="stack">
              <div class="row wrap">
                <div class="seg"><button aria-pressed={layout === 'multi'} onClick={() => setLayout('multi')}>{L('Several producers', 'Plusieurs producteurs')}</button><button aria-pressed={layout === 'single'} onClick={() => setLayout('single')}>{L('One producer', 'Un producteur')}</button></div>
                <label class="check small"><input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} />{L('Include producer names', 'Inclure les noms des producteurs')}</label>
              </div>
              {readyIdx.length < plots.length && <p class="small muted">{L(`${plots.length - readyIdx.length} plots with errors are left out until they are fixed.`, `${plots.length - readyIdx.length} parcelles avec erreurs sont laissées de côté tant qu’elles ne sont pas corrigées.`)}</p>}
              {statements.length === 0 ? <p class="small muted">{L('No plot is ready yet.', 'Aucune parcelle n’est encore prête.')}</p> : statements.map(st => (
                <div class="row between" style="padding:10px 0;border-top:1px solid var(--line)">
                  <div><div style="font-weight:600">{countryName(st.country)} · {st.commodity}{st.part > 1 || statements.filter(x => x.country === st.country && x.commodity === st.commodity).length > 1 ? ' · ' + L('part', 'partie') + ' ' + st.part : ''}</div><div class="tiny muted">{st.plots.length} {L('plots', 'parcelles')} · {st.producers} {L('producers', 'producteurs')} · {E.fmtBytes(st.bytes)}</div></div>
                  <button class="btn sm primary" onClick={() => exportOne(st.plots, st.name)}><I.IconDownload />GeoJSON</button>
                </div>
              ))}
              <p class="tiny muted">{L('One statement per country and commodity, kept under 25 MB and under 1,000 producers per commodity, with each producer’s plots together.', 'Une déclaration par pays et par produit, sous 25 Mo et sous 1 000 producteurs par produit, les parcelles d’un producteur restant ensemble.')}</p>
            </div>
          </div>
        </div>
      </div>

      {utmFor !== null && <UtmModal onClose={() => setUtmFor(null)} onApply={(zone, south) => { fixOne(utmFor, 'from-utm', { utm: { zone, south } }); setUtmFor(null); }} />}
    </div>
  );
}

function UtmModal({ onClose, onApply }) {
  const [zone, setZone] = useState('30');
  const [south, setSouth] = useState(false);
  return (
    <Modal title={L('Convert from UTM', 'Convertir depuis UTM')} onClose={onClose} footer={<><button class="btn" onClick={onClose}>{L('Cancel', 'Annuler')}</button><button class="btn primary" onClick={() => onApply(Number(zone), south)}>{L('Convert', 'Convertir')}</button></>}>
      <div class="stack">
        <p class="muted">{L('These coordinates are in metres. Tell us the UTM zone they were measured in. Côte d’Ivoire and Ghana are mostly zone 30, Cameroon 32 or 33, Uganda 36.', 'Ces coordonnées sont en mètres. Indiquez la zone UTM de la mesure. La Côte d’Ivoire et le Ghana sont surtout en zone 30, le Cameroun en 32 ou 33, l’Ouganda en 36.')}</p>
        <label class="field"><span>{L('Zone (1 to 60)', 'Zone (1 à 60)')}</span><input class="input" type="number" min="1" max="60" value={zone} onInput={(e) => setZone(e.target.value)} /></label>
        <label class="check"><input type="checkbox" checked={south} onChange={(e) => setSouth(e.target.checked)} />{L('Southern hemisphere', 'Hémisphère sud')}</label>
      </div>
    </Modal>
  );
}
