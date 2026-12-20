import type { Metadata } from "next";
import { MovieNightPoll } from "@/components/movie-night-poll";
import { pollsConfigured } from "@/lib/app-mode";
import { isPollId } from "@/lib/movie-night-poll";

export const metadata: Metadata = {
  title: "Movie Night Poll · Watchlog",
  description: "Choose what to watch together. Vote for or veto a film, no signup needed.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PollPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MovieNightPoll key={id} id={id} enabled={pollsConfigured()} valid={isPollId(id)} />;
}
