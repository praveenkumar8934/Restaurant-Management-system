import crypto from "crypto";
import path from "path";
import fs from "fs";
import { Router } from "express";
import bcrypt from "bcryptjs";
import multer from "multer";
import { z } from "zod";
import { prisma } from "../db.js";
import {
  invalidateAuthUserCache,
  requireAuth,
  requireRoles,
} from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { recalculateSessionTotals } from "../services/billing.js";
import {
  buildTableMenuUrl,
  generateQrDataUrl,
  generateQrPngBuffer,
  generateTableQrToken,
} from "../services/qr.js";
import { logActivity } from "../services/audit.js";
import { signKdsUnlockToken, verifyKdsUnlockToken } from "../services/kdsLock.js";
import {
  CHECKIN_TARGET,
  createBonusScratchReward,
  getKolkataDateKey,
  getRestaurantScratchConfig,
  isMissingLoyaltyTableError,
} from "../services/loyalty.js";
import {
  emitKdsSecurityUpdated,
  emitMenuUpdated,
  emitOrderCreated,
  emitOrderUpdated,
  emitServiceRequest,
  emitSessionUpdated,
  emitStaffUpdated,
  emitTableUpdated,
} from "../socket.js";

const router = Router();
router.use(requireAuth);

// Ensure uploads directory exists
const uploadsDir = path.resolve(process.cwd(), "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const ALLOWED_IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const ALLOWED_IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const safeExt = ALLOWED_IMAGE_EXT.has(ext) ? ext : ".jpg";
      cb(null, `menu_${Date.now()}_${crypto.randomBytes(4).toString("hex")}${safeExt}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_IMAGE_MIME.has(file.mimetype) || !ALLOWED_IMAGE_EXT.has(ext)) {
      return cb(new Error("Only JPEG, PNG, WebP, and GIF images are allowed."));
    }
    return cb(null, true);
  },
});

/**
 * GET /api/manager/bootstrap
 * Returns complete operational state for Manager Portal & KDS
 */
router.get("/bootstrap", async (req, res) => {
  const restaurantId = req.user!.restaurantId;

  const [restaurant, tables, orders, alerts, categories, menuItems, activeSessions] =
    await Promise.all([
      prisma.restaurant.findUnique({ where: { id: restaurantId } }),
      prisma.table.findMany({
        where: { restaurantId },
        orderBy: { number: "asc" },
      }),
      prisma.order.findMany({
        where: { restaurantId },
        include: { items: true, table: true },
        orderBy: { createdAt: "desc" },
        take: 60,
      }),
      prisma.serviceRequest.findMany({
        where: { restaurantId },
        include: { table: true },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.menuCategory.findMany({
        where: { restaurantId },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.menuItem.findMany({
        where: { restaurantId },
        include: { variants: true, addOns: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      }),
      prisma.tableSession.findMany({
        where: {
          restaurantId,
          status: { in: ["OPEN", "BILL_REQUESTED", "PAYMENT_CASH_PENDING", "PAID"] },
        },
        include: {
          table: true,
          orders: { include: { items: true }, orderBy: { createdAt: "asc" } },
          payments: { orderBy: { createdAt: "desc" } },
        },
        orderBy: { startedAt: "desc" },
      }),
    ]);

  if (!restaurant) {
    return res.status(404).json({ error: "Restaurant not found" });
  }

  const role = req.user!.role;
  if (
    role === "KITCHEN" &&
    restaurant.kdsLockEnabled &&
    !verifyKdsUnlockToken(req.header("x-kds-token"), restaurant.id, restaurant.kdsPasscodeHash)
  ) {
    return res.status(423).json({
      error: "KDS is locked. Enter KDS PIN or password.",
      locked: true,
      kdsLockEnabled: true,
      restaurantName: restaurant.name,
    });
  }

  const canSeeQr = role === "OWNER" || role === "MANAGER" || role === "WAITER";
  const canSeeSecrets = role === "OWNER" || role === "MANAGER";

  const requestOrigin =
    (typeof req.query.baseUrl === "string" ? req.query.baseUrl : "") || req.headers.origin;

  const isBillableSession = (s: (typeof activeSessions)[number]) =>
    s.orders.some((o) => o.status !== "CANCELLED") || s.total > 0;

  const billableSessions = activeSessions.filter(isBillableSession);

  const staleOccupiedIds: string[] = [];

  const tablesWithQr = await Promise.all(
    tables.map(async (t) => {
      const rawActiveSession = activeSessions.find(
        (s) => s.tableId === t.id && s.status !== "CLOSED"
      );
      const hasActiveOrders = Boolean(
        rawActiveSession?.orders.some((o) => o.status !== "CANCELLED")
      );
      const activeSession =
        rawActiveSession && isBillableSession(rawActiveSession) ? rawActiveSession : null;
      let tableRecord = t;
      if (t.status === "OCCUPIED" && !hasActiveOrders) {
        staleOccupiedIds.push(t.id);
        tableRecord = { ...t, status: "FREE" };
      }
      if (!canSeeQr) {
        const { qrToken: _omitted, ...safeTable } = tableRecord;
        return {
          ...safeTable,
          activeSession,
        };
      }
      const url = buildTableMenuUrl(restaurant.slug, tableRecord.qrToken, requestOrigin);
      const qrDataUrl = await generateQrDataUrl(url);
      return {
        ...tableRecord,
        menuUrl: url,
        qrDataUrl,
        activeSession,
      };
    })
  );

  if (staleOccupiedIds.length > 0) {
    void prisma.table
      .updateMany({
        where: { id: { in: staleOccupiedIds } },
        data: { status: "FREE" },
      })
      .catch(() => {});
  }

  const { kdsPasscodeHash: _kdsHash, ...restRestaurant } = restaurant;
  const safeRestaurant = canSeeSecrets
    ? { ...restRestaurant, hasKdsPasscode: Boolean(_kdsHash) }
    : {
        ...restRestaurant,
        sessionPin: "",
        wifiPassword: "",
        hasKdsPasscode: Boolean(_kdsHash),
      };

  return res.json({
    restaurant: safeRestaurant,
    tables: tablesWithQr,
    orders,
    alerts,
    categories,
    menuItems: menuItems.map((m) => ({
      ...m,
      tags: JSON.parse(m.tagsJson || "[]") as string[],
      allergens: JSON.parse(m.allergensJson || "[]") as string[],
    })),
    activeSessions: billableSessions,
  });
});

/**
 * POST /api/manager/upload
 * Upload menu item image
 */
router.post(
  "/upload",
  requireRoles("OWNER", "MANAGER"),
  (req, res, next) => {
    upload.single("image")(req, res, (err) => {
      if (err) {
        return res.status(400).json({ error: err.message || "Invalid upload" });
      }
      return next();
    });
  },
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: "No image file provided" });
    }
    return res.status(201).json({
      url: `/uploads/${req.file.filename}`,
    });
  }
);

/**
 * PATCH /api/manager/orders/:orderId/status
 */
const updateOrderStatusSchema = z.object({
  status: z.enum(["RECEIVED", "ACCEPTED", "PREPARING", "READY", "SERVED", "CANCELLED"]),
  cancelReason: z.string().max(300).optional().default(""),
  estimatedPrepMinutes: z.number().int().min(1).max(180).optional(),
});

router.patch(
  "/orders/:orderId/status",
  requireRoles("OWNER", "MANAGER", "WAITER", "KITCHEN"),
  validateBody(updateOrderStatusSchema),
  async (req, res) => {
    const { status, cancelReason, estimatedPrepMinutes } = req.body as z.infer<
      typeof updateOrderStatusSchema
    >;
    const order = await prisma.order.findFirst({
      where: { id: req.params.orderId, restaurantId: req.user!.restaurantId },
    });
    if (!order) {
      return res.status(404).json({ error: "Order not found" });
    }

    const now = new Date();
    const updatedOrder = await prisma.order.update({
      where: { id: order.id },
      data: {
        status,
        cancelReason: status === "CANCELLED" ? cancelReason : order.cancelReason,
        estimatedPrepMinutes: estimatedPrepMinutes ?? order.estimatedPrepMinutes,
        acceptedAt: status === "ACCEPTED" && !order.acceptedAt ? now : order.acceptedAt,
        readyAt: status === "READY" && !order.readyAt ? now : order.readyAt,
        servedAt: status === "SERVED" && !order.servedAt ? now : order.servedAt,
      },
      include: { items: true, table: true },
    });

    if (status === "CANCELLED") {
      await recalculateSessionTotals(order.sessionId);
    }

    const fullSession = await prisma.tableSession.findUnique({
      where: { id: order.sessionId },
      include: {
        table: true,
        orders: { include: { items: true }, orderBy: { createdAt: "asc" } },
        payments: true,
        serviceRequests: { orderBy: { createdAt: "desc" } },
      },
    });

    void logActivity({
      restaurantId: req.user!.restaurantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      action: `ORDER_STATUS_${status}`,
      entityType: "Order",
      entityId: order.id,
      details: { tableId: order.tableId, cancelReason },
    }).catch(() => {});

    emitOrderUpdated(req.user!.restaurantId, order.sessionId, updatedOrder);
    if (fullSession) {
      emitSessionUpdated(req.user!.restaurantId, order.sessionId, fullSession);
    }

    return res.json({ order: updatedOrder, session: fullSession });
  }
);

/**
 * POST /api/manager/orders
 * P1: Waiter/Manager creates an order on behalf of a table (customers without phones)
 */
const staffCreateOrderSchema = z.object({
  tableId: z.string().min(1),
  notes: z.string().max(400).optional().default(""),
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
    .min(1),
});

router.post(
  "/orders",
  requireRoles("OWNER", "MANAGER", "WAITER"),
  validateBody(staffCreateOrderSchema),
  async (req, res) => {
    const body = req.body as z.infer<typeof staffCreateOrderSchema>;
    const restaurantId = req.user!.restaurantId;

    const [restaurant, table] = await Promise.all([
      prisma.restaurant.findUnique({ where: { id: restaurantId } }),
      prisma.table.findFirst({ where: { id: body.tableId, restaurantId } }),
    ]);
    if (!restaurant || !table) {
      return res.status(404).json({ error: "Table not found" });
    }

    let session = await prisma.tableSession.findFirst({
      where: {
        tableId: table.id,
        restaurantId,
        status: { in: ["OPEN", "BILL_REQUESTED", "PAYMENT_CASH_PENDING"] },
      },
      orderBy: { startedAt: "desc" },
    });
    if (!session) {
      session = await prisma.tableSession.create({
        data: { restaurantId, tableId: table.id, status: "OPEN" },
      });
    }

    const dbItems = await prisma.menuItem.findMany({
      where: { id: { in: body.items.map((i) => i.itemId) }, restaurantId },
      include: { variants: true, addOns: true },
    });
    const itemMap = new Map(dbItems.map((i) => [i.id, i]));

    let subtotal = 0;
    let taxAmount = 0;
    const orderItemsData = body.items.map((reqItem) => {
      const dbItem = itemMap.get(reqItem.itemId);
      if (!dbItem) throw new Error(`Menu item ${reqItem.itemId} not found`);
      const variant = reqItem.variantId
        ? dbItem.variants.find((v) => v.id === reqItem.variantId)
        : dbItem.variants.find((v) => v.isDefault);
      const variantDelta = variant ? variant.priceDelta : 0;
      const addOns = dbItem.addOns.filter((a) => reqItem.addOnIds.includes(a.id));
      const addOnSum = addOns.reduce((s, a) => s + a.price, 0);
      const lineTotal =
        Math.round(((dbItem.price + variantDelta + addOnSum) * reqItem.quantity + Number.EPSILON) * 100) /
        100;
      const itemTaxRate = dbItem.taxRate ?? restaurant.taxRate;
      const lineTax = Math.round(((lineTotal * itemTaxRate) / 100 + Number.EPSILON) * 100) / 100;
      subtotal += lineTotal;
      taxAmount += lineTax;

      return {
        itemId: dbItem.id,
        itemNameSnapshot: dbItem.name,
        isVegSnapshot: dbItem.isVeg,
        quantity: reqItem.quantity,
        unitPriceSnapshot: dbItem.price,
        variantNameSnapshot: variant ? `${variant.groupName}: ${variant.name}` : "",
        variantPriceSnapshot: variantDelta,
        addOnsJsonSnapshot: JSON.stringify(addOns.map((a) => ({ id: a.id, name: a.name, price: a.price }))),
        lineTotal,
        note: reqItem.note || "",
      };
    });

    const roundNumber = (await prisma.order.count({ where: { sessionId: session.id } })) + 1;
    const maxItemPrep = Math.max(
      10,
      ...body.items.map((reqItem) => itemMap.get(reqItem.itemId)?.prepMinutes || 15)
    );
    const batchBuffer = Math.min(8, Math.max(0, body.items.length - 2) * 2);
    const estimatedPrepMinutes = Math.min(90, Math.max(5, maxItemPrep + batchBuffer));

    const order = await prisma.order.create({
      data: {
        restaurantId,
        sessionId: session.id,
        tableId: table.id,
        roundNumber,
        idempotencyKey: `staff_${Date.now()}_${crypto.randomBytes(6).toString("hex")}`,
        status: "RECEIVED",
        notes: body.notes,
        placedByStaffId: req.user!.userId,
        subtotal: Math.round((subtotal + Number.EPSILON) * 100) / 100,
        taxAmount: Math.round((taxAmount + Number.EPSILON) * 100) / 100,
        estimatedPrepMinutes,
        items: { create: orderItemsData },
      },
      include: { items: true, table: true },
    });

    const updatedTable = await prisma.table.update({
      where: { id: table.id },
      data: { status: "ORDER_PLACED" },
    });
    await recalculateSessionTotals(session.id);
    const fullSession = await prisma.tableSession.findUnique({
      where: { id: session.id },
      include: { table: true, orders: { include: { items: true } }, payments: true },
    });

    await logActivity({
      restaurantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      action: "STAFF_ORDER_CREATED",
      entityType: "Order",
      entityId: order.id,
      details: { tableNumber: table.number },
    });

    emitOrderCreated(restaurantId, session.id, order);
    emitTableUpdated(restaurantId, updatedTable);
    if (fullSession) emitSessionUpdated(restaurantId, session.id, fullSession);

    return res.status(201).json({ order, session: fullSession });
  }
);

/**
 * PATCH /api/manager/alerts/:alertId
 * Acknowledge or resolve a ServiceRequest alert
 */
const alertActionSchema = z.object({
  status: z.enum(["ACKNOWLEDGED", "RESOLVED"]),
});

router.patch(
  "/alerts/:alertId",
  requireRoles("OWNER", "MANAGER", "WAITER", "CASHIER"),
  validateBody(alertActionSchema),
  async (req, res) => {
    const { status } = req.body as z.infer<typeof alertActionSchema>;
    const alert = await prisma.serviceRequest.findFirst({
      where: { id: req.params.alertId, restaurantId: req.user!.restaurantId },
    });
    if (!alert) {
      return res.status(404).json({ error: "Alert not found" });
    }

    const now = new Date();
    const updated = await prisma.serviceRequest.update({
      where: { id: alert.id },
      data: {
        status,
        acknowledgedAt: status === "ACKNOWLEDGED" ? now : alert.acknowledgedAt,
        resolvedAt: status === "RESOLVED" ? now : alert.resolvedAt,
        resolvedById: status === "RESOLVED" ? req.user!.userId : alert.resolvedById,
      },
      include: { table: true },
    });

    emitServiceRequest(req.user!.restaurantId, alert.sessionId, "service:updated", updated);
    return res.json({ alert: updated });
  }
);

/**
 * POST /api/manager/sessions/:sessionId/discount
 */
const discountSchema = z.object({
  discountAmount: z.number().min(0).max(50000),
  discountReason: z.string().min(2).max(200),
});

router.post(
  "/sessions/:sessionId/discount",
  requireRoles("OWNER", "MANAGER", "CASHIER"),
  validateBody(discountSchema),
  async (req, res) => {
    const { discountAmount, discountReason } = req.body as z.infer<typeof discountSchema>;
    const session = await prisma.tableSession.findFirst({
      where: { id: req.params.sessionId, restaurantId: req.user!.restaurantId },
    });
    if (!session) {
      return res.status(404).json({ error: "Session not found" });
    }

    await prisma.tableSession.update({
      where: { id: session.id },
      data: { discountAmount, discountReason, appliedOfferCode: "" },
    });
    await recalculateSessionTotals(session.id);

    const fullSession = await prisma.tableSession.findUnique({
      where: { id: session.id },
      include: { table: true, orders: { include: { items: true } }, payments: true },
    });

    void logActivity({
      restaurantId: req.user!.restaurantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      action: "DISCOUNT_APPLIED",
      entityType: "TableSession",
      entityId: session.id,
      details: { discountAmount, discountReason },
    }).catch(() => {});

    emitSessionUpdated(req.user!.restaurantId, session.id, fullSession);
    return res.json({ session: fullSession });
  }
);

/**
 * POST /api/manager/sessions/:sessionId/mark-cash-paid
 */
router.post(
  "/sessions/:sessionId/mark-cash-paid",
  requireRoles("OWNER", "MANAGER", "WAITER", "CASHIER"),
  async (req, res) => {
    const session = await prisma.tableSession.findFirst({
      where: { id: req.params.sessionId, restaurantId: req.user!.restaurantId },
      include: { table: true },
    });
    if (!session) {
      return res.status(404).json({ error: "Session not found" });
    }
    if (session.status === "PAID" || session.status === "CLOSED") {
      return res.status(400).json({ error: "Session is already paid" });
    }

    const recalculated = (await recalculateSessionTotals(session.id)) || session;
    const now = new Date();

    const pendingCash = await prisma.payment.findFirst({
      where: { sessionId: session.id, method: "CASH", status: "PENDING" },
    });

    if (pendingCash) {
      await prisma.payment.update({
        where: { id: pendingCash.id },
        data: {
          status: "PAID",
          amount: recalculated.total,
          tipAmount: recalculated.tipAmount,
          paidAt: now,
          gatewayRef: `CASH_BY_${req.user!.name.toUpperCase().replace(/\s+/g, "_")}`,
        },
      });
    } else {
      await prisma.payment.create({
        data: {
          restaurantId: session.restaurantId,
          sessionId: session.id,
          method: "CASH",
          provider: "CASH",
          providerOrderId: `CASH_${Date.now()}_${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
          amount: recalculated.total,
          tipAmount: recalculated.tipAmount,
          status: "PAID",
          paymentChannel: "CASH",
          paidAt: now,
          gatewayRef: `CASH_BY_${req.user!.name.toUpperCase().replace(/\s+/g, "_")}`,
        },
      });
    }

    await prisma.tableSession.update({
      where: { id: session.id },
      data: { status: "PAID", endedAt: now },
    });

    const { dispatchWhatsAppBill } = await import("../services/whatsapp.js");

    const [, updatedTable, , updatedSession] = await Promise.all([
      dispatchWhatsAppBill(session.id).catch((err) => {
        console.warn("[WhatsApp Dispatch] cash paid error:", err);
      }),
      prisma.table.update({
        where: { id: session.tableId },
        data: { status: "PAID" },
      }),
      prisma.serviceRequest.updateMany({
        where: {
          sessionId: session.id,
          type: { in: ["REQUEST_BILL", "CASH_PAYMENT"] },
          status: { not: "RESOLVED" },
        },
        data: { status: "RESOLVED", resolvedAt: now, resolvedById: req.user!.userId },
      }),
      prisma.tableSession.findUnique({
        where: { id: session.id },
        include: { table: true, orders: { include: { items: true } }, payments: true },
      }),
    ]);

    void logActivity({
      restaurantId: req.user!.restaurantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      action: "PAYMENT_CONFIRMED_CASH",
      entityType: "TableSession",
      entityId: session.id,
      details: { tableNumber: session.table.number, amount: recalculated.total },
    }).catch(() => {});

    emitSessionUpdated(req.user!.restaurantId, session.id, updatedSession);
    emitTableUpdated(req.user!.restaurantId, updatedTable);

    return res.json({ session: updatedSession, table: updatedTable });
  }
);

/**
 * POST /api/manager/payments/:paymentId/refund
 */
router.post(
  "/payments/:paymentId/refund",
  requireRoles("OWNER", "MANAGER"),
  async (req, res) => {
    const payment = await prisma.payment.findFirst({
      where: { id: req.params.paymentId, restaurantId: req.user!.restaurantId },
    });
    if (!payment || payment.status !== "PAID") {
      return res.status(400).json({ error: "Only paid transactions can be refunded" });
    }
    const updated = await prisma.payment.update({
      where: { id: payment.id },
      data: { status: "REFUNDED" },
    });

    await logActivity({
      restaurantId: req.user!.restaurantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      action: "PAYMENT_REFUNDED",
      entityType: "Payment",
      entityId: payment.id,
      details: { amount: payment.amount },
    });

    return res.json({ payment: updated });
  }
);

/**
 * POST /api/manager/tables/:tableId/reset
 * Marks table FREE and closes active/paid session for next guests
 */
router.post(
  "/tables/:tableId/reset",
  requireRoles("OWNER", "MANAGER", "WAITER", "CASHIER"),
  async (req, res) => {
    const table = await prisma.table.findFirst({
      where: { id: req.params.tableId, restaurantId: req.user!.restaurantId },
    });
    if (!table) {
      return res.status(404).json({ error: "Table not found" });
    }

    await prisma.tableSession.updateMany({
      where: {
        tableId: table.id,
        status: { in: ["OPEN", "BILL_REQUESTED", "PAYMENT_CASH_PENDING", "PAID"] },
      },
      data: { status: "CLOSED", endedAt: new Date() },
    });

    const updatedTable = await prisma.table.update({
      where: { id: table.id },
      data: { status: "FREE" },
    });

    emitTableUpdated(req.user!.restaurantId, updatedTable);
    return res.json({ table: updatedTable });
  }
);

/**
 * Table CRUD + QR Generation & Regeneration
 */
const createTableSchema = z.object({
  number: z.number().int().min(1).max(500),
  name: z.string().min(1).max(60),
  area: z.string().min(1).max(40).default("Main Hall"),
  capacity: z.number().int().min(1).max(30).default(4),
});

router.post(
  "/tables",
  requireRoles("OWNER", "MANAGER"),
  validateBody(createTableSchema),
  async (req, res) => {
    const body = req.body as z.infer<typeof createTableSchema>;
    const restaurantId = req.user!.restaurantId;

    const existing = await prisma.table.findFirst({
      where: { restaurantId, number: body.number },
    });
    if (existing) {
      return res.status(409).json({ error: `Table #${body.number} already exists` });
    }

    const restaurant = await prisma.restaurant.findUnique({ where: { id: restaurantId } });
    const qrToken = generateTableQrToken(restaurantId, body.number);
    const table = await prisma.table.create({
      data: {
        restaurantId,
        number: body.number,
        name: body.name,
        area: body.area,
        capacity: body.capacity,
        qrToken,
      },
    });

    const menuUrl = buildTableMenuUrl(restaurant!.slug, table.qrToken, req.headers.origin);
    const qrDataUrl = await generateQrDataUrl(menuUrl);

    await logActivity({
      restaurantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      action: "TABLE_CREATED",
      entityType: "Table",
      entityId: table.id,
      details: { number: table.number, area: table.area },
    });

    emitTableUpdated(restaurantId, table);
    return res.status(201).json({ table: { ...table, menuUrl, qrDataUrl } });
  }
);

router.post(
  "/tables/:tableId/regenerate-qr",
  requireRoles("OWNER", "MANAGER"),
  async (req, res) => {
    const restaurantId = req.user!.restaurantId;
    const [restaurant, table] = await Promise.all([
      prisma.restaurant.findUnique({ where: { id: restaurantId } }),
      prisma.table.findFirst({ where: { id: req.params.tableId, restaurantId } }),
    ]);
    if (!restaurant || !table) {
      return res.status(404).json({ error: "Table not found" });
    }

    const newQrToken = generateTableQrToken(restaurantId, table.number);
    const updated = await prisma.table.update({
      where: { id: table.id },
      data: { qrToken: newQrToken },
    });

    const menuUrl = buildTableMenuUrl(restaurant.slug, newQrToken, req.headers.origin);
    const qrDataUrl = await generateQrDataUrl(menuUrl);

    await logActivity({
      restaurantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      action: "TABLE_QR_REGENERATED",
      entityType: "Table",
      entityId: table.id,
      details: { tableNumber: table.number },
    });

    emitTableUpdated(restaurantId, updated);
    return res.json({ table: { ...updated, menuUrl, qrDataUrl } });
  }
);

router.get("/tables/:tableId/qr.png", requireRoles("OWNER", "MANAGER"), async (req, res) => {
  const restaurantId = req.user!.restaurantId;
  const [restaurant, table] = await Promise.all([
    prisma.restaurant.findUnique({ where: { id: restaurantId } }),
    prisma.table.findFirst({ where: { id: req.params.tableId, restaurantId } }),
  ]);
  if (!restaurant || !table) {
    return res.status(404).json({ error: "Table not found" });
  }
  const preferredOrigin =
    (typeof req.query.baseUrl === "string" ? req.query.baseUrl : "") || req.headers.origin;
  const url = buildTableMenuUrl(restaurant.slug, table.qrToken, preferredOrigin);
  const pngBuffer = await generateQrPngBuffer(url);
  res.setHeader("Content-Type", "image/png");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="table-${table.number}-qr.png"`
  );
  return res.send(pngBuffer);
});

/**
 * Menu Categories & Items CRUD + One-Switch Availability
 */
const categorySchema = z.object({
  name: z.string().min(1).max(60),
  nameHi: z.string().max(80).optional().default(""),
  description: z.string().max(200).optional().default(""),
  sortOrder: z.number().int().optional().default(0),
  activeTimeSlot: z.enum(["ALL", "BREAKFAST", "LUNCH", "DINNER"]).optional().default("ALL"),
});

router.post(
  "/categories",
  requireRoles("OWNER", "MANAGER"),
  validateBody(categorySchema),
  async (req, res) => {
    const body = req.body as z.infer<typeof categorySchema>;
    const category = await prisma.menuCategory.create({
      data: {
        restaurantId: req.user!.restaurantId,
        ...body,
      },
    });
    emitMenuUpdated(req.user!.restaurantId, { type: "CATEGORY_CREATED", category });
    return res.status(201).json({ category });
  }
);

const menuItemSchema = z.object({
  categoryId: z.string().min(1),
  name: z.string().min(1).max(100),
  nameHi: z.string().max(120).optional().default(""),
  description: z.string().max(400).optional().default(""),
  descriptionHi: z.string().max(400).optional().default(""),
  price: z.number().min(1).max(100000),
  prepMinutes: z.number().int().min(1).max(180).optional().default(15),
  imageUrl: z.string().max(500).optional().default(""),
  isVeg: z.boolean().default(true),
  spiceLevel: z.enum(["NONE", "MILD", "MEDIUM", "SPICY", "EXTRA_SPICY"]).default("MEDIUM"),
  tags: z.array(z.string()).optional().default([]),
  allergens: z.array(z.string()).optional().default([]),
  isAvailable: z.boolean().optional().default(true),
  isCombo: z.boolean().optional().default(false),
  variants: z
    .array(
      z.object({
        groupName: z.string().default("Portion"),
        name: z.string().min(1),
        priceDelta: z.number().default(0),
        isDefault: z.boolean().default(false),
      })
    )
    .optional()
    .default([]),
  addOns: z
    .array(
      z.object({
        name: z.string().min(1),
        price: z.number().min(0).default(0),
        isVeg: z.boolean().default(true),
      })
    )
    .optional()
    .default([]),
});

router.post(
  "/menu-items",
  requireRoles("OWNER", "MANAGER"),
  validateBody(menuItemSchema),
  async (req, res) => {
    const body = req.body as z.infer<typeof menuItemSchema>;
    const cat = await prisma.menuCategory.findFirst({
      where: { id: body.categoryId, restaurantId: req.user!.restaurantId },
    });
    if (!cat) {
      return res.status(404).json({ error: "Menu category not found for this restaurant" });
    }
    const item = await prisma.menuItem.create({
      data: {
        restaurantId: req.user!.restaurantId,
        categoryId: body.categoryId,
        name: body.name,
        nameHi: body.nameHi,
        description: body.description,
        descriptionHi: body.descriptionHi,
        price: body.price,
        prepMinutes: body.prepMinutes,
        imageUrl: body.imageUrl,
        isVeg: body.isVeg,
        spiceLevel: body.spiceLevel,
        tagsJson: JSON.stringify(body.tags),
        allergensJson: JSON.stringify(body.allergens),
        isAvailable: body.isAvailable,
        isCombo: body.isCombo,
        variants: { create: body.variants },
        addOns: { create: body.addOns },
      },
      include: { variants: true, addOns: true },
    });

    await logActivity({
      restaurantId: req.user!.restaurantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      action: "MENU_ITEM_CREATED",
      entityType: "MenuItem",
      entityId: item.id,
      details: { name: item.name, price: item.price },
    });

    emitMenuUpdated(req.user!.restaurantId, { type: "ITEM_CREATED", itemId: item.id });
    return res.status(201).json({
      item: {
        ...item,
        tags: body.tags,
        allergens: body.allergens,
      },
    });
  }
);

router.patch(
  "/menu-items/:itemId",
  requireRoles("OWNER", "MANAGER"),
  validateBody(menuItemSchema.partial()),
  async (req, res) => {
    const body = req.body as Partial<z.infer<typeof menuItemSchema>>;
    const existing = await prisma.menuItem.findFirst({
      where: { id: req.params.itemId, restaurantId: req.user!.restaurantId },
    });
    if (!existing) {
      return res.status(404).json({ error: "Menu item not found" });
    }
    if (body.categoryId) {
      const cat = await prisma.menuCategory.findFirst({
        where: { id: body.categoryId, restaurantId: req.user!.restaurantId },
      });
      if (!cat) {
        return res.status(404).json({ error: "Menu category not found for this restaurant" });
      }
    }

    if (body.variants) {
      await prisma.menuVariant.deleteMany({ where: { itemId: existing.id } });
    }
    if (body.addOns) {
      await prisma.menuAddOn.deleteMany({ where: { itemId: existing.id } });
    }

    const updated = await prisma.menuItem.update({
      where: { id: existing.id },
      data: {
        categoryId: body.categoryId ?? existing.categoryId,
        name: body.name ?? existing.name,
        nameHi: body.nameHi ?? existing.nameHi,
        description: body.description ?? existing.description,
        descriptionHi: body.descriptionHi ?? existing.descriptionHi,
        price: body.price ?? existing.price,
        prepMinutes: body.prepMinutes ?? existing.prepMinutes,
        imageUrl: body.imageUrl ?? existing.imageUrl,
        isVeg: body.isVeg ?? existing.isVeg,
        spiceLevel: body.spiceLevel ?? existing.spiceLevel,
        tagsJson: body.tags ? JSON.stringify(body.tags) : existing.tagsJson,
        allergensJson: body.allergens ? JSON.stringify(body.allergens) : existing.allergensJson,
        isAvailable: body.isAvailable ?? existing.isAvailable,
        isCombo: body.isCombo ?? existing.isCombo,
        variants: body.variants ? { create: body.variants } : undefined,
        addOns: body.addOns ? { create: body.addOns } : undefined,
      },
      include: { variants: true, addOns: true },
    });

    await logActivity({
      restaurantId: req.user!.restaurantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      action: "MENU_ITEM_UPDATED",
      entityType: "MenuItem",
      entityId: updated.id,
      details: { name: updated.name },
    });

    emitMenuUpdated(req.user!.restaurantId, { type: "ITEM_UPDATED", itemId: updated.id });
    return res.json({
      item: {
        ...updated,
        tags: JSON.parse(updated.tagsJson || "[]"),
        allergens: JSON.parse(updated.allergensJson || "[]"),
      },
    });
  }
);

router.patch(
  "/menu-items/:itemId/availability",
  requireRoles("OWNER", "MANAGER", "KITCHEN"),
  async (req, res) => {
    const isAvailable = Boolean(req.body?.isAvailable);
    const existing = await prisma.menuItem.findFirst({
      where: { id: req.params.itemId, restaurantId: req.user!.restaurantId },
    });
    if (!existing) {
      return res.status(404).json({ error: "Menu item not found" });
    }

    const updated = await prisma.menuItem.update({
      where: { id: existing.id },
      data: { isAvailable },
    });

    await logActivity({
      restaurantId: req.user!.restaurantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      action: isAvailable ? "MENU_ITEM_ENABLED" : "MENU_ITEM_MARKED_SOLD_OUT",
      entityType: "MenuItem",
      entityId: existing.id,
      details: { name: existing.name },
    });

    emitMenuUpdated(req.user!.restaurantId, {
      type: "AVAILABILITY_CHANGED",
      itemId: existing.id,
      isAvailable,
    });

    return res.json({ item: updated });
  }
);

router.delete(
  "/menu-items/:itemId",
  requireRoles("OWNER", "MANAGER"),
  async (req, res) => {
    const existing = await prisma.menuItem.findFirst({
      where: { id: req.params.itemId, restaurantId: req.user!.restaurantId },
    });
    if (!existing) {
      return res.status(404).json({ error: "Menu item not found" });
    }
    await prisma.menuItem.delete({ where: { id: existing.id } });
    emitMenuUpdated(req.user!.restaurantId, { type: "ITEM_DELETED", itemId: existing.id });
    return res.json({ deleted: true });
  }
);

/**
 * Analytics & Reports (P1)
 */
router.get("/reports", requireRoles("OWNER", "MANAGER", "CASHIER"), async (req, res) => {
  const restaurantId = req.user!.restaurantId;
  const days = Math.min(90, Math.max(1, Number(req.query.days || 7)));
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const [paidPayments, orders, feedbacks, resolvedAlerts, logs] = await Promise.all([
    prisma.payment.findMany({
      where: { restaurantId, status: "PAID", paidAt: { gte: since } },
      include: { session: true },
      orderBy: { paidAt: "desc" },
    }),
    prisma.order.findMany({
      where: { restaurantId, status: { not: "CANCELLED" }, createdAt: { gte: since } },
      include: { items: true },
    }),
    prisma.feedback.findMany({
      where: { restaurantId, createdAt: { gte: since } },
      include: { table: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.serviceRequest.findMany({
      where: { restaurantId, resolvedAt: { not: null }, createdAt: { gte: since } },
    }),
    prisma.activityLog.findMany({
      where: { restaurantId },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
  ]);

  const totalRevenue = paidPayments.reduce((s, p) => s + p.amount, 0);
  const onlineTotal = paidPayments
    .filter((p) => p.method === "ONLINE")
    .reduce((s, p) => s + p.amount, 0);
  const cashTotal = paidPayments
    .filter((p) => p.method === "CASH")
    .reduce((s, p) => s + p.amount, 0);
  const totalTax = paidPayments.reduce((s, p) => s + (p.session?.taxAmount || 0), 0);

  const itemCounts = new Map<string, { name: string; qty: number; revenue: number }>();
  for (const order of orders) {
    for (const item of order.items) {
      const curr = itemCounts.get(item.itemNameSnapshot) || {
        name: item.itemNameSnapshot,
        qty: 0,
        revenue: 0,
      };
      curr.qty += item.quantity;
      curr.revenue += item.lineTotal;
      itemCounts.set(item.itemNameSnapshot, curr);
    }
  }

  const sortedItems = [...itemCounts.values()].sort((a, b) => b.qty - a.qty);
  const avgRating =
    feedbacks.length > 0
      ? Math.round((feedbacks.reduce((s, f) => s + f.rating, 0) / feedbacks.length) * 10) / 10
      : 0;

  const avgWaiterResponseSec =
    resolvedAlerts.length > 0
      ? Math.round(
          resolvedAlerts.reduce(
            (s, a) => s + ((a.resolvedAt!.getTime() - a.createdAt.getTime()) / 1000),
            0
          ) / resolvedAlerts.length
        )
      : 0;

  // Hourly orders heatmap
  const hourlyDistribution = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    orders: orders.filter((o) => new Date(o.createdAt).getHours() === hour).length,
  }));

  return res.json({
    summary: {
      days,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      onlineTotal: Math.round(onlineTotal * 100) / 100,
      cashTotal: Math.round(cashTotal * 100) / 100,
      totalTax: Math.round(totalTax * 100) / 100,
      paidSessionsCount: paidPayments.length,
      ordersCount: orders.length,
      averageOrderValue:
        paidPayments.length > 0 ? Math.round((totalRevenue / paidPayments.length) * 100) / 100 : 0,
      avgRating,
      feedbackCount: feedbacks.length,
      googleReviewClicks: feedbacks.filter((f) => f.googleReviewClicked).length,
      avgWaiterResponseSec,
    },
    topSellingItems: sortedItems.slice(0, 8),
    lowSellingItems: [...sortedItems].reverse().slice(0, 5),
    hourlyDistribution,
    recentFeedbacks: feedbacks.slice(0, 20),
    recentPayments: paidPayments.slice(0, 30),
    activityLogs: logs,
  });
});

router.get("/reports/export.csv", requireRoles("OWNER", "MANAGER", "CASHIER"), async (req, res) => {
  const payments = await prisma.payment.findMany({
    where: { restaurantId: req.user!.restaurantId },
    include: { session: { include: { table: true } } },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  const rows = [
    ["PaymentID", "Date", "Table", "Method", "Channel", "Status", "Subtotal", "Tax", "Tip", "Total"],
    ...payments.map((p) => [
      p.providerOrderId,
      (p.paidAt || p.createdAt).toISOString(),
      `Table ${p.session?.table?.number || "?"}`,
      p.method,
      p.paymentChannel || p.provider,
      p.status,
      String(p.session?.subtotal ?? 0),
      String(p.session?.taxAmount ?? 0),
      String(p.tipAmount),
      String(p.amount),
    ]),
  ];

  const sanitizeCsvCell = (val: unknown) => {
    const str = String(val ?? "");
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csv = rows.map((r) => r.map(sanitizeCsvCell).join(",")).join("\n");
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", 'attachment; filename="restaurant-settlement-report.csv"');
  return res.send(csv);
});

/**
 * Staff Management (OWNER / MANAGER)
 */
router.get("/staff", requireRoles("OWNER", "MANAGER"), async (req, res) => {
  const users = await prisma.user.findMany({
    where: { restaurantId: req.user!.restaurantId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      assignedArea: true,
      isActive: true,
      createdAt: true,
    },
    orderBy: [{ isActive: "asc" }, { createdAt: "desc" }],
  });
  return res.json({ staff: users });
});

const createStaffSchema = z.object({
  name: z.string().min(2).max(60),
  email: z.string().email(),
  password: z.string().min(6).max(64),
  role: z.enum(["OWNER", "MANAGER", "WAITER", "KITCHEN", "CASHIER"]),
  assignedArea: z.string().max(40).optional().default("ALL"),
});

router.post(
  "/staff",
  requireRoles("OWNER", "MANAGER"),
  validateBody(createStaffSchema),
  async (req, res) => {
    const body = req.body as z.infer<typeof createStaffSchema>;
    if (body.role === "OWNER" && req.user!.role !== "OWNER") {
      return res.status(403).json({ error: "Only an Owner can create another Owner account." });
    }
    const existing = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    if (existing) {
      return res.status(409).json({ error: "A staff account with this email already exists" });
    }
    const passwordHash = await bcrypt.hash(body.password, 10);
    const user = await prisma.user.create({
      data: {
        restaurantId: req.user!.restaurantId,
        name: body.name,
        email: body.email.toLowerCase(),
        passwordHash,
        role: body.role,
        assignedArea: body.assignedArea,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        assignedArea: true,
        isActive: true,
      },
    });
    await logActivity({
      restaurantId: req.user!.restaurantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      action: "STAFF_CREATED",
      entityType: "User",
      entityId: user.id,
      details: { email: user.email, role: user.role },
    });
    emitStaffUpdated(req.user!.restaurantId, { type: "STAFF_CREATED", userId: user.id });
    return res.status(201).json({ user });
  }
);

const updateStaffSchema = z.object({
  role: z.enum(["OWNER", "MANAGER", "WAITER", "KITCHEN", "CASHIER"]).optional(),
  assignedArea: z.string().max(40).optional(),
  isActive: z.boolean().optional(),
});

router.patch(
  "/staff/:userId",
  requireRoles("OWNER", "MANAGER"),
  validateBody(updateStaffSchema),
  async (req, res) => {
    const body = req.body as z.infer<typeof updateStaffSchema>;
    const target = await prisma.user.findFirst({
      where: { id: req.params.userId, restaurantId: req.user!.restaurantId },
    });
    if (!target) {
      return res.status(404).json({ error: "Staff user not found" });
    }
    if (target.id === req.user!.userId && body.isActive === false) {
      return res.status(400).json({ error: "You cannot deactivate your own account." });
    }
    if (
      (target.role === "OWNER" || body.role === "OWNER") &&
      req.user!.role !== "OWNER"
    ) {
      return res.status(403).json({ error: "Only an Owner can modify Owner privileges." });
    }

    const updated = await prisma.user.update({
      where: { id: target.id },
      data: {
        role: body.role ?? target.role,
        assignedArea: body.assignedArea ?? target.assignedArea,
        isActive: body.isActive ?? target.isActive,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        assignedArea: true,
        isActive: true,
      },
    });

    invalidateAuthUserCache(updated.id);

    void logActivity({
      restaurantId: req.user!.restaurantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      action: "STAFF_UPDATED",
      entityType: "User",
      entityId: updated.id,
      details: body,
    }).catch(() => {});

    emitStaffUpdated(req.user!.restaurantId, { type: "STAFF_UPDATED", userId: updated.id });
    return res.json({ user: updated });
  }
);

router.delete(
  "/staff/:userId",
  requireRoles("OWNER", "MANAGER"),
  async (req, res) => {
    const target = await prisma.user.findFirst({
      where: { id: req.params.userId, restaurantId: req.user!.restaurantId },
    });
    if (!target) {
      return res.status(404).json({ error: "Staff user not found" });
    }
    if (target.id === req.user!.userId) {
      return res.status(400).json({ error: "You cannot remove your own account." });
    }
    if (target.role === "OWNER" && req.user!.role !== "OWNER") {
      return res.status(403).json({ error: "Only an Owner can remove an Owner account." });
    }

    await prisma.user.delete({ where: { id: target.id } });
    invalidateAuthUserCache(target.id);

    void logActivity({
      restaurantId: req.user!.restaurantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      action: target.isActive ? "STAFF_REMOVED" : "STAFF_REQUEST_REJECTED",
      entityType: "User",
      entityId: target.id,
      details: { email: target.email, role: target.role, name: target.name },
    }).catch(() => {});

    emitStaffUpdated(req.user!.restaurantId, {
      type: target.isActive ? "STAFF_REMOVED" : "SIGNUP_REJECTED",
      userId: target.id,
    });

    return res.json({ ok: true, deletedId: target.id });
  }
);

/**
 * Restaurant Settings (OWNER / MANAGER)
 */
const settingsSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  tagline: z.string().max(150).optional(),
  address: z.string().max(250).optional(),
  phone: z.string().max(30).optional(),
  gstNumber: z.string().max(30).optional(),
  fssaiNumber: z.string().max(30).optional(),
  googlePlaceId: z.string().max(120).optional(),
  wifiSsid: z.string().max(60).optional(),
  wifiPassword: z.string().max(60).optional(),
  openingHours: z.string().max(80).optional(),
  instagramUrl: z.string().max(200).optional(),
  taxRate: z.number().min(0).max(28).optional(),
  serviceChargeRate: z.number().min(0).max(20).optional(),
  requireSessionPin: z.boolean().optional(),
  sessionPin: z.string().min(4).max(8).optional(),
  gpsGuardEnabled: z.boolean().optional(),
  gpsLatitude: z.number().min(-90).max(90).nullable().optional(),
  gpsLongitude: z.number().min(-180).max(180).nullable().optional(),
  gpsRadiusMeters: z.number().int().min(20).max(5000).optional(),
  cancelWindowSeconds: z.number().int().min(0).max(300).optional(),
});

router.patch(
  "/settings",
  requireRoles("OWNER", "MANAGER"),
  validateBody(settingsSchema),
  async (req, res) => {
    const body = req.body as z.infer<typeof settingsSchema>;
    const current = await prisma.restaurant.findUnique({
      where: { id: req.user!.restaurantId },
    });
    if (!current) {
      return res.status(404).json({ error: "Restaurant not found" });
    }

    const nextEnabled = body.gpsGuardEnabled ?? current.gpsGuardEnabled;
    const nextLat = body.gpsLatitude !== undefined ? body.gpsLatitude : current.gpsLatitude;
    const nextLng = body.gpsLongitude !== undefined ? body.gpsLongitude : current.gpsLongitude;
    if (nextEnabled && (nextLat === null || nextLng === null)) {
      return res.status(400).json({
        error: "Please set restaurant GPS coordinates (or capture current location) before enabling GPS Guard.",
      });
    }

    const updated = await prisma.restaurant.update({
      where: { id: req.user!.restaurantId },
      data: body,
    });

    void logActivity({
      restaurantId: req.user!.restaurantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      action: "SETTINGS_UPDATED",
      entityType: "Restaurant",
      entityId: updated.id,
      details: body,
    }).catch(() => {});

    return res.json({ restaurant: updated });
  }
);

router.get(
  "/gps-logs",
  requireRoles("OWNER", "MANAGER"),
  async (req, res) => {
    const logs = await prisma.activityLog.findMany({
      where: {
        restaurantId: req.user!.restaurantId,
        action: "GPS_ORDER_BLOCKED",
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return res.json({ logs });
  }
);

/**
 * KDS Lock & Security Endpoints
 */
router.get("/kds/tickets", async (req, res) => {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: req.user!.restaurantId },
  });
  if (!restaurant) {
    return res.status(404).json({ error: "Restaurant not found" });
  }

  if (
    restaurant.kdsLockEnabled &&
    !verifyKdsUnlockToken(req.header("x-kds-token"), restaurant.id, restaurant.kdsPasscodeHash)
  ) {
    return res.status(423).json({
      error: "KDS is locked. Enter KDS PIN or password.",
      locked: true,
      kdsLockEnabled: true,
      restaurantName: restaurant.name,
    });
  }

  const orders = await prisma.order.findMany({
    where: { restaurantId: restaurant.id },
    include: { items: true, table: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  const { kdsPasscodeHash: _kdsHash, sessionPin: _sp, wifiPassword: _wp, ...safeRestaurant } =
    restaurant;

  return res.json({
    restaurant: { ...safeRestaurant, hasKdsPasscode: Boolean(_kdsHash) },
    orders,
  });
});

const kdsVerifySchema = z.object({
  passcode: z.string().min(1).max(64),
});

router.post("/kds/verify", validateBody(kdsVerifySchema), async (req, res) => {
  const { passcode } = req.body as z.infer<typeof kdsVerifySchema>;
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: req.user!.restaurantId },
  });
  if (!restaurant) {
    return res.status(404).json({ error: "Restaurant not found" });
  }

  if (!restaurant.kdsLockEnabled) {
    return res.json({ ok: true, kdsLockEnabled: false, kdsToken: "" });
  }

  if (!restaurant.kdsPasscodeHash) {
    return res.status(400).json({ error: "KDS PIN/password has not been configured by Manager." });
  }

  const valid = await bcrypt.compare(passcode.trim(), restaurant.kdsPasscodeHash);
  if (!valid) {
    return res.status(401).json({ error: "Incorrect KDS PIN or password." });
  }

  await logActivity({
    restaurantId: restaurant.id,
    userId: req.user!.userId,
    userName: req.user!.name,
    action: "KDS_UNLOCKED",
    entityType: "Restaurant",
    entityId: restaurant.id,
    details: { role: req.user!.role },
  });

  const kdsToken = signKdsUnlockToken(restaurant.id, restaurant.kdsPasscodeHash);
  return res.json({ ok: true, kdsLockEnabled: true, kdsToken });
});

const kdsSecuritySchema = z.object({
  enabled: z.boolean(),
  passcode: z.string().max(64).optional().default(""),
});

router.patch(
  "/kds/security",
  requireRoles("OWNER", "MANAGER"),
  validateBody(kdsSecuritySchema),
  async (req, res) => {
    const { enabled, passcode } = req.body as z.infer<typeof kdsSecuritySchema>;
    const current = await prisma.restaurant.findUnique({
      where: { id: req.user!.restaurantId },
    });
    if (!current) {
      return res.status(404).json({ error: "Restaurant not found" });
    }

    const trimmed = passcode.trim();
    if (trimmed.length > 0 && trimmed.length < 4) {
      return res
        .status(400)
        .json({ error: "KDS PIN or password must be at least 4 characters." });
    }

    if (enabled && !trimmed && !current.kdsPasscodeHash) {
      return res.status(400).json({
        error: "Please set a KDS PIN or password (min 4 characters) before enabling the lock.",
      });
    }

    const nextHash = trimmed ? await bcrypt.hash(trimmed, 10) : current.kdsPasscodeHash;
    const updated = await prisma.restaurant.update({
      where: { id: current.id },
      data: {
        kdsLockEnabled: enabled,
        kdsPasscodeHash: nextHash,
      },
    });

    await logActivity({
      restaurantId: current.id,
      userId: req.user!.userId,
      userName: req.user!.name,
      action: "KDS_SECURITY_UPDATED",
      entityType: "Restaurant",
      entityId: updated.id,
      details: { kdsLockEnabled: updated.kdsLockEnabled, passcodeUpdated: Boolean(trimmed) },
    });

    emitKdsSecurityUpdated(current.id, { kdsLockEnabled: updated.kdsLockEnabled });

    return res.json({
      ok: true,
      kdsLockEnabled: updated.kdsLockEnabled,
      hasKdsPasscode: Boolean(updated.kdsPasscodeHash),
    });
  }
);

/**
 * GET /api/manager/customers
 * Returns all registered dine-in customers grouped by normalized phone number,
 * along with their lifetime spend, visit count, favorite dishes, and complete order history.
 */
router.get(
  "/customers",
  requireRoles("OWNER", "MANAGER", "CASHIER"),
  async (req, res) => {
    const restaurantId = req.user!.restaurantId;

    const sessions = await prisma.tableSession.findMany({
      where: {
        restaurantId,
        OR: [
          { customerLoggedInAt: { not: null } },
          { customerPhone: { not: "" } },
          { customerWhatsapp: { not: "" } },
          { customerName: { not: "" } },
        ],
      },
      include: {
        table: true,
        orders: {
          include: { items: true },
          orderBy: { createdAt: "desc" },
        },
        payments: {
          orderBy: { createdAt: "desc" },
        },
        feedbacks: {
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: { startedAt: "desc" },
      take: 500,
    });

    interface CustomerBucket {
      customerKey: string;
      name: string;
      phone: string;
      whatsapp: string;
      firstVisitAt: string;
      lastVisitAt: string;
      visitsCount: number;
      ordersCount: number;
      totalSpent: number;
      dishCounts: Map<string, number>;
      sessions: Array<{
        sessionId: string;
        tableNumber: number | null;
        tableName: string;
        tableArea: string;
        status: string;
        startedAt: string;
        endedAt: string | null;
        subtotal: number;
        taxAmount: number;
        discountAmount: number;
        appliedOfferCode: string;
        total: number;
        paymentMethod: string;
        paymentStatus: string;
        whatsappDispatchStatus: string;
        rating: number | null;
        orders: Array<{
          id: string;
          roundNumber: number;
          status: string;
          notes: string;
          subtotal: number;
          taxAmount: number;
          createdAt: string;
          items: Array<{
            id: string;
            itemName: string;
            isVeg: boolean;
            quantity: number;
            variantName: string;
            lineTotal: number;
            note: string;
          }>;
        }>;
      }>;
    }

    const grouped = new Map<string, CustomerBucket>();

    for (const sess of sessions) {
      const phoneDigits = (sess.customerPhone || sess.customerWhatsapp || "").replace(/\D/g, "");
      const cleanName = (sess.customerName || "").trim();
      if (!phoneDigits && !cleanName) continue;

      const customerKey =
        phoneDigits.length >= 10
          ? phoneDigits.slice(-10)
          : phoneDigits || `name:${cleanName.toLowerCase()}`;

      const startedIso = sess.startedAt.toISOString();
      const latestOrderTotal = sess.orders
        .filter((o) => o.status !== "CANCELLED")
        .reduce((sum, o) => sum + (o.subtotal || 0) + (o.taxAmount || 0), 0);
      const sessionSpend = sess.total > 0 ? sess.total : latestOrderTotal;

      let bucket = grouped.get(customerKey);
      if (!bucket) {
        bucket = {
          customerKey,
          name: cleanName || "Guest Customer",
          phone: sess.customerPhone || "",
          whatsapp: sess.customerWhatsapp || "",
          firstVisitAt: startedIso,
          lastVisitAt: startedIso,
          visitsCount: 0,
          ordersCount: 0,
          totalSpent: 0,
          dishCounts: new Map(),
          sessions: [],
        };
        grouped.set(customerKey, bucket);
      }

      if (cleanName && bucket.name === "Guest Customer") bucket.name = cleanName;
      if (sess.customerPhone && !bucket.phone) bucket.phone = sess.customerPhone;
      if (sess.customerWhatsapp && !bucket.whatsapp) bucket.whatsapp = sess.customerWhatsapp;
      if (startedIso < bucket.firstVisitAt) bucket.firstVisitAt = startedIso;
      if (startedIso > bucket.lastVisitAt) bucket.lastVisitAt = startedIso;

      bucket.visitsCount += 1;
      bucket.totalSpent = Math.round((bucket.totalSpent + sessionSpend + Number.EPSILON) * 100) / 100;

      for (const ord of sess.orders) {
        if (ord.status !== "CANCELLED") {
          bucket.ordersCount += 1;
          for (const it of ord.items) {
            bucket.dishCounts.set(
              it.itemNameSnapshot,
              (bucket.dishCounts.get(it.itemNameSnapshot) || 0) + it.quantity
            );
          }
        }
      }

      const paidOrLatestPayment =
        sess.payments.find((p) => p.status === "PAID") || sess.payments[0] || null;

      bucket.sessions.push({
        sessionId: sess.id,
        tableNumber: sess.table?.number ?? null,
        tableName: sess.table?.name || "",
        tableArea: sess.table?.area || "",
        status: sess.status,
        startedAt: startedIso,
        endedAt: sess.endedAt ? sess.endedAt.toISOString() : null,
        subtotal: sess.subtotal,
        taxAmount: sess.taxAmount,
        discountAmount: sess.discountAmount,
        appliedOfferCode: sess.appliedOfferCode,
        total: sessionSpend,
        paymentMethod: paidOrLatestPayment?.method || "",
        paymentStatus: paidOrLatestPayment?.status || "",
        whatsappDispatchStatus: sess.whatsappDispatchStatus,
        rating: sess.feedbacks[0]?.rating ?? null,
        orders: sess.orders.map((ord) => ({
          id: ord.id,
          roundNumber: ord.roundNumber,
          status: ord.status,
          notes: ord.notes,
          subtotal: ord.subtotal,
          taxAmount: ord.taxAmount,
          createdAt: ord.createdAt.toISOString(),
          items: ord.items.map((it) => ({
            id: it.id,
            itemName: it.itemNameSnapshot,
            isVeg: it.isVegSnapshot,
            quantity: it.quantity,
            variantName: it.variantNameSnapshot,
            lineTotal: it.lineTotal,
            note: it.note,
          })),
        })),
      });
    }

    const [scratchCfg, allCheckIns, allRewards] = await Promise.all([
      getRestaurantScratchConfig(restaurantId),
      prisma.customerCheckIn
        .findMany({
          where: { restaurantId },
          orderBy: { checkInDate: "asc" },
        })
        .catch((err) => {
          if (isMissingLoyaltyTableError(err)) return [];
          throw err;
        }),
      prisma.customerScratchReward
        .findMany({
          where: { restaurantId },
          orderBy: { createdAt: "desc" },
        })
        .catch((err) => {
          if (isMissingLoyaltyTableError(err)) return [];
          throw err;
        }),
    ]);

    const targetCount = scratchCfg.requiredCheckIns;
    const todayKey = getKolkataDateKey();
    const checkInsByKey = new Map<string, typeof allCheckIns>();
    for (const ci of allCheckIns) {
      const list = checkInsByKey.get(ci.customerKey) || [];
      list.push(ci);
      checkInsByKey.set(ci.customerKey, list);
    }

    const rewardsByKey = new Map<string, typeof allRewards>();
    for (const rw of allRewards) {
      const list = rewardsByKey.get(rw.customerKey) || [];
      list.push(rw);
      rewardsByKey.set(rw.customerKey, list);
    }

    const customers = Array.from(grouped.values())
      .map((b) => {
        const custCheckIns = checkInsByKey.get(b.customerKey) || [];
        const unconsumed = custCheckIns.filter((c) => !c.consumedByRewardId);
        const custRewards = rewardsByKey.get(b.customerKey) || [];
        const activeReward = custRewards.find((r) => r.status === "SCRATCHED") || null;
        const redeemedRewardsCount = custRewards.filter((r) => r.status === "REDEEMED").length;
        const sixthDate =
          unconsumed.length >= targetCount ? unconsumed[targetCount - 1].checkInDate : null;
        const readyByDate =
          sixthDate !== null && (!scratchCfg.nextDayOnly || todayKey > sixthDate);

        return {
          customerKey: b.customerKey,
          name: b.name,
          phone: b.phone,
          whatsapp: b.whatsapp,
          firstVisitAt: b.firstVisitAt,
          lastVisitAt: b.lastVisitAt,
          visitsCount: b.visitsCount,
          ordersCount: b.ordersCount,
          totalSpent: b.totalSpent,
          checkInsCount: Math.min(unconsumed.length, targetCount),
          totalCheckIns: custCheckIns.length,
          eligibleToScratch: scratchCfg.enabled && !activeReward && readyByDate,
          pendingNextDay:
            scratchCfg.enabled && !activeReward && sixthDate !== null && !readyByDate,
          activeReward: activeReward
            ? {
                id: activeReward.id,
                wonItemName: activeReward.wonItemName,
                wonItemPrice: activeReward.wonItemPrice,
                status: activeReward.status,
              }
            : null,
          redeemedRewardsCount,
          recentRewards: custRewards.slice(0, 5).map((r) => ({
            id: r.id,
            wonItemName: r.wonItemName,
            wonItemPrice: r.wonItemPrice,
            status: r.status,
            scratchedAt: r.scratchedAt.toISOString(),
            redeemedAt: r.redeemedAt ? r.redeemedAt.toISOString() : null,
          })),
          favoriteDishes: Array.from(b.dishCounts.entries())
            .sort((a, bCount) => bCount[1] - a[1])
            .slice(0, 5)
            .map(([name, count]) => ({ name, count })),
          sessions: b.sessions,
        };
      })
      .sort((a, b) => new Date(b.lastVisitAt).getTime() - new Date(a.lastVisitAt).getTime());

    return res.json({ customers });
  }
);

/**
 * Scratch Card Management Endpoints (OWNER / MANAGER)
 */
router.get(
  "/scratch-cards",
  requireRoles("OWNER", "MANAGER"),
  async (req, res) => {
    const restaurantId = req.user!.restaurantId;
    const [config, allCheckIns, rewards] = await Promise.all([
      getRestaurantScratchConfig(restaurantId),
      prisma.customerCheckIn
        .findMany({
          where: { restaurantId },
          orderBy: { checkInDate: "desc" },
          take: 500,
        })
        .catch((err) => {
          if (isMissingLoyaltyTableError(err)) return [];
          throw err;
        }),
      prisma.customerScratchReward
        .findMany({
          where: { restaurantId },
          orderBy: { createdAt: "desc" },
          take: 150,
        })
        .catch((err) => {
          if (isMissingLoyaltyTableError(err)) return [];
          throw err;
        }),
    ]);

    const todayKey = getKolkataDateKey();
    const progressMap = new Map<
      string,
      {
        customerKey: string;
        customerName: string;
        customerPhone: string;
        unconsumedCount: number;
        totalCheckIns: number;
        lastCheckInDate: string;
        datesAsc: string[];
      }
    >();

    for (const ci of allCheckIns) {
      let row = progressMap.get(ci.customerKey);
      if (!row) {
        row = {
          customerKey: ci.customerKey,
          customerName: ci.customerName || "Guest",
          customerPhone: ci.customerPhone || ci.customerKey,
          unconsumedCount: 0,
          totalCheckIns: 0,
          lastCheckInDate: ci.checkInDate,
          datesAsc: [],
        };
        progressMap.set(ci.customerKey, row);
      }
      row.totalCheckIns += 1;
      if (ci.customerName && row.customerName === "Guest") row.customerName = ci.customerName;
      if (ci.customerPhone && row.customerPhone === ci.customerKey) {
        row.customerPhone = ci.customerPhone;
      }
      if (ci.checkInDate > row.lastCheckInDate) row.lastCheckInDate = ci.checkInDate;
      if (!ci.consumedByRewardId) {
        row.unconsumedCount += 1;
        row.datesAsc.push(ci.checkInDate);
      }
    }

    const activeByKey = new Set(
      rewards.filter((r) => r.status === "SCRATCHED").map((r) => r.customerKey)
    );

    const customersProgress = Array.from(progressMap.values())
      .map((p) => {
        p.datesAsc.sort();
        const nthDate =
          p.datesAsc.length >= config.requiredCheckIns
            ? p.datesAsc[config.requiredCheckIns - 1]
            : null;
        const readyToScratch =
          config.enabled &&
          !activeByKey.has(p.customerKey) &&
          nthDate !== null &&
          (!config.nextDayOnly || todayKey > nthDate);
        return {
          customerKey: p.customerKey,
          customerName: p.customerName,
          customerPhone: p.customerPhone,
          unconsumedCount: Math.min(p.unconsumedCount, config.requiredCheckIns),
          totalCheckIns: p.totalCheckIns,
          lastCheckInDate: p.lastCheckInDate,
          readyToScratch,
          hasActiveCard: activeByKey.has(p.customerKey),
        };
      })
      .sort((a, b) => b.unconsumedCount - a.unconsumedCount || b.totalCheckIns - a.totalCheckIns)
      .slice(0, 60);

    const activeRewardsCount = rewards.filter((r) => r.status === "SCRATCHED").length;
    const redeemedRewards = rewards.filter((r) => r.status === "REDEEMED");
    const totalFreeValueGiven = Math.round(
      redeemedRewards.reduce((sum, r) => sum + (r.wonItemPrice || 0), 0)
    );

    return res.json({
      config,
      stats: {
        totalCheckIns: allCheckIns.length,
        activeCollectorsCount: customersProgress.filter((p) => p.unconsumedCount > 0).length,
        readyToScratchCount: customersProgress.filter((p) => p.readyToScratch).length,
        activeRewardsCount,
        redeemedRewardsCount: redeemedRewards.length,
        totalFreeValueGiven,
      },
      rewards: rewards.map((r) => ({
        id: r.id,
        customerKey: r.customerKey,
        customerName: r.customerName || "Guest",
        customerPhone: r.customerPhone || r.customerKey,
        wonMenuItemId: r.wonMenuItemId,
        wonItemName: r.wonItemName,
        wonItemPrice: r.wonItemPrice,
        wonItemIsVeg: r.wonItemIsVeg,
        status: r.status,
        unlockedAfterDate: r.unlockedAfterDate,
        scratchedAt: r.scratchedAt.toISOString(),
        redeemedAt: r.redeemedAt ? r.redeemedAt.toISOString() : null,
      })),
      customersProgress,
    });
  }
);

const scratchConfigSchema = z.object({
  enabled: z.boolean().optional(),
  requiredCheckIns: z.number().int().min(1).max(30).optional(),
  nextDayOnly: z.boolean().optional(),
  prizeItemIds: z.array(z.string().min(1)).max(200).optional(),
});

router.patch(
  "/scratch-cards/config",
  requireRoles("OWNER", "MANAGER"),
  validateBody(scratchConfigSchema),
  async (req, res) => {
    const body = req.body as z.infer<typeof scratchConfigSchema>;
    await prisma.restaurant.update({
      where: { id: req.user!.restaurantId },
      data: {
        ...(body.enabled !== undefined ? { scratchCardEnabled: body.enabled } : {}),
        ...(body.requiredCheckIns !== undefined
          ? { scratchRequiredCheckIns: body.requiredCheckIns }
          : {}),
        ...(body.nextDayOnly !== undefined ? { scratchNextDayOnly: body.nextDayOnly } : {}),
        ...(body.prizeItemIds !== undefined
          ? { scratchPrizeItemIdsJson: JSON.stringify(body.prizeItemIds) }
          : {}),
      },
    });
    const config = await getRestaurantScratchConfig(req.user!.restaurantId);
    void logActivity({
      restaurantId: req.user!.restaurantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      action: "SCRATCH_CONFIG_UPDATED",
      entityType: "Restaurant",
      entityId: req.user!.restaurantId,
      details: { ...config },
    }).catch(() => {});
    return res.json({ config });
  }
);

const grantScratchSchema = z.object({
  phone: z.string().trim().min(10).max(24),
  customerName: z.string().trim().max(80).optional(),
  menuItemId: z.string().optional(),
});

router.post(
  "/scratch-cards/grant",
  requireRoles("OWNER", "MANAGER"),
  validateBody(grantScratchSchema),
  async (req, res) => {
    const body = req.body as z.infer<typeof grantScratchSchema>;
    const result = await createBonusScratchReward({
      restaurantId: req.user!.restaurantId,
      phone: body.phone,
      customerName: body.customerName,
      menuItemId: body.menuItemId || undefined,
    });
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }
    void logActivity({
      restaurantId: req.user!.restaurantId,
      userId: req.user!.userId,
      userName: req.user!.name,
      action: "SCRATCH_CARD_GRANTED",
      entityType: "CustomerScratchReward",
      entityId: result.reward.id,
      details: { phone: body.phone, wonItemName: result.reward.wonItemName },
    }).catch(() => {});
    return res.status(201).json({
      reward: {
        id: result.reward.id,
        customerKey: result.reward.customerKey,
        customerName: result.reward.customerName || "VIP Guest",
        customerPhone: result.reward.customerPhone,
        wonMenuItemId: result.reward.wonMenuItemId,
        wonItemName: result.reward.wonItemName,
        wonItemPrice: result.reward.wonItemPrice,
        wonItemIsVeg: result.reward.wonItemIsVeg,
        status: result.reward.status,
        unlockedAfterDate: result.reward.unlockedAfterDate,
        scratchedAt: result.reward.scratchedAt.toISOString(),
        redeemedAt: null,
      },
    });
  }
);

const updateScratchStatusSchema = z.object({
  status: z.enum(["REDEEMED", "CANCELLED"]),
});

router.patch(
  "/scratch-cards/:rewardId",
  requireRoles("OWNER", "MANAGER"),
  validateBody(updateScratchStatusSchema),
  async (req, res) => {
    const { status } = req.body as z.infer<typeof updateScratchStatusSchema>;
    const existing = await prisma.customerScratchReward.findFirst({
      where: { id: req.params.rewardId, restaurantId: req.user!.restaurantId },
    });
    if (!existing) {
      return res.status(404).json({ error: "Scratch card reward not found" });
    }
    const updated = await prisma.customerScratchReward.update({
      where: { id: existing.id },
      data: {
        status,
        redeemedAt: status === "REDEEMED" ? existing.redeemedAt || new Date() : existing.redeemedAt,
      },
    });
    return res.json({
      reward: {
        id: updated.id,
        status: updated.status,
        redeemedAt: updated.redeemedAt ? updated.redeemedAt.toISOString() : null,
      },
    });
  }
);

export default router;
