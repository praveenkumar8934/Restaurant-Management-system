import crypto from "crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../db.js";
import { config } from "../config.js";
import { authLoginLimiter } from "../middleware/rateLimit.js";
import { requireAuth, signStaffToken, StaffRole } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { logActivity } from "../services/audit.js";
import { verifyNeonAuthToken } from "../services/neonAuth.js";
import { emitStaffUpdated } from "../socket.js";

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

router.post("/login", authLoginLimiter, validateBody(loginSchema), async (req, res) => {
  const { email, password } = req.body as z.infer<typeof loginSchema>;
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase().trim() },
    include: { restaurant: true },
  });

  if (!user || !user.isActive) {
    return res.status(401).json({ error: "Invalid email or password" });
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    return res.status(401).json({ error: "Invalid email or password" });
  }

  const token = signStaffToken({
    userId: user.id,
    restaurantId: user.restaurantId,
    name: user.name,
    email: user.email,
    role: user.role as StaffRole,
    assignedArea: user.assignedArea,
  });

  void logActivity({
    restaurantId: user.restaurantId,
    userId: user.id,
    userName: user.name,
    action: "STAFF_LOGIN",
    entityType: "User",
    entityId: user.id,
  }).catch(() => {});

  return res.json({
    token,
    user: {
      id: user.id,
      restaurantId: user.restaurantId,
      restaurantName: user.restaurant.name,
      restaurantSlug: user.restaurant.slug,
      name: user.name,
      email: user.email,
      role: user.role,
      assignedArea: user.assignedArea,
    },
  });
});

router.get("/me", requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    include: { restaurant: true },
  });
  if (!user || !user.isActive) {
    return res.status(401).json({ error: "Account disabled or not found" });
  }
  return res.json({
    user: {
      id: user.id,
      restaurantId: user.restaurantId,
      restaurantName: user.restaurant.name,
      restaurantSlug: user.restaurant.slug,
      name: user.name,
      email: user.email,
      role: user.role,
      assignedArea: user.assignedArea,
    },
  });
});

router.get("/setup-status", async (_req, res) => {
  const userCount = await prisma.user.count();
  return res.json({
    needsSetup: userCount === 0,
    googleAuthEnabled: Boolean(config.neonAuthBaseUrl && config.neonAuthJwksUrl),
    neonAuthBaseUrl: config.neonAuthBaseUrl || null,
  });
});

const initialSetupSchema = z.object({
  restaurantName: z.string().min(2).max(100),
  ownerName: z.string().min(2).max(60),
  email: z.string().email(),
  password: z.string().min(6).max(64),
});

router.post("/setup", authLoginLimiter, validateBody(initialSetupSchema), async (req, res) => {
  const userCount = await prisma.user.count();
  if (userCount > 0) {
    return res.status(403).json({ error: "Initial setup has already been completed. Please sign in." });
  }

  const body = req.body as z.infer<typeof initialSetupSchema>;
  const baseSlug =
    body.restaurantName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "restaurant";
  const slug = `${baseSlug}-${Date.now().toString(36)}`;
  const passwordHash = await bcrypt.hash(body.password, 10);

  const restaurant = await prisma.restaurant.create({
    data: {
      slug,
      name: body.restaurantName.trim(),
    },
  });

  const user = await prisma.user.create({
    data: {
      restaurantId: restaurant.id,
      name: body.ownerName.trim(),
      email: body.email.toLowerCase().trim(),
      passwordHash,
      role: "OWNER",
      assignedArea: "ALL",
    },
  });

  const token = signStaffToken({
    userId: user.id,
    restaurantId: restaurant.id,
    name: user.name,
    email: user.email,
    role: "OWNER",
    assignedArea: user.assignedArea,
  });

  await logActivity({
    restaurantId: restaurant.id,
    userId: user.id,
    userName: user.name,
    action: "INITIAL_SETUP_COMPLETED",
    entityType: "Restaurant",
    entityId: restaurant.id,
  });

  return res.status(201).json({
    token,
    user: {
      id: user.id,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      restaurantSlug: restaurant.slug,
      name: user.name,
      email: user.email,
      role: user.role,
      assignedArea: user.assignedArea,
    },
  });
});

const googleAuthSchema = z.object({
  neonToken: z.string().min(10),
  mode: z.enum(["login", "signup", "setup"]).default("login"),
  restaurantName: z.string().min(2).max(100).optional(),
  restaurantSlug: z.string().min(1).max(120).optional(),
});

/**
 * POST /api/auth/google
 * Exchanges a verified Neon Auth (Google OAuth) JWT for a staff session token.
 * - When no users exist (initial setup): creates Restaurant + OWNER (requires restaurantName).
 * - When email matches an active staff user: logs them in with their RBAC role.
 * - When email is new and mode === "signup": creates MANAGER with isActive=false (pending Owner approval).
 */
router.post("/google", authLoginLimiter, validateBody(googleAuthSchema), async (req, res) => {
  const body = req.body as z.infer<typeof googleAuthSchema>;

  let verified;
  try {
    verified = await verifyNeonAuthToken(body.neonToken);
  } catch (err) {
    return res.status(401).json({
      error: err instanceof Error ? err.message : "Invalid or expired Google auth token",
    });
  }

  if (!verified.emailVerified) {
    return res.status(403).json({ error: "Google email address is not verified." });
  }

  const userCount = await prisma.user.count();

  // Case 1: First-time Owner setup via Google
  if (userCount === 0) {
    if (!body.restaurantName || body.restaurantName.trim().length < 2) {
      return res.status(400).json({
        needsRestaurantName: true,
        email: verified.email,
        name: verified.name,
        error: "Please enter your Restaurant Name to complete Owner signup.",
      });
    }

    const baseSlug =
      body.restaurantName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "restaurant";
    const slug = `${baseSlug}-${Date.now().toString(36)}`;
    const randomHash = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);

    const restaurant = await prisma.restaurant.create({
      data: { slug, name: body.restaurantName.trim() },
    });

    const owner = await prisma.user.create({
      data: {
        restaurantId: restaurant.id,
        name: verified.name,
        email: verified.email,
        passwordHash: randomHash,
        role: "OWNER",
        assignedArea: "ALL",
        isActive: true,
      },
    });

    const token = signStaffToken({
      userId: owner.id,
      restaurantId: restaurant.id,
      name: owner.name,
      email: owner.email,
      role: "OWNER",
      assignedArea: owner.assignedArea,
    });

    await logActivity({
      restaurantId: restaurant.id,
      userId: owner.id,
      userName: owner.name,
      action: "INITIAL_SETUP_GOOGLE",
      entityType: "Restaurant",
      entityId: restaurant.id,
    });

    return res.status(201).json({
      token,
      user: {
        id: owner.id,
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        restaurantSlug: restaurant.slug,
        name: owner.name,
        email: owner.email,
        role: owner.role,
        assignedArea: owner.assignedArea,
      },
    });
  }

  // Case 2: Existing user
  const existing = await prisma.user.findUnique({
    where: { email: verified.email },
    include: { restaurant: true },
  });

  if (existing) {
    if (!existing.isActive) {
      return res.status(403).json({
        pendingApproval: true,
        error: "Your staff account is pending Owner approval or has been disabled.",
      });
    }

    const token = signStaffToken({
      userId: existing.id,
      restaurantId: existing.restaurantId,
      name: existing.name,
      email: existing.email,
      role: existing.role as StaffRole,
      assignedArea: existing.assignedArea,
    });

    await logActivity({
      restaurantId: existing.restaurantId,
      userId: existing.id,
      userName: existing.name,
      action: "STAFF_GOOGLE_LOGIN",
      entityType: "User",
      entityId: existing.id,
    });

    return res.json({
      token,
      user: {
        id: existing.id,
        restaurantId: existing.restaurantId,
        restaurantName: existing.restaurant.name,
        restaurantSlug: existing.restaurant.slug,
        name: existing.name,
        email: existing.email,
        role: existing.role,
        assignedArea: existing.assignedArea,
      },
    });
  }

  // Case 3: New user after restaurant exists
  if (body.mode === "signup") {
    const restaurant = body.restaurantSlug
      ? await prisma.restaurant.findUnique({ where: { slug: body.restaurantSlug } })
      : (await prisma.restaurant.findFirst({
          where: { users: { some: { role: "OWNER", isActive: true } } },
          orderBy: { createdAt: "desc" },
        })) ||
        (await prisma.restaurant.findFirst({
          orderBy: { createdAt: "desc" },
        }));
    if (!restaurant) {
      return res.status(404).json({ error: "Restaurant not initialized" });
    }

    const randomHash = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);
    const pendingManager = await prisma.user.create({
      data: {
        restaurantId: restaurant.id,
        name: verified.name,
        email: verified.email,
        passwordHash: randomHash,
        role: "MANAGER",
        assignedArea: "ALL",
        isActive: false, // Requires Owner/Manager approval in Staff & Settings
      },
    });

    await logActivity({
      restaurantId: restaurant.id,
      userId: pendingManager.id,
      userName: pendingManager.name,
      action: "MANAGER_GOOGLE_SIGNUP_PENDING",
      entityType: "User",
      entityId: pendingManager.id,
      details: { email: pendingManager.email },
    });

    emitStaffUpdated(restaurant.id, {
      type: "SIGNUP_PENDING",
      userId: pendingManager.id,
      name: pendingManager.name,
      email: pendingManager.email,
      role: pendingManager.role,
    });

    return res.status(202).json({
      pendingApproval: true,
      message:
        "Manager signup request submitted with Google. Ask the Restaurant Owner to enable your account in Staff & Settings.",
    });
  }

  return res.status(403).json({
    error:
      "No staff account found for this Google email. Use Sign Up with Google to request Manager access, or ask the Owner to add your email.",
  });
});

export default router;
