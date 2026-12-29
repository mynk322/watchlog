import type { getAdBanners, AdSlot } from "@/lib/ad-banners";
import { AdSenseUnit } from "./adsense-unit";

export function AdBanner({ slot, ad }: { slot: AdSlot; ad: ReturnType<typeof getAdBanners>[AdSlot] }) {
  if (!ad) return null;

  return (
    <aside className={`title-ad title-ad--${slot} ${ad.kind === "network" ? "title-ad--network" : ""}`}
      role="complementary" aria-label="Advertisement" data-ad-slot={slot}>
      {ad.kind === "network" ? <AdSenseUnit client={ad.client} slotId={ad.slotId} /> : (
        <>
          <span className="title-ad-label">Advertisement</span>
          {ad.kind === "sponsor" && (
            <a className="title-ad-sponsor" href={ad.sponsor.href} rel="sponsored">
              {ad.sponsor.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element -- Sponsor art can come from configured hosts.
                <img src={ad.sponsor.imageUrl} alt="" width={48} height={48} loading="lazy" />
              )}
              <span><strong>{ad.sponsor.title}</strong><br />{ad.sponsor.subtitle}</span>
              <span className="font-semibold text-accent">{ad.sponsor.cta} →</span>
            </a>
          )}
        </>
      )}
    </aside>
  );
}
