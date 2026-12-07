import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  ImagePlus,
  Images,
  Package,
  Plus,
  Save,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCategories, useProducts } from '../../hooks/useStoreData';
import { services } from '../../services/registry';
import { ALL_GIFTS_CATEGORY_ID } from '../../config/seedData';
import { formatInr, slugify } from '../../utils/format';
import type { Product } from '../../types';
import {
  AdminConfirmDialog,
  AdminEmptyState,
  AdminSheetModal,
  AdminToast,
  AdminToggleSwitch,
  readImageFileAsDataUrl,
} from '../../components/admin/AdminSharedUI';

const MAX_PRODUCT_IMAGES = 6;
const LEGACY_DEFAULT_PERSONALIZATION_PROMPT = 'Enter custom name or message to print';

type AvailabilityFilter = 'ALL' | 'AVAILABLE' | 'UNAVAILABLE';

function normalizeBestForCustomization(raw?: string): string {
  const cleaned = (raw ?? '').trim();
  if (!cleaned || cleaned === LEGACY_DEFAULT_PERSONALIZATION_PROMPT) return '';
  return cleaned;
}

interface ProductDraft {
  id: string;
  sku: string;
  name: string;
  description: string;
  priceInr: string;
  compareAtPriceInr: string;
  categoryId: string;
  images: string[];
  imageUrlInput: string;
  isAvailable: boolean;
  bestForCustomization: string;
  whatsappCustomizationAvailable: boolean;
}

function createEmptyProductDraft(defaultCategoryId: string): ProductDraft {
  return {
    id: '',
    sku: '',
    name: '',
    description: '',
    priceInr: '',
    compareAtPriceInr: '',
    categoryId: defaultCategoryId,
    images: [],
    imageUrlInput: '',
    isAvailable: true,
    bestForCustomization: '',
    whatsappCustomizationAvailable: true,
  };
}

function isValidImageSource(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  return (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('/') ||
    /^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,/i.test(trimmed)
  );
}

function isProductAvailable(product: Product): boolean {
  return (
    product.isActive &&
    product.availability !== 'OUT_OF_STOCK' &&
    product.stockCount > 0
  );
}

export function AdminProductsPage() {
  const { data: categories } = useCategories(true);
  const { data: products } = useProducts({ includeInactive: true });
  const [searchParams, setSearchParams] = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const assignableCategories = useMemo(
    () => categories.filter((c) => c.id !== ALL_GIFTS_CATEGORY_ID),
    [categories]
  );

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>('ALL');
  const [visibleCount, setVisibleCount] = useState(20);
  const [filterOpen, setFilterOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState<ProductDraft>(() =>
    createEmptyProductDraft('cat-photo-frame')
  );
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [toast, setToast] = useState<{ message: string; tone?: 'success' | 'error' } | null>(
    null
  );

  useEffect(() => {
    setVisibleCount(20);
  }, [search, categoryFilter, availabilityFilter]);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setDraft(
        createEmptyProductDraft(assignableCategories[0]?.id || 'cat-photo-frame')
      );
      setEditorOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, assignableCategories]);

  function showNotice(message: string, tone: 'success' | 'error' = 'success') {
    setToast({ message, tone });
    window.setTimeout(() => setToast(null), 3500);
  }

  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [categories]);

  const availabilityCounts = useMemo(() => {
    const available = products.filter(isProductAvailable).length;
    return {
      ALL: products.length,
      AVAILABLE: available,
      UNAVAILABLE: products.length - available,
    };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (
        categoryFilter !== 'ALL' &&
        categoryFilter !== ALL_GIFTS_CATEGORY_ID &&
        p.categoryId !== categoryFilter
      ) {
        return false;
      }
      const avail = isProductAvailable(p);
      if (availabilityFilter === 'AVAILABLE' && !avail) return false;
      if (availabilityFilter === 'UNAVAILABLE' && avail) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        (categoryMap.get(p.categoryId) ?? '').toLowerCase().includes(q)
      );
    });
  }, [products, categoryFilter, availabilityFilter, search, categoryMap]);

  function openAddProduct() {
    setDraft(createEmptyProductDraft(assignableCategories[0]?.id || 'cat-photo-frame'));
    setEditorOpen(true);
  }

  function openEditProduct(product: Product) {
    const available = isProductAvailable(product);
    const existingImages = Array.isArray(product.images)
      ? product.images
          .map((img) => (typeof img === 'string' ? img.trim() : ''))
          .filter(Boolean)
          .slice(0, MAX_PRODUCT_IMAGES)
      : [];
    setDraft({
      id: product.id,
      sku: product.sku || '',
      name: product.name,
      description: product.description || product.shortDescription || '',
      priceInr: String(product.priceInr),
      compareAtPriceInr: product.compareAtPriceInr ? String(product.compareAtPriceInr) : '',
      categoryId: product.categoryId,
      images: existingImages,
      imageUrlInput: '',
      isAvailable: available,
      bestForCustomization: normalizeBestForCustomization(product.personalizationPrompt),
      whatsappCustomizationAvailable: Boolean(
        product.supportsPersonalization || product.supportsPhotoUpload
      ),
    });
    setEditorOpen(true);
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const selectedFiles = Array.from(e.target.files ?? []);
    if (selectedFiles.length === 0) return;

    const remainingSlots = MAX_PRODUCT_IMAGES - draft.images.length;
    if (remainingSlots <= 0) {
      showNotice(
        `Maximum ${MAX_PRODUCT_IMAGES} photos allowed per product. Remove one to add more.`,
        'error'
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const filesToProcess = selectedFiles.slice(0, remainingSlots);
    const skippedCount = selectedFiles.length - filesToProcess.length;

    setUploading(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of filesToProcess) {
        const dataUrl = await readImageFileAsDataUrl(file, 820, false);
        if (dataUrl) {
          uploadedUrls.push(dataUrl);
        }
      }

      if (uploadedUrls.length > 0) {
        setDraft((prev) => {
          const merged = [...prev.images];
          for (const url of uploadedUrls) {
            if (merged.length < MAX_PRODUCT_IMAGES && !merged.includes(url)) {
              merged.push(url);
            }
          }
          return { ...prev, images: merged };
        });

        const addedLabel =
          uploadedUrls.length === 1
            ? '1 photo added!'
            : `${uploadedUrls.length} photos added!`;
        showNotice(
          skippedCount > 0
            ? `${addedLabel} (${skippedCount} skipped — max ${MAX_PRODUCT_IMAGES} photos).`
            : `${addedLabel} Tap Save Product to publish live.`
        );
      }
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to upload product photos.',
        'error'
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function handleAddImageUrl() {
    const cleanUrl = draft.imageUrlInput.trim();
    if (!cleanUrl) return;
    if (!isValidImageSource(cleanUrl)) {
      showNotice('Please enter a valid image URL (https://... or /assets/...).', 'error');
      return;
    }
    if (draft.images.length >= MAX_PRODUCT_IMAGES) {
      showNotice(`Maximum ${MAX_PRODUCT_IMAGES} photos allowed per product.`, 'error');
      return;
    }
    if (draft.images.includes(cleanUrl)) {
      showNotice('This photo is already in the gallery.', 'error');
      return;
    }
    setDraft((prev) => ({
      ...prev,
      images: [...prev.images, cleanUrl],
      imageUrlInput: '',
    }));
    showNotice('Photo URL added to gallery.');
  }

  function handleRemoveImage(index: number) {
    setDraft((prev) => ({
      ...prev,
      images: prev.images.filter((_, idx) => idx !== index),
    }));
  }

  function handleSetMainImage(index: number) {
    if (index <= 0) return;
    setDraft((prev) => {
      if (index >= prev.images.length) return prev;
      const next = [...prev.images];
      const [chosen] = next.splice(index, 1);
      next.unshift(chosen);
      return { ...prev, images: next };
    });
    showNotice('Main cover photo updated.');
  }

  function handleMoveImage(index: number, direction: -1 | 1) {
    setDraft((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.images.length) return prev;
      const next = [...prev.images];
      const temp = next[index];
      next[index] = next[target];
      next[target] = temp;
      return { ...prev, images: next };
    });
  }

  async function handleQuickAvailabilityToggle(product: Product, nextAvailable: boolean) {
    try {
      await services.catalog.saveProduct({
        ...product,
        isActive: true,
        availability: nextAvailable ? 'IN_STOCK' : 'OUT_OF_STOCK',
        stockCount: nextAvailable
          ? product.stockCount > 0
            ? product.stockCount
            : 99
          : 0,
      });
      await services.adminAuth.logActivity(
        `Marked "${product.name}" as ${nextAvailable ? 'Available' : 'Unavailable'}`,
        'Products Management'
      );
      showNotice(
        nextAvailable
          ? `"${product.name}" is now Available.`
          : `"${product.name}" marked Unavailable.`
      );
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to update availability.',
        'error'
      );
    }
  }

  async function handleSaveProduct(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const cleanName = draft.name.trim();
    const price = Number(draft.priceInr);
    const compareAt = draft.compareAtPriceInr.trim()
      ? Number(draft.compareAtPriceInr)
      : undefined;

    if (!cleanName) {
      showNotice('Please enter a product name.', 'error');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      showNotice('Please enter a valid price in ₹.', 'error');
      return;
    }

    const finalImages = [...draft.images];
    const pendingUrl = draft.imageUrlInput.trim();
    if (
      pendingUrl &&
      isValidImageSource(pendingUrl) &&
      finalImages.length < MAX_PRODUCT_IMAGES &&
      !finalImages.includes(pendingUrl)
    ) {
      finalImages.push(pendingUrl);
    }

    setSaving(true);
    try {
      const existing = draft.id ? products.find((p) => p.id === draft.id) : undefined;
      const productId = existing?.id || `prod-${Date.now()}`;
      const productSlug =
        existing?.slug || `${slugify(cleanName)}-${Date.now().toString(36).slice(-4)}`;
      const manualCode = draft.sku.trim();
      const sku =
        manualCode ||
        existing?.sku ||
        `GK-${cleanName.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'GIFT'}-${Date.now().toString().slice(-3)}`;

      const duplicateSkuOwner = products.find(
        (p) => p.id !== productId && p.sku.trim().toLowerCase() === sku.toLowerCase()
      );
      if (duplicateSkuOwner) {
        showNotice(
          `Product Code "${sku}" is already used by "${duplicateSkuOwner.name}". Please enter a unique Product Code.`,
          'error'
        );
        return;
      }

      const nextCategoryId =
        draft.categoryId || assignableCategories[0]?.id || 'cat-photo-frame';
      const nextSubcategoryId =
        existing && existing.categoryId === nextCategoryId
          ? existing.subcategoryId
          : undefined;

      const desc = draft.description.trim();
      const shortDesc =
        desc.length > 120 ? `${desc.slice(0, 117)}...` : desc || cleanName;
      const cleanBestForCustomization = draft.bestForCustomization.trim();

      await services.catalog.saveProduct({
        id: productId,
        slug: productSlug,
        sku,
        name: cleanName,
        shortDescription: shortDesc,
        description: desc || cleanName,
        priceInr: Math.round(price),
        compareAtPriceInr:
          compareAt && Number.isFinite(compareAt) && compareAt > price
            ? Math.round(compareAt)
            : undefined,
        categoryId: nextCategoryId,
        subcategoryId: nextSubcategoryId,
        occasionTags: existing?.occasionTags ?? ['Birthday', 'Special Occasion'],
        images: finalImages
          .filter((u) => u.trim().length > 0)
          .slice(0, MAX_PRODUCT_IMAGES),
        variants: existing?.variants ?? [],
        stockCount: draft.isAvailable
          ? existing?.stockCount && existing.stockCount > 0
            ? existing.stockCount
            : 99
          : 0,
        availability: draft.isAvailable ? 'IN_STOCK' : 'OUT_OF_STOCK',
        isBestSeller: existing?.isBestSeller ?? false,
        isFeatured: existing?.isFeatured ?? true,
        isActive: true,
        supportsPersonalization: draft.whatsappCustomizationAvailable,
        supportsPhotoUpload: draft.whatsappCustomizationAvailable,
        personalizationPrompt: cleanBestForCustomization || undefined,
        createdAt: existing?.createdAt,
      });

      await services.adminAuth.logActivity(
        existing
          ? `Updated product "${cleanName}" (${finalImages.length} photo${finalImages.length === 1 ? '' : 's'})`
          : `Added product "${cleanName}" (${finalImages.length} photo${finalImages.length === 1 ? '' : 's'})`,
        'Products Management'
      );
      setEditorOpen(false);
      showNotice(
        existing
          ? 'Product & gallery updated live!'
          : 'Product added & published to store!'
      );
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Could not save product.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteProduct() {
    if (!deleteTarget) return;
    try {
      await services.catalog.deleteProduct(deleteTarget.id);
      await services.adminAuth.logActivity(
        `Deleted product "${deleteTarget.name}"`,
        'Products Management'
      );
      setDeleteTarget(null);
      showNotice('Product deleted.');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Unable to delete product.',
        'error'
      );
    }
  }

  return (
    <div className="space-y-3 pb-4">
      <AdminToast
        message={toast?.message ?? null}
        tone={toast?.tone}
        onClose={() => setToast(null)}
      />

      {/* Search + Category Filter + Add Row */}
      <div className="flex items-center gap-1.5">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#087A55]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products, SKU..."
            className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-white pl-9 pr-3 text-xs font-semibold text-[#172B25] placeholder:text-[#71817A] shadow-[0_6px_16px_-14px_rgba(8,122,85,0.2)] focus:border-[#087A55] focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => setFilterOpen((prev) => !prev)}
          aria-label="Filter by category"
          className={`flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors ${
            categoryFilter !== 'ALL' || filterOpen
              ? 'border-[#087A55] bg-[#087A55] text-white'
              : 'border-[#E1EAE5] bg-white text-[#087A55] hover:bg-[#E8F7F0]'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={openAddProduct}
          className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-[#087A55] px-3 text-xs font-extrabold text-white shadow-xs transition-all hover:bg-[#075B43] active:scale-95"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" />
          <span>Add</span>
        </button>
      </div>

      {/* Availability Status Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { key: 'ALL', label: `All (${availabilityCounts.ALL})` },
            { key: 'AVAILABLE', label: `Available (${availabilityCounts.AVAILABLE})` },
            { key: 'UNAVAILABLE', label: `Unavailable (${availabilityCounts.UNAVAILABLE})` },
          ] as { key: AvailabilityFilter; label: string }[]
        ).map((tab) => {
          const active = availabilityFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setAvailabilityFilter(tab.key)}
              className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold transition-all ${
                active
                  ? 'bg-[#087A55] text-white shadow-xs'
                  : 'border border-[#E1EAE5] bg-white text-[#4A5C56] hover:border-[#087A55]/45'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Collapsible Category Filter Pills */}
      {filterOpen && (
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('ALL')}
            className={`shrink-0 cursor-pointer rounded-full px-3 py-1 text-[11.5px] font-bold transition-colors ${
              categoryFilter === 'ALL'
                ? 'bg-[#087A55] text-white'
                : 'border border-[#E1EAE5] bg-white text-[#4A5C56]'
            }`}
          >
            All Categories ({products.length})
          </button>
          {assignableCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`shrink-0 cursor-pointer rounded-full px-3 py-1 text-[11.5px] font-bold transition-colors ${
                categoryFilter === cat.id
                  ? 'bg-[#087A55] text-white'
                  : 'border border-[#E1EAE5] bg-white text-[#4A5C56]'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      )}

      {/* Product List */}
      {filteredProducts.length === 0 ? (
        <AdminEmptyState
          icon={<Package className="h-5 w-5" />}
          title="No products found."
          description={
            products.length === 0
              ? 'Add your first GiftKart product to publish it live on the storefront.'
              : 'Try clearing your search or switching category/availability filters.'
          }
        />
      ) : (
        <>
          {/* Desktop Data Table (>= 768px) */}
          <div className="hidden overflow-hidden rounded-2xl border border-[#E1EAE5] bg-white shadow-[0_8px_22px_-16px_rgba(8,122,85,0.2)] md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#EDF3F0] bg-[#F8FBFA] text-[12px] font-bold text-[#4A5C56]">
                    <th className="px-5 py-3.5">Product</th>
                    <th className="px-4 py-3.5">Category</th>
                    <th className="px-4 py-3.5 text-right">Price</th>
                    <th className="px-4 py-3.5">Availability</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF3F0]">
                  {filteredProducts.slice(0, visibleCount).map((product) => {
                    const isAvailable = isProductAvailable(product);
                    return (
                      <tr key={product.id} className="transition-colors hover:bg-[#F8FBFA]">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E1EAE5] bg-[#F5F8F7]">
                              {product.images[0] ? (
                                <img
                                  src={product.images[0]}
                                  alt={product.name}
                                  loading="lazy"
                                  decoding="async"
                                  className="h-full w-full max-h-full max-w-full object-contain object-center"
                                />
                              ) : (
                                <Package className="h-5 w-5 text-[#71817A]" />
                              )}
                              {product.images.length > 1 && (
                                <span className="absolute bottom-0.5 right-0.5 inline-flex items-center gap-0.5 rounded bg-[#172B25]/85 px-1 py-0.5 text-[8.5px] font-extrabold leading-none tabular-nums text-white">
                                  <Images className="h-2.5 w-2.5" />
                                  {product.images.length}
                                </span>
                              )}
                            </div>
                            <div className="min-w-0 max-w-[280px]">
                              <p className="truncate font-extrabold text-[#172B25]">
                                {product.name}
                              </p>
                              {product.sku && (
                                <p className="mt-0.5 font-mono text-[11px] font-semibold text-[#71817A]">
                                  SKU: {product.sku}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-[#4A5C56]">
                          {categoryMap.get(product.categoryId) || 'Uncategorized'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right font-extrabold tabular-nums text-[#087A55]">
                          {formatInr(product.priceInr)}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <AdminToggleSwitch
                              checked={isAvailable}
                              onChange={(next) =>
                                void handleQuickAvailabilityToggle(product, next)
                              }
                              label={`Toggle availability for ${product.name}`}
                            />
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                isAvailable
                                  ? 'bg-[#E8F7F0] text-[#075B43]'
                                  : 'bg-[#F0F6F3] text-[#71817A]'
                              }`}
                            >
                              {isAvailable ? 'Available' : 'Unavailable'}
                            </span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditProduct(product)}
                              aria-label={`Edit ${product.name}`}
                              className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg border border-[#CBE4D8] bg-[#E8F7F0] px-3 text-xs font-bold text-[#087A55] transition-colors hover:bg-[#087A55] hover:text-white"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(product)}
                              aria-label={`Delete ${product.name}`}
                              className="flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#BA1A1A] transition-colors hover:bg-[#FEE2E2]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Compact Product Cards (< 768px — Preserved) */}
          <div className="space-y-2 md:hidden">
            {filteredProducts.slice(0, visibleCount).map((product) => {
              const isAvailable = isProductAvailable(product);
              return (
                <div
                  key={product.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-[#E1EAE5] bg-white p-2.5 shadow-[0_6px_16px_-14px_rgba(8,122,85,0.2)]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E1EAE5] bg-[#F5F8F7]">
                      {product.images[0] ? (
                        <img
                          src={product.images[0]}
                          alt={product.name}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full max-h-full max-w-full object-contain object-center"
                        />
                      ) : (
                        <Package className="h-4.5 w-4.5 text-[#71817A]" />
                      )}
                      {product.images.length > 1 && (
                        <span className="absolute bottom-0.5 right-0.5 inline-flex items-center gap-0.5 rounded-md bg-[#172B25]/85 px-1 py-0.5 text-[8.5px] font-extrabold leading-none tabular-nums text-white">
                          <Images className="h-2.5 w-2.5" />
                          {product.images.length}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-extrabold text-[#172B25]">
                        {product.name}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1">
                        <span className="text-[12.5px] font-extrabold tabular-nums text-[#087A55]">
                          {formatInr(product.priceInr)}
                        </span>
                        <span className="truncate text-[10.5px] font-medium text-[#4A5C56]">
                          · {categoryMap.get(product.categoryId) || 'Uncategorized'}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                            isAvailable
                              ? 'bg-[#E8F7F0] text-[#075B43]'
                              : 'bg-[#F0F6F3] text-[#71817A]'
                          }`}
                        >
                          {isAvailable ? 'Available' : 'Unavailable'}
                        </span>
                        {product.sku && (
                          <span className="inline-block rounded-full bg-[#F5F8F7] px-2 py-0.5 font-mono text-[9.5px] font-bold text-[#4A5C56]">
                            {product.sku}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <AdminToggleSwitch
                      checked={isAvailable}
                      onChange={(next) => void handleQuickAvailabilityToggle(product, next)}
                      label={`Toggle availability for ${product.name}`}
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditProduct(product)}
                        aria-label={`Edit ${product.name}`}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#CBE4D8] bg-[#E8F7F0] text-[#087A55] hover:bg-[#087A55] hover:text-white"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(product)}
                        aria-label={`Delete ${product.name}`}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#BA1A1A] hover:bg-[#FEE2E2]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {filteredProducts.length > visibleCount && (
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + 20)}
              className="flex h-10 w-full cursor-pointer items-center justify-center rounded-2xl border border-[#E1EAE5] bg-white text-xs font-extrabold text-[#087A55] transition-colors hover:bg-[#E8F7F0]"
            >
              Load More Products ({filteredProducts.length - visibleCount} remaining)
            </button>
          )}
        </>
      )}

      {/* Sticky-Footer Add / Edit Product Sheet */}
      <AdminSheetModal
        open={editorOpen}
        title={draft.id ? 'Edit Product' : 'Add New Product'}
        subtitle="Changes publish live to the GiftKart store"
        onClose={() => setEditorOpen(false)}
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="h-10 flex-1 cursor-pointer rounded-xl border border-[#E1EAE5] bg-white text-xs font-bold text-[#4A5C56] hover:bg-[#F5F8F7]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || uploading}
              onClick={() => void handleSaveProduct()}
              className="flex h-10 flex-[1.5] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#087A55] text-xs font-extrabold text-white shadow-sm hover:bg-[#075B43] disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving...' : 'Save Product'}</span>
            </button>
          </div>
        }
      >
        <form onSubmit={handleSaveProduct} noValidate className="space-y-3">
          {/* Multi-Photo Product Gallery (Up to 6 Photos) */}
          <div className="rounded-2xl border border-[#E1EAE5] bg-[#F5F8F7] p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[11.5px] font-extrabold text-[#172B25]">
                <Images className="h-3.5 w-3.5 text-[#087A55]" />
                <span>
                  Product Photos ({draft.images.length}/{MAX_PRODUCT_IMAGES})
                </span>
              </label>
              {draft.images.length > 0 ? (
                <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#087A55]">
                  <Check className="h-3 w-3" />
                  {draft.images.length === 1
                    ? '1 photo ready'
                    : `${draft.images.length} photos ready`}
                </span>
              ) : (
                <span className="text-[10.5px] font-semibold text-[#71817A]">
                  Add up to {MAX_PRODUCT_IMAGES} photos
                </span>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleImageUpload}
              className="hidden"
            />

            <div className="grid grid-cols-3 gap-2">
              {draft.images.map((imgUrl, idx) => (
                <div
                  key={`${imgUrl.slice(0, 48)}-${idx}`}
                  className={`group relative aspect-square overflow-hidden rounded-xl border-2 bg-white shadow-xs ${
                    idx === 0
                      ? 'border-[#087A55] ring-2 ring-[#087A55]/15'
                      : 'border-[#E1EAE5]'
                  }`}
                >
                  <img
                    src={imgUrl}
                    alt={`Product photo ${idx + 1}`}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full max-h-full max-w-full object-contain object-center"
                  />

                  <span
                    className={`absolute left-1 top-1 rounded-md px-1.5 py-0.5 text-[9.5px] font-extrabold leading-none shadow-xs ${
                      idx === 0
                        ? 'bg-[#087A55] text-white'
                        : 'bg-[#172B25]/75 text-white'
                    }`}
                  >
                    {idx === 0 ? 'Main' : `#${idx + 1}`}
                  </span>

                  <button
                    type="button"
                    onClick={() => handleRemoveImage(idx)}
                    aria-label={`Remove photo ${idx + 1}`}
                    className="absolute right-1 top-1 flex h-5.5 w-5.5 cursor-pointer items-center justify-center rounded-full bg-[#BA1A1A] text-white shadow-sm transition-transform hover:scale-105 active:scale-95"
                  >
                    <X className="h-3 w-3 stroke-[2.6]" />
                  </button>

                  {draft.images.length > 1 && (
                    <div className="absolute inset-x-1 bottom-1 flex items-center justify-between gap-0.5 rounded-lg bg-[#172B25]/75 px-1 py-0.5 backdrop-blur-[2px]">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveImage(idx, -1)}
                        aria-label={`Move photo ${idx + 1} left`}
                        className="flex h-5 w-5 cursor-pointer items-center justify-center rounded text-white hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>

                      {idx > 0 ? (
                        <button
                          type="button"
                          onClick={() => handleSetMainImage(idx)}
                          title="Set as Main Cover Photo"
                          aria-label={`Set photo ${idx + 1} as main cover`}
                          className="flex h-5 cursor-pointer items-center gap-0.5 rounded bg-[#10A875] px-1.5 text-[9px] font-extrabold text-white hover:bg-[#087A55]"
                        >
                          <Star className="h-2.5 w-2.5 fill-current" />
                          <span>Cover</span>
                        </button>
                      ) : (
                        <span className="text-[9px] font-bold text-white/90">Cover</span>
                      )}

                      <button
                        type="button"
                        disabled={idx === draft.images.length - 1}
                        onClick={() => handleMoveImage(idx, 1)}
                        aria-label={`Move photo ${idx + 1} right`}
                        className="flex h-5 w-5 cursor-pointer items-center justify-center rounded text-white hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}

              {draft.images.length < MAX_PRODUCT_IMAGES && (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[#A7D4BF] bg-white px-2 text-center text-[#087A55] transition-colors hover:border-[#087A55] hover:bg-[#E8F7F0] disabled:opacity-60"
                >
                  <ImagePlus className="h-5 w-5" />
                  <span className="text-[10.5px] font-extrabold leading-tight">
                    {uploading
                      ? 'Optimizing...'
                      : draft.images.length === 0
                      ? 'Add Photos'
                      : 'Add More'}
                  </span>
                </button>
              )}
            </div>

            <div className="mt-2.5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={uploading || draft.images.length >= MAX_PRODUCT_IMAGES}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#CBE4D8] bg-[#E8F7F0] px-3 text-[11.5px] font-bold text-[#087A55] transition-colors hover:bg-[#D5F0E3] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>
                    {uploading
                      ? 'Compressing photos...'
                      : draft.images.length >= MAX_PRODUCT_IMAGES
                      ? `Max ${MAX_PRODUCT_IMAGES} Photos Added`
                      : 'Select Multiple Photos'}
                  </span>
                </button>
                <span className="text-[10px] font-medium text-[#71817A]">
                  1st photo = Cover
                </span>
              </div>

              {draft.images.length < MAX_PRODUCT_IMAGES && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={draft.imageUrlInput}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, imageUrlInput: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddImageUrl();
                      }
                    }}
                    placeholder="Or paste photo URL & tap Add..."
                    className="h-8 min-w-0 flex-1 rounded-lg border border-[#E1EAE5] bg-white px-2.5 text-[11.5px] text-[#172B25] focus:border-[#087A55] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddImageUrl}
                    disabled={!draft.imageUrlInput.trim()}
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#CBE4D8] bg-white px-2.5 text-[11px] font-extrabold text-[#087A55] hover:bg-[#E8F7F0] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Plus className="h-3 w-3 stroke-[2.5]" />
                    <span>Add</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
              Product Name *
            </label>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="e.g. Custom Coffee Mug"
              className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-[13px] text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                Price (₹) *
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                value={draft.priceInr}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, priceInr: e.target.value }))
                }
                placeholder="299"
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-[13px] text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]">
                Original MRP (₹)
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={draft.compareAtPriceInr}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, compareAtPriceInr: e.target.value }))
                }
                placeholder="Optional"
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-[13px] text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="admin-product-category"
                className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]"
              >
                Category *
              </label>
              <select
                id="admin-product-category"
                value={draft.categoryId}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, categoryId: e.target.value }))
                }
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-[13px] font-medium text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
              >
                {assignableCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="admin-product-code"
                className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]"
              >
                Product Code
              </label>
              <input
                id="admin-product-code"
                type="text"
                value={draft.sku}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, sku: e.target.value.toUpperCase() }))
                }
                placeholder="e.g. GK-MUG-101"
                className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 font-mono text-[12.5px] font-semibold uppercase text-[#172B25] placeholder:font-sans placeholder:font-normal placeholder:normal-case focus:border-[#087A55] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="admin-product-details"
              className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]"
            >
              Product Details
            </label>
            <textarea
              id="admin-product-details"
              rows={4}
              value={draft.description}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, description: e.target.value }))
              }
              placeholder="Write detailed product description, size, material, and care info..."
              className="w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] p-3 text-[12.5px] leading-relaxed text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="admin-best-for-customization"
              className="mb-1 block text-[11.5px] font-bold text-[#4A5C56]"
            >
              Best For Customization
            </label>
            <input
              id="admin-best-for-customization"
              type="text"
              value={draft.bestForCustomization}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  bestForCustomization: e.target.value,
                }))
              }
              placeholder="e.g. Photo Customization, Name Printing, Custom Text, Personalised Design"
              className="h-10 w-full rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] px-3 text-[12.5px] text-[#172B25] focus:border-[#087A55] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="space-y-2.5 rounded-xl border border-[#E1EAE5] bg-[#F5F8F7] p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#172B25]">
                Availability ({draft.isAvailable ? 'Available' : 'Unavailable'})
              </span>
              <AdminToggleSwitch
                checked={draft.isAvailable}
                onChange={(next) =>
                  setDraft((prev) => ({ ...prev, isAvailable: next }))
                }
                label="Toggle product availability"
              />
            </div>

            <label
              htmlFor="admin-whatsapp-customization"
              className="flex cursor-pointer select-none items-center justify-between gap-3 border-t border-[#E1EAE5] pt-2.5"
            >
              <span className="text-xs font-bold text-[#172B25]">
                WhatsApp Customization Available
              </span>
              <input
                id="admin-whatsapp-customization"
                type="checkbox"
                checked={draft.whatsappCustomizationAvailable}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    whatsappCustomizationAvailable: e.target.checked,
                  }))
                }
                className="h-4.5 w-4.5 shrink-0 cursor-pointer rounded border-[#CBE4D8] accent-[#087A55]"
              />
            </label>
          </div>
        </form>
      </AdminSheetModal>

      <AdminConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Product?"
        message={`Are you sure you want to permanently remove "${deleteTarget?.name ?? ''}" from your store?`}
        confirmLabel="Delete"
        danger
        onConfirm={() => void confirmDeleteProduct()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
