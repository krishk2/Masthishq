import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';

const SLIDES = [
    {
        time: '8:00 am', photo: '/moments/morning-voice.webp', tone: 'warm',
        title: 'A reminder in a familiar voice',
        quote: '“Good morning Amma, time for your BP tablet. The blue strip, next to the water glass.”',
        who: 'Voice note from Priya, recorded the night before',
    },
    {
        time: '11:30 am', photo: '/moments/visitor-door.webp', tone: 'violet',
        title: 'Who is at the door?',
        quote: '“This is Arjun, your grandson. He studies in Pune and loves your rasam.”',
        who: 'Recognised from one photo the family added',
    },
    {
        time: '3:15 pm', photo: '/moments/glasses.webp', tone: 'blue',
        title: 'Lost things, found calmly',
        quote: '“Your reading glasses are usually kept on the bedside table, in the brown case.”',
        who: 'Answered by voice, as often as asked',
    },
    {
        time: '6:00 pm', photo: '/moments/photo-album.webp', tone: 'green',
        title: 'A gentle memory game',
        quote: '“Who is this in the photo? Take your time.”',
        who: 'Daily quiz from the family’s own memories',
    },
    {
        time: '9:00 pm', photo: '/moments/evening-tablet.webp', tone: 'rose',
        title: 'The family stays in the loop',
        quote: '“Evening tablet reminder: heard ✓”',
        who: 'The family can see when a reminder has been heard',
    },
];

const AUTO_MS = 6000;

const MomentsCarousel = () => {
    const [index, setIndex] = useState(0);
    const [playing, setPlaying] = useState(() =>
        typeof window === 'undefined' || !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const [hovering, setHovering] = useState(false);
    const dragRef = useRef(null);
    const count = SLIDES.length;

    const go = useCallback((i) => setIndex(((i % count) + count) % count), [count]);

    useEffect(() => {
        if (!playing || hovering) return undefined;
        const t = setInterval(() => {
            if (document.visibilityState === 'visible') setIndex((i) => (i + 1) % count);
        }, AUTO_MS);
        return () => clearInterval(t);
    }, [playing, hovering, count]);

    const onPointerDown = (e) => { dragRef.current = e.clientX; };
    const onPointerUp = (e) => {
        if (dragRef.current == null) return;
        const dx = e.clientX - dragRef.current;
        dragRef.current = null;
        if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1));
    };

    return (
        <section className="mc lp-reveal" aria-roledescription="carousel" aria-label="A day with Masthishq"
            onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)}
            onFocus={() => setHovering(true)} onBlur={() => setHovering(false)}
            onKeyDown={(e) => { if (e.key === 'ArrowRight') go(index + 1); if (e.key === 'ArrowLeft') go(index - 1); }}>
            <div className="mc-head">
                <span className="lp-kicker">A day with Masthishq</span>
                <div className="mc-controls">
                    <button type="button" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause the slideshow' : 'Play the slideshow'}>
                        {playing ? <Pause size={18} /> : <Play size={18} />}
                    </button>
                    <button type="button" onClick={() => go(index - 1)} aria-label="Previous moment"><ChevronLeft size={20} /></button>
                    <button type="button" onClick={() => go(index + 1)} aria-label="Next moment"><ChevronRight size={20} /></button>
                </div>
            </div>

            <div className="mc-viewport" onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => { dragRef.current = null; }}>
                <div className="mc-track" style={{ transform: `translateX(-${index * 100}%)` }} aria-live={playing && !hovering ? 'off' : 'polite'}>
                    {SLIDES.map((s, i) => {
                        return (
                            <article key={s.title} className={`mc-slide tone-${s.tone} ${i === index ? 'is-current' : ''}`} role="group" aria-roledescription="slide"
                                aria-label={`${i + 1} of ${count}`} aria-hidden={i !== index}>
                                <div className="mc-art" aria-hidden="true">
                                    <img src={s.photo} alt="" width="960" height="640" draggable="false"
                                        loading={i === 0 ? 'eager' : 'lazy'} decoding="async" />
                                    <span className="mc-time">{s.time}</span>
                                </div>
                                <div className="mc-copy">
                                    <h3>{s.title}</h3>
                                    <blockquote>{s.quote}</blockquote>
                                    <p>{s.who}</p>
                                </div>
                            </article>
                        );
                    })}
                </div>
            </div>

            <div className="mc-dots" role="tablist" aria-label="Choose a moment">
                {SLIDES.map((s, i) => (
                    <button key={s.title} type="button" role="tab" aria-selected={i === index} aria-label={`${s.time}: ${s.title}`}
                        className={i === index ? 'is-on' : ''} onClick={() => go(i)}>
                        {i === index && playing && !hovering && <span className="mc-progress" key={index} />}
                    </button>
                ))}
            </div>

            <style>{`
                .mc { margin: 0 auto; max-width: 1120px; padding: 0 24px; }
                .mc-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; }
                .mc-controls { display: flex; gap: 8px; }
                .mc-controls button {
                    width: 42px; height: 42px; border-radius: 999px; display: grid; place-items: center; cursor: pointer;
                    background: rgba(255,255,255,0.05); border: 1px solid var(--line-strong); color: var(--text);
                }
                .mc-controls button:hover { background: rgba(255,255,255,0.1); }
                .mc button:focus-visible { outline: 3px solid #fbbf24; outline-offset: 2px; }
                .mc-viewport { overflow: hidden; border-radius: 28px; touch-action: pan-y; cursor: grab; }
                .mc-track { display: flex; transition: transform .7s cubic-bezier(.22,.8,.2,1); }
                .mc-slide {
                    flex: 0 0 100%; display: grid; grid-template-columns: 0.9fr 1.1fr; min-height: 300px;
                    background: var(--surface); border: 1px solid var(--line); border-radius: 28px; overflow: hidden;
                    user-select: none;
                }
                .mc-art { position: relative; overflow: hidden; background: var(--g); min-height: 300px; }
                .mc-art img {
                    position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover;
                    transform: scale(1.02); transition: transform 7s ease-out;
                }
                .mc-slide.is-current .mc-art img { transform: scale(1.1); }
                /* A wash of the moment's colour, and a fade into the text panel */
                .mc-art::after {
                    content: ''; position: absolute; inset: 0; pointer-events: none;
                    background: linear-gradient(90deg, transparent 55%, var(--surface) 100%), var(--g);
                    mix-blend-mode: normal; opacity: .28;
                }
                .mc-time {
                    position: absolute; top: 20px; left: 20px; z-index: 1; padding: 7px 14px; border-radius: 999px;
                    background: rgba(0,0,0,0.5); color: #fff; font-weight: 700; font-size: .95rem; backdrop-filter: blur(6px);
                }
                .tone-warm { --g: linear-gradient(135deg, #f59e0b, #ea580c); }
                .tone-violet { --g: linear-gradient(135deg, #8b5cf6, #6d28d9); }
                .tone-blue { --g: linear-gradient(135deg, #3b82f6, #1d4ed8); }
                .tone-green { --g: linear-gradient(135deg, #10b981, #047857); }
                .tone-rose { --g: linear-gradient(135deg, #f43f5e, #be123c); }
                .mc-copy { padding: 36px 40px; display: flex; flex-direction: column; justify-content: center; }
                .mc-copy h3 { font-family: var(--serif); font-weight: 500; font-size: clamp(1.5rem, 2.6vw, 2rem); margin: 0 0 14px; line-height: 1.2; }
                .mc-copy blockquote { margin: 0 0 14px; font-size: 1.2rem; line-height: 1.55; color: var(--soft); }
                .mc-copy p { margin: 0; color: var(--muted); font-size: .95rem; }
                .mc-dots { display: flex; justify-content: center; gap: 10px; margin-top: 18px; }
                .mc-dots button {
                    position: relative; width: 12px; height: 12px; border-radius: 999px; border: 0; padding: 0; cursor: pointer;
                    background: rgba(255,255,255,0.2); overflow: hidden; transition: width .3s, background .3s;
                }
                .mc-dots button.is-on { width: 44px; background: rgba(139,92,246,0.35); }
                .mc-progress { position: absolute; inset: 0; background: var(--brand); transform-origin: left; animation: mcFill ${AUTO_MS}ms linear forwards; }
                @keyframes mcFill { from { transform: scaleX(0); } to { transform: scaleX(1); } }
                @media (max-width: 760px) {
                    .mc { padding: 0 16px; }
                    .mc-slide { grid-template-columns: 1fr; }
                    .mc-art { min-height: 200px; }
                    .mc-art::after { background: var(--g); }
                    .mc-copy { padding: 24px 22px 28px; }
                    .mc-copy blockquote { font-size: 1.08rem; }
                }
                @media (prefers-reduced-motion: reduce) { .mc-track, .mc-art img { transition: none; } .mc-slide.is-current .mc-art img { transform: scale(1.02); } .mc-progress { animation: none; } }
            `}</style>
        </section>
    );
};

export default MomentsCarousel;
