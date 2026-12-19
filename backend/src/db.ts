import "./config.js";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function buildNormalizedDatabaseUrl(): string | undefined {
  const raw = process.env.DATABASE_URL;
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    if (!url.searchParams.has("connect_timeout")) {
      url.searchParams.set("connect_timeout", "15");
    }
    if (!url.searchParams.has("pool_timeout")) {
      url.searchParams.set("pool_timeout", "25");
    }
    if (url.hostname.includes("-pooler") && !url.searchParams.has("pgbouncer")) {
      url.searchParams.set("pgbouncer", "true");
    }
    return url.toString();
  } catch {
    return raw;
  }
}

function isTransientDbError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; errorCode?: string; message?: string };
  const code = e.code || e.errorCode;
  if (code === "P1001" || code === "P1017" || code === "P2024") return true;
  if (typeof e.message === "string") {
    return (
      e.message.includes("Can't reach database server") ||
      e.message.includes("Server has closed the connection") ||
      e.message.includes("Connection timed out") ||
      e.message.includes("Timed out fetching a new connection")
    );
  }
  return false;
}

function createResilientPrisma(): PrismaClient {
  const normalizedUrl = buildNormalizedDatabaseUrl();
  const base = new PrismaClient({
    ...(normalizedUrl ? { datasourceUrl: normalizedUrl } : {}),
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

  // Automatically retry transient Neon cold-start / idle socket errors
  return base.$extends({
    query: {
      $allModels: {
        async $allOperations({ args, query }) {
          let attempt = 0;
          while (true) {
            try {
              return await query(args);
            } catch (err: unknown) {
              if (isTransientDbError(err) && attempt < 3) {
                attempt += 1;
                await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
                continue;
              }
              throw err;
            }
          }
        },
      },
    },
  }) as unknown as PrismaClient;
}

export const prisma = globalForPrisma.prisma ?? createResilientPrisma();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
