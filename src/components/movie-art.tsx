"use client";

import { useState } from "react";
import { Film } from "lucide-react";
import type { DiscoveryMovie } from "@/lib/discovery-types";

export function MovieArt({ movie, backdrop = false, eager = false }: { movie: DiscoveryMovie; backdrop?: boolean; eager?: boolean }) {
  const [failed, setFailed] = useState(false);
  const url = backdrop ? movie.backdropUrl ?? movie.posterUrl : movie.posterUrl;
  if (!url || failed) return <div className="art-fallback"><Film size={32}/><span>{movie.title}</span></div>;
  // eslint-disable-next-line @next/next/no-img-element -- native images allow a graceful offline/artwork fallback
  return <img src={url} alt={backdrop ? "" : `${movie.title} poster`} loading={eager ? "eager" : "lazy"} draggable={false} onError={() => setFailed(true)} />;
}
