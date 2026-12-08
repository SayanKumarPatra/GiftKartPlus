import { Link, useNavigate } from 'react-router-dom';
import { Image as ImageIcon, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../context/LanguageContext';
import { useProducts } from '../../hooks/useStoreData';
import { formatInr } from '../../utils/format';
import { calculateCartPricing } from '../../utils/pricing';
import { Button } from '../ui/Button';
import { ProductImage } from '../ui/ProductImage';
import { ProductPrice } from '../ui/ProductPrice';
import {
  CONTINUE_ACTION_BUTTON_CLASS,
  ContinueArrowIcon,
} from '../ui/CheckoutActionIcons';
import { EmptyCartView } from './EmptyCartView';

export function CartDrawer() {
  const navigate = useNavigate();
  const { customerAccount } = useAuth();
  const { pushToast } = useToast();
  const { language, t, localizeEntity, translateVariant } = useLanguage();
  const {
    items,
    isCartDrawerOpen,
    subtotalInr,
    estimatedTotalInr,
    closeCartDrawer,
    updateQuantity,
    removeItem,
  } = useCart();

  const { data: products } = useProducts();
  const productById = new Map(products.map((p) => [p.id, p]));
  const cartPricing = calculateCartPricing({
    items,
    productById,
  });

  if (!isCartDrawerOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Cart"
    >
      <div
        className="fixed inset-0 bg-[#2A0E4D]/35 backdrop-blur-xs"
        onClick={closeCartDrawer}
      />

      <aside className="relative flex h-full w-full max-w-md flex-col border-l border-[#EAE0F6] bg-white shadow-2xl lg:max-w-[440px]">
        <div className="flex items-center justify-between border-b border-[#EFE5FA] bg-gradient-to-r from-[#FAF6FF] to-[#FFF4F9] px-5 py-4 lg:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#6A11CB] text-white">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold text-[#181028]">
                {t('yourCart')}
              </h2>
              <p className="text-[11px] font-medium tabular-nums text-[#5F4B78]">
                {items.reduce((sum, i) => sum + i.quantity, 0)} {t('items')} · {language === 'bn' ? 'টাকা (₹)' : 'INR (₹)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeCartDrawer}
            aria-label={t('close')}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#5F4B78] transition-colors hover:bg-[#EBD8FF]/60 hover:text-[#6A11CB]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {items.length === 0 ? (
            <div className="flex h-full items-center justify-center">
              <EmptyCartView compact onAction={closeCartDrawer} />
            </div>
          ) : (
            <div className="space-y-4">
              {items.map((item) => (
                <div
                  key={item.cartItemId}
                  className="rounded-2xl border border-[#EBD8FF] bg-[#FDFBFF] p-3.5 shadow-xs"
                >
                  <div className="flex items-start gap-3">
                    <Link
                      to={`/product/${item.productSlug}`}
                      onClick={closeCartDrawer}
                      className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#EBD8FF] bg-white"
                    >
                      <ProductImage
                        src={item.image}
                        alt={item.productName}
                        aspectClass="h-full w-full"
                      />
                    </Link>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          to={`/product/${item.productSlug}`}
                          onClick={closeCartDrawer}
                          className="line-clamp-2 text-sm font-semibold text-[#2A0E4D] hover:text-[#6A11CB]"
                        >
                          {localizeEntity(item.productName, 'name')}
                        </Link>
                        <button
                          type="button"
                          onClick={() => removeItem(item.cartItemId)}
                          aria-label={`${t('remove')} ${localizeEntity(item.productName, 'name')}`}
                          className="rounded-lg p-1 text-[#7B6496] hover:bg-[#FFF0F6] hover:text-[#C81E68]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <p className="mt-0.5 font-mono text-[11px] text-[#7B6496]">
                        {t('sku')}: {item.productSku}
                      </p>

                      {Object.keys(item.selectedVariants).length > 0 && (
                        <p className="mt-1 text-xs text-[#5F4B78]">
                          {Object.entries(item.selectedVariants)
                            .map(([k, v]) => `${translateVariant(k)}: ${translateVariant(v)}`)
                            .join(' · ')}
                        </p>
                      )}

                      {item.personalizationDetails && (
                        <p className="mt-1 text-xs font-medium text-[#6A11CB]">
                          {language === 'bn' ? 'নোট' : 'Note'}: {item.personalizationDetails}
                        </p>
                      )}

                      {item.customPhotoFileName && (
                        <p className="mt-1 inline-flex items-center gap-1 rounded-lg bg-[#FFF0F6] px-2 py-0.5 text-[11px] font-medium text-[#FF4D8D]">
                          <ImageIcon className="h-3 w-3" />
                          <span className="truncate max-w-[160px]">{item.customPhotoFileName}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-[#F0E4FF] pt-2.5">
                    <div className="inline-flex items-center rounded-xl border border-[#EBD8FF] bg-white">
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.cartItemId, item.quantity - 1)}
                        aria-label="Decrease quantity"
                        className="flex h-8 w-8 items-center justify-center text-[#5F4B78] hover:text-[#6A11CB]"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="min-w-[28px] text-center font-mono text-xs font-bold tabular-nums text-[#2A0E4D]">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.cartItemId, item.quantity + 1)}
                        aria-label="Increase quantity"
                        className="flex h-8 w-8 items-center justify-center text-[#5F4B78] hover:text-[#6A11CB]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {(() => {
                      const matched = productById.get(item.productId);
                      const effectiveOriginalUnit =
                        matched?.compareAtPriceInr ?? item.compareAtPriceInr;
                      const lineMrp =
                        effectiveOriginalUnit &&
                        effectiveOriginalUnit > item.unitPriceInr
                          ? effectiveOriginalUnit * item.quantity
                          : undefined;
                      return (
                        <ProductPrice
                          priceInr={item.unitPriceInr * item.quantity}
                          compareAtPriceInr={lineMrp}
                          size="xs"
                        />
                      );
                    })()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-[#EBD8FF] bg-[#FAF6FF] px-5 py-4">
            <div className="space-y-1.5 text-sm">
              {cartPricing.hasProductDiscount && (
                <>
                  <div className="flex justify-between text-[#5F4B78]">
                    <span>Original Price</span>
                    <span className="font-mono tabular-nums text-[#7B6496] line-through">
                      {formatInr(cartPricing.originalSubtotalInr)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#15803D]">
                    <span>
                      Discount ({cartPricing.productDiscountPercent}%)
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      - {formatInr(cartPricing.productDiscountInr)}
                    </span>
                  </div>
                </>
              )}
              <div className="flex justify-between text-[#5F4B78]">
                <span>{t('subtotal')}</span>
                <span className="font-mono tabular-nums text-[#2A0E4D]">
                  {formatInr(subtotalInr)}
                </span>
              </div>
              <div className="flex justify-between border-t border-[#EBD8FF] pt-2 text-base font-bold text-[#2A0E4D]">
                <span>{t('total')}</span>
                <span className="font-mono tabular-nums text-[#6A11CB]">
                  {formatInr(estimatedTotalInr)}
                </span>
              </div>
              {cartPricing.hasProductDiscount && (
                <p className="rounded-lg bg-[#DCFCE7] px-2.5 py-1 text-center text-xs font-bold text-[#15803D] tabular-nums">
                  You Save: {formatInr(cartPricing.productDiscountInr)} ({cartPricing.productDiscountPercent}% OFF)
                </p>
              )}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <Link to="/cart" onClick={closeCartDrawer}>
                <Button variant="glass" fullWidth>
                  {t('viewFullCart')}
                </Button>
              </Link>
              <button
                type="button"
                onClick={() => {
                  closeCartDrawer();
                  if (!customerAccount) {
                    pushToast({
                      title: t('checkoutLoginNotice'),
                      variant: 'info',
                      compact: true,
                    });
                    navigate('/account', {
                      state: { from: '/checkout', reason: 'checkout' },
                    });
                    return;
                  }
                  navigate('/checkout');
                }}
                className={`${CONTINUE_ACTION_BUTTON_CLASS} h-11 w-full px-3 text-sm`}
              >
                <ContinueArrowIcon className="h-[18px] w-[18px]" />
                <span>{t('checkout')}</span>
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
