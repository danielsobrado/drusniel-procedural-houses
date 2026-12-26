import {
  CanvasTexture, Color, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, type MeshStandardNodeMaterial, type Texture
} from 'three/webgpu';
import { workshopMapsReady } from '../../kernel/workshop/ProceduralWorkshopPbrLoader.js';

const MAPS = ['map', 'normalMap', 'bumpMap', 'aoMap', 'roughnessMap', 'metalnessMap'] as const;
const WAIT_MS = 20_000;

/** Waits until every picture a material asked for is there. A missing one is an error: a file never leaves with half its textures. */
export async function mapsReady(material: MeshStandardNodeMaterial, name: string, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  let stop = (): void => {};
  const late = new Promise<never>((_, reject) => {
    const timer = setTimeout(() => reject(new Error(`The textures of ${name} did not arrive in ${WAIT_MS / 1000} s.`)), WAIT_MS);
    const abort = (): void => reject(signal?.reason as Error);
    signal?.addEventListener('abort', abort);
    stop = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    };
  });
  const arrived = async (): Promise<void> => {
    await workshopMapsReady(material);
    for (const slot of MAPS) {
      const image = material[slot]?.image as { decode?: () => Promise<void> } | undefined;
      await image?.decode?.();
    }
  };
  try {
    await Promise.race([arrived().catch(() => { throw new Error(`The textures of ${name} could not be loaded.`); }), late]);
  } finally {
    stop();
  }
}

/** glTF turns a texture about its corner, and we about its middle. */
export function aboutCorner(texture: Texture): Texture {
  const { repeat, rotation, center, offset } = texture;
  const c = Math.cos(rotation);
  const s = Math.sin(rotation);
  offset.set(
    offset.x + center.x - repeat.x * (c * center.x + s * center.y),
    offset.y + center.y - repeat.y * (c * center.y - s * center.x)
  );
  center.set(0, 0);
  return texture;
}

interface Picture {
  readonly width: number;
  readonly height: number;
  readonly data: ArrayLike<number>;
}

/** What is in a texture, whether it was computed or loaded. */
function pictureOf({ image }: Texture): Picture {
  const { width, height, data } = image as { width: number; height: number; data?: ArrayLike<number> };
  if (data) return { width, height, data };
  const context = contextOf(width, height);
  context.drawImage(image as CanvasImageSource, 0, 0);
  return context.getImageData(0, 0, width, height);
}

function contextOf(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d') as CanvasRenderingContext2D;
}

/** A new picture that lies as `like` lies. */
function painted(like: Texture, name: string, { width, height }: Picture, pixel: (x: number, y: number) => readonly [number, number, number]): Texture {
  const context = contextOf(width, height);
  const pixels = context.createImageData(width, height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) pixels.data.set([...pixel(x, y), 255], (y * width + x) * 4);
  context.putImageData(pixels, 0, 0);
  const texture = new CanvasTexture(context.canvas);
  texture.name = name;
  texture.flipY = like.flipY;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.repeat.copy(like.repeat);
  texture.offset.copy(like.offset);
  texture.center.copy(like.center);
  texture.rotation = like.rotation;
  return texture;
}

/** Heights as the normals they make, for glTF knows no heights. `steep` is the height of white, in widths of the picture. */
function normalsFromHeights(source: Texture, steep: number): Texture {
  const picture = pictureOf(source);
  const { width, height, data } = picture;
  const at = (x: number, y: number): number => (data[(((y + height) % height) * width + ((x + width) % width)) * 4] as number) / 255;
  const upward = source.flipY ? -1 : 1;
  return painted(source, `${source.name || 'heights'}-normals`, picture, (x, y) => {
    const across = (at(x - 1, y) - at(x + 1, y)) * steep * width / 2;
    const along = (at(x, y - 1) - at(x, y + 1)) * steep * height / 2 * upward;
    const long = Math.hypot(across, along, 1);
    return [127.5 + 127.5 * across / long, 127.5 + 127.5 * along / long, 127.5 + 127.5 / long];
  });
}

/** Gloss in green and metal in blue, as glTF wants them; without a picture of its own, metal is what the material says throughout. */
function glossAndMetal(rough: Texture, metal: Texture | null): Texture {
  const picture = pictureOf(rough);
  const own = metal && pictureOf(metal);
  return painted(rough, `${rough.name || 'gloss'}-packed`, picture, (x, y) => {
    const from = own && (Math.floor(y * own.height / picture.height) * own.width + Math.floor(x * own.width / picture.width)) * 4 + 2;
    return [255, picture.data[(y * picture.width + x) * 4 + 1] as number, own ? own.data[from as number] as number : 255];
  });
}

const copyOf = (texture: Texture, photo: boolean): Texture => {
  const copy = aboutCorner(texture.clone());
  // A photograph is a tenth of the size as a JPEG; normals would show its blocks.
  copy.userData = { mimeType: photo ? 'image/jpeg' : 'image/png' };
  return copy;
};

/**
 * A house's material in glTF's own terms: colour, relief, gloss and shade as maps. The colour itself is left to the vertices,
 * which carry the palette; moss, rain and snow are the library's shaders and stay behind. Dispose of it with its maps.
 */
export function texturedMaterial(source: MeshStandardNodeMaterial): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: source.roughness, metalness: source.metalness, side: source.side, vertexColors: true, color: new Color(1, 1, 1) });
  material.alphaTest = source.alphaTest;
  material.transparent = source.transparent;
  const cutOut = source.transparent || source.alphaTest > 0;
  if (source.map) material.map = copyOf(source.map, !cutOut);
  if (source.normalMap) {
    const { normalMap } = source;
    const picture = (normalMap.image as Partial<Picture>).data ? pictureOf(normalMap) : null;
    // The exporter can only turn a picture round that is on a canvas.
    material.normalMap = copyOf(picture ? painted(normalMap, normalMap.name, picture, (x, y) => {
      const at = (y * picture.width + x) * 4;
      return [picture.data[at] as number, picture.data[at + 1] as number, picture.data[at + 2] as number];
    }) : normalMap, false);
    material.normalScale.copy(source.normalScale);
  } else if (source.bumpMap?.image) {
    material.normalMap = copyOf(normalsFromHeights(source.bumpMap, source.bumpScale * 0.02), false);
  }
  const { roughnessMap, metalnessMap, aoMap } = source;
  if (roughnessMap) {
    // One picture holds both in glTF. Where nothing is metal any does, for metal is multiplied by nought.
    const shared = metalnessMap === roughnessMap || (!metalnessMap && source.metalness === 0);
    material.roughnessMap = material.metalnessMap = copyOf(shared ? roughnessMap : glossAndMetal(roughnessMap, metalnessMap), true);
  } else if (metalnessMap) {
    material.metalnessMap = copyOf(metalnessMap, true);
  }
  if (aoMap) {
    material.aoMap = aoMap === roughnessMap && material.roughnessMap?.name === aoMap.name ? material.roughnessMap : copyOf(aoMap, true);
    material.aoMapIntensity = source.aoMapIntensity;
  }
  return material;
}

export function disposeWithMaps(material: MeshStandardMaterial): void {
  for (const slot of MAPS) material[slot]?.dispose();
  material.dispose();
}
