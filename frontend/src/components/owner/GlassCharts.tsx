"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatINR } from "@/lib/format";

export type OwnerThemeId = "nebula" | "gold" | "emerald" | "crimson" | "frost";
export type ColorMode = "dark" | "light";

export interface OwnerThemeConfig {
  id: OwnerThemeId;
  name: string;
  swatch: string;
  canvasBg: string;
  blob1: string;
  blob2: string;
  blob3: string;
  accentHex: string;
  secondaryHex: string;
  accentGradient: string;
  activeNavCls: string;
  ctaCls: string;
  badgeCls: string;
}

export interface GlassSurfaceTokens {
  mode: ColorMode;
  rootText: string;
  headingText: string;
  bodyText: string;
  mutedText: string;
  subtleText: string;
  pane: string;
  tile: string;
  sidebar: string;
  header: string;
  modal: string;
  popover: string;
  input: string;
  option: string;
  ghostBtn: string;
  divider: string;
  dotGridOpacity: string;
  dotGridColor: string;
  scrollCls: string;
}

export const OWNER_THEMES: Record<OwnerThemeId, OwnerThemeConfig> = {
  nebula: {
    id: "nebula",
    name: "Midnight Nebula",
    swatch: "from-indigo-500 via-violet-500 to-cyan-400",
    canvasBg: "#060914",
    blob1: "bg-indigo-500/24",
    blob2: "bg-cyan-400/18",
    blob3: "bg-fuchsia-500/18",
    accentHex: "#818CF8",
    secondaryHex: "#22D3EE",
    accentGradient: "from-indigo-500 via-violet-500 to-cyan-400",
    activeNavCls:
      "bg-gradient-to-r from-indigo-500/25 via-violet-500/20 to-cyan-500/10 text-white border-indigo-400/40 shadow-[0_0_24px_rgba(99,102,241,0.22)]",
    ctaCls:
      "bg-gradient-to-r from-indigo-500 via-violet-500 to-purple-500 text-white shadow-[0_6px_22px_rgba(99,102,241,0.38)] hover:brightness-110",
    badgeCls: "border-indigo-400/35 bg-indigo-500/15 text-indigo-200",
  },
  gold: {
    id: "gold",
    name: "Obsidian Gold",
    swatch: "from-amber-300 via-orange-400 to-yellow-500",
    canvasBg: "#070606",
    blob1: "bg-amber-500/20",
    blob2: "bg-orange-600/18",
    blob3: "bg-emerald-500/12",
    accentHex: "#FBBF24",
    secondaryHex: "#FB923C",
    accentGradient: "from-amber-300 via-orange-400 to-amber-500",
    activeNavCls:
      "bg-gradient-to-r from-amber-400/20 to-orange-500/15 text-amber-100 border-amber-300/35 shadow-[0_0_22px_rgba(251,191,36,0.18)]",
    ctaCls:
      "bg-gradient-to-r from-amber-200 via-amber-300 to-orange-300 text-stone-950 shadow-[0_6px_22px_rgba(251,191,36,0.3)] hover:brightness-105",
    badgeCls: "border-amber-300/35 bg-amber-400/15 text-amber-200",
  },
  emerald: {
    id: "emerald",
    name: "Emerald Aurora",
    swatch: "from-emerald-400 via-teal-400 to-cyan-400",
    canvasBg: "#040B0A",
    blob1: "bg-emerald-500/22",
    blob2: "bg-teal-400/18",
    blob3: "bg-sky-500/14",
    accentHex: "#34D399",
    secondaryHex: "#2DD4BF",
    accentGradient: "from-emerald-400 via-teal-400 to-cyan-400",
    activeNavCls:
      "bg-gradient-to-r from-emerald-500/25 to-teal-500/15 text-emerald-50 border-emerald-400/35 shadow-[0_0_22px_rgba(16,185,129,0.22)]",
    ctaCls:
      "bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 text-stone-950 shadow-[0_6px_22px_rgba(16,185,129,0.34)] hover:brightness-105",
    badgeCls: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
  },
  crimson: {
    id: "crimson",
    name: "Crimson Velvet",
    swatch: "from-rose-500 via-fuchsia-500 to-purple-500",
    canvasBg: "#0B0509",
    blob1: "bg-rose-500/22",
    blob2: "bg-fuchsia-500/18",
    blob3: "bg-violet-500/18",
    accentHex: "#FB7185",
    secondaryHex: "#E879F9",
    accentGradient: "from-rose-400 via-fuchsia-500 to-purple-500",
    activeNavCls:
      "bg-gradient-to-r from-rose-500/25 to-fuchsia-500/15 text-rose-50 border-rose-400/35 shadow-[0_0_22px_rgba(244,63,94,0.22)]",
    ctaCls:
      "bg-gradient-to-r from-rose-400 via-fuchsia-500 to-purple-500 text-white shadow-[0_6px_22px_rgba(244,63,94,0.34)] hover:brightness-110",
    badgeCls: "border-rose-400/35 bg-rose-500/15 text-rose-200",
  },
  frost: {
    id: "frost",
    name: "Arctic Frost",
    swatch: "from-sky-400 via-blue-400 to-indigo-400",
    canvasBg: "#050A12",
    blob1: "bg-sky-400/22",
    blob2: "bg-blue-500/18",
    blob3: "bg-indigo-400/16",
    accentHex: "#38BDF8",
    secondaryHex: "#818CF8",
    accentGradient: "from-sky-400 via-blue-400 to-indigo-400",
    activeNavCls:
      "bg-gradient-to-r from-sky-400/25 to-indigo-500/15 text-sky-50 border-sky-400/35 shadow-[0_0_22px_rgba(56,189,248,0.22)]",
    ctaCls:
      "bg-gradient-to-r from-sky-300 via-blue-400 to-indigo-400 text-stone-950 shadow-[0_6px_22px_rgba(56,189,248,0.34)] hover:brightness-105",
    badgeCls: "border-sky-400/35 bg-sky-500/15 text-sky-200",
  },
};

export const OWNER_LIGHT_THEMES: Record<OwnerThemeId, OwnerThemeConfig> = {
  nebula: {
    id: "nebula",
    name: "Daylight Nebula",
    swatch: "from-indigo-600 via-violet-600 to-cyan-500",
    canvasBg: "#F3F5FD",
    blob1: "bg-indigo-400/22",
    blob2: "bg-cyan-400/20",
    blob3: "bg-violet-300/22",
    accentHex: "#4F46E5",
    secondaryHex: "#0891B2",
    accentGradient: "from-indigo-600 via-violet-600 to-cyan-500",
    activeNavCls:
      "bg-gradient-to-r from-indigo-500/15 via-violet-500/12 to-cyan-500/10 text-indigo-950 border-indigo-500/35 shadow-[0_8px_24px_-8px_rgba(79,70,229,0.22)]",
    ctaCls:
      "bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 text-white shadow-[0_8px_22px_-4px_rgba(79,70,229,0.38)] hover:brightness-105",
    badgeCls: "border-indigo-500/30 bg-indigo-500/12 text-indigo-800",
  },
  gold: {
    id: "gold",
    name: "Warm Ivory Gold",
    swatch: "from-amber-500 via-orange-500 to-yellow-500",
    canvasBg: "#FBF7F0",
    blob1: "bg-amber-300/28",
    blob2: "bg-orange-300/22",
    blob3: "bg-emerald-300/16",
    accentHex: "#B45309",
    secondaryHex: "#C2410C",
    accentGradient: "from-amber-500 via-orange-500 to-amber-600",
    activeNavCls:
      "bg-gradient-to-r from-amber-500/18 to-orange-500/12 text-amber-950 border-amber-500/35 shadow-[0_8px_24px_-8px_rgba(217,119,6,0.2)]",
    ctaCls:
      "bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 text-white shadow-[0_8px_22px_-4px_rgba(217,119,6,0.36)] hover:brightness-105",
    badgeCls: "border-amber-600/30 bg-amber-500/12 text-amber-900",
  },
  emerald: {
    id: "emerald",
    name: "Mint Aurora",
    swatch: "from-emerald-500 via-teal-500 to-cyan-500",
    canvasBg: "#F1FAF7",
    blob1: "bg-emerald-300/28",
    blob2: "bg-teal-300/24",
    blob3: "bg-sky-300/20",
    accentHex: "#059669",
    secondaryHex: "#0D9488",
    accentGradient: "from-emerald-600 via-teal-600 to-cyan-600",
    activeNavCls:
      "bg-gradient-to-r from-emerald-500/15 to-teal-500/12 text-emerald-950 border-emerald-500/35 shadow-[0_8px_24px_-8px_rgba(5,150,105,0.2)]",
    ctaCls:
      "bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 text-white shadow-[0_8px_22px_-4px_rgba(5,150,105,0.35)] hover:brightness-105",
    badgeCls: "border-emerald-600/30 bg-emerald-500/12 text-emerald-900",
  },
  crimson: {
    id: "crimson",
    name: "Rose Porcelain",
    swatch: "from-rose-500 via-fuchsia-500 to-purple-500",
    canvasBg: "#FDF2F6",
    blob1: "bg-rose-300/28",
    blob2: "bg-fuchsia-300/22",
    blob3: "bg-violet-300/22",
    accentHex: "#E11D48",
    secondaryHex: "#C026D3",
    accentGradient: "from-rose-600 via-fuchsia-600 to-purple-600",
    activeNavCls:
      "bg-gradient-to-r from-rose-500/15 to-fuchsia-500/12 text-rose-950 border-rose-500/35 shadow-[0_8px_24px_-8px_rgba(225,29,72,0.2)]",
    ctaCls:
      "bg-gradient-to-r from-rose-600 via-fuchsia-600 to-purple-600 text-white shadow-[0_8px_22px_-4px_rgba(225,29,72,0.34)] hover:brightness-105",
    badgeCls: "border-rose-500/30 bg-rose-500/12 text-rose-900",
  },
  frost: {
    id: "frost",
    name: "Crystal Daylight",
    swatch: "from-sky-500 via-blue-500 to-indigo-500",
    canvasBg: "#F1F7FE",
    blob1: "bg-sky-300/28",
    blob2: "bg-blue-300/24",
    blob3: "bg-indigo-300/20",
    accentHex: "#0284C7",
    secondaryHex: "#4F46E5",
    accentGradient: "from-sky-600 via-blue-600 to-indigo-600",
    activeNavCls:
      "bg-gradient-to-r from-sky-500/15 to-indigo-500/12 text-sky-950 border-sky-500/35 shadow-[0_8px_24px_-8px_rgba(2,132,199,0.2)]",
    ctaCls:
      "bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-600 text-white shadow-[0_8px_22px_-4px_rgba(2,132,199,0.34)] hover:brightness-105",
    badgeCls: "border-sky-600/30 bg-sky-500/12 text-sky-900",
  },
};

export function getGlassTheme(themeId: OwnerThemeId, mode: ColorMode = "dark"): OwnerThemeConfig {
  return mode === "light" ? OWNER_LIGHT_THEMES[themeId] : OWNER_THEMES[themeId];
}

export function getGlassSurfaces(mode: ColorMode = "dark"): GlassSurfaceTokens {
  if (mode === "light") {
    return {
      mode: "light",
      rootText: "text-slate-900",
      headingText: "text-slate-950",
      bodyText: "text-slate-700",
      mutedText: "text-slate-600",
      subtleText: "text-slate-500",
      pane:
        "relative overflow-hidden rounded-[26px] border border-slate-200/90 bg-white/75 backdrop-blur-2xl shadow-[0_20px_60px_-24px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.95)]",
      tile:
        "rounded-2xl border border-slate-200/85 bg-white/80 backdrop-blur-xl transition-all duration-200 hover:border-slate-300 hover:bg-white shadow-[0_6px_24px_-12px_rgba(15,23,42,0.08)]",
      sidebar: "border-r border-slate-200/90 bg-white/70 backdrop-blur-2xl",
      header: "border-b border-slate-200/90 bg-white/75 backdrop-blur-2xl",
      modal:
        "rounded-[28px] border border-slate-200 bg-white/95 text-slate-900 shadow-[0_32px_90px_-20px_rgba(15,23,42,0.28)] backdrop-blur-2xl",
      popover:
        "rounded-2xl border border-slate-200 bg-white/95 text-slate-900 shadow-2xl backdrop-blur-2xl",
      input:
        "w-full rounded-xl border border-slate-300/85 bg-white/90 px-3 py-2 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 transition",
      option: "bg-white text-slate-900",
      ghostBtn:
        "border border-slate-200/90 bg-white/80 text-slate-700 hover:bg-slate-100/90 hover:text-slate-950 transition",
      divider: "border-slate-200/80",
      dotGridOpacity: "opacity-[0.35]",
      dotGridColor: "rgba(15,23,42,0.11)",
      scrollCls: "ui-scroll-light",
    };
  }

  return {
    mode: "dark",
    rootText: "text-slate-100",
    headingText: "text-white",
    bodyText: "text-slate-200",
    mutedText: "text-slate-400",
    subtleText: "text-slate-500",
    pane:
      "relative overflow-hidden rounded-[26px] border border-white/[0.11] bg-white/[0.035] backdrop-blur-2xl shadow-[0_24px_80px_-28px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.12)]",
    tile:
      "rounded-2xl border border-white/[0.09] bg-black/25 backdrop-blur-xl transition-all duration-200 hover:border-white/20 hover:bg-white/[0.05]",
    sidebar: "border-r border-white/[0.09] bg-black/25 backdrop-blur-2xl",
    header: "border-b border-white/[0.08] bg-black/25 backdrop-blur-2xl",
    modal:
      "rounded-[28px] border border-white/15 bg-slate-950/95 text-slate-100 shadow-[0_32px_90px_-20px_rgba(0,0,0,0.95)] backdrop-blur-2xl",
    popover:
      "rounded-2xl border border-white/15 bg-slate-950/95 text-slate-100 shadow-2xl backdrop-blur-2xl",
    input:
      "w-full rounded-xl border border-white/[0.12] bg-black/35 px-3 py-2 text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-400/70 transition",
    option: "bg-slate-900 text-white",
    ghostBtn:
      "border border-white/12 bg-white/[0.05] text-slate-200 hover:bg-white/[0.1] hover:text-white transition",
    divider: "border-white/[0.09]",
    dotGridOpacity: "opacity-[0.22]",
    dotGridColor: "rgba(255,255,255,0.22)",
    scrollCls: "ui-scroll-dark",
  };
}

/** Smooth animated numeric counter with tabular-nums formatting. */
export function AnimatedMetric({
  value,
  mode = "number",
  suffix = "",
}: {
  value: number;
  mode?: "number" | "inr";
  suffix?: string;
}) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const startVal = prevRef.current;
    const endVal = value;
    prevRef.current = value;

    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setDisplay(endVal);
      return;
    }

    const duration = 550;
    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const elapsed = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - elapsed, 3);
      setDisplay(startVal + (endVal - startVal) * eased);
      if (elapsed < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        setDisplay(endVal);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  if (mode === "inr") {
    return <span className="tabular-nums">{formatINR(display)}</span>;
  }
  return (
    <span className="tabular-nums">
      {Math.round(display).toLocaleString("en-IN")}
      {suffix}
    </span>
  );
}

/** Builds smooth SVG cubic-bezier path points for sparklines and spline charts. */
function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

/** Compact glowing SVG area sparkline for KPI cards. */
export function GlassSparkline({
  values,
  stroke = "#22D3EE",
  height = 38,
}: {
  values: number[];
  stroke?: string;
  height?: number;
}) {
  const gradId = useId();
  const safeValues = values.length >= 2 ? values : [0, ...values, 0];
  const width = 180;
  const padY = 4;
  const max = Math.max(1, ...safeValues);
  const min = Math.min(0, ...safeValues);
  const range = Math.max(1, max - min);

  const pts = safeValues.map((v, idx) => ({
    x: (idx / (safeValues.length - 1)) * width,
    y: height - padY - ((v - min) / range) * (height - padY * 2),
  }));

  const linePath = buildSmoothPath(pts);
  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full overflow-visible" style={{ height }}>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.34" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path d={linePath} fill="none" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/** Full-size interactive spline area chart with hover inspection & peak marker. */
export function SplineAreaChart({
  series,
  accentHex,
  secondaryHex,
  unitSuffix = "orders",
  mode = "dark",
}: {
  series: Array<{ label: string; value: number }>;
  accentHex: string;
  secondaryHex: string;
  unitSuffix?: string;
  mode?: ColorMode;
}) {
  const gradId = useId();
  const strokeId = useId();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const isLight = mode === "light";

  const width = 680;
  const height = 190;
  const padX = 12;
  const padTop = 22;
  const padBottom = 18;

  const { pts, linePath, areaPath, peakIdx } = useMemo(() => {
    const safe = series.length >= 2 ? series : [{ label: "0h", value: 0 }, { label: "1h", value: 0 }];
    const maxVal = Math.max(1, ...safe.map((s) => s.value));
    let bestIdx = 0;
    safe.forEach((s, i) => {
      if (s.value > safe[bestIdx].value) bestIdx = i;
    });
    const mapped = safe.map((s, idx) => ({
      x: padX + (idx / (safe.length - 1)) * (width - padX * 2),
      y: height - padBottom - (s.value / maxVal) * (height - padTop - padBottom),
      ...s,
    }));
    const lp = buildSmoothPath(mapped);
    const ap = `${lp} L ${mapped[mapped.length - 1].x.toFixed(1)} ${height - padBottom} L ${mapped[0].x.toFixed(1)} ${height - padBottom} Z`;
    return { pts: mapped, linePath: lp, areaPath: ap, peakIdx: bestIdx };
  }, [series]);

  const activePoint = hoverIdx !== null ? pts[hoverIdx] : pts[peakIdx];

  return (
    <div className="space-y-2">
      <div className="relative">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-44 sm:h-48 overflow-visible">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accentHex} stopOpacity={isLight ? "0.26" : "0.34"} />
              <stop offset="65%" stopColor={secondaryHex} stopOpacity={isLight ? "0.06" : "0.08"} />
              <stop offset="100%" stopColor={secondaryHex} stopOpacity="0" />
            </linearGradient>
            <linearGradient id={strokeId} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={accentHex} />
              <stop offset="100%" stopColor={secondaryHex} />
            </linearGradient>
          </defs>

          {[0.25, 0.5, 0.75].map((ratio) => {
            const y = padTop + ratio * (height - padTop - padBottom);
            return (
              <line
                key={ratio}
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke={isLight ? "rgba(15,23,42,0.09)" : "rgba(255,255,255,0.06)"}
                strokeDasharray="4 5"
              />
            );
          })}

          <path d={areaPath} fill={`url(#${gradId})`} />
          <path
            d={linePath}
            fill="none"
            stroke={`url(#${strokeId})`}
            strokeWidth="3"
            strokeLinecap="round"
          />

          {activePoint && (
            <g>
              <line
                x1={activePoint.x}
                y1={padTop}
                x2={activePoint.x}
                y2={height - padBottom}
                stroke={isLight ? "rgba(15,23,42,0.22)" : "rgba(255,255,255,0.22)"}
                strokeDasharray="3 4"
              />
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r="7"
                fill={secondaryHex}
                fillOpacity="0.24"
              />
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r="4"
                fill={isLight ? "#FFFFFF" : "#FFFFFF"}
                stroke={accentHex}
                strokeWidth="2.5"
              />
            </g>
          )}

          {/* Invisible hover hit targets */}
          {pts.map((p, idx) => (
            <rect
              key={p.label + idx}
              x={p.x - width / pts.length / 2}
              y={0}
              width={width / pts.length}
              height={height}
              fill="transparent"
              className="cursor-pointer"
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
            />
          ))}
        </svg>

        {activePoint && (
          <div
            className={`pointer-events-none absolute top-1 right-1 rounded-xl border px-3 py-1 text-[11px] font-bold backdrop-blur-md tabular-nums ${
              isLight
                ? "border-slate-200 bg-white/90 text-slate-900 shadow-sm"
                : "border-white/15 bg-black/55 text-white"
            }`}
          >
            {activePoint.label} • {activePoint.value} {unitSuffix}
          </div>
        )}
      </div>

      <div
        className={`flex justify-between px-1 text-[10px] font-medium ${
          isLight ? "text-slate-500" : "text-slate-400"
        }`}
      >
        {pts
          .filter((_, idx) => idx % Math.max(1, Math.floor(pts.length / 6)) === 0)
          .map((p) => (
            <span key={p.label}>{p.label}</span>
          ))}
      </div>
    </div>
  );
}

/** Smooth circular donut ring gauge. */
export function DonutGauge({
  segments,
  centerValue,
  centerLabel,
  size = 112,
  mode = "dark",
}: {
  segments: Array<{ value: number; color: string; label?: string }>;
  centerValue: string;
  centerLabel: string;
  size?: number;
  mode?: ColorMode;
}) {
  const isLight = mode === "light";
  const strokeWidth = 10;
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const total = segments.reduce((s, seg) => s + Math.max(0, seg.value), 0);

  let runningOffset = 0;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={isLight ? "rgba(15,23,42,0.09)" : "rgba(255,255,255,0.09)"}
          strokeWidth={strokeWidth}
        />
        {total > 0 &&
          segments.map((seg, idx) => {
            const pct = Math.max(0, seg.value) / total;
            const dash = pct * c;
            const offset = runningOffset;
            runningOffset += dash;
            return (
              <circle
                key={idx}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={seg.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dash} ${c - dash}`}
                strokeDashoffset={-offset}
                strokeLinecap={segments.length === 1 ? "round" : "butt"}
                className="transition-all duration-700"
              />
            );
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span
          className={`text-lg font-extrabold tracking-tight tabular-nums ${
            isLight ? "text-slate-900" : "text-white"
          }`}
        >
          {centerValue}
        </span>
        <span className={`text-[10px] font-medium ${isLight ? "text-slate-500" : "text-slate-400"}`}>
          {centerLabel}
        </span>
      </div>
    </div>
  );
}
