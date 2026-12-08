import { memo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Heart, Share2, ShoppingCart } from 'lucide-react';
import type { Product } from '../../types';
import { ProductImage } from '../ui/ProductImage';
import { ProductPrice } from '../ui/ProductPrice';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../context/LanguageContext';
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
    <article className="group flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-[#ECE4F5] bg-white shadow-[0_1px_4px_rgba(43,11,78,0.04)] transition-all duration-200 hover:border-[#D7B9FA] hover:shadow-[0_12px_26px_-12px_rgba(106,17,203,0.18)] lg:rounded-2xl lg:hover:-translate-y-0.5 lg:hover:shadow-[0_16px_32px_-16px_rgba(106,17,203,0.2)]">
      {/* Flush Product Image (Compact on Mobile, Crisp Pure-White Square on Desktop) */}
      <div className="relative overflow-hidden bg-[#FAF7FD] lg:border-b lg:border-[#F4ECFC] lg:bg-white">
        <Link to={`/product/${product.slug}`} className="block lg:p-2">
          <ProductImage
            src={product.images[0]}
            alt={displayName}
            aspectClass="aspect-[5/4] lg:aspect-square"
            priority={priority}
          />
        </Link>

        <div className="absolute right-1.5 top-1.5 flex flex-col gap-1 lg:right-2.5 lg:top-2.5 lg:gap-1.5">
          <button
            type="button"
            onClick={handleWishlistClick}
            aria-label={saved ? t('removeFromWishlist') : t('saveToWishlist')}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/95 text-[#2B0B4E] shadow-xs transition-transform duration-150 hover:scale-105 lg:h-8.5 lg:w-8.5 lg:border lg:border-[#EFE5FA]"
          >
            <Heart
              className={`h-3.5 w-3.5 lg:h-4 lg:w-4 ${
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
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/95 text-[#6A11CB] shadow-xs transition-transform duration-150 hover:scale-105 hover:text-[#FF4D8D] lg:h-8.5 lg:w-8.5 lg:border lg:border-[#EFE5FA]"
          >
            <Share2 className="h-3 w-3 stroke-[2.2] lg:h-3.5 lg:w-3.5" />
          </button>
        </div>
      </div>

      {/* Compact Clean Modern E-Commerce Card Body */}
      <div className={`flex min-w-0 flex-1 flex-col ${compact ? 'p-1.5 lg:p-3' : 'p-1.5 lg:p-3.5'}`}>
        {displayCategory && (
          <p className="truncate text-[10px] font-semibold text-[#6A11CB] lg:text-[11px]">
            {displayCategory}
          </p>
        )}

        <Link
          to={`/product/${product.slug}`}
          className={`mt-0.5 line-clamp-2 font-semibold leading-[1.24] text-[#1E1035] transition-colors hover:text-[#6A11CB] lg:mt-1 lg:font-bold lg:leading-[1.35] ${
            compact ? 'text-[11.5px] lg:text-[13px]' : 'text-[11.5px] lg:text-[14px]'
          }`}
        >
          {displayName}
        </Link>

        <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-1 lg:mt-2">
          <ProductPrice
            priceInr={product.priceInr}
            compareAtPriceInr={product.compareAtPriceInr}
            size={compact ? 'xs' : 'sm'}
          />
          {product.stockCount <= 0 && (
            <span className="text-[10px] font-semibold text-[#C81E68] lg:text-[11px]">
              {t('outOfStock')}
            </span>
          )}
        </div>

        {/* Bottom Full-Width Add to Cart / Go to Cart Button — Desktop Only (Hidden on Mobile) */}
        <div className={`mt-auto hidden lg:block ${compact ? 'pt-2.5' : 'pt-3'}`}>
          <button
            type="button"
            onClick={handleAddToCart}
            disabled={!isInCart && product.stockCount <= 0}
            className={`flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 font-bold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${
              compact ? 'h-9 text-[12px]' : 'h-[38px] text-[12.5px]'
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
