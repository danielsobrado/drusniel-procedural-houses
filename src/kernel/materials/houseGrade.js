import { craft } from '../craft/settings.generated.js';
import * as THREE from 'three/webgpu';
import {
  max,
  abs, attribute, cameraPosition, clamp, dot, float, materialAO, materialColor, materialEmissive, materialNormal, materialRoughness, mix, normalGeometry, normalView, normalWorld, normalWorldGeometry,
  distance, normalize, positionGeometry, positionWorld, pow, reflect, smoothstep, step, uniform, vec2, vec3, vertexColor,
} from 'three/tsl';
import { familyMean, unchosen } from './houseMean.js';
import { lightRooms, sheltered } from './houseRooms.js';
import { NOISE, planarNoise, triplanarLayers, triplanarNoise } from './houseNoise.js';
import { gradeWater } from './stillWater.js';

/**
 * The finish every house surface shares: one palette, and the weather it has stood in.
 * Moss where rain settles, runs under ledges, hairline cracks, uneven limewash, a damp foot,
 * then rain and snow on top. Everything is placed in the building's own frame, with the ground at y = 0.
 */

/** The vertex attribute that carries baked cavity shade, 0 closed in to 1 open. */
export const HOUSE_AO_ATTRIBUTE = 'houseAo';

/** Linear multiplier, warm-daylight hue, how much of the surface's own hue stays, and gain. */
const GRADE = Object.freeze({
  stone: Object.freeze({ tone: [0.98, 0.96, 0.92], hue: [1.24, 1, 0.74], keep: 0.78, gain: 1.04 }),
  rubble: Object.freeze({ tone: [0.98, 0.96, 0.92], hue: [1.24, 1, 0.74], keep: 0.55, gain: 1.28 }),
  plaster: Object.freeze({ tone: [1, 0.97, 0.92], hue: [1.14, 1, 0.78], keep: 0.72, gain: 1.14 }),
  mortar: Object.freeze({ tone: [0.78, 0.757, 0.718] }),
  wood: Object.freeze({ tone: [0.98, 0.95, 0.9], hue: [1.2, 0.98, 0.76], keep: 0.42, gain: 0.94 }),
  roof: Object.freeze({ tone: [0.95, 0.92, 0.88] }),
});
/** How much of each kind of weather a family takes. */
const WEATHER = Object.freeze({
  stone: Object.freeze({ moss: 0.48, streaks: 0.65, damp: 0.75, dust: 0.34, cracks: 0.45, wash: 0.35 }),
  rubble: Object.freeze({ moss: 0.48, streaks: 0.65, damp: 0.75, dust: 0.34, cracks: 0.3, wash: 0.35 }),
  plaster: Object.freeze({ moss: 0.14, streaks: 0.5, damp: 0.65, dust: 0.28, cracks: 0.7, wash: 1 }),
  mortar: Object.freeze({ moss: 0.26, streaks: 0.45, damp: 0.75, dust: 0.32, cracks: 0.35, wash: 0.5 }),
  wood: Object.freeze({ moss: 0.18, streaks: 0.35, damp: 0.55, dust: 0.24, cracks: 0, wash: 0.3 }),
  roof: Object.freeze({ moss: 0.2, streaks: 0, damp: 0, dust: 0.32, cracks: 0, wash: 0.45 }),
});
/**
 * How a family takes the colour of the scene's palette: which one, how much of its light and dark and of its own hues stays, and how much
 * of its relief a coat of paint fills.
 */
const PAINT = Object.freeze({
  stone: Object.freeze({ with: 'stone', contrast: 0.85, hues: 0.7, fills: 0 }),
  rubble: Object.freeze({ with: 'stone', contrast: 0.85, hues: 0.5, fills: 0 }),
  mortar: Object.freeze({ with: 'stone', contrast: 1, hues: 0.4, fills: 0 }),
  plaster: Object.freeze({ with: 'plaster', contrast: 0.85, hues: 0.55, fills: 0.35 }),
  wood: Object.freeze({ with: 'timber', contrast: 0.7, hues: 0.45, fills: 0.15 }),
  roof: Object.freeze({ with: 'roof', contrast: 0.85, hues: 0.55, fills: 0.5 }),
});
const LUMA = vec3(0.3, 0.55, 0.15);
const FORGED_IRON = '#464039';
const MOSS = vec3(0.105, 0.135, 0.038), MOSS_LIGHT = vec3(0.23, 0.27, 0.085);
const DAMP = vec3(0.31, 0.27, 0.21);
/** What water on stone gives back of the sky. */
const FILM_SKY = vec3(0.5, 0.58, 0.68);
const SNOW = vec3(0.84, 0.88, 0.94);
/** Metres that moss, splashed earth and drifted snow climb. */
const RIM = 0.5, SPLASH = 0.24, DRIFT = 0.36;
/** Metres the damp climbs from the ground, and metres between two houses' weather. */
const DAMP_FOOT = 1.15, SEED_SPREAD = 173;
/** The recipe's own default weathering, at which every amount above holds as written. */
const PLAIN_WEATHERING = 0.35;

const luminance = (value) => dot(value, LUMA);
const signed = (noise) => noise.sub(0.5).mul(1.335);

function hued(albedo, { hue, keep, gain }) {
  if (!hue) return albedo;
  const scale = gain / (hue[0] * 0.3 + hue[1] * 0.55 + hue[2] * 0.15);
  return mix(vec3(...hue.map((channel) => channel * scale)).mul(luminance(albedo)), albedo.mul(gain), keep);
}

/** The colour of the palette in the lights and darks of what lies under it, and with some of what its hues stray from their mean. */
function coat(color, mean, colour, { contrast, hues }) {
  const light = luminance(color).max(1e-3), middle = luminance(mean).max(1e-3);
  const stray = color.div(light).sub(mean.div(middle)).mul(hues).mul(luminance(colour));
  return colour.add(stray).mul(pow(light.div(middle), float(contrast))).max(0);
}

/** The same without a shader: what a family's palette makes of a linear colour, in place. */
export function gradeHouseColor(color, family) {
  const grade = GRADE[family];
  if (!grade) return color;
  const { tone, hue, keep, gain } = grade;
  const own = [color.r * tone[0], color.g * tone[1], color.b * tone[2]];
  if (!hue) return color.setRGB(...own);
  const light = own[0] * 0.3 + own[1] * 0.55 + own[2] * 0.15;
  const scale = gain / (hue[0] * 0.3 + hue[1] * 0.55 + hue[2] * 0.15);
  return color.setRGB(...own.map((channel, index) => hue[index] * scale * light * (1 - keep) + channel * gain * keep));
}

function weathered(albedo, family, { place, height, up, weather, amount, growth, cavity }) {
  const wall = abs(up).oneMinus().clamp(0, 1);
  const spread = pow(abs(normalize(normalGeometry)), vec3(4));
  const blend = spread.div(spread.x.add(spread.y).add(spread.z));
  const broad = triplanarLayers(place.mul(0.6 / NOISE.patch.cells), blend);
  const small = triplanarLayers(place.mul(3.1 / NOISE.fbm.cells), blend);
  const patch = signed(broad.r);
  const fine = signed(small.g).mul(weather.fine);
  const grit = small.b.sub(0.5).mul(weather.fine).add(0.5);
  const grime = weather.grime.mul(amount), wear = weather.wear.mul(amount).mul(weather.fine);

  // Water runs down whichever wall plane faces us, in lines that break along their fall.
  const runs = (kind, wide, tall) => {
    const tap = (u) => signed(planarNoise(kind, vec2(u.mul(wide), place.y.mul(tall))));
    return tap(place.z).mul(blend.x).add(tap(place.x).mul(blend.z)).div(blend.x.add(blend.z).max(1e-3));
  };
  const washed = wall.mul(family.streaks).mul(grime).mul(weather.traces);
  const streak = family.streaks ? smoothstep(0.05, 0.55, runs(NOISE.fbm, 2.4, 0.16)).mul(washed).mul(0.22) : float(0);
  const drip = family.streaks ? smoothstep(0.3, 0.6, runs(NOISE.grit, 0.9, 0.035)).mul(smoothstep(-0.1, 0.3, patch)).mul(washed).mul(0.3) : float(0);
  const crack = family.cracks ? smoothstep(0.02, 0.09, broad.a).oneMinus()
    .mul(smoothstep(0, 0.35, patch)).mul(family.cracks * 0.5).mul(wear) : float(0);
  const wash = patch.mul(0.6).add(fine.mul(0.6)).mul(family.wash * 0.36).add(1);
  let color = albedo.mul(wash).mul(float(1).sub(streak).sub(drip).sub(crack).max(0.3));

  // Large colour fields tie neighbouring units together. Sheltered edges cool toward slate.
  const outside = weather.exterior ?? float(1);
  const finish = outside.mul(weather.heraldry);
  const shelter = cavity.mul(finish);
  const drift = patch.mul(finish);
  const hue = family === WEATHER.roof ? vec3(0.36, 0.14, -0.24) : vec3(0.15, 0.08, -0.08);
  color = color.mul(hue.mul(drift).add(1)).mul(mix(vec3(1), vec3(0.64, 0.73, 0.86), shelter));

  const foot = pow(smoothstep(0, DAMP_FOOT, height).oneMinus(), 1.6);
  const damp = outside.mul(foot).mul(patch.mul(0.5).add(0.75)).mul(family.damp * 0.46).mul(grime).clamp(0, 0.8);
  color = mix(color, DAMP.mul(luminance(albedo).mul(1.35).add(0.12)), damp);

  // Sun-bleached dust keeps the hue of what it lies on.
  const pale = mix(vec3(luminance(albedo)), albedo, 0.7).mul(0.58).add(0.2);
  color = mix(color, pale, smoothstep(0.15, 0.88, up).mul(patch.mul(0.3).add(0.75)).mul(family.dust * 0.6).clamp(0, 0.45));

  const settled = smoothstep(0.3, 0.8, up).add(shelter.mul(0.48)).mul(family.moss * growth).mul(weather.moss).mul(amount);
  const edge = mix(float(0.62), float(-0.32), settled.clamp(0, 1));
  // In cushions the size of a hand, whatever the look does to finer marks: a ledge is one flat facet and would else be painted whole.
  const cushions = signed(small.g).mul(0.85).add(small.b.sub(0.5).mul(0.5));
  const moss = smoothstep(edge, edge.add(0.3), patch.mul(0.7).add(cushions)).mul(smoothstep(0.02, 0.12, settled));
  const green = mix(MOSS, MOSS_LIGHT, grit.mul(0.7).add(fine.mul(0.5)).clamp(0, 1));
  color = mix(color, green, moss.mul(0.88));

  // The ground climbs the wall: a green rim that ends anywhere, and under it splashed earth.
  const climb = height.sub(patch.mul(0.34)).sub(fine.mul(0.16));
  const rim = smoothstep(RIM, 0.02, climb).mul(smoothstep(-0.1, 0.2, patch)).mul(wall).mul(weather.moss).mul(weather.soil).mul(0.62).clamp(0, 0.8);
  color = mix(color, green, rim);
  const splash = smoothstep(SPLASH, -0.02, climb).mul(weather.soil).mul(weather.traces).mul(0.85).clamp(0, 0.9);
  color = mix(color, weather.soilColor.mul(grit.mul(0.5).add(0.72)), splash);
  return { color, moss: max(moss, rim), patch, fine, foot: smoothstep(DRIFT, 0, climb).mul(wall) };
}

/** Rain darkens and glosses; snow lies on what faces up and thins toward the steep. */
function underWeather(color, roughness, { up, patch, fine, foot = float(0), weather }) {
  const soaked = weather.wet.mul(up.mul(0.3).add(0.7)).clamp(0, 1);
  const wetColor = color.mul(mix(float(1), float(0.62), soaked));
  const wetRoughness = mix(roughness, roughness.mul(0.42), soaked);
  // Wind has swept one part of a roof and left its snow on another.
  const lying = max(up, foot.mul(1.1)).add(patch.mul(0.46)).add(fine.mul(0.16));
  const bare = mix(float(1.35), float(0.28), weather.snow);
  const snow = smoothstep(bare, bare.add(0.2), lying).mul(smoothstep(0, 0.04, weather.snow));
  return { color: mix(wetColor, SNOW.mul(fine.mul(0.08).add(1)), snow), roughness: mix(wetRoughness, float(0.92), snow) };
}

/** The stone that the roof's water runs over: a film on it mirrors the sky, and dries last. */
function underEave({ color, roughness }, eave, weather) {
  const film = smoothstep(eave.w, eave.w.mul(0.8), distance(positionGeometry, eave.xyz)).mul(eave.w.greaterThan(0).select(float(1), float(0)))
    .mul(smoothstep(0.02, 0.3, weather.wet)).mul(smoothstep(0, 0.2, weather.snow).oneMinus());
  const sight = normalize(positionWorld.sub(cameraPosition));
  // Water fills the hollows of a stone: its film is smoother than what lies under it.
  const smooth = normalize(mix(normalWorldGeometry, normalWorld, 0.3));
  const grazing = max(dot(sight.negate(), smooth), 0).oneMinus();
  const sky = FILM_SKY.mul(smoothstep(-0.25, 0.6, reflect(sight, smooth).y)).mul(mix(float(0.4), float(0.8), grazing.mul(grazing).mul(grazing)));
  return { color: color.mul(mix(float(1), float(0.6), film)), roughness: mix(roughness, float(0.08), film), shine: sky.mul(film).mul(weather.dusk.oneMinus()) };
}

/**
 * Finish one material in place.
 *
 * @param {object} material a workshop material
 * @param {string} slot its family: stone, mortar, wood, roof, metal, foliage, recess or glow
 * @param {object} options
 * @param {boolean} options.plastered whether `mortar` is a rendered wall, or else the joints behind stones
 * @param {object} options.weather uniforms from createHouseWeather
 * @param {number} options.weathering the recipe's weathering, 0..1
 * @param {number} options.seed shifts the pattern, so two houses are not weathered alike
 * @param {number} [options.growth] multiplies the moss on what faces up, for a place where earth gathers
 * @param {boolean} [options.bakedAo] whether the geometry carries HOUSE_AO_ATTRIBUTE
 * @param {?object} [options.eave] a vec4 uniform: where stone stays wet in the house's own frame, and how far round
 * @param {?object} [options.shafts] sunbeams from createSunShaftUniforms, for a house with rooms: it carries HOUSE_ROOM_ATTRIBUTE
 */
export function gradeHouseMaterial(material, slot, { plastered, weather: around, weathering, seed, growth = 1, bakedAo = false, shafts: beams = null, eave = null }) {
  if (slot === 'water') {
    gradeWater(material, around);
    return;
  }
  // A cold flame shines in its own colour, every other one in that of fire.
  if (slot === 'glow' && material.vertexColors) material.emissiveNode = mix(materialEmissive, vertexColor().rgb.mul(material.emissiveIntensity), step(vertexColor().r.mul(1.2), vertexColor().g));
  // Leaves are seen from both sides and grow outside only.
  const shafts = slot === 'foliage' ? null : beams;
  const weather = shafts ? sheltered(around) : around;
  if (slot === 'metal') {
    material.color.set(FORGED_IRON);
    material.metalness = 0.5;
    material.roughness = 0.62;
  }
  const up = normalWorld.y;
  // Uniforms, not numbers in the shader: houses that differ only in these share their compiled pipelines.
  const place = positionGeometry.add(uniform(new THREE.Vector3(seed * SEED_SPREAD, 0, seed * SEED_SPREAD * 0.61)));
  const spread = pow(abs(normalize(normalGeometry)), vec3(4));
  const blend = spread.div(spread.x.add(spread.y).add(spread.z));
  // Three multiplies vertex colours in after the colour node. Taken in here, they are graded too.
  const own = (material.colorNode ?? materialColor).rgb;
  const built = material.vertexColors ? own.mul(vertexColor().rgb) : own;
  // A calm look keeps the colours of one kind together, and so its masses apart.
  const mean = familyMean();
  const calm = slot === 'foliage' || slot === 'glow' ? weather.calm.mul(weather.heraldry.oneMinus()) : weather.calm;
  const gathered = mix(built, mean, calm);
  const painted = mix(vec3(luminance(gathered)), gathered, weather.chroma).max(0).mul(slot === 'wood' ? weather.timber : float(1));

  const rubble = slot === 'mortar' && !plastered && Boolean(material.map);
  const family = slot !== 'mortar' ? slot : rubble ? 'rubble' : plastered ? 'plaster' : 'mortar';
  const grade = GRADE[family];
  material.userData.houseFamily = family;
  const open = bakedAo ? attribute(HOUSE_AO_ATTRIBUTE, 'float').clamp(0, 1) : float(1);
  const coated = grade ? weather.paint.mul(unchosen()) : float(0);
  let surface;
  if (grade) {
    const amount = uniform(0.25 + 0.75 * weathering / PLAIN_WEATHERING);
    const finish = hued(painted.mul(vec3(...grade.tone)), grade);
    surface = weathered(mix(finish, coat(gathered, mean, weather.paints[PAINT[family].with], PAINT[family]), coated), WEATHER[family], { place, height: positionGeometry.y, up, weather, amount, growth, cavity: open.oneMinus() });
  } else {
    surface = { color: painted, patch: signed(triplanarNoise(NOISE.patch, place.mul(0.6), blend)), fine: signed(triplanarNoise(NOISE.fbm, place.mul(3.1), blend)) };
  }
  material.vertexColors = false;
  if (material.normalMap || material.bumpMap || material.normalNode) material.normalNode = normalize(mix(normalView, material.normalNode ?? materialNormal, weather.relief.mul(coated.mul(PAINT[family]?.fills ?? 0).oneMinus())));
  const given = clamp(material.roughnessNode ?? materialRoughness, 0.22, 1);
  // From afar a slab is smaller than what the eye tells apart: polished roofs would glitter, each slab a mirror of its own.
  const roughness = slot === 'roof' ? max(given, smoothstep(10, 42, distance(cameraPosition, positionWorld)).mul(0.62)) : given;
  const rained = underWeather(surface.color, surface.moss ? mix(roughness, float(0.95), surface.moss) : roughness, { up, weather, ...surface });
  const finished = eave && slot === 'stone' ? underEave(rained, eave, weather) : rained;
  // Keep the sky and ground colour on the outside, leaving the room solver its own bounce.
  if (grade) {
    const { skyTint, earthTint, nightTint } = craft.character;
    const exposure = normalWorldGeometry.y.mul(0.5).add(0.5);
    const daylight = mix(vec3(...earthTint), vec3(...skyTint), exposure);
    const tint = mix(daylight, vec3(...nightTint), weather.dusk);
    const weight = weather.heraldry.mul(weather.exterior ?? float(1)).mul(open).mul(coated.mul(0.5).oneMinus());
    material.colorNode = finished.color.mul(mix(vec3(1), tint, weight));
  } else material.colorNode = finished.color;
  material.roughnessNode = finished.roughness;
  if (finished.shine) material.emissiveNode = (material.emissiveNode ?? materialEmissive).add(finished.shine);
  if (bakedAo) {
    material.aoNode = (material.aoNode ?? (material.aoMap ? materialAO : float(1))).mul(mix(float(0.35), float(1), open));
  }
  if (shafts) lightRooms(material, { weather, shafts });
}
