import { escapeHtml } from '../utils.js';
import { formatRootsDisplay } from '../displayRoot.js';
import { playLayerSelection, playNote } from '../playback.js';

/**
 * Selection bar under the neck board: the current root plus one chip per active
 * layer. The layout/app buttons (collapse all, settings, sound, reset) live in
 * the floating logo menu in the neck section.
 */
export function renderSelectionFooter(hub, context = {}, footerEl) {
  const bar = document.createElement('div');
  bar.className = 'footer-selection';
  bar.setAttribute('aria-label', 'Current selection');

  bar.innerHTML = `
    <span class="footer-selection-label">selection</span>
    <button type="button" class="footer-root" title="Play root note"></button>
    <div class="footer-layers"></div>
    <span class="footer-empty">no layers</span>
  `;

  const rootEl = bar.querySelector('.footer-root');
  const layersEl = bar.querySelector('.footer-layers');
  const emptyEl = bar.querySelector('.footer-empty');

  rootEl.addEventListener('click', () => {
    const root = hub.getRoot();
    if (root) playNote(root);
  });

  function render() {
    rootEl.textContent = `root: ${formatRootsDisplay(hub)}`;
    layersEl.replaceChildren();
    const layers = hub.getLayers();

    if (!layers.length) {
      emptyEl.hidden = false;
      return;
    }

    emptyEl.hidden = true;
    for (const layer of layers) {
      const { slot, label, notes, chordRef, via } = layer;
      const displayLabel = via ? `${chordRef || label} (${via})` : (chordRef || label);
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `footer-layer footer-layer--${slot}`;
      chip.title = [...notes].join(', ');
      chip.innerHTML = `
        <span class="footer-layer-badge">${slot}</span>
        <span class="footer-layer-label">${escapeHtml(displayLabel)}</span>
      `;
      chip.addEventListener('click', () => playLayerSelection(layer, hub, context));
      layersEl.appendChild(chip);
    }
  }

  hub.subscribe(render);
  render();

  footerEl.append(bar);

  return bar;
}
