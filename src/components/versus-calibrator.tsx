"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, Copy, Download, RotateCcw, Share2, Shuffle, Star, Trophy } from "lucide-react";
import { MovieArt } from "@/components/movie-art";
import { PendingLink } from "@/components/pending-link";
import { getTasteSnapshot, recordTaste, writeTaste } from "@/lib/discovery-store";
import { movieKey, type DiscoveryMovie } from "@/lib/discovery-types";
import { STARTER_CATALOG } from "@/lib/starter-catalog";
import { buildVersusRounds, encodeVersusWinners, summarizeVersusWinners, VERSUS_ROUND_COUNT } from "@/lib/versus";
import "./versus.css";

const subscribeHydration = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

function newRounds() {
  return buildVersusRounds(STARTER_CATALOG, getTasteSnapshot(), Math.floor(Math.random() * 2 ** 32));
}

function saveWinner(movie: DiscoveryMovie) {
  const entries = getTasteSnapshot();
  const previous = entries.find(entry => movieKey(entry.movie) === movieKey(movie));
  if (previous?.watchLog) {
    writeTaste([{ ...previous, action: "love", updatedAt: new Date().toISOString() }, ...entries.filter(entry => entry !== previous)]);
  } else {
    recordTaste(movie, "love");
  }
}

function WinnersCard({ winners, shared = false }: { winners: DiscoveryMovie[]; shared?: boolean }) {
  const { genres, vibe } = summarizeVersusWinners(winners);
  return <section className={`versus-winners${shared ? " versus-winners-shared" : ""}`} aria-label="Versus winner card">
    <div className="versus-winners-label"><span><Trophy size={16} aria-hidden="true"/> {shared ? "Shared with you" : "The winner reel"}</span><span>watchlog.</span></div>
    {shared && <h2>Shared Top 5 Versus Winners</h2>}
    <p className="versus-vibe">{vibe}</p>
    {genres.length > 0 && <p className="versus-genres">{genres.join(" · ")}</p>}
    <ol className="versus-winner-list">
      {winners.map((movie, index) => <li key={movie.tmdbId}>
        <div className="versus-art"><MovieArt movie={movie}/><span className="versus-rank" aria-hidden="true">{index + 1}</span></div>
        <strong>{movie.title}</strong>
        {movie.releaseYear && <span className="versus-year">{movie.releaseYear}</span>}
      </li>)}
    </ol>
  </section>;
}

function Results({ winners, saved, replay }: { winners: DiscoveryMovie[]; saved: boolean; replay: () => void }) {
  const [status, setStatus] = useState("");
  const [manualShare, setManualShare] = useState("");
  const [downloading, setDownloading] = useState(false);
  const shareLink = () => new URL(`/versus?w=${encodeVersusWinners(winners)}`, window.location.origin).href;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareLink());
      setManualShare("");
      setStatus("Share link copied.");
    } catch {
      setManualShare(shareLink());
      setStatus("Copy the share link from the field below.");
    }
  }

  async function nativeShare() {
    try {
      await navigator.share({ title: "My Top 5 Versus Winners", url: shareLink() });
      setStatus("Share link sent.");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setStatus("Sharing is unavailable. Try copying the link instead.");
    }
  }

  async function download() {
    setDownloading(true);
    setStatus("Preparing your card…");
    try {
      const { createVersusCard } = await import("@/lib/versus-card");
      const url = URL.createObjectURL(await createVersusCard(winners));
      const link = document.createElement("a");
      link.href = url;
      link.download = "watchlog-versus-winners.png";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus("Your card is ready.");
    } catch {
      setStatus("Couldn’t download the card. You can still share the link.");
    } finally {
      setDownloading(false);
    }
  }

  return <>
    <p className="versus-result-note">{saved ? "Your winners were saved as loves on this device to tune Discover." : "Your results are ready, but some picks couldn’t be saved on this device."}</p>
    <WinnersCard winners={winners}/>
    <div className="versus-actions">
      <button className="versus-primary" type="button" onClick={copyLink}><Copy size={17} aria-hidden="true"/> Copy share link</button>
      <button type="button" onClick={download} disabled={downloading}><Download size={17} aria-hidden="true"/> Download PNG card</button>
      {typeof navigator.share === "function" && <button type="button" onClick={nativeShare}><Share2 size={17} aria-hidden="true"/> Native Share</button>}
    </div>
    <p className="versus-status" role="status">{status}</p>
    {manualShare && <input className="versus-share-input" aria-label="Share link" readOnly value={manualShare} onFocus={event => event.target.select()}/>}
    <div className="versus-actions versus-next">
      <button type="button" onClick={replay}><RotateCcw size={17} aria-hidden="true"/> Play 5 more rounds</button>
      <PendingLink href="/">See calibrated picks <ArrowRight size={17} aria-hidden="true"/></PendingLink>
    </div>
  </>;
}

function FilmChoice({ movie, side, onPick }: { movie: DiscoveryMovie; side: "A" | "B"; onPick: () => void }) {
  const facts = useId();
  const genres = useId();
  return <button type="button" className={`versus-choice versus-choice-${side.toLowerCase()}`} aria-label={`Pick ${movie.title} (option ${side})`} aria-describedby={`${facts} ${genres}`} onClick={onPick}>
    <div className="versus-art" aria-hidden="true">
      <MovieArt movie={movie} eager/>
      <span className="versus-letter">{side}</span>
    </div>
    <span className="versus-film-details">
      <strong>{movie.title}</strong>
      <span className="versus-film-facts" id={facts}>
        <span>{[movie.releaseYear, movie.runtime ? `${movie.runtime} min` : "Runtime unknown"].filter(Boolean).join(" · ")}</span>
        {movie.voteAverage > 0 && <span className="versus-rating"><Star size={13} aria-hidden="true"/><span>{movie.voteAverage.toFixed(1)}<span className="sr-only"> out of 10</span></span></span>}
      </span>
      <span className="versus-film-genres" id={genres}>{movie.genres.join(" · ")}</span>
      <span className="versus-pick-label">Pick {side} <ArrowRight size={14} aria-hidden="true"/></span>
    </span>
  </button>;
}

function Game() {
  const [rounds, setRounds] = useState(newRounds);
  const [winners, setWinners] = useState<DiscoveryMovie[]>([]);
  const [saved, setSaved] = useState(true);
  const [notice, setNotice] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  const active = rounds[winners.length];
  const complete = winners.length === VERSUS_ROUND_COUNT;

  useEffect(() => {
    if (complete) title.current?.focus();
  }, [complete]);

  function replay() {
    setWinners([]);
    setRounds(newRounds());
    setSaved(true);
    setNotice("");
    title.current?.focus();
  }

  function pick(side: 0 | 1) {
    if (!active) return;
    const next = [...winners, active[side]];
    setNotice("");
    if (next.length === VERSUS_ROUND_COUNT) {
      let success = true;
      for (const winner of next) {
        try { saveWinner(winner); } catch { success = false; }
      }
      setSaved(success);
    }
    setWinners(next);
  }

  function undo() {
    if (!winners.length) return;
    setWinners(winners.slice(0, -1));
    setNotice("Last pick undone.");
  }

  function swap() {
    const used = new Set(rounds.flat().map(movie => movie.tmdbId));
    const spare = STARTER_CATALOG.filter(movie => !used.has(movie.tmdbId));
    const [replacement] = buildVersusRounds(spare, getTasteSnapshot(), Math.floor(Math.random() * 2 ** 32));
    if (!replacement) {
      setNotice("No more films are available to swap in.");
      return;
    }
    setRounds(rounds.map((round, index) => index === winners.length ? replacement : round));
    setNotice("New pair ready.");
  }

  useEffect(() => {
    if (!active) return;
    function shortcuts(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable='true']")) return;
      switch (event.key.toLowerCase()) {
        case "1": case "arrowleft": pick(0); break;
        case "2": case "arrowright": pick(1); break;
        case "u": undo(); break;
        case "s": swap(); break;
        default: return;
      }
      event.preventDefault();
    }
    window.addEventListener("keydown", shortcuts);
    return () => window.removeEventListener("keydown", shortcuts);
  });

  return <>
    <header className="versus-heading">
      <p className="versus-eyebrow">2-Film Versus <span>·</span> Taste calibrator</p>
      <h1 ref={title} tabIndex={-1}>{complete ? "My Top 5 Versus Winners" : "Which one wins?"}</h1>
      {!complete && <p>Pick the film you’d rather watch. Five choices help Watchlog learn your taste.</p>}
    </header>
    {complete ? <Results winners={winners} saved={saved} replay={replay}/> : active ? <>
      <div className="versus-progress" role="status">
        <span>Round {winners.length + 1} of {VERSUS_ROUND_COUNT}</span>
        <span className="versus-progress-dots" aria-hidden="true">{rounds.map((_, index) => <span key={index} data-complete={index < winners.length} data-current={index === winners.length}/>)}</span>
      </div>
      <div className="versus-battle">
        <FilmChoice side="A" movie={active[0]} onPick={() => pick(0)}/>
        <span className="versus-badge" aria-hidden="true">VS</span>
        <FilmChoice side="B" movie={active[1]} onPick={() => pick(1)}/>
      </div>
      <div className="versus-actions versus-round-actions">
        <button type="button" onClick={undo} disabled={!winners.length}><RotateCcw size={16} aria-hidden="true"/> Undo last pick</button>
        <button type="button" onClick={swap}><Shuffle size={16} aria-hidden="true"/> Skip pair</button>
      </div>
      <p className="versus-status" role="status">{notice}</p>
      <p className="versus-keyboard"><kbd>1</kbd> / <kbd>←</kbd> pick A <span>·</span> <kbd>2</kbd> / <kbd>→</kbd> pick B <span>·</span> <kbd>U</kbd> undo <span>·</span> <kbd>S</kbd> skip</p>
    </> : <p className="versus-result-note">There aren’t enough films to play right now.</p>}
  </>;
}

export function VersusCalibrator({ sharedWinners }: { sharedWinners: DiscoveryMovie[] }) {
  const [playing, setPlaying] = useState(false);
  const ready = useSyncExternalStore(subscribeHydration, clientReady, serverReady);
  const showShared = sharedWinners.length > 0 && !playing;

  return <div className="versus-shell">
    {showShared ? <>
      <header className="versus-heading">
        <p className="versus-eyebrow">Watchlog <span>·</span> Taste calibrator</p>
        <h1>2-Film Versus</h1>
        <p>Someone played five movie matchups and shared their winners.</p>
      </header>
      <div className="versus-actions versus-shared-actions">
        <button type="button" className="versus-primary" onClick={() => setPlaying(true)}>Play your own 5 rounds <ArrowRight size={17} aria-hidden="true"/></button>
      </div>
      <WinnersCard winners={sharedWinners} shared/>
    </> : ready ? <Game/> : <header className="versus-heading">
      <p className="versus-eyebrow">2-Film Versus <span>·</span> Taste calibrator</p>
      <h1>Which one wins?</h1>
      <p>Getting your movies ready…</p>
    </header>}
  </div>;
}
