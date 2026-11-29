// Export a pack as .reviewpack.json, .docx (lazy-loaded) or Quizlet .tsv; share where possible.
import type { ReviewPack } from '../../types';
import { slugify } from '../../core/ids';
import { packToTsv } from '../../editor/packTools';
import { downloadBlob } from '../../db/backup';
import { toast } from '../../os/Dialog';

export async function shareBlob(name: string, blob: Blob): Promise<void> {
  try {
    const file = new File([blob], name, { type: blob.type });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.canShare?.({ files: [file] }) && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      await nav.share({ files: [file], title: name });
      return;
    }
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return;
  }
  downloadBlob(name, blob);
  toast(`Saved ${name} to your downloads.`);
}

export async function exportPack(pack: ReviewPack, format: 'json' | 'docx' | 'tsv'): Promise<void> {
  const base = slugify(pack.title);
  if (format === 'json') return shareBlob(`${base}.reviewpack.json`, new Blob([JSON.stringify(pack)], { type: 'application/json' }));
  if (format === 'tsv') return shareBlob(`${base}.tsv`, new Blob([packToTsv(pack)], { type: 'text/tab-separated-values' }));
  toast('Making the Word file…');
  const { exportDocx } = await import('../../export/docxExport'); // lazy: keeps the main bundle small
  const blob = await exportDocx(pack);
  return shareBlob(`${base}.docx`, new Blob([blob], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
}
