"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Heart, RotateCcw, SkipForward, ThumbsDown, Users } from "lucide-react";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import { hasTasteBlendParam, rankBlendCandidates, parseTasteBlend, tasteCompatibility } from "@/lib/taste-blend";
import { isRecommendationEligible } from "@/lib/pick-eligibility";
import type { WatchCountry } from "@/lib/watch-providers";
import { BlendTonightPicks } from "./blend-tonight-picks";
import { MovieArt } from "./movie-art";
import { MovieMeta } from "./movie-detail-dialog";
import "./taste-blend.css";

let retainedTasteHash: string | null = null;
const subscribeHash = (callback: () => void) => {
  window.addEventListener("hashchange", callback);
  window.addEventListener("popstate", callback);
  return () => {
    window.removeEventListener("hashchange", callback);
    window.removeEventListener("popstate", callback);
  };
};
const getHash = () => {
  const current = window.location.hash;
  if (hasTasteBlendParam(current)) {
    retainedTasteHash = parseTasteBlend(current) ? current : null;
    return current;
  }
  if (!current) {
    retainedTasteHash = null;
    return "";
  }
  // Ignore in-page anchor fragments (e.g. #main-content from Skip to content)
  // so screen readers never falsely announce an incomplete taste link.
  if (retainedTasteHash) return retainedTasteHash;
  return current;
};
const serverHash = () => null;

export function TasteBlend({ catalog, day, live, pollsEnabled }: { catalog: DiscoveryMovie[]; day: string; live: boolean; pollsEnabled: boolean }) {
  const hash = useSyncExternalStore(subscribeHash, getHash, serverHash);
  const favourites = useMemo(() => hash ? parseTasteBlend(hash) : null, [hash]);
  if (hash === null) return <div className="blend-page" aria-busy="true"><p role="status" aria-live="polite">Opening your friend’s taste…</p></div>;
  if (!favourites) return <div className="blend-page"><div className="blend-empty"><Users size={32} aria-hidden="true"/><h1>This taste link is incomplete.</h1><p>Ask your friend to copy a fresh invite from My taste. Nothing has been added to your profile.</p><Link href="/taste" className="primary-button">Explore my own taste <ArrowRight size={17} aria-hidden="true"/></Link></div></div>;
  return <BlendSession key={hash} favourites={favourites} catalog={catalog} day={day} live={live} pollsEnabled={pollsEnabled}/>;
}

type Choice = { movie: DiscoveryMovie; action: "love" | "dislike" | "skip" };
const SWIPE_COUNT = 5;

function BlendSession({ favourites, catalog, day, live, pollsEnabled }: { favourites: DiscoveryMovie[]; catalog: DiscoveryMovie[]; day: string; live: boolean; pollsEnabled: boolean }) {
  // Comparison is intentionally ephemeral: never read or write either person’s taste store/account.
  const sender = useMemo(() => favourites.map(movie => catalog.find(item => movieKey(item) === movieKey(movie)) ?? movie), [favourites, catalog]);
  const deck = useMemo(() => [...new Map([...sender, ...catalog.filter(movie => isRecommendationEligible(movie, day))].map(movie => [movieKey(movie), movie])).values()], [sender, catalog, day]);
  const [started, setStarted] = useState(false);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [country, setCountry] = useState<WatchCountry>("IN");
  const [feedback, setFeedback] = useState("");
  const [locked, setLocked] = useState(false);
  const lock = useRef(false);
  const cancelled = useRef(false);
  const sessionHeading = useRef<HTMLHeadingElement>(null);
  const reducedMotion = useReducedMotion();
  const entries: TasteEntry[] = choices.filter(choice => choice.action !== "skip").map(choice => ({ movie: choice.movie, action: choice.action === "love" ? "love" : "dislike", updatedAt: "" }));
  const movie = deck[choices.length];
  const finished = choices.length >= SWIPE_COUNT || !movie;
  const score = tasteCompatibility(sender, entries);
  const ranked = useMemo(() => rankBlendCandidates(catalog.filter(item => item.mediaType === "MOVIE"), sender, choices.filter(choice => choice.action !== "skip").map(choice => ({ movie: choice.movie, action: choice.action === "love" ? "love" : "dislike", updatedAt: "" })), day), [catalog, sender, choices, day]);

  useEffect(() => {
    if (!started) return;
    sessionHeading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [started, finished]);

  async function choose(action: Choice["action"]) {
    if (finished || !movie || lock.current) return;
    lock.current = true;
    setLocked(true);
    setChoices(current => [...current, { movie, action }]);
    setFeedback(`${movie.title}: ${action === "love" ? "loved it" : action === "dislike" ? "not for me" : "skipped"}.`);
    // One physical gesture must not rate the next, unseen card too.
    await new Promise(resolve => setTimeout(resolve, reducedMotion ? 120 : 240));
    lock.current = false;
    setLocked(false);
  }
  function undo() { if (lock.current) return; setChoices(current => current.slice(0, -1)); setFeedback("Last choice undone."); }

  return <div className="blend-page">
    <div className="blend-topline"><span><Users size={16} aria-hidden="true"/> A movie night for two</span><span>No signup needed</span></div>
    {!started ? <>
      <section className="blend-welcome"><p className="eyebrow">Your friend’s Taste Profile</p><h1>Taste <em>Compatibility</em></h1><p>Rate five films to see how your tastes line up and get three picks for movie night.</p><button className="primary-button" onClick={() => setStarted(true)}>Check our movie compatibility <ArrowRight size={18} aria-hidden="true"/></button><small>5 quick swipes · skip anything you haven’t seen</small></section>
      <section className={sender.length === 4 ? "blend-favourites blend-top-four" : "blend-favourites"} aria-labelledby="friend-favourites"><h2 id="friend-favourites">{sender.length === 4 ? "Your friend’s Top 4" : "Your friend’s favourites"}</h2><div>{sender.map(item => <article key={movieKey(item)}><div className="blend-mini-art"><MovieArt movie={item}/></div><h3>{item.title}</h3></article>)}</div></section>
    </> : !finished ? <section className="blend-rating" aria-label="Compare your taste">
      <div className="blend-rating-heading"><p className="eyebrow">A few films. Your honest take.</p><h1 ref={sessionHeading} tabIndex={-1}>Have you seen it?</h1><p>Only rate what you know. Skipping won’t affect your match.</p><div className="blend-progress"><span>Film {choices.length + 1} of {SWIPE_COUNT}</span><span>{entries.length} rated</span></div><div className="progress-track" role="progressbar" aria-label="Compatibility swipes" aria-valuenow={choices.length} aria-valuemin={0} aria-valuemax={SWIPE_COUNT}><span style={{ width: `${(choices.length / SWIPE_COUNT) * 100}%` }}/></div></div>
      {movie && <>
        <motion.article key={movieKey(movie)} className="blend-swipe-card" initial={{ opacity: 0 }} animate={{ opacity: 1 }} drag={reducedMotion || locked ? false : "x"} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.65} onPointerDown={() => { cancelled.current = false; }} onPointerCancelCapture={() => { cancelled.current = true; }} onDragEnd={(event, info) => { if (cancelled.current || event.type.includes("cancel")) return; if (info.offset.x > 85) void choose("love"); else if (info.offset.x < -85) void choose("dislike"); }} style={{ touchAction: "pan-y" }}>
          <MovieArt movie={movie} eager/><div className="blend-card-shade"/><div className="blend-card-copy"><span>{sender.some(item => movieKey(item) === movieKey(movie)) ? "Your friend loves this" : "What’s your take?"}</span><h2>{movie.title}</h2><MovieMeta movie={movie}/></div>
        </motion.article>
        <div className="blend-controls"><button disabled={locked} onClick={() => void choose("dislike")}><ThumbsDown size={21} aria-hidden="true"/>Not for me</button><button disabled={locked} onClick={() => void choose("love")}><Heart size={23} aria-hidden="true"/>Loved it</button></div><button className="blend-skip" disabled={locked} onClick={() => void choose("skip")}>Haven’t seen it <SkipForward size={16} aria-hidden="true"/></button>
      </>}
      <div className="blend-rating-footer"><button className="text-link" disabled={!choices.length || locked} onClick={undo}><RotateCcw size={15} aria-hidden="true"/>Undo</button></div>
    </section> : <>
      <section className="blend-result" aria-labelledby="blend-result-title"><p className="eyebrow">Different favourites. Shared possibilities.</p><h1 id="blend-result-title" ref={sessionHeading} tabIndex={-1}>{score === null ? "A place to start, together." : "Here’s your taste match."}</h1>{score !== null ? <><div className="blend-score"><strong>{score}<span>%</span></strong><span>taste compatibility</span></div><p>{score >= 75 ? "Plenty of common ground for a good movie night." : score >= 40 ? "A little overlap. A little discovery. That’s a good mix." : "Different tastes? Meet in the middle for tonight."}</p><small>An early estimate from {entries.length} ratings: agreement on favourites and genre overlap.</small></> : <p>A match needs at least 3 ratings with comparable genre or film information. You can still explore the picks below.</p>}
        <div className="blend-result-actions"><button className="text-link" disabled={!choices.length || locked} onClick={undo}><RotateCcw size={15} aria-hidden="true"/>Undo last choice</button><button className="text-link" disabled={locked} onClick={() => setChoices([])}>Start over <RotateCcw size={15} aria-hidden="true"/></button></div>
      </section>
      <section className="blend-picks" aria-labelledby="blend-picks-title"><p className="eyebrow">Less deciding. More watching.</p><h2 id="blend-picks-title">Your joint picks</h2><p>Two tastes, equal say. Films either of you rated stay out. Only picks with confirmed at-home offers can go into a room or poll.</p>{!live && <p className="blend-source">From Watchlog’s starter collection · live discovery unavailable</p>}<BlendTonightPicks ranked={ranked} country={country} onCountryChange={setCountry} pollsEnabled={pollsEnabled}/></section>
    </>}
    <p className="blend-privacy">Just this comparison. Your friend’s favourites and your ratings here never enter your personal profile. Refreshing clears your ratings.</p>
    <Link className="text-link blend-own-taste" href="/taste">Explore my own taste <ArrowRight size={16} aria-hidden="true"/></Link>
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{feedback}</p>
  </div>;
}
