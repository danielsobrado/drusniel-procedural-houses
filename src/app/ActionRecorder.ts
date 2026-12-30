import type { CameraView } from '../engine/view';
import type { Project } from './Project';

export const MAX_RECORDED_STEPS = 50;

export type StepKind = 'init' | 'update' | 'undo' | 'redo' | 'command' | 'error';

export interface RecordedStep {
  readonly index: number;
  readonly at: string;
  readonly elapsedMs: number;
  readonly kind: StepKind;
  readonly summary: string;
  readonly detail: Readonly<Record<string, unknown>>;
}

export interface ReproBundle {
  readonly format: 'drusniel-house-lab-repro-v1';
  readonly capturedAt: string;
  readonly generatorVersion: string;
  readonly url: string;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly userAgent: string;
  readonly camera: CameraView;
  readonly project: Project;
  readonly stepCount: number;
  readonly steps: readonly RecordedStep[];
}

function summarizeWallDiff(before: Project['walls'], after: Project['walls']): { readonly summary: string; readonly detail: Record<string, unknown> } {
  const parts: string[] = [];
  const detail: Record<string, unknown> = {};
  if (before.list !== after.list) {
    const prevById = new Map(before.list.map((w) => [w.id, w]));
    const nextById = new Map(after.list.map((w) => [w.id, w]));
    const added = after.list.filter((w) => !prevById.has(w.id));
    const removed = before.list.filter((w) => !nextById.has(w.id)).map((w) => w.id);
    const modified = after.list.filter((w) => {
      const prev = prevById.get(w.id);
      return prev && prev !== w;
    });
    if (added.length > 0) parts.push(`+wall(${added.map((w) => w.id).join(',')})`);
    if (removed.length > 0) parts.push(`-wall(${removed.join(',')})`);
    if (modified.length > 0) {
      const mods = modified.map((w) => {
        const prev = prevById.get(w.id)!;
        const what: string[] = [];
        if (prev.features !== w.features) what.push(`openings:${prev.features.length}->${w.features.length}`);
        if (prev.top !== w.top) what.push('top');
        if (prev.path !== w.path) what.push('path');
        if (prev.style !== w.style) what.push('style');
        return `${w.id}[${what.join(',') || 'changed'}]`;
      });
      parts.push(`wall(${mods.join('; ')})`);
    }
    detail.walls = {
      added: added.map((w) => ({ id: w.id, style: w.style, closed: w.path.closed, anchors: w.path.anchors, top: w.top, features: w.features })),
      removed,
      modified: modified.map((w) => ({ id: w.id, style: w.style, closed: w.path.closed, anchors: w.path.anchors, top: w.top, features: w.features }))
    };
  }
  if (before.paths !== after.paths) {
    parts.push(`paths:${before.paths.length}->${after.paths.length}`);
    detail.paths = after.paths;
  }
  if (before.terraces !== after.terraces) {
    parts.push(`terraces:${before.terraces.length}->${after.terraces.length}`);
    detail.terraces = after.terraces;
  }
  if (before.house !== after.house) {
    parts.push(`house:${String(after.house)}`);
    detail.wallsHouse = after.house;
  }
  if (before.next !== after.next) {
    parts.push('nextLook');
    detail.nextLook = after.next;
  }
  return { summary: parts.length > 0 ? `walls: ${parts.join(', ')}` : 'walls updated', detail };
}

function summarizeProjectDiff(before: Project, after: Project): { readonly summary: string; readonly detail: Record<string, unknown> } {
  const tags: string[] = [];
  const detail: Record<string, unknown> = {};
  if (before.mode !== after.mode) {
    tags.push(`mode ${before.mode}->${after.mode}`);
    detail.mode = { from: before.mode, to: after.mode };
  }
  if (before.preset !== after.preset) {
    tags.push(`preset ${after.preset}`);
    detail.preset = { from: before.preset, to: after.preset };
  }
  if (before.changes.seed !== after.changes.seed) {
    tags.push(`seed ${after.changes.seed ?? 'default'}`);
    detail.seed = { from: before.changes.seed, to: after.changes.seed };
  }
  if (before.edits !== after.edits) {
    tags.push('edits');
    detail.edits = after.edits;
  }
  if (before.changes !== after.changes) {
    tags.push('changes');
    detail.changes = after.changes;
  }
  if (before.reshape !== after.reshape) {
    tags.push('reshape');
    detail.reshape = after.reshape;
  }
  if (before.walls !== after.walls) {
    const w = summarizeWallDiff(before.walls, after.walls);
    tags.push(w.summary);
    Object.assign(detail, w.detail);
  }
  if (before.village !== after.village) {
    tags.push(`village(${after.village.people}#${after.village.seed})`);
    detail.village = after.village;
  }
  if (before.scene !== after.scene) {
    tags.push('scene');
    detail.scene = after.scene;
  }
  if (before.site !== after.site) {
    tags.push('site');
    detail.site = after.site;
  }
  return { summary: tags.length > 0 ? tags.join(' · ') : 'project updated', detail };
}

/**
 * Keeps the last 50 detailed user actions in memory so any visual or geometry bug
 * can be copied to the clipboard and turned directly into a deterministic regression test.
 */
export class ActionRecorder {
  private readonly buffer: RecordedStep[] = [];
  private readonly startedAt = Date.now();
  private nextIndex = 1;

  public constructor(private readonly limit = MAX_RECORDED_STEPS) {}

  public get steps(): readonly RecordedStep[] {
    return this.buffer;
  }

  public record(kind: StepKind, summary: string, detail: Readonly<Record<string, unknown>> = {}): RecordedStep {
    const now = Date.now();
    const entry: RecordedStep = {
      index: this.nextIndex++,
      at: new Date(now).toISOString(),
      elapsedMs: now - this.startedAt,
      kind,
      summary,
      detail: structuredClone(detail)
    };
    this.buffer.push(entry);
    if (this.buffer.length > this.limit) this.buffer.splice(0, this.buffer.length - this.limit);
    return entry;
  }

  public recordInit(project: Project): RecordedStep {
    return this.record('init', `start ${project.mode} (${project.preset})`, {
      mode: project.mode,
      preset: project.preset,
      seed: project.changes.seed ?? null,
      wallsCount: project.walls.list.length
    });
  }

  public recordProject(before: Project, after: Project, source: 'update' | 'undo' | 'redo' = 'update'): RecordedStep {
    const { summary, detail } = summarizeProjectDiff(before, after);
    return this.record(source, source === 'update' ? summary : `${source}: ${summary}`, detail);
  }

  public recordError(error: unknown): RecordedStep {
    const message = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : undefined;
    return this.record('error', message, { message, ...(stack ? { stack } : {}) });
  }

  public bundle(context: {
    readonly project: Project;
    readonly camera: CameraView;
    readonly generatorVersion: string;
    readonly url?: string;
    readonly viewport?: { readonly width: number; readonly height: number };
    readonly userAgent?: string;
  }): ReproBundle {
    return {
      format: 'drusniel-house-lab-repro-v1',
      capturedAt: new Date().toISOString(),
      generatorVersion: context.generatorVersion,
      url: context.url ?? (typeof window !== 'undefined' ? window.location.href : ''),
      viewport: context.viewport ?? (typeof window !== 'undefined' ? { width: window.innerWidth, height: window.innerHeight } : { width: 0, height: 0 }),
      userAgent: context.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : ''),
      camera: context.camera,
      project: structuredClone(context.project),
      stepCount: this.buffer.length,
      steps: structuredClone(this.buffer)
    };
  }
}
