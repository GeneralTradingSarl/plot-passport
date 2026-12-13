"""Draws the share pictures (1200 x 630) shown when a link to the site is posted:
public/og-en.jpg and public/og-fr.jpg, from the home page map (src/assets/hero-map.webp).

Not part of the build. Run it again only to change the pictures:
    pip install playwright pillow && playwright install chromium
    python apps/web/scripts/og-image.py
"""
import base64, io
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image

HERE = Path(__file__).resolve().parent
WEB = HERE.parent
FONTS = WEB.parents[1] / 'node_modules' / '@fontsource-variable'
MAP = WEB / 'src' / 'assets' / 'hero-map.webp'

TEXT = {
    'en': {
        'eyebrow': 'EU deforestation rules · free and open source',
        'title': 'The plot record farmers keep, and the EU accepts.',
        'points': ['Maps plots with no network', 'Neighbours co-sign the boundary', '43 EU checks before you file'],
        'place': 'Soubré, Côte d’Ivoire',
    },
    'fr': {
        'eyebrow': 'Règles UE sur la déforestation · gratuit',
        'title': 'Le dossier de parcelle que le paysan garde, et que l’UE accepte.',
        'points': ['Cartographie sans réseau', 'Les voisins co-signent la limite', '43 contrôles UE avant le dépôt'],
        'place': 'Soubré, Côte d’Ivoire',
    },
}

def data_url(path, mime):
    return f'data:{mime};base64,' + base64.b64encode(Path(path).read_bytes()).decode()

def map_png():
    im = Image.open(MAP).convert('RGB')
    buf = io.BytesIO()
    im.save(buf, 'PNG')
    return 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode()

LOGO = '''<svg viewBox="0 0 64 64" width="44" height="44"><rect width="64" height="64" rx="14" fill="#1F5D45"/>
<polygon points="13.4,26.9 28.8,14.1 51.2,18.6 48.6,38.4 35.8,51.2 17.3,45.4" fill="#F6F3EC"/>''' + ''.join(
    f'<circle cx="{x}" cy="{y}" r="2.8" fill="#E07A4F"/>' for x, y in [(13.4, 26.9), (28.8, 14.1), (51.2, 18.6), (48.6, 38.4), (35.8, 51.2), (17.3, 45.4)]) + '</svg>'
PIN = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#e07a4f" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>'
TICK = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#5fbf92" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'

def html(t, mapurl):
    fr = data_url(FONTS / 'fraunces' / 'files' / 'fraunces-latin-wght-normal.woff2', 'font/woff2')
    it = data_url(FONTS / 'inter' / 'files' / 'inter-latin-wght-normal.woff2', 'font/woff2')
    points = ''.join(f'<li>{TICK}<span>{p}</span></li>' for p in t['points'])
    return f'''<!doctype html><html><head><meta charset="utf-8"><style>
@font-face {{ font-family: Fraunces; src: url({fr}) format('woff2'); font-weight: 100 900; }}
@font-face {{ font-family: Inter; src: url({it}) format('woff2'); font-weight: 100 900; }}
* {{ box-sizing: border-box; margin: 0; padding: 0; }}
body {{ width: 1200px; height: 630px; overflow: hidden; background: #0d1411; color: #e8efe9; font-family: Inter, sans-serif;
  background-image: radial-gradient(90% 120% at 0% 0%, #17362a 0%, #0d1411 60%); }}
.left {{ position: absolute; left: 64px; top: 56px; width: 560px; bottom: 56px; display: flex; flex-direction: column; }}
.brand {{ display: flex; align-items: center; gap: 14px; font-family: Fraunces, serif; font-size: 30px; font-weight: 600; letter-spacing: -0.01em; }}
.eyebrow {{ margin-top: 40px; font-size: 15px; font-weight: 650; letter-spacing: 0.13em; text-transform: uppercase; color: #e07a4f; }}
h1 {{ margin-top: 16px; font-family: Fraunces, serif; font-weight: 520; font-size: 54px; line-height: 1.04; letter-spacing: -0.02em; }}
ul {{ list-style: none; margin-top: auto; display: grid; gap: 11px; font-size: 21px; color: #c5d3c9; }}
li {{ display: flex; align-items: center; gap: 12px; }}
.map {{ position: absolute; right: 48px; top: 48px; width: 500px; height: 534px; border-radius: 26px; overflow: hidden;
  box-shadow: 0 24px 60px rgba(0,0,0,.45), 0 0 0 1px rgba(255,255,255,.08); }}
.map img {{ width: 100%; height: 100%; object-fit: cover; object-position: 44% 46%; display: block; }}
.pill {{ position: absolute; left: 18px; top: 18px; display: flex; align-items: center; gap: 7px; padding: 8px 14px; border-radius: 999px;
  background: rgba(255,255,255,.88); color: #26332c; font-size: 16px; font-weight: 600; }}
.credit {{ position: absolute; right: 0; bottom: 0; padding: 4px 10px; font-size: 12px; color: #4a524c; background: rgba(255,255,255,.75); border-top-left-radius: 10px; }}
</style></head><body>
<div class="left">
  <div class="brand">{LOGO}Plot Passport</div>
  <div class="eyebrow">{t['eyebrow']}</div>
  <h1>{t['title']}</h1>
  <ul>{points}</ul>
</div>
<div class="map"><img src="{mapurl}"><div class="pill">{PIN}{t['place']}</div><div class="credit">© OpenStreetMap · OpenMapTiles · OpenFreeMap</div></div>
</body></html>'''

mapurl = map_png()
with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={'width': 1200, 'height': 630}, device_scale_factor=1)
    for lang, t in TEXT.items():
        page.set_content(html(t, mapurl))
        page.evaluate('document.fonts.ready')
        page.wait_for_timeout(300)
        png = page.screenshot(type='png')
        out = WEB / 'public' / f'og-{lang}.jpg'
        Image.open(io.BytesIO(png)).convert('RGB').save(out, 'JPEG', quality=88, optimize=True, progressive=True)
        print(out, out.stat().st_size // 1024, 'KB')
    browser.close()
