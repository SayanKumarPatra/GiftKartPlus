/**
 * GiftKart Mobile Homescreen Pull-to-Refresh Sound Engine
 * Uses the user's official MP3 asset (/assets/aistudio/Refresh_Sound_a6f53ce9.mp3)
 * with eager AudioBuffer pre-decoding + silent-buffer mobile audio unlock + HTMLAudioElement
 * fallback so it plays reliably on every native pull-to-refresh across Android Chrome & iOS Safari.
 */

export const REFRESH_SOUND_URL = '/assets/aistudio/Refresh_Sound_a6f53ce9.mp3';

let audioCtx: AudioContext | null = null;
let rawArrayBuffer: ArrayBuffer | null = null;
let decodedBuffer: AudioBuffer | null = null;
let fetchInFlight: Promise<ArrayBuffer | null> | null = null;
let decodeInFlight: Promise<AudioBuffer | null> | null = null;
let fallbackAudio: HTMLAudioElement | null = null;
let isAudioUnlocked = false;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext || win.webkitAudioContext || null;
}

function getOrCreateAudioContext(): AudioContext | null {
  const AudioCtxCtor = getAudioContextConstructor();
  if (!AudioCtxCtor) return null;
  if (!audioCtx || audioCtx.state === 'closed') {
    try {
      audioCtx = new AudioCtxCtor();
    } catch {
      return null;
    }
  }
  return audioCtx;
}

function ensureFallbackAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!fallbackAudio) {
    const audio = new Audio(REFRESH_SOUND_URL);
    audio.preload = 'auto';
    audio.volume = 1;
    audio.setAttribute('playsinline', 'true');
    fallbackAudio = audio;
  }
  return fallbackAudio;
}

function fetchRawAudio(): Promise<ArrayBuffer | null> {
  if (rawArrayBuffer) return Promise.resolve(rawArrayBuffer);
  if (fetchInFlight) return fetchInFlight;
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return Promise.resolve(null);
  }

  fetchInFlight = fetch(REFRESH_SOUND_URL, { cache: 'force-cache' })
    .then((res) => (res.ok ? res.arrayBuffer() : null))
    .then((buf) => {
      if (buf && buf.byteLength > 0) {
        rawArrayBuffer = buf;
      }
      return rawArrayBuffer;
    })
    .catch(() => null)
    .finally(() => {
      fetchInFlight = null;
    });

  return fetchInFlight;
}

function ensureDecodedBuffer(): Promise<AudioBuffer | null> {
  if (decodedBuffer) return Promise.resolve(decodedBuffer);
  if (decodeInFlight) return decodeInFlight;

  const ctx = getOrCreateAudioContext();
  if (!ctx) return Promise.resolve(null);

  decodeInFlight = fetchRawAudio()
    .then((raw) => {
      if (!raw) return null;
      // Slice a fresh copy because decodeAudioData detaches the passed ArrayBuffer
      return ctx.decodeAudioData(raw.slice(0));
    })
    .then((decoded) => {
      if (decoded) {
        decodedBuffer = decoded;
      }
      return decodedBuffer;
    })
    .catch(() => null)
    .finally(() => {
      decodeInFlight = null;
    });

  return decodeInFlight;
}

/**
 * Preloads AND eagerly decodes the refresh MP3 into RAM on Mobile Home mount
 * so even the very first pull-to-refresh plays with zero decode delay.
 */
export function preloadRefreshSound(): void {
  ensureFallbackAudio();
  void ensureDecodedBuffer();
}

/**
 * Unlocks Web Audio on the first touchstart/pointerdown gesture (required by Android Chrome & iOS Safari)
 * using a silent 1-sample buffer so subsequent touchmove/touchcancel/touchend playback is never blocked.
 */
export function unlockRefreshSound(): void {
  const ctx = getOrCreateAudioContext();
  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      if (!isAudioUnlocked) {
        // Silent 1-sample warm-up reliably unlocks mobile Web Audio inside touchstart
        const silent = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
        isAudioUnlocked = true;
      }
      if (!decodedBuffer) {
        void ensureDecodedBuffer();
      }
    } catch {
      // Fall back cleanly to HTMLAudioElement
    }
  }
  ensureFallbackAudio();
}

function playDecodedBuffer(ctx: AudioContext, buffer: AudioBuffer): void {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.start(0);
}

/**
 * Plays the refresh sound immediately from the beginning.
 * Safe to call repeatedly — every pull-to-refresh triggers a crisp playback.
 */
export function playRefreshSound(): void {
  const ctx = getOrCreateAudioContext();
  if (ctx) {
    try {
      if (decodedBuffer) {
        if (ctx.state === 'suspended') {
          void ctx
            .resume()
            .then(() => {
              if (decodedBuffer) {
                playDecodedBuffer(ctx, decodedBuffer);
              }
            })
            .catch(() => {});
        } else {
          playDecodedBuffer(ctx, decodedBuffer);
        }
        return;
      }

      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      void ensureDecodedBuffer();
    } catch {
      // Continue to HTMLAudioElement fallback
    }
  }

  // Fallback path: HTMLAudioElement (ensures playback if Web Audio is unavailable)
  const audio = ensureFallbackAudio();
  if (audio) {
    try {
      audio.pause();
      audio.currentTime = 0;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {});
      }
    } catch {
      // Ignore browser autoplay restrictions if any
    }
  }
}
