"use client";

import { PendingLink as Link } from "./pending-link";
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowDown, ArrowLeft, ArrowRight, Bookmark, Check, Clock, Heart, Loader2, RotateCcw, SkipForward, ThumbsDown } from "lucide-react";
import { calibrationProgress, FIRST_SWIPES_GOAL } from "@/lib/cinema-dna";
import { movieKey, type DiscoveryMovie, type TasteAction, type TasteEntry } from "@/lib/discovery-types";
import { filterSwipeDeck, SWIPE_MOODS, type SwipeMood } from "@/lib/swipe-moods";
import { CinemaDnaProgress, CinemaDnaReveal } from "./cinema-dna-reveal";
import { MovieArt } from "./movie-art";
import { MovieMeta } from "./movie-detail-dialog";

const EMPTY_PICKS: DiscoveryMovie[] = [];
const EMPTY_KEYS = new Set<string>();

export function TasteDeck({ catalog, entries, onAction, onUndo, canUndo, busy, skipped, onResetSkipped, topPicks = EMPTY_PICKS, savedKeys = EMPTY_KEYS, onDetails, onSave, mood, onMoodChange, snoozedKeys, onSnooze, onResetSnoozed }: {
  catalog: DiscoveryMovie[]; entries: TasteEntry[]; onAction: (movie: DiscoveryMovie, action: TasteAction) => Promise<boolean>;
  onUndo: () => void; canUndo: boolean; busy: boolean; skipped: string[];
  onResetSkipped: () => void;
  mood: SwipeMood | null; onMoodChange: (mood: SwipeMood | null) => void;
  snoozedKeys: ReadonlySet<string>; onSnooze: (movie: DiscoveryMovie) => void; onResetSnoozed: () => void;
  topPicks?: DiscoveryMovie[];
  savedKeys?: Set<string>;
  onDetails?: (movie: DiscoveryMovie) => void;
  onSave?: (movie: DiscoveryMovie) => void;
}) {
  const [direction, setDirection] = useState(0);
  const reduceMotion = useReducedMotion();
  const rated = new Set(entries.filter(e => e.action !== "pass").map(e => movieKey(e.movie)));
  const skippedKeys = new Set(skipped);
  const [movie] = filterSwipeDeck(catalog, mood, snoozedKeys, rated, skippedKeys);
  const progress = calibrationProgress(entries);
  const [showReveal, setShowReveal] = useState(false);
  const revealOpen = showReveal && progress.unlocked;
  const [transitioning, setTransitioning] = useState(false);
  const [pendingAction, setPendingAction] = useState<TasteAction | null>(null);
  const locked = useRef(false);
  const cancelled = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const disabled = busy || transitioning;
  const savedCount = entries.filter(e => e.action === "save").length;
  useEffect(() => () => clearTimeout(timer.current), []);
  async function act(action: TasteAction | "snooze") {
    // Lock synchronously: React state alone lets a second tap rate an unseen next card.
    if (!movie || busy || locked.current) return;
    locked.current = true;
    if (action !== "snooze") setPendingAction(action);
    setTransitioning(true);
    setDirection(action === "love" ? 1 : action === "dislike" ? -1 : 0);
    const willUnlock = !progress.unlocked && action !== "pass" && action !== "snooze" && progress.count + 1 >= FIRST_SWIPES_GOAL;
    try {
      if (action === "snooze") onSnooze(movie);
      else if (await onAction(movie, action) && willUnlock) setShowReveal(true);
    } finally {
      setPendingAction(null);
      timer.current = setTimeout(() => { locked.current = false; setTransitioning(false); }, reduceMotion ? 0 : 220);
    }
  }
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (revealOpen || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLButtonElement || document.querySelector("dialog[open]")) return;
      if (["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)) {
        e.preventDefault();
        act(e.key === "ArrowLeft" ? "dislike" : e.key === "ArrowRight" ? "love" : e.key === "ArrowUp" ? "save" : "pass");
      }
    }
    window.addEventListener("keydown",keydown);
    return () => window.removeEventListener("keydown",keydown);
  });
  if (revealOpen) {
    return (
      <CinemaDnaReveal
        entries={entries}
        topPicks={topPicks}
        savedKeys={savedKeys}
        onDetails={onDetails}
        onSave={onSave}
        onKeepSwiping={() => setShowReveal(false)}
        onUndo={onUndo}
        canUndo={canUndo}
        busy={busy}
      />
    );
  }
  return <div className="swipe-layout">
    <div className="swipe-intro"><p className="eyebrow">Good taste starts with you</p><h1>Seen it.{" "}<br/>Loved it.{" "}<br/><em>Let us know.</em></h1><p>Swipe 5 films you know. We’ll reveal your Cinema DNA and an instant personalized Top 5.</p>
      <CinemaDnaProgress entries={entries} onOpenReveal={() => setShowReveal(true)}/>
      <Link className="text-link" href="/">{progress.count > 0 ? "See my recommendations" : "Explore first"}<ArrowRight size={16}/></Link>
      <div className="swipe-legend"><p><ArrowLeft size={15}/>Not for me</p><p><ArrowRight size={15}/>Loved it</p><p><ArrowDown size={15}/>Haven’t seen</p></div>
    </div>
    <section className="deck-wrap" aria-label="Movie taste cards">
      <div className="swipe-moods" role="group" aria-label="Swipe moods">
        {SWIPE_MOODS.map(chip => <button key={chip} type="button" aria-pressed={mood === chip} onClick={() => { setDirection(0); onMoodChange(mood === chip ? null : chip); }}>{chip}</button>)}
      </div>
      {movie ? <>
        <div className="deck-stack"><div className="deck-behind"/>
          <motion.article className="swipe-card" key={movieKey(movie)} initial={{ opacity: 0, x: reduceMotion ? 0 : direction * 45 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: reduceMotion ? 0 : 0.18 }} drag={reduceMotion || disabled ? false : "x"} dragConstraints={{ left:0, right:0 }} dragElastic={0.65} onPointerDown={() => { cancelled.current = false; }} onPointerCancelCapture={() => { cancelled.current = true; }} onDragEnd={(event,info) => { if (cancelled.current || event.type.includes("cancel")) return; if (info.offset.x > 85) act("love"); else if (info.offset.x < -85) act("dislike"); }} style={{ touchAction:"pan-y" }}>
          <MovieArt movie={movie} eager/><div className="swipe-card-shade"/><div className="swipe-card-top"><span>Swipe, or use the buttons below</span><span>{movie.genres[0]}</span></div><div className="swipe-card-copy"><h2>{movie.title}</h2><MovieMeta movie={movie}/><p>{movie.overview}</p></div>
        </motion.article></div>
        <div className="swipe-controls"><button className="swipe-dislike" disabled={disabled} onClick={() => act("dislike")}><span><ThumbsDown size={23}/></span>Not for me</button><button className="swipe-save" disabled={disabled} onClick={() => act("save")}><span><Bookmark size={22}/></span>Want to watch</button><button className="swipe-love" disabled={disabled} onClick={() => act("love")}><span><Heart size={25}/></span>Loved it</button></div>
        <div className="deck-secondary"><button disabled={!canUndo || disabled} onClick={onUndo}><RotateCcw size={15}/>Undo</button><button disabled={disabled} onClick={() => act("snooze")}><Clock size={15}/>Not tonight</button><button disabled={disabled} onClick={() => act("pass")}>Haven’t seen it <SkipForward size={16}/></button></div>
        {pendingAction && <p className="deck-saving" role="status"><Loader2 size={14} className="animate-spin" aria-hidden="true"/>Saving your choice…</p>}
      </> : <div className="empty-state"><Check size={34}/>
        {mood || snoozedKeys.size ? <>
          <h2>{mood ? `No more ${mood} matches.` : "No more cards for tonight."}</h2>
          <p>Snoozing a film doesn’t change your taste profile.</p>
          {mood && <button className="text-link" onClick={() => onMoodChange(null)}>Show all moods</button>}
          {snoozedKeys.size > 0 && <button className="text-link" onClick={onResetSnoozed}>Bring back snoozed films</button>}
        </> : <>
          <h2>You’ve explored this collection.</h2><p>Your choices are saved. {savedCount ? "Your watchlist still has films for your next movie night." : "Search for more films, or review your hidden choices. You never need to rate a film you haven’t seen."}</p><Link href={savedCount ? "/library" : "/#find-film"} className="primary-button">{savedCount ? "Choose from my watchlist" : "Find another film"} <ArrowRight size={17}/></Link>
        </>}
        {skipped.length > 0 && <button className="text-link" disabled={disabled} onClick={onResetSkipped}>Revisit skipped films</button>}
      </div>}
      {!movie && canUndo && <button className="text-link end-undo" disabled={disabled} onClick={onUndo}><RotateCcw size={16}/>Undo last choice</button>}
    </section>
  </div>;
}
