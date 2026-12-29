"use client";

import Link from "next/link";
import { diaryEntries, monthlyTaste, WATCH_REACTIONS, weeklyWatchStreak } from "@/lib/watch-log";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import { MovieArt } from "./movie-art";
import { WeekInFilm } from "./week-in-film";

export function TasteDiary({ entries, day, storageScope, onDetails, onLogWatch }: { entries: TasteEntry[]; day: string; storageScope?: string; onDetails: (movie: DiscoveryMovie) => void; onLogWatch: (movie: DiscoveryMovie) => void }) {
  const logs = diaryEntries(entries);
  const today = new Date(`${day}T12:00:00Z`);
  const summary = monthlyTaste(entries, today);
  const { current, best, thisWeek, thisWeekCount } = weeklyWatchStreak(entries, day);
  const watchRhythm = current > 0 ? `${current}-week watch streak`
    : best > 0 ? `Best watch streak: ${best} ${best === 1 ? "week" : "weeks"}` : "Your weekly watch streak";
  const watchNote = current > 0
    ? thisWeek ? `${thisWeekCount} watched this week` : "One film this week keeps it going"
    : best > 0 ? "Pick back up whenever you’re ready" : "Start with your first logged film. No daily pressure.";
  return <section className="taste-diary" aria-labelledby="diary-title">
    <div className="section-title"><div><p className="eyebrow">After the credits</p><h2 id="diary-title">Your taste diary<span className="section-dot">.</span></h2></div><Link className="text-link" href="/">Find my next film →</Link></div>
    <p className="diary-intro">A few words, a little reflection. Watch at your own pace.</p>
    <p className="diary-watch-streak"><strong>{watchRhythm}</strong><span>{watchNote}</span></p>
    <Link className="text-link" href="/wrapped">Open your Cinema Wrapped →</Link>
    <WeekInFilm entries={entries} day={day} storageScope={storageScope} onDetails={onDetails}/>
    <section className="diary-month" aria-labelledby="diary-month-title"><p className="eyebrow">{today.toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" })}</p><h3 id="diary-month-title">Top genres this month</h3><p>{summary.current} {summary.current === 1 ? "title" : "titles"} watched this month · {summary.total} logged overall. Skips don’t count.</p>
      {summary.genres.length ? <><ol className="diary-genres">{summary.genres.slice(0, 4).map(genre => <li key={genre.name}><div><strong>{genre.name}</strong><span>{genre.count} {genre.count === 1 ? "title" : "titles"}</span></div><div className="diary-genre-track" aria-hidden="true"><i style={{ width: `${100 * genre.count / summary.current}%` }}/></div><small>{genre.change === null ? "Your starting point" : `${genre.change > 0 ? "+" : ""}${genre.change} percentage points vs last month`}</small></li>)}</ol><p className="diary-footnote">Share of watched titles, not a score. A film can span several genres.{!summary.previous && " Log next month to see how your mix shifts."}</p></> : <p className="quiet-copy">Your next watch starts this month’s picture. Older ratings stay in Watched; we won’t guess when you saw them.</p>}
    </section>
    {logs.length ? <ol className="diary-list">{logs.map(({ movie, watchLog }) => <li key={movieKey(movie)}><button className="diary-art" onClick={() => onDetails(movie)} aria-label={`View details for ${movie.title}`}><MovieArt movie={movie}/></button><div className="diary-entry"><time dateTime={watchLog.loggedAt}>{new Date(watchLog.loggedAt).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" })}</time><button className="diary-title" onClick={() => onDetails(movie)}>{movie.title}</button><p className={`diary-reaction diary-${watchLog.reaction}`}>{watchLog.reaction === "skip" ? "Skipped · not watched" : WATCH_REACTIONS.find(reaction => reaction.value === watchLog.reaction)?.label}</p>{watchLog.note && <p className="diary-note">{watchLog.note}</p>}<button className="text-link" onClick={() => onLogWatch(movie)}>Edit reaction or note</button></div></li>)}</ol> : <div className="empty-state"><h3>The credits are only the beginning.</h3><p>Open a film from Tonight, today’s picks or your watchlist. Tap Loved, Liked or Meh to start your diary.</p><Link className="primary-button" href="/">Find a film</Link></div>}
    <p className="diary-footnote">One entry per title. Editing keeps the original log date. Your diary uses the same choices as your library and recommendations.</p>
  </section>;
}
