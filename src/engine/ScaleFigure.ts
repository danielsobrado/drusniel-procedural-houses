import * as THREE from 'three/webgpu';

/** A plain wooden figure, 1.75 m tall, that shows how large a house is. */
export function createScaleFigure(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'scale-figure';
  const cloth = new THREE.MeshStandardNodeMaterial({ color: '#5d4a63', roughness: 0.9 });
  const wool = new THREE.MeshStandardNodeMaterial({ color: '#4a4034', roughness: 0.95 });
  const skin = new THREE.MeshStandardNodeMaterial({ color: '#c79a78', roughness: 0.75 });
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z = 0, tilt = 0): void => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.z = tilt;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  const tunic = new THREE.LatheGeometry([[0.01, 0.62], [0.235, 0.62], [0.215, 0.8], [0.165, 1.04], [0.195, 1.3], [0.16, 1.43], [0.055, 1.49]].map(([x, y]) => new THREE.Vector2(x, y)), 18).scale(1, 1, 0.72);
  add(tunic, cloth, 0, 0);
  add(new THREE.TorusGeometry(0.17, 0.016, 6, 20).rotateX(Math.PI / 2).scale(1, 1, 0.74), wool, 0, 1.04);
  for (const side of [-1, 1]) {
    add(new THREE.CapsuleGeometry(0.066, 0.5, 4, 10), wool, side * 0.085, 0.38);
    add(new THREE.SphereGeometry(0.075, 10, 8).scale(0.95, 0.62, 1.7), wool, side * 0.09, 0.045, 0.04);
    add(new THREE.CapsuleGeometry(0.047, 0.24, 4, 10), cloth, side * 0.225, 1.23, 0, side * 0.17);
    add(new THREE.CapsuleGeometry(0.037, 0.24, 4, 10), skin, side * 0.268, 0.94, 0.02, side * 0.06);
  }
  add(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 10), skin, 0, 1.52);
  add(new THREE.SphereGeometry(0.098, 18, 14).scale(0.92, 1.16, 1), skin, 0, 1.635);
  add(new THREE.SphereGeometry(0.108, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(0.95, 1.08, 1.04), wool, 0, 1.65, -0.012);
  return group;
}
