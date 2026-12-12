/* Keys: this device's signing key, the organisation's signed key directory, and directories you trust. */
import { useState } from 'preact/hooks';
import * as E from '@plot-passport/engine';
import { L, useApp, saveDirectory, saveTrusted, download, fmtDate, countryName } from '../state.js';
import { QRCode, Modal, Scanner, Copy, FileDrop, toast } from '../ui/kit.jsx';
import { CountrySelect } from './NewPlot.jsx';
import * as I from '../ui/icons.jsx';

/** A key card: who holds the key and its public half. Short enough for a QR code. */
export function keyCard(identity) {
  return 'PK1.' + E.b64urlFromText(JSON.stringify({ n: identity.name || '', o: identity.organisation || '', x: identity.publicJwk.x, y: identity.publicJwk.y }));
}
export function readKeyCard(text) {
  const t = String(text || '').trim();
  const m = t.match(/PK1\.[A-Za-z0-9_-]+/);
  if (m) {
    const o = JSON.parse(E.textFromB64url(m[0].slice(4)));
    return { holder: o.n || '', organisation: o.o || '', publicKey: { kty: 'EC', crv: 'P-256', x: o.x, y: o.y } };
  }
  const o = JSON.parse(t);
  const jwk = o.publicKey || o.publicJwk || o;
  if (!jwk.x || !jwk.y) throw new Error(L('No public key found.', 'Aucune clé publique trouvée.'));
  return { holder: o.holder || o.name || '', organisation: o.organisation || '', publicKey: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y } };
}

export default function Team() {
  const s = useApp();
  const [modal, setModal] = useState(null);
  const id = s.identity;
  const card = keyCard(id);
  const dir = s.directory;
  const close = () => setModal(null);
  const update = async (fn) => { const d = JSON.parse(JSON.stringify(dir)); fn(d); delete d.signature; await saveDirectory(d); };
  const sign = async () => {
    try {
      const unsigned = { ...dir }; delete unsigned.signature;
      const signed = await E.signDirectory(unsigned, id);
      await saveDirectory(signed);
      download('plot-passport-key-directory.json', JSON.stringify(signed, null, 1));
      toast(L('Signed and downloaded. Publish this file where buyers can find it.', 'Signé et téléchargé. Publiez ce fichier là où les acheteurs le trouveront.'), 5000);
    } catch (e) { toast(e.message); }
  };
  const addTrusted = async (files) => {
    for (const f of files) {
      try {
        const doc = JSON.parse(await f.text());
        const v = await E.verifyDirectory(doc);
        if (!v.ok) { toast(L('This directory does not verify: ', 'Cet annuaire ne se vérifie pas : ') + v.problems.join(', '), 6000); continue; }
        await saveTrusted((s.trusted || []).filter(d => E.keyFingerprint(d.signature.publicKey) !== v.keyId).concat([doc]));
        toast(L(`${doc.organisation.name} is now trusted on this device`, `${doc.organisation.name} est maintenant de confiance sur cet appareil`));
      } catch (e) { toast(e.message); }
    }
  };
  return (
    <>
      <div class="page-head"><div><h1>{L('Team and keys', 'Équipe et clés')}</h1><p>{L('Who signs, and how others know it was them.', 'Qui signe, et comment les autres savent que c’était bien lui.')}</p></div></div>
      <div class="grid two">
        <div class="card stack">
          <div class="card-head"><h3>{L('This device’s key', 'La clé de cet appareil')}</h3><span class="chip brand mono">{id.keyId}</span></div>
          <p class="small muted">{L('Every passport and co-signature from this device is signed with this key. Its private half was created here and cannot be copied out, not even by you.', 'Chaque passeport et co-signature de cet appareil est signé avec cette clé. Sa partie privée a été créée ici et ne peut pas être copiée, même par vous.')}</p>
          <div class="kv"><span>{L('Holder', 'Titulaire')}</span><b>{id.name || '—'}</b><span>{L('Organisation', 'Organisation')}</span><b>{id.organisation || '—'}</b><span>{L('Created', 'Créée le')}</span><b>{fmtDate(id.createdAt)}</b></div>
          <div class="stack center" style="align-items:center"><QRCode text={card} size={220} /><p class="tiny muted">{L('Your organisation scans this card to add your key to its directory.', 'Votre organisation scanne cette carte pour ajouter votre clé à son annuaire.')}</p></div>
          <div class="row wrap"><Copy text={card} label={L('Copy the key card', 'Copier la carte de clé')} /><button class="btn sm" onClick={() => download(`plot-passport-key-${id.keyId}.json`, JSON.stringify({ holder: id.name, organisation: id.organisation, publicKey: { kty: 'EC', crv: 'P-256', x: id.publicJwk.x, y: id.publicJwk.y } }, null, 1))}><I.IconDownload />{L('Public key file', 'Fichier de clé publique')}</button></div>
        </div>

        <div class="card stack">
          <div class="card-head"><h3>{L('Organisation directory', 'Annuaire de l’organisation')}</h3>{dir && (dir.signature ? <span class="chip ok">{L('signed', 'signé')}</span> : <span class="chip warn">{L('changes not signed', 'modifications non signées')}</span>)}</div>
          {!dir ? (
            <>
              <p class="small muted">{L('A directory lists your agents’ keys, signed by the organisation. Buyers who trust it see “signed by a field officer of your organisation” instead of an unknown key. Revoking a lost phone’s key protects older passports.', 'Un annuaire liste les clés de vos agents, signé par l’organisation. Les acheteurs qui lui font confiance voient « signé par un agent de votre organisation » au lieu d’une clé inconnue. Révoquer la clé d’un téléphone perdu protège les anciens passeports.')}</p>
              <div><button class="btn primary" onClick={() => setModal('create')}><I.IconUsers />{L('Create the directory', 'Créer l’annuaire')}</button></div>
            </>
          ) : (
            <>
              <div class="row between"><div><b>{dir.organisation.name}</b><div class="tiny muted">{countryName(dir.organisation.country)}{dir.organisation.website ? ' · ' + dir.organisation.website : ''}</div></div><span class="chip">{dir.keys.length} {L('keys', 'clés')}</span></div>
              <div class="stack s2">
                {dir.keys.map(k => (
                  <div class="person">
                    <div class={'avatar' + (k.revoked ? ' warn' : '')}><I.IconKey style="width:16px" /></div>
                    <div class="grow"><b>{k.holder || '—'}</b>{k.keyId === id.keyId && <span class="chip brand" style="margin-left:6px">{L('this device', 'cet appareil')}</span>}<div class="tiny muted mono">{k.keyId} · {k.role || ''} · {L('added', 'ajoutée le')} {k.added}</div>{k.revoked && <div class="tiny" style="color:var(--danger)">{L('Revoked from', 'Révoquée depuis le')} {k.revoked}{k.reason ? ' · ' + k.reason : ''}</div>}</div>
                    {!k.revoked && <button class="btn sm" onClick={() => setModal({ revoke: k })}>{L('Revoke', 'Révoquer')}</button>}
                  </div>
                ))}
              </div>
              <div class="row wrap">
                <button class="btn" onClick={() => setModal('add')}><I.IconPlus />{L('Add a key', 'Ajouter une clé')}</button>
                {!dir.keys.some(k => k.keyId === id.keyId) && <button class="btn" onClick={() => update(d => E.addKey(d, { publicKey: id.publicJwk, holder: id.name, role: L('Directory signer', 'Signataire de l’annuaire') }))}>{L('Add my key', 'Ajouter ma clé')}</button>}
                <button class="btn primary" onClick={sign}><I.IconShield />{L('Sign and download', 'Signer et télécharger')}</button>
              </div>
            </>
          )}
        </div>
      </div>

      <div class="card stack" style="margin-top:18px">
        <div class="card-head"><h3>{L('Directories you trust', 'Annuaires de confiance')}</h3></div>
        <p class="small muted">{L('When you check a passport, its key is looked up in these directories. Add the ones your suppliers or partners publish.', 'Quand vous vérifiez un passeport, sa clé est cherchée dans ces annuaires. Ajoutez ceux que vos fournisseurs ou partenaires publient.')}</p>
        {(s.trusted || []).map(d => (
          <div class="person"><div class="avatar"><I.IconShield style="width:16px" /></div><div class="grow"><b>{d.organisation.name}</b><div class="tiny muted">{d.keys.length} {L('keys', 'clés')} · {L('signed by', 'signé par')} <span class="mono">{E.keyFingerprint(d.signature.publicKey)}</span> · {fmtDate(d.issuedAt)}</div></div><button class="btn sm ghost" onClick={() => saveTrusted(s.trusted.filter(x => x !== d))}><I.IconTrash /></button></div>
        ))}
        <FileDrop accept=".json,application/json" onFiles={addTrusted} title={L('Add a directory file', 'Ajouter un fichier d’annuaire')} sub="plot-passport-key-directory.json" />
      </div>

      {modal === 'create' && <CreateModal onClose={close} />}
      {modal === 'add' && <AddKeyModal onClose={close} onAdd={async (k) => { try { await update(d => E.addKey(d, k)); toast(L('Key added. Sign again to publish it.', 'Clé ajoutée. Signez à nouveau pour la publier.')); close(); } catch (e) { toast(e.message); } }} />}
      {modal && modal.revoke && <RevokeModal k={modal.revoke} onClose={close} onSave={async (o) => { await update(d => E.revokeKey(d, modal.revoke.keyId, o)); toast(L('Revoked. Sign again to publish it.', 'Révoquée. Signez à nouveau pour la publier.')); close(); }} />}
    </>
  );
}

function CreateModal({ onClose }) {
  const s = useApp();
  const [o, setO] = useState({ name: s.identity.organisation || '', country: '', website: '' });
  return (
    <Modal title={L('Create the directory', 'Créer l’annuaire')} onClose={onClose} footer={<><button class="btn" onClick={onClose}>{L('Cancel', 'Annuler')}</button><button class="btn primary" disabled={!o.name.trim()} onClick={async () => { const d = E.createDirectory(o); E.addKey(d, { publicKey: s.identity.publicJwk, holder: s.identity.name, role: L('Directory signer', 'Signataire de l’annuaire') }); await saveDirectory(d); onClose(); }}>{L('Create', 'Créer')}</button></>}>
      <div class="stack">
        <label class="field"><span>{L('Organisation name', 'Nom de l’organisation')}</span><input class="input" value={o.name} onInput={(e) => setO({ ...o, name: e.target.value })} /></label>
        <label class="field"><span>{L('Country', 'Pays')}</span><CountrySelect value={o.country} onChange={(c) => setO({ ...o, country: c })} /></label>
        <label class="field"><span>{L('Website (optional)', 'Site web (facultatif)')}</span><input class="input" value={o.website} onInput={(e) => setO({ ...o, website: e.target.value })} /></label>
        <p class="small muted">{L('This device will sign the directory. Keep it safe: whoever holds it can add keys.', 'Cet appareil signera l’annuaire. Gardez-le à l’abri : qui le détient peut ajouter des clés.')}</p>
      </div>
    </Modal>
  );
}

function AddKeyModal({ onClose, onAdd }) {
  const [mode, setMode] = useState('scan');
  const [text, setText] = useState('');
  const [k, setK] = useState(null);
  const [role, setRole] = useState(L('Field officer', 'Agent de terrain'));
  const read = (t) => { try { setK(readKeyCard(t)); } catch (e) { toast(L('Not a key card.', 'Ce n’est pas une carte de clé.')); } };
  return (
    <Modal title={L('Add a key', 'Ajouter une clé')} onClose={onClose} footer={k && <><button class="btn" onClick={onClose}>{L('Cancel', 'Annuler')}</button><button class="btn primary" onClick={() => onAdd({ ...k, role })}>{L('Add', 'Ajouter')}</button></>}>
      {!k ? (
        <div class="stack">
          <div class="seg"><button aria-pressed={mode === 'scan'} onClick={() => setMode('scan')}>{L('Scan', 'Scanner')}</button><button aria-pressed={mode === 'paste'} onClick={() => setMode('paste')}>{L('Paste', 'Coller')}</button></div>
          {mode === 'scan' ? <Scanner hint={L('Scan the key card shown in the agent’s Team screen.', 'Scannez la carte de clé affichée dans l’écran Équipe de l’agent.')} onResult={read} /> : (
            <><textarea class="input mono" rows="4" value={text} onInput={(e) => setText(e.target.value)} placeholder="PK1.…" /><div><button class="btn" onClick={() => read(text)}>{L('Read', 'Lire')}</button></div></>
          )}
        </div>
      ) : (
        <div class="stack">
          <div class="kv"><span>{L('Holder', 'Titulaire')}</span><b>{k.holder || '—'}</b><span>{L('Key', 'Clé')}</span><b class="mono">{E.keyFingerprint(k.publicKey)}</b></div>
          <label class="field"><span>{L('Holder name', 'Nom du titulaire')}</span><input class="input" value={k.holder} onInput={(e) => setK({ ...k, holder: e.target.value })} /></label>
          <label class="field"><span>{L('Role', 'Rôle')}</span><input class="input" value={role} onInput={(e) => setRole(e.target.value)} /></label>
          <p class="small muted">{L('Check the key code with the agent, on their screen, before adding it.', 'Vérifiez le code de la clé avec l’agent, sur son écran, avant de l’ajouter.')}</p>
        </div>
      )}
    </Modal>
  );
}

function RevokeModal({ k, onClose, onSave }) {
  const [o, setO] = useState({ date: new Date().toISOString().slice(0, 10), reason: '' });
  return (
    <Modal title={L('Revoke a key', 'Révoquer une clé')} onClose={onClose} footer={<><button class="btn" onClick={onClose}>{L('Cancel', 'Annuler')}</button><button class="btn danger solid" onClick={() => onSave(o)}>{L('Revoke', 'Révoquer')}</button></>}>
      <div class="stack">
        <p class="small muted">{L(`Passports signed by ${k.holder || k.keyId} before this date stay valid. Anything signed on or after it will be flagged.`, `Les passeports signés par ${k.holder || k.keyId} avant cette date restent valables. Tout ce qui est signé à partir de cette date sera signalé.`)}</p>
        <label class="field"><span>{L('From', 'À partir du')}</span><input class="input" type="date" value={o.date} onInput={(e) => setO({ ...o, date: e.target.value })} /></label>
        <label class="field"><span>{L('Reason', 'Motif')}</span><input class="input" value={o.reason} onInput={(e) => setO({ ...o, reason: e.target.value })} placeholder={L('Phone lost, agent left…', 'Téléphone perdu, agent parti…')} /></label>
      </div>
    </Modal>
  );
}
