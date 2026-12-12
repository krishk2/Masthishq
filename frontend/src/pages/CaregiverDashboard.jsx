import React, { useState, useRef, useEffect } from 'react';
import { 
    ArrowRight, 
    ArrowLeft, 
    Check, 
    Camera, 
    Mic, 
    UploadCloud, 
    Upload, 
    Activity, 
    UserPlus, 
    List, 
    CheckCircle, 
    Circle, 
    Trash2, 
    RefreshCw, 
    AlertCircle,
    Users,
    Bell
} from 'lucide-react';
import CareCirclePanel from '../components/CareCirclePanel';
import RemindersPanel from '../components/RemindersPanel';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer } from 'recharts';
import AudioRecorder from '../components/AudioRecorder';
import { memoryService } from '../services/memoryService';
import { quizService } from '../services/quizService';
import { taskService } from '../services/taskService';

const EnrollmentView = () => {
    const [step, setStep] = useState(1);
    const [name, setName] = useState('');
    const [relation, setRelation] = useState('');
    const [notes, setNotes] = useState('');
    const [photoBlob, setPhotoBlob] = useState(null);
    const [preview, setPreview] = useState(null);
    const [audioBlob, setAudioBlob] = useState(null);
    const [useCamera, setUseCamera] = useState(true);
    const [cameraActive, setCameraActive] = useState(false);
    const [cameraError, setCameraError] = useState(null);
    const [formError, setFormError] = useState(null);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const videoRef = useRef(null);
    const canvasRef = useRef(null);
    const fileInputRef = useRef(null);
    const streamRef = useRef(null);

    const startCamera = async () => {
        setCameraError(null);
        try {
            if (streamRef.current) {
                streamRef.current.getTracks().forEach(track => track.stop());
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
            setCameraError("Camera unavailable or permission denied. Please allow camera access or use photo upload.");
            setCameraActive(false);
        }
    };

    const stopCamera = () => {
        if (streamRef.current) {
            streamRef.current.getTracks().forEach(track => track.stop());
            streamRef.current = null;
        }
        setCameraActive(false);
    };

    useEffect(() => {
        if (step === 4 && useCamera && !preview) {
            startCamera();
        } else {
            stopCamera();
        }
        return () => stopCamera();
    }, [step, useCamera, preview]);

    const capturePhoto = () => {
        if (!videoRef.current || !canvasRef.current) return;
        const video = videoRef.current;
        const canvas = canvasRef.current;

        if (video.videoWidth === 0 || video.videoHeight === 0) {
            setCameraError("Camera feed not ready yet. Please wait a moment.");
            return;
        }

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        // Mirror horizontally to match selfie view
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        canvas.toBlob((blob) => {
            if (blob) {
                setPhotoBlob(blob);
                setPreview(URL.createObjectURL(blob));
                setFormError(null);
                stopCamera();
            }
        }, 'image/jpeg', 0.92);
    };

    const retakePhoto = () => {
        setPhotoBlob(null);
        setPreview(null);
        setFormError(null);
        if (useCamera) {
            startCamera();
        }
    };

    const handleImageUpload = (e) => {
        const file = e.target.files[0];
        if (file) {
            setPhotoBlob(file);
            setPreview(URL.createObjectURL(file));
            setFormError(null);
            stopCamera();
        }
    };

    const handleSubmit = async () => {
        setFormError(null);
        if (!photoBlob) {
            setFormError("Please capture a photo or upload an image first.");
            return;
        }

        setIsSubmitting(true);
        const formData = new FormData();
        formData.append('name', name);
        formData.append('relation', relation || 'Acquaintance');
        if (notes) formData.append('notes', notes);
        
        const filename = `${name.trim().replace(/\s+/g, '_') || 'person'}_face.jpg`;
        formData.append('file', photoBlob, filename);

        if (audioBlob) {
            const audioFilename = `${name.trim().replace(/\s+/g, '_') || 'person'}_voice.webm`;
            formData.append('audio_file', audioBlob, audioFilename);
        }

        try {
            await memoryService.rememberPerson({
                name: name.trim(),
                relation: relation.trim() || 'Acquaintance',
                notes: notes.trim(),
                imageBlob: photoBlob,
                audioBlob: audioBlob
            });
            setStep(5);
        } catch (e) {
            const detail = e.response?.data?.detail || e.message || "Enrollment failed";
            setFormError(detail);
        } finally {
            setIsSubmitting(false);
        }
    };

    const resetForm = () => {
        setStep(1);
        setName('');
        setRelation('');
        setNotes('');
        setPhotoBlob(null);
        setPreview(null);
        setAudioBlob(null);
        setFormError(null);
        setCameraError(null);
    };

    return (
        <div className="enroll-wrapper">
            <div className="progress-bar" style={{ width: `${(step / 5) * 100}%` }}></div>

            {step === 1 && (
                <div className="step-content">
                    <div className="step-number">01 <ArrowRight size={16} /> WHO IS IT?</div>
                    <h1 className="question">What is their name?</h1>
                    <p className="sub-text">We'll use this to identify and remember them.</p>
                    <input 
                        className="big-input" 
                        value={name} 
                        onChange={e => setName(e.target.value)} 
                        placeholder="e.g. Sarah Connor" 
                        autoFocus 
                        onKeyDown={e => { if (e.key === 'Enter' && name.trim()) setStep(2); }}
                    />
                    <button 
                        className="btn-next" 
                        disabled={!name.trim()} 
                        onClick={() => name.trim() && setStep(2)}
                    >
                        Next <ArrowRight size={18} />
                    </button>
                </div>
            )}

            {step === 2 && (
                <div className="step-content">
                    <div className="step-number">02 <ArrowRight size={16} /> RELATIONSHIP</div>
                    <h1 className="question">Who are they to the patient?</h1>
                    <p className="sub-text">Specify their role or family connection.</p>
                    <input 
                        className="big-input" 
                        value={relation} 
                        onChange={e => setRelation(e.target.value)} 
                        placeholder="e.g. Daughter, Brother, Neighbor, Doctor" 
                        autoFocus 
                        onKeyDown={e => { if (e.key === 'Enter') setStep(3); }}
                    />
                    <div className="step-btn-group">
                        <button className="btn-secondary" onClick={() => setStep(1)}>
                            <ArrowLeft size={16} /> Back
                        </button>
                        <button className="btn-next" onClick={() => setStep(3)}>
                            Next <ArrowRight size={18} />
                        </button>
                    </div>
                </div>
            )}

            {step === 3 && (
                <div className="step-content">
                    <div className="step-number">03 <ArrowRight size={16} /> CONTEXT</div>
                    <h1 className="question">Any important memories or key details?</h1>
                    <p className="sub-text">Helpful context the AI can use when reminding the patient.</p>
                    <textarea 
                        className="big-input textarea" 
                        value={notes} 
                        onChange={e => setNotes(e.target.value)} 
                        placeholder="e.g. Lives in Chicago, brings lilies every Sunday, loves gardening and old jazz music..." 
                    />
                    <div className="step-btn-group">
                        <button className="btn-secondary" onClick={() => setStep(2)}>
                            <ArrowLeft size={16} /> Back
                        </button>
                        <button className="btn-next" onClick={() => setStep(4)}>
                            Next <ArrowRight size={18} />
                        </button>
                    </div>
                </div>
            )}

            {step === 4 && (
                <div className="step-content">
                    <div className="step-number">04 <ArrowRight size={16} /> APPEARANCE & VOICE</div>
                    <h1 className="question">Capture a clear face photo</h1>
                    <p className="sub-text">Position their face clearly in view, or upload a photo.</p>

                    {formError && (
                        <div className="enroll-error-banner">
                            <AlertCircle size={18} />
                            <span>{formError}</span>
                        </div>
                    )}

                    {/* Mode selector */}
                    <div className="photo-mode-toggle">
                        <button 
                            type="button" 
                            className={`mode-btn ${useCamera ? 'active' : ''}`}
                            onClick={() => { setUseCamera(true); setFormError(null); }}
                        >
                            <Camera size={16} /> Live Camera
                        </button>
                        <button 
                            type="button" 
                            className={`mode-btn ${!useCamera ? 'active' : ''}`}
                            onClick={() => { setUseCamera(false); stopCamera(); setFormError(null); }}
                        >
                            <Upload size={16} /> Upload Photo
                        </button>
                    </div>

                    {/* Live Camera View */}
                    {useCamera ? (
                        <div className="camera-capture-container">
                            {!preview ? (
                                <div className="live-camera-box">
                                    <video ref={videoRef} autoPlay playsInline muted className="camera-video-feed" />
                                    <div className="face-oval-guide">
                                        <div className="face-guide-tag">Position Face Here</div>
                                    </div>
                                    {cameraError && (
                                        <div className="camera-fallback-msg">
                                            <AlertCircle size={20} />
                                            <span>{cameraError}</span>
                                        </div>
                                    )}
                                    <canvas ref={canvasRef} style={{ display: 'none' }} />
                                    <div className="camera-actions-bar">
                                        <button 
                                            type="button" 
                                            className="btn-capture" 
                                            onClick={capturePhoto}
                                            disabled={!cameraActive}
                                        >
                                            <Camera size={20} /> Capture Face Photo
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="captured-preview-box">
                                    <img src={preview} className="preview-img" alt="Captured Face" />
                                    <div className="preview-badge">
                                        <Check size={16} /> Photo Captured
                                    </div>
                                    <button type="button" className="btn-retake" onClick={retakePhoto}>
                                        <RefreshCw size={16} /> Retake Photo
                                    </button>
                                </div>
                            )}
                        </div>
                    ) : (
                        /* File Upload View */
                        <div className="file-upload-container">
                            {!preview ? (
                                <div className="upload-box" onClick={() => fileInputRef.current && fileInputRef.current.click()}>
                                    <UploadCloud size={48} className="upload-icon" />
                                    <p className="upload-title">Click to browse or drop an image</p>
                                    <p className="upload-sub">Supports JPG, PNG, WEBP</p>
                                </div>
                            ) : (
                                <div className="captured-preview-box">
                                    <img src={preview} className="preview-img" alt="Uploaded Preview" />
                                    <button type="button" className="btn-retake" onClick={retakePhoto}>
                                        <RefreshCw size={16} /> Choose Another
                                    </button>
                                </div>
                            )}
                            <input 
                                type="file" 
                                ref={fileInputRef} 
                                hidden 
                                accept="image/*" 
                                onChange={handleImageUpload} 
                            />
                        </div>
                    )}

                    {/* Voice Sample (Optional) */}
                    <div className="voice-opt-section">
                        <label className="section-label">Voice Sample (Optional)</label>
                        <AudioRecorder onRecordingComplete={(blob) => setAudioBlob(blob)} />
                    </div>

                    <div className="step-btn-group" style={{ marginTop: '30px' }}>
                        <button className="btn-secondary" onClick={() => setStep(3)}>
                            <ArrowLeft size={16} /> Back
                        </button>
                        <button 
                            className="btn-submit" 
                            disabled={!photoBlob || isSubmitting}
                            onClick={handleSubmit}
                        >
                            {isSubmitting ? (
                                <>
                                    <RefreshCw className="spin" size={20} /> Enrolling {name}...
                                </>
                            ) : (
                                <>
                                    <Check size={20} /> Finish Enrollment
                                </>
                            )}
                        </button>
                    </div>
                </div>
            )}

            {step === 5 && (
                <div className="success-screen">
                    <CheckCircle size={80} color="#10b981" className="mb-4 animate-bounce" />
                    <h1>Enrolled Successfully!</h1>
                    <p className="sub-text">The patient and assistant will now recognize <strong>{name}</strong>.</p>
                    {preview && (
                        <div className="enrolled-thumbnail-box">
                            <img src={preview} alt={name} className="enrolled-avatar" />
                            <span className="enrolled-tag">{relation || 'Person'}</span>
                        </div>
                    )}
                    <button className="btn-next" onClick={resetForm}>
                        Enroll Another Person
                    </button>
                </div>
            )}
        </div>
    );
};

const AnalyticsView = () => {
    const [stats, setStats] = useState(null);

    useEffect(() => {
        const fetchStats = async () => {
            try {
                const data = await quizService.getQuizStats();
                setStats(data);
            } catch (e) {
                console.error("Failed to fetch stats", e);
            }
        };
        fetchStats();
    }, []);

    if (!stats) return <div>Loading Analytics...</div>;

    return (
        <div className="analytics-container">
            <div className="stats-header">
                <div className="stat-card">
                    <h3>Average Accuracy</h3>
                    <div className="stat-value">{(stats.average_score * 100).toFixed(0)}%</div>
                </div>
                <div className="stat-card">
                    <h3>Quizzes Taken</h3>
                    <div className="stat-value">{stats.total_quizzes}</div>
                </div>
            </div>

            <div className="chart-wrapper">
                <h3>Memory Recall Trend</h3>
                <div style={{ height: 300 }}>
                    <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={stats.history}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                            <XAxis dataKey="date" stroke="#94a3b8" />
                            <YAxis stroke="#94a3b8" />
                            <RechartsTooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none' }} />
                            <Line type="monotone" dataKey="score" stroke="#8b5cf6" strokeWidth={3} dot={{ r: 4 }} />
                        </LineChart>
                    </ResponsiveContainer>
                </div>
            </div>

            <div className="recent-activity">
                <h3>Recent Activity</h3>
                {stats.history.map((item, idx) => (
                    <div key={idx} className="activity-item">
                        <span>{item.date}</span>
                        <span>{item.type} Quiz</span>
                        <span className={`score-badge ${item.score > 0.8 ? 'high' : item.score > 0.5 ? 'med' : 'low'}`}>
                            {(item.score * 100).toFixed(0)}%
                        </span>
                    </div>
                ))}
            </div>
        </div>
    );
};

const TaskTrackerView = () => {
    const [tasks, setTasks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [generating, setGenerating] = useState(false);

    const fetchTasks = async () => {
        try {
            const data = await taskService.getTasks();
            setTasks(data);
        } catch (error) {
            console.error("Failed to fetch tasks", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchTasks();
    }, []);

    const handleGenerate = async () => {
        setGenerating(true);
        try {
            await taskService.generateTasks();
            fetchTasks();
        } catch (e) {
            alert("Failed to generate tasks: " + e.message);
        } finally {
            setGenerating(false);
        }
    };

    const toggleStatus = async (task) => {
        const newStatus = task.status === 'pending' ? 'done' : 'pending';
        // Optimistic update
        setTasks(prev => prev.map(t => t._id === task._id ? { ...t, status: newStatus } : t));
        try {
            await taskService.updateTaskStatus(task._id, newStatus);
        } catch (e) {
            console.error("Failed to update task", e);
            fetchTasks(); // Revert on error
        }
    };

    const deleteTask = async (id) => {
        if (!confirm("Delete this task?")) return;
        setTasks(prev => prev.filter(t => t._id !== id));
        try {
            await taskService.deleteTask(id);
        } catch (e) {
            console.error(e);
            fetchTasks();
        }
    };

    if (loading) return <div className="flex-center">Loading Tasks...</div>;

    return (
        <div className="tasks-container">
            <div className="tasks-header">
                <h2>Suggested Caregiver Tasks</h2>
                <button className="btn-generate" onClick={handleGenerate} disabled={generating}>
                    {generating ? <RefreshCw className="spin" size={20} /> : <RefreshCw size={20} />}
                    {generating ? 'Analyzing Chat...' : 'Analyze Chat'}
                </button>
            </div>

            {tasks.length === 0 ? (
                <div className="empty-state">
                    <p>No tasks found. Click "Analyze Chat" to find insights from recent conversations.</p>
                </div>
            ) : (
                <ul className="task-list">
                    {tasks.map(task => (
                        <li key={task._id} className={`task-item ${task.status}`}>
                            <div className="task-left" onClick={() => toggleStatus(task)}>
                                {task.status === 'done' ? <CheckCircle className="check-icon done" /> : <Circle className="check-icon" />}
                                <div>
                                    <span className="task-desc">{task.description}</span>
                                    <span className={`task-tag ${task.category}`}>{task.category}</span>
                                </div>
                            </div>
                            <button className="btn-del" onClick={() => deleteTask(task._id)}><Trash2 size={18} /></button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

const DASHBOARD_TABS = [
    { id: 'enroll', label: 'Enrollment', Icon: UserPlus },
    { id: 'reminders', label: 'Reminders', Icon: Bell },
    { id: 'tasks', label: 'Tasks', Icon: List },
    { id: 'analytics', label: 'Analytics', Icon: Activity },
    { id: 'circle', label: 'Care Circle', Icon: Users },
];

const CaregiverDashboard = ({ onSwitchToPatient }) => {
    const [activeTab, setActiveTab] = useState('enroll'); // one of DASHBOARD_TABS ids

    return (
        <div className="dashboard-container">
            <div className="tabs">
                {onSwitchToPatient && (
                    <button className="tab btn-patient-mode" onClick={onSwitchToPatient} title="Switch back to patient mode">
                        <ArrowLeft size={18} />
                        Patient View
                    </button>
                )}
                {DASHBOARD_TABS.map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        className={`tab ${activeTab === tab.id ? 'active' : ''}`}
                        onClick={() => setActiveTab(tab.id)}
                        aria-pressed={activeTab === tab.id}
                    >
                        <tab.Icon size={20} aria-hidden="true" />
                        {tab.label}
                    </button>
                ))}
            </div>

            <div className="dashboard-content">
                {activeTab === 'enroll' && <EnrollmentView />}
                {activeTab === 'reminders' && <RemindersPanel />}
                {activeTab === 'tasks' && <TaskTrackerView />}
                {activeTab === 'analytics' && <AnalyticsView />}
                {activeTab === 'circle' && <CareCirclePanel />}
            </div>

            <style>{`
                .dashboard-container {
                    min-height: 100%;
                    width: 100%;
                    background: #0f172a;
                    color: white;
                    font-family: 'Inter', system-ui, sans-serif;
                    padding-top: 24px;
                    padding-bottom: 60px;
                    box-sizing: border-box;
                }
                .tabs {
                    display: flex;
                    justify-content: center;
                    gap: 16px;
                    margin-bottom: 40px;
                    flex-wrap: wrap;
                }
                .tab {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    padding: 10px 20px;
                    background: rgba(30, 41, 59, 0.5);
                    border-radius: 20px;
                    cursor: pointer;
                    color: #94a3b8;
                    transition: 0.2s;
                    border: 1px solid transparent;
                    font: inherit;
                    font-size: 0.95rem;
                }
                .tab:hover { background: rgba(30, 41, 59, 0.8); color: white; }
                .tab:focus-visible { outline: 3px solid #fbbf77; outline-offset: 2px; }
                .tab.active {
                    background: #8b5cf6;
                    color: white;
                    box-shadow: 0 4px 12px rgba(139, 92, 246, 0.3);
                }
                .btn-patient-mode {
                    background: rgba(15, 23, 42, 0.8);
                    border-color: #334155;
                    color: #cbd5e1;
                }
                .btn-patient-mode:hover {
                    background: #1e293b;
                    color: #a78bfa;
                    border-color: #8b5cf6;
                }

                .enroll-wrapper {
                    display: flex;
                    justify-content: center;
                    max-width: 800px;
                    margin: 0 auto;
                    position: relative;
                    padding: 20px;
                }
                
                /* Analytics Styles */
                .analytics-container {
                    max-width: 900px;
                    margin: 0 auto;
                    padding: 20px;
                }
                .stats-header {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 20px;
                    margin-bottom: 30px;
                }
                .stat-card {
                    background: rgba(30, 41, 59, 0.5);
                    padding: 20px;
                    border-radius: 16px;
                    border: 1px solid #334155;
                    text-align: center;
                }
                .stat-card h3 { color: #94a3b8; margin: 0 0 10px; font-size: 0.9rem; text-transform: uppercase; letter-spacing: 1px; }
                .stat-value { font-size: 3rem; font-weight: bold; color: white; }
                
                .chart-wrapper {
                    background: rgba(30, 41, 59, 0.5);
                    padding: 30px;
                    border-radius: 24px;
                    border: 1px solid #334155;
                    margin-bottom: 30px;
                }
                .chart-wrapper h3 { margin-top: 0; margin-bottom: 20px; }

                .recent-activity h3 { border-bottom: 1px solid #334155; padding-bottom: 10px; margin-bottom: 15px; }
                .activity-item {
                    display: flex;
                    justify-content: space-between;
                    padding: 15px 0;
                    border-bottom: 1px solid rgba(255,255,255,0.05);
                }
                .score-badge { padding: 4px 12px; border-radius: 12px; font-weight: bold; font-size: 0.9rem; }
                .score-badge.high { background: rgba(16, 185, 129, 0.2); color: #10b981; }
                .score-badge.med { background: rgba(245, 158, 11, 0.2); color: #f59e0b; }
                .score-badge.low { background: rgba(239, 68, 68, 0.2); color: #ef4444; }

                .empty-state { text-align: center; padding: 50px; color: #94a3b8; }

                /* ENROLLMENT STYLES */
                .step-content {
                    width: 100%;
                    max-width: 650px;
                }
                .progress-bar { position: absolute; top: 0; left: 0; height: 4px; background: #8b5cf6; transition: width 0.5s ease; border-radius: 2px; }
                .step-number { font-size: 1.1rem; color: #8b5cf6; margin-bottom: 10px; display: flex; align-items: center; gap: 8px; font-weight: 600; letter-spacing: 1px; }
                .question { font-size: 2.2rem; margin-bottom: 12px; font-weight: 400; line-height: 1.25; }
                .sub-text { font-size: 1.1rem; color: #94a3b8; margin-bottom: 30px; }
                .big-input { width: 100%; background: transparent; border: none; border-bottom: 2px solid rgba(255,255,255,0.2); color: #a78bfa; font-size: 1.8rem; padding: 10px 0; outline: none; margin-bottom: 30px; }
                .big-input:focus { border-color: #8b5cf6; }
                .textarea { height: 110px; resize: none; font-size: 1.25rem; line-height: 1.5; }
                
                .step-btn-group {
                    display: flex;
                    align-items: center;
                    gap: 15px;
                }
                .btn-next { background: #8b5cf6; color: white; border: none; padding: 12px 28px; border-radius: 8px; font-size: 1.1rem; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 10px; transition: 0.2s; }
                .btn-next:hover:not(:disabled) { background: #7c3aed; transform: translateY(-1px); }
                .btn-next:disabled { opacity: 0.5; cursor: not-allowed; }
                
                .btn-secondary { background: rgba(51, 65, 85, 0.6); color: #cbd5e1; border: 1px solid #475569; padding: 12px 20px; border-radius: 8px; font-size: 1.05rem; font-weight: 500; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; transition: 0.2s; }
                .btn-secondary:hover { background: #334155; color: white; }

                .photo-mode-toggle {
                    display: inline-flex;
                    background: rgba(30, 41, 59, 0.8);
                    padding: 4px;
                    border-radius: 12px;
                    border: 1px solid #334155;
                    margin-bottom: 20px;
                    gap: 6px;
                }
                .mode-btn {
                    display: inline-flex;
                    align-items: center;
                    gap: 8px;
                    padding: 8px 18px;
                    border-radius: 8px;
                    border: none;
                    background: transparent;
                    color: #94a3b8;
                    font-size: 0.95rem;
                    font-weight: 500;
                    cursor: pointer;
                    transition: 0.2s;
                }
                .mode-btn:hover { color: white; }
                .mode-btn.active {
                    background: #8b5cf6;
                    color: white;
                    box-shadow: 0 2px 8px rgba(139, 92, 246, 0.3);
                }

                .camera-capture-container, .file-upload-container {
                    margin-bottom: 25px;
                }

                .live-camera-box {
                    position: relative;
                    width: 100%;
                    max-width: 520px;
                    aspect-ratio: 4/3;
                    background: #020617;
                    border-radius: 16px;
                    overflow: hidden;
                    border: 2px solid #334155;
                    box-shadow: 0 12px 30px rgba(0,0,0,0.5);
                }
                .camera-video-feed {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                    transform: scaleX(-1);
                }
                .face-oval-guide {
                    position: absolute;
                    top: 50%;
                    left: 50%;
                    transform: translate(-50%, -55%);
                    width: 190px;
                    height: 250px;
                    border: 2px dashed rgba(167, 139, 250, 0.7);
                    border-radius: 50%;
                    pointer-events: none;
                    box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.25);
                    display: flex;
                    align-items: flex-end;
                    justify-content: center;
                    padding-bottom: 12px;
                }
                .face-guide-tag {
                    font-size: 0.75rem;
                    text-transform: uppercase;
                    letter-spacing: 1px;
                    background: rgba(139, 92, 246, 0.8);
                    color: white;
                    padding: 3px 10px;
                    border-radius: 10px;
                    font-weight: 600;
                }
                .camera-actions-bar {
                    position: absolute;
                    bottom: 15px;
                    left: 0;
                    right: 0;
                    display: flex;
                    justify-content: center;
                    padding: 0 20px;
                }
                .btn-capture {
                    display: inline-flex;
                    align-items: center;
                    gap: 10px;
                    background: #8b5cf6;
                    color: white;
                    border: none;
                    padding: 12px 28px;
                    border-radius: 30px;
                    font-size: 1.05rem;
                    font-weight: 600;
                    cursor: pointer;
                    box-shadow: 0 4px 15px rgba(139, 92, 246, 0.4);
                    transition: 0.2s;
                }
                .btn-capture:hover:not(:disabled) {
                    background: #7c3aed;
                    transform: scale(1.03);
                }
                .btn-capture:disabled {
                    opacity: 0.6;
                    cursor: not-allowed;
                }

                .camera-fallback-msg {
                    position: absolute;
                    inset: 0;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    padding: 20px;
                    text-align: center;
                    background: rgba(15, 23, 42, 0.9);
                    color: #f87171;
                    gap: 10px;
                }

                .captured-preview-box {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 15px;
                    background: rgba(30, 41, 59, 0.4);
                    padding: 20px;
                    border-radius: 16px;
                    border: 1px solid #334155;
                    max-width: 520px;
                }
                .preview-img {
                    max-height: 280px;
                    max-width: 100%;
                    border-radius: 12px;
                    border: 2px solid #8b5cf6;
                    box-shadow: 0 8px 24px rgba(0,0,0,0.4);
                    object-fit: cover;
                }
                .preview-badge {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    background: rgba(16, 185, 129, 0.2);
                    color: #10b981;
                    font-size: 0.85rem;
                    font-weight: 600;
                    padding: 4px 12px;
                    border-radius: 20px;
                    border: 1px solid rgba(16, 185, 129, 0.3);
                }
                .btn-retake {
                    display: inline-flex;
                    align-items: center;
                    gap: 8px;
                    background: rgba(51, 65, 85, 0.8);
                    color: #cbd5e1;
                    border: 1px solid #475569;
                    padding: 8px 18px;
                    border-radius: 20px;
                    font-size: 0.95rem;
                    cursor: pointer;
                    transition: 0.2s;
                }
                .btn-retake:hover { background: #334155; color: white; }

                .upload-box {
                    border: 2px dashed #475569;
                    border-radius: 16px;
                    padding: 40px 20px;
                    text-align: center;
                    cursor: pointer;
                    background: rgba(30, 41, 59, 0.3);
                    transition: 0.2s;
                    max-width: 520px;
                }
                .upload-box:hover {
                    border-color: #8b5cf6;
                    background: rgba(139, 92, 246, 0.05);
                }
                .upload-icon { color: #8b5cf6; margin: 0 auto 12px; }
                .upload-title { font-size: 1.1rem; color: #f1f5f9; font-weight: 500; margin: 0 0 6px; }
                .upload-sub { font-size: 0.85rem; color: #64748b; margin: 0; }

                .voice-opt-section {
                    margin-top: 20px;
                    padding-top: 20px;
                    border-top: 1px solid rgba(255, 255, 255, 0.08);
                    max-width: 520px;
                }
                .section-label {
                    display: block;
                    font-size: 0.9rem;
                    color: #94a3b8;
                    text-transform: uppercase;
                    letter-spacing: 0.5px;
                    font-weight: 600;
                    margin-bottom: 12px;
                }

                .enroll-error-banner {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    background: rgba(239, 68, 68, 0.15);
                    border: 1px solid rgba(239, 68, 68, 0.4);
                    color: #fca5a5;
                    padding: 12px 16px;
                    border-radius: 10px;
                    font-size: 0.95rem;
                    margin-bottom: 20px;
                    max-width: 520px;
                }

                .btn-submit {
                    background: #10b981;
                    color: white;
                    border: none;
                    padding: 14px 36px;
                    border-radius: 30px;
                    font-size: 1.2rem;
                    font-weight: bold;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    gap: 10px;
                    box-shadow: 0 4px 15px rgba(16, 185, 129, 0.3);
                    transition: 0.2s;
                }
                .btn-submit:hover:not(:disabled) {
                    background: #059669;
                    transform: translateY(-1px);
                }
                .btn-submit:disabled {
                    opacity: 0.5;
                    cursor: not-allowed;
                }

                .success-screen {
                    min-height: 50vh;
                    display: flex;
                    flex-direction: column;
                    justify-content: center;
                    align-items: center;
                    text-align: center;
                    padding: 30px;
                }
                .success-screen h1 { font-size: 2.8rem; color: #10b981; margin: 15px 0 10px; font-weight: 600; }
                .enrolled-thumbnail-box {
                    position: relative;
                    margin: 25px 0 35px;
                }
                .enrolled-avatar {
                    width: 120px;
                    height: 120px;
                    border-radius: 50%;
                    object-fit: cover;
                    border: 4px solid #10b981;
                    box-shadow: 0 8px 24px rgba(16, 185, 129, 0.3);
                }
                .enrolled-tag {
                    position: absolute;
                    bottom: -8px;
                    left: 50%;
                    transform: translateX(-50%);
                    background: #1e293b;
                    color: #a78bfa;
                    font-size: 0.8rem;
                    padding: 2px 10px;
                    border-radius: 12px;
                    border: 1px solid #475569;
                    white-space: nowrap;
                    font-weight: 600;
                }

                /* TASKS STYLES */
                .tasks-container { max-width: 800px; margin: 0 auto; padding: 20px; }
                .tasks-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 30px; }
                .btn-generate { background: #3b82f6; color: white; border: none; padding: 10px 20px; border-radius: 8px; display: flex; align-items: center; gap: 10px; cursor: pointer; }
                .btn-generate:hover { background: #2563eb; }
                .spin { animation: spin 1s linear infinite; }
                @keyframes spin { 100% { transform: rotate(360deg); } }

                .task-list { list-style: none; padding: 0; }
                .task-item { display: flex; justify-content: space-between; align-items: center; background: rgba(30, 41, 59, 0.5); padding: 15px 20px; margin-bottom: 10px; border-radius: 12px; transition: 0.2s; border: 1px solid transparent; }
                .task-item:hover { border-color: #475569; }
                .task-item.done { opacity: 0.5; }
                .task-item.done .task-desc { text-decoration: line-through; }
                
                .task-left { display: flex; align-items: center; gap: 15px; cursor: pointer; flex: 1; }
                .check-icon { color: #64748b; }
                .check-icon.done { color: #10b981; }
                
                .task-tag { font-size: 0.75rem; padding: 2px 8px; border-radius: 4px; margin-left: 10px; text-transform: uppercase; letter-spacing: 0.5px; }
                .task-tag.health { background: rgba(239, 68, 68, 0.2); color: #ef4444; }
                .task-tag.social { background: rgba(139, 92, 246, 0.2); color: #8b5cf6; }
                .task-tag.logistics { background: rgba(59, 130, 246, 0.2); color: #3b82f6; }
                
                .btn-del { background: transparent; border: none; color: #ef4444; opacity: 0.5; cursor: pointer; padding: 5px; }
                .btn-del:hover { opacity: 1; background: rgba(239, 68, 68, 0.1); border-radius: 4px; }

                @media (max-width: 640px) {
                    .dashboard-container {
                        padding-top: 14px;
                        padding-bottom: 80px;
                    }
                    .tabs {
                        gap: 8px;
                        margin-bottom: 20px;
                        padding: 0 12px;
                        overflow-x: auto;
                        justify-content: flex-start;
                        flex-wrap: nowrap;
                        scrollbar-width: none;
                        -webkit-overflow-scrolling: touch;
                    }
                    .tab {
                        padding: 8px 14px;
                        font-size: 0.82rem;
                        white-space: nowrap;
                        flex-shrink: 0;
                    }
                    .stats-header {
                        grid-template-columns: 1fr;
                        gap: 12px;
                    }
                    .stat-value {
                        font-size: 2.2rem;
                    }
                    .enroll-wrapper, .analytics-container, .tasks-container {
                        padding: 12px;
                    }
                    .step-btn-group {
                        flex-direction: column;
                        gap: 12px;
                    }
                    .step-btn-group button {
                        width: 100%;
                        justify-content: center;
                    }
                }
            `}</style>
        </div>
    );
};

export default CaregiverDashboard;
