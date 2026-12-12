import React, { useState } from 'react';
// eslint-disable-next-line no-unused-vars
import { motion, AnimatePresence } from 'framer-motion';

const AvatarCanvas = ({ isSpeaking, isProcessing, message }) => {
    const [imgFailed, setImgFailed] = useState(false);

    // Logic:
    // Idle/Loading (No Text) -> idle.gif
    // Speaking (Text Loaded) -> speaking.gif
    const avatarSrc = isSpeaking
        ? "/assets/speaking.gif"
        : "/assets/idle.gif";

    return (
        <div className="avatar-canvas-root">
            {/* Background Gradient */}
            <div className="avatar-bg-gradient" />

            {/* Avatar Content */}
            <div className="avatar-inner-layout">

                {/* Avatar Image / Fallback */}
                <div className="avatar-img-wrap">
                    {!imgFailed ? (
                        <img
                            key={avatarSrc}
                            src={avatarSrc}
                            alt="AI Companion Avatar"
                            onError={() => setImgFailed(true)}
                            className="avatar-gif-img"
                        />
                    ) : (
                        /* Animated Fallback Avatar */
                        <div className="avatar-fallback-orb">
                            <motion.div
                                animate={isSpeaking ? { scale: [1, 1.12, 1], rotate: [0, 2, -2, 0] } : isProcessing ? { scale: [1, 1.05, 1] } : { scale: [1, 1.02, 1] }}
                                transition={{ repeat: Infinity, duration: isSpeaking ? 0.8 : isProcessing ? 1.5 : 3, ease: "easeInOut" }}
                                className="avatar-fallback-core"
                            >
                                <div className="avatar-fallback-brain-ring">
                                    <span className="text-3xl sm:text-5xl select-none">🧠</span>
                                </div>
                                {isSpeaking && (
                                    <div className="avatar-ping-ring" />
                                )}
                            </motion.div>
                        </div>
                    )}
                </div>

                {/* Status + Caption — column on desktop, inline row on mobile */}
                <div className="avatar-status-area">

                    {/* Status Badge */}
                    {isSpeaking ? (
                        <div className="avatar-badge badge-speaking">
                            <span className="badge-dot dot-green" />
                            <span className="badge-label text-green-400">Speaking</span>
                        </div>
                    ) : isProcessing ? (
                        <div className="avatar-badge badge-thinking">
                            <div className="flex gap-1">
                                <span className="bounce-dot bd1" />
                                <span className="bounce-dot bd2" />
                                <span className="bounce-dot bd3" />
                            </div>
                            <span className="badge-label text-purple-400 ml-1">Thinking</span>
                        </div>
                    ) : (
                        <div className="avatar-badge badge-listening">
                            <span className="badge-dot dot-blue" />
                            <span className="badge-label text-blue-400">Listening</span>
                        </div>
                    )}

                    {/* Caption (desktop only — hidden on compact mobile strip) */}
                    <AnimatePresence mode='wait'>
                        {message && (
                            <motion.div
                                key={message}
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -10 }}
                                className="avatar-caption-bubble"
                            >
                                <p className="avatar-caption-text">
                                    "{message}"
                                </p>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>

            <style>{`
                .avatar-canvas-root {
                    display: flex;
                    flex-direction: column;
                    justify-content: center;
                    align-items: center;
                    height: 100%;
                    width: 100%;
                    background: #111827;
                    overflow: hidden;
                    position: relative;
                    border-right: 1px solid rgba(255,255,255,0.05);
                    user-select: none;
                }
                .avatar-bg-gradient {
                    position: absolute;
                    inset: 0;
                    background: linear-gradient(to bottom, rgba(49,46,129,0.2), rgba(0,0,0,0.8));
                    z-index: 0;
                    pointer-events: none;
                }
                .avatar-inner-layout {
                    position: relative;
                    z-index: 10;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    height: 100%;
                    width: 100%;
                    padding: 24px;
                    box-sizing: border-box;
                    gap: 24px;
                }
                .avatar-img-wrap {
                    position: relative;
                    width: 100%;
                    max-width: 320px;
                    aspect-ratio: 1 / 1;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                .avatar-gif-img {
                    max-height: 100%;
                    max-width: 100%;
                    object-fit: contain;
                    filter: drop-shadow(0 0 35px rgba(124,58,237,0.35));
                    transition: all 0.3s;
                }
                .avatar-fallback-orb {
                    position: relative;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    width: 200px;
                    height: 200px;
                    border-radius: 50%;
                    background: linear-gradient(135deg, rgba(30,27,75,1), rgba(88,28,135,0.5), rgba(15,23,42,1));
                    border: 1px solid rgba(168,85,247,0.3);
                    box-shadow: 0 0 50px rgba(147,51,234,0.3);
                }
                .avatar-fallback-core {
                    width: 140px;
                    height: 140px;
                    border-radius: 50%;
                    background: linear-gradient(135deg, #6366f1, #7c3aed);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    box-shadow: 0 10px 40px rgba(0,0,0,0.5);
                    position: relative;
                }
                .avatar-fallback-brain-ring {
                    width: 110px;
                    height: 110px;
                    border-radius: 50%;
                    background: rgba(15,23,42,0.8);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    border: 1px solid rgba(99,102,241,0.3);
                }
                .avatar-ping-ring {
                    position: absolute;
                    inset: 0;
                    border-radius: 50%;
                    border: 2px solid rgba(74,222,128,0.6);
                    animation: ping 1s cubic-bezier(0, 0, 0.2, 1) infinite;
                }
                @keyframes ping {
                    75%, 100% { transform: scale(1.4); opacity: 0; }
                }
                .avatar-status-area {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 16px;
                    min-height: 80px;
                    width: 100%;
                }
                .avatar-badge {
                    display: inline-flex;
                    align-items: center;
                    gap: 8px;
                    padding: 6px 16px;
                    border-radius: 9999px;
                    backdrop-filter: blur(8px);
                    font-size: 0.75rem;
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 0.08em;
                }
                .badge-speaking { background: rgba(34,197,94,0.2); border: 1px solid rgba(34,197,94,0.5); box-shadow: 0 0 15px rgba(34,197,94,0.3); }
                .badge-thinking { background: rgba(168,85,247,0.2); border: 1px solid rgba(168,85,247,0.5); box-shadow: 0 0 15px rgba(168,85,247,0.3); }
                .badge-listening { background: rgba(59,130,246,0.2); border: 1px solid rgba(59,130,246,0.5); box-shadow: 0 0 15px rgba(59,130,246,0.3); }
                .badge-dot {
                    width: 8px;
                    height: 8px;
                    border-radius: 50%;
                    animation: pulse 2s ease-in-out infinite;
                }
                .dot-green { background: #4ade80; }
                .dot-blue { background: #60a5fa; }
                @keyframes pulse {
                    0%, 100% { opacity: 1; }
                    50% { opacity: 0.4; }
                }
                .badge-label {
                    font-size: 0.7rem;
                    font-weight: 700;
                    letter-spacing: 0.1em;
                }
                .bounce-dot {
                    width: 6px;
                    height: 6px;
                    background: #c084fc;
                    border-radius: 50%;
                    animation: bounce 1s ease-in-out infinite;
                }
                .bd1 { animation-delay: -0.3s; }
                .bd2 { animation-delay: -0.15s; }
                @keyframes bounce {
                    0%, 100% { transform: translateY(0); }
                    50% { transform: translateY(-6px); }
                }
                .avatar-caption-bubble {
                    background: rgba(0,0,0,0.6);
                    backdrop-filter: blur(12px);
                    color: white;
                    text-align: center;
                    padding: 12px 20px;
                    border-radius: 16px;
                    border: 1px solid rgba(255,255,255,0.1);
                    box-shadow: 0 8px 32px rgba(0,0,0,0.4);
                    max-width: 380px;
                }
                .avatar-caption-text {
                    font-size: 0.875rem;
                    font-weight: 500;
                    line-height: 1.5;
                    font-style: italic;
                    color: #c7d2fe;
                    margin: 0;
                }

                /* ============ MOBILE: Compact horizontal avatar strip ============ */
                @media (max-width: 1023px) {
                    .avatar-canvas-root {
                        border-right: none;
                        border-bottom: 1px solid rgba(255,255,255,0.08);
                    }
                    .avatar-inner-layout {
                        flex-direction: row;
                        padding: 8px 16px;
                        gap: 14px;
                        justify-content: flex-start;
                    }
                    .avatar-img-wrap {
                        width: auto;
                        max-width: none;
                        aspect-ratio: auto;
                        flex-shrink: 0;
                        width: 64px;
                        height: 64px;
                    }
                    .avatar-gif-img {
                        width: 64px;
                        height: 64px;
                        border-radius: 50%;
                        object-fit: cover;
                        border: 2px solid rgba(139,92,246,0.5);
                        box-shadow: 0 0 16px rgba(124,58,237,0.3);
                    }
                    .avatar-fallback-orb {
                        width: 56px;
                        height: 56px;
                    }
                    .avatar-fallback-core {
                        width: 44px;
                        height: 44px;
                    }
                    .avatar-fallback-brain-ring {
                        width: 36px;
                        height: 36px;
                    }
                    .avatar-status-area {
                        flex-direction: row;
                        align-items: center;
                        gap: 10px;
                        min-height: auto;
                        flex: 1;
                        min-width: 0;
                    }
                    .avatar-badge {
                        padding: 4px 10px;
                        font-size: 0.65rem;
                        flex-shrink: 0;
                    }
                    .avatar-caption-bubble {
                        display: block;
                        padding: 6px 12px;
                        border-radius: 10px;
                        max-width: none;
                        flex: 1;
                        min-width: 0;
                        text-align: left;
                    }
                    .avatar-caption-text {
                        font-size: 0.75rem;
                        line-height: 1.35;
                        white-space: nowrap;
                        overflow: hidden;
                        text-overflow: ellipsis;
                    }
                }
                @media (max-width: 640px) {
                    .avatar-inner-layout {
                        padding: 6px 12px;
                        gap: 10px;
                    }
                    .avatar-img-wrap {
                        width: 48px;
                        height: 48px;
                    }
                    .avatar-gif-img {
                        width: 48px;
                        height: 48px;
                    }
                }
            `}</style>
        </div>
    );
};

export default AvatarCanvas;
