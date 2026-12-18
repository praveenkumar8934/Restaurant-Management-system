"use client";

import React, { useEffect, useState } from "react";
import { X, Gift, User, Phone, MessageCircle, Sparkles, CheckCircle2 } from "lucide-react";
import { MenuLanguage } from "@/lib/menuI18n";

interface CustomerLoginModalProps {
  open: boolean;
  onClose: () => void;
  lang?: MenuLanguage;
  restaurantName: string;
  initialName?: string;
  initialMobile?: string;
  initialWhatsapp?: string;
  isAlreadyLoggedIn?: boolean;
  onSubmit: (payload: {
    name: string;
    mobileNumber: string;
    sameAsMobile: boolean;
    whatsappNumber: string;
  }) => Promise<void>;
}

export function CustomerLoginModal({
  open,
  onClose,
  lang = "en",
  restaurantName,
  initialName = "",
  initialMobile = "",
  initialWhatsapp = "",
  isAlreadyLoggedIn = false,
  onSubmit,
}: CustomerLoginModalProps) {
  const [name, setName] = useState(initialName);
  const [mobileNumber, setMobileNumber] = useState(initialMobile);
  const [whatsappNumber, setWhatsappNumber] = useState(initialWhatsapp);
  const [sameAsMobile, setSameAsMobile] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!open) return;
    setName(initialName);
    setMobileNumber(initialMobile);
    setWhatsappNumber(initialWhatsapp);
    const cleanedM = initialMobile.replace(/\D/g, "");
    const cleanedW = initialWhatsapp.replace(/\D/g, "");
    setSameAsMobile(Boolean(cleanedM && cleanedW && cleanedM === cleanedW));
    setErrorMsg("");
  }, [open, initialName, initialMobile, initialWhatsapp]);

  if (!open) return null;

  const isHi = lang === "hi";

  const handleMobileChange = (val: string) => {
    setMobileNumber(val);
    if (sameAsMobile) {
      setWhatsappNumber(val);
    }
  };

  const handleToggleSameAsMobile = (checked: boolean) => {
    setSameAsMobile(checked);
    if (checked) {
      setWhatsappNumber(mobileNumber);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    if (name.trim().length < 2) {
      setErrorMsg(isHi ? "कृपया अपना नाम दर्ज करें" : "Please enter your full name");
      return;
    }
    const mobileDigits = mobileNumber.replace(/\D/g, "");
    if (mobileDigits.length < 10) {
      setErrorMsg(
        isHi ? "कृपया मान्य 10-अंकीय मोबाइल नंबर दर्ज करें" : "Please enter a valid 10-digit mobile number"
      );
      return;
    }
    const effectiveWa = sameAsMobile ? mobileNumber : whatsappNumber;
    if (effectiveWa.replace(/\D/g, "").length < 10) {
      setErrorMsg(
        isHi
          ? "कृपया व्हाट्सएप नंबर दर्ज करें या 'मोबाइल नंबर के समान' चुनें"
          : "Please enter a WhatsApp number or tick 'Same as mobile number'"
      );
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        name: name.trim(),
        mobileNumber: mobileNumber.trim(),
        sameAsMobile,
        whatsappNumber: effectiveWa.trim(),
      });
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Could not complete login");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl overflow-hidden">
        {/* Top Banner */}
        <div className="bg-gradient-to-r from-stone-950 via-stone-900 to-orange-950 px-5 py-5 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 border border-amber-400/30 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                <Gift className="h-3 w-3" />
                {isHi ? "विशेष डाइनिंग ऑफ़र + व्हाट्सएप बिल" : "VIP Dining Offers + WhatsApp Bill"}
              </div>
              <h2 className="text-lg font-extrabold tracking-tight">
                {isAlreadyLoggedIn
                  ? isHi
                    ? "अतिथि विवरण अपडेट करें"
                    : "Update Guest Details"
                  : isHi
                  ? `${restaurantName} में लॉगिन करें`
                  : `Guest Login • ${restaurantName}`}
              </h2>
              <p className="text-xs text-stone-300">
                {isHi
                  ? "तुरंत छूट अनलॉक करें और भुगतान के बाद सीधे अपने व्हाट्सएप पर GST बिल पाएं।"
                  : "Unlock instant member discounts and get your paid GST bill directly on WhatsApp."}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close login modal"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleFormSubmit} className="p-5 space-y-4">
          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}

          {/* Name */}
          <div className="space-y-1.5">
            <label
              htmlFor="guest-name"
              className="block text-xs font-bold uppercase tracking-wide text-stone-600"
            >
              {isHi ? "पूरा नाम *" : "Full Name *"}
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                id="guest-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isHi ? "जैसे: राहुल शर्मा" : "e.g., Rahul Sharma"}
                className="w-full rounded-xl border border-stone-200 bg-stone-50/50 py-2.5 pr-3.5 pl-10 text-sm text-stone-900 outline-none focus:border-orange-600 focus:bg-white"
              />
            </div>
          </div>

          {/* Mobile Number */}
          <div className="space-y-1.5">
            <label
              htmlFor="guest-mobile"
              className="block text-xs font-bold uppercase tracking-wide text-stone-600"
            >
              {isHi ? "मोबाइल नंबर *" : "Mobile Number *"}
            </label>
            <div className="relative">
              <Phone className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                id="guest-mobile"
                type="tel"
                inputMode="tel"
                required
                value={mobileNumber}
                onChange={(e) => handleMobileChange(e.target.value)}
                placeholder={isHi ? "10-अंकीय मोबाइल नंबर" : "e.g., 9876543210"}
                className="w-full rounded-xl border border-stone-200 bg-stone-50/50 py-2.5 pr-3.5 pl-10 text-sm text-stone-900 outline-none focus:border-orange-600 focus:bg-white"
              />
            </div>
          </div>

          {/* WhatsApp Number + Same as mobile checkbox directly below */}
          <div className="space-y-2">
            <label
              htmlFor="guest-whatsapp"
              className="block text-xs font-bold uppercase tracking-wide text-stone-600"
            >
              {isHi ? "व्हाट्सएप नंबर *" : "WhatsApp Number *"}
            </label>
            <div className="relative">
              <MessageCircle className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-emerald-600" />
              <input
                id="guest-whatsapp"
                type="tel"
                inputMode="tel"
                required={!sameAsMobile}
                disabled={sameAsMobile}
                value={sameAsMobile ? mobileNumber : whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder={
                  isHi ? "व्हाट्सएप नंबर (बिल भेजने के लिए)" : "WhatsApp number for direct bill"
                }
                className={`w-full rounded-xl border py-2.5 pr-3.5 pl-10 text-sm outline-none transition ${
                  sameAsMobile
                    ? "border-emerald-200 bg-emerald-50/60 text-emerald-950 font-medium"
                    : "border-stone-200 bg-stone-50/50 text-stone-900 focus:border-emerald-600 focus:bg-white"
                }`}
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 select-none">
              <input
                id="same-as-mobile"
                type="checkbox"
                checked={sameAsMobile}
                onChange={(e) => handleToggleSameAsMobile(e.target.checked)}
                className="h-4 w-4 rounded accent-emerald-600"
              />
              <span>
                {isHi ? "मोबाइल नंबर के समान (Same as mobile number)" : "Same as mobile number"}
              </span>
            </label>
          </div>

          <div className="rounded-xl bg-amber-50/80 border border-amber-200 px-3 py-2.5 text-[11px] text-amber-950 flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              {isHi
                ? "लॉगिन करने पर ₹50 छूट से लेकर 15% तक के डाइनिंग ऑफ़र तुरंत दिखेंगे और बिल सीधे व्हाट्सएप पर भेजा जाएगा।"
                : "Instant dining offers (Flat ₹50 to 15% OFF) unlock immediately, and your GST bill is sent to WhatsApp after payment."}
            </span>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-orange-700 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-orange-800 disabled:opacity-60 transition"
          >
            <Sparkles className="h-4 w-4" />
            <span>
              {submitting
                ? isHi
                  ? "सहेजा जा रहा है..."
                  : "Unlocking Offers..."
                : isAlreadyLoggedIn
                ? isHi
                  ? "अपडेट करें"
                  : "Save & Update Details"
                : isHi
                ? "लॉगिन करें और ऑफ़र अनलॉक करें"
                : "Login & Unlock Offers"}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
