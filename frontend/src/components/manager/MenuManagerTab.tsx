"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Pencil, Trash2, Upload, Check, X, Clock, UtensilsCrossed } from "lucide-react";
import { API_URL, apiFetch, resolveImageUrl } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { COMMON_ALLERGENS, COMMON_DIETARY_TAGS } from "@/lib/menuI18n";
import { MenuCategory, MenuItem } from "@/lib/types";
import { VegMarker } from "@/components/customer/VegMarker";
import {
  ColorMode,
  OwnerThemeConfig,
  getGlassSurfaces,
  getGlassTheme,
} from "@/components/owner/GlassCharts";

interface MenuManagerTabProps {
  token: string;
  categories: MenuCategory[];
  menuItems: MenuItem[];
  onReload: () => Promise<void>;
  mode?: ColorMode;
  theme?: OwnerThemeConfig;
}

export function MenuManagerTab({
  token,
  categories,
  menuItems,
  onReload,
  mode = "dark",
  theme,
}: MenuManagerTabProps) {
  const s = getGlassSurfaces(mode);
  const t = theme ?? getGlassTheme("nebula", mode);
  const isLight = mode === "light";

  const [catName, setCatName] = useState("");
  const [catSaving, setCatSaving] = useState(false);
  const [editing, setEditing] = useState<MenuItem | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  // Item form fields
  const [categoryId, setCategoryId] = useState(categories[0]?.id || "");
  const [name, setName] = useState("");
  const [nameHi, setNameHi] = useState("");
  const [description, setDescription] = useState("");
  const [descriptionHi, setDescriptionHi] = useState("");
  const [price, setPrice] = useState("250");
  const [prepMinutes, setPrepMinutes] = useState("15");
  const [imageUrl, setImageUrl] = useState("");
  const [isVeg, setIsVeg] = useState(true);
  const [spiceLevel, setSpiceLevel] = useState<MenuItem["spiceLevel"]>("MEDIUM");
  const [tagsText, setTagsText] = useState("");
  const [allergensText, setAllergensText] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [bannerError, setBannerError] = useState("");
  const [availOverrides, setAvailOverrides] = useState<Record<string, boolean>>({});
  const [deletedIds, setDeletedIds] = useState<string[]>([]);

  useEffect(() => {
    setAvailOverrides({});
    setDeletedIds([]);
  }, [menuItems]);

  useEffect(() => {
    if (!categoryId && categories[0]?.id) {
      setCategoryId(categories[0].id);
    }
  }, [categories, categoryId]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen]);

  const openCreate = () => {
    setEditing(null);
    setCategoryId(categories[0]?.id || "");
    setName("");
    setNameHi("");
    setDescription("");
    setDescriptionHi("");
    setPrice("250");
    setPrepMinutes("15");
    setImageUrl("");
    setIsVeg(true);
    setSpiceLevel("MEDIUM");
    setTagsText("");
    setAllergensText("");
    setError("");
    setModalOpen(true);
  };

  const openEdit = (item: MenuItem) => {
    setEditing(item);
    setCategoryId(item.categoryId);
    setName(item.name);
    setNameHi(item.nameHi || "");
    setDescription(item.description);
    setDescriptionHi(item.descriptionHi || "");
    setPrice(String(item.price));
    setPrepMinutes(String(item.prepMinutes || 15));
    setImageUrl(item.imageUrl);
    setIsVeg(item.isVeg);
    setSpiceLevel(item.spiceLevel);
    setTagsText(item.tags.join(", "));
    setAllergensText(item.allergens.join(", "));
    setError("");
    setModalOpen(true);
  };

  const toggleCsvToken = (current: string, setVal: (v: string) => void, tokenVal: string) => {
    const list = current
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    const exists = list.some((item) => item.toLowerCase() === tokenVal.toLowerCase());
    const next = exists
      ? list.filter((item) => item.toLowerCase() !== tokenVal.toLowerCase())
      : [...list, tokenVal];
    setVal(next.join(", "));
  };

  const toggleAvailability = async (item: MenuItem) => {
    setBannerError("");
    const currentAvail =
      availOverrides[item.id] !== undefined ? availOverrides[item.id] : item.isAvailable;
    const nextAvail = !currentAvail;
    setAvailOverrides((prev) => ({ ...prev, [item.id]: nextAvail }));
    try {
      await apiFetch(`/api/manager/menu-items/${item.id}/availability`, {
        method: "PATCH",
        token,
        body: JSON.stringify({ isAvailable: nextAvail }),
      });
      void onReload();
    } catch (err: unknown) {
      setAvailOverrides((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
      setBannerError(err instanceof Error ? err.message : "Could not update availability");
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const form = new FormData();
      form.append("image", file);
      const res = await fetch(`${API_URL}/api/manager/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      setImageUrl(data.url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Image upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryId) {
      setError("Please create and select a category first.");
      return;
    }
    setSaving(true);
    setError("");
    const payload = {
      categoryId,
      name: name.trim(),
      nameHi: nameHi.trim(),
      description: description.trim(),
      descriptionHi: descriptionHi.trim(),
      price: Number(price),
      prepMinutes: Math.min(180, Math.max(1, Number(prepMinutes) || 15)),
      imageUrl: imageUrl.trim(),
      isVeg,
      spiceLevel,
      tags: tagsText
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean),
      allergens: allergensText
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean),
    };

    try {
      if (editing) {
        await apiFetch(`/api/manager/menu-items/${editing.id}`, {
          method: "PATCH",
          token,
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch("/api/manager/menu-items", {
          method: "POST",
          token,
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await onReload();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (itemId: string) => {
    setBannerError("");
    setDeletedIds((prev) => [...prev, itemId]);
    try {
      await apiFetch(`/api/manager/menu-items/${itemId}`, { method: "DELETE", token });
      void onReload();
    } catch (err: unknown) {
      setDeletedIds((prev) => prev.filter((id) => id !== itemId));
      setBannerError(err instanceof Error ? err.message : "Could not delete item");
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setBannerError("");
    setCatSaving(true);
    try {
      const res = await apiFetch<{ category?: MenuCategory }>("/api/manager/categories", {
        method: "POST",
        token,
        body: JSON.stringify({ name: catName.trim(), sortOrder: categories.length + 1 }),
      });
      setCatName("");
      if (res.category?.id && !categoryId) {
        setCategoryId(res.category.id);
      }
      await onReload();
    } catch (err: unknown) {
      setBannerError(err instanceof Error ? err.message : "Could not add category");
    } finally {
      setCatSaving(false);
    }
  };

  const errorBannerCls = isLight
    ? "border-rose-300 bg-rose-50 text-rose-800"
    : "border-rose-400/35 bg-rose-500/15 text-rose-200";
  const warnBannerCls = isLight
    ? "border-amber-300 bg-amber-50 text-amber-900"
    : "border-amber-400/35 bg-amber-500/15 text-amber-200";

  const modalContent =
    modalOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md p-4"
            onClick={() => setModalOpen(false)}
          >
            <div
              className={`${s.modal} ${s.scrollCls} max-h-[90vh] w-full max-w-xl overflow-y-auto p-6 space-y-4`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className={`flex items-center justify-between border-b pb-3.5 ${s.divider}`}>
                <div>
                  <h3 className={`text-lg font-extrabold ${s.headingText}`}>
                    {editing ? `Edit: ${editing.name}` : "Add New Menu Item"}
                  </h3>
                  <p className={`text-xs ${s.mutedText}`}>
                    Configure dish pricing, prep time, tags, and bilingual details
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className={`rounded-xl p-2 ${s.ghostBtn}`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {error && (
                <div className={`rounded-xl border p-3 text-xs font-semibold ${errorBannerCls}`}>
                  {error}
                </div>
              )}

              {categories.length === 0 && (
                <div className={`rounded-xl border p-3 text-xs font-semibold ${warnBannerCls}`}>
                  No menu categories exist yet. Close this dialog and add a category first.
                </div>
              )}

              <form onSubmit={handleSaveItem} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}
                    >
                      Category
                    </label>
                    <select
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      required
                      className={s.input}
                    >
                      {categories.length === 0 ? (
                        <option value="" className={s.option}>
                          No categories
                        </option>
                      ) : (
                        categories.map((c) => (
                          <option key={c.id} value={c.id} className={s.option}>
                            {c.name}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div>
                    <label
                      className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}
                    >
                      Price (₹)
                    </label>
                    <input
                      type="number"
                      min={1}
                      step="any"
                      required
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                      className={s.input}
                    />
                  </div>

                  <div>
                    <label
                      className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}
                    >
                      Prep ETA (min)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={180}
                      required
                      value={prepMinutes}
                      onChange={(e) => setPrepMinutes(e.target.value)}
                      className={s.input}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}
                    >
                      Dish Name
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g., Paneer Tikka"
                      className={s.input}
                    />
                  </div>

                  <div>
                    <label
                      className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}
                    >
                      Hindi Name (Optional)
                    </label>
                    <input
                      type="text"
                      value={nameHi}
                      onChange={(e) => setNameHi(e.target.value)}
                      placeholder="e.g., पनीर टिक्का"
                      className={s.input}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}
                    >
                      Description
                    </label>
                    <textarea
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Short dish description..."
                      className={s.input}
                    />
                  </div>

                  <div>
                    <label
                      className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}
                    >
                      Hindi Description (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={descriptionHi}
                      onChange={(e) => setDescriptionHi(e.target.value)}
                      placeholder="हिंदी विवरण..."
                      className={s.input}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}
                    >
                      Dietary
                    </label>
                    <select
                      value={isVeg ? "veg" : "nonveg"}
                      onChange={(e) => setIsVeg(e.target.value === "veg")}
                      className={s.input}
                    >
                      <option value="veg" className={s.option}>
                        Vegetarian
                      </option>
                      <option value="nonveg" className={s.option}>
                        Non-Vegetarian
                      </option>
                    </select>
                  </div>

                  <div>
                    <label
                      className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${s.mutedText}`}
                    >
                      Spice Level
                    </label>
                    <select
                      value={spiceLevel}
                      onChange={(e) => setSpiceLevel(e.target.value as MenuItem["spiceLevel"])}
                      className={s.input}
                    >
                      <option value="NONE" className={s.option}>
                        None
                      </option>
                      <option value="MILD" className={s.option}>
                        Mild
                      </option>
                      <option value="MEDIUM" className={s.option}>
                        Medium
                      </option>
                      <option value="SPICY" className={s.option}>
                        Spicy
                      </option>
                      <option value="EXTRA_SPICY" className={s.option}>
                        Extra Spicy
                      </option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    className={`block text-[11px] font-bold uppercase tracking-wider ${s.mutedText}`}
                  >
                    Image URL or Upload
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder="https://... or upload file"
                      className={s.input}
                    />
                    <label
                      className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold ${s.ghostBtn}`}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>{uploading ? "..." : "Upload"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleImageUpload}
                      />
                    </label>
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label
                      className={`block text-[11px] font-bold uppercase tracking-wider mb-1.5 ${s.mutedText}`}
                    >
                      Dietary &amp; Menu Tags
                    </label>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {COMMON_DIETARY_TAGS.map((tag) => {
                        const active = tagsText
                          .split(",")
                          .some((item) => item.trim().toLowerCase() === tag.toLowerCase());
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => toggleCsvToken(tagsText, setTagsText, tag)}
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                              active ? t.activeNavCls : s.ghostBtn
                            }`}
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      value={tagsText}
                      onChange={(e) => setTagsText(e.target.value)}
                      placeholder="Bestseller, Chef's Special, Jain..."
                      className={s.input}
                    />
                  </div>

                  <div>
                    <label
                      className={`block text-[11px] font-bold uppercase tracking-wider mb-1.5 ${s.mutedText}`}
                    >
                      Allergens (Quick Select or Custom)
                    </label>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {COMMON_ALLERGENS.map((al) => {
                        const active = allergensText
                          .split(",")
                          .some((item) => item.trim().toLowerCase() === al.toLowerCase());
                        return (
                          <button
                            key={al}
                            type="button"
                            onClick={() => toggleCsvToken(allergensText, setAllergensText, al)}
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                              active
                                ? isLight
                                  ? "border-amber-500/40 bg-amber-500/15 text-amber-900"
                                  : "border-amber-400/50 bg-amber-400/20 text-amber-100"
                                : s.ghostBtn
                            }`}
                          >
                            {al}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      value={allergensText}
                      onChange={(e) => setAllergensText(e.target.value)}
                      placeholder="Dairy, Nuts, Gluten..."
                      className={s.input}
                    />
                  </div>
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className={`rounded-2xl px-4 py-3 text-xs font-bold ${s.ghostBtn}`}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || categories.length === 0}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-2xl py-3 text-sm font-extrabold disabled:opacity-50 transition ${t.ctaCls}`}
                  >
                    <Check className="h-4 w-4" />
                    <span>{saving ? "Saving..." : editing ? "Save Changes" : "Create Item"}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="space-y-6">
      {bannerError && (
        <div className={`rounded-2xl border px-4 py-3 text-xs font-semibold ${errorBannerCls}`}>
          {bannerError}
        </div>
      )}

      {/* Top Bar: Add Category & Add Item */}
      <div className={`${s.tile} flex flex-wrap items-center justify-between gap-3 p-4`}>
        <form onSubmit={handleAddCategory} className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            placeholder="New category name..."
            className={`${s.input} !w-auto min-w-[210px]`}
          />
          <button
            type="submit"
            disabled={catSaving || !catName.trim()}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-50 ${s.ghostBtn}`}
          >
            {catSaving ? "Adding..." : "+ Add Category"}
          </button>
        </form>

        <button
          type="button"
          onClick={openCreate}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold transition cursor-pointer ${t.ctaCls}`}
        >
          <Plus className="h-4 w-4" />
          <span>Add Menu Item</span>
        </button>
      </div>

      {categories.length === 0 ? (
        <div
          className={`rounded-2xl border border-dashed p-10 text-center space-y-2 ${
            isLight ? "border-slate-300 bg-white/50" : "border-white/15 bg-black/20"
          }`}
        >
          <UtensilsCrossed className={`h-9 w-9 mx-auto ${s.subtleText}`} />
          <div className={`text-sm font-bold ${s.headingText}`}>No Menu Categories Yet</div>
          <p className={`text-xs max-w-md mx-auto ${s.mutedText}`}>
            Create your first category above (e.g., Starters, Main Course, Beverages) before adding
            dishes.
          </p>
        </div>
      ) : (
        categories.map((cat) => {
          const catItems = menuItems
            .filter((i) => i.categoryId === cat.id && !deletedIds.includes(i.id))
            .map((i) =>
              availOverrides[i.id] !== undefined
                ? { ...i, isAvailable: availOverrides[i.id] }
                : i
            );
          return (
            <div key={cat.id} className="space-y-3">
              <div className={`flex items-center justify-between border-b pb-2 ${s.divider}`}>
                <h3
                  className={`text-sm font-extrabold uppercase tracking-[0.12em] ${s.headingText}`}
                >
                  {cat.name}{" "}
                  <span
                    className={`ml-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${t.badgeCls}`}
                  >
                    {catItems.length}
                  </span>
                </h3>
              </div>

              {catItems.length === 0 ? (
                <div
                  className={`rounded-2xl border border-dashed px-4 py-5 text-xs ${
                    isLight
                      ? "border-slate-300 bg-white/50 text-slate-600"
                      : "border-white/10 bg-black/20 text-slate-400"
                  }`}
                >
                  No dishes in {cat.name} yet. Click &ldquo;Add Menu Item&rdquo; to add one.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
                  {catItems.map((item) => (
                    <div
                      key={item.id}
                      className={`flex gap-3 rounded-2xl border p-3.5 backdrop-blur-xl transition-all duration-200 ${
                        item.isAvailable
                          ? s.tile
                          : isLight
                            ? "border-rose-300 bg-rose-50/70"
                            : "border-rose-400/30 bg-rose-500/[0.08]"
                      }`}
                    >
                      <div
                        className={`h-20 w-20 shrink-0 overflow-hidden rounded-xl border ${
                          isLight ? "border-slate-200 bg-slate-100" : "border-white/10 bg-black/40"
                        }`}
                      >
                        {item.imageUrl ? (
                          <img
                            src={resolveImageUrl(item.imageUrl)}
                            alt={item.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div
                            className={`flex h-full w-full items-center justify-center text-[10px] ${s.subtleText}`}
                          >
                            No Image
                          </div>
                        )}
                      </div>

                      <div className="flex flex-1 min-w-0 flex-col justify-between">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <VegMarker isVeg={item.isVeg} />
                            <span className={`font-bold text-sm line-clamp-1 ${s.headingText}`}>
                              {item.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-xs font-extrabold mt-1">
                            <span style={{ color: t.accentHex }}>{formatINR(item.price)}</span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                                isLight
                                  ? "border-slate-200 bg-slate-100 text-slate-600"
                                  : "border-white/10 bg-white/[0.06] text-slate-300"
                              }`}
                            >
                              <Clock className="h-2.5 w-2.5" />~{item.prepMinutes || 15}m
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-2">
                          <button
                            type="button"
                            onClick={() => toggleAvailability(item)}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                              item.isAvailable
                                ? isLight
                                  ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                  : "border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                                : isLight
                                  ? "border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100"
                                  : "border-rose-400/35 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                            }`}
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${
                                item.isAvailable
                                  ? isLight
                                    ? "bg-emerald-600"
                                    : "bg-emerald-400"
                                  : isLight
                                    ? "bg-rose-600"
                                    : "bg-rose-400"
                              }`}
                            />
                            {item.isAvailable ? "In Stock" : "Sold Out"}
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(item)}
                              className={`rounded-lg p-1.5 transition ${
                                isLight
                                  ? "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                                  : "text-slate-400 hover:bg-white/10 hover:text-white"
                              }`}
                              title="Edit item"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(item.id)}
                              className={`rounded-lg p-1.5 transition ${
                                isLight
                                  ? "text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                                  : "text-slate-400 hover:bg-rose-500/20 hover:text-rose-200"
                              }`}
                              title="Delete item"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })
      )}

      {modalContent}
    </div>
  );
}
