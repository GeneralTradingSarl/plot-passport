/* Verification page: a passport file, a scanned QR code or a verification link.
 * Everything is checked on this device. */
import { useEffect, useState } from 'preact/hooks';
import * as E from '@plot-passport/engine';
import { L, useApp, area, countryName, commodityLabel, fmtDate, fmtDateTime, describe, saveTrusted, state, findPlot } from '../state.js';
import { href } from '../router.js';
import { FileDrop, IssueList, MapView, ScanButton, toast, PlotShape } from '../ui/kit.jsx';
import * as I from '../ui/icons.jsx';

const readText = (file) => file.text();

function directoryVerdict(keyId, signedAt) {
  for (const d of state.trusted || []) {
    const r = E.lookupKey(d, keyId, signedAt);
    if (r.status !== 'unknown') return r;
  }
  return null;
}

export default function Verify({ route }) {
  useApp();
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const q = route.query.q;

  const checkText = async (text) => {
    setBusy(true);
    try {
      const t = String(text).trim();
      if (t.startsWith('{')) {
        const obj = JSON.parse(t);
        if (obj.format === 'plot-passport-key-directory') return addDirectory(obj);
        const v = await E.verifyPassport(obj);
        setResult({ kind: 'file', v, dir: v.keyId ? directoryVerdict(v.keyId, v.issuedAt) : null });
      } else {
        const r = await E.readCompactPassport(t);
        if (!r.ok && r.problem) { toast(L('This is not a Plot Passport code.', 'Ce n’est pas un code Plot Passport.')); setResult(null); }
        else setResult({ kind: 'qr', r, dir: r.keyId ? directoryVerdict(r.keyId, r.issuedAt) : null });
      }
    } catch (e) {
      toast(L('This file could not be read: ', 'Ce fichier n’a pas pu être lu : ') + e.message);
    } finally { setBusy(false); }
  };
  const addDirectory = async (obj) => {
    const v = await E.verifyDirectory(obj);
    if (!v.ok) return toast(L('This key directory does not check out.', 'Cet annuaire de clés ne se vérifie pas.'));
    const list = (state.trusted || []).filter(d => E.keyFingerprint(d.signature.publicKey) !== v.keyId).concat([obj]);
    await saveTrusted(list);
    toast(L(`Directory of ${obj.organisation.name} added`, `Annuaire de ${obj.organisation.name} ajouté`));
  };
  useEffect(() => { if (q) checkText(q); }, [q]);

  return (
    <div class="container section tight">
      <div style="max-width:760px" class="fade-in">
        <p class="eyebrow">{L('Verify', 'Vérifier')}</p>
        <h1 class="display h-lg" style="margin:12px 0 14px">{L('Is this plot record genuine?', 'Ce dossier de parcelle est-il authentique ?')}</h1>
        <p class="lede" style="max-width:60ch">{L('Drop a passport file or scan the QR code on a certificate. We check every fingerprint and signature here, on this device. No account, no server.', 'Déposez un fichier de passeport ou scannez le code QR d’un certificat. Nous vérifions chaque empreinte et chaque signature ici, sur cet appareil. Sans compte, sans serveur.')}</p>
      </div>
      {!result && (
        <div class="stack s4" style="margin-top:28px">
          <FileDrop multiple={false} accept=".json,application/json" onFiles={async (f) => f[0] && checkText(await readText(f[0]))} title={L('Drop a passport file', 'Déposez un fichier de passeport')} sub={L('A .json file issued by Plot Passport (version 1 or 2). You can also drop an organisation’s key directory to trust it.', 'Un fichier .json émis par Plot Passport (version 1 ou 2). Vous pouvez aussi déposer l’annuaire de clés d’une organisation pour lui faire confiance.')} />
          <div class="row wrap">
            <ScanButton label={L('Scan a certificate QR code', 'Scanner le code QR d’un certificat')} onResult={checkText} />
            {busy && <span class="muted small">{L('Checking…', 'Vérification…')}</span>}
          </div>
          {(state.trusted || []).length > 0 && <p class="small muted">{L('Trusted key directories:', 'Annuaires de clés de confiance :')} {state.trusted.map(d => d.organisation.name).join(', ')}</p>}
        </div>
      )}
      {result && result.kind === 'file' && <FileResult v={result.v} dir={result.dir} onReset={() => { setResult(null); history.replaceState(null, '', '#/verify'); }} />}
      {result && result.kind === 'qr' && <QrResult r={result.r} dir={result.dir} onReset={() => { setResult(null); history.replaceState(null, '', '#/verify'); }} />}
    </div>
  );
}

function Verdict({ tone, title, sub }) {
  const Icon = tone === 'ok' ? I.IconShield : tone === 'bad' ? I.IconX : I.IconInfo;
  return <div class={'verdict ' + tone} style="margin-top:28px"><div class="seal"><Icon /></div><div><h2>{title}</h2><p class="muted">{sub}</p></div></div>;
}

function DirLine({ dir }) {
  if (!dir) return null;
  const text = {
    listed: L(`Key of ${dir.holder} at ${dir.organisation}, in their signed directory.`, `Clé de ${dir.holder} chez ${dir.organisation}, dans leur annuaire signé.`),
    'revoked-later': L(`Key of ${dir.holder} at ${dir.organisation}. It was revoked on ${dir.revokedAt}, after this was signed.`, `Clé de ${dir.holder} chez ${dir.organisation}. Révoquée le ${dir.revokedAt}, après cette signature.`),
    revoked: L(`Key of ${dir.holder} at ${dir.organisation}, revoked on ${dir.revokedAt} BEFORE this was signed.`, `Clé de ${dir.holder} chez ${dir.organisation}, révoquée le ${dir.revokedAt} AVANT cette signature.`)
  }[dir.status];
  return <div class={'note ' + (dir.status === 'revoked' ? 'danger' : 'ok')}><I.IconKey />{text}</div>;
}

function FileResult({ v, dir, onReset }) {
  const st = v.plot;
  const tone = !v.ok || (dir && dir.status === 'revoked') ? 'bad' : v.signature === 'valid' ? 'ok' : 'neutral';
  const title = tone === 'bad' ? L('Do not trust this file', 'Ne vous fiez pas à ce fichier') : tone === 'ok' ? L('Genuine and unchanged', 'Authentique et intact') : L('Intact, but not signed', 'Intact, mais non signé');
  const sub = tone === 'bad' ? (v.problems[0] ? describe(v.problems[0]) : L('The revoked key makes this signature worthless.', 'La clé révoquée retire toute valeur à cette signature.'))
    : tone === 'ok' ? L(`The history of ${v.chain.count} entries holds together and the signature matches.`, `L’historique de ${v.chain.count} entrées tient et la signature correspond.`)
    : L('The history holds together, but nobody signed it, so anyone could have written it.', 'L’historique tient, mais personne ne l’a signé : n’importe qui aurait pu l’écrire.');
  const mine = st && findPlot(st.id);
  const ev = st ? E.evidenceSummary(st) : null;
  return (
    <div class="stack s4 fade-in">
      <Verdict tone={tone} title={title} sub={sub} />
      <div class="row wrap"><button class="btn" onClick={onReset}><I.IconBack />{L('Check another', 'En vérifier un autre')}</button>{mine && <a class="btn" href={href('app/plot/' + st.id)}>{L('Open in my register', 'Ouvrir dans mon registre')}</a>}</div>
      <DirLine dir={dir} />
      {(tone === 'bad' ? v.problems.slice(1) : v.problems).length > 0 && <ul class="issues">{(tone === 'bad' ? v.problems.slice(1) : v.problems).map(p => <li class="issue error"><span class="lvl">!</span><div class="msg">{describe(p)}</div></li>)}</ul>}
      {st && (
        <div class="detail">
          <div class="stack s4">
            <MapView features={[{ geometry: st.geometry, main: true }]} />
            <div class="card">
              <div class="card-head"><h3>{L('History', 'Historique')}</h3><span class="mono tiny muted">{E.fingerprint(v.chain.head || '')}</span></div>
              <ol class="timeline">{v.doc.events.map(e => <li><div class="when">#{e.seq} · {fmtDateTime(e.ts)}</div><div style="font-weight:560">{e.type}</div><div class="hash">{e.hash.slice(0, 16)}…</div></li>)}</ol>
            </div>
          </div>
          <div class="stack s4">
            <div class="card">
              <dl class="kv">
                <dt>{L('Plot', 'Parcelle')}</dt><dd><b>{st.name}</b><div class="mono tiny muted">{st.id}</div></dd>
                <dt>{L('Producer', 'Producteur')}</dt><dd>{st.producer.name || <span class="muted">{L('not disclosed', 'non communiqué')}</span>} · {countryName(st.producer.country)}</dd>
                <dt>{L('Commodity', 'Produit')}</dt><dd>{commodityLabel(st.commodity) || '—'}</dd>
                <dt>{L('Area', 'Surface')}</dt><dd>{st.geometry && st.geometry.type !== 'Point' ? area(st.areaHa) : st.declaredArea != null ? area(st.declaredArea) + ' ' + L('(declared)', '(déclarée)') : '—'}</dd>
                <dt>{L('Signed by', 'Signé par')}</dt><dd>{v.issuer ? [v.issuer.name, v.issuer.organisation].filter(Boolean).join(', ') : '—'}{v.keyId && <div class="mono tiny muted">{L('key', 'clé')} {v.keyId}</div>}</dd>
                <dt>{L('Issued', 'Émis le')}</dt><dd>{fmtDateTime(v.issuedAt)}</dd>
                <dt>{L('Format', 'Format')}</dt><dd>v{v.version}{v.erased ? ' · ' + L(`${v.erased} person(s) not named`, `${v.erased} personne(s) non nommée(s)`) : ''}</dd>
              </dl>
            </div>
            {ev && <div class="card"><div class="card-head"><h3>{L('Evidence recorded', 'Preuves enregistrées')}</h3><span class="chip brand">{ev.score}/{ev.of}</span></div><EvidenceItems ev={ev} /></div>}
            {v.cosigns.length > 0 && <div class="card"><div class="card-head"><h3>{L('Neighbour co-signatures', 'Co-signatures des voisins')}</h3></div>{v.cosigns.map(c => <div class="person"><div class="avatar">{c.valid ? '✓' : '!'}</div><div class="grow"><b>{c.signerName || L('Unnamed neighbour', 'Voisin non nommé')}</b><div class="tiny muted mono">{c.keyId}</div></div><span class={'chip ' + (c.valid ? 'ok' : 'danger')}>{c.valid ? L('valid', 'valide') : L('invalid', 'non valide')}</span></div>)}</div>}
            <div class="card"><div class="card-head"><h3>{L('EU checks', 'Contrôles UE')}</h3></div><IssueList issues={v.issues} /></div>
            <p class="tiny muted">{E.NOTICE}</p>
          </div>
        </div>
      )}
    </div>
  );
}

export function EvidenceItems({ ev }) {
  const text = (i) => ({
    location: L('Location recorded', 'Position enregistrée'),
    measured: i.ok ? L('Boundary measured on the ground', 'Limite mesurée sur le terrain') : L('Boundary not measured on the ground', 'Limite non mesurée sur le terrain'),
    accuracy: i.params.max != null ? L(`GPS accuracy ${i.params.min} to ${i.params.max} m`, `Précision GPS de ${i.params.min} à ${i.params.max} m`) : L('No GPS accuracy recorded', 'Aucune précision GPS enregistrée'),
    neighbours: L(`${i.params.agreed} neighbour(s) agree, ${i.params.disputed} dispute`, `${i.params.agreed} voisin(s) d’accord, ${i.params.disputed} contestation(s)`),
    cosigned: L(`${i.params.n} neighbour(s) co-signed from their own phone`, `${i.params.n} voisin(s) ont co-signé depuis leur téléphone`),
    witness: L(`${i.params.n} witness(es)`, `${i.params.n} témoin(s)`),
    consent: i.ok ? L('Farmer agreed to share the record', 'Le paysan a accepté de partager le dossier') : L('No sharing consent recorded', 'Aucun accord de partage enregistré')
  }[i.key]);
  return <ul class="evidence">{ev.items.map(i => <li><span class={'mark ' + (i.ok ? 'on' : 'off')}>{i.ok && <I.IconCheck />}</span><span class={i.ok ? '' : 'muted'}>{text(i)}</span></li>)}</ul>;
}

function QrResult({ r, dir, onReset }) {
  const mine = findPlot(r.plotId);
  const myHead = mine && mine.events.length ? mine.events[mine.events.length - 1].hash : null;
  const tone = r.valid === false || (dir && dir.status === 'revoked') ? 'bad' : r.valid ? 'ok' : 'neutral';
  const geometry = r.centroid ? { type: 'Point', coordinates: r.centroid } : null;
  return (
    <div class="stack s4 fade-in">
      <Verdict tone={tone}
        title={tone === 'ok' ? L('Signed certificate', 'Certificat signé') : tone === 'bad' ? L('Do not trust this certificate', 'Ne vous fiez pas à ce certificat') : L('Unsigned certificate', 'Certificat non signé')}
        sub={tone === 'ok' ? L('The details below were signed by the key shown and have not been changed.', 'Les informations ci-dessous ont été signées par la clé indiquée et n’ont pas été modifiées.') : tone === 'bad' ? L('The signature does not match these details.', 'La signature ne correspond pas à ces informations.') : L('Anyone could have printed this code.', 'N’importe qui aurait pu imprimer ce code.')} />
      <div class="row wrap"><button class="btn" onClick={onReset}><I.IconBack />{L('Check another', 'En vérifier un autre')}</button></div>
      <DirLine dir={dir} />
      <div class="detail">
        <MapView features={[{ geometry, main: true }]} fallback={<PlotShape geometry={geometry} size={240} />} />
        <div class="card">
          <dl class="kv">
            <dt>{L('Plot', 'Parcelle')}</dt><dd class="mono">{r.plotId}</dd>
            <dt>{L('Area', 'Surface')}</dt><dd>{area(Number(r.areaHa))}</dd>
            <dt>{L('Country', 'Pays')}</dt><dd>{countryName(r.country)}</dd>
            <dt>{L('Commodity', 'Produit')}</dt><dd>{commodityLabel(r.commodity) || '—'}</dd>
            <dt>{L('History code', 'Code d’historique')}</dt><dd class="mono">{r.historyCode} · {r.count} {L('entries', 'entrées')}</dd>
            <dt>{L('Issued', 'Émis le')}</dt><dd>{fmtDate(r.issuedAt)}</dd>
            <dt>{L('Signed by', 'Signé par')}</dt><dd>{[r.issuer.name, r.issuer.organisation].filter(Boolean).join(', ') || '—'}{r.keyId && <div class="mono tiny muted">{L('key', 'clé')} {r.keyId}</div>}</dd>
          </dl>
          {myHead && tone === 'ok' && <div class={'note ' + (myHead === r.head ? 'ok' : 'warn')} style="margin-top:16px">{myHead === r.head ? L('This matches the plot in your register exactly.', 'Cela correspond exactement à la parcelle de votre registre.') : L('Your register has a different version of this plot (it was updated after, or changed).', 'Votre registre a une autre version de cette parcelle (mise à jour depuis, ou modifiée).')}</div>}
          {myHead && tone !== 'ok' && <div class="note warn" style="margin-top:16px">{L('Your register has a plot with this number. Compare it with your own record, not with this code.', 'Votre registre a une parcelle de ce numéro. Comparez avec votre propre dossier, pas avec ce code.')}</div>}
          <p class="small muted" style="margin-top:16px">{L('The QR code carries a signed summary. For the full history, ask for the passport file and drop it on this page: its history code must be the same.', 'Le code QR porte un résumé signé. Pour l’historique complet, demandez le fichier du passeport et déposez-le sur cette page : son code d’historique doit être le même.')}</p>
        </div>
      </div>
    </div>
  );
}
