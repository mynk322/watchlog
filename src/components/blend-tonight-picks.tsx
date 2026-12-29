"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ExternalLink, X } from "lucide-react";
import { movieKey, type DiscoveryMovie } from "@/lib/discovery-types";
import { displayBlendPicks, homeWatchOffers, loadWatchableBlend, type WatchableBlend } from "@/lib/blend-watchability";
import { WATCH_COUNTRIES, isWatchCountry, type WatchAvailability, type WatchCountry } from "@/lib/watch-providers";
import { MovieArt } from "./movie-art";
import { MovieMeta } from "./movie-detail-dialog";
import { ProviderAttribution, TmdbAttribution } from "./streaming-provider";
import { CreateMovieNightPoll } from "./create-movie-night-poll";
import { CreateSeededSwipeRoom } from "./create-swipe-room";
import { movieShareUrl } from "@/lib/share-links";
import { ROOM_SEED_SIZE } from "@/lib/swipe-room";
import "./taste-diary.css";

export function BlendTonightPicks({ ranked, country, onCountryChange, pollsEnabled }: { ranked: DiscoveryMovie[]; country: WatchCountry; onCountryChange: (country: WatchCountry) => void; pollsEnabled: boolean }) {
  // The parent comparison retains country across extra ratings, never in a profile/store.
  const [retry, setRetry] = useState(0);
  return <>
    <label className="blend-country">Watching together in
      <select value={country} onChange={event => { if (isWatchCountry(event.target.value)) onCountryChange(event.target.value); }}>
        {Object.entries(WATCH_COUNTRIES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </select>
    </label>
    <WatchableResults key={`${country}:${retry}`} ranked={ranked} country={country} onRetry={() => setRetry(value => value + 1)} pollsEnabled={pollsEnabled}/>
    <ProviderAttribution/>
    <TmdbAttribution/>
  </>;
}

function WatchableResults({ ranked, country, onRetry, pollsEnabled }: { ranked: DiscoveryMovie[]; country: WatchCountry; onRetry: () => void; pollsEnabled: boolean }) {
  const [result, setResult] = useState<WatchableBlend | null>(null);
  const [selected, setSelected] = useState<DiscoveryMovie | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    // Safari 16 has AbortController, but not AbortSignal.any. A timeout is still a
    // completed lookup, unlike unmounting or changing country.
    const timeout = setTimeout(() => controller.abort(), 30000);
    void loadWatchableBlend(ranked, country, controller.signal, ROOM_SEED_SIZE)
      .then(data => { if (active) setResult(data); })
      .finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [ranked, country]);
  if (!result) return <p className="blend-availability-status" role="status">Checking at-home offers in {WATCH_COUNTRIES[country]}…</p>;
  const picks = displayBlendPicks(ranked, result, ROOM_SEED_SIZE);
  const filmIds = result.picks.map(movie => movie.tmdbId);
  return <>
    {result.failed && <p className="blend-availability-status" role="status">Some availability checks couldn’t finish.{!result.picks.length && " These are taste picks, not confirmed offers."}</p>}
    {picks.length > 0 ? <>
      {result.picks.length > 0 && <p className="blend-availability-status">{result.picks.length} confirmed {result.picks.length === 1 ? "pick" : "picks"} in {WATCH_COUNTRIES[country]}. Subscriptions or separate rental / purchase charges may apply.</p>}
      <div className="blend-pick-grid">{picks.map((item, index) => {
        const offer = homeWatchOffers(result.availability[movieKey(item)])[0];
        return <button key={movieKey(item)} className="blend-pick" onClick={() => setSelected(item)} aria-label={`Details for ${item.title}`}>
          <div className="blend-pick-art"><MovieArt movie={item}/><span>{index === 0 ? "Tonight’s pick" : `0${index + 1}`}</span></div>
          <h3>{item.title}</h3><p>{item.releaseYear} · {item.genres.slice(0, 2).join(" / ") || "Discover"}</p>
          <p className="blend-offer">{offer ? `${offer.label} · ${offer.providers.map(provider => provider.name).join(", ")}` : `Availability unknown in ${WATCH_COUNTRIES[country]}`}</p>
        </button>;
      })}</div>
    </> : <div className="blend-empty"><p>We couldn’t confirm any at-home offers in {WATCH_COUNTRIES[country]}. Try another country or check again later. We won’t substitute unavailable films.</p></div>}
    {(result.failed || result.picks.length < ROOM_SEED_SIZE) && <button className="text-link blend-retry" onClick={onRetry}>Check availability again</button>}
    <div className="blend-next">
      <CreateSeededSwipeRoom enabled={pollsEnabled} country={country} filmIds={filmIds}/>
      {pollsEnabled ? <CreateMovieNightPoll enabled={pollsEnabled} country={country} canCreate={filmIds.length === ROOM_SEED_SIZE} filmIds={() => filmIds}/>
        : <div className="poll-create"><h3>Movie Night Poll</h3><p className="poll-note">Shared polls aren’t available here.</p></div>}
    </div>
    {selected && <BlendMovieDialog movie={selected} availability={result.availability[movieKey(selected)]} country={country} onClose={() => setSelected(null)}/>}
  </>;
}

function BlendMovieDialog({ movie, availability, country, onClose }: { movie: DiscoveryMovie; availability?: WatchAvailability; country: WatchCountry; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    element?.showModal();
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; element?.close(); previous?.focus(); };
  }, []);
  return <dialog ref={dialog} className="movie-dialog" aria-labelledby="blend-movie-title" onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="dialog-inner"><div className="dialog-art"><MovieArt movie={movie} backdrop eager/><button autoFocus className="icon-button close-dialog" onClick={onClose} aria-label="Close movie details"><X size={20}/></button></div>
      <div className="dialog-copy"><p className="eyebrow">Your movie night shortlist</p><h2 id="blend-movie-title">{movie.title}</h2><MovieMeta movie={movie}/><p className="movie-synopsis">{movie.overview || "Open TMDB for the full story and more details about this title."}</p><div className="genre-chips">{movie.genres.map(genre => <span key={genre}>{genre}</span>)}</div>
        <Link className="primary-button blend-log-link" href={movieShareUrl(movie, "https://watchlog.local").replace("https://watchlog.local", "")}>Watched it? Log in my diary →</Link>
        <p className="diary-footnote">Only an explicit diary reaction enters your own taste. Your comparison stays separate.</p>
        <h3>At-home offers in {WATCH_COUNTRIES[country]}</h3>
        {homeWatchOffers(availability).map(group => <p className="blend-detail-offer" key={group.label}><strong>{group.label}</strong> · {group.providers.map(provider => provider.name).join(", ")}</p>)}
        {homeWatchOffers(availability).length === 0 && <p>Availability unknown.</p>}
        <a className="watch-link" href={availability?.link ?? `https://www.themoviedb.org/${movie.mediaType === "TV" ? "tv" : "movie"}/${movie.tmdbId}/watch?locale=${country}`} target="_blank" rel="noopener noreferrer">Check offers in {WATCH_COUNTRIES[country]} <ExternalLink size={15}/></a><ProviderAttribution/>
      </div>
    </div>
  </dialog>;
}
