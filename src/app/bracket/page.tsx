import type { Metadata } from "next";
import { BracketGame } from "@/components/watchlist-bracket";
import { PendingLink as Link } from "@/components/pending-link";
import { bracketPreview, previewMetadata } from "@/lib/share-preview";
import { readBracketLink } from "@/lib/watchlist-bracket";

type Props = { searchParams: Promise<{ b?: string | string[]; w?: string | string[] }> };
const single = (value: string | string[] | undefined) => typeof value === "string" ? value : null;

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { b, w } = await searchParams;
  const preview = bracketPreview(single(b), single(w));
  return preview ? previewMetadata(preview) : {
    title: "Watchlist Bracket Showdown",
    description: "Play a friend’s movie bracket and find tonight’s pick. No signup needed.",
    robots: { index: false },
  };
}

export default async function BracketPage({ searchParams }: Props) {
  const { b, w } = await searchParams;
  const link = readBracketLink(single(b), single(w));
  return <div className="discovery-workspace bracket-page">
    <Link href="/library#watchlist-bracket-title" className="text-link">‹ Back to my watchlist</Link>
    <section className="bracket-panel" aria-labelledby="shared-bracket-title">
      <div className="bracket-intro"><div>
        <p className="eyebrow">{link?.winner ? "A friend’s winner card" : "Movie night challenge"}</p>
        <h1 id="shared-bracket-title">Watchlist Bracket Showdown</h1>
        {!link && <p>{b ? "This bracket link is incomplete or invalid." : "Start a new bracket from your watchlist."}</p>}
        {link && !link.winner && <p>Same films, your picks. Which one would you watch tonight?</p>}
      </div></div>
      {link && <BracketGame key={`${link.token}:${link.winnerIndex}`} films={link.films} token={link.token} initialWinner={link.winner}/>}
      {!link && <div className="bracket-actions"><Link className="primary-button" href="/library#watchlist-bracket-title">Start my bracket</Link></div>}
    </section>
  </div>;
}
