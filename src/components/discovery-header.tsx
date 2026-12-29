"use client";

import { PendingLink as Link } from "./pending-link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { UserButton } from "@clerk/nextjs";
import { ArrowUpRight, Bookmark, Compass, Heart, Layers3, ListVideo, Menu, Users, X } from "lucide-react";
import { ThemeToggle } from "./theme-toggle";

const NAV = [
  { href: "/", label: "Discover", icon: Compass },
  { href: "/swipe", label: "Swipe", icon: Layers3 },
  { href: "/lists", label: "Lists", icon: ListVideo },
  { href: "/library", label: "My library", icon: Bookmark },
  { href: "/taste", label: "My taste", icon: Heart },
];

export function DiscoveryHeader({ signedIn, authEnabled }: { signedIn: boolean; authEnabled: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const isCurrent = (href: string) => path === href || (href === "/lists" && path.startsWith("/lists/"));
  return <>
    <header className="discovery-header">
      <div className="header-inner">
        <Link href="/" className="wordmark" aria-label="Watchlog home"><span className="brand-mark">w<span>·</span></span>watchlog<span className="wordmark-dot">.</span></Link>
        <nav className="desktop-nav" aria-label="Main navigation">{NAV.map(n => <Link key={n.href} href={n.href} aria-current={isCurrent(n.href) ? "page" : undefined}><n.icon size={16}/>{n.label}</Link>)}</nav>
        <div className="header-actions">
          <ThemeToggle persist={signedIn}/>
          {signedIn ? <UserButton /> : authEnabled ? <Link className="sign-in-link" href="/sign-in">Sign in <ArrowUpRight size={14}/></Link> : <span className="local-label">Made for your taste</span>}
          <button className="icon-button" onClick={() => setOpen(v => !v)} aria-label={open ? "Close more menu" : "Open more menu"} aria-expanded={open}>{open ? <X size={19}/> : <Menu size={19}/>}</button>
        </div>
      </div>
      {open && <nav className="more-menu" aria-label="More navigation">
        <Link href="/lists" onClick={() => setOpen(false)}>Custom movie lists</Link>
        <Link href="/import" aria-current={isCurrent("/import") ? "page" : undefined} onClick={() => setOpen(false)}>Import Letterboxd / IMDb</Link>
        <Link href="/library?tab=diary" onClick={() => setOpen(false)}>My taste diary</Link>
        <Link href="/roulette" onClick={() => setOpen(false)}>Movie night spin wheel</Link>
        <Link href="/versus" aria-current={isCurrent("/versus") ? "page" : undefined} onClick={() => setOpen(false)}>2-Film Versus</Link>
        <div className="menu-theme"><span>Appearance</span><ThemeToggle persist={signedIn}/></div>
        {authEnabled && <>
          <Link href="/people" onClick={() => setOpen(false)}><Users size={17}/>Find your people</Link>
          {signedIn && <><Link href="/movie-nights" onClick={() => setOpen(false)}>Movie nights</Link><Link href="/feed" onClick={() => setOpen(false)}>Friends’ activity</Link><Link href="/inbox" onClick={() => setOpen(false)}>Suggestions inbox</Link><Link href="/stats" onClick={() => setOpen(false)}>Your stats</Link><Link href="/me" onClick={() => setOpen(false)}>Your public profile</Link></>}
        </>}
        <Link href="/wrapped" onClick={() => setOpen(false)}>Cinema Wrapped</Link>
        <Link href="/taste" onClick={() => setOpen(false)}>How your recommendations work</Link>
        {!authEnabled && <p>Preview mode · your taste stays on this device.</p>}
      </nav>}
    </header>
    <nav className="bottom-nav" aria-label="Mobile navigation">{NAV.map(n => <Link key={n.href} href={n.href} aria-current={isCurrent(n.href) ? "page" : undefined}><n.icon size={21}/><span>{n.label === "My library" ? "Library" : n.label}</span></Link>)}</nav>
  </>;
}
