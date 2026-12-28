import { CUES, SOUNDS, cueFiles, musicFile, type CueId, type Loudness, type MusicId } from './soundConfig';

/** Loudness is heard by its square. */
const heard = (share: number): number => share * share;
/** Seconds over which a volume follows its slider. */
const FOLLOW = 0.05;

interface Playing {
  readonly id: MusicId;
  readonly element: HTMLAudioElement;
  readonly gain: GainNode;
}

export interface SoundSettings extends Loudness {
  readonly muted: boolean;
}

/** Short sounds and one piece of music. Nothing is loaded, and nothing heard, before the page is first touched: browsers do not allow it earlier. */
export class Sounds {
  private context: AudioContext | null = null;
  private effects: GainNode | null = null;
  private music: GainNode | null = null;
  private readonly buffers = new Map<string, Promise<AudioBuffer | null>>();
  private readonly last = new Map<CueId, number>();
  private playing: Playing | null = null;
  private wanted: MusicId | null = null;
  /** What was played, the newest last: for tests. */
  public readonly heard: CueId[] = [];

  public constructor(private settings: SoundSettings, private readonly base: string = document.baseURI) {
    const wake = (): void => {
      window.removeEventListener('pointerup', wake, true);
      window.removeEventListener('keydown', wake, true);
      this.open();
    };
    window.addEventListener('pointerup', wake, true);
    window.addEventListener('keydown', wake, true);
    document.addEventListener('visibilitychange', () => this.rest());
  }

  /** The piece that is on, if any. */
  public get piece(): MusicId | null {
    return this.playing?.id ?? null;
  }

  public set(settings: SoundSettings): void {
    this.settings = settings;
    this.level();
    this.follow();
    this.fetchAll();
  }

  /** Stones that knock against each other: one or two clicks, a moment apart. Called on every frame, it makes a rattle. */
  public rattle(stones: number): void {
    const level = (): number => Math.min(1, 0.35 + stones * 0.08) * (0.55 + Math.random() * 0.45);
    const [first, second]: [CueId, CueId] = Math.random() < 0.6 ? ['brick', 'chip'] : ['chip', 'brick'];
    this.play(first, level());
    if (stones > 1) this.play(second, level() * 0.8, 0.015 + Math.random() * 0.03);
  }

  /** A house whose pieces find their places: the rattle of its stones and tiles, and wood knocking on wood. */
  public build({ stone = 0, mortar = 0, roof = 0, wood = 0, metal = 0 }: Partial<Record<string, number>>): void {
    if (stone + mortar > 0) this.rattle(stone + mortar);
    if (roof > 0) this.play('chip', Math.min(1, 0.4 + roof * 0.06));
    if (wood + metal > 0) this.play('beam', Math.min(1, 0.35 + wood * 0.03) * (0.6 + Math.random() * 0.4));
  }

  /** @param level Loudness of this one time, 0 to 1. @param later Seconds until it is heard. */
  public play(id: CueId, level = 1, later = 0): void {
    const { context, effects } = this;
    if (!context || !effects || this.settings.muted || this.settings.sounds === 0 || document.hidden) return;
    const now = performance.now();
    const { gain, gap, vary, skip = 0, length } = SOUNDS.cues[id];
    if (now - (this.last.get(id) ?? -Infinity) < gap) return;
    this.last.set(id, now);
    this.heard.push(id);
    this.heard.splice(0, this.heard.length - 100);
    const files = cueFiles(id);
    const file = files[Math.floor(Math.random() * files.length)];
    if (!file) return;
    void this.load(context, file).then((buffer) => {
      // One that took long to come belongs to nothing any more.
      if (!buffer || performance.now() - now > 400) return;
      const source = new AudioBufferSourceNode(context, { buffer, playbackRate: 1 + (Math.random() * 2 - 1) * vary });
      const volume = new GainNode(context, { gain: gain * level * (1 - Math.random() * 0.2) });
      if (length !== undefined) {
        // What is cut out of a longer recording fades, or its end would click.
        const from = context.currentTime + later;
        volume.gain.setValueAtTime(volume.gain.value, from + length * 0.4);
        volume.gain.linearRampToValueAtTime(0, from + length * 0.95);
      }
      source.connect(volume).connect(effects);
      source.onended = () => volume.disconnect();
      source.start(context.currentTime + later, skip, length);
    });
  }

  /** The music that belongs to what is on stage. The old piece gives way to it slowly. */
  public accompany(id: MusicId): void {
    this.wanted = id;
    this.follow();
  }

  private open(): void {
    if (this.context) return;
    try {
      this.context = new AudioContext({ latencyHint: 'interactive' });
    } catch {
      // Without a sound card the Lab works as before.
      return;
    }
    this.effects = new GainNode(this.context, { gain: 0 });
    this.music = new GainNode(this.context, { gain: 0 });
    this.effects.connect(this.context.destination);
    this.music.connect(this.context.destination);
    void this.context.resume();
    this.level();
    this.follow();
    this.fetchAll();
  }

  /** The short sounds are small, and one that comes late is of no use. */
  private fetchAll(): void {
    const { context, settings } = this;
    if (context && !settings.muted && settings.sounds > 0) for (const file of CUES.flatMap(cueFiles)) void this.load(context, file);
  }

  private level(): void {
    const { context, settings } = this;
    if (!context) return;
    this.effects?.gain.setTargetAtTime(settings.muted ? 0 : heard(settings.sounds), context.currentTime, FOLLOW);
    this.music?.gain.setTargetAtTime(settings.muted ? 0 : heard(settings.music), context.currentTime, FOLLOW);
  }

  /** Brings what plays in step with what should. Music nobody hears is not even loaded. */
  private follow(): void {
    if (!this.context) return;
    const id = this.settings.muted || this.settings.music === 0 ? null : this.wanted;
    if (id === (this.playing?.id ?? null)) return;
    this.leave();
    if (id) this.begin(id);
  }

  private begin(id: MusicId): void {
    const { context, music } = this;
    if (!context || !music) return;
    const element = new Audio(new URL(musicFile(id), this.base).href);
    const gain = new GainNode(context, { gain: 0 });
    context.createMediaElementSource(element).connect(gain).connect(music);
    const playing: Playing = { id, element, gain };
    this.playing = playing;
    element.addEventListener('playing', () => gain.gain.setTargetAtTime(SOUNDS.music[id].gain, context.currentTime, SOUNDS.fade / 3), { once: true });
    // A piece begins again before it ends, so that no gap is heard.
    element.addEventListener('timeupdate', () => {
      if (this.playing !== playing || !(element.duration - element.currentTime < SOUNDS.fade)) return;
      this.leave();
      this.begin(id);
    });
    if (!document.hidden) void element.play().catch(() => undefined);
  }

  private leave(): void {
    const { context, playing } = this;
    this.playing = null;
    if (!context || !playing) return;
    const { element, gain } = playing;
    gain.gain.cancelScheduledValues(context.currentTime);
    gain.gain.setTargetAtTime(0, context.currentTime, SOUNDS.fade / 3);
    window.setTimeout(() => {
      element.pause();
      element.removeAttribute('src');
      element.load();
      gain.disconnect();
    }, SOUNDS.fade * 1000);
  }

  /** A page in the background is silent. */
  private rest(): void {
    const element = this.playing?.element;
    if (document.hidden) {
      element?.pause();
      void this.context?.suspend();
    } else if (this.context) {
      void this.context.resume();
      void element?.play().catch(() => undefined);
    }
  }

  private load(context: AudioContext, file: string): Promise<AudioBuffer | null> {
    let buffer = this.buffers.get(file);
    if (!buffer) {
      buffer = fetch(new URL(file, this.base)).then(async (answer) => (answer.ok ? context.decodeAudioData(await answer.arrayBuffer()) : null)).catch(() => {
        // The next time may find the network again.
        this.buffers.delete(file);
        return null;
      });
      this.buffers.set(file, buffer);
    }
    return buffer;
  }
}
