import type { SoundSettings } from '../audio/Sounds';

const percent = (share: number): string => `${Math.round(share * 100)} %`;
const slider = (id: 'sounds' | 'music', label: string): string =>
  `<label class="sound-row"><span>${label}</span><input type="range" min="0" max="100" step="5" data-volume="${id}"><output></output></label>`;

/** Two volumes and one switch for both, in the menu. */
export class SoundMenu {
  private readonly mute: HTMLInputElement;

  public constructor(private readonly host: HTMLElement, private settings: SoundSettings, change: (settings: SoundSettings) => void) {
    host.innerHTML = `<label class="sound-row"><span>Sound on</span><input type="checkbox" class="switch" data-role="sound-on"></label>${slider('sounds', 'Sounds')}${slider('music', 'Music')}`;
    this.mute = host.querySelector('[data-role="sound-on"]') as HTMLInputElement;
    host.addEventListener('input', ({ target }) => {
      const input = target as HTMLInputElement;
      const volume = input.dataset.volume as 'sounds' | 'music' | undefined;
      this.settings = volume ? { ...this.settings, [volume]: Number(input.value) / 100 } : { ...this.settings, muted: !this.mute.checked };
      this.render();
      change(this.settings);
    });
    this.render();
  }

  private render(): void {
    const { settings } = this;
    this.mute.checked = !settings.muted;
    for (const input of this.host.querySelectorAll<HTMLInputElement>('[data-volume]')) {
      const share = settings[input.dataset.volume as 'sounds' | 'music'];
      input.value = String(Math.round(share * 100));
      input.disabled = settings.muted;
      (input.nextElementSibling as HTMLOutputElement).value = percent(share);
    }
  }
}
