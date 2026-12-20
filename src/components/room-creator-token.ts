const key = (id: string) => `watchlog:room-delete:${id}`;
const fallback = new Map<string, string>();
export function saveRoomCreatorToken(id: string, token: string) {
  try { localStorage.setItem(key(id), token); }
  catch { fallback.set(id, token); }
}
export function roomCreatorToken(id: string) {
  try { return localStorage.getItem(key(id)) ?? fallback.get(id); }
  catch { return fallback.get(id); }
}
export function forgetRoomCreatorToken(id: string) {
  fallback.delete(id);
  try { localStorage.removeItem(key(id)); }
  catch { /* Storage may be disabled. */ }
}
