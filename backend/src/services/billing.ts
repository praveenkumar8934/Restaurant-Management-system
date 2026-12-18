import { prisma } from "../db.js";
import { computeOfferDiscount } from "./offers.js";

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export async function recalculateSessionTotals(sessionId: string) {
  const session = await prisma.tableSession.findUnique({
    where: { id: sessionId },
    include: {
      restaurant: true,
      orders: {
        where: { status: { not: "CANCELLED" } },
      },
    },
  });

  if (!session) return null;

  const subtotal = round2(session.orders.reduce((sum, o) => sum + o.subtotal, 0));
  const rawTax = round2(session.orders.reduce((sum, o) => sum + o.taxAmount, 0));

  let discountAmount = Math.min(session.discountAmount || 0, subtotal);
  let discountReason = session.discountReason || "";

  if (session.appliedOfferCode) {
    const offerCalc = computeOfferDiscount(session.appliedOfferCode, subtotal);
    discountAmount = offerCalc.discountAmount;
    discountReason = offerCalc.discountReason;
  }

  const taxableAfterDiscount = Math.max(0, subtotal - discountAmount);
  const taxRatio = subtotal > 0 ? taxableAfterDiscount / subtotal : 0;
  const taxAmount = round2(rawTax * taxRatio);

  const serviceChargeRate = session.restaurant.serviceChargeRate || 0;
  const serviceCharge = round2((taxableAfterDiscount * serviceChargeRate) / 100);
  const tipAmount = round2(session.tipAmount || 0);

  const total = round2(taxableAfterDiscount + taxAmount + serviceCharge + tipAmount);

  return prisma.tableSession.update({
    where: { id: sessionId },
    data: {
      subtotal,
      taxAmount,
      serviceCharge,
      discountAmount,
      discountReason,
      tipAmount,
      total,
    },
  });
}
