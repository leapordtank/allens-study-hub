// Detect what a file is by its content, never by its extension (iOS may rename or grey out files).
import { looksLikeReviewPack } from './reviewpack';

export type Detected =
  | { kind: 'reviewpack'; json: unknown }
  | { kind: 'backup'; json: unknown }
  | { kind: 'docx'; buf: ArrayBuffer }
  | { kind: 'tsv'; text: string }
  | { kind: 'csv'; text: string }
  | { kind: 'unknown'; reason: string };

export function isBackup(v: unknown): boolean {
  return typeof v === 'object' && v !== null && (v as { format?: unknown }).format === 'reviewhub-backup';
}

export function detectBytes(buf: ArrayBuffer): Detected {
  const u8 = new Uint8Array(buf);
  // ZIP magic "PK\x03\x04"
  if (u8.length > 4 && u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 0x03 && u8[3] === 0x04) return { kind: 'docx', buf };
  const text = new TextDecoder('utf-8').decode(u8).replace(/^﻿/, '');
  const trimmed = text.trimStart();
  if (trimmed.startsWith('{')) {
    try {
      const json = JSON.parse(trimmed);
      if (looksLikeReviewPack(json)) return { kind: 'reviewpack', json };
      if (isBackup(json)) return { kind: 'backup', json };
      return { kind: 'unknown', reason: "This JSON file isn't a review pack or a Study Hub backup." };
    } catch {
      return { kind: 'unknown', reason: "This file looks like JSON but it's damaged." };
    }
  }
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { kind: 'unknown', reason: 'This file is empty.' };
  const tabbed = lines.filter((l) => l.includes('\t')).length;
  if (tabbed >= Math.max(1, lines.length * 0.5)) return { kind: 'tsv', text };
  const comma = lines.filter((l) => l.includes(',')).length;
  if (comma >= Math.max(1, lines.length * 0.5)) return { kind: 'csv', text };
  return { kind: 'unknown', reason: "Study Hub can't read this file. Use a .reviewpack.json, a .docx reviewer, or a Quizlet .tsv export." };
}
