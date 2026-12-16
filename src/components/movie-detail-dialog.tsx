"use client";

import { useEffect, useRef, useState } from "react";
import { Bookmark, Check, ExternalLink, Heart, Share2, ThumbsDown, X } from "lucide-react";
import type { DiscoveryMovie, TasteAction } from "@/lib/discovery-types";
import { MovieArt } from "./movie-art";

export function MovieDetailDialog({ movie, saved, reason, onClose, onAction, onShare }: {
  movie: DiscoveryMovie; saved: boolean; reason: string; onClose: () => void;
  onAction: (movie: DiscoveryMovie, action: TasteAction) => void; onShare: (movie: DiscoveryMovie) => Promise<{ message: string; manualUrl?: string } | undefined>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const copyField = useRef<HTMLTextAreaElement>(null);
  const [shareStatus, setShareStatus] = useState<{ message: string; manualUrl?: string }>();
  useEffect(() => { if (shareStatus?.manualUrl) { copyField.current?.focus(); copyField.current?.select(); } }, [shareStatus]);
  useEffect(() => {
    const el = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    el?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; el?.close(); previous?.focus(); };
  }, []);
  const watchUrl = `https://www.themoviedb.org/${movie.mediaType === "TV" ? "tv" : "movie"}/${movie.tmdbId}/watch?locale=IN`;
  return <dialog ref={dialog} className="movie-dialog" onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }} aria-labelledby="movie-dialog-title">
    <div className="dialog-inner">
      <div className="dialog-art"><MovieArt movie={movie} backdrop eager/><button autoFocus className="icon-button close-dialog" onClick={onClose} aria-label="Close movie details"><X size={20}/></button></div>
      <div className="dialog-copy"><p className="eyebrow">A closer look</p><h2 id="movie-dialog-title">{movie.title}</h2><MovieMeta movie={movie}/>
        <p className="reason-line"><span/> {reason}</p><p className="movie-synopsis">{movie.overview || "Open TMDB for the full story and more details about this title."}</p>
        <div className="genre-chips">{movie.genres.map(g => <span key={g}>{g}</span>)}</div>
        <div className="dialog-primary-actions"><button className="primary-button" onClick={() => onAction(movie,"save")}>{saved ? <Check size={18}/> : <Bookmark size={18}/>} {saved ? "Saved to your library" : "Want to watch"}</button><button className="secondary-button" onClick={async () => { setShareStatus(undefined); setShareStatus(await onShare(movie)); }} aria-label={`Share ${movie.title}`}><Share2 size={18}/></button></div>
        {shareStatus && <p className="dialog-share-status" role="status">{shareStatus.message}</p>}
        {shareStatus?.manualUrl && <textarea ref={copyField} readOnly rows={3} value={shareStatus.manualUrl} aria-label="Film link to copy" className="taste-share-copy"/>}
        <a className="watch-link" href={watchUrl} target="_blank" rel="noopener noreferrer">Check where to watch in India <ExternalLink size={15}/></a><p className="provider-note">Availability via TMDB / JustWatch. Services and prices may change.</p>
        <div className="seen-actions"><p>Already seen it? Make your next picks better.</p><div><button onClick={() => { onAction(movie,"love"); onClose(); }}><Heart size={17}/>Loved it</button><button onClick={() => { onAction(movie,"dislike"); onClose(); }}><ThumbsDown size={17}/>Not for me</button></div><button className="text-link seen-neutral" onClick={() => { onAction(movie,"seen"); onClose(); }}><Check size={16}/>Mark watched · no rating</button></div>
      </div>
    </div>
  </dialog>;
}

export function MovieMeta({ movie }: { movie: DiscoveryMovie }) {
  return <div className="movie-meta">{movie.releaseYear && <span>{movie.releaseYear}</span>}{movie.runtime && <><i>·</i><span>{Math.floor(movie.runtime / 60)}h {movie.runtime % 60}m</span></>}<i>·</i><span>{movie.mediaType === "TV" ? "Series" : "Film"}</span>{movie.voteAverage > 0 && <><i>·</i><span className="movie-score">★ {movie.voteAverage.toFixed(1)} <small>TMDB</small></span></>}</div>;
}
