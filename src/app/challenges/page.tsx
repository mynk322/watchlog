import type { Metadata } from "next";
import { DiscoveryPage } from "@/components/discovery-page";
import { DiscoveryLoading } from "@/components/discovery-loading";
import { Suspense } from "react";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Cinephile Bingo · Watchlog", description: "Monthly and themed 3x3 watch challenges, checked against the films you log. No signup." };
export default function ChallengesPage() { return <Suspense fallback={<DiscoveryLoading/>}><DiscoveryPage view="challenges" /></Suspense>; }
