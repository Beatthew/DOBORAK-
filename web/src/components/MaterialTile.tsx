import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { findExercise, songPath } from '../data/catalog';
import { findSong, useSongs } from '../songs/store';
import { quizPath } from '../data/quizzes';
import { KICK_PERMS_PATH, KICK_PERMS_REF } from '../data/kickPermutations';
import { STROKES_PATH, STROKES_REF } from '../data/strokes';
import { VOICE_SPLIT_PATH, VOICE_SPLIT_REF } from '../data/voiceSplit';
import { RHYTHM_SCALE_PATH, RHYTHM_SCALE_REF } from '../data/rhythmScale';
import { useI18n } from '../i18n';
import { KIND_LABEL, openFile, type Material } from '../lib/supabase';
import { MaterialCard } from './MaterialCard';
import { WorkbenchTile } from './StickingExercise';
import { workbenchOf } from '../data/stickings';

interface Props {
  m: Material;
  /** A kártya színe a listában elfoglalt hely szerint. */
  tone: number;
  /** Ide visz vissza a megnyitott dal vagy óra. */
  back?: string;
  /** a diák még nem látta: „Új” címke */
  fresh?: boolean;
}

/** A diák kártyája: ha az anyag egy helyre visz, az egész kártya a gomb.
 *  Ami többet tud (kotta lejátszóval, fájl és link együtt), az marad MaterialCard. */
export function MaterialTile({ m, tone, back, fresh }: Props) {
  const { pick, text } = useI18n();
  const songs = useSongs();
  const song = m.kind === 'song' ? findSong(songs, m.ref) : undefined;
  const ex = m.kind === 'exercise' ? findExercise(m.ref) : undefined;
  const strokes = m.ref === STROKES_REF;
  const targets = [song || ex, m.file_path, m.link_url].filter(Boolean).length;
  const quiz = quizPath(m.ref);
  const perms = m.ref === KICK_PERMS_REF;
  const split = m.ref === VOICE_SPLIT_REF;
  const scale = m.ref === RHYTHM_SCALE_REF;
  const bench = m.kind === 'library' ? workbenchOf(m.ref) : undefined;
  if (bench) return <WorkbenchTile wb={bench.wb} sticking={bench.sticking} title={m.title} back={back} badge={fresh && <span className="new-badge">{pick('Új', 'New')}</span>} />;
  if (!strokes && !quiz && !perms && !split && !scale && (targets !== 1 || m.bars?.length)) return <MaterialCard m={m} fresh={fresh} />;

  const cls = `lesson-card tone-${tone}`;
  const kind = text(KIND_LABEL[m.kind]);
  const sub = song ? [song.artist, song.structure && `${song.structure.bpm} BPM`] : [kind, m.file_name];
  const body: ReactNode = (
    <div className="lesson-card-text">
      <div className="lesson-card-title">
        {text(m.title || song?.title || ex?.title || KIND_LABEL[m.kind])}
        {fresh && <span className="new-badge">{pick('Új', 'New')}</span>}
      </div>
      <div className="lesson-card-sub">{sub.filter(Boolean).join(' · ')}</div>
      {m.note && <p className="lesson-notes">{text(m.note)}</p>}
    </div>
  );

  if (strokes) return <Link className={cls} to={STROKES_PATH} state={{ back }}>{body}</Link>;
  if (quiz) return <Link className={cls} to={quiz} state={{ back }}>{body}</Link>;
  if (scale) return <Link className={cls} to={RHYTHM_SCALE_PATH} state={{ back }}>{body}</Link>;
  if (split) return <Link className={cls} to={VOICE_SPLIT_PATH} state={{ back }}>{body}</Link>;
  if (perms) return <Link className={cls} to={KICK_PERMS_PATH} state={{ back }}>{body}</Link>;
  if (song) return <Link className={cls} to={songPath(song.id)} state={{ back }}>{body}</Link>;
  if (ex) return <Link className={cls} to={`/lesson/${ex.ref}`} state={{ back }}>{body}</Link>;
  if (m.file_path) return <button className={cls} aria-label={`${pick('Megnyitás', 'Open')}: ${m.file_name || kind}`} onClick={() => openFile(m.file_path!)}>{body}</button>;
  return <a className={cls} href={m.link_url!} target="_blank" rel="noreferrer">{body}</a>;
}
