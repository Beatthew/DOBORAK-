import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { findExercise, songPath } from '../data/catalog';
import { GEAR_REF } from '../data/gear';
import { KICK_PERMS_PATH, KICK_PERMS_REF } from '../data/kickPermutations';
import { quizPath } from '../data/quizzes';
import { RHYTHM_QUIZ_REF } from '../data/rhythmCards';
import { RHYTHM_SCALE_PATH, RHYTHM_SCALE_REF } from '../data/rhythmScale';
import { workbenchOf, workbenchPath } from '../data/stickings';
import { STROKES_PATH, STROKES_REF } from '../data/strokes';
import { VOICE_SPLIT_PATH, VOICE_SPLIT_REF } from '../data/voiceSplit';
import { useI18n } from '../i18n';
import { KIND_LABEL, openFile, type Material } from '../lib/supabase';
import { findSong, useSongs } from '../songs/store';
import { KitArt } from './GearQuiz';
import { TrashIcon } from './Icons';
import { RhythmScatter } from './RhythmQuiz';
import { StickingCover } from './StickingExercise';

const FIXED_PATHS: Record<string, string> = {
  [STROKES_REF]: STROKES_PATH,
  [KICK_PERMS_REF]: KICK_PERMS_PATH,
  [VOICE_SPLIT_REF]: VOICE_SPLIT_PATH,
  [RHYTHM_SCALE_REF]: RHYTHM_SCALE_PATH,
};

/** Egy kiadott tétel a tanár nézetében: egyforma csempe, kattintásra megnyílik, jobb felül kis kuka. */
export function AssignedTile({ m, onDelete, back, tone = 0 }: { m: Material; onDelete: () => void; back?: string; tone?: number }) {
  const { pick, text, locale } = useI18n();
  const songs = useSongs();
  const song = m.kind === 'song' ? findSong(songs, m.ref) : undefined;
  const ex = m.kind === 'exercise' ? findExercise(m.ref) : undefined;
  const bench = m.kind === 'library' ? workbenchOf(m.ref) : undefined;
  const title = text(m.title || (bench?.sticking ? bench.sticking.title : '') || song?.title || ex?.title || KIND_LABEL[m.kind]);
  const sub = song?.artist || (bench?.sticking ? text(bench.sticking.subtitle) : '') || (m.note && text(m.note)) || m.file_name || '';

  const to = bench
    ? workbenchPath(bench.wb, bench.sticking)
    : quizPath(m.ref) ?? (m.ref && FIXED_PATHS[m.ref]) ?? (song ? songPath(song.id) : ex ? `/lesson/${ex.ref}` : m.kind === 'library' && m.ref ? `/tananyag/${m.ref}` : null);

  const cover: ReactNode = bench ? (
    <StickingCover hands={bench.sticking ? bench.sticking.hands : bench.wb.cover} />
  ) : m.ref === GEAR_REF || m.ref === 'hangszerismeret/gear-kviz' ? (
    <KitArt />
  ) : m.ref === RHYTHM_QUIZ_REF ? (
    <RhythmScatter />
  ) : null;

  const body = (
    <>
      <span className="assigned-meta">
        {text(KIND_LABEL[m.kind])} · {new Date(m.created_at).toLocaleDateString(locale)}
      </span>
      <span className="item-tile-title">{title}</span>
      {sub && <span className="item-tile-sub">{sub}</span>}
      {cover}
    </>
  );
  const cls = `item-tile assigned-tile tone-${tone % 2}`;

  return (
    <div className="assigned">
      {to ? (
        <Link className={cls} to={to} state={{ back }}>
          {body}
        </Link>
      ) : m.file_path ? (
        <button type="button" className={cls} onClick={() => openFile(m.file_path!)}>
          {body}
        </button>
      ) : m.link_url ? (
        <a className={cls} href={m.link_url} target="_blank" rel="noreferrer">
          {body}
        </a>
      ) : (
        <div className={cls}>{body}</div>
      )}
      <button type="button" className="assigned-trash" aria-label={`${pick('Törlés', 'Delete')}: ${title}`} title={pick('Törlés', 'Delete')} onClick={onDelete}>
        <TrashIcon />
      </button>
    </div>
  );
}
