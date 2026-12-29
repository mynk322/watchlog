"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Bookmark, Check, Clapperboard, Loader2, Share2, X } from "lucide-react";
import { movieKey, type DiscoveryMovie, type TasteAction, type WatchLog, type WatchReaction } from "@/lib/discovery-types";
import type { FilmPerson } from "@/lib/filmography";
import { titleHref } from "@/lib/tmdb-shared";
import { FilmPeople } from "./filmography";
import { MovieArt } from "./movie-art";
import { MovieDetailExtras } from "./movie-detail-extras";
import { StreamingMovieNightButton, WatchAvailability } from "./streaming-provider";
import { WatchLogControls } from "./watch-log-controls";

interface MovieDetailProps {
  movie: DiscoveryMovie; saved: boolean; reason: string; onClose: () => void;
  onAction: (movie: DiscoveryMovie, action: TasteAction) => void; onShare: (movie: DiscoveryMovie) => Promise<{ message: string; manualUrl?: string } | undefined>;
  onPair?: (movie: DiscoveryMovie) => void;
  watchLog?: WatchLog; onLog: (movie: DiscoveryMovie, reaction: WatchReaction, note: string) => Promise<boolean>;
  lastDay?: string; today?: string; onLastDay?: (movie: DiscoveryMovie, lastDay: string | null) => void;
  day: string; onSelect: (movie: DiscoveryMovie) => void;
  onPerson: (person: FilmPerson) => void;
}

export function MovieDetailDialog(props: MovieDetailProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const key = movieKey(props.movie);
  useEffect(() => {
    const el = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    el?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; el?.close(); previous?.focus(); };
  }, []);
  useEffect(() => {
    if (dialog.current) dialog.current.scrollTop = 0;
    closeButton.current?.focus({ preventScroll: true });
  }, [key]);
  return <dialog ref={dialog} className="movie-dialog" onCancel={props.onClose} onClick={e => { if (e.target === e.currentTarget) props.onClose(); }} aria-labelledby="movie-dialog-title">
    <div className="dialog-inner">
      <div className="dialog-art"><MovieArt movie={props.movie} backdrop eager/><button ref={closeButton} autoFocus className="icon-button close-dialog" onClick={props.onClose} aria-label="Close movie details"><X size={20}/></button></div>
      <MovieDetailContent key={key} {...props}/>
    </div>
  </dialog>;
}

function MovieDetailContent({ movie, saved, reason, onClose, onAction, onShare, onPair, watchLog, onLog, day, onSelect, onPerson, lastDay, today, onLastDay }: MovieDetailProps) {
  const copyField = useRef<HTMLTextAreaElement>(null);
  const dateField = useRef<HTMLInputElement>(null);
  const [shareStatus, setShareStatus] = useState<{ message: string; manualUrl?: string }>();
  const sharing = useRef(false);
  const [sharePending, setSharePending] = useState(false);
  async function share() {
    if (sharing.current) return;
    sharing.current = true;
    setSharePending(true);
    setShareStatus({ message: "Opening share options…" });
    try { setShareStatus(await onShare(movie)); }
    finally { sharing.current = false; setSharePending(false); }
  }
  useEffect(() => { if (shareStatus?.manualUrl) { copyField.current?.focus(); copyField.current?.select(); } }, [shareStatus]);
  return <div className="dialog-copy"><p className="eyebrow">A closer look</p><h2 id="movie-dialog-title">{movie.title}</h2><MovieMeta movie={movie}/>
        <WatchLogControls movie={movie} log={watchLog} onLog={onLog} onDone={onClose}/>
        <p className="reason-line"><span/> {reason}</p><p className="movie-synopsis">{movie.overview || "Open TMDB for the full story and more details about this title."}</p>
        <div className="genre-chips">{movie.genres.map(g => <span key={g}>{g}</span>)}</div>
        <Link href={titleHref(movie.tmdbId, movie.mediaType)} className="secondary-button mt-4" prefetch={false}>
          Full page <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
        <MovieDetailExtras movie={movie} day={day} onSelect={onSelect}>
          <div className="dialog-primary-actions"><button className="primary-button" onClick={() => onAction(movie,"save")}>{saved ? <Check size={18}/> : <Bookmark size={18}/>} {saved ? "Saved to your library" : "Want to watch"}</button><button className="secondary-button" disabled={sharePending} aria-busy={sharePending} onClick={() => void share()} aria-label={`Share ${movie.title}`}>{sharePending ? <Loader2 size={18} className="animate-spin"/> : <Share2 size={18}/>}</button></div>
          {onPair && <button className="secondary-button df-dialog-trigger" onClick={() => onPair(movie)}><Clapperboard size={17} aria-hidden="true"/> Pair it with… (Double Feature)</button>}
          {shareStatus && <p className="dialog-share-status" role="status">{shareStatus.message}</p>}
          {shareStatus?.manualUrl && <textarea ref={copyField} readOnly rows={3} value={shareStatus.manualUrl} aria-label="Film link to copy" className="taste-share-copy"/>}
          {movie.mediaType === "MOVIE" && <StreamingMovieNightButton movie={movie}/>}
          {movie.mediaType === "MOVIE" && <FilmPeople movie={movie} onSelect={onPerson}/>}
          <WatchAvailability movie={movie} detailed/>
          {onLastDay && movie.mediaType === "MOVIE" && <div className="leaving-control"><label>Leaving your service or rental? Last day to watch<input ref={dateField} type="date" min={today} defaultValue={lastDay ?? ""} suppressHydrationWarning onChange={e => { if (!e.target.value || e.target.value >= (today ?? "")) onLastDay(movie, e.target.value || null); }}/></label>{lastDay && <button type="button" className="text-link" onClick={() => { if (dateField.current) dateField.current.value = ""; onLastDay(movie, null); }}>Remove date</button>}</div>}
        </MovieDetailExtras>
  </div>;
}

export function MovieMeta({ movie }: { movie: DiscoveryMovie }) {
  return <div className="movie-meta">{movie.releaseYear && <span>{movie.releaseYear}</span>}{movie.runtime && <><i>·</i><span>{Math.floor(movie.runtime / 60)}h {movie.runtime % 60}m</span></>}<i>·</i><span>{movie.mediaType === "TV" ? "Series" : "Film"}</span>{movie.voteAverage > 0 && <><i>·</i><span className="movie-score">★ {movie.voteAverage.toFixed(1)} <small>TMDB</small></span></>}</div>;
}
