"use client";

import { useEffect, useRef, useState } from "react";
import { Bookmark, Check, Clapperboard, Loader2, Share2, X } from "lucide-react";
import type { DiscoveryMovie, TasteAction, WatchLog, WatchReaction } from "@/lib/discovery-types";
import { MovieArt } from "./movie-art";
import { WatchAvailability } from "./streaming-provider";
import { WatchLogControls } from "./watch-log-controls";

export function MovieDetailDialog({ movie, saved, reason, onClose, onAction, onShare, onPair, watchLog, onLog }: {
  movie: DiscoveryMovie; saved: boolean; reason: string; onClose: () => void;
  onAction: (movie: DiscoveryMovie, action: TasteAction) => void; onShare: (movie: DiscoveryMovie) => Promise<{ message: string; manualUrl?: string } | undefined>;
  onPair?: (movie: DiscoveryMovie) => void;
  watchLog?: WatchLog; onLog: (movie: DiscoveryMovie, reaction: WatchReaction, note: string) => Promise<boolean>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const copyField = useRef<HTMLTextAreaElement>(null);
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
  useEffect(() => {
    const el = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    el?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; el?.close(); previous?.focus(); };
  }, []);
  return <dialog ref={dialog} className="movie-dialog" onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }} aria-labelledby="movie-dialog-title">
    <div className="dialog-inner">
      <div className="dialog-art"><MovieArt movie={movie} backdrop eager/><button autoFocus className="icon-button close-dialog" onClick={onClose} aria-label="Close movie details"><X size={20}/></button></div>
      <div className="dialog-copy"><p className="eyebrow">A closer look</p><h2 id="movie-dialog-title">{movie.title}</h2><MovieMeta movie={movie}/>
        <WatchLogControls movie={movie} log={watchLog} onLog={onLog} onDone={onClose}/>
        <p className="reason-line"><span/> {reason}</p><p className="movie-synopsis">{movie.overview || "Open TMDB for the full story and more details about this title."}</p>
        <div className="genre-chips">{movie.genres.map(g => <span key={g}>{g}</span>)}</div>
        <div className="dialog-primary-actions"><button className="primary-button" onClick={() => onAction(movie,"save")}>{saved ? <Check size={18}/> : <Bookmark size={18}/>} {saved ? "Saved to your library" : "Want to watch"}</button><button className="secondary-button" disabled={sharePending} aria-busy={sharePending} onClick={() => void share()} aria-label={`Share ${movie.title}`}>{sharePending ? <Loader2 size={18} className="animate-spin"/> : <Share2 size={18}/>}</button></div>
        {onPair && <button className="secondary-button df-dialog-trigger" onClick={() => onPair(movie)}><Clapperboard size={17} aria-hidden="true"/> Pair it with… (Double Feature)</button>}
        {shareStatus && <p className="dialog-share-status" role="status">{shareStatus.message}</p>}
        {shareStatus?.manualUrl && <textarea ref={copyField} readOnly rows={3} value={shareStatus.manualUrl} aria-label="Film link to copy" className="taste-share-copy"/>}
        <WatchAvailability movie={movie} detailed/>
      </div>
    </div>
  </dialog>;
}

export function MovieMeta({ movie }: { movie: DiscoveryMovie }) {
  return <div className="movie-meta">{movie.releaseYear && <span>{movie.releaseYear}</span>}{movie.runtime && <><i>·</i><span>{Math.floor(movie.runtime / 60)}h {movie.runtime % 60}m</span></>}<i>·</i><span>{movie.mediaType === "TV" ? "Series" : "Film"}</span>{movie.voteAverage > 0 && <><i>·</i><span className="movie-score">★ {movie.voteAverage.toFixed(1)} <small>TMDB</small></span></>}</div>;
}
