/* Locating a plot: walking, corners, one point, drawing, typing, or simulated for training. */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as E from '@plot-passport/engine';
import { L, useApp, view, findPlot, addEvent, area, state } from '../state.js';
import { go, href } from '../router.js';
import { MapView, PlotShape, IssueList, toast } from '../ui/kit.jsx';
import * as I from '../ui/icons.jsx';

const GOOD = 5, FAIR = 10;
const grade = (acc) => (acc == null ? '' : acc <= GOOD ? 'good' : acc <= FAIR ? 'fair' : 'poor');

/** Live GPS with wake lock. Returns { fix, error, fixes, reset }. record = true keeps every fix. */
function useGPS(active, record) {
  const [fix, setFix] = useState(null);
  const [error, setError] = useState('');
  const fixes = useRef([]);
  const [, tick] = useState(0);
  const recRef = useRef(record);
  recRef.current = record;
  useEffect(() => {
    if (!active) return;
    if (!navigator.geolocation) { setError(L('This device has no GPS access in the browser.', 'Cet appareil n’a pas d’accès GPS dans le navigateur.')); return; }
    let lock = null;
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { lock = l; }).catch(() => {});
    const id = navigator.geolocation.watchPosition((p) => {
      const f = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, t: p.timestamp || Date.now() };
      setFix(f); setError('');
      if (recRef.current) { fixes.current.push(f); tick(x => x + 1); }
    }, (e) => {
      setError(e.code === 1 ? L('Location permission was refused. Allow it in the browser settings, then reload.', 'L’accès à la position a été refusé. Autorisez-le dans les réglages du navigateur, puis rechargez.') : L('No GPS signal yet. Go outside, away from roofs and tall trees.', 'Pas encore de signal GPS. Sortez, loin des toits et des grands arbres.'));
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
    return () => { navigator.geolocation.clearWatch(id); if (lock) lock.release().catch(() => {}); };
  }, [active]);
  return { fix, error, fixes, reset: () => { fixes.current = []; tick(x => x + 1); } };
}

function GpsPanel({ fix, error, extra }) {
  const g = grade(fix && fix.acc);
  return (
    <div class="gps">
      <span class={'pulse live ' + g} />
      <div class="grow">
        {error ? <div class="small" style="color:var(--danger)">{error}</div> : fix ? (
          <>
            <div class="row" style="gap:10px;align-items:baseline"><span class="acc">±{Math.round(fix.acc)} m</span><span class={'chip ' + (g === 'good' ? 'ok' : g === 'fair' ? 'warn' : 'danger')}>{g === 'good' ? L('Good', 'Bon') : g === 'fair' ? L('Fair', 'Moyen') : L('Poor: wait', 'Faible : attendez')}</span></div>
            <div class="mono tiny muted">{fix.lat.toFixed(6)}, {fix.lon.toFixed(6)}</div>
          </>
        ) : <div class="muted">{L('Looking for satellites…', 'Recherche des satellites…')}</div>}
      </div>
      {extra}
    </div>
  );
}

export default function Capture({ plotKey, route }) {
  const s = useApp();
  const plot = findPlot(plotKey);
  const method = route.query.m || 'walk';
  if (!plot) return <p class="muted">{L('This plot is not on this device.', 'Cette parcelle n’est pas sur cet appareil.')}</p>;
  const v = view(plot);
  const title = { walk: L('Walk the boundary', 'Marcher la limite'), corners: L('Stand at each corner', 'Se poster à chaque coin'), point: L('One point', 'Un seul point'), draw: L('Draw on the map', 'Dessiner sur la carte'), type: L('Type coordinates', 'Saisir des coordonnées'), simulated: L('Training capture', 'Capture d’entraînement') }[method];
  const save = async (geometry, extra = {}) => {
    try {
      await addEvent(plotKey, 'plot.geometry', { geometry, method, ...extra });
      toast(L('Location saved in the history', 'Position enregistrée dans l’historique'));
      go('app/plot/' + encodeURIComponent(plotKey), { replace: true });
    } catch (e) { toast(e.message); }
  };
  const Body = { walk: Walk, corners: Corners, point: Point, draw: Draw, type: TypeIn, simulated: Simulated }[method] || Walk;
  return (
    <div class="fade-in">
      <a class="back" href={href('app/plot/' + encodeURIComponent(plotKey))}><I.IconBack />{v.st.name}</a>
      <div class="page-head"><div><h1>{title}</h1><p>{v.st.producer.name} · {v.st.place}</p></div>
        <div class="seg">{['walk', 'corners', 'point', 'draw', 'type'].map(m => <button aria-pressed={method === m} onClick={() => go(`app/plot/${encodeURIComponent(plotKey)}/capture?m=${m}`, { replace: true })}>{{ walk: L('Walk', 'Marche'), corners: L('Corners', 'Coins'), point: L('Point', 'Point'), draw: L('Draw', 'Dessin'), type: L('Type', 'Saisie') }[m]}</button>)}</div>
      </div>
      <Body st={v.st} save={save} />
    </div>
  );
}

function Preview({ geometry, st, onSave, onRedo, fixes, note }) {
  const issues = useMemo(() => (geometry ? E.checkPlot({ ...E.asGeoPlot(st), geometry, method: 'walk', evidence: fixes && fixes.length ? { accuracies: fixes.map(f => f.acc).filter(Number.isFinite) } : undefined }) : []), [geometry]);
  return (
    <div class="card stack">
      <div class="row between"><h3>{L('Check before saving', 'Vérifiez avant d’enregistrer')}</h3><span class="display" style="font-size:1.5rem">{geometry && geometry.type !== 'Point' ? area(E.areaHa(geometry)) : ''}</span></div>
      {note}
      <IssueList issues={issues} />
      <div class="row wrap"><button class="btn primary lg" onClick={onSave}><I.IconCheck />{L('Save to the history', 'Enregistrer dans l’historique')}</button>{onRedo && <button class="btn lg" onClick={onRedo}>{L('Start again', 'Recommencer')}</button>}</div>
    </div>
  );
}

function Walk({ st, save }) {
  const [phase, setPhase] = useState('ready'); // ready, walking, done
  const gps = useGPS(true, phase === 'walking');
  const [started, setStarted] = useState(0);
  const raw = gps.fixes.current;
  const track = useMemo(() => E.thinTrack(E.trimWarmup(raw, FAIR), 3), [raw.length]);
  const walked = track.reduce((n, f, i) => (i ? n + E.distance([track[i - 1].lon, track[i - 1].lat], [f.lon, f.lat]) : 0), 0);
  const gap = track.length > 2 ? E.distance([track[0].lon, track[0].lat], [track[track.length - 1].lon, track[track.length - 1].lat]) : null;
  const speed = raw.length > 6 ? E.medianSpeed(raw.slice(-10)) : 0;
  const geometry = phase === 'done' && track.length >= 3 ? E.polygonFromFixes(track, 1) : null;
  const live = track.length >= 3 ? E.areaHa(E.polygonFromFixes(track)) : 0;
  return (
    <div class="capture">
      <MapView tall track={track.map(f => [f.lon, f.lat])} me={gps.fix ? [gps.fix.lon, gps.fix.lat] : null} features={geometry ? [{ geometry, main: true }] : []} />
      <div class="stack">
        <GpsPanel fix={gps.fix} error={gps.error} />
        {phase !== 'done' && (
          <div class="card stack">
            <div class="grid two" style="gap:10px">
              <div><div class="tiny muted">{L('Walked', 'Parcouru')}</div><div class="display" style="font-size:1.6rem">{Math.round(walked)} m</div></div>
              <div><div class="tiny muted">{L('Area so far', 'Surface pour l’instant')}</div><div class="display" style="font-size:1.6rem">{live ? area(live) : '—'}</div></div>
              <div><div class="tiny muted">{L('Points kept', 'Points gardés')}</div><b>{track.length}</b> <span class="tiny muted">/ {raw.length}</span></div>
              <div><div class="tiny muted">{L('Back to the start', 'Retour au départ')}</div><b>{gap == null ? '—' : Math.round(gap) + ' m'}</b></div>
            </div>
            {speed > 3 && <div class="note warn"><I.IconAlert />{L('You are moving fast. A boundary must be walked, not driven.', 'Vous allez vite. Une limite se marche, elle ne se parcourt pas en véhicule.')}</div>}
            {phase === 'walking' && raw.length > 0 && track.length === 0 && <div class="note info"><I.IconInfo />{L('Waiting for the GPS to settle under 10 m before recording.', 'On attend que le GPS descende sous 10 m avant d’enregistrer.')}</div>}
            {phase === 'ready' && <p class="small muted">{L('Stand at a corner of the plot with the farmer. Start, walk the whole boundary at a normal pace, and finish where you began.', 'Placez-vous à un coin de la parcelle avec le paysan. Démarrez, marchez toute la limite à pas normal, et terminez là où vous avez commencé.')}</p>}
            <div class="row wrap">
              {phase === 'ready' && <button class="btn primary lg block" disabled={!gps.fix} onClick={() => { gps.reset(); setStarted(Date.now()); setPhase('walking'); }}><I.IconWalk />{L('Start walking', 'Commencer la marche')}</button>}
              {phase === 'walking' && <button class="btn primary lg block" disabled={track.length < 3} onClick={() => setPhase('done')}><I.IconCheck />{L('I am back at the start', 'Je suis revenu au départ')}</button>}
              {phase === 'walking' && <button class="btn" onClick={() => { gps.reset(); setPhase('ready'); }}>{L('Cancel', 'Annuler')}</button>}
            </div>
            {phase === 'walking' && gap != null && gap > 20 && track.length > 8 && <p class="tiny muted">{L('The plot will be closed with a straight line back to the start.', 'La parcelle sera fermée par une ligne droite vers le départ.')}</p>}
          </div>
        )}
        {phase === 'done' && geometry && <Preview st={st} geometry={geometry} fixes={track} onRedo={() => { gps.reset(); setPhase('ready'); }}
          note={<p class="small muted">{L(`${track.length} points kept from ${raw.length} GPS fixes, in ${Math.max(1, Math.round((Date.now() - started) / 60000))} min.`, `${track.length} points gardés sur ${raw.length} relevés GPS, en ${Math.max(1, Math.round((Date.now() - started) / 60000))} min.`)}</p>}
          onSave={() => save(geometry, { fixes: track })} />}
      </div>
    </div>
  );
}

function useAveraging(gps, seconds, onDone) {
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(0);
  const start = () => {
    setBusy(true); gps.reset();
    const t0 = Date.now();
    const timer = setInterval(() => {
      const el = (Date.now() - t0) / 1000;
      setLeft(Math.max(0, Math.ceil(seconds - el)));
      if (el >= seconds) {
        clearInterval(timer); setBusy(false);
        const good = gps.fixes.current.filter(f => f.acc <= 30);
        const avg = E.averageFixes(good.length ? good : gps.fixes.current);
        if (!avg) toast(L('No GPS fix during that time. Try again outside.', 'Aucun relevé GPS pendant ce temps. Réessayez dehors.'));
        else onDone(avg);
      }
    }, 250);
  };
  return { busy, left, start };
}

function Corners({ st, save }) {
  const [corners, setCorners] = useState([]);
  const gps = useGPS(true, true);
  const avg = useAveraging(gps, 8, (c) => { setCorners(cs => cs.concat([c])); toast(L(`Corner ${corners.length + 1}: ±${c.acc} m from ${c.n} fixes`, `Coin ${corners.length + 1} : ±${c.acc} m sur ${c.n} relevés`)); });
  const [done, setDone] = useState(false);
  const geometry = corners.length >= 3 ? E.polygonFromFixes(corners) : null;
  return (
    <div class="capture">
      <MapView tall track={corners.map(c => [c.lon, c.lat]).concat(corners.length > 2 ? [[corners[0].lon, corners[0].lat]] : [])} me={gps.fix ? [gps.fix.lon, gps.fix.lat] : null} features={done && geometry ? [{ geometry, main: true }] : []} />
      <div class="stack">
        <GpsPanel fix={gps.fix} error={gps.error} />
        {!done && (
          <div class="card stack">
            <p class="small muted">{L('Walk to each corner in order around the plot. Stand still and record: the phone averages 8 seconds of fixes.', 'Allez à chaque coin dans l’ordre autour de la parcelle. Restez immobile et enregistrez : le téléphone moyenne 8 secondes de relevés.')}</p>
            <div class="corner-list">{corners.map((c, i) => <span class="chip brand">{i + 1} · ±{c.acc} m</span>)}</div>
            <button class="btn primary lg block" disabled={avg.busy || !gps.fix} onClick={avg.start}><I.IconPin />{avg.busy ? L(`Hold still… ${avg.left}s`, `Ne bougez pas… ${avg.left} s`) : L(`Record corner ${corners.length + 1}`, `Enregistrer le coin ${corners.length + 1}`)}</button>
            <div class="row wrap">
              <button class="btn" disabled={!corners.length || avg.busy} onClick={() => setCorners(corners.slice(0, -1))}>{L('Undo last corner', 'Annuler le dernier coin')}</button>
              <button class="btn" disabled={corners.length < 3 || avg.busy} onClick={() => setDone(true)}><I.IconCheck />{L('Finish', 'Terminer')}</button>
            </div>
          </div>
        )}
        {done && geometry && <Preview st={st} geometry={geometry} fixes={corners} onRedo={() => { setCorners([]); setDone(false); }} onSave={() => save(geometry, { fixes: corners })} />}
      </div>
    </div>
  );
}

function Point({ st, save }) {
  const gps = useGPS(true, true);
  const [pt, setPt] = useState(null);
  const [declared, setDeclared] = useState(st.declaredArea != null ? String(st.declaredArea) : '');
  const avg = useAveraging(gps, 15, setPt);
  const n = Number(String(declared).replace(',', '.'));
  const geometry = pt ? { type: 'Point', coordinates: [E.round6(pt.lon), E.round6(pt.lat)] } : null;
  return (
    <div class="capture">
      <MapView tall me={gps.fix ? [gps.fix.lon, gps.fix.lat] : null} features={geometry ? [{ geometry, main: true }] : []} />
      <div class="stack">
        <GpsPanel fix={gps.fix} error={gps.error} />
        <div class="card stack">
          <label class="field"><span>{L('Area of the plot (ha)', 'Surface de la parcelle (ha)')}</span><input class="input" inputMode="decimal" value={declared} onInput={(e) => setDeclared(e.target.value)} /><small>{L('The EU accepts a single point only up to 4 ha, with its area.', 'L’UE n’accepte un seul point que jusqu’à 4 ha, avec sa surface.')}</small></label>
          {n > 4 && <div class="note danger"><I.IconAlert />{L('Over 4 ha, a boundary is required. Walk it instead.', 'Au-delà de 4 ha, il faut une limite. Marchez-la plutôt.')}</div>}
          <button class="btn primary lg block" disabled={avg.busy || !gps.fix} onClick={avg.start}><I.IconPin />{avg.busy ? L(`Hold still… ${avg.left}s`, `Ne bougez pas… ${avg.left} s`) : pt ? L('Measure again', 'Mesurer à nouveau') : L('Stand in the middle and measure', 'Au milieu, mesurer')}</button>
          {pt && <p class="small">±{pt.acc} m · {pt.n} {L('fixes', 'relevés')}</p>}
        </div>
        {geometry && <Preview st={{ ...st, declaredArea: n }} geometry={geometry} fixes={[pt]} onSave={() => save(geometry, { fixes: [pt], declaredArea: Number.isFinite(n) ? n : undefined })} />}
      </div>
    </div>
  );
}

function Draw({ st, save }) {
  const [pts, setPts] = useState([]);
  const [done, setDone] = useState(false);
  const geometry = pts.length >= 3 ? E.rewind({ type: 'Polygon', coordinates: [E.closeRing(pts)] }) : null;
  return (
    <div class="capture">
      <MapView tall onPick={done ? null : (p) => setPts(x => x.concat([p]))} track={pts.concat(pts.length > 2 ? [pts[0]] : [])} features={done && geometry ? [{ geometry, main: true }] : []} />
      <div class="stack">
        {!done && (
          <div class="card stack">
            <p class="small muted">{L('Tap the corners of the plot on the map, in order. Zoom in close. A drawn boundary is weaker evidence than a walked one, and the history says so.', 'Touchez les coins de la parcelle sur la carte, dans l’ordre. Zoomez de près. Une limite dessinée est une preuve plus faible qu’une limite marchée, et l’historique le dit.')}</p>
            <div class="corner-list">{pts.map((p, i) => <span class="chip">{i + 1}</span>)}</div>
            <div class="row wrap">
              <button class="btn" disabled={!pts.length} onClick={() => setPts(pts.slice(0, -1))}>{L('Undo', 'Annuler')}</button>
              <button class="btn primary" disabled={pts.length < 3} onClick={() => setDone(true)}><I.IconCheck />{L('Finish', 'Terminer')}</button>
            </div>
          </div>
        )}
        {done && geometry && <Preview st={st} geometry={geometry} onRedo={() => { setPts([]); setDone(false); }} onSave={() => save(geometry)} />}
      </div>
    </div>
  );
}

function TypeIn({ st, save }) {
  const [text, setText] = useState('');
  const parsed = useMemo(() => {
    const t = text.trim();
    if (!t) return null;
    try {
      if (/^[{<]|^(POLYGON|POINT|MULTI)/i.test(t)) { const r = E.parseAny(t, ''); return r.plots[0] ? { geometry: r.plots[0].geometry } : { error: L('No shape found.', 'Aucune forme trouvée.') }; }
      const lines = t.split(/\n+/).map(l => l.trim()).filter(Boolean);
      const pts = lines.map(l => {
        const parts = l.split(/[;,\t]|\s{2,}/).map(x => x.trim()).filter(Boolean);
        const two = parts.length >= 2 ? parts : l.split(/\s+(?=[-+]?\d)/);
        const lat = E.parseCoordinate(two[0]), lon = E.parseCoordinate(two[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error(L('Cannot read: ', 'Illisible : ') + l);
        return [E.round6(lon), E.round6(lat)];
      });
      if (pts.length === 1) return { geometry: { type: 'Point', coordinates: pts[0] } };
      if (pts.length < 3) return { error: L('A boundary needs at least 3 corners.', 'Une limite demande au moins 3 coins.') };
      return { geometry: E.rewind({ type: 'Polygon', coordinates: [E.closeRing(pts)] }) };
    } catch (e) { return { error: e.message }; }
  }, [text]);
  return (
    <div class="capture">
      <MapView tall features={parsed && parsed.geometry ? [{ geometry: parsed.geometry, main: true }] : []} />
      <div class="stack">
        <div class="card stack">
          <label class="field"><span>{L('One corner per line: latitude, longitude', 'Un coin par ligne : latitude, longitude')}</span>
            <textarea class="input mono" rows="8" value={text} onInput={(e) => setText(e.target.value)} placeholder={'6.070000, -5.900000\n6.070300, -5.898700\n6°04\'13"N, 5°53\'59"W'} /></label>
          <small class="muted">{L('Decimal degrees (comma or point), degrees-minutes-seconds with N S E W (or O), or paste WKT or GeoJSON.', 'Degrés décimaux (virgule ou point), degrés-minutes-secondes avec N S E W (ou O), ou collez du WKT ou du GeoJSON.')}</small>
          {parsed && parsed.error && <div class="note danger">{parsed.error}</div>}
        </div>
        {parsed && parsed.geometry && <Preview st={st} geometry={parsed.geometry} onSave={() => save(parsed.geometry, { source: L('Typed coordinates', 'Coordonnées saisies') })} />}
      </div>
    </div>
  );
}

function Simulated({ st, save }) {
  const geometry = useMemo(() => {
    const box = E.COUNTRY_BOXES[st.producer.country];
    const c = box ? [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2] : E.GAGNOA;
    const w = 80 + Math.random() * 120, h = 60 + Math.random() * 100;
    return { type: 'Polygon', coordinates: [E.walked(E.round6(c[0] + (Math.random() - 0.5) * 0.02), E.round6(c[1] + (Math.random() - 0.5) * 0.02), w, h, Math.random() * 40 - 20)] };
  }, []);
  const fixes = E.openRing(geometry.coordinates[0]).map((p, i) => ({ lon: p[0], lat: p[1], acc: 3 + (i % 4), t: Date.now() + i * 30000 }));
  return (
    <div class="capture">
      <MapView tall features={[{ geometry, main: true }]} fallback={<PlotShape geometry={geometry} size={360} scale north />} />
      <div class="stack">
        <div class="note info"><I.IconInfo />{L('This boundary is invented for practice. The history marks it as simulated, and it can never go into an EU file.', 'Cette limite est inventée pour s’entraîner. L’historique la marque comme simulée, et elle ne peut jamais entrer dans un fichier de l’UE.')}</div>
        <Preview st={st} geometry={geometry} fixes={fixes} onSave={() => save(geometry, { fixes })} />
      </div>
    </div>
  );
}
