import type { Metadata } from "next";
import { CreateWatchClub } from "@/components/create-watch-club";
import { watchClubsConfigured } from "@/lib/app-mode";

export const metadata: Metadata = {
  title: "Watch Club · Watchlog",
  description: "One watchlist for 2–6 friends. Share picks, react together, and decide what to watch next.",
};

export default function WatchClubPage() {
  return <CreateWatchClub enabled={watchClubsConfigured()} />;
}
