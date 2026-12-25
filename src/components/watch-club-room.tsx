"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Clapperboard, Copy, Plus, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { STARTER_CATALOG } from "@/lib/starter-catalog";
import type { SearchResultDTO } from "@/lib/types";
import {
  CLUB_REACTIONS, CLUB_REACTION_KINDS, WATCH_CLUB_MAX_MEMBERS, WATCH_CLUB_MEMBER_NAME_LIMIT,
  clubCreatorKey, isClubToken, normalizeClubRating, parseClubAction, parseClubJoin, pickBestUnwatchedFilm,
  type ClubAction, type ClubFilm, type ClubState,
} from "@/lib/watch-club";
import { applyClubPreviewAction, clubPreviewKey, readClubPreview, WATCH_CLUB_PREVIEW_NOTE } from "@/lib/watch-club-preview";
import "./watch-club.css";

const missingClub = "This club has expired, was deleted, or doesn’t exist.";
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Something went wrong. Try again.";
const starterFilms = STARTER_CATALOG.filter(film => film.mediaType === "MOVIE");

function AddFilms({ club, busy, searchEnabled, act }: {
  club: ClubState; busy: boolean; searchEnabled: boolean; act: (action: ClubAction) => void;
}) {
  const [query, setQuery] = useState("");
  const [online, setOnline] = useState<SearchResultDTO[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState("");
  const search = query.trim().toLowerCase();
  const films = new Map([...online, ...starterFilms.filter(film => film.title.toLowerCase().includes(search))]
    .filter(film => film.mediaType === "MOVIE").map(film => [film.tmdbId, film]));
  const results = [...films.values()].slice(0, 8);

  async function searchOnline(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!searchEnabled || search.length < 2 || searching) return;
    setSearching(true);
    setSearchMessage("");
    try {
      const response = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Online search is unavailable. You can still add starter films.");
      setOnline(result.results);
      if (!result.results.some((film: SearchResultDTO) => film.mediaType === "MOVIE")) setSearchMessage("No online films found.");
    } catch (error) { setSearchMessage(errorMessage(error)); }
    finally { setSearching(false); }
  }

  function addFilm({ tmdbId, title, posterUrl, releaseYear, genres, voteAverage }: SearchResultDTO | typeof starterFilms[number]) {
    const action = parseClubAction({ type: "add_film", film: { tmdbId, title, posterUrl, releaseYear, genres, rating: normalizeClubRating(voteAverage) } });
    if (action) act(action);
    else setSearchMessage("This film’s details couldn’t be added. Try another film.");
  }

  return <section className="watch-club-panel" aria-labelledby="club-add">
    <h2 id="club-add">Add films</h2>
    <form className="watch-club-search" onSubmit={searchOnline}>
      <label>Find a film<input type="search" value={query} maxLength={100} placeholder="Try Arrival" disabled={searching}
        onChange={event => { setQuery(event.target.value); setOnline([]); setSearchMessage(""); }} /></label>
      {searchEnabled && <button type="submit" className="secondary-button" disabled={search.length < 2 || searching}>
        {searching ? "Searching…" : "Search TMDB"}
      </button>}
    </form>
    {searchMessage && <p role="status" className="watch-club-note">{searchMessage}</p>}
    {results.length ? <ul className="watch-club-results">
      {results.map(film => {
        const added = club.films.some(item => item.tmdbId === film.tmdbId);
        return <li key={film.tmdbId}>
          <span>{film.title}{film.releaseYear && <small> · {film.releaseYear}</small>}</span>
          <button type="button" className="secondary-button" disabled={busy || added} aria-label={added ? `${film.title} added` : `Add ${film.title}`}
            onClick={() => addFilm(film)}>
            {!added && <Plus size={14} aria-hidden />} {added ? "Added" : "Add"}
          </button>
        </li>;
      })}
    </ul> : <p className="watch-club-note">No starter films match. {searchEnabled ? "Try searching TMDB." : "Try a different title."}</p>}
  </section>;
}

function FilmDetails({ film }: { film: ClubFilm }) {
  const [failed, setFailed] = useState(false);
  return <div className="watch-club-film-details">
    {film.posterUrl && !failed ? <Image src={film.posterUrl} width={42} height={63} alt="" unoptimized onError={() => setFailed(true)} />
      : <span className="watch-club-poster-fallback"><Clapperboard size={17} aria-hidden /></span>}
    <div><h3>{film.title}{film.releaseYear && <small> · {film.releaseYear}</small>}</h3>
      <p className="watch-club-note">Added by {film.addedByName}</p></div>
  </div>;
}

export function WatchClubRoom({ id, enabled, valid, searchEnabled }: {
  id: string; enabled: boolean; valid: boolean; searchEnabled: boolean;
}) {
  const [club, setClub] = useState<ClubState | null>(null);
  const [missing, setMissing] = useState(!valid);
  const [error, setError] = useState("");
  const [syncError, setSyncError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPick, setShowPick] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [deleteToken, setDeleteToken] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const sequence = useRef(0);
  const acting = useRef(false);
  const endpoint = `/api/watch-clubs/${id}`;
  const invalidateRequests = useCallback(() => { ++sequence.current; }, []);

  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    if (!enabled) {
      const local = readClubPreview(id);
      setClub(local);
      setMissing(!local);
      setSyncError("");
      return;
    }
    const response = await fetch(endpoint, { cache: "no-store" });
    const result = await response.json();
    if (request !== sequence.current) return;
    if (response.status === 404) { setClub(null); setMissing(true); return; }
    if (!response.ok) throw new Error(result.error ?? "Couldn’t sync the club.");
    setClub(result);
    setSyncError("");
  }, [enabled, endpoint, id]);

  useEffect(() => {
    if (!valid || missing) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function sync() {
      let delay = 5000;
      try {
        if (!acting.current && (!enabled || document.visibilityState === "visible")) await refresh();
      } catch (error) {
        if (!disposed && !acting.current) setSyncError(errorMessage(error));
        delay = 15_000;
      }
      if (!disposed) timer = setTimeout(sync, delay);
    }
    queueMicrotask(() => {
      if (disposed) return;
      if (enabled) {
        setShareUrl(window.location.href.split(/[?#]/, 1)[0]);
        try {
          const token = localStorage.getItem(clubCreatorKey(id));
          if (token && isClubToken(token)) setDeleteToken(token);
        } catch { /* The club can still be used without browser storage. */ }
      }
      void sync();
    });
    return () => { disposed = true; clearTimeout(timer); invalidateRequests(); };
  }, [enabled, id, invalidateRequests, missing, refresh, valid]);

  async function act(method: "POST" | "PUT" | "DELETE", input?: { displayName: string } | ClubAction) {
    if (acting.current) return;
    acting.current = true;
    invalidateRequests();
    setBusy(true);
    setError("");
    try {
      if (enabled) {
        const response = await fetch(endpoint, {
          method,
          headers: method === "DELETE" ? { Authorization: `Bearer ${deleteToken}` } : { "Content-Type": "application/json" },
          body: input && JSON.stringify(input),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Couldn’t update the club.");
        if (method === "DELETE") {
          setMissing(true);
          localStorage.removeItem(clubCreatorKey(id));
          return;
        }
      } else if (method === "DELETE") {
        localStorage.removeItem(clubPreviewKey(id));
      } else if (input && "type" in input) {
        const local = readClubPreview(id);
        if (!local) { setMissing(true); return; }
        localStorage.setItem(clubPreviewKey(id), JSON.stringify(applyClubPreviewAction(local, input)));
      }
      if (input && "type" in input && (input.type === "toggle_watched" || input.type === "remove_film")) setShowPick(false);
      try { await refresh(); } catch (error) { setSyncError(errorMessage(error)); }
    } catch (error) { setError(errorMessage(error)); }
    finally { acting.current = false; setBusy(false); }
  }

  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = parseClubJoin({ displayName: new FormData(event.currentTarget).get("displayName") });
    if (input) void act("POST", input);
    else setError("Enter a display name.");
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
    } catch { setError("Couldn’t copy automatically. Select the club link to copy it manually."); }
  }

  const joined = club?.me != null;
  const pick = club && showPick ? pickBestUnwatchedFilm(club) : null;
  const queue = club?.films.filter(film => !film.watchedAt) ?? [];
  const history = club?.films.filter(film => film.watchedAt).sort((a, b) => (b.watchedAt ?? "").localeCompare(a.watchedAt ?? "")) ?? [];
  const update = (action: ClubAction) => { void act("PUT", action); };

  function renderFilms(films: ClubFilm[], watched: boolean) {
    if (!films.length) return <p className="watch-club-note">{watched ? "No watched films yet." : "No unwatched films yet. Add a film to start the queue."}</p>;
    return <ul className="watch-club-films">{films.map(film => <li key={film.tmdbId}>
      <FilmDetails film={film} />
      {watched && <div className="watch-club-actions" aria-label={`Reactions for ${film.title}`}>
        {CLUB_REACTION_KINDS.map(kind => joined
          ? <button type="button" key={kind} className="secondary-button" disabled={busy} aria-pressed={film.myReaction === kind}
            aria-label={`${CLUB_REACTIONS[kind]} ${film.title}, ${film.reactions[kind]} reactions`}
            onClick={() => update({ type: "react", tmdbId: film.tmdbId, kind })}>{CLUB_REACTIONS[kind]} · {film.reactions[kind]}</button>
          : <span key={kind} className="watch-club-chip">{CLUB_REACTIONS[kind]} · {film.reactions[kind]}</span>)}
      </div>}
      {joined && <div className="watch-club-actions">
        <button type="button" className="secondary-button" disabled={busy} aria-label={`Mark ${film.title} as ${watched ? "unwatched" : "watched"}`}
          onClick={() => update({ type: "toggle_watched", tmdbId: film.tmdbId, watched: !watched })}>{watched ? "Mark unwatched" : "Mark as Watched"}</button>
        {!watched && <button type="button" className="secondary-button" disabled={busy} aria-label={`Remove ${film.title}`}
          onClick={() => update({ type: "remove_film", tmdbId: film.tmdbId })}>Remove</button>}
      </div>}
    </li>)}</ul>;
  }

  return <div className="watch-club">
    <Link className="watch-club-back" href="/watch-club"><ArrowLeft size={16} aria-hidden /> Watch Club</Link>
    {missing ? <section className="watch-club-panel"><h1>Club not found</h1><p>{enabled ? missingClub : "This preview isn’t stored in this browser or has expired."}</p>
      <Link href="/watch-club" className="primary-button">Start a club</Link></section> : <>
      {syncError && <p role="status" className="watch-club-error">{syncError} Retrying automatically.</p>}
      {!club ? !syncError && <p role="status" className="watch-club-note">Opening Watch Club…</p> : <>
        <header><p className="eyebrow">{enabled ? "The shared screening room" : "Watch Club preview"}</p><h1>{club.name}</h1>
          {!enabled && <p className="watch-club-note">{WATCH_CLUB_PREVIEW_NOTE}</p>}
        </header>
        <section className="watch-club-panel" aria-labelledby="club-members">
          <h2 id="club-members">Members <small>{club.members.length}/{WATCH_CLUB_MAX_MEMBERS}</small></h2>
          <ul className="watch-club-actions">{club.members.map(member => <li className="watch-club-chip" key={member.id}>
            {member.displayName}{member.id === club.me && " (you)"}
          </li>)}</ul>
          {enabled && shareUrl && <div className="watch-club-share">
            <input aria-label="Club link" readOnly value={shareUrl} onFocus={event => event.currentTarget.select()} />
            <button type="button" className="secondary-button" onClick={copyLink}><Copy size={15} aria-hidden /> {copied ? "Link copied" : "Copy Link"}</button>
          </div>}
        </section>
        {error && <p role="alert" className="watch-club-error">{error}</p>}
        {!joined && (club.members.length < WATCH_CLUB_MAX_MEMBERS
          ? <form className="watch-club-panel" onSubmit={join}>
            <h2>Join this club</h2><label>Your display name<input name="displayName" required maxLength={WATCH_CLUB_MEMBER_NAME_LIMIT} /></label>
            <button className="primary-button" disabled={busy} type="submit">Join Watch Club</button>
          </form> : <p className="watch-club-note">This club is full. You can still view its watchlist.</p>)}
        {joined && <section className="watch-club-panel watch-club-picker" aria-label="Consensus picker">
          <button type="button" className="primary-button" onClick={() => setShowPick(true)} disabled={busy}>
            <Sparkles size={18} aria-hidden /> Best Unwatched Pick for the Club
          </button>
          <div aria-live="polite">{showPick && (pick ? <div className="watch-club-winner">
            <p className="eyebrow">The club’s next pick</p><FilmDetails key={pick.film.tmdbId} film={pick.film} /><p>{pick.reason}</p>
            <button type="button" className="secondary-button" disabled={busy}
              onClick={() => update({ type: "toggle_watched", tmdbId: pick.film.tmdbId, watched: true })}>Mark as Watched</button>
          </div> : <p className="watch-club-note">Nothing unwatched to pick yet. Add a film to the queue.</p>)}</div>
        </section>}
        <div className="watch-club-columns">
          {joined && <AddFilms club={club} busy={busy} searchEnabled={searchEnabled} act={update} />}
          <div className="watch-club-lists">
            <section className="watch-club-panel"><h2>Unwatched queue <small>{queue.length}</small></h2>{renderFilms(queue, false)}</section>
            <section className="watch-club-panel"><h2>Watched history <small>{history.length}</small></h2>{renderFilms(history, true)}</section>
          </div>
        </div>
        {(deleteToken || !enabled) && <div className="watch-club-actions watch-club-note">
          {confirmDelete ? <>
            <p>Delete the club and its watchlist?</p>
            <button type="button" className="secondary-button" disabled={busy} onClick={() => void act("DELETE")}>Yes, delete club</button>
            <button type="button" className="secondary-button" disabled={busy} onClick={() => setConfirmDelete(false)}>Cancel</button>
          </> : <button type="button" className="secondary-button" onClick={() => setConfirmDelete(true)}>Delete {enabled ? "club" : "preview"}</button>}
        </div>}
      </>}
    </>}
  </div>;
}
