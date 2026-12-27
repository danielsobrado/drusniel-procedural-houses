/** Where the posts of something without walls stand. Lengths are metres. */
export const POST = Object.freeze({
  size: 0.2,
  /** From the edge of the plan to the middle of a post. */
  inset: 0.16,
  /** A beam rests on a post at least this often, */
  span: 2.7,
  /** and never spans more than this, whatever has to pass below. */
  most: 3.8,
  /** Kept free on both sides of a post. */
  room: 0.12,
  /** What a body needs under the beams, and how deep those are. */
  head: 2,
  beam: 0.18,
  /** The floor of a room that stands on them. */
  floor: 0.11,
  /** Wall kept free beside a door that is walked through under them. */
  door: 0.35,
  /** How high up a brace begins below the beam, and as far along it goes. */
  brace: 0.5,
});

/** The height of the beams' underside over the ground, below a roof that starts at `top` or a room with its floor there. */
export const underBeams = (top, room = false) => top - POST.beam - (room ? POST.floor : 0);

/** The way out of doors, `{ along, width }` on the same wall as an extension: nothing stands before them. */
export const waysOut = (doors, { at, width }) => doors.map(({ along, width: door }) => {
  const u = along - at + width / 2;
  return { u0: u - door / 2 - POST.door, u1: u + door / 2 + POST.door, v0: 0, v1: Infinity };
});

/** Beams over the posts: from the wall out, along, and back to it, as pairs of `[u, v]`. */
export const postBeams = (width, depth) => {
  const [left, right, out] = [POST.inset, width - POST.inset, depth - POST.inset];
  return [[[left, 0], [left, out]], [[left, out], [right, out]], [[right, 0], [right, out]]];
};

/** Where braces go: up from a post to each side of it that has a beam and lies far enough from the next post. As `[post, end]`. */
export function postBraces(posts, beams) {
  const reach = POST.brace, braces = [];
  for (const [u, v] of posts) {
    for (const [[au, av], [bu, bv]] of beams) {
      const long = Math.hypot(bu - au, bv - av), [du, dv] = [(bu - au) / long, (bv - av) / long];
      const along = (u - au) * du + (v - av) * dv;
      if (Math.abs((u - au) * dv - (v - av) * du) > 0.02 || along < -0.02 || along > long + 0.02) continue;
      if (along + reach < long) braces.push([[u, v], [u + du * reach, v + dv * reach]]);
      if (along - reach > 0) braces.push([[u, v], [u - du * reach, v - dv * reach]]);
    }
  }
  return braces;
}

/**
 * Posts for a plan of `width` along the wall of a house and `depth` out from it, as `[u, v]`: `u` from its left end and `v`
 * from the wall, which carries the near end of the beams. They keep out of `clear`, boxes `{ u0, u1, v0, v1 }` that somebody
 * walks through. Null when beams would have to reach too far.
 */
export function layPosts(width, depth, clear = []) {
  const free = (u, v) => clear.every(({ u0, u1, v0, v1 }) => u + POST.size / 2 + POST.room <= u0 || u - POST.size / 2 - POST.room >= u1
    || v + POST.size / 2 + POST.room <= v0 || v - POST.size / 2 - POST.room >= v1);
  const { inset, span, most } = POST;
  const [left, right, out] = [inset, width - inset, depth - inset];
  if (!free(left, out) || !free(right, out)) return null;
  /** Posts between two ends of one beam, each as near to its even place as it can stand. */
  const between = (from, to, stands) => {
    const count = Math.ceil((to - from) / span - 1e-6) - 1, made = [];
    for (let index = 1; index <= count; index += 1) {
      const even = from + ((to - from) * index) / (count + 1), last = made.at(-1) ?? from;
      let best = null;
      for (let off = 0; best === null && off <= span; off += 0.05) best = [even - off, even + off].find((at) => at > last + 0.7 && at < to - 0.7 && stands(at)) ?? null;
      if (best !== null) made.push(best);
    }
    const line = [from, ...made, to];
    return line.some((at, index) => index > 0 && at - line[index - 1] > most) ? null : made;
  };
  const row = between(left, right, (u) => free(u, out));
  const flanks = [left, right].map((u) => between(0, out, (v) => free(u, v)));
  if (!row || flanks.includes(null)) return null;
  return [[left, out], ...row.map((u) => [u, out]), [right, out], ...flanks[0].map((v) => [left, v]), ...flanks[1].map((v) => [right, v])];
}
