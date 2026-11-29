/**
 * GiftKart Mobile Homescreen Pull-to-Refresh Sound Engine
 * Uses the user's official MP3 asset (/assets/aistudio/Refresh_Sound_a6f53ce9.mp3)
 * with low-latency Web Audio API playback + HTMLAudioElement fallback so it plays
 * reliably on every single pull-to-refresh across Android Chrome and iOS Safari.
 */

export const REFRESH_SOUND_URL = '/assets/aistudio/Refresh_Sound_a6f53ce9.mp3';

let audioCtx: AudioContext | null = null;
let rawArrayBuffer: ArrayBuffer | null = null;
let decodedBuffer: AudioBuffer | null = null;
let fetchInFlight: Promise<ArrayBuffer | null> | null = null;
let decodeInFlight: Promise<AudioBuffer | null> | null = null;
let fallbackAudio: HTMLAudioElement | null = null;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext || win.webkitAudioContext || null;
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
  if (!audioCtx) return Promise.resolve(null);

  const ctx = audioCtx;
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

/** Preloads the refresh MP3 in memory for zero-lag playback on mobile home */
export function preloadRefreshSound(): void {
  ensureFallbackAudio();
  void fetchRawAudio();
}

/**
 * Unlocks Web Audio on the first touchstart gesture (required by iOS Safari & Android Chrome)
 * and decodes the MP3 buffer in the background so pull release plays instantaneously.
 */
export function unlockRefreshSound(): void {
  const AudioCtxCtor = getAudioContextConstructor();
  if (AudioCtxCtor) {
    try {
      if (!audioCtx) {
        audioCtx = new AudioCtxCtor();
      }
      if (audioCtx.state === 'suspended') {
        void audioCtx.resume().catch(() => {});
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

/**
 * Plays the refresh sound immediately from the beginning.
 * Safe to call repeatedly — every pull-to-refresh triggers a crisp playback.
 */
export function playRefreshSound(): void {
  // Primary path: Web Audio API (zero latency, unlimited consecutive replays)
  const AudioCtxCtor = getAudioContextConstructor();
  if (AudioCtxCtor) {
    try {
      if (!audioCtx) {
        audioCtx = new AudioCtxCtor();
      }
      if (audioCtx.state === 'suspended') {
        void audioCtx.resume().catch(() => {});
      }
      if (decodedBuffer) {
        const source = audioCtx.createBufferSource();
        source.buffer = decodedBuffer;
        source.connect(audioCtx.destination);
        source.start(0);
        return;
      }
      void ensureDecodedBuffer();
    } catch {
      // Continue to HTMLAudioElement fallback
    }
  }

  // Fallback path: HTMLAudioElement (ensures first-pull playback even before Web Audio decodes)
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
