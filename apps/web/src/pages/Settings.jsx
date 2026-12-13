/* Settings: language, identity, storage, people and erasure, sync with your own server. */
import { useEffect, useState } from 'preact/hooks';
import * as E from '@plot-passport/engine';
import { L, useApp, setLang, setTheme, updateIdentityMeta, askPersistence, erase, saveSync, mergeFile, replacePeople, wipeEverything, download, fmtDateTime, state } from '../state.js';
import { Modal, FileDrop, toast } from '../ui/kit.jsx';
import { href } from '../router.js';
import { importFiles } from './Plots.jsx';
import * as I from '../ui/icons.jsx';

export default function Settings() {
  const s = useApp();
  const [est, setEst] = useState(null);
  const [modal, setModal] = useState(null);
  const [q, setQ] = useState('');
  useEffect(() => { if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(setEst).catch(() => {}); }, [s.plots.length]);
  const people = Object.entries(s.people || {}).filter(([, d]) => !q || d.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a[1].name.localeCompare(b[1].name));
  const uses = (ref) => s.plots.filter(p => p.events.some(e => e.by === ref || JSON.stringify(e.data).includes(ref))).length;
  return (
    <>
      <div class="page-head"><div><h1>{L('Settings', 'Réglages')}</h1></div></div>
      <div class="grid two">
        <div class="card stack">
          <h3>{L('Display', 'Affichage')}</h3>
          <div class="row wrap between"><span>{L('Language', 'Langue')}</span><div class="seg"><button aria-pressed={s.lang === 'fr'} onClick={() => setLang('fr')}>Français</button><button aria-pressed={s.lang === 'en'} onClick={() => setLang('en')}>English</button></div></div>
          <div class="row wrap between"><span>{L('Theme', 'Thème')}</span><div class="seg">{[['system', L('Auto', 'Auto')], ['light', L('Light', 'Clair')], ['dark', L('Dark', 'Sombre')]].map(([k, t]) => <button aria-pressed={s.theme === k} onClick={() => setTheme(k)}>{t}</button>)}</div></div>
        </div>
        <div class="card stack">
          <h3>{L('You', 'Vous')}</h3>
          <label class="field"><span>{L('Your name, as it appears in histories', 'Votre nom, tel qu’il apparaît dans les historiques')}</span><input class="input" value={s.identity.name} onChange={(e) => updateIdentityMeta({ name: e.target.value })} /></label>
          <label class="field"><span>{L('Organisation', 'Organisation')}</span><input class="input" value={s.identity.organisation} onChange={(e) => updateIdentityMeta({ organisation: e.target.value })} /></label>
          <p class="tiny muted">{L('Changing your name affects new entries only. Your key stays the same:', 'Changer votre nom ne touche que les nouvelles entrées. Votre clé reste la même :')} <span class="mono">{s.identity.keyId}</span></p>
        </div>
      </div>

      <div class="card stack" style="margin-top:18px">
        <div class="card-head"><h3>{L('Storage on this device', 'Stockage sur cet appareil')}</h3>{s.persisted ? <span class="chip ok">{L('protected', 'protégé')}</span> : <span class="chip warn">{L('may be cleared', 'peut être effacé')}</span>}</div>
        <div class="kv">
          <span>{L('Plots', 'Parcelles')}</span><b>{s.plots.length}</b>
          <span>{L('History entries', 'Entrées d’historique')}</span><b>{s.plots.reduce((n, p) => n + p.events.length, 0)}</b>
          <span>{L('People', 'Personnes')}</span><b>{Object.keys(s.people).length}</b>
          {est && <><span>{L('Space used', 'Espace utilisé')}</span><b>{E.fmtBytes(est.usage || 0)}{est.quota ? ' / ' + E.fmtBytes(est.quota) : ''}</b></>}
        </div>
        {!s.persisted && <div class="note warn"><I.IconAlert /><div>{L('The browser may clear this data if the phone runs short of space. Ask it to keep the data, install the app on the home screen, and make regular backups.', 'Le navigateur peut effacer ces données si le téléphone manque de place. Demandez-lui de les garder, installez l’appli sur l’écran d’accueil, et faites des sauvegardes régulières.')}<div style="margin-top:8px"><button class="btn sm" onClick={async () => { const ok = await askPersistence(); toast(ok ? L('Data protected', 'Données protégées') : L('The browser refused. Install the app first.', 'Le navigateur a refusé. Installez d’abord l’appli.')); }}>{L('Keep my data', 'Garder mes données')}</button></div></div></div>}
        <div class="row wrap">
          <button class="btn" onClick={() => download(`plot-passport-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(E.exportRegister({ ...E.emptyRegister(), plots: s.plots, people: s.people })))}><I.IconDownload />{L('Back up everything', 'Tout sauvegarder')}</button>
          <button class="btn" onClick={() => setModal('restore')}><I.IconUpload />{L('Restore or merge a backup', 'Restaurer ou fusionner une sauvegarde')}</button>
        </div>
      </div>

      <Sync />

      <div class="card stack" style="margin-top:18px">
        <div class="card-head"><h3>{L('People and erasure', 'Personnes et effacement')}</h3><span class="chip">{Object.keys(s.people).length}</span></div>
        <p class="small muted">{L('Histories never contain names, only a code per person. Names live in this list. Erasing a person removes their name here for good: the histories stay valid and show “erased person”.', 'Les historiques ne contiennent jamais de noms, seulement un code par personne. Les noms vivent dans cette liste. Effacer une personne retire son nom ici pour de bon : les historiques restent valables et affichent « personne effacée ».')}</p>
        {Object.keys(s.people).length > 6 && <input class="input" type="search" value={q} onInput={(e) => setQ(e.target.value)} placeholder={L('Find a person', 'Trouver une personne')} />}
        <div class="stack s2" style="max-height:360px;overflow:auto">
          {people.slice(0, 200).map(([ref, d]) => <div class="person"><div class="avatar">{d.name.slice(0, 1).toUpperCase()}</div><div class="grow"><b>{d.name}</b><div class="tiny muted mono">{ref.slice(0, 14)}… · {uses(ref)} {L('plots', 'parcelles')}</div></div><button class="btn sm" onClick={() => setModal({ erase: [ref, d] })}>{L('Erase', 'Effacer')}</button></div>)}
        </div>
        {s.erased.length > 0 && <p class="tiny muted">{s.erased.length} {L('people erased on this device.', 'personnes effacées sur cet appareil.')}</p>}
      </div>

      <div class="card stack" style="margin-top:18px;border-color:color-mix(in srgb, var(--danger) 40%, var(--line))">
        <h3>{L('Start over', 'Tout recommencer')}</h3>
        <p class="small muted">{L('Deletes every plot, name and the key of this device. Back up first.', 'Supprime chaque parcelle, chaque nom et la clé de cet appareil. Sauvegardez d’abord.')}</p>
        <div><button class="btn danger" onClick={() => setModal('wipe')}><I.IconTrash />{L('Delete everything on this device', 'Tout supprimer sur cet appareil')}</button></div>
      </div>
      <p class="tiny muted" style="margin-top:18px">Plot Passport {__APP_VERSION__} · {L('engine', 'moteur')} {E.ENGINE_VERSION} · {L('rules', 'règles')} {E.RULES_VERSION}</p>

      {modal === 'restore' && <Modal title={L('Restore or merge', 'Restaurer ou fusionner')} onClose={() => setModal(null)}><FileDrop accept=".json,application/json" onFiles={async (f) => { try { await importFiles(f); setModal(null); } catch (e) { toast(e.message, 6000); } }} title={L('Drop a backup or passport', 'Déposez une sauvegarde ou un passeport')} sub={L('Nothing is overwritten. Diverging versions go to Review.', 'Rien n’est écrasé. Les versions divergentes vont dans À revoir.')} /></Modal>}
      {modal && modal.erase && <Modal title={L('Erase this person?', 'Effacer cette personne ?')} onClose={() => setModal(null)} footer={<><button class="btn" onClick={() => setModal(null)}>{L('Cancel', 'Annuler')}</button><button class="btn danger solid" onClick={async () => { await erase(modal.erase[0]); toast(L('Erased', 'Effacée')); setModal(null); }}>{L('Erase for good', 'Effacer pour de bon')}</button></>}><p>{L(`${modal.erase[1].name} will be removed from this device and, at the next sync, from your server. Passports already given out keep the name they were issued with.`, `${modal.erase[1].name} sera retiré de cet appareil et, à la prochaine synchronisation, de votre serveur. Les passeports déjà remis gardent le nom avec lequel ils ont été émis.`)}</p></Modal>}
      {modal === 'wipe' && <WipeModal onClose={() => setModal(null)} />}
    </>
  );
}

function WipeModal({ onClose }) {
  const [t, setT] = useState('');
  const word = L('DELETE', 'SUPPRIMER');
  return (
    <Modal title={L('Delete everything?', 'Tout supprimer ?')} onClose={onClose} footer={<><button class="btn" onClick={onClose}>{L('Cancel', 'Annuler')}</button><button class="btn danger solid" disabled={t !== word} onClick={async () => { await wipeEverything(); location.href = href(''); }}>{L('Delete', 'Supprimer')}</button></>}>
      <div class="stack"><p>{L('This cannot be undone. Type', 'C’est irréversible. Tapez')} <b>{word}</b> {L('to confirm.', 'pour confirmer.')}</p><input class="input" value={t} onInput={(e) => setT(e.target.value)} /></div>
    </Modal>
  );
}

/* ---------------- Sync with a self-hosted server ---------------- */
async function api(sync, path, opts = {}) {
  const r = await fetch(sync.url.replace(/\/+$/, '') + path, { ...opts, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + sync.token, ...(opts.headers || {}) } });
  let body = null;
  try { body = await r.json(); } catch {}
  if (!r.ok) { const e = new Error((body && body.message) || `HTTP ${r.status}`); e.status = r.status; throw e; }
  return body;
}

export async function runSync(sync, onStep = () => {}) {
  const st = await api(sync, '/api/sync/state');
  // 1. Push every local history (the server keeps diverging versions apart).
  onStep(L('Sending', 'Envoi'));
  const mine = state.plots.filter(p => !p.conflictOf).map(p => ({ id: p.id, events: p.events }));
  const pushed = { added: 0, updated: 0, conflicts: 0 };
  for (let i = 0; i < mine.length; i += 400) {
    const r = await api(sync, '/api/sync/push', { method: 'POST', body: JSON.stringify({ plots: mine.slice(i, i + 400) }) });
    pushed.added += r.added.length; pushed.updated += r.updated.length; pushed.conflicts += r.conflicts.length;
  }
  // 2. Pull what changed since the last time.
  onStep(L('Receiving', 'Réception'));
  let cursor = sync.cursor || 0, more = true;
  const pulled = [];
  while (more) {
    const r = await api(sync, `/api/sync/pull?since=${cursor}&limit=1000`);
    pulled.push(...r.plots.filter(p => !p.conflictOf).map(p => ({ id: p.id, events: p.events })));
    cursor = r.cursor; more = r.more;
  }
  const merged = pulled.length ? await mergeFile({ format: E.REGISTER_FORMAT, version: 2, plots: pulled, people: {} }) : { added: [], updated: [], conflicts: [] };
  // 3. People book, end-to-end encrypted with the team passphrase.
  onStep(L('Names', 'Noms'));
  const remote = await api(sync, '/api/sync/people');
  let key = sync.key, salt = sync.salt;
  if (remote.box && remote.box.salt !== salt) throw Object.assign(new Error(L('The team passphrase changed on the server. Enter it again.', 'La phrase secrète de l’équipe a changé sur le serveur. Saisissez-la à nouveau.')), { needsPassphrase: true });
  let theirs = { people: {}, erased: [] };
  if (remote.box) {
    try { theirs = await E.decryptJSON(key, remote.box); } catch { throw Object.assign(new Error(L('Wrong team passphrase.', 'Mauvaise phrase secrète d’équipe.')), { needsPassphrase: true }); }
  }
  const erased = Array.from(new Set([...(state.erased || []), ...(theirs.erased || [])]));
  const people = { ...theirs.people, ...state.people };
  for (const r of erased) delete people[r];
  await replacePeople({ ...people }, erased);
  const same = remote.box && E.canonical(theirs.people) === E.canonical(people) && (theirs.erased || []).length === erased.length;
  if (!same) {
    const box = { ...(await E.encryptJSON(key, { people, erased })), salt };
    await api(sync, '/api/sync/people', { method: 'PUT', body: JSON.stringify({ box, version: remote.version || 0 }) });
  }
  const next = { ...sync, cursor, last: Date.now(), org: st.name, role: st.role };
  await saveSync(next);
  return { pushed, received: merged, people: Object.keys(people).length };
}

function Sync() {
  const s = useApp();
  const [form, setForm] = useState({ url: (s.sync && s.sync.url) || '', token: '', pass: '' });
  const [busy, setBusy] = useState('');
  const [log, setLog] = useState(null);
  const [askPass, setAskPass] = useState(false);
  const connect = async () => {
    setBusy(L('Connecting', 'Connexion'));
    try {
      const base = { url: form.url.trim(), token: form.token.trim() };
      const st = await api(base, '/api/sync/state');
      const remote = await api(base, '/api/sync/people');
      const salt = remote.box ? remote.box.salt : E.b64urlFromBytes(E.randomBytes(16));
      const key = await E.deriveDataKey(form.pass, salt);
      if (remote.box) { try { await E.decryptJSON(key, remote.box); } catch { throw new Error(L('Wrong team passphrase.', 'Mauvaise phrase secrète d’équipe.')); } }
      await saveSync({ ...base, salt, key, cursor: 0, org: st.name, role: st.role });
      setForm({ ...form, token: '', pass: '' });
      toast(L(`Connected to ${st.name}`, `Connecté à ${st.name}`));
    } catch (e) { toast(e.message, 6000); } finally { setBusy(''); }
  };
  const now = async () => {
    setBusy(L('Syncing', 'Synchronisation'));
    try {
      const r = await runSync(s.sync, setBusy);
      setLog(r);
      toast(L('Synced', 'Synchronisé'));
    } catch (e) {
      if (e.needsPassphrase) setAskPass(true);
      toast(e.message, 6000);
    } finally { setBusy(''); }
  };
  const repass = async (pass) => {
    try {
      const remote = await api(s.sync, '/api/sync/people');
      const salt = remote.box ? remote.box.salt : s.sync.salt;
      const key = await E.deriveDataKey(pass, salt);
      if (remote.box) await E.decryptJSON(key, remote.box);
      await saveSync({ ...s.sync, salt, key });
      setAskPass(false);
      toast(L('Passphrase accepted', 'Phrase secrète acceptée'));
    } catch { toast(L('Wrong team passphrase.', 'Mauvaise phrase secrète d’équipe.')); }
  };
  return (
    <div class="card stack" style="margin-top:18px">
      <div class="card-head"><h3>{L('Team sync', 'Synchronisation d’équipe')}</h3>{s.sync && <span class="chip ok"><I.IconSync style="width:12px;height:12px" />{s.sync.org}</span>}</div>
      {!s.sync ? (
        <>
          <p class="small muted">{L('Optional. Run the open-source Plot Passport server on your own machine or a small VPS, then connect every phone to it. Histories travel as they are (they hold no names); names travel encrypted with a passphrase the server never sees.', 'Facultatif. Faites tourner le serveur open source de Plot Passport sur votre machine ou un petit VPS, puis connectez-y chaque téléphone. Les historiques voyagent tels quels (ils ne contiennent pas de noms) ; les noms voyagent chiffrés avec une phrase secrète que le serveur ne voit jamais.')}</p>
          <div class="grid two">
            <label class="field"><span>{L('Server address', 'Adresse du serveur')}</span><input class="input" type="url" value={form.url} onInput={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://sync.example.org" /></label>
            <label class="field"><span>{L('Device token', 'Jeton de l’appareil')}</span><input class="input mono" value={form.token} onInput={(e) => setForm({ ...form, token: e.target.value })} autocomplete="off" /></label>
            <label class="field"><span>{L('Team passphrase', 'Phrase secrète de l’équipe')}</span><input class="input" type="password" value={form.pass} onInput={(e) => setForm({ ...form, pass: e.target.value })} autocomplete="new-password" /><small>{L('The same on every phone. If it is lost, names on the server cannot be read.', 'La même sur chaque téléphone. Si elle est perdue, les noms du serveur sont illisibles.')}</small></label>
          </div>
          <div><button class="btn primary" disabled={!!busy || !form.url || !form.token || form.pass.length < 8} onClick={connect}>{busy || L('Connect', 'Connecter')}</button>{form.pass && form.pass.length < 8 && <span class="tiny muted" style="margin-left:10px">{L('At least 8 characters', 'Au moins 8 caractères')}</span>}</div>
        </>
      ) : (
        <>
          <div class="kv"><span>{L('Server', 'Serveur')}</span><b class="mono">{s.sync.url}</b><span>{L('Role', 'Rôle')}</span><b>{s.sync.role === 'admin' ? L('Administrator', 'Administrateur') : L('Device', 'Appareil')}</b><span>{L('Last sync', 'Dernière synchro')}</span><b>{s.sync.last ? fmtDateTime(s.sync.last) : '—'}</b></div>
          {log && <div class="note ok"><I.IconCheck />{L(`Sent: ${log.pushed.added} new, ${log.pushed.updated} updated. Received: ${log.received.added.length} new, ${log.received.updated.length} updated, ${log.received.conflicts.length} conflicts.`, `Envoyé : ${log.pushed.added} nouvelles, ${log.pushed.updated} mises à jour. Reçu : ${log.received.added.length} nouvelles, ${log.received.updated.length} mises à jour, ${log.received.conflicts.length} conflits.`)}</div>}
          <div class="row wrap"><button class="btn primary" disabled={!!busy || !s.online} onClick={now}><I.IconSync />{busy ? busy + '…' : L('Sync now', 'Synchroniser')}</button><button class="btn ghost" onClick={() => saveSync(null)}>{L('Disconnect', 'Déconnecter')}</button></div>
          {!s.online && <p class="tiny muted">{L('Offline. Sync when you have a connection.', 'Hors ligne. Synchronisez quand vous aurez du réseau.')}</p>}
        </>
      )}
      {askPass && <PassModal onClose={() => setAskPass(false)} onSave={repass} />}
    </div>
  );
}

function PassModal({ onClose, onSave }) {
  const [p, setP] = useState('');
  return <Modal title={L('Team passphrase', 'Phrase secrète de l’équipe')} onClose={onClose} footer={<><button class="btn" onClick={onClose}>{L('Cancel', 'Annuler')}</button><button class="btn primary" onClick={() => onSave(p)}>OK</button></>}><input class="input" type="password" value={p} onInput={(e) => setP(e.target.value)} autocomplete="current-password" /></Modal>;
}
