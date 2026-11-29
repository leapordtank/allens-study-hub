// Every text/background token pair must meet WCAG AA (4.5:1) in light and dark mode.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

function tokens(file: string, selector: RegExp): Record<string, string> {
  const css = readFileSync(file, 'utf8');
  const m = css.match(selector);
  if (!m) throw new Error(`no token block in ${file}`);
  const out: Record<string, string> = {};
  for (const [, k, v] of m[1].matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6});/g)) out[k] = v;
  return out;
}

const light = tokens('src/styles/chrome.css', /:root\s*\{([^}]*)\}/);
const dark = { ...light, ...tokens('src/styles/dark.css', /:root\[data-mode='dark'\]\s*\{([^}]*)\}/) };

function lum(hex: string): number {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4]
    .map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const PAIRS: [string, string][] = [
  ['text', 'face'],
  ['text-muted', 'face'],
  ['desktop-text', 'desktop'],
  ['title-text', 'title-a'],
  ['title-in-text', 'title-in-a'],
  ['sel-text', 'sel'],
  ['doc-text', 'doc'],
  ['doc-muted', 'doc'],
  ['field-text', 'field'],
  ['link', 'doc'],
  ['tooltip-text', 'tooltip'],
  ['success', 'doc'],
  ['error', 'doc'],
  ['success', 'green-bg'],
  ['error', 'red-bg'],
  ['doc-text', 'green-bg'],
  ['doc-text', 'red-bg'],
  ['green-hl-text', 'green-hl'],
  ['note', 'doc'],
  ['cover-text', 'cover-bg'],
  ['heart', 'face'],
];

describe.each([
  ['light', light],
  ['dark', dark],
] as const)('%s mode contrast', (_name, t) => {
  it.each(PAIRS)('%s on %s', (fg, bg) => {
    expect(t[fg], `missing --${fg}`).toBeTruthy();
    expect(t[bg], `missing --${bg}`).toBeTruthy();
    const c = contrast(t[fg], t[bg]);
    expect(c, `${fg} ${t[fg]} on ${bg} ${t[bg]} = ${c.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
  });
});
