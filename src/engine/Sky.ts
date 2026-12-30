import * as THREE from 'three/webgpu';
import { atan, color, densityFogFactor, float, fog, max, mix, normalWorldGeometry, smoothstep, texture, uniform, vec2 } from 'three/tsl';
import { LAB, type Palette, type TimeId } from '../config/labConfig';
import { houseNoiseTexture } from '../kernel/materials/houseNoise.js';

const ENVIRONMENT = { width: 128, height: 64 };
/** Enough to melt the land into the horizon, and enough to hide a house at about 60 m. */
const THINNEST_FOG = 0.0042;
const THICKEST_FOG = 0.022;
/** How far the horizon goes toward the air of a palette: by night the moon keeps it cold. What the sky throws into the shade takes half as much. */
const AIR = 0.8, NIGHT_AIR = 0.3;

/** Sky, haze and the light they throw. Only a new time of day repaints the light map; the rest is uniforms. */
export class Sky {
  private readonly top = uniform(new THREE.Color());
  private readonly low = uniform(new THREE.Color());
  private readonly sunColor = uniform(new THREE.Color());
  private readonly sunAt = uniform(new THREE.Vector3(0, 1, 0));
  private readonly clouds = uniform(1);
  private readonly density = uniform(0);
  private environment: THREE.DataTexture | null = null;
  private shown = '';

  public constructor(private readonly scene: THREE.Scene) {
    const direction = normalWorldGeometry.normalize();
    const height = max(direction.y, 0);
    const noise = houseNoiseTexture() as THREE.Texture;
    const plane = direction.xz.div(height.add(0.22));
    const cover = texture(noise, plane.mul(0.09)).g.mul(0.65).add(texture(noise, plane.mul(0.27)).g.mul(0.35));
    const cloud = smoothstep(0.5, 0.78, cover).mul(smoothstep(0.02, 0.3, height)).mul(this.clouds);
    const facing = max(direction.dot(this.sunAt), 0);
    const glow = facing.pow(700).mul(2.2).add(facing.pow(24).mul(0.22)).add(facing.pow(4).mul(0.1));
    const open = mix(this.low, this.top, smoothstep(0, 0.45, height));
    const clouded = mix(open, mix(this.low, this.sunColor, 0.35), cloud.mul(0.55));
    // Two ridges on the horizon, read once round the noise so that they close on themselves.
    const round = atan(direction.x, direction.z).div(Math.PI * 2);
    const ridge = (row: number, tall: number, base: number) =>
      texture(noise, vec2(round, float(row))).level(float(0)).g.sub(0.3)
        .add(texture(noise, vec2(round.mul(5), float(row).add(0.2))).level(float(0)).g.sub(0.5).mul(0.22)).mul(tall).add(base);
    const land = (crest: ReturnType<typeof ridge>) => smoothstep(crest.add(0.002), crest.sub(0.002), direction.y);
    const far = mix(clouded.add(this.sunColor.mul(glow)), mix(this.low, this.top, 0.34).mul(0.86), land(ridge(0.31, 0.11, 0.02)));
    const near = mix(far, mix(this.low, this.top, 0.5).mul(0.66), land(ridge(0.67, 0.07, 0.006)));
    scene.backgroundNode = mix(near, this.low, smoothstep(0.02, -0.015, direction.y));
    scene.fogNode = fog(mix(this.low, color('#ffffff'), 0.02), densityFogFactor(this.density));
  }

  /** `reach` is the size of the scene in metres: one is seen from farther away the larger it is, and stays as clear. */
  public set(time: TimeId, sun: THREE.Vector3, haze: number, reach: number, palette: Palette | null = null): void {
    this.sunAt.value.copy(sun).normalize();
    this.density.value = (THINNEST_FOG + haze * haze * THICKEST_FOG) * Math.min(1, Math.max(0.3, 16 / reach));
    const shown = `${time} ${palette?.air ?? ''}`;
    if (shown === this.shown) return;
    this.shown = shown;
    const look = LAB.times[time];
    // The palette lies on the haze as light would: it changes its hue and not how bright the hour is.
    const low = new THREE.Color(look.skyLow), shade = low.clone();
    if (palette) {
      const air = new THREE.Color(palette.air);
      air.multiplyScalar((low.r + low.g + low.b) / Math.max(0.01, air.r + air.g + air.b));
      const share = time === 'night' ? NIGHT_AIR : AIR;
      low.lerp(air, share);
      shade.lerp(air, share / 2);
    }
    this.top.value.set(look.skyTop);
    this.low.value.copy(low);
    this.sunColor.value.set(look.sunColor);
    this.clouds.value = time === 'overcast' ? 1.7 : 1;
    this.paintEnvironment(new THREE.Color(look.skyTop), shade, new THREE.Color(look.ground));
    this.scene.environmentIntensity = look.fill * 0.62;
  }

  /** What the open sky gives a white wall. */
  public get daylight(): THREE.Color {
    return this.low.value.clone().lerp(this.top.value, 0.5).multiplyScalar(this.scene.environmentIntensity);
  }

  public dispose(): void {
    this.environment?.dispose();
  }

  /** A soft dome and the ground's own colour below it, for reflections and shade. */
  private paintEnvironment(top: THREE.Color, low: THREE.Color, ground: THREE.Color): void {
    const { width, height } = ENVIRONMENT;
    const data = new Float32Array(width * height * 4);
    const mixed = new THREE.Color();
    for (let row = 0; row < height; row += 1) {
      const up = Math.sin(((row + 0.5) / height - 0.5) * Math.PI);
      if (up > 0) mixed.lerpColors(low, top, Math.min(1, up / 0.62));
      else mixed.lerpColors(low, ground, Math.min(1, -up / 0.08)).multiplyScalar(0.55);
      for (let column = 0; column < width; column += 1) data.set([mixed.r, mixed.g, mixed.b, 1], (row * width + column) * 4);
    }
    const next = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
    next.mapping = THREE.EquirectangularReflectionMapping;
    next.minFilter = next.magFilter = THREE.LinearFilter;
    next.needsUpdate = true;
    this.scene.environment = next;
    this.environment?.dispose();
    this.environment = next;
  }
}
