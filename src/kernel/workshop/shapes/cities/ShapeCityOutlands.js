import { arch, door, feature, path, r2, shed, slit, volume, wall, win } from './ShapeCityParts.js';

/** What was given up: no roof, no glass, nobody inside. The stone tells whose it was. */
const fallen = (st, id, label, { ruin, ...o }) => volume(st, id, label, {
  surface: 'masonry', stonework: st.surface === 'masonry' ? st.stonework : st.wall.stonework, roof: { family: 'flat' }, crown: null, interior: 'none', decorate: false, taper: 1,
  shutters: false, windowBoxes: false, chimney: false, age: Math.min(1, st.age + 0.35), ivy: Math.min(1, st.ivy * 1.3), base: { style: 'batter', height: 0.7, out: 0.2 }, thickness: 0.5, ...o,
  ruin,
});
const patched = (primitive, ruin) => ({ ...primitive, ruin });
const broken = (st, id, label, { ruin, ...o }) => patched(wall(st, id, label, { surface: 'masonry', automaticGates: false, thickness: 0.6, ...o }), ruin);
const timber = { floor: 'timber', supports: 'timber', railing: 'timber' };

export const RUIN_BLUEPRINTS = {
  'ruin-house': (st) => [
    patched(fallen(st, 'shell', 'Fallen house', { w: 7.6, d: 5.8, h: st.storey * 1.35, openings: [
      door('door', 'front', 0.35), win('window', 'front', -0.6, 1), win('back', 'back', [-0.55, 0.5], 1), win('end', 'left', 0, 1)] }), { amount: 0.85, at: 0.62, width: 0.62 }),
    broken(st, 'yard', 'Fallen yard wall', { at: [1.2, r2(5.8 * st.scale / 2 + 3)], length: 8, bend: 0.8, height: 1.3, ruin: { amount: 0.8, at: 0.6, width: 0.7 } })],

  'ruin-tower': (st) => [
    patched(fallen(st, 'tower', 'Broken tower', { w: 5.4, d: 5.4, h: 9.6, levels: 3, footprint: st.tower.footprint, corner: 0.3, thickness: 0.7, base: { style: 'batter', height: 1.4, out: 0.35 },
      openings: [door('door', 'front', 0), slit('loop', 'right', 0, 3.6), win('high', 'front', 0, 5.4, { height: 1.4 }), slit('loop-back', 'back', 0, 3.2)] }), { amount: 0.9, at: 0.7, width: 0.72 }),
    broken(st, 'stub', 'Stub of a curtain wall', { at: [r2(5.4 * st.scale / 2 + 2.6), 0.2], length: 5.4, height: 3.6, thickness: 1, ruin: { amount: 0.9, at: 0.95, width: 0.9 } })],

  'ruin-hall': (st) => {
    const w = 14, d = 7;
    return [patched(fallen(st, 'hall', 'Roofless hall', { w, d, h: st.storey * 1.9, thickness: 0.6, openings: [
      arch('portal', 'front', 0, { width: 2.4, height: 3.2 }), win('window', 'front', [-0.8, -0.45, 0.45, 0.8], 1.4, { width: 0.9, height: 2 }),
      win('back', 'back', [-0.75, -0.3, 0.3, 0.75], 1.4, { width: 0.9, height: 2 }), win('gable', 'left', 0, 1.6, { width: 1.2, height: 2.4 })],
    features: [feature('pier', 'buttress', 'back', [-0.95, 0, 0.95], { width: 0.7, depth: 0.8, height: 2.4 })] }), { amount: 0.8, at: 0.35, width: 0.6 }),
    patched(fallen(st, 'annex', 'Fallen annex', { at: [r2(-(w * st.scale) / 2 - 2.4 * st.scale + 0.1), -0.6], w: 4.8, d: 4.6, h: st.storey, openings: [door('door', 'front', 0)] }), { amount: 0.9, at: 0.55, width: 0.8 })];
  },

  'ruin-wall': (st) => [
    broken(st, 'west', 'Breached wall', { at: [-5, 0], length: 11, bend: 0.8, height: 4.6, thickness: 1.1, base: { style: 'batter', height: 1, out: 0.25 }, ruin: { amount: 0.92, at: 0.98, width: 0.7 } }),
    broken(st, 'east', 'Leaning remnant', { at: [6.4, 0.7], rotation: 8, length: 7, height: 3.4, thickness: 1.1, base: { style: 'batter', height: 1, out: 0.25 }, ruin: { amount: 0.85, at: 0.1, width: 0.8 } })],
};

/** Outposts: somebody watches a road or a border from here, and can hold out until help comes. */
export const POST_BLUEPRINTS = {
  // A ring of stakes, a lookout, and a hut to sleep in.
  'post-watch': (st) => {
    const ring = (id, at, rotation, length, extra) => wall(st, id, 'Stake ring', { at, rotation, length, bend: 0, height: 2.7, surface: 'planks', boarding: 'stakes', thickness: 0.3, automaticGates: false, ...extra });
    return [
      volume(st, 'lookout', 'Lookout', { at: [-3, -2.6], w: 3.6, d: 3.6, h: 7.4, levels: 2, surface: st.tower.surface, footprint: st.tower.footprint, decorate: false, chimney: false,
        openings: [door('door', 'front', 0), win('watch', 'front', 0, 5, { height: 1.3 }), win('watch-side', 'left', 0, 5, { height: 1.3 }), slit('loop', 'right', 0, 3)],
        features: [feature('gallery', 'balcony', 'front', 0, { width: 2.6, depth: 0.9, bottom: 4.6, height: 1 })] }),
      volume({ ...st, stilts: 0 }, 'hut', 'Guard hut', { at: [2.8, -2.6], w: 4.8, d: 4, decorate: false, openings: [door('door', 'front', -0.3), win('window', 'front', 0.6, 1)] }),
      ring('ring-back', [0, -6.4], 0, 13), ring('ring-left', [-6.6, -0.8], 90, 11), ring('ring-right', [6.6, -0.8], 90, 11),
      ring('ring-front-left', [-4.2, 4.8], 0, 4.8), ring('ring-front-right', [4.2, 4.8], 0, 4.8)];
  },

  // A gate over the road, with a place to stand above it.
  'post-toll': (st) => [
    volume(st, 'gatehouse', 'Road gate', { w: 6, d: 4.4, h: 5.6, levels: 2, surface: st.tower.surface, decorate: false, chimney: false, axis: 'width',
      openings: [arch('gate', 'front', 0, { width: 2.8, height: 3 }), arch('gate-in', 'back', 0, { width: 2.8, height: 3 }), win('guard', 'front', [-0.6, 0.6], 3.7, { height: 1 })] }),
    ...[-1, 1].map((s) => wall(st, `fence-${s < 0 ? 'left' : 'right'}`, 'Road fence', { at: [r2(s * (3 * st.scale + 3.4)), 0], length: 6.6, height: 2.6, thickness: st.wall.surface === 'planks' ? 0.3 : 0.7, automaticGates: false })),
    shed(st, 'stores', 'Stores', { at: [r2(3 * st.scale + 3), -3.6], w: 4.2, d: 3.2, storey: 2.3, openings: [door('door', 'front', 0)] })],

  // Tents of wood round a fire place, and a platform to look out from.
  'post-camp': (st) => [
    volume({ ...st, stilts: 0 }, 'longhut', 'Sleeping hut', { at: [0, -3.4], w: 9, d: 4.2, decorate: false, openings: [door('door', 'front', 0), win('window', 'front', [-0.7, 0.7], 1)] }),
    shed(st, 'smithy', 'Field smithy', { at: [-6, 1.4], rotation: 90, w: 4, d: 3.2, storey: 2.3, openings: [arch('open', 'front', 0, { width: 2.8, height: 1.9 })] }),
    path(st, 'platform', 'Lookout platform', { at: [6, 0.6], rotation: 90, length: 4, width: 2.6, elevation: 3, mode: 'walkway', support: 'piers', style: timber }),
    path(st, 'platform-stair', 'Platform steps', { at: [6, 4.9], rotation: -90, length: 4.4, width: 1.1, rise: 3, mode: 'stairs', style: timber }),
    wall(st, 'windbreak', 'Windbreak', { at: [0, -7.2], length: 15, bend: -1.6, height: 2.4, surface: 'planks', boarding: 'stakes', thickness: 0.3, automaticGates: false })],
};
