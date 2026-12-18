/**
 * Face detection in the browser with YuNet (OpenCV Zoo, MIT licence, 233 KB).
 *
 * Finds every face in a photo or video frame, with 5 landmarks per face
 * (right eye, left eye, nose tip, right and left mouth corners, as seen in
 * the image). Runs on onnxruntime-web's plain WASM build (3.7 MB gzipped,
 * fetched only when a face check first runs, then cached). Measured
 * on a heavily loaded 6 GB laptop: model ready in ~13-16 s (first engine
 * compile), then ~0.25 s per picture: fine for checking a photo, and for
 * live guidance a few times a second ("no face yet", "move closer", "ready").
 * Checked against OpenCV's own YuNet on 32 pictures: same faces found in all,
 * boxes overlap 87-96%, landmarks within ~5% of the face width (median).
 *
 * The model has a fixed 640x640 input: the picture is scaled to fit (keeping
 * its shape), padded, and results are mapped back to the picture's own pixels.
 * Decoding follows OpenCV's FaceDetectorYN (modules/objdetect/src/face_detect.cpp).
 */
// The WASM-only build: half the size of the default one, which also carries
// WebGPU support that a 233 KB model doesn't need.
import * as ort from 'onnxruntime-web/wasm';
// Without this, onnxruntime looks for its engine next to Vite's pre-bundled
// modules, gets the app's HTML page instead, and fails to start
// ("expected magic word 00 61 73 6d"). Vite resolves the real file here.
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

ort.env.wasm.wasmPaths = { wasm: ortWasmUrl };

const MODEL_URL = '/models/face_detection_yunet_2023mar.onnx';
const SIZE = 640;
const STRIDES = [8, 16, 32];

let sessionPromise = null;
let ready = false;
let canvas = null;
let queue = Promise.resolve(); // one run at a time: they share a canvas and a session

/** Load the model once (about 233 KB). Safe to call many times. */
export function loadFaceDetector() {
  if (!sessionPromise) {
    sessionPromise = ort.InferenceSession.create(MODEL_URL, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    }).then((session) => {
      ready = true;
      return session;
    }).catch((err) => {
      sessionPromise = null; // allow a retry
      throw err;
    });
  }
  return sessionPromise;
}

/** True once the model has loaded: a check then takes a fraction of a second. */
export const isFaceDetectorReady = () => ready;

function sourceSize(source) {
  return {
    width: source.videoWidth || source.naturalWidth || source.width,
    height: source.videoHeight || source.naturalHeight || source.height,
  };
}

/** Picture -> 1x3x640x640 BGR float tensor (0-255, as OpenCV feeds YuNet). */
function toTensor(source) {
  const { width, height } = sourceSize(source);
  if (!width || !height) throw new Error('The picture has no size yet');
  const scale = Math.min(SIZE / width, SIZE / height);
  if (!canvas) {
    canvas = typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(SIZE, SIZE)
      : Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE });
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.drawImage(source, 0, 0, Math.round(width * scale), Math.round(height * scale));
  const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
  const plane = SIZE * SIZE;
  const input = new Float32Array(3 * plane);
  for (let i = 0, p = 0; p < plane; i += 4, p++) {
    input[p] = data[i + 2]; // B
    input[plane + p] = data[i + 1]; // G
    input[2 * plane + p] = data[i]; // R
  }
  return { tensor: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]), scale };
}

function iou(a, b) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return inter / (a.width * a.height + b.width * b.height - inter || 1);
}

/**
 * Find faces.
 * @param {HTMLImageElement|HTMLVideoElement|HTMLCanvasElement|ImageBitmap} source
 * @returns {Promise<Array<{x:number,y:number,width:number,height:number,score:number,landmarks:Array<{x:number,y:number}>}>>}
 *   in the source's own pixels, best first
 */
export function detectFaces(source, options) {
  const run = queue.then(() => detectNow(source, options));
  queue = run.catch(() => {});
  return run;
}

async function detectNow(source, { scoreThreshold = 0.7, nmsThreshold = 0.3, maxFaces = 10 } = {}) {
  const session = await loadFaceDetector();
  const { tensor, scale } = toTensor(source);
  const out = await session.run({ [session.inputNames[0]]: tensor });

  const candidates = [];
  for (const stride of STRIDES) {
    const cols = SIZE / stride;
    const cls = out[`cls_${stride}`].data;
    const obj = out[`obj_${stride}`].data;
    const bbox = out[`bbox_${stride}`].data;
    const kps = out[`kps_${stride}`].data;
    for (let i = 0; i < cls.length; i++) {
      const score = Math.sqrt(Math.min(Math.max(cls[i], 0), 1) * Math.min(Math.max(obj[i], 0), 1));
      if (score < scoreThreshold) continue;
      const r = Math.floor(i / cols);
      const c = i % cols;
      const cx = (c + bbox[i * 4]) * stride;
      const cy = (r + bbox[i * 4 + 1]) * stride;
      const w = Math.exp(bbox[i * 4 + 2]) * stride;
      const h = Math.exp(bbox[i * 4 + 3]) * stride;
      const landmarks = [];
      for (let n = 0; n < 5; n++) {
        landmarks.push({
          x: ((kps[i * 10 + 2 * n] + c) * stride) / scale,
          y: ((kps[i * 10 + 2 * n + 1] + r) * stride) / scale,
        });
      }
      candidates.push({
        x: (cx - w / 2) / scale,
        y: (cy - h / 2) / scale,
        width: w / scale,
        height: h / scale,
        score,
        landmarks,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const faces = [];
  for (const cand of candidates) {
    if (faces.every((f) => iou(f, cand) < nmsThreshold)) faces.push(cand);
    if (faces.length >= maxFaces) break;
  }
  return faces;
}

/**
 * Plain-words check of a photo for enrolment or recognition:
 * 'none' | 'many' | 'small' | 'ok'  (+ the main face)
 */
export async function checkFaceForPhoto(source, { minFaceShare = 0.12 } = {}) {
  const faces = await detectFaces(source);
  if (faces.length === 0) return { status: 'none', faces };
  const { width } = sourceSize(source);
  const main = faces.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a));
  if (faces.length > 1 && faces.filter((f) => f.width > main.width * 0.6).length > 1) {
    return { status: 'many', faces, face: main };
  }
  if (main.width / width < minFaceShare) return { status: 'small', faces, face: main };
  return { status: 'ok', faces, face: main };
}

/**
 * Check a photo file (Blob) before it is uploaded. Resolves to the result of
 * checkFaceForPhoto, or null when the check could not run in time (old
 * browser, slow first load): the server then makes the final decision.
 */
export async function checkPhotoBlob(blob, { timeoutMs = 20000, ...options } = {}) {
  let timer = null;
  const work = createImageBitmap(blob).then((bitmap) =>
    checkFaceForPhoto(bitmap, options).finally(() => bitmap.close?.()));
  work.catch(() => {}); // a late failure after the timeout is not an error
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); });
  try {
    return await Promise.race([work, timeout]);
  } catch (err) {
    console.warn('Face check skipped:', err?.message || err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Plain-words advice for each check result, for the person and for others. */
export const FACE_ADVICE = {
  none: "I couldn't find a face in this photo. Choose one where the face is clearly visible, looking towards the camera.",
  many: 'There is more than one person in this photo. A photo with only this person works best.',
  small: 'The face is quite small in this photo. A closer photo will be recognised more reliably.',
};
