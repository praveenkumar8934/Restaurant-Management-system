"use client";

import React from "react";

export function VegMarker({ isVeg }: { isVeg: boolean }) {
  return (
    <span
      title={isVeg ? "Vegetarian" : "Non-Vegetarian"}
      className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border-[1.5px] ${
        isVeg ? "border-emerald-700" : "border-red-700"
      }`}
    >
      {isVeg ? (
        <span className="h-2 w-2 rounded-full bg-emerald-700" />
      ) : (
        <span className="h-0 w-0 border-x-[4px] border-b-[7px] border-x-transparent border-b-red-700" />
      )}
    </span>
  );
}

export function SpiceBadge({ level }: { level: string }) {
  if (!level || level === "NONE") return null;
  const map: Record<string, { label: string; cls: string }> = {
    MILD: { label: "Mild", cls: "bg-amber-50 text-amber-800 border-amber-200" },
    MEDIUM: { label: "Medium Spice", cls: "bg-orange-50 text-orange-800 border-orange-200" },
    SPICY: { label: "Spicy", cls: "bg-red-50 text-red-700 border-red-200" },
    EXTRA_SPICY: { label: "Extra Spicy", cls: "bg-rose-100 text-rose-800 border-rose-300" },
  };
  const info = map[level];
  if (!info) return null;
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${info.cls}`}>
      {info.label}
    </span>
  );
}
