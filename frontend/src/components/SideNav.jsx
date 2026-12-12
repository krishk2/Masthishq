import React, { useState, useEffect } from 'react';
import { Home, Users, Settings, Brain, Bell, LogOut, Lock, Sparkles, User, LogIn, Menu, X, KeyRound } from 'lucide-react';
import { subscribeToPush, checkPushStatus, sendTestPush } from '../utils/push';

const NavBar = ({ onViewChange, currentView, onLogout, isAuthenticated, userName, userRole }) => {
    const [pushEnabled, setPushEnabled] = useState(false);
    const [loadingPush, setLoadingPush] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    useEffect(() => {
        const initPushStatus = async () => {
            const active = await checkPushStatus();
            setPushEnabled(active);
        };
        initPushStatus();
    }, [isAuthenticated]); // re-check after sign-in / sign-out, which (un)subscribe this device

    // Close mobile drawer on view change or resize
    const handleNavClick = (viewName) => {
        onViewChange(viewName);
        setMobileMenuOpen(false);
    };

    useEffect(() => {
        const handleResize = () => {
            if (window.innerWidth >= 768) {
                setMobileMenuOpen(false);
            }
        };
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const handlePushEnable = async () => {
        if (loadingPush) return;
        setLoadingPush(true);
        try {
            if (pushEnabled) {
                const shouldTest = window.confirm("Notifications are active! Would you like to trigger a test push notification to this browser now?");
                if (shouldTest) {
                    await sendTestPush();
                    alert("Test notification dispatched! Check your notifications. 🔔");
                }
            } else {
                const success = await subscribeToPush();
                if (success) {
                    setPushEnabled(true);
                    alert("Notifications Enabled! 🔔 You will receive reminders for scheduled items.");
                    try {
                        await sendTestPush();
                    } catch {
                        // ignore test push dispatch error
                    }
                } else {
                    alert("Could not enable notifications. Please verify notification permissions in your browser.");
                }
            }
        } catch (err) {
            console.error("Push notification action failed:", err);
            alert("Error managing notifications: " + (err.message || "Unknown error"));
        } finally {
            setLoadingPush(false);
        }
    };

    return (
        <>
            {/* TOP NAVIGATION BAR (Desktop & Mobile Header) */}
            <header className="topnav">
                <div className="nav-brand" onClick={() => handleNavClick('landing')} style={{ cursor: 'pointer' }}>
                    <img src="/favicon.svg" width={28} height={28} alt="" className="shrink-0" style={{ borderRadius: 7 }} />
                    <span className="brand-text">Masthishq</span>
                </div>

                {/* DESKTOP NAV LINKS (>= 768px) */}
                <div className="nav-links desktop-only">
                    <div 
                        className={`nav-item ${currentView === 'landing' ? 'active' : ''}`} 
                        onClick={() => handleNavClick('landing')}
                    >
                        <Home size={18} />
                        <span>Home</span>
                    </div>

                    {isAuthenticated ? (
                        <>
                            <div 
                                className={`nav-item ${currentView === 'patient' ? 'active' : ''}`} 
                                onClick={() => handleNavClick('patient')}
                            >
                                <Users size={18} />
                                <span>Assistant</span>
                            </div>

                            <div 
                                className={`nav-item ${currentView === 'quiz' ? 'active' : ''}`} 
                                onClick={() => handleNavClick('quiz')}
                            >
                                <Brain size={18} />
                                <span>Memory Quiz</span>
                            </div>

                            <div
                                className={`nav-item ${currentView === 'circle' ? 'active' : ''}`}
                                onClick={() => handleNavClick('circle')}
                                title="Who can see your memories"
                            >
                                <KeyRound size={18} />
                                <span>Care Circle</span>
                            </div>

                            {userRole === 'caregiver' ? (
                                <div 
                                    className={`nav-item ${currentView === 'caregiver' ? 'active' : ''}`} 
                                    onClick={() => handleNavClick('caregiver')}
                                >
                                    <Settings size={18} />
                                    <span>Caregiver</span>
                                </div>
                            ) : (
                                <div 
                                    className={`nav-item ${currentView === 'onboarding' ? 'active' : ''}`} 
                                    onClick={() => handleNavClick('onboarding')}
                                    title="View the Patient Guide & Onboarding Walkthrough"
                                >
                                    <Sparkles size={18} className="text-purple-300" />
                                    <span>Guide & Tour</span>
                                </div>
                            )}

                            <div 
                                className={`nav-item ${pushEnabled ? 'active' : ''}`} 
                                onClick={handlePushEnable} 
                                title={pushEnabled ? "Notifications Active (Click to test)" : "Click to Enable Reminders & Notifications"}
                            >
                                <Bell size={18} />
                                <span>{loadingPush ? '...' : (pushEnabled ? 'Alerts On' : 'Reminders')}</span>
                            </div>

                            {userName && (
                                <div className="user-badge" title={`Signed in as ${userName}`}>
                                    <User size={16} />
                                    <span className="user-badge-name">{userName}</span>
                                </div>
                            )}

                            <div className="nav-item logout-btn" onClick={onLogout} title="Log out of Masthishq">
                                <LogOut size={18} />
                                <span>Logout</span>
                            </div>
                        </>
                    ) : (
                        <>
                            <div 
                                className="nav-item guest-nav-item" 
                                onClick={() => handleNavClick('patient')}
                            >
                                <Lock size={15} className="text-slate-500" />
                                <span>Assistant</span>
                            </div>

                            <div 
                                className="nav-item guest-nav-item" 
                                onClick={() => handleNavClick('quiz')}
                            >
                                <Lock size={15} className="text-slate-500" />
                                <span>Memory Quiz</span>
                            </div>

                            <div 
                                className={`nav-item btn-nav-auth ${currentView === 'login' ? 'active' : ''}`} 
                                onClick={() => handleNavClick('login')}
                            >
                                <LogIn size={18} />
                                <span>Sign In</span>
                            </div>
                        </>
                    )}
                </div>

                {/* MOBILE TOP CONTROLS (< 768px) */}
                <div className="mobile-header-actions mobile-only">
                    {isAuthenticated && userName && (
                        <div className="user-badge-mobile" title={`Signed in as ${userName}`}>
                            <User size={14} />
                            <span className="truncate max-w-[70px]">{userName}</span>
                        </div>
                    )}
                    <button 
                        className="mobile-menu-btn" 
                        onClick={() => setMobileMenuOpen(prev => !prev)}
                        aria-label="Toggle navigation menu"
                    >
                        {mobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
                    </button>
                </div>
            </header>

            {/* MOBILE SLIDE-OVER DRAWER (< 768px) */}
            {mobileMenuOpen && (
                <div className="mobile-drawer-overlay mobile-only" onClick={() => setMobileMenuOpen(false)}>
                    <div className="mobile-drawer-content" onClick={(e) => e.stopPropagation()}>
                        <div className="drawer-header">
                            <div className="flex items-center gap-2">
                                <img src="/favicon.svg" width={26} height={26} alt="" style={{ borderRadius: 7 }} />
                                <span className="brand-text">Masthishq</span>
                            </div>
                            <button className="close-btn" onClick={() => setMobileMenuOpen(false)}>
                                <X size={20} />
                            </button>
                        </div>

                        {isAuthenticated && (
                            <div className="drawer-user-info">
                                <div className="user-avatar-circle">
                                    <User size={20} className="text-purple-300" />
                                </div>
                                <div className="flex flex-col">
                                    <span className="font-semibold text-white text-sm">{userName || 'User'}</span>
                                    <span className="text-xs text-purple-300/80 uppercase font-medium tracking-wide">
                                        {userRole || 'Patient'} Mode
                                    </span>
                                </div>
                            </div>
                        )}

                        <div className="drawer-links">
                            <button 
                                className={`drawer-nav-item ${currentView === 'landing' ? 'active' : ''}`}
                                onClick={() => handleNavClick('landing')}
                            >
                                <Home size={19} />
                                <span>Home Page</span>
                            </button>

                            {isAuthenticated ? (
                                <>
                                    <button 
                                        className={`drawer-nav-item ${currentView === 'patient' ? 'active' : ''}`}
                                        onClick={() => handleNavClick('patient')}
                                    >
                                        <Users size={19} />
                                        <span>AI Memory Assistant</span>
                                    </button>

                                    <button 
                                        className={`drawer-nav-item ${currentView === 'quiz' ? 'active' : ''}`}
                                        onClick={() => handleNavClick('quiz')}
                                    >
                                        <Brain size={19} />
                                        <span>Daily Memory Quiz</span>
                                    </button>

                                    <button
                                        className={`drawer-nav-item ${currentView === 'circle' ? 'active' : ''}`}
                                        onClick={() => handleNavClick('circle')}
                                    >
                                        <KeyRound size={19} />
                                        <span>Care Circle</span>
                                    </button>

                                    {userRole === 'caregiver' ? (
                                        <button 
                                            className={`drawer-nav-item ${currentView === 'caregiver' ? 'active' : ''}`}
                                            onClick={() => handleNavClick('caregiver')}
                                        >
                                            <Settings size={19} />
                                            <span>Caregiver Dashboard</span>
                                        </button>
                                    ) : (
                                        <button 
                                            className={`drawer-nav-item ${currentView === 'onboarding' ? 'active' : ''}`}
                                            onClick={() => handleNavClick('onboarding')}
                                        >
                                            <Sparkles size={19} className="text-purple-300" />
                                            <span>Patient Guide & Tour</span>
                                        </button>
                                    )}

                                    <button 
                                        className={`drawer-nav-item ${pushEnabled ? 'active-amber' : ''}`}
                                        onClick={handlePushEnable}
                                    >
                                        <Bell size={19} />
                                        <span>{loadingPush ? 'Checking...' : (pushEnabled ? 'Notifications: ON' : 'Enable Reminders')}</span>
                                    </button>

                                    <div className="drawer-divider" />

                                    <button className="drawer-nav-item logout" onClick={onLogout}>
                                        <LogOut size={19} />
                                        <span>Sign Out</span>
                                    </button>
                                </>
                            ) : (
                                <>
                                    <button 
                                        className={`drawer-nav-item ${currentView === 'login' ? 'active' : ''}`}
                                        onClick={() => handleNavClick('login')}
                                    >
                                        <LogIn size={19} />
                                        <span>Sign In / Register</span>
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* MOBILE BOTTOM NAVIGATION BAR (< 768px) */}
            <nav className="mobile-bottom-nav mobile-only">
                <button 
                    className={`bottom-tab-item ${currentView === 'landing' ? 'active' : ''}`}
                    onClick={() => handleNavClick('landing')}
                >
                    <Home size={20} />
                    <span>Home</span>
                </button>

                <button 
                    className={`bottom-tab-item ${currentView === 'patient' ? 'active' : ''}`}
                    onClick={() => handleNavClick('patient')}
                >
                    <div className="assistant-tab-icon">
                        <Users size={20} />
                    </div>
                    <span>Assistant</span>
                </button>

                <button 
                    className={`bottom-tab-item ${currentView === 'quiz' ? 'active' : ''}`}
                    onClick={() => handleNavClick('quiz')}
                >
                    <Brain size={20} />
                    <span>Quiz</span>
                </button>

                {isAuthenticated && userRole === 'caregiver' ? (
                    <button 
                        className={`bottom-tab-item ${currentView === 'caregiver' ? 'active' : ''}`}
                        onClick={() => handleNavClick('caregiver')}
                    >
                        <Settings size={20} />
                        <span>Caregiver</span>
                    </button>
                ) : isAuthenticated ? (
                    <button 
                        className={`bottom-tab-item ${currentView === 'onboarding' ? 'active' : ''}`}
                        onClick={() => handleNavClick('onboarding')}
                    >
                        <Sparkles size={20} />
                        <span>Guide</span>
                    </button>
                ) : (
                    <button 
                        className={`bottom-tab-item ${currentView === 'login' ? 'active' : ''}`}
                        onClick={() => handleNavClick('login')}
                    >
                        <LogIn size={20} />
                        <span>Sign In</span>
                    </button>
                )}

                <button 
                    className={`bottom-tab-item ${mobileMenuOpen ? 'active' : ''}`}
                    onClick={() => setMobileMenuOpen(prev => !prev)}
                >
                    <Menu size={20} />
                    <span>More</span>
                </button>
            </nav>

            <style>{`
                .topnav {
                    position: fixed;
                    top: 0;
                    left: 0;
                    width: 100%;
                    height: 64px;
                    background: rgba(15, 23, 42, 0.95);
                    backdrop-filter: blur(16px);
                    -webkit-backdrop-filter: blur(16px);
                    border-bottom: 1px solid rgba(255,255,255,0.08);
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    padding: 0 24px;
                    z-index: 1000;
                    box-sizing: border-box;
                }
                .nav-brand {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    transition: transform 0.2s;
                    user-select: none;
                }
                .nav-brand:hover {
                    transform: scale(1.02);
                }
                .brand-text {
                    font-size: 1.35rem;
                    font-weight: 800;
                    background: linear-gradient(90deg, #a78bfa, #60a5fa);
                    -webkit-background-clip: text;
                    -webkit-text-fill-color: transparent;
                    letter-spacing: -0.5px;
                }
                .nav-links {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                }
                .nav-item {
                    display: flex;
                    align-items: center;
                    gap: 7px;
                    padding: 7px 14px;
                    border-radius: 20px;
                    cursor: pointer;
                    color: #94a3b8;
                    font-size: 0.9rem;
                    font-weight: 600;
                    transition: 0.2s;
                    user-select: none;
                }
                .nav-item:hover {
                    background: rgba(255,255,255,0.06);
                    color: white;
                }
                .nav-item.active {
                    background: linear-gradient(90deg, #7c3aed, #4f46e5);
                    color: white;
                    box-shadow: 0 4px 14px rgba(124, 58, 237, 0.35);
                }
                .guest-nav-item {
                    opacity: 0.85;
                }
                .btn-nav-auth {
                    background: linear-gradient(90deg, #8b5cf6, #3b82f6);
                    color: white;
                    font-weight: 700;
                    padding: 8px 18px;
                    border-radius: 20px;
                    box-shadow: 0 4px 14px rgba(139, 92, 246, 0.35);
                    transition: transform 0.2s, box-shadow 0.2s;
                }
                .btn-nav-auth:hover {
                    transform: translateY(-1px);
                    box-shadow: 0 6px 18px rgba(139, 92, 246, 0.5);
                    color: white;
                }
                .user-badge {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    padding: 6px 14px;
                    background: rgba(255, 255, 255, 0.06);
                    border: 1px solid rgba(255, 255, 255, 0.1);
                    border-radius: 20px;
                    font-size: 0.85rem;
                    color: #e2e8f0;
                    font-weight: 600;
                }
                .user-badge-name {
                    max-width: 100px;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                }
                .logout-btn {
                    color: #f87171;
                }
                .logout-btn:hover {
                    background: rgba(239, 68, 68, 0.15);
                    color: #fca5a5;
                }

                /* Mobile Header Controls */
                .mobile-header-actions {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                }
                .user-badge-mobile {
                    display: flex;
                    align-items: center;
                    gap: 4px;
                    background: rgba(255, 255, 255, 0.08);
                    border: 1px solid rgba(255, 255, 255, 0.12);
                    padding: 4px 10px;
                    border-radius: 14px;
                    font-size: 0.75rem;
                    color: #e2e8f0;
                    font-weight: 600;
                }
                .mobile-menu-btn {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    width: 40px;
                    height: 40px;
                    border-radius: 12px;
                    background: rgba(255, 255, 255, 0.06);
                    border: 1px solid rgba(255, 255, 255, 0.1);
                    color: #e2e8f0;
                    cursor: pointer;
                    transition: 0.2s;
                }
                .mobile-menu-btn:active {
                    background: rgba(139, 92, 246, 0.2);
                    color: #a78bfa;
                }

                /* Mobile Slide-Over Drawer */
                .mobile-drawer-overlay {
                    position: fixed;
                    inset: 0;
                    background: rgba(0, 0, 0, 0.7);
                    backdrop-filter: blur(8px);
                    -webkit-backdrop-filter: blur(8px);
                    z-index: 2000;
                    display: flex;
                    justify-content: flex-end;
                    animation: fadeIn 0.2s ease-out;
                }
                .mobile-drawer-content {
                    width: 82%;
                    max-width: 320px;
                    height: 100%;
                    background: #0f172a;
                    border-left: 1px solid rgba(255, 255, 255, 0.1);
                    padding: 20px;
                    box-sizing: border-box;
                    display: flex;
                    flex-direction: column;
                    gap: 16px;
                    box-shadow: -8px 0 30px rgba(0, 0, 0, 0.6);
                    animation: slideLeft 0.25s cubic-bezier(0.16, 1, 0.3, 1);
                    overflow-y: auto;
                }
                @keyframes fadeIn {
                    from { opacity: 0; }
                    to { opacity: 1; }
                }
                @keyframes slideLeft {
                    from { transform: translateX(100%); }
                    to { transform: translateX(0); }
                }
                .drawer-header {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    padding-bottom: 12px;
                    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
                }
                .close-btn {
                    background: transparent;
                    border: none;
                    color: #94a3b8;
                    cursor: pointer;
                    padding: 6px;
                    border-radius: 8px;
                }
                .close-btn:hover {
                    color: white;
                    background: rgba(255, 255, 255, 0.08);
                }
                .drawer-user-info {
                    display: flex;
                    align-items: center;
                    gap: 12px;
                    padding: 12px 14px;
                    background: rgba(255, 255, 255, 0.04);
                    border: 1px solid rgba(255, 255, 255, 0.08);
                    border-radius: 14px;
                }
                .user-avatar-circle {
                    width: 38px;
                    height: 38px;
                    border-radius: 50%;
                    background: linear-gradient(135deg, #7c3aed, #4f46e5);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .drawer-links {
                    display: flex;
                    flex-direction: column;
                    gap: 8px;
                    flex: 1;
                }
                .drawer-nav-item {
                    display: flex;
                    align-items: center;
                    gap: 14px;
                    padding: 13px 16px;
                    border-radius: 14px;
                    border: none;
                    background: transparent;
                    color: #94a3b8;
                    font-size: 0.95rem;
                    font-weight: 600;
                    text-align: left;
                    cursor: pointer;
                    transition: 0.2s;
                    width: 100%;
                }
                .drawer-nav-item:active, .drawer-nav-item:hover {
                    background: rgba(255, 255, 255, 0.06);
                    color: white;
                }
                .drawer-nav-item.active {
                    background: linear-gradient(90deg, #7c3aed, #4f46e5);
                    color: white;
                    box-shadow: 0 4px 16px rgba(124, 58, 237, 0.35);
                }
                .drawer-nav-item.active-amber {
                    background: rgba(245, 158, 11, 0.15);
                    color: #fbbf24;
                    border: 1px solid rgba(245, 158, 11, 0.3);
                }
                .drawer-nav-item.logout {
                    color: #f87171;
                }
                .drawer-nav-item.logout:hover {
                    background: rgba(239, 68, 68, 0.15);
                    color: #fca5a5;
                }
                .drawer-divider {
                    height: 1px;
                    background: rgba(255, 255, 255, 0.08);
                    margin: 8px 0;
                }

                /* Mobile Bottom Navigation Bar */
                .mobile-bottom-nav {
                    position: fixed;
                    bottom: 0;
                    left: 0;
                    width: 100%;
                    height: 60px;
                    background: rgba(15, 23, 42, 0.96);
                    backdrop-filter: blur(20px);
                    -webkit-backdrop-filter: blur(20px);
                    border-top: 1px solid rgba(255, 255, 255, 0.08);
                    display: flex;
                    align-items: center;
                    justify-content: space-around;
                    padding: 0 8px;
                    padding-bottom: env(safe-area-inset-bottom, 0px);
                    z-index: 1000;
                    box-sizing: border-box;
                }
                .bottom-tab-item {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    gap: 3px;
                    background: transparent;
                    border: none;
                    color: #64748b;
                    font-size: 0.68rem;
                    font-weight: 600;
                    cursor: pointer;
                    flex: 1;
                    height: 100%;
                    padding: 4px 0;
                    transition: 0.2s;
                }
                .bottom-tab-item:active {
                    transform: scale(0.95);
                }
                .bottom-tab-item.active {
                    color: #a78bfa;
                }
                .bottom-tab-item.active svg {
                    stroke: #a78bfa;
                    filter: drop-shadow(0 0 8px rgba(167, 139, 250, 0.6));
                }
                .assistant-tab-icon {
                    position: relative;
                }

                /* Responsive Visibility Rules */
                .mobile-only {
                    display: none;
                }
                .desktop-only {
                    display: flex;
                }

                @media (max-width: 767px) {
                    .topnav {
                        padding: 0 16px;
                        height: 56px;
                    }
                    .desktop-only {
                        display: none !important;
                    }
                    .mobile-only {
                        display: flex;
                    }
                }
            `}</style>
        </>
    );
};

export default NavBar;
