/** Bytes of pictures that nobody uses at the moment and that are kept for the next house. */
const MOST_IDLE_BYTES = 48e6;
/** A picture with its smaller copies takes a third more. */
const MIPS = 4 / 3;

const bytesOf = ({ image }) => (image?.width ?? 0) * (image?.height ?? 0) * 4 * MIPS;

/**
 * Pictures that several materials lay in the same way, uploaded once. Whoever takes one gives it back; what nobody holds
 * stays for a while and goes when newer ones need the room.
 */
export function createSharedMaps(mostIdle = MOST_IDLE_BYTES) {
  const held = new Map();
  let idle = 0;

  const drop = (key, entry) => {
    held.delete(key);
    idle -= entry.bytes;
    entry.texture.dispose();
  };
  return {
    take(key, make) {
      let entry = held.get(key);
      if (!entry) {
        const texture = make();
        entry = { texture, users: 0, bytes: bytesOf(texture) };
        held.set(key, entry);
      } else if (entry.users === 0) idle -= entry.bytes;
      entry.users += 1;
      let given = false;
      return { texture: entry.texture, release() {
        if (given) return;
        given = true;
        entry.users -= 1;
        if (entry.users > 0) return;
        idle += entry.bytes;
        // The last one given back is the last to go.
        held.delete(key);
        held.set(key, entry);
        for (const [oldest, old] of held) {
          if (idle <= mostIdle) break;
          if (old.users === 0) drop(oldest, old);
        }
      } };
    },
    /** What is held: pictures and bytes in use, and bytes kept for later. */
    get stats() {
      const all = [...held.values()];
      return { textures: all.length, used: all.reduce((sum, { users, bytes }) => sum + (users > 0 ? bytes : 0), 0), idle, saved: all.reduce((sum, { users, bytes }) => sum + Math.max(0, users - 1) * bytes, 0) };
    }
  };
}

/** The scanned and drawn surfaces of all houses on the page. */
export const HOUSE_MAPS = createSharedMaps();
