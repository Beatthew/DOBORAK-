import { useCallback, useEffect, useRef, useState } from 'react';
import { iosPlayback } from './iosAudio';
import sticksUrl from './samples/sticks.wav';

/* Egyszerű lejátszó tizenhatod-mintákhoz: a hangnál két dobverő koppan össze (felvétel: Real Drums Vol. 1), a szünetnél csend.
   Körbe ismétel; a minta és a tempó játék közben is változhat, a következő tizenhatodtól az új szól. */

const AHEAD = 0.12;   // ennyivel előre ütemez (mp)

let file: Promise<ArrayBuffer> | null = null;
const loadFile = () => (file ??= fetch(sticksUrl).then((r) => r.arrayBuffer()));

/** steps: tizenhatodonként, hogy szól-e hang. A visszaadott step az épp hallott tizenhatod, -1, ha áll. */
export function usePatternPlayer(steps: boolean[], bpm: number) {
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(-1);
  const live = useRef({ steps, bpm });
  live.current = { steps, bpm };
  const ctx = useRef<AudioContext | null>(null);
  const timer = useRef(0);
  const sound = useRef<AudioBuffer | null>(null);

  const stop = useCallback(() => {
    if (timer.current) iosPlayback(false);
    clearInterval(timer.current);
    timer.current = 0;
    setPlaying(false);
    setStep(-1);
  }, []);

  const start = async () => {
    if (!live.current.steps.length || timer.current) return;
    iosPlayback(true);
    const c = (ctx.current ??= new AudioContext());
    void c.resume();
    if (!sound.current) {
      const raw = await loadFile();
      sound.current = await c.decodeAudioData(raw.slice(0));
      if (ctx.current !== c || timer.current) return;   // közben bezárták, vagy már elindult
    }
    let i = 0, next = c.currentTime + 0.08;
    const shown: { at: number; i: number }[] = [];
    timer.current = window.setInterval(() => {
      const { steps: s, bpm: b } = live.current;
      if (!s.length) return stop();
      while (next < c.currentTime + AHEAD) {
        if (i >= s.length) i = 0;
        if (s[i]) {
          const src = c.createBufferSource();
          src.buffer = sound.current;
          src.connect(c.destination);
          src.start(next);
        }
        shown.push({ at: next, i });
        next += 60 / b / 4;
        i++;
      }
      let now = -1;
      while (shown.length && shown[0].at <= c.currentTime) now = shown.shift()!.i;
      if (now >= 0) setStep(now);
    }, 25);
    setPlaying(true);
  };

  useEffect(() => {
    void loadFile();   // előre, hogy az indítás azonnali legyen
    return () => {
      if (timer.current) iosPlayback(false);
      clearInterval(timer.current);
      void ctx.current?.close();
      ctx.current = null;
      timer.current = 0;
    };
  }, []);

  return { playing, step, stop, toggle: () => (playing ? stop() : void start()) };
}
