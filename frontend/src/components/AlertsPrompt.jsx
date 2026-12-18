import React, { useEffect, useState } from 'react';
import { BellRing, BellOff, Check, X } from 'lucide-react';
import {
  checkPushStatus,
  getPushBlocker,
  PUSH_BLOCKER_MESSAGES,
  PUSH_CHANGED_EVENT,
  sendTestPush,
  subscribeToPush,
} from '../utils/push';

const SNOOZE_KEY = 'masthishq.alertsPrompt.until';
const DAY = 24 * 60 * 60 * 1000;
// How long "Not now" keeps the card away, per reason.
const SNOOZE_DAYS = { ask: 3, dismissed: 1, denied: 7, 'ios-install': 7, insecure: 1 };

const snoozedUntil = () => {
  try {
    return JSON.parse(localStorage.getItem(SNOOZE_KEY) || '{}');
  } catch {
    return {};
  }
};
const isSnoozed = (kind) => (snoozedUntil()[kind] || 0) > Date.now();
const snooze = (kind) => {
  const all = snoozedUntil();
  all[kind] = Date.now() + (SNOOZE_DAYS[kind] || 1) * DAY;
  localStorage.setItem(SNOOZE_KEY, JSON.stringify(all));
};

const TITLES = {
  insecure: 'Alerts need a secure connection',
  'ios-install': 'Add Masthishq to your Home Screen',
  denied: 'Notifications are blocked',
};

/**
 * After sign-in, asks once (in plain words, with a real button) to turn on reminder
 * alerts for this device. Browsers only show their permission question after a
 * click, and many people never find the bell in the navbar.
 * If alerts can't work here, it says why and what to do instead of failing silently.
 */
export default function AlertsPrompt({ enabled, role }) {
  const [phase, setPhase] = useState('hidden'); // hidden | ask | working | done | blocked
  const [blocker, setBlocker] = useState(null);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    // Wait a moment so the card doesn't land on top of a page that is still loading.
    const timer = setTimeout(async () => {
      const reason = getPushBlocker();
      if (reason === 'unsupported') return; // nothing the person can do; reminders still pop up in the app
      if (reason) {
        if (!isSnoozed(reason) && !cancelled) {
          setBlocker(reason);
          setPhase('blocked');
        }
        return;
      }
      if (Notification.permission === 'granted' && (await checkPushStatus())) return; // already on
      if (!isSnoozed('ask') && !isSnoozed('dismissed') && !cancelled) setPhase('ask');
    }, 1500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [enabled]);

  // Turned on from the navbar bell instead: put the card away.
  useEffect(() => {
    const onChange = () => checkPushStatus().then((on) => on && setPhase((p) => (p === 'ask' ? 'hidden' : p)));
    window.addEventListener(PUSH_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(PUSH_CHANGED_EVENT, onChange);
  }, []);

  if (!enabled || phase === 'hidden') return null;

  const turnOn = async () => {
    setPhase('working');
    const ok = await subscribeToPush();
    if (ok) {
      setPhase('done');
      sendTestPush().catch(() => {});
      setTimeout(() => setPhase('hidden'), 4500);
      return;
    }
    const reason = getPushBlocker();
    if (reason) {
      setBlocker(reason);
      setPhase('blocked');
    } else if (Notification.permission === 'default') {
      snooze('dismissed'); // closed the browser's question: ask again tomorrow
      setPhase('hidden');
    } else {
      setBlocker(null);
      setPhase('blocked'); // allowed, but registering the device failed
    }
  };

  const notNow = () => {
    snooze(phase === 'blocked' ? blocker || 'dismissed' : 'ask');
    setPhase('hidden');
  };

  const recheck = () => {
    // After unblocking in the browser's site settings the page must reload to see it.
    window.location.reload();
  };

  const forPatient = role !== 'caregiver';
  let icon = <BellRing size={26} aria-hidden="true" />;
  let title = 'Get reminders on this device';
  let body = forPatient
    ? "Your family's reminders will appear here, with their voice, even when Masthishq is closed."
    : 'See each reminder on this device too, at the moment it reaches your family member.';
  let actions = (
    <>
      <button type="button" className="ap-primary" onClick={turnOn} disabled={phase === 'working'}>
        {phase === 'working' ? 'Waiting for your browser…' : 'Turn on alerts'}
      </button>
      <button type="button" className="ap-secondary" onClick={notNow} disabled={phase === 'working'}>Not now</button>
    </>
  );
  if (phase === 'working') {
    body = 'Your browser is asking for permission. Choose "Allow".';
  } else if (phase === 'done') {
    icon = <Check size={26} aria-hidden="true" />;
    title = 'Alerts are on';
    body = "We've sent a test notification so you can see what reminders look like.";
    actions = null;
  } else if (phase === 'blocked') {
    icon = <BellOff size={26} aria-hidden="true" />;
    title = TITLES[blocker] || 'Alerts could not be turned on';
    body = PUSH_BLOCKER_MESSAGES[blocker] || 'Something went wrong while setting up this device. Please try the bell in the top bar in a moment.';
    actions = (
      <>
        {blocker === 'denied' && <button type="button" className="ap-primary" onClick={recheck}>I've allowed it</button>}
        <button type="button" className={blocker === 'denied' ? 'ap-secondary' : 'ap-primary'} onClick={notNow}>
          {blocker === 'denied' ? 'Not now' : 'Got it'}
        </button>
      </>
    );
  }

  return (
    <aside className={`ap-card ap-${phase}`} role="dialog" aria-labelledby="ap-title" aria-describedby="ap-body">
      {phase !== 'done' && phase !== 'working' && (
        <button type="button" className="ap-close" onClick={notNow} aria-label="Close">
          <X size={18} aria-hidden="true" />
        </button>
      )}
      <div className="ap-icon">{icon}</div>
      <div className="ap-text">
        <h2 id="ap-title" className="ap-title">{title}</h2>
        <p id="ap-body" className="ap-body">{body}</p>
        {actions && <div className="ap-actions">{actions}</div>}
      </div>
      <style>{`
        .ap-card {
          position: fixed; right: 24px; bottom: 24px; z-index: 1500;
          width: min(400px, calc(100vw - 32px)); box-sizing: border-box;
          display: flex; gap: 16px; padding: 22px 22px 20px;
          background: #111827; color: #f1f5f9; font-family: var(--font-body);
          border: 1px solid rgba(167,139,250,.35); border-radius: 20px;
          box-shadow: 0 24px 60px rgba(2,6,23,.55);
          animation: ap-in .35s cubic-bezier(.2,.8,.2,1);
        }
        .ap-done { border-color: rgba(16,185,129,.5); }
        .ap-blocked { border-color: rgba(251,191,36,.45); }
        .ap-icon {
          flex: none; width: 48px; height: 48px; border-radius: 14px; display: grid; place-items: center;
          background: rgba(139,92,246,.18); color: #c4b5fd;
        }
        .ap-done .ap-icon { background: rgba(16,185,129,.18); color: #6ee7b7; }
        .ap-blocked .ap-icon { background: rgba(251,191,36,.15); color: #fcd34d; }
        .ap-text { min-width: 0; padding-right: 14px; }
        .ap-title { margin: 2px 0 6px; font-size: 1.15rem; line-height: 1.3; font-weight: 600; }
        .ap-body { margin: 0; color: #cbd5e1; font-size: 1rem; line-height: 1.5; }
        .ap-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 16px; }
        .ap-actions button {
          min-height: 46px; padding: 0 20px; border-radius: 12px; font: inherit; font-weight: 600; font-size: 1rem; cursor: pointer;
        }
        .ap-primary { background: #8b5cf6; color: #fff; border: none; }
        .ap-primary:hover:not(:disabled) { background: #7c3aed; }
        .ap-secondary { background: transparent; color: #e2e8f0; border: 1px solid rgba(148,163,184,.4); }
        .ap-secondary:hover:not(:disabled) { background: rgba(148,163,184,.12); }
        .ap-actions button:disabled { opacity: .7; cursor: default; }
        .ap-actions button:focus-visible, .ap-close:focus-visible { outline: 3px solid #fbbf24; outline-offset: 2px; }
        .ap-close {
          position: absolute; top: 10px; right: 10px; width: 36px; height: 36px; border-radius: 10px;
          display: grid; place-items: center; background: transparent; border: none; color: #94a3b8; cursor: pointer;
        }
        .ap-close:hover { background: rgba(148,163,184,.12); color: #f1f5f9; }
        @keyframes ap-in { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
        @media (max-width: 640px) {
          .ap-card {
            left: 12px; right: 12px; bottom: 12px; width: auto;
            padding-bottom: calc(20px + env(safe-area-inset-bottom));
          }
        }
        @media (prefers-reduced-motion: reduce) { .ap-card { animation: none; } }
      `}</style>
    </aside>
  );
}
