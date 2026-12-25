import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { authConfigured } from "@/lib/app-mode";
import { STARTER_CATALOG } from "@/lib/starter-catalog";
import { parseTasteEntry } from "@/lib/discovery-validation";
import { movieKey, type TasteEntry } from "@/lib/discovery-types";
import { filmEntry } from "@/lib/roulette";
import { MovieNightRoulette } from "@/components/movie-night-roulette";

export const metadata: Metadata = {
  title: "Movie night spin wheel · Watchlog",
  description: "Can’t agree on a film? Put the contenders on the wheel and let it break the tie.",
};

export default async function RoulettePage() {
  const { userId } = authConfigured() ? await auth() : { userId: null };
  let account: TasteEntry[] = [];
  if (userId && process.env.DATABASE_URL) {
    try {
      const { prisma } = await import("@/lib/prisma");
      const [titles, signals] = await Promise.all([
        prisma.title.findMany({ where: { userId, status: "WATCHLIST" }, orderBy: { addedAt: "desc" } }),
        prisma.tasteSignal.findMany({ where: { userId }, orderBy: { updatedAt: "desc" } }),
      ]);
      const saved = titles.map(t => parseTasteEntry({ movie: { ...t, releaseDate: null }, action: "save", updatedAt: "" }));
      const choices = signals.map(s => parseTasteEntry({ movie: s.movie, action: s.action, watchLog: s.watchLog, updatedAt: s.updatedAt.toISOString() }));
      // A newer choice (say, seen) replaces the historical watchlist row.
      const merged = new Map([...saved, ...choices].filter((e): e is TasteEntry => e !== null).map(e => [movieKey(e.movie), e]));
      account = [...merged.values()];
    } catch { /* The wheel still works with this device's choices and typed titles. */ }
  }
  return <MovieNightRoulette key={userId ?? "guest"} catalog={STARTER_CATALOG.map(filmEntry)} account={account} storageScope={userId ?? undefined} />;
}
