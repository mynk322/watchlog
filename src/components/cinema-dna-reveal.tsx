"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, Dna, Plus, RotateCcw, Sparkles } from "lucide-react";
import { PendingLink as Link } from "./pending-link";
import { MovieArt } from "./movie-art";
import {
  calibrationProgress,
  computeCinemaDna,
  explainTopPick,
  FIRST_SWIPES_GOAL,
} from "@/lib/cinema-dna";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import "./cinema-dna.css";

export function CinemaDnaProgress({
  entries,
  onOpenReveal,
}: {
  entries: TasteEntry[];
  onOpenReveal?: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const progress = calibrationProgress(entries);
  const dna = progress.unlocked ? computeCinemaDna(entries) : null;

  return (
    <div className="dna-progress">
      <div className="dna-progress-head">
        <span className="dna-progress-label">
          <Sparkles size={14} aria-hidden="true" />
          <span>{progress.label}</span>
        </span>
        <span className="dna-progress-pips" aria-hidden="true">
          {Array.from({ length: FIRST_SWIPES_GOAL }, (_, index) => {
            const filled = index < progress.completed;
            return (
              <motion.span
                key={index}
                className={`dna-pip ${filled ? "is-filled" : ""}`}
                initial={false}
                animate={
                  reduceMotion
                    ? undefined
                    : filled
                      ? { scale: [1, 1.35, 1] }
                      : { scale: 1 }
                }
                transition={{ duration: 0.24 }}
              />
            );
          })}
        </span>
      </div>
      <div
        className="dna-progress-track"
        role="progressbar"
        aria-label="Cinema DNA calibration progress"
        aria-valuemin={0}
        aria-valuemax={FIRST_SWIPES_GOAL}
        aria-valuenow={progress.completed}
        aria-valuetext={progress.label}
      >
        <span className="dna-progress-fill" style={{ width: `${progress.percent}%` }} />
      </div>
      {progress.unlocked && dna && onOpenReveal ? (
        <button type="button" className="dna-reopen-btn" onClick={onOpenReveal}>
          <Dna size={15} aria-hidden="true" />
          <span>View Cinema DNA: {dna.archetype}</span>
        </button>
      ) : (
        <small className="dna-progress-hint">
          Love, pass on, or save any {FIRST_SWIPES_GOAL} films — skip unseen ones freely.
        </small>
      )}
    </div>
  );
}

function entriesFingerprint(list: TasteEntry[]): string {
  return list
    .map((entry) => `${movieKey(entry.movie)}:${entry.action}:${entry.updatedAt}`)
    .sort()
    .join("|");
}

export function CinemaDnaReveal({
  entries,
  topPicks,
  savedKeys,
  onDetails,
  onSave,
  onKeepSwiping,
  onUndo,
  canUndo,
  busy,
}: {
  entries: TasteEntry[];
  topPicks: DiscoveryMovie[];
  savedKeys: Set<string>;
  onDetails?: (movie: DiscoveryMovie) => void;
  onSave?: (movie: DiscoveryMovie) => void;
  onKeepSwiping: () => void;
  onUndo?: () => void;
  canUndo?: boolean;
  busy?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const dna = computeCinemaDna(entries);
  const [initialFingerprint] = useState(() => entriesFingerprint(entries));
  const [frozenPicks] = useState(() => topPicks.slice(0, 5));
  const canUndoSwipe = Boolean(canUndo && onUndo && entriesFingerprint(entries) === initialFingerprint);
  const entryByKey = new Map(entries.map((entry) => [movieKey(entry.movie), entry]));
  // Keep saved picks in place so tapping Save doesn't shift cards, but drop picks the user skipped/rated in details.
  const shelf = (frozenPicks.length ? frozenPicks : topPicks.slice(0, 5)).filter((movie) => {
    const existing = entryByKey.get(movieKey(movie));
    return !existing || existing.action === "save";
  });

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  }, [reduceMotion]);

  return (
    <motion.section
      className="dna-reveal"
      aria-label="Your Cinema DNA taste reveal"
      initial={reduceMotion ? false : { opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.34, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="dna-badge-card" role="region" aria-labelledby="cinema-dna-archetype">
        <div className="dna-badge-top">
          <span className="dna-badge-eyebrow">
            <Sparkles size={14} aria-hidden="true" />
            Cinema DNA unlocked
          </span>
          <span className="dna-badge-pill">
            {dna.stats.total} {dna.stats.total === 1 ? "swipe" : "swipes"} calibrated
          </span>
        </div>

        <div className="dna-badge-hero">
          <motion.div
            className="dna-emblem"
            aria-hidden="true"
            initial={reduceMotion ? false : { scale: 0.72, rotate: -14, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            transition={
              reduceMotion
                ? { duration: 0 }
                : { type: "spring", stiffness: 280, damping: 18, delay: 0.08 }
            }
          >
            <Dna size={30} />
          </motion.div>
          <div className="dna-badge-copy">
            <h1 id="cinema-dna-archetype">{dna.archetype}</h1>
            <p className="dna-badge-tagline">{dna.tagline}</p>
          </div>
        </div>

        <div className="dna-badge-traits">
          {dna.topGenres.map((genre, idx) => (
            <span key={genre} className={`dna-trait ${idx === 0 ? "is-primary" : ""}`}>
              {genre}
            </span>
          ))}
          <span className="dna-trait">{dna.tone}</span>
          {dna.avoidedGenres.slice(0, 1).map((genre) => (
            <span key={genre} className="dna-trait is-avoided">
              Skips {genre}
            </span>
          ))}
        </div>

        <div className="dna-badge-actions">
          <Link href="/" className="primary-button">
            Explore full Discover feed <ArrowRight size={17} />
          </Link>
          <button type="button" className="secondary-button" onClick={onKeepSwiping}>
            Keep swiping
          </button>
          {canUndoSwipe && (
            <button
              type="button"
              className="dna-undo-btn"
              disabled={busy}
              onClick={onUndo}
            >
              <RotateCcw size={14} aria-hidden="true" />
              Undo last swipe
            </button>
          )}
        </div>
      </div>

      {shelf.length > 0 && (
        <section className="dna-top5-section" aria-labelledby="cinema-dna-top5-title">
          <div className="dna-top5-head">
            <div>
              <p className="eyebrow">Instant personalized Top 5</p>
              <h2 id="cinema-dna-top5-title">Why these 5 match your Cinema DNA</h2>
            </div>
            <p>Ranked from your swipes. Tap any film for details or save it for tonight.</p>
          </div>

          <div className="dna-top5-grid">
            {shelf.map((movie, index) => {
              const key = movieKey(movie);
              const isSaved = savedKeys.has(key);
              const why = explainTopPick(movie, entries);
              return (
                <motion.article
                  key={key}
                  className="dna-pick-card"
                  initial={reduceMotion ? false : { opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: reduceMotion ? 0 : 0.26,
                    delay: reduceMotion ? 0 : 0.06 + index * 0.05,
                  }}
                >
                  <div className="dna-pick-art">
                    <span className="dna-pick-rank" aria-label={`Rank ${index + 1}`}>
                      #{index + 1}
                    </span>
                    <button
                      type="button"
                      className="poster-open"
                      onClick={() => onDetails?.(movie)}
                      aria-label={`Details for ${movie.title}`}
                    >
                      <MovieArt movie={movie} />
                    </button>
                    {onSave && (
                      <button
                        type="button"
                        className={`dna-pick-save ${isSaved ? "is-saved" : ""}`}
                        aria-label={isSaved ? `${movie.title} is saved` : `Save ${movie.title}`}
                        onClick={() => onSave(movie)}
                      >
                        {isSaved ? <Check size={15} /> : <Plus size={16} />}
                      </button>
                    )}
                    <span className="dna-pick-rating">★ {movie.voteAverage.toFixed(1)}</span>
                  </div>

                  <div className="dna-pick-body">
                    <button
                      type="button"
                      className="dna-pick-title"
                      onClick={() => onDetails?.(movie)}
                    >
                      {movie.title}
                    </button>
                    <p className="dna-pick-meta">
                      {movie.releaseYear ?? "Film"} · {movie.genres[0] ?? "Cinema"}
                    </p>
                    <p className="dna-pick-reason">
                      <Sparkles size={12} aria-hidden="true" />
                      <span>{why}</span>
                    </p>
                  </div>
                </motion.article>
              );
            })}
          </div>
        </section>
      )}
    </motion.section>
  );
}
