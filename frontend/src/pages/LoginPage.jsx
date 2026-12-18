import React, { useEffect, useState } from 'react';
import { User, HeartHandshake, ArrowRight, Lock, Mail, Loader2, Sparkles, AlertCircle, ArrowLeft } from 'lucide-react';
import { authService } from '../services/authService';
import GoogleSignInButton from '../components/GoogleSignInButton';

const LoginPage = ({ onSelectRole, onTrySample, authNotice, onBackToLanding }) => {
    const [sampleBusy, setSampleBusy] = useState(false);
    const [step, setStep] = useState('role_selection'); // 'role_selection', 'auth'
    const [role, setRole] = useState(null);
    const [isLogin, setIsLogin] = useState(true);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [googleClientId, setGoogleClientId] = useState(null);

    // Show "Sign in with Google" only when the server has a Google client id configured.
    useEffect(() => {
        authService.getAuthConfig()
            .then((cfg) => setGoogleClientId(cfg?.google_client_id || null))
            .catch(() => setGoogleClientId(null));
    }, []);

    const handleGoogleCredential = async (credential) => {
        setLoading(true);
        setError("");
        try {
            const res = await authService.loginWithGoogle(credential, role);
            onSelectRole(res.role, !!res.is_new);
        } catch (err) {
            setError(err.response?.data?.detail || "Google sign-in failed. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    // Form Data
    const [formData, setFormData] = useState({
        email: "",
        password: "",
        fullName: "",
        preferredName: ""
    });

    const handleRoleSelect = (selectedRole, defaultToRegister = false) => {
        setRole(selectedRole);
        setIsLogin(!defaultToRegister);
        setStep('auth');
        setError("");
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError("");

        try {
            if (isLogin) {
                // Login Flow
                const res = await authService.login(formData.email, formData.password);
                onSelectRole(res.role, false);
            } else {
                // Register Flow
                await authService.register(formData.email, formData.password, formData.fullName, role, {
                    preferred_name: formData.preferredName || formData.fullName.split(' ')[0]
                });
                // Auto-login after register
                const res = await authService.login(formData.email, formData.password);
                onSelectRole(res.role, true);
            }
        } catch (err) {
            console.error(err);
            if (err.response?.status === 401) {
                setError("Incorrect email or password. If you are new here, choose 'Create an Account' below.");
            } else if (err.code === "ERR_NETWORK" || !err.response) {
                setError("Unable to reach backend server. Please verify the backend is running.");
            } else {
                setError(err.response?.data?.detail || "Authentication failed. Please check your credentials.");
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="login-container">
            <div className="bg-glow"></div>

            {authNotice && (
                <div className="auth-notice-banner">
                    <AlertCircle size={18} className="text-amber-400" />
                    <span>{authNotice}</span>
                </div>
            )}

            {step === 'role_selection' ? (
                <div className="cards-wrapper">
                    <div className="role-selection-header">
                        <h1 className="welcome-headline">Welcome to Masthishq</h1>
                        <p className="welcome-subhead">Please select your role to sign in or create an account</p>
                    </div>

                    <div className="cards-grid">
                        {/* Patient Card */}
                        <div className="role-card patient-card" onClick={() => handleRoleSelect('patient')}>
                            <div className="icon-wrapper patient-icon">
                                <User size={44} color="white" />
                            </div>
                            <span className="card-badge patient-badge">For Patients & Seniors</span>
                            <h2 className="role-title">I am a Patient / User</h2>
                            <p className="role-desc">
                                Access your 24/7 AI memory companion, face recognition, object locator, and gentle memory games.
                            </p>
                            <div className="role-btn-wrapper">
                                <span className="role-btn patient-btn">Continue as Patient &rarr;</span>
                            </div>
                        </div>

                        {/* Caregiver Card */}
                        <div className="role-card caregiver-card" onClick={() => handleRoleSelect('caregiver')}>
                            <div className="icon-wrapper caregiver-icon">
                                <HeartHandshake size={44} color="white" />
                            </div>
                            <span className="card-badge caregiver-badge">For Family & Doctors</span>
                            <h2 className="role-title">I am a Caregiver</h2>
                            <p className="role-desc">
                                Enroll loved ones and faces, set medication reminders, analyze memory trends, and manage daily care tasks.
                            </p>
                            <div className="role-btn-wrapper">
                                <span className="role-btn caregiver-btn">Continue as Caregiver &rarr;</span>
                            </div>
                        </div>
                    </div>

                    {onBackToLanding && (
                        <div className="back-to-home-row">
                            <button className="btn-link" onClick={onBackToLanding}>
                                &larr; Return to Home Page
                            </button>
                        </div>
                    )}
                </div>
            ) : (
                <div className="auth-form-wrapper">
                    <button className="back-btn" onClick={() => setStep('role_selection')}>
                        <ArrowLeft size={16} /> Change Role
                    </button>

                    <div className="auth-card">
                        <div className={`icon-wrapper ${role === 'patient' ? 'patient-icon' : 'caregiver-icon'}`}>
                            {role === 'patient' ? <User size={30} color="white" /> : <HeartHandshake size={30} color="white" />}
                        </div>

                        {/* Auth Mode Tabs: Sign In vs Create Account */}
                        <div className="auth-mode-tabs">
                            <button 
                                type="button" 
                                className={`auth-tab ${isLogin ? 'active' : ''}`}
                                onClick={() => { setIsLogin(true); setError(""); }}
                            >
                                Sign In
                            </button>
                            <button 
                                type="button" 
                                className={`auth-tab ${!isLogin ? 'active' : ''}`}
                                onClick={() => { setIsLogin(false); setError(""); }}
                            >
                                Create Account
                            </button>
                        </div>

                        <h2 className="auth-title">
                            {isLogin 
                                ? (role === 'patient' ? 'Patient Sign In' : 'Caregiver Sign In')
                                : (role === 'patient' ? 'Create Patient Account' : 'Create Caregiver Account')}
                        </h2>
                        <p className="auth-subtitle">
                            {role === 'patient' 
                                ? (isLogin ? 'Welcome back to your second brain' : 'A personalized memory companion awaits you')
                                : (isLogin ? 'Access your caregiver management portal' : 'Manage memories and care for your loved ones')}
                        </p>

                        {googleClientId && (
                            <div className="google-signin">
                                <GoogleSignInButton
                                    clientId={googleClientId}
                                    text={isLogin ? 'signin_with' : 'signup_with'}
                                    onCredential={handleGoogleCredential}
                                    onError={setError}
                                />
                                <div className="auth-divider"><span>or use email</span></div>
                            </div>
                        )}

                        <form onSubmit={handleSubmit} className="auth-form">
                            {!isLogin && (
                                <>
                                    <div className="input-group">
                                        <User size={18} className="input-icon" />
                                        <input
                                            type="text" 
                                            placeholder="Full Name" 
                                            required
                                            value={formData.fullName}
                                            onChange={e => setFormData({ ...formData, fullName: e.target.value })}
                                        />
                                    </div>

                                    {role === 'patient' && (
                                        <div className="input-group">
                                            <Sparkles size={18} className="input-icon text-amber-400" />
                                            <input
                                                type="text" 
                                                placeholder="Preferred Name / Nickname (Optional)" 
                                                value={formData.preferredName}
                                                onChange={e => setFormData({ ...formData, preferredName: e.target.value })}
                                            />
                                        </div>
                                    )}
                                </>
                            )}

                            <div className="input-group">
                                <Mail size={18} className="input-icon" />
                                <input
                                    type="email" 
                                    placeholder="Email Address" 
                                    required
                                    value={formData.email}
                                    onChange={e => setFormData({ ...formData, email: e.target.value })}
                                />
                            </div>

                            <div className="input-group">
                                <Lock size={18} className="input-icon" />
                                <input
                                    type="password"
                                    placeholder={isLogin ? "Password" : "Password (at least 8 characters)"}
                                    required
                                    minLength={isLogin ? undefined : 8}
                                    autoComplete={isLogin ? "current-password" : "new-password"}
                                    value={formData.password}
                                    onChange={e => setFormData({ ...formData, password: e.target.value })}
                                />
                            </div>

                            {error && <div className="error-msg">{error}</div>}

                            <button 
                                type="submit" 
                                className={`submit-btn ${role === 'patient' ? 'patient-btn' : 'caregiver-btn'}`} 
                                disabled={loading}
                            >
                                {loading ? (
                                    <Loader2 className="animate-spin" size={20} />
                                ) : (
                                    isLogin 
                                        ? 'Sign In to Masthishq' 
                                        : (role === 'patient' ? 'Register & Start Onboarding →' : 'Complete Registration →')
                                )}
                            </button>

                            {isLogin && onTrySample && (
                                <div className="demo-credentials-box">
                                    <div className="demo-header">
                                        <Sparkles size={14} className="text-amber-400" />
                                        <span>Just looking?</span>
                                    </div>
                                    <button
                                        type="button"
                                        className="demo-pill-btn"
                                        disabled={sampleBusy}
                                        onClick={async () => {
                                            setSampleBusy(true);
                                            setError("");
                                            try {
                                                await onTrySample(role);
                                            } catch (err) {
                                                setError(err.response?.data?.detail || "The sample family couldn't be prepared. Please try again.");
                                                setSampleBusy(false);
                                            }
                                        }}
                                    >
                                        {sampleBusy ? 'Preparing a sample family…' : `Try a sample family as the ${role === 'patient' ? 'patient' : 'caregiver'}, no sign-up`}
                                    </button>
                                </div>
                            )}
                        </form>

                        <div className="toggle-text">
                            {isLogin ? "First time using Masthishq? " : "Already registered? "}
                            <span onClick={() => { setIsLogin(!isLogin); setError(""); }}>
                                {isLogin ? 'Create an Account' : 'Sign In instead'}
                            </span>
                        </div>
                    </div>
                </div>
            )}

            <style>{`
                .login-container {
                    min-height: 100%;
                    background: #0f172a;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    position: relative;
                    overflow-y: auto;
                    font-family: var(--font-body);
                    color: white;
                    padding: 30px 20px;
                    box-sizing: border-box;
                }
                .demo-credentials-box {
                    margin-top: 14px;
                    padding: 10px 14px;
                    background: rgba(99, 102, 241, 0.1);
                    border: 1px dashed rgba(165, 180, 252, 0.35);
                    border-radius: 12px;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 8px;
                }
                .demo-header {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    font-size: 0.8rem;
                    color: #cbd5e1;
                }
                .demo-pill-btn {
                    background: rgba(124, 58, 237, 0.25);
                    border: 1px solid rgba(168, 85, 247, 0.4);
                    color: #e2e8f0;
                    font-size: 0.82rem;
                    font-weight: 500;
                    padding: 6px 14px;
                    border-radius: 20px;
                    cursor: pointer;
                    transition: all 0.2s;
                }
                .demo-pill-btn:hover {
                    background: rgba(124, 58, 237, 0.45);
                    border-color: rgba(168, 85, 247, 0.7);
                    color: #ffffff;
                }
                .bg-glow {
                    position: absolute;
                    width: 800px;
                    height: 800px;
                    background: radial-gradient(circle, rgba(124, 58, 237, 0.15) 0%, rgba(15, 23, 42, 0) 70%);
                    border-radius: 50%;
                    filter: blur(80px);
                    z-index: 0;
                    pointer-events: none;
                }
                .google-signin { width: 100%; margin-bottom: 4px; }
                .auth-divider {
                    display: flex; align-items: center; gap: 12px;
                    margin: 18px 0 14px; color: #64748b; font-size: 0.8rem;
                    text-transform: uppercase; letter-spacing: 0.08em;
                }
                .auth-divider::before, .auth-divider::after {
                    content: ''; flex: 1; height: 1px; background: #334155;
                }
                .auth-notice-banner {
                    position: relative;
                    z-index: 20;
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    background: rgba(245, 158, 11, 0.15);
                    border: 1px solid rgba(245, 158, 11, 0.4);
                    color: #fde68a;
                    padding: 12px 24px;
                    border-radius: 14px;
                    font-size: 0.95rem;
                    font-weight: 500;
                    margin-bottom: 24px;
                    box-shadow: 0 4px 16px rgba(0,0,0,0.2);
                }
                .cards-wrapper {
                    position: relative;
                    z-index: 10;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    width: 100%;
                    max-width: 900px;
                }
                .role-selection-header {
                    text-align: center;
                    margin-bottom: 30px;
                }
                .welcome-headline {
                    font-size: 2.4rem;
                    font-weight: 800;
                    margin: 0 0 8px;
                    background: linear-gradient(90deg, #c084fc, #60a5fa);
                    -webkit-background-clip: text;
                    -webkit-text-fill-color: transparent;
                }
                .welcome-subhead {
                    color: #94a3b8;
                    font-size: 1.1rem;
                    margin: 0;
                }
                .cards-grid {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 32px;
                    width: 100%;
                }
                .role-card {
                    background: rgba(30, 41, 59, 0.6);
                    border: 1px solid #334155;
                    padding: 36px 30px;
                    border-radius: 24px;
                    cursor: pointer;
                    text-align: center;
                    transition: 0.3s;
                    backdrop-filter: blur(14px);
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                }
                .role-card:hover { 
                    transform: translateY(-8px); 
                    box-shadow: 0 20px 40px rgba(0,0,0,0.4);
                }
                .patient-card:hover { 
                    border-color: #8b5cf6; 
                    background: rgba(30, 41, 59, 0.85); 
                }
                .caregiver-card:hover { 
                    border-color: #10b981; 
                    background: rgba(30, 41, 59, 0.85); 
                }

                .card-badge {
                    display: inline-block;
                    font-size: 0.75rem;
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 0.5px;
                    padding: 4px 12px;
                    border-radius: 12px;
                    margin-bottom: 12px;
                }
                .patient-badge {
                    background: rgba(139, 92, 246, 0.2);
                    color: #c4b5fd;
                }
                .caregiver-badge {
                    background: rgba(16, 185, 129, 0.2);
                    color: #6ee7b7;
                }

                .icon-wrapper {
                    width: 88px;
                    height: 88px;
                    border-radius: 50%;
                    margin: 0 auto 20px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    box-shadow: 0 10px 25px rgba(0,0,0,0.3);
                }
                .patient-icon { background: linear-gradient(135deg, #8b5cf6, #3b82f6); }
                .caregiver-icon { background: linear-gradient(135deg, #10b981, #059669); }

                .role-title { color: white; margin: 0 0 10px; font-size: 1.6rem; font-weight: 700; }
                .role-desc { color: #94a3b8; font-size: 1rem; line-height: 1.5; margin: 0 0 24px; flex-grow: 1; }

                .role-btn-wrapper { margin-top: auto; width: 100%; }
                .role-btn {
                    padding: 12px 24px;
                    border-radius: 30px;
                    border: 1px solid rgba(255,255,255,0.2);
                    color: white;
                    font-weight: 600;
                    transition: 0.2s;
                    display: block;
                    width: 80%;
                    margin: 0 auto;
                }
                .patient-card:hover .patient-btn { 
                    background: #8b5cf6; 
                    border-color: #8b5cf6; 
                    box-shadow: 0 8px 20px rgba(139, 92, 246, 0.4);
                }
                .caregiver-card:hover .caregiver-btn { 
                    background: #10b981; 
                    border-color: #10b981; 
                    box-shadow: 0 8px 20px rgba(16, 185, 129, 0.4);
                }

                .back-to-home-row {
                    margin-top: 24px;
                }
                .btn-link {
                    background: none;
                    border: none;
                    color: #94a3b8;
                    cursor: pointer;
                    font-size: 0.95rem;
                    transition: 0.2s;
                }
                .btn-link:hover { color: white; }

                /* Auth Form Styles */
                .auth-form-wrapper {
                    z-index: 20;
                    width: 100%;
                    max-width: 440px;
                    animation: fadeIn 0.4s ease;
                }
                .auth-card {
                    background: rgba(30, 41, 59, 0.85);
                    border: 1px solid #334155;
                    padding: 36px 32px;
                    border-radius: 24px;
                    backdrop-filter: blur(20px);
                    text-align: center;
                    box-shadow: 0 20px 50px rgba(0,0,0,0.4);
                }
                .auth-mode-tabs {
                    display: flex;
                    background: rgba(15, 23, 42, 0.6);
                    border-radius: 12px;
                    padding: 4px;
                    margin-bottom: 24px;
                    border: 1px solid rgba(255,255,255,0.06);
                }
                .auth-tab {
                    flex: 1;
                    padding: 8px 12px;
                    background: transparent;
                    border: none;
                    color: #94a3b8;
                    font-size: 0.9rem;
                    font-weight: 600;
                    border-radius: 8px;
                    cursor: pointer;
                    transition: 0.2s;
                }
                .auth-tab.active {
                    background: rgba(255, 255, 255, 0.12);
                    color: white;
                    box-shadow: 0 2px 8px rgba(0,0,0,0.2);
                }
                .auth-title { font-size: 1.6rem; margin-bottom: 6px; font-weight: 700; }
                .auth-subtitle { color: #94a3b8; margin-bottom: 24px; font-size: 0.95rem; line-height: 1.4; }
                
                .input-group {
                    position: relative;
                    margin-bottom: 14px;
                }
                .input-icon {
                    position: absolute;
                    left: 14px;
                    top: 50%;
                    transform: translateY(-50%);
                    color: #94a3b8;
                }
                .auth-form input {
                    width: 100%;
                    padding: 12px 14px 12px 42px;
                    background: rgba(15, 23, 42, 0.7);
                    border: 1px solid #334155;
                    border-radius: 12px;
                    color: white;
                    font-size: 0.95rem;
                    outline: none;
                    transition: 0.2s;
                    box-sizing: border-box;
                    font-family: inherit;
                }
                .auth-form input:focus { 
                    border-color: #8b5cf6; 
                    box-shadow: 0 0 0 3px rgba(139, 92, 246, 0.2);
                }
                
                .submit-btn {
                    width: 100%;
                    padding: 14px;
                    border-radius: 12px;
                    border: none;
                    color: white;
                    font-weight: 700;
                    font-size: 1rem;
                    cursor: pointer;
                    margin-top: 14px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 8px;
                    transition: transform 0.2s, box-shadow 0.2s;
                }
                .submit-btn:hover {
                    transform: translateY(-2px);
                }
                .patient-btn { 
                    background: linear-gradient(90deg, #8b5cf6, #6366f1); 
                    box-shadow: 0 6px 18px rgba(139, 92, 246, 0.4);
                }
                .caregiver-btn { 
                    background: linear-gradient(90deg, #10b981, #059669); 
                    box-shadow: 0 6px 18px rgba(16, 185, 129, 0.4);
                }

                .toggle-text {
                    margin-top: 22px;
                    font-size: 0.9rem;
                    color: #94a3b8;
                }
                .toggle-text span {
                    color: #c4b5fd;
                    cursor: pointer;
                    font-weight: 600;
                    margin-left: 5px;
                }
                .toggle-text span:hover { text-decoration: underline; color: white; }

                .back-btn {
                    background: none;
                    border: none;
                    color: #94a3b8;
                    cursor: pointer;
                    margin-bottom: 16px;
                    font-size: 0.9rem;
                    display: flex;
                    align-items: center;
                    gap: 6px;
                }
                .back-btn:hover { color: white; }
                .error-msg {
                    color: #f87171;
                    font-size: 0.85rem;
                    margin-bottom: 12px;
                    background: rgba(239, 68, 68, 0.12);
                    border: 1px solid rgba(239, 68, 68, 0.3);
                    padding: 10px;
                    border-radius: 10px;
                    text-align: left;
                }

                @keyframes fadeIn {
                    from { opacity: 0; transform: translateY(10px); }
                    to { opacity: 1; transform: translateY(0); }
                }

                @media (max-width: 768px) {
                    .cards-grid { grid-template-columns: 1fr; }
                    .welcome-headline { font-size: 1.8rem; }
                }
            `}</style>
        </div>
    );
};

export default LoginPage;
