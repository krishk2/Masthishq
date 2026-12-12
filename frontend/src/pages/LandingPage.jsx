import React, { useState } from 'react';
import { 
    ArrowRight, 
    Brain, 
    ShieldCheck, 
    Heart, 
    Users, 
    Search, 
    Sparkles, 
    Camera, 
    Volume2, 
    CheckCircle2, 
    Bell, 
    Activity, 
    Clock, 
    Lock, 
    Play, 
    Smile, 
    Award,
    HeartHandshake
} from 'lucide-react';

const LandingPage = ({ onGetStarted }) => {
    const [demoTab, setDemoTab] = useState('face'); // 'face' | 'object' | 'quiz' | 'companion'

    return (
        <div className="landing-container">
            {/* Ambient Background Glows */}
            <div className="bg-glow-orb orb-1"></div>
            <div className="bg-glow-orb orb-2"></div>
            <div className="bg-glow-orb orb-3"></div>

            {/* HERO SECTION */}
            <section className="hero-section">
                <div className="hero-content">
                    <div className="badge-pill">
                        <Sparkles size={16} className="text-purple-400" />
                        <span>AI-Powered Memory Care & Companion</span>
                    </div>

                    <h1 className="hero-title">
                        Your External <br />
                        <span className="gradient-text">Second Brain</span>
                    </h1>

                    <p className="hero-desc">
                        Masthishq empowers individuals with memory loss and dementia to recognize loved ones, locate misplaced belongings, and converse with an empathetic 24/7 companion that never forgets.
                    </p>

                    <div className="hero-actions">
                        <button onClick={onGetStarted} className="btn-primary-glow">
                            <span>Get Started Now</span>
                            <ArrowRight size={20} />
                        </button>
                        <button onClick={onGetStarted} className="btn-secondary-glass">
                            <HeartHandshake size={20} className="text-emerald-400" />
                            <span>Caregiver Portal</span>
                        </button>
                    </div>

                    <div className="trust-badges">
                        <div className="trust-item">
                            <CheckCircle2 size={16} className="text-emerald-400" />
                            <span>Local Vector Privacy</span>
                        </div>
                        <div className="trust-item">
                            <CheckCircle2 size={16} className="text-emerald-400" />
                            <span>Voice & Visual Recall</span>
                        </div>
                        <div className="trust-item">
                            <CheckCircle2 size={16} className="text-emerald-400" />
                            <span>Zero Pressure UX</span>
                        </div>
                    </div>
                </div>

                {/* INTERACTIVE DEMO PREVIEW CARD */}
                <div className="hero-visual">
                    <div className="interactive-preview-card">
                        <div className="preview-top-tabs">
                            <button 
                                className={`preview-tab ${demoTab === 'face' ? 'active' : ''}`}
                                onClick={() => setDemoTab('face')}
                            >
                                <Users size={15} /> Face Recall
                            </button>
                            <button 
                                className={`preview-tab ${demoTab === 'object' ? 'active' : ''}`}
                                onClick={() => setDemoTab('object')}
                            >
                                <Search size={15} /> Find Items
                            </button>
                            <button 
                                className={`preview-tab ${demoTab === 'companion' ? 'active' : ''}`}
                                onClick={() => setDemoTab('companion')}
                            >
                                <Volume2 size={15} /> AI Avatar
                            </button>
                            <button 
                                className={`preview-tab ${demoTab === 'quiz' ? 'active' : ''}`}
                                onClick={() => setDemoTab('quiz')}
                            >
                                <Brain size={15} /> Memory Quiz
                            </button>
                        </div>

                        {/* Interactive Tab 1: Face Recall */}
                        {demoTab === 'face' && (
                            <div className="preview-body animate-fade">
                                <div className="live-pill-tag">
                                    <span className="live-dot"></span> Camera Detection Active
                                </div>
                                <div className="simulated-view face-sim">
                                    <div className="detected-face-box">
                                        <div className="face-target-corners"></div>
                                        <div className="face-recognition-card">
                                            <div className="flex items-center gap-2">
                                                <div className="badge-avatar-dot"></div>
                                                <strong className="text-white text-base">Sarah Connor</strong>
                                            </div>
                                            <span className="relation-tag">Daughter • Visits Sundays</span>
                                            <p className="face-note">"Brought you fresh lilies this morning. Loves gardening."</p>
                                            <div className="voice-snippet-btn">
                                                <Volume2 size={14} className="text-purple-300" />
                                                <span>Play Sarah's Voice Sample</span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Interactive Tab 2: Object Locator */}
                        {demoTab === 'object' && (
                            <div className="preview-body animate-fade">
                                <div className="simulated-chat">
                                    <div className="chat-bubble-row user">
                                        <div className="bubble-user">"Where did I leave my reading glasses?"</div>
                                    </div>
                                    <div className="chat-bubble-row bot">
                                        <div className="bubble-bot">
                                            <div className="bubble-header">
                                                <Brain size={14} className="text-purple-400" />
                                                <span>Masthishq Assistant</span>
                                            </div>
                                            <p>I found your <strong>Reading Glasses</strong>! They are on the bedside table next to your alarm clock.</p>
                                            <div className="object-detection-pill">
                                                <Search size={14} className="text-cyan-400" />
                                                <span>Location Confidence: 96%</span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Interactive Tab 3: AI Avatar Companion */}
                        {demoTab === 'companion' && (
                            <div className="preview-body animate-fade">
                                <div className="companion-avatar-stage">
                                    <div className="avatar-orb-glow"></div>
                                    <img src="/assets/speaking.gif" alt="3D Avatar" className="companion-avatar-img" />
                                    <div className="avatar-status-pill">
                                        <span className="live-dot"></span> Speaking: "Good morning! How is your tea?"
                                    </div>
                                    <p className="companion-caption">
                                        3D animated companion provides continuous conversational engagement with soothing voice synthesis.
                                    </p>
                                </div>
                            </div>
                        )}

                        {/* Interactive Tab 4: Memory Quiz */}
                        {demoTab === 'quiz' && (
                            <div className="preview-body animate-fade">
                                <div className="quiz-preview-card">
                                    <div className="quiz-header-row">
                                        <Award size={18} className="text-amber-400" />
                                        <span>Daily Gentle Recall Quiz</span>
                                    </div>
                                    <p className="quiz-question">"Who is this smiling with you in Chicago?"</p>
                                    <div className="quiz-options-mock">
                                        <div className="quiz-opt-mock selected">
                                            <span>✓ David (Son)</span>
                                            <span className="text-xs text-emerald-400 font-bold">Correct!</span>
                                        </div>
                                        <div className="quiz-opt-mock">
                                            <span>Uncle George</span>
                                        </div>
                                        <div className="quiz-opt-mock">
                                            <span>Dr. Williams</span>
                                        </div>
                                    </div>
                                    <div className="quiz-encouragement">
                                        <Smile size={16} className="text-emerald-400" />
                                        <span>Wonderful memory! You got 100% on today's recall.</span>
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className="preview-footer-action">
                            <span>Experience the live companion in action</span>
                            <button onClick={onGetStarted} className="btn-mini-cta">
                                Try Now &rarr;
                            </button>
                        </div>
                    </div>
                </div>
            </section>

            {/* 4 CORE CAPABILITIES MATRIX */}
            <section className="features-section">
                <div className="section-head text-center">
                    <span className="section-kicker">Core Capabilities</span>
                    <h2 className="section-title">Built Specially for Memory Independence</h2>
                    <p className="section-sub">
                        Four specialized AI systems engineered to preserve identity, reduce confusion, and restore everyday confidence.
                    </p>
                </div>

                <div className="capabilities-grid">
                    <div className="cap-card">
                        <div className="cap-icon-box bg-purple-500/20 text-purple-400">
                            <Users size={32} />
                        </div>
                        <h3>Real-Time Face Recognition</h3>
                        <p>
                            Instantly detects visitors and family members through the camera. Supplies the patient with names, relations, and voice samples so they never feel caught off guard.
                        </p>
                        <ul className="cap-checklist">
                            <li>FaceNet 512-dim neural embeddings</li>
                            <li>Plays familiar voice recording of loved ones</li>
                            <li>Instant caregiver remote enrollment</li>
                        </ul>
                    </div>

                    <div className="cap-card">
                        <div className="cap-icon-box bg-blue-500/20 text-blue-400">
                            <Search size={32} />
                        </div>
                        <h3>Everyday Object Locator</h3>
                        <p>
                            Misplaced spectacles, keys, wallets, or medication bottles? Masthishq scans personal belongings and answers natural language queries on where they are stored.
                        </p>
                        <ul className="cap-checklist">
                            <li>YOLOv8 vision detection + vector lookup</li>
                            <li>Learns custom personal objects easily</li>
                            <li>Reduces misplaced-item anxiety</li>
                        </ul>
                    </div>

                    <div className="cap-card">
                        <div className="cap-icon-box bg-pink-500/20 text-pink-400">
                            <Volume2 size={32} />
                        </div>
                        <h3>Empathetic 24/7 AI Companion</h3>
                        <p>
                            An infinitely patient interactive assistant ready to answer questions repeatedly without frustration, chat about favorite memories, or offer calming reassurance.
                        </p>
                        <ul className="cap-checklist">
                            <li>Natural conversational voice synthesis</li>
                            <li>Personalized anchor memories (hobbies, hometown)</li>
                            <li>Animated 3D avatar for visual comfort</li>
                        </ul>
                    </div>

                    <div className="cap-card">
                        <div className="cap-icon-box bg-emerald-500/20 text-emerald-400">
                            <Brain size={32} />
                        </div>
                        <h3>Cognitive Recall Exercises</h3>
                        <p>
                            Daily, stress-free memory quizzes generated from real family photos and personal memories to stimulate recall pathways and track progress over time.
                        </p>
                        <ul className="cap-checklist">
                            <li>Personalized photo-based recall questions</li>
                            <li>Low-stress positive encouragement</li>
                            <li>Caregiver recall trend analytics</li>
                        </ul>
                    </div>
                </div>
            </section>

            {/* DUAL JOURNEY: PATIENTS & CAREGIVERS */}
            <section className="dual-journey-section">
                <div className="section-head text-center">
                    <span className="section-kicker">Unified Care Architecture</span>
                    <h2 className="section-title">Designed for Patients & Caregivers Alike</h2>
                    <p className="section-sub">
                        Seamless collaboration keeping loved ones safe, supported, and independent.
                    </p>
                </div>

                <div className="dual-cards-wrapper">
                    {/* Patient Experience Card */}
                    <div className="journey-card patient-journey">
                        <div className="journey-badge patient">For Patients & Seniors</div>
                        <h3>Compassionate, Gentle & Simple</h3>
                        <p>Zero complicated menus or technical jargon. Pure focus on human dignity.</p>
                        <div className="journey-features">
                            <div className="jf-item">
                                <div className="jf-icon bg-purple-500/20 text-purple-400"><Smile size={20} /></div>
                                <div>
                                    <h4>Large, Accessible High-Contrast UI</h4>
                                    <p>Senior-friendly typography, large buttons, and speech synthesis on every screen.</p>
                                </div>
                            </div>
                            <div className="jf-item">
                                <div className="jf-icon bg-blue-500/20 text-blue-400"><Volume2 size={20} /></div>
                                <div>
                                    <h4>Voice-First Interaction</h4>
                                    <p>Speak naturally instead of typing whenever preferred.</p>
                                </div>
                            </div>
                            <div className="jf-item">
                                <div className="jf-icon bg-emerald-500/20 text-emerald-400"><Lock size={20} /></div>
                                <div>
                                    <h4>Privacy by Design</h4>
                                    <p>Personal memories and photos are strictly protected on your device.</p>
                                </div>
                            </div>
                        </div>
                        <button onClick={onGetStarted} className="btn-journey patient-btn">
                            Enter as Patient &rarr;
                        </button>
                    </div>

                    {/* Caregiver Portal Card */}
                    <div className="journey-card caregiver-journey">
                        <div className="journey-badge caregiver">For Caregivers & Family</div>
                        <h3>Comprehensive Remote Oversight</h3>
                        <p>Keep your loved ones supported even when you are away from home.</p>
                        <div className="journey-features">
                            <div className="jf-item">
                                <div className="jf-icon bg-emerald-500/20 text-emerald-400"><Camera size={20} /></div>
                                <div>
                                    <h4>Remote Memory & Face Enrollment</h4>
                                    <p>Enroll new family members, doctors, and voices via camera or photo upload.</p>
                                </div>
                            </div>
                            <div className="jf-item">
                                <div className="jf-icon bg-amber-500/20 text-amber-400"><Bell size={20} /></div>
                                <div>
                                    <h4>Push Reminders & Medication Alerts</h4>
                                    <p>Dispatched directly to the patient's device and browser.</p>
                                </div>
                            </div>
                            <div className="jf-item">
                                <div className="jf-icon bg-cyan-500/20 text-cyan-400"><Activity size={20} /></div>
                                <div>
                                    <h4>AI Caregiver Task Insights</h4>
                                    <p>Automatically analyzes conversations to suggest timely caregiver actions.</p>
                                </div>
                            </div>
                        </div>
                        <button onClick={onGetStarted} className="btn-journey caregiver-btn">
                            Enter Caregiver Portal &rarr;
                        </button>
                    </div>
                </div>
            </section>

            {/* HOW IT WORKS */}
            <section className="how-it-works-section">
                <div className="section-head text-center">
                    <span className="section-kicker">Simple 3-Step Setup</span>
                    <h2 className="section-title">How Masthishq Works</h2>
                </div>

                <div className="steps-row">
                    <div className="step-card">
                        <div className="step-num-pill">01</div>
                        <h4>Quick Onboarding</h4>
                        <p>A gentle 2-minute setup captures preferred names, loved ones' contacts, and anchor memories.</p>
                    </div>
                    <div className="step-divider">&rarr;</div>
                    <div className="step-card">
                        <div className="step-num-pill">02</div>
                        <h4>Continuous Memory Shield</h4>
                        <p>Point the camera or speak anytime to identify faces, find everyday items, or talk with the avatar.</p>
                    </div>
                    <div className="step-divider">&rarr;</div>
                    <div className="step-card">
                        <div className="step-num-pill">03</div>
                        <h4>Connected Family Care</h4>
                        <p>Caregivers add new memories remotely, track daily recall trends, and manage health tasks.</p>
                    </div>
                </div>
            </section>

            {/* FINAL CALL TO ACTION BANNER */}
            <section className="cta-banner-section">
                <div className="cta-banner-card">
                    <div className="cta-glow"></div>
                    <h2>Give Your Loved One the Gift of Never Forgetting.</h2>
                    <p>
                        Join the compassionate memory revolution. Secure, private, and always patient.
                    </p>
                    <div className="cta-btn-group">
                        <button onClick={onGetStarted} className="btn-primary-glow big">
                            <span>Get Started with Masthishq</span>
                            <ArrowRight size={22} />
                        </button>
                    </div>
                </div>
            </section>

            {/* FOOTER */}
            <footer className="footer-bar">
                <div className="footer-content">
                    <div className="footer-brand">
                        <Brain size={24} className="text-purple-400" />
                        <span className="brand-title">Masthishq</span>
                    </div>
                    <p className="footer-rights">
                        © 2026 Masthishq Project. Empowering Alzheimer's and Dementia Memory Care with Dignity.
                    </p>
                    <div className="footer-links">
                        <button onClick={onGetStarted} className="footer-link-btn">Patient Portal</button>
                        <button onClick={onGetStarted} className="footer-link-btn">Caregiver Portal</button>
                        <button onClick={onGetStarted} className="footer-link-btn">Sign In</button>
                    </div>
                </div>
            </footer>

            <style>{`
                .landing-container {
                    min-height: 100%;
                    background: #0b1120;
                    color: white;
                    font-family: 'Inter', system-ui, sans-serif;
                    position: relative;
                    overflow-x: hidden;
                    box-sizing: border-box;
                }
                .bg-glow-orb {
                    position: absolute;
                    border-radius: 50%;
                    filter: blur(140px);
                    pointer-events: none;
                    z-index: 0;
                }
                .orb-1 {
                    width: 600px;
                    height: 600px;
                    background: rgba(124, 58, 237, 0.18);
                    top: -100px;
                    left: -100px;
                }
                .orb-2 {
                    width: 700px;
                    height: 700px;
                    background: rgba(37, 99, 235, 0.14);
                    top: 20%;
                    right: -150px;
                }
                .orb-3 {
                    width: 500px;
                    height: 500px;
                    background: rgba(16, 185, 129, 0.12);
                    bottom: 10%;
                    left: 20%;
                }

                /* HERO SECTION */
                .hero-section {
                    position: relative;
                    z-index: 10;
                    display: grid;
                    grid-template-columns: 1.15fr 0.95fr;
                    align-items: center;
                    max-width: 1280px;
                    margin: 0 auto;
                    padding: 60px 32px 80px;
                    gap: 60px;
                }
                .hero-content {
                    display: flex;
                    flex-direction: column;
                    align-items: flex-start;
                }
                .badge-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 8px;
                    background: rgba(139, 92, 246, 0.15);
                    border: 1px solid rgba(139, 92, 246, 0.35);
                    padding: 8px 18px;
                    border-radius: 30px;
                    font-size: 0.9rem;
                    font-weight: 600;
                    color: #c4b5fd;
                    margin-bottom: 24px;
                }
                .hero-title {
                    font-size: 4rem;
                    font-weight: 800;
                    line-height: 1.1;
                    letter-spacing: -1.5px;
                    margin: 0 0 20px;
                }
                .gradient-text {
                    background: linear-gradient(90deg, #c084fc, #818cf8, #38bdf8);
                    -webkit-background-clip: text;
                    -webkit-text-fill-color: transparent;
                }
                .hero-desc {
                    font-size: 1.25rem;
                    line-height: 1.6;
                    color: #94a3b8;
                    margin: 0 0 36px;
                    max-width: 560px;
                }
                .hero-actions {
                    display: flex;
                    align-items: center;
                    gap: 16px;
                    margin-bottom: 36px;
                    flex-wrap: wrap;
                }
                .btn-primary-glow {
                    display: inline-flex;
                    align-items: center;
                    gap: 12px;
                    background: linear-gradient(90deg, #7c3aed, #4f46e5);
                    color: white;
                    font-weight: 700;
                    font-size: 1.1rem;
                    padding: 16px 32px;
                    border-radius: 16px;
                    border: none;
                    cursor: pointer;
                    box-shadow: 0 8px 28px rgba(124, 58, 237, 0.45);
                    transition: transform 0.2s, box-shadow 0.2s;
                }
                .btn-primary-glow:hover {
                    transform: translateY(-2px);
                    box-shadow: 0 12px 36px rgba(124, 58, 237, 0.6);
                }
                .btn-primary-glow.big {
                    font-size: 1.25rem;
                    padding: 18px 42px;
                    border-radius: 20px;
                }
                .btn-secondary-glass {
                    display: inline-flex;
                    align-items: center;
                    gap: 10px;
                    background: rgba(255, 255, 255, 0.06);
                    border: 1px solid rgba(255, 255, 255, 0.15);
                    color: #f1f5f9;
                    font-weight: 600;
                    font-size: 1.05rem;
                    padding: 16px 26px;
                    border-radius: 16px;
                    cursor: pointer;
                    backdrop-filter: blur(10px);
                    transition: 0.2s;
                }
                .btn-secondary-glass:hover {
                    background: rgba(255, 255, 255, 0.12);
                    border-color: rgba(255, 255, 255, 0.3);
                }
                .trust-badges {
                    display: flex;
                    align-items: center;
                    gap: 24px;
                    flex-wrap: wrap;
                }
                .trust-item {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    font-size: 0.9rem;
                    color: #cbd5e1;
                    font-weight: 500;
                }

                /* PREVIEW CARD */
                .hero-visual {
                    display: flex;
                    justify-content: center;
                }
                .interactive-preview-card {
                    background: rgba(30, 41, 59, 0.85);
                    border: 1px solid rgba(255, 255, 255, 0.15);
                    border-radius: 28px;
                    padding: 20px;
                    width: 100%;
                    max-width: 480px;
                    box-shadow: 0 25px 60px rgba(0, 0, 0, 0.5);
                    backdrop-filter: blur(24px);
                }
                .preview-top-tabs {
                    display: flex;
                    gap: 6px;
                    background: rgba(15, 23, 42, 0.7);
                    padding: 5px;
                    border-radius: 14px;
                    margin-bottom: 16px;
                }
                .preview-tab {
                    flex: 1;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 6px;
                    padding: 8px 6px;
                    border: none;
                    background: transparent;
                    color: #94a3b8;
                    font-size: 0.8rem;
                    font-weight: 600;
                    border-radius: 10px;
                    cursor: pointer;
                    transition: 0.2s;
                }
                .preview-tab.active {
                    background: rgba(255, 255, 255, 0.12);
                    color: white;
                    box-shadow: 0 2px 8px rgba(0,0,0,0.25);
                }
                .preview-body {
                    min-height: 280px;
                    display: flex;
                    flex-direction: column;
                    justify-content: center;
                }
                .live-pill-tag {
                    display: inline-flex;
                    align-items: center;
                    gap: 8px;
                    font-size: 0.75rem;
                    font-weight: 700;
                    color: #4ade80;
                    background: rgba(34, 197, 94, 0.15);
                    padding: 4px 12px;
                    border-radius: 20px;
                    margin-bottom: 12px;
                    align-self: flex-start;
                }
                .live-dot {
                    width: 7px;
                    height: 7px;
                    border-radius: 50%;
                    background: #4ade80;
                    animation: blink 1.5s infinite;
                }
                @keyframes blink {
                    0%, 100% { opacity: 1; }
                    50% { opacity: 0.3; }
                }

                .simulated-view {
                    background: #020617;
                    border-radius: 18px;
                    padding: 16px;
                    position: relative;
                    border: 1px solid rgba(255,255,255,0.08);
                }
                .detected-face-box {
                    position: relative;
                }
                .face-recognition-card {
                    background: rgba(30, 41, 59, 0.95);
                    border: 1px solid #7c3aed;
                    border-radius: 16px;
                    padding: 14px 18px;
                    box-shadow: 0 8px 24px rgba(124, 58, 237, 0.3);
                }
                .badge-avatar-dot {
                    width: 10px;
                    height: 10px;
                    border-radius: 50%;
                    background: #a855f7;
                }
                .relation-tag {
                    display: inline-block;
                    font-size: 0.75rem;
                    font-weight: 700;
                    color: #c084fc;
                    margin: 4px 0 8px;
                }
                .face-note {
                    font-size: 0.85rem;
                    color: #cbd5e1;
                    margin: 0 0 12px;
                    line-height: 1.4;
                }
                .voice-snippet-btn {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    background: rgba(124, 58, 237, 0.25);
                    padding: 6px 12px;
                    border-radius: 12px;
                    font-size: 0.8rem;
                    color: #e9d5ff;
                    font-weight: 600;
                }

                .simulated-chat {
                    display: flex;
                    flex-direction: column;
                    gap: 12px;
                }
                .chat-bubble-row.user {
                    align-self: flex-end;
                }
                .bubble-user {
                    background: linear-gradient(135deg, #7c3aed, #4f46e5);
                    color: white;
                    padding: 10px 16px;
                    border-radius: 16px 16px 0 16px;
                    font-size: 0.9rem;
                    max-width: 260px;
                }
                .chat-bubble-row.bot {
                    align-self: flex-start;
                    width: 100%;
                }
                .bubble-bot {
                    background: rgba(15, 23, 42, 0.8);
                    border: 1px solid rgba(255, 255, 255, 0.1);
                    padding: 14px 16px;
                    border-radius: 16px 16px 16px 0;
                    font-size: 0.9rem;
                }
                .bubble-header {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    font-size: 0.75rem;
                    color: #c4b5fd;
                    font-weight: 700;
                    margin-bottom: 6px;
                }
                .bubble-bot p {
                    margin: 0 0 10px;
                    color: #f1f5f9;
                    line-height: 1.4;
                }
                .object-detection-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    background: rgba(6, 182, 212, 0.15);
                    color: #67e8f9;
                    padding: 4px 10px;
                    border-radius: 10px;
                    font-size: 0.75rem;
                    font-weight: 600;
                }

                .companion-avatar-stage {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    text-align: center;
                    padding: 10px 0;
                }
                .avatar-orb-glow {
                    position: absolute;
                    width: 100px;
                    height: 100px;
                    background: rgba(139, 92, 246, 0.3);
                    border-radius: 50%;
                    filter: blur(20px);
                }
                .companion-avatar-img {
                    width: 84px;
                    height: 84px;
                    border-radius: 50%;
                    object-fit: cover;
                    border: 3px solid #8b5cf6;
                    box-shadow: 0 8px 24px rgba(0,0,0,0.4);
                    margin-bottom: 12px;
                    position: relative;
                    z-index: 2;
                }
                .avatar-status-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 8px;
                    background: rgba(15, 23, 42, 0.7);
                    border: 1px solid rgba(255,255,255,0.1);
                    padding: 6px 14px;
                    border-radius: 20px;
                    font-size: 0.8rem;
                    color: #e2e8f0;
                    font-weight: 600;
                    margin-bottom: 8px;
                }
                .companion-caption {
                    font-size: 0.8rem;
                    color: #94a3b8;
                    margin: 0;
                    max-width: 300px;
                }

                .quiz-preview-card {
                    background: rgba(15, 23, 42, 0.75);
                    border: 1px solid rgba(255,255,255,0.1);
                    border-radius: 16px;
                    padding: 16px;
                }
                .quiz-header-row {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    font-size: 0.8rem;
                    font-weight: 700;
                    color: #fbbf24;
                    margin-bottom: 8px;
                }
                .quiz-question {
                    font-size: 0.95rem;
                    font-weight: 600;
                    color: white;
                    margin: 0 0 12px;
                }
                .quiz-options-mock {
                    display: flex;
                    flex-direction: column;
                    gap: 8px;
                    margin-bottom: 12px;
                }
                .quiz-opt-mock {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    padding: 8px 12px;
                    background: rgba(255,255,255,0.05);
                    border: 1px solid rgba(255,255,255,0.1);
                    border-radius: 10px;
                    font-size: 0.85rem;
                }
                .quiz-opt-mock.selected {
                    border-color: #10b981;
                    background: rgba(16, 185, 129, 0.15);
                    color: white;
                }
                .quiz-encouragement {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    font-size: 0.8rem;
                    color: #a7f3d0;
                }

                .preview-footer-action {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    margin-top: 16px;
                    padding-top: 14px;
                    border-top: 1px solid rgba(255,255,255,0.08);
                    font-size: 0.85rem;
                    color: #94a3b8;
                }
                .btn-mini-cta {
                    background: none;
                    border: none;
                    color: #c084fc;
                    font-weight: 700;
                    cursor: pointer;
                    font-size: 0.9rem;
                    transition: 0.2s;
                }
                .btn-mini-cta:hover {
                    color: white;
                    text-decoration: underline;
                }

                /* CAPABILITIES MATRIX */
                .features-section {
                    max-width: 1280px;
                    margin: 0 auto;
                    padding: 80px 32px;
                }
                .section-head {
                    max-width: 680px;
                    margin: 0 auto 56px;
                }
                .section-kicker {
                    display: inline-block;
                    font-size: 0.8rem;
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 1.5px;
                    color: #a78bfa;
                    margin-bottom: 8px;
                }
                .section-title {
                    font-size: 2.5rem;
                    font-weight: 800;
                    letter-spacing: -0.5px;
                    margin: 0 0 16px;
                    color: white;
                }
                .section-sub {
                    font-size: 1.15rem;
                    color: #94a3b8;
                    line-height: 1.6;
                    margin: 0;
                }
                .capabilities-grid {
                    display: grid;
                    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
                    gap: 28px;
                }
                .cap-card {
                    background: rgba(30, 41, 59, 0.45);
                    border: 1px solid rgba(255, 255, 255, 0.1);
                    border-radius: 24px;
                    padding: 32px 28px;
                    transition: transform 0.3s, border-color 0.3s;
                    display: flex;
                    flex-direction: column;
                }
                .cap-card:hover {
                    transform: translateY(-6px);
                    border-color: #8b5cf6;
                    box-shadow: 0 16px 36px rgba(0,0,0,0.3);
                }
                .cap-icon-box {
                    width: 56px;
                    height: 56px;
                    border-radius: 16px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    margin-bottom: 20px;
                }
                .cap-card h3 {
                    font-size: 1.3rem;
                    font-weight: 700;
                    margin: 0 0 12px;
                    color: #f8fafc;
                }
                .cap-card p {
                    color: #94a3b8;
                    font-size: 0.95rem;
                    line-height: 1.6;
                    margin: 0 0 20px;
                    flex-grow: 1;
                }
                .cap-checklist {
                    list-style: none;
                    padding: 0;
                    margin: 0;
                    display: flex;
                    flex-direction: column;
                    gap: 8px;
                    font-size: 0.85rem;
                    color: #cbd5e1;
                    border-top: 1px solid rgba(255,255,255,0.06);
                    padding-top: 16px;
                }
                .cap-checklist li::before {
                    content: "•";
                    color: #8b5cf6;
                    font-weight: bold;
                    display: inline-block;
                    width: 1em;
                }

                /* DUAL JOURNEY SECTION */
                .dual-journey-section {
                    max-width: 1280px;
                    margin: 0 auto;
                    padding: 60px 32px 80px;
                }
                .dual-cards-wrapper {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 36px;
                }
                .journey-card {
                    background: rgba(30, 41, 59, 0.55);
                    border: 1px solid rgba(255, 255, 255, 0.12);
                    border-radius: 28px;
                    padding: 40px 36px;
                    backdrop-filter: blur(14px);
                    display: flex;
                    flex-direction: column;
                }
                .journey-badge {
                    display: inline-block;
                    font-size: 0.75rem;
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 1px;
                    padding: 5px 14px;
                    border-radius: 20px;
                    margin-bottom: 16px;
                    align-self: flex-start;
                }
                .journey-badge.patient {
                    background: rgba(139, 92, 246, 0.2);
                    color: #c4b5fd;
                }
                .journey-badge.caregiver {
                    background: rgba(16, 185, 129, 0.2);
                    color: #6ee7b7;
                }
                .journey-card h3 {
                    font-size: 1.8rem;
                    font-weight: 800;
                    margin: 0 0 10px;
                    color: white;
                }
                .journey-card > p {
                    color: #94a3b8;
                    font-size: 1rem;
                    margin: 0 0 32px;
                }
                .journey-features {
                    display: flex;
                    flex-direction: column;
                    gap: 20px;
                    margin-bottom: 36px;
                    flex-grow: 1;
                }
                .jf-item {
                    display: flex;
                    gap: 16px;
                    align-items: flex-start;
                }
                .jf-icon {
                    width: 42px;
                    height: 42px;
                    border-radius: 12px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .jf-item h4 {
                    margin: 0 0 4px;
                    font-size: 1.05rem;
                    color: #f1f5f9;
                }
                .jf-item p {
                    margin: 0;
                    color: #94a3b8;
                    font-size: 0.9rem;
                    line-height: 1.45;
                }
                .btn-journey {
                    width: 100%;
                    padding: 14px;
                    border-radius: 14px;
                    border: none;
                    color: white;
                    font-weight: 700;
                    font-size: 1.05rem;
                    cursor: pointer;
                    transition: transform 0.2s, box-shadow 0.2s;
                }
                .btn-journey:hover {
                    transform: translateY(-2px);
                }
                .patient-btn {
                    background: linear-gradient(90deg, #8b5cf6, #6366f1);
                    box-shadow: 0 6px 20px rgba(139, 92, 246, 0.4);
                }
                .caregiver-btn {
                    background: linear-gradient(90deg, #10b981, #059669);
                    box-shadow: 0 6px 20px rgba(16, 185, 129, 0.4);
                }

                /* HOW IT WORKS */
                .how-it-works-section {
                    max-width: 1280px;
                    margin: 0 auto;
                    padding: 40px 32px 80px;
                }
                .steps-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 20px;
                }
                .step-card {
                    flex: 1;
                    background: rgba(15, 23, 42, 0.5);
                    border: 1px solid rgba(255,255,255,0.08);
                    border-radius: 20px;
                    padding: 30px 24px;
                    text-align: center;
                }
                .step-num-pill {
                    display: inline-block;
                    font-size: 0.85rem;
                    font-weight: 800;
                    color: #c4b5fd;
                    background: rgba(124, 58, 237, 0.2);
                    padding: 4px 14px;
                    border-radius: 20px;
                    margin-bottom: 14px;
                }
                .step-card h4 {
                    font-size: 1.2rem;
                    color: white;
                    margin: 0 0 10px;
                }
                .step-card p {
                    color: #94a3b8;
                    font-size: 0.95rem;
                    line-height: 1.5;
                    margin: 0;
                }
                .step-divider {
                    font-size: 1.5rem;
                    color: #475569;
                }

                /* CTA BANNER */
                .cta-banner-section {
                    max-width: 1200px;
                    margin: 0 auto 60px;
                    padding: 0 32px;
                }
                .cta-banner-card {
                    position: relative;
                    background: linear-gradient(135deg, rgba(124, 58, 237, 0.25) 0%, rgba(37, 99, 235, 0.2) 100%);
                    border: 1px solid rgba(139, 92, 246, 0.4);
                    border-radius: 32px;
                    padding: 60px 40px;
                    text-align: center;
                    backdrop-filter: blur(20px);
                    box-shadow: 0 25px 60px rgba(0,0,0,0.4);
                    overflow: hidden;
                }
                .cta-glow {
                    position: absolute;
                    width: 300px;
                    height: 300px;
                    background: rgba(124, 58, 237, 0.4);
                    border-radius: 50%;
                    filter: blur(80px);
                    top: 50%;
                    left: 50%;
                    transform: translate(-50%, -50%);
                    pointer-events: none;
                }
                .cta-banner-card h2 {
                    font-size: 2.6rem;
                    font-weight: 800;
                    margin: 0 0 16px;
                    letter-spacing: -0.5px;
                    position: relative;
                    z-index: 2;
                }
                .cta-banner-card p {
                    font-size: 1.2rem;
                    color: #cbd5e1;
                    max-width: 600px;
                    margin: 0 auto 36px;
                    position: relative;
                    z-index: 2;
                }
                .cta-btn-group {
                    position: relative;
                    z-index: 2;
                }

                /* FOOTER */
                .footer-bar {
                    background: #060913;
                    border-top: 1px solid rgba(255,255,255,0.06);
                    padding: 40px 32px;
                }
                .footer-content {
                    max-width: 1280px;
                    margin: 0 auto;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    flex-wrap: wrap;
                    gap: 20px;
                }
                .footer-brand {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                }
                .brand-title {
                    font-size: 1.3rem;
                    font-weight: 800;
                    background: linear-gradient(90deg, #c084fc, #818cf8);
                    -webkit-background-clip: text;
                    -webkit-text-fill-color: transparent;
                }
                .footer-rights {
                    color: #64748b;
                    font-size: 0.9rem;
                    margin: 0;
                }
                .footer-links {
                    display: flex;
                    gap: 18px;
                }
                .footer-link-btn {
                    background: none;
                    border: none;
                    color: #94a3b8;
                    font-size: 0.9rem;
                    cursor: pointer;
                    transition: 0.2s;
                }
                .footer-link-btn:hover {
                    color: white;
                }

                @media (max-width: 960px) {
                    .hero-section {
                        grid-template-columns: 1fr;
                        text-align: center;
                    }
                    .hero-content {
                        align-items: center;
                    }
                    .hero-title {
                        font-size: 3rem;
                    }
                    .hero-actions {
                        justify-content: center;
                    }
                    .trust-badges {
                        justify-content: center;
                    }
                    .dual-cards-wrapper {
                        grid-template-columns: 1fr;
                    }
                    .steps-row {
                        flex-direction: column;
                    }
                    .step-divider {
                        transform: rotate(90deg);
                    }
                }

                @media (max-width: 640px) {
                    .hero-section {
                        padding: 32px 16px 48px;
                        gap: 32px;
                    }
                    .hero-title {
                        font-size: 2.2rem;
                        letter-spacing: -1px;
                    }
                    .hero-desc {
                        font-size: 1rem;
                        margin-bottom: 24px;
                    }
                    .badge-pill {
                        font-size: 0.78rem;
                        padding: 6px 14px;
                        margin-bottom: 16px;
                    }
                    .hero-actions {
                        flex-direction: column;
                        width: 100%;
                        gap: 12px;
                        margin-bottom: 24px;
                    }
                    .btn-primary-glow {
                        width: 100%;
                        justify-content: center;
                        padding: 14px 24px;
                        font-size: 1rem;
                        border-radius: 14px;
                    }
                    .btn-secondary-glass {
                        width: 100%;
                        justify-content: center;
                        padding: 14px 20px;
                        font-size: 0.95rem;
                    }
                    .trust-badges {
                        gap: 12px;
                    }
                    .trust-item {
                        font-size: 0.8rem;
                    }
                    .interactive-preview-card {
                        padding: 14px;
                        border-radius: 20px;
                    }
                    .preview-top-tabs {
                        gap: 3px;
                        padding: 4px;
                        border-radius: 12px;
                        overflow-x: auto;
                        flex-wrap: nowrap;
                        -webkit-overflow-scrolling: touch;
                        scrollbar-width: none;
                    }
                    .preview-top-tabs::-webkit-scrollbar {
                        display: none;
                    }
                    .preview-tab {
                        font-size: 0.68rem;
                        padding: 7px 5px;
                        min-width: fit-content;
                        white-space: nowrap;
                        gap: 4px;
                    }
                    .preview-body {
                        min-height: 220px;
                    }
                    .features-section {
                        padding: 48px 16px;
                    }
                    .section-title {
                        font-size: 1.75rem;
                    }
                    .section-sub {
                        font-size: 1rem;
                    }
                    .section-head {
                        margin-bottom: 32px;
                    }
                    .cap-card {
                        padding: 24px 20px;
                        border-radius: 20px;
                    }
                    .cap-card h3 {
                        font-size: 1.15rem;
                    }
                    .cap-card p {
                        font-size: 0.88rem;
                    }
                    .dual-journey-section {
                        padding: 40px 16px 56px;
                    }
                    .journey-card {
                        padding: 28px 22px;
                        border-radius: 22px;
                    }
                    .journey-card h3 {
                        font-size: 1.4rem;
                    }
                    .how-it-works-section {
                        padding: 32px 16px 56px;
                    }
                    .step-card {
                        padding: 22px 18px;
                    }
                    .step-card h4 {
                        font-size: 1.05rem;
                    }
                    .cta-banner-section {
                        padding: 0 16px;
                        margin-bottom: 40px;
                    }
                    .cta-banner-card {
                        padding: 36px 20px;
                        border-radius: 24px;
                    }
                    .cta-banner-card h2 {
                        font-size: 1.75rem;
                    }
                    .cta-banner-card p {
                        font-size: 1rem;
                    }
                    .btn-primary-glow.big {
                        font-size: 1.05rem;
                        padding: 14px 28px;
                        border-radius: 16px;
                        width: 100%;
                        justify-content: center;
                    }
                    .footer-bar {
                        padding: 32px 16px;
                        padding-bottom: calc(32px + 68px);
                    }
                    .footer-content {
                        flex-direction: column;
                        align-items: center;
                        text-align: center;
                        gap: 14px;
                    }
                    .footer-rights {
                        font-size: 0.8rem;
                    }
                    .footer-links {
                        gap: 14px;
                        flex-wrap: wrap;
                        justify-content: center;
                    }
                }

                @media (max-width: 480px) {
                    .hero-title {
                        font-size: 1.85rem;
                    }
                    .hero-desc {
                        font-size: 0.92rem;
                    }
                    .preview-tab {
                        font-size: 0.62rem;
                        padding: 6px 4px;
                    }
                    .preview-tab svg {
                        display: none;
                    }
                    .section-title {
                        font-size: 1.5rem;
                    }
                    .cta-banner-card h2 {
                        font-size: 1.45rem;
                    }
                    .journey-card h3 {
                        font-size: 1.2rem;
                    }
                    .cap-icon-box {
                        width: 44px;
                        height: 44px;
                        border-radius: 12px;
                    }
                }

                .animate-fade {
                    animation: fadeIn 0.3s ease;
                }
                @keyframes fadeIn {
                    from { opacity: 0; transform: translateY(4px); }
                    to { opacity: 1; transform: translateY(0); }
                }
            `}</style>
        </div>
    );
};

export default LandingPage;
