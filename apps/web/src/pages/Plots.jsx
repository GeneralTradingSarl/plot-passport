import { useMemo, useState } from 'preact/hooks';
import * as E from '@plot-passport/engine';
import { L, useApp, view, area, countryName, importPlots, mergeFile, loadDemo, fmtDate } from '../state.js';
import { href, go } from '../router.js';
import { PlotShape, StatusChip, Modal, FileDrop, toast } from '../ui/kit.jsx';
import * as I from '../ui/icons.jsx';

export async function importFiles(files) {
  let added = 0, merged = null;
  for (const f of files) {
    const text = await f.text();
    let obj = null;
    try { obj = JSON.parse(text); } catch {}
    if (obj && (obj.format === E.REGISTER_FORMAT || obj.format === E.FORMAT)) {
      const r = await mergeFile(obj);
      merged = merged || { added: 0, updated: 0, conflicts: 0, rejected: 0 };
      merged.added += r.added.length; merged.updated += r.updated.length; merged.conflicts += r.conflicts.length; merged.rejected += r.rejected.length;
    } else {
      const parsed = E.parseAny(text, f.name);
      added += (await importPlots(parsed, f.name)).length;
    }
  }
  if (merged) toast(L(`${merged.added} added, ${merged.updated} updated, ${merged.conflicts} conflicts, ${merged.rejected} refused`, `${merged.added} ajoutées, ${merged.updated} mises à jour, ${merged.conflicts} conflits, ${merged.rejected} refusées`), 5000);
  if (added) toast(L(`${added} plots imported`, `${added} parcelles importées`));
}

export default function Plots() {
  const s = useApp();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('recent');
  const [importing, setImporting] = useState(false);
  const views = useMemo(() => s.plots.map(view), [s.plots, s.peopleVersion, s.lang, s.version]);
  const live = views.filter(v => !v.conflict);
  const stats = {
    ready: live.filter(v => v.ready && v.st.method !== 'simulated').length,
    ha: live.reduce((n, v) => n + (v.st.geometry && v.st.geometry.type !== 'Point' ? v.st.areaHa : Number(v.st.declaredArea) || 0), 0),
    disputed: live.filter(v => v.st.neighbours.some(n => n.status === 'disputed')).length,
    cosigned: live.filter(v => v.st.cosigns.length).length,
    producers: new Set(live.map(v => v.st.producer.ref || v.st.producer.name)).size
  };
  const shown = views.filter(v => {
    if (filter === 'ready' && !(v.ready && !v.conflict)) return false;
    if (filter === 'errors' && !v.errors) return false;
    if (filter === 'disputed' && !v.st.neighbours.some(n => n.status === 'disputed')) return false;
    if (!q) return true;
    const t = (v.st.name + ' ' + v.st.producer.name + ' ' + v.st.place + ' ' + v.st.id + ' ' + v.st.commodity).toLowerCase();
    return q.toLowerCase().split(/\s+/).every(w => t.includes(w));
  }).sort((a, b) => sort === 'name' ? a.st.name.localeCompare(b.st.name) : sort === 'area' ? b.st.areaHa - a.st.areaHa : sort === 'status' ? (b.errors - a.errors) : (b.st.updatedAt || 0) - (a.st.updatedAt || 0));

  if (!s.plots.length) {
    return (
      <>
        <div class="page-head"><div><h1>{L('Plots', 'Parcelles')}</h1><p>{L('Your register lives on this device.', 'Votre registre vit sur cet appareil.')}</p></div></div>
        <div class="empty">
          <I.IconPlots style="width:44px;height:44px;margin:0 auto;color:var(--brand)" />
          <h3>{L('Map your first plot', 'Cartographiez votre première parcelle')}</h3>
          <p>{L('Walk the boundary with the farmer, or import the files you already have. Everything works offline.', 'Marchez la limite avec le paysan, ou importez les fichiers que vous avez déjà. Tout marche hors ligne.')}</p>
          <div class="row wrap" style="justify-content:center;margin-top:22px">
            <a class="btn primary lg" href={href('app/new')}><I.IconPlus />{L('New plot', 'Nouvelle parcelle')}</a>
            <button class="btn lg" onClick={() => setImporting(true)}><I.IconUpload />{L('Import files', 'Importer des fichiers')}</button>
            <button class="btn lg ghost" onClick={async () => { const n = await loadDemo(); toast(L(`${n} demo plots loaded`, `${n} parcelles de démo chargées`)); }}><I.IconSpark />{L('Load demo data', 'Charger la démo')}</button>
          </div>
        </div>
        {importing && <ImportModal onClose={() => setImporting(false)} />}
      </>
    );
  }

  return (
    <>
      <div class="page-head">
        <div><h1>{L('Plots', 'Parcelles')}</h1><p>{live.length} {L('plots', 'parcelles')} · {stats.producers} {L('producers', 'producteurs')} · {area(stats.ha)}</p></div>
        <div class="row wrap">
          <button class="btn" onClick={() => setImporting(true)}><I.IconUpload />{L('Import', 'Importer')}</button>
          <a class="btn primary" href={href('app/new')}><I.IconPlus />{L('New plot', 'Nouvelle parcelle')}</a>
        </div>
      </div>
      <div class="grid four" style="margin-bottom:22px">
        <div class="tile"><div class="k">{L('Ready to file', 'Prêtes à déposer')}</div><div class="v">{stats.ready}<span class="muted" style="font-size:1rem"> / {live.length}</span></div><div class="bar" style="margin-top:10px"><i style={`width:${Math.round(100 * stats.ready / Math.max(1, live.length))}%`} /></div></div>
        <div class="tile"><div class="k">{L('Area mapped', 'Surface relevée')}</div><div class="v">{E.fmtNumber(stats.ha, s.lang, 1)}<span class="muted" style="font-size:1rem"> ha</span></div><div class="s">{L('polygons and declared points', 'polygones et points déclarés')}</div></div>
        <div class="tile"><div class="k">{L('Co-signed', 'Co-signées')}</div><div class="v">{stats.cosigned}</div><div class="s">{L('by a neighbour’s own phone', 'par le téléphone d’un voisin')}</div></div>
        <a class="tile" href={href('app/review')} style="text-decoration:none;color:inherit"><div class="k">{L('Disputed', 'Contestées')}</div><div class="v" style={stats.disputed ? 'color:var(--warn)' : ''}>{stats.disputed}</div><div class="s">{L('see Review', 'voir À revoir')} →</div></a>
      </div>
      <div class="toolbar">
        <div class="search"><I.IconSearch /><input class="input" type="search" value={q} onInput={(e) => setQ(e.target.value)} placeholder={L('Search a plot, a producer, a place…', 'Chercher une parcelle, un producteur, un lieu…')} /></div>
        <div class="seg">{[['all', L('All', 'Toutes')], ['ready', L('Ready', 'Prêtes')], ['errors', L('To fix', 'À corriger')], ['disputed', L('Disputed', 'Contestées')]].map(([k, t]) => <button aria-pressed={filter === k} onClick={() => setFilter(k)}>{t}</button>)}</div>
        <select class="input" style="width:auto;min-height:40px" value={sort} onChange={(e) => setSort(e.target.value)} aria-label={L('Sort', 'Trier')}>
          <option value="recent">{L('Most recent', 'Plus récentes')}</option><option value="name">{L('Name', 'Nom')}</option><option value="area">{L('Area', 'Surface')}</option><option value="status">{L('Problems first', 'Problèmes d’abord')}</option>
        </select>
      </div>
      {shown.length === 0 ? <p class="muted">{L('No plot matches.', 'Aucune parcelle ne correspond.')}</p> : (
        <div class="plots">
          {shown.slice(0, 400).map(v => (
            <a class="plot-card" href={href('app/plot/' + encodeURIComponent(v.key))}>
              <div class="shape"><PlotShape geometry={v.st.geometry} size={72} /></div>
              <div class="grow stack s2" style="gap:4px">
                <h3>{v.st.name}</h3>
                <div class="meta">{v.st.producer.name || '—'} · {countryName(v.st.producer.country)}</div>
                <div class="meta">{v.st.geometry ? (v.st.geometry.type === 'Point' ? (v.st.declaredArea != null ? area(v.st.declaredArea) + ' · ' + L('point', 'point') : L('point', 'point')) : area(v.st.areaHa)) : '—'} · {v.st.commodity || '—'} · {fmtDate(v.st.updatedAt)}</div>
                <div class="row" style="gap:6px;margin-top:2px"><StatusChip v={v} />{v.st.cosigns.length > 0 && <span class="chip brand"><I.IconHand style="width:12px;height:12px" />{v.st.cosigns.length}</span>}<span class="chip">{v.evidence.score}/{v.evidence.of}</span></div>
              </div>
            </a>
          ))}
        </div>
      )}
      <a class="btn primary lg fab" href={href('app/new')} aria-label={L('New plot', 'Nouvelle parcelle')}><I.IconPlus /></a>
      {importing && <ImportModal onClose={() => setImporting(false)} />}
    </>
  );
}

function ImportModal({ onClose }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={L('Import', 'Importer')} onClose={onClose}>
      <div class="stack">
        <FileDrop accept=".geojson,.json,.kml,.gpx,.csv,.txt,.wkt" onFiles={async (f) => { setBusy(true); try { await importFiles(f); onClose(); } catch (e) { toast(e.message, 6000); } finally { setBusy(false); } }}
          title={busy ? L('Reading…', 'Lecture…') : L('Drop files here', 'Déposez les fichiers ici')}
          sub={L('Field files (GeoJSON, KML, GPX, CSV, KoboToolbox, WKT) become new plots. Plot Passport backups and passports are merged with your register.', 'Les fichiers de terrain (GeoJSON, KML, GPX, CSV, KoboToolbox, WKT) deviennent de nouvelles parcelles. Les sauvegardes et passeports Plot Passport sont fusionnés avec votre registre.')} />
        <p class="small muted">{L('Merging never loses anything: if a plot was changed in two places, both versions are kept for you to choose in Review.', 'La fusion ne perd jamais rien : si une parcelle a été modifiée à deux endroits, les deux versions sont gardées pour que vous choisissiez dans À revoir.')}</p>
      </div>
    </Modal>
  );
}
