import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Search, X } from 'lucide-react';
import { services } from '../../services/registry';
import type { Product } from '../../types';
import { ProductImage } from '../ui/ProductImage';
import { ProductPrice } from '../ui/ProductPrice';
import { useLanguage } from '../../context/LanguageContext';

interface SearchOverlayProps {
  open: boolean;
  onClose: () => void;
}

export function SearchOverlay({ open, onClose }: SearchOverlayProps) {
  const { t, localizeEntity } = useLanguage();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Product[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    let active = true;
    setIsSearching(true);
    void services.catalog
      .getProducts({ search: query })
      .then((items) => {
        if (active) {
          setResults(items.slice(0, 6));
        }
      })
      .finally(() => {
        if (active) {
          setIsSearching(false);
        }
      });
    return () => {
      active = false;
    };
  }, [open, query]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    if (open) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#1E1035]/40 px-4 pt-16 backdrop-blur-xs sm:pt-24 lg:pt-20"
      role="dialog"
      aria-modal="true"
      aria-label={t('search')}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-3xl border border-[#EAE0F6] bg-white p-5 shadow-2xl shadow-[#2B0B4E]/18 lg:rounded-2xl lg:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 rounded-2xl border border-[#DFD2F2] bg-[#FAF8FC] px-4 py-2.5 transition-colors focus-within:border-[#6A11CB] focus-within:bg-white lg:rounded-full lg:py-3">
          <Search className="h-5 w-5 shrink-0 text-[#6A11CB]" />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('searchDesktopPlaceholder')}
            className="w-full bg-transparent text-sm text-[#2A0E4D] placeholder:text-[#7B6496] focus:outline-none sm:text-base"
          />
          <kbd className="hidden rounded-md border border-[#E5D6FA] bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-[#7A6894] lg:inline-block">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#5F4B78] transition-colors hover:bg-[#EBD8FF]/70 hover:text-[#6A11CB]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 max-h-[60vh] overflow-y-auto">
          {isSearching ? (
            <p className="py-8 text-center text-sm text-[#5F4B78]">{t('loading')}</p>
          ) : results.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#5F4B78]">
              {t('noSearchResults')}
              {query ? ` ("${query}")` : ''}
            </p>
          ) : (
            <ul className="divide-y divide-[#F0E4FF]">
              {results.map((product) => {
                const productName = localizeEntity(product.name, 'name', product.translations);
                const shortDesc = localizeEntity(
                  product.shortDescription,
                  'shortDescription',
                  product.translations
                );
                return (
                  <li key={product.id}>
                    <Link
                      to={`/product/${product.slug}`}
                      onClick={onClose}
                      className="flex items-center justify-between gap-4 rounded-2xl px-2.5 py-3 transition-colors hover:bg-[#FAF6FF]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[#EBD8FF] bg-[#FAF6FF]">
                          <ProductImage
                            src={product.images[0]}
                            alt={productName}
                            aspectClass="h-full w-full"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#2A0E4D]">
                            {productName}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-[#5F4B78]">
                            <span className="font-mono">{product.sku}</span> · {shortDesc}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <ProductPrice
                          priceInr={product.priceInr}
                          compareAtPriceInr={product.compareAtPriceInr}
                          size="xs"
                        />
                        <ArrowRight className="h-4 w-4 text-[#FF4D8D]" />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EBD8FF]/80 pt-3 text-xs text-[#5F4B78]">
          <span>INR (₹)</span>
          <Link
            to={query.trim() ? `/search?search=${encodeURIComponent(query.trim())}` : '/search'}
            onClick={onClose}
            className="inline-flex items-center gap-1 font-semibold text-[#6A11CB] hover:text-[#FF4D8D]"
          >
            <span>{t('viewAll')}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
