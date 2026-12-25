"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, Bookmark, Eye, Heart, Lock, Share2, Sparkles } from "lucide-react";
import { isDailyPickEligible } from "@/lib/daily-drop";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import {
  buildMysteryClues, buildMysteryShareText, ensureMysteryMatch, getMysteryMatch, getMysteryMatchServer,
  mysteryMatchShareUrl, mysteryMatchStreak, mysteryOutcomeLabel, parseMysteryChallenge,
  playMysteryMatch, subscribeMysteryMatch, type ClueCount, type MysteryOutcome,
} from "@/lib/mystery-match";
import { MovieArt } from "./movie-art";
import "./mystery-match.css";

export function MysteryMatch({ day, confirmed, ranked, catalog, entries, storageScope, ready, busy, onDetails, onSave, onLove }: {
  day: string; confirmed: boolean; ranked: DiscoveryMovie[]; catalog: DiscoveryMovie[]; entries: TasteEntry[];
  storageScope?: string; ready: boolean; busy: boolean;
  onDetails: (movie: DiscoveryMovie) => void; onSave: (movie: DiscoveryMovie) => void; onLove: (movie: DiscoveryMovie) => void;
}) {
  const store = useMemo(() => ({
    subscribe: (callback: () => void) => subscribeMysteryMatch(callback, storageScope),
    snapshot: () => getMysteryMatch(storageScope),
  }), [storageScope]);
  const stored = useSyncExternalStore(store.subscribe, store.snapshot, getMysteryMatchServer);
  const edition = stored && stored.day >= day ? stored : null;
  const params = useSearchParams();
  const challenge = parseMysteryChallenge(params);
  const hasChallenge = params.has("mystery");
  const section = useRef<HTMLElement>(null);
  const scrolled = useRef(false);

  useEffect(() => {
    if (!ready || !confirmed || edition) return;
    const remember = () => {
      if (document.visibilityState === "visible") ensureMysteryMatch(day, ranked, storageScope, catalog);
    };
    const timer = window.setTimeout(remember, 0);
    document.addEventListener("visibilitychange", remember);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", remember); };
  }, [ready, confirmed, day, edition, ranked, catalog, storageScope]);

  useEffect(() => {
    if (scrolled.current || (!hasChallenge && window.location.hash !== "#mystery-match")) return;
    scrolled.current = true;
    section.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [hasChallenge]);

  const editionDay = edition?.day ?? day;
  const streak = mysteryMatchStreak(stored, editionDay);
  const choice = edition?.revealed ? entries.find(entry => movieKey(entry.movie) === movieKey(edition.movie))?.action : undefined;
  const outcome = choice === "save" || choice === "love" ? choice : undefined;
  const waiting = !confirmed || (!edition && ranked.some(movie => isDailyPickEligible(movie, day)));

  return <section id="mystery-match" ref={section} className="mystery-match" aria-labelledby="mystery-match-title">
    <header className="mystery-heading">
      <div><p className="eyebrow"><Sparkles size={13} aria-hidden="true"/> Blind date with a movie</p><h2 id="mystery-match-title">Mystery Match<span className="section-dot">.</span></h2></div>
      {streak.total > 0 && <p className="mystery-streak">{streak.current ? `${streak.current}-day streak` : `Best streak: ${streak.best} ${streak.best === 1 ? "day" : "days"}`}</p>}
    </header>
    <p className="mystery-intro">One film picked for you each day. Take up to three clues, or reveal it whenever you’re ready.</p>
    {challenge && <p className="mystery-invite">
      {challenge.day === editionDay && challenge.cluesUsed !== null
        ? `Your friend unmasked today’s Mystery Match in ${challenge.cluesUsed}/3 clues — your turn!`
        : "Your friend challenged you to today’s Mystery Match!"}
    </p>}
    {!ready ? <p className="mystery-notice">Your library couldn’t load. Refresh to try today’s Mystery Match.</p>
      : !edition ? <p className="mystery-notice" role="status">{waiting ? "Getting today’s mystery ready…" : "No Mystery Match from your picks today. Check back tomorrow!"}</p>
        : <div className="mystery-layout">
          <div className={`mystery-art${edition.revealed ? "" : " mystery-art-masked"}`}>
            {edition.revealed ? <MovieArt movie={edition.movie} eager/> : <span aria-hidden="true">?</span>}
          </div>
          {edition.revealed ? <div className="mystery-body">
            <p className="eyebrow">Unmasked</p>
            <h3>{edition.movie.title}</h3>
            <p className="mystery-meta">{[edition.movie.releaseYear, ...edition.movie.genres].filter(Boolean).join(" · ")}</p>
            {edition.movie.overview && <p className="mystery-overview">{edition.movie.overview}</p>}
            <div className="mystery-actions">
              <button className="secondary-button" disabled={busy || choice === "save" || choice === "love" || choice === "seen" || choice === "dislike"} onClick={() => onSave(edition.movie)}><Bookmark size={15} aria-hidden="true"/>{choice === "save" ? "Saved" : "Save"}</button>
              <button className="secondary-button" disabled={busy || choice === "love"} onClick={() => onLove(edition.movie)}><Heart size={15} aria-hidden="true"/>{choice === "love" ? "Loved" : "Loved it"}</button>
              <button className="secondary-button" onClick={() => onDetails(edition.movie)}>Details <ArrowUpRight size={15} aria-hidden="true"/></button>
            </div>
            {edition.cluesUsedToReveal !== null && <MysteryShare key={`${storageScope ?? "guest"}:${edition.day}:${outcome ?? ""}`} day={edition.day} cluesUsed={edition.cluesUsedToReveal} outcome={outcome}/>}
          </div> : <div className="mystery-body">
            <MysteryClues movie={edition.movie} unlocked={edition.cluesUnlocked}/>
            <div className="mystery-actions">
              {edition.cluesUnlocked < 3 && <button className="secondary-button" onClick={() => playMysteryMatch(edition.day, "clue", storageScope)}>Next clue ({edition.cluesUnlocked + 1}/3)</button>}
              <button className="primary-button" onClick={() => playMysteryMatch(edition.day, "reveal", storageScope)}><Eye size={15} aria-hidden="true"/> Reveal Mystery Match</button>
            </div>
          </div>}
        </div>}
  </section>;
}

function MysteryClues({ movie, unlocked }: { movie: DiscoveryMovie; unlocked: ClueCount }) {
  const { vibe, era, acclaim } = buildMysteryClues(movie);
  const clues = [
    { label: "The vibe", content: <><p>{vibe.mood}</p>{vibe.tags.length > 0 && <ul className="mystery-tags">{vibe.tags.map(tag => <li key={tag}>{tag}</li>)}</ul>}</> },
    { label: "Decade & runtime", content: <p>{era.decade} · {era.runtime}</p> },
    { label: "Rating & acclaim", content: <p>{acclaim.rating}{acclaim.hint && ` · ${acclaim.hint}`}</p> },
  ];
  return <ol className="mystery-clues" aria-label="Mystery clues" aria-live="polite">
    {clues.map(({ label, content }, index) => <li key={label} className={index >= unlocked ? "mystery-locked" : undefined}>
      <span className="mystery-clue-index" aria-hidden="true">{index + 1}</span>
      <div><h3>{label}</h3>{index < unlocked ? content : <p className="mystery-lock"><Lock size={12} aria-hidden="true"/> Locked</p>}</div>
    </li>)}
  </ol>;
}

function MysteryShare({ day, cluesUsed, outcome }: { day: string; cluesUsed: ClueCount; outcome?: MysteryOutcome }) {
  const [status, setStatus] = useState("");
  const [manualCopy, setManualCopy] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const shareUrl = mysteryMatchShareUrl(day, cluesUsed);
  const text = buildMysteryShareText({ day, cluesUsed, outcome, shareUrl });
  useEffect(() => { if (manualCopy) { field.current?.focus(); field.current?.select(); } }, [manualCopy]);
  async function shareResult() {
    setStatus("");
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ text });
        setManualCopy(false);
        setStatus("Your spoiler-free result was shared.");
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setManualCopy(false);
      setStatus("Spoiler-free card copied. Send it to a friend!");
    } catch {
      setManualCopy(true);
      setStatus("Copy your spoiler-free card from the box below.");
      field.current?.focus();
      field.current?.select();
    }
  }

  return <div className="mystery-share">
    <div className="mystery-share-top">
      <div>
        <h4>Spoiler-free share card</h4>
        <p><time dateTime={day}>{day}</time> · {mysteryOutcomeLabel(outcome)}</p>
        <div className="mystery-grid" aria-hidden="true">
          {[1, 2, 3].map(clue => <span key={clue} className={clue <= cluesUsed ? "mystery-square-used" : undefined}/>)}
        </div>
        <p>Revealed in {cluesUsed}/3 clues</p>
      </div>
      <button className="primary-button" onClick={() => { void shareResult(); }}><Share2 size={15} aria-hidden="true"/> Share result</button>
    </div>
    <p className="mystery-share-status" role="status">{status}</p>
    {manualCopy && <textarea ref={field} className="mystery-copy" aria-label="Spoiler-free card to copy" readOnly rows={5} value={text}/>}
  </div>;
}
