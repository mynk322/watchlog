import type { getAdBanners, AdSlot } from "@/lib/ad-banners";
import { AdSenseUnit } from "./adsense-unit";
import "./ad-banner.css";

export function AdBanner({ slot, ad }: { slot: AdSlot; ad: ReturnType<typeof getAdBanners>[AdSlot] }) {
  if (!ad) return null;
  if (ad.kind === "network") return <AdSenseUnit slot={slot} client={ad.client} slotId={ad.slotId} />;

  return (
    <aside className={`title-ad title-ad--${slot}`}
      role="complementary" aria-label="Advertisement" data-ad-slot={slot}>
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
    </aside>
  );
}
