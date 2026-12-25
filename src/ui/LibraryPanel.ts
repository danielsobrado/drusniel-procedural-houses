import type { Project } from '../app/Project';
import { HOUSE_PRESETS, type HousePreset } from '../library/presets';
import { escapeHtml } from '../utils/html';
import { icon } from './icons';

const THUMBNAILS = './thumbnails';

/** "Lumeshire · paladin empire" stands on the shelf "Lumeshire". */
function shelfOf(group: string): { label: string; note: string } {
  const [label = group, note = ''] = group.split(' · ');
  return { label: note.includes('goblin') ? 'Grukmar goblins' : note.includes('orc') ? 'Grukmar orcs' : label, note };
}

interface Shelf {
  readonly label: string;
  readonly note: string;
  readonly presets: HousePreset[];
}

function shelves(): Shelf[] {
  const found = new Map<string, Shelf>();
  for (const preset of HOUSE_PRESETS) {
    const { label, note } = shelfOf(preset.group);
    let shelf = found.get(label);
    if (!shelf) {
      shelf = { label, note, presets: [] };
      found.set(label, shelf);
    }
    shelf.presets.push(preset);
  }
  return [...found.values()];
}

const SHELVES = shelves();

/** The realm's name stands over the shelf, so the tile need not repeat it. */
function shortLabel(label: string, shelf: string): string {
  const [first = ''] = shelf.split(' ');
  const short = label.replace(new RegExp(`^${first.replace(/[^\p{L}]/gu, '.')}(?: (?:orc|goblin))?[ ·:-]+`, 'iu'), '');
  return short.charAt(0).toUpperCase() + short.slice(1);
}

function tile({ id, label }: HousePreset, shelf: string): string {
  return `
    <button class="tile" type="button" data-preset="${id}" data-words="${escapeHtml(`${label} ${shelf} ${id}`.toLowerCase())}" title="${escapeHtml(label)}">
      <span class="tile-picture">${icon('house')}<img src="${THUMBNAILS}/${id}.webp" alt="" loading="lazy" decoding="async"></span>
      <span class="tile-label">${escapeHtml(shortLabel(label, shelf))}</span>
    </button>`;
}

/** Pictures of every design, by shelf, filtered in place. */
export class LibraryPanel {
  private readonly search: HTMLInputElement;
  private shelf: string | null = null;
  private shown: string | null = null;

  public constructor(private readonly host: HTMLElement, private readonly onPreset: (id: string) => void) {
    host.innerHTML = `
      <div class="panel-tools">
        <label class="search-field">${icon('search')}<input type="search" placeholder="Search ${HOUSE_PRESETS.length} designs" aria-label="Search designs" enterkeyhint="search"></label>
      </div>
      <div class="panel-scroll">
        <div class="chips tag-row" role="group" aria-label="Shelves">${SHELVES.map(({ label }) => `<button class="chip" type="button" data-shelf="${escapeHtml(label)}">${escapeHtml(label)}</button>`).join('')}</div>
        ${SHELVES.map(({ label, note, presets }) => `
          <section class="tile-shelf" data-of="${escapeHtml(label)}">
            <h3>${escapeHtml(label)}</h3>${note ? `<p class="shelf-note">${escapeHtml(note.charAt(0).toUpperCase() + note.slice(1))}</p>` : ''}
            <div class="tile-grid">${presets.map((preset) => tile(preset, label)).join('')}</div>
          </section>`).join('')}
        <p class="empty-state" data-role="empty" hidden>Nothing here matches.<br><button class="button" type="button" data-clear>Clear search and filter</button></p>
      </div>`;
    this.search = host.querySelector('input') as HTMLInputElement;
    // A missing picture leaves the outline icon behind it.
    host.addEventListener('error', (event) => (event.target as HTMLElement).remove(), true);
    this.search.addEventListener('input', () => this.filter());
    host.addEventListener('click', (event) => this.handleClick(event));
    this.filter();
  }

  public render({ mode, preset, custom }: Project): void {
    const shown = mode === 'house' && !custom ? preset : null;
    if (shown === this.shown) return;
    this.shown = shown;
    for (const element of this.host.querySelectorAll<HTMLElement>('.tile')) {
      const active = element.dataset.preset === shown;
      element.setAttribute('aria-pressed', String(active));
      if (active && element.offsetParent) element.scrollIntoView({ block: 'nearest' });
    }
  }

  private filter(): void {
    const words = this.search.value.trim().toLowerCase().split(/\s+/);
    let found = false;
    for (const element of this.host.querySelectorAll<HTMLElement>('.tile')) {
      element.hidden = !words.every((word) => (element.dataset.words ?? '').includes(word));
    }
    for (const section of this.host.querySelectorAll<HTMLElement>('.tile-shelf')) {
      section.hidden = (this.shelf !== null && section.dataset.of !== this.shelf) || section.querySelector('.tile:not([hidden])') === null;
      found ||= !section.hidden;
    }
    for (const chip of this.host.querySelectorAll<HTMLElement>('[data-shelf]')) chip.setAttribute('aria-pressed', String(chip.dataset.shelf === this.shelf));
    (this.host.querySelector('[data-role="empty"]') as HTMLElement).hidden = found;
  }

  private handleClick(event: Event): void {
    const target = event.target as HTMLElement;
    const preset = target.closest<HTMLElement>('[data-preset]')?.dataset.preset;
    if (preset !== undefined) {
      this.onPreset(preset);
      return;
    }
    const shelf = target.closest<HTMLElement>('[data-shelf]')?.dataset.shelf;
    if (shelf !== undefined) {
      this.shelf = this.shelf === shelf ? null : shelf;
    } else if (target.closest('[data-clear]')) {
      this.search.value = '';
      this.shelf = null;
    } else {
      return;
    }
    this.filter();
    (this.host.querySelector('.panel-scroll') as HTMLElement).scrollTop = 0;
  }
}
