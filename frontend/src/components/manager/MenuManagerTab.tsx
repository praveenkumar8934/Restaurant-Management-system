"use client";

import React, { useState } from "react";
import { Plus, Pencil, Trash2, Upload, Check, X, Clock } from "lucide-react";
import { API_URL, apiFetch, resolveImageUrl } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { COMMON_ALLERGENS, COMMON_DIETARY_TAGS } from "@/lib/menuI18n";
import { MenuCategory, MenuItem } from "@/lib/types";
import { VegMarker } from "@/components/customer/VegMarker";

interface MenuManagerTabProps {
  token: string;
  categories: MenuCategory[];
  menuItems: MenuItem[];
  onReload: () => Promise<void>;
}

export function MenuManagerTab({ token, categories, menuItems, onReload }: MenuManagerTabProps) {
  const [catName, setCatName] = useState("");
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
      .map((s) => s.trim())
      .filter(Boolean);
    const exists = list.some((s) => s.toLowerCase() === tokenVal.toLowerCase());
    const next = exists
      ? list.filter((s) => s.toLowerCase() !== tokenVal.toLowerCase())
      : [...list, tokenVal];
    setVal(next.join(", "));
  };

  const toggleAvailability = async (item: MenuItem) => {
    await apiFetch(`/api/manager/menu-items/${item.id}/availability`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ isAvailable: !item.isAvailable }),
    });
    await onReload();
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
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
        .map((s) => s.trim())
        .filter(Boolean),
      allergens: allergensText
        .split(",")
        .map((s) => s.trim())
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
    await apiFetch(`/api/manager/menu-items/${itemId}`, { method: "DELETE", token });
    await onReload();
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    await apiFetch("/api/manager/categories", {
      method: "POST",
      token,
      body: JSON.stringify({ name: catName.trim(), sortOrder: categories.length + 1 }),
    });
    setCatName("");
    await onReload();
  };

  return (
    <div className="space-y-6">
      {/* Top Bar: Add Category & Add Item */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4">
        <form onSubmit={handleAddCategory} className="flex items-center gap-2">
          <input
            type="text"
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            placeholder="New category name..."
            className="rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-orange-600"
          />
          <button
            type="submit"
            className="rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2 text-xs font-bold text-stone-800 hover:bg-stone-100"
          >
            + Add Category
          </button>
        </form>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-orange-700 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-orange-800"
        >
          <Plus className="h-4 w-4" />
          <span>Add Menu Item</span>
        </button>
      </div>

      {/* Items Grouped by Category */}
      {categories.map((cat) => {
        const catItems = menuItems.filter((i) => i.categoryId === cat.id);
        return (
          <div key={cat.id} className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-stone-900">
                {cat.name} ({catItems.length})
              </h3>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {catItems.map((item) => (
                <div
                  key={item.id}
                  className={`flex gap-3 rounded-2xl border bg-white p-3.5 transition ${
                    item.isAvailable ? "border-stone-200" : "border-red-200 bg-red-50/30"
                  }`}
                >
                  <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-stone-100">
                    {item.imageUrl ? (
                      <img
                        src={resolveImageUrl(item.imageUrl)}
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[10px] text-stone-400">
                        No Image
                      </div>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <VegMarker isVeg={item.isVeg} />
                        <span className="font-bold text-sm text-stone-900 line-clamp-1">
                          {item.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs font-extrabold text-stone-700 mt-0.5">
                        <span>{formatINR(item.price)}</span>
                        <span className="inline-flex items-center gap-0.5 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-stone-600">
                          <Clock className="h-2.5 w-2.5" />
                          ~{item.prepMinutes || 15}m
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      {/* One-Switch Availability */}
                      <button
                        type="button"
                        onClick={() => toggleAvailability(item)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                          item.isAvailable
                            ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                            : "bg-red-100 text-red-700 hover:bg-red-200"
                        }`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${
                            item.isAvailable ? "bg-emerald-600" : "bg-red-600"
                          }`}
                        />
                        {item.isAvailable ? "In Stock" : "Sold Out"}
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
                          title="Edit item"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-700"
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
          </div>
        );
      })}

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-stone-900">
                {editing ? `Edit: ${editing.name}` : "Add New Menu Item"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-full bg-stone-100 p-2 text-stone-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-semibold text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSaveItem} className="space-y-3.5">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1">Category</label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1">Price (₹)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1">
                    Prep ETA (min)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    required
                    value={prepMinutes}
                    onChange={(e) => setPrepMinutes(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1">Dish Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1">
                    Hindi Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={nameHi}
                    onChange={(e) => setNameHi(e.target.value)}
                    placeholder="e.g., पनीर टिक्का"
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1">Description</label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1">
                    Hindi Description (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={descriptionHi}
                    onChange={(e) => setDescriptionHi(e.target.value)}
                    placeholder="हिंदी विवरण..."
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1">Dietary</label>
                  <select
                    value={isVeg ? "veg" : "nonveg"}
                    onChange={(e) => setIsVeg(e.target.value === "veg")}
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
                  >
                    <option value="veg">Vegetarian</option>
                    <option value="nonveg">Non-Vegetarian</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1">Spice Level</label>
                  <select
                    value={spiceLevel}
                    onChange={(e) => setSpiceLevel(e.target.value as MenuItem["spiceLevel"])}
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
                  >
                    <option value="NONE">None</option>
                    <option value="MILD">Mild</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="SPICY">Spicy</option>
                    <option value="EXTRA_SPICY">Extra Spicy</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-stone-600">
                  Image URL or Upload
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="https://... or upload file"
                    className="flex-1 rounded-xl border border-stone-200 px-3 py-2 text-sm"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-xs font-bold text-stone-700 hover:bg-stone-100">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploading ? "..." : "Upload"}</span>
                    <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                  </label>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1">
                    Dietary &amp; Menu Tags
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {COMMON_DIETARY_TAGS.map((tag) => {
                      const active = tagsText
                        .split(",")
                        .some((t) => t.trim().toLowerCase() === tag.toLowerCase());
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => toggleCsvToken(tagsText, setTagsText, tag)}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                            active
                              ? "bg-orange-700 text-white"
                              : "bg-stone-100 text-stone-600 hover:bg-stone-200"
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
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-600 mb-1">
                    Allergens (Quick Select or Custom)
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {COMMON_ALLERGENS.map((al) => {
                      const active = allergensText
                        .split(",")
                        .some((t) => t.trim().toLowerCase() === al.toLowerCase());
                      return (
                        <button
                          key={al}
                          type="button"
                          onClick={() => toggleCsvToken(allergensText, setAllergensText, al)}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                            active
                              ? "bg-amber-700 text-white"
                              : "bg-stone-100 text-stone-600 hover:bg-stone-200"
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
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-orange-700 py-3 text-sm font-bold text-white hover:bg-orange-800 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                <span>{saving ? "Saving..." : editing ? "Save Changes" : "Create Item"}</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
