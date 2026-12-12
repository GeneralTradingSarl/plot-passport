import { render } from 'preact';
import '@fontsource-variable/inter';
import '@fontsource-variable/fraunces';
import './styles.css';
import { boot } from './state.js';
import { App } from './App.jsx';

render(<App />, document.getElementById('app'));
boot();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
