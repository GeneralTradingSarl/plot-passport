import { useState } from 'preact/hooks';
import * as E from '@plot-passport/engine';
import { L, useApp, newPlot, countryName, state } from '../state.js';
import { go, href } from '../router.js';
import { toast } from '../ui/kit.jsx';
import * as I from '../ui/icons.jsx';

const remember = (k, v) => { try { localStorage.setItem('pp.last.' + k, v); } catch {} };
const recall = (k, d = '') => { try { return localStorage.getItem('pp.last.' + k) || d; } catch { return d; } };

export function CountrySelect({ value, onChange }) {
  useApp();
  const names = state.lang === 'fr' ? E.COUNTRY_NAMES_FR : E.COUNTRY_NAMES;
  const producing = Object.keys(E.COUNTRY_BOXES).sort((a, b) => names[a].localeCompare(names[b]));
  const others = Object.keys(names).filter(c => !E.COUNTRY_BOXES[c]).sort((a, b) => names[a].localeCompare(names[b]));
  return (
    <select class="input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{L('Choose a country', 'Choisir un pays')}</option>
      <optgroup label={L('Producing countries', 'Pays producteurs')}>{producing.map(c => <option value={c}>{names[c]} ({c})</option>)}</optgroup>
      <optgroup label={L('Other countries', 'Autres pays')}>{others.map(c => <option value={c}>{names[c]} ({c})</option>)}</optgroup>
    </select>
  );
}

export const COMMODITY_LABELS = { cattle: ['Cattle', 'Bovins'], cocoa: ['Cocoa', 'Cacao'], coffee: ['Coffee', 'Café'], 'oil palm': ['Oil palm', 'Palmier à huile'], rubber: ['Rubber', 'Caoutchouc'], soya: ['Soya', 'Soja'], wood: ['Wood', 'Bois'] };
export function CommoditySelect({ value, onChange }) {
  return (
    <select class="input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{L('Choose a commodity', 'Choisir un produit')}</option>
      {E.COMMODITIES.map(c => <option value={c}>{L(...COMMODITY_LABELS[c])}</option>)}
    </select>
  );
}

export default function NewPlot() {
  const s = useApp();
  const [f, setF] = useState({
    name: '', producer: s.identity && s.identity.role === 'farmer' ? s.identity.name : '', country: recall('country'), commodity: recall('commodity'),
    place: recall('place'), declaredArea: '', role: ''
  });
  const [busy, setBusy] = useState(false);
  const up = (k) => (e) => setF({ ...f, [k]: e.target ? e.target.value : e });
  const methods = [
    ['walk', I.IconWalk, L('Walk the boundary', 'Marcher la limite'), L('Best evidence. Walk around with the farmer; the phone records the track.', 'Meilleure preuve. Faites le tour avec le paysan ; le téléphone enregistre le tracé.')],
    ['corners', I.IconCorners, L('Stand at each corner', 'Se poster à chaque coin'), L('For plots with clear corners. Each corner is averaged for accuracy.', 'Pour les parcelles à coins nets. Chaque coin est moyenné pour la précision.')],
    ['point', I.IconPin, L('One point', 'Un seul point'), L('Allowed by the EU for plots up to 4 ha. Stand in the middle.', 'Accepté par l’UE jusqu’à 4 ha. Placez-vous au milieu.')],
    ['draw', I.IconDraw, L('Draw on the map', 'Dessiner sur la carte'), L('From the office, on the map. Needs a connection.', 'Depuis le bureau, sur la carte. Demande une connexion.')],
    ['type', I.IconType, L('Type coordinates', 'Saisir des coordonnées'), L('From paper forms or another tool. Decimal or degrees-minutes-seconds.', 'Depuis des fiches papier ou un autre outil. Décimal ou degrés-minutes-secondes.')],
    ['simulated', I.IconSpark, L('Training (simulated GPS)', 'Formation (GPS simulé)'), L('To practise. Such a plot can never be filed.', 'Pour s’entraîner. Une telle parcelle ne peut jamais être déposée.')]
  ];
  const create = async (method) => {
    if (!f.name.trim()) return toast(L('Give the plot a name first.', 'Donnez d’abord un nom à la parcelle.'));
    if (!f.country) return toast(L('Choose the country.', 'Choisissez le pays.'));
    setBusy(true);
    try {
      remember('country', f.country); remember('commodity', f.commodity); remember('place', f.place);
      const plot = await newPlot({ name: f.name.trim(), producer: { name: f.producer.trim(), country: f.country, role: f.role || undefined }, commodity: f.commodity, place: f.place.trim(), declaredArea: f.declaredArea === '' ? undefined : f.declaredArea });
      go('app/plot/' + encodeURIComponent(plot.id) + '/capture?m=' + method);
    } catch (e) { toast(e.message); setBusy(false); }
  };
  return (
    <div class="fade-in">
      <a class="back" href={href('app')}><I.IconBack />{L('Plots', 'Parcelles')}</a>
      <div class="page-head"><div><h1>{L('New plot', 'Nouvelle parcelle')}</h1><p>{L('First who and what, then where.', 'D’abord qui et quoi, ensuite où.')}</p></div></div>
      <div class="card pad-lg stack s4">
        <div class="grid two">
          <label class="field"><span>{L('Plot name', 'Nom de la parcelle')}</span><input class="input" value={f.name} onInput={up('name')} placeholder={L('Place and crop, e.g. Zahia cocoa north', 'Lieu et culture, ex. Zahia cacao nord')} /></label>
          <label class="field"><span>{L('Producer', 'Producteur')}</span><input class="input" value={f.producer} onInput={up('producer')} placeholder={L('Full name', 'Nom complet')} /></label>
          <label class="field"><span>{L('Country', 'Pays')}</span><CountrySelect value={f.country} onChange={up('country')} /></label>
          <label class="field"><span>{L('Commodity', 'Produit')}</span><CommoditySelect value={f.commodity} onChange={up('commodity')} /></label>
          <label class="field"><span>{L('Village or place', 'Village ou lieu')}</span><input class="input" value={f.place} onInput={up('place')} /></label>
          <label class="field"><span>{L('Area the farmer declares (ha, optional)', 'Surface déclarée par le paysan (ha, facultatif)')}</span><input class="input" inputMode="decimal" value={f.declaredArea} onInput={up('declaredArea')} placeholder="1.5" /></label>
          <label class="field"><span>{L('How the producer holds the land (optional)', 'Comment le producteur tient la terre (facultatif)')}</span>
            <select class="input" value={f.role} onChange={up('role')}>
              <option value="">—</option>
              <option value="owner-custom">{L('Customary owner', 'Propriétaire coutumier')}</option>
              <option value="owner-titled">{L('Owner with a title', 'Propriétaire avec titre')}</option>
              <option value="tenant">{L('Tenant', 'Locataire')}</option>
              <option value="sharecropper">{L('Sharecropper', 'Métayer')}</option>
              <option value="user-permission">{L('Farms with permission', 'Cultive avec permission')}</option>
              <option value="group">{L('Family or group', 'Famille ou groupe')}</option>
            </select>
          </label>
        </div>
      </div>
      <h2 class="display" style="font-weight:500;font-size:1.6rem;margin:32px 0 14px">{L('How will you locate it?', 'Comment allez-vous la localiser ?')}</h2>
      <div class="method">
        {methods.map(([k, Icon, t, d]) => <button disabled={busy} onClick={() => create(k)}><Icon /><b>{t}</b><span>{d}</span></button>)}
      </div>
      {f.country && <p class="small muted" style="margin-top:16px">{L('Plots will be checked against the borders of', 'Les parcelles seront vérifiées par rapport aux frontières de')} {countryName(f.country)}.</p>}
    </div>
  );
}
