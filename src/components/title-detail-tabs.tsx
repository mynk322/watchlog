"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import type { TitleExtras } from "@/lib/title-page";

const tabs = ["Cast", "Crew", "Details", "Genres"] as const;
const initialCastCount = 15;
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

type Props = {
  cast: TitleExtras["cast"];
  crew: TitleExtras["crew"];
  details: Pick<TitleExtras, "originalTitle" | "studios" | "countries" | "languages" | "releaseDate" | "budget" | "revenue" | "status" | "imdbId">;
  runtime: string | null;
  genres: string[];
  mediaType: "MOVIE" | "TV";
  tmdbId: number;
};

export function TitleDetailTabs({ cast, crew, details, runtime, genres, mediaType, tmdbId }: Props) {
  const [active, setActive] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const date = details.releaseDate ? new Date(details.releaseDate) : null;
  const rows = [
    ["Original title", details.originalTitle],
    ["Studios", details.studios.join(", ")],
    ["Countries", details.countries.join(", ")],
    ["Languages", details.languages.join(", ")],
    [mediaType === "TV" ? "First aired" : "Release date", date && !Number.isNaN(date.getTime()) ? dateFormat.format(date) : null],
    ["Runtime", runtime],
    ["Budget", details.budget && details.budget > 0 ? dollars.format(details.budget) : null],
    ["Revenue", details.revenue && details.revenue > 0 ? dollars.format(details.revenue) : null],
    ["Status", details.status],
  ];
  const imdbId = details.imdbId && /^tt\d+$/.test(details.imdbId) ? details.imdbId : null;

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case "ArrowRight": next = (index + 1) % tabs.length; break;
      case "ArrowLeft": next = (index + tabs.length - 1) % tabs.length; break;
      case "Home": next = 0; break;
      case "End": next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    setActive(next);
    buttons.current[next]?.focus();
  }

  const panels = [
    cast.length ? (
      <>
        <ul className="title-detail-chips">
          {(expanded ? cast : cast.slice(0, initialCastCount)).map(({ id, name, character }) => (
            <li key={id} className="title-detail-chip" title={character || undefined}>
              {name}
              {character && <span className="text-xs text-muted"> · {character}</span>}
            </li>
          ))}
        </ul>
        {cast.length > initialCastCount && <button type="button" className="mt-4 text-sm font-semibold text-accent hover:underline"
          aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Show less" : `Show all ${cast.length}`}
        </button>}
      </>
    ) : <p className="text-sm text-muted">Cast information is unavailable.</p>,
    crew.length ? (
      <dl className="title-detail-data">
        {crew.map(({ role, people }) => (
          <div key={role}>
            <dt>{role}</dt>
            <dd><ul className="title-detail-chips">{people.map(({ id, name }) => <li key={id} className="title-detail-chip">{name}</li>)}</ul></dd>
          </div>
        ))}
      </dl>
    ) : <p className="text-sm text-muted">Crew information is unavailable.</p>,
    <dl key="details" className="title-detail-data">
      {rows.map(([label, value]) => value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      <div>
        <dt>External links</dt>
        <dd className="flex flex-wrap gap-3">
          <a className="text-accent hover:underline" href={`https://www.themoviedb.org/${mediaType === "TV" ? "tv" : "movie"}/${tmdbId}`}
            target="_blank" rel="noreferrer">TMDB</a>
          {imdbId && <a className="text-accent hover:underline" href={`https://www.imdb.com/title/${imdbId}/`}
            target="_blank" rel="noreferrer">IMDb</a>}
        </dd>
      </div>
    </dl>,
    <dl key="genres" className="title-detail-data">
      {genres.length > 0 && (
        <div>
          <dt>Genres</dt>
          <dd><ul className="title-detail-chips">{genres.map((genre) => <li key={genre} className="title-detail-chip">{genre}</li>)}</ul></dd>
        </div>
      )}
      <div><dt>Format</dt><dd>{mediaType === "TV" ? "TV series" : "Feature film"}</dd></div>
    </dl>,
  ];

  return (
    <section aria-label="Title information">
      <div className="title-detail-tablist" role="tablist" aria-label="Title information">
        {tabs.map((tab, index) => (
          <button key={tab} type="button" role="tab" id={`${id}-tab-${index}`} aria-controls={`${id}-panel-${index}`}
            tabIndex={index === active ? 0 : -1} aria-selected={index === active}
            ref={(element) => { buttons.current[index] = element; }}
            onClick={() => setActive(index)} onKeyDown={(event) => moveTab(event, index)}>{tab}</button>
        ))}
      </div>
      {panels.map((panel, index) => (
        <div key={tabs[index]} className="pt-4" role="tabpanel" id={`${id}-panel-${index}`}
          aria-labelledby={`${id}-tab-${index}`} hidden={active !== index} tabIndex={0}>{panel}</div>
      ))}
    </section>
  );
}
