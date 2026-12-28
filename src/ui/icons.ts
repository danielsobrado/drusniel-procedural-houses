/** Stroke icons on a 24 unit grid. */
const PATHS = {
  house: 'M3.5 11.5 12 4l8.5 7.5M6 9.5V20h12V9.5M10 20v-5.5h4V20',
  village: 'M2.5 20v-7l5-4.5 5 4.5v7zM12.5 11l4-3.5 5 4.5v8h-9M6.5 20v-4h2v4M17 20v-4h2v4M9 9V5l3.5-2.5L16 5v2.5',
  walls: 'M3 20V6h3.5v3H10V6h4v3h3.5V6H21v14h-6v-3.5a3 3 0 0 0-6 0V20z',
  walk: 'M13.5 3a1.8 1.8 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600ZM8 12l1.500-3.500L13 8l2.500 3.500L18.500 12.500M13 8l-1.500 6 3 3 .5 4.500M11.500 14 10 18l-3 3',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.800v4.400M9 14.800v4.400',
  star: 'm12 3.500 2.600 5.400 5.900.8-4.300 4.100 1.100 5.900L12 16.900l-5.300 2.800 1.100-5.900L3.500 9.700l5.900-.8z',
  shape: 'M4 20V11l8-7 8 7v9zM4 11h16M12 4v7M12 11v9',
  resize: 'M8 16H4v4M4 20l6-6M16 8h4V4M20 4l-6 6M4 11V4h7M20 13v7h-7',
  paint: 'M5 4h12v5H5zM17 6h3v5h-9v3M9.5 14h3v7h-3z',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  more: 'M4.5 7h15M4.5 12h15M4.5 17h15',
  close: 'M6 6l12 12M18 6 6 18',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 20 20',
  chevron: 'm9 6 6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  check: 'm5 12 5 5L20 7',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  unlock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.8-1.2',
  reset: 'M4 5v5h5M4.6 10a8 8 0 1 1-.4 4',
  shuffle: 'M3 7h3.5l9 10H21M3 17h3.5l2.6-2.9M12.6 10.2 15.5 7H21M18 4l3 3-3 3M18 14l3 3-3 3',
  // Twenty sides.
  dice: 'm12 2.500 8.200 4.750v9.500L12 21.500l-8.200-4.750v-9.500zM12 7.500 7 15.500h10zM12 2.500v5M20.200 7.250 12 7.500 3.800 7.250M3.800 16.750 7 15.500 3.800 7.250M20.200 16.750 17 15.500l3.200-8.250M7 15.500l5 6 5-6',
  library: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  look: 'M12 3a9 9 0 1 0 0 18c1.6 0 2-1 1.6-2.2-.5-1.5.3-2.8 2-2.8H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10ZM7.5 12h.01M9.5 7.8h.01M14.5 7.8h.01',
  surface: 'm12 4 9 4.5-9 4.5-9-4.5zM3 12.5 12 17l9-4.5M3 16.5 12 21l9-4.5',
  material: 'm12 3 8 7-8 11L4 10zM4 10h16M9 10l3 11 3-11-3-7z',
  light: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4',
  scene: 'M3 19 8 9l4 4 3-6 6 12zM2 19h20',
  camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 10a3.2 3.2 0 1 0 0 6.4A3.2 3.2 0 0 0 12 10Z',
  frame: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M12 9.5v5M9.5 12h5',
  compare: 'M12 3v18M10 5H4v14h6M14 5h6v14h-6M17 9v6',
  turntable: 'M3 13c0 2.5 4 4.5 9 4.5s9-2 9-4.5-4-4.5-9-4.5M14 5.5l-3 3 3 3',
  open: 'M3 19V5h6l2 3h9v3M3 19l3-8h16l-3 8z',
  save: 'M12 4v11M7.5 11l4.5 4.5L16.5 11M4 19.5h16',
  cube: 'm12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 9h.01',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 16.8h.01',
  draw: 'M4 20c3-6 6 1 9-5s-2-7 1-10M14 5l3-2 4 4-3 2zM4 20h.01',
  carve: 'M3 20V6h18v14h-5v-5a4 4 0 0 0-8 0v5zM3 10h5M16 10h5M12 6v4',
  path: 'M9 21c-4-5 8-6 4-11S14 4 15 3M15 21c-3-5 7-6 4-11s0-6 0-7',
  terrace: 'M2 20h20M4 20v-6h5v6M9 14V9h6v5h5v6M6.500 11V5.500M4.500 7.500l2-2 2 2',
  raise: 'M3 20v-7h5V9h8v4h5v7zM12 6V2M9.5 4 12 1.5 14.5 4',
  edit: 'M5 3l13 8-6 1.4L9 18zM12.5 13l4 6',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 11v5.5M12 7.8h.01'
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName): string {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;
}

export function isIconName(name: string): name is IconName {
  return Object.hasOwn(PATHS, name);
}
