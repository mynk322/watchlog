-- Additive only: existing Title rows, ratings and TV progress are untouched.
CREATE TABLE "TasteSignal" (
    "userId" TEXT NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "mediaType" "MediaType" NOT NULL,
    "action" TEXT NOT NULL,
    "movie" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TasteSignal_pkey" PRIMARY KEY ("userId", "tmdbId", "mediaType")
);
CREATE INDEX "TasteSignal_userId_updatedAt_idx" ON "TasteSignal"("userId", "updatedAt");
