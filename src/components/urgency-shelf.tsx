"use client";

import { CalendarDays, Clock3, Moon } from "lucide-react";
import { movieKey, type DiscoveryMovie } from "@/lib/discovery-types";
import { LEAVING_WINDOW_DAYS, leavingLabel, type UrgentFilm } from "@/lib/urgency";
import { MovieArt } from "./movie-art";
import { WatchAvailability } from "./streaming-provider";
import "./urgency-shelf.css";

export function UrgencyBadges({ film }: { film: UrgentFilm }) {
  return <p className="urgency-badges">
    {film.daysLeft !== undefined && <span className="urgency-leaving"><Clock3 size={11} aria-hidden="true"/>Watch before it leaves · {leavingLabel(film.daysLeft)}</span>}
    {film.fresh && <span className="urgency-new">New this week</span>}
  </p>;
}

export function PrioritizeButton({ movie, pinned, busy, onPrioritize }: { movie: DiscoveryMovie; pinned: boolean; busy: boolean; onPrioritize: (movie: DiscoveryMovie) => void }) {
  return <button type="button" className={`urgency-prioritize${pinned ? " is-pinned" : ""}`} disabled={busy} onClick={() => onPrioritize(movie)} aria-label={pinned ? `Download tonight’s reminder for ${movie.title}` : `Prioritize ${movie.title} for tonight`}>
    {pinned ? <CalendarDays size={14}/> : <Moon size={14}/>}<span>{pinned ? "Tonight · get .ics" : "Prioritize for Tonight"}</span>
  </button>;
}

export function UrgencyShelf({ films, onlyMine, expanded, pinnedKey, busy, onDetails, onPrioritize }: {
  films: UrgentFilm[]; onlyMine: boolean; expanded: boolean; pinnedKey?: string; busy: boolean;
  onDetails: (movie: DiscoveryMovie) => void; onPrioritize: (movie: DiscoveryMovie) => void;
}) {
  return <section className="urgency-shelf" aria-labelledby="urgency-title">
    <p className="eyebrow">Don’t miss your window</p>
    <h2 id="urgency-title">Leaving Soon &amp; Weekend Drops<span className="section-dot">.</span></h2>
    {films.length ? <div className={expanded ? "urgency-list is-expanded" : "urgency-list"}>
      {films.map(film => <article className="urgency-card" key={movieKey(film.movie)}>
        <button type="button" className="urgency-art" onClick={() => onDetails(film.movie)} aria-label={`Details for ${film.movie.title}`}><MovieArt movie={film.movie}/></button>
        <UrgencyBadges film={film}/>
        <button type="button" className="urgency-title" onClick={() => onDetails(film.movie)}>{film.movie.title}</button>
        <WatchAvailability movie={film.movie}/>
        <PrioritizeButton movie={film.movie} pinned={pinnedKey === movieKey(film.movie)} busy={busy} onPrioritize={onPrioritize}/>
      </article>)}
    </div> : <p className="urgency-empty">{onlyMine ? "Nothing urgent is confirmed on your services." : "Nothing urgent right now."}</p>}
    <p className="urgency-note">New this week means a digital release in your country in the last 7 days, when the live catalogue is available. Leaving dates aren’t published to us: open a film, add the last day you can watch it, and it appears here {LEAVING_WINDOW_DAYS} days ahead.</p>
  </section>;
}
