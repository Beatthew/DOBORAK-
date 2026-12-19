import type { ScoreBar } from './library';

/* Kézrendek és DROP method: kottás gyakorlatok, ahol a kotta alatti menükkel manipulálod az alapot.
   Kézrendek: az öt alap kézrend + hangsúlyok. DROP method: hangsúlyok, displacement, subdivision, orchestration,
   time feel (egyelőre a hangsúlyok vannak kidolgozva). */

export const STICKINGS_CATEGORY = 'kezrendek';

export interface Sticking {
  id: string;
  title: string;
  subtitle: string;
  /** a kézrend tizenhatodokban, pl. RLRL */
  hands: string;
}

export const STICKINGS: Sticking[] = [
  { id: 'single-r', title: 'Single Stroke', subtitle: 'Jobb kéz kezd', hands: 'RLRL' },
  { id: 'single-l', title: 'Single Stroke', subtitle: 'Bal kéz kezd', hands: 'LRLR' },
  { id: 'double-r', title: 'Double Stroke', subtitle: 'Jobb kéz kezd', hands: 'RRLL' },
  { id: 'double-l', title: 'Double Stroke', subtitle: 'Bal kéz kezd', hands: 'LLRR' },
  { id: 'paradiddle', title: 'Paradiddle', subtitle: 'Jobb kéz kezd', hands: 'RLRRLRLL' },
];

export const findSticking = (id: string) => STICKINGS.find((s) => s.id === id);

/** Egy menüpont a kotta alatt: stickings és accents ki van dolgozva, a többi egyelőre helyfoglaló. */
export interface ToolTab {
  id: string;
  title: string;
  sub: string;
  ready: boolean;
}

/** Egy kottás gyakorlat, ahol a kotta alatti menükkel manipulálod az alapot (kézrend, hangsúlyok, ...). */
export interface Workbench {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  /** a diák is eléri (a tananyag oldalait nem) */
  path: string;
  /** a csempe borítója nagy betűkkel */
  cover: string;
  tabs: ToolTab[];
}

const STICKINGS_TAB: ToolTab = { id: 'stickings', title: 'stickings', sub: 'Az öt alap kézrend', ready: true };
const ACCENTS_TAB: ToolTab = { id: 'accents', title: 'accents', sub: 'Dinamika és hangsúlyok', ready: true };

/** A DROP method menüi (Mark Guiliana nyomán); egyelőre csak a hangsúlyok vannak kidolgozva. */
export const DROP_TABS: ToolTab[] = [
  ACCENTS_TAB,
  { id: 'displacement', title: 'displacement', sub: 'Elforgatott ritmusok', ready: false },
  { id: 'subdivision', title: 'subdivision', sub: 'Felosztás', ready: false },
  { id: 'orchestration', title: 'orchestration', sub: 'Hihat / pergő / lábdob / ride / tamok', ready: false },
  { id: 'time-feel', title: 'time feel', sub: 'Mikrotiming: swing / samba', ready: false },
];

export const STICKINGS_WORKBENCH: Workbench = {
  id: 'kezrendek',
  category: STICKINGS_CATEGORY,
  title: 'Alap kézrendek',
  subtitle: 'Az öt alap kézrend és a hangsúlyok',
  path: '/anyag/kezrendek',
  cover: 'RLRL',
  tabs: [STICKINGS_TAB, ACCENTS_TAB],
};

export const DROP_CATEGORY = 'drop-method';
export const DROP_WORKBENCH: Workbench = {
  id: 'drop-method',
  category: DROP_CATEGORY,
  title: 'DROP method',
  subtitle: 'Dynamics · Rate · Orchestration · Phrasing',
  path: '/anyag/drop-method',
  cover: 'DROP',
  tabs: DROP_TABS,
};

/** Ritmus ABC (Rhythmic Alphabet): a Ritmusgyakorlatok egyik tétele; saját felülete van (components/RhythmAlphabet.tsx), de ugyanúgy nyílik és adható ki, mint a többi. */
export const ALPHABET_WORKBENCH: Workbench = {
  id: 'rhythmic-alphabet',
  category: 'ritmusgyakorlatok',
  title: 'Ritmus ABC',
  subtitle: '',
  path: '/anyag/rhythmic-alphabet',
  cover: 'ABC',   // a csempén logó van helyette (components/AlphabetLogo.tsx)
  tabs: [],
};

export const WORKBENCHES = [STICKINGS_WORKBENCH, DROP_WORKBENCH, ALPHABET_WORKBENCH];

/** Egy tananyag-hivatkozásból (kategória/tétel) a gyakorlat; a régi, külön kiadott kézrendek (kezrendek/single-r)
 *  a Kézrendek gyakorlatot nyitják, azzal a kézrenddel kiválasztva. */
export function workbenchOf(ref: string | null | undefined): { wb: Workbench; sticking?: Sticking } | undefined {
  const [cat = '', id = ''] = (ref ?? '').split('/');
  const wb = WORKBENCHES.find((w) => w.category === cat && w.id === id);
  if (wb) return { wb };
  const sticking = cat === STICKINGS_CATEGORY ? findSticking(id) : undefined;
  return sticking ? { wb: STICKINGS_WORKBENCH, sticking } : undefined;
}

export const workbenchPath = (wb: Workbench, sticking?: Sticking) => (sticking ? `${wb.path}/${sticking.id}` : wb.path);

/** Egy hangsúly-variáció: a négy tizenhatodos csoport mely hangjai hangsúlyosak (0–3).
 *  A nyolchangos kézrendnél (paradiddle) mindkét csoportra ugyanez kerül. */
export interface AccentVariation {
  letter: string;
  accents: number[];
}

const count = (m: number) => [3, 2, 1, 0].filter((b) => (m >> b) & 1).length;

/** Hangszám szerint, azon belül elölről hátrafelé: A–D egy hangsúly, E–J kettő, K–N három, O mind a négy. */
export const ACCENT_VARIATIONS: AccentVariation[] = Array.from({ length: 15 }, (_, i) => i + 1)
  .sort((a, b) => count(a) - count(b) || b - a)
  .map((m, i) => ({ letter: String.fromCharCode(65 + i), accents: [0, 1, 2, 3].filter((s) => (m >> (3 - s)) & 1) }));

export const isAccented = (v: AccentVariation | null, note: number) => !!v?.accents.includes(note % 4);

/** A kézrend kottája pergőn: négy hangonként egy negyed, a kiválasztott variáció hangsúlyaival. */
export function stickingBar(s: Sticking, v: AccentVariation | null = null): ScoreBar {
  const beats: string[] = [];
  const hands: string[] = [];
  for (let at = 0; at < s.hands.length; at += 4) {
    const group = [...s.hands.slice(at, at + 4)];
    beats.push(group.map((_, i) => (isAccented(v, i) ? 's>' : 's')).join(' '));
    hands.push(group.join(' '));
  }
  return { beats, hands };
}
