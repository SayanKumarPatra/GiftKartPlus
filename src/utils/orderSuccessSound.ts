/**
 * Mobile-only Order Success Sound controller using the official user-provided MP3.
 * Uses a silent gesture-priming technique during the "Place Order" tap so mobile
 * browsers (iOS Safari / Android Chrome) allow audio playback once the async
 * order creation succeeds, while guaranteeing zero sound if the order fails.
 */

export const MOBILE_ORDER_SUCCESS_GIF_URL =
  '/assets/aistudio/38fuBnrKVP_ca0955f9.gif';

export const MOBILE_ORDER_SUCCESS_SOUND_URL =
  '/assets/aistudio/order_successful_sound_notification_c1c380d3.mp3';

const PLAYED_SESSION_KEY = 'giftkart:mobile_order_sound_played';

let sharedAudio: HTMLAudioElement | null = null;
let isPlayingRealSuccess = false;
const playedInMemory = new Set<string>();

function isMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(max-width: 1023px)').matches;
}

function getSharedAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedAudio) {
    const audio = new Audio(MOBILE_ORDER_SUCCESS_SOUND_URL);
    audio.preload = 'auto';
    audio.addEventListener('ended', () => {
      isPlayingRealSuccess = false;
    });
    sharedAudio = audio;
  }
  return sharedAudio;
}

function hasPlayedForOrder(orderNumber: string): boolean {
  if (!orderNumber) return true;
  if (playedInMemory.has(orderNumber)) return true;
  try {
    const raw = window.sessionStorage.getItem(PLAYED_SESSION_KEY);
    if (!raw) return false;
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) && list.includes(orderNumber);
  } catch {
    return false;
  }
}

function markPlayedForOrder(orderNumber: string): void {
  if (!orderNumber) return;
  playedInMemory.add(orderNumber);
  try {
    const raw = window.sessionStorage.getItem(PLAYED_SESSION_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    const list = Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
    if (!list.includes(orderNumber)) {
      list.push(orderNumber);
      window.sessionStorage.setItem(
        PLAYED_SESSION_KEY,
        JSON.stringify(list.slice(-20))
      );
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
}

/**
 * Silently unlocks mobile browser audio on the Place Order user gesture.
 * Audio stays muted and pauses immediately so nothing is heard if order fails.
 */
export function primeMobileOrderSuccessSound(): void {
  if (!isMobileViewport()) return;
  if (typeof Image !== 'undefined') {
    const preloader = new Image();
    preloader.src = MOBILE_ORDER_SUCCESS_GIF_URL;
  }
  const audio = getSharedAudio();
  if (!audio) return;

  try {
    isPlayingRealSuccess = false;
    audio.muted = true;
    audio.volume = 1;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          if (!isPlayingRealSuccess) {
            audio.pause();
            try {
              audio.currentTime = 0;
            } catch {
              // Ignore seek errors before metadata is loaded
            }
            audio.muted = false;
          }
        })
        .catch(() => {
          if (!isPlayingRealSuccess) {
            audio.muted = false;
          }
        });
    } else if (!isPlayingRealSuccess) {
      audio.pause();
      audio.currentTime = 0;
      audio.muted = false;
    }
  } catch {
    audio.muted = false;
  }
}

/**
 * Plays the official order success MP3 once for a successfully placed mobile order.
 */
export function playMobileOrderSuccessSound(orderNumber: string): void {
  if (!orderNumber || !isMobileViewport()) return;
  if (hasPlayedForOrder(orderNumber)) return;

  const audio = getSharedAudio();
  if (!audio) return;

  // Mark immediately in memory to prevent duplicate concurrent triggers
  playedInMemory.add(orderNumber);
  isPlayingRealSuccess = true;

  try {
    audio.muted = false;
    audio.volume = 1;
    try {
      audio.currentTime = 0;
    } catch {
      // Ignore seek errors before metadata is loaded
    }

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          markPlayedForOrder(orderNumber);
        })
        .catch(() => {
          isPlayingRealSuccess = false;
          playedInMemory.delete(orderNumber);
        });
    } else {
      markPlayedForOrder(orderNumber);
    }
  } catch {
    isPlayingRealSuccess = false;
    playedInMemory.delete(orderNumber);
  }
}
