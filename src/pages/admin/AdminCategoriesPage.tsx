import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Layers,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCategories, useProducts } from '../../hooks/useStoreData';
import { services } from '../../services/registry';
import { ALL_GIFTS_CATEGORY_ID } from '../../config/seedData';
import type { Category } from '../../types';
import { slugify } from '../../utils/format';
import {
  AdminConfirmDialog,
  AdminSheetModal,
  AdminToast,
  AdminToggleSwitch,
  readImageFileAsDataUrl,
} from '../../components/admin/AdminSharedUI';
import { TempStep5CategoryMigrationTest } from '../../components/admin/TempStep5CategoryMigrationTest';

export function AdminCategoriesPage() {
  const { data: categories } = useCategories(true);
  const { data: products } = useProducts({ includeInactive: true });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [imageInput, setImageInput] = useState('');
  const [orderInput, setOrderInput] = useState('1');
  const [activeInput, setActiveInput] = useState(true);
  const [assignedProductIds, setAssignedProductIds] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState<string>('');
  const [toast, setToast] = useState<{ message: string; tone?: 'success' | 'error' } | null>(
    null
  );

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.sortOrder - b.sortOrder),
    [categories]
  );

  function showNotice(message: string, tone: 'success' | 'error' = 'success') {
    setToast({ message, tone });
    window.setTimeout(() => setToast(null), 3500);
  }

  function getCategoryProductCount(catId: string): number {
    if (catId === ALL_GIFTS_CATEGORY_ID) return products.length;
    return products.filter((p) => p.categoryId === catId).length;
  }

  function openNewCategory() {
    setEditing(null);
    setNameInput('');
    setDescriptionInput('');
    setImageInput('');
    setOrderInput(String(sortedCategories.length + 1));
    setActiveInput(true);
    setAssignedProductIds([]);
    setEditorOpen(true);
  }

  function openCategoryEditor(cat: Category) {
    setEditing(cat);
    setNameInput(cat.name);
    setDescriptionInput(cat.description || '');
    setImageInput(cat.imageUrl || '');
    setOrderInput(String(cat.sortOrder));
    setActiveInput(cat.isActive);
    setAssignedProductIds(products.filter((p) => p.categoryId === cat.id).map((p) => p.id));
    setEditorOpen(true);
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const dataUrl = await readImageFileAsDataUrl(file, 480, true);
      setImageInput(dataUrl);
      showNotice('Category image ready! Tap "Save Category" below.');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to upload image.',
        'error'
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleQuickReorder(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= sortedCategories.length) return;
    try {
      const a = sortedCategories[index];
      const b = sortedCategories[target];
      await services.catalog.saveCategory({ ...a, sortOrder: b.sortOrder });
      await services.catalog.saveCategory({ ...b, sortOrder: a.sortOrder });
      await services.adminAuth.logActivity(
        `Reordered category "${a.name}"`,
        'Category Management'
      );
      showNotice('Category order saved.');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to reorder category.',
        'error'
      );
    }
  }

  function toggleProductAssignment(productId: string) {
    setAssignedProductIds((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [...prev, productId]
    );
  }

  async function handleSaveCategory(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const cleanName = nameInput.trim();
    if (!cleanName) {
      showNotice('Please enter a category name.', 'error');
      return;
    }

    setSaving(true);
    try {
      const isCreating = !editing;
      const latestCategories = await services.catalog.getCategories(true);

      const duplicate = latestCategories.some(
        (c) =>
          c.id !== editing?.id &&
          c.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (duplicate) {
        showNotice(`Category "${cleanName}" already exists.`, 'error');
        setSaving(false);
        return;
      }

      const baseSlug = slugify(cleanName) || `category-${Date.now().toString(36)}`;
      const uniqueSlug = isCreating
        ? latestCategories.some((c) => c.slug === baseSlug)
          ? `${baseSlug}-${Date.now().toString(36).slice(-3)}`
          : baseSlug
        : editing.slug;

      const parsedOrder = Math.max(
        1,
        Number(orderInput) || (isCreating ? latestCategories.length + 1 : editing.sortOrder)
      );

      const categoryPayload: Category = isCreating
        ? {
            id: `cat-${uniqueSlug}-${Date.now().toString(36).slice(-4)}`,
            slug: uniqueSlug,
            name: cleanName,
            description:
              descriptionInput.trim() ||
              `Explore personalized ${cleanName} gifts on GiftKart.`,
            imageUrl: imageInput.trim() || undefined,
            sortOrder: parsedOrder,
            isActive: activeInput,
            subcategories: [],
          }
        : {
            ...editing,
            name: cleanName,
            description: descriptionInput.trim() || editing.description,
            imageUrl: imageInput.trim() || editing.imageUrl,
            sortOrder: parsedOrder,
            isActive: editing.id === ALL_GIFTS_CATEGORY_ID ? true : activeInput,
          };

      const savedCategory = await services.catalog.saveCategory(categoryPayload);

      if (savedCategory.id !== ALL_GIFTS_CATEGORY_ID && assignedProductIds.length > 0) {
        await services.catalog.assignProductsToCategory(
          savedCategory.id,
          assignedProductIds
        );
      }

      await services.adminAuth.logActivity(
        isCreating
          ? `Added category "${cleanName}"`
          : `Updated category "${cleanName}"`,
        'Category Management'
      );
      setEditorOpen(false);
      setEditing(null);
      showNotice(
        isCreating
          ? `New category "${cleanName}" added to storefront & product list!`
          : `"${cleanName}" updated successfully!`
      );
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Could not save category.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleCategoryActive(cat: Category, nextActive: boolean) {
    if (cat.id === ALL_GIFTS_CATEGORY_ID) return;
    try {
      await services.catalog.saveCategory({ ...cat, isActive: nextActive });
      await services.adminAuth.logActivity(
        `${nextActive ? 'Activated' : 'Hidden'} category "${cat.name}"`,
        'Category Management'
      );
      showNotice(
        nextActive
          ? `"${cat.name}" is now visible on the storefront.`
          : `"${cat.name}" is now hidden from customers.`
      );
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to update category status.',
        'error'
      );
    }
  }

  function openDeletePrompt(cat: Category) {
    const fallback = sortedCategories.find(
      (c) => c.id !== cat.id && c.id !== ALL_GIFTS_CATEGORY_ID
    );
    setReassignTargetId(fallback?.id ?? ALL_GIFTS_CATEGORY_ID);
    setDeleteTarget(cat);
  }

  async function confirmDeleteCategory() {
    if (!deleteTarget) return;
    try {
      const linkedCount = getCategoryProductCount(deleteTarget.id);
      await services.catalog.deleteCategory(
        deleteTarget.id,
        linkedCount > 0 ? reassignTargetId : undefined
      );
      await services.adminAuth.logActivity(
        `Deleted category "${deleteTarget.name}"`,
        'Category Management'
      );
      if (editing?.id === deleteTarget.id) {
        setEditorOpen(false);
        setEditing(null);
      }
      const deletedName = deleteTarget.name;
      setDeleteTarget(null);
      showNotice(
        linkedCount > 0
          ? `"${deletedName}" deleted and ${linkedCount} linked product${linkedCount === 1 ? '' : 's'} safely reassigned.`
          : `Category "${deletedName}" removed.`
      );
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to delete category.',
        'error'
      );
    }
  }

  const isAllGifts = editing?.id === ALL_GIFTS_CATEGORY_ID;
  const deleteLinkedCount = deleteTarget ? getCategoryProductCount(deleteTarget.id) : 0;
  const reassignOptions = useMemo(
    () =>
      sortedCategories.filter(
        (c) => c.id !== deleteTarget?.id && c.id !== ALL_GIFTS_CATEGORY_ID
      ),
    [sortedCategories, deleteTarget?.id]
  );

  return (
    <div className="space-y-3 pb-4">
      <AdminToast
        message={toast?.message ?? null}
        tone={toast?.tone}
        onClose={() => setToast(null)}
      />

      <TempStep5CategoryMigrationTest />

      <div className="flex items-center justify-between gap-2 px-0.5">
        <p className="text-[12px] font-bold text-[#4A5C56]">
          {sortedCategories.length} Storefront Categories
        </p>
        <button
          type="button"
          onClick={openNewCategory}
          className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-[#087A55] px-3.5 text-[11.5px] font-extrabold text-white shadow-xs transition-all hover:bg-[#075B43] active:scale-95"
        >
          <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
          <span>Add Category</span>
        </button>
      </div>

      {/* Desktop Categories Table (>= 768px) */}
      <div className="hidden overflow-hidden rounded-2xl border border-[#E1EAE5] bg-white shadow-[0_8px_22px_-16px_rgba(8,122,85,0.2)] md:block">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#EDF3F0] bg-[#F8FBFA] text-[12px] font-bold text-[#4A5C56]">
                <th className="px-5 py-3.5">Category</th>
                <th className="px-4 py-3.5">Order</th>
                <th className="px-4 py-3.5">Products</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF3F0]">
              {sortedCategories.map((cat, idx) => {
                const count = getCategoryProductCount(cat.id);
                return (
                  <tr key={cat.id} className="transition-colors hover:bg-[#F8FBFA]">
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => openCategoryEditor(cat)}
                        className="flex cursor-pointer items-center gap-3 text-left"
                      >
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E1EAE5] bg-[#F5F8F7]">
                          {cat.imageUrl ? (
                            <img
                              src={cat.imageUrl}
                              alt={cat.name}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-contain p-1"
                            />
                          ) : (
                            <Layers className="h-4.5 w-4.5 text-[#087A55]" />
                          )}
                        </div>
                        <span className="font-extrabold text-[#172B25] hover:text-[#087A55]">
                          {cat.name}
                        </span>
                      </button>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs font-bold text-[#4A5C56]">
                      #{cat.sortOrder}
                    </td>
                    <td className="px-4 py-3.5 font-bold tabular-nums text-[#172B25]">
                      {count} {count === 1 ? 'product' : 'products'}
                    </td>
                    <td className="px-4 py-3.5">
                      {cat.id !== ALL_GIFTS_CATEGORY_ID ? (
                        <div className="flex items-center gap-2.5">
                          <AdminToggleSwitch
                            checked={cat.isActive}
                            onChange={(next) => void handleToggleCategoryActive(cat, next)}
                            label={`Toggle ${cat.name} active status`}
                          />
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              cat.isActive
                                ? 'bg-[#E8F7F0] text-[#075B43]'
                                : 'bg-[#F0F6F3] text-[#71817A]'
                            }`}
                          >
                            {cat.isActive ? 'Visible' : 'Hidden'}
                          </span>
                        </div>
                      ) : (
                        <span className="rounded-full bg-[#E8F7F0] px-2.5 py-0.5 text-[11px] font-bold text-[#075B43]">
                          Always Visible
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => void handleQuickReorder(idx, -1)}
                          aria-label={`Move ${cat.name} up`}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E1EAE5] bg-[#F5F8F7] text-[#087A55] hover:bg-[#E8F7F0] disabled:opacity-35"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === sortedCategories.length - 1}
                          onClick={() => void handleQuickReorder(idx, 1)}
                          aria-label={`Move ${cat.name} down`}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E1EAE5] bg-[#F5F8F7] text-[#087A55] hover:bg-[#E8F7F0] disabled:opacity-35"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openCategoryEditor(cat)}
                          className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-[#CBE4D8] bg-[#E8F7F0] px-3 text-xs font-bold text-[#087A55] transition-colors hover:bg-[#087A55] hover:text-white"
                        >
                          Edit
                        </button>
                        {cat.id !== ALL_GIFTS_CATEGORY_ID && (
                          <button
                            type="button"
                            onClick={() => openDeletePrompt(cat)}
                            aria-label={`Delete ${cat.name}`}
                            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#BA1A1A] hover:bg-[#FEE2E2]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Categories List (< 768px — Preserved) */}
      <div className="space-y-2 md:hidden">
        {sortedCategories.map((cat, idx) => {
          const count = getCategoryProductCount(cat.id);
          return (
            <div
              key={cat.id}
              className="flex items-center justify-between gap-2 rounded-2xl border border-[#E1EAE5] bg-white px-2.5 py-2 shadow-[0_6px_16px_-14px_rgba(8,122,85,0.2)]"
            >
              <button
                type="button"
                onClick={() => openCategoryEditor(cat)}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E1EAE5] bg-[#F5F8F7]">
                  {cat.imageUrl ? (
                    <img
                      src={cat.imageUrl}
                      alt={cat.name}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-contain p-0.5"
                    />
                  ) : (
                    <Layers className="h-4 w-4 text-[#087A55]" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[13px] font-extrabold text-[#172B25]">
                      {cat.name}
                    </span>
                    {!cat.isActive && (
                      <span className="shrink-0 rounded-full bg-[#F0F6F3] px-1.5 py-0.5 text-[9px] font-bold text-[#71817A]">
                        Hidden
                      </span>
                    )}
                  </div>
                  <p className="text-[10.5px] font-medium text-[#71817A]">
                    #{cat.sortOrder} · {count} {count === 1 ? 'product' : 'products'}
                  </p>
                </div>
              </button>

              <div className="flex shrink-0 items-center gap-1">
                {cat.id !== ALL_GIFTS_CATEGORY_ID && (
                  <div className="mr-0.5">
                    <AdminToggleSwitch
                      checked={cat.isActive}
                      onChange={(next) => void handleToggleCategoryActive(cat, next)}
                      label={`Toggle ${cat.name} active status`}
                    />
                  </div>
                )}
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => void handleQuickReorder(idx, -1)}
                  aria-label={`Move ${cat.name} up`}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#E1EAE5] bg-[#F5F8F7] text-[#087A55] hover:bg-[#E8F7F0] disabled:opacity-35"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === sortedCategories.length - 1}
                  onClick={() => void handleQuickReorder(idx, 1)}
                  aria-label={`Move ${cat.name} down`}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#E1EAE5] bg-[#F5F8F7] text-[#087A55] hover:bg-[#E8F7F0] disabled:opacity-35"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                {cat.id !== ALL_GIFTS_CATEGORY_ID && (
                  <button
                    type="button"
                    onClick={() => openDeletePrompt(cat)}
                    aria-label={`Delete ${cat.name}`}
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#BA1A1A] hover:bg-[#FEE2E2]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add / Edit Category Sheet */}
      <AdminSheetModal
        open={editorOpen}
        title={editing ? 'Edit Category' : 'Add New Category'}
        subtitle={
          editing
            ? editing.name
            : 'Appears live across mobile, desktop & product forms'
        }
        onClose={() => {
          setEditorOpen(false);
          setEditing(null);
        }}
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setEditorOpen(false);
                setEditing(null);
              }}
              className="h-10 flex-1 cursor-pointer rounded-xl border border-[#E1EAE5] bg-white text-xs font-bold text-[#4A5C56] hover:bg-[#F5F8F7]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || uploading}
              onClick={() => void handleSaveCategory()}
              className="flex h-10 flex-[1.5] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#087A55] text-xs font-extrabold text-white shadow-sm hover:bg-[#075B43] disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>
                {saving
                  ? 'Saving...'
                  : editing
                  ? 'Save Category'
                  : 'Create Category'}
              </span>
            </button>
          </div>
        }
      >
        <form onSubmit={handleSaveCategory} noValidate className="space-y-3">
          {/* Category Image */}
          <div>
            <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
              Category Image / Icon
            </label>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-[#A7D4BF] bg-[#F5F8F7]"
              >
                {imageInput ? (
                  <img
                    src={imageInput}
                    alt={nameInput || 'Category preview'}
                    className="h-full w-full object-contain p-1"
                  />
                ) : (
                  <Layers className="h-5 w-5 text-[#71817A]" />
                )}
              </button>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-8 w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-[#CBE4D8] bg-[#E8F7F0] px-3 text-[11.5px] font-bold text-[#087A55]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>
                    {uploading
                      ? 'Compressing...'
                      : imageInput
                      ? 'Change Image'
                      : 'Upload Image'}
                  </span>
                </button>
                <input
                  type="text"
                  value={imageInput.startsWith('data:') ? '' : imageInput}
                  onChange={(e) => setImageInput(e.target.value)}
                  placeholder="Or paste image URL..."
                  className="h-8 w-full rounded-lg border border-[#E1EAE5] bg-[#F5F8F7] px-2.5 text-[11.5px] text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-2">
              <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                Category Name *
              </label>
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="e.g. Chocolate Hampers"
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-[13px] font-medium text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                Order
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={999}
                value={orderInput}
                onChange={(e) => setOrderInput(e.target.value)}
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-[13px] font-medium text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
              Short Description (Optional)
            </label>
            <input
              type="text"
              value={descriptionInput}
              onChange={(e) => setDescriptionInput(e.target.value)}
              placeholder="Brief subtitle for this gift category"
              className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-xs text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
            />
          </div>

          {!isAllGifts && (
            <div className="flex items-center justify-between rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 py-2.5">
              <span className="text-xs font-bold text-[#172B25]">
                Visible on Storefront
              </span>
              <AdminToggleSwitch
                checked={activeInput}
                onChange={setActiveInput}
                label="Toggle category visibility"
              />
            </div>
          )}

          {/* Assign Products to Category */}
          {!isAllGifts && (
            <div className="rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] p-3">
              <p className="text-xs font-extrabold text-[#172B25]">
                Assign Products to {nameInput.trim() || 'This Category'}
              </p>
              {products.length === 0 ? (
                <p className="mt-1 text-[11.5px] text-[#71817A]">
                  No products added yet. You can assign products later when adding items.
                </p>
              ) : (
                <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto pr-1">
                  {products.map((p) => {
                    const checked = assignedProductIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => toggleProductAssignment(p.id)}
                        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition-colors ${
                          checked
                            ? 'border-[#087A55] bg-white font-bold text-[#087A55]'
                            : 'border-[#E1EAE5] bg-white/80 font-medium text-[#4A5C56]'
                        }`}
                      >
                        <span className="truncate">{p.name}</span>
                        <span
                          className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border ${
                            checked
                              ? 'border-[#087A55] bg-[#087A55] text-white'
                              : 'border-[#CBE4D8] bg-white'
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </form>
      </AdminSheetModal>

      <AdminConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Category?"
        message={
          deleteLinkedCount > 0
            ? `"${deleteTarget?.name ?? ''}" currently has ${deleteLinkedCount} linked ${deleteLinkedCount === 1 ? 'product' : 'products'}. Choose a destination category below so no products are lost.`
            : `"${deleteTarget?.name ?? ''}" will be removed from both desktop and mobile storefronts.`
        }
        confirmLabel={deleteLinkedCount > 0 ? 'Reassign & Delete' : 'Delete'}
        danger
        onConfirm={() => void confirmDeleteCategory()}
        onCancel={() => setDeleteTarget(null)}
      >
        {deleteLinkedCount > 0 && (
          <div className="rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] p-3">
            <label
              htmlFor="reassign-category-select"
              className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]"
            >
              Move {deleteLinkedCount}{' '}
              {deleteLinkedCount === 1 ? 'product' : 'products'} to:
            </label>
            <select
              id="reassign-category-select"
              value={reassignTargetId}
              onChange={(e) => setReassignTargetId(e.target.value)}
              className="h-9 w-full rounded-lg border border-[#E1EAE5] bg-white px-2.5 text-xs font-semibold text-[#172B25] focus:border-[#087A55] focus:outline-none"
            >
              {reassignOptions.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                  {!cat.isActive ? ' (Hidden)' : ''}
                </option>
              ))}
              {reassignOptions.length === 0 && (
                <option value={ALL_GIFTS_CATEGORY_ID}>All Gifts</option>
              )}
            </select>
          </div>
        )}
      </AdminConfirmDialog>
    </div>
  );
}
