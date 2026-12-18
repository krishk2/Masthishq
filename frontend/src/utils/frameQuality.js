import { t } from '../i18n';

/**
 * Is this camera frame good enough to read a label? Cheap checks on a small
 * grey copy of the frame, a few times a second:
 *   brightness  mean level, 0-255 (under ~45 is too dark to read print)
 *   sharpness   variance of a Laplacian filter (low = blurred or out of focus)
 *   motion      mean change since the previous frame (high = moving)
 */
const W = 160;
const H = 120;
let canvas = null;

export function measureFrame(video, previous = null) {
  if (!video?.videoWidth) return null;
  if (!canvas) {
    canvas = typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(W, H)
      : Object.assign(document.createElement('canvas'), { width: W, height: H });
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, W, H);
  const { data } = ctx.getImageData(0, 0, W, H);
  const gray = new Float32Array(W * H);
  let sum = 0;
  for (let i = 0, p = 0; p < gray.length; i += 4, p++) {
    gray[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    sum += gray[p];
  }
  let lapSum = 0;
  let lapSq = 0;
  let n = 0;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const p = y * W + x;
      const v = 4 * gray[p] - gray[p - 1] - gray[p + 1] - gray[p - W] - gray[p + W];
      lapSum += v;
      lapSq += v * v;
      n++;
    }
  }
  let motion = 0;
  if (previous) {
    for (let p = 0; p < gray.length; p++) motion += Math.abs(gray[p] - previous[p]);
    motion /= gray.length;
  }
  const mean = lapSum / n;
  return { gray, brightness: sum / gray.length, sharpness: lapSq / n - mean * mean, motion };
}

/** The one thing to say next, or null when the frame is good. */
export function frameAdvice(q) {
  if (!q) return 'show_item';
  if (q.brightness < 45) return 'more_light';
  if (q.motion > 12) return 'hold_still';
  if (q.sharpness < 40) return 'hold_still';
  return null;
}

/** The coaching phrase for an advice key, in the chosen language. */
export const coaching = (key) => t(`coach.${key || 'show_item'}`);
