import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { prisma } from "../db.js";

export type StaffRole = "OWNER" | "MANAGER" | "WAITER" | "KITCHEN" | "CASHIER";

export interface AuthUser {
  userId: string;
  restaurantId: string;
  name: string;
  email: string;
  role: StaffRole;
  assignedArea: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      rawBody?: Buffer;
    }
  }
}

export function signStaffToken(user: AuthUser): string {
  return jwt.sign(user, config.jwtSecret, {
    algorithm: "HS256",
    expiresIn: "16h",
  });
}

const AUTH_CACHE_TTL_MS = 15_000;
const authUserCache = new Map<
  string,
  { user: AuthUser & { isActive: boolean }; expiresAt: number }
>();

export function invalidateAuthUserCache(userId?: string): void {
  if (userId) {
    authUserCache.delete(userId);
  } else {
    authUserCache.clear();
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authentication required" });
  }
  const token = header.slice(7);
  try {
    const decoded = jwt.verify(token, config.jwtSecret, {
      algorithms: ["HS256"],
    }) as AuthUser;

    const now = Date.now();
    const cached = authUserCache.get(decoded.userId);
    let dbUser: (AuthUser & { isActive: boolean }) | null = null;

    if (cached && cached.expiresAt > now) {
      dbUser = cached.user;
    } else {
      // Verify staff account is still active in DB (immediately revokes deactivated accounts)
      const row = await prisma.user.findUnique({
        where: { id: decoded.userId },
        select: {
          id: true,
          restaurantId: true,
          name: true,
          email: true,
          role: true,
          assignedArea: true,
          isActive: true,
        },
      });
      if (row) {
        dbUser = {
          userId: row.id,
          restaurantId: row.restaurantId,
          name: row.name,
          email: row.email,
          role: row.role as StaffRole,
          assignedArea: row.assignedArea,
          isActive: row.isActive,
        };
        authUserCache.set(decoded.userId, { user: dbUser, expiresAt: now + AUTH_CACHE_TTL_MS });
      }
    }

    if (!dbUser || !dbUser.isActive) {
      return res.status(401).json({ error: "Account disabled or not found" });
    }

    req.user = {
      userId: dbUser.userId,
      restaurantId: dbUser.restaurantId,
      name: dbUser.name,
      email: dbUser.email,
      role: dbUser.role,
      assignedArea: dbUser.assignedArea,
    };
    return next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

export function requireRoles(...allowed: StaffRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: "Authentication required" });
    }
    if (!allowed.includes(req.user.role)) {
      return res.status(403).json({
        error: `Access denied. Required role: ${allowed.join(" or ")}`,
      });
    }
    return next();
  };
}
