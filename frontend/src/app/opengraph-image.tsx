import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Smart Dining — Contactless QR Menu, Kitchen Sync & Rewards";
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
          padding: "52px 60px",
          background:
            "linear-gradient(135deg, #060914 0%, #0E1326 48%, #1B1220 78%, #26140E 100%)",
          color: "#F8FAFC",
          fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
          position: "relative",
        }}
      >
        {/* Top Ambient Accent Line */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: "6px",
            background: "linear-gradient(90deg, #6366F1 0%, #F59E0B 50%, #EA580C 100%)",
            display: "flex",
          }}
        />

        {/* Header Row */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div
              style={{
                width: "48px",
                height: "48px",
                borderRadius: "14px",
                background: "linear-gradient(135deg, #F59E0B 0%, #EA580C 100%)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 10px 28px rgba(234, 88, 12, 0.35)",
              }}
            >
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
                <path
                  d="M4 3v7a3 3 0 0 0 6 0V3M7 3v18M19 3v18M19 3c-2.5 2-3.5 5-3.5 8h3.5"
                  stroke="#FFFFFF"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span
                style={{
                  fontSize: "22px",
                  fontWeight: 900,
                  letterSpacing: "-0.02em",
                  color: "#FFFFFF",
                }}
              >
                Smart Dining
              </span>
              <span
                style={{
                  fontSize: "13px",
                  fontWeight: 700,
                  letterSpacing: "0.14em",
                  textTransform: "uppercase",
                  color: "#FBBF24",
                }}
              >
                QR Restaurant OS
              </span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "10px 18px",
              borderRadius: "999px",
              background: "rgba(16, 185, 129, 0.14)",
              border: "1px solid rgba(52, 211, 153, 0.35)",
              color: "#6EE7B7",
              fontSize: "15px",
              fontWeight: 700,
            }}
          >
            <div
              style={{
                width: "9px",
                height: "9px",
                borderRadius: "999px",
                background: "#34D399",
                display: "flex",
              }}
            />
            <span>Live Kitchen &amp; Table Sync</span>
          </div>
        </div>

        {/* Center Split Content */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "44px",
            width: "100%",
          }}
        >
          {/* Left Copy */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "18px",
              width: "620px",
            }}
          >
            <div
              style={{
                display: "flex",
                fontSize: "58px",
                fontWeight: 900,
                lineHeight: 1.06,
                letterSpacing: "-0.03em",
                color: "#FFFFFF",
              }}
            >
              Scan. Order. Dine Effortlessly.
            </div>
            <div
              style={{
                display: "flex",
                fontSize: "23px",
                lineHeight: 1.42,
                color: "#CBD5E1",
              }}
            >
              Bilingual table QR menus, live prep timers, GPS geofence protection, WhatsApp GST bills &amp; 6-day scratch card rewards.
            </div>

            <div style={{ display: "flex", gap: "10px", marginTop: "6px" }}>
              {["No App Install", "UPI & Cash POS", "WhatsApp Bills"].map((pill) => (
                <div
                  key={pill}
                  style={{
                    display: "flex",
                    padding: "8px 16px",
                    borderRadius: "12px",
                    background: "rgba(255, 255, 255, 0.07)",
                    border: "1px solid rgba(255, 255, 255, 0.14)",
                    fontSize: "15px",
                    fontWeight: 700,
                    color: "#FDE68A",
                  }}
                >
                  {pill}
                </div>
              ))}
            </div>
          </div>

          {/* Right Glass Card Preview */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "14px",
              width: "410px",
              padding: "24px",
              borderRadius: "24px",
              background:
                "linear-gradient(160deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0.03) 100%)",
              border: "1px solid rgba(255, 255, 255, 0.16)",
              boxShadow: "0 24px 60px rgba(0, 0, 0, 0.45)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <span
                style={{
                  fontSize: "13px",
                  fontWeight: 800,
                  padding: "5px 12px",
                  borderRadius: "999px",
                  background: "#EA580C",
                  color: "#FFFFFF",
                }}
              >
                Table 07 • AC Lounge
              </span>
              <span style={{ fontSize: "13px", fontWeight: 700, color: "#94A3B8" }}>
                ETA ~12 min
              </span>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                padding: "14px",
                borderRadius: "16px",
                background: "rgba(15, 23, 42, 0.72)",
                border: "1px solid rgba(255, 255, 255, 0.08)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "16px",
                  fontWeight: 700,
                  color: "#F8FAFC",
                }}
              >
                <span>Paneer Tikka Masala x 1</span>
                <span style={{ color: "#FBBF24" }}>Rs. 320</span>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "16px",
                  fontWeight: 700,
                  color: "#F8FAFC",
                }}
              >
                <span>Butter Garlic Naan x 2</span>
                <span style={{ color: "#FBBF24" }}>Rs. 140</span>
              </div>
            </div>

            {/* Scratch Card Highlight */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "13px 16px",
                borderRadius: "16px",
                background:
                  "linear-gradient(90deg, rgba(245, 158, 11, 0.25) 0%, rgba(234, 88, 12, 0.22) 100%)",
                border: "1px solid rgba(251, 191, 36, 0.45)",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: "12px", fontWeight: 800, color: "#FDE68A" }}>
                  6/6 CHECK-IN REWARD
                </span>
                <span style={{ fontSize: "16px", fontWeight: 800, color: "#FFFFFF" }}>
                  Scratch Card Unlocked
                </span>
              </div>
              <span
                style={{
                  fontSize: "14px",
                  fontWeight: 900,
                  padding: "6px 12px",
                  borderRadius: "10px",
                  background: "#10B981",
                  color: "#FFFFFF",
                }}
              >
                FREE
              </span>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                paddingTop: "4px",
                fontSize: "14px",
                fontWeight: 700,
                color: "#6EE7B7",
              }}
            >
              <span>GST Invoice Auto-Sent to WhatsApp</span>
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M20 6L9 17l-5-5"
                    stroke="#6EE7B7"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>Verified</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Footer Strip */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(255, 255, 255, 0.12)",
            paddingTop: "20px",
            fontSize: "17px",
            color: "#94A3B8",
          }}
        >
          <span>Owner Suite • Manager Floor Ops • Kitchen Display • Table QR Ordering</span>
          <span style={{ color: "#FBBF24", fontWeight: 800 }}>smart-dining-qr.vercel.app</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
