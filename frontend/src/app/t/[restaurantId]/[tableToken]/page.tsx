"use client";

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
} from "lucide-react";
import { apiFetch, resolveImageUrl, SOCKET_URL } from "@/lib/api";
import { buildGoogleReviewUrl, formatINR } from "@/lib/format";
import {
  CartEntry,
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

interface BootstrapResponse {
  restaurant: RestaurantInfo;
  table: TableInfo;
  session: TableSession;
  categories: MenuCategory[];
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
  const [items, setItems] = useState<MenuItem[]>([]);

  // Filters
  const [activeCategory, setActiveCategory] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [tagFilter, setTagFilter] = useState<string>("ALL");
  const [priceFilter, setPriceFilter] = useState<"ALL" | "UNDER_200" | "200_350" | "ABOVE_350">("ALL");
  const [excludedAllergen, setExcludedAllergen] = useState<string>("");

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
  const [toast, setToast] = useState("");
  const [socketConnected, setSocketConnected] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  }, []);

  const storageKey = `naveen_session_${tableToken}`;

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
        setItems(data.items);
        localStorage.setItem(storageKey, data.session.id);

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
    [restaurantId, tableToken, searchParams, storageKey]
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
        setSession(updated);
      }
    });

    socket.on("order:updated", (updatedOrder: Order) => {
      if (updatedOrder?.sessionId === session.id) {
        loadBootstrap();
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

  const placeOrder = async (notes: string, sessionPin?: string) => {
    if (!session || cart.length === 0) return;

    if (!cartIdempotencyRef.current) {
      cartIdempotencyRef.current =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? `ord_${crypto.randomUUID()}`
          : `ord_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    }

    try {
      setUnavailableWarning([]);
      const res = await apiFetch<{ order: Order; session: TableSession; deduplicated: boolean }>(
        `/api/public/sessions/${session.id}/orders`,
        {
          method: "POST",
          body: JSON.stringify({
            tableToken,
            idempotencyKey: cartIdempotencyRef.current,
            sessionPin,
            notes,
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
      showToast(`Order Round #${res.order.roundNumber} sent to Kitchen!`);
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
    const set = new Set<string>();
    items.forEach((i) => i.allergens.forEach((a) => set.add(a)));
    return [...set];
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (activeCategory !== "ALL" && item.categoryId !== activeCategory) return false;
      if (vegOnly && !item.isVeg) return false;
      if (tagFilter !== "ALL" && !item.tags.includes(tagFilter)) return false;
      if (excludedAllergen && item.allergens.includes(excludedAllergen)) return false;
      if (priceFilter === "UNDER_200" && item.price >= 200) return false;
      if (priceFilter === "200_350" && (item.price < 200 || item.price > 350)) return false;
      if (priceFilter === "ABOVE_350" && item.price <= 350) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (
          !item.name.toLowerCase().includes(q) &&
          !item.description.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [items, activeCategory, vegOnly, tagFilter, excludedAllergen, priceFilter, searchQuery]);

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

            <button
              type="button"
              onClick={() => setServiceOpen(true)}
              className="flex shrink-0 items-center gap-1.5 rounded-2xl bg-white/10 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-white/20 transition"
            >
              <BellRing className="h-4 w-4 text-amber-400" />
              <span>Waiter &amp; Info</span>
            </button>
          </div>

          {/* Quick Actions Strip */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
            <button
              type="button"
              onClick={() => setServiceOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-stone-800 px-3 py-1.5 text-xs font-semibold text-stone-200 hover:bg-stone-700"
            >
              <BellRing className="h-3.5 w-3.5 text-amber-400" />
              Call Waiter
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
                    ? "View Receipt"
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
                placeholder="Search paneer, biryani, naan..."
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
              <span>Veg Only</span>
            </button>
          </div>

          {/* Filter Chips Row */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar text-xs">
            {[
              { id: "ALL", label: "All Dishes" },
              { id: "Bestseller", label: "Bestsellers" },
              { id: "Chef's Special", label: "Chef's Special" },
              { id: "New", label: "New" },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setTagFilter(chip.id)}
                className={`shrink-0 rounded-full px-3 py-1 font-semibold transition ${
                  tagFilter === chip.id
                    ? "bg-stone-900 text-white"
                    : "bg-white border border-stone-200 text-stone-600"
                }`}
              >
                {chip.label}
              </button>
            ))}

            <select
              value={priceFilter}
              onChange={(e) => setPriceFilter(e.target.value as typeof priceFilter)}
              aria-label="Filter by price"
              className="shrink-0 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-semibold text-stone-600 outline-none"
            >
              <option value="ALL">Any Price</option>
              <option value="UNDER_200">Under ₹200</option>
              <option value="200_350">₹200 – ₹350</option>
              <option value="ABOVE_350">Above ₹350</option>
            </select>

            {allAllergens.length > 0 && (
              <select
                value={excludedAllergen}
                onChange={(e) => setExcludedAllergen(e.target.value)}
                aria-label="Exclude allergen"
                className="shrink-0 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-semibold text-stone-600 outline-none"
              >
                <option value="">Allergen Filter</option>
                {allAllergens.map((al) => (
                  <option key={al} value={al}>
                    Exclude {al}
                  </option>
                ))}
              </select>
            )}
          </div>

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
              All ({items.length})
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
                {cat.name}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Menu Grid */}
      <main className="mx-auto max-w-3xl px-4 pt-5 space-y-6">
        {filteredItems.length === 0 ? (
          <div className="rounded-3xl bg-white p-10 text-center border border-stone-200/70 space-y-2">
            <div className="font-bold text-stone-800">No dishes match your filters</div>
            <button
              type="button"
              onClick={() => {
                setActiveCategory("ALL");
                setSearchQuery("");
                setVegOnly(false);
                setTagFilter("ALL");
                setPriceFilter("ALL");
                setExcludedAllergen("");
              }}
              className="text-xs font-bold text-orange-700 hover:underline"
            >
              Reset all filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {filteredItems.map((item) => {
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
                        {item.tags.map((t) => (
                          <span
                            key={t}
                            className="rounded-md bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-800"
                          >
                            {t}
                          </span>
                        ))}
                        {!item.isAvailable && (
                          <span className="rounded-md bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                            Sold Out
                          </span>
                        )}
                      </div>
                      <h3 className="font-bold text-stone-900 leading-snug">{item.name}</h3>
                      <p className="line-clamp-2 text-xs text-stone-500 leading-relaxed">
                        {item.description}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-stone-950">
                          {formatINR(item.price)}
                        </span>
                        <SpiceBadge level={item.spiceLevel} />
                      </div>
                      {(item.variants.length > 0 || item.addOns.length > 0) && (
                        <span className="text-[10px] font-medium text-stone-400">Customisable</span>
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
                          alt={item.name}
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
                          {item.name}
                        </div>
                      )}
                    </div>

                    {!item.isAvailable ? (
                      <span className="w-full rounded-xl bg-stone-200 py-1.5 text-center text-xs font-bold text-stone-500">
                        Sold Out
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
                        {qtyInCart > 0 ? `+ Add (${qtyInCart})` : "+ ADD"}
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
                  <div className="text-sm font-bold">
                    Latest: {activeOrders[activeOrders.length - 1]?.status}
                  </div>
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
      />
    </div>
  );
}
