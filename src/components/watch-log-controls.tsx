"use client";

import { PendingLink as Link } from "./pending-link";
import { useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { DiscoveryMovie, WatchLog, WatchReaction } from "@/lib/discovery-types";
import { WATCH_REACTIONS } from "@/lib/watch-log";

export function WatchLogControls({ movie, log, onLog, onDone }: {
  movie: DiscoveryMovie; log?: WatchLog; onDone: () => void;
  onLog: (movie: DiscoveryMovie, reaction: WatchReaction, note: string) => Promise<boolean>;
}) {
  const [note, setNote] = useState(log?.note ?? "");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [status, setStatus] = useState("");
  async function save(reaction: WatchReaction) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setStatus("Saving your watch log…");
    try {
      const ok = await onLog(movie, reaction, note);
      setStatus(ok ? reaction === "skip" ? "Skipped. Not counted as watched." : "Logged. Your next picks are already updated." : "Not saved. Please try again.");
    } catch { setStatus("Not saved. Please try again."); }
    finally { locked.current = false; setBusy(false); }
  }
  return <section className="watch-log-controls" aria-labelledby="watch-log-heading">
    <div className="watch-log-heading"><h3 id="watch-log-heading">Watched it?</h3><span>One tap. Your honest take.</span></div>
    <label htmlFor="watch-log-note">A line to remember it by <span>(optional)</span></label>
    <input id="watch-log-note" disabled={busy} maxLength={180} value={note} onChange={event => setNote(event.target.value)} placeholder="That ending stayed with me…"/>
    <div className="watch-reactions">{WATCH_REACTIONS.map(reaction => <button key={reaction.value} disabled={busy} aria-pressed={log?.reaction === reaction.value} onClick={() => void save(reaction.value)}>{reaction.label}</button>)}</div>
    {log && note !== log.note && <button className="text-link watch-note-save" disabled={busy} onClick={() => void save(log.reaction)}>Save note</button>}
    <p className="watch-log-help">Loved and liked tune your taste. Meh marks it watched. Skip only hides it.</p>
    {status && <p className="watch-log-status" role="status">{busy && <Loader2 size={14} className="animate-spin" aria-hidden="true"/>}{status}</p>}
    {log && <div className="watch-log-links"><Link href="/library?tab=diary" onClick={onDone}>See my diary →</Link><button onClick={onDone}>Back to picks</button></div>}
  </section>;
}
