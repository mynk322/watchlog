"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronDown, ExternalLink, Tv } from "lucide-react";
import Image from "next/image";
import { movieKey, type DiscoveryMovie } from "@/lib/discovery-types";
import { loadProviderItems, providerRetryDelay } from "@/lib/provider-lookup";
import { DEFAULT_STREAMING, getStreamingPreferences, saveStreamingPreferences, subscribeStreaming, validStreamingPreferences, type StreamingPreferences } from "@/lib/streaming-preferences";
import { WATCH_COUNTRIES, collapseProviderVariants, isWatchCountry, matchesServices, providerMatchesServices, searchWatchServices, type WatchAvailability, type WatchProvider } from "@/lib/watch-providers";
import { PlanMovieNightButton, type PinnedMovieNight } from "./plan-movie-night-button";
import "./streaming.css";

const EMPTY: Record<string, WatchAvailability> = {};
export const STREAMING_PICKER_ID = "streaming-service-picker";
const UNAVAILABLE: WatchAvailability = { status: "unavailable", link: null, subscription: [], free: [], ads: [], rent: [], buy: [] };
interface StreamingContextValue {
  preferences: StreamingPreferences;
  change: (value: StreamingPreferences) => void;
  availability: Record<string, WatchAvailability>;
  services: WatchProvider[];
  hasSavedServices: boolean;
  status: "loading" | "available" | "unavailable";
  storageNotice: string;
  load: (movies: DiscoveryMovie[], signal?: AbortSignal) => Promise<void>;
  retry: () => void;
  retryQueued: boolean;
}
const StreamingContext = createContext<StreamingContextValue | null>(null);
export const useStreaming = () => {
  const context = useContext(StreamingContext);
  if (!context) throw new Error("StreamingProvider is required");
  return context;
};

export function StreamingProvider({ catalog, scope, children }: { catalog: DiscoveryMovie[]; scope?: string; children: ReactNode }) {
  const store = useMemo(() => ({ subscribe: (callback: () => void) => subscribeStreaming(callback, scope), snapshot: () => getStreamingPreferences(scope) }), [scope]);
  const saved = useSyncExternalStore(store.subscribe, store.snapshot, () => DEFAULT_STREAMING);
  const { country } = saved;
  const [regions, setRegions] = useState<Record<string, Record<string, WatchAvailability>>>({});
  const [serviceLists, setServiceLists] = useState<Record<string, { services: WatchProvider[]; status: "available" | "unavailable" }>>({});
  const list = serviceLists[country];
  const preferences = useMemo(() => validStreamingPreferences(saved, list?.services ?? []), [saved, list]);
  const [storageNotice, setStorageNotice] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const [retryQueued, setRetryQueued] = useState(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const requested = useRef(new Set<string>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; clearTimeout(retryTimer.current); retryTimer.current = undefined; };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/discovery/providers?country=${country}`, { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error(); return response.json(); })
      .catch(() => ({ services: [], status: "unavailable" as const }))
      .then(data => { if (!controller.signal.aborted) setServiceLists(previous => ({ ...previous, [country]: data })); });
    return () => controller.abort();
  }, [country, retryCount]);

  const load = useCallback(async (movies: DiscoveryMovie[], signal?: AbortSignal) => {
    const keys = [...new Set(movies.map(movieKey))];
    for (let i = 0; i < keys.length; i += 20) {
      if (!mounted.current || signal?.aborted) return;
      const batch = keys.slice(i, i + 20).filter(key => !requested.current.has(`${retryCount}:${country}:${key}`));
      if (!batch.length) continue;
      for (const key of batch) requested.current.add(`${retryCount}:${country}:${key}`);
      const data = await loadProviderItems(country, batch);
      const items = Object.fromEntries(batch.map(key => [key, data[key] ?? UNAVAILABLE]));
      if (mounted.current) setRegions(previous => ({ ...previous, [country]: { ...previous[country], ...items } }));
    }
  }, [country, retryCount]);
  // Without a preference, only visible films fetch availability. With a preference,
  // progressively check the full candidate pool so lower-ranked matches can surface too.
  const hasServices = preferences.services.length > 0;
  useEffect(() => {
    if (!hasServices) return;
    const controller = new AbortController();
    void load(catalog, controller.signal);
    return () => controller.abort();
  }, [catalog, hasServices, load]);
  function change(value: StreamingPreferences) {
    const persisted = saveStreamingPreferences(value, scope);
    setStorageNotice(persisted ? "" : "Browser storage is unavailable. These preferences will last until you leave this page.");
  }
  function runRetry() {
    const delay = providerRetryDelay();
    if (delay) {
      setRetryQueued(true);
      retryTimer.current = setTimeout(runRetry, delay);
      return;
    }
    retryTimer.current = undefined;
    setRetryQueued(false);
    setRetryCount(value => value + 1);
  }
  function retry() {
    if (retryTimer.current === undefined) runRetry();
  }
  return <StreamingContext value={{ preferences, change, availability: regions[country] ?? EMPTY, services: list?.services ?? [], hasSavedServices: saved.services.length > 0, status: list?.status ?? "loading", storageNotice, load, retry, retryQueued }}>{children}</StreamingContext>;
}

export function StreamingControls({ onChange }: { onChange?: () => void }) {
  const { preferences, change: persist, services, status, availability, retry, retryQueued, storageNotice } = useStreaming();
  function change(value: StreamingPreferences) { persist(value); onChange?.(); }
  const [search, setSearch] = useState("");
  const matchingServices = searchWatchServices(services, search);
  const selected = preferences.services;
  const failed = status === "unavailable" || Object.values(availability).some(item => item.status === "unavailable");
  return <section className="streaming-controls" aria-labelledby="streaming-title">
    <div className="streaming-heading"><div><p className="eyebrow"><Tv size={13}/> Watch what works for you</p><h2 id="streaming-title">Your night. Your services.</h2></div><label>Watching in<select value={preferences.country} onChange={event => {
      if (isWatchCountry(event.target.value)) { change({ country: event.target.value, services: [], only: false }); setSearch(""); }
    }}>{Object.entries(WATCH_COUNTRIES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label></div>
    <details id={STREAMING_PICKER_ID} className="streaming-picker"><summary><span>{selected.length ? `${selected.length} ${selected.length === 1 ? "service" : "services"} selected` : "Pick your streaming services"}</span><ChevronDown size={16}/></summary>
      <p>Pick your subscription services. Rentals and purchases don’t count as included.</p>
      {status === "loading" && <p role="status">Loading services…</p>}
      {status === "available" && <><input type="search" aria-label="Find a streaming service" placeholder="Find Netflix, Prime Video…" value={search} onChange={event => setSearch(event.target.value)}/><div className="streaming-options" role="group" aria-label="Your streaming services">{matchingServices.map(provider => <button key={provider.id} type="button" aria-pressed={selected.includes(provider.id)} onClick={() => change({ ...preferences, services: selected.includes(provider.id) ? selected.filter(id => id !== provider.id) : [...selected, provider.id] })}>{provider.name}</button>)}</div>{!matchingServices.length && <p>No services found. Try another name or country.</p>}</>}
      <p>Preferences stay in this browser{preferences.country === "IN" ? ". India is the default country" : ""}. Changing country clears your service selection.</p>
    </details>
    {selected.length > 0 && <div className="streaming-selection"><label><input type="checkbox" checked={preferences.only} onChange={event => change({ ...preferences, only: event.target.checked })}/>Only my services</label><button type="button" onClick={() => change({ ...preferences, services: [], only: false })}>Clear services</button><p role="status">{preferences.only ? "Showing confirmed streams on your services only." : "Your services first; other picks stay below."}</p></div>}
    {failed && <p className="streaming-status" role="status">Availability is temporarily unavailable. {selected.length ? "Some matches may be missing." : "You can still explore and save films."} <button type="button" onClick={retry} disabled={retryQueued}>Retry</button>{retryQueued && " Waiting to retry…"}</p>}
    {storageNotice && <p role="status" className="streaming-status">{storageNotice}</p>}
    <ProviderAttribution/>
  </section>;
}

export function ProviderAttribution() {
  return <p className="streaming-attribution">Availability by <a href="https://www.justwatch.com/" target="_blank" rel="noopener noreferrer">JustWatch</a> via <a href="https://www.themoviedb.org/" target="_blank" rel="noopener noreferrer">TMDB</a>. Offers may change.</p>;
}

export function TmdbAttribution() {
  return <div className="tmdb-attribution"><a href="https://www.themoviedb.org/" target="_blank" rel="noopener noreferrer"><Image src="/tmdb-logo.svg" width={92} height={12} alt="TMDB"/></a><p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p></div>;
}

const watchOffersUrl = (movie: DiscoveryMovie, country: StreamingPreferences["country"], item?: WatchAvailability) =>
  item?.link ?? `https://www.themoviedb.org/${movie.mediaType === "TV" ? "tv" : "movie"}/${movie.tmdbId}/watch?locale=${country}`;

export function StreamingMovieNightButton({ movie, pinned }: { movie: DiscoveryMovie; pinned?: PinnedMovieNight }) {
  const { preferences, availability, load } = useStreaming();
  const key = movieKey(movie);
  useEffect(() => { void load([movie]); }, [movie, load]);
  return <PlanMovieNightButton key={key} title={movie.title} tmdbId={movie.tmdbId} mediaType={movie.mediaType} runtime={movie.runtime}
    watchUrl={watchOffersUrl(movie, preferences.country, availability[key])} pinned={pinned}/>;
}

export function WatchAvailability({ movie, detailed = false }: { movie: DiscoveryMovie; detailed?: boolean }) {
  const { preferences, availability, services, load, retry, retryQueued } = useStreaming();
  const key = movieKey(movie);
  useEffect(() => { void load([movie]); }, [movie, load]);
  const item = availability[key];
  const countryName = WATCH_COUNTRIES[preferences.country];
  const watchUrl = watchOffersUrl(movie, preferences.country, item);
  const groups = item ? [
    { label: "Subscription", providers: item.subscription }, { label: "Free", providers: item.free }, { label: "With ads", providers: item.ads },
    ...(detailed ? [{ label: "Rent", providers: item.rent }, { label: "Buy", providers: item.buy }] : []),
  ].filter(group => group.providers.length) : [];
  // Cards show confirmed offers only; keep unavailable/retry messaging in details.
  if (!detailed && (!item || item.status !== "available" || !groups.length)) return null;
  return <div className={`watch-availability${detailed ? " watch-availability-detail" : ""}`}>
    {detailed && <h3>Where to watch in {countryName}</h3>}
    {!item ? <p>Checking streams in {countryName}…</p> : item.status === "unavailable" ? <p>Streaming availability unavailable.</p> : groups.length ? <>{groups.map(group => <p key={group.label}><span>{group.label}</span> {collapseProviderVariants(group.providers).map(provider => <a className={providerMatchesServices(provider, preferences.services, services) ? "provider-match" : undefined} key={provider.id} href={watchUrl} target="_blank" rel="noopener noreferrer">{provider.name}</a>)}</p>)}</> : <p>{item.rent.length || item.buy.length ? "Rent / buy only" : "No streams listed"} in {countryName}.</p>}
    {!detailed && matchesServices(item, preferences.services, services) && <p className="streaming-match">On your services</p>}
    {detailed && <>{item?.status === "unavailable" && <><button className="text-link" type="button" onClick={retry} disabled={retryQueued}>Retry availability</button><p role="status">{retryQueued && "Waiting to retry availability…"}</p></>}<a className="watch-link" href={watchUrl} target="_blank" rel="noopener noreferrer">Check offers in {countryName} <ExternalLink size={15}/></a><ProviderAttribution/></>}
  </div>;
}
