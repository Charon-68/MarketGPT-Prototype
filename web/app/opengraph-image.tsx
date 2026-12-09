import { ImageResponse } from "next/og";

// The link preview for every page. It is generic on purpose: the portal and report routes
// inherit it, so no client name or number can leak into a shared link.
export const alt = "MarketGPT: the AI analyst for agencies that never makes up a number";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// A fixed, seeded sky so the image is identical on every build.
function stars(count: number) {
  let seed = 42;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  return Array.from({ length: count }, () => ({
    x: Math.round(rand() * 1200),
    y: Math.round(rand() * 630),
    r: rand() < 0.12 ? 3 : rand() < 0.5 ? 2 : 1,
    o: 0.25 + rand() * 0.6,
  }));
}

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: "radial-gradient(ellipse 900px 520px at 50% 0%, #15132e 0%, #05050a 70%)",
          color: "#f5f5f7",
          position: "relative",
        }}
      >
        {stars(70).map((s, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              left: s.x,
              top: s.y,
              width: s.r,
              height: s.r,
              borderRadius: 9999,
              background: "#ffffff",
              opacity: s.o,
            }}
          />
        ))}

        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 14,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 30,
              fontWeight: 700,
              color: "#fff",
              background: "linear-gradient(135deg, #5b5bf0, #2cc5b4)",
            }}
          >
            M
          </div>
          <div style={{ fontSize: 36, fontWeight: 600, letterSpacing: -0.5 }}>MarketGPT</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div style={{ fontSize: 74, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2, maxWidth: 980 }}>
            The AI analyst for agencies that never makes up a number
          </div>
          <div style={{ fontSize: 28, color: "#a1a1b5", maxWidth: 900 }}>
            Every figure in every answer is bound to the SQL that produced it.
          </div>
        </div>

        <div style={{ display: "flex", fontSize: 22, color: "#8a8aa0" }}>
          Concept build · not affiliated with YPoint Combinator
        </div>
      </div>
    ),
    size,
  );
}
