/**
 * Mobile-only Order Success Lottie + Sound controller.
 * Uses a dual-engine audio strategy (Web Audio API primary + HTMLAudioElement fallback)
 * with early asset preloading and synchronous gesture unlocking on the "Place Order" tap.
 *
 * Guarantees:
 * - Zero audio or animation if order placement fails
 * - Reliable mobile playback on iOS Safari & Android Chrome even after async API latency
 * - Strictly plays at most once per orderNumber
 * - Logs explicit console.error diagnostics if playback fails
 */

export const MOBILE_ORDER_SUCCESS_LOTTIE_URL =
  '/assets/aistudio/MPGwgmH5r1_27a4dab8.json';

export const MOBILE_ORDER_SUCCESS_SOUND_URL =
  '/assets/aistudio/order_successful_sound_notification_c1c380d3.mp3';

const PLAYED_SESSION_KEY = 'giftkart:mobile_order_sound_played';

type WebkitWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

let audioContext: AudioContext | null = null;
let mp3BufferPromise: Promise<ArrayBuffer | null> | null = null;
let cachedMp3Bytes: ArrayBuffer | null = null;
let decodedAudioBuffer: AudioBuffer | null = null;
let decodePromise: Promise<AudioBuffer | null> | null = null;
let fallbackAudioEl: HTMLAudioElement | null = null;

let lottieDataCache: Record<string, unknown> | null = null;
let lottieFetchPromise: Promise<Record<string, unknown> | null> | null = null;

const playedInMemory = new Set<string>();

function isMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(max-width: 1023px)').matches;
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as WebkitWindow;
  return window.AudioContext || win.webkitAudioContext || null;
}

function getOrCreateAudioContext(): AudioContext | null {
  if (audioContext && audioContext.state !== 'closed') {
    return audioContext;
  }
  const Ctx = getAudioContextConstructor();
  if (!Ctx) return null;
  try {
    audioContext = new Ctx();
    return audioContext;
  } catch (err) {
    console.error('[GiftKart OrderSound] Failed to initialize AudioContext:', err);
    return null;
  }
}

function getOrCreateFallbackAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!fallbackAudioEl) {
    const audio = new Audio(MOBILE_ORDER_SUCCESS_SOUND_URL);
    audio.preload = 'auto';
    audio.volume = 1;
    audio.muted = false;
    audio.setAttribute('playsinline', 'true');
    audio.addEventListener('error', () => {
      console.error(
        '[GiftKart OrderSound] HTMLAudioElement failed to load MP3:',
        MOBILE_ORDER_SUCCESS_SOUND_URL,
        audio.error
      );
    });
    fallbackAudioEl = audio;
  }
  return fallbackAudioEl;
}

async function fetchMp3Bytes(): Promise<ArrayBuffer | null> {
  if (cachedMp3Bytes) return cachedMp3Bytes;
  if (!mp3BufferPromise) {
    mp3BufferPromise = fetch(MOBILE_ORDER_SUCCESS_SOUND_URL, { cache: 'force-cache' })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} while loading ${MOBILE_ORDER_SUCCESS_SOUND_URL}`);
        }
        const buf = await res.arrayBuffer();
        cachedMp3Bytes = buf;
        return buf;
      })
      .catch((err) => {
        console.error('[GiftKart OrderSound] Failed to fetch MP3 file:', err);
        mp3BufferPromise = null;
        return null;
      });
  }
  return mp3BufferPromise;
}

async function decodeAudioBytes(
  ctx: AudioContext,
  bytes: ArrayBuffer
): Promise<AudioBuffer> {
  const copy = bytes.slice(0);
  return new Promise<AudioBuffer>((resolve, reject) => {
    let settled = false;
    const onSuccess = (decoded: AudioBuffer) => {
      if (settled) return;
      settled = true;
      resolve(decoded);
    };
    const onError = (err: unknown) => {
      if (settled) return;
      settled = true;
      reject(err);
    };
    try {
      const maybePromise = ctx.decodeAudioData(copy, onSuccess, onError);
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(onSuccess, onError);
      }
    } catch (err) {
      onError(err);
    }
  });
}

async function ensureDecodedAudioBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
  if (decodedAudioBuffer) return decodedAudioBuffer;
  if (!decodePromise) {
    decodePromise = (async () => {
      const bytes = await fetchMp3Bytes();
      if (!bytes) return null;
      try {
        const decoded = await decodeAudioBytes(ctx, bytes);
        decodedAudioBuffer = decoded;
        return decoded;
      } catch (err) {
        console.error('[GiftKart OrderSound] Failed to decode MP3 AudioBuffer:', err);
        decodePromise = null;
        return null;
      }
    })();
  }
  return decodePromise;
}

/**
 * Returns a fresh clone of the cached Lottie JSON synchronously if already preloaded.
 */
export function getCachedMobileOrderSuccessLottieData(): Record<string, unknown> | null {
  if (!lottieDataCache) return null;
  return JSON.parse(JSON.stringify(lottieDataCache)) as Record<string, unknown>;
}

/**
 * Loads and caches the user-provided Lottie JSON animation data.
 * Returns a fresh clone for each mount so lottie-web mutations never affect replays.
 */
export async function loadMobileOrderSuccessLottieData(): Promise<Record<string, unknown> | null> {
  if (lottieDataCache) {
    return JSON.parse(JSON.stringify(lottieDataCache)) as Record<string, unknown>;
  }
  if (!lottieFetchPromise) {
    lottieFetchPromise = fetch(MOBILE_ORDER_SUCCESS_LOTTIE_URL)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} while loading ${MOBILE_ORDER_SUCCESS_LOTTIE_URL}`);
        }
        const parsed = (await res.json()) as Record<string, unknown>;
        lottieDataCache = parsed;
        return parsed;
      })
      .catch((err) => {
        console.error('[GiftKart OrderAnimation] Failed to load Lottie JSON:', err);
        lottieFetchPromise = null;
        return null;
      });
  }
  const data = await lottieFetchPromise;
  return data ? (JSON.parse(JSON.stringify(data)) as Record<string, unknown>) : null;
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
 * Preloads both the Lottie JSON and MP3 sound while the user is on Mobile Checkout
 * so there is zero buffering delay once the order succeeds.
 */
export function preloadMobileOrderSuccessAssets(options?: {
  ignoreViewportCheck?: boolean;
}): void {
  if (!options?.ignoreViewportCheck && !isMobileViewport()) return;
  void loadMobileOrderSuccessLottieData();
  void fetchMp3Bytes();
  const audio = getOrCreateFallbackAudio();
  if (audio && audio.readyState === 0) {
    try {
      audio.load();
    } catch {
      // Ignore preload errors
    }
  }
}

/**
 * Synchronously unlocks mobile browser audio on the "Place Order" tap using a
 * 1-sample silent Web Audio buffer so async order creation never loses playback permission.
 * Produces zero audible sound if the order fails.
 */
export function primeMobileOrderSuccessSound(options?: {
  ignoreViewportCheck?: boolean;
}): void {
  if (!options?.ignoreViewportCheck && !isMobileViewport()) return;

  // Ensure Lottie JSON and MP3 bytes are fetched
  void loadMobileOrderSuccessLottieData();

  const ctx = getOrCreateAudioContext();
  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch((err) => {
          console.error('[GiftKart OrderSound] AudioContext resume during tap failed:', err);
        });
      }
      // Play a 1-sample silent buffer synchronously inside the user gesture
      // to permanently unlock audio output on iOS Safari and Android Chrome.
      const silentBuffer = ctx.createBuffer(1, 1, 22050);
      const silentSource = ctx.createBufferSource();
      silentSource.buffer = silentBuffer;
      silentSource.connect(ctx.destination);
      silentSource.start(0);
    } catch (err) {
      console.error('[GiftKart OrderSound] Silent Web Audio unlock failed:', err);
    }
    // Start decoding MP3 immediately in the background while createDemoOrder runs
    void ensureDecodedAudioBuffer(ctx);
  }

  // Keep HTMLAudioElement buffered as secondary fallback
  const audio = getOrCreateFallbackAudio();
  if (audio && audio.readyState === 0) {
    try {
      audio.load();
    } catch {
      // Ignore load errors
    }
  }
}

/**
 * Plays the user-provided MP3 sound strictly once when a mobile order succeeds.
 */
export async function playMobileOrderSuccessSound(
  orderNumber: string,
  options?: { ignoreViewportCheck?: boolean }
): Promise<boolean> {
  if (!orderNumber || (!options?.ignoreViewportCheck && !isMobileViewport())) return false;
  if (hasPlayedForOrder(orderNumber)) return false;

  // Claim slot immediately to prevent concurrent double playback
  playedInMemory.add(orderNumber);

  // 1. Primary Engine: Web Audio API (immune to mobile async gesture expiration)
  const ctx = getOrCreateAudioContext();
  if (ctx) {
    try {
      if (ctx.state !== 'running') {
        await ctx.resume();
      }
      const buffer = await ensureDecodedAudioBuffer(ctx);
      if (buffer && ctx.state === 'running') {
        const source = ctx.createBufferSource();
        const gainNode = ctx.createGain();
        gainNode.gain.setValueAtTime(1.0, ctx.currentTime);
        source.buffer = buffer;
        source.connect(gainNode);
        gainNode.connect(ctx.destination);
        source.start(0);
        markPlayedForOrder(orderNumber);
        return true;
      }
      console.error(
        '[GiftKart OrderSound] Web Audio not ready for playback, falling back to HTMLAudio.',
        { state: ctx.state, hasBuffer: Boolean(buffer) }
      );
    } catch (err) {
      console.error('[GiftKart OrderSound] Web Audio playback failed, falling back to HTMLAudio:', err);
    }
  }

  // 2. Fallback Engine: HTMLAudioElement
  const audio = getOrCreateFallbackAudio();
  if (!audio) {
    console.error('[GiftKart OrderSound] No supported audio playback engine available.');
    playedInMemory.delete(orderNumber);
    return false;
  }

  try {
    audio.muted = false;
    audio.volume = 1;
    try {
      audio.currentTime = 0;
    } catch {
      // Ignore seek error before metadata ready
    }
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      await playPromise;
    }
    markPlayedForOrder(orderNumber);
    return true;
  } catch (err) {
    console.error('[GiftKart OrderSound] HTMLAudio play() promise rejected:', err);
    playedInMemory.delete(orderNumber);
    return false;
  }
}
