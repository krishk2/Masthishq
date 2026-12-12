import React, { useEffect, useRef } from 'react';
import {
    ArrowRight,
    ArrowDown,
    ShieldCheck,
    Globe,
    Users,
    Search,
    MessageCircle,
    Bell,
    Puzzle,
    Activity,
    Lock,
    KeyRound,
    Cpu,
    Volume2,
    Check,
    Plus,
    HeartHandshake,
    Smile,
    LogIn,
    Sparkles
} from 'lucide-react';

const SERVICES = [
    {
        icon: <Users size={22} />,
        title: 'Recognise familiar faces',
        body: 'Point the camera at a visitor and hear who they are, how you know them, and a note from the family. A recorded voice clip can play too.',
    },
    {
        icon: <Search size={22} />,
        title: 'Find everyday things',
        body: 'Glasses, keys, the medicine box. Masthishq remembers where things are kept and answers in plain words.',
    },
    {
        icon: <MessageCircle size={22} />,
        title: 'A patient companion',
        body: "Ask anything, as often as needed. It answers by voice, calmly, every time, and knows the family's own stories.",
    },
    {
        icon: <Bell size={22} />,
        title: 'Reminders that arrive',
        body: "Medicines, meals and appointments, sent to the person's phone or tablet as a notification, with a photo when it helps.",
    },
    {
        icon: <Puzzle size={22} />,
        title: 'Gentle memory exercises',
        body: "Short daily questions built from the family's own photos and memories. Encouragement, never pressure.",
    },
    {
        icon: <Activity size={22} />,
        title: 'Insights for caregivers',
        body: 'Follow how recall is trending and get suggested to-dos picked up from recent conversations.',
    },
];

const STEPS = [
    {
        title: 'Create an account',
        body: 'The person living with dementia, or someone helping them, signs up with email or Google. A private care circle is created straight away.',
    },
    {
        title: 'Invite the family',
        body: 'Share the 8-character care code. Caregivers join the circle and add faces, voices, belongings and reminders from their own phones.',
    },
    {
        title: 'Use it every day',
        body: 'Ask out loud, point the camera, or wait for a reminder. Masthishq answers with what the family has taught it.',
    },
];

const FOR_PERSON = [
    'Large text and buttons, with voice on every screen',
    'Calm, unhurried answers, however often a question comes',
    'Familiar faces, voices and photos from the family',
    'Nothing to set up or configure',
];

const FOR_FAMILY = [
    'Add people, voices and belongings from anywhere',
    'Send reminders for medicines and appointments, with photos',
    'Follow memory-exercise trends over time',
    'Suggested tasks from recent conversations',
];

const PRIVACY = [
    {
        icon: <Lock size={20} />,
        title: 'One circle per family',
        body: 'Faces, voices, reminders and conversations are kept separate for every family. Nobody outside the circle can see them.',
    },
    {
        icon: <KeyRound size={20} />,
        title: 'You control who joins',
        body: 'Share the care code only with people you trust. Make a new one at any time and the old code stops working.',
    },
    {
        icon: <Cpu size={20} />,
        title: 'On the device where possible',
        body: 'On supported devices, describing what the camera sees runs inside the browser itself.',
    },
    {
        icon: <ShieldCheck size={20} />,
        title: 'Secure sign-in',
        body: 'Email and password, or Google. Passwords are stored only as strong one-way hashes, and sessions expire.',
    },
];

const FAQS = [
    {
        q: 'Is Masthishq a medical device?',
        a: "No. It is a day-to-day support tool for memory and routine. It does not diagnose or treat any condition, and it doesn't replace advice from doctors or care professionals.",
    },
    {
        q: 'Does it need to be installed?',
        a: 'No. Masthishq runs in a modern web browser on a phone, tablet or computer. You can add it to the home screen for one-tap access.',
    },
    {
        q: "Who can see our family's information?",
        a: 'Only members of your care circle. Each family\'s data is kept separate, and you can change the care code whenever you like.',
    },
    {
        q: 'How does a caregiver join?',
        a: "The person's account shows an 8-character care code under Care Circle. The caregiver creates their own account, chooses \"Join another circle\" and enters the code.",
    },
    {
        q: 'Which devices work best?',
        a: 'A tablet or phone with a camera is ideal for recognising faces and belongings. Reminders use browser notifications; on iPhone and iPad, add Masthishq to the home screen first.',
    },
    {
        q: 'What does it cost?',
        a: 'Masthishq is free to use during early access.',
    },
];

const FOUNDERS = [
    { name: 'Krishna Koushik Padigala', role: 'Founder', initials: 'KP' },
    { name: 'Swarnanjali Kondra', role: 'Co-founder', initials: 'SK' },
];

const SECTION_LINKS = [
    ['services', 'Services'],
    ['how-it-works', 'How it works'],
    ['privacy', 'Privacy'],
    ['faq', 'FAQ'],
    ['about', 'About'],
];

const scrollToId = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

// Fade sections in as they scroll into view (skipped for reduced motion via CSS).
const useReveal = () => {
    const ref = useRef(null);
    useEffect(() => {
        const items = ref.current?.querySelectorAll('.lp-reveal') || [];
        if (!('IntersectionObserver' in window)) {
            items.forEach((el) => el.classList.add('is-in'));
            return undefined;
        }
        const io = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-in');
                    io.unobserve(entry.target);
                }
            });
        }, { threshold: 0.12 });
        items.forEach((el) => io.observe(el));
        return () => io.disconnect();
    }, []);
    return ref;
};

const HeroMockup = () => (
    <div className="lp-mock" aria-hidden="true">
        <div className="lp-device">
            <div className="lp-device-bar">
                <span className="lp-device-brand">
                    <img src="/favicon.svg" alt="" width={18} height={18} />
                    Masthishq
                </span>
            </div>
            <div className="lp-scene">
                <span className="lp-live"><span className="lp-live-dot" /> Camera on</span>
                <svg className="lp-person" viewBox="0 0 200 200" role="presentation">
                    <defs>
                        <linearGradient id="lp-skin" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0" stopColor="#3b3550" />
                            <stop offset="1" stopColor="#272334" />
                        </linearGradient>
                    </defs>
                    <circle cx="100" cy="78" r="38" fill="url(#lp-skin)" />
                    <path d="M28 200c4-46 34-72 72-72s68 26 72 72z" fill="url(#lp-skin)" />
                </svg>
                <div className="lp-frame">
                    <i /><i /><i /><i />
                </div>
                <div className="lp-id-card">
                    <div className="lp-id-top">
                        <span className="lp-avatar">RK</span>
                        <div>
                            <strong>Ravi</strong>
                            <span>Your son · 98% match</span>
                        </div>
                    </div>
                    <p>He visits every Sunday. Last week you planted tulsi together.</p>
                    <span className="lp-voice"><Volume2 size={14} /> Hear Ravi&apos;s voice</span>
                </div>
            </div>
        </div>

        <div className="lp-float lp-float-a">
            <span className="lp-float-icon warm"><Bell size={16} /></span>
            <div>
                <strong>2:00 PM · Blood pressure tablet</strong>
                <span>Reminder from Priya</span>
            </div>
        </div>
        <div className="lp-float lp-float-b">
            <span className="lp-float-icon"><Search size={16} /></span>
            <div>
                <strong>&ldquo;Where are my glasses?&rdquo;</strong>
                <span>On the bedside table, next to the clock.</span>
            </div>
        </div>
    </div>
);

const CircleMockup = () => (
    <div className="lp-circle-card" aria-hidden="true">
        <div className="lp-circle-head">
            <Users size={18} />
            <span>Care circle</span>
        </div>
        <div className="lp-circle-code-label">Care code</div>
        <div className="lp-circle-code">7KQ2&nbsp;MXPA</div>
        <ul className="lp-circle-members">
            <li><span className="lp-avatar sm">A</span> Asha <em>you</em></li>
            <li><span className="lp-avatar sm warm">P</span> Priya <em>caregiver</em></li>
            <li><span className="lp-avatar sm alt">A</span> Arjun <em>caregiver</em></li>
        </ul>
        <div className="lp-circle-foot"><Lock size={13} /> Only these three can see Asha&apos;s memories</div>
    </div>
);

const LandingPage = ({ onGetStarted }) => {
    const rootRef = useReveal();

    return (
        <div className="lp" ref={rootRef}>
            {/* In-page navigation */}
            <nav className="lp-subnav" aria-label="Page sections">
                <div className="lp-subnav-inner">
                    <div className="lp-subnav-links">
                        {SECTION_LINKS.map(([id, label]) => (
                            <button key={id} type="button" onClick={() => scrollToId(id)}>{label}</button>
                        ))}
                    </div>
                    <button type="button" className="lp-btn lp-btn-primary lp-btn-sm" onClick={onGetStarted}>
                        Get started
                    </button>
                </div>
            </nav>

            {/* Hero */}
            <header className="lp-hero">
                <div className="lp-wrap lp-hero-grid">
                    <div className="lp-hero-copy">
                        <span className="lp-eyebrow"><Sparkles size={14} /> Memory care companion</span>
                        <h1>
                            A <em>gentle</em> memory companion for people living with dementia
                        </h1>
                        <p className="lp-lead">
                            Masthishq recognises familiar faces, finds misplaced things and answers the same
                            question as often as it&apos;s asked, patiently. Families stay close through a
                            private care circle.
                        </p>
                        <div className="lp-actions">
                            <button type="button" className="lp-btn lp-btn-primary" onClick={onGetStarted}>
                                Get started free <ArrowRight size={18} />
                            </button>
                            <button type="button" className="lp-btn lp-btn-ghost" onClick={() => scrollToId('how-it-works')}>
                                See how it works <ArrowDown size={18} />
                            </button>
                        </div>
                        <ul className="lp-assurances">
                            <li><ShieldCheck size={16} /> Private care circle for every family</li>
                            <li><Globe size={16} /> Works in the browser, nothing to install</li>
                        </ul>
                    </div>
                    <HeroMockup />
                </div>
            </header>

            {/* Key facts */}
            <section className="lp-facts" aria-label="Why it matters">
                <div className="lp-wrap lp-facts-grid lp-reveal">
                    <div className="lp-fact">
                        <strong>57 million</strong>
                        <span>people were living with dementia worldwide in 2021</span>
                    </div>
                    <div className="lp-fact">
                        <strong>~10 million</strong>
                        <span>new cases are diagnosed every year</span>
                    </div>
                    <div className="lp-fact">
                        <strong>1 circle</strong>
                        <span>per family, so only the people you invite can see your memories</span>
                    </div>
                    <p className="lp-source">Figures: World Health Organization, dementia fact sheet.</p>
                </div>
            </section>

            {/* Services */}
            <section id="services" className="lp-section">
                <div className="lp-wrap">
                    <div className="lp-head lp-reveal">
                        <span className="lp-kicker">What Masthishq does</span>
                        <h2>Everyday help, for the person and for the family</h2>
                        <p>Six services that work together, built around the moments that cause the most worry at home.</p>
                    </div>
                    <div className="lp-services">
                        {SERVICES.map(({ icon, title, body }, i) => (
                            <article key={title} className="lp-service lp-reveal" style={{ transitionDelay: `${(i % 3) * 70}ms` }}>
                                <span className="lp-service-icon">{icon}</span>
                                <h3>{title}</h3>
                                <p>{body}</p>
                            </article>
                        ))}
                    </div>
                </div>
            </section>

            {/* How it works */}
            <section id="how-it-works" className="lp-section lp-section-alt">
                <div className="lp-wrap">
                    <div className="lp-head lp-reveal">
                        <span className="lp-kicker">How it works</span>
                        <h2>Ready in a few minutes</h2>
                        <p>No special equipment. A phone or tablet with a camera is all it takes.</p>
                    </div>
                    <ol className="lp-steps">
                        {STEPS.map((step, i) => (
                            <li key={step.title} className="lp-step lp-reveal" style={{ transitionDelay: `${i * 90}ms` }}>
                                <span className="lp-step-num">{String(i + 1).padStart(2, '0')}</span>
                                <h3>{step.title}</h3>
                                <p>{step.body}</p>
                            </li>
                        ))}
                    </ol>
                </div>
            </section>

            {/* Who it's for */}
            <section id="for-families" className="lp-section">
                <div className="lp-wrap">
                    <div className="lp-head lp-reveal">
                        <span className="lp-kicker">Who it&apos;s for</span>
                        <h2>Simple for them. Reassuring for you.</h2>
                    </div>
                    <div className="lp-audiences">
                        <div className="lp-audience lp-reveal">
                            <span className="lp-audience-icon"><Smile size={22} /></span>
                            <h3>For the person living with dementia</h3>
                            <p>Designed for dignity: clear, calm and voice-first, with no menus to learn.</p>
                            <ul className="lp-checks">
                                {FOR_PERSON.map((item) => <li key={item}><Check size={16} /> {item}</li>)}
                            </ul>
                            <button type="button" className="lp-link" onClick={onGetStarted}>
                                Create their account <ArrowRight size={16} />
                            </button>
                        </div>
                        <div className="lp-audience lp-audience-warm lp-reveal" style={{ transitionDelay: '90ms' }}>
                            <span className="lp-audience-icon warm"><HeartHandshake size={22} /></span>
                            <h3>For family and caregivers</h3>
                            <p>Stay involved from wherever you are, without hovering.</p>
                            <ul className="lp-checks">
                                {FOR_FAMILY.map((item) => <li key={item}><Check size={16} /> {item}</li>)}
                            </ul>
                            <button type="button" className="lp-link" onClick={onGetStarted}>
                                Open the caregiver portal <ArrowRight size={16} />
                            </button>
                        </div>
                    </div>
                </div>
            </section>

            {/* Privacy */}
            <section id="privacy" className="lp-section lp-section-alt">
                <div className="lp-wrap lp-privacy">
                    <div className="lp-privacy-copy">
                        <div className="lp-head left lp-reveal">
                            <span className="lp-kicker">Privacy and safety</span>
                            <h2>Private by design</h2>
                            <p>
                                Memories are personal. Everything a family adds lives in its own care circle,
                                and only the people you invite can see it.
                            </p>
                        </div>
                        <div className="lp-privacy-grid">
                            {PRIVACY.map(({ icon, title, body }, i) => (
                                <div key={title} className="lp-privacy-item lp-reveal" style={{ transitionDelay: `${(i % 2) * 80}ms` }}>
                                    {icon}
                                    <div>
                                        <h3>{title}</h3>
                                        <p>{body}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                    <div className="lp-reveal"><CircleMockup /></div>
                </div>
            </section>

            {/* FAQ */}
            <section id="faq" className="lp-section">
                <div className="lp-wrap lp-faq-wrap">
                    <div className="lp-head left lp-reveal">
                        <span className="lp-kicker">Questions</span>
                        <h2>Frequently asked</h2>
                        <p>Something else on your mind? Sign in and use the companion, or ask your care circle.</p>
                    </div>
                    <div className="lp-faq lp-reveal">
                        {FAQS.map(({ q, a }) => (
                            <details key={q}>
                                <summary>
                                    <span>{q}</span>
                                    <Plus size={18} className="lp-faq-icon" />
                                </summary>
                                <p>{a}</p>
                            </details>
                        ))}
                    </div>
                </div>
            </section>

            {/* About */}
            <section id="about" className="lp-section lp-section-alt">
                <div className="lp-wrap lp-about">
                    <div className="lp-head left lp-reveal">
                        <span className="lp-kicker">About us</span>
                        <h2>Why we&apos;re building Masthishq</h2>
                        <p>
                            Dementia changes how a person remembers, not who they are. We started Masthishq to give
                            people living with it a calm, patient helper for the moments that cause the most
                            distress (an unfamiliar face, a lost item, a forgotten plan), and to give their families
                            a simple way to help from wherever they are.
                        </p>
                        <p className="lp-name-note">
                            The name comes from <span lang="hi">मस्तिष्क</span>, the Hindi word for the brain.
                        </p>
                    </div>
                    <div className="lp-founders lp-reveal">
                        {FOUNDERS.map((f) => (
                            <div key={f.name} className="lp-founder">
                                <span className="lp-avatar lg">{f.initials}</span>
                                <div>
                                    <strong>{f.name}</strong>
                                    <span>{f.role}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* Closing call to action */}
            <section className="lp-cta-section">
                <div className="lp-wrap">
                    <div className="lp-cta lp-reveal">
                        <div>
                            <h2>Start with one face and one reminder</h2>
                            <p>Setting up takes a few minutes. Invite the family whenever you&apos;re ready.</p>
                        </div>
                        <div className="lp-actions">
                            <button type="button" className="lp-btn lp-btn-light" onClick={onGetStarted}>
                                Create a free account <ArrowRight size={18} />
                            </button>
                            <button type="button" className="lp-btn lp-btn-outline-light" onClick={onGetStarted}>
                                <LogIn size={18} /> Sign in
                            </button>
                        </div>
                    </div>
                </div>
            </section>

            {/* Footer */}
            <footer className="lp-footer">
                <div className="lp-wrap">
                    <div className="lp-footer-grid">
                        <div className="lp-footer-brand">
                            <span className="lp-footer-logo">
                                <img src="/favicon.svg" alt="" width={30} height={30} />
                                Masthishq
                            </span>
                            <p>A memory companion for people living with dementia and the families who care for them.</p>
                        </div>
                        <div>
                            <h4>Product</h4>
                            {SECTION_LINKS.slice(0, 4).map(([id, label]) => (
                                <button key={id} type="button" onClick={() => scrollToId(id)}>{label}</button>
                            ))}
                        </div>
                        <div>
                            <h4>Get started</h4>
                            <button type="button" onClick={onGetStarted}>Create an account</button>
                            <button type="button" onClick={onGetStarted}>Sign in</button>
                            <button type="button" onClick={onGetStarted}>Caregiver portal</button>
                        </div>
                        <div>
                            <h4>Company</h4>
                            <button type="button" onClick={() => scrollToId('about')}>About us</button>
                            <button type="button" onClick={() => scrollToId('faq')}>FAQ</button>
                        </div>
                    </div>
                    <div className="lp-footer-bottom">
                        <span>© 2026 Masthishq</span>
                        <span>Masthishq is a support tool and does not provide medical advice.</span>
                    </div>
                </div>
            </footer>

            <style>{`
                .lp {
                    --bg: #0a0b10;
                    --surface: #11131a;
                    --surface-2: #171a23;
                    --line: rgba(255, 255, 255, 0.08);
                    --line-strong: rgba(255, 255, 255, 0.14);
                    --text: #f4f4f5;
                    --soft: #d4d4d8;
                    --muted: #a1a1aa;
                    --brand: #8b5cf6;
                    --brand-strong: #7c3aed;
                    --brand-tint: rgba(139, 92, 246, 0.12);
                    --warm: #fbbf77;
                    --warm-tint: rgba(251, 191, 119, 0.12);
                    --serif: 'Fraunces', Georgia, 'Times New Roman', serif;
                    --sans: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif;
                    background: var(--bg);
                    color: var(--text);
                    font-family: var(--sans);
                    font-size: 17px;
                    line-height: 1.65;
                    min-height: 100%;
                    overflow-x: hidden;
                    -webkit-font-smoothing: antialiased;
                }
                .lp *, .lp *::before, .lp *::after { box-sizing: border-box; }
                :where(.lp) h1, :where(.lp) h2, :where(.lp) h3, :where(.lp) h4, :where(.lp) p { margin: 0; }
                .lp h1, .lp h2, .lp h3 { text-wrap: balance; }
                .lp button { font-family: inherit; }
                .lp-wrap { max-width: 1180px; margin: 0 auto; padding: 0 28px; }

                /* Buttons */
                .lp-btn {
                    display: inline-flex; align-items: center; justify-content: center; gap: 10px;
                    font-size: 1rem; font-weight: 600; line-height: 1;
                    padding: 15px 24px; border-radius: 12px; border: 1px solid transparent;
                    cursor: pointer; transition: background 0.18s, border-color 0.18s, transform 0.18s, color 0.18s;
                    white-space: nowrap;
                }
                .lp-btn:focus-visible, .lp button:focus-visible, .lp summary:focus-visible {
                    outline: 2px solid var(--warm); outline-offset: 3px;
                }
                .lp-btn-sm { padding: 10px 16px; font-size: 0.9rem; border-radius: 10px; }
                .lp-btn-primary { background: var(--brand-strong); color: #fff; }
                .lp-btn-primary:hover { background: var(--brand); transform: translateY(-1px); }
                .lp-btn-ghost { background: transparent; color: var(--text); border-color: var(--line-strong); }
                .lp-btn-ghost:hover { border-color: rgba(255,255,255,0.3); background: rgba(255,255,255,0.03); }
                .lp-btn-light { background: #fff; color: #1e1530; }
                .lp-btn-light:hover { background: #f3efff; transform: translateY(-1px); }
                .lp-btn-outline-light { background: transparent; color: #fff; border-color: rgba(255,255,255,0.45); }
                .lp-btn-outline-light:hover { background: rgba(255,255,255,0.08); }
                .lp-link {
                    display: inline-flex; align-items: center; gap: 8px; margin-top: auto;
                    background: none; border: none; padding: 0; cursor: pointer;
                    color: var(--text); font-weight: 600; font-size: 0.98rem;
                }
                .lp-link svg { transition: transform 0.18s; }
                .lp-link:hover svg { transform: translateX(3px); }

                /* Section nav */
                .lp-subnav {
                    position: sticky; top: 0; z-index: 20;
                    background: rgba(10, 11, 16, 0.82);
                    backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
                    border-bottom: 1px solid var(--line);
                }
                .lp-subnav-inner {
                    max-width: 1180px; margin: 0 auto; padding: 10px 28px;
                    display: flex; align-items: center; justify-content: space-between; gap: 16px;
                }
                .lp-subnav-links { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; }
                .lp-subnav-links::-webkit-scrollbar { display: none; }
                .lp-subnav-links button {
                    background: none; border: none; color: var(--muted); cursor: pointer;
                    font-size: 0.92rem; font-weight: 500; padding: 8px 12px; border-radius: 8px; white-space: nowrap;
                }
                .lp-subnav-links button:hover { color: var(--text); background: rgba(255,255,255,0.04); }

                /* Hero */
                .lp-hero {
                    position: relative;
                    padding: 88px 0 96px;
                    background:
                        radial-gradient(900px 480px at 78% 10%, rgba(124, 58, 237, 0.20), transparent 60%),
                        radial-gradient(600px 400px at 0% 100%, rgba(251, 191, 119, 0.06), transparent 60%);
                }
                .lp-hero-grid { display: grid; grid-template-columns: 1.05fr 0.95fr; gap: 64px; align-items: center; }
                .lp-eyebrow {
                    display: inline-flex; align-items: center; gap: 8px;
                    color: var(--warm); font-size: 0.85rem; font-weight: 600;
                    letter-spacing: 0.08em; text-transform: uppercase; margin-bottom: 22px;
                }
                .lp-hero h1 {
                    font-family: var(--serif); font-weight: 500;
                    font-size: clamp(2.5rem, 5.2vw, 4.25rem); line-height: 1.06; letter-spacing: -0.02em;
                    margin-bottom: 24px;
                }
                .lp-hero h1 em { font-style: italic; color: var(--warm); }
                .lp-lead { font-size: 1.2rem; color: var(--soft); max-width: 36rem; margin-bottom: 36px; }
                .lp-actions { display: flex; flex-wrap: wrap; gap: 12px; }
                .lp-assurances {
                    list-style: none; padding: 0; margin: 32px 0 0;
                    display: flex; flex-wrap: wrap; gap: 10px 28px; color: var(--muted); font-size: 0.95rem;
                }
                .lp-assurances li { display: flex; align-items: center; gap: 8px; }
                .lp-assurances svg { color: var(--brand); }

                /* Hero mockup */
                .lp-mock { position: relative; padding: 36px 28px 48px; }
                .lp-device {
                    background: var(--surface); border: 1px solid var(--line-strong); border-radius: 26px;
                    padding: 14px; box-shadow: 0 40px 80px -30px rgba(0,0,0,0.7), 0 0 0 1px rgba(255,255,255,0.02) inset;
                }
                .lp-device-bar { display: flex; justify-content: space-between; align-items: center; padding: 4px 6px 12px; font-size: 0.8rem; }
                .lp-device-brand { display: inline-flex; align-items: center; gap: 8px; font-weight: 600; color: var(--soft); }
                .lp-device-brand img { border-radius: 5px; }
                .lp-live {
                    position: absolute; top: 14px; left: 14px; z-index: 2;
                    display: inline-flex; align-items: center; gap: 6px; font-size: 0.75rem; color: var(--soft);
                    background: rgba(10, 11, 16, 0.6); border: 1px solid var(--line); border-radius: 999px; padding: 4px 10px;
                }
                .lp-live-dot { width: 7px; height: 7px; border-radius: 50%; background: #4ade80; box-shadow: 0 0 0 3px rgba(74,222,128,0.18); }
                .lp-scene {
                    position: relative; height: 380px; border-radius: 16px; overflow: hidden;
                    background: linear-gradient(160deg, #1d1a2b 0%, #14121d 55%, #0f0e16 100%);
                }
                .lp-person { position: absolute; left: 50%; top: 26px; width: 52%; transform: translateX(-50%); opacity: 0.95; }
                .lp-frame { position: absolute; left: 50%; top: 40px; width: 33%; aspect-ratio: 1; transform: translateX(-50%); }
                .lp-frame i { position: absolute; width: 22px; height: 22px; border-color: var(--warm); border-style: solid; }
                .lp-frame i:nth-child(1) { top: 0; left: 0; border-width: 2px 0 0 2px; border-radius: 6px 0 0 0; }
                .lp-frame i:nth-child(2) { top: 0; right: 0; border-width: 2px 2px 0 0; border-radius: 0 6px 0 0; }
                .lp-frame i:nth-child(3) { bottom: 0; left: 0; border-width: 0 0 2px 2px; border-radius: 0 0 0 6px; }
                .lp-frame i:nth-child(4) { bottom: 0; right: 0; border-width: 0 2px 2px 0; border-radius: 0 0 6px 0; }
                .lp-id-card {
                    position: absolute; left: 16px; right: 16px; bottom: 16px;
                    background: rgba(17, 19, 26, 0.92); backdrop-filter: blur(10px);
                    border: 1px solid var(--line-strong); border-radius: 14px; padding: 14px 16px;
                    font-size: 0.88rem; color: var(--soft);
                }
                .lp-id-top { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
                .lp-id-top strong { display: block; color: var(--text); font-size: 1rem; line-height: 1.2; }
                .lp-id-top span { color: var(--muted); font-size: 0.8rem; }
                .lp-id-card p { line-height: 1.5; margin-bottom: 10px; }
                .lp-voice { display: inline-flex; align-items: center; gap: 6px; color: var(--warm); font-weight: 600; font-size: 0.82rem; }
                .lp-avatar {
                    display: inline-grid; place-items: center; flex-shrink: 0;
                    width: 38px; height: 38px; border-radius: 50%;
                    background: var(--brand-tint); color: #c4b5fd; font-weight: 700; font-size: 0.85rem;
                    border: 1px solid rgba(139,92,246,0.35);
                }
                .lp-avatar.sm { width: 30px; height: 30px; font-size: 0.78rem; }
                .lp-avatar.lg { width: 52px; height: 52px; font-size: 1rem; }
                .lp-avatar.warm { background: var(--warm-tint); color: var(--warm); border-color: rgba(251,191,119,0.35); }
                .lp-avatar.alt { background: rgba(56,189,248,0.12); color: #7dd3fc; border-color: rgba(56,189,248,0.3); }
                .lp-float {
                    position: absolute; display: flex; gap: 12px; align-items: center;
                    background: var(--surface-2); border: 1px solid var(--line-strong); border-radius: 14px;
                    padding: 12px 16px; max-width: 290px; font-size: 0.82rem; color: var(--muted);
                    box-shadow: 0 20px 40px -18px rgba(0,0,0,0.75);
                    animation: lp-float 6s ease-in-out infinite;
                }
                .lp-float strong { display: block; color: var(--text); font-size: 0.88rem; line-height: 1.35; }
                .lp-float-a { top: 0; right: 0; }
                .lp-float-b { bottom: 4px; left: 0; animation-delay: -3s; }
                .lp-float-icon {
                    display: grid; place-items: center; flex-shrink: 0; width: 34px; height: 34px; border-radius: 10px;
                    background: var(--brand-tint); color: #c4b5fd;
                }
                .lp-float-icon.warm { background: var(--warm-tint); color: var(--warm); }
                @keyframes lp-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }

                /* Facts */
                .lp-facts { border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); background: var(--surface); }
                .lp-facts-grid { display: grid; grid-template-columns: repeat(3, 1fr); padding-top: 36px; padding-bottom: 28px; }
                .lp-fact { padding: 0 28px; border-left: 1px solid var(--line); }
                .lp-fact:first-child { border-left: none; padding-left: 0; }
                .lp-fact strong { display: block; font-family: var(--serif); font-weight: 500; font-size: 2.3rem; line-height: 1.15; color: var(--text); }
                .lp-fact span { color: var(--muted); font-size: 0.98rem; }
                .lp-source { grid-column: 1 / -1; margin-top: 20px; color: #71717a; font-size: 0.8rem; }

                /* Sections */
                .lp-section { padding: 112px 0; scroll-margin-top: 56px; }
                .lp-section-alt { background: var(--surface); border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
                .lp-head { max-width: 44rem; margin: 0 auto 56px; text-align: center; }
                .lp-head.left { margin: 0 0 40px; text-align: left; }
                .lp-kicker {
                    display: inline-block; margin-bottom: 14px;
                    color: var(--warm); font-size: 0.82rem; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase;
                }
                .lp-head h2 {
                    font-family: var(--serif); font-weight: 500;
                    font-size: clamp(2rem, 3.6vw, 2.9rem); line-height: 1.12; letter-spacing: -0.015em; margin-bottom: 16px;
                }
                .lp-head p { color: var(--muted); font-size: 1.08rem; }
                .lp-head p + p { margin-top: 14px; }

                /* Services */
                .lp-services { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }
                .lp-service {
                    background: var(--surface); border: 1px solid var(--line); border-radius: 18px; padding: 30px 28px;
                    transition: border-color 0.2s, transform 0.2s, background 0.2s;
                }
                .lp-service:hover { border-color: rgba(139, 92, 246, 0.4); background: var(--surface-2); }
                .lp-service-icon {
                    display: grid; place-items: center; width: 46px; height: 46px; border-radius: 12px;
                    background: var(--brand-tint); color: #c4b5fd; margin-bottom: 22px;
                }
                .lp-service h3 { font-size: 1.15rem; font-weight: 600; margin-bottom: 10px; letter-spacing: -0.01em; }
                .lp-service p { color: var(--muted); font-size: 0.98rem; }

                /* Steps */
                .lp-steps { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; counter-reset: none; }
                .lp-step { position: relative; padding: 32px 28px; border-radius: 18px; background: var(--bg); border: 1px solid var(--line); }
                .lp-step-num { display: block; font-family: var(--serif); font-size: 2.4rem; line-height: 1; color: var(--brand); margin-bottom: 22px; }
                .lp-step h3 { font-size: 1.15rem; font-weight: 600; margin-bottom: 10px; }
                .lp-step p { color: var(--muted); font-size: 0.98rem; }

                /* Audiences */
                .lp-audiences { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
                .lp-audience {
                    display: flex; flex-direction: column; padding: 40px; border-radius: 22px;
                    background: linear-gradient(180deg, rgba(139,92,246,0.10), rgba(139,92,246,0.02));
                    border: 1px solid rgba(139, 92, 246, 0.22);
                }
                .lp-audience-warm { background: linear-gradient(180deg, rgba(251,191,119,0.09), rgba(251,191,119,0.015)); border-color: rgba(251,191,119,0.22); }
                .lp-audience-icon { display: grid; place-items: center; width: 46px; height: 46px; border-radius: 12px; background: var(--brand-tint); color: #c4b5fd; margin-bottom: 22px; }
                .lp-audience-icon.warm { background: var(--warm-tint); color: var(--warm); }
                .lp-audience h3 { font-family: var(--serif); font-weight: 500; font-size: 1.6rem; line-height: 1.2; margin-bottom: 10px; }
                .lp-audience > p { color: var(--muted); margin-bottom: 24px; }
                .lp-checks { list-style: none; padding: 0; margin: 0 0 32px; display: grid; gap: 12px; }
                .lp-checks li { display: flex; gap: 12px; align-items: flex-start; color: var(--soft); font-size: 0.98rem; }
                .lp-checks svg { flex-shrink: 0; margin-top: 5px; color: var(--warm); }

                /* Privacy */
                .lp-privacy { display: grid; grid-template-columns: 1.25fr 0.75fr; gap: 64px; align-items: center; }
                .lp-privacy-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 28px 32px; }
                .lp-privacy-item { display: flex; gap: 14px; }
                .lp-privacy-item > svg { flex-shrink: 0; margin-top: 3px; color: var(--brand); }
                .lp-privacy-item h3 { font-size: 1.02rem; font-weight: 600; margin-bottom: 6px; }
                .lp-privacy-item p { color: var(--muted); font-size: 0.95rem; }
                .lp-circle-card {
                    background: var(--bg); border: 1px solid var(--line-strong); border-radius: 22px; padding: 28px;
                    box-shadow: 0 30px 70px -30px rgba(0,0,0,0.8);
                }
                .lp-circle-head { display: flex; align-items: center; gap: 10px; color: #c4b5fd; font-weight: 600; margin-bottom: 22px; }
                .lp-circle-code-label { color: #71717a; font-size: 0.75rem; letter-spacing: 0.1em; text-transform: uppercase; }
                .lp-circle-code { font-family: ui-monospace, 'SFMono-Regular', Menlo, monospace; font-size: 1.9rem; font-weight: 700; letter-spacing: 0.14em; margin: 4px 0 22px; }
                .lp-circle-members { list-style: none; padding: 0; margin: 0 0 20px; }
                .lp-circle-members li { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-top: 1px solid var(--line); color: var(--soft); }
                .lp-circle-members em { margin-left: auto; font-style: normal; color: var(--muted); font-size: 0.82rem; }
                .lp-circle-foot { display: flex; align-items: center; gap: 8px; color: var(--muted); font-size: 0.82rem; }

                /* FAQ */
                .lp-faq-wrap { display: grid; grid-template-columns: 0.8fr 1.2fr; gap: 64px; align-items: start; }
                .lp-faq details { border-bottom: 1px solid var(--line); }
                .lp-faq details:first-child { border-top: 1px solid var(--line); }
                .lp-faq summary {
                    list-style: none; cursor: pointer; display: flex; justify-content: space-between; align-items: center; gap: 20px;
                    padding: 22px 4px; font-weight: 600; font-size: 1.05rem;
                }
                .lp-faq summary::-webkit-details-marker { display: none; }
                .lp-faq-icon { flex-shrink: 0; color: var(--muted); transition: transform 0.2s; }
                .lp-faq details[open] .lp-faq-icon { transform: rotate(45deg); color: var(--warm); }
                .lp-faq details p { padding: 0 4px 24px; color: var(--muted); max-width: 40rem; }

                /* About */
                .lp-about { display: grid; grid-template-columns: 1.3fr 0.7fr; gap: 64px; align-items: center; }
                .lp-about .lp-head { margin-bottom: 0; }
                .lp-name-note { color: var(--soft) !important; font-size: 0.98rem !important; }
                .lp-founders { display: grid; gap: 14px; }
                .lp-founder { display: flex; align-items: center; gap: 16px; padding: 20px 22px; border-radius: 16px; background: var(--bg); border: 1px solid var(--line); }
                .lp-founder strong { display: block; font-size: 1.02rem; }
                .lp-founder span { color: var(--muted); font-size: 0.9rem; }

                /* CTA */
                .lp-cta-section { padding: 112px 0; }
                .lp-cta {
                    display: flex; align-items: center; justify-content: space-between; gap: 40px; flex-wrap: wrap;
                    padding: 56px; border-radius: 28px;
                    background: radial-gradient(700px 300px at 100% 0%, rgba(251,191,119,0.22), transparent 60%), linear-gradient(135deg, #6d28d9, #4c1d95);
                }
                .lp-cta h2 { font-family: var(--serif); font-weight: 500; font-size: clamp(1.9rem, 3.4vw, 2.7rem); line-height: 1.15; margin-bottom: 10px; }
                .lp-cta p { color: rgba(255,255,255,0.82); font-size: 1.08rem; }

                /* Footer */
                .lp-footer { border-top: 1px solid var(--line); padding: 64px 0 40px; background: var(--bg); }
                .lp-footer-grid { display: grid; grid-template-columns: 1.6fr 1fr 1fr 1fr; gap: 40px; }
                .lp-footer-logo { display: inline-flex; align-items: center; gap: 10px; font-weight: 700; font-size: 1.15rem; margin-bottom: 14px; }
                .lp-footer-logo img { border-radius: 8px; }
                .lp-footer-brand p { color: var(--muted); font-size: 0.95rem; max-width: 22rem; }
                .lp-footer h4 { font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.1em; color: #71717a; margin-bottom: 16px; font-weight: 600; }
                .lp-footer-grid > div:not(.lp-footer-brand) { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; }
                .lp-footer-grid button { background: none; border: none; padding: 0; cursor: pointer; color: var(--soft); font-size: 0.95rem; }
                .lp-footer-grid button:hover { color: var(--text); text-decoration: underline; text-underline-offset: 4px; }
                .lp-footer-bottom {
                    display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap;
                    margin-top: 56px; padding-top: 24px; border-top: 1px solid var(--line); color: #71717a; font-size: 0.85rem;
                }

                /* Reveal on scroll */
                .lp-reveal { opacity: 0; transform: translateY(18px); transition: opacity 0.6s ease, transform 0.6s ease; }
                .lp-reveal.is-in { opacity: 1; transform: none; }
                @media (prefers-reduced-motion: reduce) {
                    .lp-reveal { opacity: 1; transform: none; transition: none; }
                    .lp-float { animation: none; }
                    .lp-btn, .lp-link svg { transition: none; }
                }

                /* Responsive */
                @media (max-width: 1020px) {
                    .lp-hero-grid, .lp-privacy, .lp-faq-wrap, .lp-about { grid-template-columns: 1fr; gap: 48px; }
                    .lp-mock { max-width: 560px; margin: 0 auto; width: 100%; }
                    .lp-services { grid-template-columns: repeat(2, 1fr); }
                    .lp-circle-card { max-width: 420px; }
                    .lp-footer-grid { grid-template-columns: 1fr 1fr 1fr; }
                    .lp-footer-brand { grid-column: 1 / -1; }
                }
                @media (max-width: 720px) {
                    .lp { font-size: 16px; }
                    .lp-wrap, .lp-subnav-inner { padding-left: 20px; padding-right: 20px; }
                    .lp-hero { padding: 56px 0 64px; }
                    .lp-lead { font-size: 1.08rem; }
                    .lp-actions .lp-btn { flex: 1 1 100%; }
                    .lp-mock { padding: 28px 0 96px; }
                    .lp-float { max-width: 240px; padding: 10px 12px; }
                    .lp-float-a { right: -6px; }
                    .lp-scene { height: 340px; }
                    .lp-facts-grid { grid-template-columns: 1fr; gap: 22px; }
                    .lp-fact, .lp-fact:first-child { border-left: none; padding: 0; }
                    .lp-section, .lp-cta-section { padding: 72px 0; }
                    .lp-head { margin-bottom: 40px; }
                    .lp-services, .lp-steps, .lp-audiences, .lp-privacy-grid { grid-template-columns: 1fr; }
                    .lp-audience { padding: 28px 24px; }
                    .lp-cta { padding: 36px 24px; }
                    .lp-footer-grid { grid-template-columns: 1fr 1fr; }
                    .lp-subnav-inner .lp-btn-sm { display: none; }
                }
            `}</style>
        </div>
    );
};

export default LandingPage;
