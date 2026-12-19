import { useCallback, useEffect, useRef, useState } from 'react';
import { iosPlayback } from './iosAudio';
import blockUrl from './samples/block.wav';
import sticksUrl from './samples/sticks.wav';

/* Egyszerű lejátszó tizenhatod-mintákhoz: a hangnál két dobverő koppan össze (felvétel: Real Drums Vol. 1), a szünetnél csend;
   alatta negyedenként egy halkabb, mélyebb fablokk a metronóm.
   Körbe ismétel; a minta és a tempó játék közben is változhat, a következő tizenhatodtól az új szól. */

const AHEAD = 0.12;   // ennyivel előre ütemez (mp)

const CLICK_VOL = 0.45;   // a metronóm a ritmushoz képest

let files: Promise<ArrayBuffer[]> | null = null;
const loadFiles = () => (files ??= Promise.all([sticksUrl, blockUrl].map((u) => fetch(u).then((r) => r.arrayBuffer()))));

/** steps: tizenhatodonként, hogy szól-e hang. A visszaadott step az épp hallott tizenhatod, -1, ha áll. */
export function usePatternPlayer(steps: boolean[], bpm: number) {
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(-1);
  const live = useRef({ steps, bpm });
  live.current = { steps, bpm };
  const ctx = useRef<AudioContext | null>(null);
  const timer = useRef(0);
  const sounds = useRef<AudioBuffer[] | null>(null);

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
    if (!sounds.current) {
      const raw = await loadFiles();
      sounds.current = await Promise.all(raw.map((r) => c.decodeAudioData(r.slice(0))));
      if (ctx.current !== c || timer.current) return;   // közben bezárták, vagy már elindult
    }
    const [sticks, block] = sounds.current;
    const hit = (buffer: AudioBuffer, at: number, vol: number) => {
      const src = c.createBufferSource(), g = c.createGain();
      src.buffer = buffer;
      g.gain.value = vol;
      src.connect(g).connect(c.destination);
      src.start(at);
    };
    let i = 0, next = c.currentTime + 0.08;
    const shown: { at: number; i: number }[] = [];
    timer.current = window.setInterval(() => {
      const { steps: s, bpm: b } = live.current;
      if (!s.length) return stop();
      while (next < c.currentTime + AHEAD) {
        if (i >= s.length) i = 0;
        if (i % 4 === 0) hit(block, next, CLICK_VOL);
        if (s[i]) hit(sticks, next, 0.9);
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
    void loadFiles();   // előre, hogy az indítás azonnali legyen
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
