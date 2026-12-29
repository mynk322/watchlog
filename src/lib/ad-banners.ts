export const adSlots = ["leaderboard", "rectangle", "inline"] as const;
export type AdSlot = (typeof adSlots)[number];

type Sponsor = { title: string; subtitle: string; cta: string; href: string; imageUrl?: string };
type Ad = { kind: "sponsor"; sponsor: Sponsor } | { kind: "network"; client: string; slotId: string } | { kind: "placeholder" };

type AdEnvironment = {
  NEXT_PUBLIC_AD_BANNERS_ENABLED?: string;
  NEXT_PUBLIC_AD_BANNERS_PLACEHOLDER?: string;
  NEXT_PUBLIC_ADSENSE_CLIENT?: string;
  NEXT_PUBLIC_AD_SLOT_TOP?: string;
  NEXT_PUBLIC_AD_SLOT_SIDEBAR?: string;
  NEXT_PUBLIC_AD_SLOT_INLINE?: string;
  NEXT_PUBLIC_AD_BANNERS_JSON?: string;
};

export function getAdSenseClient(value = process.env.NEXT_PUBLIC_ADSENSE_CLIENT): string | undefined {
  const client = value?.trim();
  return client && /^ca-pub-\d+$/.test(client) ? client : undefined;
}

export function getAdSensePublisherId(value?: string): string | undefined {
  return getAdSenseClient(value)?.slice(3);
}

export function getAdSenseAdsTxt(value?: string): string | undefined {
  const publisher = getAdSensePublisherId(value);
  return publisher ? `google.com, ${publisher}, DIRECT, f08c47fec0942fa0\n` : undefined;
}

function safeUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  const url = value.trim();
  if (/^\/(?![/\\])/.test(url) && !/[\\\s]/.test(url)) return url;
  try {
    const parsed = new URL(url);
    if (["https:", "http:"].includes(parsed.protocol) && !parsed.username && !parsed.password) return parsed.href;
  } catch { /* Invalid URL. */ }
}

function parseSponsor(value: unknown): Sponsor | undefined {
  if (!value || typeof value !== "object") return;
  const { title, subtitle, cta, href, imageUrl } = value as Record<string, unknown>;
  const link = safeUrl(href);
  if (typeof title !== "string" || !title.trim() || typeof subtitle !== "string" ||
      typeof cta !== "string" || !cta.trim() || !link) return;
  return { title: title.trim(), subtitle: subtitle.trim(), cta: cta.trim(), href: link, imageUrl: safeUrl(imageUrl) };
}

export function getAdBanners(env: AdEnvironment = {
  NEXT_PUBLIC_AD_BANNERS_ENABLED: process.env.NEXT_PUBLIC_AD_BANNERS_ENABLED,
  NEXT_PUBLIC_AD_BANNERS_PLACEHOLDER: process.env.NEXT_PUBLIC_AD_BANNERS_PLACEHOLDER,
  NEXT_PUBLIC_ADSENSE_CLIENT: process.env.NEXT_PUBLIC_ADSENSE_CLIENT,
  NEXT_PUBLIC_AD_SLOT_TOP: process.env.NEXT_PUBLIC_AD_SLOT_TOP,
  NEXT_PUBLIC_AD_SLOT_SIDEBAR: process.env.NEXT_PUBLIC_AD_SLOT_SIDEBAR,
  NEXT_PUBLIC_AD_SLOT_INLINE: process.env.NEXT_PUBLIC_AD_SLOT_INLINE,
  NEXT_PUBLIC_AD_BANNERS_JSON: process.env.NEXT_PUBLIC_AD_BANNERS_JSON,
}): Record<AdSlot, Ad | null> {
  const banners: Record<AdSlot, Ad | null> = { leaderboard: null, rectangle: null, inline: null };
  if (env.NEXT_PUBLIC_AD_BANNERS_ENABLED === "false") return banners;

  let sponsors: Partial<Record<AdSlot, unknown>> = {};
  try {
    const parsed: unknown = JSON.parse(env.NEXT_PUBLIC_AD_BANNERS_JSON ?? "{}");
    if (parsed && typeof parsed === "object") sponsors = parsed;
  } catch { /* Fall back to network ads or placeholders. */ }

  const client = getAdSenseClient(env.NEXT_PUBLIC_ADSENSE_CLIENT ?? "");
  const slotIds = {
    leaderboard: env.NEXT_PUBLIC_AD_SLOT_TOP?.trim(),
    rectangle: env.NEXT_PUBLIC_AD_SLOT_SIDEBAR?.trim(),
    inline: env.NEXT_PUBLIC_AD_SLOT_INLINE?.trim(),
  };

  for (const slot of adSlots) {
    const sponsor = parseSponsor(sponsors[slot]);
    const slotId = slotIds[slot];
    banners[slot] = sponsor ? { kind: "sponsor", sponsor }
      : client && slotId && /^\d+$/.test(slotId)
        ? { kind: "network", client, slotId }
        : env.NEXT_PUBLIC_AD_BANNERS_PLACEHOLDER === "true" ? { kind: "placeholder" } : null;
  }
  return banners;
}
