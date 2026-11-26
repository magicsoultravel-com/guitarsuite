import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** Runtime-fetched files live under public/ so Vite copies them into dist/. */
const PUBLIC = path.join(ROOT, 'public');
const MODE = process.env.SMOKE_MODE || 'default';

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
  .replace(/<script[\s\S]*?<\/script>/gi, '')
  .replace(/<link[^>]*>/gi, '');

const PAGE_URL = MODE === 'url' ? 'http://localhost/?root=e,f&songIndex=2' : 'http://localhost/';
const dom = new JSDOM(html, { url: PAGE_URL, pretendToBeVisual: true });
const { window } = dom;

const expose = (name, value) => {
  try { Object.defineProperty(globalThis, name, { value, writable: true, configurable: true }); }
  catch { globalThis[name] = value; }
};

// AbortController must come from the jsdom realm: app code passes its signal to jsdom listeners.
for (const key of ['document', 'HTMLElement', 'Element', 'Node', 'localStorage', 'location', 'history', 'Event', 'MouseEvent', 'KeyboardEvent', 'CustomEvent', 'getComputedStyle', 'AbortController']) {
  expose(key, window[key]);
}
expose('window', window);
expose('navigator', window.navigator);
window.matchMedia = () => ({ matches: false, media: '', addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
expose('requestAnimationFrame', (fn) => setTimeout(() => fn(Date.now()), 0));
expose('cancelAnimationFrame', (id) => clearTimeout(id));
expose('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
expose('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } });

globalThis.fetch = async (input) => {
  const url = new URL(String(input), 'http://localhost/');
  const file = path.join(PUBLIC, decodeURIComponent(url.pathname));
  if (!fs.existsSync(file)) return { ok: false, status: 404, json: async () => ({}) };
  const text = fs.readFileSync(file, 'utf8');
  return { ok: true, status: 200, json: async () => JSON.parse(text), text: async () => text };
};

const SESSION_KEY = 'guitarsuite-session';
// Sound off keeps playNote() out of Web Audio (jsdom has no AudioContext).
window.localStorage.setItem('guitarsuite-sound-enabled', '0');
if (MODE === 'v2' || MODE === 'url') {
  window.localStorage.setItem(SESSION_KEY, JSON.stringify({
    version: 2,
    initialized: true,
    modules: { 'module-dock': [] },
    zoom: 1.25,
    dockOrders: { 'module-dock': ['tools', 'chords', 'now-playing', 'chords-notes'] },
    musical: { roots: ['G'], songIndex: 5, manualNotes: [] },
    savedAt: 1,
  }));
}

const failures = [];
const ok = (name) => console.log('  \u2713', name);
function check(name, fn) {
  try { fn(); ok(name); } catch (err) { failures.push(`${name}: ${err.message}`); console.log('  \u2717', name, '-', err.message); }
}

await import(`file://${ROOT}/src/main.js?smoke=${MODE}`);

const doc = window.document;
const app = doc.getElementById('app');
const sections = () => [...app.children].filter((el) => el.dataset.sectId);
const sect = (id) => app.querySelector(`[data-sect-id="${id}"]`);
const panelOpen = (id) => !sect(id).querySelector('.dock-module-panel').hidden;
const session = () => JSON.parse(window.localStorage.getItem(SESSION_KEY));

const EXPECTED = ['neck', 'chords', 'now-playing', 'chords-notes', 'tools', 'chords-theory', 'scales-modes', 'scale-progressions', 'genre-theory', 'welcome', 'useful-links'];

console.log(`\nsmoke (${MODE})`);

// Interaction checks mutate layout state, so they only run without a seeded session.
if (MODE === 'default') {
check('appReady flag set', () => assert.equal(doc.documentElement.dataset.appReady, '1'));
check(`${EXPECTED.length} sections mounted in default order`, () => {
  assert.deepEqual(sections().map((el) => el.dataset.sectId), EXPECTED);
});
check('no legacy containers', () => {
  for (const id of ['module-dock', 'module-canvas', 'workspace-scroll', 'neck-rail', 'site-footer']) {
    assert.equal(doc.getElementById(id), null, `#${id} should be gone`);
  }
  assert.equal(doc.body.classList.contains('has-module-dock'), false);
  assert.equal(doc.body.classList.contains('has-neck-rail'), false);
});
check('neck section leads the stack with the selection bar inside it', () => {
  assert.equal(sections()[0].dataset.sectId, 'neck');
  const neck = sect('neck');
  assert.ok(neck.querySelector('.footer-selection'), 'selection bar missing from the neck section');
  assert.equal(neck.querySelector('.footer-toolbar'), null, 'app buttons moved out of the selection bar');
  assert.equal(neck.classList.contains('section'), false, 'row chrome owns the box, no nested .section inset');
  assert.equal(doc.querySelectorAll('#neck-section .dock-module-bar').length, 1);
});
check('neck section ships 12 root chips and one horizontal board', () => {
  const neck = sect('neck');
  assert.equal(doc.querySelectorAll('.neck-drawer .neck-root').length, 12);
  assert.equal(neck.querySelectorAll('.fretboard-panel').length, 1, 'expected exactly one neck table');
  const table = doc.getElementById('fretboard-table');
  assert.equal(table.dataset.orientation, 'horizontal');
  assert.equal(table.classList.contains('fretboard-horizontal'), true);
  assert.ok(neck.querySelector('.fb-wood'), 'board should use the wood skin');
  assert.ok(neck.querySelector('.fb-board-wood'), 'board should paint the wood on its own layer');
});
check('logo menu floats on <body> with roots, board and app buttons', () => {
  const drawer = doc.querySelector('.neck-drawer');
  assert.ok(drawer, 'logo menu missing');
  assert.equal(drawer.parentElement, doc.body, 'drawer must outlive collapsing or hiding the neck section');
  const fab = drawer.querySelector('.neck-fab');
  const menu = drawer.querySelector('.neck-menu');
  assert.ok(fab, 'logo button missing');
  assert.ok(fab.querySelector('img'), 'logo button should show the site logo');
  assert.equal(fab.getAttribute('aria-controls'), menu.id);
  assert.equal(fab.nextElementSibling, menu, 'menu follows the button in the DOM so Tab walks into it');
  assert.equal(menu.hidden, true, 'menu starts folded away');
  assert.equal(fab.getAttribute('aria-expanded'), 'false');
  assert.equal(menu.querySelectorAll('.neck-root').length, 12);
  for (const cls of ['footer-collapse-all', 'footer-settings', 'footer-sound', 'footer-reset']) {
    assert.ok(menu.querySelector(`.${cls}`), `${cls} should live in the logo menu`);
  }
  assert.equal(sect('neck').querySelector('.dock-module-panel .neck-root'), null, 'board panel should stay free of the toolbar');
  fab.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(menu.hidden, false, 'logo click unfolds the menu');
  assert.equal(fab.getAttribute('aria-expanded'), 'true');
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(menu.hidden, true, 'Escape folds the menu back');
  assert.equal(fab.getAttribute('aria-expanded'), 'false');
});
check('board drops the duplicate string-label column', () => {
  const table = doc.getElementById('fretboard-table');
  assert.equal(table.querySelectorAll('.string-head').length, 0, 'no label column left');
  const rows = [...table.querySelectorAll('tbody tr')];
  assert.equal(rows.length, 6);
  assert.deepEqual(rows.map((tr) => tr.dataset.string), ['e', 'B', 'G', 'D', 'A', 'E']);
  // the open-string column names the strings: low E upper case, high e lower case
  assert.deepEqual(rows.map((tr) => tr.children[0].textContent), ['e', 'B', 'G', 'D', 'A', 'E']);
  assert.equal(rows[0].children[0].dataset.fret, '0', 'open column comes first now');
});
check('fret numbers run along the top, marker frets flagged', () => {
  const heads = [...doc.querySelectorAll('#neck-section .fretboard-horizontal thead th')];
  assert.equal(heads.length, 13);
  assert.deepEqual(heads.map((th) => th.textContent), ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
  assert.deepEqual(
    heads.filter((th) => th.classList.contains('is-inlay')).map((th) => th.textContent),
    ['3', '5', '7', '9', '12'],
  );
});
check('board draws inlay markers for the visible frets', () => {
  // frets 3/5/7/9 single + 12 double = 6 markers for the 0-12 default
  assert.equal(doc.querySelectorAll('#neck-section .fb-inlay').length, 6);
  assert.equal(doc.querySelectorAll('#neck-section .fb-inlay--single').length, 4);
  assert.equal(doc.querySelectorAll('#neck-section .fb-inlay--double').length, 2);
});
check('board layers stack wood -> inlay dots -> notes', () => {
  const wrap = sect('neck').querySelector('.fretboard-table-wrap');
  assert.deepEqual(
    [...wrap.children].map((el) => el.className),
    ['fb-board-wood', 'fretboard-horizontal', 'fb-inlays'],
    'wood first, inlay dots next, notes last',
  );
  const css = fs.readFileSync(path.join(ROOT, 'assets/style.css'), 'utf8');
  const rule = (selector) => {
    const match = css.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{[^}]*\\}`));
    assert.ok(match, `${selector} rule missing`);
    return match[0];
  };
  assert.match(rule('.fb-wood .fretboard-table-wrap'), /isolation:\s*isolate/, 'board needs its own stacking context');
  assert.match(rule('.fb-wood .fb-board-wood'), /z-index:\s*0/);
  assert.match(rule('.fb-inlays'), /z-index:\s*1/);
  assert.match(rule('.fb-wood .fretboard-table-wrap > table'), /z-index:\s*2/, 'notes paint over wood and dots');
});
check('section bars scroll with their section (nothing pins over the board)', () => {
  const css = fs.readFileSync(path.join(ROOT, 'assets/style.css'), 'utf8');
  assert.doesNotMatch(css, /position:\s*sticky/, 'sticky chrome painted an opaque strip over the notes');
  const bar = css.match(/\.sect \.dock-module-bar\s*\{[^}]*\}/);
  assert.ok(bar, '.sect .dock-module-bar rule missing');
  assert.doesNotMatch(bar[0], /z-index/, 'the bar must not float above the panel');
});
check('.site-layout is the scroll container', () => {
  const css = fs.readFileSync(path.join(ROOT, 'assets/style.css'), 'utf8');
  const rule = css.match(/\.site-layout\s*\{[^}]*\}/);
  assert.ok(rule, '.site-layout rule missing');
  assert.match(rule[0], /height:\s*100%/);
  assert.match(rule[0], /overflow-y:\s*auto/);
});
check('default open set (neck + chords + now-playing)', () => {
  for (const id of ['neck', 'chords', 'now-playing']) assert.equal(panelOpen(id), true, `${id} should be open`);
  for (const id of EXPECTED.slice(3)) assert.equal(panelOpen(id), false, `${id} should start collapsed`);
});
check('collapsed panels are display:none (not tabbable)', () => {
  const panel = sect('tools').querySelector('.dock-module-panel');
  assert.equal(window.getComputedStyle(panel).display, 'none');
});
check('chevron is a real button with aria state', () => {
  const chevron = sect('tools').querySelector('.dock-module-chevron');
  assert.equal(chevron.tagName, 'BUTTON');
  assert.equal(chevron.getAttribute('aria-expanded'), 'false');
  assert.equal(chevron.getAttribute('aria-label'), 'Expand tools');
  const panel = sect('tools').querySelector('.dock-module-panel');
  assert.equal(chevron.getAttribute('aria-controls'), panel.id);
});
check('bar row has label + summary', () => {
  assert.equal(sect('tools').querySelector('.dock-module-label').textContent, 'tools');
  assert.match(sect('tools').querySelector('.dock-module-sub').textContent, /bpm/);
});
check('toggling chevron expands + persists', () => {
  sect('tools').querySelector('.dock-module-chevron').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(panelOpen('tools'), true);
  assert.equal(sect('tools').querySelector('.dock-module-chevron').getAttribute('aria-label'), 'Collapse tools');
  assert.equal(session().layout.collapsed.tools, false);
});
check('clicking the row body toggles, clicking a control does not', () => {
  const bar = sect('tools').querySelector('.dock-module-bar');
  bar.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(panelOpen('tools'), false);
  const select = sect('tools').querySelector('select');
  select.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(panelOpen('tools'), false, 'select click must not toggle');
});
check('collapse moves focus to the chevron', () => {
  sect('tools').querySelector('.dock-module-chevron').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const btn = sect('tools').querySelector('button');
  btn.focus();
  sect('tools').querySelector('.dock-module-chevron').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(doc.activeElement, sect('tools').querySelector('.dock-module-chevron'));
});
check('root chip click updates hub + footer readout', () => {
  const chip = doc.querySelector('.neck-drawer .neck-root[data-root="A"]');
  chip.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(chip.getAttribute('aria-pressed'), 'true');
  assert.match(doc.querySelector('.footer-root').textContent, /A/);
});
check('session blob is v3 and complete', () => {
  const s = session();
  assert.equal(s.version, 3);
  assert.equal(s.initialized, true);
  assert.deepEqual(s.layout.order, EXPECTED);
  assert.deepEqual(s.rail, { full: false, orientation: 'horizontal' });
  assert.ok(Array.isArray(s.musical.roots));
});
check('more-frets control repaints in place without losing the table node', () => {
  const table = doc.getElementById('fretboard-table');
  doc.querySelector('.neck-drawer .neck-size').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(doc.getElementById('fretboard-table'), table, 'table node must persist');
  assert.equal(session().rail.full, true);
  // frets 0-16 add the single dot at 15
  assert.equal(doc.querySelectorAll('#neck-section .fb-inlay').length, 7);
});
check('orientation flip repaints in place and hides the inlays', () => {
  const table = doc.getElementById('fretboard-table');
  doc.querySelector('.neck-drawer .neck-orient').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(doc.getElementById('fretboard-table'), table);
  assert.equal(table.dataset.orientation, 'vertical');
  assert.equal(session().rail.orientation, 'vertical');
  assert.equal(doc.querySelector('#neck-section .fb-inlays').hidden, true);
  assert.equal(doc.querySelector('#neck-section .fb-board-wood').hidden, true, 'wood layer steps aside for the vertical table');
  assert.equal(table.querySelectorAll('thead th').length, 0, 'vertical board has no string header row');
  assert.deepEqual(
    [...table.querySelector('tbody tr').children].map((th) => th.textContent),
    ['0', 'E', 'A', 'D', 'G', 'B', 'e'],
  );
});
check('backslash folds the neck section', () => {
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: '\\', bubbles: true }));
  assert.equal(panelOpen('neck'), false);
  assert.equal(session().layout.collapsed.neck, true);
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: '\\', bubbles: true }));
  assert.equal(panelOpen('neck'), true);
});
check('song next updates now-playing + chords-notes summaries', () => {
  const before = sect('chords-notes').querySelector('.dock-module-sub').textContent;
  sect('now-playing').querySelector('.now-playing-next').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const after = sect('chords-notes').querySelector('.dock-module-sub').textContent;
  assert.notEqual(before, after);
  assert.match(sect('now-playing').querySelector('.now-playing-summary').textContent, /\u00b7/);
  assert.equal(session().musical.songIndex, 1);
});
check('song change keeps now-playing collapsed', () => {
  sect('now-playing').querySelector('.dock-module-chevron').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(panelOpen('now-playing'), false);
  sect('now-playing').querySelector('.now-playing-next').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(panelOpen('now-playing'), false);
  assert.equal(sect('now-playing').querySelector('.dock-module-chevron').getAttribute('aria-expanded'), 'false');
});
check('footer collapse-all / expand-all', () => {
  const btn = doc.querySelector('.footer-collapse-all');
  btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(EXPECTED.filter((id) => id !== 'neck').every((id) => !panelOpen(id)), true);
  assert.equal(panelOpen('neck'), true, 'pinned neck keeps the footer reachable');
  btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(EXPECTED.every((id) => panelOpen(id)), true);
});
check('sound button in the logo menu toggles and reflects state', () => {
  const btn = doc.querySelector('.neck-menu .footer-sound');
  assert.equal(btn.getAttribute('aria-pressed'), 'false', 'harness seeds sound off');
  assert.equal(btn.classList.contains('is-off'), true);
  btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(btn.getAttribute('aria-pressed'), 'true');
  assert.equal(btn.classList.contains('is-off'), false);
  assert.equal(btn.textContent, '\u25c9');
  btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(btn.getAttribute('aria-pressed'), 'false', 'off again for the rest of the run');
});
check('chord picker still works inside the stack', () => {
  const picker = sect('chords');
  assert.ok(picker.querySelectorAll('.dock-chip').length > 4, 'no chord chips');
  assert.match(picker.querySelector('.chord-picker-summary').textContent, /\S/);
});

check('settings layout rows reorder, hide, toggle, reset', () => {
  doc.querySelector('.footer-settings').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const rows = () => [...doc.querySelectorAll('.block-settings-layout-row')];
  const ids = () => sections().map((el) => el.dataset.sectId);
  assert.equal(rows().length, EXPECTED.length);
  assert.equal(rows()[0].dataset.sectionId, 'neck');
  assert.equal(rows()[0].querySelector('.block-settings-layout-state').textContent, 'open');

  // Reordering lives on the grip: drag with a pointer, arrow keys from the keyboard.
  const grip = (i) => rows()[i].querySelector('.block-settings-drag');
  const pressKey = (el, key) => el.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true }));
  assert.ok(grip(0), 'each row needs a drag grip');
  assert.equal(rows()[0].querySelector('[data-act="up"], [data-act="down"]'), null, 'up/down buttons are gone');
  assert.equal(grip(0).querySelector('.block-settings-drag-icon, span, svg'), null, 'grip is drawn in CSS');

  pressKey(grip(0), 'ArrowDown');
  assert.deepEqual(ids().slice(0, 2), ['chords', 'neck']);
  assert.equal(rows()[0].dataset.sectionId, 'chords');
  assert.equal(doc.activeElement, grip(1), 'focus follows the moved row');

  pressKey(grip(1), 'ArrowUp');
  assert.deepEqual(ids(), EXPECTED);
  assert.equal(rows()[0].dataset.sectionId, 'neck');
  assert.equal(doc.activeElement, grip(0), 'focus follows the moved row back');

  // Pointer drag: rows report geometry so the follow-the-pointer math is exercised.
  rows().forEach((row, i) => {
    row.getBoundingClientRect = () => ({
      top: i * 30, bottom: i * 30 + 30, height: 30,
      left: 0, right: 0, width: 0, x: 0, y: i * 30, toJSON: () => ({}),
    });
  });
  const dragged = rows()[0];
  grip(0).dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true, pointerId: 7, clientY: 15 }));
  assert.equal(dragged.classList.contains('is-dragging'), true, 'row lifts while dragging');
  assert.equal(doc.querySelector('.block-settings-layout').classList.contains('is-dragging-list'), true);
  window.dispatchEvent(new window.PointerEvent('pointermove', { pointerId: 7, clientY: 200 }));
  assert.notEqual(rows()[0], dragged, 'row follows the pointer');
  window.dispatchEvent(new window.PointerEvent('pointerup', { pointerId: 7, clientY: 200 }));
  assert.equal(dragged.classList.contains('is-dragging'), false, 'drag state cleared on drop');
  assert.equal(doc.querySelector('.block-settings-layout').classList.contains('is-dragging-list'), false);
  assert.ok(ids().indexOf('neck') > 0, 'neck committed further down the stack');
  assert.deepEqual(session().layout.order, ids(), 'drag order persisted');

  // The click the browser fires right after a drop must not press a control.
  rows().find((r) => r.dataset.sectionId === 'chords')
    .querySelector('[data-act="hide"]')
    .dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(sect('chords').hidden, false, 'drag swallows the trailing click');
  doc.querySelector('[data-layout-action="reset"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.deepEqual(ids(), EXPECTED);

  const row = () => rows().find((r) => r.dataset.sectionId === 'useful-links');
  row().querySelector('[data-act="hide"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(sect('useful-links').hidden, true);
  assert.deepEqual(session().layout.hidden, ['useful-links']);
  row().querySelector('[data-act="hide"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(sect('useful-links').hidden, false);

  const wasOpen = panelOpen('useful-links');
  row().querySelector('[data-act="toggle"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(panelOpen('useful-links'), !wasOpen);
  assert.equal(row().querySelector('.block-settings-layout-state').textContent, wasOpen ? 'collapsed' : 'open');

  doc.querySelector('[data-layout-action="collapse-all"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(EXPECTED.filter((id) => id !== 'neck').every((id) => !panelOpen(id)), true);
  doc.querySelector('[data-layout-action="reset"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.deepEqual(ids(), EXPECTED);
  assert.equal(panelOpen('chords'), true);
  assert.equal(panelOpen('tools'), false);

  doc.querySelector('.block-settings-close').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(doc.querySelector('.block-settings-overlay').hidden, true);
});

}

if (MODE === 'v2') {
  check('v2 dockOrders + collapsed state migrated in memory', () => {
    // a stored order without a neck still gets the neck pinned first
    assert.deepEqual(sections().map((el) => el.dataset.sectId).slice(0, 4), ['neck', 'tools', 'chords', 'now-playing']);
    assert.equal(panelOpen('chords'), true);
    assert.equal(panelOpen('neck'), true);
    assert.equal(panelOpen('tools'), false);
    assert.equal(panelOpen('welcome'), false);
    assert.equal(doc.querySelectorAll('.neck-drawer .neck-root[aria-pressed="true"]').length, 1);
    assert.match(doc.querySelector('.footer-root').textContent, /G/);
    assert.equal(window.getComputedStyle(sect('tools').querySelector('.dock-module-panel')).display, 'none');
  });
  check('pagehide backstop flushes a complete v3 blob', () => {
    window.dispatchEvent(new window.Event('pagehide'));
    const s = session();
    assert.equal(s.version, 3);
    assert.equal(s.initialized, true);
    assert.deepEqual(s.layout.order.slice(0, 4), ['neck', 'tools', 'chords', 'now-playing']);
    assert.equal(s.layout.order.length, EXPECTED.length);
    assert.ok(s.rail && typeof s.rail.orientation === 'string');
  });
}

if (MODE === 'url') {
  const songsDb = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'data/songs.json'), 'utf8'));
  check('?root= wins over the stored session', () => {
    const pressed = [...doc.querySelectorAll('.neck-drawer .neck-root[aria-pressed="true"]')].map((b) => b.dataset.root);
    assert.deepEqual(pressed.sort(), ['E', 'F']);
  });
  check('?songIndex= wins over the stored session', () => {
    const song = songsDb[2];
    assert.equal(sect('chords-notes').querySelector('.dock-module-sub').textContent, `${song.title} \u00b7 ${song.artist}`);
    assert.ok(sect('now-playing').querySelector('.now-playing-summary').textContent.includes(song.title));
  });
  check('layout still restored from the stored session', () => {
    assert.deepEqual(sections().map((el) => el.dataset.sectId).slice(0, 3), ['neck', 'tools', 'chords']);
  });
}

if (failures.length) {
  console.error(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log('\nall checks passed');
