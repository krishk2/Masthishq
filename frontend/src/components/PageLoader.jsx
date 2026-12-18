import React from 'react';

/** Shown for a moment while a screen's code loads for the first time. */
export default function PageLoader() {
  return (
    <div className="page-loader" role="status" aria-live="polite">
      <span className="page-loader-ring" aria-hidden="true" />
      <span className="page-loader-text">Getting things ready…</span>
      <style>{`
        .page-loader {
          min-height: 60vh; display: flex; flex-direction: column; align-items: center; justify-content: center;
          gap: 14px; color: #94a3b8; font-family: var(--font-body); font-size: 1rem;
          animation: page-loader-in .3s ease .15s both;
        }
        .page-loader-ring {
          width: 38px; height: 38px; border-radius: 50%;
          border: 3px solid rgba(148,163,184,.25); border-top-color: #a78bfa;
          animation: page-loader-spin .8s linear infinite;
        }
        @keyframes page-loader-spin { to { transform: rotate(360deg); } }
        @keyframes page-loader-in { from { opacity: 0; } to { opacity: 1; } }
        @media (prefers-reduced-motion: reduce) { .page-loader-ring { animation-duration: 2.4s; } }
      `}</style>
    </div>
  );
}
