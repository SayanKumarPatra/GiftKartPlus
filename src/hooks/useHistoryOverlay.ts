import { useEffect, useRef } from 'react';

interface OverlayEntry {
  id: string;
  onClose: () => void;
  closedByPop: boolean;
}

const overlayStack: OverlayEntry[] = [];
let overlaySeq = 0;
let listenerInstalled = false;
let suppressNextPopCount = 0;

function getStateOverlayId(state: unknown): string | null {
  if (!state || typeof state !== 'object') return null;
  const val = (state as Record<string, unknown>).__gkOverlayId;
  return typeof val === 'string' && val.length > 0 ? val : null;
}

function handleOverlayPopState(event: PopStateEvent) {
  if (suppressNextPopCount > 0) {
    suppressNextPopCount -= 1;
    // Internal programmatic cleanup pop when a user clicked X / Cancel / Save.
    // Stop propagation so React Router / panel boundary guards ignore this sentinel pop.
    event.stopImmediatePropagation();
    return;
  }

  if (overlayStack.length === 0) return;

  const top = overlayStack[overlayStack.length - 1];
  const currentId = getStateOverlayId(window.history.state);

  // If the current history state is NOT our top overlay sentinel, the user pressed Back
  // past this overlay. Pop it from the stack, close ONLY this top-most overlay, and stop
  // propagation so the underlying page or panel is NOT navigated away from.
  if (currentId !== top.id) {
    overlayStack.pop();
    top.closedByPop = true;
    event.stopImmediatePropagation();
    top.onClose();
  }
}

function ensureOverlayListener() {
  if (listenerInstalled || typeof window === 'undefined') return;
  listenerInstalled = true;
  // Capture phase ensures overlays intercept Back BEFORE React Router or panel guards
  window.addEventListener('popstate', handleOverlayPopState, true);
}

export function hasActiveHistoryOverlay(): boolean {
  return overlayStack.length > 0;
}

/**
 * Closes the top-most modal/drawer/popup by popping its history sentinel entry,
 * keeping App Back Button, Mobile Back Button, and Browser Back Button 100% synced.
 */
export function closeTopHistoryOverlay(): boolean {
  if (overlayStack.length === 0 || typeof window === 'undefined') return false;
  const top = overlayStack[overlayStack.length - 1];
  if (getStateOverlayId(window.history.state) === top.id) {
    window.history.back();
    return true;
  }
  // Fallback if another route was pushed over the overlay
  overlayStack.pop();
  top.closedByPop = true;
  top.onClose();
  return true;
}

/**
 * Integrates any Modal, Bottom Sheet, Confirm Dialog, Drawer, Dropdown, Lightbox,
 * or Camera Scanner into the browser & Android Mobile Back Button stack (LIFO).
 *
 * - Opening pushes a lightweight same-URL sentinel state preserving React Router's state.
 * - First Mobile/Browser Back closes ONLY the top-most open overlay without leaving the page.
 * - Closing manually (X / Cancel / Save / backdrop) cleanly unwinds the sentinel without
 *   leaving orphan entries or interfering if the user navigated to a new route from inside the drawer.
 */
export function useHistoryOverlay(
  open: boolean,
  onClose: () => void,
  label = 'overlay'
) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;

    ensureOverlayListener();

    overlaySeq += 1;
    const id = `gk-ov-${label}-${overlaySeq}`;
    const entry: OverlayEntry = {
      id,
      onClose: () => onCloseRef.current(),
      closedByPop: false,
    };

    overlayStack.push(entry);

    const existingState =
      window.history.state && typeof window.history.state === 'object'
        ? (window.history.state as Record<string, unknown>)
        : {};

    window.history.pushState(
      {
        ...existingState,
        __gkOverlayId: id,
      },
      '',
      window.location.href
    );

    return () => {
      const idx = overlayStack.findIndex((item) => item.id === id);
      if (idx >= 0) {
        overlayStack.splice(idx, 1);
      }

      // If closed programmatically (user tapped X / Save / Cancel / backdrop)
      // and our sentinel is still on top of window.history, cleanly pop it.
      if (!entry.closedByPop && getStateOverlayId(window.history.state) === id) {
        suppressNextPopCount += 1;
        window.history.back();
      }
    };
  }, [open, label]);
}
