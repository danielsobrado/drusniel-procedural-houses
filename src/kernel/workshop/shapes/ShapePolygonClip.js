/** Attribute-preserving polygon clipping, shared by generated roof surfaces and details. */
export function interpolateShapeVertex(a, b, t) {
  const p = a.position, q = b.position, m = a.normal, n = b.normal;
  let normal = m;
  if (m) {
    const x = m[0] + (n[0] - m[0]) * t, y = m[1] + (n[1] - m[1]) * t, z = m[2] + (n[2] - m[2]) * t;
    const length = Math.hypot(x, y, z);
    if (length) normal = [x / length, y / length, z / length];
  }
  return {
    position: [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t],
    uv: a.uv && [a.uv[0] + (b.uv[0] - a.uv[0]) * t, a.uv[1] + (b.uv[1] - a.uv[1]) * t],
    normal,
  };
}

export function clipShapePolygon(polygon, signed, positive = true, root) {
  const result = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    const sa = signed(a.position), sb = signed(b.position);
    const insideA = positive ? sa >= 0 : sa <= 0, insideB = positive ? sb >= 0 : sb <= 0;
    if (insideA) result.push(a);
    if (insideA !== insideB) result.push(interpolateShapeVertex(a, b, root ? root(a.position, b.position, sa) : sa / (sa - sb)));
  }
  return result;
}

/** How far a point is on the outer side of a plane, which is its normal and offset: `[x, y, z, d]`. */
export const planeSide = (plane, point) => plane[0] * point[0] + plane[1] * point[1] + plane[2] * point[2] + plane[3];

export function convexShapePlanes(outline) {
  const area = outline.reduce((sum, a, i) => {
    const b = outline[(i + 1) % outline.length];
    return sum + a[0] * b[2] - b[0] * a[2];
  }, 0);
  const sign = area >= 0 ? 1 : -1;
  return outline.flatMap((a, i) => {
    const b = outline[(i + 1) % outline.length], dx = b[0] - a[0], dz = b[2] - a[2];
    const length = Math.hypot(dx, dz);
    return length < 1e-8 ? [] : [[sign * dz / length, 0, -sign * dx / length, sign * (dx * a[2] - dz * a[0]) / length]];
  });
}

export function convexShapeWallPlanes(bottom, top) {
  const sign = bottom.reduce((sum, a, i) => {
    const b = bottom[(i + 1) % bottom.length];
    return sum + a[0] * b[2] - b[0] * a[2];
  }, 0) >= 0 ? 1 : -1;
  return bottom.flatMap((a, i) => {
    const b = bottom[(i + 1) % bottom.length], tip = top[i];
    const nx = sign * (b[2] - a[2]), nz = -sign * (b[0] - a[0]);
    const ny = -(nx * (tip[0] - a[0]) + nz * (tip[2] - a[2])) / (tip[1] - a[1]);
    const length = Math.hypot(nx, ny, nz);
    return length < 1e-8 ? [] : [[nx / length, ny / length, nz / length, -(nx * a[0] + ny * a[1] + nz * a[2]) / length]];
  });
}

/**
 * Convex subtraction: the outside pieces plus the common interior. A polygon that shares no
 * interior with the planes comes back whole: cutting it anyway multiplied triangles, and the
 * time to build a group of volumes, without changing a single surface.
 */
export function splitShapeFootprint(polygon, planes) {
  if (polygon.length < 3) return { outside: [], inside: [] };
  const cutting = [];
  for (const plane of planes) {
    let above = 0, below = 0;
    for (let i = 0; i < polygon.length; i += 1) {
      const value = planeSide(plane, polygon[i].position);
      if (value < 0) below += 1;
      if (value > 1e-8) above += 1;
    }
    if (!below) return { outside: [polygon], inside: [] };
    if (above) cutting.push(plane);
  }
  const outside = [];
  let inside = polygon;
  for (const plane of cutting) {
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < inside.length; i += 1) {
      const value = planeSide(plane, inside[i].position);
      if (value < low) low = value;
      if (value > high) high = value;
    }
    if (high <= 1e-8) continue;
    if (low >= 0) return { outside: [polygon], inside: [] };
    const side = (point) => planeSide(plane, point);
    const piece = clipShapePolygon(inside, side);
    if (piece.length >= 3) outside.push(piece);
    inside = clipShapePolygon(inside, side, false);
    if (inside.length < 3) return { outside: [polygon], inside: [] };
  }
  return { outside, inside };
}
