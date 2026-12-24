import type { ReactNode, SVGProps } from "react";

type IconName =
  | "menu"
  | "chevronDown"
  | "chevronRight"
  | "chevronLeft"
  | "play"
  | "pause"
  | "layers"
  | "share"
  | "search"
  | "close"
  | "plus"
  | "minus"
  | "multiply"
  | "grid"
  | "particles"
  | "list"
  | "book"
  | "download"
  | "monitor"
  | "fullscreen"
  | "camera"
  | "record"
  | "volume"
  | "sliders"
  | "settings"
  | "user"
  | "login"
  | "copy"
  | "trash"
  | "pin"
  | "undo"
  | "redo"
  | "save"
  | "upload"
  | "home"
  | "eye"
  | "eyeOff"
  | "grip"
  | "arrowUp"
  | "arrowDown"
  | "arrowRight"
  | "arrowUpRight"
  | "check"
  | "lock"
  | "mail"
  | "google"
  | "panel"
  | "info"
  | "help"
  | "external"
  | "music"
  | "midi"
  | "plug"
  | "activity"
  | "zoomIn"
  | "zoomOut"
  | "command"
  | "cursor"
  | "dot"
  | "sparkle"
  | "file"
  | "folder"
  | "refresh"
  | "dice"
  | "target"
  | "move"
  | "circle"
  | "square"
  | "triangle"
  | "polygon"
  | "line"
  | "image"
  | "video"
  | "type"
  | "signal"
  | "noise"
  | "cube"
  | "pyramid"
  | "sphere"
  | "plane"
  | "bounce"
  | "isf"
  | "wave"
  | "counter"
  | "number"
  | "color"
  | "point"
  | "audio"
  | "text"
  | "blur"
  | "chromatic"
  | "bloom"
  | "trail"
  | "mask"
  | "blend"
  | "kaleido"
  | "retro"
  | "displace"
  | "rotate3d"
  | "post"
  | "field"
  | "instances";

const glyphs: Record<IconName, ReactNode> = {
  menu: (
    <>
      <path d="M3.5 6.5h17M3.5 12h17M3.5 17.5h17" />
    </>
  ),
  chevronDown: <path d="m6 9.5 6 6 6-6" />,
  chevronRight: <path d="m9.5 6 6 6-6 6" />,
  chevronLeft: <path d="m14.5 6-6 6 6 6" />,
  play: <path d="M8 5.3v13.4L19 12 8 5.3Z" fill="currentColor" stroke="none" />,
  pause: (
    <>
      <rect x="7" y="5.5" width="3.4" height="13" rx="1" fill="currentColor" stroke="none" />
      <rect x="13.6" y="5.5" width="3.4" height="13" rx="1" fill="currentColor" stroke="none" />
    </>
  ),
  layers: (
    <>
      <path d="m12 3.6 8.4 4.3L12 12.2 3.6 7.9 12 3.6Z" />
      <path d="m3.6 12 8.4 4.3 8.4-4.3" />
      <path d="m3.6 16.1 8.4 4.3 8.4-4.3" />
    </>
  ),
  share: (
    <>
      <circle cx="17.5" cy="5.5" r="2.4" />
      <circle cx="6.5" cy="12" r="2.4" />
      <circle cx="17.5" cy="18.5" r="2.4" />
      <path d="m8.6 10.8 6.8-4M8.6 13.2l6.8 4" />
    </>
  ),
  search: (
    <>
      <circle cx="10.8" cy="10.8" r="6.3" />
      <path d="m15.5 15.5 4.2 4.2" />
    </>
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  multiply: <path d="M6.5 6.5 17.5 17.5M17.5 6.5 6.5 17.5" />,
  particles: <><circle cx="6" cy="6" r="1.5" /><circle cx="16" cy="5" r="2" /><circle cx="11" cy="12" r="2.3" /><circle cx="19" cy="17" r="1.5" /><circle cx="5" cy="19" r="1.7" /></>,
  grid: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.3" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.3" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.3" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.3" />
    </>
  ),
  list: <path d="M8.5 6h12M8.5 12h12M8.5 18h12M4 6h.01M4 12h.01M4 18h.01" />,
  book: (
    <>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z" />
      <path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H19" />
    </>
  ),
  download: <path d="M12 3.5v11m0 0 4.5-4.5M12 14.5 7.5 10M4 17v3.5h16V17" />,
  monitor: (
    <>
      <rect x="3" y="4.5" width="18" height="12.5" rx="2" />
      <path d="M9 21h6M12 17v4" />
    </>
  ),
  fullscreen: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  camera: (
    <>
      <path d="M3.5 8.5h3l1.6-2.5h7.8l1.6 2.5h3v10h-17v-10Z" />
      <circle cx="12" cy="13.2" r="3.2" />
    </>
  ),
  record: <circle cx="12" cy="12" r="6" fill="currentColor" stroke="none" />,
  volume: <path d="M4 9.5h3.5L13 5v14l-5.5-4.5H4v-5Zm11.5-1a5 5 0 0 1 0 7M17.5 6a8.5 8.5 0 0 1 0 12" />,
  sliders: (
    <>
      <path d="M5 4v6M5 14v6M12 4v2M12 10v10M19 4v10M19 18v2" />
      <circle cx="5" cy="12" r="1.7" />
      <circle cx="12" cy="8" r="1.7" />
      <circle cx="19" cy="16" r="1.7" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3.1" />
      <path d="M19.3 14.6a7.7 7.7 0 0 0 0-5.2l1.9-1.5-2-3.4-2.2 1a7.7 7.7 0 0 0-4.5-1.3L12 .9 9.5 2.2 7.3 1.2l-2 3.4 1.9 1.5a7.7 7.7 0 0 0 0 5.2l-1.9 1.5 2 3.4 2.2-1a7.7 7.7 0 0 0 4.5 1.3l.5 2.2 2.5-1.3 2.2 1 2-3.4-2.1-1.5Z" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M5 20.5c.6-4 3.4-6 7-6s6.4 2 7 6" />
    </>
  ),
  login: <path d="M14 4h5.5v16H14M4 12h11m0 0-4-4m4 4-4 4" />,
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 5.5v-1h-11v11h1" />
    </>
  ),
  trash: <path d="M4.5 6.5h15M9.5 3.5h5l1 3h-7l1-3ZM6.5 6.5l1 14h9l1-14M10 10.5v6M14 10.5v6" />,
  pin: <path d="M9 3.5h6l-.5 5 3 3v2h-4.5V21l-1 1-1-1v-7.5H6.5v-2l3-3-.5-5Z" />,
  undo: <path d="M8.5 5.5 4 10l4.5 4.5M4 10h9.5a6.5 6.5 0 0 1 0 13H9" />,
  redo: <path d="M15.5 5.5 20 10l-4.5 4.5M20 10h-9.5a6.5 6.5 0 0 0 0 13H15" />,
  save: <path d="M4 4h13l3 3v13H4V4Zm3 0v6h9V4M8 20v-6h8v6" />,
  upload: <path d="M12 20.5v-11m0 0 4.5 4.5M12 9.5 7.5 14M4 7V3.5h16V7" />,
  home: <path d="m3.5 11 8.5-7 8.5 7v9.5h-6v-6h-5v6h-6V11Z" />,
  eye: (
    <>
      <path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M4 4.5 20 20.5M9.6 9.7a3.2 3.2 0 0 0 4.5 4.5M6.4 6.6C4 8.2 2.5 12 2.5 12s3.5 6 9.5 6c1.7 0 3.2-.5 4.5-1.2M10 6.2c.6-.1 1.3-.2 2-.2 6 0 9.5 6 9.5 6s-1 1.7-2.8 3.3" />
    </>
  ),
  grip: (
    <>
      <circle cx="9" cy="6" r="1" fill="currentColor" />
      <circle cx="15" cy="6" r="1" fill="currentColor" />
      <circle cx="9" cy="12" r="1" fill="currentColor" />
      <circle cx="15" cy="12" r="1" fill="currentColor" />
      <circle cx="9" cy="18" r="1" fill="currentColor" />
      <circle cx="15" cy="18" r="1" fill="currentColor" />
    </>
  ),
  arrowUp: <path d="M12 19.5v-15m0 0-6 6m6-6 6 6" />,
  arrowDown: <path d="M12 4.5v15m0 0-6-6m6 6 6-6" />,
  arrowRight: <path d="M4.5 12h15m0 0-6-6m6 6-6 6" />,
  arrowUpRight: <path d="M7 17 17 7M9 7h8v8" />,
  check: <path d="m4.5 12.5 5 5 10-11" />,
  lock: (
    <>
      <rect x="4.5" y="10" width="15" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2.5" />
    </>
  ),
  mail: (
    <>
      <rect x="2.8" y="5" width="18.4" height="14" rx="2" />
      <path d="m3.5 6.5 8.5 6.5 8.5-6.5" />
    </>
  ),
  google: (
    <text x="12" y="16.5" textAnchor="middle" fontSize="14" fontWeight="600" fill="currentColor" stroke="none" fontFamily="Inter, sans-serif">
      G
    </text>
  ),
  panel: (
    <>
      <rect x="3" y="3.5" width="18" height="17" rx="2.5" />
      <path d="M14 3.5v17" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 10.5v5.5M12 7.6v.1" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.4 9.2a2.7 2.7 0 0 1 5.3.8c0 1.8-2.7 2.1-2.7 4M12 16.8v.1" />
    </>
  ),
  external: <path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />,
  music: (
    <>
      <path d="M9 18V6l11-2v12" />
      <circle cx="6.5" cy="18" r="2.7" />
      <circle cx="17.5" cy="16" r="2.7" />
    </>
  ),
  midi: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="9" cy="10" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="10" r="1" fill="currentColor" stroke="none" />
      <circle cx="8" cy="14.6" r="1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="15" r="1" fill="currentColor" stroke="none" />
      <circle cx="16" cy="14.6" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  plug: <path d="M9 2.8v5M15 2.8v5M6.5 7.8h11v3.4a5.5 5.5 0 0 1-11 0V7.8ZM12 16.7v4.5" />,
  activity: <path d="M2.5 12h3.6l2.3-6.5 4.3 13 2.8-6.5h6" />,
  zoomIn: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 4.5 4.5M10.5 7.7v5.6M7.7 10.5h5.6" />
    </>
  ),
  zoomOut: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 4.5 4.5M7.7 10.5h5.6" />
    </>
  ),
  command: <path d="M9 6.5A2.5 2.5 0 1 0 6.5 9H9V6.5Zm0 0V9m0 0h6m-6 0v6m6-6V6.5A2.5 2.5 0 1 1 17.5 9H15Zm0 6v2.5A2.5 2.5 0 1 0 17.5 15H15Zm0 0H9m0 0v2.5A2.5 2.5 0 1 1 6.5 15H9Z" />,
  cursor: <path d="M6 4.5 18.5 11l-5 1.7-2.2 5L6 4.5Z" />,
  dot: <circle cx="12" cy="12" r="4.2" fill="currentColor" stroke="none" />,
  sparkle: <path d="M12 2.5c.6 4.8 2.7 7 7.5 7.5-4.8.6-7 2.7-7.5 7.5-.6-4.8-2.7-7-7.5-7.5 4.8-.6 7-2.7 7.5-7.5ZM19 16c.2 1.7.9 2.4 2.5 2.5-1.6.2-2.3.9-2.5 2.5-.2-1.6-.9-2.3-2.5-2.5 1.6-.2 2.3-.9 2.5-2.5Z" />,
  file: <path d="M6 3.5h8l4 4v13H6v-17Zm8 0v4h4" />,
  folder: <path d="M3.5 6.5h6l2 2.5h9v10h-17V6.5Z" />,
  refresh: <path d="M20 8a8.5 8.5 0 1 0 .5 7M20 3.5V8h-4.5" />,
  dice: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3.5" />
      <circle cx="8" cy="8" r="1.2" fill="currentColor" />
      <circle cx="16" cy="8" r="1.2" fill="currentColor" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
      <circle cx="8" cy="16" r="1.2" fill="currentColor" />
      <circle cx="16" cy="16" r="1.2" fill="currentColor" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="3.6" />
      <path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4" />
    </>
  ),
  move: <path d="M5 15.5c0-4 3.2-6.5 7.5-6.5H19m0 0-3.5-3.5M19 9l-3.5 3.5" />,
  circle: (
    <>
      <circle cx="12" cy="12" r="7.7" />
      <circle cx="12" cy="12" r="2" />
    </>
  ),
  square: <rect x="4.5" y="4.5" width="15" height="15" rx="2.2" />,
  triangle: <path d="M12 4.2 21 19.8H3L12 4.2Z" />,
  polygon: <path d="m12 3 7.8 4.5v9L12 21l-7.8-4.5v-9L12 3Z" />,
  line: (
    <>
      <path d="M6 18 18 6" />
      <circle cx="5" cy="19" r="1.8" />
      <circle cx="19" cy="5" r="1.8" />
    </>
  ),
  image: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="m4.5 17 5-5 4 4 2.5-2.5 4.5 4.5" />
    </>
  ),
  video: (
    <>
      <rect x="3" y="5.5" width="13" height="13" rx="2" />
      <path d="m16 10 5-3v10l-5-3" />
    </>
  ),
  type: <path d="M4.5 5.5h15M12 5.5v14M8 19.5h8" />,
  signal: (
    <>
      <path d="M3 14.5c2-6 4-6 6 0s4 6 6 0 4-6 6 0" />
      <path d="M3 9.5v10M21 9.5v10" opacity=".45" />
    </>
  ),
  noise: <path d="M3 15.5V8m3.5 11V5m3.5 12.5V7m3.5 9V8.5m3.5 8V9m3.5 4.5V10" />,
  cube: <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm0 9 8-4.5M12 12 4 7.5M12 12v9" />,
  pyramid: <path d="m12 3 8 16H4L12 3Zm0 0v16M4 19l8-7 8 7" />,
  sphere: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <ellipse cx="12" cy="12" rx="3.7" ry="8.5" />
      <path d="M4 9.5h16M4 14.5h16" />
    </>
  ),
  plane: <path d="M3 8.5 12 4l9 4.5v7L12 20l-9-4.5v-7Zm9 4.5 9-4.5M12 13l-9-4.5M12 13v7M7 6.2v7M17 6.2v7" />,
  bounce: (
    <>
      <path d="M3 18.5c2.5 0 3.2-11 6-11s3.2 11 6 11 3.2-5 6-5" />
      <circle cx="19" cy="17" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
  isf: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M9.5 8.5c-2 2-2 5 0 7M14.5 8.5c2 2 2 5 0 7" />
    </>
  ),
  wave: <path d="M2.5 12c2.2-6 4.5-6 6.7 0s4.5 6 6.7 0 4.5-6 5.6-1.5" />,
  counter: (
    <>
      <path d="M6 17.5 17 6.5M17 6.5V13M17 6.5H10.5" />
      <path d="M6 8v9.5h9.5" opacity=".35" />
    </>
  ),
  number: <path d="M9 3.5 7 20.5M17 3.5l-2 17M4 9h16M3 15h16" />,
  color: (
    <>
      <path d="M12 3.5s6 6.2 6 10a6 6 0 0 1-12 0c0-3.8 6-10 6-10Z" />
      <path d="M9 14.5a3 3 0 0 0 3 3" />
    </>
  ),
  point: (
    <>
      <circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="7.5" strokeDasharray="1.5 3" />
    </>
  ),
  audio: <path d="M3 10v4m4-7v10m4-13v16m4-11v6m4-9v12m4-7v2" />,
  text: <path d="M5 6h14M12 6v13M8.5 19h7M5 6v2M19 6v2" />,
  blur: (
    <>
      <circle cx="9.5" cy="12" r="5.6" opacity=".9" />
      <circle cx="14.5" cy="12" r="5.6" opacity=".55" />
      <circle cx="12" cy="12" r="5.6" opacity=".25" />
    </>
  ),
  chromatic: (
    <>
      <rect x="3.5" y="8" width="10" height="10" rx="2" opacity=".8" />
      <rect x="7" y="5.5" width="10" height="10" rx="2" opacity=".55" />
      <rect x="10.5" y="3" width="10" height="10" rx="2" opacity=".35" />
    </>
  ),
  bloom: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.8 2.8M16.2 16.2 19 19M19 5l-2.8 2.8M7.8 16.2 5 19" />
    </>
  ),
  trail: <path d="M3 7h12M3 12h16M3 17h8M18 7h3M21 17h-1" />,
  mask: (
    <>
      <circle cx="9.5" cy="12" r="6" />
      <circle cx="14.5" cy="12" r="6" strokeDasharray="2 3" />
    </>
  ),
  blend: (
    <>
      <circle cx="9.5" cy="12" r="5.7" />
      <circle cx="14.5" cy="12" r="5.7" />
    </>
  ),
  kaleido: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" />
      <circle cx="12" cy="12" r="8.5" strokeDasharray="1.5 3" />
    </>
  ),
  retro: (
    <>
      <rect x="4" y="4" width="5.5" height="5.5" />
      <rect x="14.5" y="4" width="5.5" height="5.5" />
      <rect x="4" y="14.5" width="5.5" height="5.5" />
      <rect x="14.5" y="14.5" width="5.5" height="5.5" />
      <rect x="9.8" y="9.8" width="4.4" height="4.4" />
    </>
  ),
  displace: <path d="M3 8.5c3-3 6 3 9 0s6 3 9 0M3 15.5c3-3 6 3 9 0s6 3 9 0M6 3.5c-3 3 3 6 0 9s3 6 0 9M18 3.5c3 3-3 6 0 9s-3 6 0 9" />,
  rotate3d: (
    <>
      <ellipse cx="12" cy="12" rx="8.5" ry="3.6" transform="rotate(-25 12 12)" />
      <path d="M12 3v18M6 6l-2.5-2.5M6 6 3.5 8.5" />
      <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
    </>
  ),
  post: (
    <>
      <path d="m12 3 7.8 4.5v9L12 21l-7.8-4.5v-9L12 3Z" />
      <path d="M12 8.2c.4 2.4 1.5 3.5 3.8 3.8-2.3.4-3.4 1.5-3.8 3.8-.4-2.3-1.5-3.4-3.8-3.8 2.3-.3 3.4-1.4 3.8-3.8Z" />
    </>
  ),
  field: (
    <>
      <path d="m12 3 7.8 4.5v9L12 21l-7.8-4.5v-9L12 3Z" />
      <path d="m12 8 4 2.3v4.4L12 17l-4-2.3v-4.4L12 8Zm0 0v9M8 10.3l8 4.4M16 10.3l-8 4.4" />
    </>
  ),
  instances: (
    <>
      <circle cx="6" cy="6" r="1.8" />
      <circle cx="12" cy="6" r="1.8" />
      <circle cx="18" cy="6" r="1.8" />
      <circle cx="6" cy="12" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="18" cy="12" r="1.8" />
      <circle cx="6" cy="18" r="1.8" />
      <circle cx="12" cy="18" r="1.8" />
      <circle cx="18" cy="18" r="1.8" />
    </>
  ),
};

export function Icon({
  name,
  size = 16,
  strokeWidth = 1.5,
  className,
  ...props
}: { name: IconName | string; size?: number; strokeWidth?: number } & SVGProps<SVGSVGElement>) {
  const glyph = glyphs[name as IconName] ?? glyphs.circle;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      {glyph}
    </svg>
  );
}

export function BrandMark({ size = 30, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-label="NodaTU">
      <rect x="1.4" y="1.4" width="29.2" height="29.2" rx="9.2" stroke="rgba(255,255,255,0.32)" strokeWidth="1.1" />
      <rect x="1.4" y="1.4" width="29.2" height="29.2" rx="9.2" fill="rgba(163,240,176,0.04)" />
      <path d="M10 22.2V10.2L21.8 21.8V10" stroke="#dce5de" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="23.6" cy="8.4" r="2" fill="#a3f0b0" />
    </svg>
  );
}

export type { IconName };
