import "server-only";
import { pollError, pollResponse } from "./movie-night-poll-http";
export { pollJson as roomJson, samePollOrigin as sameRoomOrigin } from "./movie-night-poll-http";
export const roomError = pollError;
export const roomResponse = pollResponse;
export const roomUnavailable = () => roomError("Swipe Together is temporarily unavailable. Please try again later.", 503);
export const roomMissing = () => roomError("This room has expired, was deleted, or doesn’t exist.", 404);
export const roomLimited = () => roomError("Too many room requests. Please wait a minute and try again.", 429);
