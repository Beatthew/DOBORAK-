/* A Ritmus mondókák (régi nevén Ritmuskép kvíz; a hivatkozás maradt): egy ütem negyed, nyolcad és tizenhatod értékkel, és hogyan mondjuk ki magyarul és angolul.
   A szótagok negyedenként vannak: az első szótag a negyedre esik. */

export const RHYTHM_QUIZ_REF = 'kvizek/ritmuskep-kviz';
/** A kiadott anyag oldala (a diák is eléri). */
export const RHYTHM_QUIZ_PATH = '/anyag/ritmuskep-kviz';

export interface RhythmCard {
  id: string;
  nameHu: string;
  nameEn: string;
  /** Egy 4/4-es ütem a kotta jelölésével (pergő sor). */
  beats: string[];
  countHu: string[][];
  countEn: string[][];
}

const each = (per: string) => [per, per, per, per];

export const RHYTHM_CARDS: RhythmCard[] = [
  {
    id: 'negyed',
    nameHu: 'Negyedek',
    nameEn: 'Quarter notes',
    beats: each('s'),
    countHu: [['egy'], ['két'], ['há'], ['négy']],
    countEn: [['1'], ['2'], ['3'], ['4']],
  },
  {
    id: 'nyolcad',
    nameHu: 'Nyolcadok',
    nameEn: 'Eighth notes',
    beats: each('s s'),
    countHu: [['e', 'gyet'], ['ket', 'tőt'], ['hár', 'mat'], ['né', 'gyet']],
    countEn: [['1', '&'], ['2', '&'], ['3', '&'], ['4', '&']],
  },
  {
    id: 'tizenhatod',
    nameHu: 'Tizenhatodok',
    nameEn: 'Sixteenth notes',
    beats: each('s s s s'),
    countHu: [['e', 'gye', 'sé', 'vel'], ['ket', 'te', 'sé', 'vel'], ['hár', 'ma', 'sá', 'val'], ['né', 'gye', 'sé', 'vel']],
    countEn: [['1', 'e', '&', 'a'], ['2', 'e', '&', 'a'], ['3', 'e', '&', 'a'], ['4', 'e', '&', 'a']],
  },
];
