import { escapeHtml } from '../utils.js';
import { noteAtFret } from '../music.js';

const STRING_ORDER = ['E', 'A', 'D', 'G', 'B', 'e'];
/** High string on top — conventional horizontal neck diagram. */
const HORIZONTAL_STRING_ORDER = [...STRING_ORDER].reverse();
const NUM_DISPLAY_FRETS = 16;
/** Fret positions carrying a marker dot, and the ones that get two. */
const INLAY_FRETS = [3, 5, 7, 9, 15, 17, 19, 21];
const DOUBLE_INLAY_FRETS = [12, 24];
/** Half the gap between the two dots of a 12th-fret marker, in px. */
const DOUBLE_DOT_OFFSET = 11;

function isMarkerFret(fret) {
  return INLAY_FRETS.includes(fret) || DOUBLE_INLAY_FRETS.includes(fret);
}

function cellHtml(fretboardData, string, fret) {
  const stringData = fretboardData[string];
  if (!stringData) {
    return `<td class="fb-cell" data-string="${escapeHtml(string)}" data-fret="${fret}" data-pitch="">—</td>`;
  }
  const note = noteAtFret(stringData, fret);
  const pitch = note || string;
  // The open-string column doubles as the string labels, so it shows the string
  // as named in STRING_ORDER (low `E`, high `e`) rather than the note name.
  const display = fret === 0 ? string : (note || '·');
  return `<td class="fb-cell" data-string="${escapeHtml(string)}" data-fret="${fret}" data-pitch="${escapeHtml(pitch)}">${escapeHtml(display)}</td>`;
}

/**
 * Inlay markers for the horizontal board, drawn behind the note text. Positions
 * are pure CSS calc() off the board metrics (--fb-head-h / --fb-row-h), so they
 * follow the layout without measuring anything.
 */
function inlayHtml(maxFret) {
  const cols = maxFret + 1;
  const dots = [];
  const addDot = (fret, offset, kind) => {
    const center = ((fret + 0.5) / cols) * 100;
    const yOffset = offset > 0 ? ` + ${offset}px` : offset < 0 ? ` - ${Math.abs(offset)}px` : '';
    dots.push(
      `<i class="fb-inlay fb-inlay--${kind}" style="left: ${center.toFixed(3)}%;`
      + ` top: calc(var(--fb-head-h) + var(--fb-row-h) * 3${yOffset})"></i>`
    );
  };
  for (const fret of INLAY_FRETS) if (fret <= maxFret) addDot(fret, 0, 'single');
  for (const fret of DOUBLE_INLAY_FRETS) {
    if (fret > maxFret) continue;
    addDot(fret, -DOUBLE_DOT_OFFSET, 'double');
    addDot(fret, DOUBLE_DOT_OFFSET, 'double');
  }
  return dots.join('');
}

function verticalTableHtml(fretboardData, maxFret = NUM_DISPLAY_FRETS) {
  const rows = [];
  for (let fret = 0; fret <= maxFret; fret++) {
    const cells = STRING_ORDER.map((string) => cellHtml(fretboardData, string, fret)).join('');
    const headClass = isMarkerFret(fret) ? 'fret-head is-inlay' : 'fret-head';
    rows.push(`<tr data-fret="${fret}"><th class="${headClass}">${fret}</th>${cells}</tr>`);
  }

  // No string header row either: the open-string row names every string, so the
  // board opens straight on the nut.
  return {
    wrapClass: 'fretboard-table-wrap fretboard-vertical-wrap',
    tableClass: 'fretboard-vertical',
    thead: '',
    tbody: rows.join(''),
    inlays: '',
  };
}

function horizontalTableHtml(fretboardData, maxFret = NUM_DISPLAY_FRETS) {
  // No string-label column: the open-string column already names every string,
  // so the board starts straight at the nut.
  const fretHeads = [];
  for (let fret = 0; fret <= maxFret; fret++) {
    const headClass = isMarkerFret(fret) ? 'fret-head is-inlay' : 'fret-head';
    fretHeads.push(`<th class="${headClass}">${fret}</th>`);
  }

  const rows = HORIZONTAL_STRING_ORDER.map((string) => {
    const cells = [];
    for (let fret = 0; fret <= maxFret; fret++) {
      cells.push(cellHtml(fretboardData, string, fret));
    }
    return `<tr data-string="${escapeHtml(string)}">${cells.join('')}</tr>`;
  });

  return {
    wrapClass: 'fretboard-table-wrap fretboard-horizontal-wrap',
    tableClass: 'fretboard-horizontal',
    thead: `<tr>${fretHeads.join('')}</tr>`,
    tbody: rows.join(''),
    inlays: inlayHtml(maxFret),
  };
}

function tableParts(fretboardData, orientation, maxFret = NUM_DISPLAY_FRETS) {
  return orientation === 'horizontal'
    ? horizontalTableHtml(fretboardData, maxFret)
    : verticalTableHtml(fretboardData, maxFret);
}

/** Rebuild `#fretboard-table` in place for the given orientation. */
export function applyFretboardOrientation(panel, fretboardData, orientation, { maxFret = NUM_DISPLAY_FRETS } = {}) {
  const wrap = panel.querySelector('.fretboard-table-wrap');
  const table = panel.querySelector('#fretboard-table');
  if (!wrap || !table) return;

  const parts = tableParts(fretboardData, orientation, maxFret);
  wrap.className = parts.wrapClass;
  table.className = parts.tableClass;
  table.dataset.orientation = orientation;
  panel.dataset.orientation = orientation;

  let thead = table.querySelector('thead');
  let tbody = table.querySelector('tbody');
  if (!thead) {
    thead = document.createElement('thead');
    table.prepend(thead);
  }
  if (!tbody) {
    tbody = document.createElement('tbody');
    table.append(tbody);
  }
  thead.innerHTML = parts.thead;
  tbody.innerHTML = parts.tbody;

  // The wood only backs the horizontal board (the vertical table paints its own).
  const woodLayer = wrap.querySelector('.fb-board-wood');
  if (woodLayer) woodLayer.hidden = orientation !== 'horizontal';

  let inlays = wrap.querySelector('.fb-inlays');
  if (!inlays) {
    inlays = document.createElement('div');
    inlays.className = 'fb-inlays';
    wrap.append(inlays);
  }
  inlays.innerHTML = parts.inlays;
  inlays.hidden = !parts.inlays;

  table.dispatchEvent(new Event('fretboard:repaint'));
}

export function renderFretboard(fretboardData, { orientation = 'vertical', maxFret = NUM_DISPLAY_FRETS, wood = false } = {}) {
  const panel = document.createElement('div');
  panel.className = wood ? 'fretboard-panel fb-wood' : 'fretboard-panel';
  panel.dataset.orientation = orientation;

  const parts = tableParts(fretboardData, orientation, maxFret);
  const woodLayer = wood ? '<div class="fb-board-wood" aria-hidden="true"></div>' : '';
  const inlayLayer = parts.inlays ? `<div class="fb-inlays">${parts.inlays}</div>` : '';

  panel.innerHTML = `
    <div class="${parts.wrapClass}">
      ${woodLayer}
      <table id="fretboard-table" class="${parts.tableClass}" data-orientation="${orientation}">
        <thead>
          ${parts.thead}
        </thead>
        <tbody>${parts.tbody}</tbody>
      </table>
      ${inlayLayer}
    </div>
    <div id="fret-notation-display"></div>
    <div id="related-chords-display"></div>
  `;

  return panel;
}
