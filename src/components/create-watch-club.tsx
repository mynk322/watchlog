"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Clapperboard, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { clubCreatorKey, isClubId, isClubToken, parseClubCreate, WATCH_CLUB_MEMBER_NAME_LIMIT, WATCH_CLUB_NAME_LIMIT } from "@/lib/watch-club";
import { clubPreviewKey, makeClubPreview, WATCH_CLUB_PREVIEW_NOTE } from "@/lib/watch-club-preview";
import "./watch-club.css";

export function CreateWatchClub({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const input = parseClubCreate({ name: data.get("name"), displayName: data.get("displayName") });
    if (!input) { setError("Enter a club name and your display name."); return; }
    setPending(true);
    setError("");
    try {
      if (!enabled) {
        const id = crypto.randomUUID().replaceAll("-", "");
        localStorage.setItem(clubPreviewKey(id), JSON.stringify(makeClubPreview(input.name, input.displayName)));
        router.push(`/watch-club/${id}`);
        return;
      }
      const response = await fetch("/api/watch-clubs", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Couldn’t create the club. Try again.");
      if (typeof result.id !== "string" || !isClubId(result.id) ||
        typeof result.deleteToken !== "string" || !isClubToken(result.deleteToken)) throw new Error("Couldn’t open the new club.");
      try { localStorage.setItem(clubCreatorKey(result.id), result.deleteToken); } catch { /* Sharing still works without local storage. */ }
      router.push(`/watch-club/${result.id}`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn’t create the club. Try again.");
      setPending(false);
    }
  }

  return <div className="watch-club watch-club-create">
    <Link className="watch-club-back" href="/swipe"><ArrowLeft size={16} aria-hidden /> Solo swipe</Link>
    <header>
      <div className="watch-club-symbol" aria-hidden><Clapperboard size={31} /><Users size={31} /></div>
      <p className="eyebrow">The friends’ screening room</p>
      <h1>Watch Club</h1>
      <p className="watch-club-note">One watchlist for 2–6 friends. Add films, react together after watching, and let the club pick what’s next.</p>
    </header>
    <form className="watch-club-panel" onSubmit={create}>
      <label>Club name<input name="name" required maxLength={WATCH_CLUB_NAME_LIMIT} placeholder="Friday Night Films" /></label>
      <label>Your display name<input name="displayName" required maxLength={WATCH_CLUB_MEMBER_NAME_LIMIT} placeholder="Sam" /></label>
      <button type="submit" className="primary-button" disabled={pending}>{pending ? "Opening club…" : enabled ? "Create a Watch Club" : "Create a preview club"}</button>
      {error && <p role="alert" className="watch-club-error">{error}</p>}
    </form>
    <p className="watch-club-note">{enabled ? "No account needed. Anyone with the link can view the club and join while there’s room. Clubs expire after 30 days." : WATCH_CLUB_PREVIEW_NOTE}</p>
  </div>;
}
