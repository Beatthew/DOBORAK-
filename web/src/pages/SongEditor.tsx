import { onSpace } from '../lib/spaceKey';
import { askConfirm, askText } from '../components/AppDialog';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { SongMixer } from '../components/SongMixer';
import { TopBar } from '../components/TopBar';
import { songPath } from '../data/catalog';
import { useI18n } from '../i18n';
import { supabase } from '../lib/supabase';
import { EditorModel, INST, LENS, SUBDIV, keyOf, parseBeat, partOf, type Mark } from '../songs/editorModel';
import { SongEngine } from '../songs/engine';
import { rowSVG, setPlayhead } from '../songs/notation';
import { dropSong, findSong, loadSongData, patchSong, useSongs, type SongRow } from '../songs/store';
import { applyRegrid, irregularBars, type BarRef, type PatternType } from '../songs/structure';
import type { Beats } from '../songs/types';

/** a lap szélessége 100%-on, és a nagyítás határai */
const SHEET_W = 1120, ZMIN = 0.25, ZMAX = 2.5;

/* A dal szerkesztője: a MuseScore egyszerűsített változata. Középen a teljes dal egy kottalapon (4 ütemes sorok,
   a szekciójelölők a kottán, fel-le húzhatók); bal oldalt a groove-ok, fillek és szekciójelölők (ráhúzhatók); jobbra a keverő.
   Kattintás: kijelölés (Shift: tartomány, Ctrl: hozzáadás) · dupla katt: alulról az ütem szerkesztője · jobb klikk: menü
   (mentés groove-ként / fillként…) · Ctrl+C / Ctrl+V · Enter: sortörés · Delete: ürítés. Minden változtatás magától mentődik
   (a songs.structure-be), és a közzétett dalt a diákok azonnal az újjal kapják. A logika: songs/editorModel.ts. */

/* helyi biztonsági mentés: minden szerkesztés azonnal ebbe a böngészőbe is bekerül (szekciók, minták, sortörések,
   az ütemrács nélkül), és csak sikeres mentés után törlődik. Ha a mentés elakad (hálózat, hibás adat), újranyitáskor
   visszaállítható, így a munka nem vész el. */
const draftKey = (id: string) => `beathub.songDraft.${id}`;
const readDraft = (id: string): { at: number; snap: string } | null => {
  try {
    return JSON.parse(localStorage.getItem(draftKey(id)) || 'null');
  } catch {
    return null;
  }
};
const writeDraft = (id: string, snap: string) => {
  try {
    localStorage.setItem(draftKey(id), JSON.stringify({ at: Date.now(), snap }));
  } catch {
    /* tele a tárhely / tiltva */
  }
};
const dropDraft = (id: string, snap?: string) => {
  try {
    if (snap === undefined || readDraft(id)?.snap === snap) localStorage.removeItem(draftKey(id));
  } catch {
    /* tiltva */
  }
};

/** egy dalra egyszerre csak egy visszaállítás-kérdés (a React fejlesztői módban kétszer futó effekt se kérdezzen kétszer) */
const asking = new Set<string>();

const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/** egy ütem kottája (kézrenddel), a dal ütemszámával; a fill ütem homokszínű alapot kap */
function barSvg(beats: string[] | null, hands: string[] | null, label: number | string, isFill: boolean, w = 500) {
  const b: Beats | null = beats ? Object.assign([...beats], hands ? { hands } : {}) : null;
  const n = typeof label === 'number' ? label : 0;
  return rowSVG([b], [label], w, { fillBars: new Set(isFill ? [n] : []), rideBars: new Set() });
}

const svgCache = new Map<string, string>();
function barSvgCached(beats: string[] | null, hands: string[] | null, label: number | string, isFill: boolean) {
  const key = JSON.stringify([beats, hands, label, isFill]);
  let v = svgCache.get(key);
  if (!v) {
    v = barSvg(beats, hands, label, isFill, 300);
    if (svgCache.size > 2000) svgCache.clear();
    svgCache.set(key, v);
  }
  return v;
}

export function SongEditor() {
  const { pick } = useI18n();
  const { id = '' } = useParams();
  const songs = useSongs();
  const row = findSong(songs, id);
  if (!row || !row.structure) {
    return (
      <>
        <TopBar title={pick('Szerkesztés', 'Edit')} backTo="/tananyag/dalok" backLabel={pick('Dalok', 'Songs')} />
        <main className="page">
          <p className="muted">{!songs ? pick('Betöltés…', 'Loading…') : row ? pick('Ez a dal még feldolgozás alatt van.', 'This song is still being processed.') : pick('Ez a dal nem található.', 'This song does not exist.')}</p>
        </main>
      </>
    );
  }
  return <Editor key={row.id} row={row} />;
}

function Editor({ row }: { row: SongRow }) {
  const { pick } = useI18n();
  const nav = useNavigate();
  const { state } = useLocation() as { state: { back?: string } | null };
  const back = state?.back ?? '/tananyag/dalok';
  const model = useMemo(() => new EditorModel(row.structure!), [row.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const [engine, setEngine] = useState<SongEngine | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [playing, setPlaying] = useState(false);
  const [bar, setBar] = useState(0);
  const [msg, setMsg] = useState<{ text: string; err?: boolean }>({ text: '' });
  const [published, setPublished] = useState(row.published);
  const engRef = useRef<SongEngine | null>(null);
  const saveTimer = useRef(0);
  const title = row.title || row.id;

  // a lejátszó a dal sávjaival; a tempó újraszámolása után újratölt (más az ütemrács)
  const [gridKey, setGridKey] = useState(0);
  useEffect(() => {
    let alive = true;
    setEngine(null);
    loadSongData({ ...row, structure: model.S })
      .then((s) => SongEngine.load(s))
      .then((e) => {
        if (!alive) return e.close();
        engRef.current = e;
        setEngine(e);
      })
      .catch((e) => alive && setLoadErr(String(e.message || e)));
    return () => {
      alive = false;
      engRef.current?.close();
      engRef.current = null;
      setPlaying(false);
    };
  }, [gridKey]);   // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- mentés (automatikus, a MENTÉS most kényszeríti) ---------- */
  const saveNow = useCallback(async () => {
    clearTimeout(saveTimer.current);
    saveTimer.current = 0;
    if (!supabase) return false;
    const snap = model.snap();
    const kept = pick(' · a változtatások ebben a böngészőben megmaradtak', ' · your changes are kept in this browser');
    const { structure, error } = model.toStructure();
    if (error) {
      setMsg({ text: error + kept, err: true });
      return false;
    }
    const { data, error: dbErr } = await supabase.from('songs').update({ structure }).eq('id', row.id).select('updated_at').single();
    if (dbErr) {
      setMsg({ text: dbErr.message + kept, err: true });
      return false;
    }
    dropDraft(row.id, snap);   // csak ha azóta nem jött újabb szerkesztés
    model.S = structure;
    patchSong({ id: row.id, structure, updated_at: (data as { updated_at: string }).updated_at });
    setMsg({ text: pick('mentve', 'saved') });
    return true;
  }, [model, row.id, pick]);
  const scheduleSave = useCallback(() => {
    writeDraft(row.id, model.snap());
    clearTimeout(saveTimer.current);
    setMsg({ text: pick('mentés…', 'saving…') });
    saveTimer.current = window.setTimeout(() => void saveNow(), 600);
  }, [saveNow, pick, model, row.id]);

  // megnyitáskor: ha van el nem mentett helyi változat, visszaállítható
  useEffect(() => {
    const d = readDraft(row.id);
    if (!d || d.snap === model.snap()) return void dropDraft(row.id);
    if (asking.has(row.id)) return;
    asking.add(row.id);
    void askConfirm(pick('El nem mentett változtatások', 'Unsaved changes'), {
      message: pick(
        `Ebben a böngészőben megmaradt egy el nem mentett változat (${new Date(d.at).toLocaleString('hu-HU')}). Visszaállítod? Az ütemrács a mostani marad. Ha elveted, véglegesen törlődik.`,
        `This browser kept an unsaved version (${new Date(d.at).toLocaleString()}). Restore it? The bar grid stays as it is now. If you discard it, it is gone for good.`,
      ),
      ok: pick('Visszaállítás', 'Restore'),
    }).then((ok) => {
      asking.delete(row.id);
      if (!ok) return dropDraft(row.id);
      try {
        model.restoreSnap(d.snap);
      } catch {
        return dropDraft(row.id);
      }
      model.remember();
      scheduleSave();
      bump();
    });
  }, [row.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  // kilépéskor a függő mentés nem vész el
  useEffect(() => () => {
    if (saveTimer.current) void saveNow();
  }, [saveNow]);

  /** egy szerkesztés: a modell változik, lépés a visszavonáshoz, mentés, újrarajzolás */
  const commit = useCallback((fn: () => void) => {
    fn();
    model.remember();
    scheduleSave();
    bump();
  }, [model, scheduleSave, bump]);

  /* ---------- lejátszás ---------- */
  const toggle = useCallback(() => {
    const e = engRef.current;
    if (!e) return;
    if (e.playing) e.pause();
    else {
      if (e.loop) e.setLoop(null);   // a fő Play mindig a teljes dalt játssza, az ütem-loopot elengedi
      e.play();
    }
    setPlaying(e.playing);
  }, []);
  const seekBar = (n: number) => {
    if (engine?.loop) engine.setLoop(null);
    engine?.seek(model.barStart(n));
  };

  /* ütem-loop közben (alsó panel Play gombja) a lejátszófej végigfut a panel kottáján és a rácson,
     hogy látszódjon: ez az egy ütem szól, körbe-körbe. frac = hol tart a loopban (0–1), null = nincs loop */
  const loopHead = (frac: number | null) => {
    const box = document.querySelector<HTMLElement>('.ed-pe-preview');
    if (!box) return;
    const part = Math.max(1, +(box.dataset.part || 1)), on = frac !== null && box.dataset.loop === '1';
    box.querySelectorAll<SVGSVGElement>('svg').forEach((svg, si) => setPlayhead(svg, on && si === Math.floor((part - 1) / 2) ? (part - 1) % 2 : -1, frac ?? 0));
    document.querySelectorAll<HTMLElement>('.ed-grid-bar').forEach((bar, bi) => {
      const ph = bar.querySelector<HTMLElement>('.ed-grid-ph');
      if (!ph) return;
      if (!on || bi !== part - 1) return void (ph.style.display = 'none');
      const sels = bar.querySelectorAll<HTMLElement>('select');
      const x0 = sels[0].offsetLeft, x1 = sels[sels.length - 1].offsetLeft + sels[sels.length - 1].offsetWidth;
      ph.style.display = 'block';
      ph.style.left = `${x0 + frac! * (x1 - x0)}px`;
      ph.style.top = `${sels[0].offsetTop + sels[0].offsetHeight + 2}px`;
    });
  };

  const sheetHead = useRef<SVGSVGElement | null>(null);   // a fő kotta ütemje, amelyiken most a lejátszófej áll

  // képkockánként: a folyamatsáv közvetlenül, az ütem és a mutatott szekció állapotként (ütemenként egyszer)
  useEffect(() => {
    if (!engine) return;
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      if (engine.tick()) setPlaying(false);
      const t = engine.time();
      const p = document.getElementById('ed-progress');
      if (p) p.style.width = `${(t / engine.duration) * 100}%`;
      const now = document.getElementById('ed-time');
      if (now) now.textContent = fmt(t);
      setBar((old) => {
        const b = model.barAt(t);
        return old === b ? old : b;
      });
      loopHead(engine.loop && engine.playing ? (t - engine.loop[0]) / (engine.loop[1] - engine.loop[0]) : null);
      // a fő kottán is fut a lejátszófej: az éppen szóló ütem kottáján, balról jobbra
      const b = model.barAt(t);
      const svg = engine.playing && b >= 1 ? document.querySelector<SVGSVGElement>(`.se-sheet [data-gi="${b - 1}"] .se-notes svg`) : null;
      if (sheetHead.current && sheetHead.current !== svg) setPlayhead(sheetHead.current, -1, 0);
      sheetHead.current = svg;
      if (svg) {
        const a0 = model.barStart(b), a1 = b < model.S.downbeats.length ? model.barStart(b + 1) : engine.duration;
        setPlayhead(svg, 0, Math.min(1, Math.max(0, (t - a0) / Math.max(0.01, a1 - a0))));
      }
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [engine, model]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement).tagName;
      if (!(ev.ctrlKey || ev.metaKey) || tag === 'INPUT') return;
      const k = ev.key.toLowerCase();
      if (k === 'z' && !ev.shiftKey) {
        ev.preventDefault();
        if (model.canUndo()) { model.undo(); scheduleSave(); bump(); }
      } else if (k === 'y' || (k === 'z' && ev.shiftKey)) {
        ev.preventDefault();
        if (model.canRedo()) { model.redo(); scheduleSave(); bump(); }
      }
    };
    window.addEventListener('keydown', onKey);
    const offSpace = onSpace(toggle);
    return () => {
      window.removeEventListener('keydown', onKey);
      offSpace();
    };
  }, [toggle, model, scheduleSave, bump]);

  /* ---------- TEMPÓ ÚJRA: előbb ment, megmutatja, mi változna, és csak jóváhagyás után építi újra az ütemrácsot ---------- */
  const regrid = async () => {
    if (!supabase || !(await saveNow())) return;
    const a = model.S, b = applyRegrid(a);
    const ia = irregularBars(a.downbeats).length, ib = irregularBars(b.downbeats).length;
    if (a.bpm === b.bpm && a.bars === b.bars && !ia) return setMsg({ text: pick('A tempó rendben van, nincs mit javítani.', 'The tempo is fine, nothing to fix.') });
    if (!(await askConfirm(pick('Tempó újraszámolása', 'Recalculate tempo'), {
      message: pick(
        `${a.bpm} → ${b.bpm} BPM · ${a.bars} → ${b.bars} ütem · gyanús ütem: ${ia} → ${ib}. A szekciók és a beírt kotta idő szerint átkerülnek az új ütemekre. A VISSZA gombbal nem vonható vissza.`,
        `${a.bpm} → ${b.bpm} BPM · ${a.bars} → ${b.bars} bars · suspicious bars: ${ia} → ${ib}. Sections and notation move to the new bars by time. Undo cannot reverse this.`,
      ),
      ok: pick('Újraszámolás', 'Recalculate'),
    }))) return;
    const { error } = await supabase.from('songs').update({ structure: b }).eq('id', row.id);
    if (error) return setMsg({ text: error.message, err: true });
    patchSong({ id: row.id, structure: b });
    model.load(b);
    setGridKey((k) => k + 1);
    setMsg({ text: pick(`tempó újraszámolva: ${b.bpm} BPM, ${b.bars} ütem`, `tempo recalculated: ${b.bpm} BPM, ${b.bars} bars`) });
    bump();
  };

  const togglePublish = async () => {
    if (!supabase) return;
    const next = !published;
    const { error } = await supabase.from('songs').update({ published: next }).eq('id', row.id);
    if (error) return setMsg({ text: error.message, err: true });
    setPublished(next);
    patchSong({ id: row.id, published: next });
  };

  /* mappa és törlés: a Dalok lista csak sorokat mutat, ezek ide kerültek */
  const allSongs = useSongs();
  const folders = useMemo(() => [...new Set((allSongs ?? []).map((s) => s.folder).filter((f): f is string => !!f))].sort(), [allSongs]);
  const [folder, setFolder] = useState(row.folder ?? '');
  const moveTo = async (v: string) => {
    if (!supabase) return;
    let next: string | null = v || null;
    if (v === '+') {
      next = (await askText(pick('Új mappa', 'New folder'), '', { label: pick('A mappa neve', 'Folder name'), ok: pick('Létrehozás', 'Create') }))?.slice(0, 60) || null;
      if (!next) return;
    }
    const { error } = await supabase.from('songs').update({ folder: next }).eq('id', row.id);
    if (error) return setMsg({ text: error.message, err: true });
    setFolder(next ?? '');
    patchSong({ id: row.id, folder: next });
  };
  const removeSong = async () => {
    if (!supabase || !(await askConfirm(pick(`Törlöd: ${title}?`, `Delete ${title}?`), {
      message: pick('A sávjai is törlődnek, és az órákhoz csatolt hivatkozások nem nyílnak meg többé. Nem vonható vissza.', 'Its tracks are deleted too, and lessons linking to it will no longer open it. This cannot be undone.'),
      ok: pick('Törlés', 'Delete'),
      danger: true,
    }))) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = 0;
    await supabase.storage.from('songs').remove([`${row.id}/drums.mp3`, `${row.id}/band.mp3`]);
    const { error } = await supabase.from('songs').delete().eq('id', row.id);
    if (error) return setMsg({ text: error.message, err: true });
    dropSong(row.id);
    nav('/tananyag/dalok', { replace: true });
  };

  /* Tananyagba: a minta önálló tananyag lesz (groove → Groove-ok, fill → Fillek), a dalból kivágott hangjával:
     a gyakorló részlete (amit a diák is ismétel) a két sávból WAV-ként a „clips” tárhelyre kerül. */
  const toLibrary = async (k: string) => {
    if (!supabase) return;
    const p = model.patterns[k], r = model.practiceRange(k), name = model.pname(k);
    if (!p) return;
    if (!r) return setMsg({ text: pick('Ez a minta még egy ütemben sem szól: előbb tedd be a dalba (SONG fül), hogy legyen hozzá hang.', 'This pattern is not in any bar yet: place it in the song first (SONG tab) so it has audio.'), err: true });
    if (!engine) return setMsg({ text: pick('A sávok még töltődnek.', 'The tracks are still loading.'), err: true });
    const cat = p.type === 'fill' ? 'fillek' : 'grooveok';
    if (!(await askConfirm(pick('Tananyagba', 'To library'), {
      message: pick(
        `„${name}” a ${p.type === 'fill' ? 'Fillek' : 'Groove-ok'} közé kerül tananyagként, a dal ${r.from}–${r.to}. ütemének hangjával.`,
        `"${name}" goes to ${p.type === 'fill' ? 'Fills' : 'Grooves'} in the library, with the audio of bars ${r.from}–${r.to}.`,
      ),
      ok: pick('Mehet', 'Go ahead'),
    }))) return;
    if (!(await saveNow())) return;
    setMsg({ text: pick('hang kivágása és feltöltése…', 'cutting and uploading audio…') });
    const [t0, t1] = engine.timing.range(r.from, r.to);
    const audio = engine.exportRange(t0, t1), id = crypto.randomUUID();
    for (const [ch, blob] of Object.entries(audio)) {
      const { error } = await supabase.storage.from('clips').upload(`${id}/${ch.toLowerCase()}.wav`, blob, { contentType: 'audio/wav', upsert: true });
      if (error) return setMsg({ text: `${pick('Feltöltési hiba', 'Upload failed')}: ${error.message}`, err: true });
    }
    const bars = Array.from({ length: model.plen(k) }, (_, i) => {
      const h = p.hands?.slice(i * 4, i * 4 + 4);
      return { beats: p.beats.slice(i * 4, i * 4 + 4), ...(h && h.some((x) => /[RL]/.test(x)) ? { hands: h } : {}) };
    });
    const { error } = await supabase.from('library_items').insert({
      id, category: cat, title: name, subtitle: title, bpm: model.S.bpm, bars, note: '',
      clip: { path: id, song: row.id, from: r.from, to: r.to, duration: Math.round((t1 - t0) * 1000) / 1000, score: r.score },
    });
    if (error) return setMsg({ text: error.message, err: true });
    setMsg({ text: pick(`Bekerült a tananyagba: ${name} (${p.type === 'fill' ? 'Fillek' : 'Groove-ok'}, ${r.from}–${r.to}. ütem hangjával)`, `Added to the library: ${name} (${p.type === 'fill' ? 'Fills' : 'Grooves'}, with bars ${r.from}–${r.to})`) });
  };

  const practice = async () => {
    await saveNow();
    nav(songPath(row.id), { state: { back: `/tananyag/dalok/${encodeURIComponent(row.id)}/szerkesztes` } });
  };

  /* ---------- a vászon: kijelölés, vágólap, alsó panel, menük ---------- */
  const [sel, setSel] = useState<number[]>([]);
  const anchor = useRef(0);
  const clip = useRef<BarRef[] | null>(null);
  const [panel, setPanel] = useState<{ title: string; snap: string; bar?: number } | null>(null);
  const [barLoop, setBarLoop] = useState<number | null>(null);   // az alsó panel ütemének önálló lejátszása (loopban)
  const [menu, setMenu] = useState<{ x: number; y: number; sec?: number } | null>(null);
  const [palTab, setPalTab] = useState<'groove' | 'fill' | 'sec'>('groove');
  const sheetRef = useRef<HTMLDivElement>(null);
  const S = model.S;
  const irregular = useMemo(() => irregularBars(S.downbeats).length, [S]);
  const sorted = [...sel].sort((x, y) => x - y);

  const pickBar = (gi: number, e: ReactMouseEvent) => {
    setMenu(null);
    const grp = model.groupOf(gi);   // egy több ütemes groove egy egység: mindig az egész jelölődik ki
    if (e.shiftKey) {
      const ag = model.groupOf(anchor.current);
      const lo = Math.min(ag[0], grp[0]), hi = Math.max(ag[ag.length - 1], grp[grp.length - 1]);
      setSel(Array.from({ length: hi - lo + 1 }, (_, i) => lo + i));
    } else if (e.ctrlKey || e.metaKey || e.altKey) {
      setSel((cur) => (cur.includes(gi) ? cur.filter((x) => !grp.includes(x)) : [...cur, ...grp.filter((x) => !cur.includes(x))]));
      anchor.current = grp[0];
    } else {
      setSel(grp);
      anchor.current = grp[0];
      seekBar(gi + 1); // a lejátszás innen folytatódik (ha áll, innen indul)
    }
  };
  const openBar = (gi: number) => {
    const snap = model.snap();
    model.openBar(gi);
    setSel([gi]);
    anchor.current = gi;
    setMenu(null);
    setPanel({ title: `${gi + 1}. ${pick('ütem', 'bar')}`, snap, bar: gi });
    bump();
  };
  const openPattern = (k: string) => {
    const snap = model.snap();
    model.openPattern(k);
    setPanel({ title: model.pname(k), snap });
    bump();
  };
  const stopBarLoop = () => {
    const e = engRef.current;
    if (!e || barLoop === null) return;
    e.pause();
    e.setLoop(null);
    setBarLoop(null);
    setPlaying(false);
  };
  /** csak ez az egy ütem szól, körbe-körbe; újra megnyomva megáll */
  const playBar = (gi: number) => {
    const e = engRef.current;
    if (!e) return;
    if (barLoop === gi && e.playing && e.loop) return stopBarLoop();
    e.pause();
    const end = gi + 2 > model.S.downbeats.length ? e.duration : model.barStart(gi + 2);
    e.setLoop([model.barStart(gi + 1), end]);
    e.seek(model.barStart(gi + 1));
    e.play();
    setBarLoop(gi);
    setPlaying(true);
  };
  const closePanel = (ok: boolean) => {
    if (!panel) return;
    stopBarLoop();
    if (!ok) model.restoreSnap(panel.snap);
    setPanel(null);
    commit(() => {});
  };
  const copy = () => {
    if (!sorted.length) return;
    const refs = sorted.map((gi) => model.refAt(gi));
    // egyetlen ütem egy több ütemes mintából: a teljes mintát másolja (így beillesztve is minden ütemét elfoglalja)
    clip.current = refs.length === 1 ? model.wholeOf(refs[0]) : refs;
    setMsg({ text: pick(`másolva: ${clip.current.length} ütem`, `copied: ${clip.current.length} bars`) });
  };
  const paste = () => {
    if (!clip.current) return setMsg({ text: pick('A vágólap üres (Ctrl+C)', 'The clipboard is empty (Ctrl+C)'), err: true });
    if (!sorted.length) return;
    const c = clip.current;
    // ha kevesebb ütem van kijelölve, mint amennyi a vágólapon van: az egész vágólap bekerül az első kijelölt ütemtől
    // (a dal végéig); különben a kijelölést tölti ki, ismételve
    const targets = sorted.length < c.length
      ? Array.from({ length: Math.min(c.length, model.totalBars() - sorted[0]) }, (_, i) => sorted[0] + i)
      : sorted;
    commit(() => model.pasteRefs(targets, c));
    setSel(targets);
    setMsg({ text: pick(`beillesztve: ${targets.length} ütem`, `pasted: ${targets.length} bars`) });
  };
  const clear = () => sorted.length && commit(() => model.placeOn(sorted, null));
  const lineBreak = () => sorted.length && commit(() => model.toggleBreak(sorted[sorted.length - 1]));
  const saveAs = async (type: PatternType) => {
    if (!sorted.length) return;
    const name = await askText(type === 'fill' ? pick('Mentés fillként', 'Save as fill') : pick('Mentés groove-ként', 'Save as groove'), '', {
      label: type === 'fill' ? pick('A fill neve', 'Fill name') : pick('A groove neve', 'Groove name'),
    });
    if (!name) return;
    commit(() => model.saveAsElement(sorted, name, type));
    setPalTab(type);
    setMsg({ text: pick(`„${name}” bekerült a ${type === 'fill' ? 'fillek' : 'groove-ok'} közé`, `"${name}" added to the ${type === 'fill' ? 'fills' : 'grooves'}`) });
  };
  const newSection = async (gi: number, name?: string) => {
    const n = (name ?? (await askText(pick('Új szekció', 'New section'), 'VERSE', { label: pick('A szekció neve', 'Section name'), ok: pick('Létrehozás', 'Create') })))?.trim().toUpperCase();
    if (n) commit(() => model.addSectionAt(gi, n));
  };

  // billentyűk a vásznon (beviteli mezőben és nyitott panel mellett nem)
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement).tagName;
      if (/INPUT|SELECT|TEXTAREA/.test(tag)) return;
      if (ev.key === 'Escape') {
        if (menu) setMenu(null);
        else if (panel) closePanel(false);
        return;
      }
      if (panel) return;
      const ctrl = ev.ctrlKey || ev.metaKey, k = ev.key.toLowerCase();
      if (ctrl && k === 'c') { ev.preventDefault(); copy(); }
      else if (ctrl && k === 'v') { ev.preventDefault(); paste(); }
      else if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); clear(); }
      else if (ev.key === 'Enter') { ev.preventDefault(); lineBreak(); }
      else if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
        ev.preventDefault();
        const n = model.totalBars(), from = sorted.length ? (ev.key === 'ArrowRight' ? sorted[sorted.length - 1] : sorted[0]) : 0;
        const gi = Math.max(0, Math.min(n - 1, from + (ev.key === 'ArrowRight' ? 1 : -1)));
        setSel([gi]);
        anchor.current = gi;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // lejátszás közben a szóló ütem látszik a vásznon
  useEffect(() => {
    if (!playing || bar < 1) return;
    sheetRef.current?.querySelector(`[data-gi="${bar - 1}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [bar, playing]);

  /* ---------- húzás: a bal panelről (groove, fill, szekció) és a szekciójelölők ---------- */
  const onDrop = (gi: number | null, secIdx: number | null) => (e: ReactDragEvent) => {
    e.preventDefault();
    sheetRef.current?.querySelectorAll('.drop').forEach((x) => x.classList.remove('drop'));
    const data = e.dataTransfer.getData('text/plain');
    if (data.startsWith('pat:')) {
      const k = data.slice(4);
      if (secIdx !== null) return commit(() => model.fillSection(secIdx, k));
      if (gi === null) return;
      commit(() => model.placeOn(sel.includes(gi) ? sorted : [gi], k));
    } else if (data.startsWith('sec:') && gi !== null) newSection(gi, data.slice(4));
  };
  const onDragOver = (e: ReactDragEvent) => {
    e.preventDefault();
    sheetRef.current?.querySelectorAll('.drop').forEach((x) => x.classList.remove('drop'));
    (e.currentTarget as HTMLElement).classList.add('drop');
  };
  const pinDrag = useRef<{ i: number; moved: boolean; x: number; y: number } | null>(null);
  const barUnder = (x: number, y: number) => {
    const el = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-gi]');
    return el ? +el.dataset.gi! : null;
  };

  /* ---------- átméretezhető oldalpanelek (a bal elemlista és a jobb keverő), mint a Figmában ----------
     a széleik közti résen húzva; dupla katt = alapméret. A szélesség eszközönként megmarad. */
  const readW = (k: string, d: number) => {
    try {
      const v = +(localStorage.getItem(k) || 0);
      return v > 0 ? v : d;
    } catch {
      return d;
    }
  };
  const [leftW, setLeftW] = useState(() => readW('beathub.editorLeft', 280));
  const [rightW, setRightW] = useState(() => readW('beathub.editorRight', 230));
  const sideDrag = (side: 'left' | 'right') => (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const x0 = e.clientX, w0 = side === 'left' ? leftW : rightW;
    const [min, max] = side === 'left' ? [220, 520] : [180, 420];
    let w = w0;
    const move = (ev: PointerEvent) => {
      w = Math.round(Math.min(max, Math.max(min, w0 + (side === 'left' ? ev.clientX - x0 : x0 - ev.clientX))));
      (side === 'left' ? setLeftW : setRightW)(w);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.classList.remove('se-resizing');
      try {
        localStorage.setItem(side === 'left' ? 'beathub.editorLeft' : 'beathub.editorRight', String(w));
      } catch {
        /* privát ablak */
      }
    };
    document.body.classList.add('se-resizing');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const resetSide = (side: 'left' | 'right') => {
    (side === 'left' ? setLeftW : setRightW)(side === 'left' ? 280 : 230);
    try {
      localStorage.removeItem(side === 'left' ? 'beathub.editorLeft' : 'beathub.editorRight');
    } catch {
      /* privát ablak */
    }
  };

  /* ---------- nagyítható vászon ----------
     Ctrl + görgő (vagy két ujjas csípés a touchpaden): nagyítás a mutató körül · a ＋ / − / % gombok ·
     Ctrl + / Ctrl − / Ctrl 0 · üres helyen (vagy középső gombbal bárhol) húzva a vászon mozog.
     „fit” = a lap kitölti a vászon szélességét; ez követi az ablak méretét. A nagyítás eszközönként megmarad. */
  const canvasRef = useRef<HTMLElement>(null);
  const [zoom, setZoomState] = useState<number | 'fit'>(() => {
    try {
      const v = localStorage.getItem('beathub.editorZoom');
      return v && v !== 'fit' && +v > 0 ? +v : 'fit';
    } catch {
      return 'fit';
    }
  });
  const [canvasW, setCanvasW] = useState(1200);
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setCanvasW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fitZ = Math.min(1.25, Math.max(ZMIN, (canvasW - 36) / SHEET_W));
  const z = zoom === 'fit' ? fitZ : zoom;
  const zRef = useRef(z);
  zRef.current = z;
  /** új nagyítás; (cx, cy) = a vászon azon pontja (képernyő-koordináta), ami a helyén marad */
  const zoomTo = useCallback((next: number | 'fit', cx?: number, cy?: number) => {
    const el = canvasRef.current, old = zRef.current;
    const nz = next === 'fit' ? Math.min(1.25, Math.max(ZMIN, (el ? el.clientWidth - 36 : 1200) / SHEET_W)) : Math.min(ZMAX, Math.max(ZMIN, next));
    try {
      localStorage.setItem('beathub.editorZoom', String(next === 'fit' ? 'fit' : nz));
    } catch {
      /* privát ablak */
    }
    setZoomState(next === 'fit' ? 'fit' : nz);
    if (!el || nz === old) return;
    const r = el.getBoundingClientRect();
    const mx = (cx ?? r.left + r.width / 2) - r.left, my = (cy ?? r.top + r.height / 2) - r.top;
    const k = nz / old, left = (el.scrollLeft + mx) * k - mx, top = (el.scrollTop + my) * k - my;
    zRef.current = nz;
    requestAnimationFrame(() => el.scrollTo({ left, top }));
  }, []);
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomTo(zRef.current * Math.exp(-e.deltaY * 0.0022), e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomTo]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || /INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName)) return;
      if (e.key === '+' || e.key === '=') zoomTo(zRef.current * 1.2);
      else if (e.key === '-') zoomTo(zRef.current / 1.2);
      else if (e.key === '0') zoomTo('fit');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomTo]);
  // húzás: üres helyen bal gombbal, bárhol középső gombbal; kis mozgás = sima kattintás (kijelölés törlése)
  const pan = useRef<{ x: number; y: number; l: number; t: number; moved: boolean } | null>(null);
  const onCanvasDown = (e: React.PointerEvent<HTMLElement>) => {
    const t = e.target as HTMLElement, el = canvasRef.current;
    if (!el || !(e.button === 1 || (e.button === 0 && !t.closest('button, select, input, a, .se-zoom')))) return;
    if (e.button === 1) e.preventDefault();
    pan.current = { x: e.clientX, y: e.clientY, l: el.scrollLeft, t: el.scrollTop, moved: false };
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* a mutató már nincs lenyomva */
    }
  };
  const onCanvasMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = pan.current, el = canvasRef.current;
    if (!d || !el) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
    d.moved = true;
    el.classList.add('panning');
    el.scrollLeft = d.l - (e.clientX - d.x);
    el.scrollTop = d.t - (e.clientY - d.y);
  };
  const onCanvasUp = () => {
    const d = pan.current;
    pan.current = null;
    canvasRef.current?.classList.remove('panning');
    if (d && !d.moved) setSel([]);
  };

  const rows = model.rowsLayout();
  const sp = model.spans();
  const startOf = new Map(sp.map((x, i) => [x.from - 1, i]));
  const flat = model.flatBars();
  const nowBar = playing ? bar - 1 : -1;

  return (
    <div className="se" style={{ '--se-left': `${leftW}px`, '--se-right': `${rightW}px` } as React.CSSProperties}>
      <header className="se-top">
        <Link className="se-back" to={back} aria-label={pick('Vissza a dalokhoz', 'Back to songs')}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
        </Link>
        <button className="se-play" onClick={toggle} disabled={!engine} aria-label={playing ? pick('Szünet', 'Pause') : pick('Lejátszás', 'Play')}>
          {playing ? <svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z" /></svg> : <svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z" /></svg>}
        </button>
        <div className="se-title">
          <b>{title}{row.artist ? ` – ${row.artist}` : ''}</b>
          <div
            className="se-progress"
            onPointerDown={(ev) => {
              if (!engine) return;
              const el = ev.currentTarget;
              const seek = (x: number) => {
                const r = el.getBoundingClientRect();
                engine.seek(Math.min(1, Math.max(0, (x - r.left) / r.width)) * engine.duration);
              };
              el.setPointerCapture(ev.pointerId);
              seek(ev.clientX);
              el.onpointermove = (e) => seek(e.clientX);
              el.onpointerup = () => (el.onpointermove = null);
            }}
          >
            <div id="ed-progress" />
          </div>
          <small>
            <span id="ed-time">0:00</span> / {loadErr ? <span className="error-text">{loadErr}</span> : engine ? fmt(engine.duration) : pick('sávok betöltése…', 'loading tracks…')}
            {' · '}{S.bpm} BPM
            {irregular > 0 && <em title={pick('Ezekben az ütemekben a klikk rohan vagy lassul: TEMPÓ ÚJRA', 'The click races or drags in these bars: RECALC TEMPO')}> · ⚠ {irregular} {pick('gyanús ütem', 'suspicious bars')}</em>}
          </small>
        </div>
        <div className="se-bars">{pick('ÜTEM', 'BAR')} <b>{Math.max(bar, 1)}</b><span>/{model.totalBars()}</span></div>
        <div className="se-tools">
          <button className="se-tool" disabled={!model.canUndo()} onClick={() => { model.undo(); scheduleSave(); bump(); }} aria-label={pick('Vissza (Ctrl+Z)', 'Undo (Ctrl+Z)')} title="Ctrl+Z">↶</button>
          <button className="se-tool" disabled={!model.canRedo()} onClick={() => { model.redo(); scheduleSave(); bump(); }} aria-label={pick('Előre (Ctrl+Y)', 'Redo (Ctrl+Y)')} title="Ctrl+Y">↷</button>
          <button className="se-tool" onClick={() => void regrid()} title={pick('Ahol az ütemfelismerés félreütemezett, egyenletes ütemrácsot épít; a szekciók és a kotta idő szerint átkerülnek', 'Builds a steady bar grid where detection misplaced bars')}>{pick('TEMPÓ ÚJRA', 'RECALC TEMPO')}</button>
          <label className="se-tool se-check"><input type="checkbox" checked={published} onChange={() => void togglePublish()} />{pick('KÖZZÉTÉVE', 'PUBLISHED')}</label>
          <select className="se-tool se-folder" value={folder} onChange={(e) => void moveTo(e.target.value)} aria-label={pick('Mappa', 'Folder')}>
            <option value="">{pick('Nincs mappában', 'No folder')}</option>
            {folders.map((f) => <option key={f} value={f}>{f}</option>)}
            <option value="+">{pick('+ Új mappa…', '+ New folder…')}</option>
          </select>
          <button className="se-tool" onClick={() => void removeSong()}>{pick('TÖRLÉS', 'DELETE')}</button>
          <div className="se-save">
            <button onClick={() => void saveNow().then((ok) => ok && setMsg({ text: `${pick('mentve', 'saved')} · ${new Date().toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' })}` }))}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 4h11l3 3v13H5z" /><path d="M8 4v5h7V4M8 20v-6h8v6" /></svg>
              {pick('MENTÉS', 'SAVE')}
            </button>
            <small className={msg.err ? 'err' : ''}>{msg.text}</small>
          </div>
        </div>
        <div className="se-mode">
          <button className="on" aria-pressed="true">EDIT</button>
          <button onClick={() => void practice()}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></svg>
            PREVIEW
          </button>
        </div>
      </header>

      <div className="se-body">
        <div className="se-split left" onPointerDown={sideDrag('left')} onDoubleClick={() => resetSide('left')} role="separator" aria-orientation="vertical" aria-label={pick('A bal panel szélessége', 'Left panel width')} title={pick('Húzd: szélesebb / keskenyebb · dupla katt: alapméret', 'Drag to resize · double-click: default')} />
        <div className="se-split right" onPointerDown={sideDrag('right')} onDoubleClick={() => resetSide('right')} role="separator" aria-orientation="vertical" aria-label={pick('A keverő szélessége', 'Mixer width')} title={pick('Húzd: szélesebb / keskenyebb · dupla katt: alapméret', 'Drag to resize · double-click: default')} />
        <Palette
          model={model}
          tab={palTab}
          onTab={setPalTab}
          onEdit={openPattern}
          onLibrary={(k) => void toLibrary(k)}
          curSec={bar >= 1 ? model.blockOfBar(bar - 1) : -1}
          selSec={(() => {
            const i = sorted.length ? model.blockOfBar(sorted[0]) : -1, x = sp[i];
            return x && sorted.length === x.to - x.from + 1 && sorted[0] === x.from - 1 ? i : -1;
          })()}
          onSection={(si, shift) => {
            const x = sp[si];
            if (!x) return;
            sheetRef.current?.querySelector(`[data-gi="${x.from - 1}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
            if (shift) {
              setSel(Array.from({ length: x.to - x.from + 1 }, (_, i) => x.from - 1 + i));
              anchor.current = x.from - 1;
            } else {
              setSel([x.from - 1]);
              anchor.current = x.from - 1;
              seekBar(x.from);
            }
          }}
        />

        <div className="se-stage">
        <main
          className="se-canvas"
          ref={canvasRef}
          onPointerDown={onCanvasDown}
          onPointerMove={onCanvasMove}
          onPointerUp={onCanvasUp}
          onPointerCancel={onCanvasUp}
          onAuxClick={(e) => e.button === 1 && e.preventDefault()}
        >
          <div className="se-sheet" ref={sheetRef} style={{ zoom: z }}>
            <h1>{title}</h1>
            <p className="se-sub">{[row.artist, `${S.bpm} BPM`, `${model.totalBars()} ${pick('ütem', 'bars')}`].filter(Boolean).join(' · ')}</p>
            {rows.map((r) => {
              const si = startOf.get(r[0]);
              const blk = si !== undefined ? model.blocks[si] : null;
              return (
                <div key={r[0]} className={`se-row${blk ? ' sec' : ''}`}>
                  {blk && si !== undefined && (
                    <>
                      <span className="se-rule" aria-hidden="true" />
                      <button
                        className={`se-pin${blk.tacet ? ' tacet' : ''}`}
                        title={pick('Húzd egy ütemre: ott kezdődik a szekció · ráhúzott groove: az egész szekciót kitölti · jobb klikk: átnevezés, tacet, törlés', 'Drag onto a bar: the section starts there · drop a groove: fills the section · right-click: rename, tacet, delete')}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return;
                          try {
                            e.currentTarget.setPointerCapture(e.pointerId);
                          } catch {
                            /* a mutató már nincs lenyomva */
                          }
                          pinDrag.current = { i: si, moved: false, x: e.clientX, y: e.clientY };
                        }}
                        onPointerMove={(e) => {
                          const d = pinDrag.current;
                          if (!d) return;
                          if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
                          d.moved = true;
                          sheetRef.current?.querySelectorAll('.drop').forEach((x) => x.classList.remove('drop'));
                          const gi = barUnder(e.clientX, e.clientY);
                          if (gi !== null) sheetRef.current?.querySelector(`[data-gi="${gi}"]`)?.classList.add('drop');
                        }}
                        onPointerUp={(e) => {
                          const d = pinDrag.current;
                          pinDrag.current = null;
                          sheetRef.current?.querySelectorAll('.drop').forEach((x) => x.classList.remove('drop'));
                          if (!d) return;
                          if (!d.moved) {
                            if (e.shiftKey) {
                              setSel(Array.from({ length: sp[si].to - sp[si].from + 1 }, (_, i) => sp[si].from - 1 + i));
                              anchor.current = sp[si].from - 1;
                              return;
                            }
                            return seekBar(sp[si].from);
                          }
                          const gi = barUnder(e.clientX, e.clientY);
                          if (gi !== null && gi !== sp[si].from - 1) commit(() => model.moveSectionStart(si, gi));
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setMenu({ x: e.clientX, y: e.clientY, sec: si });
                        }}
                        onDragOver={onDragOver}
                        onDrop={onDrop(null, si)}
                      >
                        {blk.name}{blk.tacet ? ' · TACET' : ''}
                      </button>
                    </>
                  )}
                  {r.map((gi, ri) => {
                    const ref = flat[gi], ok = model.okRef(ref), p = ok ? model.patterns[keyOf(ref)!] : null;
                    // több ütemes groove egyben: közös keret, egy felirat a sor elején lévő részén
                    const grp = model.groupOf(gi, flat), inGrp = grp.length > 1;
                    const gFirst = inGrp && (gi === grp[0] || ri === 0), gLast = inGrp && (gi === grp[grp.length - 1] || ri === r.length - 1);
                    const showTag = !inGrp || gFirst;
                    const tag = !p || !showTag ? '' : p.draft ? pick('saját', 'own') : model.pname(ref);
                    const tagCls = !p ? '' : p.draft ? ' own' : p.type === 'fill' ? ' fill' : p.variantOf ? ' var' : '';
                    const tacet = model.blocks[model.blockOfBar(gi)]?.tacet;
                    return (
                      <button
                        key={gi}
                        data-gi={gi}
                        className={`se-bar${sel.includes(gi) ? ' sel' : ''}${gi === nowBar ? ' now' : ''}${tacet ? ' tacet' : ''}${inGrp ? ` grp${gFirst ? ' g-first' : ''}${gLast ? ' g-last' : ''}${p?.type === 'fill' ? ' g-fill' : ''}` : ''}`}
                        onClick={(e) => pickBar(gi, e)}
                        onDoubleClick={() => openBar(gi)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          if (!sel.includes(gi)) { setSel([gi]); anchor.current = gi; }
                          setMenu({ x: e.clientX, y: e.clientY });
                        }}
                        onDragOver={onDragOver}
                        onDragLeave={(e) => e.currentTarget.classList.remove('drop')}
                        onDrop={onDrop(gi, null)}
                        aria-label={`${gi + 1}. ${pick('ütem', 'bar')}${tag ? ` · ${tag}` : ''}`}
                      >
                        {tag && (
                          <span className={`se-tag${tagCls}${inGrp ? ' grp' : ''}`}>
                            {tag}
                            {inGrp ? ` · ${grp.length} ${pick('ütem', 'bars')}${gi !== grp[0] ? ` (${partOf(ref)}/${grp.length})` : ''}` : p && model.plen(keyOf(ref)) > 1 ? ` ${partOf(ref)}/${model.plen(keyOf(ref))}` : ''}
                          </span>
                        )}
                        <span className="se-notes" dangerouslySetInnerHTML={{ __html: barSvgCached(model.partBeats(ref), model.partHands(ref), gi + 1, model.isFillKey(ref)) }} />
                        {model.breaks.has(gi) && <span className="se-break" title={pick('Kézi sortörés (Enter)', 'Manual line break (Enter)')}>↵</span>}
                      </button>
                    );
                  })}
                  {Array.from({ length: Math.max(0, 4 - r.length) }, (_, i) => <span key={`f${i}`} className="se-bar ghost" aria-hidden="true" />)}
                </div>
              );
            })}
          <p className="se-keys">{pick('Kattintás: kijelölés, a lejátszás innen indul · Shift: tartomány · Ctrl + görgő: nagyítás · üres helyen húzva: mozgatás · Shift + katt a szekciójelölőre: az egész szekció · Ctrl: hozzáadás · dupla katt: szerkesztés · jobb klikk: menü · Ctrl+C / Ctrl+V · Enter: sortörés · Delete: ürítés · a szekciójelölőket húzd', 'Click: select, playback starts here · Shift: range · Ctrl + wheel: zoom · drag empty space: pan · Shift + click a section marker: the whole section · Ctrl: add · double-click: edit · right-click: menu · Ctrl+C / Ctrl+V · Enter: line break · Delete: clear · drag the section markers')}</p>
          </div>
        </main>
        <div className="se-zoom" role="group" aria-label={pick('Nagyítás', 'Zoom')}>
          <button onClick={() => zoomTo(z / 1.25)} aria-label={pick('Kicsinyítés (Ctrl −)', 'Zoom out (Ctrl −)')} title={pick('Kicsinyítés · Ctrl + görgő', 'Zoom out · Ctrl + wheel')}>−</button>
          <button className={`pct${zoom === 'fit' ? ' fit' : ''}`} onClick={() => zoomTo('fit')} title={pick('Laphoz igazítás (Ctrl 0)', 'Fit to width (Ctrl 0)')}>{Math.round(z * 100)}%</button>
          <button onClick={() => zoomTo(z * 1.25)} aria-label={pick('Nagyítás (Ctrl +)', 'Zoom in (Ctrl +)')} title={pick('Nagyítás · Ctrl + görgő', 'Zoom in · Ctrl + wheel')}>+</button>
        </div>
        </div>

        <aside className="se-mixer">
          <SongMixer engine={engine} variant="console" />
        </aside>
      </div>

      {panel && (
        <section className="se-panel" aria-label={pick('Ütem szerkesztése', 'Edit bar')}>
          <div className="se-panel-head">
            {panel.bar !== undefined && (
              <button
                className={`se-barplay${barLoop === panel.bar && playing && !!engine?.loop ? ' on' : ''}`}
                onClick={() => playBar(panel.bar!)}
                disabled={!engine}
                aria-label={barLoop === panel.bar && playing && !!engine?.loop ? pick('Az ütem megállítása', 'Stop this bar') : pick('Csak ez az ütem, ismételve', 'Loop this bar only')}
                title={pick('Csak ez az ütem, ismételve', 'Loop this bar only')}
              >
                {barLoop === panel.bar && playing && !!engine?.loop ? <svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z" /></svg> : <svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z" /></svg>}
              </button>
            )}
            <h2>{panel.title}</h2>
            <span>{model.tab === 'song' ? pick('Egy groove-os ütem átírva variáció lesz; a groove maga nem változik.', 'Editing a groove bar makes a variation; the groove itself stays.') : pick('Az elemet minden ütem játssza, ahol szerepel.', 'Every bar using this part changes.')}</span>
            <span className="sp" />
            <button className="se-round" onClick={() => closePanel(false)} aria-label={pick('Mégse (Esc)', 'Cancel (Esc)')}>✕</button>
            <button className="se-round ok" onClick={() => closePanel(true)} aria-label={pick('Kész', 'Done')}>✓</button>
          </div>
          <PatternEditor model={model} commit={commit} onLibrary={(k) => void toLibrary(k)} />
        </section>
      )}

      {menu && (
        <div className="se-menu" role="menu" style={{ left: Math.min(menu.x, window.innerWidth - 270), top: Math.min(menu.y, window.innerHeight - 380) }} onClick={() => setMenu(null)}>
          {menu.sec === undefined ? (
            <>
              <button className="main" onClick={() => saveAs('groove')}>{pick('Mentés groove-ként…', 'Save as groove…')}</button>
              <button className="main" onClick={() => saveAs('fill')}>{pick('Mentés fillként…', 'Save as fill…')}</button>
              <hr />
              <button onClick={() => sorted.length && openBar(sorted[0])}>{pick('Szerkesztés', 'Edit')}<small>{pick('dupla katt', 'double-click')}</small></button>
              <button onClick={copy}>{pick('Másolás', 'Copy')}<small>Ctrl+C</small></button>
              <button onClick={paste}>{pick('Beillesztés', 'Paste')}<small>Ctrl+V</small></button>
              <button onClick={clear}>{pick('Ürítés', 'Clear')}<small>Del</small></button>
              {sorted.length > 0 && model.okRef(model.refAt(sorted[0])) && !model.patterns[keyOf(model.refAt(sorted[0]))!].draft && (
                <button onClick={() => void toLibrary(model.baseOf(model.refAt(sorted[0]))!)}>{pick('Tananyagba (a dal hangjával)', 'To library (with the song audio)')}</button>
              )}
              <hr />
              <button onClick={lineBreak}>{pick('Sortörés utána', 'Line break after')}<small>Enter</small></button>
              <button onClick={() => sorted.length && newSection(sorted[0])}>{pick('Új szekció itt…', 'New section here…')}</button>
            </>
          ) : (
            <>
              <button onClick={async () => {
                const si = menu.sec!;
                const n = await askText(pick('Szekció átnevezése', 'Rename section'), model.blocks[si].name, { label: pick('A szekció neve', 'Section name') });
                if (n) commit(() => model.rename(si, n));
              }}>{pick('Átnevezés…', 'Rename…')}</button>
              <button onClick={() => commit(() => model.setTacet(menu.sec!, !model.blocks[menu.sec!].tacet))}>
                {model.blocks[menu.sec].tacet ? pick('Van benne dob (tacet ki)', 'Drums play (tacet off)') : pick('Tacet: nincs benne dob', 'Tacet: no drums')}
              </button>
              {model.blocks.length > 1 && (
                <button onClick={() => commit(() => model.mergeBlock(menu.sec!))}>{pick('Szekció törlése (összevonás az előzővel)', 'Delete section (merge with previous)')}</button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- bal panel: groove-ok, fillek, szekciójelölők */

function Palette({ model, tab, onTab, onEdit, onLibrary, curSec, selSec, onSection }: {
  model: EditorModel;
  tab: 'groove' | 'fill' | 'sec';
  onTab: (t: 'groove' | 'fill' | 'sec') => void;
  onEdit: (k: string) => void;
  onLibrary: (k: string) => void;
  curSec: number;
  selSec: number;
  onSection: (si: number, shift: boolean) => void;
}) {
  const { pick } = useI18n();
  const uses = model.useCount();
  const drag = (data: string) => (e: ReactDragEvent) => {
    e.dataTransfer.setData('text/plain', data);
    e.dataTransfer.effectAllowed = 'copy';
  };
  const card = (k: string, variant: boolean) => {
    const p = model.patterns[k];
    return (
      <div key={k} className={`se-el${p.type === 'fill' ? ' fill' : ''}${variant ? ' var' : ''}`} draggable onDragStart={drag(`pat:${k}`)}>
        <header>
          <span className="grip" aria-hidden="true">⋮⋮</span>
          <b>{variant ? `↳ ${p.name}` : p.name}</b>
          <small>{Math.ceil((uses[k] || 0) / model.plen(k))}×{model.plen(k) > 1 ? ` · ${model.plen(k)} ${pick('ütem', 'bars')}` : ''}</small>
          <button onClick={() => onEdit(k)} aria-label={`${pick('Szerkesztés', 'Edit')}: ${p.name}`} title={pick('Szerkesztés (minden helyén változik)', 'Edit (changes everywhere)')}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" aria-hidden="true"><path d="M4 20l1-5L16 4l4 4L9 19l-5 1z" /></svg>
          </button>
          <button onClick={() => onLibrary(k)} aria-label={`${pick('Tananyagba', 'To library')}: ${p.name}`} title={pick('Tananyagba, a dal hangjával', 'To library, with the song audio')}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z" /></svg>
          </button>
        </header>
        <span className="se-el-notes" dangerouslySetInnerHTML={{ __html: barSvgCached(p.beats.slice(0, 4), p.hands?.slice(0, 4) ?? null, '', p.type === 'fill') }} />
      </div>
    );
  };
  return (
    <aside className="se-palette">
      <nav className="se-tabs">
        {([['groove', pick('GROOVE-OK', 'GROOVES')], ['fill', pick('FILLEK', 'FILLS')], ['sec', pick('SZEKCIÓK', 'SECTIONS')]] as const).map(([t, label]) => (
          <button key={t} className={tab === t ? 'on' : ''} onClick={() => onTab(t)}>{label}</button>
        ))}
      </nav>
      <div className="se-pal-list">
        {tab === 'sec' ? (
          <>
            <p className="hint">{pick('Húzd egy ütemre: ott kezdődik a szekció. A második VERSE neve VERSE 2 lesz.', 'Drag onto a bar: the section starts there. A second VERSE becomes VERSE 2.')}</p>
            <div className="se-markers">
              {['INTRO', 'VERSE', 'PRE-CHORUS', 'REFRÉN', 'BRIDGE', 'OUTRO'].map((n) => (
                <span key={n} className="se-marker" draggable onDragStart={drag(`sec:${n}`)}>{n}</span>
              ))}
            </div>
            <h3 className="se-struct-h">{pick('A dal szerkezete', 'Song structure')}</h3>
            <ol className="se-struct">
              {model.spans().map((x, si) => {
                const b = model.blocks[si];
                return (
                  <li key={si}>
                    <button
                      className={`${si === curSec ? 'now' : ''}${si === selSec ? ' sel' : ''}${b?.tacet ? ' tacet' : ''}`}
                      onClick={(e) => onSection(si, e.shiftKey)}
                      title={pick('Kattintás: ugrás ide · Shift + katt: az egész szekció kijelölése', 'Click: jump here · Shift + click: select the whole section')}
                    >
                      <b>{b?.name}</b>
                      <span>{x.from}–{x.to}</span>
                      <small>{x.to - x.from + 1} {pick('ütem', 'bars')}{b?.tacet ? ' · TACET' : ''}</small>
                    </button>
                  </li>
                );
              })}
            </ol>
            <p className="hint">{pick('Saját név: jobb klikk egy ütemen → Új szekció itt. A kottán lévő jelölőket fel-le húzhatod; jobb klikkel átnevezheted, tacetre állíthatod vagy törölheted.', 'Own name: right-click a bar → New section here. Drag the markers on the sheet; right-click to rename, set tacet or delete.')}</p>
          </>
        ) : (
          <>
            <p className="hint">{pick('Húzd egy ütemre, a kijelölésre vagy egy szekciójelölőre (az egész szekciót kitölti).', 'Drag onto a bar, the selection or a section marker (fills the whole section).')}</p>
            {model.cores(tab).flatMap((c) => [card(c.key, false), ...c.variants.map((v) => card(v, true))])}
            {!model.cores(tab).length && <p className="hint">{pick(`Még nincs. Jobb klikk egy ütemen → „Mentés ${tab === 'fill' ? 'fillként' : 'groove-ként'}”.`, `None yet. Right-click a bar → "Save as ${tab}".`)}</p>}
          </>
        )}
      </div>
    </aside>
  );
}

/* ---------------------------------------------------------------- a mintaszerkesztő */

function PatternEditor({ model, commit, onLibrary }: { model: EditorModel; commit: (fn: () => void) => void; onLibrary: (k: string) => void }) {
  const { pick } = useI18n();
  const grid = useRef<HTMLDivElement>(null);
  const noteDrag = useRef<{ cell: HTMLElement; x: number; y: number; moved: boolean } | null>(null);
  /** jobb klikk egy hangon: a jelölés menüje (hangsúly, ghost, flam) */
  const [noteMenu, setNoteMenu] = useState<{ x: number; y: number; at: [number, number, string]; label: string } | null>(null);
  useEffect(() => {
    if (!noteMenu) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return;
      if (e.type === 'pointerdown' && (e.target as HTMLElement).closest?.('.se-menu')) return;
      setNoteMenu(null);
    };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', close, true);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', close, true);
      window.removeEventListener('scroll', close, true);
    };
  }, [noteMenu]);
  const k = model.editKey(), p = k ? model.patterns[k] : undefined;
  if (!k || !p) return null;
  const song = model.tab === 'song', L = model.plen(k);
  const cur = song ? partOf(model.selRef()) : 0;   // a kijelölt ütem a minta hányadik ütemét játssza
  const sp = model.spans()[model.shownBlock];
  const slots = p.beats.map(parseBeat), hands = model.handsOf(p);

  // a minta előnézete: két ütem egy sorban
  const preview: string[] = [];
  for (let b0 = 0; b0 < L; b0 += 2) {
    const n = Math.min(2, L - b0);
    const bars = Array.from({ length: n }, (_, i) => {
      const b = b0 + i, bts = p.beats.slice(b * 4, b * 4 + 4), h = p.hands?.slice(b * 4, b * 4 + 4);
      return Object.assign([...bts], h ? { hands: h } : {}) as Beats;
    });
    preview.push(rowSVG(bars, bars.map((_, i) => (L > 1 ? `${b0 + i + 1}.` : '')), 560 * n));
  }

  /* hangok: kattintás = hang be / ki · jobb klikk = hangsúly, ghost note, flam · egy hangot húzva másik cellára = áthelyezés
     (más hangszer, tag vagy ütem) · a rácson kívülre húzva = törlés */
  const cellAt = (x: number, y: number) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('.ed-grid .cell') ?? null;
  const clearMarks = () => {
    grid.current?.querySelectorAll('.drag-src,.drag-over,.drag-del').forEach((c) => c.classList.remove('drag-src', 'drag-over', 'drag-del'));
    document.body.style.cursor = '';
  };
  const pos = (el: HTMLElement): [number, number, string] => [+el.dataset.beat!, +el.dataset.slot!, el.dataset.ins!];

  return (
    <div className={`ed-pe${p.type === 'fill' ? ' fill' : ''}${p.variantOf ? ' variant' : ''}`}>
      <div className="ed-pe-head">
        {song && (
          <span className="ed-pe-label">
            {sp ? `${sp.from + model.selBar}. ${pick('ütem', 'bar')}` : ''}{L > 1 ? ` (${cur}/${L})` : ''}
            <small>{p.variantOf ? `${model.patterns[p.variantOf]?.name} ·` : model.pname(k)}</small>
          </span>
        )}
        {(!song || p.variantOf) && (
          <input value={p.name} placeholder={song ? pick('variáció neve', 'variation name') : pick('elem neve', 'part name')} onChange={(e) => commit(() => model.renamePattern(e.target.value))} aria-label={pick('Név', 'Name')} />
        )}
        {!song && (
          <span className="ed-lens" title={pick('a minta hossza ütemben', 'pattern length in bars')}>
            {LENS.map((n) => (
              <button key={n} className={n === L ? 'on' : ''} onClick={async () => {
                if (n < L && !(await askConfirm(pick(`„${model.pname(k)}” ${n} ütemes lesz`, `"${model.pname(k)}" becomes ${n} bar${n > 1 ? 's' : ''}`), {
                  message: pick(`A ${n + 1}–${L}. ütem kottája törlődik.`, `Bars ${n + 1}–${L} are deleted.`),
                  ok: pick('Rövidítés', 'Shorten'),
                  danger: true,
                }))) return;
                commit(() => model.setLen(k, n));
              }}>{n} {pick('ÜTEM', n === 1 ? 'BAR' : 'BARS')}</button>
            ))}
          </span>
        )}
        {song && p.variantOf && <button className="btn small" onClick={() => commit(() => model.toBase())} title={pick('Ez az ütem újra az alap elemet használja', 'This bar uses the core part again')}>{pick('VISSZA AZ ALAPRA', 'BACK TO CORE')}</button>}
        <button className="btn small" onClick={() => onLibrary(k)} title={pick('Önálló tananyag lesz (Groove-ok / Fillek), a dalból kivágott hangjával', 'Becomes a library item (Grooves / Fills) with its audio cut from the song')}>{pick('TANANYAGBA', 'TO LIBRARY')}</button>
        {!song && <button className="btn small" onClick={() => commit(() => model.duplicate())} title={pick('Új, önálló elem ennek a másolatából', 'A new, separate part copied from this one')}>{pick('MÁSOLAT', 'COPY')}</button>}
        {!song && (
          <button className="btn small" onClick={async () => {
            const { n, withVariants } = model.deleteCount();
            if (n && !(await askConfirm(pick(`Törlöd: „${model.pname(k)}”?`, `Delete "${model.pname(k)}"?`), {
              message: pick(`${n} ütemben szerepel${withVariants ? ' (a variációival együtt)' : ''}; ott szünet lesz helyette.`, `It is used in ${n} bars${withVariants ? ' (with its variations)' : ''}; they become rests.`),
              ok: pick('Törlés', 'Delete'),
              danger: true,
            }))) return;
            commit(() => model.deletePattern());
          }}>{pick('TÖRLÉS', 'DELETE')}</button>
        )}
      </div>
      <div className="ed-pe-preview" data-loop={song ? 1 : 0} data-part={song ? cur : 1} dangerouslySetInnerHTML={{ __html: preview.join('') }} />
      <div
        className="ed-grid"
        ref={grid}
        onPointerDown={(e) => {
          const c = (e.target as HTMLElement).closest<HTMLElement>('.cell');
          if (!c || e.button !== 0) return;
          e.preventDefault();
          grid.current?.setPointerCapture(e.pointerId);
          noteDrag.current = { cell: c, x: e.clientX, y: e.clientY, moved: false };
        }}
        onPointerMove={(e) => {
          const d = noteDrag.current;
          if (!d || !d.cell.classList.contains('on')) return;
          if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
          d.moved = true;
          clearMarks();
          d.cell.classList.add('drag-src');
          const t = cellAt(e.clientX, e.clientY);
          if (t && t !== d.cell) t.classList.add('drag-over');
          if (!t) d.cell.classList.add('drag-del');   // a rácson kívül: törlődik
          document.body.style.cursor = t ? 'grabbing' : 'no-drop';
        }}
        onPointerUp={(e) => {
          const d = noteDrag.current;
          noteDrag.current = null;
          clearMarks();
          if (!d) return;
          if (!d.moved) return commit(() => model.toggleCell(...pos(d.cell)));
          const t = cellAt(e.clientX, e.clientY);
          if (t === d.cell) return;
          commit(() => model.moveCell(pos(d.cell), t ? pos(t) : null));
        }}
        onPointerCancel={() => {
          noteDrag.current = null;
          clearMarks();
        }}
        onContextMenu={(e) => {
          const c = (e.target as HTMLElement).closest<HTMLElement>('.cell');
          if (!c) return;
          e.preventDefault();
          setNoteMenu({ x: e.clientX, y: e.clientY, at: pos(c), label: c.title });
        }}
      >
        {Array.from({ length: L }, (_, b) => {
          const beats = [0, 1, 2, 3].map((i) => b * 4 + i);
          return (
            <div key={b} className="ed-grid-bar">
              <i className="ed-grid-ph" aria-hidden="true" />
              {L > 1 && <div className={`gbar${b + 1 === cur ? ' cur' : ''}`}>{b + 1}. {pick('ÜTEM', 'BAR')}{b + 1 === cur ? pick(' · ez az ütem', ' · this bar') : ''}</div>}
              <span />
              {beats.map((bi) => (
                <select key={bi} value={slots[bi].length} onChange={(e) => commit(() => model.setSubdivision(bi, +e.target.value))} title={pick(`${(bi % 4) + 1}. negyed felosztása`, `subdivision of beat ${(bi % 4) + 1}`)}>
                  {SUBDIV.map(([n, name]) => <option key={n} value={n}>{(bi % 4) + 1}. · {name}</option>)}
                </select>
              ))}
              {INST.map(([ins, name]) => (
                <Row key={ins} label={name}>
                  {beats.map((bi) => (
                    <div key={bi} className="cells">
                      {slots[bi].map((m, si) => {
                        const mod = m.get(ins);
                        return (
                          <button
                            key={si}
                            className={`cell${mod === undefined ? '' : ' on'}${mod === '>' || mod === '~>' ? ' acc' : ''}${mod === 'g' ? ' ghost' : ''}${mod === '~' || mod === '~>' ? ' flam' : ''}`}
                            data-beat={bi} data-slot={si} data-ins={ins}
                            title={`${name} · ${b + 1}. ${pick('ütem', 'bar')} ${(bi % 4) + 1}. ${pick('negyed', 'beat')} ${si + 1}/${slots[bi].length}`}
                          >
                            {mod === '>' ? '>' : mod === 'g' ? '( )' : mod === '~' ? 'fl' : mod === '~>' ? 'fl >' : ''}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </Row>
              ))}
              <Row label={pick('KÉZREND', 'STICKING')} hands>
                {beats.map((bi) => (
                  <div key={bi} className="cells hands">
                    {hands[bi].map((x, si) => (
                      <div key={si} className="hand">
                        {(['R', 'L'] as const).map((side) => (
                          <button key={side} className={`hb${x === side ? ' on' : ''}`} onClick={() => commit(() => model.toggleHand(bi, si, side))} title={`${side === 'R' ? pick('jobb', 'right') : pick('bal', 'left')} · ${(bi % 4) + 1}. ${pick('negyed', 'beat')} ${si + 1}/${hands[bi].length}`}>
                            {side}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                ))}
              </Row>
            </div>
          );
        })}
      </div>
      {noteMenu && (() => {
        const [bi, si, ins] = noteMenu.at, cur = slots[bi]?.[si]?.get(ins);
        const opts: [Mark, string][] = [
          ['', pick('Sima hang', 'Plain note')],
          ['>', pick('Hangsúly', 'Accent')],
          ['g', pick('Ghost note', 'Ghost note')],
          ['~', pick('Flam', 'Flam')],
          ['~>', pick('Flam hangsúllyal', 'Accented flam')],
        ];
        const set = (m: Mark | null) => {
          setNoteMenu(null);
          commit(() => model.setMark(bi, si, ins, m));
        };
        return (
          <div className="se-menu" role="menu" style={{ left: Math.min(noteMenu.x, window.innerWidth - 270), top: Math.min(noteMenu.y, window.innerHeight - 290) }}>
            <p className="se-menu-head">{noteMenu.label}</p>
            {opts.map(([m, name]) => (
              <button key={m || 'plain'} role="menuitemradio" aria-checked={cur === m} className={cur === m ? 'main' : ''} onClick={() => set(m)}>
                {name}<small>{cur === m ? '✓' : m === '>' ? '>' : m === 'g' ? '( )' : m === '~' ? 'LR / RL' : ''}</small>
              </button>
            ))}
            {cur !== undefined && (
              <>
                <hr />
                <button onClick={() => set(null)}>{pick('Törlés', 'Delete')}</button>
              </>
            )}
          </div>
        );
      })()}
    </div>
  );
}

function Row({ label, hands, children }: { label: string; hands?: boolean; children: React.ReactNode }) {
  return (
    <>
      <span className={`lbl${hands ? ' hands-lbl' : ''}`}>{label}</span>
      {children}
    </>
  );
}

