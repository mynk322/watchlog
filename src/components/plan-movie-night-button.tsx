"use client";

import { useId, useState } from "react";
import { CalendarDays } from "lucide-react";
import { buildMovieNightIcs, movieNightFilename, resolveMovieNightSlot, type MovieNightPreset } from "@/lib/movie-night-calendar";
import { movieShareUrl } from "@/lib/share-links";
import { movieNightCalendar } from "@/lib/tonight-plan";
import type { MediaType } from "@/lib/types";
import "./plan-movie-night.css";

const presets = [["tonight", "Tonight"], ["friday", "Friday"], ["weekend", "Weekend"]] as const;
export interface PinnedMovieNight { id: string; startsAt: string }

export function PlanMovieNightButton({ title, tmdbId, mediaType, runtime, watchUrl, sharePath, pinned }: {
  title: string; tmdbId: number; mediaType: MediaType; runtime: number | null; watchUrl: string;
  sharePath?: string; pinned?: PinnedMovieNight;
}) {
  const label = useId();
  const [status, setStatus] = useState("");

  function download(preset?: MovieNightPreset) {
    try {
      const movie = { title, tmdbId, mediaType, runtime };
      const origin = window.location.origin;
      const appUrl = sharePath ? new URL(sharePath, origin).href : movieShareUrl(movie, origin);
      const now = new Date();
      const ics = preset ? buildMovieNightIcs({ movie, startsAt: resolveMovieNightSlot(preset, now), appUrl, watchUrl, now })
        : pinned ? movieNightCalendar(pinned, movie, appUrl, now, watchUrl) : null;
      if (!ics) return;
      const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = movieNightFilename(title);
      document.body.append(link);
      try { link.click(); }
      finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
      setStatus("Calendar file downloaded. Open it in your calendar to add the reminder.");
    } catch {
      setStatus("Couldn’t create the calendar file. Please try again.");
    }
  }

  return <div className="movie-night-calendar" role="group" aria-labelledby={label}>
    <p id={label} className="movie-night-calendar-label"><CalendarDays size={16} aria-hidden="true"/>Plan Movie Night</p>
    <div className="movie-night-presets">
      {presets.map(([preset, name]) => <button className="secondary-button" type="button" key={preset} onClick={() => download(preset)}>{name}</button>)}
      {pinned && <button type="button" className="secondary-button" onClick={() => download()}>Add pinned time</button>}
    </div>
    <p className="movie-night-calendar-status" role="status">{status}</p>
  </div>;
}
