import { useMemo, type ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { movieKey, type DiscoveryMovie } from "@/lib/discovery-types";
import { freshOnServicesPicks, freshReleaseCandidates } from "@/lib/fresh-on-services";
import { STREAMING_PICKER_ID, useStreaming } from "./streaming-provider";

function openServicePicker() {
  const picker = document.getElementById(STREAMING_PICKER_ID);
  if (!(picker instanceof HTMLDetailsElement)) return;
  picker.open = true;
  picker.querySelector("summary")?.focus({ preventScroll: true });
  picker.scrollIntoView({ block: "center" });
}

export function FreshOnServices({ ranked, day, renderCard }: {
  ranked: DiscoveryMovie[]; day: string; renderCard: (movie: DiscoveryMovie) => ReactNode;
}) {
  const { preferences, availability, services, hasSavedServices, status } = useStreaming();
  const selected = preferences.services;
  const candidates = useMemo(() => selected.length ? freshReleaseCandidates(ranked, day) : [], [selected, ranked, day]);
  const picks = useMemo(() => freshOnServicesPicks(ranked, day, availability, selected, services), [ranked, day, availability, selected, services]);
  const needsServices = !(selected.length || (status !== "available" && hasSavedServices));
  const loading = status === "loading" || candidates.some(movie => !availability[movieKey(movie)]);
  const failed = status === "unavailable" || candidates.some(movie => availability[movieKey(movie)]?.status === "unavailable");
  return <section className="fresh-services" aria-labelledby="fresh-services-title">
    <div className="section-title"><div><p className="eyebrow">Recent releases, ready to stream</p><h2 id="fresh-services-title">Fresh on your services<span className="section-dot" aria-hidden="true">.</span></h2></div>
      {needsServices && <button className="secondary-button" type="button" aria-controls={STREAMING_PICKER_ID} onClick={openServicePicker}>Pick services <ArrowUpRight size={15}/></button>}
    </div>
    {needsServices ? <p className="discovery-shelf-summary">Pick the services you use to see recent films that match your taste.</p>
      : picks.length ? <div className="movie-shelf">{picks.map(movie => renderCard(movie))}</div>
      : <p className="discovery-shelf-summary" role="status">{loading ? "Checking recent releases on your services…" : failed ? "We couldn’t confirm streaming availability for recent releases. Check back soon." : "No confirmed recent releases on your selected services right now."}</p>}
  </section>;
}
