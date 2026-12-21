"use client";

import {
  COMMON_ALLERGENS,
  COMMON_DIETARY_TAGS,
  MENU_COPY,
  MenuLanguage,
  getAllergenFreeChipLabel,
  getAllergenRawLabel,
  getLocalizedCategoryName,
  getLocalizedDish,
  getLocalizedTag,
  getOrderEtaInfo,
} from "@/lib/menuI18n";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { io, Socket } from "socket.io-client";
import {
  Search,
  ShoppingBag,
  BellRing,
  Receipt,
  Sparkles,
  Wifi,
  Star,
  Plus,
  Minus,
  ChevronRight,
  ExternalLink,
  AlertCircle,
  Clock,
  Globe,
  ShieldCheck,
  Gift,
  MessageCircle,
  User,
  CheckCircle2,
  Award,
  Ticket,
} from "lucide-react";
import { apiFetch, resolveImageUrl, SOCKET_URL } from "@/lib/api";
import { buildGoogleReviewUrl, formatINR } from "@/lib/format";
import {
  CartEntry,
  LoyaltyReward,
  LoyaltyStatus,
  MemberOffer,
  MenuAddOn,
  MenuCategory,
  MenuItem,
  MenuVariant,
  Order,
  RestaurantInfo,
  TableInfo,
  TableSession,
} from "@/lib/types";
import { SpiceBadge, VegMarker } from "@/components/customer/VegMarker";
import { ItemDetailModal } from "@/components/customer/ItemDetailModal";
import { ServiceMenuModal } from "@/components/customer/ServiceMenuModal";
import { CartAndOrdersModal } from "@/components/customer/CartAndOrdersModal";
import { BillReceiptModal } from "@/components/customer/BillReceiptModal";
import { CustomerLoginModal } from "@/components/customer/CustomerLoginModal";
import { ScratchCardModal } from "@/components/customer/ScratchCardModal";

interface BootstrapResponse {
  restaurant: RestaurantInfo;
  table: TableInfo;
  session: TableSession;
  categories: MenuCategory[];
  offers?: MemberOffer[];
  items: MenuItem[];
}

export default function CustomerTableMenuPage() {
  const params = useParams<{ restaurantId: string; tableToken: string }>();
  const searchParams = useSearchParams();
  const restaurantId = params.restaurantId;
  const tableToken = params.tableToken;

  const [loading, setLoading] = useState(true);
  const [fatalError, setFatalError] = useState("");
  const [restaurant, setRestaurant] = useState<RestaurantInfo | null>(null);
  const [table, setTable] = useState<TableInfo | null>(null);
  const [session, setSession] = useState<TableSession | null>(null);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [offers, setOffers] = useState<MemberOffer[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);

  // Filters & Localization
  const [lang, setLang] = useState<MenuLanguage>("en");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activeCategory, setActiveCategory] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [tagFilter, setTagFilter] = useState<string>("ALL");
  const [priceFilter, setPriceFilter] = useState<"ALL" | "UNDER_200" | "200_350" | "ABOVE_350">("ALL");
  const [excludedAllergens, setExcludedAllergens] = useState<string[]>([]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("qr_dine_menu_lang");
      if (saved === "en" || saved === "hi") setLang(saved);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleToggleLang = (next: MenuLanguage) => {
    setLang(next);
    try {
      window.localStorage.setItem("qr_dine_menu_lang", next);
    } catch {
      // ignore storage errors
    }
  };

  const toggleExcludedAllergen = (allergen: string) => {
    const key = allergen.toLowerCase();
    setExcludedAllergens((prev) =>
      prev.some((a) => a.toLowerCase() === key)
        ? prev.filter((a) => a.toLowerCase() !== key)
        : [...prev, allergen]
    );
  };

  // Cart & Idempotency
  const [cart, setCart] = useState<CartEntry[]>([]);
  const cartIdempotencyRef = useRef<string>("");
  const [unavailableWarning, setUnavailableWarning] = useState<Array<{ itemId: string; name: string }>>([]);

  // Modals & Toasts
  const [detailItem, setDetailItem] = useState<MenuItem | null>(null);
  const [serviceOpen, setServiceOpen] = useState(false);
  const [cartModalOpen, setCartModalOpen] = useState(false);
  const [cartInitialTab, setCartInitialTab] = useState<"cart" | "orders">("cart");
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [loyalty, setLoyalty] = useState<LoyaltyStatus | null>(null);
  const [scratchModalOpen, setScratchModalOpen] = useState(false);
  const autoOpenedScratchRef = useRef<string>("");
  const autoLoginAttemptedRef = useRef<string>("");
  const [gpsCheckState, setGpsCheckState] = useState<"idle" | "checking" | "verified" | "error">("idle");
  const [gpsCheckMessage, setGpsCheckMessage] = useState("");
  const [toast, setToast] = useState("");
  const [socketConnected, setSocketConnected] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  }, []);

  const storageKey = `naveen_session_${tableToken}`;
  const customerProfileKey = `qr_dine_customer_${restaurantId}`;

  const maybeAutoOpenScratch = useCallback(
    (nextLoyalty: LoyaltyStatus | null, sessId: string, sessStatus: string) => {
      if (!nextLoyalty || sessStatus === "PAID" || sessStatus === "CLOSED") return;
      if (nextLoyalty.eligibleToScratch || nextLoyalty.activeReward) {
        if (autoOpenedScratchRef.current !== sessId) {
          autoOpenedScratchRef.current = sessId;
          setScratchModalOpen(true);
        }
      }
    },
    []
  );

  const loadLoyaltyStatus = useCallback(
    async (sessId: string, sessStatus: string, phone?: string) => {
      if (!phone) {
        setLoyalty(null);
        return;
      }
      try {
        const qs = new URLSearchParams({
          restaurantSlug: restaurantId,
          tableToken,
          sessionId: sessId,
          phone,
        });
        const res = await apiFetch<{ loyalty: LoyaltyStatus | null }>(
          `/api/public/loyalty/status?${qs.toString()}`
        );
        setLoyalty(res.loyalty);
        maybeAutoOpenScratch(res.loyalty, sessId, sessStatus);
      } catch {
        // non-blocking
      }
    },
    [restaurantId, tableToken, maybeAutoOpenScratch]
  );

  const loadBootstrap = useCallback(
    async (opts?: { forceNew?: boolean }) => {
      try {
        const querySession = searchParams.get("sessionId") || localStorage.getItem(storageKey) || "";
        const qs = new URLSearchParams();
        if (querySession && !opts?.forceNew) qs.set("sessionId", querySession);
        if (opts?.forceNew) qs.set("newSession", "1");

        const data = await apiFetch<BootstrapResponse>(
          `/api/public/t/${encodeURIComponent(restaurantId)}/${encodeURIComponent(tableToken)}?${qs.toString()}`
        );

        setRestaurant(data.restaurant);
        setTable(data.table);
        setSession(data.session);
        setCategories(data.categories);
        setOffers(data.offers || []);
        setItems(data.items);
        localStorage.setItem(storageKey, data.session.id);

        if (data.session.customerPhone) {
          void loadLoyaltyStatus(
            data.session.id,
            data.session.status,
            data.session.customerPhone
          );
        } else if (
          data.session.status === "OPEN" &&
          autoLoginAttemptedRef.current !== data.session.id
        ) {
          try {
            const rawSaved = localStorage.getItem(customerProfileKey);
            if (rawSaved) {
              const savedProfile = JSON.parse(rawSaved) as {
                name?: string;
                mobileNumber?: string;
                whatsappNumber?: string;
                sameAsMobile?: boolean;
              };
              if (savedProfile?.name && savedProfile?.mobileNumber) {
                autoLoginAttemptedRef.current = data.session.id;
                const loginRes = await apiFetch<{
                  session: TableSession;
                  offers?: MemberOffer[];
                  loyalty?: LoyaltyStatus | null;
                }>(`/api/public/sessions/${data.session.id}/customer-login`, {
                  method: "POST",
                  body: JSON.stringify({
                    tableToken,
                    name: savedProfile.name,
                    mobileNumber: savedProfile.mobileNumber,
                    whatsappNumber: savedProfile.whatsappNumber || savedProfile.mobileNumber,
                    sameAsMobile: savedProfile.sameAsMobile ?? true,
                  }),
                });
                setSession(loginRes.session);
                if (loginRes.offers) setOffers(loginRes.offers);
                if (loginRes.loyalty !== undefined) {
                  setLoyalty(loginRes.loyalty);
                  maybeAutoOpenScratch(
                    loginRes.loyalty,
                    loginRes.session.id,
                    loginRes.session.status
                  );
                }
              }
            }
          } catch {
            // ignore saved profile errors
          }
        }

        if (data.session.status === "PAID" || searchParams.get("payment") === "done") {
          setBillModalOpen(true);
        }
        setFatalError("");
      } catch (err: unknown) {
        setFatalError(err instanceof Error ? err.message : "Could not load table menu");
      } finally {
        setLoading(false);
      }
    },
    [
      restaurantId,
      tableToken,
      searchParams,
      storageKey,
      customerProfileKey,
      loadLoyaltyStatus,
      maybeAutoOpenScratch,
    ]
  );

  // Register PWA Service Worker
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  // Real-time Socket.IO connection + polling fallback
  useEffect(() => {
    if (!session?.id || !restaurant?.id) return;

    const socket: Socket = io(SOCKET_URL, {
      transports: ["websocket", "polling"],
      reconnection: true,
    });

    socket.on("connect", () => {
      setSocketConnected(true);
      socket.emit("join:session", {
        sessionId: session.id,
        restaurantId: restaurant.id,
        tableToken,
      });
    });

    socket.on("disconnect", () => setSocketConnected(false));

    socket.on("session:updated", (updated: TableSession) => {
      if (updated?.id === session.id) {
        setSession((prev) => {
          if (updated.status === "PAID" && prev?.status !== "PAID") {
            setBillModalOpen(true);
            if (updated.customerWhatsapp) {
              showToast(`Payment confirmed! Bill sent to WhatsApp ${updated.customerWhatsapp}`);
            }
          }
          return updated;
        });
      }
    });

    socket.on("order:updated", (updatedOrder: Order) => {
      if (updatedOrder?.sessionId === session.id) {
        apiFetch<{ session: TableSession }>(
          `/api/public/sessions/${session.id}?tableToken=${encodeURIComponent(tableToken)}`
        )
          .then((res) => {
            if (res.session) setSession(res.session);
          })
          .catch(() => {});
        if (updatedOrder.status === "READY") {
          showToast(`Round #${updatedOrder.roundNumber} is READY and coming to your table!`);
        }
      }
    });

    socket.on("menu:updated", () => {
      loadBootstrap();
    });

    const fallbackPoll = setInterval(() => {
      apiFetch<{ session: TableSession }>(
        `/api/public/sessions/${session.id}?tableToken=${encodeURIComponent(tableToken)}`
      )
        .then((res) => {
          if (res.session) setSession(res.session);
        })
        .catch(() => {});
    }, 15000);

    return () => {
      clearInterval(fallbackPoll);
      socket.disconnect();
    };
  }, [session?.id, restaurant?.id, tableToken, loadBootstrap, showToast]);

  const addToCart = (params: {
    item: MenuItem;
    quantity: number;
    variant?: MenuVariant;
    addOns: MenuAddOn[];
    note: string;
  }) => {
    const addOnIds = params.addOns
      .map((a) => a.id)
      .sort()
      .join(",");
    const cartKey = `${params.item.id}::${params.variant?.id || "default"}::${addOnIds}::${params.note}`;

    // Reset idempotency key whenever cart changes
    cartIdempotencyRef.current = "";

    setCart((prev) => {
      const idx = prev.findIndex((c) => c.cartKey === cartKey);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + params.quantity };
        return copy;
      }
      return [...prev, { cartKey, ...params }];
    });
    showToast(`Added ${params.item.name} to cart`);
  };

  const quickAddSimpleItem = (item: MenuItem) => {
    if (!item.isAvailable) return;
    if (item.variants.length > 0 || item.addOns.length > 0) {
      setDetailItem(item);
      return;
    }
    addToCart({ item, quantity: 1, addOns: [], note: "" });
  };

  const updateCartQty = (cartKey: string, delta: number) => {
    cartIdempotencyRef.current = "";
    setCart((prev) =>
      prev
        .map((c) => (c.cartKey === cartKey ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  };

  const getSimpleItemQtyInCart = (itemId: string) =>
    cart.filter((c) => c.item.id === itemId).reduce((s, c) => s + c.quantity, 0);

  const captureGuestCoordinates = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      throw new Error(
        "Your browser does not support GPS location. Please allow location access on a mobile or GPS-enabled browser to order."
      );
    }

    return new Promise<{ latitude: number; longitude: number; accuracy: number }>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          });
        },
        (err) => {
          if (err.code === 1) {
            reject(
              new Error(
                "Location permission is required to verify you are inside the restaurant. Please allow location access and retry."
              )
            );
          } else if (err.code === 3) {
            reject(new Error("GPS signal timed out. Please turn on device location and retry."));
          } else {
            reject(new Error("Unable to detect your GPS location. Please turn on Location/GPS and try again."));
          }
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
      );
    });
  }, []);

  const verifyGuestLocation = useCallback(async () => {
    if (!session || !restaurant?.gpsGuardEnabled) return null;
    setGpsCheckState("checking");
    setGpsCheckMessage("");
    try {
      const coords = await captureGuestCoordinates();
      const check = await apiFetch<{
        allowed: boolean;
        distanceMeters?: number;
        allowedRadiusMeters: number;
        reason?: string;
      }>(`/api/public/sessions/${session.id}/verify-location`, {
        method: "POST",
        body: JSON.stringify({
          tableToken,
          latitude: coords.latitude,
          longitude: coords.longitude,
        }),
      });
      if (!check.allowed) {
        const msg = check.reason || "You appear to be outside the restaurant range.";
        setGpsCheckState("error");
        setGpsCheckMessage(msg);
        throw new Error(msg);
      }
      setGpsCheckState("verified");
      setGpsCheckMessage(
        typeof check.distanceMeters === "number"
          ? `Confirmed ~${check.distanceMeters}m from restaurant (within ${check.allowedRadiusMeters}m)`
          : "Location confirmed inside restaurant"
      );
      return coords;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not verify GPS location";
      setGpsCheckState("error");
      setGpsCheckMessage(msg);
      throw err;
    }
  }, [session, restaurant?.gpsGuardEnabled, captureGuestCoordinates, tableToken]);

  const placeOrder = async (notes: string, sessionPin?: string) => {
    if (!session || cart.length === 0) return;

    let locationPayload: { latitude: number; longitude: number; accuracy: number } | undefined;
    if (restaurant?.gpsGuardEnabled) {
      locationPayload = (await verifyGuestLocation()) || undefined;
    }

    if (!cartIdempotencyRef.current) {
      cartIdempotencyRef.current =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? `ord_${crypto.randomUUID()}`
          : `ord_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    }

    try {
      setUnavailableWarning([]);
      const res = await apiFetch<{
        order: Order;
        session: TableSession;
        deduplicated: boolean;
        loyalty?: LoyaltyStatus | null;
        newCheckInRecorded?: boolean;
      }>(
        `/api/public/sessions/${session.id}/orders`,
        {
          method: "POST",
          body: JSON.stringify({
            tableToken,
            idempotencyKey: cartIdempotencyRef.current,
            sessionPin,
            notes,
            location: locationPayload,
            items: cart.map((c) => ({
              itemId: c.item.id,
              quantity: c.quantity,
              variantId: c.variant?.id,
              addOnIds: c.addOns.map((a) => a.id),
              note: c.note,
            })),
          }),
        }
      );

      setSession(res.session);
      setCart([]);
      cartIdempotencyRef.current = "";
      if (res.loyalty !== undefined) {
        setLoyalty(res.loyalty);
      }
      if (res.newCheckInRecorded && res.loyalty) {
        showToast(
          lang === "hi"
            ? `चेक-इन दर्ज (${res.loyalty.checkInsCount}/6)! कल स्क्रैच कार्ड के लिए जारी रखें`
            : `Order sent! Check-In #${res.loyalty.checkInsCount}/6 marked for today!`
        );
      } else {
        showToast(`Order Round #${res.order.roundNumber} sent to Kitchen!`);
      }
    } catch (err: unknown) {
      const apiErr = err as Error & {
        status?: number;
        data?: { unavailableItems?: Array<{ itemId: string; name: string }> };
      };
      if (apiErr.status === 409 && apiErr.data?.unavailableItems) {
        setUnavailableWarning(apiErr.data.unavailableItems);
        loadBootstrap();
      }
      throw err;
    }
  };

  const cancelOrder = async (orderId: string) => {
    if (!session) return;
    const res = await apiFetch<{ session: TableSession }>(
      `/api/public/sessions/${session.id}/orders/${orderId}/cancel`,
      {
        method: "POST",
        body: JSON.stringify({ tableToken }),
      }
    );
    setSession(res.session);
    showToast("Order cancelled");
  };

  const handleScratchCard = async (): Promise<LoyaltyReward> => {
    if (!session) throw new Error("No active session");
    const res = await apiFetch<{
      reward: LoyaltyReward;
      alreadyScratched: boolean;
      loyalty: LoyaltyStatus | null;
    }>("/api/public/loyalty/scratch", {
      method: "POST",
      body: JSON.stringify({
        restaurantSlug: restaurantId,
        tableToken,
        sessionId: session.id,
        phone: session.customerPhone || session.customerWhatsapp,
        customerName: session.customerName,
      }),
    });
    if (res.loyalty !== undefined) setLoyalty(res.loyalty);
    return res.reward;
  };

  const handleClaimFreeReward = async (rewardId: string) => {
    if (!session) return;
    let locationPayload: { latitude: number; longitude: number; accuracy: number } | undefined;
    if (restaurant?.gpsGuardEnabled) {
      locationPayload = (await verifyGuestLocation()) || undefined;
    }

    let pinCode: string | undefined;
    if (restaurant?.requireSessionPin) {
      const entered = window.prompt("Enter 4-digit Table PIN to send your FREE reward to Kitchen:");
      if (!entered) return;
      pinCode = entered.trim();
    }

    const idempotencyKey =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? `rwd_${crypto.randomUUID()}`
        : `rwd_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

    const res = await apiFetch<{
      order: Order;
      session: TableSession;
      loyalty?: LoyaltyStatus | null;
    }>(`/api/public/sessions/${session.id}/orders`, {
      method: "POST",
      body: JSON.stringify({
        tableToken,
        idempotencyKey,
        sessionPin: pinCode,
        rewardId,
        notes: "Scratch Card Free Reward Claim",
        location: locationPayload,
        items: [],
      }),
    });
    setSession(res.session);
    if (res.loyalty !== undefined) setLoyalty(res.loyalty);
    showToast(
      lang === "hi"
        ? "बधाई हो! आपका मुफ़्त रिवॉर्ड ऑर्डर किचन को भेज दिया गया है!"
        : `Free Reward Order Round #${res.order.roundNumber} sent to Kitchen!`
    );
  };

  const reorderRound = (order: Order) => {
    for (const oi of order.items) {
      const menuItem = items.find((m) => m.id === oi.itemId && m.isAvailable);
      if (menuItem) {
        addToCart({ item: menuItem, quantity: oi.quantity, addOns: [], note: oi.note || "" });
      }
    }
  };

  const sendServiceRequest = async (
    type: "CALL_WAITER" | "REQUEST_BILL" | "REQUEST_ITEMS",
    reason: string
  ) => {
    if (!session) return;
    const res = await apiFetch<{ session: TableSession }>(
      `/api/public/sessions/${session.id}/service-requests`,
      {
        method: "POST",
        body: JSON.stringify({ tableToken, type, reason }),
      }
    );
    setSession(res.session);
    if (type !== "REQUEST_BILL") {
      showToast(`Staff notified: ${reason}`);
    }
  };

  const handlePayOnline = async (tipAmount: number) => {
    if (!session) return;
    const res = await apiFetch<{ checkoutUrl: string }>(
      `/api/public/sessions/${session.id}/payments/online`,
      {
        method: "POST",
        body: JSON.stringify({ tableToken, tipAmount }),
      }
    );
    window.location.href = res.checkoutUrl;
  };

  const handlePayCash = async (tipAmount: number) => {
    if (!session) return;
    const res = await apiFetch<{ session: TableSession }>(
      `/api/public/sessions/${session.id}/payments/cash`,
      {
        method: "POST",
        body: JSON.stringify({ tableToken, tipAmount }),
      }
    );
    setSession(res.session);
    showToast("Waiter notified for cash collection");
  };

  const allAllergens = useMemo(() => {
    const map = new Map<string, string>();
    COMMON_ALLERGENS.forEach((a) => map.set(a.toLowerCase(), a));
    items.forEach((i) =>
      i.allergens.forEach((a) => {
        const trimmed = a.trim();
        if (trimmed && !map.has(trimmed.toLowerCase())) {
          map.set(trimmed.toLowerCase(), trimmed);
        }
      })
    );
    return [...map.values()];
  }, [items]);

  const filteredItems = useMemo(() => {
    const excludedSet = new Set(excludedAllergens.map((a) => a.toLowerCase()));
    return items.filter((item) => {
      if (activeCategory !== "ALL" && item.categoryId !== activeCategory) return false;
      if (vegOnly && !item.isVeg) return false;
      if (
        excludedSet.size > 0 &&
        item.allergens.some((a) => excludedSet.has(a.trim().toLowerCase()))
      ) {
        return false;
      }
      if (tagFilter !== "ALL" && !item.tags.some((t) => t.toLowerCase() === tagFilter.toLowerCase())) {
        return false;
      }
      if (priceFilter === "UNDER_200" && item.price >= 200) return false;
      if (priceFilter === "200_350" && (item.price < 200 || item.price > 350)) return false;
      if (priceFilter === "ABOVE_350" && item.price <= 350) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (
          !item.name.toLowerCase().includes(q) &&
          !(item.nameHi || "").toLowerCase().includes(q) &&
          !item.description.toLowerCase().includes(q) &&
          !(item.descriptionHi || "").toLowerCase().includes(q) &&
          !item.tags.some((t) => t.toLowerCase().includes(q))
        ) {
          return false;
        }
      }
      return true;
    });
  }, [items, activeCategory, vegOnly, tagFilter, excludedAllergens, priceFilter, searchQuery]);

  const hasPreparingOrder = Boolean(
    session?.orders.some(
      (o) => o.status === "RECEIVED" || o.status === "ACCEPTED" || o.status === "PREPARING"
    )
  );

  useEffect(() => {
    if (!hasPreparingOrder) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasPreparingOrder]);

  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);
  const cartSubtotal = cart.reduce((sum, c) => {
    const unit =
      c.item.price +
      (c.variant?.priceDelta || 0) +
      c.addOns.reduce((s, a) => s + a.price, 0);
    return sum + unit * c.quantity;
  }, 0);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF7F2] p-6">
        <div className="text-center space-y-2">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-orange-200 border-t-orange-700" />
          <p className="text-sm font-medium text-stone-600">Loading your table menu...</p>
        </div>
      </div>
    );
  }

  if (fatalError || !restaurant || !table || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF7F2] p-6">
        <div className="max-w-md rounded-3xl bg-white p-7 text-center shadow-lg space-y-4">
          <AlertCircle className="mx-auto h-12 w-12 text-red-600" />
          <h1 className="text-xl font-bold text-stone-900">QR Code Not Valid</h1>
          <p className="text-sm text-stone-600">
            {fatalError || "This table QR code could not be verified. Please ask your waiter."}
          </p>
        </div>
      </div>
    );
  }

  const activeOrders = session.orders.filter((o) => o.status !== "CANCELLED");
  const liveTrackOrders = activeOrders.filter((o) => o.status !== "SERVED");
  const copy = MENU_COPY[lang];

  return (
    <div className="min-h-screen bg-[#FAF7F2] pb-32">
      {/* Top Restaurant Header */}
      <header className="bg-stone-950 text-white px-4 pt-4 pb-5">
        <div className="mx-auto max-w-3xl space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-600 px-3 py-0.5 text-xs font-bold text-white">
                  Table {table.number} • {table.area}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] ${
                    socketConnected ? "text-emerald-400" : "text-stone-400"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      socketConnected ? "bg-emerald-400" : "bg-stone-500"
                    }`}
                  />
                  {socketConnected ? "Live Sync" : "Syncing"}
                </span>
              </div>
              <h1 className="mt-1.5 text-xl font-extrabold tracking-tight sm:text-2xl">
                {restaurant.name}
              </h1>
              <p className="text-xs text-stone-400">{restaurant.tagline}</p>
            </div>

            <div className="flex shrink-0 items-center gap-2 flex-wrap justify-end">
              {session.customerPhone ? (
                <button
                  type="button"
                  onClick={() => setLoginModalOpen(true)}
                  className="flex shrink-0 items-center gap-1.5 rounded-2xl border border-emerald-400/40 bg-emerald-500/20 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30 transition"
                >
                  <User className="h-3.5 w-3.5 text-emerald-300" />
                  <span className="max-w-[90px] truncate">{session.customerName || "Member"}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setLoginModalOpen(true)}
                  className="flex shrink-0 items-center gap-1.5 rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:from-orange-600 hover:to-amber-600 transition"
                >
                  <User className="h-3.5 w-3.5" />
                  <span>{copy.loginBtn}</span>
                </button>
              )}

              <div
                role="group"
                aria-label="Menu Language"
                className="inline-flex items-center rounded-2xl bg-white/10 p-0.5 text-xs font-bold"
              >
                <Globe className="ml-2 mr-1 h-3.5 w-3.5 text-amber-400" />
                <button
                  type="button"
                  onClick={() => handleToggleLang("en")}
                  className={`rounded-xl px-2.5 py-1.5 transition ${
                    lang === "en" ? "bg-orange-600 text-white shadow-xs" : "text-stone-300 hover:text-white"
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleLang("hi")}
                  className={`rounded-xl px-2.5 py-1.5 transition ${
                    lang === "hi" ? "bg-orange-600 text-white shadow-xs" : "text-stone-300 hover:text-white"
                  }`}
                >
                  हिंदी
                </button>
              </div>

              <button
                type="button"
                onClick={() => setServiceOpen(true)}
                className="flex shrink-0 items-center gap-1.5 rounded-2xl bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20 transition"
              >
                <BellRing className="h-4 w-4 text-amber-400" />
                <span className="hidden sm:inline">Waiter &amp; Info</span>
              </button>
            </div>
          </div>

          {/* Quick Actions Strip */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
            <button
              type="button"
              onClick={() => setServiceOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-stone-800 px-3 py-1.5 text-xs font-semibold text-stone-200 hover:bg-stone-700"
            >
              <BellRing className="h-3.5 w-3.5 text-amber-400" />
              {copy.callWaiter}
            </button>

            {activeOrders.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setCartInitialTab("orders");
                    setCartModalOpen(true);
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-500/20 border border-amber-400/30 px-3 py-1.5 text-xs font-semibold text-amber-200"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Live Orders ({activeOrders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBillModalOpen(true)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600/90 px-3 py-1.5 text-xs font-bold text-white"
                >
                  <Receipt className="h-3.5 w-3.5" />
                  {session.status === "PAID"
                    ? copy.viewReceipt
                    : `Bill • ${formatINR(session.total)}`}
                </button>
              </>
            )}

            {restaurant.wifiSsid && (
              <button
                type="button"
                onClick={() => setServiceOpen(true)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-stone-800 px-3 py-1.5 text-xs font-medium text-stone-300"
              >
                <Wifi className="h-3.5 w-3.5 text-sky-400" />
                Wi-Fi: {restaurant.wifiSsid}
              </button>
            )}

            <a
              href={buildGoogleReviewUrl(restaurant.googlePlaceId)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-stone-800 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-stone-700"
            >
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
              Google Review
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </header>

      {/* Sticky Category Nav & Search */}
      <div className="sticky top-0 z-30 border-b border-stone-200/80 bg-[#FAF7F2]/95 backdrop-blur-md">
        <div className="mx-auto max-w-3xl px-4 py-3 space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                id="menu-search"
                name="search"
                type="search"
                aria-label="Search menu items"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={copy.searchPlaceholder}
                className="w-full rounded-2xl border border-stone-200 bg-white py-2.5 pr-3 pl-10 text-sm outline-none focus:border-orange-600"
              />
            </div>

            <button
              type="button"
              onClick={() => setVegOnly((v) => !v)}
              className={`flex shrink-0 items-center gap-1.5 rounded-2xl border px-3.5 py-2.5 text-xs font-bold transition ${
                vegOnly
                  ? "border-emerald-700 bg-emerald-50 text-emerald-800"
                  : "border-stone-200 bg-white text-stone-700"
              }`}
            >
              <VegMarker isVeg={true} />
              <span>{copy.vegOnly}</span>
            </button>
          </div>

          {/* Dietary & Price Chips Row */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar text-xs">
            <button
              type="button"
              onClick={() => setTagFilter("ALL")}
              className={`shrink-0 rounded-full px-3 py-1 font-semibold transition ${
                tagFilter === "ALL"
                  ? "bg-stone-900 text-white"
                  : "bg-white border border-stone-200 text-stone-600"
              }`}
            >
              {copy.allDishes}
            </button>
            {COMMON_DIETARY_TAGS.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setTagFilter((prev) => (prev === tag ? "ALL" : tag))}
                className={`shrink-0 rounded-full px-3 py-1 font-semibold transition ${
                  tagFilter === tag
                    ? "bg-stone-900 text-white"
                    : "bg-white border border-stone-200 text-stone-600"
                }`}
              >
                {getLocalizedTag(tag, lang)}
              </button>
            ))}

            <select
              value={priceFilter}
              onChange={(e) => setPriceFilter(e.target.value as typeof priceFilter)}
              aria-label="Filter by price"
              className="shrink-0 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-semibold text-stone-600 outline-none"
            >
              <option value="ALL">{copy.anyPrice}</option>
              <option value="UNDER_200">{copy.under200}</option>
              <option value="200_350">{copy.midPrice}</option>
              <option value="ABOVE_350">{copy.above350}</option>
            </select>
          </div>

          {/* Multi-Select Allergen-Free Filter Chips */}
          {allAllergens.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-[11px]">
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-1 font-bold text-amber-900">
                <ShieldCheck className="h-3 w-3 text-amber-700" />
                {copy.allergenFreeHeading}:
              </span>
              {allAllergens.map((al) => {
                const active = excludedAllergens.some(
                  (x) => x.toLowerCase() === al.toLowerCase()
                );
                return (
                  <button
                    key={al}
                    type="button"
                    onClick={() => toggleExcludedAllergen(al)}
                    aria-pressed={active}
                    className={`shrink-0 rounded-full border px-2.5 py-1 font-semibold transition ${
                      active
                        ? "border-emerald-700 bg-emerald-600 text-white shadow-2xs"
                        : "border-stone-200 bg-white text-stone-600 hover:border-stone-300"
                    }`}
                  >
                    {active ? "✓ " : ""}
                    {getAllergenFreeChipLabel(al, lang)}
                  </button>
                );
              })}
              {excludedAllergens.length > 0 && (
                <button
                  type="button"
                  onClick={() => setExcludedAllergens([])}
                  className="shrink-0 rounded-full px-2 py-1 font-semibold text-orange-700 hover:underline"
                >
                  Clear ({excludedAllergens.length})
                </button>
              )}
            </div>
          )}

          {/* Sticky Categories */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-0.5">
            <button
              type="button"
              onClick={() => setActiveCategory("ALL")}
              className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                activeCategory === "ALL"
                  ? "bg-orange-700 text-white shadow-xs"
                  : "bg-stone-200/70 text-stone-700 hover:bg-stone-200"
              }`}
            >
              {copy.allCategories} ({items.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                  activeCategory === cat.id
                    ? "bg-orange-700 text-white shadow-xs"
                    : "bg-stone-200/70 text-stone-700 hover:bg-stone-200"
                }`}
              >
                {getLocalizedCategoryName(cat, lang)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Menu Grid */}
      <main className="mx-auto max-w-3xl px-4 pt-5 space-y-6">
        {/* Customer Login Offer Banner / Unlocked Offers */}
        {!session.customerPhone ? (
          <div className="rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-orange-50 to-white p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-600 text-white shadow-xs">
                <Gift className="h-5 w-5" />
              </span>
              <div>
                <div className="text-sm font-extrabold text-stone-900">
                  {lang === "hi"
                    ? "लॉगिन करें और ₹50 से 15% तक की छूट पाएं!"
                    : "Unlock Flat ₹50 to 15% OFF Dining Offers!"}
                </div>
                <p className="text-xs text-stone-600 mt-0.5">{copy.loginPromoBanner}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLoginModalOpen(true)}
              className="shrink-0 rounded-xl bg-orange-700 px-4 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-orange-800 transition"
            >
              {copy.loginUnlockBtn}
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/80 via-white to-amber-50/50 p-4 space-y-3 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white">
                  <Gift className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-extrabold text-stone-900">
                    {lang === "hi"
                      ? `नमस्ते ${session.customerName}! ${copy.offersHeading}`
                      : `Hi ${session.customerName}! ${copy.offersHeading}`}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-emerald-800 font-medium">
                    <MessageCircle className="h-3 w-3 text-emerald-600" />
                    <span>
                      {copy.billWhatsappTag}: <strong>{session.customerWhatsapp}</strong>
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLoginModalOpen(true)}
                className="text-[11px] font-bold text-orange-700 hover:underline"
              >
                {lang === "hi" ? "नंबर बदलें" : "Edit Details"}
              </button>
            </div>

            {/* Daily Check-In & Scratch Card Tracker */}
            {loyalty && (loyalty.enabled !== false || Boolean(loyalty.activeReward)) && (
              <div className="rounded-xl border border-amber-200 bg-white/90 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-500 text-white">
                      <Award className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <div className="text-xs font-extrabold text-stone-900">
                        {lang === "hi"
                          ? `दैनिक चेक-इन इनाम (${loyalty.checkInsCount}/${loyalty.targetCount})`
                          : `${loyalty.targetCount}-Day Check-In Club (${loyalty.checkInsCount}/${loyalty.targetCount})`}
                      </div>
                      <p className="text-[11px] text-stone-500">
                        {loyalty.activeReward
                          ? lang === "hi"
                            ? `आपने ${loyalty.activeReward.wonItemName} मुफ़्त जीता है!`
                            : `Won FREE ${loyalty.activeReward.wonItemName}! Claim on today's order.`
                          : loyalty.eligibleToScratch
                          ? lang === "hi"
                            ? "6 चेक-इन पूरे! आपका स्क्रैच कार्ड खुल गया है!"
                            : "6 check-ins done! Your Scratch Card is ready to scratch!"
                          : loyalty.pendingNextDay
                          ? lang === "hi"
                            ? "6/6 पूरे! कल स्कैन करते ही स्क्रैच कार्ड खुलेगा।"
                            : "6/6 Complete! Scan tomorrow to unlock your Scratch Card."
                          : lang === "hi"
                          ? `मुफ़्त स्क्रैच कार्ड के लिए ${loyalty.targetCount - loyalty.checkInsCount} और दिन ऑर्डर करें।`
                          : `Login & order on ${loyalty.targetCount - loyalty.checkInsCount} more day${
                              loyalty.targetCount - loyalty.checkInsCount === 1 ? "" : "s"
                            } for a FREE Scratch Card!`}
                      </p>
                    </div>
                  </div>

                  {(loyalty.eligibleToScratch || loyalty.activeReward) && (
                    <button
                      type="button"
                      onClick={() => setScratchModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-3 py-1.5 text-xs font-extrabold text-white shadow-sm hover:from-amber-600 hover:to-orange-700 transition"
                    >
                      <Ticket className="h-3.5 w-3.5" />
                      {loyalty.activeReward
                        ? lang === "hi"
                          ? "मुफ़्त डिश क्लेम करें"
                          : "Claim Free Dish (₹0)"
                        : lang === "hi"
                        ? "स्क्रैच कार्ड खोलें"
                        : "Open Scratch Card"}
                    </button>
                  )}
                </div>

                {/* 6 Check-In Stamp Circles */}
                <div className="grid grid-cols-6 gap-1.5">
                  {Array.from({ length: loyalty.targetCount }, (_, idx) => {
                    const completed = idx < loyalty.checkInsCount;
                    return (
                      <div
                        key={idx}
                        className={`flex flex-col items-center justify-center rounded-lg border py-1.5 text-[10px] font-bold transition ${
                          completed
                            ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                            : "border-dashed border-stone-200 bg-stone-50 text-stone-400"
                        }`}
                      >
                        {completed ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <span>#{idx + 1}</span>
                        )}
                        <span className="mt-0.5 text-[9px]">
                          {completed ? (lang === "hi" ? "चेक-इन" : "Done") : `Day ${idx + 1}`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {offers.length > 0 && (
              <div className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-0.5">
                {offers.map((offer) => {
                  const applied = session.appliedOfferCode === offer.code;
                  const currentCombinedSubtotal = session.subtotal + cartSubtotal;
                  const unlocked = currentCombinedSubtotal >= offer.minSubtotal;
                  const shortfall = Math.max(0, offer.minSubtotal - currentCombinedSubtotal);
                  return (
                    <div
                      key={offer.code}
                      className={`min-w-[210px] shrink-0 rounded-xl border p-3 flex flex-col justify-between gap-2 transition ${
                        applied
                          ? "border-emerald-600 bg-emerald-50/90 shadow-2xs"
                          : "border-stone-200 bg-white"
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-md bg-orange-100 px-2 py-0.5 text-[10px] font-extrabold text-orange-800">
                            {offer.badge}
                          </span>
                          <span className="text-[10px] font-bold text-stone-400">
                            {offer.code}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-stone-900">
                          {lang === "hi" ? offer.titleHi : offer.title}
                        </div>
                        <div className="text-[11px] text-stone-500 leading-snug">
                          {lang === "hi" ? offer.descriptionHi : offer.description}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-stone-100">
                        <span
                          className={`text-[10px] font-semibold ${
                            unlocked ? "text-emerald-700" : "text-amber-700"
                          }`}
                        >
                          {unlocked
                            ? lang === "hi"
                              ? "ऑर्डर पर लागू ✓"
                              : "Ready to save ✓"
                            : lang === "hi"
                            ? `${formatINR(shortfall)} और जोड़ें`
                            : `Add ${formatINR(shortfall)} more`}
                        </span>
                        <button
                          type="button"
                          disabled={session.status === "PAID"}
                          onClick={async () => {
                            try {
                              const nextCode = applied ? "" : offer.code;
                              const res = await apiFetch<{ session: TableSession }>(
                                `/api/public/sessions/${session.id}/offer`,
                                {
                                  method: "POST",
                                  body: JSON.stringify({ tableToken, offerCode: nextCode }),
                                }
                              );
                              setSession(res.session);
                              showToast(
                                nextCode
                                  ? `Offer ${nextCode} applied to your table bill!`
                                  : "Offer removed"
                              );
                            } catch (err: unknown) {
                              showToast(err instanceof Error ? err.message : "Could not update offer");
                            }
                          }}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition ${
                            applied
                              ? "bg-emerald-600 text-white"
                              : "bg-stone-900 text-white hover:bg-stone-800"
                          }`}
                        >
                          {applied ? (
                            <span className="inline-flex items-center gap-1">
                              <CheckCircle2 className="h-3 w-3" />
                              {lang === "hi" ? "लागू" : "Applied"}
                            </span>
                          ) : lang === "hi" ? (
                            "चुनें"
                          ) : (
                            "Apply"
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {liveTrackOrders.length > 0 && (() => {
          const latest = liveTrackOrders[liveTrackOrders.length - 1];
          const eta = getOrderEtaInfo(latest, nowMs);
          return (
            <button
              type="button"
              onClick={() => {
                setCartInitialTab("orders");
                setCartModalOpen(true);
              }}
              className="w-full rounded-2xl border border-orange-200 bg-gradient-to-r from-orange-50 via-amber-50/70 to-white p-4 text-left shadow-xs hover:border-orange-300 transition space-y-2.5"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-orange-600 text-white">
                    <Clock className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-extrabold uppercase tracking-wide text-orange-900">
                        {copy.liveTracker} • Round #{latest.roundNumber}
                      </span>
                      <span className="rounded-full bg-white border border-orange-200 px-2 py-0.5 text-[10px] font-bold text-orange-800">
                        {latest.status}
                      </span>
                    </div>
                    <div className="text-xs text-stone-600">
                      {copy.kitchenEtaPrefix}: ~{eta.totalMinutes} {copy.prepMinUnit}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div
                    className={`text-sm font-extrabold tabular-nums ${
                      eta.isComplete
                        ? "text-emerald-700"
                        : eta.isOverdue
                        ? "text-amber-700"
                        : "text-orange-700"
                    }`}
                  >
                    {eta.isComplete
                      ? copy.readyServed
                      : eta.isOverdue
                      ? copy.almostReady
                      : `${copy.readyIn} ${eta.formattedRemaining}`}
                  </div>
                  <div className="text-[11px] font-semibold text-stone-400">
                    {copy.viewOrders} →
                  </div>
                </div>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-orange-100">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    eta.isComplete
                      ? "bg-emerald-500"
                      : eta.isOverdue
                      ? "bg-amber-500 animate-pulse"
                      : "bg-orange-600"
                  }`}
                  style={{ width: `${eta.progressPct}%` }}
                />
              </div>
            </button>
          );
        })()}

        {items.length === 0 ? (
          <div className="rounded-3xl bg-white p-10 text-center border border-stone-200/70 space-y-2">
            <div className="font-bold text-stone-800">
              {lang === "hi"
                ? "मेनू में अभी कोई व्यंजन जोड़ा नहीं गया है"
                : "No dishes have been added to the menu yet"}
            </div>
            <p className="text-xs text-stone-500">
              {lang === "hi"
                ? "कृपया मैनेजर से मेनू स्टूडियो में व्यंजन जोड़ने के लिए कहें।"
                : "Ask the restaurant manager to publish dishes from Menu Studio."}
            </p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-3xl bg-white p-10 text-center border border-stone-200/70 space-y-2">
            <div className="font-bold text-stone-800">{copy.noMatchingDishes}</div>
            <button
              type="button"
              onClick={() => {
                setActiveCategory("ALL");
                setSearchQuery("");
                setVegOnly(false);
                setTagFilter("ALL");
                setPriceFilter("ALL");
                setExcludedAllergens([]);
              }}
              className="text-xs font-bold text-orange-700 hover:underline"
            >
              {copy.resetFilters}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {filteredItems.map((item) => {
              const localized = getLocalizedDish(item, lang);
              const prepMins = item.prepMinutes ?? 15;
              const qtyInCart = getSimpleItemQtyInCart(item.id);
              const simpleEntry =
                item.variants.length === 0 && item.addOns.length === 0
                  ? cart.find((c) => c.item.id === item.id && !c.note)
                  : undefined;

              return (
                <article
                  key={item.id}
                  className={`group flex gap-3 rounded-2xl border bg-white p-3.5 shadow-2xs transition ${
                    item.isAvailable
                      ? "border-stone-200/80 hover:border-orange-300"
                      : "border-stone-200 bg-stone-100/70 opacity-60 grayscale-[40%]"
                  }`}
                >
                  {/* Dish Info */}
                  <div
                    onClick={() => item.isAvailable && setDetailItem(item)}
                    className="flex flex-1 cursor-pointer flex-col justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <VegMarker isVeg={item.isVeg} />
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-stone-600">
                          <Clock className="h-2.5 w-2.5 text-orange-700" />
                          ~{prepMins} {copy.prepMinUnit}
                        </span>
                        {item.tags.map((t) => (
                          <span
                            key={t}
                            className="rounded-md bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-800"
                          >
                            {getLocalizedTag(t, lang)}
                          </span>
                        ))}
                        {!item.isAvailable && (
                          <span className="rounded-md bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                            {copy.soldOut}
                          </span>
                        )}
                      </div>
                      <h3 className="font-bold text-stone-900 leading-snug">{localized.name}</h3>
                      <p className="line-clamp-2 text-xs text-stone-500 leading-relaxed">
                        {localized.description}
                      </p>
                      {item.allergens.length > 0 && (
                        <div className="flex items-center gap-1 flex-wrap pt-0.5">
                          {item.allergens.map((al) => (
                            <span
                              key={al}
                              className="rounded bg-amber-50 border border-amber-200/80 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800"
                            >
                              {getAllergenRawLabel(al, lang)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-stone-950">
                          {formatINR(item.price)}
                        </span>
                        <SpiceBadge level={item.spiceLevel} />
                      </div>
                      {(item.variants.length > 0 || item.addOns.length > 0) && (
                        <span className="text-[10px] font-medium text-stone-400">
                          {copy.customisable}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Image + Add Button */}
                  <div className="flex w-28 shrink-0 flex-col items-center justify-between gap-2">
                    <div
                      onClick={() => item.isAvailable && setDetailItem(item)}
                      className="h-24 w-28 cursor-pointer overflow-hidden rounded-xl bg-stone-100"
                    >
                      {item.imageUrl ? (
                        <img
                          src={resolveImageUrl(item.imageUrl)}
                          alt={localized.name}
                          width={112}
                          height={96}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          loading="lazy"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = "none";
                          }}
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-amber-50 text-[11px] font-semibold text-amber-800/60 px-2 text-center">
                          {localized.name}
                        </div>
                      )}
                    </div>

                    {!item.isAvailable ? (
                      <span className="w-full rounded-xl bg-stone-200 py-1.5 text-center text-xs font-bold text-stone-500">
                        {copy.soldOut}
                      </span>
                    ) : simpleEntry ? (
                      <div className="flex w-full items-center justify-between rounded-xl border border-orange-600 bg-orange-50 px-1 py-1">
                        <button
                          type="button"
                          onClick={() => updateCartQty(simpleEntry.cartKey, -1)}
                          className="p-1 text-orange-800"
                          aria-label="Remove one"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="text-xs font-extrabold text-orange-950">
                          {simpleEntry.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(simpleEntry.cartKey, 1)}
                          className="p-1 text-orange-800"
                          aria-label="Add one"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => quickAddSimpleItem(item)}
                        className="w-full rounded-xl border border-orange-600 bg-white py-1.5 text-xs font-extrabold text-orange-700 shadow-2xs hover:bg-orange-50 active:scale-95 transition"
                      >
                        {qtyInCart > 0 ? `+ ${copy.addMoreBtn} (${qtyInCart})` : copy.addBtn}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-4 left-1/2 z-50 -translate-x-1/2 rounded-full bg-stone-900 px-4 py-2 text-xs font-bold text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* Floating Bottom Bar */}
      {(cartCount > 0 || activeOrders.length > 0) && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-stone-200 bg-white/95 p-3 backdrop-blur-md shadow-[0_-8px_30px_rgba(0,0,0,0.08)]">
          <div className="mx-auto flex max-w-3xl items-center gap-2.5">
            {cartCount > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setCartInitialTab("cart");
                  setCartModalOpen(true);
                }}
                className="flex flex-1 items-center justify-between rounded-2xl bg-orange-700 px-4 py-3 text-white shadow-md hover:bg-orange-800 transition"
              >
                <div className="flex items-center gap-2.5">
                  <ShoppingBag className="h-5 w-5" />
                  <div className="text-left">
                    <div className="text-xs font-medium text-orange-100">
                      {cartCount} {cartCount === 1 ? "item" : "items"} in cart
                    </div>
                    <div className="text-sm font-extrabold">{formatINR(cartSubtotal)} + taxes</div>
                  </div>
                </div>
                <div className="flex items-center gap-1 text-sm font-bold">
                  <span>Review &amp; Order</span>
                  <ChevronRight className="h-4 w-4" />
                </div>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setCartInitialTab("orders");
                  setCartModalOpen(true);
                }}
                className="flex flex-1 items-center justify-between rounded-2xl bg-stone-900 px-4 py-3 text-white"
              >
                <div className="text-left">
                  <div className="text-[11px] text-stone-400">
                    Table {table.number} • {activeOrders.length} active{" "}
                    {activeOrders.length === 1 ? "round" : "rounds"}
                  </div>
                  {(() => {
                    const latest = activeOrders[activeOrders.length - 1];
                    if (!latest) return null;
                    const eta = getOrderEtaInfo(latest, nowMs);
                    return (
                      <div className="text-sm font-bold tabular-nums">
                        {latest.status} •{" "}
                        {latest.status === "SERVED"
                          ? copy.orderServed
                          : eta.isComplete
                          ? copy.readyServed
                          : eta.isOverdue
                          ? copy.almostReady
                          : `${copy.readyIn} ${eta.formattedRemaining}`}
                      </div>
                    );
                  })()}
                </div>
                <span className="text-xs font-bold text-amber-400">Track Orders →</span>
              </button>
            )}

            {activeOrders.length > 0 && (
              <button
                type="button"
                onClick={() => setBillModalOpen(true)}
                className="shrink-0 rounded-2xl border border-stone-300 bg-white px-4 py-3 text-xs font-extrabold text-stone-900 hover:bg-stone-50"
              >
                {session.status === "PAID" ? "Receipt ✓" : `Pay ${formatINR(session.total)}`}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      <ItemDetailModal
        item={detailItem}
        lang={lang}
        onClose={() => setDetailItem(null)}
        onAddToCart={addToCart}
      />

      <ServiceMenuModal
        open={serviceOpen}
        onClose={() => setServiceOpen(false)}
        restaurant={restaurant}
        tableNumber={table.number}
        hasOrders={activeOrders.length > 0}
        onCallWaiter={(reason) => sendServiceRequest("CALL_WAITER", reason)}
        onRequestItem={(label) => sendServiceRequest("REQUEST_ITEMS", `Request: ${label}`)}
        onRequestBill={async () => {
          await sendServiceRequest("REQUEST_BILL", "Customer requested bill");
          setBillModalOpen(true);
        }}
      />

      <CartAndOrdersModal
        open={cartModalOpen}
        initialTab={cartInitialTab}
        lang={lang}
        onClose={() => setCartModalOpen(false)}
        restaurant={restaurant}
        session={session}
        cart={cart}
        onUpdateQty={updateCartQty}
        onRemoveCartItems={(ids) => {
          setCart((prev) => prev.filter((c) => !ids.includes(c.item.id)));
          setUnavailableWarning([]);
        }}
        onPlaceOrder={placeOrder}
        onCancelOrder={cancelOrder}
        onReorderRound={reorderRound}
        onOpenBill={() => setBillModalOpen(true)}
        onOpenLogin={() => setLoginModalOpen(true)}
        offers={offers}
        gpsCheckState={gpsCheckState}
        gpsCheckMessage={gpsCheckMessage}
        onVerifyGps={async () => {
          await verifyGuestLocation().catch(() => {});
        }}
        unavailableWarning={unavailableWarning}
      />

      <BillReceiptModal
        open={billModalOpen}
        onClose={() => setBillModalOpen(false)}
        restaurant={restaurant}
        session={session}
        onUpdateTip={async (tip) => {
          const res = await apiFetch<{ session: TableSession }>(
            `/api/public/sessions/${session.id}/tip`,
            {
              method: "POST",
              body: JSON.stringify({ tableToken, tipAmount: tip }),
            }
          );
          setSession(res.session);
        }}
        onPayOnline={handlePayOnline}
        onPayCash={handlePayCash}
        onSubmitFeedback={async (rating, comment, googleReviewClicked) => {
          const res = await apiFetch<{ session: TableSession }>(
            `/api/public/sessions/${session.id}/feedback`,
            {
              method: "POST",
              body: JSON.stringify({ tableToken, rating, comment, googleReviewClicked }),
            }
          );
          setSession(res.session);
        }}
        onStartNewSession={async () => {
          localStorage.removeItem(storageKey);
          setBillModalOpen(false);
          await loadBootstrap({ forceNew: true });
        }}
        onOpenLogin={() => setLoginModalOpen(true)}
        onResendWhatsapp={async () => {
          const res = await apiFetch<{ session: TableSession }>(
            `/api/public/sessions/${session.id}/whatsapp-bill`,
            {
              method: "POST",
              body: JSON.stringify({ tableToken, forceResend: true }),
            }
          );
          setSession(res.session);
          if (res.session.whatsappBillUrl && res.session.whatsappDispatchStatus !== "SENT_API") {
            window.open(res.session.whatsappBillUrl, "_blank", "noopener,noreferrer");
          }
          showToast(`Bill sent to WhatsApp ${res.session.customerWhatsapp}`);
        }}
      />

      <CustomerLoginModal
        open={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        lang={lang}
        restaurantName={restaurant.name}
        initialName={session.customerName || ""}
        initialMobile={session.customerPhone || ""}
        initialWhatsapp={session.customerWhatsapp || ""}
        isAlreadyLoggedIn={Boolean(session.customerPhone)}
        onSubmit={async (payload) => {
          const res = await apiFetch<{
            session: TableSession;
            offers?: MemberOffer[];
            loyalty?: LoyaltyStatus | null;
            newCheckInRecorded?: boolean;
          }>(
            `/api/public/sessions/${session.id}/customer-login`,
            {
              method: "POST",
              body: JSON.stringify({
                tableToken,
                ...payload,
              }),
            }
          );
          try {
            localStorage.setItem(customerProfileKey, JSON.stringify(payload));
          } catch {
            // ignore storage errors
          }
          setSession(res.session);
          if (res.offers) setOffers(res.offers);
          if (res.loyalty !== undefined) {
            setLoyalty(res.loyalty);
            maybeAutoOpenScratch(res.loyalty, res.session.id, res.session.status);
          }
          showToast(
            res.newCheckInRecorded && res.loyalty
              ? lang === "hi"
                ? `स्वागत है ${res.session.customerName}! चेक-इन #${res.loyalty.checkInsCount}/6 दर्ज हुआ`
                : `Welcome ${res.session.customerName}! Check-In #${res.loyalty.checkInsCount}/6 recorded!`
              : lang === "hi"
              ? `स्वागत है ${res.session.customerName}! विशेष ऑफ़र अनलॉक हो गए हैं`
              : `Welcome ${res.session.customerName}! Exclusive offers unlocked!`
          );
        }}
      />

      <ScratchCardModal
        open={scratchModalOpen}
        onClose={() => setScratchModalOpen(false)}
        lang={lang}
        customerName={session.customerName}
        reward={loyalty?.activeReward || null}
        onScratchCard={handleScratchCard}
        onClaimReward={handleClaimFreeReward}
      />
    </div>
  );
}
