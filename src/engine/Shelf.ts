interface Kept {
  readonly bytes: number;
  dispose(): void;
}

/** Things that are not needed now but may be again, up to so many bytes. The one put away longest ago goes first. */
export class Shelf<T extends Kept> {
  private readonly kept = new Map<string, T>();
  private held = 0;

  public constructor(private readonly limit: number) {}

  public get bytes(): number {
    return this.held;
  }

  /** Hands a thing out: it is no longer the shelf's to dispose of. */
  public take(name: string): T | undefined {
    const thing = this.kept.get(name);
    if (thing) {
      this.kept.delete(name);
      this.held -= thing.bytes;
    }
    return thing;
  }

  public put(name: string, thing: T): void {
    this.take(name)?.dispose();
    this.kept.set(name, thing);
    this.held += thing.bytes;
    this.trim(this.limit);
  }

  public clear(): void {
    this.trim(0);
  }

  private trim(limit: number): void {
    for (const name of [...this.kept.keys()]) {
      if (this.held <= limit) return;
      this.take(name)?.dispose();
    }
  }
}
