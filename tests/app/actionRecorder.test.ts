import { describe, expect, it } from 'vitest';
import { ActionRecorder, MAX_RECORDED_STEPS } from '../../src/app/ActionRecorder';
import { startProject } from '../../src/app/Project';
import { drawWall, openWall, raiseWall, type Wall } from '../../src/library/walls/index';

describe('ActionRecorder', () => {
  it('keeps only the last 50 steps in memory with monotonic indices', () => {
    const recorder = new ActionRecorder();
    for (let i = 0; i < MAX_RECORDED_STEPS + 15; i += 1) {
      recorder.record('command', `step-${i}`, { i });
    }
    expect(recorder.steps).toHaveLength(MAX_RECORDED_STEPS);
    expect(recorder.steps[0]!.index).toBe(16);
    expect(recorder.steps.at(-1)!.index).toBe(MAX_RECORDED_STEPS + 15);
  });

  it('captures detailed wall and house diffs and exports a self-contained repro bundle', () => {
    const recorder = new ActionRecorder();
    const base = startProject();
    recorder.recordInit(base);

    const wall = drawWall([{ x: -5, z: 0 }, { x: 5, z: 0 }], { id: 'wall-test', shape: 'line' }) as Wall;
    const withWall = { ...base, mode: 'walls' as const, walls: { ...base.walls, list: [wall] } };
    const step1 = recorder.recordProject(base, withWall, 'update');
    expect(step1.summary).toContain('mode house->walls');
    expect(step1.summary).toContain('+wall(wall-test)');

    const carved = openWall(raiseWall(wall, { x: 0, z: 0 }, 1.2), { x: 0, z: 0 }, { kind: 'arch', profile: 'flat' });
    const withCarved = { ...withWall, walls: { ...withWall.walls, list: [carved] } };
    const step2 = recorder.recordProject(withWall, withCarved, 'update');
    expect(step2.summary).toContain('openings:0->1');
    expect(step2.summary).toContain('top');

    const bundle = recorder.bundle({
      project: withCarved,
      camera: { position: [0, 5, 10], target: [0, 1, 0] },
      generatorVersion: 'test-v1',
      url: 'https://example.test/',
      viewport: { width: 1280, height: 720 },
      userAgent: 'vitest'
    });
    expect(bundle.format).toBe('drusniel-house-lab-repro-v1');
    expect(bundle.stepCount).toBe(3);
    expect(bundle.project.walls.list[0]!.features).toHaveLength(1);
    expect(JSON.parse(JSON.stringify(bundle))).toEqual(bundle);
  });
});
