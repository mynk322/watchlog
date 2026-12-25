import type { Metadata } from "next";
import { WatchClubRoom } from "@/components/watch-club-room";
import { authConfigured, watchClubsConfigured } from "@/lib/app-mode";
import { isClubId } from "@/lib/watch-club";

export const metadata: Metadata = {
  title: "Watch Club room · Watchlog",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function WatchClubRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const enabled = watchClubsConfigured();
  return <WatchClubRoom key={id} id={id} enabled={enabled} valid={isClubId(id)}
    searchEnabled={enabled && authConfigured() && Boolean(process.env.TMDB_API_KEY)} />;
}
