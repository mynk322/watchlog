const prefix = "watchlog:offline:v1:";

function readSnapshot() {
  try {
    const scope = localStorage.getItem(prefix + "active");
    if (!scope || (scope !== "guest" && !scope.startsWith("account:"))) return null;
    const raw = localStorage.getItem(prefix + scope);
    return raw && raw.length <= 500_000 ? JSON.parse(raw) : null;
  } catch { return null; }
}

function renderList(name, data, limit) {
  const list = document.getElementById(name + "-items");
  const entries = Array.isArray(data) ? data.slice(0, limit).filter(movie =>
    typeof movie?.title === "string" && movie.title.trim() && movie.title.length <= 300,
  ) : [];
  list.replaceChildren(...entries.map(movie => {
    const item = document.createElement("li");
    const year = Number.isInteger(movie.releaseYear) && movie.releaseYear > 1800 && movie.releaseYear < 2200;
    item.textContent = movie.title + (year ? ` (${movie.releaseYear})` : "");
    return item;
  }));
  list.hidden = entries.length === 0;
  document.getElementById(name + "-empty").hidden = !list.hidden;
}

function render() {
  const stored = readSnapshot();
  renderList("watchlist", stored?.watchlist, 100);
  renderList("picks", stored?.picks, 9);
}

if (location.pathname === "/library") {
  document.getElementById("offline-lists").prepend(document.getElementById("watchlist"));
}
window.addEventListener("pageshow", render);
window.addEventListener("storage", event => { if (!event.key || event.key.startsWith(prefix)) render(); });
render();
