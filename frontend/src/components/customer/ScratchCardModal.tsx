"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Gift, Loader2, Sparkles, UtensilsCrossed, X } from "lucide-react";
import type { LoyaltyReward } from "@/lib/types";
import type { MenuLanguage } from "@/lib/menuI18n";
import { VegMarker } from "./VegMarker";

interface Props {
  open: boolean;
  onClose: () => void;
  lang: MenuLanguage;
  customerName?: string;
  reward: LoyaltyReward | null;
  onScratchCard: () => Promise<LoyaltyReward>;
  onClaimReward: (rewardId: string) => Promise<void>;
}

export function ScratchCardModal({
  open,
  onClose,
  lang,
  customerName,
  reward,
  onScratchCard,
  onClaimReward,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const scratchRequestedRef = useRef(false);
  const strokeCountRef = useRef(0);

  const [scratchedPercent, setScratchedPercent] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [scratchingApi, setScratchingApi] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const drawFoilLayer = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, w, h);

    // Metallic gold-amber scratch gradient
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#F59E0B");
    grad.addColorStop(0.35, "#D97706");
    grad.addColorStop(0.7, "#FBBF24");
    grad.addColorStop(1, "#B45309");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Diagonal metallic shimmer stripes
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 10;
    for (let x = -h; x < w + h; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + h, h);
      ctx.stroke();
    }

    // Center foil text
    ctx.fillStyle = "rgba(69, 26, 3, 0.9)";
    ctx.font = "800 18px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      lang === "hi" ? "✨ यहाँ स्क्रैच करें ✨" : "✨ SCRATCH HERE ✨",
      w / 2,
      h / 2 - 12
    );
    ctx.font = "600 12px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = "rgba(69, 26, 3, 0.72)";
    ctx.fillText(
      lang === "hi" ? "मुफ़्त डिश जीतने के लिए रगड़ें" : "Rub foil to reveal your FREE dish",
      w / 2,
      h / 2 + 14
    );
  }, [lang]);

  useEffect(() => {
    if (!open) {
      isDrawingRef.current = false;
      scratchRequestedRef.current = false;
      strokeCountRef.current = 0;
      setScratchedPercent(0);
      setRevealed(false);
      setErrorMsg("");
      return;
    }

    // If customer already scratched earlier and has an active unclaimed reward, reveal immediately
    if (reward && reward.status === "SCRATCHED") {
      setRevealed(true);
      setScratchedPercent(100);
      return;
    }

    setRevealed(false);
    setScratchedPercent(0);
    setErrorMsg("");
    const timer = window.setTimeout(() => drawFoilLayer(), 30);
    return () => window.clearTimeout(timer);
  }, [open, reward, drawFoilLayer]);

  const ensureRewardGenerated = useCallback(async () => {
    if (reward || scratchRequestedRef.current) return;
    scratchRequestedRef.current = true;
    setScratchingApi(true);
    setErrorMsg("");
    try {
      await onScratchCard();
    } catch (err: unknown) {
      scratchRequestedRef.current = false;
      setErrorMsg(err instanceof Error ? err.message : "Could not scratch card right now");
    } finally {
      setScratchingApi(false);
    }
  }, [reward, onScratchCard]);

  const computeClearedPercent = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return 0;
    const ctx = canvas.getContext("2d");
    if (!ctx) return 0;
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let transparentPixels = 0;
    const stride = 16; // sample every 4th pixel for fast perf
    let sampled = 0;
    for (let i = 3; i < data.length; i += stride) {
      sampled++;
      if (data[i] < 128) transparentPixels++;
    }
    return sampled > 0 ? Math.round((transparentPixels / sampled) * 100) : 0;
  }, []);

  const eraseAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || revealed) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (clientX - rect.left) * scaleX;
    const y = (clientY - rect.top) * scaleY;

    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(x, y, 26, 0, Math.PI * 2);
    ctx.fill();

    strokeCountRef.current += 1;
    if (strokeCountRef.current % 4 === 0) {
      const pct = computeClearedPercent();
      setScratchedPercent(pct);
      if (pct >= 42) {
        setRevealed(true);
        setScratchedPercent(100);
      }
    }
  };

  const handleQuickReveal = async () => {
    setErrorMsg("");
    await ensureRewardGenerated();
    setRevealed(true);
    setScratchedPercent(100);
  };

  const handleClaimOrder = async () => {
    if (!reward) return;
    setClaiming(true);
    setErrorMsg("");
    try {
      await onClaimReward(reward.id);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Could not place free reward order");
    } finally {
      setClaiming(false);
    }
  };

  if (!open) return null;

  const isHindi = lang === "hi";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scratch-card-title"
    >
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-amber-300/60 bg-gradient-to-b from-amber-50 via-white to-orange-50 shadow-2xl">
        {/* Top Celebration Header */}
        <div className="relative bg-gradient-to-r from-amber-600 via-orange-600 to-rose-600 px-5 py-4 text-white">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scratch card"
            className="absolute top-3.5 right-3.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30 transition"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider">
            <Sparkles className="h-3.5 w-3.5 text-amber-200" />
            {isHindi ? "6 चेक-इन रिवॉर्ड अनलॉक!" : "6 Check-Ins Unlocked!"}
          </div>
          <h2 id="scratch-card-title" className="mt-1.5 text-lg font-extrabold tracking-tight">
            {isHindi
              ? `बधाई हो ${customerName || "दोस्त"}! आपका स्क्रैच कार्ड तैयार है`
              : `Congrats ${customerName || "Guest"}! Scratch & Win Free Dish`}
          </h2>
          <p className="text-xs text-amber-100 mt-0.5">
            {isHindi
              ? "जीता हुआ आइटम आपके ऑर्डर में बिल्कुल मुफ़्त (₹0) मिलेगा।"
              : "Whatever you reveal under this card is 100% FREE (₹0) on today's order."}
          </p>
        </div>

        {/* Interactive Scratch Stage */}
        <div className="p-5 space-y-4">
          <div className="relative mx-auto h-52 w-full overflow-hidden rounded-2xl border-2 border-dashed border-amber-400 bg-white shadow-inner">
            {/* Underlying Reward Layer */}
            <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
              {scratchingApi && !reward ? (
                <div className="flex flex-col items-center gap-2 text-amber-700">
                  <Loader2 className="h-8 w-8 animate-spin" />
                  <span className="text-xs font-bold">
                    {isHindi ? "आपका इनाम चुना जा रहा है..." : "Picking your surprise dish..."}
                  </span>
                </div>
              ) : reward ? (
                <>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-extrabold text-emerald-800">
                    <Gift className="h-3.5 w-3.5" />
                    {isHindi ? "बिल्कुल मुफ़्त • ₹0" : "WON FREE ITEM • ₹0"}
                  </div>

                  <div className="mt-3 flex items-center justify-center gap-2">
                    <VegMarker isVeg={reward.wonItemIsVeg} />
                    <span className="text-lg font-black text-stone-900 leading-tight">
                      {reward.wonItemName}
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-center gap-2 text-xs">
                    {reward.wonItemPrice > 0 && (
                      <span className="line-through text-stone-400 font-semibold">
                        ₹{Math.round(reward.wonItemPrice)}
                      </span>
                    )}
                    <span className="rounded-lg bg-emerald-600 px-2 py-0.5 font-extrabold text-white">
                      ₹0 FREE
                    </span>
                  </div>

                  <p className="mt-2 text-[11px] text-stone-500">
                    {isHindi
                      ? "सीधे किचन को भेजने के लिए नीचे क्लेम बटन दबाएं"
                      : "Tap Claim below to send this free dish to kitchen"}
                  </p>
                </>
              ) : (
                <div className="flex flex-col items-center gap-2 text-amber-700/80">
                  <UtensilsCrossed className="h-8 w-8" />
                  <span className="text-xs font-bold">
                    {isHindi ? "स्क्रैच करके मुफ़्त डिश देखें" : "Mystery Free Dish Inside"}
                  </span>
                </div>
              )}
            </div>

            {/* Metallic Foil Canvas Overlay */}
            {!revealed && (
              <canvas
                ref={canvasRef}
                width={380}
                height={208}
                className="absolute inset-0 h-full w-full cursor-pointer touch-none transition-opacity duration-300"
                onPointerDown={(e) => {
                  isDrawingRef.current = true;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  void ensureRewardGenerated();
                  eraseAt(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (!isDrawingRef.current) return;
                  eraseAt(e.clientX, e.clientY);
                }}
                onPointerUp={() => {
                  isDrawingRef.current = false;
                }}
                onPointerCancel={() => {
                  isDrawingRef.current = false;
                }}
              />
            )}
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {errorMsg}
            </div>
          )}

          {!revealed ? (
            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] font-semibold text-stone-500">
                {scratchedPercent > 0
                  ? `${scratchedPercent}% scratched`
                  : isHindi
                  ? "उंगली से स्क्रैच करें या बटन दबाएं"
                  : "Drag across card or tap Reveal"}
              </span>
              <button
                type="button"
                disabled={scratchingApi}
                onClick={handleQuickReveal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-amber-700 disabled:opacity-60 transition"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {scratchingApi
                  ? isHindi
                    ? "खुल रहा है..."
                    : "Revealing..."
                  : isHindi
                  ? "तुरंत खोलें"
                  : "Reveal Now"}
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={!reward || claiming}
                onClick={handleClaimOrder}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 py-3.5 px-4 text-sm font-extrabold text-white shadow-lg hover:from-emerald-700 hover:to-teal-700 disabled:opacity-60 transition"
              >
                {claiming ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Gift className="h-4 w-4" />
                )}
                {claiming
                  ? isHindi
                    ? "ऑर्डर भेजा जा रहा है..."
                    : "Sending Free Dish to Kitchen..."
                  : isHindi
                  ? `मुफ़्त ${reward?.wonItemName || "डिश"} ऑर्डर करें (₹0)`
                  : `Claim & Order Free ${reward?.wonItemName || "Dish"} (₹0)`}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-xl py-2 text-xs font-semibold text-stone-500 hover:text-stone-800 transition"
              >
                {isHindi ? "बाद में क्लेम करें" : "Save & Claim Later Today"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
