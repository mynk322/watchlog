CREATE TYPE "MovieNightPollVoteChoice" AS ENUM ('UPVOTE', 'VETO');

CREATE TABLE "MovieNightPoll" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(60),
    "country" VARCHAR(2) NOT NULL,
    "deleteTokenHash" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MovieNightPoll_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MovieNightPollCandidate" (
    "pollId" TEXT NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "watchUrl" VARCHAR(500) NOT NULL,
    CONSTRAINT "MovieNightPollCandidate_pkey" PRIMARY KEY ("pollId", "tmdbId")
);

CREATE TABLE "MovieNightPollVote" (
    "pollId" TEXT NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "voterHash" CHAR(64) NOT NULL,
    "choice" "MovieNightPollVoteChoice" NOT NULL,
    CONSTRAINT "MovieNightPollVote_pkey" PRIMARY KEY ("pollId", "tmdbId", "voterHash")
);

CREATE INDEX "MovieNightPoll_expiresAt_idx" ON "MovieNightPoll"("expiresAt");
CREATE UNIQUE INDEX "MovieNightPollCandidate_pollId_position_key" ON "MovieNightPollCandidate"("pollId", "position");

ALTER TABLE "MovieNightPollCandidate" ADD CONSTRAINT "MovieNightPollCandidate_pollId_fkey"
    FOREIGN KEY ("pollId") REFERENCES "MovieNightPoll"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MovieNightPollVote" ADD CONSTRAINT "MovieNightPollVote_pollId_tmdbId_fkey"
    FOREIGN KEY ("pollId", "tmdbId") REFERENCES "MovieNightPollCandidate"("pollId", "tmdbId") ON DELETE CASCADE ON UPDATE CASCADE;
