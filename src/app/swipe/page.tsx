import { DiscoveryPage } from "@/components/discovery-page";
import { DiscoveryLoading } from "@/components/discovery-loading";
import { Suspense } from "react";
export const dynamic = "force-dynamic";
export default function SwipePage() { return <Suspense fallback={<DiscoveryLoading/>}><DiscoveryPage view="swipe" /></Suspense>; }
