import type { Metadata } from "next";
import { CreateSwipeRoom } from "@/components/create-swipe-room";
import { pollsConfigured } from "@/lib/app-mode";

export const metadata: Metadata = {
  title: "Swipe Together · Watchlog",
  description: "Find a movie you both want to watch. Share a room, swipe on your own phones, and meet your match. No signup.",
};
export default function SwipeTogetherPage() {
  return <CreateSwipeRoom enabled={pollsConfigured()} />;
}
