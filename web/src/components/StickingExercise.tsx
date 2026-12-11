import { useMemo, useState } from 'react';
import { toBeats } from '../data/library';
import { ACCENT_VARIATIONS, isAccented, MANIPULATIONS, stickingBar, type AccentVariation, type Sticking } from '../data/stickings';
import { useI18n } from '../i18n';
import { ScorePlayer } from './Score';

/** A kézrend nagy betűkkel: a csempe borítója kotta helyett. */
export function StickingCover({ hands }: { hands: string }) {
  return (
    <span className={`sticking-cover${hands.length > 4 ? ' long' : ''}`} aria-hidden="true">
      {[...hands].map((h, i) => (
        <span key={i} className={i > 0 && i % 4 === 0 ? 'gap' : ''}>
          {h}
        </span>
      ))}
    </span>
  );
}

/** Egy hangsúly-variáció jelekkel: > a hangsúlyos, — a hangsúlytalan hang (egy négyes csoport). */
function AccentMarks({ v }: { v: AccentVariation }) {
  return (
    <span className="accent-marks" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <span key={i}>{isAccented(v, i) ? '>' : '—'}</span>
      ))}
    </span>
  );
}

/** Egy kézrend gyakorlatként: fent a kotta (lejátszás helyett metronóm), alatta a manipulációk, alatta a variációk. */
export function StickingExercise({ sticking }: { sticking: Sticking }) {
  const { pick, text } = useI18n();
  const [tab, setTab] = useState('accents');
  const [picked, setPicked] = useState<AccentVariation | null>(null);
  const [bpm, setBpm] = useState(70);
  const bars = useMemo(() => [toBeats(stickingBar(sticking, picked))], [sticking, picked]);
  const current = MANIPULATIONS.find((m) => m.id === tab)!;
  const eight = sticking.hands.length > 4;

  return (
    <div className="sticking-ex">
      <ScorePlayer id={`sticking-${sticking.id}`} bars={bars} bpm={bpm} onBpm={setBpm} min={40} max={200} metronomeOnly />
      <nav className="manip-bar" aria-label={pick('Manipulációk', 'Manipulations')}>
        {MANIPULATIONS.map((m) => (
          <button key={m.id} type="button" className={tab === m.id ? 'on' : ''} aria-pressed={tab === m.id} title={text(m.sub)} onClick={() => setTab(m.id)}>
            {m.title}
          </button>
        ))}
      </nav>
      {current.ready ? (
        <>
          {eight && <p className="muted">{pick('A hangsúlyminta mindkét négyes csoportra kerül.', 'The accent pattern goes on both groups of four.')}</p>}
          <div className="accent-grid">
            {ACCENT_VARIATIONS.map((v) => (
              <button
                key={v.letter}
                type="button"
                className={`accent-box${picked === v ? ' on' : ''}`}
                aria-pressed={picked === v}
                aria-label={pick(`${v.letter} variáció: hangsúly a(z) ${v.accents.map((s) => s + 1).join(', ')}. hangon`, `Variation ${v.letter}: accent on note ${v.accents.map((s) => s + 1).join(', ')}`)}
                onClick={() => setPicked(picked === v ? null : v)}
              >
                <b className="accent-letter">{v.letter.toLowerCase()}</b>
                <AccentMarks v={v} />
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="note-box">
          <b>{current.title}</b> – {text(current.sub)}. {pick('Ez a rész hamarosan elkészül.', 'This part is coming soon.')}
        </p>
      )}
    </div>
  );
}
