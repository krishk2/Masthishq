import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Check, Play, Volume2 } from 'lucide-react';
import { reminderService } from '../services/reminderService';
import { speakWithBrowserTTS, cancelSpeech } from '../services/browserSpeech';

const POLL_MS = 30 * 1000;

/**
 * Shows a reminder on the patient's screen when it goes off, with its photo and
 * the family's voice note (or the text read aloud). Works without push
 * notifications: it asks the server every 30 s and whenever the app comes back
 * to the foreground. "Done" marks it as heard so it does not come back until
 * it fires again.
 */
const ReminderAlert = ({ enabled }) => {
    const [queue, setQueue] = useState([]);
    const [needsTap, setNeedsTap] = useState(false);
    const [busy, setBusy] = useState(false);
    const audioRef = useRef(null);
    const announcedRef = useRef(new Set());
    const doneBtnRef = useRef(null);

    const current = queue[0] || null;

    const poll = useCallback(async () => {
        if (!enabled) return;
        try {
            const active = await reminderService.listActiveReminders();
            setQueue((prev) => {
                // Keep the one on screen first; add new ones after it.
                const ids = new Set(prev.map((r) => r.id));
                const stillActive = new Set(active.map((r) => r.id));
                const kept = prev.filter((r) => stillActive.has(r.id));
                return [...kept, ...active.filter((r) => !ids.has(r.id))];
            });
        } catch {
            // Offline or signed out: try again on the next tick.
        }
    }, [enabled]);

    useEffect(() => {
        if (!enabled) return undefined;
        const first = setTimeout(poll, 0); // right away (on sign-in, or after a notification opened the app)
        const timer = setInterval(poll, POLL_MS);
        const onVisible = () => { if (document.visibilityState === 'visible') poll(); };
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('focus', poll);
        return () => {
            clearTimeout(first);
            clearInterval(timer);
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('focus', poll);
        };
    }, [enabled, poll]);

    const playMessage = useCallback(() => {
        if (!current) return;
        setNeedsTap(false);
        if (current.voice_url && audioRef.current) {
            cancelSpeech();
            audioRef.current.currentTime = 0;
            audioRef.current.play().catch(() => setNeedsTap(true));
        } else {
            const from = current.from_name ? `A reminder from ${current.from_name}. ` : 'A reminder. ';
            speakWithBrowserTTS(from + current.text, {});
        }
    }, [current]);

    // Announce each reminder once when it appears.
    useEffect(() => {
        if (!current || announcedRef.current.has(current.id + current.last_notified_at)) return;
        announcedRef.current.add(current.id + current.last_notified_at);
        doneBtnRef.current?.focus();
        // Give the <audio> element a moment to attach its source.
        const t = setTimeout(playMessage, 300);
        return () => clearTimeout(t);
    }, [current, playMessage]);

    const done = async () => {
        if (!current) return;
        setBusy(true);
        audioRef.current?.pause();
        cancelSpeech();
        try {
            await reminderService.acknowledgeReminder(current.id);
        } catch {
            // Even if this fails, take it off the screen; the server shows it again next time.
        }
        setQueue((q) => q.slice(1));
        setNeedsTap(false);
        setBusy(false);
    };

    if (!enabled || !current) return null;

    const photo = reminderService.resolveImageUrl(current.image_url);
    const voice = reminderService.resolveImageUrl(current.voice_url);

    return (
        <div className="ra-backdrop">
            <div className="ra-card" role="alertdialog" aria-modal="true" aria-labelledby="ra-title" aria-describedby="ra-text">
                <div className="ra-ring" aria-hidden="true"><Bell size={30} /></div>
                <p className="ra-kicker" id="ra-title">
                    {current.from_name ? `Reminder from ${current.from_name}` : 'Reminder'}
                </p>
                {photo && <img className="ra-photo" src={photo} alt="" />}
                <p className="ra-text" id="ra-text">{current.text}</p>

                {voice && <audio ref={audioRef} src={voice} preload="auto" />}

                <div className="ra-actions">
                    <button type="button" className={`ra-btn ra-play ${needsTap ? 'is-pulsing' : ''}`} onClick={playMessage}>
                        {voice ? <Play size={24} aria-hidden="true" /> : <Volume2 size={24} aria-hidden="true" />}
                        {needsTap ? 'Tap to hear the message' : voice ? 'Play message again' : 'Read it to me again'}
                    </button>
                    <button type="button" ref={doneBtnRef} className="ra-btn ra-done" onClick={done} disabled={busy}>
                        <Check size={26} aria-hidden="true" /> Done
                    </button>
                </div>
                {queue.length > 1 && <p className="ra-more">{queue.length - 1} more reminder{queue.length > 2 ? 's' : ''} after this</p>}
            </div>

            <style>{`
                .ra-backdrop {
                    position: fixed; inset: 0; z-index: 3000; display: grid; place-items: center; padding: 20px;
                    background: radial-gradient(circle at 50% 30%, rgba(139,92,246,0.35), rgba(2,6,23,0.92) 60%);
                    backdrop-filter: blur(6px); animation: raFade .3s ease;
                }
                .ra-card {
                    width: min(560px, 100%); max-height: 100%; overflow-y: auto; box-sizing: border-box;
                    background: #111827; border: 1px solid rgba(167,139,250,0.35); border-radius: 28px;
                    padding: 32px 28px 26px; text-align: center; color: #f8fafc;
                    box-shadow: 0 30px 80px rgba(0,0,0,0.55); animation: raRise .4s cubic-bezier(.2,.8,.2,1);
                    font-family: var(--font-body);
                }
                .ra-ring {
                    width: 72px; height: 72px; margin: 0 auto 14px; border-radius: 999px; display: grid; place-items: center;
                    background: linear-gradient(135deg, #f59e0b, #f97316); color: #fff;
                    box-shadow: 0 0 0 10px rgba(245,158,11,0.15); animation: raRing 1.6s ease-in-out infinite;
                }
                .ra-kicker { margin: 0 0 14px; color: #fcd34d; font-weight: 700; font-size: 1.15rem; letter-spacing: .01em; }
                .ra-photo { width: 100%; max-height: 260px; object-fit: cover; border-radius: 18px; margin-bottom: 16px; }
                .ra-text { font-family: var(--font-display); font-size: clamp(1.6rem, 4.5vw, 2.2rem); line-height: 1.25; margin: 0 0 24px; }
                .ra-actions { display: flex; flex-direction: column; gap: 12px; }
                .ra-btn {
                    display: inline-flex; align-items: center; justify-content: center; gap: 10px; min-height: 64px;
                    border-radius: 18px; border: 0; cursor: pointer; font: inherit; font-weight: 700; font-size: 1.25rem;
                }
                .ra-btn:focus-visible { outline: 4px solid #fbbf24; outline-offset: 3px; }
                .ra-play { background: rgba(255,255,255,0.08); color: #fff; border: 1px solid rgba(255,255,255,0.16); }
                .ra-play.is-pulsing { background: #8b5cf6; animation: raPulse 1.4s infinite; }
                .ra-done { background: #10b981; color: #052e1b; font-size: 1.45rem; min-height: 72px; }
                .ra-done:hover { background: #34d399; }
                .ra-more { margin: 14px 0 0; color: #94a3b8; }
                @keyframes raFade { from { opacity: 0; } }
                @keyframes raRise { from { opacity: 0; transform: translateY(24px) scale(.98); } }
                @keyframes raRing { 0%,100% { transform: rotate(0); } 10% { transform: rotate(-14deg); } 20% { transform: rotate(12deg); } 30% { transform: rotate(-8deg); } 40% { transform: rotate(0); } }
                @keyframes raPulse { 50% { box-shadow: 0 0 0 10px rgba(139,92,246,0); } 0% { box-shadow: 0 0 0 0 rgba(139,92,246,.6); } }
                @media (prefers-reduced-motion: reduce) { .ra-backdrop, .ra-card, .ra-ring, .ra-play.is-pulsing { animation: none; } }
            `}</style>
        </div>
    );
};

export default ReminderAlert;
