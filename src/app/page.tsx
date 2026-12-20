import { DiscoveryPage } from "@/components/discovery-page";
import { DiscoveryLoading } from "@/components/discovery-loading";
import { Suspense } from "react";
import { filmPreview, previewMetadata } from "@/lib/share-preview";

type HomeProps = { searchParams: Promise<{ film?: string | string[]; q?: string | string[] }> };

export async function generateMetadata({ searchParams }: HomeProps) {
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  return previewMetadata(filmPreview(new URLSearchParams({ film: first(params.film), q: first(params.q) })));
}

export const dynamic = "force-dynamic";
export default async function Home({ searchParams }: HomeProps) {
  const { film } = await searchParams;
  return <Suspense fallback={<DiscoveryLoading/>}><DiscoveryPage sharedKey={Array.isArray(film) ? film[0] : film}/></Suspense>;
}
