"use client";

import { Bookmark, Check, Heart, Meh, ThumbsUp, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { movieKey, type DiscoveryMovie, type TasteEntry, type WatchLog, type WatchReaction } from "@/lib/discovery-types";
import { buildPostWatchNextUp } from "@/lib/post-watch-next";
import { cleanWatchNote } from "@/lib/watch-log";
import { MovieArt } from "./movie-art";
import { PendingLink as Link } from "./pending-link";
import "./post-watch-sheet.css";

const diaryHref = "/library?tab=diary";
const reactions = [
  { value: "loved", label: "Loved", Icon: Heart },
  { value: "liked", label: "Liked", Icon: ThumbsUp },
  { value: "meh", label: "Meh", Icon: Meh },
] as const;

export function PostWatchSheet({ movie, watchLog, catalog, entries, rankingDay, savedKeys, onLog, onSaveNext, onOpenMovie, onClose }: {
  movie: DiscoveryMovie;
  watchLog?: WatchLog;
  catalog: DiscoveryMovie[];
  entries: TasteEntry[];
  rankingDay: string;
  savedKeys: ReadonlySet<string>;
  onLog: (movie: DiscoveryMovie, reaction: WatchReaction, note: string) => Promise<boolean>;
  onSaveNext: (movie: DiscoveryMovie) => Promise<boolean>;
  onOpenMovie: (movie: DiscoveryMovie) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const locked = useRef(false);
  const [note, setNote] = useState(watchLog?.note ?? "");
  const [savedNote, setSavedNote] = useState(watchLog?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  function nextFor(reaction?: WatchReaction) {
    return {
      reaction,
      nextUp: reaction && reaction !== "skip"
        ? buildPostWatchNextUp({ watched: movie, reaction, catalog, entries, day: rankingDay })
        : null,
    };
  }

  const [picks, setPicks] = useState(() => nextFor(watchLog?.reaction));
  const { reaction, nextUp } = picks;
  const cleanNote = cleanWatchNote(note);
  const noteChanged = cleanNote !== savedNote;

  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      element?.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  async function commit(update: () => Promise<boolean>, success: () => void, error: () => void) {
    locked.current = true;
    setBusy(true);
    setStatus("");
    try {
      if (await update()) success();
      else error();
    } catch { error(); }
    finally { locked.current = false; setBusy(false); }
  }

  function log(nextReaction: WatchReaction, afterSave?: () => void) {
    if (locked.current) return;
    if (nextReaction !== reaction) setPicks(nextFor(nextReaction));
    void commit(() => onLog(movie, nextReaction, cleanNote), () => {
      setSavedNote(cleanNote);
      setStatus("Saved to your diary.");
      if (dialog.current?.open) afterSave?.();
    }, () => {
      setPicks(picks);
      setStatus("Couldn’t save your watch log. Try again.");
    });
  }

  function finish(afterSave: () => void) {
    if (locked.current) return;
    if (reaction && noteChanged) log(reaction, afterSave);
    else afterSave();
  }

  function saveNext(nextMovie: DiscoveryMovie) {
    if (locked.current || savedKeys.has(movieKey(nextMovie))) return;
    void commit(() => onSaveNext(nextMovie), () => setStatus(`Saved ${nextMovie.title} to your watchlist.`),
      () => setStatus(`Couldn’t save ${nextMovie.title}. Try again.`));
  }

  return <dialog ref={dialog} className="post-watch-sheet" aria-labelledby={`${id}-title`}
    onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="post-watch-content">
      <header className="post-watch-header">
        <div><p className="eyebrow">Post-watch diary</p><h2 id={`${id}-title`}>{movie.title}</h2></div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close watch log" autoFocus><X size={20}/></button>
      </header>
      <div className="post-watch-reactions" role="group" aria-label="Your reaction">
        {reactions.map(({ value, label, Icon }) => <button key={value} type="button" aria-pressed={reaction === value} aria-disabled={busy}
          onClick={() => log(value)}><Icon size={17} aria-hidden="true"/>{label}</button>)}
      </div>
      {reaction === "skip" && <p className="post-watch-muted">Skipped · not watched. Pick a reaction to mark it watched.</p>}
      <label className="post-watch-label" htmlFor={`${id}-note`}>One line to remember it by (optional)</label>
      <div className="post-watch-note">
        <input id={`${id}-note`} type="text" maxLength={180} readOnly={busy} value={note} onChange={event => setNote(event.target.value)} placeholder="That ending stayed with me…"/>
        {reaction && noteChanged && <button type="button" disabled={busy}
          onClick={() => log(reaction)}>Save note</button>}
      </div>
      {!reaction && <p className="post-watch-muted">Your reaction saves your note too.</p>}
      <p className="post-watch-status" role="status">{status}</p>
      {nextUp && <section className="post-watch-next" aria-labelledby={`${id}-next`}>
        <p className="eyebrow">Next up</p>
        <h3 id={`${id}-next`}>{nextUp.heading}</h3>
        <p className="post-watch-muted">{nextUp.items.length ? nextUp.subtitle : "No new picks in this collection just yet."}</p>
        {nextUp.items.length > 0 && <ul className="post-watch-strip">
          {nextUp.items.map(({ movie: nextMovie, reason }) => {
            const saved = savedKeys.has(movieKey(nextMovie));
            return <li key={movieKey(nextMovie)}>
              <button className="post-watch-film" type="button" onClick={() => onOpenMovie(nextMovie)}>
                <span className="post-watch-art" aria-hidden="true"><MovieArt movie={nextMovie}/></span>
                <span>{nextMovie.title}</span>
              </button>
              <p className="post-watch-muted">{[nextMovie.releaseYear, nextMovie.genres[0]].filter(Boolean).join(" · ")}</p>
              <p className="post-watch-reason">{reason}</p>
              <button type="button" className="post-watch-save" aria-disabled={saved || busy} aria-label={saved ? `Saved ${nextMovie.title}` : `Save ${nextMovie.title}`}
                onClick={() => saveNext(nextMovie)}>{saved ? <Check size={14} aria-hidden="true"/> : <Bookmark size={14} aria-hidden="true"/>}{saved ? "Saved" : "Save"}</button>
            </li>;
          })}
        </ul>}
      </section>}
      <footer className="post-watch-footer">
        <Link href={diaryHref} className="text-link" aria-disabled={busy} onNavigate={event => {
          if (!locked.current && !(reaction && noteChanged)) { onClose(); return; }
          event.preventDefault();
          finish(() => { onClose(); router.push(diaryHref); });
        }}>View diary</Link>
        <button type="button" className="primary-button" aria-disabled={busy} onClick={() => finish(onClose)}>Done</button>
      </footer>
    </div>
  </dialog>;
}
