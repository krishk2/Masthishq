import React, { useState } from 'react';
import { Zap, CheckCircle2, AlertTriangle, X, RefreshCw, Cpu, ExternalLink, Sparkles } from 'lucide-react';

export default function GpuTurboModal({ isOpen, onClose, onGpuEnabled }) {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const handleTestGPU = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      if (typeof navigator === 'undefined' || !navigator.gpu) {
        setTestResult({
          success: false,
          message: 'navigator.gpu is not available. Please enable "Unsafe WebGPU" flag in browser.',
        });
        return;
      }
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        setTestResult({
          success: true,
          message: 'Hardware GPU Adapter detected! WebGPU Turbo Mode is ready.',
        });
        onGpuEnabled?.();
      } else {
        setTestResult({
          success: false,
          message: 'Browser reported no available GPU adapter. Ensure "Vulkan" is set to Enabled in browser flags and relaunch.',
        });
      }
    } catch (err) {
      setTestResult({
        success: false,
        message: err.message || 'GPU adapter test failed',
      });
    } finally {
      setTesting(false);
    }
  };

  if (!isOpen) return null;

  const isBrave = typeof navigator !== 'undefined' && (navigator.brave || navigator.userAgent?.includes('Brave'));
  const flagsUrl = isBrave ? 'brave://flags' : 'chrome://flags';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg bg-slate-900 border border-purple-500/30 rounded-2xl p-6 shadow-2xl text-slate-200">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          title="Close"
        >
          <X size={18} />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3 mb-4">
          <div className="p-3 bg-gradient-to-br from-amber-500/20 to-purple-500/20 border border-amber-500/40 rounded-xl text-amber-400">
            <Zap size={24} />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              GPU Turbo Mode
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/40">
                Optional
              </span>
            </h3>
            <p className="text-xs text-slate-400">
              Hardware-accelerated on-device AI vision & speech
            </p>
          </div>
        </div>

        {/* Status Callout */}
        <div className="p-3.5 mb-5 rounded-xl bg-slate-800/80 border border-slate-700/80 text-xs space-y-2">
          <div className="flex items-center gap-2 font-medium text-slate-200">
            <Cpu size={14} className="text-blue-400 flex-shrink-0" />
            <span>
              Current Engine: <strong className="text-white">CPU (WebAssembly SIMD)</strong>
            </span>
          </div>
          <p className="text-slate-400 text-[11px] leading-relaxed">
            Masthishq already runs 100% locally on your CPU. On Linux, Chromium/Brave disables Vulkan GPU acceleration by default. Enabling WebGPU unlocks <strong>5× faster</strong> response times using your graphics card.
          </p>
        </div>

        {/* 3-Step Instructions */}
        <div className="space-y-3 mb-5">
          <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
            <Sparkles size={13} className="text-amber-400" />
            Enable in 30 Seconds:
          </h4>

          <ol className="space-y-2.5 text-xs text-slate-300">
            <li className="flex items-start gap-2.5 bg-slate-800/40 p-2.5 rounded-lg border border-white/5">
              <span className="flex items-center justify-center w-5 h-5 rounded-full bg-purple-500/20 text-purple-300 text-[11px] font-bold flex-shrink-0">
                1
              </span>
              <div>
                Open a new tab and paste:{' '}
                <code className="text-amber-300 bg-black/40 px-1.5 py-0.5 rounded text-[11px] font-mono select-all">
                  {flagsUrl}
                </code>
              </div>
            </li>

            <li className="flex items-start gap-2.5 bg-slate-800/40 p-2.5 rounded-lg border border-white/5">
              <span className="flex items-center justify-center w-5 h-5 rounded-full bg-purple-500/20 text-purple-300 text-[11px] font-bold flex-shrink-0">
                2
              </span>
              <div>
                Search and set both to <strong className="text-emerald-400">Enabled</strong>:
                <div className="mt-1 flex flex-wrap gap-1.5">
                  <span className="bg-slate-700/60 px-2 py-0.5 rounded text-[11px] font-mono text-purple-200 border border-purple-500/20">
                    Vulkan
                  </span>
                  <span className="bg-slate-700/60 px-2 py-0.5 rounded text-[11px] font-mono text-purple-200 border border-purple-500/20">
                    Unsafe WebGPU
                  </span>
                </div>
              </div>
            </li>

            <li className="flex items-start gap-2.5 bg-slate-800/40 p-2.5 rounded-lg border border-white/5">
              <span className="flex items-center justify-center w-5 h-5 rounded-full bg-purple-500/20 text-purple-300 text-[11px] font-bold flex-shrink-0">
                3
              </span>
              <div>
                Click the blue <strong className="text-white">Relaunch</strong> button at the bottom of the browser.
              </div>
            </li>
          </ol>
        </div>

        {/* Live Test Result Banner */}
        {testResult && (
          <div
            className={`p-3 mb-4 rounded-xl text-xs flex items-start gap-2.5 border ${
              testResult.success
                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                : 'bg-amber-950/60 border-amber-500/40 text-amber-200'
            }`}
          >
            {testResult.success ? (
              <CheckCircle2 size={16} className="text-emerald-400 flex-shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle size={16} className="text-amber-400 flex-shrink-0 mt-0.5" />
            )}
            <span className="text-[11px] leading-relaxed">{testResult.message}</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-white transition-colors"
          >
            Continue with CPU Mode
          </button>

          <button
            type="button"
            onClick={handleTestGPU}
            disabled={testing}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-purple-600 hover:from-amber-400 hover:to-purple-500 text-white text-xs font-semibold shadow-lg shadow-purple-900/30 transition-all disabled:opacity-50"
          >
            <RefreshCw size={13} className={testing ? 'animate-spin' : ''} />
            <span>{testing ? 'Testing GPU Adapter...' : 'Test GPU Connection'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
