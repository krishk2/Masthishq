/**
 * In-Browser Moonshine Speech-to-Text (ASR) Service
 * Model: onnx-community/moonshine-tiny-ONNX
 * Uses Hugging Face Transformers.js (WebGPU / WASM CPU).
 * Specifically designed for real-time edge devices with variable-length audio
 * and significantly lower latency and fewer hallucinations than Whisper.
 */

let moonshinePipeline = null;
let isInitializing = false;
let currentStatus = 'unloaded'; // 'unloaded' | 'loading' | 'ready' | 'error'
let loadProgress = 0;
let lastError = null;

let _hasWebGPU = null;

/**
 * Check if WebGPU is available with a real hardware adapter
 */
export async function isWebGPUAvailable() {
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
 * Initialize the Moonshine Tiny ONNX pipeline in browser
 */
export async function initMoonshineSTT({ onProgress } = {}) {
  if (moonshinePipeline) {
    currentStatus = 'ready';
    return moonshinePipeline;
  }

  if (isInitializing) {
    while (isInitializing) {
      await new Promise((r) => setTimeout(r, 100));
    }
    if (moonshinePipeline) return moonshinePipeline;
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
    let dtype = 'q8';
    console.log(`[MoonshineSTT] Initializing onnx-community/moonshine-tiny-ONNX on ${device} (${dtype})...`);

    const progressCallback = (info) => {
      if (info?.status === 'progress' && info.total) {
        const pct = Math.min(100, Math.round((info.loaded / info.total) * 100));
        loadProgress = pct;
        onProgress?.(pct);
      }
    };

    try {
      moonshinePipeline = await pipeline('automatic-speech-recognition', 'onnx-community/moonshine-tiny-ONNX', {
        device,
        dtype,
        progress_callback: progressCallback,
      });
    } catch (gpuErr) {
      if (device === 'webgpu') {
        console.warn('[MoonshineSTT] WebGPU init failed, falling back to CPU (WASM):', gpuErr);
        device = 'cpu';
        moonshinePipeline = await pipeline('automatic-speech-recognition', 'onnx-community/moonshine-tiny-ONNX', {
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
    console.log('[MoonshineSTT] Successfully loaded in browser!');
    return moonshinePipeline;
  } catch (err) {
    console.error('[MoonshineSTT] Failed to load Moonshine pipeline:', err);
    currentStatus = 'error';
    lastError = err.message || 'Moonshine initialization failed';
    throw err;
  } finally {
    isInitializing = false;
  }
}

/**
 * Returns current loading status of Moonshine
 */
export function getMoonshineStatus() {
  return {
    status: currentStatus,
    progress: loadProgress,
    error: lastError,
  };
}

/**
 * Transcribe a 16kHz mono Float32Array audio buffer using Moonshine
 * @param {Float32Array} audio - 16000Hz mono audio samples
 * @returns {Promise<{ text: string }>}
 */
export async function transcribeAudioWithMoonshine(audio) {
  if (!audio || audio.length < 3200) {
    // Less than ~0.2s of audio is noise or accidental click
    return { text: '' };
  }

  const pipelineInstance = await initMoonshineSTT();
  console.log(`[MoonshineSTT] Transcribing ${audio.length} audio samples (${(audio.length / 16000).toFixed(2)}s)...`);

  const output = await pipelineInstance(audio);
  let text = '';
  if (typeof output === 'string') {
    text = output;
  } else if (output?.text) {
    text = output.text;
  }

  text = text.trim();

  // Filter out any empty brackets or repetitive hallucinations
  if (text.startsWith('[') && text.endsWith(']')) {
    text = '';
  }

  return { text };
}
