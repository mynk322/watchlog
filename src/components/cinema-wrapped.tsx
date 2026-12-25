"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronLeft, ChevronRight, Share2 } from "lucide-react";
import { getTasteServerSnapshot, getTasteSnapshot, mergeTasteEntries, subscribeTaste } from "@/lib/discovery-store";
import type { TasteEntry } from "@/lib/discovery-types";
import { useDiscoveryDay } from "@/lib/use-discovery-day";
import { buildWrapped, completeStoredDirectors, encodeWrappedToken, wrappedArchetype, wrappedDirectorLookups, wrappedHours, wrappedMonths, wrappedPeriodLabel, wrappedUrl, withKnownRuntimes, withStoredDirectors, type WrappedDirectors, type WrappedStory } from "@/lib/wrapped";
import { MovieArt } from "./movie-art";
import "./cinema-wrapped.css";

const subscribeNothing = () => () => {};

const films = (count: number) => `${count} ${count === 1 ? "film" : "films"}`;

function storySlides(story: WrappedStory, directorPending: boolean): { name: string; body: ReactNode }[] {
  const hours = wrappedHours(story);
  const genre = story.genres[0];
  return [
    { name: "Films watched and swiped", body: <>
      <p className="wrapped-kicker">Films watched</p>
      <h2 className="wrapped-giant">{story.count}</h2>
      <p className="wrapped-lede">{story.count === 1 ? "film watched" : "films watched"}</p>
      <dl className="wrapped-numbers">
        <div><dt>{story.swiped === 1 ? "film" : "films"} swiped or rated</dt><dd>{story.swiped}</dd></div>
        {hours && <div><dt>{hours === "1" ? "hour" : "hours"} of film</dt><dd>{hours}</dd></div>}
        <div><dt>loved or liked</dt><dd>{story.loved}</dd></div>
      </dl>
    </> },
    { name: "Top genre and decade", body: <>
      <p className="wrapped-kicker">Top genre</p>
      <h2>{genre?.name ?? "Still a mystery"}</h2>
      {story.genres.length ? <ol className="wrapped-genres">{story.genres.map(item => <li key={item.name}><span>{item.name}</span><span>{films(item.count)}</span><i aria-hidden="true" style={{ width: `${100 * item.count / story.count}%` }}/></li>)}</ol> : <p className="wrapped-lede">Watch a film to reveal your top genre.</p>}
      <h3>Top decade</h3>
      <p className="wrapped-big">{story.decade ? `The ${story.decade.start}s` : "Not known yet"}</p>
      {story.decade && <p className="wrapped-lede">{films(story.decade.count)} from this decade</p>}
    </> },
    { name: "Most-loved director", body: <>
      <p className="wrapped-kicker">Most-loved director</p>
      <h2>{directorPending ? "Checking the credits…" : story.director?.name ?? "Not found yet"}</h2>
      <p className="wrapped-lede">{directorPending ? "One moment." : story.director ? `${films(story.director.count)} you loved or liked` : "Love or like a film and its director can take this spot."}</p>
    </> },
    { name: "Signature taste archetype", body: <>
      <p className="wrapped-kicker">Your signature taste</p>
      <h2>{wrappedArchetype(story)}</h2>
      <p className="wrapped-lede">{genre ? `${genre.name} led the way.` : "Every great taste starts somewhere."}</p>
      {!!story.films.length && <><h3>Standout films</h3><ol className="wrapped-films">{story.films.map(film => <li key={film.tmdbId}><div className="wrapped-poster"><MovieArt movie={{ ...film, mediaType: "MOVIE", backdropUrl: null, overview: "", genres: [], runtime: null, voteAverage: 0 }}/></div><strong>{film.title}</strong><span>{film.releaseYear}</span></li>)}</ol></>}
      <p className="wrapped-signoff">watchlog.mynk322.in/wrapped</p>
    </> },
  ];
}

function StoryDeck({ story, directorPending = false }: { story: WrappedStory; directorPending?: boolean }) {
  const [index, setIndex] = useState(0);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const slides = storySlides(story, directorPending);
  const last = slides.length - 1;
  const move = (step: number) => setIndex(current => Math.min(last, Math.max(0, current + step)));

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || (event.target instanceof Element && event.target.closest("input, select, textarea"))) return;
      const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (!step) return;
      event.preventDefault();
      setIndex(current => Math.min(last, Math.max(0, current + step)));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [last]);

  return <section className="wrapped-card" aria-roledescription="carousel" aria-label="Cinema Wrapped story"
    onTouchStart={event => { touch.current = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null; }}
    onTouchEnd={event => {
      const start = touch.current;
      touch.current = null;
      if (!start) return;
      const x = event.changedTouches[0].clientX - start.x;
      const y = event.changedTouches[0].clientY - start.y;
      if (Math.abs(x) > 40 && Math.abs(x) > Math.abs(y)) move(x < 0 ? 1 : -1);
    }}>
    <div className="wrapped-progress">{slides.map((slide, position) => <button key={slide.name} data-seen={position <= index} aria-current={position === index ? "step" : undefined} aria-label={`Slide ${position + 1}: ${slide.name}`} onClick={() => setIndex(position)}><span/></button>)}</div>
    <div className="wrapped-card-top"><strong>watchlog.</strong><span>{wrappedPeriodLabel(story.period)}</span></div>
    <div className="wrapped-slides" aria-live="polite">{slides.map((slide, position) => <div key={slide.name} className="wrapped-slide" role="group" aria-roledescription="slide" aria-label={`${position + 1} of ${slides.length}: ${slide.name}`} data-active={position === index}>{slide.body}</div>)}</div>
    <div className="wrapped-nav">
      <button aria-label="Previous slide" disabled={index === 0} onClick={() => move(-1)}><ChevronLeft size={20}/></button>
      <span>{index + 1} / {slides.length}</span>
      <button aria-label="Next slide" disabled={index === last} onClick={() => move(1)}><ChevronRight size={20}/></button>
    </div>
  </section>;
}

/** Looks up directors for loved films outside the bundled catalog; failures are kept so they aren't retried. */
function useDirectors(entries: TasteEntry[], period: string, stored: WrappedDirectors, enabled: boolean) {
  const [directors, setDirectors] = useState(() => completeStoredDirectors(stored));
  const wanted = enabled ? wrappedDirectorLookups(entries, period, directors).join(",") : "";
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    async function load() {
      const ids = wanted.split(",").map(Number);
      const found: WrappedDirectors = {};
      for (let start = 0; start < ids.length; start += 20) {
        const batch = ids.slice(start, start + 20);
        let result: Record<string, string[]> = {};
        try {
          const response = await fetch(`/api/discovery/directors?ids=${batch.join(",")}`, { signal: AbortSignal.timeout(6000) });
          if (response.ok) result = (await response.json()).directors ?? {};
        } catch { /* The story still works without these credits. */ }
        for (const id of batch) found[id] = result[id] ?? null;
      }
      if (!cancelled) setDirectors(current => ({ ...current, ...found }));
    }
    void load();
    return () => { cancelled = true; };
  }, [wanted]);
  return { directors, pending: !!wanted };
}

function ShareStory({ story, disabled }: { story: WrappedStory; disabled: boolean }) {
  const [status, setStatus] = useState("");
  const [manual, setManual] = useState(false);
  const token = encodeWrappedToken(story);
  if (!token) return null;
  const url = wrappedUrl(token);
  async function share() {
    setStatus(""); setManual(false);
    if (navigator.share) {
      try { await navigator.share({ title: `My ${wrappedPeriodLabel(story.period)} Cinema Wrapped`, url }); return; }
      catch (error) { if (error instanceof DOMException && error.name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(url); setStatus("Link copied. Send your story to a friend."); }
    catch { setManual(true); setStatus("Select and copy your link below."); }
  }
  return <div className="wrapped-share">
    <button className="primary-button" onClick={share} disabled={disabled}><Share2 size={17}/>Share my story</button>
    <p className="wrapped-note" role="status">{status}</p>
    {manual && <textarea readOnly rows={4} value={url} aria-label="Story link to copy" onFocus={event => event.currentTarget.select()} autoFocus/>}
    <p className="wrapped-note">The link carries this story’s totals, genres, decade, director and films. No notes or account details. Anyone with the link can see it.</p>
  </div>;
}

interface Props { shared: WrappedStory | null; brokenLink: boolean; initialDay: string; account: TasteEntry[]; accountDirectors: WrappedDirectors; accountUnavailable: boolean; storageScope?: string }

export function CinemaWrapped({ shared, brokenLink, initialDay, account, accountDirectors, accountUnavailable, storageScope }: Props) {
  const { day } = useDiscoveryDay(initialDay);
  const store = useMemo(() => ({ subscribe: (callback: () => void) => subscribeTaste(callback, storageScope), snapshot: () => getTasteSnapshot(storageScope) }), [storageScope]);
  const local = useSyncExternalStore(store.subscribe, store.snapshot, getTasteServerSnapshot);
  // Device history is unknown during server rendering; don't flash an empty story.
  const ready = useSyncExternalStore(subscribeNothing, () => true, () => false);
  const entries = useMemo(() => withKnownRuntimes(mergeTasteEntries([], account, local), account), [account, local]);
  const [view, setView] = useState<"month" | "all">("month");
  const [chosenMonth, setMonth] = useState("");
  const months = wrappedMonths(entries, day);
  const month = months.includes(chosenMonth) ? chosenMonth : months[0];
  const period = view === "all" ? "all" : month;
  const { directors, pending } = useDirectors(entries, period, accountDirectors, ready && !shared);
  const story = shared ?? buildWrapped(entries, period, withStoredDirectors(directors, accountDirectors));
  const lookupFailed = !shared && !pending && entries.some(entry => directors[entry.movie.tmdbId] === null);

  return <div className="discovery-workspace wrapped-page">
    <header className="wrapped-heading">
      <p className="eyebrow">{shared ? "Shared with you" : "Your story so far"}</p>
      <h1>Cinema <em>Wrapped.</em></h1>
      <p>{shared ? "A friend’s time at the movies. Yours is waiting too." : "Your month, or everything you’ve watched, in four slides."}</p>
    </header>
    {shared ? <><StoryDeck story={shared}/><div className="wrapped-share"><Link className="primary-button" href="/wrapped">Make my own <ArrowUpRight size={17}/></Link><p className="wrapped-note">No signup needed.</p></div></> : <>
      {brokenLink && <p className="wrapped-alert" role="alert">That story link is incomplete. Ask for a fresh one, or see your own below.</p>}
      {accountUnavailable && <p className="wrapped-alert" role="alert">Your account library couldn’t be loaded, so this story uses only this device’s history.</p>}
      <div className="wrapped-controls">
        <div role="group" aria-label="Story period">{(["month", "all"] as const).map(value => <button key={value} aria-pressed={view === value} onClick={() => setView(value)}>{value === "month" ? "Monthly" : "All-time"}</button>)}</div>
        {view === "month" && <select aria-label="Month" value={month} onChange={event => setMonth(event.target.value)}>{months.map(value => <option key={value} value={value}>{wrappedPeriodLabel(value)}</option>)}</select>}
      </div>
      {!ready ? <p className="wrapped-note" role="status">Gathering your films…</p> : story.swiped ? <><StoryDeck key={story.period} story={story} directorPending={pending}/>{lookupFailed && <p className="wrapped-note">Some directors couldn’t be looked up, so the director slide may be incomplete.</p>}<ShareStory key={`share-${story.period}`} story={story} disabled={pending}/></> : <div className="empty-state"><h2>{view === "month" ? `Nothing logged for ${wrappedPeriodLabel(month)} yet.` : "Your story starts with one film."}</h2><p>{view === "month" ? "Tap Loved, Liked or Meh on a film you watch and it lands here." : "Tell us about films you’ve seen and your story appears."}</p><Link className="primary-button" href="/swipe">Rate films I’ve seen</Link></div>}
      <p className="wrapped-note">Films only. Monthly counts watches by diary date and swipes by the day you made them (UTC). All-time also counts films you rated or marked seen as watched.</p>
    </>}
  </div>;
}
