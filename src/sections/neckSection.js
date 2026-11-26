/**
 * Neck section — the fretboard as the first section of the stack, with the
 * selection bar docked under the board. The root picker, the board controls and
 * the app buttons (collapse all, settings, sound, reset) live in a floating logo
 * menu in the top-left corner, so the board stays clean and every control stays
 * reachable even when the neck section is collapsed or hidden.
 */
import { CHROMATIC } from '../music.js';
import {
  isSoundEnabled,
  playNote,
  setSoundEnabled,
  subscribeSound,
} from '../playback.js';
import { asset } from '../paths.js';
import { renderFretboard, applyFretboardOrientation } from './fretboard.js';
import { openBlockSettings } from './blockSettings.js';
import {
  anyExpanded,
  collapseAll,
  expandAll,
  registerSection,
  setSectionSummary,
  toggleSection,
} from '../sectionStack.js';

/** Frets 0–12 by default (one octave across all six strings), 0–16 on demand. */
const COMPACT_FRETS = 12;
const FULL_FRETS = 16;

export function renderNeckSection(hub, notesJson, { onChange } = {}) {
  const el = document.createElement('section');
  el.id = 'neck-section';
  el.className = 'neck-section';

  const chips = CHROMATIC.map(
    (n) => `<button type="button" class="neck-root" data-root="${n}" aria-pressed="false">${n}</button>`,
  ).join('');

  el.innerHTML = `
    <div class="dock-module-panel">
      <div class="neck-board"></div>
      <div class="neck-footer"></div>
    </div>
  `;

  // The logo menu lives on <body>, outside the section: collapsing, hiding or
  // re-rendering the neck section must never take the app buttons with it.
  const drawer = document.createElement('div');
  drawer.className = 'neck-drawer';
  drawer.innerHTML = `
    <button type="button" class="neck-fab" aria-expanded="false" aria-controls="neck-menu" aria-label="Roots, board and app controls" title="Roots &amp; board controls">
      <img class="neck-fab-logo" src="${asset('assets/logo.svg')}" alt="" width="24" height="24" decoding="async">
    </button>
    <div class="neck-menu" id="neck-menu" aria-label="Neck and app controls" hidden>
      <div class="neck-menu-head">
        <span class="neck-menu-title">root</span>
        <button type="button" class="neck-menu-close" aria-label="Close neck menu" title="Close">&times;</button>
      </div>
      <div class="neck-roots" role="group" aria-label="Root notes">${chips}</div>
      <div class="neck-menu-row">
        <span class="neck-menu-row-label">board</span>
        <div class="neck-actions">
          <button type="button" class="neck-clear" title="Clear roots" aria-label="Clear roots" hidden>clear</button>
          <button type="button" class="neck-orient" title="Switch to vertical board" aria-label="Switch to vertical board">\u2195</button>
          <button type="button" class="neck-size" title="Show frets 0\u201316" aria-label="Show frets 0\u201316" aria-pressed="false">\u2922</button>
        </div>
      </div>
      <div class="neck-menu-row">
        <span class="neck-menu-row-label">app</span>
        <div class="neck-actions neck-app-actions">
          <button type="button" class="dock-nav-btn footer-collapse-all" title="Collapse all sections" aria-label="Collapse all sections" aria-pressed="false">\u2303</button>
          <button type="button" class="dock-nav-btn footer-settings" title="Block settings" aria-label="Block settings">\u2699</button>
          <button type="button" class="dock-nav-btn footer-sound" title="Sound on" aria-label="Toggle sound" aria-pressed="true">\u25c9</button>
          <button type="button" class="dock-nav-btn footer-reset" title="Clear selections" aria-label="Clear selections">\u21ba</button>
        </div>
      </div>
    </div>
  `;
  document.querySelector('.neck-drawer')?.remove();
  document.body.append(drawer);

  const state = { full: false, orientation: 'horizontal' };

  const menu = drawer.querySelector('.neck-menu');
  const fab = drawer.querySelector('.neck-fab');
  const closeBtn = drawer.querySelector('.neck-menu-close');
  const clearBtn = drawer.querySelector('.neck-clear');
  const orientBtn = drawer.querySelector('.neck-orient');
  const sizeBtn = drawer.querySelector('.neck-size');
  const collapseAllBtn = drawer.querySelector('.footer-collapse-all');
  const soundBtn = drawer.querySelector('.footer-sound');
  const boardEl = el.querySelector('.neck-board');
  const footerEl = el.querySelector('.neck-footer');

  const maxFret = () => (state.full ? FULL_FRETS : COMPACT_FRETS);

  boardEl.append(renderFretboard(notesJson, {
    orientation: state.orientation,
    maxFret: maxFret(),
    wood: true,
  }));

  /** The logo button unfolds the menu downwards; everything else closes it. */
  function setMenuOpen(open) {
    if (open) {
      syncSoundBtn();
      syncCollapseAllBtn();
    }
    menu.hidden = !open;
    fab.setAttribute('aria-expanded', String(open));
  }

  fab.addEventListener('click', () => setMenuOpen(menu.hidden));

  closeBtn.addEventListener('click', () => {
    setMenuOpen(false);
    fab.focus();
  });

  document.addEventListener('pointerdown', (event) => {
    if (menu.hidden || drawer.contains(event.target)) return;
    setMenuOpen(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || menu.hidden) return;
    setMenuOpen(false);
    fab.focus();
  });

  function notify() {
    onChange?.({ ...state });
  }

  function syncSummary() {
    const roots = hub.getRoots();
    setSectionSummary('neck', `${roots.length ? roots.join(' \u00b7 ') : 'no roots'} \u00b7 frets 0\u2013${maxFret()}`);
  }

  function syncOrientBtn() {
    const vertical = state.orientation === 'vertical';
    orientBtn.textContent = vertical ? '\u2194' : '\u2195';
    orientBtn.title = vertical ? 'Switch to horizontal board' : 'Switch to vertical board';
    orientBtn.setAttribute('aria-label', orientBtn.title);
    orientBtn.setAttribute('aria-pressed', String(vertical));
  }

  function syncSizeBtn() {
    sizeBtn.setAttribute('aria-pressed', String(state.full));
    sizeBtn.title = state.full ? 'Show frets 0\u201312' : 'Show frets 0\u201316';
    sizeBtn.setAttribute('aria-label', sizeBtn.title);
  }

  function syncSoundBtn() {
    const on = isSoundEnabled();
    soundBtn.textContent = on ? '\u25c9' : '\u25cb';
    soundBtn.classList.toggle('is-off', !on);
    soundBtn.setAttribute('aria-pressed', String(on));
    soundBtn.title = on ? 'Sound on' : 'Sound off';
  }

  function syncCollapseAllBtn() {
    const anyOpen = anyExpanded();
    const label = anyOpen ? 'Collapse all sections' : 'Expand all sections';
    collapseAllBtn.textContent = anyOpen ? '\u2303' : '\u2304';
    collapseAllBtn.title = label;
    collapseAllBtn.setAttribute('aria-label', label);
    collapseAllBtn.setAttribute('aria-pressed', String(!anyOpen));
  }

  function repaint() {
    const panel = boardEl.querySelector('.fretboard-panel');
    if (!panel) return;
    applyFretboardOrientation(panel, notesJson, state.orientation, { maxFret: maxFret() });
  }

  function syncRoots() {
    const roots = hub.getRoots();
    const rootSet = new Set(roots);
    drawer.querySelectorAll('.neck-root').forEach((chip) => {
      const active = rootSet.has(chip.dataset.root);
      chip.classList.toggle('is-root-active', active);
      chip.classList.toggle('is-root-primary', active && chip.dataset.root === hub.getRoot());
      chip.setAttribute('aria-pressed', String(active));
    });
    clearBtn.hidden = roots.length === 0;
    syncSummary();
  }

  function writeRootParam() {
    const url = new URL(location.href);
    const roots = hub.getRoots();
    if (roots.length) url.searchParams.set('root', roots.join(','));
    else url.searchParams.delete('root');
    history.replaceState(null, '', url);
  }

  drawer.querySelectorAll('.neck-root').forEach((chip) => {
    chip.addEventListener('click', () => {
      hub.toggleRoot(chip.dataset.root);
      playNote(chip.dataset.root);
      writeRootParam();
    });
  });

  clearBtn.addEventListener('click', () => {
    hub.setRoots([]);
    writeRootParam();
  });

  soundBtn.addEventListener('click', () => setSoundEnabled(!isSoundEnabled()));
  collapseAllBtn.addEventListener('click', () => {
    if (anyExpanded()) collapseAll();
    else expandAll();
    syncCollapseAllBtn();
  });
  drawer.querySelector('.footer-settings').addEventListener('click', () => {
    setMenuOpen(false);
    openBlockSettings();
  });
  drawer.querySelector('.footer-reset').addEventListener('click', () => hub.reset());

  orientBtn.addEventListener('click', () => {
    state.orientation = state.orientation === 'vertical' ? 'horizontal' : 'vertical';
    syncOrientBtn();
    repaint();
    notify();
  });

  sizeBtn.addEventListener('click', () => {
    state.full = !state.full;
    syncSizeBtn();
    repaint();
    syncSummary();
    notify();
  });

  // `\` folds the neck section; the logo menu stays put either way.
  document.addEventListener('keydown', (event) => {
    if (event.key !== '\\' || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    if (target instanceof HTMLElement
      && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    if (document.body.classList.contains('has-block-settings')) return;
    event.preventDefault();
    toggleSection('neck');
  });

  registerSection(el, 'neck', { label: 'neck' });

  hub.subscribe(syncRoots);
  syncRoots();
  syncOrientBtn();
  syncSizeBtn();
  subscribeSound(syncSoundBtn);
  syncSoundBtn();
  syncCollapseAllBtn();

  return {
    el,
    boardEl,
    footerEl,
    getState: () => ({ ...state }),
    applyState(next) {
      if (!next || typeof next !== 'object') return;
      let changed = false;
      if (typeof next.full === 'boolean' && next.full !== state.full) {
        state.full = next.full;
        syncSizeBtn();
        changed = true;
      }
      if ((next.orientation === 'vertical' || next.orientation === 'horizontal')
        && next.orientation !== state.orientation) {
        state.orientation = next.orientation;
        syncOrientBtn();
        changed = true;
      }
      if (changed) {
        repaint();
        syncSummary();
      }
    },
  };
}
