import { DiscoveryPage } from "@/components/discovery-page";
import { DiscoveryLoading } from "@/components/discovery-loading";
import { Suspense } from "react";
export const dynamic = "force-dynamic";
export default function LibraryPage() { return <Suspense fallback={<DiscoveryLoading/>}><DiscoveryPage view="library" /></Suspense>; }
