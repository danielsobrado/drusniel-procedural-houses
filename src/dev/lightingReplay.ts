import type { App } from '../app/App';
import { intoFrame, outOfFrame } from '../engine/walkGround';
import { lightIndex } from '../library/interior/lightIndex';
import { solveRoom } from '../engine/lighting/solveRoom';

export function boxControl() {
  const plane = lightIndex([
    { slot: 'stone', positions: new Float32Array([0, 0, -2, 0, 3, -2, 0, 3, 2, 0, 0, 2]), indices: new Uint16Array([0, 1, 2, 0, 2, 3]) }
  ]);
  const blocked = plane.firstHit([-1, 1, 0], [1, 1, 0]);
  const solve = (weight: number) =>
    solveRoom(
      {
        positions: new Float32Array(6),
        normals: new Float32Array([0, 1, 0, 0, -1, 0]),
        diffuse: new Float32Array([0.8, 0.2, 0.1, 1, 1, 1]),
        starts: new Uint32Array([0, 0, 1]),
        senders: new Uint16Array([1]),
        weights: new Float32Array([weight]),
        illumination: new Uint8Array(4)
      },
      { sun: [0, 1, 0], power: [Math.PI * 2, Math.PI * 2, Math.PI * 2], daylight: [0, 0, 0], dusk: 0 }
    ).slice(3);
  const sealed = solve(blocked ? 0 : 0.25),
    open = solve(0.25);
  if (sealed.some((value) => value !== 0) || Math.abs(open[0]! - 0.4) > 1e-5) throw Error('Partition control failed');
  return { sealed: [...sealed], open: [...open] };
}

export async function replayLighting(app: App, frames: number) {
  const { stage, walk } = app.tools;
  const entry = walk?.open[0];
  const room = entry?.source.interior.rooms.find((r) => r.openings.some((o) => o.kind !== 'window'));
  const door = room?.openings.find((o) => o.kind !== 'window');
  if (walk && !door) throw Error('No doorway for this route');
  const camera = stage.camera.clone();
  const trace = [];
  let last = performance.now();
  for (let frame = -120; frame < frames; frame++) {
    const t = (Math.max(0, frame) * 600) / frames;
    if (entry && room && door && walk) {
      const [nx, nz] = door.normal;
      const distance = t < 150 ? 5 - (t * 4) / 150 : t < 240 ? 1 - ((t - 150) * 2) / 90 : t < 450 ? -1 : -1 + ((t - 450) * 6) / 150;
      const yaw = Math.atan2(nx, nz) + entry.source.yaw + Math.PI * Math.min(1, Math.max(0, (t - 240) / 120), Math.max(0, (450 - t) / 90));
      const [x, z] = outOfFrame(entry.obstacle, door.centre[0] + nx * distance, door.centre[2] + nz * distance);
      const [localX, localZ] = intoFrame(entry.obstacle, x, z);
      if (distance < -0.9 && (localX < room.bounds[0] || localX > room.bounds[2] || localZ < room.bounds[1] || localZ > room.bounds[3]))
        throw Error('Route misses the selected room');
      walk.body.stand({ x, z, yaw }, room.floor + (entry.source.y ?? 0));
    } else {
      stage.rig.set({
        position: camera.position.toArray(),
        target: camera.position
          .clone()
          .add(camera.getWorldDirection(stage.camera.position.clone()).applyAxisAngle(stage.camera.up, Math.sin((t * Math.PI) / 300)))
          .toArray()
      });
      stage.look();
    }
    const previous = stage.framesDrawn;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const now = performance.now();
    if (frame >= 0) {
      if (stage.framesDrawn === previous) throw Error('Missed replay draw');
      trace.push({
        frame,
        ms: now - last,
        position: stage.camera.position.toArray(),
        projection: stage.camera.projectionMatrix.toArray(),
        rotation: stage.camera.quaternion.toArray(),
        ...stage.drawnWith,
        draws: stage.renderer.info.render.drawCalls,
        pending: stage.lightJobs.size
      });
    }
    last = now;
  }
  return trace;
}
