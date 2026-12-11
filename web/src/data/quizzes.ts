import { GEAR_PATH, GEAR_REF } from './gear';
import { RHYTHM_QUIZ_PATH, RHYTHM_QUIZ_REF } from './rhythmCards';

/** A kvízek kategóriája a tananyagban. */
export const QUIZ_CATEGORY = 'kvizek';

/** A Gear kvíz régi helye (Hangszerismeret): a már kiadott anyagok még ezzel a hivatkozással élnek. */
const GEAR_OLD_REF = 'hangszerismeret/gear-kviz';

/** Ha az anyag egy kvíz, a kvíz oldala; különben null. */
export function quizPath(ref: string | null | undefined): string | null {
  if (ref === GEAR_REF || ref === GEAR_OLD_REF) return GEAR_PATH;
  if (ref === RHYTHM_QUIZ_REF) return RHYTHM_QUIZ_PATH;
  return null;
}
