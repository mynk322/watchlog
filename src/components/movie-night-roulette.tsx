"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { Bookmark, CalendarPlus, Dices, Lock, LockOpen, Plus, RotateCcw, Shuffle, Trash2, Trophy, X } from "lucide-react";
import { getTasteServerSnapshot, getTasteSnapshot, mergeTasteEntries, subscribeTaste } from "@/lib/discovery-store";
import type { TasteEntry } from "@/lib/discovery-types";
import {
  addEntries, customEntry, EMPTY_ROULETTE, filmHref, parseRoulette, randomIndex, randomSample, spinRotation, wedgePath,
  isTonight, resultShareUrl, tonightStart, watchlistEntries, ROULETTE_LIMIT, ROULETTE_MIN, ROULETTE_TITLE_LIMIT,
  type RouletteEntry, type RouletteLock, type RouletteResult, type RouletteState,
} from "@/lib/roulette";
import { getGhostServerSnapshot, getGhostSnapshot, subscribeGhost } from "@/lib/ghost-watchlist";
import { movieNightCalendar } from "@/lib/tonight-plan";
import { PendingLink as Link } from "./pending-link";
import { ShareButton } from "./share-button";
import "./roulette.css";

const KEY = "watchlog:roulette:v1";
const EVENT = "watchlog:roulette-changed";
const SPIN_MS = 4200;
const SURPRISE_SIZE = 6;
const COLORS = ["#b4233c", "#1f5f8b", "#7a4bb3", "#2f7452", "#a5541b", "#4a4f9c", "#8c2f6b", "#1d6f73", "#7d6212", "#5b6270", "#9a3b2e", "#3d6b1f"];

// Holds the wheel when storage is blocked or full.
const memory = new Map<string, string>();
const cached = new Map<string, { raw: string | null; state: RouletteState }>();
const keyFor = (scope?: string) => scope ? `${KEY}:account:${scope}` : KEY;

function snapshot(scope?: string) {
  const key = keyFor(scope);
  let raw = memory.get(key) ?? null;
  if (raw === null) try { raw = localStorage.getItem(key); } catch { /* Keep the in-memory wheel. */ }
  let hit = cached.get(key);
  if (!hit || hit.raw !== raw) cached.set(key, hit = { raw, state: parseRoulette(raw) });
  return hit.state;
}
const serverSnapshot = () => EMPTY_ROULETTE;
function subscribe(callback: () => void, scope?: string) {
  const storage = (e: StorageEvent) => { if (e.key === keyFor(scope) || e.key === null) { memory.delete(keyFor(scope)); callback(); } };
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", storage);
  return () => { window.removeEventListener(EVENT, callback); window.removeEventListener("storage", storage); };
}
function save(state: RouletteState, scope?: string) {
  const key = keyFor(scope);
  const raw = JSON.stringify(state);
  try { localStorage.setItem(key, raw); memory.delete(key); } catch { memory.set(key, raw); }
  window.dispatchEvent(new Event(EVENT));
}

function guestSnapshot() {
  try { return getGhostSnapshot(); } catch { return getGhostServerSnapshot(); }
}

function downloadReminder(lock: RouletteLock) {
  const [tmdbId, mediaType] = lock.pick.id.split(":");
  const film = mediaType === "MOVIE" || mediaType === "TV" ? { tmdbId: Number(tmdbId), mediaType: mediaType as "MOVIE" | "TV" } : {};
  const calendar = movieNightCalendar(lock, { title: lock.pick.title, ...film }, `${window.location.origin}/roulette`);
  const url = URL.createObjectURL(new Blob([calendar], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `watchlog-${lock.pick.title.replace(/[^a-z0-9]+/gi, "-").slice(0, 60)}.ics`;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const label = (title: string, max: number) => title.length > max ? `${title.slice(0, max - 1).trimEnd()}…` : title;

function ResultCard({ pick, eyebrow, detail, children }: { pick: RouletteEntry; eyebrow: ReactNode; detail?: string; children?: ReactNode }) {
  const href = filmHref(pick);
  return <div className="roulette-winner">
    {/* eslint-disable-next-line @next/next/no-img-element -- optional remote artwork, as elsewhere */}
    {pick.posterUrl && <img key={pick.id} src={pick.posterUrl} alt="" onError={e => { e.currentTarget.hidden = true; }}/>}
    <div>
      <p className="eyebrow">{eyebrow}</p>
      <h2>{pick.title}</h2>
      {pick.year && <p className="roulette-note">{pick.year}</p>}
      {detail && <p className="roulette-note">{detail}</p>}
      {href && <Link className="roulette-details" href={href}>Film details</Link>}
    </div>
    {children && <div className="roulette-actions">{children}</div>}
  </div>;
}

const share = (result: RouletteResult) => <ShareButton className="secondary-button" label="Share result" url={resultShareUrl(result)} title="Tonight’s movie night pick" text={`The wheel picked ${result.pick.title} for movie night.`}/>;
const modeName = (mode: RouletteResult["mode"]) => mode === "elimination" ? "Elimination Mode" : "One spin";

export function MovieNightRoulette({ catalog, account, storageScope, shared }: { catalog: RouletteEntry[]; account: TasteEntry[]; storageScope?: string; shared: RouletteResult | null }) {
  const store = useMemo(() => ({ subscribe: (callback: () => void) => subscribe(callback, storageScope), snapshot: () => snapshot(storageScope) }), [storageScope]);
  const state = useSyncExternalStore(store.subscribe, store.snapshot, serverSnapshot);
  const { entries, mode } = state;
  const lock = state.lock && isTonight(state.lock.startsAt) ? state.lock : undefined;
  const taste = useMemo(() => ({ subscribe: (callback: () => void) => subscribeTaste(callback, storageScope), snapshot: () => getTasteSnapshot(storageScope) }), [storageScope]);
  const local = useSyncExternalStore(taste.subscribe, taste.snapshot, getTasteServerSnapshot);
  const guest = useSyncExternalStore(subscribeGhost, guestSnapshot, getGhostServerSnapshot);
  const watchlist = useMemo(() => watchlistEntries(mergeTasteEntries([], account, local), storageScope ? [] : guest, catalog), [account, local, guest, catalog, storageScope]);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [lockNotice, setLockNotice] = useState("");
  const [out, setOut] = useState<string[]>([]);
  const [landed, setLanded] = useState<string | null>(null);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => { if (landed) resultRef.current?.scrollIntoView({ block: "nearest" }); }, [landed]);

  const elimination = mode === "elimination";
  const wheel = entries.filter(e => !out.includes(e.id));
  const picked = wheel.find(e => e.id === landed);
  const remaining = picked ? wheel.filter(e => e !== picked) : wheel;
  const winner = picked && (elimination ? remaining.length === 1 ? remaining[0] : null : picked);
  const result = winner ? { pick: winner, mode, finalists: entries.length } : null;
  const full = entries.length >= ROULETTE_LIMIT;
  const needle = query.trim().toLocaleLowerCase();
  const onWheel = new Set(entries.map(e => e.id));
  const unpicked = watchlist.filter(m => !onWheel.has(m.id));
  const matches = needle ? catalog.filter(m => !onWheel.has(m.id) && m.title.toLocaleLowerCase().includes(needle)).slice(0, 5) : [];

  function resetRound() {
    setOut([]);
    setLanded(null);
  }
  function update(next: RouletteState) {
    resetRound();
    save(next, storageScope);
  }
  function add(incoming: RouletteEntry[], nothingAdded: string) {
    const next = addEntries(entries, incoming);
    const added = next.length - entries.length;
    setNotice(added ? `Added ${added === 1 ? next[next.length - 1].title : `${added} films`} to the wheel.` : full ? `The wheel holds ${ROULETTE_LIMIT} films. Remove one first.` : nothingAdded);
    if (added) update({ ...state, entries: next });
    return added > 0;
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const entry = catalog.find(m => m.title.toLocaleLowerCase() === needle) ?? customEntry(query);
    if (entry && add([entry], "That one is already on the wheel.")) setQuery("");
  }
  function addFrom(pool: RouletteEntry[], size: number, nothingAdded: string) {
    const fresh = pool.filter(m => addEntries(entries, [m]).length > entries.length);
    add(randomSample(fresh, Math.min(size, ROULETTE_LIMIT - entries.length)), nothingAdded);
  }

  function spin(excluded: string[]) {
    const pool = entries.filter(e => !excluded.includes(e.id));
    if (spinning || lock || entries.length < ROULETTE_MIN || pool.length < 2) return;
    const index = randomIndex(pool.length);
    const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : SPIN_MS;
    setNotice("");
    setLockNotice("");
    setOut(excluded);
    setLanded(null);
    setSpinning(true);
    setRotation(current => spinRotation(current, index, pool.length, 0.15 + randomIndex(71) / 100));
    timer.current = setTimeout(() => { setSpinning(false); setLanded(pool[index].id); }, duration);
  }

  function lockPick(pick: RouletteResult) {
    const next = { ...pick, id: crypto.randomUUID(), startsAt: tonightStart().toISOString() };
    save({ ...state, lock: next }, storageScope);
    remind(next);
  }
  function remind(locked: RouletteLock) {
    try { downloadReminder(locked); setLockNotice("Locked for tonight. Open the downloaded .ics file to add the reminder to your calendar."); }
    catch { setLockNotice("Locked for tonight, but the calendar file couldn’t be created. Try downloading it again."); }
  }

  const eliminating = elimination && picked && !winner;
  const action = lock ? "Locked for tonight" : spinning ? "Spinning…" : elimination && winner ? "Start a new round" : eliminating ? "Spin the next round" : picked ? "Spin again" : elimination ? "Spin to eliminate" : "Spin the wheel";
  const press = () => spin(elimination && winner ? [] : eliminating ? [...out, picked.id] : out);
  const cannotSpin = spinning || !!lock || entries.length < ROULETTE_MIN || (elimination && winner ? entries : eliminating ? remaining : wheel).length < 2;
  const wedges = wheel.length;

  return <div className="roulette-page">
    <header className="roulette-intro">
      <p className="eyebrow">MOVIE NIGHT, DECIDED.</p>
      <h1>Spin wheel &amp; tie-breaker</h1>
      <p>Put {ROULETTE_MIN} to {ROULETTE_LIMIT} finalists on the wheel and let it settle the argument. No account needed.</p>
    </header>

    {shared && <section className="roulette-shared" aria-label="Shared result">
      <ResultCard pick={shared.pick} eyebrow="A shared movie night pick" detail={`${modeName(shared.mode)} · ${shared.finalists} finalists`}/>
    </section>}

    <section className="roulette-stage" aria-label="Spin wheel">
      <fieldset className="roulette-modes" disabled={spinning}>
        <legend className="sr-only">How should the wheel decide?</legend>
        {([["single", "One spin", "The wheel picks the film."], ["elimination", "Elimination Mode", "Each spin drops one film."]] as const).map(([value, name, hint]) =>
          <label key={value}><input type="radio" name="roulette-mode" value={value} checked={mode === value} onChange={() => update({ ...state, mode: value })}/><span><strong>{name}</strong><small>{hint}</small></span></label>)}
      </fieldset>

      <div className="roulette-wheel">
        <span className="roulette-pointer" aria-hidden="true"/>
        <svg viewBox="-102 -102 204 204" role="img" aria-label={wedges ? `Wheel with ${wedges} ${wedges === 1 ? "film" : "films"}: ${wheel.map(e => e.title).join(", ")}` : "Empty wheel"}>
          <g className="roulette-disc" style={{ transform: `rotate(${rotation}deg)`, transitionDuration: spinning ? `${SPIN_MS}ms` : "0ms" }}>
            {wedges < 2 ? <circle r="100" fill={wedges ? COLORS[0] : "var(--surface-elevated)"}/> : wheel.map((e, i) => <path key={e.id} d={wedgePath(i, wedges, 100)} fill={COLORS[i % COLORS.length]}/>)}
            {wheel.map((e, i) => <text key={e.id} transform={wedges < 2 ? undefined : `rotate(${(i + 0.5) * (360 / wedges) - 90})`} x={wedges < 2 ? 0 : 94} y={wedges < 2 ? -40 : 0} textAnchor={wedges < 2 ? "middle" : "end"}>{label(e.title, 15)}</text>)}
          </g>
          <circle className="roulette-hub" r="13"/>
        </svg>
      </div>

      <button type="button" className="primary-button roulette-spin" disabled={cannotSpin} onClick={press}>
        {lock ? <Lock size={18}/> : <Dices size={18}/>}{action}
      </button>
      {!lock && entries.length < ROULETTE_MIN && <p className="roulette-note">Add at least {ROULETTE_MIN} films to spin.</p>}

      <div ref={resultRef} className="roulette-result" role="status">
        {lock ? <ResultCard pick={lock.pick} eyebrow={<><Lock size={13}/> Tonight’s locked pick</>} detail={`${modeName(lock.mode)} · ${lock.finalists} finalists · ${new Date(lock.startsAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`}>
          <button type="button" className="primary-button" onClick={() => remind(lock)}><CalendarPlus size={16}/>Download .ics again</button>
          {share(lock)}
          <button type="button" className="secondary-button" onClick={() => { save({ entries, mode }, storageScope); setLockNotice("Unlocked."); }}><LockOpen size={15}/>Unlock</button>
        </ResultCard> : result ? <ResultCard pick={result.pick} eyebrow={<><Trophy size={13}/> Tonight you’re watching</>} detail={elimination && picked ? `Last one standing. ${picked.title} is out.` : undefined}>
          <button type="button" className="primary-button" onClick={() => lockPick(result)}><Lock size={16}/>Lock Tonight’s Pick + .ics Reminder</button>
          {share(result)}
        </ResultCard> : eliminating && <p className="roulette-out"><strong>{picked.title}</strong> is out. {remaining.length} films left.</p>}
      </div>
      <p className="roulette-note" aria-live="polite">{lockNotice}</p>
      <div className="roulette-round">
        {!lock && !elimination && picked && wheel.length >= ROULETTE_MIN && <button type="button" className="secondary-button" onClick={() => spin([...out, picked.id])}>Not that one, spin without it</button>}
        {!lock && (out.length > 0 || (elimination && picked)) && <button type="button" className="secondary-button" disabled={spinning} onClick={resetRound}><RotateCcw size={15}/>Put every film back</button>}
      </div>
    </section>

    <section className="roulette-panel" aria-labelledby="roulette-list-title">
      <div className="roulette-panel-head">
        <h2 id="roulette-list-title">Finalists <span>{entries.length}/{ROULETTE_LIMIT}</span></h2>
        {entries.length > 0 && <button type="button" className="roulette-clear" disabled={spinning} onClick={() => { update({ ...state, entries: [] }); setNotice("Wheel cleared."); }}><Trash2 size={14}/>Clear all</button>}
      </div>
      <form className="roulette-add" onSubmit={submit}>
        <label htmlFor="roulette-title">Add a film</label>
        <input id="roulette-title" value={query} maxLength={ROULETTE_TITLE_LIMIT} autoComplete="off" placeholder="Search or type any title" disabled={spinning} onChange={e => setQuery(e.target.value)}/>
        <button type="submit" className="secondary-button" disabled={spinning || !needle}><Plus size={15}/>Add</button>
      </form>
      {matches.length > 0 && <ul className="roulette-matches" aria-label="Matching films">
        {matches.map(m => <li key={m.id}><button type="button" disabled={spinning} onClick={() => { if (add([m], "That one is already on the wheel.")) setQuery(""); }}><Plus size={14}/><span>{m.title}{m.year ? ` (${m.year})` : ""}</span></button></li>)}
      </ul>}
      <div className="roulette-quick">
        <button type="button" className="secondary-button" disabled={spinning || full || !watchlist.length} onClick={() => addFrom(watchlist, ROULETTE_LIMIT, "Your watchlist is already on the wheel.")}><Bookmark size={15}/>Add my watchlist</button>
        <button type="button" className="secondary-button" disabled={spinning || full} onClick={() => addFrom(catalog, Math.max(1, SURPRISE_SIZE - entries.length), "No more surprise films to add.")}><Shuffle size={15}/>Surprise films</button>
      </div>
      {unpicked.length > 0 && <ul className="roulette-matches roulette-watchlist" aria-label="Pick finalists from your watchlist">
        {unpicked.map(m => <li key={m.id}><button type="button" disabled={spinning || full} onClick={() => add([m], "That one is already on the wheel.")}><Plus size={14}/><span>{m.title}{m.year ? ` (${m.year})` : ""}</span></button></li>)}
      </ul>}
      {!watchlist.length && <p className="roulette-note">Your watchlist is empty. <Link href="/swipe">Swipe to save films</Link>.</p>}
      <p className="roulette-note" aria-live="polite">{notice}</p>
      <ol className="roulette-list">
        {entries.map(e => <li key={e.id} className={out.includes(e.id) || (elimination && e.id === landed) ? "is-out" : undefined}>
          <span>{e.title}{e.year ? <small> {e.year}</small> : null}{(out.includes(e.id) || (elimination && e.id === landed)) && <small> · out this round</small>}</span>
          <button type="button" aria-label={`Remove ${e.title}`} disabled={spinning} onClick={() => update({ ...state, entries: entries.filter(x => x.id !== e.id) })}><X size={16}/></button>
        </li>)}
      </ol>
    </section>
  </div>;
}
