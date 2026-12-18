import { MenuCategory, MenuItem, Order } from "./types";

export type MenuLanguage = "en" | "hi";

export const COMMON_ALLERGENS = ["Dairy", "Nuts", "Gluten", "Soy", "Egg", "Shellfish"] as const;
export const COMMON_DIETARY_TAGS = [
  "Bestseller",
  "Chef's Special",
  "New",
  "Jain",
  "Vegan",
  "Gluten-Free",
] as const;

const ALLERGEN_LABELS_HI: Record<string, string> = {
  dairy: "डेयरी मुक्त",
  nuts: "मेवे रहित",
  gluten: "ग्लूटेन मुक्त",
  soy: "सोया मुक्त",
  egg: "अंडा रहित",
  shellfish: "शेलफिश मुक्त",
};

const ALLERGEN_RAW_HI: Record<string, string> = {
  dairy: "डेयरी",
  nuts: "मेवे",
  gluten: "ग्लूटेन",
  soy: "सोया",
  egg: "अंडा",
  shellfish: "शेलफिश",
};

const TAG_LABELS_HI: Record<string, string> = {
  bestseller: "बेस्टसेलर",
  "chef's special": "शेफ स्पेशल",
  new: "नया",
  jain: "जैन",
  vegan: "वीगन",
  "gluten-free": "ग्लूटेन-फ्री",
};

const CATEGORY_HINTS_HI: Array<[string, string]> = [
  ["starter", "स्टार्टर्स"],
  ["appetizer", "ऐपेटाइज़र"],
  ["main", "मुख्य भोजन"],
  ["curry", "करी"],
  ["bread", "रोटी और नान"],
  ["naan", "रोटी और नान"],
  ["roti", "रोटी और नान"],
  ["rice", "चावल और बिरयानी"],
  ["biryani", "बिरयानी"],
  ["beverage", "पेय पदार्थ"],
  ["drink", "पेय पदार्थ"],
  ["dessert", "मिठाइयाँ"],
  ["sweet", "मिठाइयाँ"],
  ["combo", "कॉम्बो"],
  ["breakfast", "नाश्ता"],
  ["chinese", "चाइनीज़"],
  ["snack", "स्नैक्स"],
  ["soup", "सूप"],
  ["salad", "सलाद"],
];

export const MENU_COPY = {
  en: {
    searchPlaceholder: "Search paneer, biryani, naan...",
    vegOnly: "Veg Only",
    allDishes: "All Dishes",
    anyPrice: "Any Price",
    under200: "Under ₹200",
    midPrice: "₹200 – ₹350",
    above350: "Above ₹350",
    allCategories: "All",
    allergenFreeHeading: "Allergen-Free",
    noMatchingDishes: "No dishes match your filters",
    resetFilters: "Reset all filters",
    soldOut: "Sold Out",
    customisable: "Customisable",
    addBtn: "+ ADD",
    addMoreBtn: "Add",
    prepMinUnit: "min",
    containsAllergens: "Contains:",
    callWaiter: "Call Waiter",
    viewOrders: "View Orders",
    viewBillPay: "View Bill & Pay",
    viewReceipt: "View Receipt",
    cartTab: "Cart",
    ordersTab: "Table Orders",
    placeOrder: "Place Order to Kitchen",
    sending: "Sending to Kitchen...",
    kitchenEtaPrefix: "ETA",
    readyIn: "Ready in",
    almostReady: "Almost ready!",
    readyServed: "Ready for your table!",
    liveTracker: "Live Kitchen",
    orderServed: "Served",
    orderCancelled: "Cancelled",
    loginBtn: "Login",
    loginUnlockBtn: "Login & Unlock Offers",
    loginPromoBanner: "Log in with Name & WhatsApp to unlock exclusive dining offers and receive your paid bill directly on WhatsApp.",
    offersHeading: "Member Offers Unlocked",
    billWhatsappTag: "Direct WhatsApp Bill Active",
  },
  hi: {
    searchPlaceholder: "पनीर, बिरयानी, नान खोजें...",
    vegOnly: "केवल शाकाहारी",
    allDishes: "सभी व्यंजन",
    anyPrice: "कोई भी कीमत",
    under200: "₹200 से कम",
    midPrice: "₹200 – ₹350",
    above350: "₹350 से अधिक",
    allCategories: "सभी",
    allergenFreeHeading: "एलर्जी-मुक्त फ़िल्टर",
    noMatchingDishes: "आपके फ़िल्टर से कोई व्यंजन नहीं मिला",
    resetFilters: "सभी फ़िल्टर रीसेट करें",
    soldOut: "उपलब्ध नहीं",
    customisable: "कस्टमाइज़ करें",
    addBtn: "+ जोड़ें",
    addMoreBtn: "जोड़ें",
    prepMinUnit: "मि",
    containsAllergens: "सामग्री चेतावनी:",
    callWaiter: "वेटर बुलाएं",
    viewOrders: "ऑर्डर देखें",
    viewBillPay: "बिल और भुगतान",
    viewReceipt: "रसीद देखें",
    cartTab: "कार्ट",
    ordersTab: "टेबल ऑर्डर",
    placeOrder: "किचन में ऑर्डर भेजें",
    sending: "किचन में भेजा जा रहा है...",
    kitchenEtaPrefix: "अनुमानित समय",
    readyIn: "तैयार होने में",
    almostReady: "लगभग तैयार!",
    readyServed: "आपकी टेबल के लिए तैयार!",
    liveTracker: "लाइव किचन",
    orderServed: "परोसा गया",
    orderCancelled: "रद्द",
    loginBtn: "लॉगिन",
    loginUnlockBtn: "लॉगिन करें और ऑफर पाएं",
    loginPromoBanner: "विशेष ऑफ़र अनलॉक करने और भुगतान के बाद सीधे व्हाट्सएप पर बिल पाने के लिए लॉगिन करें।",
    offersHeading: "आपके लिए विशेष ऑफ़र अनलॉक",
    billWhatsappTag: "व्हाट्सएप पर सीधा बिल सक्रिय",
  },
} as const;

export function getLocalizedCategoryName(cat: MenuCategory, lang: MenuLanguage): string {
  if (lang === "en") return cat.name;
  if (cat.nameHi && cat.nameHi.trim()) return cat.nameHi.trim();
  const lower = cat.name.toLowerCase();
  const found = CATEGORY_HINTS_HI.find(([key]) => lower.includes(key));
  return found ? found[1] : cat.name;
}

export function getLocalizedDish(
  item: MenuItem,
  lang: MenuLanguage
): { name: string; description: string } {
  if (lang === "en") {
    return { name: item.name, description: item.description };
  }
  return {
    name: item.nameHi && item.nameHi.trim() ? item.nameHi.trim() : item.name,
    description:
      item.descriptionHi && item.descriptionHi.trim()
        ? item.descriptionHi.trim()
        : item.description,
  };
}

export function getLocalizedTag(tag: string, lang: MenuLanguage): string {
  if (lang === "en") return tag;
  return TAG_LABELS_HI[tag.toLowerCase()] || tag;
}

export function getAllergenFreeChipLabel(allergen: string, lang: MenuLanguage): string {
  if (lang === "en") return `${allergen}-Free`;
  return ALLERGEN_LABELS_HI[allergen.toLowerCase()] || `${allergen} मुक्त`;
}

export function getAllergenRawLabel(allergen: string, lang: MenuLanguage): string {
  if (lang === "en") return allergen;
  return ALLERGEN_RAW_HI[allergen.toLowerCase()] || allergen;
}

export interface OrderEtaInfo {
  totalMinutes: number;
  remainingSec: number;
  progressPct: number;
  formattedRemaining: string;
  isComplete: boolean;
  isOverdue: boolean;
}

export function getOrderEtaInfo(order: Order, nowMs: number): OrderEtaInfo {
  const totalMinutes = Math.max(5, order.estimatedPrepMinutes || 15);
  const startMs = new Date(order.acceptedAt || order.createdAt).getTime();
  const totalMs = totalMinutes * 60 * 1000;
  const elapsedMs = Math.max(0, nowMs - startMs);
  const remainingMs = Math.max(0, totalMs - elapsedMs);
  const remainingSec = Math.ceil(remainingMs / 1000);

  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const formattedRemaining =
    mins > 0 ? `${mins}m ${String(secs).padStart(2, "0")}s` : `${secs}s`;

  const isComplete = order.status === "READY" || order.status === "SERVED";
  const progressPct = isComplete
    ? 100
    : Math.min(96, Math.max(6, Math.round((elapsedMs / totalMs) * 100)));

  return {
    totalMinutes,
    remainingSec,
    progressPct,
    formattedRemaining,
    isComplete,
    isOverdue: !isComplete && elapsedMs > totalMs,
  };
}
