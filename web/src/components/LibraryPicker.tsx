import { useEffect, useRef, useState } from 'react';
import { toBeats, useLibrary } from '../data/library';
import { libraryEntry, READY_LESSONS, readyEntries, songEntry, type PickEntry } from '../data/pick';
import { RHYTHM_QUIZ_REF } from '../data/rhythmCards';
import { workbenchOf } from '../data/stickings';
import { GEAR_REF } from '../data/gear';
import { useI18n } from '../i18n';
import { playable, useSongs } from '../songs/store';
import { KitArt } from './GearQuiz';
import { RhythmScatter } from './RhythmQuiz';
import { Score } from './Score';
import { StickingCover } from './StickingExercise';

interface Props {
  /** songs: csak a dalok listája; library: a tananyag kategóriái, bennük a tételek */
  mode: 'songs' | 'library';
  /** a már kiválasztott tételek (a választó ezekkel nyílik meg) */
  initial: PickEntry[];
  onDone: (picked: PickEntry[]) => void;
  onCancel: () => void;
}

/** A tétel borítója a választóban: ugyanaz, mint a tananyag csempéjén. */
function Cover({ e }: { e: PickEntry }) {
  if (e.ref === GEAR_REF) return <KitArt />;
  if (e.ref === RHYTHM_QUIZ_REF) return <RhythmScatter />;
  const bench = e.kind === 'library' ? workbenchOf(e.ref) : undefined;
  if (bench) return <StickingCover hands={bench.wb.cover} />;
  return e.preview ? <Score bars={[toBeats(e.preview)]} /> : null;
}

/** Teljes képernyős választó a diáknak kiadáshoz: kategóriák → tételek kipipálva, a végén OK. */
export function LibraryPicker({ mode, initial, onDone, onCancel }: Props) {
  const { pick, text } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const { categories, items } = useLibrary();
  const songs = playable(useSongs());
  const [picked, setPicked] = useState<PickEntry[]>(initial);
  const [cat, setCat] = useState<string | null>(mode === 'songs' ? 'dalok' : null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const isPicked = (key: string) => picked.some((e) => e.key === key);
  const toggle = (e: PickEntry) => setPicked((list) => (list.some((x) => x.key === e.key) ? list.filter((x) => x.key !== e.key) : [...list, e]));

  const entriesOf = (c: string): PickEntry[] =>
    mode === 'songs'
      ? songs.map(songEntry)
      : c === READY_LESSONS
        ? readyEntries()
        : items.filter((i) => i.category === c).map(libraryEntry);
  const cats = [...categories, { id: READY_LESSONS, name: 'Kész órák' }]
    .map((c) => ({ ...c, size: entriesOf(c.id).length }))
    .filter((c) => c.size > 0);
  const entries = cat ? entriesOf(cat) : [];
  const catName = (id: string) => (id === READY_LESSONS ? pick('Kész órák', 'Ready-made lessons') : text(categories.find((c) => c.id === id)?.name ?? ''));
  const heading = mode === 'songs' ? pick('Dalok', 'Songs') : cat ? catName(cat) : pick('Tananyag', 'Library');

  return (
    <dialog ref={dialog} className="picker" onCancel={(ev) => (ev.preventDefault(), onCancel())}>
      <header className="picker-head">
        {mode === 'library' && cat && (
          <button type="button" className="btn small ghost" onClick={() => setCat(null)}>
            ← {pick('Kategóriák', 'Categories')}
          </button>
        )}
        <h2>{heading}</h2>
        <button type="button" className="picker-close" aria-label={pick('Bezárás', 'Close')} onClick={onCancel}>
          ×
        </button>
      </header>
      <div className="picker-body">
        {!cat ? (
          <div className="tile-grid">
            {cats.map((c, i) => {
              const n = picked.filter((e) => entriesOf(c.id).some((x) => x.key === e.key)).length;
              return (
                <button key={c.id} type="button" className={`cat-tile tone-${(i + (i >> 1)) % 2}`} onClick={() => setCat(c.id)}>
                  <span className="cat-tile-name">{catName(c.id)}</span>
                  <span className="cat-tile-sub">
                    {pick(`${c.size} tétel`, `${c.size} ${c.size === 1 ? 'item' : 'items'}`)}
                    {n > 0 && ` · ${pick(`${n} kiválasztva`, `${n} picked`)}`}
                  </span>
                </button>
              );
            })}
          </div>
        ) : entries.length ? (
          <div className="item-grid">
            {entries.map((e, i) => {
              const on = isPicked(e.key);
              return (
                <label key={e.key} className={`item-tile pick-tile tone-${i % 2}${on ? ' picked' : ''}`}>
                  <input type="checkbox" checked={on} onChange={() => toggle(e)} />
                  <span className="pick-mark" aria-hidden="true" />
                  <span className="item-tile-title">{text(e.title)}</span>
                  {e.sub && <span className="item-tile-sub">{text(e.sub)}</span>}
                  <Cover e={e} />
                </label>
              );
            })}
          </div>
        ) : (
          <p className="muted">{pick('Itt még nincs semmi.', 'Nothing here yet.')}</p>
        )}
      </div>
      <footer className="picker-foot">
        <button type="button" className="btn" onClick={onCancel}>
          {pick('Mégse', 'Cancel')}
        </button>
        <button type="button" className="btn primary" disabled={!picked.length} onClick={() => onDone(picked)}>
          OK{picked.length ? ` (${picked.length})` : ''}
        </button>
      </footer>
    </dialog>
  );
}
