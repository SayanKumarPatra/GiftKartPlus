import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    __GIFTKART_BOOTED__?: boolean;
  }
}

interface RootErrorBoundaryState {
  hasError: boolean;
}

class RootErrorBoundary extends Component<
  { children: ReactNode },
  RootErrorBoundaryState
> {
  state: RootErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): RootErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[GiftKart] Render error recovered by boundary:', error, info);
    const msg = String(error?.message || '');
    const isStaleBundleMismatch =
      msg.includes("reading 'useContext'") ||
      msg.includes('Invalid hook call') ||
      msg.includes('Failed to fetch dynamically imported module') ||
      msg.includes('Importing a module script failed');

    if (isStaleBundleMismatch) {
      try {
        const key = 'gk_stale_chunk_reload_at';
        const last = Number(window.sessionStorage.getItem(key) || '0');
        if (Date.now() - last > 10_000) {
          window.sessionStorage.setItem(key, String(Date.now()));
          window.location.reload();
        }
      } catch {
        // Fall through to manual Reload GiftKart UI
      }
    }
  }

  handleRecover = () => {
    const tasks: Promise<unknown>[] = [];
    try {
      if ('caches' in window) {
        tasks.push(
          caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        );
      }
      if ('serviceWorker' in navigator) {
        tasks.push(
          navigator.serviceWorker
            .getRegistrations()
            .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        );
      }
    } catch {
      // Ignore cleanup errors
    }
    void Promise.all(tasks)
      .catch(() => {})
      .finally(() => {
        window.location.reload();
      });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh flex-col items-center justify-center bg-gradient-to-b from-[#FDE4EC] via-[#F9ECFF] to-[#F5ECFF] px-6 text-center text-[#2B0B4E]">
          <img
            src="/assets/aistudio/GiftKart_Gift_Cart_Logo_604a8052.png"
            alt="GiftKart"
            className="h-14 w-auto object-contain"
          />
          <p className="mt-4 max-w-xs text-sm font-semibold text-[#594A6B]">
            Something went wrong while loading GiftKart. Tap below to refresh.
          </p>
          <button
            type="button"
            onClick={this.handleRecover}
            className="mt-4 rounded-full bg-[#6A11CB] px-6 py-2.5 text-sm font-bold text-white shadow-sm active:scale-95"
          >
            Reload GiftKart
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

window.__GIFTKART_BOOTED__ = true;
try {
  window.sessionStorage.removeItem('gk_boot_recovered_v10');
} catch {
  // Ignore restricted sessionStorage
}

createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>
);
