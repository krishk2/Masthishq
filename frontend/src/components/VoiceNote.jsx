import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, Pause, Play, RotateCcw, Square, Trash2 } from 'lucide-react';
import { SpeechRecognitionImpl, dictationLang } from '../utils/dictation';

/* ------------------------------------------------------------------ */
/* Voice note recorder: record, listen back, record again or remove.   */
/* ------------------------------------------------------------------ */

const pickMimeType = () => {
    if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
    // Chrome / Firefox / Edge record WebM-Opus, Safari records MP4-AAC.
    return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
        .find((t) => MediaRecorder.isTypeSupported(t)) || '';
};

const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/**
 * value: the recorded Blob (or null). existingUrl: a voice note already saved on the server.
 * onChange(blob | null). onRemoveExisting(): the saved note should be removed.
 */
export const VoiceNoteRecorder = ({
    value = null,
    existingUrl = null,
    onChange,
    onRemoveExisting,
    maxSeconds = 120,
    label = 'Voice note',
    hint = 'Record a short message in your own voice. It plays when the reminder goes off.',
}) => {
    const [state, setState] = useState('idle'); // idle | recording
    const [seconds, setSeconds] = useState(0);
    const [level, setLevel] = useState(0);
    const [error, setError] = useState('');
    const [playing, setPlaying] = useState(false);

    const recRef = useRef(null);
    const streamRef = useRef(null);
    const chunksRef = useRef([]);
    const timerRef = useRef(null);
    const rafRef = useRef(null);
    const audioCtxRef = useRef(null);
    const audioElRef = useRef(null);

    const blobUrl = useMemo(() => (value ? URL.createObjectURL(value) : null), [value]);
    useEffect(() => () => { if (blobUrl) URL.revokeObjectURL(blobUrl); }, [blobUrl]);

    const cleanup = () => {
        clearInterval(timerRef.current);
        cancelAnimationFrame(rafRef.current);
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        audioCtxRef.current?.close().catch(() => {});
        audioCtxRef.current = null;
        setLevel(0);
    };
    useEffect(() => () => cleanup(), []);

    const start = async () => {
        setError('');
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
            setError('This browser cannot record audio. Please try Chrome, Edge or Safari.');
            return;
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
            streamRef.current = stream;
            const mimeType = pickMimeType();
            const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
            chunksRef.current = [];
            rec.ondataavailable = (e) => { if (e.data.size) chunksRef.current.push(e.data); };
            rec.onstop = () => {
                const blob = new Blob(chunksRef.current, { type: rec.mimeType || mimeType || 'audio/webm' });
                cleanup();
                setState('idle');
                if (blob.size > 0) onChange?.(blob);
            };
            recRef.current = rec;
            rec.start(250);
            setSeconds(0);
            setState('recording');

            let elapsed = 0;
            timerRef.current = setInterval(() => {
                elapsed += 0.2;
                setSeconds(elapsed);
                if (elapsed >= maxSeconds) stop();
            }, 200);

            // Live input level, so people can see the microphone is hearing them.
            try {
                const Ctx = window.AudioContext || window.webkitAudioContext;
                const ctx = new Ctx();
                audioCtxRef.current = ctx;
                const analyser = ctx.createAnalyser();
                analyser.fftSize = 512;
                ctx.createMediaStreamSource(stream).connect(analyser);
                const data = new Uint8Array(analyser.fftSize);
                const tick = () => {
                    analyser.getByteTimeDomainData(data);
                    let peak = 0;
                    for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i] - 128));
                    setLevel(Math.min(1, peak / 64));
                    rafRef.current = requestAnimationFrame(tick);
                };
                tick();
            } catch { /* level meter is optional */ }
        } catch (err) {
            cleanup();
            setState('idle');
            setError(err?.name === 'NotAllowedError'
                ? 'Microphone access was blocked. Allow the microphone for this site in the browser address bar, then try again.'
                : 'Could not start the microphone. Please check it is connected.');
        }
    };

    const stop = () => {
        if (recRef.current && recRef.current.state !== 'inactive') recRef.current.stop();
    };

    const togglePlay = () => {
        const el = audioElRef.current;
        if (!el) return;
        if (el.paused) el.play().catch(() => {}); else el.pause();
    };

    const playableUrl = blobUrl || existingUrl;

    return (
        <div className="vn">
            <span className="vn-label">{label}</span>
            {hint && <p className="vn-hint">{hint}</p>}

            {state === 'recording' ? (
                <div className="vn-row vn-recording" role="status" aria-live="polite">
                    <span className="vn-rec-dot" aria-hidden="true" />
                    <span className="vn-time">{fmt(seconds)}</span>
                    <span className="vn-meter" aria-hidden="true">
                        {[0.15, 0.35, 0.6, 0.85, 1].map((th, i) => (
                            <i key={i} style={{ opacity: level >= th * 0.7 ? 1 : 0.25, height: `${10 + i * 5}px` }} />
                        ))}
                    </span>
                    <span className="vn-rec-text">Recording… speak now</span>
                    <button type="button" className="vn-btn vn-stop" onClick={stop}>
                        <Square size={18} aria-hidden="true" /> Stop
                    </button>
                </div>
            ) : playableUrl ? (
                <div className="vn-row">
                    <button type="button" className="vn-btn vn-play" onClick={togglePlay} aria-label={playing ? 'Pause the voice note' : 'Play the voice note'}>
                        {playing ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
                    </button>
                    <span className="vn-wave" aria-hidden="true">
                        {Array.from({ length: 22 }).map((_, i) => <i key={i} style={{ height: `${6 + ((i * 37) % 19)}px` }} />)}
                    </span>
                    <span className="vn-ready">{blobUrl ? 'New recording' : 'Saved voice note'}</span>
                    <button type="button" className="vn-btn vn-quiet" onClick={start}>
                        <RotateCcw size={18} aria-hidden="true" /> Record again
                    </button>
                    <button
                        type="button"
                        className="vn-btn vn-quiet vn-danger"
                        onClick={() => (blobUrl ? onChange?.(null) : onRemoveExisting?.())}
                        aria-label="Remove the voice note"
                    >
                        <Trash2 size={18} aria-hidden="true" />
                    </button>
                    <audio
                        ref={audioElRef}
                        src={playableUrl}
                        preload="metadata"
                        onPlay={() => setPlaying(true)}
                        onPause={() => setPlaying(false)}
                        onEnded={() => setPlaying(false)}
                    />
                </div>
            ) : (
                <button type="button" className="vn-btn vn-record" onClick={start}>
                    <Mic size={20} aria-hidden="true" /> Record a voice note
                </button>
            )}

            {error && <p className="vn-error" role="alert">{error}</p>}

            <style>{`
                .vn { display: flex; flex-direction: column; gap: 8px; }
                .vn-label { font-weight: 700; font-size: 1.05rem; color: #f1f5f9; }
                .vn-hint { margin: 0; color: #94a3b8; font-size: .95rem; }
                .vn-row {
                    display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
                    padding: 12px 14px; border-radius: 16px;
                    background: rgba(139,92,246,0.08); border: 1px solid rgba(167,139,250,0.3);
                }
                .vn-recording { background: rgba(239,68,68,0.08); border-color: rgba(248,113,113,0.45); }
                .vn-btn {
                    display: inline-flex; align-items: center; gap: 8px; min-height: 48px; padding: 0 16px;
                    border-radius: 999px; border: 1px solid rgba(255,255,255,0.14); cursor: pointer;
                    background: rgba(255,255,255,0.06); color: #f8fafc; font: inherit; font-weight: 600;
                }
                .vn-btn:hover { background: rgba(255,255,255,0.12); }
                .vn-btn:focus-visible { outline: 3px solid #fbbf24; outline-offset: 2px; }
                .vn-record {
                    align-self: flex-start; background: linear-gradient(90deg, #8b5cf6, #6366f1); border: 0;
                    box-shadow: 0 6px 20px rgba(139,92,246,0.35);
                }
                .vn-stop { background: #ef4444; border: 0; margin-left: auto; }
                .vn-play { width: 48px; padding: 0; justify-content: center; background: #8b5cf6; border: 0; }
                .vn-quiet { background: transparent; }
                .vn-danger { color: #fca5a5; width: 48px; padding: 0; justify-content: center; }
                .vn-rec-dot { width: 12px; height: 12px; border-radius: 99px; background: #ef4444; animation: vnPulse 1s infinite; }
                .vn-time { font-variant-numeric: tabular-nums; font-weight: 700; color: #fff; min-width: 3ch; }
                .vn-rec-text { color: #fecaca; }
                .vn-meter, .vn-wave { display: inline-flex; align-items: center; gap: 3px; }
                .vn-meter i { width: 5px; border-radius: 3px; background: #f87171; transition: opacity .1s; }
                .vn-wave i { width: 3px; border-radius: 2px; background: #c4b5fd; opacity: .8; }
                .vn-ready { color: #ddd6fe; font-weight: 600; margin-right: auto; }
                .vn-error { margin: 0; color: #fca5a5; }
                @keyframes vnPulse { 50% { opacity: .3; } }
                @media (prefers-reduced-motion: reduce) { .vn-rec-dot { animation: none; } }
            `}</style>
        </div>
    );
};

/* ------------------------------------------------------------------ */
/* Dictation: speak, and the words are typed into a field.             */
/* ------------------------------------------------------------------ */

/**
 * A microphone button that types what you say. onText(text) gets the full
 * transcript of this dictation so far (call sites append it to what was typed before).
 */
export const DictateButton = ({ onText, onDone, label = 'Speak instead', className = '' }) => {
    const [listening, setListening] = useState(false);
    const [error, setError] = useState('');
    const recRef = useRef(null);

    useEffect(() => () => { try { recRef.current?.abort(); } catch { /* ignore */ } }, []);

    if (!SpeechRecognitionImpl) return null;

    const start = () => {
        setError('');
        const rec = new SpeechRecognitionImpl();
        rec.lang = dictationLang();
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (event) => {
            let text = '';
            for (let i = 0; i < event.results.length; i++) text += event.results[i][0].transcript;
            onText?.(text.replace(/\s+/g, ' ').trim());
        };
        rec.onerror = (e) => {
            if (e.error === 'no-speech') return;
            setError(e.error === 'not-allowed'
                ? 'Microphone access was blocked. Allow it in the browser address bar.'
                : 'Could not hear clearly. Please try again or type instead.');
        };
        rec.onend = () => { setListening(false); onDone?.(); };
        recRef.current = rec;
        try {
            rec.start();
            setListening(true);
        } catch {
            setError('Could not start listening. Please try again.');
        }
    };

    const stop = () => { try { recRef.current?.stop(); } catch { /* ignore */ } };

    return (
        <span className={`dict ${className}`}>
            <button
                type="button"
                className={`dict-btn ${listening ? 'is-on' : ''}`}
                onClick={listening ? stop : start}
                aria-pressed={listening}
            >
                {listening ? <Square size={18} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
                {listening ? 'Listening… tap to stop' : label}
            </button>
            {error && <span className="dict-error" role="alert">{error}</span>}
            <style>{`
                .dict { display: inline-flex; flex-direction: column; gap: 6px; }
                .dict-btn {
                    display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px;
                    border-radius: 999px; cursor: pointer; font: inherit; font-weight: 600;
                    color: #e9d5ff; background: rgba(139,92,246,0.14); border: 1px solid rgba(167,139,250,0.45);
                }
                .dict-btn:hover { background: rgba(139,92,246,0.24); }
                .dict-btn.is-on { color: #fff; background: #ef4444; border-color: #ef4444; animation: dictPulse 1.4s infinite; }
                .dict-btn:focus-visible { outline: 3px solid #fbbf24; outline-offset: 2px; }
                .dict-error { color: #fca5a5; font-size: .9rem; }
                @keyframes dictPulse { 0%,100% { box-shadow: 0 0 0 0 rgba(239,68,68,.5); } 50% { box-shadow: 0 0 0 8px rgba(239,68,68,0); } }
                @media (prefers-reduced-motion: reduce) { .dict-btn.is-on { animation: none; } }
            `}</style>
        </span>
    );
};
