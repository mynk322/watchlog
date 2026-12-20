"use client";

import { Check, Copy, ExternalLink, ThumbsDown, ThumbsUp } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { pollWinner, type PollChoice, type PollResult } from "@/lib/movie-night-poll";
import { WATCH_COUNTRIES } from "@/lib/watch-providers";
import { forgetPollCreatorToken, pollCreatorToken } from "./poll-creator-token";
import { ProviderAttribution } from "./streaming-provider";
import "./movie-night-poll.css";

export function MovieNightPoll({ id, enabled, valid }: { id: string; enabled: boolean; valid: boolean }) {
  const [poll, setPoll] = useState<PollResult | null>(null);
  const [notice, setNotice] = useState(enabled ? valid ? "Opening the poll…" : "This poll doesn’t exist." : "Shared polls aren’t available here.");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [link, setLink] = useState("");
  const [creatorToken, setCreatorToken] = useState<string>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const copyField = useRef<HTMLInputElement>(null);
  const requestVersion = useRef(0);
  const endpoint = `/api/movie-night-polls/${id}`;

  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (signal?.aborted) return;
    const version = ++requestVersion.current;
    try {
      const response = await fetch(endpoint, { cache: "no-store", signal });
      const data = await response.json();
      if (signal?.aborted || version !== requestVersion.current) return;
      if (response.status === 404) {
        forgetPollCreatorToken(id);
        setPoll(null);
        setNotice(data.error);
        return;
      }
      if (!response.ok) throw new Error(data.error);
      setPoll(data);
      setNotice("");
      setError("");
      setLink(`${window.location.origin}/movie-night-poll/${id}`);
      setCreatorToken(pollCreatorToken(id));
    } catch {
      if (!signal?.aborted && version === requestVersion.current) {
        const message = "Shared polls are temporarily unavailable.";
        setNotice(message);
        setError(message);
      }
    }
  }, [endpoint, id]);

  useEffect(() => {
    if (!enabled || !valid) return;
    const controller = new AbortController();
    const onFocus = () => { void refresh(controller.signal); };
    queueMicrotask(onFocus);
    window.addEventListener("focus", onFocus);
    return () => { controller.abort(); window.removeEventListener("focus", onFocus); };
  }, [enabled, valid, refresh]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      copyField.current?.focus();
      copyField.current?.select();
    }
  }

  async function vote(tmdbId: number, choice: PollChoice | null) {
    setPending(true);
    setError("");
    try {
      const response = await fetch(endpoint, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tmdbId, choice }) });
      if (response.ok || response.status === 404) await refresh();
      else throw new Error((await response.json()).error);
    } catch (error) { setError(error instanceof Error ? error.message : "Couldn’t save your vote. Try again."); }
    finally { setPending(false); }
  }

  async function remove() {
    if (!creatorToken) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(endpoint, { method: "DELETE", headers: { Authorization: `Bearer ${creatorToken}` } });
      if (!response.ok) throw new Error((await response.json()).error);
      requestVersion.current++;
      forgetPollCreatorToken(id);
      setCreatorToken(undefined);
      setPoll(null);
      setNotice("This poll was deleted.");
    } catch (error) { setError(error instanceof Error ? error.message : "Couldn’t delete the poll. Try again."); }
    finally { setPending(false); }
  }

  const winner = poll ? pollWinner(poll.candidates) : null;
  const country = poll ? WATCH_COUNTRIES[poll.country] : "";
  return <div className="poll-page">
    <header>
      <p className="eyebrow">Pick a film together</p>
      <h1>{poll?.title || "Movie Night Poll"}</h1>
      {poll && <p>At-home picks for {country} · no account needed</p>}
    </header>
    {!poll ? <>
      <p role="status" className="poll-note">{notice}</p>
      <Link href="/library" className="secondary-button">Go to your library</Link>
    </> : <>
      <section aria-label="Current winner" className="poll-winner" aria-live="polite">
        <p className="eyebrow">Current winner</p>
        {winner ? <><h2>{winner.title}</h2><a className="watch-link" href={winner.watchUrl} target="_blank" rel="noreferrer">Where to watch in {country} <ExternalLink size={15}/></a></>
          : <p>No votes yet. Cast the first one to see who’s ahead.</p>}
      </section>
      <section aria-labelledby="poll-vote-heading">
        <div className="poll-actions">
          <h2 id="poll-vote-heading">Cast your votes</h2>
          <button type="button" className="text-link" disabled={pending} onClick={() => void refresh()}>Refresh votes</button>
        </div>
        <p className="poll-note">Upvote or veto each film. Highest net score wins; ties go to the earlier pick.</p>
        <ol className="poll-choices">
          {poll.candidates.map(candidate => <li key={candidate.tmdbId}>
            <h3>{candidate.title}</h3>
            <div className="poll-votes">
              <button type="button" disabled={pending} aria-label={`Upvote ${candidate.title}`} aria-pressed={candidate.choice === "UPVOTE"} onClick={() => void vote(candidate.tmdbId, candidate.choice === "UPVOTE" ? null : "UPVOTE")}><ThumbsUp size={16}/> Upvote <span>{candidate.upvotes}</span></button>
              <button type="button" disabled={pending} aria-label={`Veto ${candidate.title}`} aria-pressed={candidate.choice === "VETO"} onClick={() => void vote(candidate.tmdbId, candidate.choice === "VETO" ? null : "VETO")}><ThumbsDown size={16}/> Veto <span>{candidate.vetoes}</span></button>
            </div>
          </li>)}
        </ol>
      </section>
      <div className="poll-share">
        <label>Share this poll<input ref={copyField} readOnly value={link} onFocus={event => event.currentTarget.select()}/></label>
        <button type="button" className="secondary-button" onClick={() => void copy()}>{copied ? <Check size={16}/> : <Copy size={16}/>} {copied ? "Link copied" : "Copy link"}</button>
      </div>
      <p className="poll-note">Expires <time dateTime={poll.expiresAt}>{new Date(poll.expiresAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</time>. Offer availability can change.</p>
      <ProviderAttribution/>
      {creatorToken && <div className="poll-actions">
        {confirmDelete ? <>
          <span>Delete this poll for everyone?</span>
          <button type="button" className="secondary-button" disabled={pending} onClick={() => void remove()}>Confirm delete</button>
          <button type="button" className="text-link" disabled={pending} onClick={() => setConfirmDelete(false)}>Cancel</button>
        </> : <button type="button" className="text-link" onClick={() => setConfirmDelete(true)}>Delete poll</button>}
      </div>}
      {error && <p className="poll-note" role="alert">{error}</p>}
    </>}
  </div>;
}
