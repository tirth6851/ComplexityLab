import { ImageResponse } from "next/og";
import { OG_IMAGE } from "@/lib/seo";

export const alt = OG_IMAGE.alt;
export const size = { width: OG_IMAGE.width, height: OG_IMAGE.height };
export const contentType = "image/png";

export default function Image() {
  // Literal hex because ImageResponse cannot resolve CSS variables; mirrors
  // --ink-950, --green-500 and the dark --text-primary / --text-secondary.
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 96,
          background: "#030610",
          color: "#ffffff",
        }}
      >
        <div style={{ display: "flex", fontSize: 40, color: "#00e599" }}>ComplexityLab</div>
        <div style={{ display: "flex", fontSize: 88, marginTop: 24 }}>Free Big-O calculator</div>
        <div style={{ display: "flex", fontSize: 36, marginTop: 32, color: "#94a3b8" }}>
          Time and space complexity of your code. No sign-up.
        </div>
      </div>
    ),
    size,
  );
}
