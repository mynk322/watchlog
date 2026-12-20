"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { isPollId, isPollToken, POLL_TITLE_LIMIT } from "@/lib/movie-night-poll";
import { WATCH_COUNTRIES, type WatchCountry } from "@/lib/watch-providers";
import { savePollCreatorToken } from "./poll-creator-token";
import "./movie-night-poll.css";

export function CreateMovieNightPoll({ enabled, country, canCreate, filmIds }: {
  enabled: boolean;
  country: WatchCountry;
  canCreate: boolean;
  filmIds: () => number[] | Promise<number[]>;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  if (!enabled) return <p className="poll-note">Shared polls aren’t available here.</p>;

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !canCreate) return;
    const title = String(new FormData(event.currentTarget).get("title") ?? "");
    setError("");
    setPending(true);
    try {
      const ids = await filmIds();
      if (ids.length < 3) {
        setError(`Couldn’t confirm at-home offers for three films in ${WATCH_COUNTRIES[country]}. Try another shortlist or country.`);
        setPending(false);
        return;
      }
      const response = await fetch("/api/movie-night-polls", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country, filmIds: ids.slice(0, 5), title }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Couldn’t create the poll. Try again.");
      if (typeof result.id !== "string" || !isPollId(result.id) ||
        typeof result.deleteToken !== "string" || !isPollToken(result.deleteToken)) throw new Error("Couldn’t open the new poll.");
      savePollCreatorToken(result.id, result.deleteToken);
      router.push(`/movie-night-poll/${result.id}`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn’t create the poll. Try again.");
      setPending(false);
    }
  }

  return <form className="poll-create" onSubmit={create}>
    <div><h3>Movie Night Poll</h3><p className="poll-note">Share 3–5 at-home picks in {WATCH_COUNTRIES[country]}. Your group can vote without an account.</p></div>
    {canCreate ? <>
      <label>Poll title (optional)<input name="title" maxLength={POLL_TITLE_LIMIT} placeholder="Friday movie night" /></label>
      <button type="submit" className="primary-button" disabled={pending}>{pending ? "Checking films and creating…" : "Create poll link"}</button>
    </> : <p className="poll-note">You need at least three films with confirmed at-home offers.</p>}
    {error && <p role="alert" className="poll-note">{error}</p>}
  </form>;
}
