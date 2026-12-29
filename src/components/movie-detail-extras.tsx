"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Play, X } from "lucide-react";
import { movieKey, type DiscoveryMovie } from "@/lib/discovery-types";
import { similarFilmCandidates, watchableSimilarFilms } from "@/lib/similar-films";
import { MovieArt } from "./movie-art";
import { useStreaming } from "./streaming-provider";
import "./movie-detail-extras.css";

interface Extras { trailerId: string | null; similar: DiscoveryMovie[] }
const EMPTY: Extras = { trailerId: null, similar: [] };

export function MovieDetailExtras({ movie, day, onSelect, children }: {
  movie: DiscoveryMovie; day: string; onSelect: (movie: DiscoveryMovie) => void; children: ReactNode;
}) {
  const [extras, setExtras] = useState<Extras | null>(null);
  const [playing, setPlaying] = useState(false);
  const { preferences, availability, services, status, load } = useStreaming();
  const type = movie.mediaType === "TV" ? "tv" : "movie";

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/discovery/details?id=${movie.tmdbId}&type=${type}`, { signal: controller.signal })
      .then(response => response.ok ? response.json() : EMPTY)
      .catch(() => EMPTY)
      .then(data => { if (!controller.signal.aborted) setExtras(data); });
    return () => controller.abort();
  }, [movie.tmdbId, type]);

  const candidates = useMemo(() => similarFilmCandidates((extras ?? EMPTY).similar, movie, day), [extras, movie, day]);
  useEffect(() => {
    const controller = new AbortController();
    void load(candidates, controller.signal);
    return () => controller.abort();
  }, [candidates, load]);

  const checkingOffers = candidates.length > 0 && (status === "loading" || candidates.some(candidate => !availability[movieKey(candidate)]));
  const similar = checkingOffers ? [] : watchableSimilarFilms(candidates, availability, preferences.services, preferences.only, services);
  const trailerId = extras?.trailerId;
  const canPlay = trailerId && /^[\w-]{11}$/.test(trailerId);
  return <>
    <section className="detail-extra" aria-labelledby="movie-trailer-title">
      <h3 id="movie-trailer-title">Trailer</h3>
      {canPlay ? <>
        <button type="button" className="secondary-button" aria-expanded={playing} onClick={() => setPlaying(value => !value)}>
          {playing ? <><X size={17}/> Close trailer</> : <><Play size={17}/> Play trailer</>}
        </button>
        {playing && <>
          <iframe className="detail-trailer-player" title={`${movie.title} trailer`}
            src={`https://www.youtube-nocookie.com/embed/${trailerId}?autoplay=1&playsinline=1`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen/>
          <a className="text-link" href={`https://www.youtube.com/watch?v=${trailerId}`} target="_blank" rel="noopener noreferrer">Watch on YouTube</a>
        </>}
      </> : <p role="status">{extras ? "No trailer available." : "Looking for a trailer…"}</p>}
    </section>
    {children}
    {type === "movie" && <section className="detail-extra" aria-labelledby="movie-similar-title">
      <h3 id="movie-similar-title">More like this</h3>
      {similar.length ? <ul className="detail-similar-rail">
        {similar.map(item => <li key={movieKey(item)}>
          <button type="button" className="detail-similar-card" onClick={() => onSelect(item)}>
            <span className="detail-similar-art" aria-hidden="true"><MovieArt movie={item}/></span>
            <strong>{item.title}</strong><span className="detail-similar-year">{item.releaseYear}</span>
          </button>
        </li>)}
      </ul> : <p role="status">{!extras || checkingOffers ? "Looking for similar films…" : preferences.only
        ? "No similar films confirmed on your services." : "No similar films with confirmed at-home offers."}</p>}
    </section>}
  </>;
}
