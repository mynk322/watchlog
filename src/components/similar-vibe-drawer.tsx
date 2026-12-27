"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Bookmark, Check, X } from "lucide-react";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import { buildTasteMatch, findSimilarVibeMovies } from "@/lib/taste-match";
import { MovieArt } from "./movie-art";
import { TasteMatchNote } from "./taste-match-note";
import "./similar-vibe-drawer.css";

export function SimilarVibeDrawer({ seed, catalog, entries, busy, onClose, onBack, onPivot, onDetails, onSave, canUndo, onUndo }: {
  seed: DiscoveryMovie; catalog: DiscoveryMovie[]; entries: TasteEntry[]; busy: boolean;
  onClose: () => void; onBack?: () => void; onPivot: (movie: DiscoveryMovie) => void;
  onDetails: (movie: DiscoveryMovie) => void; onSave: (movie: DiscoveryMovie) => Promise<boolean>;
  canUndo: (movie: DiscoveryMovie) => boolean; onUndo: () => Promise<boolean>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const seedKey = movieKey(seed);
  const [feedback, setFeedback] = useState<{ seedKey: string; key: string; saved: boolean; undoFailed?: boolean }>();
  const matches = useMemo(() => findSimilarVibeMovies(seed, catalog, entries), [seed, catalog, entries]);
  useEffect(() => {
    const el = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    el?.showModal();
    document.body.style.overflow = "hidden";
    return () => { el?.close(); document.body.style.overflow = overflow; previous?.focus(); };
  }, []);
  useEffect(() => {
    if (dialog.current) dialog.current.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [seedKey]);

  return <dialog ref={dialog} className="vibe-drawer" aria-labelledby="vibe-drawer-title" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="vibe-drawer-inner">
      <div className="vibe-drawer-bar">
        {onBack ? <button className="vibe-back" onClick={onBack}><ArrowLeft size={15}/>Back</button> : <p className="eyebrow">Follow the vibe</p>}
        <button className="icon-button" onClick={onClose} aria-label="Close similar titles"><X size={20}/></button>
      </div>
      <h2 id="vibe-drawer-title" ref={heading} tabIndex={-1}>More like {seed.title}</h2>
      <TasteMatchNote {...buildTasteMatch(seed, entries)}/>
      {matches.length === 0 ? <p className="vibe-empty">No similar titles in this collection yet. Try starting with another pick.</p> : <ul className="vibe-list" role="list">
        {matches.map(({ movie, vibeReason, chips }) => {
          const key = movieKey(movie);
          const choice = entries.find(entry => movieKey(entry.movie) === key)?.action;
          const saved = choice === "save";
          const watched = choice === "seen" || choice === "love";
          const result = feedback?.seedKey === seedKey && feedback.key === key ? feedback : undefined;
          return <li className="vibe-match" key={key}>
            <div className="vibe-poster"><MovieArt movie={movie}/></div>
            <div className="vibe-match-copy">
              <h3>{movie.title}</h3>
              <TasteMatchNote headline={vibeReason} chips={chips}/>
              <div className="vibe-actions">
                <button className="vibe-pivot" aria-label={`More like this: ${movie.title}`} onClick={() => onPivot(movie)}>More like this</button>
                <button aria-label={`Details for ${movie.title}`} onClick={() => onDetails(movie)}>Details</button>
                <button aria-label={`${saved ? "Saved" : watched ? "Watched" : "Save"} ${movie.title}`} disabled={busy || saved || watched} onClick={async () => { setFeedback({ seedKey, key, saved: await onSave(movie) }); }}>
                  {saved || watched ? <Check size={14}/> : <Bookmark size={14}/>} {saved ? "Saved" : watched ? "Watched" : "Save"}
                </button>
              </div>
              <div className="vibe-save-status">
                <p role="status">{result && (result.saved
                  ? saved && (result.undoFailed ? "Couldn’t undo. Please try again." : "Added to your watchlist.")
                  : "Couldn’t save. Please try again.")}</p>
                {result?.saved && saved && canUndo(movie) && <button disabled={busy} onClick={async () => {
                  const undone = await onUndo();
                  setFeedback(current => current === result ? (undone ? undefined : { ...result, undoFailed: true }) : current);
                }}>Undo</button>}
              </div>
            </div>
          </li>;
        })}
      </ul>}
    </div>
  </dialog>;
}
