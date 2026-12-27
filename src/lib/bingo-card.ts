import type { BoardProgress, ChallengeBadge } from "./challenges";
import { WATCHLOG_SHARE_URL } from "./share-links";
import { poster } from "./taste-card";

export const BINGO_SHARE_URL = new URL("/challenges", WATCHLOG_SHARE_URL).toString();

export function bingoSummary({ board, filled, lines }: BoardProgress) {
  return `${board.title} · ${filled}/9 squares · ${lines.length} bingo ${lines.length === 1 ? "line" : "lines"}`;
}

export const bingoInvite = (progress: BoardProgress) => `My Cinephile Bingo: ${bingoSummary(progress)}\nPlay your own board on Watchlog. No signup.\n${BINGO_SHARE_URL}`;

/** Draws only the square labels and public film titles and posters; never diary notes or account data. */
export async function createBingoCard(progress: BoardProgress, badges: ChallengeBadge[]) {
  const { board, films, lines } = progress;
  const [{ default: qrcode }, images] = await Promise.all([
    import("qrcode-generator"),
    Promise.all(films.map(film => poster(film?.movie.posterUrl ?? null))),
    document.fonts.ready,
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Image creation is unavailable in this browser.");
  const family = getComputedStyle(document.body).fontFamily;
  const font = (size: number, weight = 500) => { ctx.font = `${weight} ${size}px ${family}`; };
  const wrap = (text: string, width: number, max: number) => {
    const rows: string[] = [];
    for (const word of text.slice(0, 160).split(/\s+/)) {
      const next = rows.length ? `${rows[rows.length - 1]} ${word}` : word;
      if (rows.length && ctx.measureText(next).width <= width) rows[rows.length - 1] = next;
      else rows.push(word);
    }
    return rows.slice(0, max).map((row, index) => {
      let value = row + (index === max - 1 && rows.length > max ? "…" : "");
      while (value.length > 1 && ctx.measureText(value).width > width) value = `${Array.from(value.replace(/…$/, "")).slice(0, -1).join("")}…`;
      return value;
    });
  };

  ctx.fillStyle = "#101314";
  ctx.fillRect(0, 0, 1080, 1920);
  ctx.fillStyle = "#ff8067";
  font(54, 700);
  ctx.fillText("watchlog.", 78, 120);
  ctx.fillStyle = "#a6afaf";
  font(21);
  ctx.textAlign = "right";
  ctx.fillText("CINEPHILE BINGO", 1002, 110);
  ctx.textAlign = "left";
  ctx.fillStyle = "#f3f2eb";
  font(76, 650);
  ctx.fillText(wrap(board.title, 924, 1)[0], 78, 250);
  ctx.fillStyle = "#b7c0bf";
  font(28);
  ctx.fillText(board.subtitle, 78, 310);

  const width = 292, height = 370, gap = 24;
  films.forEach((film, index) => {
    const x = 78 + (index % 3) * (width + gap);
    const y = 370 + Math.floor(index / 3) * (height + gap);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 16);
    ctx.clip();
    ctx.fillStyle = film ? "#344648" : "#191f20";
    ctx.fillRect(x, y, width, height);
    const art = images[index];
    if (art) {
      const scale = Math.max(width / art.naturalWidth, height / art.naturalHeight);
      const cropWidth = width / scale, cropHeight = height / scale;
      ctx.drawImage(art, (art.naturalWidth - cropWidth) / 2, (art.naturalHeight - cropHeight) / 2, cropWidth, cropHeight, x, y, width, height);
    }
    if (film) {
      ctx.fillStyle = "#101314d9";
      ctx.fillRect(x, y + height - 150, width, 150);
      ctx.fillStyle = "#ff8067";
      font(20, 700);
      ctx.fillText(`✓ ${wrap(board.squares[index].label.toUpperCase(), width - 58, 1)[0]}`, x + 18, y + height - 112);
      ctx.fillStyle = "#f3f2eb";
      font(30, 600);
      wrap(film.movie.title, width - 36, 2).forEach((row, line) => ctx.fillText(row, x + 18, y + height - 68 + line * 38));
    } else {
      ctx.fillStyle = "#dce4df";
      font(34, 600);
      ctx.textAlign = "center";
      const rows = wrap(board.squares[index].label, width - 36, 3);
      rows.forEach((row, line) => ctx.fillText(row, x + width / 2, y + height / 2 + (line - (rows.length - 1) / 2) * 44));
    }
    ctx.restore();
    if (lines.some(line => line.includes(index))) {
      ctx.strokeStyle = "#ff8067";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.roundRect(x, y, width, height, 16);
      ctx.stroke();
    }
  });

  ctx.fillStyle = "#f3f2eb";
  font(44, 650);
  ctx.fillText(`${progress.filled}/9 squares · ${lines.length} bingo ${lines.length === 1 ? "line" : "lines"}`, 78, 1615);
  const earned = badges.filter(badge => badge.earned).map(badge => badge.label);
  ctx.fillStyle = "#b7c0bf";
  font(26);
  wrap(earned.length ? `Badges: ${earned.join(" · ")}` : "First badge: one square away.", 700, 2).forEach((row, line) => ctx.fillText(row, 78, 1665 + line * 36));
  ctx.fillStyle = "#f3f2eb";
  font(32, 600);
  ctx.fillText("Play your own board.", 78, 1775);
  ctx.fillStyle = "#ff8067";
  font(28);
  ctx.fillText("watchlog.mynk322.in/challenges", 78, 1825);
  ctx.fillStyle = "#a6afaf";
  font(18);
  ctx.fillText("Movie data & images: TMDB  ·  Made with Watchlog", 78, 1880);

  const qr = qrcode(0, "M");
  qr.addData(BINGO_SHARE_URL);
  qr.make();
  const count = qr.getModuleCount();
  const cell = Math.floor(190 / (count + 8));
  const offset = Math.floor((190 - count * cell) / 2);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.roundRect(812, 1680, 190, 190, 12); ctx.fill();
  ctx.fillStyle = "#101314";
  for (let row = 0; row < count; row++) for (let col = 0; col < count; col++) {
    if (qr.isDark(row, col)) ctx.fillRect(812 + offset + col * cell, 1680 + offset + row * cell, cell, cell);
  }
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Could not create the image. You can still copy your invite.");
  return new File([blob], `watchlog-bingo-${board.id}.png`, { type: "image/png" });
}
