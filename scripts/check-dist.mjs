/**
 * Post-build guard: every path the app asks for at runtime must exist in dist/.
 *
 * Runtime URLs are built with template strings (`asset('data/songs.json')`), so
 * Vite never sees them and cannot warn about a missing file. That is exactly how
 * the site shipped without any JSON for several releases. Run after `vite build`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
/** Same base vite.config.js uses; absolute refs in the built HTML carry it. */
const BASE = process.env.GITHUB_PAGES ? '/guitarsuite/' : '/';
const PAGES = ['index.html', 'songs-db.html', 'chords-db.html'];

if (!fs.existsSync(DIST)) {
  console.error('check-dist: dist/ is missing — run `npm run build` first.');
  process.exit(1);
}

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const sources = [...walk(path.join(ROOT, 'src')).filter((f) => f.endsWith('.js')), ...PAGES.map((p) => path.join(ROOT, p))];

/** Every literal `asset('…')` call in the source. */
const runtimePaths = new Set();
for (const file of sources) {
  const text = fs.readFileSync(file, 'utf8');
  for (const match of text.matchAll(/asset\(\s*'([^']+)'\s*\)/g)) runtimePaths.add(match[1]);
}

const failures = [];

for (const runtimePath of runtimePaths) {
  if (!fs.existsSync(path.join(DIST, runtimePath))) {
    failures.push(`runtime asset missing from dist/: ${runtimePath}`);
  }
}

/** Local (non-http) references inside the built pages, e.g. hashed bundles. */
for (const page of PAGES) {
  const built = path.join(DIST, page);
  if (!fs.existsSync(built)) {
    failures.push(`built page missing: ${page}`);
    continue;
  }
  const html = fs.readFileSync(built, 'utf8');
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const ref = match[1].split('?')[0].split('#')[0];
    if (/^(?:https?:|data:|mailto:|#|\/\/)/.test(ref) || ref === '') continue;
    let resolved;
    if (ref.startsWith('/')) {
      if (BASE !== '/' && !ref.startsWith(BASE)) {
        failures.push(`${page} references ${ref}, which is outside the deploy base ${BASE}`);
        continue;
      }
      resolved = path.join(DIST, ref.slice(BASE.length));
    } else {
      resolved = path.resolve(path.dirname(built), ref);
    }
    if (!fs.existsSync(resolved)) failures.push(`${page} references missing file: ${ref}`);
  }
}

if (runtimePaths.size === 0) failures.push('no asset() calls found — did the source layout change?');

if (failures.length) {
  console.error(`\ncheck-dist: ${failures.length} problem(s)`);
  for (const failure of failures) console.error('  ✗', failure);
  process.exit(1);
}

console.log(`check-dist: ${runtimePaths.size} runtime path(s) + ${PAGES.length} page(s) verified in dist/`);
