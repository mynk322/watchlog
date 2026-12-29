import type { DiscoveryMovie } from "./discovery-types";
import { loadCardPoster } from "./taste-card";
import { summarizeVersusWinners, VERSUS_ROUND_COUNT } from "./versus";

export async function createVersusCard(winners: readonly DiscoveryMovie[]) {
  const films = winners.slice(0, VERSUS_ROUND_COUNT);
  if (!films.length) throw new Error("Pick a winner before downloading a card.");

  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 720;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Image creation is unavailable in this browser.");
  const images = await Promise.all(films.map(movie => loadCardPoster(movie.posterUrl)));
  const { genres, vibe } = summarizeVersusWinners(films);

  ctx.fillStyle = "#101a18";
  ctx.fillRect(0, 0, 1200, 720);
  const glow = ctx.createRadialGradient(1050, 0, 50, 1050, 0, 900);
  glow.addColorStop(0, "#315347");
  glow.addColorStop(1, "#101a18");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1200, 720);
  ctx.fillStyle = "#b8f2ce";
  ctx.font = "bold 32px system-ui";
  ctx.fillText("watchlog.", 50, 66);
  ctx.textAlign = "right";
  ctx.font = "bold 20px system-ui";
  ctx.fillText("2-FILM VERSUS", 1150, 66);
  ctx.textAlign = "left";
  ctx.fillStyle = "#f3f6ef";
  ctx.font = "bold 63px system-ui";
  ctx.fillText("My Top 5 Versus Winners", 50, 154, 1100);
  ctx.fillStyle = "#b8f2ce";
  ctx.font = "bold 32px system-ui";
  ctx.fillText(vibe, 50, 212, 1100);
  ctx.fillStyle = "#cad7ce";
  ctx.font = "23px system-ui";
  ctx.fillText(genres.join("  ·  "), 50, 249, 1100);

  films.forEach((film, i) => {
    const x = 50 + i * 224, y = 282, width = 204, height = 306;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 12);
    ctx.clip();
    const image = images[i];
    if (image) {
      const cropWidth = Math.min(image.naturalWidth, image.naturalHeight * width / height);
      const cropHeight = Math.min(image.naturalHeight, image.naturalWidth * height / width);
      ctx.drawImage(image, (image.naturalWidth - cropWidth) / 2, (image.naturalHeight - cropHeight) / 2, cropWidth, cropHeight, x, y, width, height);
    } else {
      ctx.fillStyle = i % 2 ? "#3c292b" : "#254338";
      ctx.fillRect(x, y, width, height);
      ctx.fillStyle = i % 2 ? "#f7b8a8" : "#b8f2ce";
      ctx.font = "italic 74px Georgia";
      ctx.textAlign = "center";
      ctx.fillText("w.", x + width / 2, y + 178);
    }
    ctx.restore();
    ctx.fillStyle = "#101a18";
    ctx.fillRect(x + 8, y + 8, 36, 31);
    ctx.fillStyle = "#b8f2ce";
    ctx.font = "bold 17px system-ui";
    ctx.fillText(String(i + 1).padStart(2, "0"), x + 15, y + 30);
    ctx.fillStyle = "#f3f6ef";
    ctx.font = "bold 21px system-ui";
    ctx.fillText(film.title, x, 620, width);
    ctx.fillStyle = "#cad7ce";
    ctx.font = "19px system-ui";
    if (film.releaseYear) ctx.fillText(String(film.releaseYear), x, 650);
  });

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("The card could not be exported.")), "image/png");
  });
}
