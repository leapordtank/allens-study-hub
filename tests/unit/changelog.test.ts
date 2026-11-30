import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CHANGELOG } from '../../src/changelog';

describe('changelog', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
  it('the newest entry is the app version (run `npm run bump` when you ship a change)', () => {
    expect(CHANGELOG[0].version).toBe(pkg.version);
  });
  it('versions go down the list, each has notes', () => {
    const n = (v: string) => v.split('.').map(Number);
    for (let i = 1; i < CHANGELOG.length; i++) {
      const [a, b] = [n(CHANGELOG[i - 1].version), n(CHANGELOG[i].version)];
      expect(a[0] * 1e6 + a[1] * 1e3 + a[2]).toBeGreaterThan(b[0] * 1e6 + b[1] * 1e3 + b[2]);
    }
    for (const r of CHANGELOG) {
      expect(r.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(r.notes.length).toBeGreaterThan(0);
    }
  });
});
