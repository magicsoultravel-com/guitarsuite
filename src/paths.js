/**
 * Resolve a project-root path (e.g. "data/songs.json") relative to the current page.
 *
 * Only paths that exist under `public/` survive the Vite build: Vite copies that
 * folder verbatim into `dist/`, while anything imported from JS/HTML gets a
 * content hash. Runtime-built URLs (inline template strings) are invisible to
 * Vite, so "assets/songs.json" would 404 in production — keep data in `public/`.
 */
export function asset(path) {
  const clean = path.replace(/^\//, '');
  return new URL(clean, document.baseURI).href;
}

export function page(name) {
  return new URL(name, document.baseURI).href;
}
