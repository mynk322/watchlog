"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowUpRight, Share2 } from "lucide-react";
import { getTasteServerSnapshot, getTasteSnapshot, mergeTasteEntries, subscribeTaste } from "@/lib/discovery-store";
import type { TasteEntry } from "@/lib/discovery-types";
import { useDiscoveryDay } from "@/lib/use-discovery-day";
import { buildWrapped, encodeWrappedToken, wrappedArchetype, wrappedHours, wrappedMonths, wrappedPeriodLabel, wrappedUrl, type WrappedStory } from "@/lib/wrapped";
import { MovieArt } from "./movie-art";
import "./cinema-wrapped.css";

const subscribeNothing = () => () => {};

function StoryCard({ story }: { story: WrappedStory }) {
  const hours = wrappedHours(story);
  return <article className="wrapped-card" aria-labelledby="wrapped-card-title">
    <div className="wrapped-card-top"><strong>watchlog.</strong><span>{wrappedPeriodLabel(story.period)}</span></div>
    <p className="wrapped-kicker">Cinema Wrapped</p>
    <h2 id="wrapped-card-title">{wrappedArchetype(story)}</h2>
    <dl className="wrapped-numbers">
      <div><dt>{story.count === 1 ? "film watched" : "films watched"}</dt><dd>{story.count}</dd></div>
      {hours && <div><dt>{hours === "1" ? "hour" : "hours"} of film</dt><dd>{hours}</dd></div>}
      <div><dt>loved or liked</dt><dd>{story.loved}</dd></div>
    </dl>
    {!!story.genres.length && <><h3>Top genres</h3><ol className="wrapped-genres">{story.genres.map(genre => <li key={genre.name}><span>{genre.name}</span><span>{genre.count} {genre.count === 1 ? "film" : "films"}</span><i aria-hidden="true" style={{ width: `${100 * genre.count / story.count}%` }}/></li>)}</ol></>}
    {!!story.films.length && <><h3>Standout films</h3><ol className="wrapped-films">{story.films.map(film => <li key={film.tmdbId}><div className="wrapped-poster"><MovieArt movie={{ ...film, mediaType: "MOVIE", backdropUrl: null, overview: "", genres: [], runtime: null, voteAverage: 0 }}/></div><strong>{film.title}</strong><span>{film.releaseYear}</span></li>)}</ol></>}
    <p className="wrapped-signoff">watchlog.mynk322.in/wrapped</p>
  </article>;
}

function ShareStory({ story }: { story: WrappedStory }) {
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
    <button className="primary-button" onClick={share}><Share2 size={17}/>Share my story</button>
    <p className="wrapped-note" role="status">{status}</p>
    {manual && <textarea readOnly rows={4} value={url} aria-label="Story link to copy" onFocus={event => event.currentTarget.select()} autoFocus/>}
    <p className="wrapped-note">The link carries this card’s totals, genres and films. No notes or account details. Anyone with the link can see it.</p>
  </div>;
}

interface Props { shared: WrappedStory | null; brokenLink: boolean; initialDay: string; account: TasteEntry[]; accountUnavailable: boolean; storageScope?: string }

export function CinemaWrapped({ shared, brokenLink, initialDay, account, accountUnavailable, storageScope }: Props) {
  const { day } = useDiscoveryDay(initialDay);
  const store = useMemo(() => ({ subscribe: (callback: () => void) => subscribeTaste(callback, storageScope), snapshot: () => getTasteSnapshot(storageScope) }), [storageScope]);
  const local = useSyncExternalStore(store.subscribe, store.snapshot, getTasteServerSnapshot);
  // Device history is unknown during server rendering; don't flash an empty story.
  const ready = useSyncExternalStore(subscribeNothing, () => true, () => false);
  const entries = useMemo(() => mergeTasteEntries([], account, local), [account, local]);
  const [view, setView] = useState<"month" | "all">("month");
  const [chosenMonth, setMonth] = useState("");
  const months = wrappedMonths(entries, day);
  const month = months.includes(chosenMonth) ? chosenMonth : months[0];
  const story = shared ?? buildWrapped(entries, view === "all" ? "all" : month);

  return <div className="discovery-workspace wrapped-page">
    <header className="wrapped-heading">
      <p className="eyebrow">{shared ? "Shared with you" : "Your story so far"}</p>
      <h1>Cinema <em>Wrapped.</em></h1>
      <p>{shared ? "A friend’s time at the movies. Yours is waiting too." : "Your month, or everything you’ve watched, on one card."}</p>
    </header>
    {shared ? <><StoryCard story={shared}/><div className="wrapped-share"><Link className="primary-button" href="/wrapped">Make my own <ArrowUpRight size={17}/></Link><p className="wrapped-note">No signup needed.</p></div></> : <>
      {brokenLink && <p className="wrapped-alert" role="alert">That story link is incomplete. Ask for a fresh one, or see your own below.</p>}
      {accountUnavailable && <p className="wrapped-alert" role="alert">Your account library couldn’t be loaded, so this story uses only this device’s history.</p>}
      <div className="wrapped-controls">
        <div role="group" aria-label="Story period">{(["month", "all"] as const).map(value => <button key={value} aria-pressed={view === value} onClick={() => setView(value)}>{value === "month" ? "Monthly" : "All-time"}</button>)}</div>
        {view === "month" && <select aria-label="Month" value={month} onChange={event => setMonth(event.target.value)}>{months.map(value => <option key={value} value={value}>{wrappedPeriodLabel(value)}</option>)}</select>}
      </div>
      {!ready ? <p className="wrapped-note" role="status">Gathering your films…</p> : story.count ? <><StoryCard key={story.period} story={story}/><ShareStory key={`share-${story.period}`} story={story}/></> : <div className="empty-state"><h2>{view === "month" ? `Nothing logged for ${wrappedPeriodLabel(month)} yet.` : "Your story starts with one film."}</h2><p>{view === "month" ? "Tap Loved, Liked or Meh on a film you watch and it lands here." : "Tell us about films you’ve seen and your story appears."}</p><Link className="primary-button" href="/swipe">Rate films I’ve seen</Link></div>}
      <p className="wrapped-note">Films only; skips don’t count. Monthly uses diary dates (UTC). All-time also includes films you rated or marked seen.</p>
    </>}
  </div>;
}
