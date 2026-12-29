"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { CalendarDays, Download, X } from "lucide-react";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import { refreshPlanningMovie } from "@/lib/tonight-plan";
import { getWeekendPlan, getWeekendServerSnapshot, setWeekendSlot, subscribeWeekend, upcomingFriday, weekendPackCalendar, weekendRadar, weekendSlotDate, WEEKEND_SLOTS, writeWeekendPlan, type WeekendSlot } from "@/lib/weekend-plan";
import { WATCH_COUNTRIES } from "@/lib/watch-providers";
import { PendingLink as Link } from "./pending-link";
import { useStreaming } from "./streaming-provider";
import "./weekend-planner.css";

const DAYS = { fri: "Friday", sat: "Saturday", sun: "Sunday" };
const getFriday = () => upcomingFriday().getTime();
const getServerFriday = () => null;

function subscribeFriday(callback: () => void) {
  const timer = window.setInterval(callback, 60_000);
  window.addEventListener("focus", callback);
  return () => { window.clearInterval(timer); window.removeEventListener("focus", callback); };
}

export function WeekendPlanner({ entries, catalog, storageScope, onDetails }: {
  entries: TasteEntry[]; catalog: DiscoveryMovie[]; storageScope?: string; onDetails: (movie: DiscoveryMovie) => void;
}) {
  const store = useMemo(() => ({ subscribe: (callback: () => void) => subscribeWeekend(callback, storageScope), snapshot: () => getWeekendPlan(storageScope) }), [storageScope]);
  const plan = useSyncExternalStore(store.subscribe, store.snapshot, getWeekendServerSnapshot);
  const fridayTime = useSyncExternalStore(subscribeFriday, getFriday, getServerFriday);
  const friday = fridayTime === null ? null : new Date(fridayTime);
  const { preferences, services, availability, load, retry, retryQueued, status } = useStreaming();
  const movies = useMemo(() => entries.filter(entry => entry.action === "save" && entry.movie.mediaType === "MOVIE")
    .map(entry => refreshPlanningMovie(entry.movie, catalog)), [entries, catalog]);
  const byKey = new Map(movies.map(movie => [movieKey(movie), movie]));
  const films = { fri: byKey.get(plan.fri ?? ""), sat: byKey.get(plan.sat ?? ""), sun: byKey.get(plan.sun ?? "") };
  const count = Object.values(films).filter(Boolean).length;
  const hasServices = preferences.services.length > 0;
  const country = WATCH_COUNTRIES[preferences.country];
  const matches = weekendRadar(movies, availability, preferences.services, services);
  const pending = hasServices && movies.some(movie => !availability[movieKey(movie)]);
  const unavailable = status === "unavailable" || (hasServices && movies.some(movie => availability[movieKey(movie)]?.status === "unavailable"));
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    if (!hasServices || !movies.length) return;
    const controller = new AbortController();
    void load(movies, controller.signal);
    return () => controller.abort();
  }, [hasServices, load, movies]);

  function choose(slot: WeekendSlot, key?: string) {
    try {
      writeWeekendPlan(setWeekendSlot(getWeekendPlan(storageScope), slot, key), storageScope);
      setFeedback(key ? `${DAYS[slot]} is set: ${byKey.get(key)?.title}.` : `${DAYS[slot]} cleared. Your Watchlist is unchanged.`);
    } catch { setFeedback("Couldn’t update your plan. Check your browser storage and try again."); }
  }

  function download() {
    if (!friday) return;
    try {
      const calendar = weekendPackCalendar(films, friday, window.location.origin, preferences.country);
      if (!calendar) return;
      const url = URL.createObjectURL(new Blob([calendar], { type: "text/calendar;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "watchlog-weekend.ics";
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setFeedback("Calendar pack downloaded. Open it in your calendar to add your movie nights.");
    } catch { setFeedback("Couldn’t create the calendar pack. Please try again."); }
  }

  return <section className="tonight-planner weekend-planner" aria-labelledby="weekend-planner-title">
    <div className="planner-heading">
      <span className="planner-icon" aria-hidden="true"><CalendarDays size={22}/></span>
      <div><p className="eyebrow">Your Sunday ritual</p><h2 id="weekend-planner-title">Plan Your Week in Film</h2>
        <p>Pick up to three saved films for the next full weekend. Each night starts at 7:30 pm local time.</p></div>
    </div>
    <div className="weekend-slots">
      {WEEKEND_SLOTS.map(slot => {
        const film = films[slot];
        const date = friday && weekendSlotDate(friday, slot);
        return <div className="weekend-slot" key={slot}>
          <div className="weekend-slot-heading"><h3>{DAYS[slot]}</h3>
            {date && <time dateTime={date.toISOString()}>{date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}</time>}
          </div>
          <label className="weekend-choice"><span className="sr-only">{DAYS[slot]} film</span>
            <select value={plan[slot] ?? ""} disabled={!movies.length && !plan[slot]} onChange={event => choose(slot, event.target.value)}>
              <option value="">{movies.length ? "Choose a saved film" : "No saved films yet"}</option>
              {plan[slot] && !film && <option value={plan[slot]} disabled>No longer on your Watchlist</option>}
              {movies.map(movie => <option key={movieKey(movie)} value={movieKey(movie)}>{movie.title}{movie.releaseYear ? ` (${movie.releaseYear})` : ""}</option>)}
            </select>
          </label>
          {plan[slot] && <div className="weekend-slot-actions">
            {film && <button type="button" className="text-link" aria-label={`Details for ${film.title}`} onClick={() => onDetails(film)}>Film details</button>}
            <button type="button" className="text-link" aria-label={`Clear ${DAYS[slot]}`} onClick={() => choose(slot)}><X size={14} aria-hidden="true"/>Clear</button>
          </div>}
        </div>;
      })}
    </div>
    <div className="weekend-export">
      <button className="secondary-button" type="button" disabled={!count || !friday} onClick={download}><Download size={16} aria-hidden="true"/>Download weekend calendar</button>
      <p>{count} of 3 nights planned. Picks stay in this browser until you change them.</p>
    </div>
    {feedback && <p className="planner-feedback" role="status">{feedback}</p>}
    <div className="weekend-radar">
      <h3>Streaming Availability Radar</h3>
      {movies.length === 0 ? <p>Save a film to your Watchlist to start planning.</p> : <>
        {!hasServices && status === "loading" && <p role="status">Loading streaming services…</p>}
        {!hasServices && status !== "loading" && <p>Pick your services in <Link href="/#streaming-title">Discover’s streaming controls</Link> to find Watchlist films you can stream.</p>}
        {hasServices && pending && <p role="status">Checking your Watchlist in {country}…</p>}
        {unavailable && <p role="status">Some streaming information is temporarily unavailable. You can still plan your weekend. <button type="button" className="text-link" onClick={retry} disabled={retryQueued}>{retryQueued ? "Waiting to retry…" : "Retry availability"}</button></p>}
        {hasServices && !pending && !unavailable && matches.length === 0 && <p>No confirmed Watchlist matches on your selected services in {country}.</p>}
        {matches.length > 0 && <>
          <p>Included on your selected services in {country}.</p>
          <ul className="weekend-radar-list">
            {matches.map(({ movie, providers }) => <li key={movieKey(movie)}>
              <div className="weekend-radar-film">
                <button type="button" className="text-link" onClick={() => onDetails(movie)}>{movie.title}</button>
                <div className="weekend-radar-services">{providers.map(provider => <span key={provider.id}>{provider.name}</span>)}</div>
              </div>
              <div className="weekend-radar-actions">
                {WEEKEND_SLOTS.map(slot => <button key={slot} className="secondary-button" type="button" disabled={plan[slot] === movieKey(movie)} aria-label={`Plan ${movie.title} for ${DAYS[slot]}`} onClick={() => choose(slot, movieKey(movie))}>{DAYS[slot].slice(0,3)}</button>)}
              </div>
            </li>)}
          </ul>
        </>}
      </>}
    </div>
  </section>;
}
