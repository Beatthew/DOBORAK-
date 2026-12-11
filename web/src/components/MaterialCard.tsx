import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { findExercise, songPath } from '../data/catalog';
import { findSong, useSongs } from '../songs/store';
import { toBeats } from '../data/library';
import { quizPath } from '../data/quizzes';
import { KICK_PERMS_PATH, KICK_PERMS_REF } from '../data/kickPermutations';
import { STROKES_PATH, STROKES_REF } from '../data/strokes';
import { VOICE_SPLIT_PATH, VOICE_SPLIT_REF } from '../data/voiceSplit';
import { RHYTHM_SCALE_PATH, RHYTHM_SCALE_REF } from '../data/rhythmScale';
import { useI18n } from '../i18n';
import { KIND_LABEL, openFile, type Material } from '../lib/supabase';
import { findClip } from '../songs/clips';
import { ClipPlayer, StoredClipPlayer } from './ClipPlayer';
import { ScorePlayer } from './Score';
import { WorkbenchTile } from './StickingExercise';
import { AssignedTile } from './AssignedTile';
import { workbenchOf } from '../data/stickings';

const KIND_TONE: Record<Material['kind'], number> = { song: 0, exercise: 3, material: 1, library: 3 };

interface Props {
  m: Material;
  /** Tanári nézetben: egységes csempe kis kukával (AssignedTile). */
  onDelete?: () => void;
  /** a csempe színe a listában elfoglalt hely szerint (tanári nézet) */
  tone?: number;
  /** a diák még nem látta: „Új” címke */
  fresh?: boolean;
}

/** Egy kiadott anyag: dal → a dal gyakorló oldala, gyakorlat → kész óra, fájl → letöltés, link → megnyitás. */
export function MaterialCard({ m, onDelete, fresh, tone }: Props) {
  if (onDelete) return <AssignedTile m={m} onDelete={onDelete} tone={tone} />;
  return <StudentCard m={m} fresh={fresh} />;
}

function StudentCard({ m, fresh }: { m: Material; fresh?: boolean }) {
  const onDelete: (() => void) | undefined = undefined;
  const { pick, text, locale } = useI18n();
  const strokes = !!quizPath(m.ref) || m.ref === STROKES_REF || m.ref === KICK_PERMS_REF || m.ref === VOICE_SPLIT_REF || m.ref === RHYTHM_SCALE_REF;
  const clip = m.kind === 'library' ? findClip(m.ref) : undefined;
  const songs = useSongs();
  const song = m.kind === 'song' ? findSong(songs, m.ref) : undefined;
  const ex = m.kind === 'exercise' ? findExercise(m.ref) : undefined;
  const title = text(m.title || song?.title || ex?.title || KIND_LABEL[m.kind]);
  const beats = useMemo(() => (m.bars ?? []).map(toBeats), [m.bars]);
  const [bpm, setBpm] = useState(m.bpm ?? 90);
  const bench = m.kind === 'library' ? workbenchOf(m.ref) : undefined;
  if (bench)
    return (
      <WorkbenchTile wb={bench.wb} sticking={bench.sticking} title={m.title} badge={fresh && <span className="new-badge">{pick('Új', 'New')}</span>}>
        {onDelete && (
          <button className="btn ghost" onClick={onDelete}>
            {pick('Törlés', 'Delete')}
          </button>
        )}
      </WorkbenchTile>
    );
  return (
    <article className={`mat tone-${KIND_TONE[m.kind]}`}>
      <div className="mat-head">
        <span className="mat-kind">{text(KIND_LABEL[m.kind])}</span>
        <span className="mat-date">{new Date(m.created_at).toLocaleDateString(locale)}</span>
      </div>
      <h3>
        {title}
        {fresh && <span className="new-badge">{pick('Új', 'New')}</span>}
      </h3>
      {song && song.artist && <p className="mat-sub">{song.artist}</p>}
      {m.note && <p className="mat-note">{text(m.note)}</p>}
      {!strokes && beats.length > 0 && (
        <div className="mat-score">
          {m.clip ? <StoredClipPlayer clip={m.clip} title={title} bpm={m.bpm ?? 90} main={beats} /> : clip ? <ClipPlayer clip={clip} /> : <ScorePlayer id={m.id} bars={beats} bpm={bpm} onBpm={setBpm} min={m.bpm_min} max={m.bpm_max} />}
        </div>
      )}
      <div className="mat-actions">
        {m.ref === RHYTHM_SCALE_REF && <Link className="btn primary" to={RHYTHM_SCALE_PATH}>{pick('Megnyitás', 'Open')}</Link>}
        {m.ref === VOICE_SPLIT_REF && <Link className="btn primary" to={VOICE_SPLIT_PATH}>{pick('Megnyitás', 'Open')}</Link>}
        {m.ref === KICK_PERMS_REF && <Link className="btn primary" to={KICK_PERMS_PATH}>{pick('Megnyitás', 'Open')}</Link>}
        {m.ref === STROKES_REF && <Link className="btn primary" to={STROKES_PATH}>{pick('Megnyitás', 'Open')}</Link>}
        {quizPath(m.ref) && <Link className="btn primary" to={quizPath(m.ref)!}>{pick('Megnyitás', 'Open')}</Link>}
        {song && <Link className="btn primary" to={songPath(song.id)}>{pick('Gyakorlás', 'Practice')}</Link>}
        {ex && <Link className="btn primary" to={`/lesson/${ex.ref}`}>{pick('Megnyitás', 'Open')}</Link>}
        {m.file_path && (
          <button className="btn" onClick={() => openFile(m.file_path!)}>
            {m.file_name || pick('Fájl', 'File')}
          </button>
        )}
        {m.link_url && (
          <a className="btn" href={m.link_url} target="_blank" rel="noreferrer">
            Link
          </a>
        )}
        {onDelete && (
          <button className="btn" onClick={onDelete}>
            {pick('Törlés', 'Delete')}
          </button>
        )}
      </div>
    </article>
  );
}
