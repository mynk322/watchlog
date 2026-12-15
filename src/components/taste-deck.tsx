"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowDown, ArrowLeft, ArrowRight, Bookmark, Check, Heart, RotateCcw, SkipForward, ThumbsDown } from "lucide-react";
import { movieKey, type DiscoveryMovie, type TasteAction, type TasteEntry } from "@/lib/discovery-types";
import { MovieArt } from "./movie-art";
import { MovieMeta } from "./movie-detail-dialog";

export function TasteDeck({ catalog, entries, onAction, onUndo, canUndo, busy, skipped, onSkip, onResetSkipped }: {
  catalog: DiscoveryMovie[]; entries: TasteEntry[]; onAction: (movie: DiscoveryMovie, action: TasteAction) => Promise<boolean>;
  onUndo: () => void; canUndo: boolean; busy: boolean; skipped: string[];
  onSkip: (movie: DiscoveryMovie) => void; onResetSkipped: () => void;
}) {
  const [direction, setDirection] = useState(0);
  const reduceMotion = useReducedMotion();
  const rated = new Set(entries.filter(e => e.action !== "pass").map(e => movieKey(e.movie)));
  const movie = catalog.find(m => !rated.has(movieKey(m)) && !skipped.includes(movieKey(m)));
  const loves = entries.filter(e => e.action === "love").length;
  const [completed, setCompleted] = useState(false);
  async function act(action: TasteAction | "skip") {
    if (!movie || busy) return;
    setDirection(action === "love" ? 1 : action === "dislike" ? -1 : 0);
    if (action === "skip") onSkip(movie);
    else if (await onAction(movie, action)) { if (action === "love" && loves === 2) setCompleted(true); }
  }
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLButtonElement || document.querySelector("dialog[open]")) return;
      if (["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)) {
        e.preventDefault();
        act(e.key === "ArrowLeft" ? "dislike" : e.key === "ArrowRight" ? "love" : e.key === "ArrowUp" ? "save" : "skip");
      }
    }
    window.addEventListener("keydown",keydown);
    return () => window.removeEventListener("keydown",keydown);
  });
  return <div className="swipe-layout">
    <div className="swipe-intro"><p className="eyebrow">Good taste starts with you</p><h1>Seen it.<br/>Loved it.<br/><em>Let us know.</em></h1><p>Tell us about a few films you’ve seen. We’ll find more of what makes you, you.</p>
      <div className="taste-progress"><div><span>{loves >= 3 ? "Your taste is taking shape" : `${loves} of 3 favourites to get started`}</span><Heart size={15}/></div><div className="progress-track"><span style={{ width: `${Math.min(loves / 3,1) * 100}%` }}/></div><small>No quiz. No wrong answers. Skip anything you haven’t seen.</small></div>
      <Link className="text-link" href="/">{loves ? "See my recommendations" : "Explore first"}<ArrowRight size={16}/></Link>
      <div className="swipe-legend"><p><ArrowLeft size={15}/>Not for me</p><p><ArrowRight size={15}/>Loved it</p><p><ArrowDown size={15}/>Haven’t seen</p></div>
    </div>
    <section className="deck-wrap" aria-label="Movie taste cards">
      {completed && <div className="taste-milestone" role="status"><Check size={18}/><div><strong>That’s a great start.</strong><span>Your first personalised picks are ready.</span></div><Link href="/">See picks <ArrowRight size={15}/></Link><button onClick={() => setCompleted(false)} aria-label="Keep rating">×</button></div>}
      {movie ? <>
        <div className="deck-stack"><div className="deck-behind"/><AnimatePresence mode="wait" initial={false}><motion.article className="swipe-card" key={movieKey(movie)} initial={{ opacity: 0, x: reduceMotion ? 0 : direction * 45 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: reduceMotion ? 0 : direction * 170, rotate: reduceMotion ? 0 : direction * 10 }} transition={{ duration: reduceMotion ? 0 : 0.18 }} drag={reduceMotion || busy ? false : "x"} dragConstraints={{ left:0, right:0 }} dragElastic={0.65} onDragEnd={(_,info) => { if (info.offset.x > 85) act("love"); else if (info.offset.x < -85) act("dislike"); }} style={{ touchAction:"pan-y" }}>
          <MovieArt movie={movie} eager/><div className="swipe-card-shade"/><div className="swipe-card-top"><span>Have you seen this one?</span><span>{movie.genres[0] ?? "Discover"}</span></div><div className="swipe-card-copy"><h2>{movie.title}</h2><MovieMeta movie={movie}/><p>{movie.overview}</p></div>
        </motion.article></AnimatePresence></div>
        <div className="swipe-controls"><button className="swipe-dislike" disabled={busy} onClick={() => act("dislike")}><span><ThumbsDown size={23}/></span>Not for me</button><button className="swipe-save" disabled={busy} onClick={() => act("save")}><span><Bookmark size={22}/></span>Want to watch</button><button className="swipe-love" disabled={busy} onClick={() => act("love")}><span><Heart size={25}/></span>Loved it</button></div>
        <div className="deck-secondary"><button disabled={!canUndo || busy} onClick={onUndo}><RotateCcw size={15}/>Undo</button><button disabled={busy} onClick={() => act("skip")}>Haven’t seen it <SkipForward size={16}/></button></div>
      </> : <div className="empty-state"><Check size={34}/><h2>You’re all caught up.</h2><p>Your taste is saved. Take a look at your picks, or revisit the films you skipped.</p><Link href="/" className="primary-button">Find my next watch <ArrowRight size={17}/></Link>{skipped.length > 0 && <button className="text-link" onClick={onResetSkipped}>Revisit skipped films</button>}</div>}
    </section>
  </div>;
}
