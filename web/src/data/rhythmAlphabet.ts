/* Rhythmic Alphabet: egy négyes csoport (négy tizenhatod) mind a 16 variációja, A-tól P-ig, a nyomtatott lap sorrendjében.
   ● = hang / hangsúly, — = szünet / ghost note. */

export interface AlphabetLetter {
  letter: string;
  /** a négy hang: szól (true) vagy nem */
  hits: boolean[];
}

const PATTERNS = ['x---', '-x--', '--x-', '---x', 'xx--', '-xx-', '--xx', 'x--x', 'x-x-', '-x-x', 'xxx-', '-xxx', 'x-xx', 'xx-x', 'xxxx', '----'];

export const ALPHABET: AlphabetLetter[] = PATTERNS.map((p, i) => ({ letter: String.fromCharCode(65 + i), hits: [...p].map((c) => c === 'x') }));

/** egy negyed a kotta jelölésével (songs/notation.ts) */
export const alphabetBeat = (a: AlphabetLetter) => a.hits.map((h) => (h ? 's' : '-')).join(' ');

/** A képernyő alján a betűk sorai, billentyűzetszerűen eltolva. */
export const ALPHABET_ROWS = [ALPHABET.slice(0, 5), ALPHABET.slice(5, 11), ALPHABET.slice(11)];

/** A mondatban ennyi betű kerül egy sorba: négy negyed, egy ütem. */
export const PER_LINE = 4;
