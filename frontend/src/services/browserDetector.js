/**
 * Browser-side Object Detection Service
 * Runs on-device in WebGL/WebGPU/WASM using COCO-SSD (MobileNet/SSD)
 * Eliminates backend YOLO latency and supports 15-30 FPS real-time detection.
 */
import * as tf from '@tensorflow/tfjs';
import * as cocoSsd from '@tensorflow-models/coco-ssd';

let modelPromise = null;
let modelInstance = null;

export async function loadBrowserDetector() {
  if (modelInstance) return modelInstance;
  if (!modelPromise) {
    modelPromise = (async () => {
      // Ensure tf backend is ready (defaults to webgl in modern browsers)
      await tf.ready();
      console.log('⚡ Initializing browser-side Object Detector (WebGL)...');
      const loadedModel = await cocoSsd.load({
        base: 'lite_mobilenet_v2', // Fast, lightweight model ideal for web/mobile browsers
      });
      modelInstance = loadedModel;
      console.log('✅ Browser-side Object Detector ready');
      return loadedModel;
    })();
  }
  return modelPromise;
}

/**
 * Run object detection on a live HTMLVideoElement or HTMLCanvasElement
 * @param {HTMLVideoElement|HTMLCanvasElement} mediaElement
 * @param {number} minScore Minimum confidence threshold (default: 0.5)
 * @returns {Promise<Array<{bbox: [number, number, number, number], class: string, score: number}>>}
 */
export async function detectObjectsInBrowser(mediaElement, minScore = 0.5) {
  if (!mediaElement) return [];
  try {
    const model = await loadBrowserDetector();
    const predictions = await model.detect(mediaElement);
    return predictions.filter((p) => p.score >= minScore);
  } catch (err) {
    console.error('Browser detection error:', err);
    return [];
  }
}

/**
 * Friendly emoji mapper for common Alzheimer's/daily care objects
 */
export const OBJECT_EMOJIS = {
  'cell phone': '📱',
  bottle: '🥤',
  cup: '☕',
  book: '📖',
  clock: '⏰',
  chair: '🪑',
  couch: '🛋️',
  bed: '🛏️',
  tv: '📺',
  laptop: '💻',
  mouse: '🖱️',
  keyboard: '⌨️',
  person: '👤',
  backpack: '🎒',
  handbag: '👜',
  umbrella: '☂️',
  spoon: '🥄',
  fork: '🍴',
  knife: '🔪',
  bowl: '🥣',
  toothbrush: '🪥',
  scissors: '✂️',
  glasses: '👓',
  remote: '📱',
};

export function getObjectEmoji(label) {
  return OBJECT_EMOJIS[label.toLowerCase()] || '📦';
}
