"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight, Bookmark, Check, ChevronRight, Compass, Heart, Layers3, Plus, RotateCcw, Search, Share2, Shuffle, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { movieKey, type DiscoveryLibraryItem, type DiscoveryMovie, type TasteAction, type TasteEntry } from "@/lib/discovery-types";
import { fitsMood, MOODS, rankDiscovery, recommendationReason, tasteGenres, type Mood } from "@/lib/discovery-ranking";
import { getTasteServerSnapshot, getTasteSnapshot, recordTaste, restoreTaste, subscribeTaste } from "@/lib/discovery-store";
import { getGhostItems } from "@/lib/ghost-watchlist";
import { MovieArt } from "./movie-art";
import { MovieDetailDialog, MovieMeta } from "./movie-detail-dialog";
import { TasteDeck } from "./taste-deck";

export type DiscoveryView = "discover" | "swipe" | "library" | "taste";
interface Props { initialView: DiscoveryView; catalog: DiscoveryMovie[]; library: DiscoveryLibraryItem[]; signedIn: boolean; authEnabled: boolean; live: boolean; libraryUnavailable: boolean; storageScope?: string }
interface UndoAction { movie: DiscoveryMovie; previous?: TasteEntry }

export function DiscoveryWorkspace({ initialView, catalog, library, signedIn, authEnabled, live, libraryUnavailable, storageScope }: Props) {
  const store = useMemo(() => ({ subscribe: (callback: () => void) => subscribeTaste(callback, storageScope), snapshot: () => getTasteSnapshot(storageScope) }), [storageScope]);
  const local = useSyncExternalStore(store.subscribe, store.snapshot, getTasteServerSnapshot);
  const [mood, setMood] = useState<Mood>("For you");
  const [selected, setSelected] = useState<DiscoveryMovie | null>(null);
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<DiscoveryMovie[]>([]);
  const [searchState, setSearchState] = useState("");
  const [libraryTab, setLibraryTab] = useState("Watchlist");
  const [notice, setNotice] = useState("");
  const [undo, setUndo] = useState<UndoAction[]>([]);
  const [shuffle, setShuffle] = useState(0);
  const [pending, setPending] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const serverEntries = useMemo<TasteEntry[]>(() => library.map(m => ({ movie:m, action:m.status === "WATCHLIST" ? "save" : (m.rating ?? 0) >= 4 ? "love" : m.rating !== null && m.rating <= 2 ? "dislike" : "seen", updatedAt:"" })), [library]);
  const entries = useMemo(() => {
    const map = new Map(serverEntries.map(e => [movieKey(e.movie),e]));
    local.forEach(e => map.set(movieKey(e.movie),e));
    return [...map.values()];
  }, [serverEntries, local]);
  const loves = entries.filter(e => e.action === "love");
  const saved = entries.filter(e => e.action === "save");
  const genres = tasteGenres(entries);
  const ranked = useMemo(() => rankDiscovery(catalog, entries, mood), [catalog, entries, mood]);
  const hero = ranked[shuffle % Math.max(ranked.length,1)];
  const shelf = ranked.filter(m => !hero || movieKey(m) !== movieKey(hero));

  function notify(message: string) {
    setNotice(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(""),6500);
  }
  useEffect(() => () => { if (noticeTimer.current) clearTimeout(noticeTimer.current); }, []);
  useEffect(() => {
    if (signedIn) return;
    // Carry the existing guest watchlist forward without changing its older merge behavior.
    getGhostItems().forEach(item => {
      if (getTasteSnapshot().some(e => movieKey(e.movie) === movieKey(item))) return;
      const movie = catalog.find(m => movieKey(m) === movieKey(item));
      if (movie) { try { recordTaste(movie, item.status === "WATCHED" ? "seen" : "save"); } catch { /* Show errors on the next explicit save. */ } }
    });
  }, [catalog, signedIn]);

  useEffect(() => {
    if (!query.trim() || !authEnabled) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearchState("Searching the full catalogue…");
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`,{ signal:controller.signal });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Search is unavailable. Try again shortly.");
        setSearchResults(data.results.map((m: DiscoveryMovie) => ({ ...m, genres:catalog.find(c => movieKey(c) === movieKey(m))?.genres ?? [], runtime:null })));
        setSearchState(data.results.length ? "" : "No matches. Try a different title.");
      } catch(e) { if (!controller.signal.aborted) setSearchState(e instanceof Error ? e.message : "Could not search right now."); }
    },400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, authEnabled, catalog]);

  async function action(movie: DiscoveryMovie, type: TasteAction) {
    const existing = entries.find(e => movieKey(e.movie) === movieKey(movie));
    if (type === "save" && existing && ["love", "dislike", "seen"].includes(existing.action)) { notify("Already watched. Your rating stays in your library."); return; }
    if (type === "save" && entries.find(e => movieKey(e.movie) === movieKey(movie))?.action === "save") { notify("Already in your watchlist. A good night is waiting."); return; }
    try {
      const { previous } = recordTaste(movie,type,storageScope);
      setUndo(h => [...h,{ movie,previous }]);
      notify(type === "love" ? `Noted. More of what you loved about ${movie.title}.` : type === "dislike" ? "Got it. We’ll lean away from similar films." : type === "save" ? `Saved ${movie.title} for a good movie night.` : type === "pass" ? "Hidden from your picks. You can undo this." : "Added to watched.");
      if (signedIn && type !== "pass") {
        const res = await fetch("/api/discovery/feedback",{ method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ tmdbId:movie.tmdbId,mediaType:movie.mediaType,action:type }) }).catch(() => null);
        if (!res?.ok) notify("Saved on this device. Account sync is unavailable — your choice is safe here.");
      }
    } catch { notify("Couldn’t save. Your browser storage may be full or disabled. Please free some space and try again."); }
  }

  function undoLast() {
    const last = undo.at(-1);
    if (!last) return;
    try { restoreTaste(last.movie,last.previous,storageScope); setUndo(h => h.slice(0,-1)); notify(`Undid your last choice for ${last.movie.title}.`); }
    catch { notify("Couldn’t undo. Please check your browser storage."); }
  }

  async function share(movie?: DiscoveryMovie) {
    const title = movie ? `${movie.title} — a Watchlog pick` : "My movie taste on Watchlog";
    const text = movie ? `Want to watch ${movie.title}${movie.releaseYear ? ` (${movie.releaseYear})` : ""} with me?` : `My movie taste: ${genres.slice(0,3).map(g => g.name).join(", ") || "still exploring"}. ${loves.slice(0,3).map(e => e.movie.title).join(" · ")}`;
    const url = movie ? `https://www.themoviedb.org/${movie.mediaType === "TV" ? "tv" : "movie"}/${movie.tmdbId}` : window.location.origin;
    try { if (navigator.share) await navigator.share({title,text,url}); else { await navigator.clipboard.writeText(`${text}\n${url}`); notify("Copied. Great movies are better with company."); } }
    catch(e) { if (!(e instanceof DOMException && e.name === "AbortError")) notify("Sharing isn’t available in this browser. You can copy the page link instead."); }
  }

  const localSearch = catalog.filter(m => m.title.toLowerCase().includes(query.trim().toLowerCase()));
  const found = authEnabled ? [...new Map([...localSearch,...searchResults].map(m => [movieKey(m),m])).values()] : localSearch;
  const reason = (movie: DiscoveryMovie) => loves.length ? recommendationReason(movie,entries) : "A handpicked place to start";
  function movieCard(movie: DiscoveryMovie, context = true) {
    const isSaved = saved.some(e => movieKey(e.movie) === movieKey(movie));
    return <article className="movie-tile" key={movieKey(movie)}><div className="tile-art"><button className="poster-open" onClick={() => setSelected(movie)} aria-label={`Details for ${movie.title}`}><MovieArt movie={movie}/></button><button className={`tile-save ${isSaved ? "is-saved" : ""}`} aria-label={isSaved ? `${movie.title} is saved` : `Save ${movie.title}`} onClick={() => action(movie,"save")}>{isSaved ? <Check size={17}/> : <Plus size={18}/>}</button><span className="tile-rating">★ {movie.voteAverage.toFixed(1)}</span></div><button className="tile-title" onClick={() => setSelected(movie)}>{movie.title}</button><p className="tile-subtitle">{movie.releaseYear} <span>·</span> {movie.genres[0] || (movie.mediaType === "TV" ? "Series" : "Film")}</p>{context && <p className="tile-reason"><Sparkles size={11}/>{reason(movie)}</p>}</article>;
  }

  return <div className="discovery-workspace">
    {libraryUnavailable && <div className="service-notice" role="status">Your account library couldn’t load. Your existing titles haven’t changed. Please refresh to retry.</div>}
    {initialView === "discover" && <>
      <div className="page-heading"><div><p className="eyebrow"><span className="live-dot"/> Your next good movie night</p><h1>Less scrolling. <em>More cinema.</em></h1><p>Films you’ll love. Not just what everyone’s watching.</p></div><button className="heading-search" onClick={() => { searchRef.current?.focus(); searchRef.current?.scrollIntoView({behavior:"smooth",block:"center"}); }}><Search size={17}/>Find a film <kbd>/</kbd></button></div>
      <div className="discovery-top-grid">
        {hero ? <section className="tonight-hero" aria-labelledby="tonight-title"><div className="hero-art"><MovieArt movie={hero} backdrop eager/></div><div className="hero-shade"/><div className="hero-topline"><span><Sparkles size={13}/>{loves.length ? "Picked for your taste" : "Tonight’s inspiration"}</span><button className="icon-button" aria-label="Another suggestion" onClick={() => setShuffle(n => n+1)}><Shuffle size={17}/></button></div><div className="hero-copy"><p className="hero-kicker">Press pause on the search.</p><h2 id="tonight-title">{hero.title}</h2><MovieMeta movie={hero}/><p className="hero-description">{hero.overview}</p><p className="hero-reason"><Sparkles size={13}/>{reason(hero)}</p><div className="hero-buttons"><button className="primary-button" onClick={() => setSelected(hero)}>Meet your next watch <ArrowUpRight size={17}/></button><button className="hero-save" onClick={() => action(hero,"save")} aria-label={`Save ${hero.title}`}><Bookmark size={19}/></button></div></div><span className="hero-number">01 / {String(ranked.length).padStart(2,"0")}</span></section> : <div className="empty-state"><Compass size={30}/><h2>A fresh direction?</h2><p>Try a different mood or revisit your hidden films in My taste.</p><button className="primary-button" onClick={() => setMood("For you")}>See all moods</button></div>}
        <aside className="taste-invite"><div className="invite-top"><span className="eyebrow">The secret ingredient</span><Layers3 size={20}/></div><div className="mini-posters">{catalog.slice(0,3).map(m => <div key={movieKey(m)}><MovieArt movie={m}/></div>)}<span className="mini-heart"><Heart size={20} fill="currentColor"/></span></div><h2>{loves.length ? "A little more you.\nWith every swipe." : "Great picks start\nwith your favourites."}</h2><p>{loves.length ? `${loves.length} favourites. A taste that’s entirely yours. Keep going and find your next unexpected favourite.` : "Love a few films you’ve seen. We’ll take it from there. No account needed."}</p><Link href="/swipe" className="secondary-button">{loves.length ? "Keep shaping my taste" : "Find my taste"}<ArrowRight size={17}/></Link><div className="invite-foot"><span>{loves.length ? `${loves.length} films loved` : "About a minute"}</span><span>{loves.length ? "Always evolving" : "Made for you, not the algorithm"}</span></div></aside>
      </div>
      <section className="recommendations-section" aria-labelledby="recommendations-title"><div className="section-title"><div><p className="eyebrow">Find your kind of film</p><h2 id="recommendations-title">{loves.length ? "More your speed" : "A good place to begin"}<span className="section-dot">.</span></h2></div><Link className="text-link" href="/swipe">Tune your picks <SlidersHorizontal size={15}/></Link></div><div className="mood-filters" aria-label="Filter by mood">{MOODS.map(m => <button key={m} aria-pressed={mood === m} onClick={() => {setMood(m);setShuffle(0);}}>{m === "For you" && <Sparkles size={14}/>} {m}</button>)}</div><div className="movie-shelf">{shelf.slice(0,6).map(m => movieCard(m))}</div>{!shelf.length && <p className="quiet-copy">Nothing left in this mood. Try another, or revisit hidden films in My taste.</p>}</section>
      <section className="watchlist-strip"><span className="strip-icon"><Bookmark size={24}/></span><div><h3>{saved.length ? "Your next movie night is already taking shape." : "Your “we should watch that” list. Finally, in one place."}</h3><p>{saved.length ? `${saved.length} ${saved.length === 1 ? "film" : "films"} saved for whenever the mood strikes.` : "Tap + on any film. Less remembering, more watching."}</p></div><Link href="/library" className="text-link">My watchlist <ArrowRight size={16}/></Link></section>
      <section className="search-section" aria-labelledby="search-title"><div className="section-title"><div><p className="eyebrow">Something in mind?</p><h2 id="search-title">Find an old love. Or a new one.</h2></div></div><div className="catalog-search"><Search size={20}/><input ref={searchRef} type="search" value={query} onChange={e => {setQuery(e.target.value);setSearchResults([]);}} placeholder={authEnabled ? "Search movies and series…" : "Search the starter collection…"} aria-label="Search movies and series"/>{query && <button aria-label="Clear search" onClick={() => {setQuery("");setSearchResults([]);}}><X size={18}/></button>}</div>{query && <><p className="search-feedback" role="status">{searchState || `${found.length} ${found.length === 1 ? "film" : "films"} found`}{!authEnabled && " · Preview searches the starter collection."}</p><div className="movie-grid">{found.map(m => movieCard(m,false))}</div></>}</section>
    </>}
    {initialView === "swipe" && <TasteDeck catalog={catalog} entries={entries} onAction={action} onUndo={undoLast} canUndo={!!undo.length}/>}
    {initialView === "library" && <>
      <div className="page-heading"><div><p className="eyebrow">Your own little cinema</p><h1>Good films. <em>Kept close.</em></h1><p>For a quiet Tuesday. For a big night in. For you.</p></div><Link href="/" className="secondary-button"><Plus size={17}/>Find a film</Link></div>
      {!signedIn && <div className="device-notice"><Bookmark size={17}/><p>Saved on this device.{authEnabled ? <> <Link href="/sign-up">Create a free account</Link> to sync your collection.</> : " Your collection stays in this browser."}</p></div>}
      <div className="library-tabs" role="tablist" aria-label="Library status">{["Watchlist","Watched","Loved"].map(t => <button role="tab" aria-selected={libraryTab === t} key={t} onClick={() => setLibraryTab(t)}>{t}<span>{entries.filter(e => t === "Watchlist" ? e.action === "save" : t === "Loved" ? e.action === "love" : ["love","dislike","seen"].includes(e.action)).length}</span></button>)}</div>
      <div className="movie-grid library-grid">{entries.filter(e => libraryTab === "Watchlist" ? e.action === "save" : libraryTab === "Loved" ? e.action === "love" : ["love","dislike","seen"].includes(e.action)).map(e => <div key={movieKey(e.movie)}>{movieCard(e.movie,false)}<div className="library-item-actions">{e.action === "save" ? <button onClick={() => setSelected(e.movie)}><Check size={14}/>Seen it? Rate it</button> : <span>{e.action === "love" ? "♥ Loved it" : e.action === "dislike" ? "Not for me" : "Watched"}</span>}<button onClick={() => {try { restoreTaste(e.movie,undefined,storageScope); notify("Removed from this device."); } catch {notify("Couldn’t remove. Please try again.");}}} aria-label={`Remove ${e.movie.title}`}><X size={15}/></button></div></div>)}</div>
      {!entries.some(e => libraryTab === "Watchlist" ? e.action === "save" : libraryTab === "Loved" ? e.action === "love" : ["love","dislike","seen"].includes(e.action)) && <div className="empty-state"><Bookmark size={34}/><h2>{libraryTab === "Watchlist" ? "Your next great watch goes here." : "Every film has a story. Start yours."}</h2><p>{libraryTab === "Watchlist" ? "Save something that catches your eye. It’ll be waiting right here." : "Tell us which films you’ve seen to build your collection and find your next favourite."}</p><Link className="primary-button" href={libraryTab === "Watchlist" ? "/" : "/swipe"}>{libraryTab === "Watchlist" ? "Discover a film" : "Rate a few films"}<ArrowRight size={17}/></Link></div>}
      {signedIn && <div className="legacy-links"><Link href="/history">Full library with ratings & series progress <ArrowUpRight size={15}/></Link><Link href="/movie-nights">Plan a movie night <ArrowUpRight size={15}/></Link></div>}
    </>}
    {initialView === "taste" && <>
      <div className="page-heading"><div><p className="eyebrow">Nobody watches quite like you</p><h1>Your taste. <em>In focus.</em></h1><p>A portrait of what moves you, one film at a time.</p></div><button className="secondary-button" onClick={() => share()}><Share2 size={17}/>Share my taste</button></div>
      <div className="taste-profile-grid"><section className="taste-profile-card"><span className="taste-orbit"><Heart size={34}/></span><p className="eyebrow">Your cinematic fingerprint</p><h2>{genres.length ? `${genres[0].name} at heart.` : "A story waiting to unfold."}</h2><p>{genres.length ? `With a soft spot for ${genres.slice(1,3).map(g => g.name.toLowerCase()).join(" and ") || "the unexpected"}.` : "Tell us a few films you love. Your taste profile will grow from there."}</p><div className="genre-chips">{genres.slice(0,5).map(g => <span key={g.name}>{g.name}</span>)}</div><div className="taste-stats"><div><strong>{loves.length}</strong><span>films loved</span></div><div><strong>{saved.length}</strong><span>on your watchlist</span></div><div><strong>{genres.length}</strong><span>genres explored</span></div></div><Link className="primary-button" href="/swipe">{loves.length ? "Keep exploring my taste" : "Find my taste"}<ArrowRight size={17}/></Link></section>
      <section className="how-it-works"><p className="eyebrow">No black box. Just good films.</p><h2>Your picks, explained.</h2><div><Heart size={21}/><article><h3>Your favourites lead the way</h3><p>Films you love lift similar genres. “Not for me” helps us lean in a different direction. Skipping a film never means disliking it.</p></article></div><div><Compass size={21}/><article><h3>A little room for the unexpected</h3><p>We mix genres and leave space for discoveries. No made-up match percentages. Every reason comes from a real connection.</p></article></div><div><Bookmark size={21}/><article><h3>Less repetition, more possibility</h3><p>Watched, saved and hidden films leave your recommendations immediately. Your watchlist is always one tap away.</p></article></div><div><Layers3 size={21}/><article><h3>You’re in control</h3><p>{signedIn ? "Your library belongs to your account. New choices are kept on this device if syncing is unavailable." : "Your taste lives in this browser. No account needed to start. Clearing browser data removes this local collection."}</p></article></div></section></div>
      {loves.length > 0 && <section className="recommendations-section"><div className="section-title"><h2>The films that make you, you.</h2><Link href="/swipe" className="text-link">Add more <Plus size={16}/></Link></div><div className="movie-shelf">{loves.map(e => movieCard(e.movie,false))}</div></section>}
      {entries.some(e => e.action === "pass") && <section className="hidden-films"><h2>Not right now</h2><p>Hidden from your picks. Changed your mind?</p>{entries.filter(e => e.action === "pass").map(e => <div key={movieKey(e.movie)}><span>{e.movie.title}</span><button className="text-link" onClick={() => {try {restoreTaste(e.movie,undefined,storageScope);} catch {notify("Couldn’t restore this film.");}}}>Show again <RotateCcw size={14}/></button></div>)}</section>}
    </>}
    <footer className="discovery-footer"><Link href="/" className="footer-wordmark">watchlog.</Link><p>Life’s too short for a film you don’t love.</p><span>{live ? "Movie data by TMDB" : "Curated starter collection · Data & images by TMDB"}</span></footer>
    {selected && <MovieDetailDialog key={movieKey(selected)} movie={selected} reason={reason(selected)} saved={saved.some(e => movieKey(e.movie) === movieKey(selected))} onClose={() => setSelected(null)} onAction={action} onShare={share}/>}
    {notice && <div className="toast" role="status"><span>{notice}</span>{undo.length > 0 && <button onClick={undoLast}><RotateCcw size={14}/>Undo</button>}<button onClick={() => setNotice("")} aria-label="Dismiss notification"><X size={16}/></button></div>}
  </div>;
}
