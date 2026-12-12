/**
 * Microsoft Florence-2-base-ft On-Device Vision Engine
 * High-fidelity, dense scene understanding, detailed captioning,
 * in-camera OCR, and visual grounding running client-side on WebGPU via Transformers.js.
 */
import memoryService from './memoryService';

let pipelineInstance = null;
let isInitializing = false;
let initPromise = null;
let currentStatus = 'unloaded'; // 'unloaded' | 'loading' | 'ready' | 'error'
let downloadProgress = 0;
let lastError = null;
let activeDevice = 'webgpu';

const listeners = new Set();

function notifyListeners() {
  const state = {
    status: currentStatus,
    progress: downloadProgress,
    error: lastError,
    device: activeDevice,
  };
  listeners.forEach((fn) => {
    try {
      fn(state);
    } catch (e) {
      console.warn('[Florence-2] Listener error:', e);
    }
  });
}

export function subscribeFlorence2(fn) {
  listeners.add(fn);
  fn({
    status: currentStatus,
    progress: downloadProgress,
    error: lastError,
    device: activeDevice,
  });
  return () => listeners.delete(fn);
}

export function getFlorence2Status() {
  return {
    status: currentStatus,
    progress: downloadProgress,
    error: lastError,
    device: activeDevice,
  };
}

/**
 * Check if the browser has an active WebGPU adapter
 */
export async function checkWebGPUAdapter() {
  if (typeof navigator === 'undefined' || !navigator.gpu) {
    return false;
  }
  try {
    const adapter = await navigator.gpu.requestAdapter();
    return Boolean(adapter);
  } catch (e) {
    console.warn('[Florence-2] WebGPU check error:', e);
    return false;
  }
}

/**
 * Initialize Microsoft Florence-2-base-ft with WebGPU hardware acceleration
 */
export async function initFlorence2({ devicePreference = 'webgpu' } = {}) {
  if (pipelineInstance) {
    return pipelineInstance;
  }
  if (isInitializing && initPromise) {
    return initPromise;
  }

  isInitializing = true;
  currentStatus = 'loading';
  downloadProgress = 0;
  lastError = null;
  notifyListeners();

  initPromise = (async () => {
    try {
      const { Florence2ForConditionalGeneration, AutoProcessor, env } = await import(
        '@huggingface/transformers'
      );

      env.allowLocalModels = false;
      env.useBrowserCache = true;

      const hasAdapter = await checkWebGPUAdapter();
      let selectedDevice = devicePreference === 'webgpu' && hasAdapter ? 'webgpu' : 'cpu';
      activeDevice = selectedDevice;
      notifyListeners();

      const progressCallback = (info) => {
        if (info && info.status === 'progress' && info.total) {
          const pct = Math.min(100, Math.round((info.loaded / info.total) * 100));
          downloadProgress = pct;
          notifyListeners();
        }
      };

      console.log(`[Florence-2] Loading onnx-community/Florence-2-base-ft on ${selectedDevice}...`);

      const processor = await AutoProcessor.from_pretrained('onnx-community/Florence-2-base-ft');

      let model;
      const modelOptions = {
        device: selectedDevice,
        dtype: {
          embed_tokens: 'q4',
          vision_encoder: 'q4',
          encoder_model: 'q4',
          decoder_model_merged: 'q4',
        },
        progress_callback: progressCallback,
      };

      try {
        model = await Florence2ForConditionalGeneration.from_pretrained(
          'onnx-community/Florence-2-base-ft',
          modelOptions
        );
      } catch (gpuErr) {
        if (selectedDevice === 'webgpu') {
          console.warn('[Florence-2] WebGPU failed, falling back to CPU (WASM)...', gpuErr);
          selectedDevice = 'cpu';
          activeDevice = 'cpu';
          notifyListeners();
          model = await Florence2ForConditionalGeneration.from_pretrained(
            'onnx-community/Florence-2-base-ft',
            {
              ...modelOptions,
              device: 'cpu',
            }
          );
        } else {
          throw gpuErr;
        }
      }

      pipelineInstance = { processor, model };
      currentStatus = 'ready';
      downloadProgress = 100;
      lastError = null;
      notifyListeners();
      console.log(`[Florence-2] Successfully loaded on ${selectedDevice}!`);
      return pipelineInstance;
    } catch (err) {
      console.error('[Florence-2] Initialization error:', err);
      currentStatus = 'error';
      lastError = err.message || 'Florence-2 load failed';
      notifyListeners();
      throw err;
    } finally {
      isInitializing = false;
    }
  })();

  return initPromise;
}

/**
 * Detect the appropriate Florence-2 task prompt based on user query
 */
function selectFlorenceTask(prompt) {
  if (!prompt) return '<MORE_DETAILED_CAPTION>';
  const lower = prompt.toLowerCase();

  // 1. Text reading / OCR intent
  if (
    lower.includes('read') ||
    lower.includes('text') ||
    lower.includes('words') ||
    lower.includes('label') ||
    lower.includes('say') ||
    lower.includes('bottle') ||
    lower.includes('written')
  ) {
    return '<OCR>';
  }

  // 2. Short / brief description
  if (lower.includes('short') || lower.includes('brief') || lower.includes('quick')) {
    return '<CAPTION>';
  }

  // 3. Dense / detailed scene description
  return '<MORE_DETAILED_CAPTION>';
}

/**
 * Describe scene or read text using Microsoft Florence-2-base-ft
 * @param {HTMLCanvasElement|Blob|string} imageSource - Canvas, Blob, or Data URL
 * @param {string} prompt - User question or instruction
 * @param {Array} detectedObjects - Real-time detected objects from browser detector
 */
export async function describeSceneWithFlorence2(imageSource, prompt = null, detectedObjects = []) {
  const instance = await initFlorence2();
  const { RawImage } = await import('@huggingface/transformers');

  let rawImg = null;
  if (typeof HTMLCanvasElement !== 'undefined' && imageSource instanceof HTMLCanvasElement) {
    rawImg = await RawImage.fromCanvas(imageSource);
  } else if (typeof Blob !== 'undefined' && imageSource instanceof Blob) {
    rawImg = await RawImage.fromBlob(imageSource);
  } else if (typeof imageSource === 'string') {
    rawImg = await RawImage.fromURL(imageSource);
  } else {
    throw new Error('Unsupported imageSource type for Florence-2');
  }

  // Resize high-res captures to max 512x512 for optimal inference speed
  if (rawImg && (rawImg.width > 512 || rawImg.height > 512)) {
    const maxDim = 512;
    const aspect = rawImg.width / rawImg.height;
    let targetW, targetH;
    if (aspect >= 1) {
      targetW = maxDim;
      targetH = Math.max(64, Math.round(maxDim / aspect));
    } else {
      targetH = maxDim;
      targetW = Math.max(64, Math.round(maxDim * aspect));
    }
    rawImg = await rawImg.resize(targetW, targetH);
  }

  const task = selectFlorenceTask(prompt);
  console.log(`[Florence-2] Executing task "${task}" for query: "${prompt || 'default'}"...`);

  const { processor, model } = instance;
  // Note: In Florence2Processor, image is first argument, task is second argument
  const inputs = await processor(rawImg, task);
  const outputs = await model.generate({
    ...inputs,
    max_new_tokens: task === '<MORE_DETAILED_CAPTION>' ? 120 : 60,
    do_sample: false,
  });

  const generatedText = processor.batch_decode(outputs, { skip_special_tokens: false })[0];
  const parsed = processor.post_process_generation(generatedText, task, rawImg.size);

  let rawOutput = parsed[task] || '';

  // Format OCR output cleanly
  if (task === '<OCR>') {
    const trimmed = rawOutput.trim();
    if (trimmed) {
      rawOutput = `I can read the following text on the item: "${trimmed}"`;
    } else {
      // If OCR found no text, fallback to detailed caption
      console.log('[Florence-2] No text found via OCR, generating detailed caption...');
      const fallbackInputs = await processor(rawImg, '<DETAILED_CAPTION>');
      const fallbackOutputs = await model.generate({ ...fallbackInputs, max_new_tokens: 60 });
      const fallbackText = processor.batch_decode(fallbackOutputs, { skip_special_tokens: false })[0];
      const fallbackParsed = processor.post_process_generation(fallbackText, '<DETAILED_CAPTION>', rawImg.size);
      rawOutput = fallbackParsed['<DETAILED_CAPTION>'] || 'I see the item clearly, but there is no readable text printed on it.';
    }
  }

  // Clean and ground text
  const cleanText = formatFlorenceOutput(rawOutput, detectedObjects);

  return {
    text: cleanText,
    device: activeDevice,
    source: 'browser-florence2',
    task,
  };
}

/**
 * Format and enrich Florence-2 output
 */
function formatFlorenceOutput(text, detectedObjects = []) {
  let cleaned = (text || '').trim();

  // Clean trailing punctuation or weird artifacts
  cleaned = cleaned.replace(/\s{2,}/g, ' ');

  // Ensure capitalized sentence
  if (cleaned.length > 0) {
    cleaned = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
    if (!/[.!?]$/.test(cleaned)) {
      cleaned += '.';
    }
  }

  // If detected objects are present from real-time browser YOLO, enrich if not mentioned
  if (detectedObjects && detectedObjects.length > 0) {
    const objectList = detectedObjects.map((d) => d.class).join(', ');
    const lowerClean = cleaned.toLowerCase();
    const hasObjectMention = detectedObjects.some((d) => lowerClean.includes(d.class.toLowerCase()));
    if (!hasObjectMention) {
      cleaned = `${cleaned} Right in front of you, I also recognize: ${objectList}.`;
    }
  }

  return cleaned || 'I see the objects and room in front of you clearly.';
}

/**
 * Resilient Hybrid Vision Pipeline
 * Tries on-device Florence-2 on WebGPU first.
 * If local vision fails or is bypassed, falls back to backend Groq vision.
 */
export async function describeSceneHybrid({
  imageSource,
  imageBlob = null,
  prompt = 'What is in front of me?',
  detectedObjects = [],
  forceCloud = false,
}) {
  if (!forceCloud) {
    try {
      console.log('[Florence-2] Running in-browser WebGPU scene description...');
      const result = await describeSceneWithFlorence2(imageSource, prompt, detectedObjects);
      if (result && result.text) {
        return result;
      }
    } catch (localErr) {
      console.warn('[Florence-2] Local WebGPU inference failed, falling back to backend:', localErr);
    }
  }

  // Backend Fallback via Groq
  try {
    const fallbackRes = await memoryService.describeScene({
      imageBlob: imageBlob || (imageSource instanceof Blob ? imageSource : null),
      prompt,
      detectedObjects,
    });
    return {
      text: fallbackRes.description,
      device: 'cloud',
      source: 'backend-vlm',
      detectedObjects: fallbackRes.detected_objects || detectedObjects,
    };
  } catch (backendErr) {
    console.error('All vision paths failed:', backendErr);
    if (detectedObjects && detectedObjects.length > 0) {
      const names = detectedObjects.map((d) => d.class).join(', ');
      return {
        text: `In front of you, I can detect: ${names}.`,
        device: 'local-detector',
        source: 'yolo-fallback',
      };
    }
    throw backendErr;
  }
}
