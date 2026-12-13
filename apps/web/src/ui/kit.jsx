/* Shared pieces: modal, toasts, QR codes, the QR scanner, plot drawings, issue lists. */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import qrcode from 'qrcode-generator';
import * as E from '@plot-passport/engine';
import { L, state, describe, set } from '../state.js';
import { IconX, IconAlert, IconInfo, IconCheck, IconWand, IconScan, IconUpload } from './icons.jsx';

/* ---------------- Toasts ---------------- */
let toastId = 0;
export function toast(text, ms = 3200) {
  const id = ++toastId;
  set({ toasts: (state.toasts || []).concat([{ id, text }]) });
  setTimeout(() => set({ toasts: (state.toasts || []).filter(t => t.id !== id) }), ms);
}
export function Toasts() {
  return <div class="toasts" role="status" aria-live="polite">{(state.toasts || []).map(t => <div class="toast" key={t.id}>{t.text}</div>)}</div>;
}

/* ---------------- Modal ---------------- */
export function Modal({ title, onClose, children, wide, footer }) {
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose && onClose(); };
    document.addEventListener('keydown', k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = prev; };
  }, []);
  return (
    <div class="scrim" onClick={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
      <div class={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <div class="modal-head">
          <h2>{title}</h2>
          {onClose && <button class="btn ghost icon sm" onClick={onClose} aria-label={L('Close', 'Fermer')}><IconX /></button>}
        </div>
        {children}
        {footer && <div class="row" style="justify-content:flex-end;margin-top:20px;gap:10px;flex-wrap:wrap">{footer}</div>}
      </div>
    </div>
  );
}

/* ---------------- QR code ---------------- */
export function QRCode({ text, size = 280, label }) {
  const svg = useMemo(() => {
    let qr;
    for (const level of ['M', 'L']) {
      try { qr = qrcode(0, level); qr.addData(text); qr.make(); break; } catch { qr = null; }
    }
    if (!qr) return null;
    const n = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c},${r}h1v1h-1z`;
    return { n, d };
  }, [text]);
  if (!svg) return <div class="note danger">{L('This is too long for a QR code.', 'C’est trop long pour un code QR.')}</div>;
  return (
    <div class="qr" style={`width:${size}px;max-width:100%`}>
      <svg viewBox={`-2 -2 ${svg.n + 4} ${svg.n + 4}`} shape-rendering="crispEdges" role="img" aria-label={label || 'QR code'}>
        <rect x="-2" y="-2" width={svg.n + 4} height={svg.n + 4} fill="#fff" />
        <path d={svg.d} fill="#13261e" />
      </svg>
    </div>
  );
}

/* ---------------- QR scanner ---------------- */
async function decodeImageData(img) {
  const { default: jsQR } = await import('jsqr');
  const r = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
  return r ? r.data : null;
}

/** Camera scanner with a paste box and a photo fallback. onResult(text). */
export function Scanner({ onResult, hint }) {
  const video = useRef(null);
  const [error, setError] = useState('');
  const [paste, setPaste] = useState('');
  const done = useRef(false);
  useEffect(() => {
    let stream, raf, timer, detector = null, stopped = false;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const found = (text) => { if (!done.current && text) { done.current = true; onResult(text); } };
    (async () => {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('no-camera');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
        if (stopped) return;
        video.current.srcObject = stream;
        await video.current.play();
        if ('BarcodeDetector' in window) {
          try { const f = await window.BarcodeDetector.getSupportedFormats(); if (f.includes('qr_code')) detector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch {}
        }
        const tick = async () => {
          if (stopped || done.current) return;
          const v = video.current;
          if (v && v.readyState >= 2) {
            try {
              if (detector) {
                const codes = await detector.detect(v);
                if (codes.length) return found(codes[0].rawValue);
              } else {
                const w = Math.min(720, v.videoWidth), h = Math.round(v.videoHeight * w / v.videoWidth);
                canvas.width = w; canvas.height = h;
                ctx.drawImage(v, 0, 0, w, h);
                const text = await decodeImageData(ctx.getImageData(0, 0, w, h));
                if (text) return found(text);
              }
            } catch {}
          }
          timer = setTimeout(() => { raf = requestAnimationFrame(tick); }, detector ? 120 : 220);
        };
        tick();
      } catch (e) {
        setError(L('The camera is not available here. Paste the code or take a photo of it instead.', 'La caméra n’est pas disponible ici. Collez le code ou prenez-le en photo.'));
      }
    })();
    return () => { stopped = true; clearTimeout(timer); cancelAnimationFrame(raf); if (stream) stream.getTracks().forEach(t => t.stop()); };
  }, []);
  const fromPhoto = async (file) => {
    const bmp = await createImageBitmap(file);
    const w = Math.min(1600, bmp.width), h = Math.round(bmp.height * w / bmp.width);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.drawImage(bmp, 0, 0, w, h);
    const text = await decodeImageData(x.getImageData(0, 0, w, h));
    if (text) onResult(text); else toast(L('No QR code found in this photo.', 'Aucun code QR trouvé sur cette photo.'));
  };
  return (
    <div class="stack">
      {!error ? <div class="scanner"><video ref={video} playsInline muted /><div class="frame" /></div> : <div class="note warn"><IconAlert />{error}</div>}
      {hint && <p class="small muted center">{hint}</p>}
      <div class="row wrap">
        <label class="btn sm" style="position:relative;overflow:hidden">
          <IconUpload />{L('Photo of the code', 'Photo du code')}
          <input type="file" accept="image/*" style="position:absolute;inset:0;opacity:0" onChange={(e) => e.target.files[0] && fromPhoto(e.target.files[0])} />
        </label>
        <input class="input grow" style="min-height:38px" placeholder={L('Or paste the code or link', 'Ou collez le code ou le lien')} value={paste} onInput={(e) => setPaste(e.target.value)} />
        <button class="btn sm primary" disabled={!paste.trim()} onClick={() => onResult(paste.trim())}>{L('Use', 'Utiliser')}</button>
      </div>
    </div>
  );
}

export function ScanButton({ onResult, label, hint, title }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button class="btn" onClick={() => setOpen(true)}><IconScan />{label || L('Scan', 'Scanner')}</button>
      {open && <Modal title={title || L('Scan a QR code', 'Scanner un code QR')} onClose={() => setOpen(false)}><Scanner hint={hint} onResult={(t) => { setOpen(false); onResult(t); }} /></Modal>}
    </>
  );
}

/* ---------------- Plot drawing (SVG, works offline) ---------------- */
export function PlotShape({ geometry, size = 84, others = [], scale = false, north = false, stroke = 2, label }) {
  const out = useMemo(() => {
    if (!geometry) return null;
    const c = E.centroid(geometry);
    const P = E.projector(c);
    const all = [geometry].concat(others.map(o => o.geometry)).filter(Boolean);
    const pts = all.flatMap(g => E.allPositions(g)).map(P.fwd);
    if (!pts.length) return null;
    let minX = Math.min(...pts.map(p => p[0])), maxX = Math.max(...pts.map(p => p[0]));
    let minY = Math.min(...pts.map(p => p[1])), maxY = Math.max(...pts.map(p => p[1]));
    let w = maxX - minX, h = maxY - minY;
    const isPoint = geometry.type === 'Point' || geometry.type === 'MultiPoint';
    const pad = Math.max(w, h, isPoint ? 120 : 10) * 0.14;
    if (w < 60 && h < 60) { const m = 60; minX -= (m - w) / 2; maxX = minX + m; minY -= (m - h) / 2; maxY = minY + m; w = h = m; }
    const vb = [minX - pad, -(maxY + pad), maxX - minX + 2 * pad, maxY - minY + 2 * pad];
    const path = (g) => {
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : g.type === 'LineString' ? [[g.coordinates]] : [];
      return polys.map(rings => rings.map(r => 'M' + r.map(q => { const m = P.fwd(q); return m[0].toFixed(2) + ',' + (-m[1]).toFixed(2); }).join('L') + (g.type === 'LineString' ? '' : 'Z')).join('')).join('');
    };
    const dots = (g) => (g.type === 'Point' ? [g.coordinates] : g.type === 'MultiPoint' ? g.coordinates : []).map(P.fwd);
    const verts = geometry.type === 'Polygon' ? E.openRing(geometry.coordinates[0]).map(P.fwd) : [];
    const span = vb[2];
    let bar = null;
    if (scale) {
      const target = span / 4;
      const steps = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
      const len = steps.reduce((b, s) => (Math.abs(s - target) < Math.abs(b - target) ? s : b), 10);
      bar = { len, x: vb[0] + span * 0.06, y: vb[1] + vb[3] * 0.93 };
    }
    return { vb, main: path(geometry), others: others.map(o => ({ d: path(o.geometry), dots: dots(o.geometry), color: o.color })), dots: dots(geometry), verts, span, bar, isLine: geometry.type === 'LineString' };
  }, [geometry, others]);
  if (!out) return <div class="muted tiny center" style={`width:${size}px;height:${size}px;display:grid;place-items:center`}>{L('No location', 'Pas de position')}</div>;
  const u = out.span / 100;
  return (
    <svg viewBox={out.vb.join(' ')} width={size} height={size} role="img" aria-label={label || L('Plot outline', 'Contour de la parcelle')} style="overflow:visible">
      {out.others.map(o => <g><path d={o.d} fill={o.color || 'rgba(107,122,114,.12)'} stroke={o.color ? o.color : 'rgba(107,122,114,.6)'} stroke-width={u * 0.8} stroke-dasharray={`${u * 2} ${u * 1.5}`} fill-rule="evenodd" />{o.dots.map(p => <circle cx={p[0]} cy={-p[1]} r={u * 2.2} fill="rgba(107,122,114,.7)" />)}</g>)}
      <path d={out.main} fill={out.isLine ? 'none' : 'color-mix(in srgb, var(--brand) 18%, transparent)'} stroke="var(--brand)" stroke-width={u * stroke * 0.7} stroke-linejoin="round" fill-rule="evenodd" />
      {out.verts.length <= 40 && out.verts.map(p => <circle cx={p[0]} cy={-p[1]} r={u * 1.6} fill="var(--accent-2)" />)}
      {out.dots.map(p => <g><circle cx={p[0]} cy={-p[1]} r={u * 9} fill="color-mix(in srgb, var(--accent-2) 22%, transparent)" /><circle cx={p[0]} cy={-p[1]} r={u * 3.4} fill="var(--accent)" stroke="#fff" stroke-width={u * 1.2} /></g>)}
      {out.bar && <g font-size={u * 4.2} fill="currentColor" font-family="Inter Variable, sans-serif"><path d={`M${out.bar.x},${out.bar.y}h${out.bar.len}`} stroke="currentColor" stroke-width={u * 0.9} /><path d={`M${out.bar.x},${out.bar.y - u * 1.5}v${u * 3}M${out.bar.x + out.bar.len},${out.bar.y - u * 1.5}v${u * 3}`} stroke="currentColor" stroke-width={u * 0.9} /><text x={out.bar.x} y={out.bar.y - u * 2.6}>{out.bar.len} m</text></g>}
      {north && <g transform={`translate(${out.vb[0] + out.vb[2] * 0.92},${out.vb[1] + out.vb[3] * 0.1})`} fill="currentColor"><path d={`M0,${-u * 5} L${u * 2.6},${u * 3} L0,${u * 1.4} L${-u * 2.6},${u * 3}Z`} /><text y={u * 8.5} text-anchor="middle" font-size={u * 4} font-family="Inter Variable, sans-serif">N</text></g>}
    </svg>
  );
}

/* ---------------- Map (MapLibre, online only; falls back to the drawing) ---------------- */
let maplibrePromise = null;
function loadMaplibre() {
  if (!maplibrePromise) maplibrePromise = Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl.css')]).then(([m]) => m.default || m);
  return maplibrePromise;
}
const STYLE = 'https://tiles.openfreemap.org/styles/liberty';

/**
 * features: [{ geometry, color?, main? }]; track: [[lon,lat]...] live line; onPick([lon,lat]) for drawing;
 * me: [lon,lat] current position.
 */
export function MapView({ features = [], track, onPick, me, tall, fallback, focus }) {
  const box = useRef(null);
  const map = useRef(null);
  const [failed, setFailed] = useState(!navigator.onLine);
  const [loaded, setLoaded] = useState(false);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const fitted = useRef('');
  const data = useMemo(() => ({
    type: 'FeatureCollection',
    features: features.filter(f => f.geometry).map((f, i) => ({ type: 'Feature', properties: { color: f.color || '#1f5d45', main: f.main ? 1 : 0, i }, geometry: f.geometry }))
  }), [features]);
  useEffect(() => {
    if (failed) return;
    let cancelled = false;
    loadMaplibre().then((maplibregl) => {
      if (cancelled || !box.current) return;
      // Open straight on the plot (or the live position) instead of flying in from the whole world.
      const first = focus || (data.features.find(f => f.properties.main) || data.features[0] || {}).geometry;
      const view = { center: me || [-1, 7], zoom: me ? 17 : 4 };
      if (first) {
        try {
          const b = E.bbox(first.geometry || first);
          if (b[0] === b[2] && b[1] === b[3]) Object.assign(view, { center: [b[0], b[1]], zoom: 17 });
          else { delete view.center; delete view.zoom; view.bounds = [[b[0], b[1]], [b[2], b[3]]]; view.fitBoundsOptions = { padding: framePad(box.current), maxZoom: 17.5 }; }
        } catch {}
      }
      const m = new maplibregl.Map({ container: box.current, style: STYLE, ...view, attributionControl: { compact: true }, cooperativeGestures: !onPick && !tall });
      map.current = m;
      setLoaded(false);
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      m.on('error', (e) => { if (!m.loaded() && e && e.error && /fetch|Failed|style/i.test(String(e.error.message || e.error))) setFailed(true); });
      // Draw our layers as soon as the style is ready, without waiting for every tile.
      m.once('style.load', () => {
        if (cancelled) return;
        m.addSource('plots', { type: 'geojson', data });
        m.addSource('track', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        m.addSource('me', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        m.addLayer({ id: 'plots-fill', type: 'fill', source: 'plots', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['==', ['get', 'main'], 1], 0.28, 0.12] } });
        m.addLayer({ id: 'plots-line', type: 'line', source: 'plots', paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['==', ['get', 'main'], 1], 3, 1.5] } });
        m.addLayer({ id: 'plots-point', type: 'circle', source: 'plots', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 7, 'circle-color': '#b8562e', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
        m.addLayer({ id: 'track-line', type: 'line', source: 'track', paint: { 'line-color': '#e07a4f', 'line-width': 3, 'line-dasharray': [1.5, 1] } });
        m.addLayer({ id: 'track-pts', type: 'circle', source: 'track', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#e07a4f', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
        m.addLayer({ id: 'me', type: 'circle', source: 'me', paint: { 'circle-radius': 8, 'circle-color': '#2c5a86', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });
        m.on('click', (e) => { if (pickRef.current) pickRef.current([E.round6(e.lngLat.lng), E.round6(e.lngLat.lat)]); });
        setLoaded(true);
      });
    }).catch(() => setFailed(true));
    return () => { cancelled = true; if (map.current) { map.current.remove(); map.current = null; } };
  }, [failed]);
  useEffect(() => {
    const m = map.current;
    if (!m || !loaded || !m.getSource('plots')) return;
    m.getSource('plots').setData(data);
    const target = focus || data.features.find(f => f.properties.main) || data.features[0];
    // Re-frame only when the shape itself changes, so a re-render never undoes the user's panning.
    const key = target ? JSON.stringify(target.geometry || target) : '';
    if (target && !track && key !== fitted.current) { fitted.current = key; fit(m, target.geometry || target, false); }
  }, [data, loaded]);
  useEffect(() => {
    const m = map.current;
    if (!m || !loaded || !m.getSource('track')) return;
    const feats = [];
    if (track && track.length) {
      if (track.length > 1) feats.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: track } });
      track.forEach(p => feats.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } }));
    }
    m.getSource('track').setData({ type: 'FeatureCollection', features: feats });
    m.getSource('me').setData({ type: 'FeatureCollection', features: me ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: me } }] : [] });
    if (me && (!track || track.length < 2)) m.easeTo({ center: me, zoom: Math.max(m.getZoom(), 17) });
    else if (track && track.length >= 2) fit(m, { type: 'LineString', coordinates: track }, false);
  }, [track, me, loaded]);
  if (failed) {
    const main = features.find(f => f.main) || features[0];
    return (
      <div class={'map' + (tall ? ' tall' : '')} style="display:grid;place-items:center;padding:16px;color:var(--ink-2)">
        {fallback || (main && main.geometry ? <PlotShape geometry={main.geometry} others={features.filter(f => f !== main)} size={tall ? 420 : 300} scale north /> : null)}
        <div class="overlay"><span class="chip">{L('Offline drawing: the map needs a connection', 'Dessin hors ligne : la carte demande une connexion')}</span></div>
      </div>
    );
  }
  const main = features.find(f => f.main) || features[0];
  return (
    <div class={'map' + (tall ? ' tall' : '')}>
      {!loaded && main && main.geometry && <div style="position:absolute;inset:0;display:grid;place-items:center;color:var(--ink-2)"><PlotShape geometry={main.geometry} size={tall ? 380 : 260} /></div>}
      <div ref={box} style="position:absolute;inset:0" />
    </div>
  );
}
// Leave room around the plot so the forest, tracks and houses next to it show.
const framePad = (el) => Math.max(40, Math.round(Math.min(el.clientWidth, el.clientHeight) * 0.2));
function fit(m, geometry, animate = true) {
  try {
    const b = E.bbox(geometry);
    if (b[0] === b[2] && b[1] === b[3]) m.jumpTo({ center: [b[0], b[1]], zoom: 17 });
    else m.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: framePad(m.getContainer()), maxZoom: 17.5, animate });
  } catch {}
}

/* ---------------- Issues ---------------- */
export function IssueList({ issues, onFix, empty }) {
  if (!issues.length) return empty === undefined ? <div class="note ok"><IconCheck />{L('No problem found. Ready for the EU file.', 'Aucun problème. Prêt pour le fichier de l’UE.')}</div> : empty;
  const order = { error: 0, warning: 1, info: 2 };
  return (
    <ul class="issues">
      {issues.slice().sort((a, b) => order[a.level] - order[b.level]).map(i => (
        <li class={'issue ' + i.level}>
          <span class="lvl">{i.level === 'error' ? '!' : i.level === 'warning' ? '!' : 'i'}</span>
          <div class="msg">{describe(i)}</div>
          {i.fix && onFix && <button class="btn sm" onClick={() => onFix(i.fix, i)}><IconWand />{E.fixLabel(i.fix, state.lang)}</button>}
        </li>
      ))}
    </ul>
  );
}

export function Ring({ value, of }) {
  return <div class="ring" style={`--p:${Math.round(100 * value / of)}`}><span>{value}/{of}</span></div>;
}

export function StatusChip({ v }) {
  if (v.conflict) return <span class="chip accent"><span class="dot" />{L('Conflict', 'Conflit')}</span>;
  if (v.st.method === 'simulated') return <span class="chip info"><span class="dot" />{L('Training', 'Formation')}</span>;
  if (!v.st.geometry) return <span class="chip"><span class="dot" />{L('No location', 'Sans position')}</span>;
  if (v.errors) return <span class="chip danger"><span class="dot" />{v.errors} {L(v.errors > 1 ? 'errors' : 'error', v.errors > 1 ? 'erreurs' : 'erreur')}</span>;
  if (v.st.neighbours.some(n => n.status === 'disputed')) return <span class="chip warn"><span class="dot" />{L('Disputed', 'Contesté')}</span>;
  return <span class="chip ok"><span class="dot" />{L('Ready', 'Prête')}</span>;
}

export function Copy({ text, label }) {
  return <button class="btn sm" onClick={async () => { try { await navigator.clipboard.writeText(text); toast(L('Copied', 'Copié')); } catch { toast(L('Copy failed', 'Copie impossible')); } }}>{label || L('Copy', 'Copier')}</button>;
}

export function FileDrop({ onFiles, accept, title, sub, multiple = true }) {
  const [over, setOver] = useState(false);
  return (
    <label class={'drop' + (over ? ' over' : '')} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); onFiles(Array.from(e.dataTransfer.files)); }}>
      <input type="file" accept={accept} multiple={multiple} onChange={(e) => { onFiles(Array.from(e.target.files)); e.target.value = ''; }} />
      <IconUpload style="width:30px;height:30px;margin:0 auto;color:var(--brand)" />
      <div class="big">{title}</div>
      <div class="muted small">{sub}</div>
    </label>
  );
}

export const initials = (name) => (String(name || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('') || '?').toUpperCase();
export const short = (s, n = 12) => (s && s.length > n ? s.slice(0, n) + '…' : s || '');
export { IconInfo };
