/**
 * In-Browser Silero VAD (Voice Activity Detection) Service
 * Powered by @ricky0123/vad-web & ONNX Runtime Web.
 * Accurately detects human speech start/end with zero server latency.
 */

let activeVAD = null;
let isVADStarting = false;

/**
 * Check if microphone mediaDevices API is available in the current context
 */
export function isMicAvailable() {
  return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
}

/**
 * Start or resume Silero VAD listening
 * @param {Object} options
 * @param {Function} options.onSpeechStart - Fired the millisecond human speech starts
 * @param {Function} options.onSpeechEnd - Fired when speech ends, receives Float32Array (16kHz mono audio)
 * @param {Function} options.onFrameProcessed - Fired per frame with speech probability { isSpeech: number }
 * @param {Function} options.onVADMisfire - Fired when brief sound was not speech
 * @param {number} [options.positiveSpeechThreshold=0.6] - Speech detection threshold (0.0 to 1.0)
 * @param {number} [options.negativeSpeechThreshold=0.4] - Speech release threshold (0.0 to 1.0)
 * @param {number} [options.redemptionFrames=8] - Frames of silence before speech end (~250ms)
 */
export async function startSileroVAD({
  onSpeechStart,
  onSpeechEnd,
  onFrameProcessed,
  onVADMisfire,
  positiveSpeechThreshold = 0.6,
  negativeSpeechThreshold = 0.4,
  redemptionFrames = 8,
} = {}) {
  if (isVADStarting) {
    return activeVAD;
  }

  if (activeVAD) {
    try {
      activeVAD.start();
      return activeVAD;
    } catch {
      await stopSileroVAD();
    }
  }

  isVADStarting = true;

  try {
    if (!isMicAvailable()) {
      throw new Error(
        'Microphone requires HTTPS or localhost. If opening via IP on mobile, enable chrome://flags/#unsafely-treat-insecure-origin-as-secure'
      );
    }

    const { MicVAD } = await import('@ricky0123/vad-web');

    // Prefer local assets from /vad/, fallback to CDN if network requires
    const vadInstance = await MicVAD.new({
      baseAssetPath: '/vad/',
      onnxWASMBasePath: '/vad/',
      model: 'v5',
      positiveSpeechThreshold,
      negativeSpeechThreshold,
      redemptionFrames,
      onSpeechStart: () => {
        onSpeechStart?.();
      },
      onSpeechEnd: (audio) => {
        // audio is Float32Array at 16000Hz mono
        onSpeechEnd?.(audio);
      },
      onFrameProcessed: (probabilities) => {
        // probabilities: { isSpeech: number (0.0 - 1.0) }
        onFrameProcessed?.(probabilities?.isSpeech || 0);
      },
      onVADMisfire: () => {
        onVADMisfire?.();
      },
    });

    vadInstance.start();
    activeVAD = vadInstance;
    return vadInstance;
  } catch (err) {
    console.warn('[SileroVAD] Local asset init failed, retrying with CDN fallback...', err.message);
    try {
      const { MicVAD } = await import('@ricky0123/vad-web');
      const vadInstance = await MicVAD.new({
        baseAssetPath: 'https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.31/dist/',
        onnxWASMBasePath: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/',
        model: 'v5',
        positiveSpeechThreshold,
        negativeSpeechThreshold,
        redemptionFrames,
        onSpeechStart: () => onSpeechStart?.(),
        onSpeechEnd: (audio) => onSpeechEnd?.(audio),
        onFrameProcessed: (probabilities) => onFrameProcessed?.(probabilities?.isSpeech || 0),
        onVADMisfire: () => onVADMisfire?.(),
      });
      vadInstance.start();
      activeVAD = vadInstance;
      return vadInstance;
    } catch (fallbackErr) {
      console.error('[SileroVAD] Fatal initialization error:', fallbackErr);
      throw fallbackErr;
    }
  } finally {
    isVADStarting = false;
  }
}

/**
 * Pause Silero VAD without destroying it (stops mic tracks)
 */
export function pauseSileroVAD() {
  if (activeVAD) {
    try {
      activeVAD.pause();
    } catch (e) {
      console.warn('[SileroVAD] Pause error:', e);
    }
  }
}

/**
 * Completely stop and destroy the active Silero VAD instance
 */
export async function stopSileroVAD() {
  if (activeVAD) {
    try {
      activeVAD.pause();
      if (typeof activeVAD.destroy === 'function') {
        activeVAD.destroy();
      }
    } catch (e) {
      console.warn('[SileroVAD] Stop error:', e);
    } finally {
      activeVAD = null;
    }
  }
}
