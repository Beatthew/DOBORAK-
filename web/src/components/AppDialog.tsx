import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';

/* Az app saját párbeszédablaka a böngésző prompt / confirm / alert ablakai helyett:
   középen, elsötétített háttér előtt, BEATHUB arculattal. Bárhonnan hívható (await askText(...)),
   a <DialogHost /> egyszer van az app gyökerében. Enter = OK, Esc vagy a háttérre kattintás = Mégse. */

type Req =
  | { kind: 'text'; title: string; label?: string; value: string; ok?: string; resolve: (v: string | null) => void }
  | { kind: 'confirm'; title: string; message?: string; ok?: string; danger?: boolean; resolve: (v: boolean) => void }
  | { kind: 'notice'; title: string; message?: string; resolve: () => void };

let show: ((r: Req) => void) | null = null;
const queue: Req[] = [];
const open = (r: Req) => (show ? show(r) : queue.push(r));

/** név bekérése; null, ha mégse */
export const askText = (title: string, value = '', opts: { label?: string; ok?: string } = {}) =>
  new Promise<string | null>((resolve) => open({ kind: 'text', title, value, ...opts, resolve }));

/** igen / nem kérdés; danger = piros, törlés jellegű OK gomb */
export const askConfirm = (title: string, opts: { message?: string; ok?: string; danger?: boolean } = {}) =>
  new Promise<boolean>((resolve) => open({ kind: 'confirm', title, ...opts, resolve }));

/** egyszerű üzenet, egy OK gombbal */
export const notify = (title: string, message?: string) => new Promise<void>((resolve) => open({ kind: 'notice', title, message, resolve }));

export function DialogHost() {
  const { pick } = useI18n();
  const [req, setReq] = useState<Req | null>(null);
  const [val, setVal] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  const cur = useRef<Req | null>(null);

  useEffect(() => {
    show = (r) => {
      if (cur.current) return void queue.push(r);
      cur.current = r;
      if (r.kind === 'text') setVal(r.value);
      setReq(r);
    };
    const first = queue.shift();
    if (first) show(first);
    return () => {
      show = null;
    };
  }, []);

  useEffect(() => {
    if (!req) return;
    requestAnimationFrame(() => {
      if (req.kind === 'text') {
        inputRef.current?.focus();
        inputRef.current?.select();
      } else okRef.current?.focus();
    });
  }, [req]);

  // Esc akkor is bezár, ha a fókusz nincs a dobozon belül; a többi billentyűfigyelő (pl. a szerkesztőé) ilyenkor nem kapja meg
  const closeRef = useRef<(ok: boolean) => void>(() => {});
  useEffect(() => {
    if (!req) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      e.preventDefault();
      closeRef.current(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [req]);

  if (!req) return null;

  const close = (ok: boolean) => {
    if (req.kind === 'text') req.resolve(ok ? val.trim() || null : null);
    else if (req.kind === 'confirm') req.resolve(ok);
    else req.resolve();
    const next = queue.shift() ?? null;
    cur.current = next;
    if (next?.kind === 'text') setVal(next.value);
    setReq(next);
  };
  closeRef.current = close;

  return (
    <div
      className="ad-wrap"
      onMouseDown={(e) => e.target === e.currentTarget && close(false)}
    >
      <form
        className="ad-box"
        role={req.kind === 'notice' ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby="ad-title"
        onSubmit={(e) => {
          e.preventDefault();
          close(true);
        }}
      >
        <h2 id="ad-title">{req.title}</h2>
        {req.kind !== 'text' && req.message && <p>{req.message}</p>}
        {req.kind === 'text' && (
          <label className="ad-field">
            {req.label && <span>{req.label}</span>}
            <input ref={inputRef} value={val} maxLength={80} onChange={(e) => setVal(e.target.value)} />
          </label>
        )}
        <div className="ad-actions">
          {req.kind !== 'notice' && (
            <button type="button" className="ad-cancel" onClick={() => close(false)}>
              {pick('Mégse', 'Cancel')}
            </button>
          )}
          <button
            ref={okRef}
            type="submit"
            className={`ad-ok${req.kind === 'confirm' && req.danger ? ' danger' : ''}`}
            disabled={req.kind === 'text' && !val.trim()}
          >
            {req.kind === 'notice' ? 'OK' : req.ok ?? (req.kind === 'text' ? pick('Mentés', 'Save') : 'OK')}
          </button>
        </div>
      </form>
    </div>
  );
}
