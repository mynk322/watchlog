"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, Check, Copy, Heart, Users, X } from "lucide-react";
import { type RoomFilm, type RoomState } from "@/lib/swipe-room";
import { WATCH_COUNTRIES } from "@/lib/watch-providers";
import { forgetRoomCreatorToken, roomCreatorToken } from "./room-creator-token";
import "./swipe-together.css";

function Poster({ film }: { film: RoomFilm }) {
  const [failed, setFailed] = useState(false);
  // eslint-disable-next-line @next/next/no-img-element -- bounded TMDB artwork with an offline fallback
  return film.posterUrl && !failed ? <img src={film.posterUrl} alt={`${film.title} poster`} draggable={false} onError={() => setFailed(true)} /> : <div className="together-art-fallback">{film.title}</div>;
}

export function SwipeTogetherRoom({ id, enabled, valid }: { id: string; enabled: boolean; valid: boolean }) {
  const [room, setRoom] = useState<RoomState | null>(null);
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(!valid);
  const [deleted, setDeleted] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteToken, setDeleteToken] = useState<string>();
  const [shareUrl, setShareUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const sequence = useRef(0);
  const acting = useRef(false);
  const reducedMotion = useReducedMotion();
  const endpoint = `/api/swipe-rooms/${id}`;
  const invalidateRequests = useCallback(() => { ++sequence.current; }, []);

  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    const response = await fetch(endpoint, { cache: "no-store" });
    const result = await response.json();
    if (request !== sequence.current) return;
    if (response.status === 404) { setMissing(true); setRoom(null); return; }
    if (!response.ok) throw new Error(result.error ?? "Couldn’t sync this room.");
    setRoom(result);
    setError("");
    return result as RoomState;
  }, [endpoint]);

  useEffect(() => {
    if (!enabled || !valid || missing || deleted) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function sync() {
      let delay = 2000;
      try {
        if (document.visibilityState === "visible" && !acting.current) await refresh();
      } catch (error) {
        if (!disposed) setError(error instanceof Error ? error.message : "Couldn’t sync this room.");
        delay = 15_000; // Back off during outages or rate limiting; never spin on a failed request.
      }
      if (!disposed) timer = setTimeout(sync, delay);
    }
    queueMicrotask(() => {
      if (disposed) return;
      setShareUrl(`${window.location.origin}/swipe-together/${id}`);
      setDeleteToken(roomCreatorToken(id));
      void sync();
    });
    return () => { disposed = true; clearTimeout(timer); invalidateRequests(); };
  }, [enabled, valid, id, refresh, missing, deleted, invalidateRequests]);

  async function act(method: "POST" | "PUT", swipe?: { tmdbId: number; liked: boolean }) {
    if (acting.current) return;
    acting.current = true;
    ++sequence.current;
    setPending(true);
    setError("");
    try {
      const response = await fetch(endpoint, { method, headers: { "Content-Type": "application/json" },
        ...(swipe ? { body: JSON.stringify(swipe) } : {}) });
      const result = await response.json();
      if (response.status === 404) { setMissing(true); setRoom(null); return; }
      if (!response.ok) throw new Error(result.error ?? "Couldn’t save your swipe. Try again.");
      const updated = await refresh();
      if (method === "POST" && updated && !updated.joined) throw new Error("Allow cookies for Watchlog to join and keep your swipes.");
    } catch (error) { setError(error instanceof Error ? error.message : "Couldn’t save your swipe. Try again."); }
    finally { acting.current = false; setPending(false); }
  }

  async function remove() {
    if (!deleteToken || acting.current) return;
    acting.current = true;
    setPending(true);
    try {
      const response = await fetch(endpoint, { method: "DELETE", headers: { Authorization: `Bearer ${deleteToken}` } });
      if (!response.ok && response.status !== 404) throw new Error((await response.json()).error ?? "Couldn’t delete this room.");
      ++sequence.current;
      forgetRoomCreatorToken(id);
      setDeleted(true);
      setRoom(null);
    } catch (error) { setError(error instanceof Error ? error.message : "Couldn’t delete this room."); }
    finally { acting.current = false; setPending(false); }
  }

  const match = room?.films.find(film => film.tmdbId === room.matchId);
  const nextFilm = room?.films.find(film => !room.choices.some(choice => choice.tmdbId === film.tmdbId));
  const unavailable = !enabled || missing || deleted;

  return <div className="together-page together-room">
    <Link href="/swipe-together" className="together-back"><ArrowLeft size={16} /> Swipe Together</Link>
    <header><p className="eyebrow">SAME FILMS. YOUR OWN PHONE.</p><h1>{room?.title ?? "Swipe Together"}</h1>
      {room && <p className="together-room-info"><span><Users size={15} /> {room.people} {room.people === 1 ? "person" : "people"} joined</span><span>At home in {WATCH_COUNTRIES[room.country]}</span></p>}
    </header>
    {unavailable ? <section className="together-panel" role="status"><h2>{deleted ? "Room deleted" : missing ? "This room is no longer available" : "Rooms aren’t available here yet"}</h2>
      <p className="together-note">{deleted ? "The link no longer works for anyone. Your room and its swipes have been removed." : missing ? "It may have expired or been deleted. Rooms last 24 hours." : "This preview doesn’t have a room service. Solo swipe still works."}</p>
      <Link href={enabled ? "/swipe-together" : "/swipe"} className="secondary-button">{enabled ? "Start a new room" : "Try solo swipe"}</Link></section> : <>
      {error && <p role="alert" className="together-error">{error} Your last saved swipes are safe.</p>}
      {!room && <p role="status">{error ? "Waiting to reconnect…" : "Opening your room…"}</p>}
      {room && <>
        {match ? <motion.section className="together-match" role="status" aria-live="polite" initial={reducedMotion ? false : { scale: .94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
          <div className="together-match-heart" aria-hidden="true"><Heart size={40} fill="currentColor" /><Heart size={28} fill="currentColor" /></div>
          <p className="eyebrow">THE DEBATE IS OVER</p><h2>It’s a match!</h2>
          <p>At least two of you want to watch this. Movie night, sorted.</p>
          <div className="together-match-film"><Poster key={match.tmdbId} film={match} /><div><h3>{match.title}</h3><p>{match.releaseYear} · ★ {match.rating.toFixed(1)}</p></div></div>
          <p className="together-note">{match.offers}</p>
          <a href={match.watchUrl} target="_blank" rel="noopener noreferrer" className="primary-button">Where to watch {match.title}</a>
          <p className="together-note">Offers for {WATCH_COUNTRIES[room.country]} · Availability and prices can change.</p>
        </motion.section> : !room.joined ? <section className="together-panel together-invite">
          <div className="together-symbol" aria-hidden="true"><Users size={32} /><Heart size={28} /></div>
          <h2>Your next movie night starts here</h2><p>{room.films.length} films with confirmed at-home options. Swipe right to like, left to pass. When any two friends like the same film, everyone sees the match.</p>
          <button className="primary-button" disabled={pending} onClick={() => void act("POST")}>{pending ? "Joining…" : "Join & start swiping"}</button>
          <p className="together-note">No signup. Just your own phone and this link.</p>
        </section> : nextFilm ? <section aria-label="Shared film deck" className="together-deck">
          <div className="together-deck-progress"><span>{room.choices.length + 1} / {room.films.length}</span><span>{room.people < 2 ? "Invite a friend to find a match" : "Two likes make a match"}</span></div>
          <motion.article key={nextFilm.tmdbId} className="together-film" drag={pending ? false : "x"} dragConstraints={{ left: 0, right: 0 }} dragElastic={.25}
            onDragEnd={(_event, info) => { if (Math.abs(info.offset.x) > 60 && !pending) void act("PUT", { tmdbId: nextFilm.tmdbId, liked: info.offset.x > 0 }); }}
            initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <div className="together-poster"><Poster key={nextFilm.tmdbId} film={nextFilm} /></div>
            <div className="together-film-copy"><p className="together-note">{nextFilm.releaseYear} · ★ {nextFilm.rating.toFixed(1)} · At-home options confirmed</p>
              <h2>{nextFilm.title}</h2><p className="together-overview">{nextFilm.overview}</p>
              <p className="together-offers">{nextFilm.offers}</p></div>
          </motion.article>
          <div className="together-swipe-actions">
            <button className="secondary-button" disabled={pending} onClick={() => void act("PUT", { tmdbId: nextFilm.tmdbId, liked: false })}><X size={22} /> Pass</button>
            <button className="primary-button" disabled={pending} onClick={() => void act("PUT", { tmdbId: nextFilm.tmdbId, liked: true })}><Heart size={22} /> Like</button>
          </div><p className="together-note together-hint" role="status">{pending ? "Saving your swipe…" : "Swipe the card or use the buttons. Your choices stay private."}</p>
        </section> : <section className="together-panel" role="status"><Heart size={30} /><h2>{room.people < 2 ? "Your picks are in. Invite a friend!" : "You’ve finished the deck"}</h2><p>Keep this room open while your friends swipe. We’ll show the match here as soon as two likes line up.</p><p className="together-note">If everyone finishes without a match, start a new room and give another film a chance.</p></section>}
        <section className="together-share together-panel">
          <h2>Bring your friends</h2><p className="together-note">Anyone with this link can join, up to 20 people.</p>
          <div className="together-share-controls"><input aria-label="Room link" value={shareUrl} readOnly onFocus={event => event.currentTarget.select()} />
            <button className="secondary-button" onClick={async () => {
              try { await navigator.clipboard.writeText(shareUrl); setCopied(true); }
              catch { setError("Select the room link and copy it to invite your friends."); }
            }}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? "Copied" : "Copy link"}</button></div>
        </section>
        <p className="together-note">Room expires {new Date(room.expiresAt).toLocaleString()}. No names or accounts.<br />Film data: TMDB · Watch availability: JustWatch via TMDB</p>
        {deleteToken && <div className="together-delete">{confirmDelete ? <><p>Delete this room and everyone’s swipes?</p><button className="secondary-button" disabled={pending} onClick={() => void remove()}>Yes, delete room</button><button className="text-link" disabled={pending} onClick={() => setConfirmDelete(false)}>Keep room</button></> : <button className="text-link" disabled={pending} onClick={() => setConfirmDelete(true)}>Delete room</button>}</div>}
      </>}
    </>}
  </div>;
}
