-- Optional diary metadata on existing taste signals; historical rows are untouched.
ALTER TABLE "TasteSignal" ADD COLUMN "watchLog" JSONB;
