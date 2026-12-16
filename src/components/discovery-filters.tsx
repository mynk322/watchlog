"use client";

import { Sparkles } from "lucide-react";
import { DEFAULT_DISCOVERY_FILTERS, DISCOVERY_LENGTHS, DISCOVERY_MOODS, type DiscoveryFilters, type DiscoveryFallback } from "@/lib/discovery-filters";
import "./discovery-filters.css";

export function DiscoveryFilterControls({ value, onChange, count, fallback }: {
  value: DiscoveryFilters; onChange: (value: DiscoveryFilters) => void; count: number; fallback: DiscoveryFallback;
}) {
  const active = Object.entries(value).some(([key, item]) => item !== DEFAULT_DISCOVERY_FILTERS[key as keyof DiscoveryFilters]);
  return <section className="discovery-filters" aria-labelledby="discovery-filters-title">
    <div className="discovery-filters-heading"><div><p className="eyebrow"><Sparkles size={13}/> Make it a night for you</p><h2 id="discovery-filters-title">What’s the mood?</h2></div>{active && <button type="button" className="text-link" onClick={() => onChange(DEFAULT_DISCOVERY_FILTERS)}>Reset picks</button>}</div>
    <div className="discovery-chip-group" role="group" aria-label="Filter by mood">{DISCOVERY_MOODS.map(mood => <button type="button" key={mood} aria-pressed={value.mood === mood} onClick={() => onChange({ ...value, mood: value.mood === mood ? "For you" : mood })}>{mood}</button>)}</div>
    <div className="discovery-chip-group" role="group" aria-label="Filter by running time">{DISCOVERY_LENGTHS.map(length => <button type="button" key={length} aria-pressed={value.length === length} onClick={() => onChange({ ...value, length: value.length === length ? "Any length" : length })}>{length}</button>)}</div>
    <div className="discovery-live-tuning"><span className="discovery-tuning-label">Lean a little</span><div className="discovery-chip-group" role="group" aria-label="Tune popularity">{([['gems', 'More hidden gems'], ['mainstream', 'More mainstream']] as const).map(([reach, label]) => <button type="button" key={reach} aria-pressed={value.reach === reach} onClick={() => onChange({ ...value, reach: value.reach === reach ? "balanced" : reach })}>{label}</button>)}</div><div className="discovery-chip-group" role="group" aria-label="Tune tone">{([['lighter', 'Lighter'], ['darker', 'Darker']] as const).map(([tone, label]) => <button type="button" key={tone} aria-pressed={value.tone === tone} onClick={() => onChange({ ...value, tone: value.tone === tone ? "any" : tone })}>{label}</button>)}</div></div>
    <p className="discovery-filter-status" role="status" aria-live="polite" aria-atomic="true">{fallback === "services-and-filters" ? "No confirmed streams or exact mood and time matches. Showing other released films instead; your settings haven’t changed." : fallback === "services" ? "No confirmed streams on your services yet. Here are other released films to explore; your service settings haven’t changed." : fallback === "filters" ? "No exact mood and time matches. Showing your other released picks instead; try another mood or reset picks." : `${count} released ${count === 1 ? "film" : "films"}${value.mood !== "For you" ? ` · ${value.mood}` : ""}${value.length !== "Any length" ? ` · ${value.length.toLowerCase()}` : ""}${value.reach === "gems" ? " · Less popular first" : value.reach === "mainstream" ? " · More popular first" : ""}${value.tone !== "any" ? ` · ${value.tone === "lighter" ? "Lighter" : "Darker"} stories first` : ""}.`}</p>
    <p className="discovery-filter-hint">Just for right now. Your taste stays yours. Gems are well-rated films with lower TMDB popularity; tone follows genres.</p>
  </section>;
}
