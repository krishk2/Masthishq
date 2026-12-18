/**
 * Florence-2 runs here, in a background worker, so downloading the model,
 * starting it and describing a photo never freeze the page.
 *
 * Messages in:  { type: 'init', device }            device: 'webgpu' | 'wasm'
 *               { type: 'describe', id, image, task, maxNewTokens }   image: Blob
 * Messages out: { type: 'status', status, progress, device, error }
 *               { type: 'result', id, task, text, usedFallback }
 *               { type: 'failed', id, error }
 */
import { Florence2ForConditionalGeneration, AutoProcessor, RawImage, env } from '@huggingface/transformers';

const MODEL_ID = 'onnx-community/Florence-2-base-ft';
const MAX_SIDE = 512; // larger photos are shrunk first: faster, and no worse for captions

env.allowLocalModels = false;
env.useBrowserCache = true; // after the first download the model loads from the browser cache

let loading = null;
let processor = null;
let model = null;
let device = 'wasm';

const post = (msg) => self.postMessage(msg);
const status = (state, extra = {}) => post({ type: 'status', status: state, device, ...extra });

async function hasWebGPU() {
  try {
    return Boolean(self.navigator?.gpu && (await self.navigator.gpu.requestAdapter()));
  } catch {
    return false;
  }
}

// The model is several files; report one percentage across all of them.
function makeProgress() {
  const files = new Map();
  let last = -1;
  return (info) => {
    if (!info || info.status !== 'progress' || !info.file || !info.total) return;
    files.set(info.file, { loaded: info.loaded || 0, total: info.total });
    let loaded = 0;
    let total = 0;
    files.forEach((f) => { loaded += f.loaded; total += f.total; });
    const pct = total ? Math.min(99, Math.floor((loaded / total) * 100)) : 0;
    if (pct !== last) {
      last = pct;
      status('loading', { progress: pct });
    }
  };
}

function load(preferred) {
  if (!loading) {
    loading = (async () => {
      device = preferred === 'webgpu' && (await hasWebGPU()) ? 'webgpu' : 'wasm';
      status('loading', { progress: 0 });
      const progress_callback = makeProgress();
      processor = await AutoProcessor.from_pretrained(MODEL_ID);
      const options = {
        device,
        dtype: {
          embed_tokens: 'q4',
          vision_encoder: 'q4',
          encoder_model: 'q4',
          decoder_model_merged: 'q4',
        },
        progress_callback,
      };
      try {
        model = await Florence2ForConditionalGeneration.from_pretrained(MODEL_ID, options);
      } catch (err) {
        if (device !== 'webgpu') throw err;
        console.warn('[Florence-2 worker] WebGPU failed, using WASM instead:', err);
        device = 'wasm';
        status('loading', { progress: 0 });
        model = await Florence2ForConditionalGeneration.from_pretrained(MODEL_ID, { ...options, device });
      }
      status('ready', { progress: 100 });
    })().catch((err) => {
      loading = null; // allow a later retry
      status('error', { error: err?.message || 'Florence-2 could not load' });
      throw err;
    });
  }
  return loading;
}

async function run(image, task, maxNewTokens) {
  const inputs = await processor(image, task);
  const outputs = await model.generate({ ...inputs, max_new_tokens: maxNewTokens, do_sample: false });
  const generated = processor.batch_decode(outputs, { skip_special_tokens: false })[0];
  const parsed = processor.post_process_generation(generated, task, image.size);
  return String(parsed[task] || '').trim();
}

async function describe({ id, image, task, maxNewTokens }) {
  try {
    await load(device);
    let raw = await RawImage.fromBlob(image);
    if (raw.width > MAX_SIDE || raw.height > MAX_SIDE) {
      const scale = MAX_SIDE / Math.max(raw.width, raw.height);
      raw = await raw.resize(Math.max(64, Math.round(raw.width * scale)), Math.max(64, Math.round(raw.height * scale)));
    }
    let text = await run(raw, task, maxNewTokens);
    let usedFallback = false;
    // Nothing to read: describe the item instead.
    if (task === '<OCR>' && !text) {
      text = await run(raw, '<DETAILED_CAPTION>', 60);
      usedFallback = true;
    }
    post({ type: 'result', id, task, text, usedFallback });
  } catch (err) {
    post({ type: 'failed', id, error: err?.message || 'Florence-2 failed' });
  }
}

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'init') {
    load(msg.device).catch(() => {}); // the error is reported through status
  } else if (msg.type === 'describe') {
    describe(msg);
  }
});
