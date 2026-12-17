import { ImageResponse } from "next/og";

export const runtime = "edge";
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: "36px",
          background: "linear-gradient(135deg, #EA580C 0%, #9A3412 100%)",
          color: "#FFF7ED",
          fontSize: "104px",
          fontWeight: 900,
        }}
      >
        S
      </div>
    ),
    { ...size }
  );
}
