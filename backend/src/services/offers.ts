export interface MemberOffer {
  code: string;
  badge: string;
  title: string;
  titleHi: string;
  description: string;
  descriptionHi: string;
  minSubtotal: number;
  discountType: "FLAT" | "PERCENT";
  discountValue: number;
  maxDiscount?: number;
}

export const MEMBER_OFFERS: MemberOffer[] = [
  {
    code: "SAVE50",
    badge: "FLAT ₹50 OFF",
    title: "Welcome ₹50 Instant Off",
    titleHi: "₹50 की तुरंत छूट",
    description: "Flat ₹50 off on orders ₹299 & above",
    descriptionHi: "₹299 या उससे अधिक के ऑर्डर पर ₹50 की छूट",
    minSubtotal: 299,
    discountType: "FLAT",
    discountValue: 50,
  },
  {
    code: "WELCOME10",
    badge: "10% OFF",
    title: "10% Member Privilege",
    titleHi: "10% सदस्य विशेष छूट",
    description: "10% off up to ₹150 on orders ₹499+",
    descriptionHi: "₹499+ के ऑर्डर पर ₹150 तक 10% छूट",
    minSubtotal: 499,
    discountType: "PERCENT",
    discountValue: 10,
    maxDiscount: 150,
  },
  {
    code: "FEAST15",
    badge: "15% OFF",
    title: "15% Grand Feast Offer",
    titleHi: "15% ग्रैंड फीस्ट ऑफर",
    description: "15% off up to ₹300 on orders ₹999+",
    descriptionHi: "₹999+ के ऑर्डर पर ₹300 तक 15% छूट",
    minSubtotal: 999,
    discountType: "PERCENT",
    discountValue: 15,
    maxDiscount: 300,
  },
];

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function findOfferByCode(code: string): MemberOffer | undefined {
  const upper = code.trim().toUpperCase();
  return MEMBER_OFFERS.find((o) => o.code === upper);
}

export function computeOfferDiscount(
  offerCode: string,
  subtotal: number
): { discountAmount: number; discountReason: string; offer?: MemberOffer } {
  const offer = findOfferByCode(offerCode);
  if (!offer || subtotal < offer.minSubtotal) {
    return {
      discountAmount: 0,
      discountReason: offer ? `${offer.code} (Min ₹${offer.minSubtotal})` : "",
      offer,
    };
  }

  let discount =
    offer.discountType === "FLAT"
      ? offer.discountValue
      : (subtotal * offer.discountValue) / 100;

  if (typeof offer.maxDiscount === "number") {
    discount = Math.min(discount, offer.maxDiscount);
  }
  discount = Math.min(round2(discount), subtotal);

  return {
    discountAmount: discount,
    discountReason: `${offer.code} (${offer.badge})`,
    offer,
  };
}
