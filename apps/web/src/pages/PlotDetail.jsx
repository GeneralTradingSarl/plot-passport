/* One plot: where it is, what is wrong with it, who confirmed it, and its full history. */
import { useMemo, useState } from 'preact/hooks';
import * as E from '@plot-passport/engine';
import { L, useApp, view, findPlot, addEvent, area, countryName, fmtDate, fmtDateTime, describe, batchIssues, deletePlots, download, acceptCosignAnswer, appUrl, state } from '../state.js';
import { go, href } from '../router.js';
import { MapView, IssueList, Modal, QRCode, Scanner, Ring, StatusChip, toast, initials, Copy } from '../ui/kit.jsx';
import { EvidenceItems } from './Verify.jsx';
import { CountrySelect, CommoditySelect, COMMODITY_LABELS } from './NewPlot.jsx';
import * as I from '../ui/icons.jsx';

const SIDES = () => [['', L('Side not given', 'Côté non précisé')], ['north', L('North', 'Nord')], ['north-east', L('North-east', 'Nord-est')], ['east', L('East', 'Est')], ['south-east', L('South-east', 'Sud-est')], ['south', L('South', 'Sud')], ['south-west', L('South-west', 'Sud-ouest')], ['west', L('West', 'Ouest')], ['north-west', L('North-west', 'Nord-ouest')]];
const sideName = (k) => (SIDES().find(s => s[0] === k) || ['', ''])[1];
export const commodityName = (c) => (COMMODITY_LABELS[c] ? L(...COMMODITY_LABELS[c]) : c || '—');
const METHOD = () => ({ walk: L('Walked', 'Marchée'), corners: L('Corners', 'Coins'), point: L('Single point', 'Point unique'), import: L('Imported', 'Importée'), manual: L('Typed or drawn', 'Saisie ou dessinée'), repair: L('Repaired', 'Réparée'), simulated: L('Simulated', 'Simulée') });

export default function PlotDetail({ plotKey }) {
  const s = useApp();
  const plot = findPlot(plotKey);
  const [modal, setModal] = useState(null);
  const batch = useMemo(() => batchIssues(), [s.plots]);
  if (!plot) return <div class="empty"><h3>{L('Plot not found', 'Parcelle introuvable')}</h3><p>{L('It is not on this device.', 'Elle n’est pas sur cet appareil.')}</p><a class="btn" style="margin-top:16px" href={href('app')}>{L('Back to plots', 'Retour aux parcelles')}</a></div>;
  const v = view(plot);
  const st = v.st;
  const mine = batch.filter(b => (b.keys || []).includes(plotKey));
  const others = mine.flatMap(b => b.keys).filter(k => k && k !== plotKey).map(k => findPlot(k)).filter(Boolean);
  const ev = v.evidence;
  const close = () => setModal(null);
  const record = async (type, data, msg) => { try { await addEvent(plotKey, type, data); toast(msg || L('Saved in the history', 'Enregistré dans l’historique')); close(); } catch (e) { toast(e.message); } };
  const fix = async (fixName) => {
    const r = E.repairPlot(E.asGeoPlot(st), [fixName]);
    if (!r.changes.length) return toast(L('Nothing to change.', 'Rien à changer.'));
    await record('plot.geometry', { geometry: r.plot.geometry, method: st.method || 'manual', fixes: st.fixes, changes: r.changes, source: 'repair' }, r.changes.map(c => E.describeChange(c, state.lang)).join(' '));
  };
  const accAll = st.accuracies;
  const disputed = st.neighbours.filter(n => n.status === 'disputed');

  return (
    <div class="fade-in">
      <a class="back no-print" href={href('app')}><I.IconBack />{L('Plots', 'Parcelles')}</a>
      <div class="page-head">
        <div>
          <div class="row" style="gap:10px;margin-bottom:6px"><StatusChip v={v} /><span class="mono tiny muted">{st.id}</span></div>
          <h1>{st.name}</h1>
          <p>{[st.producer.name, countryName(st.producer.country), commodityName(st.commodity), st.place].filter(Boolean).join(' · ')}</p>
        </div>
        <div class="row wrap">
          <button class="btn" onClick={() => setModal('edit')}><I.IconEdit />{L('Edit', 'Modifier')}</button>
          <a class="btn" href={href(`app/plot/${encodeURIComponent(plotKey)}/certificate`)}><I.IconPrint />{L('Certificate', 'Certificat')}</a>
          <button class="btn primary" disabled={v.conflict} onClick={() => setModal('passport')}><I.IconShield />{L('Passport', 'Passeport')}</button>
        </div>
      </div>

      {v.conflict && <div class="note warn" style="margin-bottom:18px"><I.IconAlert /><div>{L('This is a second version of a plot that was changed in two places. Choose which one to keep in Review.', 'C’est une seconde version d’une parcelle modifiée à deux endroits. Choisissez laquelle garder dans À revoir.')} <a href={href('app/review')}>{L('Open Review', 'Ouvrir À revoir')}</a></div></div>}
      {st.method === 'simulated' && <div class="note info" style="margin-bottom:18px"><I.IconInfo />{L('Training plot: its location was simulated. It will never be put in an EU file. Walk it for real to replace it.', 'Parcelle d’entraînement : sa position a été simulée. Elle n’ira jamais dans un fichier de l’UE. Marchez-la pour de vrai pour la remplacer.')}</div>}

      <div class="detail">
        <div class="stack s4">
          {st.geometry ? <MapView features={[{ geometry: st.geometry, main: true }].concat(others.map(o => ({ geometry: view(o).st.geometry, color: '#b8562e' })))} /> : (
            <div class="empty"><I.IconPin style="width:40px;height:40px;margin:0 auto;color:var(--brand)" /><h3>{L('No location yet', 'Pas encore de position')}</h3><p>{L('Walk the boundary or choose another way to locate this plot.', 'Marchez la limite ou choisissez une autre façon de localiser la parcelle.')}</p>
              <div class="row wrap" style="justify-content:center;margin-top:18px"><a class="btn primary lg" href={href(`app/plot/${encodeURIComponent(plotKey)}/capture?m=walk`)}><I.IconWalk />{L('Walk the boundary', 'Marcher la limite')}</a><a class="btn lg" href={href(`app/plot/${encodeURIComponent(plotKey)}/capture?m=corners`)}>{L('Other ways', 'Autres façons')}</a></div></div>
          )}
          {st.geometry && (
            <div class="stat-strip">
              <div><div class="k">{L('Area', 'Surface')}</div><div class="v">{st.geometry.type === 'Point' ? (st.declaredArea != null ? area(st.declaredArea) : '—') : area(st.areaHa)}</div></div>
              <div><div class="k">{L('Declared', 'Déclarée')}</div><div class="v">{st.declaredArea != null ? area(st.declaredArea) : '—'}</div></div>
              <div><div class="k">{L('Method', 'Méthode')}</div><div class="v">{METHOD()[st.method] || st.method}</div></div>
              <div><div class="k">GPS</div><div class="v">{accAll.length ? `±${Math.round(Math.min(...accAll))}–${Math.round(Math.max(...accAll))} m` : '—'}</div></div>
            </div>
          )}
          <div class="card">
            <div class="card-head"><h3>{L('EU checks', 'Contrôles UE')}</h3>{st.geometry && <div class="row" style="gap:6px"><a class="btn sm" href={href(`app/plot/${encodeURIComponent(plotKey)}/capture?m=walk`)}><I.IconWalk />{L('Re-measure', 'Remesurer')}</a></div>}</div>
            <IssueList issues={v.issues.concat(mine.map(b => ({ ...b })))} onFix={fix} />
            {mine.length > 0 && <div class="row wrap" style="margin-top:10px;gap:6px">{others.map(o => <a class="btn sm" href={href('app/plot/' + encodeURIComponent(E.plotKey(o)))}>{view(o).st.name}</a>)}</div>}
          </div>
          <div class="card">
            <div class="card-head"><h3>{L('History', 'Historique')}</h3><span class="mono tiny muted" title={st.head}>{L('code', 'code')} {E.fingerprint(st.head || '')}</span></div>
            <Timeline plot={plot} />
          </div>
        </div>

        <div class="stack s4">
          <div class="card">
            <div class="card-head"><h3>{L('Evidence', 'Preuves')}</h3></div>
            <div class="score" style="margin-bottom:8px"><Ring value={ev.score} of={ev.of} /><p class="small muted">{L('What was recorded for this plot. It describes the evidence; it does not judge who owns the land.', 'Ce qui a été enregistré pour cette parcelle. Cela décrit les preuves, sans juger à qui appartient la terre.')}</p></div>
            <EvidenceItems ev={ev} />
          </div>

          <div class="card">
            <div class="card-head"><h3>{L('Neighbours', 'Voisins')}</h3><div class="row" style="gap:6px"><button class="btn sm" onClick={() => setModal('natural')}>{L('Natural limit', 'Limite naturelle')}</button><button class="btn sm primary" onClick={() => setModal('neighbour')}><I.IconPlus />{L('Neighbour', 'Voisin')}</button></div></div>
            {st.neighbours.length === 0 ? <p class="small muted">{L('Ask each neighbour whether they agree with the boundary on their side. A dispute is worth recording too.', 'Demandez à chaque voisin s’il est d’accord avec la limite de son côté. Une contestation vaut aussi d’être notée.')}</p> :
              st.neighbours.map(n => (
                <div class="person">
                  <div class={'avatar' + (n.natural ? ' nat' : n.status === 'disputed' ? ' warn' : '')}>{n.natural ? '~' : initials(n.name)}</div>
                  <div class="grow">
                    <div style="font-weight:600">{n.natural || n.name || <span class="muted">{L('Erased person', 'Personne effacée')}</span>}</div>
                    <div class="tiny muted">{[sideName(n.side), n.natural ? L('natural boundary', 'limite naturelle') : null, n.note].filter(Boolean).join(' · ')}</div>
                    {n.resolved && <div class="tiny" style="color:var(--ok)">{L('Dispute settled', 'Contestation réglée')}</div>}
                  </div>
                  {!n.natural && (n.cosigned ? <span class="chip ok"><I.IconHand style="width:12px;height:12px" />{L('co-signed', 'co-signé')}</span> : n.status === 'disputed' ? <button class="btn sm" onClick={() => setModal({ resolve: n })}>{L('Settle', 'Régler')}</button> : n.status === 'agreed' ? <button class="btn sm" onClick={() => setModal({ cosign: n })}><I.IconQR />{L('Co-sign', 'Co-signer')}</button> : <span class="chip">{L('not asked', 'pas demandé')}</span>)}
                  {!n.natural && <span class={'chip ' + (n.status === 'agreed' ? 'ok' : n.status === 'disputed' ? 'warn' : '')}>{n.status === 'agreed' ? L('agrees', 'd’accord') : n.status === 'disputed' ? L('disputes', 'conteste') : '—'}</span>}
                </div>
              ))}
            {disputed.length > 0 && <p class="tiny muted" style="margin-top:10px">{L('A dispute stays in the history even after it is settled.', 'Une contestation reste dans l’historique même une fois réglée.')}</p>}
          </div>

          <div class="card">
            <div class="card-head"><h3>{L('Witnesses and consent', 'Témoins et accord')}</h3><div class="row" style="gap:6px"><button class="btn sm" onClick={() => setModal('witness')}><I.IconPlus />{L('Witness', 'Témoin')}</button><button class="btn sm" onClick={() => setModal('consent')}><I.IconPlus />{L('Consent', 'Accord')}</button></div></div>
            {st.witnesses.map(w => <div class="person"><div class="avatar">{initials(w.name)}</div><div class="grow"><b>{w.name || L('Erased person', 'Personne effacée')}</b><div class="tiny muted">{[w.role, w.statement].filter(Boolean).join(' · ')}</div></div></div>)}
            {st.consents.map(c => <div class="person"><div class="avatar" style="background:var(--ok-soft);color:var(--ok)"><I.IconCheck style="width:16px" /></div><div class="grow"><b>{c.grantee}</b><div class="tiny muted">{[c.purpose, c.until ? L('until ', 'jusqu’au ') + c.until : ''].filter(Boolean).join(' · ')}</div></div><span class={'chip ' + (c.granted ? 'ok' : 'danger')}>{c.granted ? L('granted', 'accordé') : L('withdrawn', 'retiré')}</span></div>)}
            {!st.witnesses.length && !st.consents.length && <p class="small muted">{L('A witness (chief, land committee) and the farmer’s consent to share the record both strengthen it.', 'Un témoin (chef, comité foncier) et l’accord du paysan pour partager le dossier le renforcent tous deux.')}</p>}
          </div>

          <div class="card">
            <div class="card-head"><h3>{L('Deforestation check and filing', 'Contrôle déforestation et dépôt')}</h3><div class="row" style="gap:6px"><button class="btn sm" onClick={() => setModal('risk')}>{L('Add a result', 'Ajouter un résultat')}</button><button class="btn sm" onClick={() => setModal('filing')}>{L('Statement no.', 'N° de déclaration')}</button></div></div>
            {st.risks.map(r => <div class="person"><div class="avatar nat"><I.IconLeaf style="width:16px" /></div><div class="grow"><b>{r.service}</b><div class="tiny muted">{fmtDate(r.ts)} · {Object.keys(r.results || {}).length} {L('values', 'valeurs')}{r.responseHash ? ' · ' + r.responseHash.slice(0, 10) : ''}</div></div></div>)}
            {st.filings.map(f => <div class="person"><div class="avatar" style="background:var(--accent-soft);color:var(--accent)"><I.IconFile style="width:16px" /></div><div class="grow"><b class="mono">{f.reference}</b><div class="tiny muted">{[f.kind === 'simplified' ? L('Simplified declaration', 'Déclaration simplifiée') : L('Due diligence statement', 'Déclaration de diligence'), f.operator, f.date].filter(Boolean).join(' · ')}</div></div></div>)}
            {!st.risks.length && !st.filings.length && <p class="small muted">{L('Plot Passport does not judge deforestation. Run the plot through a tool such as Whisp and keep its result here, with a fingerprint of the original answer.', 'Plot Passport ne juge pas la déforestation. Passez la parcelle dans un outil comme Whisp et gardez ici son résultat, avec l’empreinte de la réponse d’origine.')}</p>}
          </div>

          <div class="card">
            <div class="card-head"><h3>{L('Notes', 'Notes')}</h3><button class="btn sm" onClick={() => setModal('note')}><I.IconPlus />{L('Note', 'Note')}</button></div>
            {st.notes.length ? st.notes.map(n => <p class="small" style="padding:8px 0;border-bottom:1px solid var(--line)">{n.text}<span class="tiny muted"> · {fmtDate(n.ts)}{n.byName ? ' · ' + n.byName : ''}</span></p>) : <p class="small muted">{L('Nothing yet.', 'Rien pour l’instant.')}</p>}
          </div>
          <button class="btn danger" onClick={() => setModal('delete')}><I.IconTrash />{L('Remove from this device', 'Retirer de cet appareil')}</button>
        </div>
      </div>

      {modal === 'neighbour' && <NeighbourModal onClose={close} onSave={(d) => record('plot.neighbour', d)} />}
      {modal === 'natural' && <NaturalModal onClose={close} onSave={(d) => record('plot.neighbour', d)} />}
      {modal === 'witness' && <WitnessModal onClose={close} onSave={(d) => record('plot.witness', d)} />}
      {modal === 'consent' && <ConsentModal onClose={close} onSave={(d) => record('plot.consent', d)} />}
      {modal === 'note' && <NoteModal onClose={close} onSave={(d) => record('plot.note', d)} />}
      {modal === 'filing' && <FilingModal onClose={close} onSave={(d) => record('plot.filing', d)} />}
      {modal === 'risk' && <RiskModal st={st} onClose={close} onSave={(d) => record('plot.risk', d)} />}
      {modal === 'edit' && <EditModal st={st} onClose={close} onSave={(d) => record('plot.update', d)} />}
      {modal === 'passport' && <PassportModal plot={plot} st={st} onClose={close} />}
      {modal === 'delete' && <Modal title={L('Remove this plot?', 'Retirer cette parcelle ?')} onClose={close} footer={<><button class="btn" onClick={close}>{L('Keep it', 'La garder')}</button><button class="btn danger solid" onClick={async () => { await deletePlots([plotKey]); toast(L('Removed from this device', 'Retirée de cet appareil')); go('app'); }}>{L('Remove', 'Retirer')}</button></>}><p>{L('The plot and its history are removed from this device only. Copies already shared, synced or exported are not affected. Export a passport first if you may need it.', 'La parcelle et son historique sont retirés de cet appareil seulement. Les copies déjà partagées, synchronisées ou exportées ne sont pas touchées. Exportez d’abord un passeport si vous pourriez en avoir besoin.')}</p></Modal>}
      {modal && modal.resolve && <ResolveModal n={modal.resolve} onClose={close} onSave={(d) => record('plot.dispute-resolve', d)} />}
      {modal && modal.cosign && <CosignModal plot={plot} n={modal.cosign} plotKey={plotKey} onClose={close} />}
    </div>
  );
}

function Timeline({ plot }) {
  const s = useApp();
  const st = view(plot).st;
  const label = (e) => {
    const d = e.data || {};
    switch (e.type) {
      case 'plot.create': return [L('Plot created', 'Parcelle créée'), d.migratedFrom ? L('moved from format v1', 'reprise du format v1') : ''];
      case 'plot.geometry': return [d.changes && d.changes.length ? L('Boundary repaired', 'Limite réparée') : L('Location recorded', 'Position enregistrée'), [(METHOD()[d.method] || d.method), d.geometry && d.geometry.type !== 'Point' ? area(E.areaHa(d.geometry)) : '', (d.changes || []).map(c => E.describeChange(c, s.lang)).join(' ')].filter(Boolean).join(' · ')];
      case 'plot.update': return [L('Details changed', 'Informations modifiées'), Object.keys(d).join(', ')];
      case 'plot.neighbour': return [d.natural ? L('Natural boundary', 'Limite naturelle') : d.status === 'disputed' ? L('Neighbour disputes', 'Un voisin conteste') : L('Neighbour agrees', 'Un voisin est d’accord'), [d.natural || E.nameOf(s.people, d.person), sideName(d.side)].filter(Boolean).join(' · ')];
      case 'plot.witness': return [L('Witness', 'Témoin'), E.nameOf(s.people, d.person)];
      case 'plot.consent': return [d.granted ? L('Consent to share', 'Accord de partage') : L('Consent withdrawn', 'Accord retiré'), d.grantee];
      case 'plot.note': return [L('Note', 'Note'), d.text];
      case 'plot.cosign': return [L('Co-signed by a neighbour', 'Co-signé par un voisin'), (E.nameOf(s.people, d.signer) || '') + ' · ' + L('key', 'clé') + ' ' + d.keyId];
      case 'plot.risk': return [L('Deforestation check', 'Contrôle déforestation'), d.service];
      case 'plot.filing': return [L('Statement filed', 'Déclaration déposée'), d.reference];
      case 'plot.dispute-resolve': return [L('Dispute settled', 'Contestation réglée'), d.decision];
      case 'plot.merge': return [L('Version chosen after a conflict', 'Version choisie après un conflit'), d.decision];
      default: return [e.type, ''];
    }
  };
  return (
    <ol class="timeline">
      {plot.events.slice().reverse().map(e => {
        const [t, sub] = label(e);
        const cls = e.type === 'plot.cosign' ? 'accent' : (e.type === 'plot.neighbour' && e.data.status === 'disputed') ? 'warn' : '';
        return <li class={cls}><div class="when">#{e.seq} · {fmtDateTime(e.ts)}{E.nameOf(s.people, e.by) ? ' · ' + E.nameOf(s.people, e.by) : ''}</div><div style="font-weight:600">{t}</div>{sub && <div class="small muted">{sub}</div>}<div class="hash">{e.hash.slice(0, 20)}…</div></li>;
      })}
    </ol>
  );
}

/* ---------------- Modals ---------------- */
function Form({ title, onClose, onSubmit, children, ok, disabled }) {
  return <Modal title={title} onClose={onClose} footer={<><button class="btn" onClick={onClose}>{L('Cancel', 'Annuler')}</button><button class="btn primary" disabled={disabled} onClick={onSubmit}>{ok || L('Save', 'Enregistrer')}</button></>}><div class="stack">{children}</div></Modal>;
}

function NeighbourModal({ onClose, onSave }) {
  const [d, setD] = useState({ name: '', side: '', status: 'agreed', note: '' });
  return (
    <Form title={L('Neighbour', 'Voisin')} onClose={onClose} disabled={!d.name.trim()} onSubmit={() => onSave(d)}>
      <label class="field"><span>{L('Name', 'Nom')}</span><input class="input" value={d.name} onInput={(e) => setD({ ...d, name: e.target.value })} /></label>
      <label class="field"><span>{L('Side of the plot', 'Côté de la parcelle')}</span><select class="input" value={d.side} onChange={(e) => setD({ ...d, side: e.target.value })}>{SIDES().map(([k, t]) => <option value={k}>{t}</option>)}</select></label>
      <div class="seg">{[['agreed', L('Agrees', 'D’accord')], ['disputed', L('Disputes', 'Conteste')], ['not-asked', L('Not asked yet', 'Pas encore demandé')]].map(([k, t]) => <button aria-pressed={d.status === k} onClick={() => setD({ ...d, status: k })}>{t}</button>)}</div>
      <label class="field"><span>{L('What they said (optional)', 'Ce qu’il a dit (facultatif)')}</span><textarea class="input" value={d.note} onInput={(e) => setD({ ...d, note: e.target.value })} /></label>
    </Form>
  );
}
function NaturalModal({ onClose, onSave }) {
  const [d, setD] = useState({ natural: '', side: '' });
  return (
    <Form title={L('Natural boundary', 'Limite naturelle')} onClose={onClose} disabled={!d.natural.trim()} onSubmit={() => onSave(d)}>
      <label class="field"><span>{L('What marks it', 'Ce qui la marque')}</span><input class="input" value={d.natural} onInput={(e) => setD({ ...d, natural: e.target.value })} placeholder={L('River, road, forest edge…', 'Rivière, route, lisière…')} /></label>
      <label class="field"><span>{L('Side', 'Côté')}</span><select class="input" value={d.side} onChange={(e) => setD({ ...d, side: e.target.value })}>{SIDES().map(([k, t]) => <option value={k}>{t}</option>)}</select></label>
    </Form>
  );
}
function WitnessModal({ onClose, onSave }) {
  const [d, setD] = useState({ name: '', role: '', statement: '' });
  return (
    <Form title={L('Witness', 'Témoin')} onClose={onClose} disabled={!d.name.trim()} onSubmit={() => onSave(d)}>
      <label class="field"><span>{L('Name or body', 'Nom ou instance')}</span><input class="input" value={d.name} onInput={(e) => setD({ ...d, name: e.target.value })} placeholder={L('Village chief, land committee…', 'Chef du village, comité foncier…')} /></label>
      <label class="field"><span>{L('Role', 'Rôle')}</span><input class="input" value={d.role} onInput={(e) => setD({ ...d, role: e.target.value })} /></label>
      <label class="field"><span>{L('What they confirm', 'Ce qu’il confirme')}</span><textarea class="input" value={d.statement} onInput={(e) => setD({ ...d, statement: e.target.value })} /></label>
    </Form>
  );
}
function ConsentModal({ onClose, onSave }) {
  const [d, setD] = useState({ grantee: state.identity && state.identity.organisation || '', purpose: L('EU due diligence', 'Diligence raisonnée UE'), until: '' });
  return (
    <Form title={L('Consent to share', 'Accord de partage')} onClose={onClose} disabled={!d.grantee.trim()} onSubmit={() => onSave({ ...d, granted: true })}>
      <p class="small muted">{L('Record that the farmer agrees to share this plot record, with whom, why and until when. Read it to them in their language.', 'Notez que le paysan accepte de partager ce dossier, avec qui, pourquoi et jusqu’à quand. Lisez-le-lui dans sa langue.')}</p>
      <label class="field"><span>{L('Shared with', 'Partagé avec')}</span><input class="input" value={d.grantee} onInput={(e) => setD({ ...d, grantee: e.target.value })} /></label>
      <label class="field"><span>{L('Purpose', 'But')}</span><input class="input" value={d.purpose} onInput={(e) => setD({ ...d, purpose: e.target.value })} /></label>
      <label class="field"><span>{L('Until (optional)', 'Jusqu’au (facultatif)')}</span><input class="input" type="date" value={d.until} onInput={(e) => setD({ ...d, until: e.target.value })} /></label>
    </Form>
  );
}
function NoteModal({ onClose, onSave }) {
  const [text, setText] = useState('');
  return <Form title={L('Note', 'Note')} onClose={onClose} disabled={!text.trim()} onSubmit={() => onSave({ text })}><textarea class="input" rows="5" value={text} onInput={(e) => setText(e.target.value)} /></Form>;
}
function FilingModal({ onClose, onSave }) {
  const [d, setD] = useState({ reference: '', verification: '', operator: state.identity && state.identity.organisation || '', date: new Date().toISOString().slice(0, 10), kind: 'dds' });
  return (
    <Form title={L('Statement reference', 'Référence de déclaration')} onClose={onClose} disabled={!d.reference.trim()} onSubmit={() => onSave(d)}>
      <p class="small muted">{L('After filing in the EU Information System, keep its reference here so the plot’s history shows where it was declared.', 'Après le dépôt dans le système d’information de l’UE, gardez ici sa référence : l’historique montrera où la parcelle a été déclarée.')}</p>
      <div class="seg"><button aria-pressed={d.kind === 'dds'} onClick={() => setD({ ...d, kind: 'dds' })}>{L('Due diligence statement', 'Déclaration de diligence')}</button><button aria-pressed={d.kind === 'simplified'} onClick={() => setD({ ...d, kind: 'simplified' })}>{L('Simplified declaration', 'Déclaration simplifiée')}</button></div>
      <label class="field"><span>{L('Reference number', 'Numéro de référence')}</span><input class="input mono" value={d.reference} onInput={(e) => setD({ ...d, reference: e.target.value })} /></label>
      <label class="field"><span>{L('Verification number (optional)', 'Numéro de vérification (facultatif)')}</span><input class="input mono" value={d.verification} onInput={(e) => setD({ ...d, verification: e.target.value })} /></label>
      <label class="field"><span>{L('Operator', 'Opérateur')}</span><input class="input" value={d.operator} onInput={(e) => setD({ ...d, operator: e.target.value })} /></label>
      <label class="field"><span>{L('Date', 'Date')}</span><input class="input" type="date" value={d.date} onInput={(e) => setD({ ...d, date: e.target.value })} /></label>
    </Form>
  );
}
function RiskModal({ st, onClose, onSave }) {
  const [service, setService] = useState('Whisp');
  const [res, setRes] = useState(null);
  const read = async (file) => {
    const text = await file.text();
    let results = {};
    try {
      const obj = JSON.parse(text);
      const f = obj.features ? obj.features[0] && obj.features[0].properties : obj.data ? obj.data[0] || obj.data : obj;
      results = f || {};
    } catch {
      const rows = E.parseCSVRows(text);
      if (rows.length >= 2) rows[0].forEach((h, i) => { if (h) results[h] = rows[1][i]; });
    }
    const keep = {};
    for (const [k, v] of Object.entries(results)) {
      if (v === null || typeof v === 'object') continue;
      keep[k] = v;
      if (E.canonical(keep).length > 7000) { delete keep[k]; break; }
    }
    setRes({ results: keep, responseHash: E.sha256(text), name: file.name });
  };
  const geo = () => download(st.id + '.geojson', JSON.stringify(E.toEudrGeoJSON([E.asGeoPlot(st)])), 'application/geo+json');
  return (
    <Form title={L('Deforestation check result', 'Résultat de contrôle déforestation')} onClose={onClose} disabled={!res} onSubmit={() => onSave({ service, version: '', date: new Date().toISOString().slice(0, 10), results: res.results, responseHash: res.responseHash })}>
      <ol class="small" style="padding-left:18px;display:flex;flex-direction:column;gap:6px;margin:0">
        <li><button class="btn sm" onClick={geo}><I.IconDownload />{L('Download this plot as GeoJSON', 'Télécharger cette parcelle en GeoJSON')}</button></li>
        <li>{L('Upload it to the service, for example', 'Envoyez-la au service, par exemple')} <a href="https://whisp.openforis.org/" target="_blank" rel="noopener">Whisp (FAO, Open Foris)</a>.</li>
        <li>{L('Download its result (CSV or JSON) and add it here.', 'Téléchargez son résultat (CSV ou JSON) et ajoutez-le ici.')}</li>
      </ol>
      <label class="field"><span>{L('Service', 'Service')}</span><input class="input" value={service} onInput={(e) => setService(e.target.value)} /></label>
      <input type="file" accept=".csv,.json,.geojson,text/csv,application/json" onChange={(e) => e.target.files[0] && read(e.target.files[0])} />
      {res && <div class="note ok"><I.IconCheck />{L(`${Object.keys(res.results).length} values read from ${res.name}. Fingerprint of the file: `, `${Object.keys(res.results).length} valeurs lues dans ${res.name}. Empreinte du fichier : `)}<span class="mono tiny">{res.responseHash.slice(0, 16)}…</span></div>}
    </Form>
  );
}
function EditModal({ st, onClose, onSave }) {
  const [d, setD] = useState({ name: st.name, producer: st.producer.name, country: st.producer.country, commodity: st.commodity, place: st.place, declaredArea: st.declaredArea != null ? String(st.declaredArea) : '' });
  const submit = () => {
    const out = {};
    if (d.name !== st.name) out.name = d.name;
    if (d.producer !== st.producer.name || d.country !== st.producer.country) out.producer = { name: d.producer, country: d.country, role: st.producer.role };
    if (d.commodity !== st.commodity) out.commodity = d.commodity;
    if (d.place !== st.place) out.place = d.place;
    if (d.declaredArea !== (st.declaredArea != null ? String(st.declaredArea) : '')) out.declaredArea = d.declaredArea === '' ? null : d.declaredArea;
    if (!Object.keys(out).length) return onClose();
    onSave(out);
  };
  return (
    <Form title={L('Edit details', 'Modifier les informations')} onClose={onClose} onSubmit={submit}>
      <p class="small muted">{L('Changes are added to the history. The earlier values stay visible in it.', 'Les changements s’ajoutent à l’historique. Les anciennes valeurs y restent visibles.')}</p>
      <label class="field"><span>{L('Plot name', 'Nom de la parcelle')}</span><input class="input" value={d.name} onInput={(e) => setD({ ...d, name: e.target.value })} /></label>
      <label class="field"><span>{L('Producer', 'Producteur')}</span><input class="input" value={d.producer} onInput={(e) => setD({ ...d, producer: e.target.value })} /></label>
      <label class="field"><span>{L('Country', 'Pays')}</span><CountrySelect value={d.country} onChange={(c) => setD({ ...d, country: c })} /></label>
      <label class="field"><span>{L('Commodity', 'Produit')}</span><CommoditySelect value={d.commodity} onChange={(c) => setD({ ...d, commodity: c })} /></label>
      <label class="field"><span>{L('Village or place', 'Village ou lieu')}</span><input class="input" value={d.place} onInput={(e) => setD({ ...d, place: e.target.value })} /></label>
      <label class="field"><span>{L('Declared area (ha)', 'Surface déclarée (ha)')}</span><input class="input" inputMode="decimal" value={d.declaredArea} onInput={(e) => setD({ ...d, declaredArea: e.target.value })} /></label>
    </Form>
  );
}
function ResolveModal({ n, onClose, onSave }) {
  const [d, setD] = useState({ outcome: 'agreed', decision: '', reference: '' });
  return (
    <Form title={L('Settle the dispute', 'Régler la contestation')} onClose={onClose} disabled={!d.decision.trim()} onSubmit={() => onSave({ persons: [n.ref], ...d })}>
      <p class="small muted">{L(`With ${n.name}. The dispute stays in the history; this adds how it ended.`, `Avec ${n.name}. La contestation reste dans l’historique ; ceci ajoute comment elle s’est terminée.`)}</p>
      <div class="seg">{[['agreed', L('Now agrees', 'Désormais d’accord')], ['boundary-changed', L('Boundary moved', 'Limite déplacée')], ['unresolved', L('Unresolved', 'Non réglée')]].map(([k, t]) => <button aria-pressed={d.outcome === k} onClick={() => setD({ ...d, outcome: k })}>{t}</button>)}</div>
      <label class="field"><span>{L('What was decided, and by whom', 'Ce qui a été décidé, et par qui')}</span><textarea class="input" value={d.decision} onInput={(e) => setD({ ...d, decision: e.target.value })} /></label>
      <label class="field"><span>{L('Reference (minutes, decision no.)', 'Référence (procès-verbal, n° de décision)')}</span><input class="input" value={d.reference} onInput={(e) => setD({ ...d, reference: e.target.value })} /></label>
      {d.outcome === 'boundary-changed' && <p class="small muted">{L('Then re-measure the plot so the history holds the new boundary.', 'Remesurez ensuite la parcelle pour que l’historique porte la nouvelle limite.')}</p>}
    </Form>
  );
}

function CosignModal({ plot, plotKey, n, onClose }) {
  const [step, setStep] = useState('show');
  const req = useMemo(() => E.cosignRequest(plot, { person: n.ref, people: state.people }), [plot]);
  const link = appUrl() + '#/cosign?q=' + req;
  const accept = async (text) => {
    try { await acceptCosignAnswer(plotKey, text); toast(L('Co-signature added to the history', 'Co-signature ajoutée à l’historique')); onClose(); }
    catch (e) { toast(e.message, 5000); setStep('show'); }
  };
  return (
    <Modal title={L(`Co-signature by ${n.name}`, `Co-signature de ${n.name}`)} onClose={onClose}>
      {step === 'show' ? (
        <div class="stack center" style="align-items:center">
          <p class="muted">{L('1. The neighbour scans this code with their phone camera. Their phone opens the plot, they check it and sign.', '1. Le voisin scanne ce code avec l’appareil photo de son téléphone. Son téléphone ouvre la parcelle, il vérifie et signe.')}</p>
          <QRCode text={link} size={320} />
          <p class="muted">{L('2. Then scan the code their phone shows.', '2. Puis scannez le code que son téléphone affiche.')}</p>
          <div class="row wrap" style="justify-content:center"><button class="btn primary lg" onClick={() => setStep('scan')}><I.IconScan />{L('Scan their answer', 'Scanner sa réponse')}</button><Copy text={link} label={L('Copy the link', 'Copier le lien')} /></div>
        </div>
      ) : <Scanner hint={L('Point the camera at the code on the neighbour’s phone.', 'Visez le code sur le téléphone du voisin.')} onResult={accept} />}
    </Modal>
  );
}

function PassportModal({ plot, st, onClose }) {
  const s = useApp();
  const [names, setNames] = useState(true);
  const [out, setOut] = useState(null);
  const [busy, setBusy] = useState(false);
  const make = async () => {
    setBusy(true);
    try {
      const doc = await E.issuePassport(plot, { identity: s.identity, people: s.people, disclose: names });
      const q = await E.compactPassport(doc, s.identity);
      setOut({ doc, link: appUrl() + '#/verify?q=' + q });
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  const file = () => new File([JSON.stringify(out.doc, null, 1)], `plot-passport-${st.id}.json`, { type: 'application/json' });
  const share = async () => {
    try { await navigator.share({ files: [file()], title: 'Plot Passport ' + st.id }); } catch (e) { if (e.name !== 'AbortError') download(file().name, file()); }
  };
  return (
    <Modal title={L('Passport', 'Passeport')} onClose={onClose}>
      {!out ? (
        <div class="stack">
          <p class="muted">{L(`A passport is the full history of this plot (${plot.events.length} entries), signed with your key ${s.identity.keyId}. Anyone can check it offline.`, `Un passeport est l’historique complet de cette parcelle (${plot.events.length} entrées), signé avec votre clé ${s.identity.keyId}. Chacun peut le vérifier hors ligne.`)}</p>
          <label class="check"><input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} /><span>{L('Include the names of the producer, neighbours and witnesses', 'Inclure les noms du producteur, des voisins et des témoins')}<div class="small muted">{L('Without names, the file still proves everything else. Names can be given later.', 'Sans les noms, le fichier prouve tout le reste. Les noms peuvent être donnés plus tard.')}</div></span></label>
          <div class="row"><button class="btn primary lg" disabled={busy} onClick={make}><I.IconShield />{L('Sign and create', 'Signer et créer')}</button></div>
        </div>
      ) : (
        <div class="stack s4">
          <div class="note ok"><I.IconCheck />{L('Signed. History code', 'Signé. Code d’historique')} <b class="mono">{E.fingerprint(out.doc.head)}</b></div>
          <div class="row wrap">
            <button class="btn primary" onClick={() => download(file().name, file())}><I.IconDownload />{L('Download the file', 'Télécharger le fichier')}</button>
            {navigator.share && <button class="btn" onClick={share}><I.IconShare />{L('Share', 'Partager')}</button>}
            <a class="btn" href={href(`app/plot/${encodeURIComponent(E.plotKey(plot))}/certificate`)}><I.IconPrint />{L('Certificate', 'Certificat')}</a>
          </div>
          <div class="stack center" style="align-items:center">
            <QRCode text={out.link} size={260} />
            <p class="small muted">{L('Scanning this code opens the verification page with a signed summary.', 'Scanner ce code ouvre la page de vérification avec un résumé signé.')}</p>
            <Copy text={out.link} label={L('Copy the verification link', 'Copier le lien de vérification')} />
          </div>
        </div>
      )}
    </Modal>
  );
}
