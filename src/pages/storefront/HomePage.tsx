import { Suspense, lazy } from 'react';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { HomepageOfferPopup } from '../../components/storefront/HomepageOfferPopup';

const LazyMobileHomePage = lazy(() =>
  import('../../components/storefront/MobileHomePage').then((m) => ({
    default: m.MobileHomePage,
  }))
);

const LazyDesktopHomePage = lazy(() =>
  import('../../components/storefront/HomeSections').then((m) => ({
    default: function DesktopHomeSections() {
      return (
        <>
          <m.HeroSliderSection />
          <m.ShopByCategorySection />
          <m.TrendingGiftsSection />
          <m.ProductListingSection />
        </>
      );
    },
  }))
);

function MobileHomeSkeleton() {
  return (
    <div className="w-full bg-white px-3 pt-1 pb-3">
      <div className="h-4 w-40 animate-pulse rounded bg-[#F3E8FF]" />
      <div className="mt-1.5 h-[40px] w-full animate-pulse rounded-full bg-[#F5EEFF]" />
      <div className="mt-2 aspect-[2.55/1] w-full animate-pulse rounded-2xl bg-[#EBD8FF]/65" />
      <div className="mt-3 grid grid-cols-5 gap-1.5">
        {Array.from({ length: 10 }).map((_, idx) => (
          <div key={idx} className="flex flex-col items-center gap-1">
            <div className="h-12 w-12 animate-pulse rounded-xl bg-[#F5EEFF]" />
            <div className="h-2.5 w-10 animate-pulse rounded bg-[#EBD8FF]/70" />
          </div>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="overflow-hidden rounded-2xl border border-[#EFE3FF] bg-white p-1.5"
          >
            <div className="aspect-square animate-pulse rounded-xl bg-[#F4EBFF]" />
            <div className="mt-1.5 h-3.5 w-4/5 animate-pulse rounded bg-[#F4EBFF]" />
            <div className="mt-1 h-3.5 w-1/2 animate-pulse rounded bg-[#F4EBFF]" />
          </div>
        ))}
      </div>
    </div>
  );
}

function DesktopHomeSkeleton() {
  return (
    <div className="mx-auto max-w-[1360px] space-y-6 px-6 py-5 xl:px-8">
      <div className="h-[300px] w-full animate-pulse rounded-[22px] bg-[#F4ECFF] xl:h-[360px]" />
      <div className="grid grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="h-16 animate-pulse rounded-2xl bg-[#FAF5FF]" />
        ))}
      </div>
      <div className="grid grid-cols-5 gap-5">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div key={idx} className="h-40 animate-pulse rounded-2xl bg-[#FAF5FF]" />
        ))}
      </div>
      <div className="grid grid-cols-4 gap-4 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div key={idx} className="h-[300px] animate-pulse rounded-2xl bg-[#FAF5FF]" />
        ))}
      </div>
    </div>
  );
}

export function HomePage() {
  const isDesktop = useIsDesktop();

  return (
    <div className="w-full">
      {isDesktop ? (
        <Suspense fallback={<DesktopHomeSkeleton />}>
          <LazyDesktopHomePage />
        </Suspense>
      ) : (
        <Suspense fallback={<MobileHomeSkeleton />}>
          <LazyMobileHomePage />
        </Suspense>
      )}
      <HomepageOfferPopup />
    </div>
  );
}
