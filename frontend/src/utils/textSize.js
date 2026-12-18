/**
 * Text size for the whole app: normal, large or largest. Stored on this device
 * and applied as <html data-text-size>, which scales every rem-based size.
 */
import { useSyncExternalStore } from 'react';

export const TEXT_SIZES = ['normal', 'large', 'xlarge'];
const KEY = 'masthishq.textSize';
const listeners = new Set();

function read() {
  try {
    const v = localStorage.getItem(KEY);
    return TEXT_SIZES.includes(v) ? v : 'normal';
  } catch {
    return 'normal';
  }
}

let current = read();
const apply = () => {
  if (typeof document !== 'undefined') document.documentElement.dataset.textSize = current;
};
apply();

export function setTextSize(size) {
  if (!TEXT_SIZES.includes(size)) return;
  current = size;
  try {
    localStorage.setItem(KEY, size);
  } catch {
    /* keep it for this page */
  }
  apply();
  listeners.forEach((fn) => fn());
}

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const get = () => current;

export function useTextSize() {
  return [useSyncExternalStore(subscribe, get, get), setTextSize];
}
