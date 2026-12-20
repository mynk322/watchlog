import type { Metadata } from "next";
import { SwipeTogetherRoom } from "@/components/swipe-together-room";
import { pollsConfigured } from "@/lib/app-mode";
import { isRoomId } from "@/lib/swipe-room";

export const metadata: Metadata = {
  title: "Swipe Together room · Watchlog",
  description: "Same films. Your own phone. Two likes make a movie night. No signup needed.",
  robots: { index: false, follow: false }, referrer: "no-referrer",
};
export default async function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SwipeTogetherRoom key={id} id={id} enabled={pollsConfigured()} valid={isRoomId(id)} />;
}
