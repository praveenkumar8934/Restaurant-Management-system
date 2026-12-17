import { prisma } from "../db.js";

export async function logActivity(params: {
  restaurantId: string;
  userId?: string;
  userName?: string;
  action: string;
  entityType: string;
  entityId?: string;
  details?: Record<string, unknown>;
}) {
  try {
    await prisma.activityLog.create({
      data: {
        restaurantId: params.restaurantId,
        userId: params.userId || null,
        userName: params.userName || "System",
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId || "",
        detailsJson: JSON.stringify(params.details || {}),
      },
    });
  } catch (err) {
    console.error("Failed to write ActivityLog:", err);
  }
}
