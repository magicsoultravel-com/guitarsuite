/**
 * Section stack — the single column of collapsible sections.
 *
 * One registry is the source of truth for section order, collapsed state and
 * visibility (persisted through the session). Sections build their own markup
 * and call registerSection(); the stack owns the row chrome, keeps DOM order in
 * sync and re-applies collapse state, so a section that rebuilds its innerHTML
 * (now-playing on song change) keeps working.
 */

/** id, row label, collapsed summary, and whether it starts open. */
export const SECTIONS = [
  // pinned: leads the stack and is skipped by collapse-all (it hosts the
  // selection bar, so those controls must stay reachable)
  { id: 'neck', label: 'neck', summary: 'roots · fretboard', open: true, pinFirst: true, pinned: true },
  { id: 'chords', label: 'chords', summary: 'pick a chord', open: true },
  { id: 'now-playing', label: 'now playing', summary: 'no song', open: true },
  { id: 'chords-notes', label: 'song playing', summary: 'chords and notes in this song' },
  { id: 'tools', label: 'tools', summary: 'metronome · looper · tuner' },
  { id: 'chords-theory', label: 'chords theory', summary: 'chord types · intervals · notes' },
  { id: 'scales-modes', label: 'scales & modes', summary: 'scale formulas' },
  { id: 'scale-progressions', label: 'scale progressions', summary: 'chords per scale degree' },
  { id: 'genre-theory', label: 'genre theory', summary: 'progressions by genre' },
  { id: 'welcome', label: 'welcome', summary: 'about a guitar suite' },
  { id: 'useful-links', label: 'useful links', summary: 'theory resources' },
  { id: 'gallery', label: 'gallery', summary: 'image carousel' },
];

export const SECTION_ORDER = SECTIONS.map((s) => s.id);
const META = new Map(SECTIONS.map((s) => [s.id, s]));

export function defaultCollapsed(id) {
  return !(META.get(id)?.open ?? false);
}

/** Pinned sections lead the stack and survive collapse-all. */
export function isPinnedSection(id) {
  return !!META.get(id)?.pinned;
}

const registry = new Map();
let hostEl = null;
let onChange = () => {};

const layout = { order: [...SECTION_ORDER], collapsed: {}, hidden: [] };
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

/* ------------------------------------------------------------------ state */

export function isCollapsed(id) {
  return has(layout.collapsed, id) ? !!layout.collapsed[id] : defaultCollapsed(id);
}

export function isHidden(id) {
  return layout.hidden.includes(id);
}

export function getLayoutState() {
  return { order: [...layout.order], collapsed: { ...layout.collapsed }, hidden: [...layout.hidden] };
}

function persist() {
  onChange(getLayoutState());
}

function normalizeOrder(order) {
  const seen = new Set();
  const given = new Set();
  const next = [];
  for (const id of Array.isArray(order) ? order : []) {
    if (!META.has(id) || seen.has(id)) continue;
    seen.add(id);
    given.add(id);
    next.push(id);
  }
  for (const id of SECTION_ORDER) if (!seen.has(id)) next.push(id);
  // A stored order that predates a pinFirst section must not bury it at the
  // bottom; an explicit position (user reordered it) is left alone.
  for (const { id, pinFirst } of SECTIONS) {
    if (!pinFirst || given.has(id)) continue;
    const at = next.indexOf(id);
    if (at > 0) next.unshift(...next.splice(at, 1));
  }
  return next;
}

/** Restore a layout blob. Never persists — safe to call during restore. */
export function applyLayoutState(next) {
  if (next && Array.isArray(next.order)) layout.order = normalizeOrder(next.order);
  if (next && next.collapsed && typeof next.collapsed === 'object') {
    layout.collapsed = {};
    for (const [id, value] of Object.entries(next.collapsed)) {
      if (META.has(id)) layout.collapsed[id] = !!value;
    }
  }
  if (next && Array.isArray(next.hidden)) {
    layout.hidden = next.hidden.filter((id) => META.has(id));
  }
  syncDom();
}

/** v2 sessions stored section order under dockOrders['module-dock']. */
export function migrateV2Layout(raw) {
  const collapsed = {};
  for (const id of SECTION_ORDER) collapsed[id] = id !== 'chords' && id !== 'neck';
  return { order: normalizeOrder(raw?.dockOrders?.['module-dock']), collapsed, hidden: [] };
}

/* --------------------------------------------------------------- chrome */

const LEGACY_CLASSES = ['dock-module--expandable', 'dock-module--draggable', 'dock-module--root', 'is-floating'];
const LEGACY_NODES = '.dock-drag-handle, .dock-module-pin, .dock-module-orient';
const NO_TOGGLE = 'button, a, input, select, textarea, label';

function applyCollapsed(id) {
  const entry = registry.get(id);
  if (!entry?.el) return;
  const el = entry.el;
  const open = !isCollapsed(id);

  el.classList.toggle('is-collapsed', !open);
  el.classList.toggle('is-expanded', open);
  el.classList.toggle('is-collapsible', entry.collapsible !== false);

  const panel = el.querySelector('.dock-module-panel');
  if (panel) panel.hidden = !open;

  const chevron = el.querySelector('.dock-module-chevron');
  if (chevron) {
    chevron.textContent = open ? '\u25be' : '\u25b8';
    chevron.hidden = entry.collapsible === false;
    chevron.setAttribute('aria-expanded', String(open));
    chevron.setAttribute('aria-label', `${open ? 'Collapse' : 'Expand'} ${entry.label}`);
  }
}

function syncDom() {
  for (const [id, entry] of registry) {
    if (entry.el) entry.el.hidden = isHidden(id);
  }

  if (hostEl) {
    const desired = layout.order.filter((id) => registry.has(id) && !isHidden(id));
    for (const id of registry.keys()) {
      if (!layout.order.includes(id) && !isHidden(id)) desired.push(id);
    }
    const current = [...hostEl.children]
      .filter((el) => registry.has(el.dataset.sectId) && !el.hidden)
      .map((el) => el.dataset.sectId);
    const sameOrder = current.length === desired.length && current.every((id, i) => id === desired[i]);
    if (!sameOrder) {
      for (const id of desired) hostEl.appendChild(registry.get(id).el);
    }
  }

  for (const id of registry.keys()) applyCollapsed(id);
}

/** Build or repair the 44px row (label, summary, chevron) and the panel. */
function buildChrome(el, id, label, collapsible) {
  el.classList.add('sect');
  el.dataset.sectId = id;
  el.classList.remove(...LEGACY_CLASSES);
  el.querySelectorAll(LEGACY_NODES).forEach((node) => node.remove());

  let bar = el.querySelector('.dock-module-bar');
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'dock-module-bar';
    el.prepend(bar);
  }

  let labelEl = bar.querySelector('.dock-module-label');
  if (!labelEl) {
    labelEl = document.createElement('span');
    labelEl.className = 'dock-module-label';
    bar.prepend(labelEl);
  }
  labelEl.textContent = label;

  let sub = bar.querySelector('.dock-module-sub');
  if (!sub) {
    sub = document.createElement('span');
    sub.className = 'dock-module-sub';
    labelEl.after(sub);
  }
  if (!sub.textContent.trim()) {
    const fallback = META.get(id)?.summary || '';
    sub.textContent = fallback;
  }

  let chevron = bar.querySelector('.dock-module-chevron');
  if (chevron && chevron.tagName !== 'BUTTON') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = chevron.className;
    button.textContent = chevron.textContent;
    chevron.replaceWith(button);
    chevron = button;
  }
  if (!chevron) {
    chevron = document.createElement('button');
    chevron.type = 'button';
    chevron.className = 'dock-module-chevron';
    bar.append(chevron);
  }
  chevron.removeAttribute('aria-hidden');

  let panel = el.querySelector('.dock-module-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.className = 'dock-module-panel';
    el.append(panel);
  }
  if (!panel.id) panel.id = `sect-panel-${id}`;
  chevron.setAttribute('aria-controls', panel.id);

  if (bar.dataset.sectWired !== '1') {
    bar.dataset.sectWired = '1';
    bar.addEventListener('click', (event) => {
      if (event.target.closest('.dock-module-chevron')) {
        toggleSection(id);
        return;
      }
      if (event.target.closest(NO_TOGGLE)) return;
      if (collapsible === false) return;
      toggleSection(id);
    });
  }

  return { bar, panel, chevron };
}

/**
 * Register (or re-register) a section. Idempotent: sections that rebuild their
 * markup call this again afterwards and get fresh chrome with the same state.
 */
export function registerSection(el, id, { label, collapsible = true } = {}) {
  if (!el || !META.has(id)) return null;
  const meta = META.get(id);
  buildChrome(el, id, label || meta.label, collapsible);
  registry.set(id, { el, collapsible: collapsible !== false, label: label || meta.label });
  applyCollapsed(id);
  syncDom();
  return el;
}

/** Wrap a legacy `.section` block as a stack section. */
export function wrapAsSection(sectionEl, { id } = {}) {
  const meta = META.get(id);
  const el = document.createElement('section');
  el.className = 'sect';
  el.dataset.sectId = id;
  if (sectionEl.id) {
    el.id = sectionEl.id;
    sectionEl.id = '';
  }

  const heading = sectionEl.querySelector('h2');
  heading?.remove();
  sectionEl.classList.remove('section');

  const bar = document.createElement('div');
  bar.className = 'dock-module-bar';
  bar.innerHTML = '<span class="dock-module-label"></span><span class="dock-module-sub"></span><button type="button" class="dock-module-chevron"></button>';

  const panel = document.createElement('div');
  panel.className = 'dock-module-panel';
  panel.append(...sectionEl.childNodes);

  el.append(bar, panel);
  registerSection(el, id, { label: meta?.label });
  return el;
}

/* ------------------------------------------------------------------- api */

export function initSectionStack(host, { onChange: handler } = {}) {
  hostEl = host || null;
  if (typeof handler === 'function') onChange = handler;
  if (hostEl) hostEl.classList.add('sections-stack');
  syncDom();
}

export function getSectionEl(id) {
  return registry.get(id)?.el || null;
}

/** Update the one-line summary shown in the collapsed row. */
export function setSectionSummary(id, text) {
  const sub = registry.get(id)?.el?.querySelector('.dock-module-sub');
  if (!sub) return;
  const next = String(text ?? '').trim();
  if (sub.textContent === next) return;
  sub.textContent = next;
  sub.title = next;
}

export function setCollapsed(id, collapsed) {
  if (!META.has(id)) return;
  const entry = registry.get(id);
  const panel = entry?.el?.querySelector('.dock-module-panel');
  const hadFocus = !!panel && panel.contains(document.activeElement);

  layout.collapsed[id] = !!collapsed;
  applyCollapsed(id);

  if (hadFocus && collapsed) {
    entry.el.querySelector('.dock-module-chevron')?.focus({ preventScroll: true });
  }
  persist();
}

export function toggleSection(id) {
  setCollapsed(id, !isCollapsed(id));
}

export function expandSection(id) {
  setCollapsed(id, false);
}

export function collapseAll() {
  for (const id of SECTION_ORDER) {
    if (isPinnedSection(id)) continue;
    layout.collapsed[id] = true;
  }
  syncDom();
  persist();
}

export function expandAll() {
  for (const id of SECTION_ORDER) layout.collapsed[id] = false;
  syncDom();
  persist();
}

export function anyExpanded() {
  return SECTION_ORDER.some((id) => !isPinnedSection(id) && !isCollapsed(id));
}

export function moveSection(id, delta) {
  const from = layout.order.indexOf(id);
  const to = from + Number(delta);
  if (from < 0 || Number.isNaN(to) || to < 0 || to >= layout.order.length) return;
  const [moved] = layout.order.splice(from, 1);
  layout.order.splice(to, 0, moved);
  syncDom();
  persist();
}

export function setSectionHidden(id, hidden) {
  if (!META.has(id)) return;
  const next = new Set(layout.hidden);
  if (hidden) next.add(id);
  else next.delete(id);
  layout.hidden = [...next];
  syncDom();
  persist();
}

export function resetLayout() {
  layout.order = [...SECTION_ORDER];
  layout.collapsed = {};
  layout.hidden = [];
  syncDom();
  persist();
}

/* ------------------------------------------------------------ chip state */

/** Mirror hub layer slots onto chord chips anywhere in `container`. */
export function syncChipLayers(hub, container = document) {
  const root = container?.querySelectorAll ? container : document;
  root.querySelectorAll('.dock-chip[data-chord], .dock-chip[data-label]').forEach((chip) => {
    const key = chip.dataset.chord || chip.dataset.label;
    if (!key) return;
    const slot = hub.getLayerSlot(key);
    chip.classList.toggle('fb-active', slot > 0);
    chip.classList.toggle('fb-active-1', slot === 1);
    chip.classList.toggle('fb-active-2', slot === 2);
    chip.classList.toggle('fb-active-3', slot === 3);
  });
}
