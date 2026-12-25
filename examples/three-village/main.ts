import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createHouseRecipe } from '@drusniel/procedural-house/presets';
import { createHouse, createHouseBuilder, HOUSE_WEATHER } from '@drusniel/procedural-house/three';

const PLACES = [
  { preset: 'house-tavern', x: -9, z: -6, yaw: 0.4 },
  { preset: 'house-cottage', x: 6, z: -8, yaw: -0.3 },
  { preset: 'house-smithy', x: 13, z: 4, yaw: -1.2 },
  { preset: 'prop-well', x: 0, z: 2, yaw: 0 }
];

const renderer = new THREE.WebGPURenderer({ antialias: true });
await renderer.init();
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
document.body.append(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#c9d6de');
scene.add(new THREE.HemisphereLight('#dbe9ff', '#7d7258', 1.8));
const sun = new THREE.DirectionalLight('#ffe2bd', 3.4);
sun.position.set(-16, 22, 18);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(2048);
sun.shadow.normalBias = 0.04;
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, far: 80 });
scene.add(sun);

const ground = new THREE.Mesh(new THREE.CircleGeometry(120, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#6d7a45', roughness: 1 }));
ground.receiveShadow = true;
scene.add(ground);

const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
camera.position.set(4, 9, 28);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(1, 2.5, -2);

function resize(): void {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', resize);
resize();
renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});

// All houses share this weather; changing it later costs nothing.
HOUSE_WEATHER.set({ dusk: 0.6 });

const builder = createHouseBuilder({
  createWorker: () => new Worker(new URL('@drusniel/procedural-house/worker', import.meta.url), { type: 'module' }),
  workers: 2
});
await Promise.all(PLACES.map(async ({ preset, x, z, yaw }) => {
  const { object } = await createHouse(createHouseRecipe(preset), { builder });
  object.position.set(x, 0, z);
  object.rotation.y = yaw;
  scene.add(object);
}));
builder.dispose();
document.body.dataset.ready = 'true';
