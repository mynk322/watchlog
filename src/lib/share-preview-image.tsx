import { ImageResponse } from "next/og";
import React from "react";
import { PREVIEW_SIZE, type SharePreview } from "./share-preview";

/** Fixed catalog artwork only; a link can never choose a fetch URL. */
export async function previewPoster(url: string | null): Promise<string | null> {
  if (!url || !/^https:\/\/image\.tmdb\.org\/t\/p\/w500\/[A-Za-z0-9]+\.(jpg|png)$/.test(url)) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2500), redirect: "error", next: { revalidate: 86400 } });
    const type = response.headers.get("content-type")?.split(";")[0];
    if (!response.ok || !type || !["image/jpeg", "image/png"].includes(type)) return null;
    if (Number(response.headers.get("content-length")) > 3_000_000) return null;
    const data = await response.arrayBuffer();
    if (!data.byteLength || data.byteLength > 3_000_000) return null;
    return `data:${type};base64,${Buffer.from(data).toString("base64")}`;
  } catch { return null; }
}

function TasteTickets() {
  return <div style={{ display: "flex", position: "relative", width: 350, height: 380 }}>
    {[{ label: "YOU", left: 0, top: 5, color: "#b8f2ce", rotation: "-12deg" }, { label: "THEM", left: 120, top: 65, color: "#e7c9f7", rotation: "12deg" }].map(ticket => (
      <div key={ticket.label} style={{ position: "absolute", left: ticket.left, top: ticket.top, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between", width: 207, height: 295, padding: "27px 18px", borderRadius: 20, border: `2px solid ${ticket.color}`, background: "#1b2927", transform: `rotate(${ticket.rotation})`, boxShadow: "0 18px 40px #0006" }}>
        <span style={{ fontSize: 24, letterSpacing: 5, color: ticket.color }}>{ticket.label}</span>
        <svg width="94" height="90" viewBox="0 0 100 90"><path d="M50 81 13 46C-10 20 24-9 50 17 76-9 110 20 87 46Z" fill={ticket.color}/></svg>
        <div style={{ display: "flex", gap: 7 }}>{[0, 1, 2, 3, 4].map(n => <div key={n} style={{ width: 22, height: 7, borderRadius: 4, background: ticket.color, opacity: 1 - n * .12 }}/>)}</div>
      </div>
    ))}
  </div>;
}

function PosterCollage({ posters, filmCount }: { posters: string[]; filmCount?: number }) {
  const slots = [0, 1, 2, 3];
  const extraCount = filmCount && filmCount > 4 ? filmCount - 4 : 0;
  return (
    <div style={{ display: "flex", position: "relative", width: 344, height: 408, flexWrap: "wrap", gap: 14, alignContent: "center", justifyContent: "center" }}>
      {slots.map((slot) => {
        const src = posters[slot];
        return src ? (
          // Artwork is pre-fetched with a timeout; invalid bytes trigger the illustrated fallback.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={slot}
            src={src}
            alt=""
            width={158}
            height={194}
            style={{ borderRadius: 14, objectFit: "cover", border: "2px solid #35473e", boxShadow: "0 14px 32px #0008" }}
          />
        ) : (
          <div
            key={slot}
            style={{
              width: 158,
              height: 194,
              borderRadius: 14,
              border: "2px solid #35473e",
              background: slot % 2 === 0 ? "linear-gradient(150deg, #274437, #162420)" : "linear-gradient(150deg, #2f232c, #191a20)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
            }}
          >
            <svg width="44" height="44" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="44" stroke="#b8f2ce" strokeWidth="3" fill="none" />
              <path d="m41 31 28 19-28 19Z" fill="#b8f2ce" />
            </svg>
            <span style={{ fontSize: 12, letterSpacing: 2, color: "#b8f2ce" }}>WATCHLOG</span>
          </div>
        );
      })}
      {extraCount > 0 && (
        <div
          style={{
            position: "absolute",
            right: 8,
            bottom: 4,
            display: "flex",
            padding: "6px 14px",
            borderRadius: 999,
            background: "#101a18ee",
            border: "1.5px solid #b8f2ce",
            color: "#b8f2ce",
            fontSize: 16,
            fontWeight: 700,
          }}
        >
          +{extraCount} more
        </div>
      )}
    </div>
  );
}

function DoubleFeaturePosters({ posters }: { posters: (string | null)[] }) {
  const slots = [0, 1];
  return (
    <div style={{ display: "flex", position: "relative", width: 390, height: 390, alignItems: "center", justifyContent: "center", gap: 18 }}>
      {slots.map((slot) => {
        const src = posters[slot];
        return src ? (
          // Artwork is pre-fetched with a timeout; invalid bytes trigger the illustrated fallback.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={slot}
            src={src}
            alt=""
            width={182}
            height={273}
            style={{
              borderRadius: 16,
              objectFit: "cover",
              border: "2px solid #456857",
              boxShadow: "0 18px 40px #0009",
              transform: slot === 0 ? "rotate(-4deg) translateY(-10px)" : "rotate(4deg) translateY(12px)",
            }}
          />
        ) : (
          <div
            key={slot}
            style={{
              width: 182,
              height: 273,
              borderRadius: 16,
              border: "2px solid #456857",
              background: slot === 0 ? "linear-gradient(155deg, #274839, #15231f)" : "linear-gradient(155deg, #322436, #181a22)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 14,
              transform: slot === 0 ? "rotate(-4deg) translateY(-10px)" : "rotate(4deg) translateY(12px)",
              boxShadow: "0 18px 40px #0009",
            }}
          >
            <svg width="56" height="56" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="44" stroke="#b8f2ce" strokeWidth="3" fill="none" />
              <path d="m41 31 28 19-28 19Z" fill="#b8f2ce" />
            </svg>
            <span style={{ fontSize: 15, letterSpacing: 2, color: "#b8f2ce" }}>{slot === 0 ? "FEATURE 1" : "FEATURE 2"}</span>
          </div>
        );
      })}
      <div
        style={{
          position: "absolute",
          left: 168,
          top: 168,
          width: 54,
          height: 54,
          borderRadius: 999,
          background: "#b8f2ce",
          color: "#101a18",
          border: "3px solid #101a18",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 32,
          fontWeight: 800,
          boxShadow: "0 8px 24px #0009",
        }}
      >
        +
      </div>
    </div>
  );
}

function WrappedPosters({ films, posters }: { films: NonNullable<SharePreview["films"]>; posters: (string | null)[] }) {
  return <div style={{ display: "flex", gap: 14 }}>
    {films.map((film, index) => <div key={index} style={{ display: "flex", flexDirection: "column", width: 150, gap: 12 }}>
      {posters[index] ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={posters[index]!} alt="" width={150} height={225} style={{ borderRadius: 14, objectFit: "cover" }}/>
      ) : <div style={{ width: 150, height: 225, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 14, border: "2px solid #59806d", background: "linear-gradient(150deg, #294c3d, #182824)", fontSize: 48, color: "#b8f2ce" }}>{`0${index + 1}`}</div>}
      <span style={{ fontSize: 17, lineHeight: 1.3, color: "#f3f6ef", wordBreak: "break-word" }}>{film.title}</span>
    </div>)}
  </div>;
}

function WrappedCard({ preview, posters }: { preview: SharePreview; posters: (string | null)[] }) {
  const films = preview.films ?? [];
  return <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "space-between", gap: 32 }}>
    <div style={{ display: "flex", flexDirection: "column", width: films.length ? 560 : 1000, gap: 20 }}>
      <span style={{ fontSize: 26, color: "#b8f2ce" }}>{preview.period ? `${preview.period} in film` : "Monthly · All-time"}</span>
      <div style={{ display: "flex", fontSize: 62, lineHeight: 1.06, fontWeight: 700, letterSpacing: -2 }}>{preview.heading}</div>
      <span style={{ fontSize: 26, color: "#f3f6ef", lineHeight: 1.35 }}>{preview.detail}</span>
      {!!preview.genres?.length && <span style={{ fontSize: 22, color: "#b0c1b9" }}>{preview.genres.join(" · ")}</span>}
      {!!preview.director && <span style={{ fontSize: 22, color: "#b0c1b9" }}>{`Most-loved director: ${preview.director}`}</span>}
    </div>
    {!!films.length && <WrappedPosters films={films} posters={posters}/>}
  </div>;
}

function PreviewCard({ preview, poster, posters }: { preview: SharePreview; poster: string | null; posters: (string | null)[] }) {
  const taste = preview.kind === "taste";
  const film = preview.kind === "film";
  const list = preview.kind === "list";
  const roulette = preview.kind === "roulette";
  const doubleFeature = preview.kind === "double-feature";
  const wrapped = preview.kind === "wrapped";
  const bracket = preview.kind === "bracket";
  const badge = roulette ? "MOVIE NIGHT WHEEL" : wrapped ? "CINEMA WRAPPED" : taste ? "A TASTE INVITE" : doubleFeature ? "DOUBLE FEATURE NIGHT" : list ? "CURATED MOVIE LIST" : film ? "SHARED WITH YOU" : bracket ? "TONIGHT’S PICK" : "FOLLOW YOUR TASTE";
  const footerCta = roulette
    ? "Spin your own wheel"
    : wrapped
    ? "Get your Cinema Wrapped"
    : taste
    ? "Compare your taste"
    : doubleFeature
      ? "Open double feature · Save both"
      : list
        ? "Swipe this list · Save to Watchlist"
        : film
          ? "Find your next great watch"
          : bracket ? "Play the same bracket" : "Find your people. Find your films.";
  return <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: "45px 56px 36px", background: "#101a18", backgroundImage: "radial-gradient(ellipse at 95% 5%, #28483d 0%, #101a18 70%)", color: "#f3f6ef" }}>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
        <svg width="34" height="34" viewBox="0 0 34 34"><rect width="34" height="34" rx="10" fill="#b8f2ce"/><path d="m9 10 4 15 4-10 4 10 4-15" fill="none" stroke="#101a18" strokeWidth="3" strokeLinejoin="round"/></svg>
        <span style={{ fontSize: 31, fontWeight: 700, letterSpacing: -1 }}>watchlog</span>
      </div>
      <span style={{ fontSize: 17, color: "#b8f2ce", letterSpacing: 2 }}>{badge}</span>
    </div>
    {wrapped ? <WrappedCard preview={preview} posters={posters}/> : <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "space-between", gap: 32 }}>
      <div style={{ display: "flex", flexDirection: "column", width: doubleFeature ? 650 : list ? 680 : 700, gap: 20 }}>
        {film && <span style={{ fontSize: 23, color: "#b8f2ce" }}>Worth watching together?</span>}
        {list && <span style={{ fontSize: 22, color: "#b8f2ce" }}>Shared custom list</span>}
        {roulette && <span style={{ fontSize: 23, color: "#b8f2ce" }}>{preview.url.includes("?") ? "Tonight’s pick" : "Movie night, decided"}</span>}
        {doubleFeature && <span style={{ fontSize: 22, color: "#b8f2ce" }}>{preview.connectionLabel || "Curated double bill"}</span>}
        <div style={{ display: "flex", flexDirection: "column", fontSize: taste ? 66 : preview.heading.length > 36 ? 48 : 60, lineHeight: 1.06, fontWeight: 700, letterSpacing: -2, wordBreak: "break-word" }}>
          {taste ? ["Your taste.", "Their taste.", "Movie night, sorted."].map((line, index) => <div key={line} style={{ display: "flex", color: index === 2 ? "#b8f2ce" : "#f3f6ef" }}>{line}</div>) : preview.heading}
        </div>
        <span style={{ fontSize: 24, color: "#b0c1b9", lineHeight: 1.35 }}>{preview.detail}</span>
      </div>
      {doubleFeature ? (
        <DoubleFeaturePosters posters={posters} />
      ) : list ? (
        <PosterCollage posters={posters.filter((src): src is string => Boolean(src))} filmCount={preview.filmCount} />
      ) : taste || !(film || roulette || bracket) ? <TasteTickets/> : poster ? (
        // Artwork is pre-fetched with a timeout; invalid bytes trigger the illustrated fallback.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={poster} alt="" width={258} height={387} style={{ borderRadius: 15, objectFit: "cover", boxShadow: "0 16px 40px #0007" }}/>
      ) : <div style={{ width: 258, height: 360, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 28, border: "2px solid #59806d", borderRadius: 20, background: "linear-gradient(150deg, #294c3d, #182824)" }}>
        <svg width="105" height="105" viewBox="0 0 100 100"><circle cx="50" cy="50" r="47" stroke="#b8f2ce" strokeWidth="2" fill="none"/><path d="m40 28 31 22-31 22Z" fill="#b8f2ce"/></svg>
        <span style={{ fontSize: 19, letterSpacing: 3, color: "#b8f2ce" }}>YOUR NEXT PICK</span>
      </div>}
    </div>}
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 20, borderTop: "1px solid #35473e" }}>
      <span style={{ fontSize: 22, color: "#b8f2ce" }}>{footerCta}<span style={{ color: "#b0c1b9" }}> · No signup needed</span></span>
      <span style={{ fontSize: 19, color: "#b0c1b9" }}>watchlog.mynk322.in</span>
    </div>
  </div>;
}

/** Buffer before responding so even a corrupt upstream image degrades to a valid PNG. */
export async function renderSharePreview(preview: SharePreview) {
  const multiPoster = preview.kind === "list" || preview.kind === "double-feature";
  const poster = multiPoster ? null : await previewPoster(preview.posterUrl);
  // Double-feature and wrapped keep empty slots so artwork stays in its own slot.
  const posters = preview.kind === "double-feature"
    ? await Promise.all((preview.posterUrls ?? []).slice(0, 2).map(url => previewPoster(url)))
    : preview.kind === "list"
      ? (await Promise.all((preview.posterUrls ?? []).slice(0, 4).map(previewPoster))).filter((src): src is string => Boolean(src))
      : await Promise.all((preview.films ?? []).map(film => previewPoster(film.posterUrl)));
  let image: ArrayBuffer;
  try {
    image = await new ImageResponse(<PreviewCard preview={preview} poster={poster} posters={posters}/>, PREVIEW_SIZE).arrayBuffer();
  } catch (error) {
    if (!poster && !posters.some(Boolean)) throw error;
    image = await new ImageResponse(<PreviewCard preview={preview} poster={null} posters={[]}/>, PREVIEW_SIZE).arrayBuffer();
  }
  return new Response(image, { headers: {
    "Content-Type": "image/png",
    "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
    "X-Content-Type-Options": "nosniff",
  } });
}
