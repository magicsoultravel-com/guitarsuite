/**
 * Zero-dependency dead-code check for src/.
 *
 * Builds the import graph from the HTML entry pages and reports:
 *   1. modules nothing reaches,
 *   2. exported names nothing imports,
 *   3. imported names the importer never uses.
 *
 * Exits non-zero on any finding, so CI keeps the tree from rotting again.
 * Run: npm run lint:dead
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGES = ['index.html', 'songs-db.html', 'chords-db.html'];
const SRC = path.join(ROOT, 'src');

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (full.endsWith('.js')) out.push(full);
  }
  return out;
}

const files = walk(SRC);
const sources = new Map(files.map((file) => [file, fs.readFileSync(file, 'utf8')]));
const rel = (file) => path.relative(ROOT, file);
const problems = [];

/* -- import graph ---------------------------------------------------------- */

const edges = new Map();
const importedNames = new Set();
const unusedImports = [];
const unresolved = [];

const IMPORT_RE = /import\s+(?:([\w$]+)\s*,\s*)?(?:\{([^}]*)\}|\*\s+as\s+[\w$]+|([\w$]+))?\s*from\s*'([^']+)'/g;

for (const [file, text] of sources) {
  const targets = new Set();
  for (const match of text.matchAll(IMPORT_RE)) {
    const [, defaultName, named, bare, spec] = match;
    if (!spec.startsWith('.')) continue;

    const base = path.resolve(path.dirname(file), spec);
    const target = [base, `${base}.js`, path.join(base, 'index.js')].find(
      (candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile(),
    );
    if (!target) {
      unresolved.push(`${rel(file)} -> ${spec}`);
      continue;
    }
    targets.add(target);

    if (named) {
      const body = text.replace(match[0], '');
      for (const part of named.split(',')) {
        const [imported, local = imported] = part.trim().split(/\s+as\s+/);
        if (!imported) continue;
        importedNames.add(imported);
        if (!new RegExp(`\\b${local}\\b`).test(body)) unusedImports.push(`${rel(file)}: ${local}`);
      }
    }
    if (defaultName) importedNames.add('default');
    if (bare) importedNames.add('default');
  }
  edges.set(file, targets);
}

/* -- entry points and reachability ---------------------------------------- */

const entries = new Set();
for (const page of PAGES) {
  const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
  for (const match of html.matchAll(/<script[^>]+src="([^"]+)"/g)) {
    const target = path.resolve(ROOT, match[1].replace(/^\.\//, ''));
    if (fs.existsSync(target)) entries.add(target);
  }
}

const reachable = new Set();
const queue = [...entries];
while (queue.length) {
  const file = queue.pop();
  if (reachable.has(file)) continue;
  reachable.add(file);
  for (const next of edges.get(file) || []) if (!reachable.has(next)) queue.push(next);
}

for (const file of files) {
  if (!reachable.has(file)) problems.push(`unreachable module: ${rel(file)}`);
}

/* -- exports --------------------------------------------------------------- */

const EXPORT_RE = /^export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z_$][\w$]*)/gm;

for (const [file, text] of sources) {
  for (const match of text.matchAll(EXPORT_RE)) {
    const name = match[1];
    if (!importedNames.has(name)) problems.push(`export never imported: ${name} (${rel(file)})`);
  }
}

for (const entry of unusedImports) problems.push(`imported but unused: ${entry}`);
for (const entry of unresolved) problems.push(`unresolved import: ${entry}`);

/* -- report ---------------------------------------------------------------- */

if (problems.length) {
  console.error(`dead-code: ${problems.length} problem(s)`);
  for (const problem of problems) console.error('  ✗', problem);
  process.exit(1);
}

console.log(`dead-code: ${files.length} modules reachable, no unused exports or imports`);
