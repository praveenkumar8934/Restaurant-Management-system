import path from "path";
import express from "express";
import "express-async-errors";
import cors from "cors";
import helmet from "helmet";
import { config, isOriginAllowed } from "./config.js";
import { prisma } from "./db.js";
import { globalApiLimiter } from "./middleware/rateLimit.js";
import authRoutes from "./routes/auth.js";
import publicRoutes from "./routes/public.js";
import webhookRoutes from "./routes/webhooks.js";
import managerRoutes from "./routes/manager.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );

  app.use("/api", globalApiLimiter);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (isOriginAllowed(origin)) {
          return callback(null, true);
        }
        return callback(new Error("CORS origin not allowed"));
      },
      credentials: true,
    })
  );

  // Capture rawBody for webhook HMAC-SHA256 verification
  app.use(
    express.json({
      limit: "2mb",
      verify: (req, _res, buf) => {
        (req as express.Request).rawBody = buf;
      },
    })
  );

  app.use("/uploads", express.static(path.resolve(process.cwd(), "uploads")));

  app.get("/api/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({
        ok: true,
        db: "connected",
        service: "naveen-restaurant-api",
        paymentProvider: config.paymentProvider,
        cashfreeSandbox: !(config.cashfreeAppId && config.cashfreeSecretKey),
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      console.error("Healthcheck DB error:", err);
      res.status(503).json({
        ok: false,
        db: "disconnected",
        service: "naveen-restaurant-api",
      });
    }
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/public", publicRoutes);
  app.use("/api/webhooks", webhookRoutes);
  app.use("/api/manager", managerRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error("Unhandled API error:", err);
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
