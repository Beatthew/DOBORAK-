import type { ClipRef } from '../songs/clips';
import type { SongRow } from '../songs/store';
import { supabase, type Material } from '../lib/supabase';
import { exerciseList } from './catalog';
import type { LibraryItem, ScoreBar } from './library';

/* A tananyagból kiválasztható tételek egységes alakja: ezt kapja az óra-összerakó és a diáknak kiadó választó is,
   és ebből lesz mentéskor a materials sor. */

/** A kész órák (régi dobórák) álkategóriája a böngészőkben. */
export const READY_LESSONS = 'kesz-orak';

/** Egy kiválasztott tétel: a tananyagból most választott, vagy a már elmentett anyag (materialId). */
export interface PickEntry {
  key: string;
  kind: Material['kind'];
  ref: string | null;
  title: string;
  sub: string;
  bars?: ScoreBar[];
  bpm?: number;
  bpmMin?: number | null;
  bpmMax?: number | null;
  /** A tananyag eredeti képe: mentéskor a diák mappájába másolódik, hogy a diák is megnyithassa. */
  image?: string | null;
  clip?: ClipRef | null;
  fileName?: string | null;
  materialId?: string;
  position?: number | null;
  filePath?: string | null;
  /** A régi, az óra sorába írt dobóra-hivatkozás. */
  doborak?: boolean;
  /** a választóban mutatott kotta-előnézet */
  preview?: ScoreBar;
}

export const songEntry = (s: SongRow): PickEntry => ({ key: `song:${s.id}`, kind: 'song', ref: s.id, title: s.title, sub: s.artist });

export const readyEntries = (): PickEntry[] =>
  exerciseList.map((x) => ({ key: `exercise:${x.ref}`, kind: 'exercise', ref: x.ref, title: x.title, sub: `${x.bpm} BPM` }));

export const libraryEntry = (i: LibraryItem): PickEntry => ({
  key: `library:${i.category}/${i.id}`,
  kind: 'library',
  ref: `${i.category}/${i.id}`,
  title: i.title,
  sub: i.subtitle,
  bars: i.bars,
  bpm: i.bpm,
  bpmMin: i.bpm_min ?? null,
  bpmMax: i.bpm_max ?? null,
  image: i.image_path,
  clip: i.clip ?? null,
  fileName: i.file_name,
  preview: i.bars[0],
});

/** Egy most választott tétel materials sora; a tananyag képe a diák mappájába másolódik. Hiba esetén a hibaüzenet. */
export async function materialRow(
  e: PickEntry,
  studentId: string,
  extra: { lesson_id: string | null; position?: number | null; note?: string; title?: string; link_url?: string | null },
): Promise<Record<string, unknown> | string> {
  let filePath: string | null = null;
  if (e.image && supabase) {
    filePath = `${studentId}/${Date.now()}-${e.image.split('/').pop()}`;
    const copy = await supabase.storage.from('materials').copy(e.image, filePath);
    if (copy.error) return copy.error.message;
  }
  return {
    student_id: studentId,
    lesson_id: extra.lesson_id,
    kind: e.kind,
    title: extra.title || e.title,
    ref: e.ref,
    note: extra.note || (e.kind === 'library' ? e.sub : ''),
    bars: e.bars ?? null,
    bpm: e.bpm ?? null,
    ...(e.bpmMin || e.bpmMax ? { bpm_min: e.bpmMin ?? null, bpm_max: e.bpmMax ?? null } : {}),
    ...(e.clip ? { clip: e.clip } : {}),
    ...(extra.position !== undefined ? { position: extra.position } : {}),
    ...(extra.link_url ? { link_url: extra.link_url } : {}),
    file_path: filePath,
    file_name: filePath ? e.fileName ?? null : null,
  };
}
