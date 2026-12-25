"use client";

import { useEffect, useRef, useState } from "react";
import { Bookmark, Check, ChevronRight, EyeOff, Heart, Loader2, Plus, RotateCcw, Trophy, X } from "lucide-react";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import { FILMOGRAPHY_LIMIT, FILMOGRAPHY_MIN_VOTES, filmographyProgress, filmStatus, type BulkSave, type FeaturedFilmography, type Filmography, type FilmPerson, type FilmStatus } from "@/lib/filmography";
import { MovieArt } from "./movie-art";
import "./filmography.css";

const STATUS: Record<FilmStatus, { label: string; icon: typeof Check | null }> = {
  loved: { label: "Loved", icon: Heart }, seen: { label: "Seen", icon: Check }, saved: { label: "On watchlist", icon: Bookmark },
  hidden: { label: "Hidden", icon: EyeOff }, unseen: { label: "Unseen", icon: null },
};
const roleLabel = (person: FilmPerson) => person.role === "director" ? "Director" : "Actor";

function useFilmographyData<T>(query: string) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ query: string; data?: T; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    // Safari 16 has AbortController, but not AbortSignal.any.
    const timeout = setTimeout(() => controller.abort(), 15000);
    void (async () => {
      try {
        const response = await fetch(`/api/discovery/filmography?${query}`, { signal: controller.signal });
        const data = await response.json().catch(() => null);
        if (!response.ok || !data) throw new Error(data?.error);
        if (active) setResult({ query, data });
      } catch (error) {
        if (active) setResult({ query, error: (error instanceof Error && error.name === "Error" && error.message) || "Couldn’t load this right now." });
      } finally {
        clearTimeout(timeout);
      }
    })();
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [query, attempt]);
  const current = result?.query === query ? result : undefined;
  return { data: current?.data, error: current?.error, retry: () => { setResult(undefined); setAttempt(n => n + 1); } };
}

function ProgressBar({ loved, seen, total, label }: { loved: number; seen: number; total: number; label: string }) {
  return <div className="filmography-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={loved + seen} aria-valuetext={`${loved + seen} of ${total} seen, ${loved} loved`}>
    <span className="filmography-bar-loved" style={{ width: `${total ? loved / total * 100 : 0}%` }}/>
    <span className="filmography-bar-seen" style={{ width: `${total ? seen / total * 100 : 0}%` }}/>
  </div>;
}

function CompletionBadge({ percent, complete }: { percent: number; complete: boolean }) {
  return <span className={complete ? "filmography-badge is-complete" : "filmography-badge"}>{complete && <Trophy size={12} aria-hidden="true"/>}{complete ? "Complete" : `${percent}%`}</span>;
}

/** Director and lead-cast shortcuts shown inside a film's details. */
export function FilmPeople({ movie, onSelect }: { movie: DiscoveryMovie; onSelect: (person: FilmPerson) => void }) {
  const { data } = useFilmographyData<{ people: FilmPerson[] }>(`film=${movie.tmdbId}`);
  if (!data?.people.length) return null;
  return <div className="film-people">
    <p className="eyebrow">Complete a filmography</p>
    <div>{data.people.map(person => <button key={`${person.id}:${person.role}`} onClick={() => onSelect(person)}><span>{person.name}<small>{roleLabel(person)}</small></span><ChevronRight size={15} aria-hidden="true"/></button>)}</div>
  </div>;
}

export function FilmographyShelf({ entries, onSelect }: { entries: TasteEntry[]; onSelect: (person: FilmPerson) => void }) {
  const { data, error, retry } = useFilmographyData<{ featured: FeaturedFilmography[] }>("featured=1");
  const rows = data?.featured.map(({ person, filmIds }) => ({ person, progress: filmographyProgress(filmIds.map(tmdbId => ({ tmdbId, mediaType: "MOVIE" as const })), entries) }))
    .sort((a, b) => b.progress.watched - a.progress.watched || b.progress.percent - a.progress.percent);
  return <section className="filmography-shelf" aria-labelledby="filmography-shelf-title">
    <p className="eyebrow">One name at a time</p>
    <h2 id="filmography-shelf-title">Filmography tracker<span className="section-dot">.</span></h2>
    <p className="filmography-intro">See how far you’ve come with a director or actor. Open any film’s details to follow its cast and crew too.</p>
    {error ? <p className="filmography-note" role="alert">{error} <button className="text-link" onClick={retry}>Try again</button></p>
      : !rows ? <p className="filmography-note" role="status"><Loader2 size={15} className="animate-spin" aria-hidden="true"/> Loading filmographies…</p>
      : <ul>{rows.map(({ person, progress }) => <li key={`${person.id}:${person.role}`}><button onClick={() => onSelect(person)}>
        <span className="filmography-card-head"><strong>{person.name}</strong><CompletionBadge percent={progress.percent} complete={progress.complete}/></span>
        <small>{roleLabel(person)} · {progress.watched} of {progress.total} seen{progress.loved ? ` · ${progress.loved} loved` : ""}</small>
        <ProgressBar loved={progress.loved} seen={progress.seen} total={progress.total} label={`${person.name} progress`}/>
      </button></li>)}</ul>}
  </section>;
}

export function FilmographyDrawer({ person, entries, busy, onClose, onDetails, onAddRemaining, onUndoAdd }: {
  person: FilmPerson; entries: TasteEntry[]; busy: boolean; onClose: () => void; onDetails: (movie: DiscoveryMovie) => void;
  onAddRemaining: (films: DiscoveryMovie[]) => Promise<{ added: BulkSave[]; synced: boolean } | null>;
  onUndoAdd: (added: BulkSave[]) => Promise<boolean>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { data, error, retry } = useFilmographyData<Filmography>(`person=${person.id}&role=${person.role}`);
  const [added, setAdded] = useState<BulkSave[]>([]);
  const [status, setStatus] = useState("");
  const working = useRef(false);
  useEffect(() => {
    const el = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    el?.showModal();
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; el?.close(); previous?.focus(); };
  }, []);
  const progress = data ? filmographyProgress(data.films, entries) : null;
  const known = new Map(entries.map(entry => [movieKey(entry.movie), entry]));

  async function addRemaining() {
    if (working.current || !progress) return;
    working.current = true;
    const result = await onAddRemaining(progress.remaining);
    working.current = false;
    if (!result) { setStatus("Couldn’t save. Your browser storage may be full or disabled."); return; }
    setAdded(result.added);
    const count = `${result.added.length} ${result.added.length === 1 ? "film" : "films"}`;
    setStatus(!result.added.length ? "Those films already have a choice on your account."
      : result.synced ? `Added ${count} to your watchlist.` : `Added ${count} on this device. Account sync is unavailable; retry with “Sync device choices” in My library.`);
  }
  async function undo() {
    if (working.current) return;
    working.current = true;
    const undone = await onUndoAdd(added);
    working.current = false;
    if (undone) setAdded([]);
    setStatus(undone ? "Undone. Films you’ve rated or logged since are kept." : "Couldn’t undo. Please try again.");
  }

  return <dialog ref={dialog} className="filmography-drawer" onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }} aria-labelledby="filmography-title">
    <header>
      <div><p className="eyebrow">{roleLabel(person)} filmography</p><h2 id="filmography-title">{person.name}</h2></div>
      <button autoFocus className="icon-button" onClick={onClose} aria-label="Close filmography"><X size={20}/></button>
    </header>
    <div className="filmography-content">
      {error ? <p className="filmography-note" role="alert">{error} <button className="text-link" onClick={retry}>Try again</button></p>
        : !data || !progress ? <p className="filmography-note" role="status"><Loader2 size={15} className="animate-spin" aria-hidden="true"/> Loading filmography…</p>
        : <>
          <div className="filmography-summary">
            <div><p><strong>{progress.watched}</strong> of {progress.total} seen</p><CompletionBadge percent={progress.percent} complete={progress.complete}/></div>
            <ProgressBar loved={progress.loved} seen={progress.seen} total={progress.total} label={`${person.name} progress`}/>
            <ul><li className="is-loved">{progress.loved} loved</li><li className="is-seen">{progress.seen} other seen</li><li>{progress.total - progress.watched} unseen</li></ul>
          </div>
          <ul className="filmography-films">{data.films.map(film => {
            const state = filmStatus(known.get(movieKey(film)));
            const { label, icon: Icon } = STATUS[state];
            return <li key={film.tmdbId}><button onClick={() => onDetails(known.get(movieKey(film))?.movie ?? film)}>
              <span className="filmography-poster"><MovieArt movie={film}/></span>
              <span className="filmography-film-copy"><strong>{film.title}</strong><small>{film.releaseYear}</small></span>
              <span className={`filmography-status is-${state}`}>{Icon && <Icon size={12} aria-hidden="true"/>}{label}</span>
            </button></li>;
          })}</ul>
          <p className="filmography-fineprint">Released feature films {person.role === "director" ? "they directed" : "with a leading role"} and at least {FILMOGRAPHY_MIN_VOTES} TMDB ratings{data.capped ? `, limited to the ${FILMOGRAPHY_LIMIT} most rated` : ""}. Tap a film to log it as watched.</p>
        </>}
    </div>
    {progress && <footer>
      {status && <p role="status">{status}{added.length > 0 && <button className="text-link" disabled={busy} onClick={() => void undo()}><RotateCcw size={14}/>Undo</button>}</p>}
      <button className="primary-button" disabled={busy || !progress.remaining.length} onClick={() => void addRemaining()}>
        {progress.remaining.length ? <><Plus size={17}/>Add {progress.remaining.length} remaining to watchlist</> : <><Check size={17}/>Nothing left to add</>}
      </button>
      {progress.hidden > 0 && <small>{progress.hidden} hidden {progress.hidden === 1 ? "film stays" : "films stay"} off your watchlist.</small>}
    </footer>}
  </dialog>;
}
