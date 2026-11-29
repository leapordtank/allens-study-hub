// A selector must be defined once (top level, outside @media/@supports): duplicates silently fight each other.
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';

function topLevelSelectors(css: string): string[] {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: string[] = [];
  let depth = 0;
  let buf = '';
  let inAt: number[] = [];
  for (const ch of src) {
    if (ch === '{') {
      const sel = buf.trim().replace(/\s+/g, ' ');
      if (depth === 0 && sel && !sel.startsWith('@')) out.push(sel);
      if (depth === 0 && sel.startsWith('@')) inAt.push(depth);
      depth++;
      buf = '';
    } else if (ch === '}') {
      depth--;
      buf = '';
    } else if (depth === 0) buf += ch;
    else if (depth >= 1 && ch === ';') buf = '';
  }
  void inAt;
  return out;
}

describe('stylesheets', () => {
  it('no selector is defined twice at the top level', () => {
    const seen = new Map<string, string>();
    const dupes: string[] = [];
    for (const f of readdirSync('src/styles').filter((x) => x.endsWith('.css'))) {
      for (const sel of topLevelSelectors(readFileSync(`src/styles/${f}`, 'utf8'))) {
        // light and dark theme rules share selectors on purpose only inside dark.css / :root blocks
        if (sel === ':root' || sel.startsWith(':root[')) continue;
        // every selector of a list counts on its own: "html, body" and "body" both define body
        for (const one of sel.split(",").map((x) => x.trim()).filter(Boolean)) {
          if (seen.has(one)) dupes.push(`${one}  (${seen.get(one)} and ${f})`);
          else seen.set(one, f);
        }
      }
    }
    expect(dupes).toEqual([]);
  });
});
