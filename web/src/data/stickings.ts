import type { ScoreBar } from './library';

/* Kézrendek / Stickings: az alap kézrendek, és a manipulációk, amikkel egy kézrendből gyakorlat lesz
   (hangsúlyok, felosztás, hangszerelés, frazeálás, time feel). Egyelőre a hangsúlyok vannak kidolgozva. */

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

export const findSticking = (category: string, id: string) =>
  category === STICKINGS_CATEGORY ? STICKINGS.find((s) => s.id === id) : undefined;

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

/** A manipulációk szűrősora (Mark Guiliana DROP módszere nyomán); egyelőre csak a hangsúlyok vannak kidolgozva. */
export const MANIPULATIONS: { id: string; title: string; sub: string; ready: boolean }[] = [
  { id: 'accents', title: 'accents', sub: 'Dinamika és hangsúlyok', ready: true },
  { id: 'displacement', title: 'displacement', sub: 'Elforgatott ritmusok', ready: false },
  { id: 'subdivision', title: 'subdivision', sub: 'Felosztás', ready: false },
  { id: 'orchestration', title: 'orchestration', sub: 'Hihat / pergő / lábdob / ride / tamok', ready: false },
  { id: 'time-feel', title: 'time feel', sub: 'Mikrotiming: swing / samba', ready: false },
];
