"use client";

import { openAdPreferences } from "@/lib/ad-consent";

export function CookiePreferencesButton() {
  return (
    <button type="button" className="text-left underline underline-offset-4 hover:text-foreground"
      onClick={openAdPreferences}>Cookie preferences</button>
  );
}
