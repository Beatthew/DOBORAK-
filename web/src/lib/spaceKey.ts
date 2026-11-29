/* Space = Play / Stop: akkor is, ha egy gomb (pl. egy ütem a kottában) vagy legördülő van fókuszban.
   Kivétel csak a szövegbevitel (mező, szövegdoboz) és az app párbeszédablaka.
   A gomb a Space felengedésekor „kattanna”: ezt a keyup elnyelésével akadályozzuk meg. */

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el?.tagName) return false;
  if (el.closest('.ad-wrap')) return true;
  if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'INPUT') return !/^(checkbox|radio|range|button|submit)$/.test((el as HTMLInputElement).type);
  return false;
};

/** feliratkozás a Space-re; a visszaadott függvény leiratkoztat. A when() false-ra nem csinál semmit. */
export function onSpace(fn: () => void, when: () => boolean = () => true) {
  const down = (ev: KeyboardEvent) => {
    if (ev.code !== 'Space' || typing(ev.target) || !when()) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (!ev.repeat) fn();
  };
  const up = (ev: KeyboardEvent) => {
    if (ev.code !== 'Space' || typing(ev.target) || !when()) return;
    ev.preventDefault();
  };
  window.addEventListener('keydown', down, true);
  window.addEventListener('keyup', up, true);
  return () => {
    window.removeEventListener('keydown', down, true);
    window.removeEventListener('keyup', up, true);
  };
}
