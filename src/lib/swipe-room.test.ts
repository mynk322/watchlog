import { expect, it } from "vitest";
import { isRoomId, isRoomToken, parseRoomCreate, parseRoomSwipe } from "./swipe-room";

it("bounds the only public room inputs and rejects personal metadata fields as identifiers", () => {
  expect(parseRoomCreate({ country: "IN", title: "  Friday test  " })).toEqual({ country: "IN", title: "Friday test" });
  expect(parseRoomCreate({ country: "US" })).toEqual({ country: "US", title: null });
  for (const input of [null, {}, { country: "ZZ" }, { country: "IN", title: "x".repeat(61) }, { country: "IN", title: "bad\nname" }]) {
    expect(parseRoomCreate(input)).toBeNull();
  }
  expect(parseRoomSwipe({ tmdbId: 278, liked: true })).toEqual({ tmdbId: 278, liked: true });
  for (const input of [{ tmdbId: -1, liked: true }, { tmdbId: 2.5, liked: true }, { tmdbId: 1, liked: "yes" }, { liked: false }]) {
    expect(parseRoomSwipe(input)).toBeNull();
  }
  expect(isRoomId("a".repeat(32))).toBe(true);
  expect(isRoomToken("b".repeat(64))).toBe(true);
  expect(isRoomId("friday" )).toBe(false);
  expect(isRoomToken("name@example.com")).toBe(false);
});

it("only accepts three distinct numeric seed IDs while leaving normal room creation unchanged", () => {
  expect(parseRoomCreate({ country: "IN", seedIds: [278, 680, 862] })).toEqual({ country: "IN", title: null, seedIds: [278, 680, 862] });
  for (const seedIds of [null, [], [1, 2], [1, 2, 3, 4], [1, 2, 2], [1, 2, "3"], [1, 2, 2147483648], [1, 2, -3]]) {
    expect(parseRoomCreate({ country: "IN", seedIds })).toBeNull();
  }
});
