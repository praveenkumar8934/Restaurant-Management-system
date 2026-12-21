import crypto from "crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { config } from "../config.js";
import {
  publicOrderLimiter,
  publicPaymentLimiter,
  publicScanLimiter,
  publicServiceLimiter,
} from "../middleware/rateLimit.js";
import { validateBody } from "../middleware/validate.js";
import { recalculateSessionTotals } from "../services/billing.js";
import { logActivity } from "../services/audit.js";
import { checkRestaurantGeofence } from "../services/geo.js";
import { MEMBER_OFFERS, findOfferByCode } from "../services/offers.js";
import {
  getCustomerLoyaltyStatus,
  normalizeCustomerKey,
  recordCustomerCheckInIfEligible,
  scratchCustomerReward,
} from "../services/loyalty.js";
import { resolvePublicAppBaseUrl } from "../services/qr.js";
import {
  dispatchWhatsAppBill,
  formatDisplayPhone,
  normalizeWhatsappDigits,
} from "../services/whatsapp.js";
import { CashfreeAdapter } from "../services/payment/CashfreeAdapter.js";
import { getPaymentAdapter } from "../services/payment/RazorpayAdapter.js";
import {
  emitOrderCreated,
  emitOrderUpdated,
  emitServiceRequest,
  emitSessionUpdated,
  emitTableUpdated,
} from "../socket.js";
import { processVerifiedPaymentWebhook } from "./webhooks.js";

const router = Router();

function safeTokenEquals(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

async function resolveTableByToken(restaurantSlugOrId: string, tableToken: string) {
  const restaurant = await prisma.restaurant.findFirst({
    where: {
      OR: [{ id: restaurantSlugOrId }, { slug: restaurantSlugOrId }],
    },
  });
  if (!restaurant) return null;

  const table = await prisma.table.findFirst({
    where: {
      restaurantId: restaurant.id,
      qrToken: tableToken,
      isActive: true,
    },
  });
  if (!table) return null;

  return { restaurant, table };
}

async function getFullSessionPayload(sessionId: string) {
  return prisma.tableSession.findUnique({
    where: { id: sessionId },
    include: {
      table: true,
      orders: {
        include: { items: true },
        orderBy: { createdAt: "asc" },
      },
      serviceRequests: {
        orderBy: { createdAt: "desc" },
        take: 15,
      },
      payments: {
        orderBy: { createdAt: "desc" },
      },
      feedbacks: {
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });
}

/**
 * GET /api/public/t/:restaurantSlugOrId/:tableToken
 * Resolves QR code -> active table session -> menu + orders + payments
 */
router.get("/t/:restaurantSlugOrId/:tableToken", publicScanLimiter, async (req, res) => {
  const { restaurantSlugOrId, tableToken } = req.params;
  const requestedSessionId = (req.query.sessionId as string) || "";
  const forceNew = req.query.newSession === "1";

  const resolved = await resolveTableByToken(restaurantSlugOrId, tableToken);
  if (!resolved) {
    return res.status(404).json({
      error: "Invalid or revoked table QR code. Please ask staff for assistance.",
    });
  }

  const { restaurant, table } = resolved;

  // 1. Check if caller provided an existing sessionId (e.g. page reload after paying online)
  let session = null;
  if (requestedSessionId && !forceNew) {
    const candidate = await prisma.tableSession.findFirst({
      where: {
        id: requestedSessionId,
        tableId: table.id,
        restaurantId: restaurant.id,
      },
    });
    if (candidate && candidate.status !== "CLOSED") {
      session = candidate;
    }
  }

  // 2. Otherwise look for an active open/pending session shared by all guests at this table
  if (!session) {
    session = await prisma.tableSession.findFirst({
      where: {
        tableId: table.id,
        restaurantId: restaurant.id,
        status: { in: ["OPEN", "BILL_REQUESTED", "PAYMENT_CASH_PENDING"] },
      },
      orderBy: { startedAt: "desc" },
    });
  }

  // 3. Create a new session on first scan
  if (!session) {
    session = await prisma.tableSession.create({
      data: {
        restaurantId: restaurant.id,
        tableId: table.id,
        status: "OPEN",
      },
    });

    if (table.status === "PAID") {
      const updatedTable = await prisma.table.update({
        where: { id: table.id },
        data: { status: "FREE" },
      });
      emitTableUpdated(restaurant.id, updatedTable);
    }
  }

  const [fullSession, categories, items] = await Promise.all([
    getFullSessionPayload(session.id),
    prisma.menuCategory.findMany({
      where: { restaurantId: restaurant.id, isActive: true },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.menuItem.findMany({
      where: { restaurantId: restaurant.id },
      include: { variants: true, addOns: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);

  return res.json({
    restaurant: {
      id: restaurant.id,
      slug: restaurant.slug,
      name: restaurant.name,
      tagline: restaurant.tagline,
      logoUrl: restaurant.logoUrl,
      address: restaurant.address,
      phone: restaurant.phone,
      gstNumber: restaurant.gstNumber,
      fssaiNumber: restaurant.fssaiNumber,
      googlePlaceId: restaurant.googlePlaceId,
      wifiSsid: restaurant.wifiSsid,
      wifiPassword: restaurant.wifiPassword,
      openingHours: restaurant.openingHours,
      instagramUrl: restaurant.instagramUrl,
      taxRate: restaurant.taxRate,
      serviceChargeRate: restaurant.serviceChargeRate,
      requireSessionPin: restaurant.requireSessionPin,
      gpsGuardEnabled: restaurant.gpsGuardEnabled,
      gpsRadiusMeters: restaurant.gpsRadiusMeters,
      cancelWindowSeconds: restaurant.cancelWindowSeconds,
    },
    table: fullSession?.table || table,
    session: fullSession,
    categories,
    offers: MEMBER_OFFERS,
    items: items.map((item) => ({
      ...item,
      tags: JSON.parse(item.tagsJson || "[]") as string[],
      allergens: JSON.parse(item.allergensJson || "[]") as string[],
    })),
  });
});

/**
 * GET /api/public/sessions/:sessionId
 * Polling fallback & reload sync endpoint
 */
router.get("/sessions/:sessionId", publicScanLimiter, async (req, res) => {
  const token = (req.headers["x-table-token"] as string) || (req.query.tableToken as string) || "";
  const session = await getFullSessionPayload(req.params.sessionId);
  if (!session || !session.table.isActive || !safeTokenEquals(session.table.qrToken, token)) {
    return res.status(403).json({ error: "Invalid table session access" });
  }
  return res.json({ session });
});

const createOrderSchema = z
  .object({
    tableToken: z.string().min(8),
    idempotencyKey: z.string().min(8).max(128),
    sessionPin: z.string().optional(),
    notes: z.string().max(400).optional().default(""),
    rewardId: z.string().min(1).optional(),
    location: z
      .object({
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        accuracy: z.number().min(0).max(50000).optional(),
      })
      .optional(),
    items: z
      .array(
        z.object({
          itemId: z.string().min(1),
          quantity: z.number().int().min(1).max(50),
          variantId: z.string().optional(),
          addOnIds: z.array(z.string()).optional().default([]),
          note: z.string().max(200).optional().default(""),
        })
      )
      .default([]),
  })
  .refine((data) => data.items.length > 0 || Boolean(data.rewardId), {
    message: "Please add at least one menu item or claim an active reward",
    path: ["items"],
  });

/**
 * POST /api/public/sessions/:sessionId/orders
 * Places a new order round (KOT) with idempotency + sold-out check + tableToken verification
 */
router.post(
  "/sessions/:sessionId/orders",
  publicOrderLimiter,
  validateBody(createOrderSchema),
  async (req, res) => {
    const body = req.body as z.infer<typeof createOrderSchema>;
    const { sessionId } = req.params;

    // 1. Idempotency check (prevents duplicate orders on double-tap)
    const existingOrder = await prisma.order.findUnique({
      where: { idempotencyKey: body.idempotencyKey },
      include: { items: true },
    });
    if (existingOrder) {
      if (existingOrder.sessionId !== sessionId) {
        return res.status(403).json({ error: "Idempotency key belongs to another session" });
      }
      const session = await getFullSessionPayload(sessionId);
      return res.status(200).json({ order: existingOrder, session, deduplicated: true });
    }

    // 2. Verify session & non-guessable tableToken
    const session = await prisma.tableSession.findUnique({
      where: { id: sessionId },
      include: { table: true, restaurant: true },
    });

    if (!session || !session.table.isActive || !safeTokenEquals(session.table.qrToken, body.tableToken)) {
      return res.status(403).json({ error: "Access denied for this table token" });
    }

    if (session.status === "PAID" || session.status === "CLOSED") {
      return res.status(400).json({
        error: "This table bill has already been paid. Scan again to start a new session.",
      });
    }

    if (session.restaurant.requireSessionPin) {
      if (!body.sessionPin || body.sessionPin.trim() !== session.restaurant.sessionPin) {
        return res.status(403).json({
          error: "Table Session PIN required. Please check the PIN displayed on your table or ask your waiter.",
          requiresPin: true,
        });
      }
    }

    const geo = checkRestaurantGeofence({
      restaurantName: session.restaurant.name,
      gpsGuardEnabled: session.restaurant.gpsGuardEnabled,
      gpsLatitude: session.restaurant.gpsLatitude,
      gpsLongitude: session.restaurant.gpsLongitude,
      gpsRadiusMeters: session.restaurant.gpsRadiusMeters,
      customerLatitude: body.location?.latitude,
      customerLongitude: body.location?.longitude,
    });

    if (!geo.allowed) {
      if (geo.outOfRange) {
        await logActivity({
          restaurantId: session.restaurantId,
          userName: session.customerName || "Guest",
          action: "GPS_ORDER_BLOCKED",
          entityType: "Table",
          entityId: session.tableId,
          details: {
            tableNumber: session.table.number,
            distanceMeters: geo.distanceMeters,
            allowedRadiusMeters: geo.allowedRadiusMeters,
          },
        }).catch(() => {});
      }
      return res.status(403).json({
        error: geo.reason,
        requiresLocation: Boolean(geo.requiresLocation),
        outOfRange: Boolean(geo.outOfRange),
        distanceMeters: geo.distanceMeters,
        allowedRadiusMeters: geo.allowedRadiusMeters,
      });
    }

    // 3. Validate all menu items & availability (edge case: sold out after adding to cart)
    const requestedIds = [...new Set(body.items.map((i) => i.itemId))];
    const dbItems =
      requestedIds.length > 0
        ? await prisma.menuItem.findMany({
            where: { id: { in: requestedIds }, restaurantId: session.restaurantId },
            include: { variants: true, addOns: true },
          })
        : [];
    const itemMap = new Map(dbItems.map((i) => [i.id, i]));

    const unavailable: Array<{ itemId: string; name: string }> = [];
    for (const reqItem of body.items) {
      const dbItem = itemMap.get(reqItem.itemId);
      if (!dbItem || !dbItem.isAvailable) {
        unavailable.push({
          itemId: reqItem.itemId,
          name: dbItem?.name || "Unknown item",
        });
      }
    }

    if (unavailable.length > 0) {
      return res.status(409).json({
        error: `Sorry, ${unavailable.map((u) => u.name).join(", ")} just sold out. Please remove or replace before ordering.`,
        unavailableItems: unavailable,
      });
    }

    // 3b. Validate optional scratch card free reward claim
    let claimedReward: {
      id: string;
      wonMenuItemId: string | null;
      wonItemName: string;
      wonItemPrice: number;
      wonItemIsVeg: boolean;
    } | null = null;

    if (body.rewardId) {
      const sessionCustomerKey = normalizeCustomerKey(
        session.customerPhone || session.customerWhatsapp
      );
      if (!sessionCustomerKey) {
        return res.status(400).json({
          error: "Please log in with your mobile number to claim your scratch card prize.",
        });
      }
      const reward = await prisma.customerScratchReward.findUnique({
        where: { id: body.rewardId },
      });
      if (
        !reward ||
        reward.restaurantId !== session.restaurantId ||
        reward.customerKey !== sessionCustomerKey
      ) {
        return res.status(403).json({ error: "Reward does not belong to this customer." });
      }
      if (reward.status !== "SCRATCHED") {
        return res.status(400).json({ error: "This scratch card prize has already been claimed." });
      }
      claimedReward = {
        id: reward.id,
        wonMenuItemId: reward.wonMenuItemId,
        wonItemName: reward.wonItemName,
        wonItemPrice: reward.wonItemPrice,
        wonItemIsVeg: reward.wonItemIsVeg,
      };
    }

    // 4. Compute exact server-side pricing
    let orderSubtotal = 0;
    let orderTax = 0;
    const defaultTaxRate = session.restaurant.taxRate ?? 5.0;

    const orderItemsData = body.items.map((reqItem) => {
      const dbItem = itemMap.get(reqItem.itemId)!;
      const variant = reqItem.variantId
        ? dbItem.variants.find((v) => v.id === reqItem.variantId)
        : dbItem.variants.find((v) => v.isDefault);

      const variantDelta = variant ? variant.priceDelta : 0;
      const selectedAddOns = dbItem.addOns.filter((a) => reqItem.addOnIds.includes(a.id));
      const addOnSum = selectedAddOns.reduce((s, a) => s + a.price, 0);

      const unitPrice = dbItem.price;
      const effectiveUnit = unitPrice + variantDelta + addOnSum;
      const lineTotal = Math.round((effectiveUnit * reqItem.quantity + Number.EPSILON) * 100) / 100;
      const itemTaxRate = dbItem.taxRate ?? defaultTaxRate;
      const lineTax = Math.round(((lineTotal * itemTaxRate) / 100 + Number.EPSILON) * 100) / 100;

      orderSubtotal += lineTotal;
      orderTax += lineTax;

      return {
        itemId: dbItem.id as string | null,
        itemNameSnapshot: dbItem.name,
        isVegSnapshot: dbItem.isVeg,
        quantity: reqItem.quantity,
        unitPriceSnapshot: unitPrice,
        variantNameSnapshot: variant ? `${variant.groupName}: ${variant.name}` : "",
        variantPriceSnapshot: variantDelta,
        addOnsJsonSnapshot: JSON.stringify(
          selectedAddOns.map((a) => ({ id: a.id, name: a.name, price: a.price }))
        ),
        lineTotal,
        note: reqItem.note || "",
      };
    });

    if (claimedReward) {
      orderItemsData.push({
        itemId: claimedReward.wonMenuItemId,
        itemNameSnapshot: claimedReward.wonItemName || "Scratch Card Surprise Dish",
        isVegSnapshot: claimedReward.wonItemIsVeg,
        quantity: 1,
        unitPriceSnapshot: 0,
        variantNameSnapshot: "Scratch Card Free Prize",
        variantPriceSnapshot: 0,
        addOnsJsonSnapshot: "[]",
        lineTotal: 0,
        note: `Free Scratch Card Reward (Menu value Rs.${Math.round(claimedReward.wonItemPrice)})`,
      });
    }

    orderSubtotal = Math.round((orderSubtotal + Number.EPSILON) * 100) / 100;
    orderTax = Math.round((orderTax + Number.EPSILON) * 100) / 100;

    const previousOrdersCount = await prisma.order.count({
      where: { sessionId: session.id },
    });

    const maxItemPrep =
      body.items.length > 0
        ? Math.max(
            10,
            ...body.items.map((reqItem) => itemMap.get(reqItem.itemId)?.prepMinutes || 15)
          )
        : 15;
    const batchBuffer = Math.min(8, Math.max(0, orderItemsData.length - 2) * 2);
    const estimatedPrepMinutes = Math.min(90, Math.max(5, maxItemPrep + batchBuffer));

    const orderCreateData = {
      restaurantId: session.restaurantId,
      sessionId: session.id,
      tableId: session.tableId,
      roundNumber: previousOrdersCount + 1,
      idempotencyKey: body.idempotencyKey,
      status: "RECEIVED",
      notes: body.notes,
      subtotal: orderSubtotal,
      taxAmount: orderTax,
      estimatedPrepMinutes,
      items: { create: orderItemsData },
    };

    const createdOrder = claimedReward
      ? await prisma
          .$transaction(
            async (tx) => {
              const redeemed = await tx.customerScratchReward.updateMany({
                where: { id: claimedReward.id, status: "SCRATCHED" },
                data: {
                  status: "REDEEMED",
                  redeemedSessionId: session.id,
                  redeemedAt: new Date(),
                },
              });
              if (redeemed.count === 0) {
                throw new Error("REWARD_ALREADY_REDEEMED");
              }

              const order = await tx.order.create({
                data: orderCreateData,
                include: { items: true, table: true },
              });

              await tx.customerScratchReward.update({
                where: { id: claimedReward.id },
                data: { redeemedOrderId: order.id },
              });

              return order;
            },
            { maxWait: 15000, timeout: 30000 }
          )
          .catch((err: unknown) => {
            if (err instanceof Error && err.message === "REWARD_ALREADY_REDEEMED") {
              return null;
            }
            throw err;
          })
      : await prisma.order.create({
          data: orderCreateData,
          include: { items: true, table: true },
        });

    if (!createdOrder) {
      return res.status(400).json({ error: "This scratch card prize has already been claimed." });
    }

    const updatedTable = await prisma.table.update({
      where: { id: session.tableId },
      data: { status: "ORDER_PLACED" },
    });

    if (session.status === "BILL_REQUESTED" || session.status === "PAYMENT_CASH_PENDING") {
      await prisma.tableSession.update({
        where: { id: session.id },
        data: { status: "OPEN" },
      });
    }

    await recalculateSessionTotals(session.id);
    const checkInResult = await recordCustomerCheckInIfEligible(session.restaurantId, session.id);
    const fullSession = await getFullSessionPayload(session.id);

    emitOrderCreated(session.restaurantId, session.id, createdOrder);
    emitTableUpdated(session.restaurantId, updatedTable);
    emitSessionUpdated(session.restaurantId, session.id, fullSession);

    return res.status(201).json({
      order: createdOrder,
      session: fullSession,
      deduplicated: false,
      loyalty: checkInResult.loyalty,
      newCheckInRecorded: checkInResult.newCheckInRecorded,
    });
  }
);

/**
 * POST /api/public/sessions/:sessionId/orders/:orderId/cancel
 * Customer short cancel window (e.g., 60s) before kitchen accepts
 */
router.post("/sessions/:sessionId/orders/:orderId/cancel", async (req, res) => {
  const tableToken = (req.body?.tableToken as string) || "";
  const { sessionId, orderId } = req.params;

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { session: { include: { table: true, restaurant: true } } },
  });

  if (!order || order.sessionId !== sessionId || !order.session.table.isActive || !safeTokenEquals(order.session.table.qrToken, tableToken)) {
    return res.status(403).json({ error: "Access denied" });
  }

  if (order.status !== "RECEIVED") {
    return res.status(400).json({
      error: "Kitchen has already accepted this order. Please call a waiter to modify it.",
    });
  }

  const elapsedSeconds = (Date.now() - order.createdAt.getTime()) / 1000;
  if (elapsedSeconds > order.session.restaurant.cancelWindowSeconds) {
    return res.status(400).json({
      error: `Cancel window (${order.session.restaurant.cancelWindowSeconds}s) has expired. Please call a waiter.`,
    });
  }

  const updatedOrder = await prisma.order.update({
    where: { id: order.id },
    data: { status: "CANCELLED", cancelReason: "Cancelled by guest within cancel window" },
    include: { items: true, table: true },
  });

  await recalculateSessionTotals(sessionId);
  const fullSession = await getFullSessionPayload(sessionId);

  const remainingActiveOrders =
    fullSession?.orders.filter((o) => o.status !== "CANCELLED").length || 0;
  if (remainingActiveOrders === 0) {
    const freedTable = await prisma.table.update({
      where: { id: order.tableId },
      data: { status: "FREE" },
    });
    emitTableUpdated(order.restaurantId, freedTable);
  }

  emitOrderUpdated(order.restaurantId, sessionId, updatedOrder);
  emitSessionUpdated(order.restaurantId, sessionId, fullSession);

  return res.json({ order: updatedOrder, session: fullSession });
});

const serviceRequestSchema = z.object({
  tableToken: z.string().min(8),
  type: z.enum(["CALL_WAITER", "REQUEST_BILL", "REQUEST_ITEMS"]),
  reason: z.string().max(200).optional().default(""),
});

/**
 * POST /api/public/sessions/:sessionId/service-requests
 * Call Waiter, Request Items, or Request Bill
 */
router.post(
  "/sessions/:sessionId/service-requests",
  publicServiceLimiter,
  validateBody(serviceRequestSchema),
  async (req, res) => {
    const body = req.body as z.infer<typeof serviceRequestSchema>;
    const { sessionId } = req.params;

    const session = await prisma.tableSession.findUnique({
      where: { id: sessionId },
      include: { table: true },
    });

    if (!session || !session.table.isActive || !safeTokenEquals(session.table.qrToken, body.tableToken)) {
      return res.status(403).json({ error: "Invalid table token" });
    }
    if (session.status === "CLOSED") {
      return res.status(400).json({ error: "Session is closed" });
    }

    const requestRecord = await prisma.serviceRequest.create({
      data: {
        restaurantId: session.restaurantId,
        sessionId: session.id,
        tableId: session.tableId,
        type: body.type,
        reason: body.reason,
        status: "PENDING",
      },
      include: { table: true },
    });

    if (body.type === "REQUEST_BILL" && session.status === "OPEN") {
      await prisma.tableSession.update({
        where: { id: session.id },
        data: { status: "BILL_REQUESTED" },
      });
      const updatedTable = await prisma.table.update({
        where: { id: session.tableId },
        data: { status: "WAITING_FOR_BILL" },
      });
      emitTableUpdated(session.restaurantId, updatedTable);
    }

    const fullSession = await getFullSessionPayload(session.id);
    emitServiceRequest(session.restaurantId, session.id, "service:requested", requestRecord);
    emitSessionUpdated(session.restaurantId, session.id, fullSession);

    return res.status(201).json({ request: requestRecord, session: fullSession });
  }
);

const tipSchema = z.object({
  tableToken: z.string().min(8),
  tipAmount: z.number().min(0).max(50000),
});

router.post("/sessions/:sessionId/tip", validateBody(tipSchema), async (req, res) => {
  const { tableToken, tipAmount } = req.body as z.infer<typeof tipSchema>;
  const session = await prisma.tableSession.findUnique({
    where: { id: req.params.sessionId },
    include: { table: true },
  });
  if (!session || !session.table.isActive || !safeTokenEquals(session.table.qrToken, tableToken)) {
    return res.status(403).json({ error: "Invalid table token" });
  }
  if (session.status === "PAID" || session.status === "CLOSED") {
    return res.status(400).json({ error: "Session already paid" });
  }

  await prisma.tableSession.update({
    where: { id: session.id },
    data: { tipAmount },
  });
  await recalculateSessionTotals(session.id);
  const fullSession = await getFullSessionPayload(session.id);
  emitSessionUpdated(session.restaurantId, session.id, fullSession);
  return res.json({ session: fullSession });
});

const onlinePaymentSchema = z.object({
  tableToken: z.string().min(8),
  tipAmount: z.number().min(0).max(50000).optional(),
});

/**
 * POST /api/public/sessions/:sessionId/payments/online
 * Initiates online payment through Cashfree / PaymentAdapter
 */
router.post(
  "/sessions/:sessionId/payments/online",
  publicPaymentLimiter,
  validateBody(onlinePaymentSchema),
  async (req, res) => {
    const body = req.body as z.infer<typeof onlinePaymentSchema>;
    const { sessionId } = req.params;

    let session = await prisma.tableSession.findUnique({
      where: { id: sessionId },
      include: { table: true, restaurant: true },
    });

    if (!session || !session.table.isActive || !safeTokenEquals(session.table.qrToken, body.tableToken)) {
      return res.status(403).json({ error: "Invalid table token" });
    }
    if (session.status === "PAID" || session.status === "CLOSED") {
      return res.status(400).json({ error: "This bill has already been paid." });
    }

    if (typeof body.tipAmount === "number") {
      await prisma.tableSession.update({
        where: { id: session.id },
        data: { tipAmount: body.tipAmount },
      });
    }

    const recalculated = await recalculateSessionTotals(session.id);
    if (!recalculated || recalculated.total <= 0) {
      return res.status(400).json({ error: "No payable items on this bill yet." });
    }

    const providerOrderId = `NVN_${Date.now()}_${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    const adapter = getPaymentAdapter();

    const returnBase = `${resolvePublicAppBaseUrl(req.headers.origin)}/t/${
      session.restaurant.slug
    }/${session.table.qrToken}`;
    const notifyUrl = `${config.apiBaseUrl.replace(/\/$/, "")}/api/webhooks/cashfree`;

    const gatewayOrder = await adapter.createOrder({
      orderId: providerOrderId,
      amount: recalculated.total,
      currency: "INR",
      customerId: `table_${session.table.number}_${session.id.slice(-6)}`,
      returnUrl: returnBase,
      notifyUrl,
      tableNumber: session.table.number,
      restaurantName: session.restaurant.name,
    });

    const payment = await prisma.payment.create({
      data: {
        restaurantId: session.restaurantId,
        sessionId: session.id,
        method: "ONLINE",
        provider: gatewayOrder.provider,
        providerOrderId: gatewayOrder.providerOrderId,
        amount: recalculated.total,
        tipAmount: recalculated.tipAmount,
        status: "PENDING",
        checkoutUrl: gatewayOrder.checkoutUrl,
      },
    });

    return res.status(201).json({
      payment,
      checkoutUrl: gatewayOrder.checkoutUrl,
      isSandboxSimulated: gatewayOrder.isSandboxSimulated,
    });
  }
);

const cashPaymentSchema = z.object({
  tableToken: z.string().min(8),
  tipAmount: z.number().min(0).max(50000).optional(),
});

/**
 * POST /api/public/sessions/:sessionId/payments/cash
 * Customer chooses Pay by Cash; alerts waiter and manager
 */
router.post(
  "/sessions/:sessionId/payments/cash",
  publicPaymentLimiter,
  validateBody(cashPaymentSchema),
  async (req, res) => {
    const body = req.body as z.infer<typeof cashPaymentSchema>;
    const { sessionId } = req.params;

    const session = await prisma.tableSession.findUnique({
      where: { id: sessionId },
      include: { table: true },
    });

    if (!session || !session.table.isActive || !safeTokenEquals(session.table.qrToken, body.tableToken)) {
      return res.status(403).json({ error: "Invalid table token" });
    }
    if (session.status === "PAID" || session.status === "CLOSED") {
      return res.status(400).json({ error: "This bill has already been paid." });
    }

    if (typeof body.tipAmount === "number") {
      await prisma.tableSession.update({
        where: { id: session.id },
        data: { tipAmount: body.tipAmount },
      });
    }
    const recalculated = await recalculateSessionTotals(session.id);
    if (!recalculated || recalculated.total <= 0) {
      return res.status(400).json({ error: "No payable items on this bill yet." });
    }

    await prisma.tableSession.update({
      where: { id: session.id },
      data: { status: "PAYMENT_CASH_PENDING" },
    });

    const updatedTable = await prisma.table.update({
      where: { id: session.tableId },
      data: { status: "WAITING_FOR_BILL" },
    });

    // Avoid duplicate pending cash payments
    let payment = await prisma.payment.findFirst({
      where: { sessionId: session.id, method: "CASH", status: "PENDING" },
    });

    if (!payment) {
      payment = await prisma.payment.create({
        data: {
          restaurantId: session.restaurantId,
          sessionId: session.id,
          method: "CASH",
          provider: "CASH",
          providerOrderId: `CASH_${Date.now()}_${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
          amount: recalculated.total,
          tipAmount: recalculated.tipAmount,
          status: "PENDING",
          paymentChannel: "CASH",
        },
      });
    } else {
      payment = await prisma.payment.update({
        where: { id: payment.id },
        data: { amount: recalculated.total, tipAmount: recalculated.tipAmount },
      });
    }

    const requestRecord = await prisma.serviceRequest.create({
      data: {
        restaurantId: session.restaurantId,
        sessionId: session.id,
        tableId: session.tableId,
        type: "CASH_PAYMENT",
        reason: `Cash collection requested: ₹${recalculated.total.toFixed(2)}`,
        status: "PENDING",
      },
      include: { table: true },
    });

    const fullSession = await getFullSessionPayload(session.id);
    emitServiceRequest(session.restaurantId, session.id, "service:requested", requestRecord);
    emitTableUpdated(session.restaurantId, updatedTable);
    emitSessionUpdated(session.restaurantId, session.id, fullSession);

    return res.status(201).json({ payment, session: fullSession });
  }
);

/**
 * GET /api/public/payments/order/:providerOrderId
 * Returns payment summary for the Sandbox Checkout UI (requires matching tableToken)
 */
router.get("/payments/order/:providerOrderId", publicPaymentLimiter, async (req, res) => {
  const token =
    (req.headers["x-table-token"] as string) || (req.query.tableToken as string) || "";
  const payment = await prisma.payment.findUnique({
    where: { providerOrderId: req.params.providerOrderId },
    include: {
      session: {
        include: { table: true, restaurant: true },
      },
    },
  });
  if (
    !payment ||
    !payment.session.table.isActive ||
    !safeTokenEquals(payment.session.table.qrToken, token)
  ) {
    return res.status(403).json({ error: "Invalid or unauthorized payment order access" });
  }
  return res.json({
    payment: {
      id: payment.id,
      providerOrderId: payment.providerOrderId,
      amount: payment.amount,
      tipAmount: payment.tipAmount,
      status: payment.status,
      provider: payment.provider,
    },
    tableNumber: payment.session.table.number,
    restaurantName: payment.session.restaurant.name,
    restaurantSlug: payment.session.restaurant.slug,
    sessionId: payment.sessionId,
  });
});

const sandboxCompleteSchema = z.object({
  tableToken: z.string().min(8),
  providerOrderId: z.string().min(4),
  outcome: z.enum(["SUCCESS", "FAILED"]),
  channel: z.enum(["UPI", "CARD", "NETBANKING", "WALLET"]).optional().default("UPI"),
});

/**
 * POST /api/public/payments/sandbox-complete
 * Simulates Cashfree Hosted Checkout sending a signed server-side webhook
 * Disabled in production unless ALLOW_SANDBOX_SIMULATOR=true, and requires matching tableToken.
 */
router.post(
  "/payments/sandbox-complete",
  publicPaymentLimiter,
  validateBody(sandboxCompleteSchema),
  async (req, res) => {
    const allowSandbox =
      config.nodeEnv !== "production" || process.env.ALLOW_SANDBOX_SIMULATOR === "true";
    if (!allowSandbox || (config.cashfreeAppId && config.cashfreeSecretKey)) {
      return res.status(403).json({
        error: "Sandbox simulator is disabled in this environment.",
      });
    }

    const { tableToken, providerOrderId, outcome, channel } = req.body as z.infer<
      typeof sandboxCompleteSchema
    >;
    const payment = await prisma.payment.findUnique({
      where: { providerOrderId },
      include: { session: { include: { table: true, restaurant: true } } },
    });

    if (
      !payment ||
      !payment.session.table.isActive ||
      !safeTokenEquals(payment.session.table.qrToken, tableToken)
    ) {
      return res.status(403).json({ error: "Access denied for this payment order" });
    }

    const adapter = new CashfreeAdapter();
    const timestamp = String(Math.floor(Date.now() / 1000));
    const webhookPayloadObj = {
      type: outcome === "SUCCESS" ? "PAYMENT_SUCCESS_WEBHOOK" : "PAYMENT_FAILED_WEBHOOK",
      event_time: new Date().toISOString(),
      data: {
        order: {
          order_id: providerOrderId,
          order_amount: payment.amount,
          order_currency: "INR",
        },
        payment: {
          cf_payment_id: `cf_sim_${Date.now()}`,
          payment_status: outcome === "SUCCESS" ? "SUCCESS" : "FAILED",
          payment_amount: payment.amount,
          payment_group: channel.toLowerCase(),
        },
      },
    };

    const rawBody = JSON.stringify(webhookPayloadObj);
    const signature = adapter.signWebhookPayload(timestamp, rawBody);

    // Verify using the exact production webhook verifier
    const verified = adapter.verifyWebhookSignature(rawBody, {
      "x-webhook-signature": signature,
      "x-webhook-timestamp": timestamp,
    });

    if (!verified.valid) {
      return res.status(500).json({ error: "Internal signature verification mismatch" });
    }

    const result = await processVerifiedPaymentWebhook({
      providerOrderId: verified.providerOrderId,
      providerPaymentId: verified.providerPaymentId,
      status: verified.status,
      paymentChannel: verified.paymentChannel,
      rawPayload: verified.rawPayload,
    });

    return res.json({
      verified: true,
      status: result.found ? result.payment.status : outcome,
      redirectUrl: `/t/${payment.session.restaurant.slug}/${payment.session.table.qrToken}?sessionId=${payment.sessionId}`,
    });
  }
);

const feedbackSchema = z.object({
  tableToken: z.string().min(8),
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(500).optional().default(""),
  googleReviewClicked: z.boolean().optional().default(false),
});

router.post("/sessions/:sessionId/feedback", validateBody(feedbackSchema), async (req, res) => {
  const body = req.body as z.infer<typeof feedbackSchema>;
  const { sessionId } = req.params;

  const session = await prisma.tableSession.findUnique({
    where: { id: sessionId },
    include: { table: true },
  });
  if (!session || !session.table.isActive || !safeTokenEquals(session.table.qrToken, body.tableToken)) {
    return res.status(403).json({ error: "Invalid table token" });
  }

  const existing = await prisma.feedback.findFirst({ where: { sessionId: session.id } });
  const feedback = existing
    ? await prisma.feedback.update({
        where: { id: existing.id },
        data: {
          rating: body.rating,
          comment: body.comment,
          googleReviewClicked: body.googleReviewClicked || existing.googleReviewClicked,
        },
      })
    : await prisma.feedback.create({
        data: {
          restaurantId: session.restaurantId,
          sessionId: session.id,
          tableId: session.tableId,
          rating: body.rating,
          comment: body.comment,
          googleReviewClicked: body.googleReviewClicked,
        },
      });

  const fullSession = await getFullSessionPayload(session.id);
  return res.status(201).json({ feedback, session: fullSession });
});

router.get("/sessions/:sessionId/receipt", async (req, res) => {
  const token = (req.headers["x-table-token"] as string) || (req.query.tableToken as string) || "";
  const session = await prisma.tableSession.findUnique({
    where: { id: req.params.sessionId },
    include: {
      restaurant: true,
      table: true,
      orders: {
        where: { status: { not: "CANCELLED" } },
        include: { items: true },
        orderBy: { createdAt: "asc" },
      },
      payments: {
        where: { status: "PAID" },
        orderBy: { paidAt: "desc" },
      },
    },
  });

  if (!session || !session.table.isActive || !safeTokenEquals(session.table.qrToken, token)) {
    return res.status(403).json({ error: "Invalid table token" });
  }

  const cgst = Math.round(((session.taxAmount / 2) + Number.EPSILON) * 100) / 100;
  const sgst = Math.round(((session.taxAmount - cgst) + Number.EPSILON) * 100) / 100;

  return res.json({
    receipt: {
      invoiceNumber: `INV-${session.id.slice(-8).toUpperCase()}`,
      restaurantName: session.restaurant.name,
      address: session.restaurant.address,
      phone: session.restaurant.phone,
      gstNumber: session.restaurant.gstNumber,
      fssaiNumber: session.restaurant.fssaiNumber,
      tableNumber: session.table.number,
      tableName: session.table.name,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      items: session.orders.flatMap((o) => o.items),
      subtotal: session.subtotal,
      discountAmount: session.discountAmount,
      taxRate: session.restaurant.taxRate,
      cgst,
      sgst,
      taxAmount: session.taxAmount,
      serviceCharge: session.serviceCharge,
      tipAmount: session.tipAmount,
      total: session.total,
      payment: session.payments[0] || null,
    },
  });
});

router.post(
  "/sessions/:sessionId/customer-login",
  publicServiceLimiter,
  async (req, res) => {
    const schema = z.object({
      tableToken: z.string().min(8),
      name: z.string().trim().min(2, "Please enter your name").max(80),
      mobileNumber: z.string().trim().min(8, "Enter a valid mobile number").max(24),
      sameAsMobile: z.boolean().optional().default(false),
      whatsappNumber: z.string().trim().max(24).optional().default(""),
      offerCode: z.string().trim().max(32).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid input" });
    }

    const body = parsed.data;
    const { sessionId } = req.params;

    const session = await prisma.tableSession.findUnique({
      where: { id: sessionId },
      include: { table: true },
    });
    if (!session || !session.table.isActive || !safeTokenEquals(session.table.qrToken, body.tableToken)) {
      return res.status(403).json({ error: "Invalid table token" });
    }
    if (session.status === "CLOSED") {
      return res.status(400).json({ error: "Session is closed" });
    }

    const mobileDigits = normalizeWhatsappDigits(body.mobileNumber);
    if (mobileDigits.length < 10 || mobileDigits.length > 15) {
      return res.status(400).json({ error: "Please enter a valid 10-digit mobile number" });
    }

    const rawWa = body.sameAsMobile ? body.mobileNumber : body.whatsappNumber;
    const waDigits = normalizeWhatsappDigits(rawWa);
    if (waDigits.length < 10 || waDigits.length > 15) {
      return res.status(400).json({
        error: "Please enter a valid WhatsApp number or tick 'Same as mobile number'",
      });
    }

    const validOffer =
      body.offerCode && findOfferByCode(body.offerCode)
        ? body.offerCode.trim().toUpperCase()
        : session.appliedOfferCode || "SAVE50";

    await prisma.tableSession.update({
      where: { id: session.id },
      data: {
        customerName: body.name,
        customerPhone: formatDisplayPhone(mobileDigits),
        customerWhatsapp: formatDisplayPhone(waDigits),
        customerLoggedInAt: session.customerLoggedInAt || new Date(),
        appliedOfferCode: session.discountAmount > 0 && !session.appliedOfferCode ? "" : validOffer,
      },
    });

    await recalculateSessionTotals(session.id);

    const checkInResult = await recordCustomerCheckInIfEligible(session.restaurantId, session.id);

    if (session.status === "PAID") {
      await dispatchWhatsAppBill(session.id, { forceResend: true }).catch(() => {});
    }

    const fullSession = await getFullSessionPayload(session.id);
    emitSessionUpdated(session.restaurantId, session.id, fullSession);

    return res.json({
      session: fullSession,
      offers: MEMBER_OFFERS,
      loyalty: checkInResult.loyalty,
      newCheckInRecorded: checkInResult.newCheckInRecorded,
    });
  }
);

router.post(
  "/sessions/:sessionId/offer",
  publicServiceLimiter,
  async (req, res) => {
    const schema = z.object({
      tableToken: z.string().min(8),
      offerCode: z.string().trim().max(32),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid offer request" });
    }

    const { tableToken, offerCode } = parsed.data;
    const session = await prisma.tableSession.findUnique({
      where: { id: req.params.sessionId },
      include: { table: true },
    });
    if (!session || !session.table.isActive || !safeTokenEquals(session.table.qrToken, tableToken)) {
      return res.status(403).json({ error: "Invalid table token" });
    }
    if (!session.customerPhone) {
      return res.status(400).json({ error: "Please log in with mobile & WhatsApp to apply member offers" });
    }
    if (session.status === "PAID" || session.status === "CLOSED") {
      return res.status(400).json({ error: "Cannot change offer after payment" });
    }

    const cleanedCode = offerCode ? offerCode.toUpperCase() : "";
    if (cleanedCode && !findOfferByCode(cleanedCode)) {
      return res.status(400).json({ error: "Offer code not found" });
    }

    await prisma.tableSession.update({
      where: { id: session.id },
      data: {
        appliedOfferCode: cleanedCode,
        ...(cleanedCode ? {} : { discountAmount: 0, discountReason: "" }),
      },
    });

    await recalculateSessionTotals(session.id);
    const fullSession = await getFullSessionPayload(session.id);
    emitSessionUpdated(session.restaurantId, session.id, fullSession);

    return res.json({ session: fullSession });
  }
);

router.post(
  "/sessions/:sessionId/verify-location",
  publicServiceLimiter,
  async (req, res) => {
    const schema = z.object({
      tableToken: z.string().min(8),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Valid GPS coordinates are required" });
    }

    const { tableToken, latitude, longitude } = parsed.data;
    const session = await prisma.tableSession.findUnique({
      where: { id: req.params.sessionId },
      include: { table: true, restaurant: true },
    });
    if (!session || !session.table.isActive || !safeTokenEquals(session.table.qrToken, tableToken)) {
      return res.status(403).json({ error: "Invalid table token" });
    }

    const geo = checkRestaurantGeofence({
      restaurantName: session.restaurant.name,
      gpsGuardEnabled: session.restaurant.gpsGuardEnabled,
      gpsLatitude: session.restaurant.gpsLatitude,
      gpsLongitude: session.restaurant.gpsLongitude,
      gpsRadiusMeters: session.restaurant.gpsRadiusMeters,
      customerLatitude: latitude,
      customerLongitude: longitude,
    });

    return res.json(geo);
  }
);

router.post(
  "/sessions/:sessionId/whatsapp-bill",
  publicServiceLimiter,
  async (req, res) => {
    const schema = z.object({
      tableToken: z.string().min(8),
      forceResend: z.boolean().optional().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request" });
    }

    const { tableToken, forceResend } = parsed.data;
    const session = await prisma.tableSession.findUnique({
      where: { id: req.params.sessionId },
      include: { table: true },
    });
    if (!session || !session.table.isActive || !safeTokenEquals(session.table.qrToken, tableToken)) {
      return res.status(403).json({ error: "Invalid table token" });
    }
    if (session.status !== "PAID") {
      return res.status(400).json({ error: "Bill can be sent to WhatsApp after payment" });
    }
    if (!session.customerWhatsapp) {
      return res.status(400).json({ error: "No WhatsApp number linked to this table session" });
    }

    const dispatch = await dispatchWhatsAppBill(session.id, { forceResend });
    const fullSession = await getFullSessionPayload(session.id);
    emitSessionUpdated(session.restaurantId, session.id, fullSession);

    return res.json({ session: fullSession, dispatch });
  }
);

/**
 * GET /api/public/loyalty/status
 * Returns customer check-in progress (X / 6) and scratch card reward status.
 */
router.get(
  "/loyalty/status",
  publicScanLimiter,
  async (req, res) => {
    const restaurantSlug = String(req.query.restaurantSlug || req.query.restaurantId || "").trim();
    const tableToken = String(req.query.tableToken || "").trim();
    const sessionId = String(req.query.sessionId || "").trim();
    let phone = String(req.query.phone || "").trim();

    if (!restaurantSlug || !tableToken) {
      return res.status(400).json({ error: "restaurantSlug and tableToken are required" });
    }

    const resolved = await resolveTableByToken(restaurantSlug, tableToken);
    if (!resolved) {
      return res.status(403).json({ error: "Invalid table token" });
    }

    if (!phone && sessionId) {
      const sess = await prisma.tableSession.findUnique({
        where: { id: sessionId },
        select: { restaurantId: true, customerPhone: true, customerWhatsapp: true },
      });
      if (sess && sess.restaurantId === resolved.restaurant.id) {
        phone = sess.customerPhone || sess.customerWhatsapp || "";
      }
    }

    const loyalty = await getCustomerLoyaltyStatus(resolved.restaurant.id, phone);
    return res.json({ loyalty });
  }
);

/**
 * POST /api/public/loyalty/scratch
 * Scratches the unlocked 6-check-in next-day reward card and awards a random free available dish.
 */
router.post(
  "/loyalty/scratch",
  publicServiceLimiter,
  async (req, res) => {
    const schema = z.object({
      restaurantSlug: z.string().min(1),
      tableToken: z.string().min(8),
      sessionId: z.string().optional(),
      phone: z.string().optional(),
      customerName: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid scratch request" });
    }

    const resolved = await resolveTableByToken(parsed.data.restaurantSlug, parsed.data.tableToken);
    if (!resolved) {
      return res.status(403).json({ error: "Invalid table token" });
    }

    let rawPhone = parsed.data.phone || "";
    let customerName = parsed.data.customerName || "";

    if (parsed.data.sessionId) {
      const sess = await prisma.tableSession.findUnique({
        where: { id: parsed.data.sessionId },
        select: {
          restaurantId: true,
          customerName: true,
          customerPhone: true,
          customerWhatsapp: true,
        },
      });
      if (sess && sess.restaurantId === resolved.restaurant.id) {
        if (!rawPhone) rawPhone = sess.customerPhone || sess.customerWhatsapp || "";
        if (!customerName) customerName = sess.customerName || "";
      }
    }

    const result = await scratchCustomerReward(resolved.restaurant.id, rawPhone, customerName);
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error, code: result.code });
    }

    return res.json({
      reward: result.reward,
      alreadyScratched: result.alreadyScratched,
      loyalty: result.loyalty,
    });
  }
);

export default router;
