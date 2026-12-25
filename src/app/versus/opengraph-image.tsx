import { ImageResponse } from "next/og";

export const alt = "2-Film Versus · My Top 5 Versus Winners";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px", color: "#f3f6ef", background: "#101a18", backgroundImage: "radial-gradient(ellipse at 88% 12%, #315347 0%, #101a18 72%)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 34, fontWeight: 700, color: "#b8f2ce" }}>watchlog.</span>
        <span style={{ fontSize: 20, letterSpacing: 4, color: "#b8f2ce" }}>THE TASTE CALIBRATOR</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 42 }}>
        <div style={{ display: "flex", flexDirection: "column", width: 670 }}>
          <span style={{ color: "#b8f2ce", fontSize: 30 }}>2-Film Versus</span>
          <span style={{ fontSize: 77, fontWeight: 700, lineHeight: 1.05 }}>My Top 5 Versus Winners</span>
        </div>
        <div style={{ display: "flex", position: "relative", alignItems: "center", justifyContent: "center", gap: 12, width: 350 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 138, height: 210, borderRadius: 16, border: "2px solid #b8f2ce", background: "#223d32", color: "#b8f2ce", fontSize: 72, transform: "rotate(-9deg)" }}>A</div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 138, height: 210, borderRadius: 16, border: "2px solid #f7b8a8", background: "#3c292b", color: "#f7b8a8", fontSize: 72, transform: "rotate(9deg)" }}>B</div>
          <span style={{ position: "absolute", left: 144, top: 75, display: "flex", alignItems: "center", justifyContent: "center", width: 62, height: 62, borderRadius: 31, background: "#101a18", color: "#f3f6ef", fontSize: 22 }}>VS</span>
        </div>
      </div>
      <span style={{ fontSize: 28, color: "#b8cfbf" }}>Two films. One winner. Five rounds to find your taste.</span>
    </div>,
    size,
  );
}
