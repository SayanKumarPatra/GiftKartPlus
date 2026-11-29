import { memo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Heart, Share2, ShoppingCart } from 'lucide-react';
import type { Product } from '../../types';
import { ProductImage } from '../ui/ProductImage';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatInr } from '../../utils/format';
import { openProductShare } from './ProductShareModal';

interface ProductCardProps {
  product: Product;
  categoryLabel?: string;
  compact?: boolean;
  priority?: boolean;
}

export const ProductCard = memo(function ProductCard({
  product,
  categoryLabel,
  compact = false,
  priority = false,
}: ProductCardProps) {
  const { items, addToCart, toggleWishlist, isWishlisted } = useCart();
  const { customerAccount } = useAuth();
  const { pushToast } = useToast();
  const { t, translateCategory, localizeEntity } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const saved = isWishlisted(product.id);
  const isInCart = items.some((item) => item.productId === product.id);

  const displayName = localizeEntity(product.name, 'name', product.translations);
  const displayCategory = categoryLabel ? translateCategory(categoryLabel) : undefined;

  function handleAddToCart() {
    if (isInCart) {
      navigate('/cart');
      return;
    }
    const defaultVariants: Record<string, string> = {};
    product.variants.forEach((group) => {
      if (group.options.length > 0) {
        defaultVariants[group.name] = group.options[0];
      }
    });
    addToCart(product, { quantity: 1, selectedVariants: defaultVariants });
    pushToast({
      title: t('addedToCart'),
      variant: 'success',
      compact: true,
    });
  }

  function handleWishlistClick() {
    if (!customerAccount) {
      navigate('/account', {
        state: {
          from: `${location.pathname}${location.search}`,
          reason: 'wishlist',
        },
      });
      return;
    }
    toggleWishlist(product.id);
  }

  return (
    <article className="group flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-[#ECE4F5] bg-white shadow-[0_1px_4px_rgba(43,11,78,0.04)] transition-all duration-200 hover:border-[#D7B9FA] hover:shadow-[0_12px_26px_-12px_rgba(106,17,203,0.18)]">
      {/* Flush Square Product Image + Top-Right Circular Wishlist Toggle */}
      <div className="relative overflow-hidden bg-[#FAF7FD]">
        <Link to={`/product/${product.slug}`} className="block">
          <ProductImage
            src={product.images[0]}
            alt={displayName}
            aspectClass="aspect-square"
            priority={priority}
          />
        </Link>

        <div className="absolute right-2 top-2 flex flex-col gap-1.5 sm:right-2.5 sm:top-2.5">
          <button
            type="button"
            onClick={handleWishlistClick}
            aria-label={saved ? t('removeFromWishlist') : t('saveToWishlist')}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/95 text-[#2B0B4E] shadow-xs transition-transform duration-150 hover:scale-105"
          >
            <Heart
              className={`h-4 w-4 ${
                saved ? 'fill-[#FF4D8D] text-[#FF4D8D]' : 'text-[#2B0B4E]'
              }`}
            />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              openProductShare(product);
            }}
            aria-label={`${t('share')} ${displayName}`}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/95 text-[#6A11CB] shadow-xs transition-transform duration-150 hover:scale-105 hover:text-[#FF4D8D]"
          >
            <Share2 className="h-3.5 w-3.5 stroke-[2.2]" />
          </button>
        </div>
      </div>

      {/* Compact Clean Modern E-Commerce Card Body */}
      <div className={`flex min-w-0 flex-1 flex-col ${compact ? 'p-2 sm:p-2.5' : 'p-2 sm:p-2.5'}`}>
        {displayCategory && (
          <p className="truncate text-[10px] font-semibold text-[#6A11CB] sm:text-[10.5px]">
            {displayCategory}
          </p>
        )}

        <Link
          to={`/product/${product.slug}`}
          className={`mt-0.5 line-clamp-2 font-semibold leading-[1.28] text-[#1E1035] transition-colors hover:text-[#6A11CB] ${
            compact ? 'text-[12px] sm:text-[12.5px]' : 'text-[12.5px] sm:text-[13.5px]'
          }`}
        >
          {displayName}
        </Link>

        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-1.5">
          <div className="flex items-baseline gap-1.5">
            <span
              className={`font-bold tabular-nums text-[#1E1035] ${
                compact ? 'text-[13.5px] sm:text-[14px]' : 'text-[14.5px] sm:text-[15px]'
              }`}
            >
              {formatInr(product.priceInr)}
            </span>
            {(product.compareAtPriceInr ?? 0) > product.priceInr && (
              <span className="text-[11px] font-medium tabular-nums text-[#8B7AA0] line-through">
                {formatInr(product.compareAtPriceInr!)}
              </span>
            )}
          </div>
          {product.stockCount <= 0 && (
            <span className="text-[10.5px] font-semibold text-[#C81E68] sm:text-[11px]">
              {t('outOfStock')}
            </span>
          )}
        </div>

        {/* Bottom Full-Width Add to Cart / Go to Cart Button */}
        <div className={`mt-auto ${compact ? 'pt-1.5' : 'pt-2'}`}>
          <button
            type="button"
            onClick={handleAddToCart}
            disabled={!isInCart && product.stockCount <= 0}
            className={`flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:px-3 ${
              compact ? 'h-8 text-[11px] sm:text-[11.5px]' : 'h-[34px] text-[12px] sm:text-[12.5px]'
            } ${
              isInCart
                ? 'border border-[#6A11CB] bg-[#F5ECFF] text-[#6A11CB] hover:bg-[#EDE0FF]'
                : 'bg-[#6A11CB] text-white hover:bg-[#550DA8] active:bg-[#440A8A]'
            }`}
          >
            <ShoppingCart className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {isInCart
                ? t('goToCart')
                : product.stockCount > 0
                  ? t('addToCart')
                  : t('outOfStock')}
            </span>
          </button>
        </div>
      </div>
    </article>
  );
});
