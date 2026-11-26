/**
 * Mounts the section stack. Sections register themselves as they are built;
 * the stack owns DOM order, collapse state and visibility.
 */
import { renderChordPicker } from './chordPicker.js';
import { createNowPlayingDrawer } from './songBook.js';
import { renderToolsDock } from './tools.js';
import { renderChordsAndNotes } from './songChordsNotes.js';
import { registerSection, wrapAsSection, setSectionSummary, SECTION_ORDER } from '../sectionStack.js';

const CONTENT_IDS = new Set([
  'welcome',
  'chords-notes',
  'chords-theory',
  'scales-modes',
  'scale-progressions',
  'genre-theory',
  'useful-links',
  'gallery',
]);

// No explicit appendChild loop: registerSection -> syncDom places every
// section in the persisted order, so mount order here is irrelevant.
export function renderSectionStack(hub, songs, chords, notes, songIndex, contentModules = {}, theoryContext = {}) {
  let currentIndex = songIndex;

  const picker = renderChordPicker(hub, chords, notes, theoryContext.chordsTheory, theoryContext.curatedKeys);
  registerSection(picker.el, 'chords');

  const nowPlaying = createNowPlayingDrawer(
    hub,
    songs,
    chords,
    notes,
    currentIndex,
    (index) => setSongIndex(index),
    theoryContext.chordsTheory,
  );

  const toolsEl = renderToolsDock({
    chordsJson: chords,
    notesJson: notes,
    curatedKeys: theoryContext.curatedKeys,
  });
  registerSection(toolsEl, 'tools');

  const wrapped = {};
  for (const id of SECTION_ORDER) {
    if (!CONTENT_IDS.has(id)) continue;
    const section = contentModules[id];
    if (!section) continue;
    wrapped[id] = wrapAsSection(section, { id });
  }

  function updateChordsNotes(song, chordsJson, notesJson) {
    const panel = wrapped['chords-notes']?.querySelector('.dock-module-panel');
    if (!panel) return null;
    const section = renderChordsAndNotes(song, chordsJson, notesJson);
    section.querySelector('h2')?.remove();
    section.classList.remove('section');
    panel.replaceChildren(...section.childNodes);
    setSectionSummary('chords-notes', song ? `${song.title} · ${song.artist}` : 'no song');
    return section;
  }

  function setSongIndex(index) {
    currentIndex = index;
    const song = songs[currentIndex] ?? null;
    const url = new URL(location.href);
    url.searchParams.set('songIndex', index);
    history.replaceState(null, '', url);
    nowPlaying.updateSong(index);
    theoryContext.onSongChange?.(index);
    return song;
  }

  return {
    currentSong: songs[currentIndex] ?? null,
    updateChordsNotes,
    setSongIndex,
    getSongIndex: () => nowPlaying.getSongIndex(),
  };
}

export function buildContentSections({
  songs, songIndex, chords, notes,
  welcomeSection, theorySection, scalesSection, progressionsSection, genreSection,
  usefulLinksSection, gallerySection,
}) {
  return {
    welcome: welcomeSection,
    'chords-notes': renderChordsAndNotes(songs[songIndex] ?? null, chords, notes),
    'chords-theory': theorySection,
    'scales-modes': scalesSection,
    'scale-progressions': progressionsSection,
    'genre-theory': genreSection,
    'useful-links': usefulLinksSection,
    gallery: gallerySection,
  };
}
