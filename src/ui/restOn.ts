/**
 * Tells when a mouse has come to rest on another of the things that `idAt` names, and with `undefined` at once when it left them.
 * Things that change under a mouse that lies still do not count: whoever undoes a step has not chosen what lies there now.
 */
export function restOn(area: HTMLElement, idAt: (event: Event) => string | undefined, onRest: (id: string | undefined) => void, milliseconds: number): { stop(): void } {
  let last = '';
  let over: string | undefined;
  let timer = 0;
  const stop = (): void => {
    window.clearTimeout(timer);
    over = undefined;
  };
  area.addEventListener('pointermove', (event) => {
    const place = `${event.clientX} ${event.clientY}`;
    if (event.pointerType !== 'mouse' || place === last) return;
    last = place;
    const id = idAt(event);
    if (id === over) return;
    window.clearTimeout(timer);
    over = id;
    if (id === undefined) onRest(undefined);
    else timer = window.setTimeout(() => onRest(id), milliseconds);
  });
  area.addEventListener('pointerleave', () => {
    stop();
    last = '';
    onRest(undefined);
  });
  return { stop };
}
