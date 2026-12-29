import type { Metadata } from "next";
import { VersusCalibrator } from "@/components/versus-calibrator";
import { STARTER_CATALOG } from "@/lib/starter-catalog";
import { decodeVersusWinners } from "@/lib/versus";

const title = "2-Film Versus · Watchlog";
const description = "Five head-to-head movie picks to tune your taste and share your Top 5 Versus Winners. No signup needed.";

export const metadata: Metadata = {
  title,
  description,
  openGraph: {
    title,
    description,
    images: [{ url: "/versus/opengraph-image", width: 1200, height: 630, type: "image/png", alt: "2-Film Versus · My Top 5 Versus Winners" }],
  },
};

export default async function VersusPage({ searchParams }: PageProps<"/versus">) {
  const { w } = await searchParams;
  const share = typeof w === "string" ? w : undefined;
  const sharedWinners = decodeVersusWinners(share, STARTER_CATALOG);
  return <VersusCalibrator key={sharedWinners.length ? share : ""} sharedWinners={sharedWinners}/>;
}
