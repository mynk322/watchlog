"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, CalendarDays, Check, Clock3, Shuffle, X } from "lucide-react";
import { homeWatchOffers } from "@/lib/blend-watchability";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import { loadProviderItems } from "@/lib/provider-lookup";
import { chooseTonight, getTonightPlan, getTonightServerSnapshot, movieNightCalendar, nextMovieNight, refreshPlanningMovie, subscribeTonight, toLocalDateTime, tonightCandidates, writeTonightPlan, type DurationFilter } from "@/lib/tonight-plan";
import type { WatchCountry } from "@/lib/watch-providers";
import { CreateMovieNightPoll } from "./create-movie-night-poll";
import { MovieArt } from "./movie-art";
import { MovieMeta } from "./movie-detail-dialog";

export function TonightPlanner({ entries, catalog, storageScope, ready, onDetails, pollsEnabled, country }: {
  entries: TasteEntry[]; catalog: DiscoveryMovie[]; storageScope?: string; ready: boolean; onDetails: (movie: DiscoveryMovie) => void;
  pollsEnabled: boolean; country: WatchCountry;
}) {
  const store = useMemo(() => ({ subscribe: (callback: () => void) => subscribeTonight(callback, storageScope), snapshot: () => getTonightPlan(storageScope) }), [storageScope]);
  const plan = useSyncExternalStore(store.subscribe, store.snapshot, getTonightServerSnapshot);
  const movies = entries.filter(entry => entry.action === "save" && entry.movie.mediaType === "MOVIE").map(entry => refreshPlanningMovie(entry.movie, catalog));
  const plannedEntry = plan ? entries.find(entry => movieKey(entry.movie) === plan.movieKey) : undefined;
  const plannedMovie = plannedEntry ? refreshPlanningMovie(plannedEntry.movie, catalog) : catalog.find(movie => movieKey(movie) === plan?.movieKey);
  const logged = !!plannedEntry && ["love", "dislike", "seen"].includes(plannedEntry.action);
  const [choosing, setChoosing] = useState(false);
  const [genre, setGenre] = useState("");
  const [duration, setDuration] = useState<DurationFilter>("any");
  const [pickedKey, setPickedKey] = useState("");
  const [when, setWhen] = useState("");
  const [feedback, setFeedback] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const trigger = useRef<HTMLButtonElement>(null);
  const confirmation = useRef<HTMLParagraphElement>(null);
  const choices = tonightCandidates(movies, genre, duration);
  const unknownLength = duration !== "any" && choices.some(movie => !(movie.runtime && movie.runtime > 0));
  const choiceSummary = unknownLength ? "No confirmed runtime matches. These saved films have an unknown length."
    : choices.length ? `${choices.length} saved ${choices.length === 1 ? "film fits" : "films fit"}.` : "No saved films fit. Try any genre or any length.";
  const picked = choices.find(movie => movieKey(movie) === pickedKey);
  const genres = [...new Set(movies.flatMap(movie => movie.genres))].sort();
  const past = !!plan && Date.parse(plan.startsAt) < now;
  const confirmingEmpty = !!feedback && !movies.length && !plan;

  useEffect(() => {
    const refresh = () => setNow(Date.now());
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, []);
  useEffect(() => {
    if (confirmingEmpty) confirmation.current?.focus();
  }, [confirmingEmpty, feedback]);
  if (!ready) return null;
  if (!movies.length && !plan) return feedback ? <p ref={confirmation} className="planner-confirmation" role="status" tabIndex={-1}>{feedback}</p> : null;

  function openPicker() {
    setChoosing(value => !value); setFeedback("");
    setWhen(plan && !past ? toLocalDateTime(new Date(plan.startsAt)) : nextMovieNight());
  }
  function pick() {
    const movie = chooseTonight(choices, pickedKey);
    setPickedKey(movie ? movieKey(movie) : ""); setFeedback("");
  }
  function pin(submittedAt: number) {
    if (!picked) return;
    const startsAt = new Date(when);
    if (!Number.isFinite(startsAt.getTime()) || startsAt.getTime() <= submittedAt || startsAt.getFullYear() > 9998) {
      setFeedback("Choose a future date and time for your movie night."); return;
    }
    try {
      writeTonightPlan({ id: plan?.movieKey === movieKey(picked) ? plan.id : crypto.randomUUID(), movieKey: movieKey(picked), startsAt: startsAt.toISOString() }, storageScope);
      setChoosing(false); setFeedback("Pinned here for your next visit. Add it to your calendar for a reminder."); trigger.current?.focus();
    } catch { setFeedback("Couldn’t save the plan. Check your browser storage and try again."); }
  }
  function clear() {
    try { writeTonightPlan(null, storageScope); setFeedback("Plan removed. Your watchlist is unchanged."); trigger.current?.focus(); }
    catch { setFeedback("Couldn’t remove the plan. Please try again."); }
  }
  function calendar() {
    if (!plan || !plannedMovie) return;
    try {
      const url = URL.createObjectURL(new Blob([movieNightCalendar(plan, plannedMovie, `${window.location.origin}/`)], { type: "text/calendar;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url; link.download = `watchlog-${plannedMovie.title.replace(/[^a-z0-9]+/gi, "-").slice(0, 60)}.ics`;
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setFeedback("Calendar file downloaded. Open it in your calendar to add the event and reminder.");
    } catch { setFeedback("Couldn’t create the calendar file. Please try again."); }
  }
  async function pollFilms() {
    const shortlist = [...new Map(choices.map(movie => [movie.tmdbId, movie])).values()].slice(0, 40);
    const confirmed: number[] = [];
    for (let index = 0; index < shortlist.length && confirmed.length < 5; index += 20) {
      const batch = shortlist.slice(index, index + 20);
      const offers = await loadProviderItems(country, batch.map(movieKey));
      for (const movie of batch) {
        if (homeWatchOffers(offers[movieKey(movie)]).length) confirmed.push(movie.tmdbId);
        if (confirmed.length === 5) break;
      }
    }
    return confirmed;
  }

  return <section className="tonight-planner" aria-label="Plan your next movie night">
    <div className="planner-heading"><span className="planner-icon"><CalendarDays size={22}/></span><div><p className="eyebrow">From someday to movie night</p><h2>{plan ? logged ? "Movie night, logged." : past ? "Did movie night happen?" : "Your next movie night, sorted." : "Saved plenty. What’s on tonight?"}</h2><p>{plan ? logged ? "Your feedback helps shape what comes next." : "Your plan is kept here until you clear it." : `Choose from ${movies.length} saved ${movies.length === 1 ? "film" : "films"}. No more endless scrolling.`}</p></div><button ref={trigger} className="secondary-button" onClick={openPicker} aria-expanded={choosing} disabled={!movies.length && !choosing}>{choosing ? <><X size={16}/>Close picker</> : <>{!movies.length ? "Save a film to choose" : plan ? logged ? "Pick the next night" : "Change pick" : "Help me choose"}<ArrowRight size={16}/></>}</button></div>
    {plan && !choosing && <div className="planned-film">
      {plannedMovie ? <button className="planned-poster" onClick={() => onDetails(plannedMovie)} aria-label={`Details for ${plannedMovie.title}`}><MovieArt movie={plannedMovie}/></button> : <span className="planned-poster planner-missing-art"><CalendarDays size={25}/></span>}
      <div className="planned-copy"><p className="eyebrow">{logged ? "In your watched collection" : past ? "A little catch-up" : "It’s a date"}</p><h3>{plannedMovie?.title ?? "Your pinned film"}</h3><p className="planned-time"><Clock3 size={15}/><time dateTime={plan.startsAt}>{new Date(plan.startsAt).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time></p>{plannedMovie && <MovieMeta movie={plannedMovie}/>}<p className="planner-hint">{plannedEntry?.action === "save" || logged ? "" : "No longer on your watchlist. The plan stays until you clear it."}</p></div>
      <div className="planned-actions">{plannedMovie && <button className="primary-button" onClick={() => onDetails(plannedMovie)}>{logged ? "View film" : past ? "Watched it? Rate it" : "Details & where to watch"}<ArrowRight size={16}/></button>}{plannedMovie && !past && !logged && <button className="text-link" onClick={calendar}><CalendarDays size={16}/>Add to calendar</button>}<button className="text-link" onClick={clear}>{plannedEntry?.action === "save" ? "Clear plan · keep film" : "Clear plan"}</button></div>
    </div>}
    {choosing && <div className="tonight-picker"><div className="planner-filters"><label>In the mood for<select value={genre} onChange={event => { setGenre(event.target.value); setPickedKey(""); }}><option value="">Any genre</option>{genres.map(name => <option key={name}>{name}</option>)}</select></label><label>Time for a film<select value={duration} onChange={event => { setDuration(event.target.value as DurationFilter); setPickedKey(""); }}><option value="any">Any length</option><option value="90">90 minutes or less</option><option value="120">2 hours or less</option><option value="long">A longer night · over 2 hours</option></select></label><button className="primary-button" disabled={!choices.length} onClick={pick}><Shuffle size={17}/>{picked ? "Try another" : "Pick my film"}</button></div><p className="planner-hint">{choiceSummary}</p>
      {picked && <div className="planned-film picker-result" aria-live="polite"><button className="planned-poster" onClick={() => onDetails(picked)} aria-label={`Details for ${picked.title}`}><MovieArt movie={picked}/></button><div className="planned-copy"><p className="eyebrow">Already on your list. Now it’s your night.</p><h3>{picked.title}</h3><MovieMeta movie={picked}/><button className="text-link" onClick={() => onDetails(picked)}>Take a closer look <ArrowRight size={14}/></button></div><div className="planner-schedule"><label>Make time for it<input type="datetime-local" value={when} onChange={event => setWhen(event.target.value)} required/></label><button className="primary-button" onClick={() => pin(Date.now())}><Check size={17}/>That’s my movie night</button></div></div>}
    </div>}
    {(plan || choosing) && <p className="planner-hint">Plans stay in this browser. Calendar reminders are optional; manage imported events in your calendar.</p>}
    {movies.length > 0 && <CreateMovieNightPoll enabled={pollsEnabled} country={country} canCreate={choices.length >= 3} filmIds={pollFilms}/>}
    {feedback && <p className="planner-feedback" role="status">{feedback}</p>}
  </section>;
}
