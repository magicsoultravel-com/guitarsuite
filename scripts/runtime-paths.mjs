/**
 * Shared discovery of the URLs the app fetches at runtime.
 *
 * Those URLs are assembled with template strings (`asset('data/songs.json')`), so
 * Vite never sees them: it neither copies nor warns about a missing file. Both
 * guards derive the expected list from the same source scan — check-dist.mjs
 * before uploading, verify-live.mjs against the deployed site.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PAGES = ['index.html', 'songs-db.html', 'chords-db.html'];

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

/** Every literal `asset('…')` argument in src/ and the HTML pages, sorted. */
export function runtimePaths() {
  const sources = [
    ...walk(path.join(ROOT, 'src')).filter((file) => file.endsWith('.js')),
    ...PAGES.map((page) => path.join(ROOT, page)),
  ];
  const found = new Set();
  for (const file of sources) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(/asset\(\s*'([^']+)'\s*\)/g)) found.add(match[1]);
  }
  return [...found].sort();
}
