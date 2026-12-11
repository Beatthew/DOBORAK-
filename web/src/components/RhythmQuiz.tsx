import { useMemo } from 'react';
import { RHYTHM_CARDS, type RhythmCard } from '../data/rhythmCards';
import { useI18n } from '../i18n';
import { FlipCard, FlipDeck } from './FlipDeck';
import { Score } from './Score';

/** Egy ütem kimondva: negyedenként egy oszlop, a negyedre eső szótag kiemelve; magyarul kötőjellel egy szóvá fűzve. */
function Counting({ count, joiner }: { count: string[][]; joiner: string }) {
  return (
    <span className={`rhythm-count${count[0].length > 2 ? ' dense' : ''}`}>
      {count.map((beat, i) => (
        <span key={i}>
          {beat.map((syl, k) => (
            <span key={k} className={k === 0 ? 'on' : ''}>
              {k > 0 && joiner}
              {syl}
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}

function RhythmFlip({ card }: { card: RhythmCard }) {
  const { pick, lang } = useI18n();
  const bars = useMemo(() => [card.beats], [card]);
  const name = pick(card.nameHu, card.nameEn);
  const count = lang === 'en' ? card.countEn : card.countHu;
  const spoken = count.map((beat) => beat.join('-')).join(', ');
  return (
    <FlipCard
      question={pick('Melyik ritmus ez, és hogyan mondod? Koppints a válaszért.', 'Which rhythm is this, and how do you count it? Tap for the answer.')}
      answer={`${name}: ${spoken}`}
      frontTone={3}
      backTone={0}
      front={
        <>
          <span className="rhythm-score">
            <Score bars={bars} />
          </span>
          <span className="flip-prompt on">{pick('Hogyan mondod?', 'How do you count it?')}</span>
        </>
      }
      back={
        <>
          <span className="flip-name rhythm-name">{name}</span>
          <span className="flip-other">{pick(card.nameEn, card.nameHu)}</span>
          <span className="rhythm-score small">
            <Score bars={bars} />
          </span>
          <Counting count={count} joiner={lang === 'en' ? ' ' : '-'} />
        </>
      }
    />
  );
}

const HEAD = (x: number) => <ellipse key={`h${x}`} cx={x} cy="40" rx="6.5" ry="4.8" transform={`rotate(-20 ${x} 40)`} />;
const STEM = (x: number) => <rect key={`s${x}`} x={x + 5.2} y="4" width="1.8" height="35" />;
const beam = (from: number, to: number, y: number) => <rect key={`b${y}`} x={from + 5.2} y={y} width={to - from + 1.8} height="4.5" />;
const notes = (xs: number[]) => xs.flatMap((x) => [HEAD(x), STEM(x)]);

/** A ritmusfigurák a borítóhoz, mindegyik a saját (0,0)-jából rajzolva. */
const FIGURES = {
  quarter: notes([0]),
  eighth: [...notes([0]), <path key="f" d="M7 4c2 8 12 10 10 21" fill="none" stroke="currentColor" strokeWidth="2.2" />],
  eighths: [...notes([0, 26]), beam(0, 26, 4)],
  sixteenths: [...notes([0, 18, 36, 54]), beam(0, 54, 4), beam(0, 54, 11)],
  triplet: [...notes([0, 20, 40]), beam(0, 40, 4), <text key="t" x="26" y="-3" fontSize="13" fontWeight="800" fontStyle="italic" textAnchor="middle">3</text>],
};

const SCATTER: [keyof typeof FIGURES, number, number, number, number][] = [
  // figura, x, y, forgatás, méret
  ['sixteenths', 18, 26, -12, 1.15],
  ['quarter', 140, 6, 14, 1.2],
  ['eighths', 196, 40, 8, 1.1],
  ['eighth', 102, 82, -18, 1],
  ['triplet', 6, 104, 10, 0.95],
  ['quarter', 268, 92, -10, 0.9],
  ['eighths', 168, 112, -6, 0.85],
];

/** A Ritmus mondókák borítója: szabadon szórt ritmusképek, vonalrendszer nélkül. */
export function RhythmScatter() {
  return (
    <svg className="rhythm-scatter" viewBox="0 0 320 170" fill="currentColor" aria-hidden="true">
      {SCATTER.map(([fig, x, y, rot, scale], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${rot}) scale(${scale})`}>
          {FIGURES[fig]}
        </g>
      ))}
    </svg>
  );
}

/** A Ritmus mondókák: elöl csak a kotta, hátul fent a neve, alatta a kotta és a ritmusmondás. */
export function RhythmQuiz() {
  return <FlipDeck count={RHYTHM_CARDS.length} render={(i) => <RhythmFlip key={RHYTHM_CARDS[i].id} card={RHYTHM_CARDS[i]} />} />;
}
