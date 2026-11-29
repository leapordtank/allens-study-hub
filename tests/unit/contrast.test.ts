// Every text/background pair in every theme must meet WCAG AA (4.5:1; 3:1 for large display text).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/themes.css', 'utf8');

function tokensFor(theme: string): Record<string, string> {
  const m = css.match(new RegExp(`\\[data-theme='${theme}'\\]\\s*\\{([^}]*)\\}`));
  if (!m) throw new Error(`theme ${theme} missing`);
  const out: Record<string, string> = {};
  for (const [, k, v] of m[1].matchAll(/--([\w-]+):\s*([^;]+);/g)) out[k] = v.trim();
  return out;
}

function lum(hex: string): number {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// [text, background, minimum]
const PAIRS: [string, string, number][] = [
  ['text', 'bg', 4.5],
  ['text-muted', 'bg', 4.5],
  ['panel-text|text', 'panel', 4.5],
  ['panel-muted|text-muted', 'panel', 4.5],
  ['reading-text', 'reading-bg', 4.5],
  ['reading-muted', 'reading-bg', 4.5],
  ['band-text', 'band', 3], // band text is always large display caps
  ['btn-text', 'btn-bg', 4.5],
  ['primary-text', 'primary-bg', 4.5],
  ['right-text', 'reading-bg', 4.5],
  ['right-text', 'right-bg', 4.5],
  ['wrong-text', 'reading-bg', 4.5],
  ['wrong-text', 'wrong-bg', 4.5],
  ['reading-text', 'right-bg', 4.5],
  ['reading-text', 'wrong-bg', 4.5],
  ['note', 'reading-bg', 4.5],
  ['hl-text', 'hl-bg', 4.5],
  ['cover-text', 'cover-bg', 4.5],
];

describe.each(['toon', 'toon-night', 'arcana', 'plain'])('theme %s contrast', (theme) => {
  const t = tokensFor(theme);
  const get = (k: string) => {
    for (const alt of k.split('|')) if (t[alt]) return t[alt];
    throw new Error(`${theme}: token ${k} missing`);
  };
  it.each(PAIRS)('%s on %s', (fg, bg, min) => {
    const c = contrast(get(fg), get(bg));
    expect(c, `${theme}: ${fg} ${get(fg)} on ${bg} ${get(bg)} = ${c.toFixed(2)}`).toBeGreaterThanOrEqual(min);
  });
});
