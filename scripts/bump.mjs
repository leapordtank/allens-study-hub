// npm run bump -- "First note; Second note"   → version +0.1, new changelog entry on top.
import { readFileSync, writeFileSync } from 'node:fs';

const notes = process.argv.slice(2).join(' ').split(';').map((s) => s.trim()).filter(Boolean);
if (!notes.length) {
  console.error('Give at least one note: npm run bump -- "what changed; another thing"');
  process.exit(1);
}
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const [maj, min] = pkg.version.split('.').map(Number);
const next = `${maj}.${min + 1}.0`;
pkg.version = next;
writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
const date = new Date().toISOString().slice(0, 10);
const entry = `  {\n    version: '${next}',\n    date: '${date}',\n    notes: [\n${notes.map((n) => `      ${JSON.stringify(n)},`).join('\n')}\n    ],\n  },\n`;
let src = readFileSync('src/changelog.ts', 'utf8');
src = src.replace('export const CHANGELOG: Release[] = [\n', `export const CHANGELOG: Release[] = [\n${entry}`);
writeFileSync('src/changelog.ts', src);
console.log(`Version ${next}. Now commit and push.`);
