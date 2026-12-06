/**
 * GiftKart Delivery Portal — POS Barcode Scanner Audio Engine
 *
 * Uses Web Audio API (zero external audio file network latency) to synthesize:
 * - A crisp, fast, shopping-mall POS "Ting / Beep" confirmation tone on valid scan
 * - A distinct, soft low double-tone error cue on invalid barcode scan
 *
 * Mobile Browser & PWA Autoplay Compliance:
 * - Call `unlockScannerAudio()` synchronously inside user-gesture handlers
 *   (e.g., tapping "Scan Barcode / QR Code", "Retry Camera", or Settings sound toggle)
 *   so iOS Safari, Android Chrome, and installed PWAs unlock the AudioContext cleanly.
 */

export const DELIVERY_SCAN_SOUND_STORAGE_KEY = 'giftkart_delivery_portal_sound_v1';

const DUPLICATE_GUARD_MS = 650;

type AudioContextCtor = typeof AudioContext;

let sharedAudioCtx: AudioContext | null = null;
let lastPlayedTimestamp = 0;
let lastPlayedSignature = '';

function getAudioContextClass(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext || win.webkitAudioContext || null;
}

function getOrCreateAudioContext(): AudioContext | null {
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
    return sharedAudioCtx;
  }
  const Ctor = getAudioContextClass();
  if (!Ctor) return null;
  try {
    sharedAudioCtx = new Ctor();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Loads persistent Scanner Sound preference (defaults to ON = true).
 */
export function loadDeliveryScanSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const saved = window.localStorage.getItem(DELIVERY_SCAN_SOUND_STORAGE_KEY);
    if (saved === 'false' || saved === '0' || saved === 'off') return false;
    if (saved === 'true' || saved === '1' || saved === 'on') return true;
  } catch {
    // Ignore restricted storage access
  }
  return true;
}

/**
 * Persists Scanner Sound preference across refreshes, lock/logout, and re-login.
 */
export function saveDeliveryScanSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      DELIVERY_SCAN_SOUND_STORAGE_KEY,
      enabled ? 'true' : 'false'
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/**
 * Unlocks Web Audio on iOS Safari, Android Chrome, and PWAs.
 * Must be invoked directly inside a user tap/click handler before opening the camera.
 */
export function unlockScannerAudio(): void {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Browser may still block if not triggered by direct gesture
      });
    }
    // Play a 1-sample silent buffer to prime iOS Safari / WebKit audio hardware
    const silentBuffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = silentBuffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // Never break scanner UX if audio hardware is unavailable
  }
}

function shouldSkipDuplicate(signature: string, bypassGuard?: boolean): boolean {
  if (bypassGuard) return false;
  const now = Date.now();
  if (
    now - lastPlayedTimestamp < DUPLICATE_GUARD_MS &&
    (!signature || signature === lastPlayedSignature)
  ) {
    return true;
  }
  lastPlayedTimestamp = now;
  lastPlayedSignature = signature;
  return false;
}

function runWithRunningContext(playFn: (ctx: AudioContext) => void): void {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;

  if (ctx.state === 'running') {
    try {
      playFn(ctx);
    } catch {
      // Ignore synthesis errors
    }
    return;
  }

  if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(() => {
        if (ctx.state === 'running') {
          playFn(ctx);
        }
      })
      .catch(() => {
        // Respect browser autoplay restriction gracefully without errors
      });
  }
}

/**
 * Crisp shopping-mall POS confirmation "Ting" (Beep) sound (~115ms).
 * Clean fundamental + subtle bright overtone with smooth attack/decay (never harsh).
 */
export function playScanSuccessBeep(options?: {
  enabled?: boolean;
  scanKey?: string;
  force?: boolean;
}): void {
  const enabled = options?.enabled ?? loadDeliveryScanSoundEnabled();
  if (!enabled) return;

  const signature = `ok:${options?.scanKey || ''}`;
  if (shouldSkipDuplicate(signature, options?.force)) return;

  runWithRunningContext((ctx) => {
    const now = ctx.currentTime;

    // Master envelope for clean zero-click start & smooth tail
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(0.24, now + 0.005);
    masterGain.gain.setValueAtTime(0.22, now + 0.055);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.125);
    masterGain.connect(ctx.destination);

    // Primary POS scanner frequency (~2420 Hz — classic crisp retail checkout beep)
    const primaryOsc = ctx.createOscillator();
    primaryOsc.type = 'sine';
    primaryOsc.frequency.setValueAtTime(2420, now);
    primaryOsc.connect(masterGain);

    // Subtle shimmering bell overtone (~3630 Hz at low level) for pleasant "Ting" clarity
    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.0001, now);
    overtoneGain.gain.linearRampToValueAtTime(0.055, now + 0.005);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
    overtoneGain.connect(ctx.destination);

    const overtoneOsc = ctx.createOscillator();
    overtoneOsc.type = 'sine';
    overtoneOsc.frequency.setValueAtTime(3630, now);
    overtoneOsc.connect(overtoneGain);

    primaryOsc.start(now);
    primaryOsc.stop(now + 0.13);
    overtoneOsc.start(now);
    overtoneOsc.stop(now + 0.1);
  });
}

/**
 * Distinct, gentle low double-tone error cue (~210ms) for invalid/unrecognized barcodes.
 */
export function playScanErrorTone(options?: {
  enabled?: boolean;
  scanKey?: string;
}): void {
  const enabled = options?.enabled ?? loadDeliveryScanSoundEnabled();
  if (!enabled) return;

  const signature = `err:${options?.scanKey || ''}`;
  if (shouldSkipDuplicate(signature, false)) return;

  runWithRunningContext((ctx) => {
    const now = ctx.currentTime;

    const playNote = (startOffset: number, freq: number, duration: number) => {
      const start = now + startOffset;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      gain.connect(ctx.destination);

      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      osc.connect(gain);

      osc.start(start);
      osc.stop(start + duration + 0.01);
    };

    // Short descending two-pulse error tone (clearly distinct from high POS beep)
    playNote(0, 340, 0.085);
    playNote(0.105, 245, 0.105);
  });
}
