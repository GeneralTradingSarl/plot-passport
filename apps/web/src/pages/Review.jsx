/* What needs a person: conflicting versions, disputes, problems between plots, and agent quality. */
import { useMemo, useState } from 'preact/hooks';
import * as E from '@plot-passport/engine';
import { L, useApp, view, findPlot, resolveConflict, batchIssues, describe, area, fmtDateTime } from '../state.js';
import { href } from '../router.js';
import { PlotShape, Modal, toast } from '../ui/kit.jsx';
import * as I from '../ui/icons.jsx';

export default function Review() {
  const s = useApp();
  const [tab, setTab] = useState('conflicts');
  const conflicts = s.plots.filter(p => p.conflictOf).map(theirs => ({ theirs, ours: s.plots.find(x => x.id === theirs.conflictOf && !x.conflictOf) })).filter(c => c.ours);
  const live = s.plots.filter(p => !p.conflictOf).map(view);
  const disputes = live.filter(v => v.st.neighbours.some(n => n.status === 'disputed'));
  const batch = useMemo(() => batchIssues(), [s.plots]);
  const toFix = live.filter(v => v.errors && v.st.method !== 'simulated');
  const tabs = [['conflicts', L('Conflicts', 'Conflits'), conflicts.length], ['disputes', L('Disputes', 'Contestations'), disputes.length], ['between', L('Between plots', 'Entre parcelles'), batch.length], ['fix', L('To fix', 'À corriger'), toFix.length], ['agents', L('Agents', 'Agents')]];
  return (
    <>
      <div class="page-head"><div><h1>{L('Review', 'À revoir')}</h1><p>{L('Decisions only a person can make.', 'Les décisions qu’une personne seule peut prendre.')}</p></div></div>
      <div class="seg" style="margin-bottom:20px;flex-wrap:wrap">{tabs.map(([k, t, n]) => <button aria-pressed={tab === k} onClick={() => setTab(k)}>{t}{n != null ? ` · ${n}` : ''}</button>)}</div>
      {tab === 'conflicts' && (conflicts.length ? <div class="stack s4">{conflicts.map(c => <Conflict c={c} />)}</div> : <Empty text={L('No conflict. When the same plot is changed on two phones, both versions wait here.', 'Aucun conflit. Quand une même parcelle est modifiée sur deux téléphones, les deux versions attendent ici.')} />)}
      {tab === 'disputes' && (disputes.length ? <div class="plots">{disputes.map(v => <PlotLink v={v} sub={v.st.neighbours.filter(n => n.status === 'disputed').map(n => n.name || '?').join(', ')} />)}</div> : <Empty text={L('No dispute recorded.', 'Aucune contestation enregistrée.')} />)}
      {tab === 'between' && (batch.length ? <ul class="issues">{batch.map(b => <li class={'issue ' + b.level}><span class="lvl">!</span><div class="msg">{describe(b)}<div class="row wrap" style="margin-top:8px;gap:6px">{(b.keys || []).map(k => { const p = findPlot(k); return p ? <a class="btn sm" href={href('app/plot/' + encodeURIComponent(k))}>{view(p).st.name}</a> : null; })}</div></div></li>)}</ul> : <Empty text={L('No overlap, duplicate or shared point between your plots.', 'Aucun chevauchement, doublon ou point partagé entre vos parcelles.')} />)}
      {tab === 'fix' && (toFix.length ? <div class="plots">{toFix.map(v => <PlotLink v={v} sub={v.issues.filter(i => i.level === 'error').map(i => describe(i)).slice(0, 1).join('')} />)}</div> : <Empty text={L('Every plot passes the EU checks.', 'Chaque parcelle passe les contrôles de l’UE.')} />)}
      {tab === 'agents' && <Agents live={live} />}
    </>
  );
}

const Empty = ({ text }) => <div class="empty"><I.IconCheck style="width:40px;height:40px;margin:0 auto;color:var(--ok)" /><p style="margin-top:12px">{text}</p></div>;

function PlotLink({ v, sub }) {
  return <a class="plot-card" href={href('app/plot/' + encodeURIComponent(v.key))}><div class="shape"><PlotShape geometry={v.st.geometry} size={72} /></div><div class="grow"><h3>{v.st.name}</h3><div class="meta">{v.st.producer.name}</div><div class="small" style="color:var(--ink-2);margin-top:4px">{sub}</div></div></a>;
}

function Conflict({ c }) {
  const [choice, setChoice] = useState(null);
  const [decision, setDecision] = useState('');
  const a = view(c.ours), b = view(c.theirs);
  const n = Math.min(c.ours.events.length, c.theirs.events.length);
  let same = 0;
  while (same < n && c.ours.events[same].hash === c.theirs.events[same].hash) same++;
  const side = (v, plot, label) => (
    <div class="card flat stack s2">
      <div class="row between"><b>{label}</b><span class="chip">{plot.events.length} {L('entries', 'entrées')}</span></div>
      <div style="display:grid;place-items:center;background:var(--paper-2);border-radius:12px;padding:8px"><PlotShape geometry={v.st.geometry} size={160} /></div>
      <div class="small">{v.st.geometry && v.st.geometry.type !== 'Point' ? area(v.st.areaHa) : ''} · {v.evidence.score}/{v.evidence.of} · {v.errors} {L('errors', 'erreurs')}</div>
      <div class="tiny muted">{L('After the split:', 'Après la séparation :')}</div>
      <ul class="small" style="margin:0;padding-left:18px">{plot.events.slice(same).map(e => <li>{e.type} · {fmtDateTime(e.ts)}</li>)}</ul>
    </div>
  );
  return (
    <div class="card">
      <div class="card-head"><div><h3>{a.st.name}</h3><div class="small muted">{L(`Same history up to entry ${same}, then two different versions.`, `Même historique jusqu’à l’entrée ${same}, puis deux versions différentes.`)}</div></div></div>
      <div class="grid two">{side(a, c.ours, L('Version on this device', 'Version de cet appareil'))}{side(b, c.theirs, L('Version received', 'Version reçue'))}</div>
      <div class="row wrap" style="margin-top:16px"><button class="btn" onClick={() => setChoice('ours')}>{L('Keep this device’s version', 'Garder la version de cet appareil')}</button><button class="btn" onClick={() => setChoice('theirs')}>{L('Keep the received version', 'Garder la version reçue')}</button></div>
      {choice && (
        <Modal title={L('Record the decision', 'Noter la décision')} onClose={() => setChoice(null)} footer={<><button class="btn" onClick={() => setChoice(null)}>{L('Cancel', 'Annuler')}</button><button class="btn primary" onClick={async () => { await resolveConflict(c.theirs.localId, choice, decision); toast(L('Decision recorded in the history', 'Décision enregistrée dans l’historique')); setChoice(null); }}>{L('Confirm', 'Confirmer')}</button></>}>
          <div class="stack"><p class="small muted">{L('The other version’s fingerprint is kept in the history, so the choice stays visible.', 'L’empreinte de l’autre version est gardée dans l’historique : le choix reste visible.')}</p><label class="field"><span>{L('Why (optional)', 'Pourquoi (facultatif)')}</span><textarea class="input" value={decision} onInput={(e) => setDecision(e.target.value)} /></label></div>
        </Modal>
      )}
    </div>
  );
}

function Agents({ live }) {
  const s = useApp();
  const rows = useMemo(() => {
    const by = new Map();
    for (const v of live) {
      const geoEvent = v.plot.events.filter(e => e.type === 'plot.geometry').pop();
      const who = geoEvent ? geoEvent.by : v.plot.events[0].by;
      const name = E.nameOf(s.people, who) || L('Unknown', 'Inconnu');
      const r = by.get(name) || { name, plots: 0, measured: 0, errors: 0, acc: [], cosigned: 0, disputed: 0, simulated: 0 };
      r.plots++;
      if (v.st.method === 'walk' || v.st.method === 'corners') r.measured++;
      if (v.errors) r.errors++;
      if (v.st.cosigns.length) r.cosigned++;
      if (v.st.neighbours.some(n => n.status === 'disputed')) r.disputed++;
      if (v.st.method === 'simulated') r.simulated++;
      r.acc.push(...v.st.accuracies);
      by.set(name, r);
    }
    return Array.from(by.values()).sort((a, b) => b.plots - a.plots);
  }, [live]);
  const pct = (a, b) => (b ? Math.round(100 * a / b) + '%' : '—');
  const med = (a) => { if (!a.length) return '—'; const x = a.slice().sort((p, q) => p - q); return '±' + Math.round(x[Math.floor(x.length / 2)]) + ' m'; };
  return (
    <div class="stack">
      <p class="small muted">{L('Who located each plot, and how well. Use it to coach, not to blame: a high error rate often means old imported files.', 'Qui a localisé chaque parcelle, et avec quelle qualité. Pour accompagner, pas pour blâmer : un fort taux d’erreurs vient souvent de vieux fichiers importés.')}</p>
      <div class="table-wrap"><table class="t">
        <thead><tr><th>{L('Agent', 'Agent')}</th><th class="num">{L('Plots', 'Parcelles')}</th><th class="num">{L('Measured on the ground', 'Mesurées sur le terrain')}</th><th class="num">{L('Median GPS', 'GPS médian')}</th><th class="num">{L('With errors', 'Avec erreurs')}</th><th class="num">{L('Co-signed', 'Co-signées')}</th><th class="num">{L('Disputed', 'Contestées')}</th><th class="num">{L('Training', 'Formation')}</th></tr></thead>
        <tbody>{rows.map(r => <tr><td><b>{r.name}</b></td><td class="num">{r.plots}</td><td class="num">{pct(r.measured, r.plots)}</td><td class="num">{med(r.acc)}</td><td class="num" style={r.errors ? 'color:var(--danger)' : ''}>{pct(r.errors, r.plots)}</td><td class="num">{pct(r.cosigned, r.plots)}</td><td class="num">{r.disputed}</td><td class="num">{r.simulated}</td></tr>)}</tbody>
      </table></div>
    </div>
  );
}
