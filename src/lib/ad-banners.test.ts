import { describe, expect, it } from "vitest";
import { getAdBanners, getAdSenseAdsTxt, getAdSenseClient, getAdSensePublisherId } from "./ad-banners";

const sponsor = { title: "Film Club", subtitle: "A new film each week", cta: "Explore", href: "/club" };
const network = {
  NEXT_PUBLIC_ADSENSE_CLIENT: "ca-pub-123456",
  NEXT_PUBLIC_AD_SLOT_TOP: "100",
  NEXT_PUBLIC_AD_SLOT_SIDEBAR: "200",
  NEXT_PUBLIC_AD_SLOT_INLINE: "300",
};

describe("getAdBanners", () => {
  it("collapses unconfigured inventory and reserves placeholders only for an explicit preview", () => {
    expect(getAdBanners({})).toEqual({
      leaderboard: null, rectangle: null, inline: null,
    });
    expect(getAdBanners({ NEXT_PUBLIC_AD_BANNERS_PLACEHOLDER: "true" })).toEqual({
      leaderboard: { kind: "placeholder" },
      rectangle: { kind: "placeholder" },
      inline: { kind: "placeholder" },
    });
    expect(getAdBanners({
      ...network, NEXT_PUBLIC_AD_BANNERS_ENABLED: "false", NEXT_PUBLIC_AD_BANNERS_PLACEHOLDER: "true",
    })).toEqual({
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
      leaderboard: null,
      rectangle: null,
      inline: { kind: "sponsor", sponsor },
    });
    expect(getAdBanners({ ...network, NEXT_PUBLIC_AD_SLOT_TOP: "bad" }).leaderboard).toBeNull();
    expect(getAdBanners({ NEXT_PUBLIC_ADSENSE_CLIENT: network.NEXT_PUBLIC_ADSENSE_CLIENT }).inline).toBeNull();
  });
});

describe("AdSense publisher verification", () => {
  it("normalizes a configured client and produces the Google ads.txt record", () => {
    const client = " ca-pub-1234567890123456 ";
    expect(getAdSenseClient(client)).toBe("ca-pub-1234567890123456");
    expect(getAdSensePublisherId(client)).toBe("pub-1234567890123456");
    expect(getAdSenseAdsTxt(client)).toBe("google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n");
  });

  it.each(["", " ", "pub-123", "ca-pub-not-a-number", "ca-pub-123\nDIRECT"])("rejects invalid clients: %j", (client) => {
    expect(getAdSenseClient(client)).toBeUndefined();
    expect(getAdSensePublisherId(client)).toBeUndefined();
    expect(getAdSenseAdsTxt(client)).toBeUndefined();
  });
});
