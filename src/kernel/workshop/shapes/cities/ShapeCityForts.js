import { door, path, r2, win } from './ShapeCityParts.js';
import { dwelling, each, fittings } from './ShapeCityFittings.js';

/** Orcs close a ring of sharpened logs round a fire, with towers on it, and live in log halls under grass. */
const HIDE = '#a5835a', RED = '#8e3a30', AMBER = '#ffb04a';
const degrees = (a) => (a * Math.PI) / 180;

/** A log hall under turf, with beams that cross over its gable. */
function hall(st, id, label, { at, turn = 0, w, d, h = 2.6, rise = 2, elevation = 0, chimney = true, axis = 'width', openings, features = [], posts }) {
  return dwelling(st, id, label, { at, rotation: turn, w, d, h, elevation, posts, surface: 'planks', boarding: 'logs', axis, thickness: 0.3, shutters: false, chimney,
    roof: { family: 'gable', rise, overhang: 0.6, sweep: 0.12, sag: 0.16, cover: 'turf', heads: 'crossed' },
    openings: openings ?? [door('door', 'front', -0.1, { width: 1.2, height: 2.05 }), win('right', 'front', 0.75, 1, { width: 0.7, height: 0.7 }), win('left', 'front', -0.8, 1, { width: 0.7, height: 0.7 }), win('end', 'right', 0, 1, { width: 0.7, height: 0.7 })], features });
}

const camp = (at = [0, 0]) => {
  const near = (x, z) => [r2(at[0] + x), r2(at[1] + z)];
  return [
    { is: 'paving', at, radius: 4.2, count: 74 }, { is: 'campfire', at, radius: 0.85 },
    ...each('bench', [[-2.1, 1.1, 60], [2.1, 1.3, -60], [-1.4, -2, -30]].map(([x, z, turn]) => [...near(x, z), turn]), { length: 2 }),
    { is: 'cauldron', at: near(2.2, -1.5), radius: 0.4 }, { is: 'cauldron', at: near(-3.2, -0.6), radius: 0.36, fire: 'no' }, { is: 'stores', at: near(3.6, -0.4), count: 2, radius: 0.5, kind: 'barrels' }
  ];
};

const yard = (at) => {
  const near = (x, z) => [r2(at[0] + x), r2(at[1] + z)];
  return [...each('target', [near(-1.6, 0), near(0.2, -0.5)]), ...each('dummy', [near(1.6, 0), near(2.8, -0.6)]), { is: 'weapon-rack', at: near(-3.8, 0.2), width: 2 }];
};

/** A lookout on tall legs. It is reached by a flight of planks from the ground. */
const tower = (id, at, turn, height, radius = 1.6) => fittings(id, 'Lookout', [
  { is: 'platform', width: r2(radius * 2.7), depth: r2(radius * 2.7), height, sides: 'front back left right', gaps: [['front', 0, 1.5], ['left', 0, 1.3], ['right', 0, 1.3]] },
  { is: 'lookout', y: height, radius, height: 2.3, rail: 0 }, { is: 'boardwalk', at: [0, r2(radius * 1.35)], to: [0, r2(radius * 1.35 + height * 1.15)], height, rise: r2(0.05 - height), rail: 'both', width: 1.4 },
  { is: 'lantern', at: [r2(radius * 1.2), r2(radius * 1.2)], y: r2(height + 2), reach: 0, color: AMBER }], at, turn);

/** Two towers of logs with a gate between them and a great tusk before each. */
const gateway = (id, at, turn, ajar = 0) => fittings(id, 'Tusk gate', [
  { is: 'log-tower', at: [-3.5, 0], width: 2.8, height: 5.2 }, { is: 'log-tower', at: [3.5, 0], width: 2.8, height: 5.2 }, { is: 'gate', at: [0, 0.3], width: 3.9, height: 3.4, ajar }, { is: 'tusks', at: [0, 1.75], width: 3.8, height: 4.8 },
  ...each('banner', [[-3.5, 1.66], [3.5, 1.66]], { y: 4.1, width: 1.05, height: 2.2, color: RED }), { is: 'skull', at: [0, 0.62], y: 2.95, size: 1.5, horns: 0.9 }, ...each('lantern', [[-1.7, 2.3, 180], [1.7, 2.3]], { height: 2.3, color: AMBER, reach: 0.4 })], at, turn);

function forge(st, at, turn) {
  return [
    dwelling(st, 'smithy', 'Smithy roof', { at, rotation: turn, w: 4.2, d: 3.6, h: 2.6, surface: 'planks', roof: { family: 'gable', axis: 'depth', rise: 1.5, overhang: 0.45, sweep: 0.1, sag: 0.2, cover: 'boards' }, openings: [], interior: 'none', posts: false }),
    fittings('forge', 'Forge', [{ is: 'forge', at: [0, -0.7], width: 2 }, { is: 'weapon-rack', at: [1.55, -1.2], width: 1 }, { is: 'stores', at: [-2.9, 0.4], count: 2, radius: 0.5 }], at, turn)
  ].map((p) => (p.id === 'smithy' ? { ...p, posts: { feet: [[-1.9, -1.6], [1.9, -1.6], [1.9, 1.6], [-1.9, 1.6]], beams: [[-1.9, -1.6, 1.9, -1.6], [-1.9, 1.6, 1.9, 1.6], [-1.9, -1.6, -1.9, 1.6], [1.9, -1.6, 1.9, 1.6]] } } : p));
}

/** The chief lives over a store of stone, with a gallery round the door. */
function chief(st, at, turn = 0) {
  const base = 2.9;
  return [
    dwelling(st, 'store', 'Stone store', { at, rotation: turn, w: 7.2, d: 5.4, h: base, surface: 'masonry', stonework: 'fieldstone', thickness: 0.5, corner: 0.5, shutters: false, roof: { family: 'flat' }, crown: null,
      openings: [door('gate', 'front', -0.3, { width: 1.5, height: 2.2 }), win('loop', 'left', 0, 1.1, { width: 0.6, height: 0.7 }), win('loop-right', 'right', 0, 1.1, { width: 0.6, height: 0.7 })] }),
    { ...hall(st, 'chief', 'Chief\'s hall', { at, turn, w: 5.6, d: 5.2, h: 2.7, rise: 2.9, elevation: r2(base + 0.12), posts: false, axis: 'depth', chimney: true,
      openings: [door('door', 'front', 0, { width: 1.3, height: 2.1 }), win('left', 'front', -0.9, 1, { width: 0.7, height: 0.7 }), win('right', 'front', 0.9, 1, { width: 0.7, height: 0.7 }), win('side', 'left', 0, 1, { width: 0.8, height: 0.8 })] }) },
    fittings('gallery', 'Gallery', [
      { is: 'platform', at: [0, 0.6], width: 9.6, depth: 7.8, height: r2(base + 0.12), sides: 'front left right', gaps: [['right', 0, 1.4], ['left', 1.2, 1.4]] },
      { is: 'skull', at: [0, 3.35], y: r2(base + 4.7), size: 1.6, horns: 0.8 }, ...each('banner', [[-2.6, 4.62], [2.2, 4.62]], { y: 2.7, width: 0.8, height: 1.7, color: RED }), { is: 'shield', at: [1.22, 2.78], y: 4.75 }, { is: 'shield', at: [-1.22, 2.78], y: 4.75, color: '#3c4a52' },
      { is: 'awning', at: [-6, 2.6], width: 2.4, depth: 2.2, height: 2.3, color: RED }, { is: 'stores', at: [-6, 2.6], count: 3, radius: 0.7 }, { is: 'stores', at: [3.6, 5.2], count: 2, radius: 0.5, kind: 'barrels' }], at, turn)
  ];
}

function warFort(st) {
  const ring = (a, out = 0) => [r2(Math.sin(degrees(a)) * (20 + out)), r2(Math.cos(degrees(a)) * (14 + out))];
  const arc = (from, to) => {
    const steps = Math.max(2, Math.round((to - from) / 11));
    return Array.from({ length: steps + 1 }, (_, i) => ring(from + ((to - from) * i) / steps));
  };
  const stretch = (id, from, to) => fittings(id, 'Palisade', [{ is: 'palisade', points: arc(from, to), height: 3.5 }]);
  const faced = (a) => -a, [gx, gz] = ring(-20), out = (d, side = 0) => [r2(gx + Math.sin(degrees(-13)) * d + Math.cos(degrees(-13)) * side), r2(gz + Math.cos(degrees(-13)) * d - Math.sin(degrees(-13)) * side)];
  const post = (id, a) => fittings(id, 'Log tower', [{ is: 'log-tower', width: 2.9, height: 5.2 }, { is: 'banner', at: [0, 1.72], y: 4, width: 1, height: 2, color: RED }], ring(a), faced(a));
  return [
    gateway('gate', [gx, gz], 13, 0), stretch('wall-east', -5.5, 46), post('tower-east', 50), stretch('wall-north-east', 54, 172), stretch('wall-north-west', 188, 270), post('tower-west', -86), stretch('wall-west', -82, -34.5),
    tower('lookout-east', [16.4, -2.4], 70, 3.4), tower('lookout-north', [-5.6, -10.2], 20, 3.6),
    ...chief(st, [5.4, -6.6], 0), hall(st, 'lodge', 'Warriors\' lodge', { at: [-9.6, -5.6], turn: -12, w: 6.4, d: 4.6 }), hall(st, 'lodge-side', 'Lodge wing', { at: [-7.7, -2.6], turn: -12, w: 3.8, d: 4.2, h: 2.2, rise: 1.7, axis: 'depth', chimney: false, openings: [door('door', 'front', 0, { width: 1.1, height: 1.9 })] }),
    ...forge(st, [-14.2, -3.2], -18), hall(st, 'cabin', 'Cabin', { at: [11.8, 3], turn: 16, w: 6.2, d: 4 }),
    fittings('yard', 'Fighting yard', [...camp([0, 1.6]), ...yard([-8, 3.4]), { is: 'pen', at: [5.2, 8.4], width: 7, depth: 4.6, height: 1, weave: 'rails' }, ...each('pig', [[4, 8, 60], [5.8, 7.4, -40], [6.8, 9, -100]], { tusks: 1, size: 1.25 }), { is: 'pig', at: [4.8, 9.4], turn: 100, size: 0.7, color: '#b9a48c' },
      ...each('awning', [[-13.6, 2.4, -20], [11.6, 7.6, 20], [-1.8, -7.4, 0]], { color: HIDE }), ...each('stores', [[-13.6, 2.4], [-1.8, -7.6], [14.8, 0]], { count: 4 }), ...each('lantern', [[2.8, 5, 0], [-4.6, 7.6, 180], [-2.6, -3.6, 0], [8, -1.6, 0]], { color: AMBER }),
      { is: 'rope-bridge', at: [-3.2, -9.6], to: [0.8, -6.8], height: 3.55, rise: -0.5, sag: 0.4 }, { is: 'rope-bridge', at: [10.2, -6], to: [14.2, -3.4], height: 3.05, rise: 0.3, sag: 0.4 }, { is: 'skull', at: [-7.25, -0.38], y: 3.2, turn: -12, size: 1.1 }, { is: 'shield', at: [-6.35, -0.36], y: 1.5, turn: -12 }, { is: 'bones', at: [1, 4.6], count: 8 }]),
    fittings('stream', 'Stream', [{ is: 'water', flow: 'stream', points: [[-27, -16], [-25.4, -6], [-23.6, 3], [-18.4, 12], [-8, 19], [4, 21], [16, 20], [27, 21.6]], width: 3.2, bank: 1.1 },
      { is: 'boardwalk', at: out(2.4), to: out(9.6), height: 0.25, arch: 0.75, width: 2.9, rail: 'both' }, { is: 'waterwheel', at: [-17.2, 12.6], turn: 45, y: -0.25, radius: 1.5 }, ...each('reeds', [[-22, 7.2], [-13.4, 17.6], [6, 19.2], [18, 21.8]]),
      ...each('spikes', [[...out(9, -5.4), 13], [...out(9.4, 5.6), 13], [...out(12.6, -4.6), 13]], { length: 3.2 }), ...each('boulder', [[-20, 8.4], [-16, 13.4], [-22.2, 0.4], [12, 17.4], [20.6, 16]], { radius: 1.1 }),
      ...each('boulder', [[-27.4, -17.2], [-28.6, -16], [-25.8, -17], [28.4, 21], [28.2, 22.8], [27.4, 19.6]], { radius: 1 }), ...each('reeds', [[-26.4, -14.6], [-27.8, -14.8], [26, 22.4], [26.2, 20.4]]), { is: 'lantern', at: out(12.4, 3.4), color: AMBER }, ...each('skull-post', [out(10.4, 3), out(10.6, -3)])]),
    fittings('wood', 'Wood', [...each('fir', [[-29, 6], [-26.4, 14], [-21, 19.6], [-30, -4], [-24, -14.6], [-14, -19], [-3, -20.4], [18, -17.4], [27, -9], [29.6, 1.6], [25.4, 14.4]], { height: 10 }), ...each('fir', [[-32, 12], [-8.6, -20], [8, -21], [23.6, -15], [31, -6], [28, 9]], { height: 7.4 }),
      ...each('swamp-tree', [[-19, -17.4, 30], [2.6, -21, 130], [13, -19.6, 250], [28.8, -14, 10], [30.6, 6, 90], [-29, -11, 200]], { height: 8.4, moss: 0, crown: 1.25 })])
  ];
}

export const FORT_BLUEPRINTS = {
  'house-turf-lodge': (st) => [hall(st, 'lodge', 'Turf lodge', { at: [0, 0], w: 6.6, d: 4.6 }), fittings('lodge-things', 'Things at the lodge', [{ is: 'stores', at: [-4.3, 1.4], count: 3 }, { is: 'skull', at: [0.4, 2.62], y: 2.35, size: 0.9 }, { is: 'shield', at: [1.35, 2.62], y: 1.3 }, { is: 'awning', at: [4.9, 0.4], color: HIDE }, { is: 'weapon-rack', at: [4.9, 0.2] }])],
  'fort-chief': (st) => [...chief(st, [0, 0]), path(st, 'gallery-steps', 'Gallery steps', { at: [6.9, 0.6], rotation: 180, length: 4.6, width: 1.4, rise: 3, mode: 'stairs', style: { floor: 'timber', supports: 'timber', railing: 'timber' } })],
  'shop-war-forge': (st) => forge(st, [0, 0], 0),
  'tower-tusk-gate': () => [gateway('gate', [0, 0], 0, 0), fittings('wings', 'Palisade', [{ is: 'palisade', points: [[-14, 1.6], [-9, 0.3], [-5, 0]] }, { is: 'palisade', points: [[5, 0], [9, 0.3], [14, 1.6]] }, ...each('spikes', [[-8, 4.6], [8, 4.6]])])],
  'tower-lookout': () => [tower('lookout', [0, 0], 0, 3.6)],
  'fort-camp': () => [fittings('camp', 'Camp', [...camp(), ...yard([-1, -6]), ...each('awning', [[-6.4, 0.6, 20], [6.6, 0, -20]], { color: HIDE }), ...each('stores', [[-6.4, 0.6], [6.6, 0]], { count: 4 }), ...each('skull-post', [[-3.6, 5.4], [3.6, 5.4]])])],
  'fort-pen': () => [fittings('pen', 'Boar pen', [{ is: 'pen', width: 7.4, depth: 5, height: 1, weave: 'rails' }, ...each('pig', [[-1.4, -0.4, 60], [0.6, -1, -40], [1.8, 0.8, -100]], { tusks: 1, size: 1.25 }), { is: 'stores', at: [4.6, 1.4], count: 3 }, { is: 'lantern', at: [-4.2, 1.6], turn: 180, color: AMBER }])],
  'fort-war': warFort
};
