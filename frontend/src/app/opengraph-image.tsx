import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Smart Dining — Contactless QR Menu & Ordering";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "linear-gradient(135deg, #14110F 0%, #241914 55%, #3B1F12 100%)",
          color: "#FAF7F2",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        {/* Top Badge */}
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "12px",
              background: "#EA580C",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "24px",
              fontWeight: 900,
              color: "#FFFFFF",
            }}
          >
            S
          </div>
          <div
            style={{
              fontSize: "20px",
              fontWeight: 700,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "#FDBA74",
            }}
          >
            Smart Contactless Dining
          </div>
        </div>

        {/* Center Headline */}
        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "960px" }}>
          <div
            style={{
              fontSize: "64px",
              fontWeight: 900,
              lineHeight: 1.08,
              letterSpacing: "-0.02em",
              color: "#FFFFFF",
            }}
          >
            Scan. Order. Dine Effortlessly.
          </div>
          <div
            style={{
              fontSize: "28px",
              lineHeight: 1.4,
              color: "#D6CFC7",
            }}
          >
            Interactive table menu, live kitchen tracking, instant waiter service, and secure UPI or cash checkout.
          </div>
        </div>

        {/* Bottom Trust Strip */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(255,255,255,0.14)",
            paddingTop: "28px",
            fontSize: "20px",
            color: "#E7E5E4",
          }}
        >
          <div style={{ display: "flex", gap: "28px" }}>
            <span>• No App Install</span>
            <span>• Live Kitchen Sync</span>
            <span>• UPI &amp; GST Digital Receipts</span>
          </div>
          <div style={{ color: "#FB923C", fontWeight: 700 }}>Verified Dining Portal</div>
        </div>
      </div>
    ),
    { ...size }
  );
}
