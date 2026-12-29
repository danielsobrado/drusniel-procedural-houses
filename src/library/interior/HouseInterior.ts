/** A hole in the house: its foot's middle, which way is out in plan, and its size. House frame, metres. */
export interface HouseOpening {
  readonly kind: 'door' | 'window' | 'arch';
  readonly centre: readonly [number, number, number];
  readonly normal: readonly [number, number];
  readonly width: number;
  readonly height: number;
  readonly depth: number;
}

/** An opening that lets light into a room. */
export interface HouseRoomOpening extends HouseOpening {
  /** Metres from it to the wall across the room. */
  readonly reach: number;
}

/** What stands in a room, and which way it faces. */
export interface HousePiece {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

export interface HouseRoom {
  readonly pieces: readonly HousePiece[];
  /** What it is for, such as `tavern`, `guest` or `store`. */
  readonly use: string;
  readonly floor: number;
  readonly ceiling: number;
  /** Square metres. */
  readonly area: number;
  /** A free spot well inside, to stand on. */
  readonly middle: readonly [number, number];
  readonly bounds: readonly [number, number, number, number];
  readonly openings: readonly HouseRoomOpening[];
  /** Where a fire burns, if one does. */
  readonly lights?: readonly { readonly at: readonly [number,number,number]; readonly strength: number }[];
  readonly fire: readonly [number, number, number] | null;
}

/** A way that leads through what would stop a body: a doorway, steps before one, or a ladder to a room above. It rises evenly. */
export interface HouseWay {
  readonly kind: 'door' | 'steps' | 'ladder';
  readonly from: readonly [number, number, number];
  readonly to: readonly [number, number, number];
  readonly width: number;
}

/** What there is behind the doors of a house that was built to be walked into. */
export interface HouseInterior {
  readonly rooms: readonly HouseRoom[];
  /** The ways that a walk map has to know to get into every room. */
  readonly ways: readonly HouseWay[];
  /** Every opening of the house, of rooms or not. */
  readonly openings: readonly HouseOpening[];
}
