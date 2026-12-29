import type { Metadata } from "next";
import Link from "next/link";
import { getImageProps } from "next/image";
import { ArrowRight, CalendarDays, Clapperboard, Flame, Globe2, Ticket } from "lucide-react";
import { MovieArt } from "@/components/movie-art";
import { PassportShareActions } from "@/components/passport-share-actions";
import { decodeCinemaPassport, PASSPORT_PATH, PASSPORT_STAMPS } from "@/lib/cinema-passport";
import { movieKey, type DiscoveryMovie } from "@/lib/discovery-types";
import { tasteBlendUrl } from "@/lib/taste-blend";
import "./passport.css";

type Props = { searchParams: Promise<{ d?: string | string[] }> };
const stampIcons = [CalendarDays, Globe2, Clapperboard];

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { d } = await searchParams;
  const passport = typeof d === "string" ? decodeCinemaPassport(d) : null;
  const title = "Cinema Passport · Watchlog";
  const description = passport
    ? `Favourite picks: ${passport.picks.map(pick => pick.title).join(" · ")}. Compare your taste on Watchlog, no signup needed.`
    : "Share your favourite films and compare your taste with a friend.";
  const link = passport ? `${PASSPORT_PATH}?d=${d}` : PASSPORT_PATH;
  const images = [{ url: passport ? `${PASSPORT_PATH}/og?d=${d}` : `${PASSPORT_PATH}/og`, width: 1200, height: 630, type: "image/png", alt: "Watchlog Cinema Passport" }];
  return {
    title, description, referrer: "no-referrer", robots: { index: false, follow: false },
    alternates: { canonical: link },
    openGraph: { type: "website", siteName: "Watchlog", title, description, url: link, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

function PassportArt({ movie }: { movie: DiscoveryMovie }) {
  const poster = movie.posterUrl
    ? getImageProps({ src: movie.posterUrl, alt: "", width: 256, height: 384 }).props.src
    : null;
  return <MovieArt movie={{ ...movie, posterUrl: poster }}/>;
}

export default async function CinemaPassportPage({ searchParams }: Props) {
  const { d } = await searchParams;
  const passport = typeof d === "string" ? decodeCinemaPassport(d) : null;
  if (!passport || typeof d !== "string") return <section className="passport-page passport-empty">
    <Ticket aria-hidden="true" size={36}/>
    <p className="eyebrow">Watchlog · Taste profile</p>
    <h1>This passport link is incomplete.</h1>
    <p>Ask your friend for a fresh link, or make a Cinema Passport of your own.</p>
    <Link className="primary-button" href="/taste">Open My taste <ArrowRight size={17} aria-hidden="true"/></Link>
  </section>;

  const blend = new URL(tasteBlendUrl(passport.picks));
  return <div className="passport-page">
    <article className="passport-sheet" aria-labelledby="passport-title">
      <header className="passport-header">
        <div><p className="eyebrow"><Ticket size={17} aria-hidden="true"/> Watchlog · Taste profile</p>
          <h1 id="passport-title">Cinema <em>Passport.</em></h1>
          <p>Favourite stories, places and filmmakers, all on one card.</p>
        </div>
        <div className="passport-streak"><Flame size={22} aria-hidden="true"/><div><strong>{passport.streak} {passport.streak === 1 ? "week" : "weeks"}</strong><span>Weekly watch streak</span></div></div>
      </header>

      <section className="passport-picks" aria-labelledby="passport-picks">
        <p className="eyebrow">01 / The watchlist</p>
        <h2 id="passport-picks">Top {passport.picks.length} {passport.picks.length === 1 ? "pick" : "picks"}</h2>
        <ol>{passport.picks.map((movie, i) => <li key={movieKey(movie)}>
          <div className="passport-poster"><PassportArt movie={movie}/><span aria-hidden="true">{String(i + 1).padStart(2, "0")}</span></div>
          <strong>{movie.title}</strong>
          {movie.releaseYear && <small>{movie.releaseYear}</small>}
        </li>)}</ol>
      </section>

      <section className="passport-stamps" aria-labelledby="passport-stamps">
        <p className="eyebrow">02 / Places in film</p>
        <h2 id="passport-stamps">Passport stamps</h2>
        <dl>{PASSPORT_STAMPS.map((label, i) => {
          const Icon = stampIcons[i];
          return <div key={label}><dt><Icon size={17} aria-hidden="true"/>{label}</dt><dd>{passport.stamps[i] ?? "Not enough data yet"}</dd></div>;
        })}</dl>
      </section>
    </article>
    <section className="passport-compare">
      <div><h2>How close are your tastes?</h2><p>Five quick swipes. Movie-night picks for both of you. No signup.</p></div>
      <Link className="primary-button" href={blend.pathname + blend.hash}>Compare Your Taste with Mine <ArrowRight size={17} aria-hidden="true"/></Link>
    </section>
    <footer className="passport-footer">
      <PassportShareActions token={d}/>
      <Link className="text-link" href="/taste">Make your own passport <ArrowRight size={16} aria-hidden="true"/></Link>
    </footer>
  </div>;
}
