import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Pencil,
  Send,
  Star,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { useProductReviews } from '../../hooks/useStoreData';
import {
  isSupabaseConfigured,
  uploadReviewPhotoToSupabaseStorage,
  validateReviewImageFile,
} from '../../lib/supabase';
import { services } from '../../services/registry';
import type { DemoOrder, OrderItemSnapshot, ProductReview } from '../../types';
import { ProductImage } from '../ui/ProductImage';
import { getDateLocale } from '../../i18n/bengaliAutoTranslate';

const MAX_REVIEW_PHOTOS = 5;
const MAX_COMMENT_LENGTH = 500;

const RATING_LABELS: Record<number, { en: string; bn: string; hi: string }> = {
  1: { en: 'Poor', bn: 'খারাপ', hi: 'खराब' },
  2: { en: 'Fair', bn: 'মোটামুটি', hi: 'ठीक-ठाक' },
  3: { en: 'Good', bn: 'ভালো', hi: 'अच्छा' },
  4: { en: 'Very Good', bn: 'খুব ভালো', hi: 'बहुत अच्छा' },
  5: { en: 'Excellent', bn: 'চমৎকার', hi: 'उत्कृष्ट' },
};

interface PendingPhotoItem {
  id: string;
  file: File;
  previewUrl: string;
}

function isSafeDisplayImageUrl(url: string): boolean {
  const trimmed = (url ?? '').trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/')
  );
}

async function compressPhotoForOfflineFallback(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected photo.'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('Invalid photo file.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported photo format.'));
      img.onload = () => {
        try {
          const maxDim = 960;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const scale = Math.min(maxDim / width, maxDim / height);
            width = Math.max(1, Math.round(width * scale));
            height = Math.max(1, Math.round(height * scale));
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas unavailable.'));
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.8));
        } catch {
          reject(new Error('Could not process photo.'));
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function formatReviewDate(iso: string | undefined, language: 'en' | 'bn' | 'hi'): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(getDateLocale(language), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

interface SingleDeliveredProductReviewProps {
  order: DemoOrder;
  item: OrderItemSnapshot;
  showProductHeader: boolean;
  cachedReview?: ProductReview;
  shouldAutoFocus?: boolean;
  initialRating?: number | null;
  onReviewSaved: () => void;
  onOpenLightbox: (url: string) => void;
}

function SingleDeliveredProductReview({
  order,
  item,
  showProductHeader,
  cachedReview,
  shouldAutoFocus,
  initialRating,
  onReviewSaved,
  onOpenLightbox,
}: SingleDeliveredProductReviewProps) {
  const { customerAccount } = useAuth();
  const { language, localizeEntity } = useLanguage();
  const { pushToast } = useToast();

  const validInitialRating =
    typeof initialRating === 'number' &&
    Number.isInteger(initialRating) &&
    initialRating >= 1 &&
    initialRating <= 5
      ? initialRating
      : 0;

  const [checkingExisting, setCheckingExisting] = useState(!cachedReview);
  const [submittedReview, setSubmittedReview] = useState<ProductReview | null>(
    cachedReview ?? null
  );
  const [rating, setRating] = useState<number>(validInitialRating);
  const [comment, setComment] = useState<string>('');
  const [keptExistingPhotos, setKeptExistingPhotos] = useState<string[]>([]);
  const [pendingPhotos, setPendingPhotos] = useState<PendingPhotoItem[]>([]);
  const [isEditing, setIsEditing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [duplicateNotice, setDuplicateNotice] = useState<string | null>(null);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [justUpdated, setJustUpdated] = useState(false);
  const [isHighlightActive, setIsHighlightActive] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const hasAutoFocusedRef = useRef<string | null>(null);
  const submitLockRef = useRef(false);
  const pendingPhotosRef = useRef<PendingPhotoItem[]>([]);
  pendingPhotosRef.current = pendingPhotos;

  const localizedProductName = localizeEntity(item.productNameSnapshot, 'name');

  // Pre-select star rating when customer clicked one of the 5 Green Stars on My Orders
  useEffect(() => {
    if (!submittedReview && validInitialRating > 0) {
      setRating(validInitialRating);
    }
  }, [validInitialRating, order.id, item.productId, submittedReview]);

  // Smooth scroll & temporary highlight pulse on the existing Review Section (reverts cleanly to normal)
  useEffect(() => {
    if (!shouldAutoFocus || checkingExisting) return;
    const focusKey = `${order.id}::${item.productId}::${validInitialRating}`;
    if (hasAutoFocusedRef.current === focusKey) return;

    const scrollTimer = window.setTimeout(() => {
      hasAutoFocusedRef.current = focusKey;
      containerRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
      setIsHighlightActive(true);
    }, 140);

    const clearHighlightTimer = window.setTimeout(() => {
      setIsHighlightActive(false);
    }, 2350);

    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearHighlightTimer);
    };
  }, [
    shouldAutoFocus,
    checkingExisting,
    order.id,
    item.productId,
    validInitialRating,
  ]);

  // Revoke any object URLs on unmount to keep mobile memory clean
  useEffect(() => {
    return () => {
      for (const p of pendingPhotosRef.current) {
        URL.revokeObjectURL(p.previewUrl);
      }
    };
  }, []);

  // Sync cached review updates from realtime/store
  useEffect(() => {
    if (cachedReview) {
      setSubmittedReview(cachedReview);
      setCheckingExisting(false);
    }
  }, [cachedReview]);

  // Authoritative database lookup on mount / order change / login so refresh never shows stale form
  useEffect(() => {
    let active = true;
    setCheckingExisting(!cachedReview);
    setErrorMsg(null);
    setDuplicateNotice(null);
    setIsEditing(false);
    setJustUpdated(false);

    void services.community
      .getCustomerOrderProductReview(order.id, item.productId)
      .then((found) => {
        if (!active) return;
        if (found) {
          setSubmittedReview(found);
        } else if (!cachedReview) {
          setSubmittedReview(null);
        }
      })
      .catch(() => {
        // Keep cached state if network check fails transiently
      })
      .finally(() => {
        if (active) setCheckingExisting(false);
      });

    return () => {
      active = false;
    };
  }, [order.id, item.productId, customerAccount?.id]);

  function handleStartEditing() {
    if (!submittedReview || submitting) return;
    for (const p of pendingPhotosRef.current) {
      URL.revokeObjectURL(p.previewUrl);
    }
    setPendingPhotos([]);
    setRating(Math.min(5, Math.max(1, Math.round(submittedReview.rating || 5))));
    setComment((submittedReview.comment ?? '').trim());
    setKeptExistingPhotos(
      (submittedReview.photos ?? [])
        .filter(isSafeDisplayImageUrl)
        .slice(0, MAX_REVIEW_PHOTOS)
    );
    setErrorMsg(null);
    setDuplicateNotice(null);
    setIsEditing(true);
  }

  function handleCancelEditing() {
    if (submitting) return;
    for (const p of pendingPhotosRef.current) {
      URL.revokeObjectURL(p.previewUrl);
    }
    setPendingPhotos([]);
    setErrorMsg(null);
    setIsEditing(false);
  }

  function handleRemoveExistingPhoto(indexToRemove: number) {
    setKeptExistingPhotos((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    setErrorMsg(null);
  }

  function handleSelectPhotos(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    setErrorMsg(null);
    const existingCount = isEditing ? keptExistingPhotos.length : 0;
    const remainingSlots = MAX_REVIEW_PHOTOS - existingCount - pendingPhotos.length;
    if (remainingSlots <= 0) {
      setErrorMsg(
        language === 'bn'
          ? `সর্বোচ্চ ${MAX_REVIEW_PHOTOS}টি ছবি আপলোড করা যাবে।`
          : `You can add up to ${MAX_REVIEW_PHOTOS} photos.`
      );
      return;
    }

    const accepted: PendingPhotoItem[] = [];
    let firstValidationErr: string | null = null;

    for (const file of files) {
      if (accepted.length >= remainingSlots) {
        if (!firstValidationErr) {
          firstValidationErr =
            language === 'bn'
              ? `সর্বোচ্চ ${MAX_REVIEW_PHOTOS}টি ছবি নির্বাচন করা যাবে।`
              : `Only up to ${MAX_REVIEW_PHOTOS} photos can be added.`;
        }
        break;
      }
      const validationError = validateReviewImageFile(file);
      if (validationError) {
        if (!firstValidationErr) firstValidationErr = validationError;
        continue;
      }
      accepted.push({
        id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }

    if (firstValidationErr) {
      setErrorMsg(firstValidationErr);
    }
    if (accepted.length > 0) {
      const maxPendingAllowed = Math.max(0, MAX_REVIEW_PHOTOS - existingCount);
      setPendingPhotos((prev) => [...prev, ...accepted].slice(0, maxPendingAllowed));
    }
  }

  function handleRemovePendingPhoto(photoId: string) {
    setPendingPhotos((prev) => {
      const target = prev.find((p) => p.id === photoId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== photoId);
    });
    setErrorMsg(null);
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    const editingSubmitted = Boolean(submittedReview && isEditing);
    if (submitLockRef.current || submitting || (submittedReview && !isEditing)) return;

    setErrorMsg(null);
    setDuplicateNotice(null);

    if (rating < 1 || rating > 5) {
      setErrorMsg(
        language === 'bn'
          ? 'রিভিউ জমা দেওয়ার আগে ১ থেকে ৫টি স্টার নির্বাচন করুন।'
          : language === 'hi'
            ? 'रिव्यू सबमिट करने से पहले कृपया 1 से 5 स्टार चुनें।'
            : 'Please select a star rating (1 to 5 stars) before submitting.'
      );
      return;
    }

    const trimmedComment = comment.trim();
    if (trimmedComment.length > MAX_COMMENT_LENGTH) {
      setErrorMsg(
        language === 'bn'
          ? `মন্তব্য সর্বোচ্চ ${MAX_COMMENT_LENGTH} অক্ষরের মধ্যে লিখুন।`
          : `Comment must be ${MAX_COMMENT_LENGTH} characters or less.`
      );
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);

    try {
      // EDIT EXISTING REVIEW FLOW (Strict owner-scoped UPDATE; never duplicates)
      if (editingSubmitted && submittedReview) {
        const uploadedUrls: string[] = [];
        if (pendingPhotos.length > 0) {
          setUploadProgressText(
            language === 'bn'
              ? `ছবি আপলোড হচ্ছে (${pendingPhotos.length})...`
              : `Uploading photos (${pendingPhotos.length})...`
          );
          for (const p of pendingPhotos) {
            if (isSupabaseConfigured()) {
              const publicUrl = await uploadReviewPhotoToSupabaseStorage(p.file);
              uploadedUrls.push(publicUrl);
            } else {
              const compressed = await compressPhotoForOfflineFallback(p.file);
              uploadedUrls.push(compressed);
            }
          }
        }

        setUploadProgressText(
          language === 'bn' ? 'পরিবর্তন সেভ হচ্ছে...' : 'Saving changes...'
        );

        const finalPhotos = [...keptExistingPhotos, ...uploadedUrls].slice(
          0,
          MAX_REVIEW_PHOTOS
        );

        const updated = await services.community.updateReview(submittedReview.id, {
          rating,
          comment: trimmedComment,
          photos: finalPhotos,
        });

        for (const p of pendingPhotos) {
          URL.revokeObjectURL(p.previewUrl);
        }
        setPendingPhotos([]);
        setSubmittedReview(updated.review);
        setIsEditing(false);
        setJustSubmitted(false);
        setJustUpdated(true);
        onReviewSaved();

        pushToast({
          title:
            language === 'bn'
              ? 'রিভিউ আপডেট হয়েছে'
              : language === 'hi'
                ? 'रिव्यू अपडेट हो गया'
                : 'Review Updated',
          description:
            language === 'bn'
              ? 'আপনার পরিবর্তিত রিভিউ সফলভাবে সংরক্ষিত হয়েছে।'
              : 'Your review changes have been saved.',
          variant: 'success',
        });
        return;
      }

      // 1. Pre-upload duplicate guard against live DB so we never upload orphan storage photos for duplicates
      const preCheckExisting =
        await services.community.getCustomerOrderProductReview(
          order.id,
          item.productId
        );
      if (preCheckExisting) {
        setSubmittedReview(preCheckExisting);
        setDuplicateNotice(
          language === 'bn'
            ? 'এই অর্ডারের এই প্রোডাক্টটির রিভিউ ইতিমধ্যেই জমা দেওয়া হয়েছে।'
            : 'A review has already been submitted for this product in this order.'
        );
        onReviewSaved();
        return;
      }

      // 2. Upload selected photos to Supabase Storage (giftkart-media/reviews/<userId>/...)
      const uploadedUrls: string[] = [];
      if (pendingPhotos.length > 0) {
        setUploadProgressText(
          language === 'bn'
            ? `ছবি আপলোড হচ্ছে (${pendingPhotos.length})...`
            : `Uploading photos (${pendingPhotos.length})...`
        );
        for (const p of pendingPhotos) {
          if (isSupabaseConfigured()) {
            const publicUrl = await uploadReviewPhotoToSupabaseStorage(p.file);
            uploadedUrls.push(publicUrl);
          } else {
            const compressed = await compressPhotoForOfflineFallback(p.file);
            uploadedUrls.push(compressed);
          }
        }
      }

      // 3. Strict non-overwriting INSERT via services.community.createReview()
      setUploadProgressText(
        language === 'bn' ? 'রিভিউ সেভ হচ্ছে...' : 'Submitting review...'
      );

      const nowIso = new Date().toISOString();
      const reviewPayload: ProductReview = {
        id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        productId: item.productId,
        productName: item.productNameSnapshot,
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerId: customerAccount?.id || order.customerAccountId,
        customerEmail: customerAccount?.email || order.customer.email,
        customerPhone: customerAccount?.phone || order.customer.phone,
        authorName:
          customerAccount?.fullName || order.customer.fullName || 'Verified Buyer',
        rating,
        comment: trimmedComment,
        photos: uploadedUrls,
        verifiedPurchase: true,
        isSampleData: false,
        isApproved: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const result = await services.community.createReview(reviewPayload);

      // Clean up local object URLs
      for (const p of pendingPhotos) {
        URL.revokeObjectURL(p.previewUrl);
      }
      setPendingPhotos([]);
      setSubmittedReview(result.review);
      onReviewSaved();

      if (result.duplicate) {
        setDuplicateNotice(
          language === 'bn'
            ? 'এই অর্ডারের এই প্রোডাক্টটির রিভিউ আগে থেকেই সংরক্ষিত আছে।'
            : 'You have already submitted a review for this product in this order.'
        );
      } else {
        setJustSubmitted(true);
        setJustUpdated(false);
        pushToast({
          title:
            language === 'bn'
              ? 'রিভিউ জমা হয়েছে'
              : language === 'hi'
                ? 'रिव्यू सबमिट हो गया'
                : 'Review Submitted',
          description:
            language === 'bn'
              ? 'আপনার মূল্যবান মতামতের জন্য ধন্যবাদ!'
              : 'Thank you for sharing your feedback!',
          variant: 'success',
        });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : editingSubmitted
            ? language === 'bn'
              ? 'এই মুহূর্তে রিভিউ আপডেট করা যায়নি। আবার চেষ্টা করুন।'
              : 'Unable to update your review right now. Please try again.'
            : language === 'bn'
              ? 'এই মুহূর্তে রিভিউ জমা দেওয়া যায়নি। আবার চেষ্টা করুন।'
              : 'Unable to submit your review right now. Please try again.'
      );
    } finally {
      setSubmitting(false);
      setUploadProgressText(null);
      submitLockRef.current = false;
    }
  }

  // Initial loading skeleton while verifying existing DB review
  if (checkingExisting) {
    return (
      <div className="rounded-[14px] border border-[#EAE0F8] bg-[#FAF6FF]/65 p-3">
        <div className="h-4 w-48 animate-pulse rounded bg-[#ECE2FA]" />
        <div className="mt-2 h-3 w-56 animate-pulse rounded bg-[#F2EBFD]" />
        <div className="mt-3 flex gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <div
              key={n}
              className="h-7 w-7 animate-pulse rounded-full bg-[#E8DCF8]"
            />
          ))}
        </div>
      </div>
    );
  }

  // =========================================================================
  // ALREADY SUBMITTED REVIEW VIEW (Includes clear Edit button with Pencil icon)
  // =========================================================================
  if (submittedReview && !isEditing) {
    const savedRating = Math.min(5, Math.max(1, Math.round(submittedReview.rating || 5)));
    const ratingWord = RATING_LABELS[savedRating]?.[language] ?? RATING_LABELS[5].en;
    const savedPhotos = (submittedReview.photos ?? []).filter(isSafeDisplayImageUrl);
    const savedDate = formatReviewDate(submittedReview.createdAt, language);
    const wasEdited =
      justUpdated ||
      (Boolean(submittedReview.updatedAt) &&
        Boolean(submittedReview.createdAt) &&
        new Date(submittedReview.updatedAt!).getTime() -
          new Date(submittedReview.createdAt).getTime() >
          5000);

    return (
      <div
        ref={containerRef}
        className={`rounded-[14px] border border-[#D8EEDF] bg-[#F7FDF9] p-3 transition-shadow duration-500 ${
          isHighlightActive
            ? 'ring-2 ring-[#0D9B55]/65 ring-offset-2 shadow-[0_0_0_6px_rgba(13,155,85,0.12)]'
            : ''
        }`}
      >
        {showProductHeader && (
          <div className="mb-2 flex items-center gap-2 border-b border-[#E1F3E7] pb-2">
            <div className="h-8 w-8 shrink-0 overflow-hidden rounded-[7px] border border-[#E5E0EE] bg-white">
              <ProductImage
                src={item.imageSnapshot}
                alt={localizedProductName}
                aspectClass="h-full w-full"
              />
            </div>
            <p className="min-w-0 flex-1 truncate text-[12px] font-extrabold text-[#230B44]">
              {localizedProductName}
            </p>
          </div>
        )}

        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#DCFCE7] text-[#0D9B55]">
              <CheckCircle2 className="h-4 w-4 stroke-[2.3]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-extrabold leading-tight text-[#14532D]">
                {justUpdated
                  ? language === 'bn'
                    ? 'আপনার রিভিউ আপডেট হয়েছে!'
                    : language === 'hi'
                      ? 'आपका रिव्यू अपडेट हो गया!'
                      : 'Your review has been updated!'
                  : justSubmitted
                    ? language === 'bn'
                      ? 'আপনার রিভিউ সফলভাবে জমা হয়েছে!'
                      : 'Thank you! Your review is submitted.'
                    : language === 'bn'
                      ? 'আপনার জমা দেওয়া রিভিউ'
                      : 'Your Submitted Review'}
              </p>
              {savedDate && (
                <p className="mt-0.5 text-[10.5px] font-medium text-[#3F6E51]">
                  {language === 'bn' ? `তারিখ: ${savedDate}` : `Submitted on ${savedDate}`}
                  {wasEdited
                    ? language === 'bn'
                      ? ' · এডিট করা হয়েছে'
                      : language === 'hi'
                        ? ' · एडिट किया गया'
                        : ' · Edited'
                    : ''}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleStartEditing}
            aria-label={
              language === 'bn'
                ? 'আপনার রিভিউ এডিট করুন'
                : language === 'hi'
                  ? 'अपना रिव्यू एडिट करें'
                  : 'Edit your review'
            }
            className="inline-flex h-[32px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-[#0D9B55]/35 bg-white px-2.5 text-[11.5px] font-bold text-[#0D7A43] transition-colors active:scale-95 active:bg-[#EAF9F0]"
          >
            <Pencil className="h-3.5 w-3.5 shrink-0 stroke-[2.2]" aria-hidden="true" />
            <span>
              {language === 'bn'
                ? 'এডিট'
                : language === 'hi'
                  ? 'एडिट'
                  : 'Edit'}
            </span>
          </button>
        </div>

        {duplicateNotice && (
          <p className="mt-2 rounded-[9px] border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-[11px] font-semibold text-[#92400E]">
            {duplicateNotice}
          </p>
        )}

        {/* Saved Green Star Rating (Strictly Green) */}
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <div
            className="flex items-center gap-1"
            aria-label={`Rated ${savedRating} out of 5 stars`}
          >
            {[1, 2, 3, 4, 5].map((starVal) => (
              <Star
                key={starVal}
                className={`h-[22px] w-[22px] ${
                  starVal <= savedRating
                    ? 'fill-[#0D9B55] text-[#0D9B55]'
                    : 'fill-transparent text-[#B7CEC0] stroke-[1.7]'
                }`}
              />
            ))}
          </div>
          <span className="inline-flex items-center rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-extrabold text-[#0E8A4B]">
            {savedRating}.0 · {ratingWord}
          </span>
        </div>

        {/* Saved Comment */}
        {submittedReview.comment?.trim() && (
          <p className="mt-2 whitespace-pre-line break-words rounded-[10px] border border-[#E2F3E7] bg-white px-2.5 py-2 text-[12.5px] leading-relaxed text-[#230B44]">
            {submittedReview.comment.trim()}
          </p>
        )}

        {/* Saved Photos from Supabase Storage */}
        {savedPhotos.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {savedPhotos.map((photoUrl, idx) => (
              <button
                key={`${photoUrl.slice(0, 32)}-${idx}`}
                type="button"
                onClick={() => onOpenLightbox(photoUrl)}
                aria-label={`View review photo ${idx + 1}`}
                className="h-[62px] w-[62px] overflow-hidden rounded-[9px] border border-[#CDEBD6] bg-white transition-transform active:scale-95"
              >
                <img
                  src={photoUrl}
                  alt={`Review photo ${idx + 1}`}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // NEW REVIEW FORM & INLINE EDIT REVIEW FORM (Green Stars, Comment, Photos)
  // =========================================================================
  const isEditingMode = Boolean(submittedReview && isEditing);
  const ratingWord = rating > 0 ? RATING_LABELS[rating]?.[language] ?? '' : '';
  const totalSelectedPhotos =
    (isEditingMode ? keptExistingPhotos.length : 0) + pendingPhotos.length;

  return (
    <div
      ref={containerRef}
      className={`rounded-[14px] transition-shadow duration-500 ${
        isHighlightActive
          ? 'ring-2 ring-[#0D9B55]/65 ring-offset-2 shadow-[0_0_0_6px_rgba(13,155,85,0.12)]'
          : ''
      }`}
    >
      <form
        onSubmit={(e) => void handleSubmitReview(e)}
        className="rounded-[14px] border border-[#E8DCFA] bg-[#FAF6FF]/75 p-3"
      >
      {showProductHeader && (
        <div className="mb-2.5 flex items-center gap-2 border-b border-[#EAE0F8] pb-2">
          <div className="h-8 w-8 shrink-0 overflow-hidden rounded-[7px] border border-[#E5D9F6] bg-white">
            <ProductImage
              src={item.imageSnapshot}
              alt={localizedProductName}
              aspectClass="h-full w-full"
            />
          </div>
          <p className="min-w-0 flex-1 truncate text-[12px] font-extrabold text-[#230B44]">
            {localizedProductName}
          </p>
        </div>
      )}

      {/* Heading & Supporting Text */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[#EFE2FF] text-[#7A18D6]">
            {isEditingMode ? (
              <Pencil className="h-4 w-4 stroke-[2.2]" aria-hidden="true" />
            ) : (
              <MessageSquare className="h-4 w-4 stroke-[2.2]" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-[13.5px] font-extrabold leading-snug text-[#230B44]">
              {isEditingMode
                ? language === 'bn'
                  ? 'আপনার রিভিউ এডিট করুন'
                  : language === 'hi'
                    ? 'अपना रिव्यू एडिट करें'
                    : 'Edit Your Review'
                : 'We are glad you loved the product!'}
            </h3>
            <p className="mt-0.5 text-[11px] font-medium leading-snug text-[#5A4D70]">
              {isEditingMode
                ? language === 'bn'
                  ? 'স্টার রেটিং, মন্তব্য বা ছবি পরিবর্তন করে সেভ করুন।'
                  : language === 'hi'
                    ? 'अपनी रेटिंग, कमेंट या फोटो अपडेट करें।'
                    : 'Update your rating, comment, or photos.'
                : 'Rate your experience and share your feedback.'}
            </p>
          </div>
        </div>

        {isEditingMode && (
          <button
            type="button"
            disabled={submitting}
            onClick={handleCancelEditing}
            aria-label={language === 'bn' ? 'এডিট বাতিল করুন' : 'Cancel editing'}
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#E2D4F5] bg-white text-[#5B4874] transition-colors active:bg-[#F3E8FF] disabled:opacity-50"
          >
            <X className="h-3.5 w-3.5 stroke-[2.3]" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* 5 GREEN Star Rating Selector (Strictly Green, Never Yellow) */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <div
          role="radiogroup"
          aria-label={`Rate ${localizedProductName}`}
          className="flex items-center gap-0.5"
        >
          {[1, 2, 3, 4, 5].map((starVal) => {
            const isFilled = starVal <= rating;
            return (
              <button
                key={starVal}
                type="button"
                role="radio"
                aria-checked={starVal === rating}
                aria-label={`${starVal} out of 5 stars`}
                disabled={submitting}
                onClick={() => {
                  setRating(starVal);
                  setErrorMsg(null);
                }}
                className="flex h-10 w-9 cursor-pointer items-center justify-center transition-transform active:scale-90 disabled:opacity-60"
              >
                <Star
                  className={`h-[26px] w-[26px] transition-colors min-[390px]:h-[28px] min-[390px]:w-[28px] ${
                    isFilled
                      ? 'fill-[#0D9B55] text-[#0D9B55]'
                      : 'fill-transparent text-[#0D9B55]/45 stroke-[1.7]'
                  }`}
                />
              </button>
            );
          })}
        </div>

        {rating > 0 ? (
          <span className="inline-flex shrink-0 items-center rounded-full bg-[#DCFCE7] px-2.5 py-1 text-[11px] font-extrabold leading-none text-[#0E8A4B]">
            {rating}.0 · {ratingWord}
          </span>
        ) : (
          <span className="text-[11px] font-semibold text-[#6A5A82]">
            {language === 'bn' ? 'স্টার নির্বাচন করুন *' : 'Tap stars to rate *'}
          </span>
        )}
      </div>

      {/* Comment Text Box (Max 500 Characters) */}
      <div className="mt-2.5 rounded-[11px] border border-[#DDD0F2] bg-white px-2.5 pb-1.5 pt-2 focus-within:border-[#7A18D6]">
        <div className="flex items-start gap-2">
          <Pencil
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7A6894] stroke-[2]"
            aria-hidden="true"
          />
          <textarea
            rows={2}
            maxLength={MAX_COMMENT_LENGTH}
            value={comment}
            disabled={submitting}
            onChange={(e) => {
              setComment(e.target.value.slice(0, MAX_COMMENT_LENGTH));
              setErrorMsg(null);
            }}
            placeholder={
              language === 'bn'
                ? 'এখানে আপনার মন্তব্য লিখুন...'
                : 'Write your comment here...'
            }
            aria-label="Write your review comment"
            className="w-full resize-none bg-transparent text-[12.5px] leading-snug text-[#230B44] placeholder:text-[#8E7EA6] focus:outline-none disabled:opacity-60"
          />
        </div>
        <div className="mt-0.5 text-right text-[10px] font-semibold tabular-nums text-[#7C6D94]">
          {comment.length}/{MAX_COMMENT_LENGTH}
        </div>
      </div>

      {/* Add Photos (Optional — Up to 5 Photos, Max 5 MB each) */}
      <div className="mt-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <div className="flex items-center gap-1.5">
            <ImageIcon
              className="h-3.5 w-3.5 shrink-0 text-[#7A18D6] stroke-[2.1]"
              aria-hidden="true"
            />
            <span className="text-[12px] font-extrabold text-[#230B44]">
              Add Photos{' '}
              <span className="font-medium text-[#6A5A82]">(Optional)</span>
            </span>
          </div>
          <span className="text-[10px] font-medium text-[#6A5A82]">
            Up to 5 photos (Max 5 MB each)
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          {totalSelectedPhotos < MAX_REVIEW_PHOTOS && (
            <label className="flex h-[66px] w-[66px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[10px] border-[1.4px] border-dashed border-[#9333EA] bg-white text-[#7A18D6] transition-colors active:bg-[#F5ECFF]">
              <Camera className="h-5 w-5 stroke-[2]" aria-hidden="true" />
              <span className="text-[10px] font-extrabold leading-none">
                Add Photo
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                disabled={submitting}
                onChange={handleSelectPhotos}
                className="sr-only"
              />
            </label>
          )}

          {isEditingMode &&
            keptExistingPhotos.map((photoUrl, idx) => (
              <div
                key={`saved-${photoUrl.slice(0, 28)}-${idx}`}
                className="relative h-[66px] w-[66px] shrink-0 overflow-hidden rounded-[10px] border border-[#DFD2F2] bg-white"
              >
                <img
                  src={photoUrl}
                  alt={`Saved review photo ${idx + 1}`}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleRemoveExistingPhoto(idx)}
                  aria-label={`Remove saved photo ${idx + 1}`}
                  className="absolute right-1 top-1 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border border-white/80 bg-[#230B44]/85 text-white transition-colors active:bg-[#C81E68]"
                >
                  <X className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />
                </button>
              </div>
            ))}

          {pendingPhotos.map((photo, idx) => (
            <div
              key={photo.id}
              className="relative h-[66px] w-[66px] shrink-0 overflow-hidden rounded-[10px] border border-[#DFD2F2] bg-white"
            >
              <img
                src={photo.previewUrl}
                alt={`Selected review photo ${idx + 1}`}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleRemovePendingPhoto(photo.id)}
                aria-label={`Remove photo ${idx + 1}`}
                className="absolute right-1 top-1 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border border-white/80 bg-[#230B44]/85 text-white transition-colors active:bg-[#C81E68]"
              >
                <X className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Inline Validation / Error Feedback */}
      {errorMsg && (
        <p className="mt-2.5 rounded-[9px] border border-[#FECDD3] bg-[#FFF1F2] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#BE123C]">
          {errorMsg}
        </p>
      )}

      {/* Submit Review / Save Changes Action Buttons */}
      {isEditingMode ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={handleCancelEditing}
            className="flex h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border-[1.5px] border-[#9F2089] bg-white px-3 text-[12.5px] font-bold text-[#9F2089] transition-colors active:bg-[#FDF4FB] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="h-4 w-4 shrink-0 stroke-[2.2]" aria-hidden="true" />
            <span className="whitespace-nowrap">
              {language === 'bn'
                ? 'বাতিল'
                : language === 'hi'
                  ? 'रद्द करें'
                  : 'Cancel'}
            </span>
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="flex h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-[8px] bg-[#9F2089] px-3 text-[12.5px] font-bold text-white transition-colors active:bg-[#861973] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="h-4 w-4 shrink-0 stroke-[2.4]" aria-hidden="true" />
            )}
            <span className="whitespace-nowrap">
              {submitting
                ? uploadProgressText ||
                  (language === 'bn' ? 'সেভ হচ্ছে...' : 'Saving...')
                : language === 'bn'
                  ? 'সেভ করুন'
                  : language === 'hi'
                    ? 'सेव करें'
                    : 'Save Changes'}
            </span>
          </button>
        </div>
      ) : (
        <button
          type="submit"
          disabled={submitting}
          className="mt-3 flex h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#8E1CE2] via-[#7D18D4] to-[#6A11CB] px-4 text-[13px] font-extrabold text-white transition-opacity active:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="h-4 w-4 shrink-0 stroke-[2.2]" aria-hidden="true" />
          )}
          <span className="whitespace-nowrap">
            {submitting
              ? uploadProgressText || 'Submitting...'
              : 'Submit Review'}
          </span>
        </button>
      )}
      </form>
    </div>
  );
}

interface MobileOrderDetailsReviewSectionProps {
  order: DemoOrder;
  targetProductId?: string | null;
  shouldFocusTarget?: boolean;
  initialRatingForTarget?: number | null;
}

export function MobileOrderDetailsReviewSection({
  order,
  targetProductId,
  shouldFocusTarget,
  initialRatingForTarget,
}: MobileOrderDetailsReviewSectionProps) {
  const { data: allReviews, refresh: refreshReviews } = useProductReviews();
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const reviewByProductId = useMemo(() => {
    const map = new Map<string, ProductReview>();
    for (const rev of allReviews) {
      if (rev.orderId === order.id && rev.productId && !map.has(rev.productId)) {
        map.set(rev.productId, rev);
      }
    }
    return map;
  }, [allReviews, order.id]);

  // Deduplicate by productId in case an order has identical product lines
  const uniqueOrderItems = useMemo(() => {
    const seen = new Set<string>();
    const list: OrderItemSnapshot[] = [];
    for (const item of order.items) {
      if (!item.productId || seen.has(item.productId)) continue;
      seen.add(item.productId);
      list.push(item);
    }
    return list;
  }, [order.items]);

  // When navigated from a specific product's Green Stars / Add Photos/Comment button,
  // isolate strictly to that exact Product ID
  const displayedOrderItems = useMemo(() => {
    if (!targetProductId) return uniqueOrderItems;
    return uniqueOrderItems.filter((item) => item.productId === targetProductId);
  }, [uniqueOrderItems, targetProductId]);

  if (displayedOrderItems.length === 0) return null;

  const hasMultipleProducts = uniqueOrderItems.length > 1;

  return (
    <section
      aria-label="Product Review"
      className="border-b border-[#E7DAF7] py-2.5"
    >
      <div className="space-y-3">
        {displayedOrderItems.map((item) => {
          const isTargetedItem =
            Boolean(targetProductId) && item.productId === targetProductId;
          return (
            <SingleDeliveredProductReview
              key={`${order.id}-${item.productId}`}
              order={order}
              item={item}
              showProductHeader={hasMultipleProducts}
              cachedReview={reviewByProductId.get(item.productId)}
              shouldAutoFocus={Boolean(shouldFocusTarget && isTargetedItem)}
              initialRating={
                isTargetedItem ? initialRatingForTarget ?? null : null
              }
              onReviewSaved={() => {
                refreshReviews();
              }}
              onOpenLightbox={(url) => setLightboxUrl(url)}
            />
          );
        })}
      </div>

      {/* Lightbox Preview for Submitted Review Photos */}
      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Review photo preview"
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[85dvh] max-w-[92vw] overflow-hidden rounded-[16px] bg-black"
          >
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              aria-label="Close photo preview"
              className="absolute right-2.5 top-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            <img
              src={lightboxUrl}
              alt="Customer review photo"
              referrerPolicy="no-referrer"
              className="max-h-[82dvh] max-w-[90vw] object-contain"
            />
          </div>
        </div>
      )}
    </section>
  );
}
