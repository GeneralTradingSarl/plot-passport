/* Printable A4 certificate with a signed QR code that checks offline. */
import { useEffect, useState } from 'preact/hooks';
import * as E from '@plot-passport/engine';
import { L, useApp, view, findPlot, area, countryName, fmtDate, appUrl } from '../state.js';
import { href } from '../router.js';
import { PlotShape, QRCode, toast } from '../ui/kit.jsx';
import { commodityName } from './PlotDetail.jsx';
import * as I from '../ui/icons.jsx';

export default function Certificate({ plotKey }) {
  const s = useApp();
  const plot = findPlot(plotKey);
  const [out, setOut] = useState(null);
  useEffect(() => {
    if (!plot) return;
    (async () => {
      try {
        const doc = await E.issuePassport(plot, { identity: s.identity, people: s.people, disclose: false });
        const q = await E.compactPassport(doc, s.identity);
        setOut({ doc, link: appUrl() + '#/verify?q=' + q });
      } catch (e) { toast(e.message); }
    })();
  }, [plotKey, plot && plot.events.length]);
  if (!plot) return null;
  const v = view(plot);
  const st = v.st;
  const ev = v.evidence;
  const c = st.centroid;
  const agreed = st.neighbours.filter(n => !n.natural && n.status === 'agreed');
  const disputed = st.neighbours.filter(n => n.status === 'disputed');
  return (
    <div>
      <div class="row wrap no-print" style="margin-bottom:18px">
        <a class="back" href={href('app/plot/' + encodeURIComponent(plotKey))} style="margin:0"><I.IconBack />{st.name}</a>
        <div class="grow" />
        <button class="btn primary" onClick={() => window.print()}><I.IconPrint />{L('Print or save as PDF', 'Imprimer ou enregistrer en PDF')}</button>
      </div>
      {v.errors > 0 && <div class="note warn no-print" style="margin-bottom:14px"><I.IconAlert />{L('This plot still has errors for the EU file. The certificate shows the record as it is.', 'Cette parcelle a encore des erreurs pour le fichier de l’UE. Le certificat montre le dossier tel qu’il est.')}</div>}
      <article class="cert">
        <div class="cert-top">
          <div>
            <div class="lab">{L('Plot record', 'Dossier de parcelle')} · Plot Passport</div>
            <h1>{st.name}</h1>
            <div class="mono" style="font-size:10pt;margin-top:4px">{st.id}</div>
          </div>
          <div style="width:30mm"><svg viewBox="0 0 64 64" style="width:14mm;height:14mm;margin-left:auto"><rect width="64" height="64" rx="14" fill="#1F5D45" /><polygon points="13.4,26.9 28.8,14.1 51.2,18.6 48.6,38.4 35.8,51.2 17.3,45.4" fill="#F6F3EC" /></svg></div>
        </div>
        <div class="cert-grid">
          <div class="stack s2">
            <div class="shape-box" style="color:#13261e"><PlotShape geometry={st.geometry} size={300} scale north /></div>
            <div class="row between tiny" style="color:#5d6b64"><span>{c ? `${c[1].toFixed(6)}, ${c[0].toFixed(6)}` : ''}</span><span>WGS 84</span></div>
          </div>
          <div class="stack s2">
            <div class="box"><div class="lab">{L('Producer', 'Producteur')}</div><div class="val">{st.producer.name || '—'}</div></div>
            <div class="grid two" style="gap:8px;grid-template-columns:1fr 1fr">
              <div class="box"><div class="lab">{L('Country', 'Pays')}</div><div class="val">{countryName(st.producer.country)}</div></div>
              <div class="box"><div class="lab">{L('Commodity', 'Produit')}</div><div class="val">{commodityName(st.commodity)}</div></div>
              <div class="box"><div class="lab">{L('Area', 'Surface')}</div><div class="val">{st.geometry && st.geometry.type !== 'Point' ? area(st.areaHa) : st.declaredArea != null ? area(st.declaredArea) : '—'}</div></div>
              <div class="box"><div class="lab">{L('Place', 'Lieu')}</div><div class="val">{st.place || '—'}</div></div>
            </div>
            <div class="box">
              <div class="lab" style="margin-bottom:4px">{L('Evidence', 'Preuves')} · {ev.score}/{ev.of}</div>
              <table><tbody>
                <tr><td>{L('Boundary', 'Limite')}</td><td>{{ walk: L('walked on the ground', 'marchée sur le terrain'), corners: L('corners measured', 'coins mesurés'), point: L('single point', 'point unique'), import: L('imported', 'importée'), manual: L('typed or drawn', 'saisie ou dessinée'), simulated: L('SIMULATED, training only', 'SIMULÉE, formation seulement') }[st.method] || '—'}</td></tr>
                <tr><td>GPS</td><td>{st.accuracies.length ? `±${Math.round(Math.min(...st.accuracies))} – ${Math.round(Math.max(...st.accuracies))} m` : '—'}</td></tr>
                <tr><td>{L('Neighbours agree', 'Voisins d’accord')}</td><td>{agreed.length ? agreed.map(n => n.name + (n.cosigned ? ' ✓' : '')).join(', ') : '—'}</td></tr>
                {disputed.length > 0 && <tr><td>{L('Disputed by', 'Contesté par')}</td><td>{disputed.map(n => n.name).join(', ')}</td></tr>}
                <tr><td>{L('Witnesses', 'Témoins')}</td><td>{st.witnesses.map(w => w.name).join(', ') || '—'}</td></tr>
                <tr><td>{L('Consent', 'Accord')}</td><td>{st.consents.filter(x => x.granted).map(x => x.grantee).join(', ') || '—'}</td></tr>
              </tbody></table>
              <div class="tiny" style="color:#5d6b64;margin-top:4px">✓ {L('co-signed from the neighbour’s own phone', 'co-signé depuis le téléphone du voisin')}</div>
            </div>
          </div>
        </div>
        <div class="row top" style="gap:16px;margin-top:14px">
          <div style="width:50mm;flex:none">{out ? <QRCode text={out.link} size={190} /> : <div class="skeleton" style="width:190px;height:190px" />}</div>
          <div class="stack s2 grow">
            <div><div class="lab">{L('History code', 'Code d’historique')}</div><div class="mono" style="font-size:13pt;font-weight:600">{E.fingerprint(st.head || '')}</div><div class="tiny" style="color:#5d6b64">{st.count} {L('entries since', 'entrées depuis le')} {fmtDate(st.createdAt)}</div></div>
            <div><div class="lab">{L('Signed by', 'Signé par')}</div><div>{[s.identity.name, s.identity.organisation].filter(Boolean).join(', ')} · <span class="mono">{s.identity.keyId}</span> · {fmtDate(Date.now())}</div></div>
            <div class="small" style="color:#3a4c43">{L('Scan the code to check this certificate. The check runs offline on the phone that scans it. Any change to the plot’s history gives a different history code.', 'Scannez le code pour vérifier ce certificat. La vérification se fait hors ligne sur le téléphone qui scanne. Tout changement de l’historique donne un autre code d’historique.')}</div>
          </div>
        </div>
        <div class="hashline" style="margin-top:10px">{st.head}</div>
        <div class="foot">
          <span>{L('This is a record of a farm plot and of who confirmed its boundary. It is not a land title.', 'Ceci est le dossier d’une parcelle et de qui a confirmé sa limite. Ce n’est pas un titre foncier.')}</span>
          <span class="nowrap">{L('Rules', 'Règles')} {E.RULES_VERSION}</span>
        </div>
      </article>
    </div>
  );
}
