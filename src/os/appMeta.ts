import type { IconName } from './icons';

export type AppId =
  | 'today'
  | 'library'
  | 'document'
  | 'learn'
  | 'blurt'
  | 'timer'
  | 'cardeditor'
  | 'search'
  | 'control'
  | 'bin'
  | 'import'
  | 'help'
  | 'shop'
  | 'backup'
  | 'image'
  | 'properties'
  | 'breaktip'
  | 'studio'
  | 'quickadd'
  | 'changelog'
  | 'trophy';

export interface AppMeta {
  title: string;
  icon: IconName;
  w: number;
  h: number;
  /** windows with the same key are reused instead of opened twice */
  key?: (props: Record<string, unknown>) => string;
}

export const APPS: Record<AppId, AppMeta> = {
  today: { title: 'Today', icon: 'today', w: 520, h: 560, key: () => 'today' },
  library: { title: 'My Library', icon: 'library', w: 760, h: 520, key: (p) => (p.pick ? `library:${p.pick}` : 'library') },
  document: { title: 'Document', icon: 'document', w: 820, h: 720, key: (p) => `doc:${p.id}` },
  learn: { title: 'Learn', icon: 'learn', w: 640, h: 600 },
  blurt: { title: 'Blurt', icon: 'blurt', w: 620, h: 600 },
  timer: { title: 'Timer', icon: 'timer', w: 300, h: 360, key: () => 'timer' },
  cardeditor: { title: 'Card Editor', icon: 'flashcards', w: 820, h: 560, key: (p) => `cards:${p.packId}` },
  search: { title: 'Search', icon: 'search', w: 560, h: 480, key: () => 'search' },
  control: { title: 'Control Panel', icon: 'control', w: 560, h: 560, key: () => 'control' },
  bin: { title: 'Recycle Bin', icon: 'binEmpty', w: 620, h: 420, key: () => 'bin' },
  import: { title: 'Import', icon: 'import', w: 560, h: 520 },
  changelog: { title: 'Changelog', icon: 'help', w: 520, h: 520, key: () => 'changelog' },
  help: { title: 'Help', icon: 'help', w: 560, h: 520, key: () => 'help' },
  shop: { title: 'Shop', icon: 'shop', w: 380, h: 400, key: () => 'shop' },
  backup: { title: 'Backup & Sync', icon: 'backup', w: 480, h: 440, key: () => 'backup' },
  image: { title: 'Image Viewer', icon: 'image', w: 640, h: 520 },
  properties: { title: 'Properties', icon: 'control', w: 440, h: 480, key: (p) => `props:${p.id}` },
  breaktip: { title: 'Break', icon: 'timer', w: 340, h: 260, key: () => 'breaktip' },
  quickadd: { title: 'Editor', icon: 'studio', w: 980, h: 680, key: (p) => `quick:${p.id ?? `new${p.fresh ?? ''}`}` },
  studio: { title: 'Pack Studio', icon: 'studio', w: 980, h: 680, key: (p) => `studio:${p.id ?? ''}` },
  trophy: { title: 'Trophies', icon: 'trophy', w: 520, h: 520, key: () => 'trophy' },
};
