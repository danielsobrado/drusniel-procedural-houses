import { App } from './app/App';
import { setHouseTextureBase } from './library/three/index';
import { escapeHtml } from './utils/html';
import './styles/base.css';
import './styles/layout.css';
import './styles/controls.css';
import './styles/tools.css';
import './styles/tome.css';

declare global {
  interface Window {
    houseLab?: App;
  }
}

const host = document.querySelector<HTMLElement>('#app') as HTMLElement;
const splash = document.querySelector<HTMLElement>('#boot-splash');
setHouseTextureBase(new URL('textures/', document.baseURI).href);

App.start(host).then(async (app) => {
  window.houseLab = app;
  // `npm run dev`, then open /?thumbnails to picture the library anew, or /?thumbnails=manor,tower for some.
  if (import.meta.env.DEV && window.location.search.startsWith('?thumbnails')) {
    const { renderThumbnails } = await import('./dev/renderThumbnails');
    await renderThumbnails(app, new URLSearchParams(window.location.search).get('thumbnails') ?? '');
  }
}, (error: unknown) => {
  console.error(error);
  host.innerHTML = `
    <section class="fatal"><h1>The Lab could not start</h1>
      <p>It needs a browser with WebGPU or WebGL 2.</p>
      <p><small>${escapeHtml(error instanceof Error ? error.message : String(error))}</small></p>
      <button class="button is-primary" type="button" onclick="location.reload()">Try again</button></section>`;
}).finally(() => {
  if (splash) splash.dataset.state = 'done';
});
