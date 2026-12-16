"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ExternalLink, Heart, RotateCcw, SkipForward, Sparkles, ThumbsDown, Users, X } from "lucide-react";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import { blendTonight, parseTasteBlend, tasteCompatibility } from "@/lib/taste-blend";
import { MovieArt } from "./movie-art";
import { MovieMeta } from "./movie-detail-dialog";
import "./taste-blend.css";

const subscribeHash = (callback: () => void) => { window.addEventListener("hashchange", callback); return () => window.removeEventListener("hashchange", callback); };
const getHash = () => window.location.hash;
const serverHash = () => null;

export function TasteBlend({ catalog, day, live }: { catalog: DiscoveryMovie[]; day: string; live: boolean }) {
  const hash = useSyncExternalStore(subscribeHash, getHash, serverHash);
  const favourites = useMemo(() => hash ? parseTasteBlend(hash) : null, [hash]);
  if (hash === null) return <div className="blend-page"><p role="status">Opening your friend’s taste…</p></div>;
  if (!favourites) return <div className="blend-page"><div className="blend-empty"><Users size={32}/><h1>This taste link is incomplete.</h1><p>Ask your friend to copy a fresh invite from My taste. Nothing has been added to your profile.</p><Link href="/taste" className="primary-button">Explore my own taste <ArrowRight size={17}/></Link></div></div>;
  return <BlendSession key={hash} favourites={favourites} catalog={catalog} day={day} live={live}/>;
}

type Choice = { movie: DiscoveryMovie; action: "love" | "dislike" | "skip" };

function BlendSession({ favourites, catalog, day, live }: { favourites: DiscoveryMovie[]; catalog: DiscoveryMovie[]; day: string; live: boolean }) {
  // Comparison is intentionally ephemeral: never read or write either person’s taste store/account.
  const sender = useMemo(() => favourites.map(movie => catalog.find(item => movieKey(item) === movieKey(movie)) ?? movie), [favourites, catalog]);
  const deck = useMemo(() => [...new Map([...sender, ...catalog].map(movie => [movieKey(movie), movie])).values()], [sender, catalog]);
  const [started, setStarted] = useState(false);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [finished, setFinished] = useState(false);
  const [selected, setSelected] = useState<DiscoveryMovie | null>(null);
  const [feedback, setFeedback] = useState("");
  const [locked, setLocked] = useState(false);
  const lock = useRef(false);
  const cancelled = useRef(false);
  const reducedMotion = useReducedMotion();
  const entries: TasteEntry[] = choices.filter(choice => choice.action !== "skip").map(choice => ({ movie: choice.movie, action: choice.action === "love" ? "love" : "dislike", updatedAt: "" }));
  const movie = deck.find(item => !choices.some(choice => movieKey(choice.movie) === movieKey(item)));
  const score = tasteCompatibility(sender, entries);
  const picks = useMemo(() => blendTonight(catalog, sender, choices.filter(choice => choice.action !== "skip").map(choice => ({ movie: choice.movie, action: choice.action === "love" ? "love" : "dislike", updatedAt: "" })), day), [catalog, sender, choices, day]);

  async function choose(action: Choice["action"]) {
    if (!movie || lock.current) return;
    lock.current = true;
    setLocked(true);
    setChoices(current => [...current, { movie, action }]);
    setFeedback(`${movie.title}: ${action === "love" ? "loved it" : action === "dislike" ? "not for me" : "skipped"}.`);
    if (action !== "skip" && entries.length + 1 >= 5) setFinished(true);
    // One physical gesture must not rate the next, unseen card too.
    await new Promise(resolve => setTimeout(resolve, reducedMotion ? 120 : 240));
    lock.current = false;
    setLocked(false);
  }
  function undo() { if (lock.current) return; setChoices(current => current.slice(0, -1)); setFinished(false); setFeedback("Last choice undone."); }

  return <div className="blend-page">
    <div className="blend-topline"><span><Users size={16}/> A movie night for two</span><span>No signup needed</span></div>
    {!started ? <>
      <section className="blend-welcome"><p className="eyebrow">Good taste. Better together.</p><h1>Your taste, <em>together.</em></h1><p>Your friend brought the favourites. Bring a few of yours and find something you’ll both want to watch.</p><button className="primary-button" onClick={() => setStarted(true)}>Find our taste match <ArrowRight size={18}/></button><small>5 quick ratings · skip anything you haven’t seen</small></section>
      <section className="blend-favourites" aria-labelledby="friend-favourites"><h2 id="friend-favourites">Your friend’s favourites</h2><div>{sender.map(item => <article key={movieKey(item)}><div className="blend-mini-art"><MovieArt movie={item}/></div><h3>{item.title}</h3></article>)}</div></section>
    </> : !finished ? <section className="blend-rating" aria-label="Compare your taste">
      <div className="blend-rating-heading"><p className="eyebrow">A few films. Your honest take.</p><h1>Have you seen it?</h1><p>Only rate what you know. Skipping won’t affect your match.</p><div className="blend-progress"><span>{entries.length < 5 ? `${entries.length} of 5 ratings` : `${entries.length} films rated`}</span><span>{Math.max(0, 3 - entries.length) ? `${3 - entries.length} more to unlock a score` : "Your early match is ready"}</span></div><div className="progress-track"><span style={{ width: `${Math.min(1, entries.length / 5) * 100}%` }}/></div></div>
      {movie ? <>
        <motion.article key={movieKey(movie)} className="blend-swipe-card" initial={{ opacity: 0 }} animate={{ opacity: 1 }} drag={reducedMotion || locked ? false : "x"} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.65} onPointerDown={() => { cancelled.current = false; }} onPointerCancelCapture={() => { cancelled.current = true; }} onDragEnd={(event, info) => { if (cancelled.current || event.type.includes("cancel")) return; if (info.offset.x > 85) void choose("love"); else if (info.offset.x < -85) void choose("dislike"); }} style={{ touchAction: "pan-y" }}>
          <MovieArt movie={movie} eager/><div className="blend-card-shade"/><div className="blend-card-copy"><span>{sender.some(item => movieKey(item) === movieKey(movie)) ? "Your friend loves this" : "What’s your take?"}</span><h2>{movie.title}</h2><MovieMeta movie={movie}/></div>
        </motion.article>
        <div className="blend-controls"><button disabled={locked} onClick={() => void choose("dislike")}><ThumbsDown size={21}/>Not for me</button><button disabled={locked} onClick={() => void choose("love")}><Heart size={23}/>Loved it</button></div><button className="blend-skip" disabled={locked} onClick={() => void choose("skip")}>Haven’t seen it <SkipForward size={16}/></button>
      </> : <div className="blend-empty"><Sparkles size={28}/><h2>No need to guess.</h2><p>You’ve explored this collection. We can still suggest a place to start{entries.length < 3 ? "; a score needs at least 3 ratings" : ""}.</p><button className="primary-button" onClick={() => setFinished(true)}>See our picks <ArrowRight size={17}/></button></div>}
      <div className="blend-rating-footer"><button className="text-link" disabled={!choices.length || locked} onClick={undo}><RotateCcw size={15}/>Undo</button><button className="text-link" disabled={locked} onClick={() => setFinished(true)}>{entries.length >= 3 ? "See our match" : "See picks without a score"}<ArrowRight size={16}/></button></div>
    </section> : <>
      <section className="blend-result" aria-labelledby="blend-result-title"><p className="eyebrow">Different favourites. Shared possibilities.</p><h1 id="blend-result-title">{score === null ? "A place to start, together." : "Here’s your taste match."}</h1>{score !== null ? <><div className="blend-score"><strong>{score}<span>%</span></strong><span>taste compatibility</span></div><p>{score >= 75 ? "Plenty of common ground for a good movie night." : score >= 40 ? "A little overlap. A little discovery. That’s a good mix." : "Different tastes? Meet in the middle for tonight."}</p><small>An early estimate from {entries.length} ratings: agreement on favourites and genre overlap. Not a verdict on your friendship.</small></> : <p>We need at least 3 ratings with shared-film or genre information for a score. Your picks below are a starting point, not a measured match.</p>}<button className="text-link" onClick={() => { setFinished(false); if (!movie) setChoices([]); }}>Keep rating <ArrowRight size={16}/></button></section>
      <section className="blend-picks" aria-labelledby="blend-picks-title"><p className="eyebrow">Less deciding. More watching.</p><h2 id="blend-picks-title">A pick for both of us tonight.</h2><p>Two tastes, equal say. We balance each person’s recommendations and leave out films either of you rated.</p>{!live && <p className="blend-source">From Watchlog’s starter collection · live discovery unavailable</p>}<div className="blend-pick-grid">{picks.map((item, index) => <button key={movieKey(item)} className="blend-pick" onClick={() => setSelected(item)} aria-label={`Details for ${item.title}`}><div className="blend-pick-art"><MovieArt movie={item}/><span>{index === 0 ? "Tonight’s pick" : `0${index + 1}`}</span></div><h3>{item.title}</h3><p>{item.releaseYear} · {item.genres.slice(0, 2).join(" / ") || "Discover"}</p></button>)}</div>{!picks.length && <div className="blend-empty"><p>You’ve rated this whole collection. Try again with a few different ratings.</p><button className="secondary-button" onClick={() => { setChoices([]); setFinished(false); }}>Start over</button></div>}</section>
    </>}
    <p className="blend-privacy">Just this comparison. Your friend’s favourites and your ratings here never enter your personal profile. Refreshing clears your ratings.</p>
    <Link className="text-link blend-own-taste" href="/taste">Explore my own taste <ArrowRight size={16}/></Link>
    <p className="sr-only" role="status">{feedback}</p>
    {selected && <BlendMovieDialog movie={selected} onClose={() => setSelected(null)}/>}
  </div>;
}

function BlendMovieDialog({ movie, onClose }: { movie: DiscoveryMovie; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    element?.showModal();
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; element?.close(); previous?.focus(); };
  }, []);
  return <dialog ref={dialog} className="movie-dialog" aria-labelledby="blend-movie-title" onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}><div className="dialog-inner"><div className="dialog-art"><MovieArt movie={movie} backdrop eager/><button autoFocus className="icon-button close-dialog" onClick={onClose} aria-label="Close movie details"><X size={20}/></button></div><div className="dialog-copy"><p className="eyebrow">Your movie night shortlist</p><h2 id="blend-movie-title">{movie.title}</h2><MovieMeta movie={movie}/><p className="movie-synopsis">{movie.overview || "Open TMDB for the full story and more details about this title."}</p><div className="genre-chips">{movie.genres.map(genre => <span key={genre}>{genre}</span>)}</div><a className="watch-link" href={`https://www.themoviedb.org/${movie.mediaType === "TV" ? "tv" : "movie"}/${movie.tmdbId}/watch?locale=IN`} target="_blank" rel="noopener noreferrer">Check where to watch in India <ExternalLink size={15}/></a><p className="provider-note">Availability via TMDB / JustWatch. Services and prices may change.</p></div></div></dialog>;
}
