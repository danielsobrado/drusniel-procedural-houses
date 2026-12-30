import { ShapeMesh } from '../shapes/ShapeMesh.js';
import { craft } from '../../craft/settings.generated.js';

/** Sweep a shallow lip across a continuous deck. The lower edge is buried in the deck. */
export function roofRelief(faces, length, frameAt) {
  const { course, lip, relief } = craft.distance;
  const rows = Math.max(4, Math.round(length / course));
  const mesh = new ShapeMesh();
  const segments = 4;
  for (const face of faces) {
    for (let row = 1; row < rows; row++) {
      const r = row / rows, span = face.span(r);
      if (span < lip) continue;
      const section = s => {
        const { position, normal } = frameAt(face, s, r, span);
        const at = (delta, rise) => {
          const p = face.point(s, r + delta);
          return [p[0] + rise * normal.x, p[1] + rise * normal.y, p[2] + rise * normal.z];
        };
        const step = Math.min(lip / length, 0.45 / rows);
        return [at(-step, -relief), at(-step, relief * 0.28), position.addScaledVector(normal, relief).toArray(), at(step * 0.3, -relief)];
      };
      const first = face.point(0, r), last = face.point(1, r);
      const axis = frameAt(face, 0.5, r, span).basis.elements;
      const forward = (last[0] - first[0]) * axis[0] + (last[2] - first[2]) * axis[2] > 0;
      let a = section(forward ? 0 : 1);
      mesh.quad(a[3], a[2], a[1], a[0]);
      for (let i = 1; i <= segments; i++) {
        const b = section(forward ? i / segments : 1 - i / segments);
        for (let k = 0; k < 4; k++) {
          const next = (k + 1) % 4;
          mesh.quad(a[k], a[next], b[next], b[k]);
        }
        a = b;
      }
      mesh.quad(...a);
    }
  }
  const result = mesh.geometry();
  result?.deleteAttribute('color');
  return result;
}

/** Project in roof metres so courses meet across a hip and never converge to a zero-width UV. */
export function mapRoofCourses(deck, face) {
  const { tileColumns, tileRows } = craft.bake;
  const uv = deck.getAttribute('uv'), position = deck.getAttribute('position');
  const along = face.alongOutward ?? [face.outward[2], 0, -face.outward[0]];
  const origin = face.point(0.5, 0), eave = face.point(0.5, 1);
  const dx = eave[0] - origin[0], dz = eave[2] - origin[2];
  const run = Math.hypot(dx, dz) || 1;
  const slope = Math.hypot(run, eave[1] - origin[1]) / run;
  for (let i = 0; i < uv.count; i++) {
    const x = position.getX(i) - origin[0], z = position.getZ(i) - origin[2];
    uv.setXY(i, (x * along[0] + z * along[2]) / (tileColumns * craft.courses.width),
      (x * dx + z * dz) * slope / (run * tileRows * craft.courses.exposure));
  }
  deck.userData.distanceRelief = 'tiles';
}
