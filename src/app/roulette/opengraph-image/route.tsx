import type { NextRequest } from "next/server";
import { roulettePreview } from "@/lib/share-preview";
import { renderSharePreview } from "@/lib/share-preview-image";

export async function GET(request: NextRequest) {
  return renderSharePreview(roulettePreview(request.nextUrl.searchParams));
}
