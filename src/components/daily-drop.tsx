"use client";

import { PendingLink as Link } from "./pending-link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ArrowRight, Bookmark, Check, Heart, Sparkles } from "lucide-react";
import { createDailyDrop, dropStreak, ensureDailyDrop, getDailyDrop, getDailyDropServer, isDailyPickEligible, subscribeDailyDrop, tasteMilestone } from "@/lib/daily-drop";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import { buildTasteMatch } from "@/lib/taste-match";
import { MovieArt } from "./movie-art";
import { TasteMatchNote } from "./taste-match-note";
import "./daily-drop.css";

export function DailyDrop({ day, confirmed, ranked, catalog, entries, storageScope, ready, busy, hasShelf = true, onDetails, onSave, onSimilar }: {
  day: string; confirmed: boolean; ranked: DiscoveryMovie[]; catalog: DiscoveryMovie[]; entries: TasteEntry[]; storageScope?: string; ready: boolean; busy: boolean; hasShelf?: boolean;
  onDetails: (movie: DiscoveryMovie) => void; onSave: (movie: DiscoveryMovie) => void; onSimilar: (movie: DiscoveryMovie) => void;
}) {
  const store = useMemo(() => ({ subscribe: (callback: () => void) => subscribeDailyDrop(callback, storageScope), snapshot: () => getDailyDrop(storageScope) }), [storageScope]);
  const stored = useSyncExternalStore(store.subscribe, store.snapshot, getDailyDropServer);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    if (!ready || !confirmed) return;
    // Wait until browser taste has hydrated before freezing the day's picks.
    const remember = () => {
      if (document.visibilityState !== "visible") return;
      try { ensureDailyDrop(day, ranked, storageScope, catalog); setUnavailable(false); }
      catch { setUnavailable(true); }
    };
    const timer = setTimeout(remember, 0);
    return () => clearTimeout(timer);
  }, [day, confirmed, ranked, catalog, storageScope, ready, stored]);
  const drop = stored?.day === day ? stored : null;
  // Do not offer provisional picks that a save could change before the first
  // clock confirmation freezes this day's snapshot. Keep newer cached drops.
  const frozen = stored && stored.day >= day && stored.picks.every(movie => isDailyPickEligible(movie, stored.day)) ? stored : null;
  const picks = (frozen ?? (confirmed && unavailable ? createDailyDrop(stored, day, ranked, catalog) : null))?.picks ?? [];
  const waiting = !frozen && !unavailable;
  const streak = dropStreak(drop?.days ?? [], day);
  const loves = new Set(entries.filter(e => e.action === "love").map(e => movieKey(e.movie))).size;
  const rated = new Set(entries.filter(e => e.action === "love" || e.action === "dislike").map(e => movieKey(e.movie))).size;
  const milestone = tasteMilestone(loves);
  const date = new Date(`${day}T00:00:00Z`).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });
  return <section className="daily-drop" aria-labelledby="daily-drop-title" data-day={day}>
    <div className="drop-heading">
      <div><p className="eyebrow"><span className="live-dot"/> The daily edit · <time dateTime={day}>{date}</time></p><h2 id="daily-drop-title">Today’s 3 picks<span className="section-dot">.</span></h2></div>
      <span className="drop-edition">One small daily ritual</span>
    </div>
    <p className="drop-intro">A little shortlist of released favourites, picked for you. New drop at 00:00 UTC.</p>
    <div className="drop-picks">
      {ready && picks.map((movie, index) => {
        const choice = entries.find(e => movieKey(e.movie) === movieKey(movie))?.action;
        const label = choice === "save" ? "Saved" : choice === "love" ? "Loved" : choice === "seen" ? "Watched" : choice === "dislike" ? "Not for me" : choice === "pass" ? "Skipped" : null;
        const dismissed = choice === "dislike" || choice === "pass";
        return <article className="drop-pick" key={movieKey(movie)}>
          <button className={`drop-art${dismissed ? " drop-dismissed" : ""}`} onClick={() => onDetails(movie)} aria-label={`Daily pick ${index + 1}: ${movie.title}`}>
            {dismissed ? <span className="drop-skipped"><Check size={24}/>{label}</span> : <MovieArt movie={movie} eager/>}
            <span className="drop-number" aria-hidden="true">0{index + 1}</span>
          </button>
          <button className="drop-title" onClick={() => onDetails(movie)}>{movie.title}</button>
          <p className="drop-meta">{movie.releaseYear ?? (movie.mediaType === "TV" ? "Series" : "Film")}</p>
          <TasteMatchNote {...buildTasteMatch(movie, entries)}/>
          <div className="drop-actions">
            <button className={`drop-save${label ? " drop-chosen" : ""}`} disabled={busy || !!label} onClick={() => onSave(movie)} aria-label={label ? `${movie.title}: ${label}` : `Save daily pick ${movie.title}`}>
              {label ? <Check size={14}/> : <Bookmark size={14}/>}<span>{label ?? "Save"}</span>
            </button>
            <button className="similar-trigger" aria-label={`More like this: ${movie.title}`} onClick={() => onSimilar(movie)}>More like this</button>
          </div>
        </article>;
      })}
    </div>
    {!ready ? <p className="quiet-copy">Your library is unavailable. Refresh to make sure your daily picks don’t repeat watched films.</p> : waiting ? <p className="quiet-copy" role="status">Getting your daily edit ready…</p> : picks.length < 3 && <p className="quiet-copy">{picks.length ? "A shorter edit today — you’ve explored most of this collection." : "You’ve explored this collection. Your watchlist has your next good night covered."} <Link href="/library">Visit your library</Link></p>}
    <div className="drop-progress">
      <div className="drop-ritual"><span className="drop-progress-icon"><Sparkles size={18}/></span><div><strong>{streak.current > 1 ? `${streak.current}-day streak. A nice little rhythm.` : streak.total > 1 ? "Good to have you back." : "Your daily ritual starts here."}</strong><p>{unavailable ? "Browser storage is unavailable. Today’s picks work, but visits won’t be remembered." : !ready ? "Your daily history is unchanged." : !confirmed ? "Waiting for the daily clock. Your history is unchanged." : !drop ? "Getting your daily edit ready…" : `${streak.total} ${streak.total === 1 ? "drop" : "drops"} discovered · Best streak: ${streak.best} ${streak.best === 1 ? "day" : "days"}. Skip a day? Your milestones stay.`}</p></div></div>
      <div className="drop-milestone-group">
        <Link href="/swipe" className="drop-milestone"><span className="drop-progress-icon"><Heart size={18}/></span><div><strong>{milestone.earned?.label ?? "Make it more you"}</strong><p>{milestone.next ? `${loves}/${milestone.next.at} films loved · ${milestone.next.label} ${milestone.earned ? "is next" : "awaits"}` : `${loves} films loved · A taste all your own`}</p><span className="drop-milestone-track" aria-hidden="true">{milestone.steps.map(step => <i key={step.at} className={loves >= step.at ? "earned" : ""}/>)}</span></div><ArrowRight size={16}/></Link>
        {rated > 0 && <div className="drop-taste-note"><p>Today’s 3 stay put until tomorrow — your {loves > 0 ? "new favourites" : "ratings"} shape tomorrow’s picks.</p>{hasShelf && <a href="#more-your-speed" className="text-link">See {loves > 0 ? "“More your speed”" : "updated picks"} now <ArrowRight size={14}/></a>}</div>}
      </div>
    </div>
    <p className="drop-footnote">{unavailable ? "Daily history can’t be saved in this browser." : "Daily history stays on this device. Clearing browser data clears it."} Your edit stays put today; new favourites shape tomorrow’s. Availability varies by country and service — open a film for watch options.</p>
  </section>;
}
