import React, { useState, useEffect, useRef } from 'react';
import AudioRecorder from './AudioRecorder';
import { UserPlus, PackagePlus, Save, X, Mic, Image as ImageIcon, Camera, RefreshCw, Upload, Check, AlertCircle } from 'lucide-react';

function EnrollmentForm({ type = 'person', onCancel, onSave }) {
    const [name, setName] = useState("");
    const [relation, setRelation] = useState("Acquaintance");
    const [age, setAge] = useState("");
    const [notes, setNotes] = useState("");
    const [audioBlob, setAudioBlob] = useState(null);
    const [photoBlob, setPhotoBlob] = useState(null);
    const [photoPreview, setPhotoPreview] = useState(null);
    const [useCamera, setUseCamera] = useState(true);
    const [cameraError, setCameraError] = useState(null);
    const [formError, setFormError] = useState(null);
    const [avatarUrl, setAvatarUrl] = useState(null);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const videoRef = useRef(null);
    const canvasRef = useRef(null);
    const fileInputRef = useRef(null);
    const streamRef = useRef(null);

    const isPerson = type === 'person';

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

        } catch (err) {
            console.error("Camera access error:", err);
            setCameraError("Camera unavailable or permission denied. Please allow camera access or upload a photo.");
    
        }
    };

    const stopCamera = () => {
        if (streamRef.current) {
            streamRef.current.getTracks().forEach(track => track.stop());
            streamRef.current = null;
        }

    };

    useEffect(() => {
        if (useCamera && !photoPreview) {
            startCamera();
        }
        return () => stopCamera();
    }, [useCamera, photoPreview]);

    const capturePhoto = () => {
        if (!videoRef.current || !canvasRef.current) return;
        const video = videoRef.current;
        const canvas = canvasRef.current;

        if (video.videoWidth === 0 || video.videoHeight === 0) {
            setCameraError("Camera video is not ready yet. Please wait a moment.");
            return;
        }

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        // Mirror the capture horizontally to match the mirrored selfie view
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        canvas.toBlob((blob) => {
            if (blob) {
                setPhotoBlob(blob);
                setPhotoPreview(URL.createObjectURL(blob));
                setFormError(null);
                stopCamera();
            }
        }, 'image/jpeg', 0.92);
    };

    const retakePhoto = () => {
        setPhotoBlob(null);
        setPhotoPreview(null);
        setFormError(null);
        if (useCamera) {
            startCamera();
        }
    };

    const handleFileSelect = (e) => {
        const file = e.target.files[0];
        if (file) {
            setPhotoBlob(file);
            setPhotoPreview(URL.createObjectURL(file));
            setFormError(null);
            stopCamera();
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setFormError(null);

        if (!photoBlob) {
            setFormError("Please capture a live photo or upload an image of the person first.");
            return;
        }

        setIsSubmitting(true);
        try {
            const result = await onSave({
                name,
                relation,
                age,
                notes,
                audioBlob,
                imageBlob: photoBlob,
                type
            });
            if (result && result.avatar_url) {
                setAvatarUrl(result.avatar_url);
            }
        } catch (err) {
            setFormError(err.response?.data?.detail || err.message || "Failed to enroll. Please try again.");
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="enrollment-container">
            <div className="enrollment-header">
                <div className="flex items-center gap-3">
                    <div className={`p-2 rounded-lg ${isPerson ? 'bg-purple-500/20 text-purple-400' : 'bg-orange-500/20 text-orange-400'}`}>
                        {isPerson ? <UserPlus size={24} /> : <PackagePlus size={24} />}
                    </div>
                    <div>
                        <h3 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-400">
                            {avatarUrl ? "Enrollment Complete" : (isPerson ? "New Person" : "New Object")}
                        </h3>
                        <p className="text-xs text-slate-500 uppercase tracking-wider font-semibold">
                            {isPerson ? "Social Memory" : "Personal Belonging"}
                        </p>
                    </div>
                </div>
                <button onClick={onCancel} className="close-btn"><X size={20} /></button>
            </div>

            {!avatarUrl ? (
                <form onSubmit={handleSubmit} className="enroll-form space-y-5">
                    {/* Name Field */}
                    <div className="form-group">
                        <label className="text-sm font-medium text-slate-400 mb-1 block">
                            {isPerson ? "Who is this?" : "What is this object?"}
                        </label>
                        <input
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            required
                            className="w-full bg-slate-800/50 border border-slate-700 rounded-xl p-3 text-white focus:ring-2 focus:ring-purple-500/50 outline-none transition-all placeholder:text-slate-600"
                            placeholder={isPerson ? "e.g. Aunt May" : "e.g. Medicine Box"}
                        />
                    </div>

                    {/* Person Specific Fields */}
                    {isPerson && (
                        <div className="grid grid-cols-2 gap-4">
                            <div className="form-group">
                                <label className="text-sm font-medium text-slate-400 mb-1 block">Relation</label>
                                <select
                                    value={relation}
                                    onChange={(e) => setRelation(e.target.value)}
                                    className="w-full bg-slate-800/50 border border-slate-700 rounded-xl p-3 text-white focus:ring-2 focus:ring-purple-500/50 outline-none appearance-none"
                                >
                                    <option>Family</option>
                                    <option>Friend</option>
                                    <option>Caregiver</option>
                                    <option>Doctor</option>
                                    <option>Acquaintance</option>
                                    <option>Other</option>
                                </select>
                            </div>
                            <div className="form-group">
                                <label className="text-sm font-medium text-slate-400 mb-1 block">Age (Opt)</label>
                                <input
                                    type="number"
                                    value={age}
                                    onChange={(e) => setAge(e.target.value)}
                                    className="w-full bg-slate-800/50 border border-slate-700 rounded-xl p-3 text-white focus:ring-2 focus:ring-purple-500/50 outline-none"
                                    placeholder="e.g. 64"
                                />
                            </div>
                        </div>
                    )}

                    {/* Live Camera Face Capture Section */}
                    <div className="bg-slate-800/30 border border-slate-700/50 p-4 rounded-xl space-y-3">
                        <div className="flex items-center justify-between">
                            <label className="text-sm font-medium text-purple-300 flex items-center gap-2">
                                <Camera size={16} /> {isPerson ? "Live Camera Face Capture" : "Live Object Capture"}
                                <span className="text-xs text-rose-400 font-semibold">*Required</span>
                            </label>
                            
                            {/* Toggle between Live Camera and File Upload */}
                            <div className="flex items-center gap-1 bg-slate-800/80 p-1 rounded-lg border border-slate-700/60">
                                <button
                                    type="button"
                                    onClick={() => { setUseCamera(true); if (!photoPreview) startCamera(); }}
                                    className={`text-xs px-2.5 py-1 rounded-md font-medium transition-colors ${
                                        useCamera ? 'bg-purple-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                                    }`}
                                >
                                    Live Camera
                                </button>
                                <button
                                    type="button"
                                    onClick={() => { setUseCamera(false); stopCamera(); }}
                                    className={`text-xs px-2.5 py-1 rounded-md font-medium transition-colors ${
                                        !useCamera ? 'bg-purple-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                                    }`}
                                >
                                    Upload Photo
                                </button>
                            </div>
                        </div>

                        {useCamera ? (
                            <div className="camera-box relative rounded-xl overflow-hidden bg-black/60 border border-slate-700/60 flex flex-col items-center justify-center min-h-[220px]">
                                {photoPreview ? (
                                    // Captured Photo Snapshot View
                                    <div className="relative w-full flex flex-col items-center p-3">
                                        <div className="relative">
                                            <img
                                                src={photoPreview}
                                                alt="Captured snapshot"
                                                className="w-48 h-48 rounded-xl object-cover border-2 border-emerald-500 shadow-xl"
                                            />
                                            <div className="absolute top-2 right-2 bg-emerald-500 text-white p-1 rounded-full shadow-md">
                                                <Check size={14} />
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-3 mt-3">
                                            <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20">
                                                <Check size={14} /> Photo Captured
                                            </span>
                                            <button
                                                type="button"
                                                onClick={retakePhoto}
                                                className="text-xs text-slate-300 hover:text-white bg-slate-700/80 hover:bg-slate-700 px-3 py-1 rounded-full flex items-center gap-1 transition-colors"
                                            >
                                                <RefreshCw size={12} /> Retake
                                            </button>
                                        </div>
                                    </div>
                                ) : cameraError ? (
                                    // Camera Error
                                    <div className="p-4 text-center max-w-xs">
                                        <AlertCircle size={28} className="text-rose-400 mx-auto mb-2" />
                                        <p className="text-xs text-rose-300 mb-3">{cameraError}</p>
                                        <div className="flex gap-2 justify-center">
                                            <button
                                                type="button"
                                                onClick={startCamera}
                                                className="text-xs bg-purple-600 hover:bg-purple-500 text-white px-3 py-1.5 rounded-lg font-medium"
                                            >
                                                Retry Camera
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => { setUseCamera(false); stopCamera(); }}
                                                className="text-xs bg-slate-700 hover:bg-slate-600 text-white px-3 py-1.5 rounded-lg font-medium"
                                            >
                                                Upload Instead
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    // Live Video Feed & Capture
                                    <div className="relative w-full flex flex-col items-center p-2">
                                        <div className="relative w-full max-w-[280px] aspect-[4/3] rounded-lg overflow-hidden bg-black shadow-inner">
                                            <video
                                                ref={videoRef}
                                                autoPlay
                                                playsInline
                                                muted
                                                className="w-full h-full object-cover transform scale-x-[-1]"
                                            />
                                            {/* Face Framing Overlay */}
                                            {isPerson && (
                                                <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                                                    <div className="w-28 h-36 border-2 border-dashed border-purple-400/60 rounded-full animate-pulse"></div>
                                                </div>
                                            )}
                                        </div>
                                        <canvas ref={canvasRef} style={{ display: 'none' }} />
                                        <button
                                            type="button"
                                            onClick={capturePhoto}
                                            className="mt-3 mb-1 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white px-5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 shadow-lg shadow-purple-500/20 active:scale-95 transition-all"
                                        >
                                            <Camera size={16} /> {isPerson ? "Capture Face Photo" : "Capture Object Photo"}
                                        </button>
                                    </div>
                                )}
                            </div>
                        ) : (
                            // File Upload Drop Area
                            <div
                                onClick={() => fileInputRef.current?.click()}
                                className="border-2 border-dashed border-slate-700 hover:border-purple-500/50 rounded-xl p-4 text-center cursor-pointer bg-slate-800/20 hover:bg-slate-800/40 transition-all flex flex-col items-center justify-center min-h-[160px]"
                            >
                                {photoPreview ? (
                                    <div className="flex flex-col items-center">
                                        <img src={photoPreview} alt="Uploaded preview" className="w-28 h-28 rounded-xl object-cover border border-purple-500 mb-2 shadow-md" />
                                        <p className="text-xs text-slate-300">Click to choose a different photo</p>
                                    </div>
                                ) : (
                                    <>
                                        <Upload size={28} className="text-purple-400 mb-2" />
                                        <p className="text-xs font-medium text-slate-300">Click to upload face photo</p>
                                        <p className="text-[10px] text-slate-500 mt-1">Supports JPG, PNG, WEBP</p>
                                    </>
                                )}
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={handleFileSelect}
                                />
                            </div>
                        )}

                        {formError && (
                            <div className="flex items-center gap-2 text-rose-400 text-xs bg-rose-500/10 border border-rose-500/20 p-2.5 rounded-lg">
                                <AlertCircle size={14} className="shrink-0" />
                                <span>{formError}</span>
                            </div>
                        )}
                    </div>

                    {/* Notes Field */}
                    <div className="form-group">
                        <label className="text-sm font-medium text-slate-400 mb-1 block">Memory Notes</label>
                        <textarea
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            className="w-full bg-slate-800/50 border border-slate-700 rounded-xl p-3 text-white focus:ring-2 focus:ring-purple-500/50 outline-none resize-none h-24 placeholder:text-slate-600"
                            placeholder={isPerson ? "Lives in New Jersey, likes knitting..." : "Usually kept on the dining table..."}
                        />
                    </div>

                    {/* Voice Sample (Person Only) */}
                    {isPerson && (
                        <div className="bg-slate-800/30 border border-slate-700/50 p-4 rounded-xl">
                            <label className="text-sm font-medium text-purple-300 mb-3 flex items-center gap-2">
                                <Mic size={16} /> Voice Verification Sample
                            </label>
                            <AudioRecorder onRecordingComplete={setAudioBlob} />
                        </div>
                    )}

                    {/* Footer Actions */}
                    <div className="pt-4 border-t border-white/5">
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className={`w-full py-4 rounded-xl font-bold text-white shadow-lg flex items-center justify-center gap-2 transition-transform active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed
                                ${isPerson
                                    ? 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:shadow-purple-500/25'
                                    : 'bg-gradient-to-r from-orange-500 to-red-500 hover:shadow-orange-500/25'
                                }`}
                        >
                            {isSubmitting ? (
                                <span className="animate-pulse">Creating Memory...</span>
                            ) : (
                                <>
                                    <Save size={20} />
                                    {isPerson ? "Save Person & Create Avatar" : "Save Object"}
                                </>
                            )}
                        </button>
                    </div>
                </form>
            ) : (
                <div className="avatar-result flex flex-col items-center justify-center h-[400px] animate-in fade-in zoom-in duration-300">
                    <div className="relative">
                        <div className="absolute inset-0 bg-green-500/20 blur-xl rounded-full"></div>
                        <img
                            src={avatarUrl}
                            alt="Generated Avatar"
                            className="w-48 h-48 rounded-full object-cover border-4 border-green-500 shadow-2xl relative z-10"
                        />
                        <div className="absolute -bottom-2 -right-2 bg-green-500 text-white p-2 rounded-full z-20 shadow-lg">
                            <ImageIcon size={20} />
                        </div>
                    </div>
                    <h4 className="text-2xl font-bold text-white mt-6 mb-2">Success!</h4>
                    <p className="text-slate-400 text-center mb-8 max-w-xs">
                        {isPerson
                            ? `${name} has been added to your social circle.`
                            : `${name} is now tracked in your inventory.`
                        }
                    </p>
                    <button onClick={onCancel} className="bg-slate-700 hover:bg-slate-600 text-white px-8 py-3 rounded-xl font-semibold transition-colors w-full">
                        Return to Chat
                    </button>
                </div>
            )}

            <style>{`
                .enrollment-container {
                    background: #0f172a; /* Slate 900 */
                    height: 100%;
                    padding: 24px;
                    display: flex;
                    flex-direction: column;
                }
                .close-btn { 
                    background: rgba(255,255,255,0.05); 
                    border: none; 
                    color: #94a3b8; 
                    cursor: pointer; 
                    padding: 8px;
                    border-radius: 50%;
                    transition: 0.2s;
                }
                .close-btn:hover { background: rgba(255,255,255,0.1); color: white; transform: rotate(90deg); }
                
                /* Custom Scrollbar for form if needed */
                .enrollment-container::-webkit-scrollbar { width: 4px; }
                .enrollment-container::-webkit-scrollbar-thumb { background: #334155; border-radius: 2px; }
            `}</style>
        </div>
    );
}

export default EnrollmentForm;
