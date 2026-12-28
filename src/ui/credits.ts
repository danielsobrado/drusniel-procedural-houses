import { escapeHtml } from '../utils/html';

const CREDITS: readonly { readonly what: string; readonly who: string; readonly url: string; readonly licence: string }[] = [
  { what: 'Scanned walls, roofs, planks and cobbles', who: 'Poly Haven', url: 'https://polyhaven.com', licence: 'CC0' },
  { what: 'Scanned crag stone', who: 'ambientCG', url: 'https://ambientcg.com', licence: 'CC0' },
  { what: 'Music, die, knocks and tiles', who: 'made with ElevenLabs for Drusniel', url: 'https://elevenlabs.io', licence: 'not CC0' },
  { what: 'Gravel, leaves, chimes and swishes', who: 'OpenGameArt authors', url: 'https://opengameart.org', licence: 'CC0' },
  { what: 'Renderer', who: 'three.js', url: 'https://threejs.org', licence: 'MIT' },
  { what: 'Roof outlines', who: 'straight-skeleton', url: 'https://www.npmjs.com/package/straight-skeleton', licence: 'MIT' },
  { what: 'Outline cutting', who: 'polygon-clipping', url: 'https://github.com/mfogel/polygon-clipping', licence: 'MIT' }
];

export function creditsMarkup(): string {
  return `
    <p class="group-note">Every house is built in code by <a href="https://github.com/danielsobrado/drusniel-procedural-houses" target="_blank" rel="noopener">@drusniel/procedural-house</a>.</p>
    <ul class="credit-list">${CREDITS.map(({ what, who, url, licence }) => `
      <li>${escapeHtml(what)}: <a href="${url}" target="_blank" rel="noopener">${escapeHtml(who)}</a> <small>${escapeHtml(licence)}</small></li>`).join('')}</ul>`;
}
