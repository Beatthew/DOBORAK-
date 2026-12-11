import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../i18n';

interface CardProps {
  /** Felolvasott szöveg, amíg az előlap látszik. */
  question: string;
  /** Felolvasott szöveg a megfordított kártyán. */
  answer: string;
  front: ReactNode;
  back: ReactNode;
  frontTone: number;
  backTone: number;
  /** Ha változik, a kártya visszafordul az előlapjára. */
  reset?: number;
}

/** Egy kvízkártya: koppintásra megfordul; a lapozó húzás nem fordítja meg. */
export function FlipCard({ question, answer, front, back, frontTone, backTone, reset }: CardProps) {
  const [flipped, setFlipped] = useState(false);
  const swipe = useRef<number | null>(null);

  useEffect(() => setFlipped(false), [reset]);

  return (
    <button
      type="button"
      className={`flip-card${flipped ? ' flipped' : ''}`}
      aria-label={flipped ? answer : question}
      onPointerDown={(e) => { swipe.current = e.clientX; }}
      onClick={(e) => {
        if (swipe.current !== null && Math.abs(e.clientX - swipe.current) > 40) return;
        setFlipped((f) => !f);
      }}
    >
      <span className="flip-inner">
        <span className={`flip-face front tone-${frontTone}`}>{front}</span>
        <span className={`flip-face back tone-${backTone}`}>{back}</span>
      </span>
    </button>
  );
}

interface DeckProps {
  count: number;
  /** Az adott lap kártyája (saját key-jel, hogy lapozáskor újrainduljon). */
  render: (index: number) => ReactNode;
  /** A számláló mellé kerülő gomb. */
  extra?: ReactNode;
}

/** Kártyapakli: számláló, a kártya, alatta Előző / Következő; húzással és nyilakkal is lapozható, körbeér. */
export function FlipDeck({ count, render, extra }: DeckProps) {
  const { pick } = useI18n();
  const [index, setIndex] = useState(0);
  const start = useRef<number | null>(null);
  const go = (delta: number) => setIndex((i) => (i + delta + count) % count);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') setIndex((i) => (i - 1 + count) % count);
      if (e.key === 'ArrowRight') setIndex((i) => (i + 1) % count);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [count]);

  return (
    <div className="quiz">
      <div className="quiz-head">
        <b>
          {index + 1} / {count}
        </b>
        {extra}
      </div>
      <div
        className="quiz-stage"
        onPointerDown={(e) => { start.current = e.clientX; }}
        onPointerUp={(e) => {
          if (start.current === null) return;
          const dx = e.clientX - start.current;
          start.current = null;
          if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
        }}
      >
        {render(index)}
      </div>
      <div className="quiz-nav">
        <button type="button" className="btn ghost" onClick={() => go(-1)}>
          {pick('Előző', 'Previous')}
        </button>
        <button type="button" className="btn primary" onClick={() => go(1)}>
          {pick('Következő', 'Next')}
        </button>
      </div>
    </div>
  );
}
