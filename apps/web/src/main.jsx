import { render } from 'preact';
import '@fontsource-variable/inter';
import '@fontsource-variable/fraunces';
import './styles.css';
import { boot } from './state.js';
import { settle, handleLinks } from './router.js';
import { App, preload } from './App.jsx';

const el = document.getElementById('app');
const { route, leaving } = settle();
if (!leaving) {
  // The HTML already holds the public page. The app and QR links start from an empty screen instead.
  if (route.hash) el.textContent = '';
  document.documentElement.classList.remove('boot-app');
  handleLinks();
  const start = () => { render(<App />, el); boot(); };
  if (route.hash) start(); else preload(route).then(start, start);
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {}));
}
