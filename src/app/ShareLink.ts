import { LAB } from '../config/labConfig';
import { normalizeProject, type Project } from './Project';
import { exampleWalls } from './walls';

const HASH_KEY = '#house=';
const CHUNK = 0x8000;

async function transform(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> {
  const result = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(result).arrayBuffer());
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let start = 0; start < bytes.length; start += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(start, start + CHUNK));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

/** A link that opens this project. Throws when it would be too long to send. */
export async function createShareLink(page: string, project: Project): Promise<string> {
  // Untouched walls come back by themselves.
  const plain = project.mode !== 'walls' && JSON.stringify(project.walls) === JSON.stringify(exampleWalls());
  const text = new TextEncoder().encode(JSON.stringify(plain ? { ...project, walls: undefined } : project));
  const data = toBase64Url(await transform(text, new CompressionStream('deflate-raw')));
  if (data.length > LAB.limits.shareLink) throw new Error('This is too large for a link. Save the project as a file instead.');
  return `${page.split('#')[0]}${HASH_KEY}${data}`;
}

/** The project in a link's hash, or null when the hash holds none. */
export async function readShareLink(hash: string): Promise<Project | null> {
  if (!hash.startsWith(HASH_KEY)) return null;
  const bytes = await transform(fromBase64Url(hash.slice(HASH_KEY.length)), new DecompressionStream('deflate-raw'));
  return normalizeProject(JSON.parse(new TextDecoder().decode(bytes)));
}
