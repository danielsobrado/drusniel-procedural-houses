/**
 * An opening in the resolver's vocabulary. `centerX` is measured from the
 * facade centre and `bottom` from the storey base. Rectangular heads keep the
 * resolver's minimum radius (half the width) so their total height survives
 * resizing; `rectangular` tells the builders not to arch them.
 */
export function openingShape({ centerX, bottom, width, height, arch = false, door = false }) {
  const radius = width / 2;
  return {
    centerX,
    surfaceX: centerX,
    bottom,
    width,
    springHeight: Math.max(0.3, height - radius),
    radius,
    rectangular: !arch,
    door,
  };
}
