import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { CinemaWrapped } from "@/components/cinema-wrapped";
import { authConfigured } from "@/lib/app-mode";
import { discoveryDay } from "@/lib/discovery-day";
import { libraryTasteEntries, mergeTasteEntries } from "@/lib/discovery-store";
import { parseTasteEntry } from "@/lib/discovery-validation";
import type { TasteEntry } from "@/lib/discovery-types";
import type { DirectorCreditDTO } from "@/lib/types";
import { previewMetadata, wrappedPreview } from "@/lib/share-preview";
import { decodeWrappedToken, withKnownRuntimes, type WrappedDirectors } from "@/lib/wrapped";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ story?: string | string[] }> };
const storyToken = async (searchParams: Props["searchParams"]) => {
  const { story } = await searchParams;
  return typeof story === "string" ? story : undefined;
};

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return previewMetadata(wrappedPreview(await storyToken(searchParams)));
}

export default async function WrappedPage({ searchParams }: Props) {
  const token = await storyToken(searchParams);
  const shared = decodeWrappedToken(token);
  const { userId } = authConfigured() ? await auth() : { userId: null };
  let account: TasteEntry[] = [];
  let unavailable = false;
  const directors: WrappedDirectors = {};
  if (userId && !shared) {
    try {
      if (!process.env.DATABASE_URL) throw new Error("No account storage.");
      const { prisma } = await import("@/lib/prisma");
      const titles = await prisma.title.findMany({ where: { userId }, orderBy: { addedAt: "desc" } });
      const signals = await prisma.tasteSignal.findMany({ where: { userId } });
      for (const t of titles) {
        const credits = (t.directors as unknown as DirectorCreditDTO[] | null) ?? [];
        // Stored credits keep at most two directors, so a pair may be incomplete and is looked up again.
        if (t.mediaType === "MOVIE" && credits.length === 1) directors[t.tmdbId] = credits.map(person => person.name);
      }
      const library = titles.map(t => ({ ...t, releaseDate: t.releaseDate?.toISOString().slice(0, 10) ?? null, overview: t.overview ?? "", voteAverage: t.voteAverage ?? 0 }));
      const choices = signals.map(s => parseTasteEntry({ movie: s.movie, action: s.action, watchLog: s.watchLog, updatedAt: s.updatedAt.toISOString() })).filter((e): e is TasteEntry => e !== null);
      const libraryEntries = libraryTasteEntries(library);
      account = withKnownRuntimes(mergeTasteEntries(libraryEntries, choices, []), libraryEntries);
    } catch { unavailable = true; }
  }
  return <CinemaWrapped key={userId ?? "guest"} shared={shared} brokenLink={!!token && !shared} initialDay={discoveryDay().day} account={account} accountDirectors={directors} accountUnavailable={unavailable} storageScope={userId ?? undefined}/>;
}
