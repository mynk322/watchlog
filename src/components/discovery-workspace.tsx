"use client";

import { PendingLink as Link } from "./pending-link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { ArrowRight, ArrowUpRight, Bookmark, Check, Clapperboard, Clock3, Compass, Heart, Layers3, Loader2, Plus, RotateCcw, Search, Share2, Shuffle, SlidersHorizontal, Sparkles, Ticket, WifiOff, X } from "lucide-react";
import { movieKey, type DiscoveryLibraryItem, type DiscoveryMovie, type TasteAction, type TasteEntry, type WatchReaction } from "@/lib/discovery-types";
import { createCinemaPassport, encodeCinemaPassport, PASSPORT_PATH } from "@/lib/cinema-passport";
import { rankDiscovery, recommendationReason, tasteGenres } from "@/lib/discovery-ranking";
import { calibrationProgress, computeCinemaDna, explainTopPick } from "@/lib/cinema-dna";
import { buildSwipeDeck, rankDiscoveryPicks } from "@/lib/discovery-picks";
import type { SwipeMood } from "@/lib/swipe-moods";
import { buildPersonalizedShelves, type PersonalizedShelfItem } from "@/lib/personalized-shelves";
import { DEFAULT_DISCOVERY_FILTERS, discoveryShelf, isReleasedDiscoveryFilm, isReleasedDiscoveryTitle, type DiscoveryFilters } from "@/lib/discovery-filters";
import { DiscoveryFilterControls } from "./discovery-filters";
import { FreshOnServices } from "./fresh-on-services";
import { backfillSavedRuntime, confirmedGuestImports, getTasteServerSnapshot, getTasteSnapshot, guestTasteImport, libraryTasteEntries, mergeTasteEntries, recordTaste, recordWatchLog, restoreTaste, saveAllTaste, subscribeTaste, writeTaste } from "@/lib/discovery-store";
import { importLegacyGuest } from "@/lib/discovery-legacy";
import { parseDiscoveryMovie, parseTasteEntry } from "@/lib/discovery-validation";
import { MovieArt } from "./movie-art";
import { MovieDetailDialog, MovieMeta } from "./movie-detail-dialog";
import { DoubleFeatureDialog } from "./double-feature-dialog";
import { TasteDeck } from "./taste-deck";
import "./swipe-together.css";
import { TonightPlanner } from "./tonight-planner";
import { WatchlistBracket } from "./watchlist-bracket";
import { WeekendPlanner } from "./weekend-planner";
import { TasteShareDialog } from "./taste-share-dialog";
import { movieShareUrl, sharedFilm, WATCHLOG_SHARE_URL } from "@/lib/share-links";
import { StreamingProvider, StreamingControls, StreamingMovieNightButton, WatchAvailability, ProviderAttribution, TmdbAttribution, useStreaming } from "./streaming-provider";
import { useDiscoveryDay } from "@/lib/use-discovery-day";
import { INSTALL_SWIPE_EVENT } from "@/lib/install-offer";
import { readOfflineCache, writeOfflineCache } from "@/lib/offline-cache";
import { getDailyDrop, getDailyDropServer, subscribeDailyDrop } from "@/lib/daily-drop";
import { DailyDrop } from "./daily-drop";
import { PersonalizedShelves } from "./personalized-shelves";
import { MysteryMatch } from "./mystery-match";
import { QuickPickDrawer } from "./quick-pick-drawer";
import { downloadMovieNight, filmForWatchlist, getTonightPlan, getTonightServerSnapshot, subscribeTonight, watchlistMovieWithKnownRuntime, writeTonightPlan } from "@/lib/tonight-plan";
import { getLeavingDates, getLeavingServerSnapshot, localDay, setLeavingDate, subscribeLeaving, tonightPlanFor, urgentFilms, onMyServices, restoreTonightPlan, type TonightChange } from "@/lib/urgency";
import { PrioritizeButton, UrgencyBadges, UrgencyShelf } from "./urgency-shelf";
import { TasteDiary } from "./taste-diary";
import { FilmographyDrawer, FilmographyShelf } from "./filmography";
import type { BulkSave, FilmPerson } from "@/lib/filmography";
import { PostWatchSheet } from "./post-watch-sheet";
import { diaryEntries } from "@/lib/watch-log";
import { watchlistRescuePicks } from "@/lib/watchlist-rescue";
import { decodeCustomListToken, listSlug, resolveSharedListMovies } from "@/lib/custom-list-share";
import "./taste-diary.css";
import "./custom-lists.css";

export type DiscoveryView = "discover" | "swipe" | "library" | "taste";
interface Props { initialView: DiscoveryView; catalog: DiscoveryMovie[]; library: DiscoveryLibraryItem[]; libraryWatchDates: Readonly<Record<string, string>>; signedIn: boolean; authEnabled: boolean; live: boolean; libraryUnavailable: boolean; storageScope?: string; initialTaste: TasteEntry[]; sharedMovie?: DiscoveryMovie | null; rankingDay: string; pollsEnabled: boolean }
type UndoAction = { kind: "taste"; movie: DiscoveryMovie; previous?: TasteEntry; tonight?: TonightChange } | { kind: "snooze"; movie: DiscoveryMovie };
const EMPTY_CATALOG: DiscoveryMovie[] = [];
const subscribeOnline = (listener: () => void) => {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
};
const isOnline = () => navigator.onLine;
const assumeOnline = () => true;

export function DiscoveryWorkspace(props: Props) {
  return <StreamingProvider catalog={props.initialView === "discover" ? props.catalog : EMPTY_CATALOG} scope={props.storageScope}><DiscoveryWorkspaceContent {...props}/></StreamingProvider>;
}

function DiscoveryWorkspaceContent({ initialView, catalog, library, libraryWatchDates, signedIn, authEnabled, live, libraryUnavailable, storageScope, initialTaste, sharedMovie, rankingDay: initialRankingDay, pollsEnabled }: Props) {
  const { preferences: streaming, availability, services, load } = useStreaming();
  const { day: rankingDay, confirmed: dayConfirmed } = useDiscoveryDay(initialRankingDay);
  const online = useSyncExternalStore(subscribeOnline, isOnline, assumeOnline);
  const dailyStore = useMemo(() => ({ subscribe: (callback: () => void) => subscribeDailyDrop(callback, storageScope), snapshot: () => getDailyDrop(storageScope) }), [storageScope]);
  const daily = useSyncExternalStore(dailyStore.subscribe, dailyStore.snapshot, getDailyDropServer);
  const searchParams = useSearchParams();
  const shared = sharedFilm(searchParams);
  const store = useMemo(() => ({ subscribe: (callback: () => void) => subscribeTaste(callback, storageScope), snapshot: () => getTasteSnapshot(storageScope) }), [storageScope]);
  const local = useSyncExternalStore(store.subscribe, store.snapshot, getTasteServerSnapshot);
  const guest = useSyncExternalStore(subscribeTaste, getTasteSnapshot, getTasteServerSnapshot);
  const [filters, setFilters] = useState<DiscoveryFilters>(DEFAULT_DISCOVERY_FILTERS);
  const [selected, setSelected] = useState<DiscoveryMovie | null>(() => initialView === "discover" ? sharedMovie ?? catalog.find(movie => movieKey(movie) === shared?.key) ?? null : null);
  const [pairingMovie, setPairingMovie] = useState<DiscoveryMovie | null>(null);
  const [postWatchMovie, setPostWatchMovie] = useState<DiscoveryMovie | null>(null);
  const [query, setQuery] = useState(() => initialView === "discover" && !selected ? shared?.query ?? "" : "");
  const [sharingTaste, setSharingTaste] = useState(false);
  const [filmographyPerson, setFilmographyPerson] = useState<FilmPerson | null>(null);
  const [quickPickOpen, setQuickPickOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<DiscoveryMovie[]>([]);
  const [searchState, setSearchState] = useState("");
  const libraryTab = ({ diary: "Diary", watched: "Watched", loved: "Loved" } as Record<string, string>)[searchParams.get("tab") ?? ""] ?? "Watchlist";
  const setLibraryTab = (tab: string) => window.history.replaceState(null, "", `/library?tab=${tab.toLowerCase()}`);
  const [notice, setNotice] = useState("");
  const [undo, setUndo] = useState<UndoAction[]>([]);
  const [swipeMood, setSwipeMood] = useState<SwipeMood | null>(null);
  const [snoozedKeys, setSnoozedKeys] = useState(() => new Set<string>());
  const [shuffle, setShuffle] = useState(0);
  const [pending, setPending] = useState(false);
  const [saving, setSaving] = useState(0);
  const busy = pending || saving > 0;
  const [accountTaste, setAccountTaste] = useState(initialTaste);
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [drops, setDrops] = useState<{ country: string; movies: DiscoveryMovie[] }>({ country: "", movies: EMPTY_CATALOG });
  const leavingStore = useMemo(() => ({ subscribe: (callback: () => void) => subscribeLeaving(callback, storageScope), snapshot: () => getLeavingDates(storageScope) }), [storageScope]);
  const leavingDates = useSyncExternalStore(leavingStore.subscribe, leavingStore.snapshot, getLeavingServerSnapshot);
  const planStore = useMemo(() => ({ subscribe: (callback: () => void) => subscribeTonight(callback, storageScope), snapshot: () => getTonightPlan(storageScope) }), [storageScope]);
  const tonight = useSyncExternalStore(planStore.subscribe, planStore.snapshot, getTonightServerSnapshot);
  const searchRef = useRef<HTMLInputElement>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSaveTap = useRef<{ x: number; y: number; at: number } | null>(null);
  const serverEntries = useMemo(() => libraryTasteEntries(library), [library]);
  const [fallback, setFallback] = useState<ReturnType<typeof readOfflineCache>>(null);
  useEffect(() => {
    if (!libraryUnavailable && online) return;
    const timer = setTimeout(() => setFallback(readOfflineCache(storageScope)), 0);
    return () => clearTimeout(timer);
  }, [libraryUnavailable, online, storageScope]);
  const baseEntries = useMemo<TasteEntry[]>(() => {
    if (!libraryUnavailable || !fallback) return serverEntries;
    const known = new Set(serverEntries.map(entry => movieKey(entry.movie)));
    return [...serverEntries, ...fallback.watchlist.filter(movie => !known.has(movieKey(movie))).map(movie => ({ movie, action: "save" as const, updatedAt: "" }))];
  }, [serverEntries, fallback, libraryUnavailable]);
  const explicitChoices = useMemo(() => mergeTasteEntries([],accountTaste,local),[accountTaste,local]);
  const hydrateTaste = useMemo(() => {
    const candidates = new Map(catalog.map(movie => [movieKey(movie), movie]));
    const account = new Map(initialTaste.map(({ movie }) => [movieKey(movie), movie]));
    const owned = new Map(library.map(movie => [movieKey(movie), movie]));
    return (entry: TasteEntry): TasteEntry => {
      const { movie } = entry;
      const key = movieKey(movie);
      const current = candidates.get(key);
      const sources = [current, account.get(key), owned.get(key)];
      return { ...entry, movie: {
        ...(current ?? movie),
        runtime: (current?.runtime ?? 0) > 0 ? current!.runtime : movie.runtime,
        shortRuntime: current?.shortRuntime || movie.shortRuntime,
        directorIds: sources.find(source => source?.directorIds !== undefined)?.directorIds ?? movie.directorIds,
        castIds: sources.find(source => source?.castIds !== undefined)?.castIds ?? movie.castIds,
        keywords: sources.find(source => source?.keywords !== undefined)?.keywords ?? movie.keywords,
        originalLanguage: sources.find(source => source?.originalLanguage)?.originalLanguage ?? movie.originalLanguage,
      } };
    };
  }, [catalog, initialTaste, library]);
  const entries = useMemo(() => mergeTasteEntries(baseEntries,accountTaste,local).map(hydrateTaste), [baseEntries, accountTaste, local, hydrateTaste]);
  const skipped = entries.filter(e => e.action === "pass").map(e => movieKey(e.movie));
  const loves = entries.filter(e => e.action === "love");
  const passportLink = initialView === "taste" && loves.length
    ? `${PASSPORT_PATH}?d=${encodeCinemaPassport(createCinemaPassport(entries, rankingDay, libraryWatchDates))}` : null;
  const saved = useMemo(() => entries.filter(e => e.action === "save"), [entries]);
  const savedKeys = useMemo(() => new Set(saved.map(e => movieKey(e.movie))), [saved]);
  const dnaProgress = calibrationProgress(entries);
  const dnaProfile = dnaProgress.unlocked ? computeCinemaDna(entries) : null;
  const hasSelectedServices = streaming.services.length > 0;
  useEffect(() => {
    if (initialView !== "discover" || !hasSelectedServices || !saved.length) return;
    const controller = new AbortController();
    void load(saved.map(({ movie }) => movie), controller.signal);
    return () => controller.abort();
  }, [initialView, hasSelectedServices, saved, load]);
  const rescue = useMemo(() => initialView === "discover" ? watchlistRescuePicks(saved, availability, streaming.services, services, undefined, streaming.only) : null,
    [initialView, saved, availability, streaming.services, streaming.only, services]);
  const genres = tasteGenres(entries);
  const includeGems = filters.mood === "Hidden gems" || filters.reach === "gems";
  const allRanked = useMemo(() => rankDiscoveryPicks(catalog, entries, "For you", rankingDay, includeGems), [catalog, entries, rankingDay, includeGems]);
  useEffect(() => {
    if (!storageScope || libraryUnavailable) return;
    // Wait until pending on-device choices have hydrated.
    const timer = setTimeout(() => {
      if (getTasteSnapshot(storageScope) !== local) return;
      writeOfflineCache(storageScope, { watchlist: entries.filter(entry => entry.action === "save").map(entry => entry.movie) });
    }, 0);
    return () => clearTimeout(timer);
  }, [entries, libraryUnavailable, local, storageScope]);
  useEffect(() => {
    if (initialView !== "discover" || !online || libraryUnavailable || !dayConfirmed || daily?.day !== rankingDay) return;
    const recent = [...daily.picks, ...allRanked.filter(movie => isReleasedDiscoveryFilm(movie, rankingDay))];
    const picks = [...new Map(recent.map(movie => [movieKey(movie), movie])).values()].slice(0, 9);
    writeOfflineCache(storageScope, { picks });
  }, [initialView, online, libraryUnavailable, dayConfirmed, daily, rankingDay, allRanked, storageScope]);
  // Guest import is asynchronous. Include those on-device choices before the
  // account's first daily edit freezes, with existing account choices winning.
  const dropEntries = useMemo(() => signedIn && guest.length ? mergeTasteEntries(guest.map(hydrateTaste), entries, []) : entries, [signedIn, guest, entries, hydrateTaste]);
  const dropRanked = useMemo(() => rankDiscovery(catalog, dropEntries, "For you", rankingDay), [catalog, dropEntries, rankingDay]);
  const swipeGems = swipeMood === "Hidden Gem";
  const sharedListToken = initialView === "swipe" ? searchParams.get("list") : null;
  const sharedListSlugParam = initialView === "swipe" ? searchParams.get("slug") : null;
  const sharedListPayload = useMemo(() => sharedListToken ? decodeCustomListToken(sharedListToken) : null, [sharedListToken]);
  const sharedListDeck = useMemo(() => sharedListPayload ? resolveSharedListMovies(sharedListPayload, catalog) : null, [sharedListPayload, catalog]);
  const sharedListKeys = useMemo(() => sharedListDeck ? new Set(sharedListDeck.map(movieKey)) : null, [sharedListDeck]);
  const swipeDeck = useMemo(() => initialView === "swipe" ? (sharedListDeck ?? buildSwipeDeck(catalog, rankingDay, swipeGems)) : [], [catalog, rankingDay, initialView, sharedListDeck, swipeGems]);
  const discovery = useMemo(() => discoveryShelf(allRanked, filters, rankingDay, availability, streaming.services, streaming.only, services), [allRanked, filters, rankingDay, availability, streaming, services]);
  const ranked = discovery.items;
  const hero = ranked[shuffle % Math.max(ranked.length,1)];
  // A one-film result belongs in the shelf too, rather than leaving a blank row.
  const shelf = useMemo(() => (ranked.length === 1 ? ranked : ranked.filter(m => m !== hero)).slice(0, 6), [ranked, hero]);
  const onlyAvailability = streaming.only && streaming.services.length > 0 ? availability : undefined;
  const personalizedShelves = useMemo(() => initialView === "discover" ? buildPersonalizedShelves({
    catalog, entries, day: rankingDay,
    excludeKeys: hero ? [movieKey(hero), ...shelf.map(movieKey)] : shelf.map(movieKey),
    streamingOnly: onlyAvailability ? { availability: onlyAvailability, serviceIds: streaming.services, serviceCatalog: services } : undefined,
  }) : [], [initialView, catalog, entries, rankingDay, hero, shelf, onlyAvailability, streaming.services, services]);

  const showsUrgency = initialView === "discover" || initialView === "library";
  useEffect(() => {
    if (!showsUrgency) return;
    const controller = new AbortController();
    void fetch(`/api/discovery/fresh?country=${streaming.country}`, { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        const movies = Array.isArray(data?.movies) ? data.movies.map(parseDiscoveryMovie).filter((m: DiscoveryMovie | null): m is DiscoveryMovie => m !== null) : [];
        setDrops({ country: streaming.country, movies });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [streaming.country, showsUrgency]);
  const today = localDay();
  const urgent = useMemo(() => urgentFilms(leavingDates, drops.country === streaming.country ? drops.movies : EMPTY_CATALOG, entries, today), [leavingDates, drops, streaming.country, entries, today]);
  const urgentByKey = new Map(urgent.map(film => [movieKey(film.movie), film]));
  const onlyMine = streaming.only && streaming.services.length > 0;
  useEffect(() => {
    if (!onlyMine) return;
    const controller = new AbortController();
    void load(urgent.map(film => film.movie), controller.signal);
    return () => controller.abort();
  }, [onlyMine, urgent, load]);
  const shelfFilms = onMyServices(urgent, availability, streaming.services, streaming.only, services);
  const pinnedKey = tonight && localDay(new Date(tonight.startsAt)) === today ? tonight.movieKey : undefined;

  function notify(message: string) {
    setNotice(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(""),3800);
  }
  useEffect(() => () => { if (noticeTimer.current) clearTimeout(noticeTimer.current); }, []);
  useEffect(() => {
    if (!notice) return;
    function dismissOnOutsideTap(event: PointerEvent) {
      if (event.target instanceof Element && (event.target.closest(".toast") || event.target.closest("dialog[open]"))) return;
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
      setNotice("");
    }
    document.addEventListener("pointerdown", dismissOnOutsideTap, true);
    return () => document.removeEventListener("pointerdown", dismissOnOutsideTap, true);
  }, [notice]);
  useEffect(() => {
    if (initialView !== "discover") return;
    if (window.location.hash === "#find-film") requestAnimationFrame(() => {
      searchRef.current?.focus({preventScroll:true});
      searchRef.current?.scrollIntoView({behavior:"smooth",block:"center"});
    });
    if (new URLSearchParams(window.location.search).get("preview") === "account") {
      const timer = setTimeout(() => setNotice("Account pages are unavailable in this preview. Discover, Swipe, My library and My taste work without signing in."),0);
      return () => clearTimeout(timer);
    }
  }, [initialView]);
  useEffect(() => {
    if (signedIn) return;
    try { importLegacyGuest(catalog); } catch { /* Never consume legacy rows after a failed write. */ }
  }, [catalog, signedIn]);

  useEffect(() => {
    if (!signedIn || libraryUnavailable) return;
    const guest = getTasteSnapshot();
    if (!guest.length) return;
    // Existing account titles and feedback win over a pre-signup guest choice.
    const batch = guest.slice(0,500);
    const incoming = guestTasteImport(batch, library, initialTaste);
    void (async () => {
      const res = await fetch("/api/discovery/feedback", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ entries:incoming, expectedUserId:storageScope }), signal:AbortSignal.timeout(10000) }).catch(() => null);
      if (!res?.ok) return; // Keep guest choices intact if the account cannot be reached.
      const data = await res.json().catch(() => null);
      if (!data || !Array.isArray(data.entries)) return;
      const merged = data.entries.map(parseTasteEntry).filter((e: TasteEntry | null): e is TasteEntry => e !== null);
      setAccountTaste(current => [...new Map([...merged,...current].map(e => [movieKey(e.movie),e])).values()]);
      const confirmed = confirmedGuestImports(batch, merged);
      try {
        // Remove only the exact imported versions; another tab may have added or edited a title while POST was in flight.
        const consumed = new Map(confirmed.map(e => [movieKey(e.movie),e]));
        writeTaste(getTasteSnapshot().filter(e => {
          const old = consumed.get(movieKey(e.movie));
          return !old || old.updatedAt !== e.updatedAt || old.action !== e.action;
        }));
      } catch { /* Replaying is idempotent; keep the original as a retry. */ }
      if (confirmed.length < batch.length) notify("Some guest diary notes overlap existing account choices. They remain safe in this browser’s guest diary; sign out to review them.");
    })();
  }, [signedIn, libraryUnavailable, storageScope, library, initialTaste]);

  useEffect(() => {
    if (!query.trim() || !authEnabled) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearchState("Searching the full catalogue…");
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`,{ signal:controller.signal });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Search is unavailable. Try again shortly.");
        const results: DiscoveryMovie[] = data.results.map((m: DiscoveryMovie) => {
          const known = catalog.find(c => movieKey(c) === movieKey(m));
          return { ...m, genres:m.genres?.length ? m.genres : known?.genres ?? [], runtime:m.runtime ?? known?.runtime ?? null };
        });
        setSearchResults(results);
        setSearchState(data.results.length ? "" : "No matches. Try a different title.");
      } catch(e) { if (!controller.signal.aborted) setSearchState(e instanceof Error ? e.message : "Could not search right now."); }
    },400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, authEnabled, catalog]);

  async function syncChoice(movie: DiscoveryMovie, entry?: TasteEntry, onlyIfNewer = false, ifSavedAt?: string) {
    const res = await fetch("/api/discovery/feedback", {
      method: entry ? "PUT" : "DELETE", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(entry ? { movie: entry.movie, action: entry.action, watchLog:entry.watchLog, updatedAt:entry.updatedAt, onlyIfNewer, expectedUserId:storageScope } : { tmdbId: movie.tmdbId, mediaType: movie.mediaType, ifSavedAt, expectedUserId:storageScope }),
      signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    if (!res?.ok) return false;
    const data = await res.json().catch(() => null);
    const accepted = parseTasteEntry(data?.entry) ?? entry;
    setAccountTaste(all => [...all.filter(e => movieKey(e.movie) !== movieKey(movie)), ...(accepted ? [accepted] : [])]);
    return { entry: accepted };
  }

  async function backfillRuntime(saved: TasteEntry, synced: ReturnType<typeof syncChoice> | null) {
    const enriched = await filmForWatchlist(saved.movie, catalog);
    const { runtime } = enriched;
    if (!runtime || runtime <= 0) return;
    if (!backfillSavedRuntime(saved, runtime, storageScope)) return;
    const accepted = await synced;
    if (!accepted || accepted.entry?.action !== "save" || accepted.entry.movie.runtime) return;
    const { updatedAt } = accepted.entry;
    const response = await fetch("/api/discovery/feedback", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tmdbId: saved.movie.tmdbId, runtime, updatedAt, expectedUserId: storageScope }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok || !(await response.json()).updated) return;
    setAccountTaste(all => all.map(entry => entry.action === "save" && entry.updatedAt === updatedAt && movieKey(entry.movie) === movieKey(saved.movie)
      ? { ...entry, movie: { ...entry.movie, runtime } } : entry));
  }

  function saveFromTap(movie: DiscoveryMovie, event: MouseEvent<HTMLButtonElement>) {
    // Saving re-ranks the shelf immediately. A second tap at the same spot must
    // not save the different film that just moved underneath the finger.
    // Keyboard activation has detail=0 and is never suppressed.
    if (event.detail > 0) {
      const at = event.timeStamp;
      const previous = lastSaveTap.current;
      if (previous && at - previous.at < 500 && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < 24) return;
      lastSaveTap.current = { x: event.clientX, y: event.clientY, at };
    }
    void action(movie, "save");
  }

  async function action(movie: DiscoveryMovie, type: TasteAction) {
    if (pending || (type !== "save" && saving > 0)) return false;
    const existing = type === "save" ? mergeTasteEntries(baseEntries, accountTaste, getTasteSnapshot(storageScope))
      .find(e => movieKey(e.movie) === movieKey(movie)) : undefined;
    if (type === "save" && existing && ["love", "dislike", "seen"].includes(existing.action)) { notify("Already watched. Your rating stays in your library."); return false; }
    if (type === "save" && existing?.action === "save") { notify("Already in your watchlist. A good night is waiting."); return false; }
    let syncing = false;
    try {
      if (type === "save") movie = watchlistMovieWithKnownRuntime(movie, catalog);
      const { entry } = recordTaste(movie,type,storageScope);
      // Undo removes an override when the old choice came from Title history; it must not create a new override of that history.
      const previous = explicitChoices.find(e => movieKey(e.movie) === movieKey(movie));
      setUndo(h => [...h,{ kind: "taste", movie, previous }]);
      notify(type === "love" ? `Noted. More of what you loved about ${movie.title}.` : type === "dislike" ? "Got it. We’ll lean away from similar films." : type === "save" ? `Saved ${movie.title} for a good movie night.` : type === "pass" ? "Hidden from your picks. You can undo this." : "Added to watched.");
      if (signedIn) {
        syncing = true;
        if (type === "save") setSaving(count => count + 1);
        else setPending(true);
      }
      const synced = signedIn ? syncChoice(movie, entry) : null;
      if (entry.action === "save" && movie.mediaType === "MOVIE" && !(movie.runtime && movie.runtime > 0)) {
        void backfillRuntime(entry, synced).catch(() => {});
      }
      if (synced && !(await synced)) notify("Saved on this device. Account sync is unavailable. Retry with “Sync device choices” in My library.");
      return true;
    } catch { notify("Couldn’t save. Your browser storage may be full or disabled. Please free some space and try again."); return false; }
    finally {
      if (syncing) {
        if (type === "save") setSaving(count => count - 1);
        else setPending(false);
      }
    }
  }

  async function swipe(movie: DiscoveryMovie, type: TasteAction) {
    const completed = await action(movie, type);
    if (completed) window.dispatchEvent(new Event(INSTALL_SWIPE_EVENT));
    return completed;
  }

  async function prioritize(movie: DiscoveryMovie) {
    const adding = !saved.some(e => movieKey(e.movie) === movieKey(movie));
    if (adding && !(await action(movie, "save"))) return;
    try {
      const film = watchlistMovieWithKnownRuntime(movie, catalog);
      const current = getTonightPlan(storageScope);
      const plan = tonightPlanFor(film, current);
      writeTonightPlan(plan, storageScope);
      if (adding) setUndo(history => {
        const target = history.map(item => movieKey(item.movie)).lastIndexOf(movieKey(movie));
        return history.map((item, i) => i === target && item.kind === "taste" ? { ...item, tonight: { previous: current, next: plan } } : item);
      });
      downloadMovieNight(plan, film, streaming.country);
      const time = new Date(plan.startsAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
      notify(`${film.title} is set for ${time}${current && current.movieKey !== plan.movieKey ? ", replacing your earlier plan" : ""}. Open the .ics file to add the reminder.`);
    } catch { notify("Couldn’t set tonight’s plan. Check your browser storage and try again."); }
  }

  function changeLastDay(movie: DiscoveryMovie, lastDay: string | null) {
    try { setLeavingDate(movie, lastDay, today, storageScope); }
    catch { notify("Couldn’t save that date. Check your browser storage and try again."); }
  }

  async function logWatch(movie: DiscoveryMovie, reaction: WatchReaction, note: string) {
    if (busy) return false;
    try {
      const previous = explicitChoices.find(e => movieKey(e.movie) === movieKey(movie));
      const { entry } = recordWatchLog(movie, reaction, note, storageScope, previous);
      setUndo(history => [...history, { kind: "taste", movie, previous }]);
      setShuffle(0);
      notify(reaction === "skip" ? "Skipped, not watched. Your next picks are ready." : `Logged ${movie.title}. Your next picks are ready; today’s daily edit stays put.`);
      if (signedIn) {
        setPending(true);
        if (!(await syncChoice(movie, entry))) notify("Logged on this device. Account sync is unavailable. Retry with “Sync device choices” in My library.");
      }
      return true;
    } catch { notify("Couldn’t log this film. Browser storage may be full or disabled."); return false; }
    finally { setPending(false); }
  }

  function snooze(movie: DiscoveryMovie) {
    setSnoozedKeys(keys => new Set(keys).add(movieKey(movie)));
    setUndo(history => [...history, { kind: "snooze", movie }]);
    notify(`${movie.title} is snoozed for this session.`);
  }

  function bringBackSnoozed() {
    setSnoozedKeys(new Set());
    setUndo(history => history.filter(choice => choice.kind !== "snooze"));
  }

  async function undoLast() {
    if (busy) return;
    const last = undo.at(-1);
    if (!last) return;
    if (last.kind === "snooze") {
      setSnoozedKeys(keys => {
        const next = new Set(keys);
        next.delete(movieKey(last.movie));
        return next;
      });
      setUndo(history => history.slice(0, -1));
      notify(`Brought back ${last.movie.title}.`);
      return;
    }
    try {
      setPending(signedIn);
      if (signedIn && !(await syncChoice(last.movie,last.previous))) { notify("Couldn’t sync undo. Your current choice is unchanged; please retry."); return; }
      restoreTaste(last.movie,last.previous,storageScope); if (last.tonight) restoreTonightPlan(last.tonight, storageScope); setUndo(h => h.slice(0,-1)); notify(`Undid your last choice for ${last.movie.title}.`);
    }
    catch { notify("Couldn’t undo. Please check your browser storage."); }
    finally { setPending(false); }
  }

  async function addRemaining(films: DiscoveryMovie[]) {
    if (busy) return null;
    try {
      const current = new Set(mergeTasteEntries(serverEntries, accountTaste, getTasteSnapshot(storageScope)).map(e => movieKey(e.movie)));
      const saved = saveAllTaste(films.filter(m => !current.has(movieKey(m))).map(m => watchlistMovieWithKnownRuntime(m, catalog)), storageScope);
      let added: BulkSave[] = saved.map(({ movie }) => ({ movie }));
      let kept = saved;
      let accepted: TasteEntry[] = [];
      let synced = true;
      if (signedIn && saved.length) {
        setPending(true);
        const res = await fetch("/api/discovery/feedback", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ entries:saved, reportCreated:true, expectedUserId:storageScope }), signal:AbortSignal.timeout(10000) }).catch(() => null);
        const data = res?.ok ? await res.json().catch(() => null) : null;
        synced = Array.isArray(data?.entries) && Array.isArray(data.created);
        if (synced) {
          accepted = data.entries.map(parseTasteEntry).filter((e: TasteEntry | null): e is TasteEntry => e !== null);
          setAccountTaste(all => [...new Map([...all,...accepted].map(e => [movieKey(e.movie),e])).values()]);
          const created = new Set<string>(data.created);
          const account = new Map(accepted.map(e => [movieKey(e.movie), e]));
          // The account already had a choice for these, so drop this device's newer-looking save.
          for (const entry of saved) {
            const key = movieKey(entry.movie);
            if (!created.has(key) && getTasteSnapshot(storageScope).find(e => movieKey(e.movie) === key)?.updatedAt === entry.updatedAt) restoreTaste(entry.movie, undefined, storageScope);
          }
          kept = saved.filter(e => created.has(movieKey(e.movie)));
          added = kept.map(({ movie }) => ({ movie, accountSavedAt: account.get(movieKey(movie))?.updatedAt }));
        }
      }
      // One lookup at a time, so a long filmography never bursts the metadata API.
      void (async () => {
        for (const entry of kept) {
          if (entry.movie.runtime) continue;
          const stored = accepted.find(e => movieKey(e.movie) === movieKey(entry.movie));
          await backfillRuntime(entry, stored ? Promise.resolve({ entry: stored }) : null).catch(() => {});
        }
      })();
      return { added, synced };
    } catch { return null; }
    finally { setPending(false); }
  }

  async function undoAddRemaining(added: BulkSave[]) {
    if (busy) return false;
    try {
      setPending(signedIn);
      for (const { movie, accountSavedAt } of added) {
        // A film rated or logged since the bulk add keeps that newer choice.
        if (entries.find(e => movieKey(e.movie) === movieKey(movie))?.action !== "save") continue;
        // Without an account timestamp the save never synced, so only this device's copy is removed.
        if (accountSavedAt && !(await syncChoice(movie, undefined, false, accountSavedAt))) return false;
        restoreTaste(movie, undefined, storageScope);
      }
      return true;
    } catch { return false; }
    finally { setPending(false); }
  }

  async function removeChoice(movie: DiscoveryMovie) {
    if (entries.some(entry => movieKey(entry.movie) === movieKey(movie) && entry.watchLog)) { setPostWatchMovie(movie); return; }
    if (signedIn) { await action(movie,"pass"); return; }
    try {
      const previous = entries.find(e => movieKey(e.movie) === movieKey(movie));
      restoreTaste(movie,undefined,storageScope); setUndo(h => [...h,{ kind: "taste", movie, previous }]);
      notify("Removed from this device.");
    } catch { notify("Couldn’t remove. Please try again."); }
  }

  async function showAgain(movie: DiscoveryMovie) {
    if (busy) return;
    try {
      setPending(signedIn);
      if (signedIn && !(await syncChoice(movie))) { notify("Couldn’t restore this film. Please retry."); return; }
      restoreTaste(movie,undefined,storageScope); notify("This film can appear again.");
    } catch { notify("Couldn’t restore this film."); }
    finally { setPending(false); }
  }

  async function revisitSkipped(onlyKeys?: Set<string>) {
    if (busy) return;
    setPending(true);
    try {
      const targets = entries.filter(e => e.action === "pass" && (!onlyKeys || onlyKeys.has(movieKey(e.movie))));
      const targetKeys = new Set(targets.map(e => movieKey(e.movie)));
      for (const entry of targets) {
        if (signedIn && !(await syncChoice(entry.movie))) { notify("Couldn’t restore all skipped films. Please retry."); return; }
        restoreTaste(entry.movie,undefined,storageScope);
      }
      setUndo(history => history.filter(e => e.kind === "snooze" || !targetKeys.has(movieKey(e.movie))));
      notify("Skipped films are ready to explore again. Your ratings haven’t changed.");
    } catch { notify("Couldn’t restore skipped films. Please check device storage."); }
    finally { setPending(false); }
  }

  async function syncDeviceChoices() {
    if (busy || !signedIn) return;
    setPending(true);
    try {
      for (const entry of getTasteSnapshot(storageScope)) {
        if (!(await syncChoice(entry.movie,entry,true))) { notify("Account sync is unavailable. Your choices are still safe on this device."); return; }
      }
      notify("Your device choices are synced to your account.");
    } finally { setPending(false); }
  }

  async function share(movie?: DiscoveryMovie) {
    if (!movie && loves.length) { setSharingTaste(true); return; }
    const title = movie ? `${movie.title} — a Watchlog pick` : "My movie taste on Watchlog";
    const text = movie ? `Want to watch ${movie.title}${movie.releaseYear ? ` (${movie.releaseYear})` : ""} with me?` : `My movie taste: ${genres.slice(0,3).map(g => g.name).join(", ") || "still exploring"}. ${loves.slice(0,3).map(e => e.movie.title).join(" · ")}`;
    const url = movie ? movieShareUrl(movie) : WATCHLOG_SHARE_URL;
    try {
      const native = !!navigator.share;
      if (native) await navigator.share({title,text,url});
      else await navigator.clipboard.writeText(`${text}\n${url}`);
      const message = native ? "Opened your share app." : movie
        ? "Film link copied. Send a good watch their way."
        : "Watchlog invite copied. Send it to a friend.";
      if (!movie) notify(message);
      return { message };
    } catch(e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        const message = "Sharing isn’t available here. Select and copy the link below.";
        if (!movie) notify("Sharing isn’t available here. You can copy the page link instead.");
        return { message, manualUrl: url };
      }
    }
  }

  const localSearch = catalog.filter(m => isReleasedDiscoveryTitle(m, rankingDay) && [m.title,...m.genres,m.overview].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const found = authEnabled ? [...new Map([...localSearch,...searchResults.filter(m => isReleasedDiscoveryTitle(m, rankingDay))].map(m => [movieKey(m),m])).values()] : localSearch;
  const reason = (movie: DiscoveryMovie) => loves.length ? recommendationReason(movie,entries) : dnaProgress.count > 0 ? explainTopPick(movie,entries) : "A handpicked place to start";
  function movieCard(movie: DiscoveryMovie, context = true, editorial?: Pick<PersonalizedShelfItem, "reason" | "badge">) {
    const isSaved = saved.some(e => movieKey(e.movie) === movieKey(movie));
    return <article className="movie-tile" key={movieKey(movie)}><div className="tile-art"><button className="poster-open" onClick={() => setSelected(movie)} aria-label={`Details for ${movie.title}`}><MovieArt movie={movie}/></button><button className={`tile-save ${isSaved ? "is-saved" : ""}`} aria-label={isSaved ? `${movie.title} is saved` : `Save ${movie.title}`} onClick={event => saveFromTap(movie,event)}>{isSaved ? <Check size={17}/> : <Plus size={18}/>}</button><span className="tile-rating">★ {movie.voteAverage.toFixed(1)}</span></div><button className="tile-title" onClick={() => setSelected(movie)}>{movie.title}</button><p className="tile-subtitle">{movie.releaseYear} <span>·</span> {editorial?.badge || movie.genres[0] || (movie.mediaType === "TV" ? "Series" : "Film")}</p>{context && <p className="tile-reason"><Sparkles size={11}/><span className={editorial ? "min-w-0 wrap-anywhere" : undefined}>{editorial?.reason ?? reason(movie)}</span></p>}{context && <WatchAvailability movie={movie}/>}<button className="df-trigger" onClick={() => setPairingMovie(movie)} aria-label={`Pair ${movie.title} with a double feature`}><Clapperboard size={13} aria-hidden="true"/> Pair it with…</button></article>;
  }

  const urgentToggle = (count: number) => <button type="button" className="urgency-toggle" aria-pressed={urgentOnly} onClick={() => setUrgentOnly(value => !value)}><Clock3 size={14}/>Leaving soon &amp; new only ({count})</button>;
  const urgencyShelf = <UrgencyShelf films={shelfFilms} onlyMine={onlyMine} expanded={urgentOnly} pinnedKey={pinnedKey} busy={busy} onDetails={setSelected} onPrioritize={movie => void prioritize(movie)}/>;
  const libraryEntries = entries.filter(e => libraryTab === "Watchlist" ? e.action === "save" && (!urgentOnly || urgentByKey.has(movieKey(e.movie))) : libraryTab === "Loved" ? e.action === "love" : ["love","dislike","seen"].includes(e.action));

  return <div className="discovery-workspace">
    {!online && <p className="offline-status" role="status"><WifiOff size={14} aria-hidden="true"/> Offline · showing saved content</p>}
    {busy && <div className="action-progress" role="status"><Loader2 size={16} className="animate-spin" aria-hidden="true"/>Saving your changes…</div>}
    {libraryUnavailable && <div className="service-notice" role="status">Your account library couldn’t load. {fallback?.watchlist.length ? "Showing the watchlist saved on this device." : "Your existing titles haven’t changed."} Please refresh to retry.</div>}
    {initialView === "discover" && <>
      <div className="page-heading">
        <div><p className="eyebrow"><span className="live-dot"/> Your next good movie night</p><h1>Less scrolling. <em>More cinema.</em></h1><p>Films you’ll love. Not just what everyone’s watching.</p></div>
        <div className="discover-heading-actions">
          <button className="primary-button quick-pick-trigger" type="button" aria-haspopup="dialog" onClick={() => setQuickPickOpen(true)}><Sparkles size={17}/>Tonight in 30s</button>
          <button className="heading-search" type="button" onClick={() => { searchRef.current?.focus(); searchRef.current?.scrollIntoView({behavior:"smooth",block:"center"}); }}><Search size={17}/>Find a film <kbd>/</kbd></button>
        </div>
      </div>
      {urgentToggle(shelfFilms.length)}
      {urgentOnly && urgencyShelf}
      {!urgentOnly && <>
      {fallback?.picks.length && (libraryUnavailable || (!online && daily?.day !== rankingDay)) ?
        <section className="recommendations-section" aria-labelledby="recent-picks-title"><div className="section-title"><h2 id="recent-picks-title">Recent picks</h2></div><div className="movie-shelf">{fallback.picks.slice(0, 6).map(movie => movieCard(movie, false))}</div></section>
        : <DailyDrop day={rankingDay} confirmed={dayConfirmed} ranked={dropRanked} catalog={catalog} entries={dropEntries} storageScope={storageScope} ready={!libraryUnavailable} busy={pending} hasShelf={shelf.length > 0} onDetails={setSelected} onSave={movie => { void action(movie,"save"); }} onWatched={setPostWatchMovie}/>}
      <MysteryMatch day={rankingDay} confirmed={dayConfirmed} ranked={dropRanked} catalog={catalog} entries={dropEntries} storageScope={storageScope} ready={!libraryUnavailable} busy={busy} onDetails={setSelected} onSave={movie => { void action(movie,"save"); }} onLove={movie => { void action(movie,"love"); }}/>
      {urgencyShelf}
      <TonightPlanner entries={mergeTasteEntries(serverEntries,accountTaste,local)} catalog={catalog} storageScope={storageScope} ready={!libraryUnavailable} onDetails={setSelected} pollsEnabled={pollsEnabled} country={streaming.country}/>
      <Link className="diary-return" href="/library?tab=diary"><span>Your watches. Your cinema archetype. A week worth sharing.</span><strong>Your Week in Film →</strong></Link>
      <StreamingControls onChange={() => setShuffle(0)}/>
      <FreshOnServices ranked={allRanked} day={rankingDay} renderCard={movieCard}/>
      {!libraryUnavailable && <WeekendPlanner entries={entries} catalog={catalog} storageScope={storageScope} onDetails={setSelected}/>}
      <div className="discovery-top-grid">
        {hero ? <section className="tonight-hero" aria-labelledby="tonight-title"><div className="hero-art"><MovieArt movie={hero} backdrop eager/></div><div className="hero-shade"/><div className="hero-topline"><span><Sparkles size={13}/>{loves.length ? "Picked for your taste" : "Tonight’s inspiration"}</span><button className="icon-button" aria-label="Another suggestion" title="Another suggestion" onClick={() => setShuffle(n => n+1)}><Shuffle size={17}/><span>Next</span></button></div><div className="hero-copy"><p className="hero-kicker">Press pause on the search.</p><h2 id="tonight-title">{hero.title}</h2><MovieMeta movie={hero}/><p className="hero-description">{hero.overview}</p><p className="hero-reason"><Sparkles size={13}/><span>{reason(hero)}</span></p><WatchAvailability movie={hero}/><div className="hero-buttons"><button className="primary-button" onClick={() => setSelected(hero)}>Meet your next watch <ArrowUpRight size={17}/></button><button className="df-hero-trigger" onClick={() => setPairingMovie(hero)} aria-label={`Pair ${hero.title} with a double feature`}><Clapperboard size={16} aria-hidden="true"/> Pair it with…</button><button className="hero-save" onClick={event => saveFromTap(hero,event)} aria-label={`Save ${hero.title}`}><Bookmark size={19}/></button><StreamingMovieNightButton movie={hero}/></div></div><span className="hero-number">{String((shuffle % ranked.length)+1).padStart(2,"0")} / {String(ranked.length).padStart(2,"0")}</span></section> : <div className="empty-state"><Compass size={30}/><h2>You’ve explored this collection.</h2><p>{saved.length ? "Your taste is saved, and your watchlist has your next movie night covered." : "Search for more films below, or review your choices. We won’t recycle films you’ve rated."}</p>{<Link className="primary-button" href={saved.length ? "/library" : skipped.length ? "/taste#hidden-films" : "/library?tab=watched"}>{saved.length ? "Choose from my watchlist" : skipped.length ? "Review hidden films" : "Review my watched films"}<ArrowRight size={17}/></Link>}</div>}
        <aside className="taste-invite"><div className="invite-top"><span className="eyebrow">{dnaProfile ? "Cinema DNA unlocked" : "First 5 swipes"}</span><Layers3 size={20}/></div><div className="mini-posters">{allRanked.filter(m => isReleasedDiscoveryFilm(m, rankingDay)).slice(0,3).map(m => <div key={movieKey(m)}><MovieArt movie={m}/></div>)}<span className="mini-heart"><Heart size={20} fill="currentColor"/></span></div><h2>{dnaProfile ? dnaProfile.archetype : "5 quick swipes.\nYour Cinema DNA."}</h2><p>{dnaProfile ? dnaProfile.tagline : "Swipe 5 films to unlock your taste badge and an instant Top 5 with match reasons. No account needed."}</p>{!dnaProfile && <div className="invite-dna-progress"><span>{dnaProgress.label}</span><div className="invite-dna-track" role="progressbar" aria-label="Cinema DNA calibration progress" aria-valuemin={0} aria-valuemax={dnaProgress.goal} aria-valuenow={dnaProgress.completed}><span style={{ width: `${dnaProgress.percent}%` }}/></div></div>}<Link href="/swipe" className="secondary-button">{dnaProfile ? "Keep shaping my taste" : dnaProgress.completed > 0 ? "Continue 5-swipe reveal" : "Unlock my Cinema DNA"}<ArrowRight size={17}/></Link><div className="invite-foot"><span>{dnaProfile ? `${dnaProgress.count} films calibrated` : "Takes ~20 seconds"}</span><span>{dnaProfile ? dnaProfile.tone : "No signup needed"}</span></div></aside>
      </div>
      <DiscoveryFilterControls value={filters} onChange={value => { setFilters(value); setShuffle(0); }} count={discovery.matchingCount} fallback={discovery.fallback}/>
      {shelf.length > 0 && <section id="more-your-speed" className="recommendations-section" aria-labelledby="recommendations-title"><div className="section-title"><div><p className="eyebrow">Find your kind of film</p><h2 id="recommendations-title">{discovery.fallback?.startsWith("services") ? "Other films to explore" : filters.mood !== "For you" && !discovery.fallback ? filters.mood : loves.length ? "More your speed" : "A good place to begin"}<span className="section-dot">.</span></h2></div><Link className="text-link" href="/swipe">Shape your taste <SlidersHorizontal size={15}/></Link></div><p className="discovery-shelf-summary">{discovery.fallback ? "No exact matches — these are other released picks, not matches for every filter." : `Your taste, with tonight’s preferences. ${filters.length !== "Any length" ? filters.length + "." : ""}`}</p><div className="movie-shelf">{shelf.map(m => movieCard(m))}</div></section>}
      <PersonalizedShelves shelves={personalizedShelves} renderItem={item => movieCard(item.movie, true, item)}/>
      {rescue?.items.length ? <section id="watchlist-rescue" className="recommendations-section watchlist-rescue-section" aria-labelledby="watchlist-rescue-title">
        <div className="section-title"><div><p className="eyebrow">Already on your list</p><h2 id="watchlist-rescue-title">From your Watchlist tonight<span className="section-dot">.</span></h2></div><Link href="/library" className="text-link">See full watchlist <ArrowRight size={16}/></Link></div>
        <div className="movie-shelf">{rescue.items.map(({ movie, cue, onServices, quickWatch }) => <article className="movie-tile" key={movieKey(movie)}>
          <div className="tile-art"><button className="poster-open" onClick={() => setSelected(movie)} aria-label={`Details for ${movie.title}`}><MovieArt movie={movie}/></button></div>
          <button className="tile-title" onClick={() => setSelected(movie)}>{movie.title}</button>
          <p className="tile-subtitle">{movie.releaseYear && <>{movie.releaseYear} <span>·</span></>}{movie.genres[0] || (movie.mediaType === "TV" ? "Series" : "Film")}</p>
          <p className={`rescue-cue${onServices || quickWatch ? " is-match" : ""}`}>{cue}</p>
          <WatchAvailability movie={movie}/>
        </article>)}</div>
      </section> : <section className="watchlist-strip"><span className="strip-icon"><Bookmark size={24}/></span><div><h3>{saved.length ? "No watchlist films confirmed on your services yet." : "Your “we should watch that” list. Finally, in one place."}</h3><p>{saved.length ? "See everything you’ve saved in your library, regardless of where it’s streaming." : "Tap + on any film. Less remembering, more watching."}</p></div><Link href="/library" className="text-link">My watchlist <ArrowRight size={16}/></Link></section>}
      </>}
      <section className="search-section" aria-labelledby="search-title"><div className="section-title"><div><p className="eyebrow">Something in mind?</p><h2 id="search-title">Find an old love. Or a new one.</h2></div></div><div className="catalog-search"><Search size={20}/><input ref={searchRef} id="find-film" type="search" value={query} onChange={e => {setQuery(e.target.value);setSearchResults([]);}} placeholder={authEnabled ? "Search movies and series…" : "Search the starter collection…"} aria-label="Search movies and series"/>{query && <button aria-label="Clear search" onClick={() => {setQuery("");setSearchResults([]);}}><X size={18}/></button>}</div>{query && <><p className="search-feedback" role="status">{searchState || `${found.length} ${found.length === 1 ? "film" : "films"} found`}{!authEnabled && " · Preview searches the starter collection."}</p><div className="movie-grid">{found.map(m => movieCard(m,false))}</div>{!found.length && !searchState.startsWith("Searching") && <div className="search-empty"><p>Try a title, genre, or a broader phrase. {live ? "Search may be temporarily unavailable." : "This preview covers our handpicked collection, not every film."}</p><button className="text-link" onClick={() => {setQuery("");searchRef.current?.focus();}}>Clear and try again</button><Link className="text-link" href="/swipe">Explore the taste cards <ArrowRight size={15}/></Link></div>}</>}</section>
    </>}
    {initialView === "swipe" && <>
      {sharedListPayload && sharedListToken && <div className="list-swipe-banner" role="status">
        <span>Swiping list: <strong>{sharedListPayload.name}</strong> ({swipeDeck.length} {swipeDeck.length === 1 ? "title" : "titles"})</span>
        <div className="list-swipe-banner-links">
          <Link href={`/lists/s/${sharedListSlugParam && /^[a-z0-9-]+$/.test(sharedListSlugParam) ? sharedListSlugParam : listSlug(sharedListPayload.name)}?d=${sharedListToken}`}>Back to list</Link>
          <Link href="/swipe">All picks →</Link>
        </div>
      </div>}
      {sharedListToken && !sharedListPayload && <div className="list-swipe-banner" role="alert">
        <span>That shared list link looked incomplete, so we loaded your regular swipe deck instead.</span>
        <div className="list-swipe-banner-links"><Link href="/lists">Browse custom lists →</Link></div>
      </div>}
      <div className="together-solo-invite"><span>Picking a film with friends?</span><Link href="/swipe-together">Try Swipe Together →</Link><Link href="/watch-club">Start a Watch Club →</Link></div>
      <TasteDeck catalog={swipeDeck} entries={entries} onAction={swipe} onUndo={undoLast} busy={pending} skipped={sharedListKeys ? skipped.filter(k => sharedListKeys.has(k)) : skipped} onResetSkipped={() => revisitSkipped(sharedListKeys ?? undefined)} canUndo={!!undo.length && !busy} topPicks={allRanked.filter(m => !snoozedKeys.has(movieKey(m))).slice(0,5)} savedKeys={savedKeys} onDetails={setSelected} onSave={movie => { void action(movie,"save"); }} mood={swipeMood} onMoodChange={setSwipeMood} snoozedKeys={snoozedKeys} onSnooze={snooze} onResetSnoozed={bringBackSnoozed}/>
    </>}
    {initialView === "library" && <>
      <div className="page-heading"><div><p className="eyebrow">Your own little cinema</p><h1>Good films. <em>Kept close.</em></h1><p>For a quiet Tuesday. For a big night in. For you.</p></div><Link href="/#find-film" className="secondary-button"><Plus size={17}/>Find a film</Link></div>
      <div className="library-lists-banner"><span>Curate themed movie lists (e.g. “Date Night”) and share them with one link.</span><Link href="/lists">My custom lists <ArrowRight size={15}/></Link></div>
      {!signedIn && <div className="device-notice"><Bookmark size={17}/><p>Saved on this device.{authEnabled ? <> <Link href="/sign-up">Create a free account</Link> to sync your collection.</> : " Your collection stays in this browser."}</p></div>}
      {signedIn && <div className="device-notice"><Bookmark size={17}/><p>Your discovery collection syncs with your account. Historical ratings and progress stay untouched.</p><button className="text-link" disabled={busy} onClick={syncDeviceChoices}>{pending ? "Syncing…" : "Sync device choices"}</button></div>}
      {libraryTab === "Watchlist" && <TonightPlanner entries={mergeTasteEntries(serverEntries,accountTaste,local)} catalog={catalog} storageScope={storageScope} ready={!libraryUnavailable} onDetails={setSelected} pollsEnabled={pollsEnabled} country={streaming.country}/>}
      {libraryTab === "Watchlist" && <WatchlistBracket saved={saved.map(entry => entry.movie)}/>}
      <div className="library-tabs" role="tablist" aria-label="Library status">{["Watchlist","Watched","Loved","Diary"].map(t => <button role="tab" aria-selected={libraryTab === t} key={t} onClick={() => setLibraryTab(t)}>{t}<span>{t === "Diary" ? diaryEntries(entries).length : entries.filter(e => t === "Watchlist" ? e.action === "save" : t === "Loved" ? e.action === "love" : ["love","dislike","seen"].includes(e.action)).length}</span></button>)}</div>
      {libraryTab === "Watchlist" && !libraryUnavailable && <WeekendPlanner entries={entries} catalog={catalog} storageScope={storageScope} onDetails={setSelected}/>}
      {libraryTab === "Watchlist" && urgentToggle(saved.filter(e => urgentByKey.has(movieKey(e.movie))).length)}
      {libraryTab === "Diary" ? <TasteDiary entries={entries} day={rankingDay} storageScope={storageScope} onDetails={setSelected} onLogWatch={setPostWatchMovie}/> : <>
      <div className="movie-grid library-grid">{libraryEntries.map(e => <div key={movieKey(e.movie)}>{movieCard(e.movie,false)}{e.action === "save" && urgentByKey.has(movieKey(e.movie)) && <div className="library-item-urgency"><UrgencyBadges film={urgentByKey.get(movieKey(e.movie))!}/><PrioritizeButton movie={e.movie} pinned={pinnedKey === movieKey(e.movie)} busy={busy} onPrioritize={movie => void prioritize(movie)}/></div>}<div className="library-item-actions">{e.action === "save" ? <button onClick={() => setPostWatchMovie(e.movie)}><Check size={14}/>Seen it? Rate it</button> : <span>{e.watchLog ? e.watchLog.reaction === "loved" ? "Loved" : e.watchLog.reaction === "liked" ? "Liked" : "Meh" : e.action === "love" ? "♥ Loved it" : e.action === "dislike" ? "Not for me" : "Watched"}</span>}{e.watchLog ? <button onClick={() => setPostWatchMovie(e.movie)} aria-label={`Edit log for ${e.movie.title}`}>Edit log</button> : <button disabled={pending} onClick={() => removeChoice(e.movie)} aria-label={`${signedIn ? "Hide" : "Remove"} ${e.movie.title}`}><X size={15}/></button>}</div></div>)}</div>
      {libraryTab === "Watchlist" && urgentOnly && !libraryEntries.length && <div className="empty-state"><Clock3 size={34}/><h2>Nothing on your list is urgent.</h2><p>Open a saved film and add the last day you can watch it, or turn the filter off.</p><button type="button" className="primary-button" onClick={() => setUrgentOnly(false)}>Show my whole watchlist</button></div>}
      {!libraryEntries.length && !(libraryTab === "Watchlist" && urgentOnly) && <div className="empty-state"><Bookmark size={34}/><h2>{libraryTab === "Watchlist" ? "Your next great watch goes here." : "Every film has a story. Start yours."}</h2><p>{libraryTab === "Watchlist" ? "Save something that catches your eye. It’ll be waiting right here." : "Tell us which films you’ve seen to build your collection and find your next favourite."}</p><Link className="primary-button" href={libraryTab === "Watchlist" ? "/" : "/swipe"}>{libraryTab === "Watchlist" ? "Discover a film" : "Rate a few films"}<ArrowRight size={17}/></Link></div>}
      {signedIn && <div className="legacy-links"><Link href="/history">Full library with ratings & series progress <ArrowUpRight size={15}/></Link><Link href="/movie-nights">Plan a movie night <ArrowUpRight size={15}/></Link></div>}
      </>}
    </>}
    {initialView === "taste" && <>
      <Link className="diary-return" href="/library?tab=diary"><span>Your recent watches, ready for their weekly premiere.</span><strong>Your Week in Film →</strong></Link>
      <div className="page-heading"><div><p className="eyebrow">Nobody watches quite like you</p><h1>Your taste. <em>In focus.</em></h1><p>A portrait of what moves you, one film at a time.</p></div><button className="secondary-button" onClick={() => share()}><Share2 size={17}/>Share my taste</button></div>
      <Link className="text-link" href="/import">Import CSV or pick 3 favorites <ArrowRight size={15}/></Link>
      <div className="taste-profile-grid"><section className="taste-profile-card"><span className="taste-orbit"><Heart size={34}/></span><p className="eyebrow">Your cinematic fingerprint</p><h2>{genres.length ? `${genres[0].name} at heart.` : "A story waiting to unfold."}</h2><p>{genres.length ? `With a soft spot for ${genres.slice(1,3).map(g => g.name.toLowerCase()).join(" and ") || "the unexpected"}.` : "Tell us a few films you love. Your taste profile will grow from there."}</p><div className="genre-chips">{genres.slice(0,5).map(g => <span key={g.name}>{g.name}</span>)}</div><div className="taste-stats"><div><strong>{loves.length}</strong><span>films loved</span></div><div><strong>{saved.length}</strong><span>on your watchlist</span></div><div><strong>{genres.length}</strong><span>genres explored</span></div></div><Link className="primary-button" href="/swipe">{loves.length ? "Keep exploring my taste" : "Find my taste"}<ArrowRight size={17}/></Link></section>
      <section className="how-it-works"><p className="eyebrow">No black box. Just good films.</p><h2>Your picks, explained.</h2><div><Heart size={21}/><article><h3>Your favourites lead the way</h3><p>Films you love lift similar genres. “Not for me” helps us lean in a different direction. Skipping a film never means disliking it.</p></article></div><div><Compass size={21}/><article><h3>A little room for the unexpected</h3><p>We mix genres and leave space for discoveries. No made-up match percentages. Every reason comes from a real connection.</p></article></div><div><Bookmark size={21}/><article><h3>Less repetition, more possibility</h3><p>Watched, saved and hidden films leave your recommendations immediately. Your watchlist is always one tap away.</p></article></div><div><Layers3 size={21}/><article><h3>You’re in control</h3><p>{signedIn ? "Your library belongs to your account. New choices are kept on this device if syncing is unavailable." : "Your taste lives in this browser. No account needed to start. Clearing browser data removes this local collection."}</p></article></div></section></div>
      <FilmographyShelf entries={entries} onSelect={setFilmographyPerson}/>
      <section className="diary-return">
        <div><p className="eyebrow">Your taste, ready to travel</p><h2>Cinema Passport</h2><p>{passportLink ? "Share a snapshot of your favourites, stamps and weekly watch streak. Anyone with the link can see the card, but it never includes notes or account details." : "Love a title to turn your favourites, stamps and weekly watch streak into a shareable card."}</p></div>
        <Link className="secondary-button" href={passportLink ?? "/swipe"}><Ticket size={17} aria-hidden="true"/>{passportLink ? "Preview my passport" : "Find favourites"}</Link>
      </section>
      {loves.length > 0 && <section className="recommendations-section"><div className="section-title"><h2>The films that make you, you.</h2><Link href="/swipe" className="text-link">Add more <Plus size={16}/></Link></div><div className="movie-shelf">{loves.map(e => movieCard(e.movie,false))}</div></section>}
      {entries.some(e => e.action === "pass") && <section id="hidden-films" className="hidden-films"><h2>Not right now</h2><p>Hidden from your picks. Changed your mind?</p>{entries.filter(e => e.action === "pass").map(e => <div key={movieKey(e.movie)}><span>{e.movie.title}</span><button className="text-link" disabled={busy} onClick={() => showAgain(e.movie)}>Show again <RotateCcw size={14}/></button></div>)}</section>}
    </>}
    <footer className="discovery-footer"><Link href="/" className="footer-wordmark">watchlog.</Link><p>Life’s too short for a film you don’t love.</p><span>{live ? "Movie data by TMDB" : "Curated starter collection"} · <a href="/data-sources.txt" target="_blank" rel="noopener noreferrer">TMDB data & images · Sources</a></span><ProviderAttribution/><TmdbAttribution/></footer>
    {filmographyPerson && <FilmographyDrawer key={`${filmographyPerson.id}:${filmographyPerson.role}`} person={filmographyPerson} entries={entries} busy={busy} onClose={() => setFilmographyPerson(null)} onDetails={setSelected} onAddRemaining={addRemaining} onUndoAdd={undoAddRemaining}/>}
    {initialView === "discover" && quickPickOpen && <QuickPickDrawer ranked={allRanked} entries={entries} day={rankingDay} onClose={() => setQuickPickOpen(false)} onDetails={movie => { setQuickPickOpen(false); setSelected(movie); }} onSave={movie => action(movie, "save")}/>}
    {selected && <MovieDetailDialog movie={selected} reason={reason(selected)} saved={saved.some(e => movieKey(e.movie) === movieKey(selected))} watchLog={entries.find(e => movieKey(e.movie) === movieKey(selected))?.watchLog} day={rankingDay} onSelect={setSelected} onLog={logWatch} onClose={() => setSelected(null)} onAction={action} onShare={share} onPair={movie => { setSelected(null); setPairingMovie(movie); }} onPerson={person => { setSelected(null); setFilmographyPerson(person); }} today={today} lastDay={leavingDates.find(row => movieKey(row.movie) === movieKey(selected))?.lastDay} onLastDay={entries.some(e => movieKey(e.movie) === movieKey(selected) && ["love","dislike","seen"].includes(e.action)) ? undefined : changeLastDay}/>}
    {pairingMovie && <DoubleFeatureDialog key={movieKey(pairingMovie)} anchor={pairingMovie} catalog={catalog} day={rankingDay} onClose={() => setPairingMovie(null)} onSavePair={async (first, second) => { await action(first, "save"); await action(second, "save"); }}/>}
    {postWatchMovie && <PostWatchSheet key={movieKey(postWatchMovie)} movie={postWatchMovie} watchLog={entries.find(e => movieKey(e.movie) === movieKey(postWatchMovie))?.watchLog}
      catalog={catalog} entries={entries} rankingDay={rankingDay} savedKeys={new Set(saved.map(e => movieKey(e.movie)))} onLog={logWatch}
      onSaveNext={movie => action(movie, "save")} onOpenMovie={movie => { setPostWatchMovie(null); setSelected(movie); }} onClose={() => setPostWatchMovie(null)}/>}
    {sharingTaste && <TasteShareDialog movies={loves.map(entry => entry.movie)} genres={genres.map(genre => genre.name)} onClose={() => setSharingTaste(false)}/>}
    {notice && <div className={initialView === "swipe" ? "toast swipe-toast" : "toast"} role="status"><span>{notice}</span>{undo.length > 0 && <button disabled={busy} onClick={undoLast}><RotateCcw size={14}/>Undo</button>}<button onClick={() => setNotice("")} aria-label="Dismiss notification"><X size={16}/></button></div>}
  </div>;
}
