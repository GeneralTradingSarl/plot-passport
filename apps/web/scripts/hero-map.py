"""Draws the home page map: real OpenStreetMap data (OpenFreeMap tiles) near Soubre,
Cote d'Ivoire, with the plots from hero-plots.mjs on top. Writes src/assets/hero-map.webp.

Not part of the build. Run it again only to change the picture:
    npm install            (from the repository root, for maplibre-gl)
    pip install playwright pillow && playwright install chromium
    python apps/web/scripts/hero-map.py
"""
import json, subprocess, time
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
ML = ROOT / 'node_modules' / 'maplibre-gl' / 'dist'
OUT = HERE.parent / 'src' / 'assets' / 'hero-map.webp'

SITE = (-6.6238, 5.8053)                       # engine SOUBRE: south-west corner of demo block A
CENTER = [SITE[0] + 120 / 110600, SITE[1] + 75 / 110600]
ZOOM, WIDTH, HEIGHT, SCALE = 15.9, 600, 612, 2

# Calmer colours than the stock style, close to the site's palette. Labels and icons are hidden.
PAINT = {
    'background': {'background-color': '#eef0e4'},
    'landcover_wood': {'fill-color': '#b9d3a0', 'fill-opacity': 0.9},
    'landcover_grass': {'fill-color': '#d6e5c2', 'fill-opacity': 0.7},
    'park': {'fill-color': '#cfe0bd'},
    'water': {'fill-color': '#9cc4e2'},
    'waterway_river': {'line-color': '#7fb0d6', 'line-width': 3.2},
    'waterway_other': {'line-color': '#7fb0d6', 'line-width': 2.4},
    'landuse_residential': {'fill-color': '#e9e2d3', 'fill-opacity': 0.6},
    'building': {'fill-color': '#d9cfbd'},
    'building-3d': {'fill-extrusion-color': '#d9cfbd', 'fill-extrusion-opacity': 0.9},
    'road_service_track_casing': {'line-color': '#d7d0c1'},
    'road_minor_casing': {'line-color': '#d7d0c1'},
}

SETUP = """async ({ center, zoom, scale, paint, plots }) => {
  const map = new maplibregl.Map({ container: 'm', style: 'https://tiles.openfreemap.org/styles/liberty',
    center, zoom, pixelRatio: scale, attributionControl: false, fadeDuration: 0, interactive: false, preserveDrawingBuffer: true });
  window.map = map;
  await new Promise(r => map.once('load', r));
  for (const l of map.getStyle().layers) {
    if (l.type === 'symbol') map.setLayoutProperty(l.id, 'visibility', 'none');
    for (const [k, v] of Object.entries(paint[l.id] || {})) map.setPaintProperty(l.id, k, v);
  }
  const corners = { type: 'FeatureCollection', features: plots.features.filter(f => f.properties.role === 'main')
    .flatMap(f => f.geometry.coordinates[0].slice(0, -1).map(c => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } }))) };
  map.addSource('plots', { type: 'geojson', data: plots });
  map.addSource('corners', { type: 'geojson', data: corners });
  const main = ['==', ['get', 'role'], 'main'];
  map.addLayer({ id: 'plots-fill', type: 'fill', source: 'plots', paint: { 'fill-color': ['case', main, '#1f5d45', '#2f7a5b'],
    'fill-opacity': ['match', ['get', 'role'], 'main', 0.42, 'cosigned', 0.2, 'neighbour', 0.09, 0.05] } });
  map.addLayer({ id: 'plots-halo', type: 'line', source: 'plots', layout: { 'line-join': 'round' },
    paint: { 'line-color': '#ffffff', 'line-opacity': 0.8, 'line-width': ['case', main, 6, 3] } });
  map.addLayer({ id: 'plots-line', type: 'line', source: 'plots', layout: { 'line-join': 'round' },
    paint: { 'line-color': ['case', main, '#1f5d45', '#3d7d62'], 'line-width': ['case', main, 3, 1.3],
      'line-opacity': ['match', ['get', 'role'], 'main', 1, 'other', 0.5, 0.8] } });
  map.addLayer({ id: 'corners', type: 'circle', source: 'corners',
    paint: { 'circle-radius': 5.5, 'circle-color': '#e07a4f', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } });
  await new Promise(r => map.once('idle', r));
}"""

plots = json.loads(subprocess.run(['node', str(HERE / 'hero-plots.mjs')], capture_output=True, text=True, check=True).stdout)
png = OUT.with_suffix('.png')
OUT.parent.mkdir(parents=True, exist_ok=True)
with sync_playwright() as p:
    browser = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width': WIDTH, 'height': HEIGHT}, device_scale_factor=SCALE)
    page.set_content('<!doctype html><style>html,body,#m{margin:0;width:100%;height:100%;background:#eef0e4}</style><div id="m"></div>')
    page.add_script_tag(path=str(ML / 'maplibre-gl.js'))
    page.evaluate(SETUP, {'center': CENTER, 'zoom': ZOOM, 'scale': SCALE, 'paint': PAINT, 'plots': plots})
    time.sleep(1.5)
    page.evaluate("() => new Promise(r => map.areTilesLoaded() ? r() : map.once('idle', r))")
    page.screenshot(path=str(png))
    browser.close()
Image.open(png).convert('RGB').save(OUT, 'WEBP', quality=84, method=6)
png.unlink()
print(OUT, OUT.stat().st_size // 1024, 'KB')
