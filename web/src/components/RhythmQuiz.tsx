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
          <span className="rhythm-score small">
            <Score bars={bars} />
          </span>
          <Counting count={count} joiner={lang === 'en' ? ' ' : '-'} />
          <span className="flip-name">{name}</span>
          <span className="flip-other">{pick(card.nameEn, card.nameHu)}</span>
        </>
      }
    />
  );
}

/** A Ritmuskép kvíz: elöl csak a kotta, hátul a neve és a ritmusmondás. */
export function RhythmQuiz() {
  return <FlipDeck count={RHYTHM_CARDS.length} render={(i) => <RhythmFlip key={RHYTHM_CARDS[i].id} card={RHYTHM_CARDS[i]} />} />;
}
