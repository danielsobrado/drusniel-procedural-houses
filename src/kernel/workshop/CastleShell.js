import * as THREE from 'three/webgpu';
import { mixSeed } from './ProceduralRandom.js';
import { addStone } from './ProceduralWorkshopMasonry.js';
import { createStoneAgeing } from './ProceduralWorkshopStoneAgeing.js';
import { projectedUvAt } from './WorkshopProjectedUv.js';

/**
 * A castle from far away: its walls as plain faces where the stones' faces are, under the merlons it has near by.
 * Everything is one closed-looking skin of stone, open only at the foot, where nobody sees it.
 */

/** Sides of a round tower, and pieces of an arch. */
const SIDES = 24, ARCH = 8, PANEL_ARCH = 4;
/** Stones that give a wall its colour. */
const SAMPLES = 32;
/** How far the corbels under a parapet run down, and how deep the coping on it is. */
const CORBEL = 0.39, COPING = 0.18;

/** The mean colour of the stones of a wall `height` tall, from `low` upwards, as they are baked near by. */
export function stoneTone(recipe, height, low = 0) {
  const stones = [], ageing = createStoneAgeing(recipe, { height }), first = mixSeed(recipe.seed, 0x5e11) % 100000;
  for (let sample = 0; sample < SAMPLES; sample += 1) {
    const v = low + (height - low) * (sample + 0.5) / SAMPLES, index = first + sample, size = { width: 0.7, height: 0.4 };
    addStone(stones, recipe, { ...size, depth: 0.5, position: [0, v, 0] }, index, v / recipe.height, 'field', ageing?.({ index, ...size, u: sample * 1.7, v }));
  }
  const tone = [0, 0, 0];
  let count = 0;
  for (const stone of stones) {
    const { array } = stone.getAttribute('color');
    for (let offset = 0; offset < array.length; offset += 1) tone[offset % 3] += array[offset];
    count += array.length / 3;
    stone.dispose();
  }
  return tone.map((channel) => channel / count);
}

/** Collects flat faces, each laid out by the way it looks, so that no face is smeared where a round wall turns a corner. */
class Skin {
  positions = [];
  normals = [];
  uvs = [];

  /** @param {number[][]} ring corners, counter-clockwise from outside; `normals` one for each, or the face's own */
  face(ring, normals = null) {
    const [a, b, c] = ring, u = [0, 1, 2].map((k) => b[k] - a[k]), v = [0, 1, 2].map((k) => c[k] - a[k]);
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], length = Math.hypot(...normal);
    if (length < 1e-9) return;
    const flat = normal.map((value) => value / length), uv = [0, 0];
    for (let corner = 1; corner + 1 < ring.length; corner += 1) {
      for (const at of [0, corner, corner + 1]) {
        this.positions.push(...ring[at]);
        this.normals.push(...(normals?.[at] ?? flat));
        projectedUvAt(uv, 0, ...ring[at], ...flat);
        this.uvs.push(...uv);
      }
    }
  }

  /** Rings of `[x, z]` one over the other, closed at the top. */
  loft(rings, round = null) {
    for (let level = 1; level < rings.length; level += 1) {
      const [low, high] = [rings[level - 1], rings[level]], count = low.at.length;
      for (let index = 0; index < count; index += 1) {
        const next = (index + 1) % count, corner = (ring, at) => [ring.at[at][0], ring.y, ring.at[at][1]];
        this.face([corner(low, index), corner(low, next), corner(high, next), corner(high, index)], round && (() => {
          const slope = round(high.at[0]) - round(low.at[0]), rise = high.y - low.y, length = Math.hypot(slope, rise);
          const out = (at) => { const angle = at / count * Math.PI * 2; return [Math.sin(angle) * rise / length, -slope / length, Math.cos(angle) * rise / length]; };
          return [out(index), out(index + 1), out(index + 1), out(index)];
        })());
      }
    }
    const top = rings.at(-1);
    this.face(top.at.map(([x, z]) => [x, top.y, z]));
    return this;
  }

  geometry(tone = null) {
    const geometry = new THREE.BufferGeometry(), count = this.positions.length / 3;
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    if (tone) geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: count * 3 }, (_, offset) => tone[offset % 3]), 3));
    // It is built round its openings, or has them painted on.
    geometry.userData.clearsOpenings = true;
    return geometry;
  }
}

const rectangle = (width, depth) => [[-width / 2, depth / 2], [width / 2, depth / 2], [width / 2, -depth / 2], [-width / 2, -depth / 2]];

/** A round tower's wall `radius` to its face, corbelled out to `brim` under its top. */
export function shellDrum({ radius, brim, height, centerX, centerZ, tone }) {
  const ring = (y, out) => ({ y, at: Array.from({ length: SIDES }, (_, index) => {
    const angle = index / SIDES * Math.PI * 2;
    return [centerX + Math.sin(angle) * out, centerZ + Math.cos(angle) * out];
  }) });
  return new Skin().loft([ring(0, radius), ring(height - CORBEL, radius), ring(height - COPING, brim), ring(height, brim)],
    ([x, z]) => Math.hypot(x - centerX, z - centerZ)).geometry(tone);
}

/** A straight wall or a square tower. `coping`, its size over the parapet, is null where a roof lies on it. */
export function shellBlock({ width, depth, height, coping, tone }) {
  const body = rectangle(width, depth);
  if (!coping) return new Skin().loft([{ y: 0, at: body }, { y: height, at: body }]).geometry(tone);
  const cap = rectangle(...coping), y = height - COPING;
  return new Skin().loft([{ y: 0, at: body }, { y, at: body }, { y, at: cap }, { y: height, at: cap }]).geometry(tone);
}

/** A wall with an open gate through it, under a coping. */
export function shellGateway({ width, depth, height, coping, gate, tone }) {
  const skin = new Skin(), y = height - COPING, z = depth / 2, half = gate.width / 2, spring = gate.bottom + gate.springHeight;
  const arch = Array.from({ length: ARCH + 1 }, (_, index) => {
    const angle = Math.PI * (1 - index / ARCH);
    return [gate.centerX + Math.cos(angle) * half, spring + Math.sin(angle) * gate.radius];
  });
  /** The face at `side` of the wall, seen from there. */
  const wall = (side, ring) => skin.face((side > 0 ? ring : ring.toReversed()).map(([x, up]) => [x, up, side * z]));
  for (const side of [1, -1]) {
    wall(side, [[-width / 2, 0], [gate.centerX - half, 0], [gate.centerX - half, y], [-width / 2, y]]);
    wall(side, [[gate.centerX + half, 0], [width / 2, 0], [width / 2, y], [gate.centerX + half, y]]);
    for (let index = 0; index < ARCH; index += 1) wall(side, [arch[index], arch[index + 1], [arch[index + 1][0], y], [arch[index][0], y]]);
    const x = side * width / 2;
    skin.face([[x, 0, side * z], [x, 0, -side * z], [x, y, -side * z], [x, y, side * z]]);
  }
  const vault = [[gate.centerX - half, 0], ...arch, [gate.centerX + half, 0]];
  for (let index = 1; index < vault.length; index += 1) {
    const [[x0, y0], [x1, y1]] = [vault[index - 1], vault[index]];
    skin.face([[x0, y0, z], [x0, y0, -z], [x1, y1, -z], [x1, y1, z]]);
  }
  const cap = rectangle(...coping);
  skin.loft([{ y, at: rectangle(width, depth) }, { y, at: cap }, { y: height, at: cap }]);
  return skin.geometry(tone);
}

/** One merlon, without the face it stands on. */
export function shellMerlon({ width, height, depth, position, rotation, tone }) {
  const foot = rectangle(width, depth);
  return new Skin().loft([{ y: -height / 2, at: foot }, { y: height / 2, at: foot }]).geometry(tone)
    .applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)).setPosition(...position));
}

/** A window's glass or a door's leaf, as the one face that shows. */
export function shellPanel({ width, springHeight, radius, position: [x, y, z] }) {
  const ring = [[-width / 2, 0], [width / 2, 0]];
  for (let index = 0; index <= PANEL_ARCH; index += 1) {
    const angle = index / PANEL_ARCH * Math.PI;
    if (radius > 0) ring.push([Math.cos(angle) * width / 2, springHeight + Math.sin(angle) * radius]);
  }
  if (!(radius > 0)) ring.push([width / 2, springHeight], [-width / 2, springHeight]);
  const skin = new Skin();
  skin.face(ring.map(([across, up]) => [x + across, y + up, z]));
  return skin.geometry();
}
