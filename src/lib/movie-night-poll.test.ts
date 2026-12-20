import { expect, it } from "vitest";
import { parsePollCreate, parsePollVote, pollWinner, type PollCandidate } from "./movie-night-poll";

it("accepts only 3–5 unique film IDs, a supported country and an optional bounded title", () => {
  const base = { country: "IN", filmIds: [1, 2, 3] };
  expect(parsePollCreate(base)).toEqual({ ...base, title: null });
  expect(parsePollCreate({ ...base, title: " TEST " })).toEqual({ ...base, title: "TEST" });
  for (const input of [
    { filmIds: [1, 2] }, { filmIds: [1, 2, 3, 4, 5, 6] }, { filmIds: [1, 2, 1] },
    { filmIds: [1, 2, "3"] }, { filmIds: [1, 2, 2 ** 31] },
    { country: "UK" }, { title: "x".repeat(61) }, { title: 2 },
  ]) expect(parsePollCreate({ ...base, ...input })).toBeNull();
});

it("only accepts an explicit upvote, veto or clear", () => {
  for (const choice of ["UPVOTE", "VETO", null]) {
    expect(parsePollVote({ tmdbId: 7, choice })).toEqual({ tmdbId: 7, choice });
  }
  expect(parsePollVote({ tmdbId: 7 })).toBeNull();
  expect(parsePollVote({ tmdbId: 7, choice: "yes" })).toBeNull();
});

it("picks the highest net score and keeps candidate order on ties, but shows no winner without votes", () => {
  function candidate(tmdbId: number, upvotes: number, vetoes: number): PollCandidate {
    return { tmdbId, upvotes, vetoes, title: "A film", watchUrl: "", choice: null };
  }
  expect(pollWinner([candidate(1, 0, 0), candidate(2, 0, 0)])).toBeNull();
  expect(pollWinner([candidate(1, 3, 2), candidate(2, 2, 0), candidate(3, 2, 0)])?.tmdbId).toBe(2);
  expect(pollWinner([candidate(1, 0, 1), candidate(2, 0, 0)])?.tmdbId).toBe(2);
});
