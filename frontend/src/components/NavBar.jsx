import React, { useEffect, useState } from 'react';
import { Bell, BellRing, Brain, Home, KeyRound, LogIn, LogOut, Menu, MessageCircle, Settings, User, X } from 'lucide-react';
import { subscribeToPush, checkPushStatus, sendTestPush, getPushBlocker, PUSH_BLOCKER_MESSAGES, PUSH_CHANGED_EVENT } from '../utils/push';
import { SECTION_LINKS, scrollToSection } from '../utils/landingSections';

/**
 * The app's only navigation bar.
 * Signed out: Home, the landing page's sections and "Sign in" (no app features).
 * Signed in: the app's pages. On small screens the same items open in a slide-out menu.
 */
const NavBar = ({ onViewChange, currentView, onLogout, isAuthenticated, userName, userRole }) => {
    const [pushEnabled, setPushEnabled] = useState(false);
    const [loadingPush, setLoadingPush] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);

    useEffect(() => {
        const refresh = () => checkPushStatus().then(setPushEnabled).catch(() => setPushEnabled(false));
        refresh(); // re-check after sign-in / sign-out, which (un)subscribe this device
        window.addEventListener(PUSH_CHANGED_EVENT, refresh);
        return () => window.removeEventListener(PUSH_CHANGED_EVENT, refresh);
    }, [isAuthenticated]);

    useEffect(() => {
        const onResize = () => { if (window.innerWidth >= 960) setMenuOpen(false); };
        const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
        window.addEventListener('resize', onResize);
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('resize', onResize);
            window.removeEventListener('keydown', onKey);
        };
    }, []);

    // A soft shadow once the page underneath has scrolled.
    useEffect(() => {
        const main = document.querySelector('.main-content-scroll-area');
        if (!main) return undefined;
        const onScroll = () => setScrolled(main.scrollTop > 8);
        onScroll();
        main.addEventListener('scroll', onScroll, { passive: true });
        return () => main.removeEventListener('scroll', onScroll);
    }, [currentView]);

    const go = (view) => {
        onViewChange(view);
        setMenuOpen(false);
    };

    const goSection = (id) => {
        setMenuOpen(false);
        if (currentView !== 'landing') {
            onViewChange('landing');
            setTimeout(() => scrollToSection(id), 80);
        } else {
            scrollToSection(id);
        }
    };

    const togglePush = async () => {
        if (loadingPush) return;
        setLoadingPush(true);
        try {
            if (pushEnabled) {
                if (window.confirm('Notifications are on for this device. Send a test notification now?')) {
                    await sendTestPush();
                }
            } else if (await subscribeToPush()) {
                setPushEnabled(true);
                sendTestPush().catch(() => {});
            } else {
                const blocker = getPushBlocker();
                if (blocker) alert(PUSH_BLOCKER_MESSAGES[blocker]);
                else if (Notification.permission === 'granted') alert('Alerts could not be set up on this device. Please try again in a moment.');
                // permission still 'default': the person closed the browser's question; nothing to say
            }
        } catch (err) {
            console.error('Push notification action failed:', err);
            alert('Could not change notifications: ' + (err.message || 'unknown error'));
        } finally {
            setLoadingPush(false);
        }
    };

    const appLinks = isAuthenticated ? [
        { view: 'patient', label: 'Assistant', icon: MessageCircle },
        { view: 'quiz', label: 'Memory Quiz', icon: Brain },
        { view: 'circle', label: 'Care Circle', icon: KeyRound },
        ...(userRole === 'caregiver' ? [{ view: 'caregiver', label: 'Caregiver', icon: Settings }] : []),
    ] : [];

    const pushLabel = loadingPush ? 'Checking…' : pushEnabled ? 'Alerts on' : 'Turn on alerts';
    const PushIcon = pushEnabled ? BellRing : Bell;

    const linkButton = (link, cls) => {
        const { view, label } = link;
        const Icon = link.icon;
        return (
        <button
            key={view}
            type="button"
            className={`${cls} ${currentView === view ? 'is-active' : ''}`}
            aria-current={currentView === view ? 'page' : undefined}
            onClick={() => go(view)}
        >
            <Icon size={18} aria-hidden="true" />
            <span>{label}</span>
        </button>
        );
    };

    return (
        <>
            <header className={`nb ${scrolled ? 'is-scrolled' : ''}`}>
                <button type="button" className="nb-brand" onClick={() => go('landing')} aria-label="Masthishq home">
                    <img src="/favicon.svg" width={30} height={30} alt="" />
                    <span>Masthishq</span>
                </button>

                <nav className="nb-links" aria-label="Main">
                    <button
                        type="button"
                        className={`nb-link ${currentView === 'landing' ? 'is-active' : ''}`}
                        aria-current={currentView === 'landing' ? 'page' : undefined}
                        onClick={() => go('landing')}
                    >
                        <Home size={18} aria-hidden="true" /><span>Home</span>
                    </button>
                    {isAuthenticated
                        ? appLinks.map((l) => linkButton(l, 'nb-link'))
                        : SECTION_LINKS.map(([id, label]) => (
                            <button key={id} type="button" className="nb-link nb-section" onClick={() => goSection(id)}>
                                {label}
                            </button>
                        ))}
                </nav>

                <div className="nb-end">
                    {isAuthenticated ? (
                        <>
                            <button
                                type="button"
                                className={`nb-icon-btn ${pushEnabled ? 'is-on' : ''}`}
                                onClick={togglePush}
                                title={pushEnabled ? 'Alerts are on for this device (click to test)' : 'Turn on reminder alerts for this device'}
                                aria-label={pushLabel}
                            >
                                <PushIcon size={19} aria-hidden="true" />
                            </button>
                            {userName && (
                                <span className="nb-user" title={`Signed in as ${userName}`}>
                                    <span className="nb-avatar" aria-hidden="true">{userName.trim().charAt(0).toUpperCase()}</span>
                                    <span className="nb-user-name">{userName}</span>
                                </span>
                            )}
                            <button type="button" className="nb-link nb-logout" onClick={onLogout}>
                                <LogOut size={18} aria-hidden="true" /><span>Sign out</span>
                            </button>
                        </>
                    ) : (
                        <button type="button" className="nb-cta" onClick={() => go('login')}>
                            <LogIn size={18} aria-hidden="true" /> Sign in
                        </button>
                    )}
                    <button
                        type="button"
                        className="nb-menu-btn"
                        onClick={() => setMenuOpen((o) => !o)}
                        aria-expanded={menuOpen}
                        aria-controls="nb-drawer"
                        aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                    >
                        {menuOpen ? <X size={24} /> : <Menu size={24} />}
                    </button>
                </div>
            </header>

            {/* Small screens: the same navigation in a slide-out menu (not a second bar). */}
            <div className={`nb-scrim ${menuOpen ? 'is-open' : ''}`} onClick={() => setMenuOpen(false)} aria-hidden="true" />
            <aside id="nb-drawer" className={`nb-drawer ${menuOpen ? 'is-open' : ''}`} aria-label="Menu" aria-hidden={!menuOpen}>
                {isAuthenticated && (
                    <div className="nb-drawer-user">
                        <span className="nb-avatar lg" aria-hidden="true">{(userName || 'U').trim().charAt(0).toUpperCase()}</span>
                        <div>
                            <strong>{userName || 'Signed in'}</strong>
                            <small>{userRole === 'caregiver' ? 'Caregiver' : 'Patient'}</small>
                        </div>
                    </div>
                )}
                <button type="button" className={`nb-drawer-link ${currentView === 'landing' ? 'is-active' : ''}`} onClick={() => go('landing')} tabIndex={menuOpen ? 0 : -1}>
                    <Home size={20} aria-hidden="true" /><span>Home</span>
                </button>
                {isAuthenticated ? (
                    <>
                        {appLinks.map((link) => {
                            const Icon = link.icon;
                            return (
                                <button key={link.view} type="button" tabIndex={menuOpen ? 0 : -1}
                                    className={`nb-drawer-link ${currentView === link.view ? 'is-active' : ''}`} onClick={() => go(link.view)}>
                                    <Icon size={20} aria-hidden="true" /><span>{link.label}</span>
                                </button>
                            );
                        })}
                        <button type="button" className={`nb-drawer-link ${pushEnabled ? 'is-on' : ''}`} onClick={togglePush} tabIndex={menuOpen ? 0 : -1}>
                            <PushIcon size={20} aria-hidden="true" /><span>{pushLabel}</span>
                        </button>
                        <div className="nb-drawer-sep" />
                        <button type="button" className="nb-drawer-link nb-logout" onClick={onLogout} tabIndex={menuOpen ? 0 : -1}>
                            <LogOut size={20} aria-hidden="true" /><span>Sign out</span>
                        </button>
                    </>
                ) : (
                    <>
                        {SECTION_LINKS.map(([id, label]) => (
                            <button key={id} type="button" className="nb-drawer-link" onClick={() => goSection(id)} tabIndex={menuOpen ? 0 : -1}>
                                <span className="nb-dot" aria-hidden="true" /><span>{label}</span>
                            </button>
                        ))}
                        <div className="nb-drawer-sep" />
                        <button type="button" className="nb-cta nb-cta-block" onClick={() => go('login')} tabIndex={menuOpen ? 0 : -1}>
                            <LogIn size={19} aria-hidden="true" /> Sign in or create an account
                        </button>
                    </>
                )}
                {!isAuthenticated && (
                    <p className="nb-drawer-note"><User size={14} aria-hidden="true" /> The assistant, quiz and reminders open after you sign in.</p>
                )}
            </aside>

            <style>{`
                .nb {
                    position: fixed; inset: 0 0 auto 0; height: var(--nav-h);
                    display: flex; align-items: center; gap: 16px;
                    padding: 0 clamp(14px, 3vw, 28px);
                    background: rgba(13, 18, 32, 0.82);
                    backdrop-filter: saturate(160%) blur(18px);
                    -webkit-backdrop-filter: saturate(160%) blur(18px);
                    border-bottom: 1px solid rgba(255,255,255,0.06);
                    z-index: 1000; box-sizing: border-box;
                    transition: box-shadow .25s ease, background .25s ease;
                    font-family: var(--font-body);
                }
                .nb.is-scrolled { background: rgba(13, 18, 32, 0.94); box-shadow: 0 8px 30px rgba(0,0,0,0.35); }
                .nb button { font: inherit; }
                .nb-brand {
                    display: flex; align-items: center; gap: 10px; flex-shrink: 0;
                    background: none; border: 0; padding: 6px 4px; cursor: pointer; color: inherit; border-radius: 12px;
                }
                .nb-brand img { border-radius: 8px; }
                .nb-brand span {
                    font-family: var(--font-display); font-size: 1.4rem; font-weight: 700; letter-spacing: -0.02em;
                    background: linear-gradient(90deg, #c4b5fd, #93c5fd);
                    -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
                }
                .nb-links { display: flex; align-items: center; gap: 2px; margin: 0 auto; overflow: hidden; }
                .nb-link {
                    display: inline-flex; align-items: center; gap: 7px; white-space: nowrap;
                    padding: 8px 13px; border-radius: 999px; border: 0; cursor: pointer;
                    background: transparent; color: #a3b1c6; font-size: 0.95rem; font-weight: 600;
                    transition: background .2s, color .2s;
                }
                .nb-link:hover { color: #fff; background: rgba(255,255,255,0.06); }
                .nb-link.is-active { color: #fff; background: rgba(139, 92, 246, 0.22); box-shadow: inset 0 0 0 1px rgba(167,139,250,0.45); }
                .nb-end { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
                .nb-icon-btn {
                    width: 40px; height: 40px; display: grid; place-items: center; border-radius: 999px; cursor: pointer;
                    border: 1px solid rgba(255,255,255,0.1); background: rgba(255,255,255,0.04); color: #cbd5e1;
                }
                .nb-icon-btn:hover { color: #fff; background: rgba(255,255,255,0.09); }
                .nb-icon-btn.is-on { color: #fbbf24; border-color: rgba(251,191,36,0.45); background: rgba(251,191,36,0.1); }
                .nb-user { display: inline-flex; align-items: center; gap: 8px; color: #e2e8f0; font-weight: 600; font-size: 0.92rem; }
                .nb-user-name { max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
                .nb-avatar {
                    width: 32px; height: 32px; border-radius: 999px; display: grid; place-items: center; font-weight: 700;
                    background: linear-gradient(135deg, #8b5cf6, #3b82f6); color: #fff; font-size: 0.9rem;
                }
                .nb-avatar.lg { width: 44px; height: 44px; font-size: 1.1rem; }
                .nb-logout { color: #fca5a5; }
                .nb-logout:hover { color: #fecaca; background: rgba(248,113,113,0.12); }
                .nb-cta {
                    display: inline-flex; align-items: center; justify-content: center; gap: 8px; white-space: nowrap;
                    padding: 10px 18px; border-radius: 999px; border: 0; cursor: pointer; font-weight: 700; color: #fff;
                    background: linear-gradient(90deg, #8b5cf6, #3b82f6); box-shadow: 0 6px 20px rgba(139,92,246,0.35);
                    transition: transform .2s, box-shadow .2s;
                }
                .nb-cta:hover { transform: translateY(-1px); box-shadow: 0 10px 26px rgba(139,92,246,0.5); }
                .nb-cta-block { width: 100%; padding: 14px 18px; font-size: 1rem; }
                .nb-menu-btn {
                    display: none; width: 44px; height: 44px; place-items: center; border-radius: 12px; cursor: pointer;
                    border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.04); color: #fff;
                }
                .nb :focus-visible, .nb-drawer :focus-visible { outline: 3px solid #fbbf24; outline-offset: 2px; }

                .nb-scrim {
                    position: fixed; inset: 0; background: rgba(2,6,23,0.6); backdrop-filter: blur(2px);
                    opacity: 0; pointer-events: none; transition: opacity .25s; z-index: 1001;
                }
                .nb-scrim.is-open { opacity: 1; pointer-events: auto; }
                .nb-drawer {
                    position: fixed; top: 0; right: 0; bottom: 0; width: min(340px, 88vw); z-index: 1002;
                    background: #111827; border-left: 1px solid rgba(255,255,255,0.08);
                    padding: 22px 16px; box-sizing: border-box; overflow-y: auto;
                    display: flex; flex-direction: column; gap: 4px; font-family: var(--font-body);
                    transform: translateX(100%); transition: transform .3s cubic-bezier(.2,.8,.2,1);
                    visibility: hidden;
                }
                .nb-drawer.is-open { transform: none; visibility: visible; }
                .nb-drawer button { font: inherit; }
                .nb-drawer-user { display: flex; align-items: center; gap: 12px; padding: 8px 10px 18px; color: #fff; }
                .nb-drawer-user strong { display: block; font-size: 1.05rem; }
                .nb-drawer-user small { color: #a78bfa; text-transform: uppercase; letter-spacing: .06em; font-size: .72rem; font-weight: 700; }
                .nb-drawer-link {
                    display: flex; align-items: center; gap: 12px; width: 100%; text-align: left;
                    padding: 14px 14px; border-radius: 14px; border: 0; cursor: pointer;
                    background: transparent; color: #cbd5e1; font-size: 1.05rem; font-weight: 600;
                }
                .nb-drawer-link:hover { background: rgba(255,255,255,0.05); color: #fff; }
                .nb-drawer-link.is-active { background: rgba(139,92,246,0.2); color: #fff; }
                .nb-drawer-link.is-on { color: #fbbf24; }
                .nb-dot { width: 8px; height: 8px; border-radius: 99px; background: #8b5cf6; margin: 0 6px; }
                .nb-drawer-sep { height: 1px; background: rgba(255,255,255,0.08); margin: 10px 6px; }
                .nb-drawer-note { display: flex; gap: 8px; align-items: center; color: #94a3b8; font-size: .85rem; margin: 14px 8px 0; }

                @media (max-width: 1180px) { .nb-section:nth-child(n+5) { display: none; } .nb-user-name { display: none; } }
                @media (max-width: 959px) {
                    .nb-links, .nb-user, .nb-logout, .nb-icon-btn { display: none; }
                    .nb-end { margin-left: auto; }
                    .nb-menu-btn { display: grid; }
                }
                @media (max-width: 420px) { .nb-end .nb-cta { display: none; } }
                @media (prefers-reduced-motion: reduce) { .nb-drawer, .nb-scrim, .nb-cta { transition: none; } }
            `}</style>
        </>
    );
};

export default NavBar;
