import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Show } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { ThemeProvider } from "@/components/theme-provider";
import { AppClerkProvider } from "@/components/app-clerk-provider";
import { DiscoveryHeader } from "@/components/discovery-header";
import { GhostMerge } from "@/components/ghost-merge";
import { authConfigured } from "@/lib/app-mode";
import { SkipToContent } from "@/components/skip-to-content";
import { InstallOffer } from "@/components/install-offer";
import { ServiceWorkerRegistration } from "@/components/service-worker-registration";
import { AdSenseScript } from "@/components/adsense-script";
import { AdConsentBanner } from "@/components/ad-consent-banner";
import { SiteFooter } from "@/components/site-footer";
import { getAdSenseClient } from "@/lib/ad-banners";
import "./globals.css";

// Account-only pages must not be prerendered without Clerk or a request identity.
export const dynamic = "force-dynamic";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : "http://localhost:3000";

export function generateMetadata(): Metadata {
  const client = getAdSenseClient();
  return {
    metadataBase: new URL(siteUrl),
    title: "Watchlog",
    description: "Find your next great movie. A few films you love, a little discovery, and recommendations that feel like you.",
    manifest: "/manifest.webmanifest",
    applicationName: "Watchlog",
    appleWebApp: { capable: true, title: "Watchlog", statusBarStyle: "default" },
    ...(client && { other: { "google-adsense-account": client } }),
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#101113" };

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const enabled = authConfigured();
  const { userId } = enabled ? await auth() : { userId: null };
  // Only used as the SSR default for a device that's never set a local theme preference —
  // once next-themes' own localStorage value exists, that always wins on subsequent visits.
  let settings = null;
  if (userId && process.env.DATABASE_URL) {
    try {
      const { prisma } = await import("@/lib/prisma");
      settings = await prisma.userSettings.findUnique({ where: { userId }, select: { theme: true } });
    } catch { /* Local theme works even when account preferences are unavailable. */ }
  }
  const themeDefault = settings?.theme ?? "dark";
  const adSenseClient = process.env.NEXT_PUBLIC_AD_BANNERS_ENABLED === "false" ? undefined : getAdSenseClient();

  const content = <>
    {enabled && <Show when="signed-in"><GhostMerge /></Show>}
    <SkipToContent />
    <DiscoveryHeader signedIn={!!userId} authEnabled={enabled} />
    <main id="main-content" tabIndex={-1} className="flex-1">{children}</main>
    <SiteFooter />
    <InstallOffer authEnabled={enabled} signedIn={!!userId} />
    <ServiceWorkerRegistration authEnabled={enabled} />
    <AdConsentBanner adsAvailable={!!adSenseClient} />
    {adSenseClient && <AdSenseScript client={adSenseClient} />}
  </>;

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body suppressHydrationWarning className="min-h-full flex flex-col bg-background text-foreground">
        {/* ThemeProvider wraps Clerk so AppClerkProvider can read the resolved theme and hand Clerk
            concrete light/dark colors (its widgets can't follow CSS var()s). */}
        <ThemeProvider attribute="data-theme" defaultTheme={themeDefault} enableSystem={false}>
          {enabled ? <AppClerkProvider defaultTheme={themeDefault}>{content}</AppClerkProvider> : content}
        </ThemeProvider>
      </body>
    </html>
  );
}
