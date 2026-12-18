/**
 * Scene description ("What is in front of me?") and reading text from photos.
 *
 * Cloud first, on-device when ready:
 *  - A question is answered straight away by the backend's cloud vision.
 *  - On a capable device (WebGPU, enough memory, not on a slow or data-saving
 *    connection) Florence-2 downloads in a background worker while the camera
 *    is in use. From then on photos are described on the device itself, which
 *    is quicker and keeps them private. The model stays in the browser cache,
 *    so the next visit loads it in seconds.
 *  - Nobody waits for the model to download, and the page never freezes,
 *    because Florence-2 runs in florence.worker.js, off the main thread.
 */
import memoryService from './memoryService';

const MODEL_ID = 'onnx-community/Florence-2-base-ft';

let worker = null;
let currentStatus = 'unloaded'; // 'unloaded' | 'loading' | 'ready' | 'error'
let downloadProgress = 0;
let lastError = null;
let activeDevice = null; // 'webgpu' | 'wasm' once loading starts
let readyWaiters = [];
let nextRequestId = 1;
const pending = new Map();
const listeners = new Set();

const snapshot = () => ({
  status: currentStatus,
  progress: downloadProgress,
  error: lastError,
  device: activeDevice,
});

function notifyListeners() {
  const state = snapshot();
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
  fn(snapshot());
  return () => listeners.delete(fn);
}

export function getFlorence2Status() {
  return snapshot();
}

function settleReadyWaiters(error) {
  const waiters = readyWaiters;
  readyWaiters = [];
  waiters.forEach(({ resolve, reject }) => (error ? reject(error) : resolve()));
}

function onWorkerMessage(event) {
  const msg = event.data || {};
  if (msg.type === 'status') {
    currentStatus = msg.status;
    downloadProgress = msg.progress ?? downloadProgress;
    activeDevice = msg.device || activeDevice;
    lastError = msg.error || null;
    notifyListeners();
    if (msg.status === 'ready') settleReadyWaiters();
    if (msg.status === 'error') settleReadyWaiters(new Error(lastError));
  } else if (msg.type === 'result' || msg.type === 'failed') {
    const request = pending.get(msg.id);
    if (!request) return;
    pending.delete(msg.id);
    if (msg.type === 'result') request.resolve(msg);
    else request.reject(new Error(msg.error));
  }
}

function onWorkerCrash(event) {
  console.error('[Florence-2] Worker stopped:', event.message || event);
  currentStatus = 'error';
  lastError = event.message || 'The on-device vision worker stopped';
  notifyListeners();
  settleReadyWaiters(new Error(lastError));
  pending.forEach((request) => request.reject(new Error(lastError)));
  pending.clear();
  worker?.terminate();
  worker = null;
}

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('./florence.worker.js', import.meta.url), { type: 'module' });
    worker.addEventListener('message', onWorkerMessage);
    worker.addEventListener('error', onWorkerCrash);
  }
  return worker;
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

let suitablePromise = null;
/**
 * Is this device a good fit for on-device vision? Without WebGPU, Florence-2
 * takes many seconds per photo, so the cloud is the better choice there.
 */
export function onDeviceVisionSuitable() {
  if (!suitablePromise) {
    suitablePromise = (async () => {
      if (typeof navigator === 'undefined') return false;
      const conn = navigator.connection;
      if (conn?.saveData) return false;
      if (conn?.effectiveType && /(^|-)2g|3g/.test(conn.effectiveType)) return false;
      if (typeof navigator.deviceMemory === 'number' && navigator.deviceMemory < 4) return false;
      return checkWebGPUAdapter();
    })();
  }
  return suitablePromise;
}

/** Has this browser already downloaded the model (so loading it is quick)? */
export async function isFlorenceCached() {
  try {
    if (typeof caches === 'undefined') return false;
    const cache = await caches.open('transformers-cache');
    const keys = await cache.keys();
    return keys.some((req) => req.url.includes(MODEL_ID) && req.url.includes('vision_encoder'));
  } catch {
    return false;
  }
}

/**
 * Start loading Florence-2 in the background worker. Resolves once it is ready.
 */
export function initFlorence2({ devicePreference = 'webgpu' } = {}) {
  if (currentStatus === 'ready') return Promise.resolve(snapshot());
  const ready = new Promise((resolve, reject) => readyWaiters.push({ resolve, reject }));
  if (currentStatus !== 'loading') {
    currentStatus = 'loading';
    downloadProgress = 0;
    lastError = null;
    notifyListeners();
    getWorker().postMessage({ type: 'init', device: devicePreference });
  }
  return ready.then(snapshot);
}

const idle = (fn) =>
  typeof window !== 'undefined' && 'requestIdleCallback' in window
    ? window.requestIdleCallback(fn, { timeout: 5000 })
    : setTimeout(fn, 2000);

/**
 * Get on-device vision ready without getting in the way: only on a suitable
 * device, only when the browser is idle. With onlyIfCached, only when the model
 * is already downloaded (then it costs a few seconds and no data).
 */
export async function warmUpVisionWhenIdle({ onlyIfCached = false } = {}) {
  if (currentStatus === 'ready' || currentStatus === 'loading') return;
  if (!(await onDeviceVisionSuitable())) return;
  if (onlyIfCached && !(await isFlorenceCached())) return;
  idle(() => {
    initFlorence2().catch((err) => console.info('[Florence-2] On-device vision unavailable:', err.message));
  });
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

async function toBlob(imageSource) {
  if (typeof Blob !== 'undefined' && imageSource instanceof Blob) return imageSource;
  if (typeof HTMLCanvasElement !== 'undefined' && imageSource instanceof HTMLCanvasElement) {
    const blob = await new Promise((resolve) => imageSource.toBlob(resolve, 'image/jpeg', 0.9));
    if (blob) return blob;
  }
  if (typeof imageSource === 'string') {
    return (await fetch(imageSource)).blob();
  }
  throw new Error('Unsupported imageSource type for Florence-2');
}

/**
 * Describe scene or read text using Florence-2 (on this device, in the worker).
 * Waits for the model if it is still loading: callers that must answer quickly
 * should use describeSceneHybrid instead.
 * @param {HTMLCanvasElement|Blob|string} imageSource - Canvas, Blob, or Data URL
 * @param {string} prompt - User question or instruction
 * @param {Array} detectedObjects - Real-time detected objects from browser detector
 */
export async function describeSceneWithFlorence2(imageSource, prompt = null, detectedObjects = []) {
  await initFlorence2();
  const image = await toBlob(imageSource);
  const task = selectFlorenceTask(prompt);
  const id = nextRequestId++;
  const result = await new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({
      type: 'describe',
      id,
      image,
      task,
      maxNewTokens: task === '<MORE_DETAILED_CAPTION>' ? 120 : 60,
    });
  });

  let rawOutput = result.text;
  if (task === '<OCR>' && !result.usedFallback) {
    rawOutput = `I can read the following text on the item: "${result.text}"`;
  } else if (task === '<OCR>' && !rawOutput) {
    rawOutput = 'I see the item clearly, but there is no readable text printed on it.';
  }

  return {
    text: formatFlorenceOutput(rawOutput, detectedObjects),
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
    if (!/[.!?"]$/.test(cleaned)) {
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

/** Will the next description run on this device (true) or in the cloud (false)? */
export function willDescribeOnDevice() {
  return currentStatus === 'ready';
}

/**
 * Describe what the camera sees, as fast as possible:
 * on this device if Florence-2 is already loaded, otherwise in the cloud right
 * away (and Florence-2 starts getting ready in the background for next time).
 */
export async function describeSceneHybrid({
  imageSource,
  imageBlob = null,
  prompt = 'What is in front of me?',
  detectedObjects = [],
  forceCloud = false,
}) {
  if (!forceCloud && currentStatus === 'ready') {
    try {
      const result = await describeSceneWithFlorence2(imageSource, prompt, detectedObjects);
      if (result && result.text) {
        return result;
      }
    } catch (localErr) {
      console.warn('[Florence-2] On-device description failed, using the cloud:', localErr);
    }
  } else if (!forceCloud) {
    warmUpVisionWhenIdle();
  }

  // Cloud vision through the backend
  try {
    const blob = imageBlob || (imageSource instanceof Blob ? imageSource : await toBlob(imageSource));
    const fallbackRes = await memoryService.describeScene({
      imageBlob: blob,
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
