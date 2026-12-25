import type { NextRequest } from "next/server";
import { filmPreview, listPreview, TASTE_PREVIEW, wrappedPreview } from "@/lib/share-preview";
import { renderSharePreview } from "@/lib/share-preview-image";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const kind = params.get("kind");
  const preview = kind === "taste"
    ? TASTE_PREVIEW
    : kind === "list"
      ? listPreview(params.get("d"), params.get("slug") ?? undefined)
      : kind === "wrapped"
        ? wrappedPreview(params.get("story"))
        : filmPreview(params);
  return renderSharePreview(preview);
}
