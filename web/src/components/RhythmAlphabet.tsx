import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { usePatternPlayer } from '../audio/patternPlayer';
import { ALPHABET, ALPHABET_ROWS, alphabetBeat, PER_LINE, type AlphabetLetter } from '../data/rhythmAlphabet';
import { useI18n } from '../i18n';
import { onSpace } from '../lib/spaceKey';
import { beatSVG } from '../songs/notation';
import { PlayIcon, StopIcon } from './Icons';

function Dots({ a, at = -1 }: { a: AlphabetLetter; at?: number }) {
  return (
    <span className="ra-dots" aria-hidden="true">
      {a.hits.map((h, i) => (
        <i key={i} className={`${h ? 'hit' : ''}${i === at ? ' now' : ''}`} />
      ))}
    </span>
  );
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** a betű felolvasva (hang, szünet, szünet, hang) */
function useSpoken() {
  const { pick } = useI18n();
  return (a: AlphabetLetter) => a.hits.map((h) => (h ? pick('hang', 'note') : pick('szünet', 'rest'))).join(', ');
}

/** Gépen a valódi billentyűzet is működik: A–P betűk, és ha van törlés, a Backspace. */
function useTyping(onLetter: (a: AlphabetLetter) => void, onBack?: () => void) {
  const fns = useRef({ onLetter, onBack });
  fns.current = { onLetter, onBack };
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement | null)?.closest?.('input:not([type=range]), textarea, select, dialog')) return;
      if (e.key === 'Backspace' && fns.current.onBack) {
        e.preventDefault();
        fns.current.onBack();
        return;
      }
      const a = ALPHABET.find((x) => x.letter === e.key.toUpperCase());
      if (a) fns.current.onLetter(a);
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, []);
}

/** A 16 betű kis billentyűkként; extra: a legalsó sor végére kerülő gomb (törlés). */
function Keys({ on, onPress, keyRef, extra }: { on?: AlphabetLetter | null; onPress: (a: AlphabetLetter) => void; keyRef?: (a: AlphabetLetter, el: HTMLButtonElement | null) => void; extra?: ReactNode }) {
  const { pick } = useI18n();
  const spoken = useSpoken();
  return (
    <div className="ra-keys" role="group" aria-label={pick('Betűk', 'Letters')}>
      {ALPHABET_ROWS.map((row, r) => (
        <div key={row[0].letter} className="ra-row">
          {row.map((a) => (
            <button
              key={a.letter}
              ref={(el) => keyRef?.(a, el)}
              type="button"
              className={`ra-key${on === a ? ' on' : ''}`}
              aria-pressed={on === undefined ? undefined : on === a}
              aria-label={`${a.letter}: ${spoken(a)}`}
              onClick={() => onPress(a)}
            >
              <b>{a.letter}</b>
              <Dots a={a} />
            </button>
          ))}
          {r === ALPHABET_ROWS.length - 1 && extra}
        </div>
      ))}
    </div>
  );
}

function Legend({ title }: { title: string }) {
  const { pick } = useI18n();
  return (
    <div className="ra-empty">
      <p>{title}</p>
      <small>
        <span>
          <i className="hit" /> {pick('hang / hangsúly', 'note / accent')}
        </span>
        <span>
          <i /> {pick('szünet / ghost note', 'rest / ghost note')}
        </span>
      </small>
    </div>
  );
}

interface Tempo {
  bpm: number;
  onBpm: (bpm: number) => void;
}

/** Lejátszás és tempó egy sorban; a Space is indít és megállít. children: a sor végére kerülő gomb. */
function Transport({ player, disabled, bpm, onBpm, children }: Tempo & { player: ReturnType<typeof usePatternPlayer>; disabled: boolean; children?: ReactNode }) {
  const { pick } = useI18n();
  const toggle = useRef(player.toggle);
  toggle.current = player.toggle;
  useEffect(() => onSpace(() => toggle.current()), []);
  return (
    <div className="ra-tools">
      <button type="button" className="ra-play" disabled={disabled} aria-label={player.playing ? pick('Megállítás', 'Stop') : pick('Lejátszás', 'Play')} onClick={player.toggle}>
        {player.playing ? <StopIcon /> : <PlayIcon />}
      </button>
      <label>
        <input type="range" min={40} max={160} value={bpm} aria-label={pick('Tempó', 'Tempo')} onChange={(e) => onBpm(+e.target.value)} />
        <span>{bpm} BPM</span>
      </label>
      {children}
    </div>
  );
}

/** Egy betű kártyaként: a megnyomott billentyűből nagyul ki; koppintásra megfordul, a hátoldalán a ritmusképlete van.
 *  Körbe ismételve le is játszható; játék közben másik betűre váltva az szól tovább. */
function Cards({ bpm, onBpm }: Tempo) {
  const { pick } = useI18n();
  const spoken = useSpoken();
  const [sel, setSel] = useState<AlphabetLetter | null>(null);
  const [flipped, setFlipped] = useState(false);
  const player = usePatternPlayer(sel?.hits ?? [], bpm);
  const card = useRef<HTMLButtonElement>(null);
  const keys = useRef<Record<string, HTMLButtonElement | null>>({});

  const choose = (a: AlphabetLetter) => {
    if (a === sel) return;
    setFlipped(false);
    setSel(a);
  };
  useTyping(choose);

  useLayoutEffect(() => {
    const el = card.current, key = sel && keys.current[sel.letter];
    if (!el || !key || calm()) return;
    const c = el.getBoundingClientRect(), k = key.getBoundingClientRect();
    const dx = k.left + k.width / 2 - (c.left + c.width / 2), dy = k.top + k.height / 2 - (c.top + c.height / 2);
    const anim = el.animate(
      [{ transform: `translate(${dx}px, ${dy}px) scale(${k.width / c.width})`, opacity: 0.4 }, { transform: 'none', opacity: 1 }],
      { duration: 280, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
    return () => anim.cancel();
  }, [sel]);

  return (
    <>
      <div className="ra-stage">
        {sel ? (
          <button
            key={sel.letter}
            ref={card}
            type="button"
            className={`ra-card${flipped ? ' flipped' : ''}`}
            aria-pressed={flipped}
            aria-label={`${sel.letter}: ${spoken(sel)}. ${flipped ? pick('Ritmusképlet. Vissza az előlapra', 'Notation. Back to the front') : pick('Megfordítás: ritmusképlet', 'Flip to the notation')}`}
            onClick={() => setFlipped((f) => !f)}
          >
            <span className="ra-inner">
              <span className="ra-face">
                <b>{sel.letter}</b>
                <Dots a={sel} at={player.step} />
              </span>
              <span className="ra-face back">
                <b>{sel.letter}</b>
                <span className="ra-notes" dangerouslySetInnerHTML={{ __html: beatSVG(alphabetBeat(sel)) }} />
              </span>
            </span>
          </button>
        ) : (
          <Legend title={pick('Válassz egy betűt', 'Pick a letter')} />
        )}
      </div>
      <Transport player={player} disabled={!sel} bpm={bpm} onBpm={onBpm} />
      <Keys on={sel} onPress={choose} keyRef={(a, el) => (keys.current[a.letter] = el)} />
    </>
  );
}

/** Ritmusmondat: a megnyomott betűk egymás mellé íródnak, és mindig kitöltik a szélességet (soronként legfeljebb négy).
 *  Pöttyökként vagy kottaként olvasható, és le is játszható. */
function Sentence({ bpm, onBpm }: Tempo) {
  const { pick } = useI18n();
  const spoken = useSpoken();
  const [text, setText] = useState<AlphabetLetter[]>([]);
  const [notes, setNotes] = useState(false);
  const player = usePatternPlayer(text.flatMap((a) => a.hits), bpm);
  const sheet = useRef<HTMLDivElement>(null);
  const hold = useRef(0);
  const at = player.step < 0 ? -1 : Math.floor(player.step / 4);

  const back = () => setText((t) => t.slice(0, -1));
  useTyping((a) => setText((t) => [...t, a]), back);
  useEffect(() => () => clearTimeout(hold.current), []);

  // íráskor a mondat vége, lejátszáskor az épp szóló betű marad látható
  const show = (i: number) => {
    const box = sheet.current, el = box?.querySelectorAll<HTMLElement>('.ra-word')[i];
    if (!box || !el) return;
    const b = box.getBoundingClientRect(), e = el.getBoundingClientRect();
    if (e.bottom > b.bottom) box.scrollTop += e.bottom - b.bottom + 8;
    else if (e.top < b.top) box.scrollTop += e.top - b.top - 8;
  };
  useLayoutEffect(() => show(text.length - 1), [text]);
  useEffect(() => show(at), [at]);

  return (
    <>
      <div className="ra-stage">
        {text.length ? (
          <div ref={sheet} className={`ra-sheet${notes ? ' notes' : ''}`} style={{ '--n': Math.min(text.length, PER_LINE) } as React.CSSProperties}>
            <div className="ra-words">
              {text.map((a, i) => (
                <span key={i} className={`ra-word${i === at ? ' now' : ''}`} role="img" aria-label={`${a.letter}: ${spoken(a)}`}>
                  <span className="ra-word-in">
                    <b>{a.letter}</b>
                    {notes ? <span className="ra-beat" dangerouslySetInnerHTML={{ __html: beatSVG(alphabetBeat(a), true) }} /> : <Dots a={a} at={i === at ? player.step % 4 : -1} />}
                  </span>
                </span>
              ))}
            </div>
          </div>
        ) : (
          <Legend title={pick('Írj egy ritmust a betűkkel', 'Write a rhythm with the letters')} />
        )}
      </div>
      <Transport player={player} disabled={!text.length} bpm={bpm} onBpm={onBpm}>
        <button type="button" className="ra-view" aria-pressed={notes} aria-label={pick('Kottaként', 'As notation')} title={notes ? pick('Pöttyök', 'Dots') : pick('Kotta', 'Notation')} onClick={() => setNotes((v) => !v)}>
          <span className={notes ? '' : 'on'}>
            <i />
            <i />
          </span>
          <span className={notes ? 'on' : ''}>♫</span>
        </button>
      </Transport>
      <Keys
        onPress={(a) => setText((t) => [...t, a])}
        extra={
          <button
            type="button"
            className="ra-key ra-del"
            disabled={!text.length}
            aria-label={pick('Törlés (nyomva tartva mindent)', 'Delete (hold to clear all)')}
            title={pick('Törlés (nyomva tartva mindent)', 'Delete (hold to clear all)')}
            onPointerDown={() => {
              hold.current = window.setTimeout(() => setText([]), 600);
            }}
            onPointerUp={() => clearTimeout(hold.current)}
            onPointerLeave={() => clearTimeout(hold.current)}
            onPointerCancel={() => clearTimeout(hold.current)}
            onContextMenu={(e) => e.preventDefault()}
            onClick={back}
          >
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7zM12 9.5l5 5M17 9.5l-5 5" />
            </svg>
          </button>
        }
      />
    </>
  );
}

/** Rhythmic Alphabet: alul a 16 betű billentyűzete; felettük vagy ritmusmondat íródik belőlük, vagy egy betű kártyája látszik. */
export function RhythmAlphabet() {
  const { pick } = useI18n();
  const [mode, setMode] = useState<'cards' | 'sentence'>('cards');
  const [bpm, setBpm] = useState(70);
  return (
    <div className="ra">
      <div className="ra-modes" role="group" aria-label={pick('Mód', 'Mode')}>
        <button type="button" aria-pressed={mode === 'cards'} onClick={() => setMode('cards')}>
          {pick('Betűk', 'Letters')}
        </button>
        <button type="button" aria-pressed={mode === 'sentence'} onClick={() => setMode('sentence')}>
          {pick('Mondat', 'Sentence')}
        </button>
      </div>
      {mode === 'sentence' ? <Sentence bpm={bpm} onBpm={setBpm} /> : <Cards bpm={bpm} onBpm={setBpm} />}
    </div>
  );
}
