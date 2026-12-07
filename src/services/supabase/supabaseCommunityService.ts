import type {
  AdminReviewModerationInput,
  CreateReviewResult,
  ICommunityDataService,
  ReviewUpdateInput,
} from '../local/localCommunityService';
import {
  ORDER_ADDRESS_CHANGE_ROW_LABEL,
  ORDER_ADDRESS_CHANGE_ROW_PREFIX,
  type NewsletterSubscriber,
  type ProductReview,
  type SavedAddress,
} from '../../types';
import {
  getSupabaseClient,
  isSupabaseSchemaMissingError,
  reportSchemaNotInitializedOnce,
} from '../../lib/supabase';
import { storeEvents } from '../../storage/storeEvents';
import { LocalCommunityDataService } from '../local/localCommunityService';
import {
  SCHEMA_MIGRATION_HINT,
  mapNewsletterRow,
  mapProductReviewRow,
  mapSavedAddressRow,
} from './supabaseMappers';

// Process-level concurrency guard preventing simultaneous double-submissions
// for the same (customer_id, order_id, product_id) tuple.
const inFlightReviewLocks = new Map<string, Promise<CreateReviewResult>>();

export class SupabaseCommunityDataService implements ICommunityDataService {
  private readonly fallback = new LocalCommunityDataService();

  private async getSignedInUser(): Promise<{
    id: string;
    email?: string;
    user_metadata?: Record<string, unknown>;
  } | null> {
    const client = getSupabaseClient();
    const { data } = await client.auth.getSession();
    if (data.session?.user?.id) {
      return data.session.user;
    }
    const { data: userData } = await client.auth.getUser();
    return userData.user?.id ? userData.user : null;
  }

  private async getSignedInUserId(): Promise<string | null> {
    const user = await this.getSignedInUser();
    return user?.id ?? null;
  }

  async listSavedAddresses(): Promise<SavedAddress[]> {
    const uid = await this.getSignedInUserId();
    if (!uid) {
      return this.fallback.listSavedAddresses();
    }

    const client = getSupabaseClient();
    const { data, error } = await client
      .from('customer_addresses')
      .select('*')
      .eq('customer_id', uid)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        reportSchemaNotInitializedOnce('customer_addresses');
        return this.fallback.listSavedAddresses();
      }
      throw new Error(error.message || 'Failed to load saved addresses.');
    }

    return ((data ?? []) as Record<string, unknown>[])
      .filter((row) => {
        const id = String(row.id ?? '');
        const label = String(row.label ?? '');
        return (
          label !== ORDER_ADDRESS_CHANGE_ROW_LABEL &&
          !id.startsWith(ORDER_ADDRESS_CHANGE_ROW_PREFIX)
        );
      })
      .map(mapSavedAddressRow);
  }

  async adminListCustomerAddresses(customerId: string): Promise<SavedAddress[]> {
    const cleanCustomerId = (customerId ?? '').trim();
    if (!cleanCustomerId) return [];

    const client = getSupabaseClient();
    const uid = await this.getSignedInUserId();
    if (!uid) return [];

    const { data: adminRow } = await client
      .from('admin_users')
      .select('user_id')
      .eq('user_id', uid)
      .eq('is_active', true)
      .maybeSingle();

    if (!adminRow) return [];

    const { data, error } = await client
      .from('customer_addresses')
      .select('*')
      .eq('customer_id', cleanCustomerId)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        return [];
      }
      return [];
    }

    return ((data ?? []) as Record<string, unknown>[])
      .filter((row) => {
        const id = String(row.id ?? '');
        const label = String(row.label ?? '');
        return (
          label !== ORDER_ADDRESS_CHANGE_ROW_LABEL &&
          !id.startsWith(ORDER_ADDRESS_CHANGE_ROW_PREFIX)
        );
      })
      .map(mapSavedAddressRow);
  }

  async saveAddress(address: SavedAddress): Promise<SavedAddress[]> {
    const user = await this.getSignedInUser();
    const uid = user?.id ?? null;
    if (!uid || !user) {
      return this.fallback.saveAddress(address);
    }

    const client = getSupabaseClient();
    const existing = await this.listSavedAddresses();
    const shouldBeDefault = address.isDefault || existing.length === 0;

    if (shouldBeDefault) {
      await client
        .from('customer_addresses')
        .update({ is_default: false })
        .eq('customer_id', uid);
    }

    const rowPayload = {
      id: address.id,
      customer_id: uid,
      label: address.label.trim() || 'Home',
      full_name: address.fullName.trim(),
      phone: address.phone.trim(),
      email: (address.email || user.email || '').trim(),
      address_line1: address.addressLine1.trim(),
      area: address.area.trim(),
      landmark: address.landmark?.trim() || null,
      delivery_zone_id: address.deliveryZoneId || 'zone-jalchak',
      city: address.city.trim(),
      state: address.state.trim(),
      pincode: address.pincode.trim(),
      is_default: shouldBeDefault,
      created_at: address.createdAt || new Date().toISOString(),
    };

    let { error } = await client
      .from('customer_addresses')
      .upsert(rowPayload, { onConflict: 'id' });

    // If the authenticated user's profile row in public.customers is missing (FK 23503),
    // backfill it safely under existing customers_own_insert RLS policy and retry once.
    if (error && error.code === '23503') {
      const meta = user.user_metadata ?? {};
      const fallbackEmail = (user.email || address.email || '').trim().toLowerCase();
      const fallbackName =
        address.fullName.trim() ||
        String(meta.full_name ?? meta.name ?? '').trim() ||
        fallbackEmail.split('@')[0] ||
        'GiftKart Customer';
      await client.from('customers').upsert(
        {
          id: uid,
          full_name: fallbackName,
          email: fallbackEmail,
          phone: address.phone.trim(),
          default_city: address.city.trim() || 'Jalchak',
          status: 'ACTIVE',
        },
        { onConflict: 'id' }
      );
      const retry = await client
        .from('customer_addresses')
        .upsert(rowPayload, { onConflict: 'id' });
      error = retry.error;
    }

    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        return this.fallback.saveAddress(address);
      }
      throw new Error(error.message || 'Failed to save delivery address.');
    }

    storeEvents.emit('community');
    return this.listSavedAddresses();
  }

  async deleteAddress(addressId: string): Promise<SavedAddress[]> {
    const uid = await this.getSignedInUserId();
    if (!uid) {
      return this.fallback.deleteAddress(addressId);
    }

    const client = getSupabaseClient();
    const { error } = await client
      .from('customer_addresses')
      .delete()
      .eq('id', addressId)
      .eq('customer_id', uid);

    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        return this.fallback.deleteAddress(addressId);
      }
      throw new Error(error.message || 'Failed to delete address.');
    }

    const remaining = await this.listSavedAddresses();
    if (remaining.length > 0 && !remaining.some((a) => a.isDefault)) {
      await client
        .from('customer_addresses')
        .update({ is_default: true })
        .eq('id', remaining[0].id)
        .eq('customer_id', uid);
    }

    storeEvents.emit('community');
    return this.listSavedAddresses();
  }

  async setDefaultAddress(addressId: string): Promise<SavedAddress[]> {
    const uid = await this.getSignedInUserId();
    if (!uid) {
      return this.fallback.setDefaultAddress(addressId);
    }

    const client = getSupabaseClient();
    await client
      .from('customer_addresses')
      .update({ is_default: false })
      .eq('customer_id', uid);

    const { error } = await client
      .from('customer_addresses')
      .update({ is_default: true })
      .eq('id', addressId)
      .eq('customer_id', uid);

    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        return this.fallback.setDefaultAddress(addressId);
      }
      throw new Error(error.message || 'Failed to set default address.');
    }

    storeEvents.emit('community');
    return this.listSavedAddresses();
  }

  async listNewsletterSubscribers(): Promise<NewsletterSubscriber[]> {
    const client = getSupabaseClient();
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData.session) return [];

    const { data, error } = await client
      .from('newsletter_subscribers')
      .select('*')
      .order('subscribed_at', { ascending: false });

    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        reportSchemaNotInitializedOnce('newsletter_subscribers');
        return [];
      }
      throw new Error(error.message || 'Failed to load newsletter subscribers.');
    }

    return ((data ?? []) as Record<string, unknown>[]).map(mapNewsletterRow);
  }

  async subscribeNewsletter(
    email: string
  ): Promise<{ added: boolean; subscriber: NewsletterSubscriber }> {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      throw new Error('Please enter a valid email address.');
    }

    const client = getSupabaseClient();
    const subscriber: NewsletterSubscriber = {
      id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      email: normalized,
      subscribedAt: new Date().toISOString(),
    };

    const { error } = await client.from('newsletter_subscribers').insert({
      id: subscriber.id,
      email: subscriber.email,
      subscribed_at: subscriber.subscribedAt,
    });

    if (error) {
      if (error.code === '23505') {
        return { added: false, subscriber };
      }
      if (isSupabaseSchemaMissingError(error)) {
        throw new Error(SCHEMA_MIGRATION_HINT);
      }
      throw new Error(error.message || 'Unable to subscribe right now.');
    }

    storeEvents.emit('community');
    return { added: true, subscriber };
  }

  async listReviews(productId?: string): Promise<ProductReview[]> {
    const client = getSupabaseClient();
    let query = client
      .from('product_reviews')
      .select('*')
      .order('created_at', { ascending: false });

    if (productId) {
      query = query.eq('product_id', productId);
    }

    const { data, error } = await query;
    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        reportSchemaNotInitializedOnce('product_reviews');
        return [];
      }
      throw new Error(error.message || 'Failed to load product reviews.');
    }

    return ((data ?? []) as Record<string, unknown>[]).map(mapProductReviewRow);
  }

  async listReviewsByOrder(orderId: string): Promise<ProductReview[]> {
    const cleanOrderId = (orderId || '').trim();
    if (!cleanOrderId) return [];

    const client = getSupabaseClient();
    const { data, error } = await client
      .from('product_reviews')
      .select('*')
      .eq('order_id', cleanOrderId)
      .order('created_at', { ascending: false });

    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        reportSchemaNotInitializedOnce('product_reviews');
        return [];
      }
      throw new Error(error.message || 'Failed to load order reviews.');
    }

    return ((data ?? []) as Record<string, unknown>[]).map(mapProductReviewRow);
  }

  async getRealReviewsCount(): Promise<number> {
    const client = getSupabaseClient();
    const { count, error } = await client
      .from('product_reviews')
      .select('id', { count: 'exact', head: true });

    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        reportSchemaNotInitializedOnce('product_reviews');
        return 0;
      }
      return 0;
    }

    return typeof count === 'number' ? count : 0;
  }

  async getCustomerOrderProductReview(
    orderId: string,
    productId: string
  ): Promise<ProductReview | null> {
    if (!orderId || !productId) return null;
    const client = getSupabaseClient();
    const uid = await this.getSignedInUserId();

    let query = client
      .from('product_reviews')
      .select('*')
      .eq('order_id', orderId)
      .eq('product_id', productId)
      .order('created_at', { ascending: false })
      .limit(1);

    if (uid) {
      query = query.eq('customer_id', uid);
    }

    const { data, error } = await query;
    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        reportSchemaNotInitializedOnce('product_reviews');
        return null;
      }
      throw new Error(error.message || 'Failed to check existing review.');
    }

    const row = Array.isArray(data) ? data[0] : null;
    return row ? mapProductReviewRow(row as Record<string, unknown>) : null;
  }

  /**
   * Strict non-overwriting review creation:
   *  1. Enforces in-flight concurrency lock per (customer_id, order_id, product_id)
   *  2. Checks database BEFORE inserting — returns duplicate=true if already reviewed
   *  3. Uses strict INSERT (NEVER UPSERT) so existing reviews can never be silently overwritten
   *  4. Gracefully catches PostgreSQL unique constraint violation (23505) on concurrent races
   */
  async createReview(review: ProductReview): Promise<CreateReviewResult> {
    const client = getSupabaseClient();
    const uid = await this.getSignedInUserId();
    if (!uid) {
      throw new Error('Please sign in to submit a product review.');
    }

    const orderId = (review.orderId ?? '').trim();
    const productId = (review.productId ?? '').trim();
    if (!orderId || !productId) {
      throw new Error('Order ID and Product ID are required to submit a review.');
    }

    const ratingNum = Math.round(Number(review.rating) || 0);
    if (ratingNum < 1 || ratingNum > 5) {
      throw new Error('Please select a rating between 1 and 5 stars.');
    }

    const trimmedComment = (review.comment ?? '').trim();
    if (trimmedComment.length > 500) {
      throw new Error('Comment cannot exceed 500 characters.');
    }

    const sanitizedPhotos = (Array.isArray(review.photos) ? review.photos : [])
      .filter((url) => typeof url === 'string' && url.trim().length > 0)
      .slice(0, 5);

    const lockKey = `${uid}::${orderId}::${productId}`;
    const existingInFlight = inFlightReviewLocks.get(lockKey);
    if (existingInFlight) {
      return existingInFlight;
    }

    const run = (async (): Promise<CreateReviewResult> => {
      // Step 1: Check database first for existing review by (customer_id, order_id, product_id)
      const existing = await this.getCustomerOrderProductReview(orderId, productId);
      if (existing) {
        const reviews = await this.listReviews();
        return {
          created: false,
          duplicate: true,
          review: existing,
          reviews,
        };
      }

      // Step 2: Strict INSERT (never UPSERT) so Postgres unique index guards concurrent races
      const nowIso = new Date().toISOString();
      const reviewId =
        review.id?.trim() ||
        `rev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const payload = {
        id: reviewId,
        product_id: productId,
        product_name: (review.productName ?? '').trim(),
        order_id: orderId,
        order_number: review.orderNumber?.trim() || null,
        customer_id: uid,
        customer_email: review.customerEmail?.trim().toLowerCase() ?? null,
        customer_phone: review.customerPhone?.trim() ?? null,
        author_name: review.authorName.trim() || 'Verified Customer',
        rating: ratingNum,
        comment: trimmedComment,
        photos: sanitizedPhotos,
        verified_purchase: true,
        is_approved: true,
        created_at: nowIso,
        updated_at: nowIso,
      };

      const { data, error } = await client
        .from('product_reviews')
        .insert(payload)
        .select('*')
        .single();

      if (error) {
        if (isSupabaseSchemaMissingError(error)) {
          throw new Error(SCHEMA_MIGRATION_HINT);
        }
        // PostgreSQL unique_violation (23505): another request already inserted for this order+product
        if (
          error.code === '23505' ||
          error.message.toLowerCase().includes('duplicate key')
        ) {
          const racedExisting =
            (await this.getCustomerOrderProductReview(orderId, productId)) ??
            review;
          const reviews = await this.listReviews();
          storeEvents.emit('community');
          return {
            created: false,
            duplicate: true,
            review: racedExisting,
            reviews,
          };
        }
        if (error.code === '42501') {
          throw new Error(
            'Reviews can only be submitted after your order for this product has been delivered.'
          );
        }
        throw new Error(error.message || 'Failed to submit review.');
      }

      const createdReview = data
        ? mapProductReviewRow(data as Record<string, unknown>)
        : {
            ...review,
            id: reviewId,
            customerId: uid,
            rating: ratingNum,
            comment: trimmedComment,
            photos: sanitizedPhotos,
            createdAt: nowIso,
            updatedAt: nowIso,
          };

      storeEvents.emit('community');
      const reviews = await this.listReviews();
      return {
        created: true,
        duplicate: false,
        review: createdReview,
        reviews,
      };
    })();

    inFlightReviewLocks.set(lockKey, run);
    try {
      return await run;
    } finally {
      inFlightReviewLocks.delete(lockKey);
    }
  }

  /**
   * Strict owner-scoped review update:
   *  - Requires signed-in customer session
   *  - Validates rating (1..5), comment (<=500 chars), and photos (<=5 valid URLs)
   *  - Updates ONLY editable fields (rating, comment, photos, updated_at)
   *  - Scoped by BOTH review id AND customer_id (backed by RLS reviews_customer_update)
   */
  async updateReview(
    reviewId: string,
    updates: ReviewUpdateInput
  ): Promise<{ review: ProductReview; reviews: ProductReview[] }> {
    const client = getSupabaseClient();
    const uid = await this.getSignedInUserId();
    if (!uid) {
      throw new Error('Please sign in to edit your review.');
    }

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

    const nowIso = new Date().toISOString();
    const { data, error } = await client
      .from('product_reviews')
      .update({
        rating: ratingNum,
        comment: trimmedComment,
        photos: sanitizedPhotos,
        updated_at: nowIso,
      })
      .eq('id', cleanId)
      .eq('customer_id', uid)
      .select('*')
      .single();

    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        throw new Error(SCHEMA_MIGRATION_HINT);
      }
      if (error.code === '42501' || error.code === 'PGRST116') {
        throw new Error('You can only edit reviews submitted by your own account.');
      }
      throw new Error(error.message || 'Failed to update review.');
    }

    const updatedReview = mapProductReviewRow(data as Record<string, unknown>);
    storeEvents.emit('community');
    const reviews = await this.listReviews();
    return {
      review: updatedReview,
      reviews,
    };
  }

  async upsertReview(review: ProductReview): Promise<ProductReview[]> {
    const client = getSupabaseClient();
    const uid = await this.getSignedInUserId();
    if (!uid) {
      throw new Error('Please sign in to submit a product review.');
    }

    const nowIso = new Date().toISOString();
    const payload = {
      id: review.id,
      product_id: review.productId,
      product_name: review.productName,
      order_id: review.orderId ?? null,
      order_number: review.orderNumber ?? null,
      customer_id: uid,
      customer_email: review.customerEmail?.trim().toLowerCase() ?? null,
      customer_phone: review.customerPhone?.trim() ?? null,
      author_name: review.authorName.trim() || 'Verified Customer',
      rating: Math.min(5, Math.max(1, Math.round(Number(review.rating) || 5))),
      comment: review.comment.trim(),
      photos: Array.isArray(review.photos) ? review.photos : [],
      verified_purchase: true,
      is_approved: true,
      created_at: review.createdAt ?? nowIso,
      updated_at: nowIso,
    };

    const { error } = await client
      .from('product_reviews')
      .upsert(payload, { onConflict: 'id' });

    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        throw new Error(SCHEMA_MIGRATION_HINT);
      }
      if (error.code === '42501') {
        throw new Error(
          'Reviews can only be submitted after your order for this product has been delivered.'
        );
      }
      throw new Error(error.message || 'Failed to submit review.');
    }

    storeEvents.emit('community');
    return this.listReviews();
  }

  async adminUpdateReview(
    reviewId: string,
    patch: AdminReviewModerationInput
  ): Promise<{ review: ProductReview; reviews: ProductReview[] }> {
    const client = getSupabaseClient();
    const uid = await this.getSignedInUserId();
    if (!uid) {
      throw new Error('Admin sign-in required.');
    }

    const { data: adminRow } = await client
      .from('admin_users')
      .select('user_id')
      .eq('user_id', uid)
      .eq('is_active', true)
      .maybeSingle();

    if (!adminRow) {
      throw new Error('Only the authorized GiftKart administrator can moderate reviews.');
    }

    const cleanId = (reviewId ?? '').trim();
    if (!cleanId) {
      throw new Error('Review ID is required.');
    }

    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.isApproved !== undefined) {
      updatePayload.is_approved = Boolean(patch.isApproved);
    }
    if (patch.comment !== undefined) {
      const trimmed = patch.comment.trim();
      if (trimmed.length > 500) {
        throw new Error('Comment cannot exceed 500 characters.');
      }
      updatePayload.comment = trimmed;
    }
    if (patch.rating !== undefined) {
      const ratingNum = Math.round(Number(patch.rating) || 0);
      if (ratingNum < 1 || ratingNum > 5) {
        throw new Error('Rating must be between 1 and 5 stars.');
      }
      updatePayload.rating = ratingNum;
    }

    const { data, error } = await client
      .from('product_reviews')
      .update(updatePayload)
      .eq('id', cleanId)
      .select('*')
      .single();

    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        throw new Error(SCHEMA_MIGRATION_HINT);
      }
      throw new Error(error.message || 'Failed to update review.');
    }

    const updatedReview = mapProductReviewRow(data as Record<string, unknown>);
    storeEvents.emit('community');
    const reviews = await this.listReviews();
    return { review: updatedReview, reviews };
  }

  async deleteReview(reviewId: string): Promise<ProductReview[]> {
    const client = getSupabaseClient();
    const uid = await this.getSignedInUserId();
    if (!uid) {
      throw new Error('Admin sign-in required to delete reviews.');
    }

    const { data: adminRow } = await client
      .from('admin_users')
      .select('user_id')
      .eq('user_id', uid)
      .eq('is_active', true)
      .maybeSingle();

    if (!adminRow) {
      throw new Error('Only the authorized GiftKart administrator can delete reviews.');
    }

    const { error } = await client.from('product_reviews').delete().eq('id', reviewId);
    if (error) {
      if (isSupabaseSchemaMissingError(error)) {
        throw new Error(SCHEMA_MIGRATION_HINT);
      }
      throw new Error(error.message || 'Failed to delete review.');
    }

    storeEvents.emit('community');
    return this.listReviews();
  }
}
