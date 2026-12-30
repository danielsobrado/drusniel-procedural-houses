import { craft } from '../craft/settings.generated.js';
import {
  Fn, attribute, abs, cameraPosition, color, dot, float, floor, fract, fwidth, max, min, mix, normalGeometry, normalWorld, normalize,
  positionGeometry, positionWorld, reflect, sin, smoothstep, step, uv, vec2, vec3,
} from 'three/tsl';
import { clearGlass } from './houseRooms.js';
import { NOISE, planarNoise } from './houseNoise.js';

/** Diamond quarries of the leading, in metres along the diagonal. */
const QUARRY = 0.22;
const PANE = vec3(0.1, 0.105, 0.09), PANE_GREEN = vec3(0.07, 0.1, 0.075), LEAD = vec3(0.03, 0.03, 0.03);
const PANE_DAY_GLOW = color('#ffe0a8').mul(0.014);
/** Firelight behind the glass, held under white so that the leading still reads. */
const WINDOW_GLOW = color('#ff9a3d').mul(1.5);
const SKY = color('#9fb6cc');
/** How far each quarry leans in its lead, and how much it mirrors face on. */
const PANE_TILT = 0.13, PANE_MIRROR = 0.16;
/** Still water in a well or fountain is a level recess face. */
const WATER = vec3(0.035, 0.06, 0.062);

/** Metres along the face, whichever way it looks: good for broad patches, but a wall that bends breaks it. */
const across = () => positionGeometry.x.mul(normalGeometry.z.negate()).add(positionGeometry.z.mul(normalGeometry.x));

function quarries() {
  // Every pane carries its own metres, so the lead runs on through one that is bent, bowed or round.
  const at = uv();
  const u = at.x.add(at.y).div(QUARRY), v = at.x.sub(at.y).div(QUARRY);
  const a = fract(u), b = fract(v);
  const edge = min(min(a, a.oneMinus()), min(b, b.oneMinus()));
  const pixel = max(fwidth(u), fwidth(v));
  const blur = pixel.mul(0.5).clamp(0.0125, 0.18);
  const visible = smoothstep(0.24, 0.95, pixel).oneMinus();
  const line = smoothstep(blur.negate().add(0.033), blur.add(0.033), edge).oneMinus();
  const lead = mix(float(0.128), line, visible).mul(smoothstep(0.4, 0.6, abs(normalGeometry.y)).oneMinus());
  const cell = floor(u).add(floor(v).mul(2));
  const jewel = step(0.9, fract(cell.add(0.95).mul(0.25))).mul(visible);
  const piece = fract(sin(floor(u).mul(12.9898).add(floor(v).mul(78.233))).mul(43758.5453));
  return { lead, jewel, piece: mix(float(0.5), piece, visible) };
}

/** Every quarry gives back its own bit of sky: one flat sheet reads as board. */
function skyInPanes(piece, night) {
  const lean = vec3(fract(piece.mul(57.31)).sub(0.5), piece.sub(0.42), fract(piece.mul(91.7)).sub(0.5)).mul(PANE_TILT);
  const normal = normalize(normalWorld.add(lean));
  const sight = normalize(positionWorld.sub(cameraPosition));
  const grazing = float(1).sub(max(dot(sight.negate(), normal), 0));
  const mirror = mix(float(PANE_MIRROR), float(1), grazing.mul(grazing).mul(grazing));
  return SKY.mul(smoothstep(-0.12, 0.5, reflect(sight, normal).y)).mul(mirror).mul(night.oneMinus());
}

/** Brighter where a flame stands, dim toward the corners. */
function roomBehind() {
  return mix(float(0.22), float(1.7), smoothstep(0.25, 0.75, planarNoise(NOISE.patch, vec2(across().mul(1.4), positionGeometry.y.mul(1.1)))));
}

/** By day only some rooms have a fire: patches of a few metres, larger than a window. */
function fireByDay() {
  return smoothstep(0.5, 0.58, planarNoise(NOISE.patch, vec2(across().mul(0.12), positionGeometry.y.mul(0.17).add(0.37))));
}

/** Leaded glass on a `recess` material: a dark room by day, firelight as `dusk` rises to 1. In an open house, with `shafts`, it is clear. */
export function glazeWindowRecess(recess, weather, shafts = null) {
  const { dusk } = weather;
  const { lead, piece, jewel } = quarries();
  const water = step(0.95, normalGeometry.y);
  const pane = mix(PANE, PANE_GREEN, piece.mul(piece)).mul(piece.mul(0.5).add(0.75));
  const enamel = weather.heraldry.mul(jewel);
  const glassTint = mix(pane, vec3(0.028, 0.175, 0.19), enamel);
  recess.colorNode = mix(mix(glassTint, LEAD, lead), WATER, water);
  recess.roughnessNode = mix(mix(piece.mul(0.12).add(0.06), float(0.7), lead), float(0.08), water);
  recess.metalnessNode = mix(float(0.12), float(0.3), lead);
  const glass = lead.oneMinus().mul(piece.mul(0.6).add(0.7)).mul(water.oneMinus());
  const lamp = Fn((builder) => builder.hasGeometryAttribute('houseLamp') ? attribute('houseLamp','float') : float(1))();
  const sky = PANE_DAY_GLOW.add(skyInPanes(piece, dusk));
  // Reuse the daytime fire field so the same bays stay occupied through dusk.
  const fire = fireByDay();
  const occupied = mix(float(craft.character.roomFloor), float(1), fire);
  const evening = mix(float(1), occupied, dusk.mul(weather.heraldry));
  const lit = WINDOW_GLOW.mul(roomBehind()).mul(lamp).mul(evening);
  const warmth = max(dusk.mul(dusk), weather.amber.mul(fire));
  const light = mix(sky, lit, warmth);
  recess.emissiveNode = light.mul(mix(vec3(1), vec3(0.32, 0.89, 1.26), enamel)).mul(glass);
  if (shafts) clearGlass(recess, { weather, shafts, lead, water });
}
