import { getImageProps } from "next/image";
import type { DiscoveryMovie } from "./discovery-types";
import { WATCHLOG_SHARE_URL } from "./share-links";
import { movieShareUrl } from "./share-links";
import type { WeekInFilm } from "./week-in-film";

export function loadCardPoster(url: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise(resolve => {
    const image = new Image();
    const finish = (value: HTMLImageElement | null) => {
      clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), 6000);
    image.crossOrigin = "anonymous";
    image.onload = () => finish(image.naturalWidth ? image : null);
    image.onerror = () => finish(null);
    try {
      // TMDB posters display cross-origin but do not consistently permit canvas reads.
      // Use Next's configured, same-origin image optimizer rather than tainting the card.
      image.src = getImageProps({ src: url, alt: "", width: 192, height: 288, quality: 75 }).props.src;
    } catch { finish(null); }
  });
}

/** Render only the public movie metadata shown in the preview; no account data. */
export async function createTasteCard(movies: DiscoveryMovie[], genres: string[], week?: WeekInFilm) {
  const favourites = movies.slice(0, 6);
  if (!favourites.length && !week) throw new Error("Choose a favourite before making a taste card.");
  const [{ default: qrcode }, images] = await Promise.all([
    import("qrcode-generator"),
    Promise.all(favourites.map(movie => loadCardPoster(movie.posterUrl))),
    document.fonts.ready,
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Image creation is unavailable in this browser.");
  const family = getComputedStyle(document.body).fontFamily;
  const font = (size: number, weight = 500) => { ctx.font = `${weight} ${size}px ${family}`; };
  const lines = (text: string, x: number, y: number, width: number, height: number) => {
    const words = text.trim().slice(0, 240).split(/\s+/);
    const rows: string[] = [];
    let row = "";
    for (const word of words) {
      const next = row ? `${row} ${word}` : word;
      if (row && ctx.measureText(next).width > width) { rows.push(row); row = word; }
      else row = next;
    }
    rows.push(row);
    rows.slice(0, 2).forEach((value, index) => {
      let display = value + (index === 1 && rows.length > 2 ? "…" : "");
      while (ctx.measureText(display).width > width && display.length > 1) display = Array.from(display.replace(/…$/, "")).slice(0, -1).join("") + "…";
      ctx.fillText(display, x, y + index * height);
    });
  };

  ctx.fillStyle = "#101314";
  ctx.fillRect(0, 0, 1080, 1920);
  const glow = ctx.createRadialGradient(1080, 0, 10, 1080, 0, 1100);
  glow.addColorStop(0, "#753c3155");
  glow.addColorStop(1, "#10131400");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1080, 1920);
  ctx.fillStyle = "#ff8067";
  font(54, 700);
  ctx.fillText("watchlog.", 78, 120);
  ctx.fillStyle = "#a6afaf";
  font(21);
  ctx.textAlign = "right";
  ctx.fillText(week ? "THE WEEKLY EDIT" : "MY TASTE IN STORIES", 1002, 110);
  ctx.textAlign = "left";
  if (week) {
    ctx.fillStyle = "#b7c0bf";
    font(29);
    ctx.fillText(week.range.toUpperCase(), 78, 230);
    ctx.fillStyle = "#f3f2eb";
    font(90, 650);
    ctx.fillText("Your Week", 78, 345);
    ctx.font = "italic 96px Georgia, serif";
    ctx.fillText("in Film.", 78, 450);
    ctx.fillStyle = "#ff8067";
    font(22, 600);
    ctx.fillText(week.count ? "THIS WEEK’S CINEMA ARCHETYPE" : "THE NEXT SCENE IS YOURS", 78, 555);
    ctx.fillStyle = "#f3f2eb";
    font(64, 650);
    lines(week.archetype, 78, 645, 924, 76);
    ctx.fillStyle = "#b7c0bf";
    font(28);
    lines(week.reason, 78, 790, 900, 40);
    ctx.strokeStyle = "#3b4444";
    ctx.beginPath(); ctx.moveTo(78, 900); ctx.lineTo(1002, 900); ctx.stroke();
    ctx.fillStyle = "#ff8067";
    font(76, 650);
    ctx.fillText(String(week.count).padStart(2, "0"), 78, 1010);
    ctx.fillStyle = "#b7c0bf";
    font(26);
    ctx.fillText(week.count === 1 ? "FILM LOGGED" : "FILMS LOGGED", 78, 1060);
    ctx.fillStyle = "#f3f2eb";
    font(34, 600);
    lines(week.rhythm, 445, 990, 557, 44);
    ctx.fillStyle = "#b7c0bf";
    font(25);
    ctx.fillText("Miss a day? Milestones stay.", 445, 1090);
    if (week.top) {
      const x = 78, y = 1170, width = 230, height = 345;
      ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, width, height, 14); ctx.clip();
      ctx.fillStyle = "#344648"; ctx.fillRect(x, y, width, height);
      const art = images[0];
      if (art) {
        const scale = Math.max(width / art.naturalWidth, height / art.naturalHeight);
        const cropWidth = width / scale, cropHeight = height / scale;
        ctx.drawImage(art, (art.naturalWidth - cropWidth) / 2, (art.naturalHeight - cropHeight) / 2, cropWidth, cropHeight, x, y, width, height);
      } else {
        ctx.fillStyle = "#dce4df88"; ctx.font = "italic 100px Georgia, serif"; ctx.fillText("w.", x + 45, y + 205);
      }
      ctx.restore();
      ctx.fillStyle = "#ff8067"; font(23, 600); ctx.fillText(week.pickLabel.toUpperCase(), 355, 1220);
      ctx.fillStyle = "#f3f2eb"; font(48, 600); lines(week.top.title, 355, 1310, 647, 60);
      ctx.fillStyle = "#b7c0bf"; font(26); ctx.fillText(week.top.releaseYear ? String(week.top.releaseYear) : "A story that stayed.", 355, 1460);
    } else {
      ctx.fillStyle = "#f3f2eb"; ctx.font = "italic 68px Georgia, serif";
      lines("Make room for a good story.", 78, 1280, 924, 90);
      ctx.fillStyle = "#b7c0bf"; font(29);
      lines("Log a film you watch. Come back for your own little weekly premiere.", 78, 1470, 924, 42);
    }
    ctx.fillStyle = "#a6afaf"; font(22);
    ctx.fillText("Last 7 days · UTC · Films only · No private notes", 78, 1615);
  } else {
  ctx.fillStyle = "#f3f2eb";
  font(106, 650);
  ctx.fillText("My taste.", 78, 285);
  ctx.font = "italic 84px Georgia, serif";
  ctx.fillText("Your next watch.", 78, 390);
  ctx.fillStyle = "#b7c0bf";
  font(28);
  lines(genres.slice(0, 3).join("  ·  ") || "Good stories stay with you.", 78, 465, 924, 36);

  const singleRow = favourites.length <= 3;
  const width = favourites.length === 1 ? 408 : favourites.length === 2 ? 380 : 292;
  const height = width * 1.5;
  favourites.forEach((movie, index) => {
    const column = index % 3;
    const row = Math.floor(index / 3);
    const columns = Math.min(3, favourites.length - row * 3);
    const x = (1080 - (columns * width + (columns - 1) * 24)) / 2 + column * (width + 24);
    const y = singleRow ? (favourites.length === 3 ? 650 : 590) : 560 + row * 550;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 14);
    ctx.clip();
    const art = images[index];
    const shade = ctx.createLinearGradient(x, y, x + width, y + height);
    shade.addColorStop(0, "#3f5556");
    shade.addColorStop(1, "#28242b");
    ctx.fillStyle = shade;
    ctx.fillRect(x, y, width, height);
    if (art) {
      const scale = Math.max(width / art.naturalWidth, height / art.naturalHeight);
      const cropWidth = width / scale;
      const cropHeight = height / scale;
      ctx.drawImage(art, (art.naturalWidth - cropWidth) / 2, (art.naturalHeight - cropHeight) / 2, cropWidth, cropHeight, x, y, width, height);
    } else {
      ctx.fillStyle = "#dce4df55";
      ctx.font = "italic 150px Georgia, serif";
      ctx.fillText("w.", x + width / 5, y + height / 1.7);
    }
    ctx.restore();
    ctx.fillStyle = "#f3f2eb";
    font(singleRow ? 34 : 30, 600);
    lines(movie.title, x, y + height + 42, width, 39);
  });
  if (singleRow) {
    ctx.fillStyle = "#b7c0bf";
    font(25);
    ctx.fillText("A FEW OF MY FAVOURITES", 78, 1360);
    ctx.fillStyle = "#f3f2eb";
    ctx.font = "italic 68px Georgia, serif";
    lines(genres[0] ? `${genres[0]} at heart.` : "A soft spot for a great story.", 78, 1450, 924, 84);
  }
  }
  ctx.strokeStyle = "#303a3b";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(78, 1675); ctx.lineTo(1002, 1675); ctx.stroke();
  ctx.fillStyle = "#f3f2eb";
  font(36, 600);
  ctx.fillText("Find your next favourite.", 78, 1750);
  ctx.fillStyle = "#ff8067";
  font(30);
  ctx.fillText("watchlog.mynk322.in", 78, 1810);
  ctx.fillStyle = "#a6afaf";
  font(24);
  ctx.fillText(week ? "Start your own week. No signup." : "Build a taste that feels like you.", 78, 1855);
  font(18);
  ctx.fillText("Movie data & images: TMDB  ·  Made with Watchlog", 78, 1900);

  const qr = qrcode(0, "M");
  qr.addData(week?.top ? movieShareUrl(week.top) : WATCHLOG_SHARE_URL);
  qr.make();
  const count = qr.getModuleCount();
  const cell = Math.floor(190 / (count + 8));
  const offset = Math.floor((190 - count * cell) / 2);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.roundRect(812, 1700, 190, 190, 12); ctx.fill();
  ctx.fillStyle = "#101314";
  for (let row = 0; row < count; row++) for (let col = 0; col < count; col++) {
    if (qr.isDark(row, col)) ctx.fillRect(812 + offset + col * cell, 1700 + offset + row * cell, cell, cell);
  }
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Could not create the image. You can still copy your invite.");
  return new File([blob], week ? "watchlog-week-in-film.png" : "watchlog-my-taste.png", { type: "image/png" });
}
