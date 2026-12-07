import {
  STORAGE_KEYS,
  readStorage,
  writeStorage,
} from '../../storage/localStorageEngine';
import {
  apiRequest,
  ensureServerHydrated,
  getAdminBearerToken,
  getLiveStore,
  isBackendUnavailableError,
  refreshStoreFromServer,
  saveAdminCollection,
  savePublicLocalCollection,
} from '../../storage/serverSync';
import {
  ORDER_ADDRESS_CHANGE_ROW_LABEL,
  ORDER_ADDRESS_CHANGE_ROW_PREFIX,
  type NewsletterSubscriber,
  type ProductReview,
  type SavedAddress,
} from '../../types';

export interface CreateReviewResult {
  created: boolean;
  duplicate: boolean;
  review: ProductReview;
  reviews: ProductReview[];
}

export interface ReviewUpdateInput {
  rating: number;
  comment: string;
  photos: string[];
}

export interface AdminReviewModerationInput {
  isApproved?: boolean;
  comment?: string;
  rating?: number;
}

export interface ICommunityDataService {
  listSavedAddresses(): Promise<SavedAddress[]>;
  adminListCustomerAddresses(customerId: string): Promise<SavedAddress[]>;
  saveAddress(address: SavedAddress): Promise<SavedAddress[]>;
  deleteAddress(addressId: string): Promise<SavedAddress[]>;
  setDefaultAddress(addressId: string): Promise<SavedAddress[]>;

  listNewsletterSubscribers(): Promise<NewsletterSubscriber[]>;
  subscribeNewsletter(email: string): Promise<{ added: boolean; subscriber: NewsletterSubscriber }>;

  listReviews(productId?: string): Promise<ProductReview[]>;
  listReviewsByOrder(orderId: string): Promise<ProductReview[]>;
  getRealReviewsCount(): Promise<number>;
  getCustomerOrderProductReview(
    orderId: string,
    productId: string
  ): Promise<ProductReview | null>;
  createReview(review: ProductReview): Promise<CreateReviewResult>;
  updateReview(
    reviewId: string,
    updates: ReviewUpdateInput
  ): Promise<{ review: ProductReview; reviews: ProductReview[] }>;
  adminUpdateReview(
    reviewId: string,
    patch: AdminReviewModerationInput
  ): Promise<{ review: ProductReview; reviews: ProductReview[] }>;
  upsertReview(review: ProductReview): Promise<ProductReview[]>;
  deleteReview(reviewId: string): Promise<ProductReview[]>;
}

export class LocalCommunityDataService implements ICommunityDataService {
  // Saved delivery addresses stay private per customer's own browser
  async listSavedAddresses(): Promise<SavedAddress[]> {
    return readStorage<SavedAddress[]>(STORAGE_KEYS.SAVED_ADDRESSES, []).filter(
      (a) =>
        a.label !== ORDER_ADDRESS_CHANGE_ROW_LABEL &&
        !a.id.startsWith(ORDER_ADDRESS_CHANGE_ROW_PREFIX)
    );
  }

  async adminListCustomerAddresses(_customerId: string): Promise<SavedAddress[]> {
    return this.listSavedAddresses();
  }

  async saveAddress(address: SavedAddress): Promise<SavedAddress[]> {
    const existing = readStorage<SavedAddress[]>(STORAGE_KEYS.SAVED_ADDRESSES, []);
    let next = existing.some((a) => a.id === address.id)
      ? existing.map((a) => (a.id === address.id ? address : a))
      : [address, ...existing];

    if (address.isDefault || next.length === 1) {
      next = next.map((a) => ({ ...a, isDefault: a.id === address.id }));
    }
    writeStorage(STORAGE_KEYS.SAVED_ADDRESSES, next, 'community');
    return next;
  }

  async deleteAddress(addressId: string): Promise<SavedAddress[]> {
    const existing = readStorage<SavedAddress[]>(STORAGE_KEYS.SAVED_ADDRESSES, []);
    const next = existing.filter((a) => a.id !== addressId);
    if (next.length > 0 && !next.some((a) => a.isDefault)) {
      next[0] = { ...next[0], isDefault: true };
    }
    writeStorage(STORAGE_KEYS.SAVED_ADDRESSES, next, 'community');
    return next;
  }

  async setDefaultAddress(addressId: string): Promise<SavedAddress[]> {
    const existing = readStorage<SavedAddress[]>(STORAGE_KEYS.SAVED_ADDRESSES, []);
    const next = existing.map((a) => ({ ...a, isDefault: a.id === addressId }));
    writeStorage(STORAGE_KEYS.SAVED_ADDRESSES, next, 'community');
    return next;
  }

  async listNewsletterSubscribers(): Promise<NewsletterSubscriber[]> {
    if (!getAdminBearerToken()) {
      return [];
    }
    await ensureServerHydrated();
    return getLiveStore().newsletterSubscribers;
  }

  async subscribeNewsletter(
    email: string
  ): Promise<{ added: boolean; subscriber: NewsletterSubscriber }> {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      throw new Error('Please enter a valid email address.');
    }

    try {
      const res = await apiRequest<{ added: boolean; subscriber: NewsletterSubscriber }>(
        '/api/public/newsletter',
        {
          method: 'POST',
          body: { email: normalized },
        }
      );
      return res;
    } catch (err) {
      if (!isBackendUnavailableError(err)) {
        throw err;
      }

      await ensureServerHydrated();
      const existing = getLiveStore().newsletterSubscribers;
      const found = existing.find((s) => s.email.toLowerCase() === normalized);
      if (found) {
        return { added: false, subscriber: found };
      }

      const subscriber: NewsletterSubscriber = {
        id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        email: normalized,
        subscribedAt: new Date().toISOString(),
      };
      savePublicLocalCollection('newsletterSubscribers', [subscriber, ...existing], 'community');
      return { added: true, subscriber };
    }
  }

  async listReviews(productId?: string): Promise<ProductReview[]> {
    await ensureServerHydrated();
    const all = getLiveStore().productReviews;
    if (!productId) {
      return all;
    }
    return all.filter((r) => r.productId === productId);
  }

  async listReviewsByOrder(orderId: string): Promise<ProductReview[]> {
    const clean = (orderId || '').trim();
    if (!clean) return [];
    await ensureServerHydrated();
    return getLiveStore().productReviews.filter((r) => r.orderId === clean);
  }

  async getRealReviewsCount(): Promise<number> {
    await ensureServerHydrated();
    return getLiveStore().productReviews.filter((r) => !r.isSampleData).length;
  }

  async getCustomerOrderProductReview(
    orderId: string,
    productId: string
  ): Promise<ProductReview | null> {
    if (!orderId || !productId) return null;
    await ensureServerHydrated();
    const all = getLiveStore().productReviews;
    return (
      all.find((r) => r.orderId === orderId && r.productId === productId) ?? null
    );
  }

  async createReview(review: ProductReview): Promise<CreateReviewResult> {
    if (!review.orderId || !review.productId) {
      throw new Error('Order and product information are required to submit a review.');
    }
    const existing = await this.getCustomerOrderProductReview(
      review.orderId,
      review.productId
    );
    if (existing) {
      const reviews = await this.listReviews();
      return {
        created: false,
        duplicate: true,
        review: existing,
        reviews,
      };
    }

    const reviews = await this.upsertReview(review);
    const saved =
      reviews.find(
        (r) => r.orderId === review.orderId && r.productId === review.productId
      ) ?? review;
    return {
      created: true,
      duplicate: false,
      review: saved,
      reviews,
    };
  }

  async updateReview(
    reviewId: string,
    updates: ReviewUpdateInput
  ): Promise<{ review: ProductReview; reviews: ProductReview[] }> {
    const cleanId = (reviewId ?? '').trim();
    if (!cleanId) {
      throw new Error('Review ID is required to edit a review.');
    }

    const ratingNum = Math.round(Number(updates.rating) || 0);
    if (ratingNum < 1 || ratingNum > 5) {
      throw new Error('Please select a rating between 1 and 5 stars.');
    }

    const trimmedComment = (updates.comment ?? '').trim();
    if (trimmedComment.length > 500) {
      throw new Error('Comment cannot exceed 500 characters.');
    }

    const sanitizedPhotos = (Array.isArray(updates.photos) ? updates.photos : [])
      .filter((url) => typeof url === 'string' && url.trim().length > 0)
      .slice(0, 5);

    await ensureServerHydrated();
    const existing = getLiveStore().productReviews.find((r) => r.id === cleanId);
    if (!existing) {
      throw new Error('Submitted review not found.');
    }

    const updatedPayload: ProductReview = {
      ...existing,
      rating: ratingNum,
      comment: trimmedComment,
      photos: sanitizedPhotos,
      updatedAt: new Date().toISOString(),
    };

    const reviews = await this.upsertReview(updatedPayload);
    const saved = reviews.find((r) => r.id === cleanId) ?? updatedPayload;
    return { review: saved, reviews };
  }

  async upsertReview(review: ProductReview): Promise<ProductReview[]> {
    try {
      const res = await apiRequest<{ reviews: ProductReview[] }>('/api/public/reviews', {
        method: 'POST',
        body: review,
      });
      void refreshStoreFromServer(['community']);
      return res.reviews;
    } catch (err) {
      if (!isBackendUnavailableError(err)) {
        throw err;
      }

      await ensureServerHydrated();
      const store = getLiveStore();
      if (review.orderId) {
        const matchedOrder = store.orders.find((o) => o.id === review.orderId);
        if (matchedOrder && matchedOrder.fulfillmentStatus !== 'Delivered') {
          throw new Error('Reviews can only be submitted after your order has been delivered.');
        }
      }

      const nowIso = new Date().toISOString();
      const existing = store.productReviews;
      const existingMatch = existing.find(
        (r) =>
          (review.orderId && r.orderId === review.orderId && r.productId === review.productId) ||
          r.id === review.id
      );

      const normalizedReview: ProductReview = {
        ...review,
        id: existingMatch?.id ?? review.id,
        verifiedPurchase: true,
        isSampleData: false,
        isApproved: true,
        createdAt: existingMatch?.createdAt ?? review.createdAt ?? nowIso,
        updatedAt: nowIso,
      };

      const next = existingMatch
        ? existing.map((r) => (r.id === existingMatch.id ? normalizedReview : r))
        : [normalizedReview, ...existing];
      savePublicLocalCollection('productReviews', next, 'community');
      return next;
    }
  }

  async adminUpdateReview(
    reviewId: string,
    patch: AdminReviewModerationInput
  ): Promise<{ review: ProductReview; reviews: ProductReview[] }> {
    if (!getAdminBearerToken()) {
      throw new Error('Admin sign-in required.');
    }
    const cleanId = (reviewId ?? '').trim();
    if (!cleanId) {
      throw new Error('Review ID is required.');
    }
    await ensureServerHydrated();
    const existingList = getLiveStore().productReviews;
    const target = existingList.find((r) => r.id === cleanId);
    if (!target) {
      throw new Error('Review not found.');
    }

    const nextRating =
      patch.rating !== undefined
        ? Math.min(5, Math.max(1, Math.round(Number(patch.rating) || target.rating)))
        : target.rating;
    const nextComment =
      patch.comment !== undefined ? patch.comment.trim().slice(0, 500) : target.comment;
    const nextApproved =
      patch.isApproved !== undefined ? Boolean(patch.isApproved) : target.isApproved;

    const updated: ProductReview = {
      ...target,
      rating: nextRating,
      comment: nextComment,
      isApproved: nextApproved,
      updatedAt: new Date().toISOString(),
    };

    const next = existingList.map((r) => (r.id === cleanId ? updated : r));
    await saveAdminCollection('productReviews', next, 'community');
    return { review: updated, reviews: next };
  }

  async deleteReview(reviewId: string): Promise<ProductReview[]> {
    await ensureServerHydrated();
    const next = getLiveStore().productReviews.filter((r) => r.id !== reviewId);
    await saveAdminCollection('productReviews', next, 'community');
    return next;
  }
}
