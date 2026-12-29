"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { ArrowUpRight, Share2 } from "lucide-react";
import { getDailyDrop, getDailyDropServer, subscribeDailyDrop } from "@/lib/daily-drop";
import { weekInFilm } from "@/lib/week-in-film";
import type { DiscoveryMovie, TasteEntry } from "@/lib/discovery-types";
import { MovieArt } from "./movie-art";
import { TasteShareDialog } from "./taste-share-dialog";

export function WeekInFilm({ entries, day, storageScope, onDetails }: { entries: TasteEntry[]; day: string; storageScope?: string; onDetails: (movie: DiscoveryMovie) => void }) {
  const store = useMemo(() => ({ subscribe: (callback: () => void) => subscribeDailyDrop(callback, storageScope), snapshot: () => getDailyDrop(storageScope) }), [storageScope]);
  const drop = useSyncExternalStore(store.subscribe, store.snapshot, getDailyDropServer);
  const week = weekInFilm(entries, day, drop?.days);
  const [sharing, setSharing] = useState(false);
  return <section className="week-in-film" aria-labelledby="week-title">
    <div className="week-heading"><p className="eyebrow">The weekly edit</p><span>{week.range}</span></div>
    <h3 id="week-title">Your Week <em>in Film.</em></h3>
    <p className="week-archetype">{week.archetype}</p>
    <p className="week-reason">{week.reason}</p>
    <div className="week-numbers">
      <div><strong>{String(week.count).padStart(2, "0")}</strong><span>{week.count === 1 ? "film logged" : "films logged"}</span></div>
      <div><strong>{week.rhythm}</strong><span>Daily edit visits. Miss a day? Milestones stay.</span></div>
      <div><strong>{week.watchRhythm}</strong><span>One film a week. Miss a week? Your best stays.</span></div>
    </div>
    {week.top ? <button className="week-top-pick" onClick={() => onDetails(week.top!)}><span className="week-poster"><MovieArt movie={week.top}/></span><span><small>{week.pickLabel}</small><strong>{week.top.title}</strong><span>{week.top.releaseYear}</span></span><ArrowUpRight size={18}/></button> : <Link className="week-empty-link" href="/#find-film">Find a film for your next chapter <ArrowUpRight size={17}/></Link>}
    <button className="primary-button week-share-button" onClick={() => setSharing(true)}><Share2 size={17}/>{week.count ? "Share my week" : "Preview my week"}</button>
    <p className="week-footnote">Film recap: last 7 days, UTC. Loved, Liked and Meh count; skips don’t. Top pick: your strongest reaction, then most recent watch. The discovery streak counts daily edit visits. The watch streak counts weeks with a logged film (Monday–Sunday, UTC).</p>
    {sharing && <TasteShareDialog movies={week.top ? [week.top] : []} genres={week.genres} week={week} onClose={() => setSharing(false)}/>}
  </section>;
}
