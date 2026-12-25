"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { Bookmark, Dices, Plus, RotateCcw, Shuffle, Trash2, Trophy, X } from "lucide-react";
import { getTasteServerSnapshot, getTasteSnapshot, mergeTasteEntries, subscribeTaste } from "@/lib/discovery-store";
import type { TasteEntry } from "@/lib/discovery-types";
import {
  addEntries, customEntry, EMPTY_ROULETTE, filmEntry, filmHref, parseRoulette, randomIndex, randomSample, spinRotation, wedgePath,
  ROULETTE_LIMIT, ROULETTE_TITLE_LIMIT, type RouletteEntry, type RouletteState,
} from "@/lib/roulette";
import { PendingLink as Link } from "./pending-link";
import "./roulette.css";

const KEY = "watchlog:roulette:v1";
const EVENT = "watchlog:roulette-changed";
const SPIN_MS = 4200;
const SURPRISE_SIZE = 6;
const COLORS = ["#b4233c", "#1f5f8b", "#7a4bb3", "#2f7452", "#a5541b", "#4a4f9c", "#8c2f6b", "#1d6f73", "#7d6212", "#5b6270", "#9a3b2e", "#3d6b1f"];

// Holds the wheel when storage is blocked or full.
let memory: string | null = null;
let cached: { raw: string | null; state: RouletteState } = { raw: null, state: EMPTY_ROULETTE };

function snapshot() {
  let raw = memory;
  if (raw === null) try { raw = localStorage.getItem(KEY); } catch { /* Keep the in-memory wheel. */ }
  if (raw !== cached.raw) cached = { raw, state: parseRoulette(raw) };
  return cached.state;
}
const serverSnapshot = () => EMPTY_ROULETTE;
function subscribe(callback: () => void) {
  const storage = (e: StorageEvent) => { if (e.key === KEY || e.key === null) { memory = null; callback(); } };
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", storage);
  return () => { window.removeEventListener(EVENT, callback); window.removeEventListener("storage", storage); };
}
function save(state: RouletteState) {
  const raw = JSON.stringify(state);
  try { localStorage.setItem(KEY, raw); memory = null; } catch { memory = raw; }
  window.dispatchEvent(new Event(EVENT));
}

const label = (title: string, max: number) => title.length > max ? `${title.slice(0, max - 1).trimEnd()}…` : title;

export function MovieNightRoulette({ catalog, account, storageScope }: { catalog: RouletteEntry[]; account: TasteEntry[]; storageScope?: string }) {
  const { entries, mode } = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const taste = useMemo(() => ({ subscribe: (callback: () => void) => subscribeTaste(callback, storageScope), snapshot: () => getTasteSnapshot(storageScope) }), [storageScope]);
  const local = useSyncExternalStore(taste.subscribe, taste.snapshot, getTasteServerSnapshot);
  const watchlist = useMemo(() => mergeTasteEntries([], account, local).filter(e => e.action === "save").map(e => filmEntry(e.movie)), [account, local]);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [out, setOut] = useState<string[]>([]);
  const [landed, setLanded] = useState<string | null>(null);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const result = useRef<HTMLDivElement>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => { if (landed) result.current?.scrollIntoView({ block: "nearest" }); }, [landed]);

  const knockout = mode === "knockout";
  const wheel = entries.filter(e => !out.includes(e.id));
  const picked = wheel.find(e => e.id === landed);
  const remaining = picked ? wheel.filter(e => e !== picked) : wheel;
  const winner = picked && (knockout ? remaining.length === 1 ? remaining[0] : null : picked);
  const full = entries.length >= ROULETTE_LIMIT;
  const needle = query.trim().toLocaleLowerCase();
  const onWheel = new Set(entries.map(e => e.id));
  const matches = needle ? catalog.filter(m => !onWheel.has(m.id) && m.title.toLocaleLowerCase().includes(needle)).slice(0, 5) : [];

  function resetRound() {
    setOut([]);
    setLanded(null);
  }
  function update(next: RouletteState) {
    resetRound();
    save(next);
  }
  function add(incoming: RouletteEntry[], nothingAdded: string) {
    const next = addEntries(entries, incoming);
    const added = next.length - entries.length;
    setNotice(added ? `Added ${added === 1 ? next[next.length - 1].title : `${added} films`} to the wheel.` : full ? `The wheel holds ${ROULETTE_LIMIT} films. Remove one first.` : nothingAdded);
    if (added) update({ mode, entries: next });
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
    if (spinning || pool.length < 2) return;
    const index = randomIndex(pool.length);
    const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : SPIN_MS;
    setNotice("");
    setOut(excluded);
    setLanded(null);
    setSpinning(true);
    setRotation(current => spinRotation(current, index, pool.length, 0.15 + randomIndex(71) / 100));
    timer.current = setTimeout(() => { setSpinning(false); setLanded(pool[index].id); }, duration);
  }

  const eliminating = knockout && picked && !winner;
  const action = spinning ? "Spinning…" : knockout && winner ? "Start a new round" : eliminating ? "Spin the next round" : picked ? "Spin again" : knockout ? "Spin to eliminate" : "Spin the wheel";
  const press = () => spin(winner && knockout ? [] : eliminating ? [...out, picked.id] : out);
  const wedges = wheel.length;

  return <div className="roulette-page">
    <header className="roulette-intro">
      <p className="eyebrow">MOVIE NIGHT, DECIDED.</p>
      <h1>Spin wheel &amp; tie-breaker</h1>
      <p>Put tonight’s contenders on the wheel and let it settle the argument. No account needed.</p>
    </header>

    <section className="roulette-stage" aria-label="Spin wheel">
      <fieldset className="roulette-modes" disabled={spinning}>
        <legend className="sr-only">How should the wheel decide?</legend>
        {([["single", "One spin", "The wheel picks the film."], ["knockout", "Knockout", "Each spin drops one film."]] as const).map(([value, name, hint]) =>
          <label key={value}><input type="radio" name="roulette-mode" value={value} checked={mode === value} onChange={() => update({ entries, mode: value })}/><span><strong>{name}</strong><small>{hint}</small></span></label>)}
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

      <button type="button" className="primary-button roulette-spin" disabled={spinning || (knockout && winner ? entries : eliminating ? remaining : wheel).length < 2} onClick={press}>
        <Dices size={18}/>{action}
      </button>
      {entries.length < 2 && <p className="roulette-note">Add at least two films to spin.</p>}

      <div ref={result} className="roulette-result" role="status">
        {winner ? <div className="roulette-winner">
          {/* eslint-disable-next-line @next/next/no-img-element -- optional remote artwork, as elsewhere */}
          {winner.posterUrl && <img src={winner.posterUrl} alt="" onError={e => { e.currentTarget.hidden = true; }}/>}
          <div>
            <p className="eyebrow"><Trophy size={13}/> Tonight you’re watching</p>
            <h2>{winner.title}</h2>
            {knockout && picked && <p className="roulette-note">Last one standing. {picked.title} is out.</p>}
            {winner.year && <p className="roulette-note">{winner.year}</p>}
            {filmHref(winner) && <Link className="roulette-details" href={filmHref(winner)!}>Film details</Link>}
          </div>
        </div> : eliminating && <p className="roulette-out"><strong>{picked.title}</strong> is out. {remaining.length} films left.</p>}
      </div>
      <div className="roulette-round">
        {!knockout && picked && wheel.length > 2 && <button type="button" className="secondary-button" onClick={() => spin([...out, picked.id])}>Not that one, spin without it</button>}
        {(out.length > 0 || (knockout && picked)) && <button type="button" className="secondary-button" disabled={spinning} onClick={resetRound}><RotateCcw size={15}/>Put every film back</button>}
      </div>
    </section>

    <section className="roulette-panel" aria-labelledby="roulette-list-title">
      <div className="roulette-panel-head">
        <h2 id="roulette-list-title">Contenders <span>{entries.length}/{ROULETTE_LIMIT}</span></h2>
        {entries.length > 0 && <button type="button" className="roulette-clear" disabled={spinning} onClick={() => { update({ mode, entries: [] }); setNotice("Wheel cleared."); }}><Trash2 size={14}/>Clear all</button>}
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
      {!watchlist.length && <p className="roulette-note">Your watchlist is empty. <Link href="/swipe">Swipe to save films</Link>.</p>}
      <p className="roulette-note" aria-live="polite">{notice}</p>
      <ol className="roulette-list">
        {entries.map(e => <li key={e.id} className={out.includes(e.id) || (knockout && e.id === landed) ? "is-out" : undefined}>
          <span>{e.title}{e.year ? <small> {e.year}</small> : null}{(out.includes(e.id) || (knockout && e.id === landed)) && <small> · out this round</small>}</span>
          <button type="button" aria-label={`Remove ${e.title}`} disabled={spinning} onClick={() => update({ mode, entries: entries.filter(x => x.id !== e.id) })}><X size={16}/></button>
        </li>)}
      </ol>
    </section>
  </div>;
}
