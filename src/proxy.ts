import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest, type NextFetchEvent } from "next/server";
import { authConfigured } from "@/lib/app-mode";

const isPublicRoute = createRouteMatcher([
  "/", // the home page is a public, browsable landing when logged out
  "/swipe",
  "/taste",
  "/import",
  "/taste/blend",
  "/double-feature",
  "/taste/passport",
  "/taste/passport/og",
  "/library",
  "/privacy",
  "/roulette",
  "/roulette/opengraph-image",
  "/wrapped",
  "/bracket",
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/api/cron/refresh",
  "/api/admin/claim-legacy-titles",
  "/api/admin/migrate-user",
  "/opengraph-image",
  "/share/preview",
  "/t/(.*)/opengraph-image",
  // Generated metadata icons have no file extension, so the matcher below doesn't exclude them —
  // list them here or a logged-out tab/PWA can't load the app icon.
  "/icon",
  "/apple-icon",
  // Shareable, read-only pages a logged-out visitor can land on. `:handle`/`:id` match a single
  // segment only, so social sub-pages (/u/[handle]/followers, /following) and all write APIs stay
  // protected — the follower graph is other people's identities, not public.
  "/t/:id",
  "/u/:handle",
  "/lists",
  "/lists/s/:slug",
  "/lists/:id",
  "/list",
  // Logged-out visitors can browse: search TMDB, view the people directory. These are read-only
  // (adding to a watchlist still happens client-side via the ghost store until sign-in).
  "/people",
  "/api/search",
  "/api/discovery/providers",
  "/api/discovery/runtime",
  "/api/discovery/day",
  "/api/discovery/filmography",
  "/api/discovery/fresh",
  "/api/discovery/directors",
  "/api/discovery/details",
]);

const isPollRoute = createRouteMatcher([
  "/movie-night-poll/:id", "/api/movie-night-polls", "/api/movie-night-polls/:id",
  "/swipe-together", "/swipe-together/:id", "/api/swipe-rooms", "/api/swipe-rooms/:id",
  "/watch-club", "/watch-club/:id", "/api/watch-clubs", "/api/watch-clubs/:id",
]);

const publicVersusRoutes = ["/versus", "/versus/opengraph-image"];
const isVersusRoute = createRouteMatcher(publicVersusRoutes);

const authenticatedProxy = clerkMiddleware(async (auth, req) => {
  if (!isPublicRoute(req) && !isPollRoute(req) && !isVersusRoute(req)) {
    await auth.protect();
  }
});

export default function proxy(req: NextRequest, event: NextFetchEvent) {
  // Old guest bookmarks now have a real successor, including the safe legacy import.
  if (req.nextUrl.pathname === "/list") return NextResponse.redirect(new URL("/library", req.url));
  if (authConfigured()) return authenticatedProxy(req, event);
  if (publicVersusRoutes.includes(req.nextUrl.pathname)) return NextResponse.next();
  if (isPollRoute(req)) return NextResponse.next();
  // Configuration-free preview is discovery only, never account data or write APIs.
  const publicPreview = ["/", "/swipe", "/taste", "/taste/blend", "/taste/passport", "/taste/passport/og", "/double-feature", "/library", "/privacy", "/wrapped", "/bracket", "/roulette", "/roulette/opengraph-image", "/lists", "/icon", "/apple-icon", "/manifest.webmanifest", "/opengraph-image", "/share/preview", "/api/discovery/day", "/api/discovery/runtime", "/api/discovery/filmography", "/api/discovery/fresh", "/api/discovery/details", "/api/discovery/directors"];
  if (publicPreview.includes(req.nextUrl.pathname) || req.nextUrl.pathname === "/api/discovery/providers" || req.nextUrl.pathname.startsWith("/lists/") ||
    /^\/t\/tmdb-(movie|tv)-\d+(\/opengraph-image)?$/.test(req.nextUrl.pathname)) return NextResponse.next();
  if (req.nextUrl.pathname === "/import") return NextResponse.next();
  if (req.nextUrl.pathname === "/api/search" && req.nextUrl.searchParams.get("import") === "1" && process.env.TMDB_API_KEY) return NextResponse.next();
  if (req.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ error: "Account services are not configured in this preview." }, { status: 503 });
  return NextResponse.redirect(new URL("/?preview=account", req.url));
}

export const config = {
  matcher: ["/((?!_next|.*\\..*).*)", "/(api|trpc)(.*)"],
};
