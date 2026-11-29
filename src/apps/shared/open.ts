import type { Item } from '../../types';
import { open } from '../../os/wm';

/** Open a Library item in the right window. */
export function openItem(it: Pick<Item, 'id' | 'kind'>): void {
  if (it.kind === 'folder') open('library', { folderId: it.id });
  else if (it.kind === 'flashcards') open('cardeditor', { packId: it.id });
  else open('document', { id: it.id });
}
