/* The neighbour's side of a co-signature: their phone shows the boundary, they confirm,
 * and their phone shows back a signed answer. No network, no account. */
import { useEffect, useState } from 'preact/hooks';
import * as E from '@plot-passport/engine';
import { L, useApp, area, state, createIdentity } from '../state.js';
import { QRCode, ScanButton, PlotShape, toast } from '../ui/kit.jsx';
import * as I from '../ui/icons.jsx';

export default function Cosign({ route }) {
  useApp();
  const [text, setText] = useState(route.query.q || '');
  const [req, setReq] = useState(null);
  const [name, setName] = useState('');
  const [agree, setAgree] = useState(false);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!text) return;
    try {
      const r = E.readCosignRequest(text);
      setReq(r);
      setName((r.person && r.person.name) || (state.identity && state.identity.name) || '');
    } catch (e) { toast(e.message); setReq(null); }
  }, [text]);

  const sign = async () => {
    setBusy(true);
    try {
      let id = state.identity;
      if (!id) id = await createIdentity({ name: name.trim(), organisation: '', role: 'neighbour' });
      setAnswer(await E.signCosign(id, text, { name: name.trim() }));
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };

  return (
    <div class="container narrow section tight">
      <p class="eyebrow">{L('Neighbour co-signature', 'Co-signature du voisin')}</p>
      <h1 class="display h-lg" style="margin:12px 0 14px">{answer ? L('Show this to the agent', 'Montrez ceci à l’agent') : L('Confirm your neighbour’s boundary', 'Confirmez la limite de votre voisin')}</h1>
      {!req && !answer && (
        <div class="stack s4">
          <p class="lede">{L('The agent shows a QR code on their phone. Scan it here: you will see the plot, and if you agree with the boundary, your phone signs it with its own key.', 'L’agent montre un code QR sur son téléphone. Scannez-le ici : vous verrez la parcelle, et si vous êtes d’accord avec la limite, votre téléphone la signe avec sa propre clé.')}</p>
          <div><ScanButton label={L('Scan the agent’s code', 'Scanner le code de l’agent')} onResult={(t) => setText(t)} /></div>
        </div>
      )}
      {req && !answer && (
        <div class="card pad-lg stack s4 fade-in">
          <div class="row top" style="gap:20px;flex-wrap:wrap">
            <div style="background:var(--paper-2);border-radius:16px;padding:10px"><PlotShape geometry={req.geometry} size={220} scale north /></div>
            <div class="stack s2 grow">
              <div class="mono small muted">{req.plotId}</div>
              <div class="display" style="font-size:2rem">{area(Number(req.areaHa))}</div>
              <div class="muted">{[req.place, req.commodity].filter(Boolean).join(' · ')}</div>
              <div class="small muted">{L(`Version ${req.seq} of the record`, `Version ${req.seq} du dossier`)}</div>
            </div>
          </div>
          <label class="field"><span>{L('Your name', 'Votre nom')}</span><input class="input" value={name} onInput={(e) => setName(e.target.value)} /><small>{L('Kept apart from the record, so it can be erased later if you ask.', 'Gardé à part du dossier, pour pouvoir l’effacer plus tard si vous le demandez.')}</small></label>
          <label class="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />{L('I have seen this boundary and I agree with it where it meets my land.', 'J’ai vu cette limite et je suis d’accord avec elle là où elle touche ma terre.')}</label>
          <div class="note info"><I.IconInfo />{L('If you do not agree, do not sign. Tell the agent, who will record your disagreement.', 'Si vous n’êtes pas d’accord, ne signez pas. Dites-le à l’agent, qui enregistrera votre désaccord.')}</div>
          <div class="row wrap"><button class="btn primary lg" disabled={!agree || !name.trim() || busy} onClick={sign}><I.IconHand />{L('I agree, sign', 'Je suis d’accord, je signe')}</button><button class="btn lg" onClick={() => { setReq(null); setText(''); }}>{L('Cancel', 'Annuler')}</button></div>
        </div>
      )}
      {answer && (
        <div class="stack s4 center fade-in" style="align-items:center">
          <QRCode text={answer} size={340} label={L('Signed answer', 'Réponse signée')} />
          <p class="muted" style="max-width:44ch">{L('The agent scans this code with the app. Your signature is then part of the plot’s history.', 'L’agent scanne ce code avec l’appli. Votre signature fait alors partie de l’historique de la parcelle.')}</p>
          <p class="mono tiny muted">{L('Your key', 'Votre clé')} {state.identity && state.identity.keyId}</p>
        </div>
      )}
    </div>
  );
}
