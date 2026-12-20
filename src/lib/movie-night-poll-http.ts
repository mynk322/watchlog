import "server-only";
import { NextResponse, type NextRequest } from "next/server";

const BODY_LIMIT = 1024;

export function pollResponse(body: object, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...(status === 429 ? { "Retry-After": "60" } : {}) },
  });
}

export const pollError = (error: string, status: number) => pollResponse({ error }, status);
export const pollUnavailable = () => pollError("Shared polls are temporarily unavailable.", 503);
export const pollMissing = () => pollError("This poll has expired, was deleted, or doesn’t exist.", 404);
export const pollLimited = () => pollError("Too many poll requests. Try again shortly.", 429);

export function samePollOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return request.headers.get("sec-fetch-site") !== "cross-site" &&
    (origin === null || origin === request.nextUrl.origin);
}

export async function pollJson(request: Request): Promise<unknown> {
  if (!request.body || request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json" ||
    Number(request.headers.get("content-length")) > BODY_LIMIT) return null;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(BODY_LIMIT);
  let offset = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, offset)));
      if (offset + value.byteLength > BODY_LIMIT) {
        void reader.cancel().catch(() => {});
        return null;
      }
      bytes.set(value, offset);
      offset += value.byteLength;
    }
  } catch { return null; }
  finally { reader.releaseLock(); }
}
