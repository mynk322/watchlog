"use client";

import Link, { useLinkStatus } from "next/link";
import { Loader2 } from "lucide-react";
import type { ComponentProps } from "react";

function PendingHint() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return <span className="link-pending" role="status">
    <Loader2 size={14} aria-hidden="true" className="animate-spin" />
    <span className="sr-only">Loading page…</span>
  </span>;
}

/** Keep native Link navigation, prefetching and modified clicks intact. */
export function PendingLink({ children, className = "", onNavigate, ...props }: ComponentProps<typeof Link>) {
  return <Link {...props} className={`pending-link ${className}`} onNavigate={event => {
    if (!navigator.onLine && typeof props.href === "string"
      && /^\/(?:swipe|library|taste)?(?:[?#]|$)/.test(props.href)) {
      event.preventDefault();
      window.location.assign(props.href);
    } else onNavigate?.(event);
  }}>
    {children}<PendingHint />
  </Link>;
}
