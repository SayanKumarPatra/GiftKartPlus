import { Suspense, useEffect } from 'react';
import {
  BrowserRouter,
  Route,
  Routes,
  useLocation,
  useNavigationType,
} from 'react-router-dom';
import { lazyWithRetry } from '../utils/lazyWithRetry';

// Top-level Panel Code Splitting:
// Customer Storefront, Admin Panel, and Delivery Portal download ONLY their own shell, CSS, and providers.
const StorefrontPanelShell = lazyWithRetry(() =>
  import('../panels/StorefrontPanelShell').then((m) => ({
    default: m.StorefrontPanelShell,
  }))
);
const AdminPanelShell = lazyWithRetry(() =>
  import('../panels/AdminPanelShell').then((m) => ({
    default: m.AdminPanelShell,
  }))
);
const DeliveryPanelShell = lazyWithRetry(() =>
  import('../panels/DeliveryPanelShell').then((m) => ({
    default: m.DeliveryPanelShell,
  }))
);

function PanelBootFallback() {
  return (
    <div
      aria-label="Loading GiftKart"
      className="flex min-h-[55vh] w-full items-center justify-center px-4 py-12"
    >
      <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#EBD8FF] border-t-[#6A11CB]" />
    </div>
  );
}

function ScrollManager() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();

  useEffect(() => {
    // Only reset scroll on forward PUSH navigations; preserve position on browser Back/Forward (POP)
    if (navigationType === 'PUSH') {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [pathname, navigationType]);

  return null;
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <ScrollManager />
      <Suspense fallback={<PanelBootFallback />}>
        <Routes>
          {/* Standalone Isolated GiftKart Delivery Portal (/Delivery & /delivery) */}
          <Route path="/delivery/*" element={<DeliveryPanelShell />} />

          {/* Isolated GiftKart Admin Panel (/admin & /admin/*) */}
          <Route path="/admin/*" element={<AdminPanelShell />} />

          {/* Isolated Customer Storefront (/) */}
          <Route path="/*" element={<StorefrontPanelShell />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
