/**
 * Unified Vision Service (Powered by Microsoft Florence-2-base-ft with SmolVLM support)
 * Provides dense scene descriptions, OCR, object detection, and multimodal perception
 * accelerated on WebGPU.
 */
import {
  initFlorence2,
  describeSceneWithFlorence2,
  describeSceneHybrid as florenceHybrid,
  getFlorence2Status,
  subscribeFlorence2,
  checkWebGPUAdapter as checkAdapter,
  warmUpVisionWhenIdle,
  willDescribeOnDevice,
} from './florenceService';

export { warmUpVisionWhenIdle, willDescribeOnDevice };

// Forwarding and aliasing for seamless backwards compatibility
export const checkWebGPUAdapter = checkAdapter;
export const initSmolVLM = initFlorence2;
export const getSmolVLMStatus = getFlorence2Status;
export const subscribeSmolVLM = subscribeFlorence2;

export const initVisionEngine = initFlorence2;
export const getVisionStatus = getFlorence2Status;
export const subscribeVision = subscribeFlorence2;

/**
 * Primary Hybrid Scene Understanding function
 */
export async function describeSceneHybrid(options) {
  return florenceHybrid(options);
}

export {
  initFlorence2,
  describeSceneWithFlorence2,
  getFlorence2Status,
  subscribeFlorence2,
};
