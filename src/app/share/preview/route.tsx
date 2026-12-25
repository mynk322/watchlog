import type { NextRequest } from "next/server";
import { doubleFeaturePreview, filmPreview, listPreview, TASTE_PREVIEW } from "@/lib/share-preview";
import { renderSharePreview } from "@/lib/share-preview-image";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const kind = params.get("kind");
  const preview = kind === "taste"
    ? TASTE_PREVIEW
    : kind === "double-feature"
      ? doubleFeaturePreview(params)
      : kind === "list"
        ? listPreview(params.get("d"), params.get("slug") ?? undefined)
        : filmPreview(params);
  return renderSharePreview(preview);
}
