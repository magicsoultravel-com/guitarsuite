export const DEFAULT_DISPLAY_ROOT = 'E';

/** Root used for lists/theory when none is committed yet (preview). */
export function getDisplayRoot(hub) {
  return hub.getRoot() || DEFAULT_DISPLAY_ROOT;
}

export function formatRootsDisplay(hub) {
  const roots = hub.getRoots();
  if (!roots.length) return '—';
  if (roots.length === 1) return roots[0];
  return roots.join(' · ');
}
