"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Award, Check, Lock, Share2 } from "lucide-react";
import { boardProgress, challengeBadges, challengeBoards, challengeFilms } from "@/lib/challenges";
import { isReleasedDiscoveryFilm } from "@/lib/discovery-filters";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import { MovieArt } from "./movie-art";
import { BingoShareDialog } from "./bingo-share-dialog";

export function CinephileChallenges({ entries, suggestions, day, onDetails }: { entries: TasteEntry[]; suggestions: DiscoveryMovie[]; day: string; onDetails: (movie: DiscoveryMovie) => void }) {
  const boardParam = useSearchParams().get("board");
  const films = useMemo(() => challengeFilms(entries), [entries]);
  const results = useMemo(() => challengeBoards(day).map(board => boardProgress(board, films)), [day, films]);
  const badges = useMemo(() => challengeBadges(films, day), [films, day]);
  const [picked, setPicked] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const progress = results.find(result => result.board.id === boardParam) ?? results[0];
  const { board, filled, lines, toNextLine } = progress;
  const open = board.squares.find((square, index) => square.id === picked && !progress.films[index]);
  const ideas = open ? suggestions.filter(movie => isReleasedDiscoveryFilm(movie, day) && open.matches({ movie, loved: true, note: true, watchedAt: null })).slice(0, 3) : [];
  const inLine = new Set(lines.flat());

  return <div className="challenges">
    <div className="page-heading"><div><p className="eyebrow">Cinephile Bingo</p><h1>Watch Challenges. <em>Nine at a time.</em></h1><p>Squares stamp themselves from your Watched, Loved and Diary films. No signup.</p></div></div>
    <nav className="challenge-tabs" aria-label="Challenge boards">{results.map(result => <button key={result.board.id} aria-pressed={result.board.id === board.id} onClick={() => { setPicked(null); window.history.replaceState(null, "", `/challenges?board=${result.board.id}`); }}><strong>{result.board.title}</strong><span>{result.filled}/9{result.lines.length ? " · Bingo!" : ""}</span></button>)}</nav>
    <div className="challenge-layout">
      <section aria-labelledby="board-title">
        <div className="challenge-heading"><div><h2 id="board-title">{board.title}<span className="section-dot">.</span></h2><p>{board.subtitle}{board.window && " (UTC). Log a reaction in a film’s details to count it."}</p></div><button className="secondary-button" onClick={() => setSharing(true)}><Share2 size={16}/>Share card</button></div>
        <progress className="challenge-progress" max={9} value={filled} aria-label={`${board.title} progress`}/>
        <p className="challenge-status" role="status">{filled}/9 squares · {lines.length} bingo {lines.length === 1 ? "line" : "lines"} · {filled === 9 ? "Full house!" : `${toNextLine} more for your next line`}</p>
        <ol className="bingo-grid">{board.squares.map((square, index) => {
          const film = progress.films[index];
          return <li key={square.id}>{film
            ? <button className={`bingo-square is-filled${inLine.has(index) ? " in-line" : ""}`} onClick={() => onDetails(film.movie)} aria-label={`${square.label}: stamped by ${film.movie.title}`}><MovieArt movie={film.movie}/><span className="bingo-stamp"><Check size={14} strokeWidth={3}/></span><span className="bingo-caption"><small>{square.label}</small><strong>{film.movie.title}</strong></span></button>
            : <button className="bingo-square" aria-pressed={square.id === open?.id} onClick={() => setPicked(square.id)} aria-label={`${square.label}: open square, show ideas`}><span className="bingo-label">{square.label}</span></button>}</li>;
        })}</ol>
        <p className="challenge-hint">One film stamps one square per board. Tap an open square for ideas.</p>
        {open && <div className="bingo-ideas" aria-live="polite"><h3>Ideas for “{open.label}”</h3>{ideas.length ? <ul>{ideas.map(movie => <li key={movieKey(movie)}><button onClick={() => onDetails(movie)}><span><MovieArt movie={movie}/></span><strong>{movie.title}</strong><small>{movie.releaseYear}</small></button></li>)}</ul> : <p>No ready suggestion here. Any film that fits will stamp it.</p>}</div>}
      </section>
      <section className="challenge-badges" aria-labelledby="badges-title">
        <p className="eyebrow">{badges.filter(badge => badge.earned).length} of {badges.length} earned</p>
        <h2 id="badges-title">Milestone badges</h2>
        <ul>{badges.map(badge => <li key={badge.id} className={badge.earned ? "earned" : undefined}>{badge.earned ? <Award size={20}/> : <Lock size={18}/>}<div><strong>{badge.label}</strong><span>{badge.goal} · {badge.earned ? "Earned" : "Locked"}</span></div></li>)}</ul>
      </section>
    </div>
    {sharing && <BingoShareDialog progress={progress} badges={badges} onClose={() => setSharing(false)}/>}
  </div>;
}
