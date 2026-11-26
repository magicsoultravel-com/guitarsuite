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

function layoutRowHtml(id, index, total) {
  const label = LABELS.get(id) || id;
  const hidden = isHidden(id);
  const collapsed = isCollapsed(id);
  const state = hidden ? 'hidden' : (collapsed ? 'collapsed' : 'open');
  return `
    <li class="block-settings-layout-row" data-section-id="${escapeHtml(id)}">
      <button type="button" class="block-settings-layout-label" data-act="toggle"
        aria-expanded="${String(!collapsed)}"
        title="${collapsed ? 'Expand' : 'Collapse'} ${escapeHtml(label)}">${escapeHtml(label)}</button>
      <span class="block-settings-layout-state">${state}</span>
      <button type="button" class="block-settings-icon" data-act="up"
        title="Move up" aria-label="Move ${escapeHtml(label)} up"${index === 0 ? ' disabled' : ''}>\u25b2</button>
      <button type="button" class="block-settings-icon" data-act="down"
        title="Move down" aria-label="Move ${escapeHtml(label)} down"${index === total - 1 ? ' disabled' : ''}>\u25bc</button>
      <button type="button" class="block-settings-icon block-settings-icon--hide" data-act="hide"
        title="${hidden ? 'Show' : 'Hide'} section" aria-label="${hidden ? 'Show' : 'Hide'} ${escapeHtml(label)}"
        aria-pressed="${String(hidden)}">${hidden ? '\u2298' : '\ud83d\udc41'}</button>
    </li>
  `;
}

function renderLayoutRows() {
  const list = overlayEl?.querySelector('.block-settings-layout');
  if (!list) return;
  const { order } = getLayoutState();
  list.innerHTML = order.map((id, index) => layoutRowHtml(id, index, order.length)).join('');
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
    switch (btn.dataset.act) {
      case 'up': moveSection(id, -1); break;
      case 'down': moveSection(id, 1); break;
      case 'hide': setSectionHidden(id, !isHidden(id)); break;
      default: setCollapsed(id, !isCollapsed(id)); break;
    }
    renderLayoutRows();
  });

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
