/**
 * Post-deploy guard: fetch the live site and prove the runtime data is really there.
 *
 * CI has gone green twice while the deployed site was broken — first because the
 * JSON lived outside dist/, then because GitHub's legacy Pages build published the
 * raw branch (which serves `src/main.js` and has no `data/`) instead of the
 * uploaded artifact. Neither failure was visible locally, so the only trustworthy
 * signal is the URL the user actually opens. Node 22 ships global fetch.
 *
 * Usage: node scripts/verify-live.mjs [site url]
 *   SITE_URL      overrides the URL (default: derived from GITHUB_REPOSITORY)
 *   LIVE_ATTEMPTS / LIVE_DELAY_MS  retry budget for Pages propagation
 */
import { PAGES, runtimePaths } from './runtime-paths.mjs';

function withSlash(url) {
  return url.endsWith('/') ? url : `${url}/`;
}

function siteBase() {
  if (process.env.SITE_URL) return withSlash(process.env.SITE_URL);
  if (process.argv[2]) return withSlash(process.argv[2]);
  const [owner, repo] = (process.env.GITHUB_REPOSITORY || 'magicsoultravel-com/guitarsuite').split('/');
  const root = repo === `${owner}.github.io` ? '' : `${repo}/`;
  return `https://${owner}.github.io/${root}`;
}

const BASE = siteBase();
const ATTEMPTS = Number(process.env.LIVE_ATTEMPTS || 12);
const DELAY_MS = Number(process.env.LIVE_DELAY_MS || 5000);
const RUNTIME = runtimePaths();
const TARGETS = [...new Set([BASE, ...PAGES.map((page) => new URL(page, BASE).href), ...RUNTIME.map((p) => new URL(p, BASE).href)])];

async function get(url) {
  try {
    const response = await fetch(url, { cache: 'no-store', redirect: 'follow' });
    return { status: response.status, body: await response.text() };
  } catch (error) {
    return { status: 0, body: '', error: error.message || String(error) };
  }
}

async function sweep() {
  const failures = [];
  for (const url of TARGETS) {
    const { status, body, error } = await get(url);
    if (status !== 200) {
      failures.push(`GET ${url} -> ${status || 'no response'}${error ? ` (${error})` : ''}`);
      continue;
    }
    if (!body.trim()) failures.push(`GET ${url} -> 200 but empty`);
    if (url === BASE && /src\/main\.js/.test(body)) {
      failures.push(
        `${BASE} serves the raw source (it loads src/main.js), so Pages is publishing the repo branch, ` +
          'not the Actions artifact — set Settings → Pages → Source to "GitHub Actions"',
      );
    }
  }
  return failures;
}

for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
  const failures = await sweep();
  if (failures.length === 0) {
    console.log(`verify-live: ${RUNTIME.length} runtime path(s) + ${PAGES.length} page(s) OK at ${BASE}`);
    process.exit(0);
  }
  if (attempt === ATTEMPTS) {
    console.error(`\nverify-live: ${failures.length} problem(s) at ${BASE}`);
    for (const failure of failures) console.error('  ✗', failure);
    process.exit(1);
  }
  console.log(`verify-live: attempt ${attempt}/${ATTEMPTS} saw ${failures.length} problem(s), retrying in ${DELAY_MS}ms`);
  await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
}
