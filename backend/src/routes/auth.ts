import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../db.js";
import { authLoginLimiter } from "../middleware/rateLimit.js";
import { requireAuth, signStaffToken, StaffRole } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { logActivity } from "../services/audit.js";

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

  await logActivity({
    restaurantId: user.restaurantId,
    userId: user.id,
    userName: user.name,
    action: "STAFF_LOGIN",
    entityType: "User",
    entityId: user.id,
  });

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
  return res.json({ needsSetup: userCount === 0 });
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

export default router;
