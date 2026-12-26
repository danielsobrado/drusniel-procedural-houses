/** Says that a step is done, and by its name what it was. */
export type Lap = (step: string) => void;

/** Times the steps of a build one after the other. */
export function stopwatch(): { readonly steps: Readonly<Record<string, number>>; readonly lap: Lap } {
  const steps: Record<string, number> = {};
  let last = performance.now();
  return {
    steps,
    lap(step) {
      const now = performance.now();
      steps[step] = (steps[step] ?? 0) + now - last;
      last = now;
    }
  };
}
