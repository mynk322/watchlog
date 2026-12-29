import { describe, expect, it } from "vitest";
import { getAdBanners } from "./ad-banners";

const sponsor = { title: "Film Club", subtitle: "A new film each week", cta: "Explore", href: "/club" };
const network = {
  NEXT_PUBLIC_ADSENSE_CLIENT: "ca-pub-123456",
  NEXT_PUBLIC_AD_SLOT_TOP: "100",
  NEXT_PUBLIC_AD_SLOT_SIDEBAR: "200",
  NEXT_PUBLIC_AD_SLOT_INLINE: "300",
};

describe("getAdBanners", () => {
  it("reserves placeholder inventory by default and disables all slots when configured", () => {
    expect(getAdBanners({})).toEqual({
      leaderboard: { kind: "placeholder" },
      rectangle: { kind: "placeholder" },
      inline: { kind: "placeholder" },
    });
    expect(getAdBanners({ ...network, NEXT_PUBLIC_AD_BANNERS_ENABLED: "false" })).toEqual({
      leaderboard: null, rectangle: null, inline: null,
    });
  });

  it("maps all three network IDs and allows a house banner to override a network slot", () => {
    expect(getAdBanners(network)).toEqual({
      leaderboard: { kind: "network", client: "ca-pub-123456", slotId: "100" },
      rectangle: { kind: "network", client: "ca-pub-123456", slotId: "200" },
      inline: { kind: "network", client: "ca-pub-123456", slotId: "300" },
    });
    const imageUrl = "https://example.com/banner.webp";
    expect(getAdBanners({
      ...network,
      NEXT_PUBLIC_AD_BANNERS_JSON: JSON.stringify({ rectangle: { ...sponsor, imageUrl } }),
    }).rectangle).toEqual({ kind: "sponsor", sponsor: { ...sponsor, imageUrl } });
  });

  it("falls back per slot for malformed JSON, unsafe URLs or invalid network IDs", () => {
    expect(getAdBanners({ ...network, NEXT_PUBLIC_AD_BANNERS_JSON: "not JSON" }).inline).toMatchObject({ kind: "network" });
    expect(getAdBanners({
      NEXT_PUBLIC_ADSENSE_CLIENT: "invalid",
      NEXT_PUBLIC_AD_SLOT_TOP: "100",
      NEXT_PUBLIC_AD_BANNERS_JSON: JSON.stringify({
        leaderboard: { ...sponsor, href: "javascript:void(0)" },
        rectangle: { ...sponsor, href: "/\t/evil.example" },
        inline: { ...sponsor, imageUrl: "//evil.example/ad" },
      }),
    })).toEqual({
      leaderboard: { kind: "placeholder" },
      rectangle: { kind: "placeholder" },
      inline: { kind: "sponsor", sponsor },
    });
  });
});
