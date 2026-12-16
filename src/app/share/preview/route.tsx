import type { NextRequest } from "next/server";
import { filmPreview, TASTE_PREVIEW } from "@/lib/share-preview";
import { renderSharePreview } from "@/lib/share-preview-image";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return renderSharePreview(params.get("kind") === "taste" ? TASTE_PREVIEW : filmPreview(params));
}
