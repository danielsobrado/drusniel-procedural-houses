import { LAB, type TabId } from '../config/labConfig';
import type { StageStats, ViewInsets } from '../engine/view';
import { escapeHtml } from '../utils/html';
import { creditsMarkup } from './credits';
import { icon, type IconName } from './icons';
import { Sheet } from './Sheet';

/** Matches the compact layouts in layout.css. */
const COMPACT = '(max-width: 1023px), (max-height: 499px)';
const LOW = '(max-height: 499px) and (orientation: landscape)';

export type Panel = 'library' | TabId;
/** Walking is a way to look at a house or a village, so projects know nothing of it. */
export type ShownMode = 'house' | 'village' | 'walls' | 'walk';

interface Command {
  readonly id: string;
  readonly label: string;
  readonly icon: IconName;
  readonly title?: string;
}

const MODES: readonly { readonly id: ShownMode; readonly label: string; readonly icon: IconName; readonly title: string }[] = [
  { id: 'house', label: 'House', icon: 'house', title: 'One house' },
  { id: 'village', label: 'Village', icon: 'village', title: 'A village of one people' },
  { id: 'walls', label: 'Walls', icon: 'walls', title: 'Draw walls and carve them' },
  { id: 'walk', label: 'Walk', icon: 'walk', title: 'Walk round what is on stage' }
];

const TOOLS: readonly Command[] = [
  { id: 'reroll', label: 'Next seed', icon: 'dice', title: 'Next seed (R)' },
  { id: 'reset', label: 'Back to the design', icon: 'reset', title: 'Undo every change to this house' },
  { id: 'camera', label: 'Camera', icon: 'camera', title: 'Views and turntable' },
  { id: 'compare', label: 'Compare', icon: 'compare', title: 'Compare two versions (C)' }
];

const MENU: readonly (readonly Command[])[] = [
  [
    { id: 'share', label: 'Share a link', icon: 'link' },
    { id: 'snapshot', label: 'Save picture', icon: 'image' },
    { id: 'export', label: 'Export 3D model (GLB)', icon: 'cube' },
    { id: 'export-recipe', label: 'Export recipe for games (JSON)', icon: 'save' }
  ],
  [
    { id: 'open', label: 'Open project or recipe', icon: 'open' },
    { id: 'save', label: 'Save project', icon: 'save' },
    { id: 'restart', label: 'Start over', icon: 'reset' }
  ],
  [
    { id: 'help', label: 'Gestures and keys', icon: 'help' },
    { id: 'credits', label: 'Credits', icon: 'info' }
  ]
];

const VIEWS = ['front', 'right', 'back', 'left', 'top'] as const;

function required<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Missing UI element: ${selector}`);
  return element;
}

const iconButton = ({ id, label, icon: name, title }: Command): string =>
  `<button class="icon-button" type="button" data-command="${id}" aria-label="${label}" data-tip="${title ?? label}">${icon(name)}</button>`;
const menuRow = ({ id, label, icon: name }: Command): string =>
  `<button class="menu-row" type="button" data-command="${id}">${icon(name)}<span>${label}</span></button>`;
const tabButton = (id: Panel, label: string): string =>
  `<button class="tab" type="button" data-panel="${id}">${icon(id)}<span>${escapeHtml(label)}</span></button>`;

function dialog(id: string, title: string, body: string): string {
  return `
    <dialog class="dialog" data-dialog="${id}" aria-label="${title}">
      <header><h2>${title}</h2><button class="icon-button" type="button" data-close aria-label="Close">${icon('close')}</button></header>
      <div class="dialog-body">${body}</div>
    </dialog>`;
}

const helpMarkup = (): string => LAB.help.map(({ title, rows }) => `
  <h3>${escapeHtml(title)}</h3>
  <dl class="help-list">${rows.map(([action, input]) => `<div><dt>${escapeHtml(action)}</dt><dd>${escapeHtml(input)}</dd></div>`).join('')}</dl>`).join('');

/** The frame round the stage: bars, sheets, menus and messages. */
export class Shell {
  public readonly root: HTMLElement;
  public readonly viewport: HTMLElement;
  public readonly library: HTMLElement;
  public readonly inspector: HTMLElement;
  public readonly pad: HTMLElement;
  public readonly sound: HTMLElement;
  public readonly fileInput: HTMLInputElement;

  private readonly sheet: Sheet;
  private readonly compact = window.matchMedia(COMPACT);
  private readonly low = window.matchMedia(LOW);
  private readonly commands = new Map<string, () => void>();
  /** Hears when something went wrong and was said. */
  public onError: (() => void) | null = null;
  private toastTimer = 0;
  private panel: Panel | null = null;
  private tab: TabId = 'look';
  private tabListener: ((tab: TabId) => void) | null = null;

  public constructor(host: HTMLElement) {
    host.innerHTML = `
      <div class="app-shell">
        <header class="topbar">
          ${iconButton({ id: 'undo', label: 'Undo', icon: 'undo', title: 'Undo (Ctrl Z)' })}
          ${iconButton({ id: 'redo', label: 'Redo', icon: 'redo', title: 'Redo (Ctrl Shift Z)' })}
          <div class="segmented mode-switch" role="group" aria-label="What is on stage">
            ${MODES.map(({ id, label, icon: name, title }) => `<button type="button" data-mode="${id}" data-tip="${title}">${icon(name)}<span>${label}</span></button>`).join('')}
          </div>
          <button class="button wide-only" type="button" data-command="panels" data-tip="Every design and every setting">${icon('sliders')}<span>Library and settings</span></button>
          <button class="button wide-only" type="button" data-command="share" data-tip="Share a link">${icon('link')}<span>Share</span></button>
          <button class="button wide-only" type="button" data-command="export" data-tip="Export 3D model">${icon('cube')}<span>Export</span></button>
          <button class="icon-button" type="button" popovertarget="lab-menu" aria-label="Menu" data-tip="Menu">${icon('more')}</button>
        </header>
        <main class="viewport">
          <div class="stage-label"><strong data-role="name" aria-live="polite"></strong><p data-role="detail"></p></div>
          <div class="tool-rail" role="toolbar" aria-label="Tools">${TOOLS.map(iconButton).join('')}</div>
          <div class="stage-state" data-role="state" role="status" hidden><span data-role="state-label"></span><div class="stage-progress" aria-hidden="true"><i></i></div></div>
          <div class="stage-notice" data-role="notice" role="alert" hidden></div>
          <div class="walk-stick" aria-hidden="true"><span></span></div>
          <p class="walk-help">W A S D to walk · Shift to run · drag to look</p>
          <p class="performance-hud" data-role="performance"></p>
          <button class="repro-button" type="button" data-command="copy-repro" aria-label="Copy last 50 steps for bug report" data-tip="Copy last 50 steps & state for bug report">${icon('info')}<span>Repro</span></button>
        </main>
        <nav class="tabs" aria-label="Panels">${tabButton('library', 'Library')}${LAB.tabs.map(({ id, label }) => tabButton(id, label)).join('')}</nav>
        <aside class="sheet library-sheet" aria-label="Library"><button class="sheet-handle" type="button" aria-label="Resize panel"></button><div class="panel" data-role="library"></div></aside>
        <aside class="sheet inspector-sheet" aria-label="Settings"><button class="sheet-handle" type="button" aria-label="Resize panel"></button><div class="panel" data-role="inspector"></div></aside>
        <div class="popover menu" id="lab-menu" popover>${MENU.map((rows) => `<div class="menu-section">${rows.map(menuRow).join('')}</div>`).join('')}<div class="menu-section" data-role="sound"></div></div>
        <div class="popover camera-menu" id="camera-menu" popover>
          <div class="menu-section">${menuRow({ id: 'frame', label: 'Frame the scene', icon: 'frame' })}${menuRow({ id: 'turntable', label: 'Turntable', icon: 'turntable' })}</div>
          <div class="menu-section view-grid">${VIEWS.map((id) => `<button class="chip" type="button" data-view="${id}">${id.charAt(0).toUpperCase()}${id.slice(1)}</button>`).join('')}</div>
        </div>
        ${dialog('help', 'Gestures and keys', helpMarkup())}
        ${dialog('credits', 'Credits', creditsMarkup())}
        <p class="toast" data-role="toast" role="status"></p>
        <input class="visually-hidden" type="file" accept=".json,application/json" tabindex="-1" aria-hidden="true">
      </div>`;
    this.root = required(host, '.app-shell');
    this.viewport = required(host, '.viewport');
    this.library = this.role('library');
    this.inspector = this.role('inspector');
    this.sound = this.role('sound');
    this.pad = required(host, '.walk-stick');
    this.fileInput = required(host, 'input[type="file"]');
    this.sheet = new Sheet(this.root, host.querySelectorAll<HTMLElement>('.sheet-handle'), () => this.openPanel(null));
    this.root.addEventListener('click', (event) => this.handleClick(event));
    this.compact.addEventListener('change', () => {
      this.placeTools();
      this.openPanel(null);
    });
    this.placeTools();
    this.openPanel(null);
  }

  /** The tools are part of the dock where it is wide enough, and stand beside the scene where it is not. */
  private readonly steps = Object.assign(document.createElement('div'), { className: 'steps' });

  private placeTools(): void {
    const rail = required<HTMLElement>(this.root, '.tool-rail');
    const modes = required<HTMLElement>(this.root, '.mode-switch');
    const steps = [...this.root.querySelectorAll<HTMLElement>('[data-command="undo"], [data-command="redo"]')];
    if (this.compact.matches) {
      this.viewport.append(rail);
      modes.before(...steps);
    } else {
      modes.after(rail);
      this.steps.append(...steps);
      this.viewport.append(this.steps);
    }
  }

  public onCommand(command: string, callback: () => void): void {
    this.commands.set(command, callback);
  }

  /** Clicks on `[data-<name>]` buttons, with the attribute's value. */
  public onPick(name: 'mode' | 'view', callback: (value: string) => void): void {
    this.root.addEventListener('click', ({ target }) => {
      const value = (target as HTMLElement).closest<HTMLElement>(`[data-${name}]`)?.dataset[name];
      if (value !== undefined) callback(value);
    });
  }

  public onTab(callback: (tab: TabId) => void): void {
    this.tabListener = callback;
  }

  /** Reports how much of the stage the bars and sheets cover, whenever that changes. */
  public onInsets(callback: (insets: ViewInsets) => void): void {
    const report = (): void => callback(this.insets());
    const observer = new ResizeObserver(report);
    for (const element of this.root.querySelectorAll('.viewport, .topbar, .tabs, .sheet, .paint-bar, .wall-bar, .quick-bar')) observer.observe(element);
    report();
  }

  /** On wide screens both panels stay in view and only the tab changes. */
  public openPanel(panel: Panel | null): void {
    if (this.panel === null) this.sheet.set('half');
    this.panel = panel;
    if (panel !== null && panel !== 'library' && panel !== this.tab) {
      this.tab = panel;
      this.tabListener?.(panel);
    }
    this.root.dataset.open = panel === null ? 'none' : panel === 'library' ? 'library' : 'inspector';
    this.markTabs();
  }

  public setMode(mode: ShownMode): void {
    this.root.dataset.onStage = mode;
    this.press('mode', mode);
  }

  /** Hides tabs that hold nothing for what is on stage. */
  public setTabs(available: ReadonlySet<TabId>): void {
    for (const { id } of LAB.tabs) required<HTMLElement>(this.root, `[data-panel="${id}"]`).hidden = !available.has(id);
    if (available.has(this.tab)) return;
    const open = this.panel !== null && this.panel !== 'library';
    this.tab = 'look';
    this.tabListener?.('look');
    if (open) this.panel = 'look';
    this.markTabs();
  }

  /** Says what is still on its way, or null when the scene is ready. When `progress` (0..1) is given, shows an immediate progress bar. */
  public setBusy(state: string | null, progress?: number): void {
    this.root.classList.toggle('is-busy', state !== null);
    this.root.setAttribute('aria-busy', String(state !== null));
    const box = this.role('state');
    const label = this.role('state-label');
    box.hidden = state === null;
    const hasProgress = progress !== undefined && Number.isFinite(progress);
    box.classList.toggle('has-progress', hasProgress);
    if (hasProgress) box.style.setProperty('--progress', `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%`);
    else box.style.removeProperty('--progress');
    if (state !== null && label.textContent !== state) label.textContent = state;
  }

  /** A message that stays until it is closed, with one thing to do about it. Null takes it away. */
  public notice(message: string | null, action?: { readonly label: string; readonly command: string }): void {
    const notice = this.role('notice');
    notice.hidden = message === null;
    notice.innerHTML = message === null ? '' : `<p>${escapeHtml(message)}</p>${action ? `<button class="button is-primary" type="button" data-command="${action.command}">${escapeHtml(action.label)}</button>` : ''}<button class="icon-button" type="button" data-command="notice-close" aria-label="Close">${icon('close')}</button>`;
  }

  /** On wide screens the library and the settings can make room for the stage. */
  public setPanels(shown: boolean): void {
    this.root.dataset.panels = shown ? 'shown' : 'hidden';
    this.setPressed('panels', shown);
  }

  public setPainting(painting: boolean): void {
    this.root.classList.toggle('is-painting', painting);
  }

  public setPressed(command: string, pressed: boolean): void {
    for (const button of this.root.querySelectorAll(`[data-command="${command}"]`)) button.setAttribute('aria-pressed', String(pressed));
  }

  public setEnabled(command: string, enabled: boolean): void {
    for (const button of this.root.querySelectorAll<HTMLButtonElement>(`[data-command="${command}"]`)) button.disabled = !enabled;
  }

  public toggleCameraMenu(): void {
    required<HTMLElement>(this.root, '#camera-menu').togglePopover();
  }

  public showDialog(id: 'help' | 'credits'): void {
    required<HTMLDialogElement>(this.root, `[data-dialog="${id}"]`).showModal();
  }

  public setStats({ fps, drawCalls, triangles }: StageStats): void {
    this.role('performance').textContent = `${Math.round(fps)} FPS · ${drawCalls} calls · ${triangles.toLocaleString('en')} tris drawn`;
  }

  public setLabel(name: string, detail: string): void {
    this.role('name').textContent = name;
    this.role('detail').textContent = detail;
  }

  public toast(message: string, kind: 'info' | 'error' = 'info'): void {
    window.clearTimeout(this.toastTimer);
    const toast = this.role('toast');
    toast.textContent = message;
    toast.dataset.kind = kind;
    if (kind === 'error') this.onError?.();
    toast.classList.add('is-visible');
    this.toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), kind === 'error' ? 6000 : 3000);
  }

  private role(name: string): HTMLElement {
    return required<HTMLElement>(this.root, `[data-role="${name}"]`);
  }

  private press(name: 'mode', value: string): void {
    for (const button of this.root.querySelectorAll<HTMLElement>(`[data-${name}]`)) button.setAttribute('aria-pressed', String(button.dataset[name] === value));
  }

  private markTabs(): void {
    const shown = this.compact.matches ? this.panel : this.tab;
    for (const tab of this.root.querySelectorAll<HTMLElement>('[data-panel]')) tab.setAttribute('aria-pressed', String(tab.dataset.panel === shown));
  }

  private handleClick(event: Event): void {
    const target = event.target as HTMLElement;
    const panel = target.closest<HTMLElement>('[data-panel]')?.dataset.panel as Panel | undefined;
    if (panel !== undefined) {
      this.openPanel(this.compact.matches && panel === this.panel ? null : panel);
      return;
    }
    const shown = target.closest<HTMLDialogElement>('[data-dialog]');
    if (shown && (target === shown || target.closest('[data-close]'))) {
      shown.close();
      return;
    }
    const command = target.closest<HTMLElement>('[data-command]')?.dataset.command;
    if (command === undefined) return;
    target.closest<HTMLElement>('.menu')?.hidePopover();
    this.commands.get(command)?.();
  }

  private insets(): ViewInsets {
    const size = (selector: string): DOMRect => required<HTMLElement>(this.root, selector).getBoundingClientRect();
    const paint = Math.max(...[...this.root.querySelectorAll('.paint-bar, .wall-bar, .quick-bar')].map((bar) => bar.getBoundingClientRect().height), 0);
    if (!this.compact.matches) return { top: 0, right: size('.inspector-sheet').width, bottom: size('.topbar').height + paint, left: size('.library-sheet').width };
    const tabs = size('.tabs');
    const { open } = this.root.dataset;
    const sheet = open === 'none' ? undefined : size(`.${open}-sheet`);
    const top = size('.topbar').height;
    return this.low.matches
      ? { top, right: sheet?.width ?? 0, bottom: paint, left: tabs.width }
      : { top, right: 0, bottom: Math.max(tabs.height + paint, sheet?.height ?? 0), left: 0 };
  }
}
