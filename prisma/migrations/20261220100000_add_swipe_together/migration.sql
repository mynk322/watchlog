CREATE TABLE "SwipeRoom" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(60),
    "country" VARCHAR(2) NOT NULL,
    "deleteTokenHash" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "matchId" INTEGER,
    CONSTRAINT "SwipeRoom_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "SwipeRoomFilm" (
    "roomId" TEXT NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "posterUrl" VARCHAR(500),
    "overview" VARCHAR(600) NOT NULL,
    "releaseYear" INTEGER,
    "rating" DOUBLE PRECISION NOT NULL,
    "watchUrl" VARCHAR(500) NOT NULL,
    "offers" VARCHAR(500) NOT NULL,
    CONSTRAINT "SwipeRoomFilm_pkey" PRIMARY KEY ("roomId", "tmdbId")
);
CREATE TABLE "SwipeRoomParticipant" (
    "roomId" TEXT NOT NULL,
    "participantHash" CHAR(64) NOT NULL,
    CONSTRAINT "SwipeRoomParticipant_pkey" PRIMARY KEY ("roomId", "participantHash")
);
CREATE TABLE "SwipeRoomSwipe" (
    "roomId" TEXT NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "participantHash" CHAR(64) NOT NULL,
    "liked" BOOLEAN NOT NULL,
    CONSTRAINT "SwipeRoomSwipe_pkey" PRIMARY KEY ("roomId", "tmdbId", "participantHash")
);
CREATE INDEX "SwipeRoom_expiresAt_idx" ON "SwipeRoom"("expiresAt");
CREATE UNIQUE INDEX "SwipeRoomFilm_roomId_position_key" ON "SwipeRoomFilm"("roomId", "position");
ALTER TABLE "SwipeRoomFilm" ADD CONSTRAINT "SwipeRoomFilm_roomId_fkey"
    FOREIGN KEY ("roomId") REFERENCES "SwipeRoom"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SwipeRoomParticipant" ADD CONSTRAINT "SwipeRoomParticipant_roomId_fkey"
    FOREIGN KEY ("roomId") REFERENCES "SwipeRoom"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SwipeRoomSwipe" ADD CONSTRAINT "SwipeRoomSwipe_roomId_tmdbId_fkey"
    FOREIGN KEY ("roomId", "tmdbId") REFERENCES "SwipeRoomFilm"("roomId", "tmdbId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SwipeRoomSwipe" ADD CONSTRAINT "SwipeRoomSwipe_roomId_participantHash_fkey"
    FOREIGN KEY ("roomId", "participantHash") REFERENCES "SwipeRoomParticipant"("roomId", "participantHash") ON DELETE CASCADE ON UPDATE CASCADE;
