import crypto from "crypto";
import { Server as HttpServer } from "http";
import { Server as SocketIOServer, Socket } from "socket.io";
import jwt from "jsonwebtoken";
import { config, isOriginAllowed } from "./config.js";
import { prisma } from "./db.js";
import { verifyKdsUnlockToken } from "./services/kdsLock.js";

let ioInstance: SocketIOServer | null = null;

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export function initSocket(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isOriginAllowed(origin)) {
          return callback(null, true);
        }
        return callback(new Error("CORS origin not allowed"));
      },
      credentials: true,
    },
    transports: ["websocket", "polling"],
  });

  io.on("connection", (socket: Socket) => {
    // Customer table session room — requires matching active tableToken
    socket.on(
      "join:session",
      async (payload: { sessionId?: string; restaurantId?: string; tableToken?: string }) => {
        try {
          if (!payload?.sessionId || !payload?.tableToken) return;
          const session = await prisma.tableSession.findUnique({
            where: { id: payload.sessionId },
            include: { table: true },
          });
          if (
            !session ||
            !session.table.isActive ||
            !timingSafeEquals(session.table.qrToken, payload.tableToken)
          ) {
            return;
          }
          socket.join(`session:${session.id}`);
          socket.join(`menu:${session.restaurantId}`);
        } catch {
          // Ignore malformed socket join payloads
        }
      }
    );

    // Staff portal & KDS rooms — requires valid JWT and active user in DB
    socket.on(
      "join:staff",
      async (payload: { token?: string; view?: string; kdsToken?: string }) => {
        try {
          if (!payload?.token) return;
          const decoded = jwt.verify(payload.token, config.jwtSecret, {
            algorithms: ["HS256"],
          }) as {
            userId: string;
          };
          const dbUser = await prisma.user.findUnique({
            where: { id: decoded.userId },
            select: { restaurantId: true, role: true, isActive: true },
          });
          if (!dbUser || !dbUser.isActive) return;

          socket.join(`staff:${dbUser.restaurantId}`);
          if (payload.view === "kds" || dbUser.role === "KITCHEN") {
            const restaurant = await prisma.restaurant.findUnique({
              where: { id: dbUser.restaurantId },
              select: { id: true, kdsLockEnabled: true, kdsPasscodeHash: true },
            });
            if (
              restaurant &&
              (!restaurant.kdsLockEnabled ||
                verifyKdsUnlockToken(
                  payload.kdsToken,
                  restaurant.id,
                  restaurant.kdsPasscodeHash
                ))
            ) {
              socket.join(`kds:${dbUser.restaurantId}`);
            } else if (restaurant?.kdsLockEnabled) {
              socket.emit("kds:security_updated", { kdsLockEnabled: true });
            }
          }
        } catch {
          // Ignore invalid tokens silently
        }
      }
    );
  });

  ioInstance = io;
  return io;
}

export function getIO(): SocketIOServer | null {
  return ioInstance;
}

export function emitOrderCreated(restaurantId: string, sessionId: string, order: unknown) {
  const io = getIO();
  if (!io) return;
  io.to(`staff:${restaurantId}`).emit("order:created", order);
  io.to(`kds:${restaurantId}`).emit("order:created", order);
  io.to(`session:${sessionId}`).emit("order:updated", order);
}

export function emitOrderUpdated(restaurantId: string, sessionId: string, order: unknown) {
  const io = getIO();
  if (!io) return;
  io.to(`staff:${restaurantId}`).emit("order:updated", order);
  io.to(`kds:${restaurantId}`).emit("order:updated", order);
  io.to(`session:${sessionId}`).emit("order:updated", order);
}

export function emitServiceRequest(
  restaurantId: string,
  sessionId: string,
  event: string,
  request: unknown
) {
  const io = getIO();
  if (!io) return;
  io.to(`staff:${restaurantId}`).emit(event, request);
  io.to(`session:${sessionId}`).emit(event, request);
}

export function emitSessionUpdated(
  restaurantId: string,
  sessionId: string,
  sessionData: unknown
) {
  const io = getIO();
  if (!io) return;
  io.to(`staff:${restaurantId}`).emit("session:updated", sessionData);
  io.to(`session:${sessionId}`).emit("session:updated", sessionData);
}

export function emitTableUpdated(restaurantId: string, tableData: unknown) {
  const io = getIO();
  if (!io) return;
  io.to(`staff:${restaurantId}`).emit("table:updated", tableData);
}

export function emitMenuUpdated(restaurantId: string, menuPayload: unknown) {
  const io = getIO();
  if (!io) return;
  io.to(`menu:${restaurantId}`).emit("menu:updated", menuPayload);
  io.to(`staff:${restaurantId}`).emit("menu:updated", menuPayload);
}

export function emitStaffUpdated(restaurantId: string, staffPayload: unknown) {
  const io = getIO();
  if (!io) return;
  io.to(`staff:${restaurantId}`).emit("staff:updated", staffPayload);
}

export function emitKdsSecurityUpdated(
  restaurantId: string,
  payload: { kdsLockEnabled: boolean }
) {
  const io = getIO();
  if (!io) return;
  io.to(`staff:${restaurantId}`).emit("kds:security_updated", payload);
  io.to(`kds:${restaurantId}`).emit("kds:security_updated", payload);
}
