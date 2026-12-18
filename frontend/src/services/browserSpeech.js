import { localeOf, scriptLanguage } from '../i18n';

/**
 * Browser Speech & Voice Service
 * Powers hands-free, low-latency voice interactions (Gemini-Live style)
 * using the native Web Speech API (SpeechRecognition + SpeechSynthesis)
 */

let cachedVoices = [];

function loadVoices() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  cachedVoices = window.speechSynthesis.getVoices();
  return cachedVoices;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = () => {
    loadVoices();
  };
}

/**
 * Find the most natural-sounding English voice available on the client device
 */
export function getBestNaturalVoice(lang = 'en') {
  const voices = cachedVoices.length > 0 ? cachedVoices : loadVoices();
  if (!voices || voices.length === 0) return null;

  // Hindi or Telugu: a voice of that language (Google/Microsoft first), or none,
  // so the browser picks one for the utterance's lang rather than an English voice.
  if (lang !== 'en') {
    const own = voices.filter((v) => v.lang.toLowerCase().startsWith(lang));
    return own.find((v) => /google|natural|online/i.test(v.name)) || own[0] || null;
  }

  // Priority order for natural voices across browsers/OSs
  const preferred = [
    // Chrome / Google Cloud natural voices
    (v) => v.name.includes('Google US English') || v.name.includes('Google UK English Female'),
    (v) => v.name.includes('Natural') && v.lang.startsWith('en'),
    // macOS / iOS natural voices
    (v) => (v.name.includes('Samantha') || v.name.includes('Karen') || v.name.includes('Siri')) && v.lang.startsWith('en'),
    // Windows Edge natural voices
    (v) => (v.name.includes('Jenny') || v.name.includes('Guy') || v.name.includes('Aria')) && v.lang.startsWith('en'),
    // Any English voice
    (v) => v.lang.startsWith('en-US'),
    (v) => v.lang.startsWith('en'),
  ];

  for (const match of preferred) {
    const found = voices.find(match);
    if (found) return found;
  }

  return voices[0] || null;
}

/**
 * Cancel any ongoing speech synthesis immediately (Barge-in)
 */
export function cancelSpeech() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Speak text using browser-based SpeechSynthesis with natural tuning
 * @param {string} text - Text to speak
 * @param {object} options - Callbacks and tuning { onStart, onEnd, onError, rate, pitch }
 * @returns {SpeechSynthesisUtterance|null}
 */
export function speakWithBrowserTTS(text, options = {}) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    console.warn('SpeechSynthesis is not supported in this browser.');
    options.onEnd?.();
    return null;
  }

  // Cancel any prior speech so speech doesn't queue up
  cancelSpeech();

  const cleanText = text
    .replace(/\*+/g, '') // remove markdown asterisks
    .replace(/\[.*?\]/g, '') // remove markdown brackets
    .trim();

  if (!cleanText) {
    options.onEnd?.();
    return null;
  }

  const utterance = new SpeechSynthesisUtterance(cleanText);
  // The text's own script decides: English words get an English voice even in Telugu mode.
  const lang = options.lang || scriptLanguage(cleanText) || 'en';
  utterance.lang = localeOf(lang);
  const voice = getBestNaturalVoice(lang);
  if (voice) {
    utterance.voice = voice;
  }

  utterance.rate = options.rate || 0.98; // Slightly gentle pace for cognitive care
  utterance.pitch = options.pitch || 1.0;

  utterance.onstart = () => {
    options.onStart?.();
  };

  utterance.onend = () => {
    options.onEnd?.();
  };

  utterance.onerror = (e) => {
    const errorType = e?.error || '';
    // 'interrupted', 'canceled', and 'not-allowed' are standard when speech is stopped or before user gesture
    if (
      !errorType ||
      errorType === 'interrupted' ||
      errorType === 'canceled' ||
      errorType === 'not-allowed'
    ) {
      options.onEnd?.();
      return;
    }
    console.debug('[BrowserSpeech] Speech note:', errorType);
    options.onError?.(e);
    options.onEnd?.();
  };

  try {
    window.speechSynthesis.speak(utterance);
  } catch (err) {
    console.debug('[BrowserSpeech] speak error:', err);
    options.onEnd?.();
  }
  return utterance;
}

/**
 * Request microphone access explicitly to avoid silent permission blocks
 */
export async function requestMicrophonePermission() {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return false;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    return true;
  } catch (err) {
    console.warn('Microphone permission request failed:', err);
    return false;
  }
}

/**
 * Check if Web Speech Recognition is available in current browser
 */
export function isSpeechRecognitionSupported() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/**
 * Create a continuous, hands-free Speech Recognition session with
 * barge-in support and automatic silence detection.
 */
export function createLiveSpeechSession({
  onInterimTranscript,
  onFinalTranscript,
  onUserSpeakingStart,
  onError,
  onStateChange,
  lang = 'en-US',
  silenceTimeoutMs = 1400,
}) {
  const SpeechRecognition = typeof window !== 'undefined'
    ? window.SpeechRecognition || window.webkitSpeechRecognition
    : null;

  if (!SpeechRecognition) {
    console.warn('Web SpeechRecognition not supported.');
    return null;
  }

  let recognition = null;
  let isActive = false;
  let silenceTimer = null;
  let currentTranscript = '';
  let isPausedForAssistantSpeaking = false;
  let hasFatalError = false;

  function initRecognition() {
    recognition = new SpeechRecognition();
    recognition.lang = lang;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      onStateChange?.({ isListening: true });
    };

    recognition.onend = () => {
      // Auto-restart if session is still active, not paused for TTS, and not fatally errored
      if (isActive && !isPausedForAssistantSpeaking && !hasFatalError) {
        setTimeout(() => {
          if (isActive && !isPausedForAssistantSpeaking && !hasFatalError) {
            try {
              recognition.start();
            } catch {
              // Ignore already-started errors
            }
          }
        }, 80);
      } else {
        onStateChange?.({ isListening: false });
      }
    };

    recognition.onerror = (event) => {
      if (event.error === 'no-speech') {
        // Normal silence event in continuous mode, keep listening
        return;
      }
      console.warn('Live SpeechRecognition error:', event.error);
      let errorMsg = 'Speech error: ' + event.error;
      let shouldFallbackToWhisper = false;

      if (event.error === 'service-not-allowed') {
        hasFatalError = true;
        isActive = false;
        shouldFallbackToWhisper = true;
        errorMsg = 'Web Speech service is unavailable in this browser (Firefox / Chromium). Switched to In-Browser Whisper AI.';
      } else if (event.error === 'not-allowed' || event.error === 'permission-denied') {
        hasFatalError = true;
        isActive = false;
        errorMsg = 'Microphone permission blocked. Please click the lock or camera icon in your browser address bar to allow microphone access.';
      } else if (event.error === 'audio-capture') {
        hasFatalError = true;
        isActive = false;
        errorMsg = 'No microphone detected on your system. Please connect a microphone.';
      } else if (event.error === 'network') {
        shouldFallbackToWhisper = true;
        errorMsg = 'Speech recognition network error. Switching to In-Browser Whisper AI...';
      }

      onError?.({
        error: event.error,
        message: errorMsg,
        fallbackToWhisper: shouldFallbackToWhisper,
      });
    };

    recognition.onresult = (event) => {
      // If user starts speaking while assistant was talking -> barge-in!
      onUserSpeakingStart?.();

      let finalTranscript = '';
      let interimTranscript = '';

      for (let i = 0; i < event.results.length; ++i) {
        const item = event.results[i];
        if (item.isFinal) {
          finalTranscript += item[0].transcript + ' ';
        } else {
          interimTranscript += item[0].transcript;
        }
      }

      const fullSpokenText = (finalTranscript + interimTranscript).trim();
      if (fullSpokenText) {
        currentTranscript = fullSpokenText;
        onInterimTranscript?.(fullSpokenText);

        // Reset silence timer: when patient pauses for silenceTimeoutMs, auto-send
        if (silenceTimer) clearTimeout(silenceTimer);
        silenceTimer = setTimeout(() => {
          if (currentTranscript.trim()) {
            const textToSend = currentTranscript.trim();
            currentTranscript = '';
            // Stop and let it restart cleanly for next turn
            try {
              recognition.stop();
            } catch {
              // ignore
            }
            onFinalTranscript?.(textToSend);
          }
        }, silenceTimeoutMs);
      }
    };
  }

  initRecognition();

  return {
    start() {
      isActive = true;
      isPausedForAssistantSpeaking = false;
      try {
        recognition.start();
      } catch {
        // already started
      }
    },
    stop() {
      isActive = false;
      if (silenceTimer) clearTimeout(silenceTimer);
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    },
    pauseForAssistant() {
      // Temporarily pause listening while assistant speaks to avoid self-echo
      isPausedForAssistantSpeaking = true;
      if (silenceTimer) clearTimeout(silenceTimer);
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    },
    resumeAfterAssistant() {
      isPausedForAssistantSpeaking = false;
      if (isActive) {
        try {
          recognition.start();
        } catch {
          // ignore
        }
      }
    },
    isActive() {
      return isActive;
    },
  };
}
