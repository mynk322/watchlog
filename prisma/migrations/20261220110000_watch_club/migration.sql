CREATE TYPE "WatchClubReactionKind" AS ENUM ('LOVED', 'LIKED', 'MEH');

CREATE TABLE "WatchClub" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "deleteTokenHash" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WatchClub_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WatchClubMember" (
    "clubId" TEXT NOT NULL,
    "memberHash" CHAR(64) NOT NULL,
    "displayName" VARCHAR(30) NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WatchClubMember_pkey" PRIMARY KEY ("clubId", "memberHash")
);

CREATE TABLE "WatchClubFilm" (
    "clubId" TEXT NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "posterUrl" VARCHAR(500),
    "releaseYear" INTEGER,
    "rating" DOUBLE PRECISION,
    "genres" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "addedByHash" CHAR(64) NOT NULL,
    "addedByName" VARCHAR(30) NOT NULL,
    "watchedAt" TIMESTAMP(3),
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WatchClubFilm_pkey" PRIMARY KEY ("clubId", "tmdbId")
);

CREATE TABLE "WatchClubReaction" (
    "clubId" TEXT NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "memberHash" CHAR(64) NOT NULL,
    "kind" "WatchClubReactionKind" NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WatchClubReaction_pkey" PRIMARY KEY ("clubId", "tmdbId", "memberHash")
);

CREATE INDEX "WatchClub_expiresAt_idx" ON "WatchClub"("expiresAt");
CREATE INDEX "WatchClubFilm_clubId_addedAt_idx" ON "WatchClubFilm"("clubId", "addedAt");

ALTER TABLE "WatchClubMember" ADD CONSTRAINT "WatchClubMember_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "WatchClub"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WatchClubFilm" ADD CONSTRAINT "WatchClubFilm_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "WatchClub"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WatchClubReaction" ADD CONSTRAINT "WatchClubReaction_clubId_tmdbId_fkey" FOREIGN KEY ("clubId", "tmdbId") REFERENCES "WatchClubFilm"("clubId", "tmdbId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WatchClubReaction" ADD CONSTRAINT "WatchClubReaction_clubId_memberHash_fkey" FOREIGN KEY ("clubId", "memberHash") REFERENCES "WatchClubMember"("clubId", "memberHash") ON DELETE CASCADE ON UPDATE CASCADE;
