const key = (id: string) => `watchlog:poll-delete:${id}`;
const fallback = new Map<string, string>();

export function savePollCreatorToken(id: string, token: string) {
  try { localStorage.setItem(key(id), token); }
  catch { fallback.set(id, token); }
}

export function pollCreatorToken(id: string) {
  try { return localStorage.getItem(key(id)) ?? fallback.get(id); }
  catch { return fallback.get(id); }
}

export function forgetPollCreatorToken(id: string) {
  fallback.delete(id);
  try { localStorage.removeItem(key(id)); }
  catch { /* Storage may be disabled. */ }
}
