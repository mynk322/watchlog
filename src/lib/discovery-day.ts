export const DAY_MS = 86_400_000;

export function discoveryDay(now = new Date()) {
  return { day: now.toISOString().slice(0, 10), nextDropIn: DAY_MS - (now.getTime() % DAY_MS) };
}

export function isDiscoveryDay(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
