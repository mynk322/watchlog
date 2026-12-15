"use client";

import { useCallback, useState } from "react";
import { Film } from "lucide-react";
import type { DiscoveryMovie } from "@/lib/discovery-types";

export function MovieArt(props: { movie: DiscoveryMovie; backdrop?: boolean; eager?: boolean }) {
  return <Artwork key={`${props.movie.tmdbId}:${props.movie.mediaType}:${props.backdrop}:${props.movie.posterUrl}:${props.movie.backdropUrl}`} {...props}/>;
}

function Artwork({ movie, backdrop = false, eager = false }: { movie: DiscoveryMovie; backdrop?: boolean; eager?: boolean }) {
  const [failed, setFailed] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const url = backdrop ? movie.backdropUrl ?? movie.posterUrl : movie.posterUrl;
  const active = url && !failed.includes(url) ? url : movie.posterUrl && !failed.includes(movie.posterUrl) ? movie.posterUrl : null;
  const revealCachedImage = useCallback((image: HTMLImageElement | null) => {
    // A warm-cache image can finish before hydration attaches its load/error handlers.
    if (!image?.complete || !active) return;
    if (image.naturalWidth > 0) setLoaded(true);
    else setFailed(all => all.includes(active) ? all : [...all, active]);
  }, [active]);
  if (!active) return <div className="art-fallback"><Film size={32}/><span>Artwork unavailable</span></div>;
  // eslint-disable-next-line @next/next/no-img-element -- native images allow a graceful offline/artwork fallback
  return <><img key={active} ref={revealCachedImage} className={loaded ? "art-loaded" : "art-loading"} src={active} alt={backdrop ? "" : `${movie.title} poster`} loading={eager ? "eager" : "lazy"} draggable={false} onLoad={() => setLoaded(true)} onError={() => {setLoaded(false);setFailed(all => [...all,active]);}}/>{!loaded && <span className="art-spinner" role="status" aria-label="Loading artwork"/>}</>;
}
