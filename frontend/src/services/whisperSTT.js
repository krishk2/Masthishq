/**
 * In-Browser Whisper Speech-to-Text (STT) Service
 * Uses onnx-community/whisper-tiny.en via Transformers.js (WebGPU / WASM).
 * Runs 100% locally in any browser (including Firefox, Chrome, Edge, Safari, Brave)
 * without requiring external cloud speech services.
 */

let whisperPipeline = null;
let isInitializing = false;
let currentStatus = 'unloaded'; // 'unloaded' | 'loading' | 'ready' | 'error'
let loadProgress = 0;
let lastError = null;

let activeAudioCtx = null;
let activeMediaStream = null;
let activeProcessor = null;
let collectedChunks = [];
let silenceCheckTimer = null;
let hasSpoken = false;
let lastSoundTime = 0;

let _hasWebGPU = null;
/**
 * Check if WebGPU is actually available with a working adapter
 */
async function isWebGPUAvailable() {
  if (_hasWebGPU !== null) return _hasWebGPU;
  if (typeof navigator === 'undefined' || !navigator.gpu) {
    _hasWebGPU = false;
    return false;
  }
  try {
    const adapter = await navigator.gpu.requestAdapter();
    _hasWebGPU = Boolean(adapter);
    return _hasWebGPU;
  } catch {
    _hasWebGPU = false;
    return false;
  }
}

/**
 * Initialize Whisper-tiny pipeline in browser
 */
export async function initWhisperSTT({ onProgress } = {}) {
  if (whisperPipeline) {
    currentStatus = 'ready';
    return whisperPipeline;
  }

  if (isInitializing) {
    while (isInitializing) {
      await new Promise((r) => setTimeout(r, 100));
    }
    if (whisperPipeline) return whisperPipeline;
  }

  isInitializing = true;
  currentStatus = 'loading';
  loadProgress = 0;
  lastError = null;

  try {
    const { pipeline, env } = await import('@huggingface/transformers');
    env.allowLocalModels = false;
    env.useBrowserCache = true;

    const hasGPU = await isWebGPUAvailable();
    let device = hasGPU ? 'webgpu' : 'cpu';
    let dtype = hasGPU ? 'q4' : 'q8';
    console.log(`[WhisperSTT] Initializing onnx-community/whisper-tiny.en on ${device} (${dtype})...`);

    const progressCallback = (info) => {
      if (info?.status === 'progress' && info.total) {
        const pct = Math.min(100, Math.round((info.loaded / info.total) * 100));
        loadProgress = pct;
        onProgress?.(pct);
      }
    };

    try {
      whisperPipeline = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-tiny.en', {
        device,
        dtype,
        progress_callback: progressCallback,
      });
    } catch (gpuErr) {
      if (device === 'webgpu') {
        console.warn('[WhisperSTT] WebGPU failed, falling back to CPU (WASM):', gpuErr);
        device = 'cpu';
        dtype = 'q8';
        whisperPipeline = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-tiny.en', {
          device: 'cpu',
          dtype: 'q8',
          progress_callback: progressCallback,
        });
      } else {
        throw gpuErr;
      }
    }

    currentStatus = 'ready';
    loadProgress = 100;
    console.log('[WhisperSTT] Successfully loaded in browser!');
    return whisperPipeline;
  } catch (err) {
    console.error('[WhisperSTT] Failed to load Whisper pipeline:', err);
    currentStatus = 'error';
    lastError = err.message || 'Whisper initialization failed';
    throw err;
  } finally {
    isInitializing = false;
  }
}

export function getWhisperStatus() {
  return {
    status: currentStatus,
    progress: loadProgress,
    error: lastError,
  };
}

/**
 * Start listening to microphone with Web Audio API (sampleRate: 16000)
 * Works in Firefox, Chrome, and all standard browsers.
 */
export async function startWhisperRecording({
  onAudioLevel,
  onSpeechDetected,
  onSilence,
  silenceThresholdMs = 1300,
  volumeThreshold = 0.02,
} = {}) {
  // Ensure Whisper pipeline is warming up
  initWhisperSTT().catch((e) => console.warn('Whisper preload note:', e.message));

  if (activeAudioCtx) {
    stopWhisperRecording();
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Microphone access requires HTTPS or localhost. If connecting on mobile via IP, enable chrome://flags/#unsafely-treat-insecure-origin-as-secure');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  activeMediaStream = stream;

  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  const audioCtx = new AudioContextClass({ sampleRate: 16000 });
  activeAudioCtx = audioCtx;

  const source = audioCtx.createMediaStreamSource(stream);
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 256;

  // 4096 buffer size at 16kHz = ~0.25s chunks
  const processor = audioCtx.createScriptProcessor(4096, 1, 1);
  activeProcessor = processor;
  collectedChunks = [];
  hasSpoken = false;
  lastSoundTime = Date.now();

  processor.onaudioprocess = (e) => {
    const input = e.inputBuffer.getChannelData(0);
    collectedChunks.push(new Float32Array(input));

    // Calculate volume (RMS)
    let sum = 0;
    for (let i = 0; i < input.length; i++) {
      sum += input[i] * input[i];
    }
    const rms = Math.sqrt(sum / input.length);
    onAudioLevel?.(Math.min(1.0, rms * 5)); // Scaled for UI display

    const now = Date.now();
    if (rms >= volumeThreshold) {
      if (!hasSpoken) {
        hasSpoken = true;
        onSpeechDetected?.();
      }
      lastSoundTime = now;
    } else if (hasSpoken) {
      // Check silence duration after speaking
      if (now - lastSoundTime >= silenceThresholdMs) {
        hasSpoken = false;
        onSilence?.();
      }
    }
  };

  source.connect(analyser);
  source.connect(processor);
  processor.connect(audioCtx.destination);

  return stream;
}

/**
 * Stop microphone recording and transcribe accumulated audio with Whisper
 */
export async function stopWhisperRecordingAndTranscribe() {
  const chunksToProcess = [...collectedChunks];
  stopWhisperRecording();

  if (chunksToProcess.length === 0) {
    return { text: '' };
  }

  // Merge Float32Array chunks into a single 16kHz audio buffer
  const totalLength = chunksToProcess.reduce((sum, chunk) => sum + chunk.length, 0);
  // Need at least 0.4s of audio (6400 samples) to avoid noise
  if (totalLength < 6400) {
    return { text: '' };
  }

  const mergedAudio = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of chunksToProcess) {
    mergedAudio.set(chunk, offset);
    offset += chunk.length;
  }

  const pipelineInstance = await initWhisperSTT();
  console.log(`[WhisperSTT] Transcribing ${totalLength} samples locally...`);

  const output = await pipelineInstance(mergedAudio);
  let text = '';
  if (typeof output === 'string') {
    text = output;
  } else if (output?.text) {
    text = output.text;
  }

  // Clean transcript
  text = text.trim();
  // Filter out hallucinated whisper artifacts like "[BLANK_AUDIO]" or repeated "you"
  if (
    text.toLowerCase() === 'you' ||
    text.toLowerCase() === 'thank you' ||
    text.startsWith('[') ||
    text.startsWith('(')
  ) {
    // Only return if substantive
    if (totalLength < 16000) text = '';
  }

  return { text };
}

/**
 * Cleanly stop microphone stream and audio context
 */
export function stopWhisperRecording() {
  if (silenceCheckTimer) {
    clearInterval(silenceCheckTimer);
    silenceCheckTimer = null;
  }

  if (activeProcessor) {
    try {
      activeProcessor.disconnect();
    } catch {
      // ignore
    }
    activeProcessor = null;
  }

  if (activeAudioCtx) {
    try {
      activeAudioCtx.close();
    } catch {
      // ignore
    }
    activeAudioCtx = null;
  }

  if (activeMediaStream) {
    activeMediaStream.getTracks().forEach((track) => track.stop());
    activeMediaStream = null;
  }
}
