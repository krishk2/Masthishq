/**
 * Seamless Voice Assistant Service
 * Silero VAD (neural voice activity detection, in the browser) finds where speech
 * starts and ends; each spoken sentence is then turned into text by
 *  1. Whisper large-v3 in the cloud (accurate, multilingual), or, when that is
 *     unavailable or fails (offline, no API key),
 *  2. Moonshine in the browser (English only).
 * Also handles seamless mic on/off and interruption (barge-in).
 */

import { startSileroVAD, pauseSileroVAD, stopSileroVAD, isMicAvailable } from './sileroVAD';
import { initMoonshineSTT, transcribeAudioWithMoonshine, getMoonshineStatus } from './moonshineSTT';
import { cloudSttAvailable, transcribeWithCloud } from './cloudSTT';
import { cancelSpeech } from './browserSpeech';

let isSessionActive = false;
let isTranscribing = false;

/**
 * Get speech to text ready: nothing to download when the cloud is available;
 * otherwise warm up the on-device Moonshine model.
 */
export function preloadSpeechEngine() {
  cloudSttAvailable().then((cloud) => {
    if (cloud) return;
    initMoonshineSTT().catch((err) => {
      console.warn('[SeamlessVoice] Moonshine background warm-up note:', err.message);
    });
  });
}

/** Cloud Whisper first, on-device Moonshine if the cloud can't be reached. */
async function transcribe(audioBuffer) {
  if (await cloudSttAvailable()) {
    try {
      return await transcribeWithCloud(audioBuffer);
    } catch (err) {
      console.warn('[SeamlessVoice] Cloud speech to text failed, using on-device Moonshine:', err.message);
    }
  }
  return transcribeAudioWithMoonshine(audioBuffer);
}

/**
 * Start a seamless voice listening session with Silero VAD + Moonshine
 * @param {Object} options
 * @param {Function} options.onSpeechStart - Fired immediately when human voice starts
 * @param {Function} options.onSpeechEnd - Fired when human voice stops; passes transcribed text
 * @param {Function} options.onAudioLevel - Fired per frame with voice probability (0.0 to 1.0)
 * @param {Function} options.onTranscribingState - Fired when transcription starts/finishes (boolean)
 * @param {Function} options.onError - Fired on error
 * @param {boolean} [options.autoStopAfterFirstSpeech=false] - For single-shot push-to-talk
 */
export async function startSeamlessVoiceSession({
  onSpeechStart,
  onSpeechEnd,
  onAudioLevel,
  onTranscribingState,
  onError,
  autoStopAfterFirstSpeech = false,
} = {}) {
  if (!isMicAvailable()) {
    const errorMsg =
      'Microphone access requires HTTPS or localhost. If testing on mobile via IP, enable chrome://flags/#unsafely-treat-insecure-origin-as-secure';
    onError?.(new Error(errorMsg));
    throw new Error(errorMsg);
  }

  isSessionActive = true;

  try {
    // Warm up speech to text concurrently (Moonshine only if the cloud is unavailable)
    preloadSpeechEngine();

    await startSileroVAD({
      positiveSpeechThreshold: 0.55,
      negativeSpeechThreshold: 0.35,
      redemptionFrames: 8, // ~250ms silence before concluding speech
      onSpeechStart: () => {
        // Barge-in: immediately cancel ongoing speech synthesis when user talks!
        cancelSpeech();
        onSpeechStart?.();
      },
      onFrameProcessed: (speechProb) => {
        onAudioLevel?.(speechProb);
      },
      onSpeechEnd: async (audioBuffer) => {
        if (!isSessionActive) return;

        isTranscribing = true;
        onTranscribingState?.(true);

        try {
          const { text } = await transcribe(audioBuffer);
          if (text && text.trim()) {
            onSpeechEnd?.(text.trim());
          }
        } catch (err) {
          console.error('[SeamlessVoice] Transcription error:', err);
          onError?.(err);
        } finally {
          isTranscribing = false;
          onTranscribingState?.(false);

          if (autoStopAfterFirstSpeech) {
            await stopSeamlessVoiceSession();
          }
        }
      },
      onVADMisfire: () => {
        // Noise was too short or non-speech, keep listening smoothly
      },
    });

    return true;
  } catch (err) {
    isSessionActive = false;
    onError?.(err);
    throw err;
  }
}

/**
 * Stop seamless voice session and turn off mic
 */
export async function stopSeamlessVoiceSession() {
  isSessionActive = false;
  isTranscribing = false;
  await stopSileroVAD();
}

/**
 * Pause mic temporarily
 */
export function pauseSeamlessVoice() {
  pauseSileroVAD();
}

/**
 * Check if audio is currently being transcribed
 */
export function getIsTranscribing() {
  return isTranscribing;
}

export {
  getMoonshineStatus,
  transcribeAudioWithMoonshine,
  initMoonshineSTT,
  startSileroVAD,
  stopSileroVAD,
  pauseSileroVAD,
};
