import { DiscoveryPage } from "@/components/discovery-page";
export const dynamic = "force-dynamic";
export default async function Home({ searchParams }: { searchParams: Promise<{ film?: string | string[] }> }) {
  const { film } = await searchParams;
  return <DiscoveryPage sharedKey={Array.isArray(film) ? film[0] : film}/>;
}
