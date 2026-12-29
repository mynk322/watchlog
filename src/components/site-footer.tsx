import Link from "next/link";
import { CookiePreferencesButton } from "./cookie-preferences-button";

export function SiteFooter() {
  return (
    <footer className="border-t border-border px-5 pt-5 pb-5 text-sm text-muted max-[680px]:pb-[calc(5rem+env(safe-area-inset-bottom))]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <nav className="flex flex-wrap gap-x-5 gap-y-2" aria-label="Site information">
          <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">Privacy &amp; cookies</Link>
          <CookiePreferencesButton />
        </nav>
        <p>Film data from <a href="https://www.themoviedb.org/" className="underline underline-offset-4 hover:text-foreground">TMDB</a>. Not endorsed or certified by TMDB.</p>
      </div>
    </footer>
  );
}
