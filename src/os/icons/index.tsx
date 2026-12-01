// Original 16×16 pixel-style icons (drawn for Study Hub), rendered crisp at 16 or 32 px.
import type { ReactElement } from 'react';

export type IconName =
  | 'folder'
  | 'folderOpen'
  | 'pack'
  | 'document'
  | 'flashcards'
  | 'today'
  | 'learn'
  | 'blurt'
  | 'recite'
  | 'timer'
  | 'import'
  | 'binEmpty'
  | 'binFull'
  | 'shop'
  | 'control'
  | 'search'
  | 'help'
  | 'study'
  | 'info'
  | 'warning'
  | 'question'
  | 'image'
  | 'heart'
  | 'soundOn'
  | 'soundOff'
  | 'moon'
  | 'sun'
  | 'backup'
  | 'library'
  | 'lesson'
  | 'card'
  | 'trophy'
  | 'studio'
  | 'quest'
  | 'undo'
  | 'redo'
  | 'more'
  | 'star'
  | 'starOutline';

const K = '#000';
const W = '#fff';

// Each icon: list of [fill, path] on a 16×16 grid.
const ICONS: Record<IconName, [string, string][]> = {
  folder: [
    ['#e8c04a', 'M1 4h5l1 1h8v9H1z'],
    ['#f6dc7a', 'M2 6h12v7H2z'],
    [K, 'M1 4h5v1H1zM6 5h1v1H6zM7 5h8v1H7zM1 5h1v9H1zM15 5h1v9h-1zM1 14h15v1H1z'],
  ],
  folderOpen: [
    ['#e8c04a', 'M1 4h5l1 1h7v3H1z'],
    ['#f6dc7a', 'M3 8h12l-2 6H1z'],
    [K, 'M1 4h5v1H1zM1 5h1v9H1zM6 5h8v1H6zM14 6h1v2h-1zM3 7h13v1H3zM1 14h12v1H1z'],
  ],
  pack: [
    ['#2f5fb3', 'M3 1h10v13H3z'],
    ['#ffffff', 'M4 14h9v1H4z'],
    ['#c0392b', 'M10 1h2v7l-1-1-1 1z'],
    ['#8fb2ec', 'M4 2h1v11H4z'],
    [K, 'M2 1h1v14H2zM3 0h11v1H3zM13 1h1v15h-1zM3 15h10v1H3zM5 4h4v1H5zM5 6h4v1H5z'],
  ],
  document: [
    [W, 'M3 1h7l3 3v11H3z'],
    ['#d8d8d8', 'M10 1v3h3z'],
    ['#2f5fb3', 'M5 6h6v1H5zM5 8h6v1H5zM5 10h6v1H5zM5 12h4v1H5z'],
    [K, 'M2 0h9v1H2zM2 1h1v15H2zM3 15h11v1H3zM13 4h1v11h-1zM10 1h1v3h3v1h-4zM11 1h1v1h-1zM12 2h1v1h-1z'],
  ],
  flashcards: [
    ['#fff6c8', 'M4 1h10v8H4z'],
    [W, 'M1 5h10v9H1z'],
    ['#c0392b', 'M3 8h6v1H3z'],
    ['#2f5fb3', 'M3 10h5v1H3z'],
    [K, 'M4 0h11v1H4zM14 1h1v9h-1zM11 9h4v1h-4zM4 1h1v3H4zM0 4h12v1H0zM0 5h1v10H0zM11 5h1v10h-1zM1 14h10v1H1z'],
  ],
  today: [
    [W, 'M2 3h12v12H2z'],
    ['#c0392b', 'M2 3h12v3H2z'],
    ['#2f5fb3', 'M5 8h2v2H5zM9 8h2v2H9zM5 11h2v2H5z'],
    [K, 'M1 2h14v1H1zM1 3h1v13H1zM14 3h1v13h-1zM2 15h12v1H2zM4 1h1v3H4zM11 1h1v3h-1zM2 6h12v1H2z'],
  ],
  learn: [
    [W, 'M3 1h10v14H3z'],
    ['#f2c12e', 'M9 2 5 9h3l-1 5 4-7H8l2-5z'],
    [K, 'M2 0h12v1H2zM2 1h1v15H2zM13 1h1v15h-1zM3 15h10v1H3zM9 2h1v1H9zM8 3h1v2H8zM7 5h1v2H7zM5 9h3v1H5zM7 12h1v2H7zM10 7h1v1h-1z'],
  ],
  blurt: [
    [W, 'M1 2h14v9H7l-3 3v-3H1z'],
    [K, 'M1 1h14v1H1zM0 2h1v9H0zM15 2h1v9h-1zM1 11h3v1H1zM7 11h8v1H7zM4 12h1v3H4zM5 13h1v1H5zM6 12h1v1H6zM4 5h2v2H4zM7 5h2v2H7zM10 5h2v2h-2z'],
  ],
  recite: [
    [W, 'M2 6h12v5H2z'],
    ['#2f5fb3', 'M6 6h4v5H6z'],
    [K, 'M5 4h6v1H5zM3 5h2v1H3zM11 5h2v1h-2zM1 6h2v1H1zM13 6h2v1h-2zM0 7h1v3H0zM15 7h1v3h-1zM1 10h2v1H1zM13 10h2v1h-2zM3 11h2v1H3zM11 11h2v1h-2zM5 12h6v1H5zM7 7h2v3H7z'],
  ],
  timer: [
    [W, 'M4 4h8v9H4z'],
    ['#c0392b', 'M1 1h4v1H1zM11 1h4v1h-4zM1 2h2v2H1zM13 2h2v2h-2z'],
    [K, 'M5 3h6v1H5zM3 4h2v1H3zM11 4h2v1h-2zM2 5h1v7H2zM13 5h1v7h-1zM3 12h2v1H3zM11 12h2v1h-2zM5 13h6v1H5zM7 6h1v4H7zM8 9h2v1H8zM3 14h1v2H3zM12 14h1v2h-1z'],
  ],
  import: [
    ['#c99a5b', 'M1 8h14v7H1z'],
    ['#e0b97f', 'M2 9h12v2H2z'],
    ['#1e8a3a', 'M7 1h2v5h2l-3 3-3-3h2z'],
    [K, 'M0 7h5v1H0zM11 7h5v1h-5zM0 8h1v8H0zM15 8h1v8h-1zM1 15h14v1H1z'],
  ],
  binEmpty: [
    ['#c8d4dc', 'M3 4h10v11H3z'],
    ['#8da0ad', 'M5 6h1v8H5zM7 6h1v8H7zM9 6h1v8H9zM11 6h1v8h-1z'],
    [K, 'M2 2h12v2H2zM6 1h4v1H6zM2 4h1v11H2zM13 4h1v11h-1zM3 15h10v1H3z'],
  ],
  binFull: [
    ['#c8d4dc', 'M3 4h10v11H3z'],
    [W, 'M4 1h4v3H4zM9 0h4v4H9z'],
    ['#2f5fb3', 'M5 2h2v1H5zM10 1h2v1h-2z'],
    ['#8da0ad', 'M5 6h1v8H5zM7 6h1v8H7zM9 6h1v8H9zM11 6h1v8h-1z'],
    [K, 'M2 4h12v1H2zM2 5h1v10H2zM13 5h1v10h-1zM3 15h10v1H3zM3 0h1v4H3zM8 0h1v4H8z'],
  ],
  shop: [
    ['#f2c12e', 'M4 2h8v12H4zM2 4h12v8H2z'],
    ['#fbe08a', 'M5 4h2v2H5z'],
    [K, 'M5 1h6v1H5zM3 2h2v1H3zM11 2h2v1h-2zM2 3h1v2H2zM13 3h1v2h-1zM1 5h1v6H1zM14 5h1v6h-1zM2 11h1v2H2zM13 11h1v2h-1zM3 13h2v1H3zM11 13h2v1h-2zM5 14h6v1H5zM7 5h2v1H7zM6 6h1v1H6zM7 7h2v1H7zM9 8h1v1H9zM6 9h3v1H6zM7 4h1v8H7z'],
  ],
  control: [
    ['#d8d8d8', 'M1 1h14v14H1z'],
    [K, 'M0 0h16v1H0zM0 15h16v1H0zM0 1h1v14H0zM15 1h1v14h-1zM4 3h1v10H4zM8 3h1v10H8zM12 3h1v10h-1z'],
    ['#2f5fb3', 'M3 9h3v2H3zM7 5h3v2H7zM11 8h3v2h-3z'],
  ],
  search: [
    ['#cfe6ff', 'M3 2h5v1h1v5H8v1H3V8H2V3h1z'],
    [K, 'M3 1h5v1H3zM2 2h1v1H2zM8 2h1v1H8zM1 3h1v5H1zM9 3h1v5H9zM2 8h1v1H2zM8 8h1v1H8zM3 9h5v1H3zM9 9h2v2H9zM10 10h2v2h-2zM11 11h2v2h-2zM12 12h2v2h-2zM13 13h2v2h-2z'],
  ],
  help: [
    ['#2e8b57', 'M3 1h10v13H3z'],
    [W, 'M4 14h9v1H4zM6 3h4v1H6zM10 4h1v2h-1zM8 6h2v1H8zM7 7h1v2H7zM7 10h1v2H7z'],
    [K, 'M2 1h1v14H2zM3 0h11v1H3zM13 1h1v15h-1zM3 15h10v1H3z'],
  ],
  study: [
    ['#2f5fb3', 'M1 4h6v10H1z'],
    ['#c0392b', 'M8 2h3v12H8z'],
    ['#1e8a3a', 'M12 5l2-1 2 10-2 1z'],
    [K, 'M0 14h16v1H0zM1 3h6v1H1zM8 1h3v1H8zM2 6h4v1H2zM9 4h1v1H9z'],
  ],
  info: [
    [W, 'M5 1h6v1h2v2h1v8h-1v2h-2v1H5v-1H3v-2H2V4h1V2h2z'],
    ['#2f5fb3', 'M7 3h2v2H7zM6 6h3v6h1v1H6v-1h1V7H6z'],
    [K, 'M5 0h6v1H5zM3 1h2v1H3zM11 1h2v1h-2zM2 2h1v2H2zM13 2h1v2h-1zM1 4h1v8H1zM14 4h1v8h-1zM2 12h1v2H2zM13 12h1v2h-1zM3 14h2v1H3zM11 14h2v1h-2zM5 15h6v1H5z'],
  ],
  warning: [
    ['#f2c12e', 'M7 1h2v2h1v2h1v2h1v2h1v2h1v3H2v-3h1V9h1V7h1V5h1V3h1z'],
    [K, 'M7 0h2v1H7zM6 1h1v2H6zM9 1h1v2H9zM5 3h1v2H5zM10 3h1v2h-1zM4 5h1v2H4zM11 5h1v2h-1zM3 7h1v2H3zM12 7h1v2h-1zM2 9h1v2H2zM13 9h1v2h-1zM1 11h1v3H1zM14 11h1v3h-1zM1 14h14v1H1zM7 5h2v5H7zM7 11h2v2H7z'],
  ],
  question: [
    [W, 'M5 1h6v1h2v2h1v8h-1v2h-2v1H5v-1H3v-2H2V4h1V2h2z'],
    ['#2f5fb3', 'M6 3h4v1h1v3h-1v1H9v2H7V7h1V6h1V4H7v1H5V4h1zM7 11h2v2H7z'],
    [K, 'M5 0h6v1H5zM3 1h2v1H3zM11 1h2v1h-2zM2 2h1v2H2zM13 2h1v2h-1zM1 4h1v8H1zM14 4h1v8h-1zM2 12h1v2H2zM13 12h1v2h-1zM3 14h2v1H3zM11 14h2v1h-2zM5 15h6v1H5z'],
  ],
  image: [
    ['#9fd0ff', 'M1 2h14v12H1z'],
    ['#3d9a49', 'M1 10l4-3 3 3 3-2 4 3v3H1z'],
    ['#f2c12e', 'M10 4h2v2h-2z'],
    [K, 'M0 1h16v1H0zM0 2h1v12H0zM15 2h1v12h-1zM0 14h16v1H0z'],
  ],
  heart: [
    ['#d02020', 'M2 3h4v1h1v1h2V4h1V3h4v1h1v4h-1v1h-1v1h-1v1h-1v1H9v1H7v-1H6v-1H5v-1H4V9H3V8H2V4h1z'],
    ['#ff8a8a', 'M3 4h2v2H3z'],
  ],
  soundOn: [
    ['#d8d8d8', 'M2 6h3l3-3v10L5 10H2z'],
    [K, 'M1 5h4v1H1zM1 6h1v4H1zM1 10h4v1H1zM5 4h1v1H5zM6 3h1v1H6zM7 2h1v12H7zM5 11h1v1H5zM6 12h1v1H6zM10 5h1v6h-1zM12 3h1v10h-1z'],
  ],
  soundOff: [
    ['#d8d8d8', 'M2 6h3l3-3v10L5 10H2z'],
    [K, 'M1 5h4v1H1zM1 6h1v4H1zM1 10h4v1H1zM5 4h1v1H5zM6 3h1v1H6zM7 2h1v12H7zM5 11h1v1H5zM6 12h1v1H6z'],
    ['#c00000', 'M10 5h1v1h-1zM11 6h1v1h-1zM12 7h1v2h-1zM13 9h1v1h-1zM14 10h1v1h-1zM14 5h1v1h-1zM13 6h1v1h-1zM11 9h1v1h-1zM10 10h1v1h-1z'],
  ],
  moon: [
    ['#f2d36b', 'M6 2h3v1H8v1H7v2H6v4h1v2h1v1h1v1h3v1H6v-1H4v-1H3v-2H2V5h1V3h1V2h2z'],
    [K, 'M6 1h4v1H6zM4 2h2v1H4zM3 3h1v2H3zM2 5h1v6H2zM3 11h1v2H3zM4 13h2v1H4zM6 14h7v1H6zM12 13h1v1h-1z'],
  ],
  sun: [
    ['#f2c12e', 'M6 5h4v1h1v4h-1v1H6v-1H5V6h1z'],
    [K, 'M7 0h2v3H7zM7 13h2v3H7zM0 7h3v2H0zM13 7h3v2h-3zM2 2h2v2H2zM12 2h2v2h-2zM2 12h2v2H2zM12 12h2v2h-2z'],
  ],
  backup: [
    ['#2f5fb3', 'M1 1h12l2 2v12H1z'],
    [W, 'M4 1h7v5H4zM3 9h10v6H3z'],
    [K, 'M9 2h1v3H9zM5 11h6v1H5zM5 13h4v1H5z'],
  ],
  library: [
    ['#e8c04a', 'M1 4h5l1 1h8v9H1z'],
    ['#2f5fb3', 'M4 7h3v6H4z'],
    ['#c0392b', 'M8 6h2v7H8z'],
    ['#1e8a3a', 'M11 8h2v5h-2z'],
    [K, 'M1 4h5v1H1zM6 5h9v1H6zM1 5h1v9H1zM15 5h1v9h-1zM1 14h15v1H1z'],
  ],
  lesson: [
    [W, 'M3 2h10v12H3z'],
    ['#2f5fb3', 'M5 4h6v1H5zM5 6h6v1H5zM5 8h4v1H5z'],
    [K, 'M2 1h12v1H2zM2 2h1v12H2zM13 2h1v12h-1zM2 14h12v1H2z'],
  ],
  trophy: [
    ['#f2c12e', 'M3 1h10v5h-1v1h-1v1h-1v1H6V8H5V7H4V6H3z'],
    ['#fbe08a', 'M5 2h2v4H5z'],
    ['#c99a2e', 'M7 9h2v3H7zM5 12h6v2H5z'],
    [K, 'M2 0h12v1H2zM2 1h1v5H2zM13 1h1v5h-1zM0 2h2v1H0zM14 2h2v1h-2zM0 3h1v2H0zM15 3h1v2h-1zM1 5h1v1H1zM14 5h1v1h-1zM3 6h1v1H3zM12 6h1v1h-1zM4 7h1v1H4zM11 7h1v1h-1zM5 8h1v1H5zM10 8h1v1h-1zM6 9h1v3H6zM9 9h1v3H9zM4 12h1v3H4zM11 12h1v3h-1zM4 15h8v1H4z'],
  ],
  studio: [
    [W, 'M2 1h9l3 3v11H2z'],
    ['#2f5fb3', 'M4 5h7v1H4zM4 7h5v1H4zM4 9h6v1H4z'],
    ['#f2c12e', 'M10 8l4-4 2 2-4 4z'],
    ['#c0392b', 'M9 11l1-3 2 2z'],
    [K, 'M1 0h10v1H1zM1 1h1v15H1zM2 15h12v1H2zM14 4h1v4h-1zM11 1h1v3h3v1h-4z'],
  ],
  quest: [
    ['#fff6c8', 'M3 1h10v14H3z'],
    ['#1e8a3a', 'M5 4h1v1H5zM5 7h1v1H5zM5 10h1v1H5z'],
    ['#2f5fb3', 'M7 4h4v1H7zM7 7h4v1H7zM7 10h3v1H7z'],
    [K, 'M2 0h12v1H2zM2 1h1v15H2zM13 1h1v15h-1zM3 15h10v1H3z'],
  ],
  undo: [[K, 'M1 6h1v1H1zM2 5h1v3H2zM3 4h1v5H3zM4 6h7v1H4zM11 7h2v1h-2zM12 8h2v3h-2zM11 11h2v1h-2zM6 12h6v1H6z']],
  redo: [[K, 'M14 6h1v1h-1zM13 5h1v3h-1zM12 4h1v5h-1zM5 6h7v1h-7zM3 7h2v1h-2zM2 8h2v3h-2zM3 11h2v1h-2zM4 12h6v1h-6z']],
  more: [[K, 'M7 2h2v2H7zM7 7h2v2H7zM7 12h2v2H7z']],
  star: [['#f2c12e', 'M7 1h2v3H7zM6 4h4v1H6zM1 5h14v2H1zM3 7h10v1H3zM4 8h8v2H4zM3 10h4v2H3zM9 10h4v2H9zM3 12h2v2H3zM11 12h2v2h-2z']],
  starOutline: [['#9a9a9a', 'M7 1h2v3H7zM6 4h4v1H6zM1 5h14v2H1zM3 7h10v1H3zM4 8h8v2H4zM3 10h4v2H3zM9 10h4v2H9zM3 12h2v2H3zM11 12h2v2h-2z'], ['#fff', 'M7 5h2v2H7zM5 7h6v2H5z']],
  card: [
    [W, 'M1 4h14v9H1z'],
    ['#c0392b', 'M3 6h8v1H3z'],
    ['#2f5fb3', 'M3 9h6v1H3z'],
    [K, 'M0 3h16v1H0zM0 4h1v9H0zM15 4h1v9h-1zM0 13h16v1H0z'],
  ],
};

export function Icon({ name, size = 16, title, className }: { name: IconName; size?: 16 | 24 | 32 | 48; title?: string; className?: string }): ReactElement {
  const parts = ICONS[name] ?? ICONS.question; // never crash on an unknown name
  return (
    <svg
      className={`px ${className ?? ''}`}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable={false}
    >
      {parts.map(([fill, d], i) => (
        <path key={i} d={d} fill={fill} />
      ))}
    </svg>
  );
}

export const KIND_ICON: Record<string, IconName> = {
  folder: 'folder',
  pack: 'pack',
  document: 'document',
  flashcards: 'flashcards',
  lesson: 'lesson',
  card: 'card',
};
