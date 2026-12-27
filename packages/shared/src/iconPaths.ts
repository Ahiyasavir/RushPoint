// RushPoint's own icon drawings, shared by both apps (change: no-stock-emoji).
//
// Ahiya, 2026-10-02: no stock emoji anywhere in the apps; icons are drawn by us. This file is the ONE
// source of the drawings as plain data (packages/shared holds no React): each icon is a list of SVG path
// strings on a 24x24 grid, stroked with the text colour (`currentColor`), round caps and joins. A part
// marked `fill` is filled with the text colour instead (a dot, a tip). Each app renders these through its
// own small `Icon` component (creator-web and play-web `components/Icon.tsx`).
//
// The language matches creator-web's builderIcons: 1.75 stroke, generous negative space, no detail that
// disappears at 16px. Pinned by scripts/test-icon-paths.ts.

export interface IconPart { d: string; fill?: boolean }

/** A circle as a path (two arcs), so every part is one `d`. */
const c = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
/** A rounded rectangle as a path. */
const rr = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;
const s = (...d: string[]): IconPart[] => d.map((x) => ({ d: x }));
const dot = (cx: number, cy: number, r = 1.1): IconPart => ({ d: c(cx, cy, r), fill: true });

export const ICON_PATHS = {
  // ── status ──
  alert: [...s('M12 3.5 2.8 19.5h18.4z', 'M12 10v4.2'), dot(12, 16.9)],
  check: s('M5 12.5l4.5 4.5L19 7.5'),
  chevronUp: s('M6 14.5l6-6 6 6'),
  checkCircle: s(c(12, 12, 8.5), 'M8 12.3l2.8 2.8L16.2 9.6'),
  info: [...s(c(12, 12, 8.5), 'M12 11v5.5'), dot(12, 7.9)],
  lock: s(rr(5, 10.5, 14, 10, 2), 'M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3', 'M12 14.5v2.5'),
  unlock: s(rr(5, 10.5, 14, 10, 2), 'M8.5 10.5V7.5a3.5 3.5 0 0 1 6.8-1.2', 'M12 14.5v2.5'),
  eye: [...s('M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z', c(12, 12, 3))],
  eyeOff: s('M3 3l18 18', 'M10.6 5.6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.7M6.6 6.7A16.6 16.6 0 0 0 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.3-1', 'M9.9 9.9a3 3 0 0 0 4.2 4.2'),
  pause: s(rr(6.5, 5, 3.5, 14, 1), rr(14, 5, 3.5, 14, 1)),
  play: s('M7.5 4.8v14.4L19 12z'),
  refresh: s('M19.5 12a7.5 7.5 0 1 1-2.2-5.3', 'M19.5 4v4h-4'),
  plus: s('M12 5v14M5 12h14'),
  close: s('M6 6l12 12M18 6L6 18'),
  search: s(c(10.5, 10.5, 6), 'M15 15l5 5'),
  sos: [...s('M5.5 17.5a6.5 6.5 0 0 1 13 0z', 'M3.5 20.5h17', 'M12 3.5v2M4.6 6.6l1.4 1.4M19.4 6.6 18 8M2.5 12.5h2M19.5 12.5h2')],
  // ── time ──
  stopwatch: s(c(12, 13.5, 7.5), 'M10 2.75h4M12 2.75v3.25M18.4 6.6l1.4-1.4M12 13.5V9.5'),
  clock: s(c(12, 12, 8.5), 'M12 7.5V12l3 2'),
  hourglass: [...s('M6.5 2.75h11M6.5 21.25h11M7.5 2.75c0 5 4.5 6.2 4.5 9.25S7.5 16.25 7.5 21.25M16.5 2.75c0 5-4.5 6.2-4.5 9.25s4.5 4.25 4.5 9.25'), { d: 'M9.2 19.6c.8-1.6 2-2.2 2.8-2.2s2 .6 2.8 2.2z', fill: true }],
  alarm: s(c(12, 13, 7.5), 'M12 9.5V13l2.5 1.5', 'M3.5 6 6.5 3.5M20.5 6l-3-2.5'),
  // ── game ──
  flag: s('M5.5 21V3.5', 'M5.5 4h11.5l-2.5 4 2.5 4H5.5'),
  finish: s('M5.5 21V3.5', rr(5.5, 4, 13, 9, 0.5), 'M9.8 4v9M14.2 4v9M5.5 8.5h13'),
  trophy: s('M8 3.5h8v5.5a4 4 0 0 1-8 0z', 'M8 5.5H4.5c0 3 1.5 4.5 3.7 4.8M16 5.5h3.5c0 3-1.5 4.5-3.7 4.8', 'M12 13v3.5M8.5 20.5h7M9.5 16.5h5v4h-5z'),
  medal: s('M8 2.5l2.5 6M16 2.5l-2.5 6', c(12, 14.5, 6), c(12, 14.5, 2.6)),
  crown: s('M3.5 18.5h17L19 8l-4.2 3.8L12 5l-2.8 6.8L5 8z', 'M4.5 21h15'),
  star: s('M12 3.2l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.6l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8z'),
  target: [...s(c(12, 12, 8.5), c(12, 12, 4.5)), dot(12, 12, 1.4)],
  bolt: s('M13.5 2.5 5 13.5h6l-1.5 8 8.5-11h-6l1.5-8z'),
  flame: s('M12.2 2.5c.4 2.7-1.4 4.1-2.8 5.8-1.5 1.7-3 3.6-3 6.1 0 3.5 2.6 6.1 5.6 6.1s5.6-2.5 5.6-6c0-2.3-1.1-3.7-2.1-5-.2 1.2-.8 2.1-1.7 2.6.4-3.5-.6-6.8-1.6-9.6z', 'M12 20.5c-1.4 0-2.5-1.1-2.5-2.7 0-1.6 1.4-2.4 2.3-3.9.9 1.4 2.7 2.4 2.7 4 0 1.5-1.1 2.6-2.5 2.6z'),
  sparkle: s('M11 3.5c.6 4.5 2.9 6.8 7.5 7.5-4.6.7-6.9 3-7.5 7.5-.6-4.5-2.9-6.8-7.5-7.5 4.6-.7 6.9-3 7.5-7.5z', 'M18.5 3v4M16.5 5h4'),
  gift: s(rr(4, 9, 16, 4, 1), 'M5.5 13v7.5h13V13', 'M12 9v11.5', 'M12 9C10.5 6 7 5.5 7 7.5S10 9 12 9zM12 9c1.5-3 5-3.5 5-1.5S14 9 12 9z'),
  puzzle: s('M5 8.5h3.2a2 2 0 1 1 3.6 0H15v3.2a2 2 0 1 1 0 3.6V19H11.8a2 2 0 1 0-3.6 0H5v-3.2a2 2 0 1 0 0-3.6z'),
  dice: [...s(rr(4, 4, 16, 16, 3)), dot(8.5, 8.5), dot(15.5, 8.5), dot(12, 12), dot(8.5, 15.5), dot(15.5, 15.5)],
  gamepad: [...s('M7 8.5h10a4.5 4.5 0 0 1 4.3 5.8l-.8 2.6a2.3 2.3 0 0 1-4 .7L15 16H9l-1.5 1.6a2.3 2.3 0 0 1-4-.7l-.8-2.6A4.5 4.5 0 0 1 7 8.5z', 'M8.5 11v3M7 12.5h3'), dot(15.5, 11.6, 1), dot(17.3, 13.4, 1)],
  backpack: s(rr(5.5, 7, 13, 14, 3), 'M9 7V5.5a3 3 0 0 1 6 0V7', 'M8.5 14.5h7v3h-7z'),
  key: s(c(8, 12, 4), 'M12 12h8.5M17.5 12v3M20.5 12v2.2'),
  compass: [...s(c(12, 12, 8.5)), { d: 'M15.5 8.5 13.3 13.3 8.5 15.5l2.2-4.8z', fill: true }],
  map: s('M3.5 6.5 9 4l6 2.5 5.5-2.5v13.5L15 20l-6-2.5-5.5 2.5z', 'M9 4v13.5M15 6.5V20'),
  pin: [...s('M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z'), dot(12, 10, 2)],
  globe: s(c(12, 12, 8.5), 'M3.5 12h17', 'M12 3.5c2.3 2.4 3.5 5.2 3.5 8.5s-1.2 6.1-3.5 8.5c-2.3-2.4-3.5-5.2-3.5-8.5S9.7 5.9 12 3.5z'),
  zone: s('M4 5.5h16v13H4z', 'M4 9.5h16M9 5.5v13', 'M13 13l2.5 2.5L19 12'),
  // ── people ──
  user: s(c(12, 8, 3.8), 'M4.5 20.5c.8-3.8 3.8-6 7.5-6s6.7 2.2 7.5 6'),
  users: s(c(9, 8.5, 3.3), 'M2.8 19.5c.6-3.3 3.1-5.2 6.2-5.2s5.6 1.9 6.2 5.2', 'M15.5 5.5a3.2 3.2 0 0 1 0 6.2M17.5 14.6c2 .6 3.4 2.3 3.8 4.9'),
  badge: [...s(rr(5, 3.5, 14, 17, 2.5), 'M9.5 3.5v2.5h5V3.5', c(12, 11.5, 2.4), 'M8.5 17.2c.6-1.6 1.9-2.5 3.5-2.5s2.9.9 3.5 2.5')],
  handshake: s('M2.5 9.5 6 6l3 1.5L12 6l3 1.5L18 6l3.5 3.5', 'M5 11.5l5 5a1.6 1.6 0 0 0 2.3-2.3M8 14.5l3 3a1.6 1.6 0 0 0 2.3-2.3M11 11l3.6 3.6a1.6 1.6 0 0 0 2.3-2.3L13.5 9', 'M19 11.5l-2 2'),
  run: [...s('M8 20.5l3-5 3 2.5V21', 'M6.5 11l3-3.5h4l2.5 3.5 3 .5', 'M11 15.5l2-5', 'M5 15.5h4l1.5-3'), dot(14.5, 4.2, 1.8)],
  // ── media / communication ──
  camera: s('M4 8h3.5l1.5-2.5h6L16.5 8H20a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z', c(12, 13.5, 3.8)),
  video: s(rr(3, 6.5, 12.5, 11, 2), 'M15.5 10.5l5.5-3v9l-5.5-3'),
  mic: s(rr(9, 3, 6, 11, 3), 'M5.5 11.5a6.5 6.5 0 0 0 13 0', 'M12 18v3M9 21h6'),
  image: [...s(rr(3.5, 4.5, 17, 15, 2), 'M3.5 16.5l5-5 4 4 2.5-2.5 5.5 5.5'), dot(15.5, 9, 1.5)],
  chat: s('M4 5.5h16a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1h-9L6.5 20.5V17H4a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1z'),
  phone: s('M6.5 3.5h2.7l1.5 4.2-2 1.4a11 11 0 0 0 6.2 6.2l1.4-2 4.2 1.5v2.7a1.5 1.5 0 0 1-1.6 1.5C10.9 18.5 5.5 13.1 5 5.1a1.5 1.5 0 0 1 1.5-1.6z'),
  device: [...s(rr(7, 2.5, 10, 19, 2.2), 'M10.5 5.5h3'), dot(12, 18.3, 1)],
  megaphone: s('M3.5 10v4h3l8 4.5v-13l-8 4.5z', 'M6.5 14l1.2 5h2.5l-1-4.2', 'M18 9.5a3.5 3.5 0 0 1 0 5'),
  radio: [...s(rr(3, 8.5, 18, 12, 2), 'M7 8.5 17 3.5', c(15.5, 14.5, 2.6), 'M6 12.5h4M6 15.5h4')],
  antenna: [...s('M5.5 5.5a9 9 0 0 0 0 13M18.5 5.5a9 9 0 0 1 0 13M8.5 8.5a4.8 4.8 0 0 0 0 7M15.5 8.5a4.8 4.8 0 0 1 0 7'), dot(12, 12, 1.6)],
  mail: s(rr(3, 5.5, 18, 13, 2), 'M3.5 7l8.5 6.5L20.5 7'),
  link: s('M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1', 'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'),
  paperclip: s('M20 11.5l-7.8 7.8a5 5 0 0 1-7-7L13 4.5a3.3 3.3 0 0 1 4.7 4.7l-7.6 7.6a1.7 1.7 0 0 1-2.4-2.4L14.5 7.5'),
  upload: s('M12 15.5V4M7.5 8.5 12 4l4.5 4.5', 'M4.5 15.5v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3'),
  // Share progress in the play menu (player-simplify): not a camera, so it never reads as a photo mission.
  share: s(c(17.5, 5.5, 2.5), c(6.5, 12, 2.5), c(17.5, 18.5, 2.5), 'M8.7 10.7l6.6-3.9M8.7 13.3l6.6 3.9'),
  speaker: s('M4 9.5h3.5L12 5.5v13l-4.5-4H4z', 'M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11'),
  speakerOff: s('M4 9.5h3.5L12 5.5v13l-4.5-4H4z', 'M16 9.5l5 5M21 9.5l-5 5'),
  tv: s(rr(3, 5.5, 18, 12.5, 2), 'M8 21h8', 'M9 2.5l3 3 3-3'),
  printer: s('M7 8.5V3.5h10v5', rr(3.5, 8.5, 17, 8, 1.8), 'M7 14h10v6.5H7z'),
  // ── objects ──
  gear: [...s('M12 2.8l1.6 2.3 2.7-.7.7 2.7 2.3 1.6-1.2 2.5 1.2 2.5-2.3 1.6-.7 2.7-2.7-.7L12 21.2l-1.6-2.3-2.7.7-.7-2.7-2.3-1.6 1.2-2.5-1.2-2.5 2.3-1.6.7-2.7 2.7.7z', c(12, 12, 3))],
  sliders: s('M4 7h9M17 7h3M4 17h3M11 17h9', c(15, 7, 2), c(9, 17, 2)),
  menu: s('M4 7h16M4 12h16M4 17h16'),
  bulb: s('M9 17.5h6M10 20.5h4', 'M12 3.5a5.5 5.5 0 0 0-3.2 10c.5.4.7.9.7 1.5v.3h5v-.3c0-.6.2-1.1.7-1.5A5.5 5.5 0 0 0 12 3.5z'),
  book: s('M4 5c2.8-1 5.5-1 8 .7V20c-2.5-1.7-5.2-1.7-8-.7z', 'M20 5c-2.8-1-5.5-1-8 .7V20c2.5-1.7 5.2-1.7 8-.7z'),
  doc: s('M6 3h8l4.5 4.5V21H6z', 'M14 3v4.5h4.5', 'M9 12h6M9 15.5h6'),
  note: s('M5 3.5h11l3 3V20.5H5z', 'M8.5 9h7M8.5 12.5h7M8.5 16h4'),
  pencil: s('M4 20l1-4.5L16 4.5a2 2 0 0 1 3 3L8 18.5z', 'M14 6.5l3 3'),
  brush: s('M14.5 4.5l5 5-7 7-5-5z', 'M7.5 11.5 5 14a3 3 0 0 0 0 4.2c-1 .8-1.6 1.6-1.5 2.3 2.4 0 4.6-.4 6-1.8a3 3 0 0 0 .3-3.9'),
  broom: s('M14 3.5l-4 9', 'M7.5 12h7l2 8.5H5.5z', 'M9 16.5l-.5 4M12.5 16.5l.5 4'),
  trash: s('M4.5 6.5h15', 'M9.5 6.5V4h5v2.5', 'M6.5 6.5l1 14h9l1-14', 'M10 10.5v6M14 10.5v6'),
  tag: [...s('M3.5 12.5V4h8.5l8.5 8.5-8 8z'), dot(8, 8, 1.4)],
  ticket: s('M3.5 7.5a1 1 0 0 1 1-1h15a1 1 0 0 1 1 1v2.5a2 2 0 0 0 0 4v2.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V14a2 2 0 0 0 0-4z', 'M14.5 6.5v11'),
  card: s(rr(3, 5.5, 18, 13, 2), 'M3 10h18', 'M6.5 14.5h4'),
  wallet: [...s('M4 6.5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1V6.5z', 'M4 6.5 15 3.5v3', 'M15.5 11.5h5v4h-5a2 2 0 0 1 0-4z')],
  receipt: s('M6 3h12v18l-2.4-1.6L13.2 21l-2.4-1.6L8.4 21 6 19.4z', 'M9 8h6M9 11.5h6M9 15h4'),
  chart: s('M4 20h16', 'M7 20V13M12 20V7M17 20v-9'),
  trend: s('M3.5 17l6-6 4 4 7-7.5', 'M15 7.5h5.5V13'),
  ballot: s('M5 10.5h14v10H5z', 'M8.5 3.5h7v9h-7z', 'M10.3 8l1.2 1.3 2.3-2.6'),
  clipboard: s(rr(5, 4.5, 14, 17, 2), 'M9 4.5V3h6v1.5', 'M8.5 11h7M8.5 14.5h7M8.5 18h4'),
  box: s('M3.5 7.5 12 3.5l8.5 4v9L12 20.5l-8.5-4z', 'M3.5 7.5 12 11.5l8.5-4M12 11.5v9'),
  rocket: [...s('M12 2.8c3.2 2.4 4.7 5.8 4.4 10.2l-2.2 3.1H9.8L7.6 13C7.3 8.6 8.8 5.2 12 2.8z', 'M7.6 12.2 4.5 15v3.5l4-1.5M16.4 12.2l3.1 2.8v3.5l-4-1.5', 'M10.5 19.5h3L12 21.5z'), dot(12, 9, 1.6)],
  cake: s(rr(4, 11, 16, 9.5, 1.5), 'M4 15c2 1.6 4 1.6 5.3 0 1.4 1.6 4 1.6 5.4 0 1.3 1.6 3.3 1.6 5.3 0', 'M8 11V8M12 11V8M16 11V8', 'M8 5.5v.5M12 5.5v.5M16 5.5v.5'),
  party: s('M4 20.5 8.5 7.5l8 8z', 'M14 4.5l.5 2M19.5 10l-2 .5M17.5 5l-2.5 2.5', 'M11 3.5c1 1 1 2 0 3M20.5 13c-1-1-2-1-3 0'),
  tent: s('M12 4 3 20h18z', 'M12 4v16M9 20l3-5 3 5', 'M10.5 4 12 2.5 13.5 4'),
  building: s('M5 21V5.5L13 3v18', 'M13 9h6v12', 'M3.5 21h17', 'M8 8h2M8 11.5h2M8 15h2M15.5 12.5h1M15.5 16h1'),
  palette: [...s('M12 3.5a8.5 8.5 0 0 0 0 17c1.4 0 2-.9 2-1.8 0-1.6-1.5-1.7-1.5-3.2 0-1 .8-1.8 2-1.8h2.4a3.6 3.6 0 0 0 3.6-3.7C20.5 6.6 16.8 3.5 12 3.5z'), dot(7.5, 11, 1.2), dot(10, 7, 1.2), dot(14.5, 7, 1.2)],
  flask: s('M9.5 3h5M10.5 3v6L4.8 18.5A1.7 1.7 0 0 0 6.3 21h11.4a1.7 1.7 0 0 0 1.5-2.5L13.5 9V3', 'M7.5 14.5h9'),
  scale: s('M12 4v16.5M7.5 20.5h9', 'M5 7h14', 'M5 7l-2.5 6a2.5 2.5 0 0 0 5 0zM19 7l-2.5 6a2.5 2.5 0 0 0 5 0z'),
  calendar: s(rr(4, 5.5, 16, 15, 2.5), 'M4 10h16', 'M8.5 3.5v4M15.5 3.5v4', 'M8 14h2.5M13.5 14H16M8 17h2.5'),
  bell: s('M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2H4.5z', 'M10 20.5a2 2 0 0 0 4 0'),
  heart: s('M12 20s-7.5-4.6-8.5-9.6C2.9 7.2 5 4.5 8 4.5c1.8 0 3.1 1 4 2.4.9-1.4 2.2-2.4 4-2.4 3 0 5.1 2.7 4.5 5.9-1 5-8.5 9.6-8.5 9.6z'),
  thumbsUp: s('M7.5 10.5v9.5H4.5v-9.5z', 'M7.5 10.5 11.5 3.5a2 2 0 0 1 2 2.5l-.8 3.5h5.6a2 2 0 0 1 2 2.4l-1.5 6.5a2 2 0 0 1-2 1.6H7.5'),
  clap: s('M8.5 10.5 6 8a1.5 1.5 0 0 1 2.1-2.1l5 5', 'M10.5 8.5 9 7a1.5 1.5 0 0 1 2.1-2.1l5.4 5.4c2.5 2.5 2.5 6.4 0 8.9s-6.4 2.5-8.9 0L4.2 15.8a1.5 1.5 0 0 1 2.1-2.1l2 2', 'M6.5 12 4 9.5a1.5 1.5 0 0 1 2.1-2.1', 'M18.5 3.5l.5-1.5M21 6l1.4-.6M16 2.8l-.3-1.5'),
  // ── faces (reactions and the post-game survey scale) ──
  faceLaugh: [...s(c(12, 12, 8.5), 'M8 9.5l1.5 1-1.5 1M16 9.5l-1.5 1 1.5 1'), { d: 'M7.8 14h8.4a4.2 4.2 0 0 1-8.4 0z', fill: true }],
  faceWow: [...s(c(12, 12, 8.5)), dot(9, 10), dot(15, 10), { d: c(12, 15.3, 1.8) }],
  face1: [...s(c(12, 12, 8.5), 'M8 9l2 1.5L8 12M16 9l-2 1.5 2 1.5', 'M8.5 16.5c1-1 2.2-1.5 3.5-1.5s2.5.5 3.5 1.5')],
  face2: [...s(c(12, 12, 8.5), 'M8.5 16.5c1-1 2.2-1.5 3.5-1.5s2.5.5 3.5 1.5'), dot(9, 10), dot(15, 10)],
  face3: [...s(c(12, 12, 8.5), 'M8.5 15.5h7'), dot(9, 10), dot(15, 10)],
  face4: [...s(c(12, 12, 8.5), 'M8.5 14c1 1.3 2.2 2 3.5 2s2.5-.7 3.5-2'), dot(9, 10), dot(15, 10)],
  face5: [...s(c(12, 12, 8.5), 'M7.8 9.5l1.2-1.2 1.2 1.2M13.8 9.5l1.2-1.2 1.2 1.2'), { d: 'M7.8 13.5h8.4a4.2 4.2 0 0 1-8.4 0z', fill: true }],
  // ── interface ──
  sun: s(c(12, 12, 4), 'M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4'),
  moon: s('M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z'),
  // The colorblind-mode switch (it was a stock "◐" glyph): a circle, half filled.
  contrast: [...s(c(12, 12, 8.5)), { d: 'M12 3.5a8.5 8.5 0 0 1 0 17z', fill: true }],
  pointer: s('M9 11.5V5a1.5 1.5 0 0 1 3 0v5.5M12 10V8.5a1.5 1.5 0 0 1 3 0V11M15 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.5a6 6 0 0 1-4.6-2.2L4 15.3a1.5 1.5 0 0 1 2.3-1.9L9 16'),
  expand: s('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'),
  // Closer / farther on the walking badge, and the ordering task's move buttons (they were stock arrow glyphs).
  arrowUp: s('M12 19.5V5', 'M6 11l6-6 6 6'),
  arrowDown: s('M12 4.5V19', 'M6 13l6 6 6-6'),
  // A disclosure caret (open/close a drawer); rotate it 180deg for "open" rather than drawing an up twin.
  chevronDown: s('M6 9.5l6 6 6-6'),
  shuffle: s('M3.5 7h3.5c3.5 0 6.5 10 10 10h3.5', 'M3.5 17h3.5c1.5 0 2.8-1.6 4-3.6M13 10.4c1.2-1.9 2.5-3.4 4-3.4h3.5', 'M18 4.5 20.5 7 18 9.5M18 14.5l2.5 2.5-2.5 2.5'),
  hundred: s('M4 8.5l1.5-1v9', c(11, 12, 3), c(18, 12, 3), 'M3.5 19.5c5.5 1 11.5 1 17 0'),
} satisfies Record<string, IconPart[]>;

export type IconName = keyof typeof ICON_PATHS;
export const ICON_NAMES = Object.keys(ICON_PATHS) as IconName[];

// ── Stored reaction keys → drawn icons ────────────────────────────────────────
// Feed and live reactions are STORED under emoji keys (feedReactions.ts FEED_EMOJIS, reactions.ts
// REACTION_EMOJI). The keys stay exactly as they are, so no stored reaction changes meaning; only
// what the screen draws for them does.
export const REACTION_ICON: Record<string, IconName> = {
  '\u{1F44D}': 'thumbsUp', // thumbs up
  '\u{1F602}': 'faceLaugh', // tears of joy
  '\u{1F525}': 'flame', // fire
  '\u{1F62E}': 'faceWow', // open mouth
  '\u{1F44F}': 'clap', // clapping
  '❤️': 'heart', // red heart
  '❤': 'heart',
  '\u{1F680}': 'rocket', // rocket
};
/** The drawn icon for a stored reaction key; an unknown key draws a heart rather than nothing. */
export function reactionIcon(key: string): IconName {
  return REACTION_ICON[key] ?? 'heart';
}
