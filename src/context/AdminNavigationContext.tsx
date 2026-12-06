import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import {
  closeTopHistoryOverlay,
  hasActiveHistoryOverlay,
} from '../hooks/useHistoryOverlay';

const ADMIN_STACK_STORAGE_KEY = 'giftkart:admin-nav-stack-v1';

interface AdminNavigationContextValue {
  /** Number of Admin routes currently in the isolated Admin Panel history stack */
  historyDepth: number;
  /** True if there is a previous Admin route to return to */
  canGoBackInAdmin: boolean;
  /**
   * Unified Back action for Admin App Back buttons (mobile header, desktop header, detail views).
   * 1. Closes top-most modal/drawer/popup if open.
   * 2. Pops real browser history if a prior Admin Panel page exists.
   * 3. Falls back safely to `fallbackPath` inside Admin Panel (never exits to Customer Storefront).
   */
  goBack: (fallbackPath?: string) => void;
  /**
   * Intentional exit from Admin Panel (e.g. clicking "View Live Store" or "Sign Out").
   * Clears Admin Panel stack cleanly and navigates without triggering the root guard.
   */
  exitAdminPanel: (targetPath: string, options?: { replace?: boolean }) => void;
  /** Brief non-intrusive toast message when Mobile Back hits the Admin Dashboard root */
  boundaryNotice: string | null;
  dismissBoundaryNotice: () => void;
}

const AdminNavigationContext = createContext<AdminNavigationContextValue | null>(null);

function normalizeAdminFullPath(pathname: string, search: string): string {
  const cleanPath = pathname.length > 1 && pathname.endsWith('/')
    ? pathname.slice(0, -1)
    : pathname;
  return `${cleanPath}${search || ''}`;
}

/**
 * Resolves the safe parent route inside Admin Panel when there is no prior
 * in-panel history (e.g. user opened a deep link directly).
 */
export function resolveAdminDefaultParent(pathname: string, search: string): string {
  const params = new URLSearchParams(search);

  if (pathname.startsWith('/admin/orders')) {
    if (params.has('orderId')) {
      params.delete('orderId');
      const qs = params.toString();
      return qs ? `/admin/orders?${qs}` : '/admin/orders';
    }
    return '/admin';
  }

  if (pathname.startsWith('/admin/customers')) {
    if (params.has('customerId') || params.has('email')) {
      params.delete('customerId');
      params.delete('email');
      const qs = params.toString();
      return qs ? `/admin/customers?${qs}` : '/admin/customers';
    }
    return '/admin';
  }

  if (
    pathname.startsWith('/admin/security') ||
    pathname.startsWith('/admin/recently-deleted')
  ) {
    return '/admin/settings';
  }

  return '/admin';
}

function readStoredAdminStack(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(ADMIN_STACK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.startsWith('/admin'))
      .slice(-40);
  } catch {
    return [];
  }
}

function writeStoredAdminStack(stack: string[]) {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(ADMIN_STACK_STORAGE_KEY, JSON.stringify(stack.slice(-40)));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearAdminNavigationStack() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(ADMIN_STACK_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function AdminNavigationProvider({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();

  const currentFullPath = normalizeAdminFullPath(location.pathname, location.search);

  const stackRef = useRef<string[]>([]);
  const initializedStackRef = useRef(false);
  if (!initializedStackRef.current) {
    initializedStackRef.current = true;
    const stored = readStoredAdminStack();
    if (stored.length > 0 && stored[stored.length - 1] === currentFullPath) {
      stackRef.current = stored;
    } else if (stored.length > 0) {
      stackRef.current = [...stored, currentFullPath];
    } else {
      stackRef.current = [currentFullPath];
    }
    writeStoredAdminStack(stackRef.current);
  }

  const [historyDepth, setHistoryDepth] = useState<number>(stackRef.current.length);
  const [boundaryNotice, setBoundaryNotice] = useState<string | null>(null);

  const boundaryNoticeTimerRef = useRef<number | null>(null);
  const intentionalExitRef = useRef(false);
  const latestLocationRef = useRef({ pathname: location.pathname, search: location.search });
  latestLocationRef.current = { pathname: location.pathname, search: location.search };

  const showBoundaryNotice = useCallback((msg: string) => {
    setBoundaryNotice(msg);
    if (boundaryNoticeTimerRef.current) {
      window.clearTimeout(boundaryNoticeTimerRef.current);
    }
    boundaryNoticeTimerRef.current = window.setTimeout(() => {
      setBoundaryNotice(null);
      boundaryNoticeTimerRef.current = null;
    }, 2800);
  }, []);

  const dismissBoundaryNotice = useCallback(() => {
    setBoundaryNotice(null);
    if (boundaryNoticeTimerRef.current) {
      window.clearTimeout(boundaryNoticeTimerRef.current);
      boundaryNoticeTimerRef.current = null;
    }
  }, []);

  // Track every route transition inside Admin Panel
  useEffect(() => {
    const full = normalizeAdminFullPath(location.pathname, location.search);
    if (!full.startsWith('/admin')) return;

    const stack = [...stackRef.current];
    const last = stack[stack.length - 1];

    if (navigationType === 'PUSH') {
      if (last !== full) {
        stack.push(full);
      }
    } else if (navigationType === 'REPLACE') {
      if (stack.length > 0) {
        stack[stack.length - 1] = full;
      } else {
        stack.push(full);
      }
    } else if (navigationType === 'POP') {
      // Find matching entry going backwards in our Admin stack
      const prevIdx = stack.lastIndexOf(full, stack.length - 2);
      if (prevIdx >= 0) {
        stack.splice(prevIdx + 1);
      } else if (last !== full) {
        // User navigated forward or jumped via browser history to an Admin URL
        stack.push(full);
      }
    }

    stackRef.current = stack.slice(-40);
    writeStoredAdminStack(stackRef.current);
    setHistoryDepth(stackRef.current.length);
  }, [location.pathname, location.search, location.key, navigationType]);

  // Arm an isolated Admin Panel root boundary guard in window.history on mount
  // so pressing Android Mobile Back / Browser Back at the bottom of the Admin stack
  // NEVER unexpectedly kicks the logged-in Admin out of the panel or logs them out.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const existingState =
      window.history.state && typeof window.history.state === 'object'
        ? (window.history.state as Record<string, unknown>)
        : {};

    // Only arm the boundary once per panel entry (avoid duplicate stacking on fast refresh)
    if (!existingState.__gkAdminActive && !existingState.__gkAdminBoundary) {
      window.history.replaceState(
        {
          ...existingState,
          __gkAdminBoundary: true,
        },
        '',
        window.location.href
      );
      window.history.pushState(
        {
          ...existingState,
          __gkAdminBoundary: false,
          __gkAdminActive: true,
        },
        '',
        window.location.href
      );
    }

    const handleAdminBoundaryPop = (event: PopStateEvent) => {
      if (intentionalExitRef.current) return;
      if (hasActiveHistoryOverlay()) return;

      const state =
        event.state && typeof event.state === 'object'
          ? (event.state as Record<string, unknown>)
          : {};

      if (state.__gkAdminBoundary === true) {
        const { pathname, search } = latestLocationRef.current;
        const isRootDashboard = pathname === '/admin' || pathname === '/admin/';

        if (isRootDashboard) {
          // Re-arm the active guard above the boundary and remain safely on Admin Dashboard
          window.history.pushState(
            {
              ...state,
              __gkAdminBoundary: false,
              __gkAdminActive: true,
            },
            '',
            '/admin'
          );
          showBoundaryNotice(
            'You are on Admin Dashboard. Use Sign Out or View Live Store to exit.'
          );
        } else {
          // Deep-linked into a subpage with no prior history: navigate cleanly to safe parent inside Admin Panel
          const parentPath = resolveAdminDefaultParent(pathname, search);
          window.history.pushState(
            {
              ...state,
              __gkAdminBoundary: false,
              __gkAdminActive: true,
            },
            '',
            parentPath
          );
          navigate(parentPath, { replace: true });
        }
      }
    };

    window.addEventListener('popstate', handleAdminBoundaryPop);
    return () => {
      window.removeEventListener('popstate', handleAdminBoundaryPop);
      if (boundaryNoticeTimerRef.current) {
        window.clearTimeout(boundaryNoticeTimerRef.current);
      }
    };
  }, [navigate, showBoundaryNotice]);

  const goBack = useCallback(
    (fallbackPath?: string) => {
      // 1. Always close any open modal / drawer / popup / dropdown first
      if (closeTopHistoryOverlay()) {
        return;
      }

      // 2. If there is a real previous page inside Admin Panel history, pop it via browser history
      if (stackRef.current.length > 1) {
        navigate(-1);
        return;
      }

      // 3. No prior in-panel history (e.g. deep link): safely navigate to parent / Dashboard inside Admin Panel
      const { pathname, search } = latestLocationRef.current;
      const safeTarget = fallbackPath || resolveAdminDefaultParent(pathname, search);
      navigate(safeTarget, { replace: true });
    },
    [navigate]
  );

  const exitAdminPanel = useCallback(
    (targetPath: string, options?: { replace?: boolean }) => {
      intentionalExitRef.current = true;
      clearAdminNavigationStack();
      navigate(targetPath, { replace: options?.replace });
    },
    [navigate]
  );

  const value = useMemo<AdminNavigationContextValue>(
    () => ({
      historyDepth,
      canGoBackInAdmin: historyDepth > 1,
      goBack,
      exitAdminPanel,
      boundaryNotice,
      dismissBoundaryNotice,
    }),
    [historyDepth, goBack, exitAdminPanel, boundaryNotice, dismissBoundaryNotice]
  );

  return (
    <AdminNavigationContext.Provider value={value}>
      {children}
    </AdminNavigationContext.Provider>
  );
}

export function useAdminNavigation(): AdminNavigationContextValue {
  const ctx = useContext(AdminNavigationContext);
  const navigate = useNavigate();
  const location = useLocation();

  if (ctx) return ctx;

  // Safe fallback if ever invoked outside AdminLayout
  return {
    historyDepth: 1,
    canGoBackInAdmin: false,
    goBack: (fallbackPath?: string) => {
      if (closeTopHistoryOverlay()) return;
      navigate(
        fallbackPath || resolveAdminDefaultParent(location.pathname, location.search),
        { replace: true }
      );
    },
    exitAdminPanel: (targetPath: string, options?: { replace?: boolean }) => {
      clearAdminNavigationStack();
      navigate(targetPath, { replace: options?.replace });
    },
    boundaryNotice: null,
    dismissBoundaryNotice: () => {},
  };
}
