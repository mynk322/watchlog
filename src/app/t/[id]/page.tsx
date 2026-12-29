import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { cache } from "react";
import { ArrowUpRight, Film, Tv } from "lucide-react";
import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/prisma";
import { StarRating } from "@/components/star-rating";
import { AdBanner } from "@/components/ad-banner";
import { ShareButton } from "@/components/share-button";
import { ReviewSection } from "@/components/review-section";
import { TitleDetailTabs } from "@/components/title-detail-tabs";
import { PublicReviewList } from "@/components/public-review-list";
import { FeaturesCarousel } from "@/components/features-carousel";
import { AddToWatchlistButton } from "@/components/add-to-watchlist-button";
import { FavoriteButton } from "@/components/favorite-button";
import { AddToListMenu } from "@/components/add-to-list-menu";
import { RecommendButton } from "@/components/recommend-button";
import { PlanMovieNightButton } from "@/components/plan-movie-night-button";
import { authConfigured } from "@/lib/app-mode";
import { getAdBanners } from "@/lib/ad-banners";
import { getReviewsForTitle } from "@/lib/reviews";
import { getPublicTitleReviews } from "@/lib/public-title";
import { isFavorited } from "@/lib/favorites";
import { formatRuntime } from "@/lib/utils";
import { googleSearchUrl } from "@/lib/tmdb-shared";
import { getTitleExtras, resolveBaseTitle } from "@/lib/title-page";
import type { CastMemberDTO, DirectorCreditDTO } from "@/lib/types";
import "@/components/title-detail.css";

export const dynamic = "force-dynamic";

const resolveTitle = cache((id: string) => resolveBaseTitle(id, { database: !!process.env.DATABASE_URL, tmdb: !!process.env.TMDB_API_KEY }));

/** The current user's own row for this title, if they've added it — source of their rating/status. */
async function getViewerTitle(tmdbId: number, mediaType: "MOVIE" | "TV", userId: string) {
  return prisma.title.findUnique({
    where: { tmdbId_mediaType_userId: { tmdbId, mediaType, userId } },
  });
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const title = await resolveTitle(id);
  if (!title) return {};
  return {
    title: `${title.title} — Watchlog`,
    description: title.overview ?? undefined,
  };
}

export default async function TitlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const accounts = authConfigured();
  const [title, { userId }] = await Promise.all([resolveTitle(id), accounts && process.env.DATABASE_URL ? auth() : { userId: null }]);
  if (!title) notFound();

  const [viewerTitle, { cast: liveCast, crew: liveCrew, creators, tagline, voteAverage, voteCount: liveVoteCount, runtime: liveRuntime, ...details }] = await Promise.all([
    userId ? getViewerTitle(title.tmdbId, title.mediaType, userId) : null,
    title.extras ?? getTitleExtras(title.tmdbId, title.mediaType, { tmdb: !!process.env.TMDB_API_KEY }),
  ]);
  // Only titles the viewer has added can be favorited.
  const favorited = userId && viewerTitle ? await isFavorited(userId, title.tmdbId, title.mediaType) : false;
  const href = title.watchUrl || googleSearchUrl(title.title, title.releaseYear);
  const isTV = title.mediaType === "TV";
  const runtimeMinutes = title.runtime ?? liveRuntime;
  const runtime = formatRuntime(runtimeMinutes);
  const ads = getAdBanners();
  const legacyCredits = (title.directors as DirectorCreditDTO[] | null) ?? [];
  const livePrimaryCredits = isTV ? creators : liveCrew.find(({ role }) => role === "Director")?.people ?? [];
  const creditedPeople = livePrimaryCredits.length ? livePrimaryCredits : legacyCredits;
  const primaryCredit = isTV ? "Creator" : "Director";
  const crew = liveCrew.some(({ role }) => role === primaryCredit) || !creditedPeople.length
    ? liveCrew
    : [{ role: primaryCredit, people: creditedPeople.map(({ id, name }) => ({ id, name })) }, ...liveCrew];
  const cast = liveCast.length ? liveCast : (title.topCast as CastMemberDTO[] | null) ?? [];
  const voteCount = voteAverage !== null ? liveVoteCount : 0;
  const average = voteCount > 0 ? voteAverage : title.voteAverage;
  const score = average !== null && average > 0 ? average : null;
  const viewerRating = viewerTitle?.status === "WATCHED" ? viewerTitle.rating : null;

  return (
    <div className={`title-detail ${title.backdropUrl ? "title-detail--with-backdrop" : ""}`}>
      {title.backdropUrl && (
        <div className="title-detail-hero" aria-hidden="true">
          <Image src={title.backdropUrl} alt="" fill preload sizes="100vw" className="object-cover object-[center_33%]" />
        </div>
      )}

      <div className="relative mx-auto max-w-6xl px-4 pb-24 sm:px-6">
        <div className="title-detail-grid">
          <header className="title-detail-heading">
            <p className="title-detail-kicker">{isTV ? "TV series" : "Film"}</p>
            <h1 className="title-detail-name">{title.title}</h1>
            {(title.releaseYear || creditedPeople.length > 0) && <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-muted">
              {title.releaseYear && <span>{title.releaseYear}</span>}
              {creditedPeople.length > 0 && (
                <span>{isTV ? "Created by" : "Directed by"}{" "}
                  <span className="font-medium text-foreground">{creditedPeople.map(({ name }) => name).join(", ")}</span>
                </span>
              )}
            </p>}
          </header>

          <div className="title-detail-left">
            <div className="title-detail-poster">
              {title.posterUrl ? (
                <Image src={title.posterUrl} alt={`${title.title} poster`} fill sizes="(min-width: 768px) 224px, 128px" className="object-cover" loading="eager" />
              ) : (
                <div className="grid h-full place-items-center text-muted" aria-hidden="true">
                  {isTV ? <Tv size={32} /> : <Film size={32} />}
                </div>
              )}
            </div>
            <div className="title-detail-left-info">
              <dl className="title-detail-stats">
                <div><dt>TMDB</dt><dd>{score?.toFixed(1) ?? "—"}</dd></div>
                <div><dt>Runtime</dt><dd>{runtime ?? "—"}</dd></div>
                <div><dt>Year</dt><dd>{title.releaseYear ?? "—"}</dd></div>
              </dl>
              <section className="title-detail-card">
                <h2 className="title-detail-kicker">Where to watch</h2>
                <a href={href} target="_blank" rel="noreferrer"
                  className="mt-2 flex items-center justify-between gap-2 text-sm font-medium hover:underline">
                  {title.watchUrl ? "Watch options" : "Search for streaming"} <ArrowUpRight size={15} aria-hidden="true" />
                </a>
              </section>
            </div>
            <AdBanner slot="rectangle" ad={ads.rectangle} />
          </div>

          <div className="title-detail-right">
            <section className="title-detail-card">
              <h2 className="title-detail-kicker">Actions</h2>
              <div className="title-detail-actions">
                <a href={href} target="_blank" rel="noreferrer"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-accent px-4 text-sm font-semibold text-accent-foreground hover:opacity-90">
                  Watch <ArrowUpRight size={14} aria-hidden="true" />
                </a>
                {accounts && !viewerTitle && (
                  <AddToWatchlistButton tmdbId={title.tmdbId} mediaType={title.mediaType} title={title.title} posterUrl={title.posterUrl} />
                )}
                {viewerTitle && (
                  <FavoriteButton tmdbId={title.tmdbId} mediaType={title.mediaType} initialFavorited={favorited} />
                )}
                {userId && <AddToListMenu tmdbId={title.tmdbId} mediaType={title.mediaType} />}
                {userId && <RecommendButton tmdbId={title.tmdbId} mediaType={title.mediaType} title={title.title} />}
                <ShareButton url={`/t/${title.id}`} title={title.title}
                  text={viewerRating ? `I watched ${title.title} — ${viewerRating}★` : `Check out ${title.title}`} />
              </div>
              {!isTV && (
                <PlanMovieNightButton title={title.title} tmdbId={title.tmdbId} mediaType={title.mediaType}
                  runtime={runtimeMinutes} watchUrl={href} sharePath={`/t/${title.id}`} />
              )}
            </section>
            <section className="title-detail-card">
              <h2 className="title-detail-kicker">Ratings</h2>
              {score !== null ? (
                <div className="mt-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-2xl font-semibold tabular-nums">{(score / 2).toFixed(1)}</span>
                    <StarRating value={Number((score / 2).toFixed(1))} readOnly variant="surface" size={15} />
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {score.toFixed(1)}/10 on TMDB
                    {voteCount > 0 && ` · ${voteCount.toLocaleString("en-US")} ${voteCount === 1 ? "vote" : "votes"}`}
                  </p>
                </div>
              ) : <p className="mt-2 text-sm text-muted">No TMDB rating yet.</p>}
              {!!viewerRating && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                  <span className="text-xs text-muted">Your rating</span>
                  <StarRating value={viewerRating} readOnly variant="surface" size={15} />
                </div>
              )}
            </section>
          </div>

          <div className="title-detail-story">
            {(tagline || title.overview) && (
              <div className="space-y-3">
                {tagline && <p className="title-detail-kicker">{tagline}</p>}
                {title.overview && <p className="whitespace-pre-line leading-relaxed text-foreground/85">{title.overview}</p>}
              </div>
            )}
            <TitleDetailTabs cast={cast} crew={crew} details={details} runtime={runtime}
              genres={title.genres} mediaType={title.mediaType} tmdbId={title.tmdbId} />
            <AdBanner slot="inline" ad={ads.inline} />
            {accounts && process.env.DATABASE_URL && (
              userId ? (
                <ReviewSection tmdbId={title.tmdbId} mediaType={title.mediaType}
                  initialReviews={await getReviewsForTitle(title.tmdbId, title.mediaType, userId)} ratingHint={viewerRating} />
              ) : <PublicReviews tmdbId={title.tmdbId} mediaType={title.mediaType} titleName={title.title} />
            )}
          </div>
        </div>
        <AdBanner slot="leaderboard" ad={ads.leaderboard} />
      </div>
    </div>
  );
}

/** The logged-out review experience: read-only reviews (authors, ratings, likes, comments), a
 *  features carousel, and a sign-up CTA. */
async function PublicReviews({
  tmdbId,
  mediaType,
  titleName,
}: {
  tmdbId: number;
  mediaType: "MOVIE" | "TV";
  titleName: string;
}) {
  const reviews = await getPublicTitleReviews(tmdbId, mediaType);

  return (
    <div className="grid gap-8">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-bold text-foreground">Reviews</h2>
          <Link href="/sign-in" className="text-xs font-medium text-accent hover:underline">
            Sign in to like or comment
          </Link>
        </div>
        <PublicReviewList reviews={reviews} />
      </div>
      <aside className="flex flex-col gap-4">
        <div className="rounded-2xl border border-border bg-gradient-to-b from-accent/10 to-transparent p-6">
          <h2 className="text-lg font-bold text-foreground">Keep your own Watchlog</h2>
          <p className="mt-1 text-sm text-muted">
            Sign up to add <span className="text-foreground">{titleName}</span> to your watchlist, rate it, and write
            your own review.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/sign-up"
              className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground transition-opacity hover:opacity-90"
            >
              Sign up free
            </Link>
            <Link
              href="/sign-in"
              className="rounded-full border border-border bg-surface px-5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-elevated"
            >
              Sign in
            </Link>
          </div>
        </div>
        <FeaturesCarousel />
      </aside>
    </div>
  );
}
