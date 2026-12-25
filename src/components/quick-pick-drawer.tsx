import { useEffect, useRef, useState } from "react";
import { Bookmark, Check, ExternalLink, X } from "lucide-react";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import { buildQuickPicks, type QuickPickCompany, type QuickPickOptions, type QuickPickRuntime } from "@/lib/quick-pick";
import { MovieArt } from "./movie-art";
import { MovieMeta } from "./movie-detail-dialog";
import { useStreaming, WatchAvailability } from "./streaming-provider";
import "./quick-pick-drawer.css";

const RUNTIMES: [QuickPickRuntime, string][] = [["short", "<95m"], ["medium", "~2h"], ["epic", "Epic"]];
const COMPANIES: [QuickPickCompany, string][] = [["solo", "Solo"], ["date", "Date"], ["friends", "Friends"], ["family", "Family"]];

type Props = {
  ranked: DiscoveryMovie[];
  entries: TasteEntry[];
  day: string;
  onClose: () => void;
  onDetails: (movie: DiscoveryMovie) => void;
  onSave: (movie: DiscoveryMovie) => Promise<boolean>;
};

export function QuickPickDrawer({ ranked, entries, day, onClose, onDetails, onSave }: Props) {
  const { preferences, availability, services } = useStreaming();
  const [sessionRanked] = useState(ranked);
  const [options, setOptions] = useState<QuickPickOptions>({ runtime: "medium", company: "solo", onMyServicesOnly: preferences.only });
  const [saving, setSaving] = useState<string | null>(null);
  const [saveError, setSaveError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const { picks, fallbackNotice } = buildQuickPicks(sessionRanked, entries, day, options, availability, preferences.services, services);
  const saved = new Set(entries.filter(entry => entry.action === "save").map(entry => movieKey(entry.movie)));

  useEffect(() => {
    const el = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    el?.showModal();
    closeButton.current?.focus();
    document.body.style.overflow = "hidden";
    return () => {
      el?.close();
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);

  async function save(movie: DiscoveryMovie) {
    setSaving(movieKey(movie));
    setSaveError("");
    try {
      if (!await onSave(movie)) setSaveError(`Couldn’t save ${movie.title}. Check your Watchlist or try again.`);
    } finally {
      setSaving(null);
    }
  }

  return <dialog ref={dialog} className="quick-pick-drawer" id="quick-pick-drawer" aria-labelledby="quick-pick-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="quick-pick-panel">
      <header className="quick-pick-heading">
        <div><p className="eyebrow">Your movie night, sorted</p><h2 id="quick-pick-title">Tonight in 30 Seconds</h2><p>Set the time and the company. We’ll narrow it down.</p></div>
        <button ref={closeButton} type="button" className="icon-button" onClick={onClose} aria-label="Close quick picks"><X size={20}/></button>
      </header>
      <div className="quick-pick-controls">
        <fieldset>
          <legend>How much time?</legend>
          <div className="quick-pick-pills">{RUNTIMES.map(([runtime, label]) =>
            <button key={runtime} type="button" aria-pressed={options.runtime === runtime} onClick={() => setOptions(current => ({ ...current, runtime }))}>{label}</button>)}</div>
        </fieldset>
        <fieldset>
          <legend>Watching with</legend>
          <div className="quick-pick-pills">{COMPANIES.map(([company, label]) =>
            <button key={company} type="button" aria-pressed={options.company === company} onClick={() => setOptions(current => ({ ...current, company }))}>{label}</button>)}</div>
        </fieldset>
        <button type="button" className="quick-pick-switch" role="switch" aria-checked={options.onMyServicesOnly}
          aria-describedby={!preferences.services.length ? "quick-pick-service-hint" : undefined}
          onClick={() => setOptions(current => ({ ...current, onMyServicesOnly: !current.onMyServicesOnly }))}>
          <span aria-hidden="true"/>On my services only
        </button>
        {!preferences.services.length && <p id="quick-pick-service-hint" className="quick-pick-note">{fallbackNotice ?? "No services selected yet. Add them in Discover."}</p>}
        {preferences.services.length > 0 && fallbackNotice && <p className="quick-pick-note" role="status">{fallbackNotice}</p>}
      </div>
      {!picks.length && <p className="quick-pick-note" role="status">No films fit this combination. Try another runtime or group.</p>}
      {saveError && <p className="quick-pick-note" role="status">{saveError}</p>}
      <ol className="quick-pick-list">
        {picks.map(({ movie, explanation, trailerUrl }, index) => {
          const key = movieKey(movie);
          const isSaved = saved.has(key);
          return <li key={key} className="quick-pick-card">
            <button type="button" className="quick-pick-poster" aria-label={`View details for ${movie.title}`} onClick={() => onDetails(movie)}>
              <MovieArt movie={movie}/><span className="quick-pick-rank" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
            </button>
            <div className="quick-pick-copy">
              <h3><button type="button" onClick={() => onDetails(movie)}>{movie.title}</button></h3>
              <MovieMeta movie={movie}/>
              <p>{explanation}</p>
              <WatchAvailability movie={movie}/>
              <div className="quick-pick-card-actions">
                <a className="secondary-button" href={trailerUrl} target="_blank" rel="noopener noreferrer">Trailer <ExternalLink size={13}/></a>
                <button type="button" className="secondary-button" aria-disabled={isSaved || saving !== null}
                  onClick={() => { if (!isSaved && saving === null) void save(movie); }}>
                  {isSaved ? <Check size={14}/> : <Bookmark size={14}/>} {isSaved ? "Saved" : saving === key ? "Saving…" : "Save"}
                </button>
              </div>
            </div>
          </li>;
        })}
      </ol>
    </div>
  </dialog>;
}
