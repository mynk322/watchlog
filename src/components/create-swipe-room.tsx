"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowLeft, Heart, Link2, Users } from "lucide-react";
import { isRoomId, isRoomToken, ROOM_SEED_SIZE, ROOM_TITLE_LIMIT } from "@/lib/swipe-room";
import { WATCH_COUNTRIES, type WatchCountry } from "@/lib/watch-providers";
import { saveRoomCreatorToken } from "./room-creator-token";
import "./swipe-together.css";

function useCreateSwipeRoom() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function create(input: { title: FormDataEntryValue | null; country: FormDataEntryValue | null; seedIds?: number[] }) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/swipe-rooms", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Couldn’t create this room. Try again.");
      if (typeof result.id !== "string" || !isRoomId(result.id) ||
        typeof result.deleteToken !== "string" || !isRoomToken(result.deleteToken)) throw new Error("Couldn’t open the new room.");
      saveRoomCreatorToken(result.id, result.deleteToken);
      router.push(`/swipe-together/${result.id}`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn’t create this room. Try again.");
      setPending(false);
    }
  }
  return { create, pending, error };
}

export function CreateSeededSwipeRoom({ enabled, country, filmIds }: { enabled: boolean; country: WatchCountry; filmIds: number[] }) {
  const { create, pending, error } = useCreateSwipeRoom();
  return <div className="poll-create">
    <div><h3>Swipe Together</h3><p className="poll-note">Swipe on these three picks with a friend. Two likes make a match.</p></div>
    {!enabled ? <p className="poll-note">Shared rooms aren’t available here.</p> : filmIds.length === ROOM_SEED_SIZE
      ? <button type="button" className="primary-button" disabled={pending} onClick={() => void create({ country, title: "", seedIds: filmIds })}>{pending ? "Checking films and opening room…" : "Start Swipe Together"}</button>
      : <p className="poll-note">You need three films with confirmed at-home offers.</p>}
    {error && <p role="alert" className="poll-note">{error}</p>}
  </div>;
}

export function CreateSwipeRoom({ enabled }: { enabled: boolean }) {
  const { create, pending, error } = useCreateSwipeRoom();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enabled) return;
    const data = new FormData(event.currentTarget);
    void create({ title: data.get("title"), country: data.get("country") });
  }
  return <div className="together-page">
    <Link href="/swipe" className="together-back"><ArrowLeft size={16} /> Solo swipe</Link>
    <header className="together-intro">
      <div className="together-symbol" aria-hidden="true"><Heart size={32} fill="currentColor" /><Users size={32} /></div>
      <p className="eyebrow">YOUR PHONES. ONE MOVIE NIGHT.</p>
      <h1>Swipe Together</h1>
      <p>Skip the endless “what should we watch?” Share a room, pick your favourites, and find a film you both want to see.</p>
    </header>
    <ol className="together-steps">
      <li><Link2 size={18} /><span><strong>One link</strong>Invite your friends. No accounts.</span></li>
      <li><Users size={18} /><span><strong>Same deck</strong>Swipe on your own phones.</span></li>
      <li><Heart size={18} /><span><strong>Two likes = a match</strong>Everyone gets the where-to-watch link.</span></li>
    </ol>
    {enabled ? <form className="together-panel together-form" onSubmit={submit}>
      <label>Room name <span>(optional)</span><input name="title" maxLength={ROOM_TITLE_LIMIT} placeholder="Friday on the sofa" /></label>
      <label>Where are you watching?<select name="country" defaultValue="IN">
        {Object.entries(WATCH_COUNTRIES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </select></label>
      <p className="together-note">We’ll check at-home offers in this country for everyone. Subscription, free, rental and purchase options may appear.</p>
      <button type="submit" className="primary-button" disabled={pending}>{pending ? "Finding at-home films…" : "Create a room"}</button>
      {error && <p role="alert" className="together-error">{error}</p>}
    </form> : <section className="together-panel"><h2>Rooms aren’t available here yet</h2><p className="together-note">Shared rooms need a connection to Watchlog’s room service. You can still swipe solo on this preview.</p><Link href="/swipe" className="secondary-button">Try solo swipe</Link></section>}
    <p className="together-note">2–20 friends · Private link · Expires in 24 hours<br />No names, emails or personal taste history are shared. The creator can delete the room on this browser.</p>
  </div>;
}
