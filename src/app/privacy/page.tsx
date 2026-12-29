import type { Metadata } from "next";
import { CookiePreferencesButton } from "@/components/cookie-preferences-button";

export const metadata: Metadata = {
  title: "Privacy & cookies | Watchlog",
  description: "How Watchlog handles guest and account data, browser storage, and advertising preferences.",
};

export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-8 px-5 py-10 sm:px-8 sm:py-14">
      <header className="space-y-3">
        <p className="eyebrow">Watchlog</p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Privacy &amp; cookies</h1>
        <p className="leading-relaxed text-muted">What stays on your device, what an account syncs, and how to control advertising on Watchlog.</p>
      </header>
      <section className="space-y-2 leading-relaxed text-muted">
        <h2 className="text-lg font-semibold text-foreground">Using Watchlog as a guest</h2>
        <p>Watchlog uses browser storage to remember your guest watchlist, taste choices, lists, and preferences. This data stays in this browser unless you sign in and sync it or choose to share it. Clearing Watchlog’s site data removes your local choices and resets your ad preference.</p>
      </section>
      <section className="space-y-2 leading-relaxed text-muted">
        <h2 className="text-lg font-semibold text-foreground">Optional accounts</h2>
        <p>If you create an account, Clerk handles sign-in and uses essential cookies to keep you signed in. Watchlog stores account features such as your synced watchlist, taste choices, and settings. Public profile information and content you publish or share can be seen by others.</p>
      </section>
      <section className="space-y-2 leading-relaxed text-muted">
        <h2 className="text-lg font-semibold text-foreground">Film and TV data</h2>
        <p>Watchlog uses the <a href="https://www.themoviedb.org/" className="underline underline-offset-2 hover:text-foreground">TMDB</a> API for film and TV data and artwork, but is not endorsed or certified by TMDB. Artwork may be loaded from TMDB.</p>
      </section>
      <section className="space-y-2 leading-relaxed text-muted">
        <h2 className="text-lg font-semibold text-foreground">Advertising and third-party cookies</h2>
        <p>When Google AdSense is enabled and you accept ads, Google and its advertising partners may use cookies, web beacons, IP addresses, and similar technologies to serve and measure ads. This can include personalized ads based on previous visits to Watchlog or other sites. Choosing Essential only keeps Watchlog’s AdSense integration off without disabling essential storage for your preferences or sign-in.</p>
        <p>Read <a href="https://policies.google.com/technologies/partner-sites" className="underline underline-offset-2 hover:text-foreground">how Google uses data from sites that use its services</a>, manage personalization in <a href="https://adssettings.google.com/" className="underline underline-offset-2 hover:text-foreground">Google Ads Settings</a>, or visit <a href="https://optout.aboutads.info/" className="underline underline-offset-2 hover:text-foreground">AboutAds</a> for participating companies’ opt-outs.</p>
        <p>Change your choice any time using the button below or the footer. To remove existing third-party cookies, use your browser’s cookie settings.</p>
        <p className="pt-1 font-medium text-foreground"><CookiePreferencesButton /></p>
      </section>
    </article>
  );
}
