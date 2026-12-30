import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, texture, varying, mod, floor, cameraProjectionMatrix, cameraViewMatrix, frontFacing, fwidth, hash, instanceIndex, positionGeometry, sin, smoothstep, vec4, abs, attribute, cameraPosition, dot, exp, float, int, length, materialColor, materialEmissive, materialReference, max, min, mix, normalView, normalWorld, normalize,
  positionWorld, step, uniform, uniformArray, uv, vec2, vec3, vertexColor,
} from 'three/tsl';
import { NOISE, planarNoise } from './houseNoise.js';

/** The vertex attribute of an open house: the sky a point sees through doors and windows (1 outdoors), and firelight. */
export const HOUSE_ROOM_ATTRIBUTE = 'houseRoom';
/** The vertex attribute of what stands in a room: roughness, metalness, pattern and wear, 0..1. See `stuff.ts`. */
export const HOUSE_SURFACE_ATTRIBUTE = 'houseSurface';
/** Openings that throw a beam at once. A beam costs a few multiplications in each pixel of the house, and no pass of its own. */
export const MAX_SUN_SHAFTS = 8;
const VECTORS = 4;
/** A material's own number, 0..1: how much of it is limewashed indoors. */
export const LIMEWASH = 'limewash';
/** Stone that no rain has darkened. */
const STONE_INDOORS = 2.5;
const LIME = vec3(0.56, 0.5, 0.4);
const FIRELIGHT = vec3(1, 0.43, 0.13);
const FLAME_GAIN = 1.7;
/** What the sky's own reflection keeps in a room: the rest comes from its walls, the same from all sides. */
const SKY_IN_ROOM = 0.22;
/** Half the width of a glazing bar, in metres, as it cuts a window's beam in four. */
const BAR = 0.035;
const FADE_PER_METRE = 0.13;
/** The sun is no point: how much softer a beam's edge gets with each metre, and how soft it is at the window, in metres. */
const PENUMBRA_PER_METRE = 0.05, SOFT_AT_WINDOW = 0.04;
/** What the back of a wall or roof gets of the sky, when it is seen from inside. */
const BEHIND = 0.05;
/** How strongly dust in the air throws light on in the direction it came. */
const FORWARD = 0.62;

/** The beams of one place, as uniforms: a turn of the sun rebuilds nothing. */
export function createSunShaftUniforms() {
  return {
    beams: uniformArray(Array.from({ length: MAX_SUN_SHAFTS * VECTORS }, () => new THREE.Vector4()), 'vec4'),
    count: uniform(0, 'int'),
    /** Where the light goes. */
    direction: uniform(new THREE.Vector3(0, -1, 0)),
    color: uniform(new THREE.Color(0, 0, 0)),
    density: uniform(0.1),
    /** Daylight as walls and floors hand it on. */
    room: uniform(new THREE.Color(0.5, 0.48, 0.43)),
  };
}

const sky = () => frontFacing.select(attribute(HOUSE_ROOM_ATTRIBUTE, 'vec2').x, float(BEHIND));
const fire = () => attribute(HOUSE_ROOM_ATTRIBUTE, 'vec2').y;
/** 1 in the open, 0 in a room. */
const outdoors = () => step(0.997, sky());

/**
 * The light that dust throws at the eye from every beam between it and this surface. The surface knows its own distance, so no
 * depth has to be copied and nothing marched: each beam is a slanted box, and the way through it is found exactly.
 */
function shaftLight({ beams, count, direction, color, density }) {
  return Fn(() => {
    const total = float(0).toVar();
    If(count.greaterThan(int(0)), () => {
      const eye = cameraPosition;
      const sight = positionWorld.sub(eye).toVar();
      const distance = length(sight).toVar();
      Loop({ start: int(0), end: count, type: 'int' }, ({ i }) => {
        const at = i.mul(VECTORS);
        const place = beams.element(at), turn = beams.element(at.add(1)), slant = beams.element(at.add(2)), rest = beams.element(at.add(3));
        // Sheared until the beam is a box along its own axes.
        const inBeam = (point) => {
          const deep = dot(point.xz, turn.zw);
          return vec3(dot(point.xz, turn.xy).sub(deep.mul(slant.x)), point.y.sub(deep.mul(slant.y)), deep);
        };
        const start = inBeam(eye.sub(place.xyz)).toVar();
        const delta = inBeam(sight).toVar();
        const safe = (value) => abs(value).greaterThan(1e-5).select(value, float(1e-5));
        const by = vec3(safe(delta.x), safe(delta.y), safe(delta.z)).toVar();
        const a = vec3(place.w.negate(), slant.z.negate(), 0).sub(start).div(by).toVar();
        const b = vec3(place.w, slant.z, slant.w).sub(start).div(by).toVar();
        const low = min(a, b), high = max(a, b);
        const enter = max(0, max(low.x, max(low.y, low.z))).toVar();
        const leave = min(1, min(high.x, min(high.y, high.z))).toVar();
        If(leave.greaterThan(enter), () => {
          // Take the two glazing bars out, and what they share once.
          const c = float(BAR).negate().sub(start.xy).div(by.xy), d = float(BAR).sub(start.xy).div(by.xy);
          const from = max(vec2(enter), min(c, d)), to = min(vec2(leave), max(c, d));
          const shut = max(vec2(0), to.sub(from));
          const both = max(0, min(to.x, to.y).sub(max(from.x, from.y)));
          const way = max(0, leave.sub(enter).sub(shut.x.add(shut.y).sub(both).mul(rest.y))).mul(distance);
          const middle = start.add(delta.mul(enter.add(leave).mul(0.5)));
          const dust = planarNoise(NOISE.patch, middle.xy.mul(3.1)).mul(1.1).add(0.45);
          const soft = middle.z.mul(PENUMBRA_PER_METRE).add(SOFT_AT_WINDOW);
          const within = smoothstep(vec2(0), vec2(soft.mul(2)), vec2(place.w, slant.z).sub(abs(middle.xy)));
          total.addAssign(way.mul(rest.x).mul(within.x).mul(within.y).mul(dust).mul(exp(middle.z.mul(-FADE_PER_METRE))));
        });
      });
      const forward = dot(normalize(sight), direction.negate());
      const phase = float(1 - FORWARD * FORWARD).div(float(1 + FORWARD * FORWARD).add(forward.mul(-2 * FORWARD)).pow(1.5));
      total.assign(exp(total.mul(density).negate()).oneMinus().mul(phase.mul(0.42).add(0.1)));
    });
    return color.mul(total);
  })();
}

/** Weather that stays out of the rooms. */
export function sheltered(weather) {
  const out = outdoors();
  return { ...weather, exterior: out, paint: weather.paint.mul(out), soil: weather.soil.mul(out), snow: weather.snow.mul(out), wet: weather.wet.mul(out), moss: weather.moss.mul(out), grime: weather.grime.mul(out.mul(0.7).add(0.3)) };
}

/**
 * A wall that faces away from the sun gets none of it. Its own shadow is too close to be sure, so where a bump in it leans over
 * to the sun it would light up as a bright speck.
 */
function turnedFromSun(normal, { direction }) {
  const sun = cameraViewMatrix.transformDirection(direction).negate();
  const away = smoothstep(0.03, -0.03, dot(normalView, sun));
  return normalize(normal.sub(sun.mul(dot(normal, sun).max(0)).mul(away)));
}

function diffuseRoom(shafts, surface, legacy) {
  if (!shafts.roomMap) return legacy;
  const id = attribute('houseSample', 'float');
  const size = shafts.roomMap.image;
  const coord = vec2(mod(id, size.width), floor(id.div(size.width))).add(0.5).div(vec2(size.width, size.height));
  const current = texture(shafts.roomMap, coord).level(0);
  const blend = shafts.roomBlend;
  const light = varying(blend ? mix(texture(blend.previous, coord).level(0), current, blend.amount) : current);
  return legacy.mul(light.a.oneMinus()).add(surface.rgb.mul(light.rgb));
}

/** Lights a finished house material as a room's surface where it is one. */
export function lightRooms(material, { weather, shafts }) {
  const built = material.colorNode ?? materialColor;
  // From inside one sees the back of what is built for the street.
  if (['roof', 'mortar'].includes(material.userData.workshopSlot)) {
    material.side = THREE.DoubleSide;
    material.shadowSide = THREE.BackSide;
  }
  if (material.normalNode) material.normalNode = turnedFromSun(material.normalNode, shafts);
  // Joints and the core of a wall are bare outside only: indoors they were limewashed once, by hand.
  material[LIMEWASH] = 0;
  const across = abs(normalWorld.x).greaterThan(abs(normalWorld.z)).select(positionWorld.zy, positionWorld.xy);
  const strokes = planarNoise(NOISE.fbm, across.mul(vec2(1.6, 2.3))).mul(0.22).add(planarNoise(NOISE.patch, across.mul(0.4)).mul(0.3)).add(0.72);
  const washed = outdoors().oneMinus().mul(materialReference(LIMEWASH, 'float'));
  const albedo = material.userData.workshopSlot === 'mortar' ? mix(built.rgb, LIME.mul(strokes), washed) : material.userData.workshopSlot === 'stone' ? built.rgb.mul(mix(float(1), float(STONE_INDOORS), outdoors().oneMinus())) : built;
  if (albedo !== built) material.colorNode = albedo;
  // The shade baked for the outside takes a room for a crevice; the room has its own.
  const shade = material.aoNode ?? float(1);
  const inside = outdoors().oneMinus().toVar();
  const own = max(shade, inside.mul(0.8)).mul(sky()).toVar();
  material.aoNode = own.mul(mix(float(1), float(SKY_IN_ROOM), inside));
  const glow = material.emissiveNode ?? materialEmissive;
  const warm = albedo.rgb.mul(FIRELIGHT).mul(fire()).mul(mix(float(2), float(2.8), weather.dusk));
  material.emissiveNode = glow.add(diffuseRoom(shafts, albedo, warm.add(albedo.rgb.mul(shafts.room).mul(own).mul(inside)))).add(shaftLight(shafts));
}

/** Patterns that a surface's byte counts, a fifth of the way each. */
const PATTERN = Object.freeze({ grain: 0, weave: 1, mineral: 2, smooth: 3, end: 4 });
const RUST = vec3(0.19, 0.075, 0.028);

/**
 * What a smooth thing gives back of a room. A room's light is baked, so no lamp makes a highlight: windows stand round the
 * eye's height, and a mirrored look that leaves about level meets one, or the fire.
 */
function roomShine(gloss, metal, tint, { weather, shafts }) {
  const sight = normalize(cameraPosition.sub(positionWorld));
  const back = normalWorld.mul(dot(normalWorld, sight).mul(2)).sub(sight);
  const rim = dot(normalWorld, sight).clamp(0, 1).oneMinus().pow(4).mul(0.88).add(0.1);
  const level = exp(back.y.sub(0.12).mul(mix(float(2.2), float(6), gloss)).pow(2).negate());
  const window = shafts.room.mul(sky()).mul(3.4);
  const ember = FIRELIGHT.mul(fire()).mul(mix(float(1.1), float(1.6), weather.dusk));
  return window.add(ember).mul(level).mul(mix(rim, float(0.85), metal)).mul(gloss.mul(gloss)).mul(mix(vec3(1), tint.mul(2.2), metal));
}

/** Everything inside a house in one material: its vertices say what it is, and the grain follows its length. */
export function createRoomMaterial({ weather, shafts }) {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.82, metalness: 0 });
  material.userData.workshopSlot = 'room';
  material.shadowSide = THREE.DoubleSide;
  const tint = vertexColor().rgb;
  const kind = attribute(HOUSE_SURFACE_ATTRIBUTE, 'vec4');
  const pattern = kind.z.mul(5), wear = kind.w;
  const is = (wanted) => step(abs(pattern.sub(wanted)), 0.5);
  const grain = planarNoise(NOISE.fbm, vec2(uv().x.mul(21), uv().y.mul(3.4)));
  const worn = planarNoise(NOISE.patch, uv().mul(3.1));
  const grit = planarNoise(NOISE.grit, uv().mul(26));
  const cloud = planarNoise(NOISE.fbm, uv().mul(7));
  // Threads over and under, gone before they would shimmer.
  const threads = uv().mul(520);
  const weave = sin(threads.x).mul(sin(threads.y)).mul(smoothstep(1.6, 0.5, max(fwidth(threads.x), fwidth(threads.y))));
  const wood = grain.sub(0.5).mul(0.55).add(worn.sub(0.5).mul(0.4)).add(grit.sub(0.5).mul(0.12)).add(1);
  const change = is(PATTERN.grain).mul(wood)
    .add(is(PATTERN.weave).mul(weave.mul(0.2).add(worn.sub(0.5).mul(0.45)).add(cloud.sub(0.5).mul(0.2)).add(1)))
    .add(is(PATTERN.mineral).mul(cloud.sub(0.5).mul(0.42).add(worn.sub(0.5).mul(0.4)).add(grit.sub(0.5).mul(0.42)).add(1)))
    .add(is(PATTERN.smooth).mul(worn.sub(0.5).mul(0.18).add(1)))
    .add(is(PATTERN.end).mul(sin(cloud.mul(34)).mul(0.16).add(grit.sub(0.5).mul(0.3)).add(0.95)));
  // Use has rubbed wood pale in places, and what was left damp has rusted.
  const rubbed = smoothstep(0.42, 0.72, worn.mul(0.6).add(cloud.mul(0.4))).mul(wear);
  // Coloured glass is pale where one looks straight through it and deep at its rim.
  const through = dot(normalWorld, normalize(cameraPosition.sub(positionWorld))).clamp(0, 1);
  const glass = is(PATTERN.smooth).mul(step(kind.x, 0.12));
  const base = tint.mul(mix(change, vec3(1), weather.calm).max(0.25)).mul(mix(float(1), mix(float(0.45), float(1.7), through), glass));
  const used = mix(base, base.mul(1.22).add(0.012), rubbed.mul(is(PATTERN.grain)));
  const rust = rubbed.mul(kind.y).mul(is(PATTERN.mineral));
  const surface = mix(used, RUST.mul(change), rust.mul(0.85));
  const roughness = kind.x.add(grit.sub(0.5).mul(0.16)).add(grain.sub(0.5).mul(is(PATTERN.grain)).mul(0.2)).sub(rubbed.mul(is(PATTERN.grain)).mul(0.14)).add(rust.mul(0.4)).clamp(0.06, 1);
  const metal = kind.y.mul(rust.oneMinus());
  const flame = step(0.998, fire());
  material.colorNode = surface;
  material.roughnessNode = roughness;
  material.metalnessNode = metal.mul(0.6);
  material.aoNode = sky().mul(SKY_IN_ROOM);
  const warm = surface.mul(FIRELIGHT).mul(fire()).mul(mix(float(2), float(2.8), weather.dusk));
  const lit = diffuseRoom(shafts, surface.mul(metal.oneMinus()), warm.add(surface.mul(shafts.room).mul(sky()))).add(roomShine(roughness.oneMinus(), metal, surface, { weather, shafts }));
  material.emissiveNode = mix(lit, tint.mul(FLAME_GAIN), flame).add(shaftLight(shafts));
  return material;
}

/** Window glass that is seen through, from the street and from the room. */
export function clearGlass(recess, { weather, shafts, lead, water }) {
  const inside = outdoors().oneMinus();
  const day = weather.dusk.oneMinus();
  const seen = mix(mix(float(0.34), float(0.9), weather.dusk), mix(float(0.16), float(0.5), weather.dusk), inside);
  const cover = max(mix(seen, float(0.96), lead), water).toVar();
  const pale = vec3(0.5, 0.6, 0.68).mul(day).mul(0.22).mul(lead.oneMinus());
  recess.transparent = true;
  recess.depthWrite = false;
  recess.opacityNode = cover;
  recess.emissiveNode = mix(recess.emissiveNode, pale, inside).add(shaftLight(shafts).div(cover));
  recess.aoNode = mix(float(1), float(0.5), inside);
}

/** The lit air in an open doorway: without a surface there, a beam would stop at the edge of the view outside. */
export function createAirMaterial(shafts) {
  const air = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  air.colorNode = shaftLight(shafts);
  return air;
}

/** Dust that lights up in the beams and nowhere else. Every speck finds its own place in one of them. */
export function createMoteMaterial({ beams, count, color, density }, drift) {
  const motes = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const own = float(instanceIndex);
  const at = int(instanceIndex).mod(max(count, int(1))).mul(VECTORS);
  const place = beams.element(at), turn = beams.element(at.add(1)), slant = beams.element(at.add(2)), rest = beams.element(at.add(3));
  const sway = (rate, seed) => sin(drift.mul(rate).add(hash(own.add(seed)).mul(6.28))).mul(0.07);
  const u = hash(own.add(11)).mul(2).sub(1).mul(place.w).mul(0.85).add(sway(0.31, 3));
  const v = hash(own.add(29)).mul(2).sub(1).mul(slant.z).mul(0.85).add(sway(0.23, 5));
  const deep = hash(own.add(47)).mul(slant.w).add(sway(0.19, 7));
  const across = u.add(deep.mul(slant.x));
  const middle = vec3(place.x.add(turn.x.mul(across)).add(turn.z.mul(deep)), place.y.add(v).add(deep.mul(slant.y)), place.z.add(turn.y.mul(across)).add(turn.w.mul(deep)));
  const size = mix(float(0.0018), float(0.0052), hash(own.add(61)).pow(3)).mul(count.greaterThan(int(0)).select(float(1), float(0)));
  motes.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(middle, 1)).add(vec4(positionGeometry.xy.mul(size), 0, 0)));
  const round = smoothstep(1, 0.2, length(uv().sub(0.5).mul(2)));
  const shine = sin(drift.mul(0.7).add(hash(own.add(83)).mul(6.28))).mul(0.35).add(0.65);
  motes.colorNode = color.mul(shine).mul(rest.x).mul(min(density.mul(5), 1)).mul(0.5);
  motes.opacityNode = round;
  return motes;
}
