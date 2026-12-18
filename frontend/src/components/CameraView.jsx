import React, { useRef, useEffect, useState, useCallback, useImperativeHandle, forwardRef } from 'react';
import { Camera, RefreshCw, Sparkles } from 'lucide-react';
import { loadBrowserDetector, detectObjectsInBrowser, getObjectEmoji } from '../services/browserDetector';
import { warmUpVisionWhenIdle, subscribeSmolVLM, getSmolVLMStatus } from '../services/smolvlmService';

const CameraView = forwardRef(function CameraView(
  {
    onCapture,
    isProcessing,
    trigger,
    isActive = false,
    enableLiveDetection = true,
    onObjectsDetected,
    cameraMode = 'object',
  },
  ref
) {
  const videoRef = useRef(null);
  const captureCanvasRef = useRef(null);
  const overlayCanvasRef = useRef(null);
  const animationFrameRef = useRef(null);
  const isDetectingRef = useRef(false);
  const isStartingRef = useRef(false);
  const streamRef = useRef(null);
  const detectedObjectsRef = useRef([]);

  // Load the face guide while the camera looks for people, so a picture
  // without a face can be answered at once (see handleCapture in App).
  useEffect(() => {
    if (!isActive || cameraMode !== 'person') return;
    import('../services/faceDetector')
      .then((m) => m.loadFaceDetector())
      .catch(() => { /* optional */ });
  }, [isActive, cameraMode]);

  const onObjectsDetectedRef = useRef(onObjectsDetected);
  useEffect(() => {
    onObjectsDetectedRef.current = onObjectsDetected;
  }, [onObjectsDetected]);

  const [error, setError] = useState(null);
  const [modelReady, setModelReady] = useState(false);
  const [detectedObjects, setDetectedObjects] = useState([]);
  const [vlmState, setVlmState] = useState(getSmolVLMStatus());

  // 1. Subscribe to SmolVLM in-browser status
  useEffect(() => {
    const unsub = subscribeSmolVLM((state) => {
      setVlmState(state);
    });

    // On a capable device, get on-device vision ready while the camera is in use.
    // Until it is ready, "Describe" uses cloud vision, so nobody waits for the download.
    if (isActive) warmUpVisionWhenIdle();

    return () => {
      unsub();
    };
  }, [isActive]);

  // 2. Initialize Browser YOLO/COCO Detector Model
  useEffect(() => {
    let mounted = true;
    if (enableLiveDetection && isActive) {
      loadBrowserDetector()
        .then(() => {
          if (mounted) setModelReady(true);
        })
        .catch((err) => {
          console.warn('Browser detector could not load:', err);
        });
    }
    return () => {
      mounted = false;
    };
  }, [enableLiveDetection, isActive]);

  // 3. Stop Camera (Zero State Dependencies to Prevent Infinite Re-render Loop)
  const stopCamera = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch (e) {
          console.warn('Error stopping video track:', e);
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    detectedObjectsRef.current = [];
    setDetectedObjects([]);
  }, []);

  // 4. Start Camera (Idempotent: Reuses Active Stream, Never Flickers)
  const startCamera = useCallback(async () => {
    // If stream is already live, ensure attached to video element and return
    if (streamRef.current && streamRef.current.getVideoTracks().some((t) => t.readyState === 'live')) {
      if (videoRef.current && videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
        videoRef.current.play().catch(() => {});
      }
      return;
    }

    if (isStartingRef.current) return;
    isStartingRef.current = true;

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera requires HTTPS or localhost. On mobile LAN, enable insecure origin flag in chrome://flags');
      }
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'environment',
        },
      });

      streamRef.current = mediaStream;
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
        videoRef.current.play().catch((e) => {
          console.warn('Video auto-play delayed until user interaction:', e);
        });
      }
      setError(null);
    } catch (err) {
      setError(err.message || 'Could not access camera. Please allow permissions.');
      console.error('Camera access error:', err);
    } finally {
      isStartingRef.current = false;
    }
  }, []);

  // 5. Stable Camera Lifecycle Effect (Runs ONCE when isActive changes)
  useEffect(() => {
    if (isActive) {
      startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isActive, startCamera, stopCamera]);

  // 6. Draw Detection Overlays (Only Resizes Buffer When Dimensions Change)
  const drawDetections = useCallback((predictions, videoEl) => {
    const canvas = overlayCanvasRef.current;
    if (!canvas || !videoEl) return;

    const width = videoEl.videoWidth || 640;
    const height = videoEl.videoHeight || 480;

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, width, height);

    predictions.forEach((item) => {
      const [x, y, w, h] = item.bbox;
      const emoji = getObjectEmoji(item.class);
      const label = `${emoji} ${item.class} ${Math.round(item.score * 100)}%`;

      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 3;
      ctx.shadowColor = 'rgba(16, 185, 129, 0.6)';
      ctx.shadowBlur = 8;
      ctx.strokeRect(x, y, w, h);

      ctx.shadowBlur = 0;
      ctx.font = 'bold 14px system-ui, sans-serif';
      const textWidth = ctx.measureText(label).width;
      const tagHeight = 24;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(x, Math.max(0, y - tagHeight), textWidth + 14, tagHeight);

      ctx.fillStyle = '#10b981';
      ctx.fillRect(x, Math.max(0, y - tagHeight), textWidth + 14, 2);

      ctx.fillStyle = '#f8fafc';
      ctx.fillText(label, x + 7, Math.max(16, y - 7));
    });
  }, []);

  // 7. Continuous Real-time Detection Loop
  useEffect(() => {
    if (!isActive || !modelReady || !enableLiveDetection) return;

    let lastRun = 0;
    const intervalMs = 150; // Smooth 6-7 FPS
    let isCancelled = false;

    const loop = async (timestamp) => {
      if (isCancelled) return;

      if (
        videoRef.current &&
        videoRef.current.readyState >= 2 &&
        videoRef.current.videoWidth > 0 &&
        !isDetectingRef.current &&
        timestamp - lastRun >= intervalMs
      ) {
        lastRun = timestamp;
        isDetectingRef.current = true;
        try {
          const preds = await detectObjectsInBrowser(videoRef.current, 0.45);
          if (!isCancelled) {
            detectedObjectsRef.current = preds;
            setDetectedObjects(preds);
            drawDetections(preds, videoRef.current);
            if (onObjectsDetectedRef.current) {
              onObjectsDetectedRef.current(preds);
            }
          }
        } catch (e) {
          console.warn('Detection frame skip:', e);
        } finally {
          isDetectingRef.current = false;
        }
      }

      if (!isCancelled) {
        animationFrameRef.current = requestAnimationFrame(loop);
      }
    };

    animationFrameRef.current = requestAnimationFrame(loop);

    return () => {
      isCancelled = true;
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [isActive, modelReady, enableLiveDetection, drawDetections]);

  // 8. Snapshot Capture Promise
  const captureFrame = useCallback(
    (customOptions = {}) => {
      return new Promise((resolve, reject) => {
        if (!videoRef.current || !captureCanvasRef.current) {
          return reject(new Error('Camera video element not available'));
        }

        const video = videoRef.current;
        if (video.videoWidth === 0 || video.videoHeight === 0 || video.readyState < 2) {
          return reject(new Error('Camera video stream not ready yet'));
        }

        const canvas = captureCanvasRef.current;
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        const currentDetections = detectedObjectsRef.current || [];

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              return reject(new Error('Failed to create image blob from video'));
            }
            const payload = {
              blob,
              canvas,
              detectedObjects: currentDetections,
              isVlm: customOptions.isVlm ?? (cameraMode === 'vlm'),
              cameraMode: customOptions.cameraMode || cameraMode,
              prompt: customOptions.prompt || null,
            };
            if (onCapture) {
              onCapture(blob, currentDetections, payload);
            }
            resolve(payload);
          },
          'image/jpeg',
          0.9
        );
      });
    },
    [onCapture, cameraMode]
  );

  // 9. Imperative API for Parent Components (e.g. ChatInterface on visual voice questions)
  useImperativeHandle(
    ref,
    () => ({
      captureSnapshot: (options) => captureFrame(options),
      // For guided checks: the live video, and a still frame that does not go
      // through onCapture (the caller decides what to do with it).
      getVideo: () => videoRef.current,
      grabFrame: () => new Promise((resolve, reject) => {
        const video = videoRef.current;
        if (!video?.videoWidth) return reject(new Error('Camera not ready'));
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0);
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No frame'))), 'image/jpeg', 0.92);
      }),
      getDetectedObjects: () => detectedObjectsRef.current || [],
      isReady: () => {
        const v = videoRef.current;
        return !!(v && v.videoWidth > 0 && v.videoHeight > 0 && v.readyState >= 2);
      },
      waitForReady: (timeoutMs = 3500) => {
        return new Promise((resolve, reject) => {
          const start = Date.now();
          const check = () => {
            const v = videoRef.current;
            if (v && v.videoWidth > 0 && v.videoHeight > 0 && v.readyState >= 2) {
              return resolve(true);
            }
            if (Date.now() - start > timeoutMs) {
              return reject(new Error('Camera took too long to start streaming'));
            }
            setTimeout(check, 100);
          };
          check();
        });
      },
    }),
    [captureFrame]
  );

  const capture = useCallback(() => {
    captureFrame({ isVlm: cameraMode === 'vlm', cameraMode }).catch((err) => {
      console.warn('Capture failed:', err.message);
    });
  }, [captureFrame, cameraMode]);

  const captureForVlm = useCallback(() => {
    captureFrame({ isVlm: true, cameraMode: 'vlm' }).catch((err) => {
      console.warn('VLM capture failed:', err.message);
    });
  }, [captureFrame]);

  useEffect(() => {
    if (trigger && trigger > 0 && isActive) {
      capture();
    }
  }, [trigger, isActive, capture]);

  return (
    <div className="camera-container">
      {error ? (
        <div className="errorbox">{error}</div>
      ) : (
        <div className="video-wrapper">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="video-feed"
            onLoadedMetadata={() => {
              if (overlayCanvasRef.current && videoRef.current) {
                overlayCanvasRef.current.width = videoRef.current.videoWidth;
                overlayCanvasRef.current.height = videoRef.current.videoHeight;
              }
              if (videoRef.current) {
                videoRef.current.play().catch(() => {});
              }
            }}
          />
          {/* Overlaid real-time bounding boxes canvas */}
          <canvas ref={overlayCanvasRef} className="overlay-canvas" />
          {/* Invisible canvas for capturing still image */}
          <canvas ref={captureCanvasRef} style={{ display: 'none' }} />

          {/* Real-time Browser Vision Status Pill (Left) */}
          <div className="vision-status-pill">
            <span className={`status-dot ${modelReady ? 'ready' : 'loading'}`} />
            <span className="status-text">
              {modelReady
                ? detectedObjects.length > 0
                  ? `Seeing ${detectedObjects.length} object${detectedObjects.length > 1 ? 's' : ''}`
                  : 'Live Vision Active'
                : 'Loading Detector...'}
            </span>
          </div>

          {/* Real-time In-Browser SmolVLM Status Pill (Right) */}
          <div className="vlm-status-pill">
            <Sparkles size={11} className={vlmState.status === 'ready' ? 'text-purple-300' : 'text-slate-400'} />
            <span className="status-text">
              {vlmState.status === 'ready'
                ? 'On-device vision'
                : vlmState.status === 'loading'
                ? `Cloud vision · on-device ${vlmState.progress}%`
                : 'Cloud vision'}
            </span>
          </div>

          {/* Controls Bar Floating on Bottom of Video */}
          <div className="controls">
            <button
              onClick={capture}
              disabled={isProcessing || !!error}
              className="capture-btn"
              title="Identify Person or Object"
            >
              {isProcessing ? <RefreshCw className="spin" /> : <Camera size={24} />}
            </button>

            <button
              onClick={captureForVlm}
              disabled={isProcessing || !!error}
              className="vlm-describe-btn"
              title="Describe what the camera sees, or read text"
            >
              <Sparkles size={15} className="text-purple-200" />
              <span>Describe</span>
            </button>
          </div>
        </div>
      )}

      {/* Live Detected Object Chips */}
      {detectedObjects.length > 0 && (
        <div className="detected-chips-bar">
          {detectedObjects.slice(0, 4).map((obj, idx) => (
            <span key={idx} className="detected-chip">
              <span>{getObjectEmoji(obj.class)}</span>
              <span className="capitalize">{obj.class}</span>
              <span className="chip-score">{Math.round(obj.score * 100)}%</span>
            </span>
          ))}
        </div>
      )}

      <style>{`
        .camera-container {
          position: relative;
          width: 100%;
          border-radius: 12px;
          overflow: hidden;
          background: #020617;
          box-shadow: 0 10px 30px rgba(0,0,0,0.5);
          border: 1px solid rgba(255,255,255,0.1);
        }
        .video-wrapper {
          position: relative;
          width: 100%;
          aspect-ratio: 4 / 3;
          background: #000;
          overflow: hidden;
        }
        .video-feed {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .overlay-canvas {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          pointer-events: none;
        }
        .vision-status-pill {
          position: absolute;
          top: 8px;
          left: 8px;
          z-index: 10;
          display: flex;
          align-items: center;
          gap: 6px;
          background: rgba(15, 23, 42, 0.85);
          backdrop-filter: blur(8px);
          padding: 4px 10px;
          border-radius: 9999px;
          border: 1px solid rgba(255, 255, 255, 0.12);
          color: #f8fafc;
          font-size: 11px;
          font-weight: 500;
        }
        .vlm-status-pill {
          position: absolute;
          top: 8px;
          right: 8px;
          z-index: 10;
          display: flex;
          align-items: center;
          gap: 5px;
          background: rgba(15, 23, 42, 0.85);
          backdrop-filter: blur(8px);
          padding: 4px 10px;
          border-radius: 9999px;
          border: 1px solid rgba(139, 92, 246, 0.35);
          color: #e2e8f0;
          font-size: 11px;
          font-weight: 600;
        }
        .status-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
        }
        .status-dot.ready {
          background: #10b981;
          box-shadow: 0 0 8px #10b981;
        }
        .status-dot.loading {
          background: #f59e0b;
          animation: pulse 1s infinite;
        }
        .detected-chips-bar {
          display: flex;
          gap: 6px;
          padding: 6px 10px;
          background: rgba(15, 23, 42, 0.95);
          border-top: 1px solid rgba(255,255,255,0.06);
          overflow-x: auto;
        }
        .detected-chip {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          background: rgba(16, 185, 129, 0.15);
          border: 1px solid rgba(16, 185, 129, 0.35);
          color: #a7f3d0;
          padding: 2px 8px;
          border-radius: 9999px;
          font-size: 11px;
          font-weight: 600;
          white-space: nowrap;
        }
        .chip-score {
          font-size: 9px;
          opacity: 0.75;
        }
        .controls {
          position: absolute;
          bottom: 12px;
          left: 0;
          right: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          z-index: 15;
          pointer-events: none;
        }
        .capture-btn {
          pointer-events: auto;
          background: linear-gradient(135deg, #10b981, #059669);
          border: 3px solid rgba(255,255,255,0.85);
          width: 52px;
          height: 52px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: transform 0.15s cubic-bezier(0.4, 0, 0.2, 1);
          color: white;
          box-shadow: 0 4px 15px rgba(16, 185, 129, 0.5);
        }
        .capture-btn:hover {
          transform: scale(1.06);
        }
        .capture-btn:active {
          transform: scale(0.94);
        }
        .capture-btn:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
        .vlm-describe-btn {
          pointer-events: auto;
          background: linear-gradient(135deg, #8b5cf6, #6d28d9);
          border: 1px solid rgba(255,255,255,0.25);
          padding: 8px 16px;
          border-radius: 9999px;
          display: flex;
          align-items: center;
          gap: 6px;
          color: white;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: transform 0.15s ease, background 0.15s ease;
          box-shadow: 0 4px 14px rgba(139, 92, 246, 0.4);
        }
        .vlm-describe-btn:hover {
          transform: scale(1.04);
        }
        .vlm-describe-btn:active {
          transform: scale(0.96);
        }
        .vlm-describe-btn:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
        .spin {
          animation: spin 1s linear infinite;
        }
        @keyframes spin { 
          100% { transform: rotate(360deg); } 
        }
        @keyframes pulse {
          50% { opacity: 0.4; }
        }
        .errorbox {
          padding: 40px;
          color: #f87171;
          text-align: center;
          font-size: 14px;
        }
      `}</style>
    </div>
  );
});

export default CameraView;
