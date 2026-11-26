import { escapeHtml } from '../utils.js';
import { THEMES, getTheme, setTheme } from '../theme.js';
import {
  SECTIONS,
  getLayoutState,
  isCollapsed,
  isHidden,
  moveSection,
  setCollapsed,
  setSectionHidden,
  collapseAll,
  expandAll,
  resetLayout,
} from '../sectionStack.js';

let overlayEl = null;
let onKeyDown = null;

const LABELS = new Map(SECTIONS.map((section) => [section.id, section.label]));

function themeButtonsHtml(activeId) {
  return THEMES.map((theme) => {
    const selected = theme.id === activeId;
    const swatches = theme.swatches
      .map((c) => `<span class="block-settings-swatch" style="background:${escapeHtml(c)}"></span>`)
      .join('');
    return `
      <button type="button"
        class="block-settings-theme${selected ? ' is-selected' : ''}"
        data-theme-id="${escapeHtml(theme.id)}"
        aria-pressed="${selected}"
        title="${escapeHtml(theme.label)}">
        <span class="block-settings-theme-swatches" aria-hidden="true">${swatches}</span>
        <span class="block-settings-theme-label">${escapeHtml(theme.label)}</span>
      </button>
    `;
  }).join('');
}

function syncThemeSelection() {
  if (!overlayEl) return;
  const active = getTheme();
  overlayEl.querySelectorAll('.block-settings-theme').forEach((btn) => {
    const selected = btn.dataset.themeId === active;
    btn.classList.toggle('is-selected', selected);
    btn.setAttribute('aria-pressed', String(selected));
  });
}

function layoutRowHtml(id) {
  const label = LABELS.get(id) || id;
  const hidden = isHidden(id);
  const collapsed = isCollapsed(id);
  const state = hidden ? 'hidden' : (collapsed ? 'collapsed' : 'open');
  const safeLabel = escapeHtml(label);
  return `
    <li class="block-settings-layout-row" data-section-id="${escapeHtml(id)}">
      <button type="button" class="block-settings-drag"
        title="Drag to reorder"
        aria-label="Reorder ${safeLabel}: drag, or press the up and down arrow keys"></button>
      <button type="button" class="block-settings-layout-label" data-act="toggle"
        aria-expanded="${String(!collapsed)}"
        title="${collapsed ? 'Expand' : 'Collapse'} ${safeLabel}">${safeLabel}</button>
      <span class="block-settings-layout-state">${state}</span>
      <button type="button" class="block-settings-icon" data-act="hide"
        title="${hidden ? 'Show' : 'Hide'} section" aria-label="${hidden ? 'Show' : 'Hide'} ${safeLabel}"
        aria-pressed="${String(hidden)}">${hidden ? '\u2298' : '\ud83d\udc41'}</button>
    </li>
  `;
}

function renderLayoutRows() {
  const list = overlayEl?.querySelector('.block-settings-layout');
  if (!list) return;
  const { order } = getLayoutState();
  list.innerHTML = order.map((id) => layoutRowHtml(id)).join('');
}

function focusDragHandle(list, id) {
  const row = [...list.querySelectorAll('.block-settings-layout-row')]
    .find((el) => el.dataset.sectionId === id);
  row?.querySelector('.block-settings-drag')?.focus();
}

/**
 * Rows reorder by dragging the grip on the left: the row follows the pointer
 * and the new order is committed once, on drop. Arrow keys on a focused grip
 * do the same job, so the list still reorders without a pointer.
 */
function bindLayoutDrag(list) {
  let drag = null;
  // set when a drag commits: the click the browser fires right after the drop
  // must not also press whatever control sits under the pointer
  let suppressClick = false;

  list.addEventListener('click', (event) => {
    if (!suppressClick) return;
    suppressClick = false;
    event.stopPropagation();
    event.preventDefault();
  }, true);

  function stopTracking() {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onDrop);
    window.removeEventListener('pointercancel', onDrop);
  }

  function onMove(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const before = [...list.querySelectorAll('.block-settings-layout-row')]
      .filter((row) => row !== drag.row)
      .find((row) => {
        const box = row.getBoundingClientRect();
        return event.clientY < box.top + box.height / 2;
      });
    if (before) {
      if (drag.row.nextElementSibling !== before) list.insertBefore(drag.row, before);
    } else if (list.lastElementChild !== drag.row) {
      list.append(drag.row);
    }
  }

  function onDrop(event) {
    if (!drag || (event.pointerId !== undefined && event.pointerId !== drag.pointerId)) return;
    const to = [...list.querySelectorAll('.block-settings-layout-row')].indexOf(drag.row);
    const { id, from, hadFocus } = drag;
    drag.row.classList.remove('is-dragging');
    list.classList.remove('is-dragging-list');
    drag = null;
    stopTracking();
    if (to === from) return;
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 0);
    moveSection(id, to - from);
    renderLayoutRows();
    if (hadFocus) focusDragHandle(list, id);
  }

  list.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    const handle = event.target.closest?.('.block-settings-drag');
    const row = handle?.closest('.block-settings-layout-row');
    if (!handle || !row) return;
    event.preventDefault();
    drag = {
      id: row.dataset.sectionId,
      row,
      from: [...list.querySelectorAll('.block-settings-layout-row')].indexOf(row),
      pointerId: event.pointerId,
      hadFocus: document.activeElement === handle,
    };
    row.classList.add('is-dragging');
    list.classList.add('is-dragging-list');
    if (typeof handle.setPointerCapture === 'function') {
      try {
        handle.setPointerCapture(event.pointerId);
      } catch {
        // capture is a nicety; the window listeners below still track the drag
      }
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onDrop);
    window.addEventListener('pointercancel', onDrop);
  });

  list.addEventListener('keydown', (event) => {
    const handle = event.target.closest?.('.block-settings-drag');
    if (!handle) return;
    const delta = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (!delta) return;
    const id = handle.closest('.block-settings-layout-row')?.dataset.sectionId;
    if (!id) return;
    event.preventDefault();
    moveSection(id, delta);
    renderLayoutRows();
    focusDragHandle(list, id);
  });
}

function ensureOverlay() {
  if (overlayEl) return overlayEl;

  overlayEl = document.createElement('div');
  overlayEl.className = 'block-settings-overlay';
  overlayEl.hidden = true;
  overlayEl.setAttribute('role', 'presentation');
  overlayEl.innerHTML = `
    <div class="block-settings-modal" role="dialog" aria-modal="true" aria-labelledby="block-settings-title">
      <header class="block-settings-header">
        <h2 id="block-settings-title" class="block-settings-title">Block settings</h2>
        <button type="button" class="dock-nav-btn block-settings-close" title="Close" aria-label="Close settings">\u00d7</button>
      </header>
      <section class="block-settings-section" aria-labelledby="block-settings-layout-heading">
        <h3 id="block-settings-layout-heading" class="block-settings-section-title">Layout</h3>
        <div class="block-settings-layout-actions">
          <button type="button" class="block-settings-action" data-layout-action="expand-all">Expand all</button>
          <button type="button" class="block-settings-action" data-layout-action="collapse-all">Collapse all</button>
          <button type="button" class="block-settings-action" data-layout-action="reset">Reset</button>
        </div>
        <ul class="block-settings-layout" role="list" aria-label="Section order"></ul>
      </section>
      <section class="block-settings-section" aria-labelledby="block-settings-themes-heading">
        <h3 id="block-settings-themes-heading" class="block-settings-section-title">Themes</h3>
        <div class="block-settings-theme-grid" role="group" aria-label="Theme presets">
          ${themeButtonsHtml(getTheme())}
        </div>
      </section>
    </div>
  `;

  overlayEl.addEventListener('click', (e) => {
    if (e.target === overlayEl) closeBlockSettings();
  });

  overlayEl.querySelector('.block-settings-close')?.addEventListener('click', () => {
    closeBlockSettings();
  });

  overlayEl.querySelector('.block-settings-theme-grid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.block-settings-theme');
    if (!btn) return;
    setTheme(btn.dataset.themeId);
    syncThemeSelection();
  });

  overlayEl.querySelector('.block-settings-layout')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    const row = btn?.closest('[data-section-id]');
    if (!btn || !row) return;
    const id = row.dataset.sectionId;
    if (btn.dataset.act === 'hide') setSectionHidden(id, !isHidden(id));
    else setCollapsed(id, !isCollapsed(id));
    renderLayoutRows();
  });

  const layoutList = overlayEl.querySelector('.block-settings-layout');
  if (layoutList) bindLayoutDrag(layoutList);

  overlayEl.querySelector('.block-settings-layout-actions')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-layout-action]');
    if (!btn) return;
    if (btn.dataset.layoutAction === 'expand-all') expandAll();
    else if (btn.dataset.layoutAction === 'collapse-all') collapseAll();
    else resetLayout();
    renderLayoutRows();
  });

  document.body.appendChild(overlayEl);
  return overlayEl;
}

export function openBlockSettings() {
  const el = ensureOverlay();
  syncThemeSelection();
  renderLayoutRows();
  el.hidden = false;
  document.body.classList.add('has-block-settings');
  el.querySelector('.block-settings-close')?.focus();

  onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeBlockSettings();
    }
  };
  document.addEventListener('keydown', onKeyDown);
}

export function closeBlockSettings() {
  if (!overlayEl || overlayEl.hidden) return;
  overlayEl.hidden = true;
  document.body.classList.remove('has-block-settings');
  if (onKeyDown) {
    document.removeEventListener('keydown', onKeyDown);
    onKeyDown = null;
  }
}
