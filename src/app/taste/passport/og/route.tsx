import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { decodeCinemaPassport, PASSPORT_STAMPS, type CinemaPassport } from "@/lib/cinema-passport";
import { movieKey } from "@/lib/discovery-types";
import { PREVIEW_SIZE } from "@/lib/share-preview";
import { previewPoster } from "@/lib/share-preview-image";
import { STARTER_CATALOG } from "@/lib/starter-catalog";

function Preview({ passport, posters }: { passport: CinemaPassport | null; posters: (string | null)[] }) {
  return <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "40px 52px", color: "#f2f7ef", background: "radial-gradient(ellipse at top right, #28483b, #101a18)" }}>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", color: "#b8f2ce", fontSize: 24, fontWeight: 700 }}>
      <span>watchlog. / TASTE PROFILE</span>
      {passport && <span style={{ color: "#ffd4ac" }}>{passport.streak} {passport.streak === 1 ? "week" : "weeks"} watch streak</span>}
    </div>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 28 }}>
      <div style={{ width: 475, display: "flex", flexDirection: "column", gap: 18 }}>
        <h1 style={{ fontSize: 72, letterSpacing: -4, display: "flex", flexDirection: "column", lineHeight: 1, margin: 0 }}>Cinema <span style={{ color: "#b8f2ce" }}>Passport.</span></h1>
        {passport ? <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
          {PASSPORT_STAMPS.map((label, i) => <div key={label} style={{ display: "flex", gap: 12, alignItems: "center", border: "1px dashed #729187", borderRadius: 9, background: "#203930", padding: "8px 12px", fontSize: 20 }}>
            <span style={{ color: "#b8f2ce", width: 86 }}>{label}</span><span style={{ maxWidth: 344, wordBreak: "break-word" }}>{passport.stamps[i] ?? "Not enough data yet"}</span>
          </div>)}
        </div> : <span style={{ fontSize: 25, color: "#baccc3" }}>Share favourite stories, places and filmmakers on one card.</span>}
      </div>
      <div style={{ display: "flex", width: 568, flexWrap: "wrap", gap: 12, justifyContent: "flex-end" }}>
        {(passport?.picks ?? [null, null, null, null]).map((pick, i) => <div key={pick ? movieKey(pick) : i} style={{ display: "flex", flexDirection: "column", gap: 5, width: 270 }}>
          {posters[i] ? (
            // eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders to PNG, not HTML.
            <img src={posters[i]!} alt="" width={270} height={139} style={{ objectFit: "cover", objectPosition: "center 30%", borderRadius: 10, border: "1px solid #54665b" }}/>
          ) : <div style={{ width: 270, height: 139, display: "flex", alignItems: "center", justifyContent: "center", background: i % 2 ? "#312841" : "#203930", borderRadius: 10, border: "1px solid #54665b", color: "#b8f2ce", fontSize: 32 }}>0{i + 1}</div>}
          {pick && <span style={{ fontSize: 19, lineHeight: 1.05, height: 40, overflow: "hidden", wordBreak: "break-word" }}>{pick.title}</span>}
        </div>)}
      </div>
    </div>
    <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid #54665b", paddingTop: 15, fontSize: 23 }}>
      <span style={{ color: "#b8f2ce" }}>Compare Your Taste with Mine</span><span style={{ color: "#baccc3" }}>No signup needed</span>
    </div>
  </div>;
}

export async function GET(request: NextRequest) {
  const passport = decodeCinemaPassport(request.nextUrl.searchParams.get("d"));
  const posters = await Promise.all((passport?.picks ?? []).map(pick => {
    const known = STARTER_CATALOG.find(movie => movieKey(movie) === movieKey(pick));
    return previewPoster(known?.posterUrl ?? null);
  }));
  const render = (artwork: (string | null)[]) =>
    new ImageResponse(<Preview passport={passport} posters={artwork}/>, PREVIEW_SIZE).arrayBuffer();
  let image: ArrayBuffer;
  try {
    image = await render(posters);
  } catch (error) {
    if (!posters.some(Boolean)) throw error;
    image = await render([]);
  }
  return new Response(image, { headers: {
    "Content-Type": "image/png",
    "Cache-Control": "public, max-age=3600, s-maxage=86400",
    "X-Content-Type-Options": "nosniff",
  } });
}
