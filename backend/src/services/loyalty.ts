import crypto from "crypto";
import { prisma } from "../db.js";

export const CHECKIN_TARGET = 6;

export function isMissingLoyaltyTableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; message?: string };
  return (
    e.code === "P2021" ||
    (typeof e.message === "string" &&
      (e.message.includes("CustomerCheckIn") || e.message.includes("CustomerScratchReward")) &&
      e.message.includes("does not exist"))
  );
}

export interface LoyaltyRewardDto {
  id: string;
  wonMenuItemId: string | null;
  wonItemName: string;
  wonItemPrice: number;
  wonItemImageUrl: string;
  wonItemIsVeg: boolean;
  status: string;
  unlockedAfterDate: string;
  scratchedAt: string;
  redeemedAt: string | null;
}

export interface LoyaltyStatusDto {
  enabled: boolean;
  nextDayOnly: boolean;
  customerKey: string;
  checkInsCount: number;
  totalCheckIns: number;
  targetCount: number;
  checkInDates: string[];
  hasCheckedInToday: boolean;
  todayKey: string;
  sixthCheckInDate: string | null;
  pendingNextDay: boolean;
  eligibleToScratch: boolean;
  activeReward: LoyaltyRewardDto | null;
  redeemedCount: number;
}

export interface RestaurantScratchConfig {
  enabled: boolean;
  requiredCheckIns: number;
  nextDayOnly: boolean;
  prizeItemIds: string[];
}

export function parsePrizeItemIds(jsonText?: string | null): string[] {
  if (!jsonText) return [];
  try {
    const parsed = JSON.parse(jsonText);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string" && x.length > 0)
      : [];
  } catch {
    return [];
  }
}

export async function getRestaurantScratchConfig(
  restaurantId: string
): Promise<RestaurantScratchConfig> {
  const r = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: {
      scratchCardEnabled: true,
      scratchRequiredCheckIns: true,
      scratchNextDayOnly: true,
      scratchPrizeItemIdsJson: true,
    },
  });
  return {
    enabled: r?.scratchCardEnabled ?? true,
    requiredCheckIns: Math.min(30, Math.max(1, r?.scratchRequiredCheckIns ?? CHECKIN_TARGET)),
    nextDayOnly: r?.scratchNextDayOnly ?? true,
    prizeItemIds: parsePrizeItemIds(r?.scratchPrizeItemIdsJson),
  };
}

export function normalizeCustomerKey(rawPhone?: string | null): string {
  if (!rawPhone) return "";
  const digits = rawPhone.replace(/\D/g, "");
  if (!digits) return "";
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function getKolkataDateKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function serializeReward(r: {
  id: string;
  wonMenuItemId: string | null;
  wonItemName: string;
  wonItemPrice: number;
  wonItemImageUrl: string;
  wonItemIsVeg: boolean;
  status: string;
  unlockedAfterDate: string;
  scratchedAt: Date;
  redeemedAt: Date | null;
}): LoyaltyRewardDto {
  return {
    id: r.id,
    wonMenuItemId: r.wonMenuItemId,
    wonItemName: r.wonItemName,
    wonItemPrice: r.wonItemPrice,
    wonItemImageUrl: r.wonItemImageUrl,
    wonItemIsVeg: r.wonItemIsVeg,
    status: r.status,
    unlockedAfterDate: r.unlockedAfterDate,
    scratchedAt: r.scratchedAt.toISOString(),
    redeemedAt: r.redeemedAt ? r.redeemedAt.toISOString() : null,
  };
}

export async function getCustomerLoyaltyStatus(
  restaurantId: string,
  rawPhone?: string | null,
  todayKeyOverride?: string
): Promise<LoyaltyStatusDto | null> {
  const customerKey = normalizeCustomerKey(rawPhone);
  if (!customerKey) return null;

  const todayKey = todayKeyOverride || getKolkataDateKey();

  try {
    const [scratchCfg, allCheckIns, allRewards] = await Promise.all([
      getRestaurantScratchConfig(restaurantId),
      prisma.customerCheckIn.findMany({
        where: { restaurantId, customerKey },
        orderBy: { checkInDate: "asc" },
      }),
      prisma.customerScratchReward.findMany({
        where: { restaurantId, customerKey },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const targetCount = scratchCfg.requiredCheckIns;
    const unconsumedCheckIns = allCheckIns.filter((c) => !c.consumedByRewardId);
    const totalCheckIns = allCheckIns.length;
    const activeReward = allRewards.find((r) => r.status === "SCRATCHED") || null;
    const redeemedCount = allRewards.filter((r) => r.status === "REDEEMED").length;

    const checkInDates = unconsumedCheckIns.map((c) => c.checkInDate);
    const checkInsCount = Math.min(unconsumedCheckIns.length, targetCount);
    const sixthCheckInDate =
      unconsumedCheckIns.length >= targetCount
        ? unconsumedCheckIns[targetCount - 1].checkInDate
        : null;

    const readyByDate =
      sixthCheckInDate !== null && (!scratchCfg.nextDayOnly || todayKey > sixthCheckInDate);

    const eligibleToScratch = scratchCfg.enabled && !activeReward && readyByDate;
    const pendingNextDay =
      scratchCfg.enabled && !activeReward && sixthCheckInDate !== null && !readyByDate;

    return {
      enabled: scratchCfg.enabled,
      nextDayOnly: scratchCfg.nextDayOnly,
      customerKey,
      checkInsCount,
      totalCheckIns,
      targetCount,
      checkInDates,
      hasCheckedInToday: unconsumedCheckIns.some((c) => c.checkInDate === todayKey),
      todayKey,
      sixthCheckInDate,
      pendingNextDay,
      eligibleToScratch,
      activeReward: activeReward ? serializeReward(activeReward) : null,
      redeemedCount,
    };
  } catch (err) {
    if (isMissingLoyaltyTableError(err)) return null;
    throw err;
  }
}

export async function recordCustomerCheckInIfEligible(
  restaurantId: string,
  sessionId: string,
  todayKeyOverride?: string
): Promise<{
  newCheckInRecorded: boolean;
  loyalty: LoyaltyStatusDto | null;
}> {
  const session = await prisma.tableSession.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      restaurantId: true,
      customerName: true,
      customerPhone: true,
      customerWhatsapp: true,
    },
  });

  if (!session || session.restaurantId !== restaurantId) {
    return { newCheckInRecorded: false, loyalty: null };
  }

  const rawPhone = session.customerPhone || session.customerWhatsapp;
  const customerKey = normalizeCustomerKey(rawPhone);
  if (!customerKey) {
    return { newCheckInRecorded: false, loyalty: null };
  }

  const nonCancelledOrdersCount = await prisma.order.count({
    where: {
      sessionId: session.id,
      status: { not: "CANCELLED" },
    },
  });

  const todayKey = todayKeyOverride || getKolkataDateKey();

  if (nonCancelledOrdersCount < 1) {
    const loyalty = await getCustomerLoyaltyStatus(restaurantId, rawPhone, todayKey);
    return { newCheckInRecorded: false, loyalty };
  }

  let newCheckInRecorded = false;
  try {
    const existing = await prisma.customerCheckIn.findUnique({
      where: {
        restaurantId_customerKey_checkInDate: {
          restaurantId,
          customerKey,
          checkInDate: todayKey,
        },
      },
    });

    if (!existing) {
      try {
        await prisma.customerCheckIn.create({
          data: {
            restaurantId,
            customerKey,
            customerName: session.customerName || "",
            customerPhone: rawPhone || "",
            sessionId: session.id,
            checkInDate: todayKey,
          },
        });
        newCheckInRecorded = true;
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code;
        if (code !== "P2002") throw err;
      }
    }
  } catch (err) {
    if (!isMissingLoyaltyTableError(err)) throw err;
    return { newCheckInRecorded: false, loyalty: null };
  }

  const loyalty = await getCustomerLoyaltyStatus(restaurantId, rawPhone, todayKey);
  return { newCheckInRecorded, loyalty };
}

export async function scratchCustomerReward(
  restaurantId: string,
  rawPhone: string,
  customerName = "",
  todayKeyOverride?: string
): Promise<
  | {
      ok: true;
      alreadyScratched: boolean;
      reward: LoyaltyRewardDto;
      loyalty: LoyaltyStatusDto | null;
    }
  | {
      ok: false;
      status: number;
      code: string;
      error: string;
    }
> {
  const customerKey = normalizeCustomerKey(rawPhone);
  if (!customerKey) {
    return {
      ok: false,
      status: 400,
      code: "PHONE_REQUIRED",
      error: "Please log in with your mobile number to scratch your card.",
    };
  }

  const todayKey = todayKeyOverride || getKolkataDateKey();

  const [scratchCfg, existingActive] = await Promise.all([
    getRestaurantScratchConfig(restaurantId),
    prisma.customerScratchReward.findFirst({
      where: {
        restaurantId,
        customerKey,
        status: "SCRATCHED",
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  if (existingActive) {
    const loyalty = await getCustomerLoyaltyStatus(restaurantId, rawPhone, todayKey);
    return {
      ok: true,
      alreadyScratched: true,
      reward: serializeReward(existingActive),
      loyalty,
    };
  }

  if (!scratchCfg.enabled) {
    return {
      ok: false,
      status: 400,
      code: "PROGRAM_DISABLED",
      error: "Scratch card rewards are currently paused by the restaurant.",
    };
  }

  const targetCount = scratchCfg.requiredCheckIns;

  const unconsumed = await prisma.customerCheckIn.findMany({
    where: {
      restaurantId,
      customerKey,
      consumedByRewardId: null,
    },
    orderBy: { checkInDate: "asc" },
  });

  if (unconsumed.length < targetCount) {
    return {
      ok: false,
      status: 400,
      code: "NOT_ENOUGH_CHECKINS",
      error: `Collect ${targetCount} daily check-ins first (${unconsumed.length}/${targetCount} completed).`,
    };
  }

  const sixthCheckInDate = unconsumed[targetCount - 1].checkInDate;
  if (scratchCfg.nextDayOnly && todayKey <= sixthCheckInDate) {
    return {
      ok: false,
      status: 400,
      code: "UNLOCKS_NEXT_DAY",
      error: `${targetCount} check-ins complete! Your scratch card unlocks tomorrow when you scan.`,
    };
  }

  let candidateItems =
    scratchCfg.prizeItemIds.length > 0
      ? await prisma.menuItem.findMany({
          where: {
            restaurantId,
            isAvailable: true,
            id: { in: scratchCfg.prizeItemIds },
          },
          select: {
            id: true,
            name: true,
            price: true,
            imageUrl: true,
            isVeg: true,
          },
        })
      : [];

  if (candidateItems.length === 0) {
    candidateItems = await prisma.menuItem.findMany({
      where: { restaurantId, isAvailable: true },
      select: {
        id: true,
        name: true,
        price: true,
        imageUrl: true,
        isVeg: true,
      },
    });
  }

  if (candidateItems.length === 0) {
    candidateItems = await prisma.menuItem.findMany({
      where: { restaurantId },
      select: {
        id: true,
        name: true,
        price: true,
        imageUrl: true,
        isVeg: true,
      },
    });
  }

  if (candidateItems.length === 0) {
    return {
      ok: false,
      status: 400,
      code: "NO_MENU_ITEMS",
      error: "No menu items available to award right now.",
    };
  }

  const chosenItem = candidateItems[crypto.randomInt(candidateItems.length)];
  const checkInIdsToConsume = unconsumed.slice(0, targetCount).map((c) => c.id);

  const created = await prisma.$transaction(async (tx) => {
    const doubleCheck = await tx.customerScratchReward.findFirst({
      where: {
        restaurantId,
        customerKey,
        status: "SCRATCHED",
      },
      orderBy: { createdAt: "desc" },
    });
    if (doubleCheck) return { reward: doubleCheck, alreadyExisted: true };

    const reward = await tx.customerScratchReward.create({
      data: {
        restaurantId,
        customerKey,
        customerName: customerName || unconsumed[0]?.customerName || "",
        customerPhone: rawPhone,
        wonMenuItemId: chosenItem.id,
        wonItemName: chosenItem.name,
        wonItemPrice: chosenItem.price,
        wonItemImageUrl: chosenItem.imageUrl || "",
        wonItemIsVeg: chosenItem.isVeg,
        status: "SCRATCHED",
        unlockedAfterDate: sixthCheckInDate,
      },
    });

    await tx.customerCheckIn.updateMany({
      where: { id: { in: checkInIdsToConsume } },
      data: { consumedByRewardId: reward.id },
    });

    return { reward, alreadyExisted: false };
  }, { maxWait: 15000, timeout: 30000 });

  const loyalty = await getCustomerLoyaltyStatus(restaurantId, rawPhone, todayKey);
  return {
    ok: true,
    alreadyScratched: created.alreadyExisted,
    reward: serializeReward(created.reward),
    loyalty,
  };
}

export async function createBonusScratchReward(params: {
  restaurantId: string;
  phone: string;
  customerName?: string;
  menuItemId?: string;
}) {
  const customerKey = normalizeCustomerKey(params.phone);
  if (!customerKey || customerKey.length < 10) {
    return {
      ok: false as const,
      status: 400,
      error: "Please enter a valid 10-digit customer mobile number.",
    };
  }

  let chosenItem = params.menuItemId
    ? await prisma.menuItem.findFirst({
        where: { id: params.menuItemId, restaurantId: params.restaurantId },
        select: { id: true, name: true, price: true, imageUrl: true, isVeg: true },
      })
    : null;

  if (!chosenItem) {
    const cfg = await getRestaurantScratchConfig(params.restaurantId);
    let pool =
      cfg.prizeItemIds.length > 0
        ? await prisma.menuItem.findMany({
            where: {
              restaurantId: params.restaurantId,
              isAvailable: true,
              id: { in: cfg.prizeItemIds },
            },
            select: { id: true, name: true, price: true, imageUrl: true, isVeg: true },
          })
        : [];
    if (pool.length === 0) {
      pool = await prisma.menuItem.findMany({
        where: { restaurantId: params.restaurantId, isAvailable: true },
        select: { id: true, name: true, price: true, imageUrl: true, isVeg: true },
      });
    }
    if (pool.length === 0) {
      return {
        ok: false as const,
        status: 400,
        error: "No menu items available to assign to a scratch card.",
      };
    }
    chosenItem = pool[crypto.randomInt(pool.length)];
  }

  const reward = await prisma.customerScratchReward.create({
    data: {
      restaurantId: params.restaurantId,
      customerKey,
      customerName: (params.customerName || "VIP Guest").trim(),
      customerPhone: params.phone.trim(),
      wonMenuItemId: chosenItem.id,
      wonItemName: chosenItem.name,
      wonItemPrice: chosenItem.price,
      wonItemImageUrl: chosenItem.imageUrl || "",
      wonItemIsVeg: chosenItem.isVeg,
      status: "SCRATCHED",
      unlockedAfterDate: getKolkataDateKey(),
    },
  });

  return { ok: true as const, reward };
}
