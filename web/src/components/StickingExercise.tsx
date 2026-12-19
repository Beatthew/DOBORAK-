import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { toBeats } from '../data/library';
import {
  ACCENT_VARIATIONS,
  ALPHABET_WORKBENCH,
  isAccented,
  STICKINGS,
  stickingBar,
  workbenchPath,
  type AccentVariation,
  type Sticking,
  type Workbench,
} from '../data/stickings';
import { useI18n } from '../i18n';
import { preloadSamples, SCORE_DIV, scoreBars, setPracticeMix } from '../audio/engine';
import { usePlayback } from '../audio/playback';
import { AlphabetLogo } from './AlphabetLogo';
import { PlayIcon, StopIcon } from './Icons';
import { Score } from './Score';

/** A metronóm egy üres 4/4-es ütemen szól (csak a kattogás hallatszik), így a kézrend váltása nem állítja meg. */
const CLICK_BAR = scoreBars([['-', '-', '-', '-']]);

/** A gyakorlat metronómja: a menüpontjában indítható, és tovább szól, amíg a többi menüben válogatsz. */
function useMetronome(id: string) {
  const { playingId, toggle, stop } = usePlayback();
  const [bpm, setBpm] = useState(70);
  const playId = `metronome:${id}`;
  const playing = playingId === playId;
  const start = (tempo: number) => {
    setPracticeMix({ drums: 0, metro: 100 });
    toggle(playId, CLICK_BAR, { bpm: tempo, loop: true, div: SCORE_DIV });
  };
  useEffect(() => {
    void preloadSamples();
    return stop;
  }, [stop]);
  // tempóváltáskor az új tempóval szól tovább
  const [restart, setRestart] = useState<number | null>(null);
  useEffect(() => {
    if (restart === null || playingId !== null) return;
    start(restart);
    setRestart(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restart, playingId]);
  const changeBpm = (tempo: number) => {
    setBpm(tempo);
    if (playing) {
      stop();
      setRestart(tempo);
    }
  };
  return { bpm, playing, changeBpm, toggle: () => (playing ? stop() : start(bpm)) };
}

/** A kézrend (vagy a gyakorlat neve) nagy betűkkel: a csempe borítója kotta helyett. */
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

/** Egy kottás gyakorlat csempéjének borítója: a saját logója, vagy a kézrend / név nagy betűkkel. */
export function WorkbenchCover({ wb, sticking }: { wb: Workbench; sticking?: Sticking }) {
  return wb === ALPHABET_WORKBENCH ? <AlphabetLogo /> : <StickingCover hands={sticking ? sticking.hands : wb.cover} />;
}

/** Egy kiadott gyakorlat ugyanolyan csempeként, mint a tananyagban: kattintásra a gyakorlat oldala. */
export function WorkbenchTile({
  wb,
  sticking,
  title,
  back,
  badge,
  children,
}: {
  wb: Workbench;
  /** a régi, külön kiadott kézrend: ezzel nyílik meg */
  sticking?: Sticking;
  title?: string;
  back?: string;
  badge?: ReactNode;
  children?: ReactNode;
}) {
  const { text } = useI18n();
  // vissza oda, ahonnan megnyitották (a tanárnál a diák oldala)
  const { pathname } = useLocation();
  return (
    <div className="sticking-mat">
      <Link className="item-tile tone-0" to={workbenchPath(wb, sticking)} state={{ back: back ?? pathname }}>
        <span className="item-tile-title">
          {text(title || (sticking ? sticking.title : wb.title))}
          {badge}
        </span>
        {(sticking ?? wb).subtitle && <span className="item-tile-sub">{text((sticking ?? wb).subtitle)}</span>}
        <WorkbenchCover wb={wb} sticking={sticking} />
      </Link>
      {children}
    </div>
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

/** Egy kottás gyakorlat: fent a kotta (lejátszás helyett metronóm), alatta a menük, alatta a választott menü lehetőségei.
 *  A kézrend és a hangsúly együtt hat: a választott kézrendre kerülnek a hangsúlyok. */
export function StickingExercise({ wb, initial }: { wb: Workbench; initial?: Sticking }) {
  const { pick, text } = useI18n();
  const [tab, setTab] = useState(wb.tabs[0].id);
  const [sticking, setSticking] = useState<Sticking>(initial ?? STICKINGS[0]);
  const [accent, setAccent] = useState<AccentVariation | null>(null);
  const metronome = useMetronome(wb.id);
  const bars = useMemo(() => [toBeats(stickingBar(sticking, accent))], [sticking, accent]);
  const tabs = [...wb.tabs, { id: 'metronome', title: pick('metronóm', 'metronome'), sub: '', ready: true }];
  const current = tabs.find((m) => m.id === tab)!;
  const eight = sticking.hands.length > 4;

  return (
    <div className="sticking-ex">
      <section className="score-card sticking-score">
        <Score bars={bars} perRow={1} />
      </section>
      <nav className="manip-bar" aria-label={pick('Menük', 'Menus')}>
        {tabs.map((m) => (
          <button key={m.id} type="button" className={tab === m.id ? 'on' : ''} aria-pressed={tab === m.id} title={m.sub ? text(m.sub) : undefined} onClick={() => setTab(m.id)}>
            {m.title}
            {m.id === 'metronome' && metronome.playing && <span className="metro-dot" aria-label={pick('szól', 'on')} />}
          </button>
        ))}
      </nav>
      {current.id === 'metronome' ? (
        <div className="metro-panel">
          <button type="button" className="play-btn" aria-label={metronome.playing ? pick('Metronóm leállítása', 'Stop metronome') : pick('Metronóm indítása', 'Start metronome')} onClick={metronome.toggle}>
            {metronome.playing ? <StopIcon /> : <PlayIcon />}
          </button>
          <label className="slider tempo">
            <span>
              {pick('Tempó', 'Tempo')} <b>{metronome.bpm} BPM</b>
            </span>
            <input type="range" min={40} max={200} value={metronome.bpm} onChange={(e) => metronome.changeBpm(+e.target.value)} />
          </label>
        </div>
      ) : current.id === 'stickings' ? (
        <div className="accent-grid sticking-grid">
          {STICKINGS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`accent-box sticking-box${sticking === s ? ' on' : ''}`}
              aria-pressed={sticking === s}
              onClick={() => setSticking(s)}
            >
              <span className="sticking-box-hands">{s.hands.replace(/(.{4})(?=.)/g, '$1 ')}</span>
              <span className="sticking-box-name">
                {s.title} · {text(s.subtitle)}
              </span>
            </button>
          ))}
        </div>
      ) : current.id === 'accents' ? (
        <>
          {eight && <p className="muted">{pick('A hangsúlyminta mindkét négyes csoportra kerül.', 'The accent pattern goes on both groups of four.')}</p>}
          <div className="accent-grid">
            {ACCENT_VARIATIONS.map((v) => (
              <button
                key={v.letter}
                type="button"
                className={`accent-box${accent === v ? ' on' : ''}`}
                aria-pressed={accent === v}
                aria-label={pick(`${v.letter} variáció: hangsúly a(z) ${v.accents.map((s) => s + 1).join(', ')}. hangon`, `Variation ${v.letter}: accent on note ${v.accents.map((s) => s + 1).join(', ')}`)}
                onClick={() => setAccent(accent === v ? null : v)}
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
