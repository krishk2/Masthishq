import React, { useState, useEffect, useRef } from 'react';
import { 
    Brain, 
    User, 
    Heart, 
    Phone, 
    Sparkles, 
    Check, 
    ArrowRight, 
    ArrowLeft, 
    Volume2, 
    VolumeX, 
    Camera, 
    RefreshCw, 
    ShieldCheck, 
    HelpCircle, 
    Search, 
    Smile, 
    Users, 
    MessageSquare, 
    Award
} from 'lucide-react';
import { authService, memoryService } from '../services';

const PatientOnboarding = ({ onComplete, initialData = {} }) => {
    const [step, setStep] = useState(1);
    const totalSteps = 5;

    // Form State
    const [preferredName, setPreferredName] = useState(
        initialData.preferred_name || authService.getPreferredName() || authService.getName() || ''
    );
    const [caregiverName, setCaregiverName] = useState(initialData.emergency_contact || '');
    const [caregiverPhone, setCaregiverPhone] = useState(initialData.emergency_phone || '');
    const [anchorNotes, setAnchorNotes] = useState(initialData.notes || '');

    // Audio & Speech State
    const [isSpeaking, setIsSpeaking] = useState(false);
    const [voiceTested, setVoiceTested] = useState(false);

    // Camera & Photo State
    const [cameraActive, setCameraActive] = useState(false);
    const [photoBlob, setPhotoBlob] = useState(null);
    const [photoPreview, setPhotoPreview] = useState(null);
    const [cameraError, setCameraError] = useState(null);
    const [isSaving, setIsSaving] = useState(false);

    const videoRef = useRef(null);
    const canvasRef = useRef(null);
    const streamRef = useRef(null);

    // Text-to-Speech Helper
    const speakText = (text) => {
        if (!('speechSynthesis' in window)) return;
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 0.9; // Slightly slower for elderly / dementia patients
        utterance.pitch = 1.0;
        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => setIsSpeaking(false);
        utterance.onerror = () => setIsSpeaking(false);
        window.speechSynthesis.speak(utterance);
    };

    const stopSpeaking = () => {
        if ('speechSynthesis' in window) {
            window.speechSynthesis.cancel();
            setIsSpeaking(false);
        }
    };

    useEffect(() => {
        // Read out instructions on step change if desired
        return () => stopSpeaking();
    }, [step]);

    // Camera Management
    const startCamera = async () => {
        setCameraError(null);
        try {
            if (streamRef.current) {
                streamRef.current.getTracks().forEach(t => t.stop());
            }
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }
            });
            streamRef.current = stream;
            if (videoRef.current) {
                videoRef.current.srcObject = stream;
            }
            setCameraActive(true);
        } catch (err) {
            console.error("Camera access error:", err);
            setCameraError("Camera unavailable or permission not granted. You can still proceed without a photo.");
            setCameraActive(false);
        }
    };

    const stopCamera = () => {
        if (streamRef.current) {
            streamRef.current.getTracks().forEach(t => t.stop());
            streamRef.current = null;
        }
        setCameraActive(false);
    };

    useEffect(() => {
        if (step === 4 && !photoPreview && !cameraError) {
            startCamera();
        } else {
            stopCamera();
        }
        return () => stopCamera();
    }, [step, photoPreview]);

    const captureSelfie = () => {
        if (!videoRef.current || !canvasRef.current) return;
        const video = videoRef.current;
        const canvas = canvasRef.current;

        if (video.videoWidth === 0 || video.videoHeight === 0) return;

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        // Mirror horizontally
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        canvas.toBlob((blob) => {
            if (blob) {
                setPhotoBlob(blob);
                setPhotoPreview(URL.createObjectURL(blob));
                stopCamera();
            }
        }, 'image/jpeg', 0.92);
    };

    const retakeSelfie = () => {
        setPhotoBlob(null);
        setPhotoPreview(null);
        startCamera();
    };

    const handleVoiceTest = () => {
        const nameToUse = preferredName.trim() || 'friend';
        speakText(`Hello ${nameToUse}! I can hear you loud and clear. I am Masthishq, and I am ready to be your memory companion.`);
        setVoiceTested(true);
    };

    const handleFinish = async () => {
        setIsSaving(true);
        try {
            const finalName = preferredName.trim() || authService.getName() || 'Friend';
            
            // 1. Update user profile
            await authService.updateProfile({
                preferred_name: finalName,
                emergency_contact: caregiverName.trim() || null,
                emergency_phone: caregiverPhone.trim() || null,
                notes: anchorNotes.trim() || null,
                onboarding_completed: true
            });

            // 2. If photo was captured, store patient memory in Qdrant
            if (photoBlob) {
                try {
                    await memoryService.rememberPatient({
                        name: finalName,
                        relation: 'Myself',
                        notes: `Primary Patient: ${anchorNotes.trim() || 'User'}`,
                        imageBlob: photoBlob
                    });
                } catch (photoErr) {
                    console.warn("Could not save patient photo embedding:", photoErr);
                }
            }

            authService.setOnboardingCompleted(true);
            stopSpeaking();
            onComplete({
                preferred_name: finalName,
                emergency_contact: caregiverName.trim(),
                notes: anchorNotes.trim()
            });
        } catch (err) {
            console.error("Failed to complete onboarding:", err);
            // Fallback: still mark local completed
            authService.setOnboardingCompleted(true);
            onComplete({ preferred_name: preferredName.trim() || 'Friend' });
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="onboarding-overlay">
            <div className="onboarding-card">
                {/* Header & Progress */}
                <div className="onboarding-top-bar">
                    <div className="brand-pill">
                        <Brain size={22} className="text-purple-400" />
                        <span className="brand-name">Masthishq Welcome</span>
                    </div>

                    <div className="progress-container">
                        <div className="progress-track">
                            <div 
                                className="progress-fill" 
                                style={{ width: `${(step / totalSteps) * 100}%` }}
                            />
                        </div>
                        <span className="step-label">Step {step} of {totalSteps}</span>
                    </div>

                    <div className="sound-toggle-btn">
                        {isSpeaking ? (
                            <button className="sound-btn active" onClick={stopSpeaking} title="Stop voice">
                                <VolumeX size={18} /> Mute
                            </button>
                        ) : (
                            <button 
                                className="sound-btn" 
                                onClick={() => {
                                    if (step === 1) speakText("Welcome to Masthishq! Your gentle, external second brain and companion that never forgets.");
                                    if (step === 2) speakText("Tell us a little bit about yourself, what you like to be called, and who your trusted caregiver is.");
                                    if (step === 3) speakText("Here is how Masthishq helps you: recognizing loved ones, finding objects, talking with you, and gentle daily memory quizzes.");
                                    if (step === 4) speakText("Let's do a quick voice test and an optional photo so I can recognize you.");
                                    if (step === 5) speakText("You are all set! Your personal memory companion is ready.");
                                }}
                                title="Read step instructions aloud"
                            >
                                <Volume2 size={18} /> Read Aloud
                            </button>
                        )}
                    </div>
                </div>

                {/* Step 1: Welcome & Overview */}
                {step === 1 && (
                    <div className="step-pane animate-fade-in">
                        <div className="avatar-welcome-badge">
                            <div className="pulse-ring"></div>
                            <img src="/assets/speaking.gif" alt="Masthishq Companion" className="welcome-avatar-img" />
                        </div>

                        <h1 className="step-title">Welcome to Masthishq</h1>
                        <p className="step-subtitle">
                            Your gentle, external second brain and companion that never forgets.
                        </p>

                        <div className="benefits-grid">
                            <div className="benefit-card">
                                <div className="benefit-icon bg-purple-500/20 text-purple-400">
                                    <ShieldCheck size={26} />
                                </div>
                                <div>
                                    <h3>Always Safe & Private</h3>
                                    <p>Your photos, memories, and conversations are safely protected and stored locally.</p>
                                </div>
                            </div>

                            <div className="benefit-card">
                                <div className="benefit-icon bg-blue-500/20 text-blue-400">
                                    <Smile size={26} />
                                </div>
                                <div>
                                    <h3>Zero Stress & Pressure</h3>
                                    <p>Take all the time you need. Masthishq is always gentle, patient, and kind.</p>
                                </div>
                            </div>

                            <div className="benefit-card">
                                <div className="benefit-icon bg-emerald-500/20 text-emerald-400">
                                    <Heart size={26} />
                                </div>
                                <div>
                                    <h3>Always by Your Side</h3>
                                    <p>Whether recognizing family members or locating everyday items, I am here for you.</p>
                                </div>
                            </div>
                        </div>

                        <div className="button-row">
                            <button className="btn-primary-action" onClick={() => setStep(2)}>
                                Let's Get Started <ArrowRight size={20} />
                            </button>
                        </div>
                    </div>
                )}

                {/* Step 2: About You (Personalization & Anchor Memories) */}
                {step === 2 && (
                    <div className="step-pane animate-fade-in">
                        <div className="step-header">
                            <div className="step-pill">02 • Personalization</div>
                            <h1 className="step-title">What should I call you?</h1>
                            <p className="step-subtitle">
                                Personalize how your companion speaks with you, and set up your trusted contact.
                            </p>
                        </div>

                        <div className="form-fields">
                            <div className="field-block">
                                <label className="field-label">
                                    <User size={18} className="text-purple-400" /> Your Preferred Name or Nickname
                                </label>
                                <input 
                                    type="text" 
                                    className="onboarding-input" 
                                    placeholder="e.g. Grandma Rose, Robert, Arthur"
                                    value={preferredName}
                                    onChange={(e) => setPreferredName(e.target.value)}
                                    autoFocus
                                />
                                <span className="field-hint">This is how Masthishq will greet you each day.</span>
                            </div>

                            <div className="field-grid-2">
                                <div className="field-block">
                                    <label className="field-label">
                                        <Heart size={18} className="text-pink-400" /> Trusted Caregiver / Family Member
                                    </label>
                                    <input 
                                        type="text" 
                                        className="onboarding-input" 
                                        placeholder="e.g. Sarah Connor (Daughter)"
                                        value={caregiverName}
                                        onChange={(e) => setCaregiverName(e.target.value)}
                                    />
                                </div>

                                <div className="field-block">
                                    <label className="field-label">
                                        <Phone size={18} className="text-emerald-400" /> Emergency / Caregiver Phone
                                    </label>
                                    <input 
                                        type="tel" 
                                        className="onboarding-input" 
                                        placeholder="e.g. (555) 123-4567"
                                        value={caregiverPhone}
                                        onChange={(e) => setCaregiverPhone(e.target.value)}
                                    />
                                </div>
                            </div>

                            <div className="field-block">
                                <label className="field-label">
                                    <Sparkles size={18} className="text-amber-400" /> Favorite Memories & Anchor Details (Optional)
                                </label>
                                <textarea 
                                    className="onboarding-input textarea" 
                                    placeholder="e.g. I was an architect for 30 years, I love classical violin, my favorite tea is Earl Grey, and I live at Oakwood Manor."
                                    value={anchorNotes}
                                    onChange={(e) => setAnchorNotes(e.target.value)}
                                    rows={3}
                                />
                                <span className="field-hint">Your assistant remembers these facts to gently remind you if you ever feel confused.</span>
                            </div>
                        </div>

                        <div className="button-row space-between">
                            <button className="btn-secondary-action" onClick={() => setStep(1)}>
                                <ArrowLeft size={18} /> Back
                            </button>
                            <button className="btn-primary-action" onClick={() => setStep(3)}>
                                Next: What I Can Do <ArrowRight size={20} />
                            </button>
                        </div>
                    </div>
                )}

                {/* Step 3: Interactive Capabilities Tour */}
                {step === 3 && (
                    <div className="step-pane animate-fade-in">
                        <div className="step-header">
                            <div className="step-pill">03 • Guided Tour</div>
                            <h1 className="step-title">How Masthishq Helps You</h1>
                            <p className="step-subtitle">
                                Here are the 4 main ways your companion supports you throughout the day:
                            </p>
                        </div>

                        <div className="features-showcase">
                            <div className="showcase-card">
                                <div className="showcase-icon-box bg-purple-600/30 text-purple-300">
                                    <Users size={32} />
                                </div>
                                <div className="showcase-body">
                                    <h3>1. Recognize Loved Ones</h3>
                                    <p>When family, friends, or doctors visit, point your camera or ask "Who is this?" Masthishq identifies them and plays a familiar voice recording.</p>
                                    <span className="feature-tag">📸 Live Camera & Face AI</span>
                                </div>
                            </div>

                            <div className="showcase-card">
                                <div className="showcase-icon-box bg-blue-600/30 text-blue-300">
                                    <Search size={32} />
                                </div>
                                <div className="showcase-body">
                                    <h3>2. Find Everyday Items</h3>
                                    <p>Can't find your keys, glasses, wallet, or pillbox? Ask "Where are my glasses?" or scan the room and Masthishq spots them immediately.</p>
                                    <span className="feature-tag">🔍 Object Memory Bank</span>
                                </div>
                            </div>

                            <div className="showcase-card">
                                <div className="showcase-icon-box bg-emerald-600/30 text-emerald-300">
                                    <MessageSquare size={32} />
                                </div>
                                <div className="showcase-body">
                                    <h3>3. 24/7 Voice Companion</h3>
                                    <p>Talk naturally by voice or typing anytime. Share how you're feeling, ask questions about today, or enjoy a friendly, reassuring chat.</p>
                                    <span className="feature-tag">🎙️ Interactive 3D Avatar</span>
                                </div>
                            </div>

                            <div className="showcase-card">
                                <div className="showcase-icon-box bg-amber-600/30 text-amber-300">
                                    <Award size={32} />
                                </div>
                                <div className="showcase-body">
                                    <h3>4. Daily Memory Quizzes</h3>
                                    <p>Enjoy fun, pressure-free daily memory games featuring family photos and familiar belongings to keep your mind stimulated and active.</p>
                                    <span className="feature-tag">🧠 Gentle Brain Recall</span>
                                </div>
                            </div>
                        </div>

                        <div className="button-row space-between">
                            <button className="btn-secondary-action" onClick={() => setStep(2)}>
                                <ArrowLeft size={18} /> Back
                            </button>
                            <button className="btn-primary-action" onClick={() => setStep(4)}>
                                Next: Quick Check <ArrowRight size={20} />
                            </button>
                        </div>
                    </div>
                )}

                {/* Step 4: Sound & Camera Readiness Check */}
                {step === 4 && (
                    <div className="step-pane animate-fade-in">
                        <div className="step-header">
                            <div className="step-pill">04 • Device Check</div>
                            <h1 className="step-title">Audio & Camera Check</h1>
                            <p className="step-subtitle">
                                Let's make sure you can hear Masthishq and optionally take a photo so your assistant knows who you are.
                            </p>
                        </div>

                        <div className="device-check-grid">
                            {/* Voice Speaker Test */}
                            <div className="device-card">
                                <div className="device-header">
                                    <Volume2 size={24} className="text-purple-400" />
                                    <h3>Voice & Speaker Check</h3>
                                </div>
                                <p className="device-desc">
                                    Tap below to hear Masthishq speak your name and verify your speakers are comfortable.
                                </p>
                                <button 
                                    className={`btn-test-voice ${voiceTested ? 'tested' : ''}`}
                                    onClick={handleVoiceTest}
                                >
                                    {voiceTested ? (
                                        <>
                                            <Check size={20} className="text-emerald-400" /> Voice Tested (Tap to repeat)
                                        </>
                                    ) : (
                                        <>
                                            <Volume2 size={20} /> Test Companion Voice
                                        </>
                                    )}
                                </button>
                                {voiceTested && (
                                    <span className="status-badge success">✓ Audio verified and working</span>
                                )}
                            </div>

                            {/* Camera & Selfie Check */}
                            <div className="device-card">
                                <div className="device-header">
                                    <Camera size={24} className="text-blue-400" />
                                    <h3>Face Photo Check (Optional)</h3>
                                </div>
                                <p className="device-desc">
                                    Take a clear photo of yourself so Masthishq recognizes you whenever you sit in front of the screen.
                                </p>

                                <div className="camera-preview-wrapper">
                                    {!photoPreview ? (
                                        <div className="camera-box-small">
                                            <video ref={videoRef} autoPlay playsInline muted className="camera-feed-small" />
                                            <div className="face-oval-overlay"></div>
                                            <canvas ref={canvasRef} style={{ display: 'none' }} />
                                            {cameraError ? (
                                                <div className="camera-err-notice">{cameraError}</div>
                                            ) : (
                                                <button 
                                                    className="btn-capture-small"
                                                    onClick={captureSelfie}
                                                    disabled={!cameraActive}
                                                >
                                                    <Camera size={18} /> Capture My Photo
                                                </button>
                                            )}
                                        </div>
                                    ) : (
                                        <div className="captured-photo-box">
                                            <img src={photoPreview} alt="Patient Selfie" className="patient-selfie-img" />
                                            <button className="btn-retake-small" onClick={retakeSelfie}>
                                                <RefreshCw size={16} /> Retake
                                            </button>
                                        </div>
                                    )}
                                </div>
                                {photoPreview && (
                                    <span className="status-badge success">✓ Face photo ready for recognition</span>
                                )}
                            </div>
                        </div>

                        <div className="button-row space-between">
                            <button className="btn-secondary-action" onClick={() => setStep(3)}>
                                <ArrowLeft size={18} /> Back
                            </button>
                            <button className="btn-primary-action" onClick={() => setStep(5)}>
                                Next: Finish Setup <ArrowRight size={20} />
                            </button>
                        </div>
                    </div>
                )}

                {/* Step 5: Ready to Begin! */}
                {step === 5 && (
                    <div className="step-pane animate-fade-in text-center">
                        <div className="celebration-badge">
                            <Sparkles size={48} className="text-amber-400 animate-bounce" />
                        </div>

                        <h1 className="step-title">You're All Set, {preferredName.trim() || 'Friend'}!</h1>
                        <p className="step-subtitle">
                            Your personalized memory companion is initialized and ready by your side.
                        </p>

                        <div className="profile-summary-card">
                            <div className="summary-row">
                                <span className="summary-label">Preferred Name:</span>
                                <span className="summary-val">{preferredName.trim() || 'Friend'}</span>
                            </div>
                            {caregiverName.trim() && (
                                <div className="summary-row">
                                    <span className="summary-label">Caregiver Contact:</span>
                                    <span className="summary-val">{caregiverName.trim()} {caregiverPhone ? `(${caregiverPhone})` : ''}</span>
                                </div>
                            )}
                            {anchorNotes.trim() && (
                                <div className="summary-row">
                                    <span className="summary-label">Key Anchor Memories:</span>
                                    <span className="summary-val">{anchorNotes.trim()}</span>
                                </div>
                            )}
                            <div className="summary-row">
                                <span className="summary-label">Status:</span>
                                <span className="summary-val text-emerald-400 font-bold">✓ Ready & Protected</span>
                            </div>
                        </div>

                        <div className="button-row center">
                            <button 
                                className="btn-primary-action big-cta" 
                                onClick={handleFinish}
                                disabled={isSaving}
                            >
                                {isSaving ? (
                                    <>
                                        <RefreshCw size={22} className="animate-spin" /> Finalizing Setup...
                                    </>
                                ) : (
                                    <>
                                        Enter Masthishq Assistant <ArrowRight size={22} />
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                )}
            </div>

            <style>{`
                .onboarding-overlay {
                    width: 100%;
                    min-height: 100%;
                    background: radial-gradient(circle at 50% 20%, #1e1b4b 0%, #0f172a 100%);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 32px 24px;
                    box-sizing: border-box;
                    color: white;
                    font-family: 'Inter', system-ui, sans-serif;
                }
                .onboarding-card {
                    background: rgba(30, 41, 59, 0.85);
                    border: 1px solid rgba(255, 255, 255, 0.12);
                    backdrop-filter: blur(24px);
                    border-radius: 28px;
                    width: 100%;
                    max-width: 860px;
                    padding: 36px 44px;
                    box-shadow: 0 25px 60px rgba(0, 0, 0, 0.5);
                    position: relative;
                }
                .onboarding-top-bar {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 16px;
                    padding-bottom: 24px;
                    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
                    margin-bottom: 28px;
                    flex-wrap: wrap;
                }
                .brand-pill {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                }
                .brand-name {
                    font-size: 1.15rem;
                    font-weight: 700;
                    background: linear-gradient(90deg, #c084fc, #818cf8);
                    -webkit-background-clip: text;
                    -webkit-text-fill-color: transparent;
                }
                .progress-container {
                    display: flex;
                    align-items: center;
                    gap: 12px;
                    flex: 1;
                    max-width: 280px;
                }
                .progress-track {
                    flex: 1;
                    height: 8px;
                    background: rgba(255, 255, 255, 0.1);
                    border-radius: 10px;
                    overflow: hidden;
                }
                .progress-fill {
                    height: 100%;
                    background: linear-gradient(90deg, #8b5cf6, #3b82f6);
                    transition: width 0.4s ease;
                    border-radius: 10px;
                }
                .step-label {
                    font-size: 0.85rem;
                    color: #94a3b8;
                    font-weight: 600;
                }
                .sound-btn {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    padding: 8px 14px;
                    border-radius: 20px;
                    border: 1px solid rgba(255, 255, 255, 0.15);
                    background: rgba(255, 255, 255, 0.05);
                    color: #cbd5e1;
                    font-size: 0.85rem;
                    font-weight: 600;
                    cursor: pointer;
                    transition: 0.2s;
                }
                .sound-btn:hover {
                    background: rgba(255, 255, 255, 0.12);
                    color: white;
                }
                .sound-btn.active {
                    background: #ef4444;
                    border-color: #ef4444;
                    color: white;
                }

                .step-pane {
                    display: flex;
                    flex-direction: column;
                }
                .avatar-welcome-badge {
                    position: relative;
                    width: 90px;
                    height: 90px;
                    margin: 0 auto 20px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                .welcome-avatar-img {
                    width: 80px;
                    height: 80px;
                    border-radius: 50%;
                    object-fit: cover;
                    border: 3px solid #8b5cf6;
                    position: relative;
                    z-index: 2;
                }
                .pulse-ring {
                    position: absolute;
                    width: 100px;
                    height: 100px;
                    border-radius: 50%;
                    border: 2px solid rgba(139, 92, 246, 0.4);
                    animation: pulse 2s infinite;
                    z-index: 1;
                }
                @keyframes pulse {
                    0% { transform: scale(0.9); opacity: 0.8; }
                    50% { transform: scale(1.15); opacity: 0.2; }
                    100% { transform: scale(0.9); opacity: 0.8; }
                }

                .step-pill {
                    display: inline-block;
                    font-size: 0.8rem;
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 1px;
                    color: #c4b5fd;
                    background: rgba(139, 92, 246, 0.15);
                    padding: 4px 12px;
                    border-radius: 12px;
                    margin-bottom: 12px;
                }
                .step-title {
                    font-size: 2.2rem;
                    font-weight: 800;
                    margin: 0 0 8px;
                    color: white;
                    letter-spacing: -0.5px;
                }
                .step-subtitle {
                    font-size: 1.15rem;
                    color: #94a3b8;
                    margin: 0 0 28px;
                    line-height: 1.5;
                }

                .benefits-grid {
                    display: grid;
                    grid-template-columns: 1fr;
                    gap: 16px;
                    margin-bottom: 32px;
                }
                .benefit-card {
                    display: flex;
                    align-items: flex-start;
                    gap: 18px;
                    background: rgba(15, 23, 42, 0.6);
                    border: 1px solid rgba(255, 255, 255, 0.08);
                    border-radius: 18px;
                    padding: 18px 22px;
                }
                .benefit-icon {
                    width: 48px;
                    height: 48px;
                    border-radius: 14px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .benefit-card h3 {
                    margin: 0 0 4px;
                    font-size: 1.1rem;
                    color: #f1f5f9;
                }
                .benefit-card p {
                    margin: 0;
                    color: #94a3b8;
                    font-size: 0.95rem;
                    line-height: 1.45;
                }

                .form-fields {
                    display: flex;
                    flex-direction: column;
                    gap: 20px;
                    margin-bottom: 32px;
                }
                .field-block {
                    display: flex;
                    flex-direction: column;
                    gap: 8px;
                }
                .field-grid-2 {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 18px;
                }
                .field-label {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    font-weight: 600;
                    font-size: 0.95rem;
                    color: #e2e8f0;
                }
                .onboarding-input {
                    background: rgba(15, 23, 42, 0.8);
                    border: 1px solid rgba(255, 255, 255, 0.15);
                    border-radius: 14px;
                    padding: 14px 18px;
                    color: white;
                    font-size: 1.05rem;
                    outline: none;
                    transition: border-color 0.2s, box-shadow 0.2s;
                    font-family: inherit;
                }
                .onboarding-input:focus {
                    border-color: #a78bfa;
                    box-shadow: 0 0 0 3px rgba(167, 139, 250, 0.2);
                }
                .onboarding-input.textarea {
                    resize: vertical;
                    min-height: 80px;
                }
                .field-hint {
                    font-size: 0.85rem;
                    color: #64748b;
                }

                .features-showcase {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 18px;
                    margin-bottom: 32px;
                }
                .showcase-card {
                    background: rgba(15, 23, 42, 0.6);
                    border: 1px solid rgba(255, 255, 255, 0.08);
                    border-radius: 18px;
                    padding: 20px;
                    display: flex;
                    gap: 16px;
                    align-items: flex-start;
                }
                .showcase-icon-box {
                    width: 52px;
                    height: 52px;
                    border-radius: 16px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .showcase-body h3 {
                    margin: 0 0 6px;
                    font-size: 1.1rem;
                    color: #f8fafc;
                }
                .showcase-body p {
                    margin: 0 0 10px;
                    font-size: 0.9rem;
                    color: #94a3b8;
                    line-height: 1.45;
                }
                .feature-tag {
                    display: inline-block;
                    font-size: 0.75rem;
                    font-weight: 600;
                    color: #cbd5e1;
                    background: rgba(255, 255, 255, 0.08);
                    padding: 4px 10px;
                    border-radius: 10px;
                }

                .device-check-grid {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 22px;
                    margin-bottom: 32px;
                }
                .device-card {
                    background: rgba(15, 23, 42, 0.6);
                    border: 1px solid rgba(255, 255, 255, 0.1);
                    border-radius: 20px;
                    padding: 24px;
                    display: flex;
                    flex-direction: column;
                    gap: 12px;
                }
                .device-header {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                }
                .device-header h3 {
                    margin: 0;
                    font-size: 1.15rem;
                }
                .device-desc {
                    margin: 0;
                    font-size: 0.9rem;
                    color: #94a3b8;
                    line-height: 1.45;
                }
                .btn-test-voice {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 10px;
                    padding: 14px 20px;
                    border-radius: 14px;
                    border: 1px solid #7c3aed;
                    background: rgba(124, 58, 237, 0.2);
                    color: #c4b5fd;
                    font-weight: 700;
                    font-size: 1rem;
                    cursor: pointer;
                    transition: 0.2s;
                }
                .btn-test-voice:hover {
                    background: rgba(124, 58, 237, 0.35);
                    color: white;
                }
                .btn-test-voice.tested {
                    border-color: #10b981;
                    background: rgba(16, 185, 129, 0.15);
                    color: #6ee7b7;
                }
                .camera-preview-wrapper {
                    position: relative;
                    width: 100%;
                    border-radius: 16px;
                    overflow: hidden;
                    background: #020617;
                    aspect-ratio: 4/3;
                }
                .camera-box-small {
                    position: relative;
                    width: 100%;
                    height: 100%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                .camera-feed-small {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                    transform: scaleX(-1);
                }
                .face-oval-overlay {
                    position: absolute;
                    width: 60%;
                    height: 75%;
                    border: 2px dashed rgba(255, 255, 255, 0.4);
                    border-radius: 50%;
                    pointer-events: none;
                }
                .btn-capture-small {
                    position: absolute;
                    bottom: 12px;
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    background: #2563eb;
                    color: white;
                    border: none;
                    padding: 8px 16px;
                    border-radius: 20px;
                    font-weight: 600;
                    font-size: 0.85rem;
                    cursor: pointer;
                    box-shadow: 0 4px 12px rgba(0,0,0,0.4);
                }
                .captured-photo-box {
                    position: relative;
                    width: 100%;
                    height: 100%;
                }
                .patient-selfie-img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                }
                .btn-retake-small {
                    position: absolute;
                    bottom: 12px;
                    right: 12px;
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    background: rgba(15, 23, 42, 0.85);
                    border: 1px solid rgba(255, 255, 255, 0.2);
                    color: white;
                    padding: 6px 14px;
                    border-radius: 16px;
                    font-size: 0.8rem;
                    cursor: pointer;
                }
                .status-badge {
                    font-size: 0.85rem;
                    font-weight: 600;
                    display: flex;
                    align-items: center;
                    gap: 6px;
                }
                .status-badge.success {
                    color: #34d399;
                }
                .camera-err-notice {
                    color: #f87171;
                    font-size: 0.85rem;
                    padding: 16px;
                    text-align: center;
                }

                .celebration-badge {
                    width: 90px;
                    height: 90px;
                    border-radius: 50%;
                    background: rgba(245, 158, 11, 0.15);
                    border: 2px solid rgba(245, 158, 11, 0.3);
                    margin: 0 auto 20px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                .profile-summary-card {
                    background: rgba(15, 23, 42, 0.7);
                    border: 1px solid rgba(255, 255, 255, 0.12);
                    border-radius: 20px;
                    padding: 24px 30px;
                    max-width: 520px;
                    margin: 0 auto 36px;
                    text-align: left;
                    display: flex;
                    flex-direction: column;
                    gap: 14px;
                }
                .summary-row {
                    display: flex;
                    justify-content: space-between;
                    gap: 20px;
                    font-size: 1rem;
                    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
                    padding-bottom: 8px;
                }
                .summary-row:last-child {
                    border-bottom: none;
                    padding-bottom: 0;
                }
                .summary-label {
                    color: #94a3b8;
                    font-weight: 500;
                }
                .summary-val {
                    color: #f8fafc;
                    font-weight: 600;
                    text-align: right;
                }

                .button-row {
                    display: flex;
                    align-items: center;
                    gap: 16px;
                }
                .button-row.space-between {
                    justify-content: space-between;
                }
                .button-row.center {
                    justify-content: center;
                }
                .btn-primary-action {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    background: linear-gradient(90deg, #7c3aed, #4f46e5);
                    color: white;
                    font-weight: 700;
                    font-size: 1.1rem;
                    padding: 14px 28px;
                    border-radius: 16px;
                    border: none;
                    cursor: pointer;
                    transition: transform 0.2s, box-shadow 0.2s;
                    box-shadow: 0 8px 24px rgba(124, 58, 237, 0.4);
                }
                .btn-primary-action:hover {
                    transform: translateY(-2px);
                    box-shadow: 0 12px 30px rgba(124, 58, 237, 0.5);
                }
                .btn-primary-action.big-cta {
                    font-size: 1.25rem;
                    padding: 18px 40px;
                    border-radius: 20px;
                }
                .btn-secondary-action {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    background: rgba(255, 255, 255, 0.08);
                    border: 1px solid rgba(255, 255, 255, 0.15);
                    color: #cbd5e1;
                    font-weight: 600;
                    font-size: 1rem;
                    padding: 14px 24px;
                    border-radius: 16px;
                    cursor: pointer;
                    transition: 0.2s;
                }
                .btn-secondary-action:hover {
                    background: rgba(255, 255, 255, 0.15);
                    color: white;
                }

                @media (max-width: 768px) {
                    .onboarding-card { padding: 24px; }
                    .field-grid-2 { grid-template-columns: 1fr; }
                    .features-showcase { grid-template-columns: 1fr; }
                    .device-check-grid { grid-template-columns: 1fr; }
                    .step-title { font-size: 1.7rem; }
                }
                .animate-fade-in {
                    animation: fadeIn 0.3s ease;
                }
                @keyframes fadeIn {
                    from { opacity: 0; transform: translateY(6px); }
                    to { opacity: 1; transform: translateY(0); }
                }
            `}</style>
        </div>
    );
};

export default PatientOnboarding;
