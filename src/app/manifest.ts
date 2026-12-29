import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Watchlog",
    short_name: "Watchlog",
    description:
      "Your taste, your watchlist, and three fresh movie picks every day.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#101113",
    theme_color: "#101113",
    categories: ["entertainment", "lifestyle"],
    shortcuts: [
      { name: "Daily Picks", url: "/" },
      { name: "Swipe", url: "/swipe" },
      { name: "Watchlist", url: "/library" },
    ],
    icons: [
      { src: "/icons/watchlog-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/watchlog-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/watchlog-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
