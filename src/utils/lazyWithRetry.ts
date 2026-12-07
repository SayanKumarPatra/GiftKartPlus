import { lazy, type ComponentType } from 'react';

const CHUNK_RELOAD_KEY = 'giftkart:chunk-reload-at';

/**
 * React.lazy wrapper with automatic single retry and stale-chunk reload recovery.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
) {
  return lazy<T>(async () => {
    try {
      return await importer();
    } catch (firstError) {
      await new Promise((resolve) => window.setTimeout(resolve, 350));
      try {
        return await importer();
      } catch (secondError) {
        if (typeof window !== 'undefined') {
          const lastReload = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
          if (Date.now() - lastReload > 10000) {
            window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
            window.location.reload();
          }
        }
        throw secondError ?? firstError;
      }
    }
  });
}
