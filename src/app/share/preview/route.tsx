import type { NextRequest } from "next/server";
import { bracketPreview, doubleFeaturePreview, filmPreview, listPreview, TASTE_PREVIEW, wrappedPreview } from "@/lib/share-preview";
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
        : kind === "wrapped"
          ? wrappedPreview(params.get("story"))
          : kind === "bracket"
            ? bracketPreview(params.get("b"), params.get("w")) ?? filmPreview(new URLSearchParams())
            : filmPreview(params);
  return renderSharePreview(preview);
}
