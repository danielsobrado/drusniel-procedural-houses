import type { Project } from '../app/Project';
import type { DesignTags } from '../app/libraryTags';
import type { UiPreferences } from '../app/UiPreferences';
import tags from '../config/library.generated.json';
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
    <div class="tile-box"><button class="tile" type="button" data-preset="${id}" data-words="${escapeHtml(`${label} ${shelf} ${id}`.toLowerCase())}" title="${escapeHtml(label)}">
      <span class="tile-picture">${icon('house')}<img src="${THUMBNAILS}/${id}.webp" alt="" loading="lazy" decoding="async"></span>
      <span class="tile-label">${escapeHtml(shortLabel(label, shelf))}</span>
    </button><button class="tile-star" type="button" data-star="${id}" aria-pressed="false" aria-label="Favourite: ${escapeHtml(label)}">${icon('star')}</button></div>`;
}

const TAGS = tags as Readonly<Record<string, DesignTags>>;
const USES: Readonly<Record<string, string>> = { home: 'Home', hall: 'Hall', tavern: 'Tavern or inn', shop: 'Shop', bakery: 'Bakery', smithy: 'Smithy', workshop: 'Workshop', stable: 'Stable', store: 'Store', study: 'Study', nave: 'Church or temple', guard: 'Guard and walls', post: 'Outpost', ruin: 'Ruin' };
/** What else designs are filtered by. An empty value filters nothing. */
const FILTERS = [
  { id: 'use', label: 'Use', options: [['', 'Any use'], ...Object.entries(USES)], fits: (tag: DesignTags, value: string) => tag.use === value },
  { id: 'storeys', label: 'Storeys', options: [['', 'Any height'], ['1', '1 storey'], ['2', '2 storeys'], ['3', '3 storeys'], ['4', '4 or more']], fits: (tag: DesignTags, value: string) => (value === '4' ? tag.storeys >= 4 : tag.storeys === Number(value)) },
  { id: 'edit', label: 'What can be changed', options: [['', 'Any design'], ['pull', 'Walls can be pulled'], ['build', 'Can be built on to']], fits: (tag: DesignTags, value: string) => tag[value as 'pull' | 'build'] }
] as const;
const FAVOURITES = 'Favourites';
const RECENT = 'Recent';
const PRESETS = new Map(HOUSE_PRESETS.map((preset) => [preset.id, preset]));

/** Pictures of every design, by shelf, filtered in place. */
export class LibraryPanel {
  private readonly search: HTMLInputElement;
  private shelf: string | null = null;
  private shown: string | null = null;

  public constructor(private readonly host: HTMLElement, private readonly onPreset: (id: string) => void, private readonly preferences: UiPreferences) {
    const chip = (label: string): string => `<button class="chip" type="button" data-shelf="${escapeHtml(label)}">${escapeHtml(label)}</button>`;
    host.innerHTML = `
      <div class="panel-tools">
        <label class="search-field">${icon('search')}<input type="search" placeholder="Search ${HOUSE_PRESETS.length} designs" aria-label="Search designs" enterkeyhint="search"></label>
      </div>
      <div class="panel-scroll">
        <div class="chips tag-row" role="group" aria-label="Shelves">${chip(FAVOURITES)}${chip(RECENT)}${SHELVES.map(({ label }) => chip(label)).join('')}</div>
        <div class="library-filters">${FILTERS.map(({ id, label, options }) => `<select data-filter="${id}" aria-label="${label}">${options.map(([value, text]) => `<option value="${value}">${text}</option>`).join('')}</select>`).join('')}</div>
        <p class="library-count"><span data-role="count" role="status"></span><button type="button" data-clear hidden>Clear filters</button></p>
        ${[FAVOURITES, RECENT].map((label) => `<section class="tile-shelf is-own" data-of="${label}"><h3>${label}</h3><div class="tile-grid"></div></section>`).join('')}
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
    this.search.addEventListener('input', () => this.narrow());
    host.addEventListener('change', ({ target }) => { if ((target as HTMLElement).matches('[data-filter]')) this.narrow(); });
    host.addEventListener('click', (event) => this.handleClick(event));
    this.fillOwn();
    this.filter();
  }

  public render({ mode, preset, custom }: Project): void {
    const shown = mode === 'house' && !custom ? preset : null;
    if (shown === this.shown) return;
    if (this.preferences.recent.join() !== this.recent) this.keepingPlace(() => this.fillOwn());
    this.shown = shown;
    for (const element of this.tiles()) {
      const active = element.dataset.preset === shown;
      element.setAttribute('aria-pressed', String(active));
      if (active && element.offsetParent && !element.closest('.is-own')) element.scrollIntoView({ block: 'nearest' });
    }
  }

  private narrow(): void {
    this.filter();
    (this.host.querySelector('.panel-scroll') as HTMLElement).scrollTop = 0;
  }

  private recent = '';

  private tiles(): NodeListOf<HTMLElement> {
    return this.host.querySelectorAll<HTMLElement>('.tile');
  }

  /** The shelves of whoever works here: marked designs and those last taken. */
  private fillOwn(): void {
    this.recent = this.preferences.recent.join();
    for (const [label, ids] of [[FAVOURITES, [...this.preferences.favourites]], [RECENT, this.preferences.recent]] as const) {
      const presets = ids.flatMap((id) => PRESETS.get(id) ?? []);
      (this.host.querySelector(`[data-of="${label}"] .tile-grid`) as HTMLElement).innerHTML = presets.map((preset) => tile(preset, label)).join('');
    }
    for (const star of this.host.querySelectorAll<HTMLElement>('[data-star]')) star.setAttribute('aria-pressed', String(this.preferences.favourites.has(star.dataset.star as string)));
    for (const element of this.tiles()) element.setAttribute('aria-pressed', String(element.dataset.preset === this.shown));
    this.filter();
  }

  /** What grows or shrinks above does not move what one looks at. */
  private keepingPlace(work: () => void): void {
    const scroll = this.host.querySelector('.panel-scroll') as HTMLElement;
    const { scrollHeight, scrollTop } = scroll;
    work();
    if (scrollTop > 0) scroll.scrollTop = scrollTop + scroll.scrollHeight - scrollHeight;
  }

  private filter(): void {
    const chosen = FILTERS.map((filter) => ({ filter, value: (this.host.querySelector(`[data-filter="${filter.id}"]`) as HTMLSelectElement).value })).filter(({ value }) => value !== '');
    const words = this.search.value.trim().toLowerCase().split(/\s+/);
    const narrowed = chosen.length > 0 || words.some((word) => word !== '');
    let found = 0;
    for (const element of this.tiles()) {
      const tag = TAGS[element.dataset.preset as string] as DesignTags;
      (element.parentElement as HTMLElement).hidden = !words.every((word) => (element.dataset.words ?? '').includes(word)) || !chosen.every(({ filter, value }) => filter.fits(tag, value));
    }
    for (const section of this.host.querySelectorAll<HTMLElement>('.tile-shelf')) {
      section.hidden = (this.shelf !== null && section.dataset.of !== this.shelf) || section.querySelector('.tile-box:not([hidden])') === null;
      // They only repeat what stands on the shelves below.
      if (section.classList.contains('is-own') && this.shelf === null && narrowed) section.hidden = true;
      if (!section.hidden && (this.shelf !== null || !section.classList.contains('is-own'))) found += section.querySelectorAll('.tile-box:not([hidden])').length;
    }
    for (const chip of this.host.querySelectorAll<HTMLElement>('[data-shelf]')) chip.setAttribute('aria-pressed', String(chip.dataset.shelf === this.shelf));
    (this.host.querySelector('[data-role="empty"]') as HTMLElement).hidden = found > 0;
    (this.host.querySelector('[data-role="count"]') as HTMLElement).textContent = `${found} ${found === 1 ? 'design' : 'designs'}`;
    (this.host.querySelector('.library-count [data-clear]') as HTMLElement).hidden = !narrowed && this.shelf === null;
  }

  private handleClick(event: Event): void {
    const target = event.target as HTMLElement;
    const star = target.closest<HTMLElement>('[data-star]');
    if (star) {
      const id = star.dataset.star as string;
      this.preferences.flip('favourites', id);
      this.keepingPlace(() => this.fillOwn());
      if (!star.isConnected) this.host.querySelector<HTMLElement>(`[data-star="${id}"]`)?.focus();
      return;
    }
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
      for (const select of this.host.querySelectorAll<HTMLSelectElement>('[data-filter]')) select.value = '';
    } else {
      return;
    }
    this.narrow();
  }
}
