import { getWatchAvailability, getWatchServices } from "@/lib/tmdb-watch-providers";
import { isWatchCountry } from "@/lib/watch-providers";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const country = params.get("country") ?? "IN";
  if (!isWatchCountry(country)) return Response.json({ error: "Unsupported country" }, { status: 400 });
  const keys = params.get("titles");
  if (keys === null) return Response.json(await getWatchServices(country));
  const titles = [...new Set(keys.split(","))];
  if (titles.length > 20 || titles.some(key => !/^[1-9]\d{0,9}:(MOVIE|TV)$/.test(key))) {
    return Response.json({ error: "Provide up to 20 valid title IDs" }, { status: 400 });
  }
  const items: Record<string, Awaited<ReturnType<typeof getWatchAvailability>>> = {};
  // Bounded concurrency even for a cold cache.
  for (let i = 0; i < titles.length; i += 5) {
    await Promise.all(titles.slice(i, i + 5).map(async key => {
      const [id, type] = key.split(":");
      items[key] = await getWatchAvailability(Number(id), type as "MOVIE" | "TV", country);
    }));
  }
  return Response.json({ items });
}
