import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, abs, attribute, cameraPosition, dot, exp, float, int, length, materialColor, materialEmissive, materialReference, max, min, mix, normalWorld, normalize,
  positionWorld, step, uniform, uniformArray, uv, vec2, vec3, vertexColor,
} from 'three/tsl';
import { NOISE, planarNoise } from './houseNoise.js';

/** The vertex attribute of an open house: the sky a point sees through doors and windows (1 outdoors), and firelight. */
export const HOUSE_ROOM_ATTRIBUTE = 'houseRoom';
/** Openings that throw a beam at once. A beam costs a few multiplications in each pixel of the house, and no pass of its own. */
export const MAX_SUN_SHAFTS = 8;
const VECTORS = 4;
/** A material's own number, 0..1: how much of it is limewashed indoors. */
export const LIMEWASH = 'limewash';
/** Stone that no rain has darkened. */
const STONE_INDOORS = 1.8;
const LIME = vec3(0.56, 0.5, 0.4);
const FIRELIGHT = vec3(1, 0.43, 0.13);
const FLAME_GAIN = 1.7;
/** What the sky's own reflection keeps in a room: the rest comes from its walls, the same from all sides. */
const SKY_IN_ROOM = 0.22;
/** Half the width of a glazing bar, in metres, as it cuts a window's beam in four. */
const BAR = 0.035;
const FADE_PER_METRE = 0.1;
/** How strongly dust in the air throws light on in the direction it came. */
const FORWARD = 0.55;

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

const sky = () => attribute(HOUSE_ROOM_ATTRIBUTE, 'vec2').x;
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
          const dust = planarNoise(NOISE.patch, middle.xy.mul(5)).mul(1.1).add(0.45);
          total.addAssign(way.mul(rest.x).mul(dust).mul(exp(middle.z.mul(-FADE_PER_METRE))));
        });
      });
      const forward = dot(normalize(sight), direction.negate());
      const phase = float(1 - FORWARD * FORWARD).div(float(1 + FORWARD * FORWARD).add(forward.mul(-2 * FORWARD)).pow(1.5));
      total.assign(exp(total.mul(density).negate()).oneMinus().mul(phase.mul(0.55).add(0.3)));
    });
    return color.mul(total);
  })();
}

/** Weather that stays out of the rooms. */
export function sheltered(weather) {
  const out = outdoors();
  return { ...weather, snow: weather.snow.mul(out), wet: weather.wet.mul(out), moss: weather.moss.mul(out), grime: weather.grime.mul(out.mul(0.7).add(0.3)) };
}

/** Lights a finished house material as a room's surface where it is one. */
export function lightRooms(material, { weather, shafts }) {
  const built = material.colorNode ?? materialColor;
  // Joints and the core of a wall are bare outside only: indoors they were limewashed once, by hand.
  material[LIMEWASH] = 0;
  const across = abs(normalWorld.x).greaterThan(abs(normalWorld.z)).select(positionWorld.zy, positionWorld.xy);
  const strokes = planarNoise(NOISE.fbm, across.mul(vec2(1.1, 3.4))).mul(0.6).add(planarNoise(NOISE.patch, across.mul(0.55)).mul(0.6)).add(0.42);
  const washed = outdoors().oneMinus().mul(materialReference(LIMEWASH, 'float'));
  const albedo = material.userData.workshopSlot === 'mortar' ? mix(built.rgb, LIME.mul(strokes), washed) : material.userData.workshopSlot === 'stone' ? built.rgb.mul(mix(float(1), float(STONE_INDOORS), outdoors().oneMinus())) : built;
  if (albedo !== built) material.colorNode = albedo;
  // The shade baked for the outside takes a room for a crevice; the room has its own.
  const shade = material.aoNode ?? float(1);
  const inside = outdoors().oneMinus().toVar();
  const own = max(shade, inside.mul(0.8)).mul(sky()).toVar();
  material.aoNode = own.mul(mix(float(1), float(SKY_IN_ROOM), inside));
  const glow = material.emissiveNode ?? materialEmissive;
  const warm = albedo.rgb.mul(FIRELIGHT).mul(fire()).mul(mix(float(1.1), float(2.6), weather.dusk));
  material.emissiveNode = glow.add(warm).add(albedo.rgb.mul(shafts.room).mul(own).mul(inside)).add(shaftLight(shafts));
}

/** Everything inside a house in one material: its vertices say what it is, and the grain follows its length. */
export function createRoomMaterial({ weather, shafts }) {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.82, metalness: 0 });
  material.userData.workshopSlot = 'room';
  const tint = vertexColor().rgb;
  const grain = planarNoise(NOISE.fbm, vec2(uv().x.mul(34), uv().y.mul(2.6)));
  const worn = planarNoise(NOISE.patch, uv().mul(3.1));
  const surface = tint.mul(grain.sub(0.5).mul(0.95).add(worn.sub(0.5).mul(0.55)).add(1).max(0.25));
  const flame = step(0.998, fire());
  material.colorNode = surface;
  material.roughnessNode = grain.mul(0.25).add(0.66);
  material.aoNode = sky().mul(SKY_IN_ROOM);
  const warm = surface.mul(FIRELIGHT).mul(fire()).mul(mix(float(1.1), float(2.6), weather.dusk));
  material.emissiveNode = mix(warm.add(surface.mul(shafts.room).mul(sky())), tint.mul(FLAME_GAIN), flame).add(shaftLight(shafts));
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
