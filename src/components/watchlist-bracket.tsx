"use client";

import { useRef, useState } from "react";
import { ArrowRight, CalendarDays, Link2, Trophy } from "lucide-react";
import { bracketCalendar, bracketLineup, bracketMatch, bracketPath, encodeBracket, type BracketSize } from "@/lib/watchlist-bracket";
import type { DiscoveryMovie } from "@/lib/discovery-types";
import { MovieArt } from "./movie-art";
import { PendingLink as Link } from "./pending-link";
import { ShareButton } from "./share-button";
import "./watchlist-bracket.css";

export function WatchlistBracket({ saved }: { saved: DiscoveryMovie[] }) {
  const [game, setGame] = useState<{ films: DiscoveryMovie[]; token: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { films, usesStarters } = bracketLineup(saved);

  function start(size: BracketSize) {
    const lineup = films.slice(0, size);
    const token = encodeBracket(lineup);
    if (!token) return;
    setGame({ films: lineup, token });
    heading.current?.focus();
  }

  return <section className="bracket-panel" aria-labelledby="watchlist-bracket-title">
    <div className="bracket-intro">
      <span className="bracket-icon"><Trophy size={23}/></span>
      <div><p className="eyebrow">Watchlist Bracket Showdown</p>
        <h2 id="watchlist-bracket-title" ref={heading} tabIndex={-1}>
          {game ? `Pick Tonight’s Movie in ${game.films.length - 1} Taps` : films.length >= 8 ? "Pick Tonight’s Movie" : "Pick Tonight’s Movie in 3 Taps"}
        </h2>
        <p>Two films go head-to-head. Keep picking until only one is left.</p>
      </div>
    </div>
    {game ? <BracketGame {...game} onClose={() => { setGame(null); heading.current?.focus(); }}/> : <>
      <p className="bracket-hint">{usesStarters ? "Not enough saved films yet? We’ll fill the bracket with starter picks." : "This bracket starts with your saved films."}</p>
      <div className="bracket-actions">
        <button type="button" className="primary-button" onClick={() => start(4)}>Play 4 films <ArrowRight size={16}/></button>
        {films.length >= 8 && <button type="button" className="secondary-button" onClick={() => start(8)}>Play 8 films</button>}
      </div>
    </>}
  </section>;
}

export function BracketGame({ films, token, initialWinner, onClose }: {
  films: DiscoveryMovie[]; token: string; initialWinner?: DiscoveryMovie | null; onClose?: () => void;
}) {
  const [picks, setPicks] = useState<(0 | 1)[]>([]);
  const [showSharedWinner, setShowSharedWinner] = useState(Boolean(initialWinner));
  const heading = useRef<HTMLHeadingElement>(null);
  const { pair, round, winner: gameWinner } = bracketMatch(films, picks);
  const winner = showSharedWinner ? initialWinner : gameWinner;
  const challengePath = bracketPath(token);
  const roundName = round === 8 ? "Quarterfinal" : round === 4 ? "Semifinal" : "Final";

  function restart() {
    setPicks([]);
    setShowSharedWinner(false);
    heading.current?.focus();
  }

  return <div className="bracket-game">
    <div className="bracket-progress">
      <h3 ref={heading} tabIndex={-1} aria-live="polite">
        {winner ? "Tonight’s Pick" : `${roundName} · Match ${picks.length + 1} of ${films.length - 1}`}
      </h3>
      {onClose && <button type="button" className="text-link" onClick={onClose}>Close bracket</button>}
    </div>
    {winner ? <BracketWinner key={winner.tmdbId} movie={winner} winnerPath={bracketPath(token, films.findIndex(film => film.tmdbId === winner.tmdbId))}
      challengePath={challengePath} onReplay={restart} shared={showSharedWinner}/> : pair && <div className="bracket-match">
      {pair.map((movie, index) => <button type="button" key={index} className="bracket-choice"
        aria-label={`Choose ${movie.title}${movie.releaseYear ? ` (${movie.releaseYear})` : ""}`} onClick={() => { setPicks([...picks, index === 0 ? 0 : 1]); heading.current?.focus(); }}>
        <div className="bracket-art"><MovieArt movie={movie} eager/></div>
        <span className="bracket-choice-copy"><span className="eyebrow">Pick {index === 0 ? "A" : "B"}</span>
          <strong>{movie.title}</strong><FilmFacts movie={movie}/>
        </span>
      </button>)}
    </div>}
  </div>;
}

function FilmFacts({ movie }: { movie: DiscoveryMovie }) {
  const detail = [movie.releaseYear, movie.genres[0], movie.runtime ? `${movie.runtime} min` : null].filter(Boolean).join(" · ");
  return detail ? <span className="bracket-facts">{detail}</span> : null;
}

function BracketWinner({ movie, winnerPath, challengePath, onReplay, shared }: {
  movie: DiscoveryMovie; winnerPath: string; challengePath: string; onReplay: () => void; shared: boolean;
}) {
  const [feedback, setFeedback] = useState("");
  const [manualLink, setManualLink] = useState<{ url: string; label: string } | null>(null);

  async function copyChallenge() {
    const url = new URL(challengePath, window.location.origin).toString();
    try {
      await navigator.clipboard.writeText(url);
      setManualLink(null);
      setFeedback("Challenge link copied. Send it to a friend to play the same bracket.");
    } catch {
      setManualLink({ url, label: "Challenge link" });
      setFeedback("Copy this link to challenge a friend.");
    }
  }

  function downloadCalendar() {
    try {
      const winnerUrl = new URL(winnerPath, window.location.origin).toString();
      const calendar = bracketCalendar(movie, winnerUrl);
      const url = URL.createObjectURL(new Blob([calendar], { type: "text/calendar;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "watchlog-tonights-pick.ics";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setFeedback("Open the downloaded file in your calendar to add the reminder.");
    } catch {
      setFeedback("Couldn’t create the calendar file. Please try again.");
    }
  }

  return <div className="bracket-winner">
    <div className="bracket-winner-card">
      <div className="bracket-art"><MovieArt movie={movie} eager/></div>
      <div className="bracket-winner-copy"><p className="eyebrow"><Trophy size={15}/> Bracket winner</p><h4>{movie.title}</h4>
        <FilmFacts movie={movie}/>
        <p>{shared ? "A friend picked this for movie night." : "No more scrolling. Movie night is sorted."}</p>
      </div>
    </div>
    <div className="bracket-actions">
      <ShareButton className="primary-button" url={winnerPath} title={`Tonight’s Pick: ${movie.title}`} onUnavailable={url => {
        setManualLink({ url, label: "Winner card link" });
        setFeedback("Copy this link to share your winner card.");
      }}/>
      <button type="button" className="secondary-button" onClick={downloadCalendar}><CalendarDays size={16}/> Add reminder (.ics)</button>
      {shared ? <Link className="secondary-button" href={challengePath}>Play this bracket <ArrowRight size={16}/></Link>
        : <button type="button" className="secondary-button" onClick={() => void copyChallenge()}><Link2 size={16}/> Challenge a Friend’s Bracket</button>}
    </div>
    <p className="bracket-hint">Reminder: 7:30 p.m. local time tonight if it’s before 7 p.m.; otherwise tomorrow. Alert 30 minutes before.</p>
    <p className="bracket-hint" role="status">{feedback}</p>
    {manualLink && <input className="bracket-link" aria-label={manualLink.label} readOnly value={manualLink.url} onFocus={event => event.target.select()}/>}
    {!shared && <button type="button" className="text-link" onClick={onReplay}>Play again</button>}
  </div>;
}
