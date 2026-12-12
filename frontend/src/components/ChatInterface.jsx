import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Send,
  Volume2,
  User,
  Package,
  UserPlus,
  PackagePlus,
  Sparkles,
  Camera,
  X,
  Plus,
  Mic,
  MicOff,
  Radio,
  Zap,
  Cpu,
  Eye,
} from 'lucide-react';
// eslint-disable-next-line no-unused-vars
import { motion, AnimatePresence } from 'framer-motion';
import CameraView from './CameraView';
import GpuTurboModal from './GpuTurboModal';
import { checkWebGPUAdapter } from '../services/smolvlmService';
import {
  createLiveSpeechSession,
  speakWithBrowserTTS,
  cancelSpeech,
  isSpeechRecognitionSupported,
  requestMicrophonePermission,
} from '../services/browserSpeech';
import {
  startSeamlessVoiceSession,
  stopSeamlessVoiceSession,
  preloadSpeechEngine,
} from '../services/seamlessVoiceService';
import {
  startWhisperRecording,
  stopWhisperRecordingAndTranscribe,
  stopWhisperRecording,
} from '../services/whisperSTT';
import { classifyWithCompromise, INTENTS } from '../services/nlpClassifier';

function ChatInterface({
  messages,
  onSendMessage,
  suggestions = [],
  onSuggestionClick,
  onPlayAudio,
  onCapture,
  onScanFace,
  onScanObject,
  onScanVlm,
  onEnroll,
  onEnrollObject,
  isTyping,
  typingStatus,
  captureTrigger,
  enrollType,
  isSpeaking = false,
}) {
  const [input, setInput] = useState('');
  const [showTools, setShowTools] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const [cameraMode, setCameraMode] = useState('person');
  const [isListening, setIsListening] = useState(false);
  const [isLiveMode, setIsLiveMode] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [liveStateStatus, setLiveStateStatus] = useState('idle');
  const [speechError, setSpeechError] = useState(null);
  const [speechEngine, setSpeechEngine] = useState('moonshine'); // 'moonshine' | 'whisper' | 'webspeech'
  const [audioVolume, setAudioVolume] = useState(0);
  const [whisperTranscribing, setWhisperTranscribing] = useState(false);
  const [activeDetections, setActiveDetections] = useState([]);
  const [showGpuModal, setShowGpuModal] = useState(false);
  const [hasGpuAdapter, setHasGpuAdapter] = useState(false);

  // Check WebGPU hardware adapter availability
  useEffect(() => {
    checkWebGPUAdapter().then((supported) => {
      setHasGpuAdapter(Boolean(supported));
    });
  }, []);

  const endRef = useRef(null);
  const containerRef = useRef(null);
  const recognitionRef = useRef(null);
  const liveSessionRef = useRef(null);
  const cameraRef = useRef(null);
  const isLiveModeRef = useRef(isLiveMode);
  isLiveModeRef.current = isLiveMode;

  // Preload In-Browser Moonshine STT & Silero VAD in background
  useEffect(() => {
    preloadSpeechEngine();
  }, []);

  const isVisualQuery = (text) => {
    if (!text) return false;
    const nlp = classifyWithCompromise(text);
    if (nlp.intent === INTENTS.SCENE_VLM || nlp.intent === INTENTS.IDENTIFY_PERSON) return true;
    const lower = text.toLowerCase();
    return (
      /see|look at|looking at|holding|in front of me|what is this|who is this|what('?s| is) (in front of me|this|that|around|here)|describe|can you see/i.test(
        lower
      )
    );
  };

  /**
   * Directly triggers camera snapshot and passes frame to Florence-2 for immediate visual perception
   */
  const triggerVisualPerception = async (queryText, targetMode = 'vlm') => {
    // 1. Post user question into chat immediately
    onSendMessage(queryText, { skipBackend: true });

    // 2. Ensure camera is open in visual perception mode
    setShowCamera(true);
    setCameraMode(targetMode);

    // 3. Wait for camera video element to be streaming, then snap frame
    let frameCaptured = false;
    for (let attempt = 0; attempt < 12; attempt++) {
      if (cameraRef.current?.isReady?.()) {
        try {
          await cameraRef.current.captureSnapshot({
            prompt: queryText,
            isVlm: targetMode === 'vlm',
            cameraMode: targetMode,
          });
          frameCaptured = true;
          break;
        } catch (capErr) {
          console.warn('Frame capture attempt retry:', capErr.message);
        }
      }
      await new Promise((r) => setTimeout(r, 200));
    }

    if (!frameCaptured) {
      console.warn('[VLM] Camera was not ready in time, falling back to backend query.');
      onSendMessage(queryText);
    }
  };

  const handleProcessedSpeech = (text) => {
    if (!text || !text.trim()) return;
    setLiveTranscript('');
    setLiveStateStatus('processing');

    const nlp = classifyWithCompromise(text);
    if (nlp.intent === INTENTS.SCENE_VLM || isVisualQuery(text)) {
      triggerVisualPerception(text.trim(), 'vlm');
      return;
    }
    if (nlp.intent === INTENTS.IDENTIFY_PERSON) {
      triggerVisualPerception(text.trim(), 'person');
      return;
    }

    let queryToSend = text;
    if (activeDetections && activeDetections.length > 0) {
      const visibleLabels = activeDetections.map((d) => d.class).join(', ');
      queryToSend = `${text} [I am holding/looking at: ${visibleLabels}]`;
    }

    onSendMessage(queryToSend);
  };

  // 1. Hands-Free Silero VAD + Moonshine AI Live Loop
  const startSeamlessLiveSession = async () => {
    setSpeechEngine('moonshine');
    setLiveStateStatus('listening');
    setSpeechError(null);

    try {
      await startSeamlessVoiceSession({
        onSpeechStart: () => {
          cancelSpeech();
          setLiveStateStatus('hearing');
        },
        onAudioLevel: (lvl) => setAudioVolume(lvl),
        onTranscribingState: (transcribing) => {
          setWhisperTranscribing(transcribing);
          if (transcribing) {
            setLiveStateStatus('processing');
          }
        },
        onSpeechEnd: (text) => {
          if (text && text.trim()) {
            setLiveTranscript(text.trim());
            handleProcessedSpeech(text.trim());
          }
          if (isLiveModeRef.current) {
            setLiveStateStatus('listening');
          }
        },
        onError: (err) => {
          console.error('[Live] Silero VAD + Moonshine error:', err);
          setSpeechError('Microphone error: ' + err.message);
          setLiveStateStatus('idle');
          setIsLiveMode(false);
        },
      });
    } catch (err) {
      console.error('Seamless live session error:', err);
      setSpeechError('Microphone error: ' + err.message);
      setLiveStateStatus('idle');
      setIsLiveMode(false);
    }
  };

  // Legacy Whisper Live Loop (Fallback)
  const startWhisperLiveSession = async () => {
    setSpeechEngine('whisper');
    setLiveStateStatus('listening');
    setSpeechError(null);

    try {
      await startWhisperRecording({
        onAudioLevel: (lvl) => setAudioVolume(lvl),
        onSpeechDetected: () => {
          cancelSpeech();
          setLiveStateStatus('hearing');
        },
        onSilence: async () => {
          setLiveStateStatus('processing');
          setWhisperTranscribing(true);
          try {
            const res = await stopWhisperRecordingAndTranscribe();
            if (res?.text && res.text.trim()) {
              setLiveTranscript(res.text.trim());
              handleProcessedSpeech(res.text.trim());
            }
          } catch (e) {
            console.warn('Whisper transcription error:', e);
          } finally {
            setWhisperTranscribing(false);
            if (isLiveModeRef.current) {
              startWhisperLiveSession();
            } else {
              setLiveStateStatus('idle');
            }
          }
        },
        silenceThresholdMs: 1400,
      });
    } catch (err) {
      console.error('Whisper live session error:', err);
      setSpeechError('Microphone error: ' + err.message);
      setLiveStateStatus('idle');
      setIsLiveMode(false);
    }
  };

  // 2. Hands-Free Continuous Speech Session
  useEffect(() => {
    if (!isLiveMode) {
      if (liveSessionRef.current) {
        liveSessionRef.current.stop();
        liveSessionRef.current = null;
      }
      stopSeamlessVoiceSession();
      stopWhisperRecording();
      setLiveTranscript('');
      setLiveStateStatus('idle');
      setAudioVolume(0);
      return;
    }

    // Default to In-Browser Silero VAD + Moonshine
    if (speechEngine === 'moonshine') {
      startSeamlessLiveSession();
      return;
    }

    if (speechEngine === 'whisper') {
      startWhisperLiveSession();
      return;
    }

    const session = createLiveSpeechSession({
      onUserSpeakingStart: () => {
        cancelSpeech();
        setLiveStateStatus('hearing');
        setSpeechError(null);
      },
      onInterimTranscript: (text) => {
        setLiveTranscript(text);
        setLiveStateStatus('hearing');
      },
      onFinalTranscript: (text) => {
        handleProcessedSpeech(text);
      },
      onStateChange: ({ isListening: listening }) => {
        if (!listening && isLiveMode && speechEngine !== 'whisper' && speechEngine !== 'moonshine') {
          setLiveStateStatus('waiting');
        }
      },
      onError: (errInfo) => {
        console.warn('Live session error:', errInfo);
        // Automatic Fallback on service-not-allowed
        if (errInfo?.fallbackToWhisper || errInfo?.error === 'service-not-allowed') {
          console.log('[STT] service-not-allowed detected. Falling back to Silero VAD + Moonshine AI...');
          setSpeechEngine('moonshine');
          setSpeechError(null);
          startSeamlessLiveSession();
          return;
        }
        const msg = typeof errInfo === 'object' && errInfo.message ? errInfo.message : 'Speech error occurred.';
        setSpeechError(msg);
      },
      silenceTimeoutMs: 1400,
    });

    if (session) {
      session.start();
      liveSessionRef.current = session;
      setLiveStateStatus('listening');
    }

    return () => {
      if (session) {
        session.stop();
      }
    };
  }, [isLiveMode, onSendMessage, activeDetections, showCamera, speechEngine]);

  // 3. Pause/Resume Live STT when Assistant is Speaking (Avoid self-echo)
  useEffect(() => {
    if (!isLiveMode) return;
    if (isSpeaking) {
      if (liveSessionRef.current) liveSessionRef.current.pauseForAssistant();
      setLiveStateStatus('speaking');
    } else {
      if (liveSessionRef.current) liveSessionRef.current.resumeAfterAssistant();
      setLiveStateStatus('listening');
    }
  }, [isSpeaking, isLiveMode]);

  // 4. Hands-Free Live Mode Toggle with Mic Permission Guard
  const handleToggleLiveMode = async () => {
    setSpeechError(null);
    if (!isLiveMode) {
      const hasPerm = await requestMicrophonePermission();
      if (!hasPerm) {
        setSpeechError('Microphone permission blocked. Please allow microphone access in your browser address bar.');
        return;
      }
      cancelSpeech();
      setIsLiveMode(true);
      setShowCamera(true);
      setCameraMode('vlm');
      if (speechEngine === 'moonshine') {
        startSeamlessLiveSession();
      } else if (speechEngine === 'whisper' || !isSpeechRecognitionSupported()) {
        startWhisperLiveSession();
      }
    } else {
      setIsLiveMode(false);
      setLiveTranscript('');
      setLiveStateStatus('idle');
      await stopSeamlessVoiceSession();
      stopWhisperRecording();
    }
  };

  // 5. In-Browser Seamless Push-To-Talk (Silero VAD + Moonshine)
  const startSeamlessPushToTalk = async () => {
    setIsListening(true);
    setLiveStateStatus('hearing');
    setLiveTranscript('');
    setSpeechError(null);

    try {
      await startSeamlessVoiceSession({
        autoStopAfterFirstSpeech: true,
        onSpeechStart: () => {
          cancelSpeech();
          setLiveStateStatus('hearing');
        },
        onAudioLevel: (lvl) => setAudioVolume(lvl),
        onTranscribingState: (transcribing) => setWhisperTranscribing(transcribing),
        onSpeechEnd: (text) => {
          setIsListening(false);
          setLiveStateStatus('idle');
          setAudioVolume(0);
          if (text && text.trim()) {
            setInput(text.trim());
            setLiveTranscript(text.trim());
          }
        },
        onError: (e) => {
          console.error('Seamless push-to-talk error:', e);
          setSpeechError('Microphone error: ' + e.message);
          setIsListening(false);
          setLiveStateStatus('idle');
        },
      });
    } catch (e) {
      console.error('Seamless push-to-talk error:', e);
      setSpeechError('Microphone error: ' + e.message);
      setIsListening(false);
    }
  };

  const finishPushToTalk = async () => {
    await stopSeamlessVoiceSession();
    setIsListening(false);
    setWhisperTranscribing(false);
    setLiveStateStatus('idle');
    setAudioVolume(0);
  };

  // Legacy Whisper Push-to-Talk
  const startWhisperPushToTalk = async () => {
    setIsListening(true);
    setLiveStateStatus('hearing');
    setLiveTranscript('');
    setSpeechError(null);

    try {
      await startWhisperRecording({
        onAudioLevel: (lvl) => setAudioVolume(lvl),
        onSpeechDetected: () => {
          cancelSpeech();
          setLiveStateStatus('hearing');
        },
        onSilence: async () => {
          await finishWhisperPushToTalk();
        },
        silenceThresholdMs: 1500,
      });
    } catch (e) {
      console.error('Whisper push-to-talk error:', e);
      setSpeechError('Microphone error: ' + e.message);
      setIsListening(false);
    }
  };

  const finishWhisperPushToTalk = async () => {
    setLiveStateStatus('processing');
    setWhisperTranscribing(true);
    try {
      const res = await stopWhisperRecordingAndTranscribe();
      if (res?.text && res.text.trim()) {
        setInput(res.text.trim());
        setLiveTranscript(res.text.trim());
      }
    } catch (e) {
      console.warn('Whisper transcription error:', e);
      setSpeechError('Transcription error: ' + e.message);
    } finally {
      setIsListening(false);
      setWhisperTranscribing(false);
      setLiveStateStatus('idle');
      setAudioVolume(0);
    }
  };

  // 6. Single-shot push-to-talk mic toggle
  const toggleVoiceInput = async () => {
    if (isLiveMode) {
      setIsLiveMode(false);
      await stopSeamlessVoiceSession();
      stopWhisperRecording();
      return;
    }

    if (isListening) {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
        recognitionRef.current = null;
      }
      await finishPushToTalk();
      if (speechEngine === 'whisper') {
        await finishWhisperPushToTalk();
      }
      setIsListening(false);
      setLiveTranscript('');
      return;
    }

    setSpeechError(null);
    const hasPerm = await requestMicrophonePermission();
    if (!hasPerm) {
      setSpeechError('Microphone permission blocked. Please allow microphone access in your browser address bar.');
      return;
    }

    if (speechEngine === 'moonshine') {
      startSeamlessPushToTalk();
      return;
    }

    if (speechEngine === 'whisper' || !isSpeechRecognitionSupported()) {
      startWhisperPushToTalk();
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'en-US';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        cancelSpeech();
        setIsListening(true);
        setLiveStateStatus('hearing');
      };

      recognition.onresult = (event) => {
        let finals = '';
        let interims = '';
        for (let i = 0; i < event.results.length; ++i) {
          const item = event.results[i];
          if (item.isFinal) {
            finals += item[0].transcript + ' ';
          } else {
            interims += item[0].transcript;
          }
        }
        const fullTranscript = (finals + interims).trim();
        if (fullTranscript) {
          setLiveTranscript(fullTranscript);
          setInput(fullTranscript);
        }
      };

      recognition.onerror = (event) => {
        if (event.error === 'no-speech') return;
        console.warn('Push-to-talk recognition error:', event.error);
        if (event.error === 'service-not-allowed') {
          setSpeechEngine('whisper');
          setIsListening(false);
          startWhisperPushToTalk();
          return;
        }
        let msg = 'Speech error: ' + event.error;
        if (event.error === 'not-allowed') {
          msg = 'Microphone permission blocked. Please allow microphone access in your browser settings.';
        } else if (event.error === 'network') {
          setSpeechEngine('whisper');
          setIsListening(false);
          startWhisperPushToTalk();
          return;
        }
        setSpeechError(msg);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
        setLiveTranscript('');
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (e) {
      console.error('Failed to start speech recognition, using Whisper:', e);
      setSpeechEngine('whisper');
      startWhisperPushToTalk();
    }
  };

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping, showCamera, liveTranscript]);

  // Handle External Capture Trigger (e.g. Enrollment)
  useEffect(() => {
    if (captureTrigger && captureTrigger > 0) {
      setCameraMode(enrollType || 'person');
      setShowCamera(true);
    }
  }, [captureTrigger, enrollType]);

  const handleSend = () => {
    if (!input.trim()) return;
    const query = input.trim();
    setInput('');

    const nlp = classifyWithCompromise(query);
    if (nlp.intent === INTENTS.SCENE_VLM || isVisualQuery(query)) {
      triggerVisualPerception(query, 'vlm');
      return;
    }
    if (nlp.intent === INTENTS.IDENTIFY_PERSON) {
      triggerVisualPerception(query, 'person');
      return;
    }

    let queryToSend = query;
    if (activeDetections && activeDetections.length > 0) {
      const visibleLabels = activeDetections.map((d) => d.class).join(', ');
      queryToSend = `${query} [I am holding/looking at: ${visibleLabels}]`;
    }

    onSendMessage(queryToSend);
  };

  const handleCameraCapture = useCallback(
    (blob, detections = [], options = {}) => {
      onCapture(blob, detections, {
        ...options,
        cameraMode,
        isVlm: options.isVlm || cameraMode === 'vlm',
        prompt: options.prompt || input || liveTranscript || undefined,
      });
      // In continuous live mode, keep the camera stream active
      if (!isLiveMode) {
        setShowCamera(false);
      }
    },
    [onCapture, cameraMode, input, liveTranscript, isLiveMode]
  );

  const openCamera = (mode) => {
    if (mode === 'person') onScanFace?.();
    else if (mode === 'object') onScanObject?.();
    else if (mode === 'vlm') onScanVlm?.();
    setCameraMode(mode);
    setShowCamera(true);
  };

  return (
    <div className="chat-interface-root">
      {/* Header with Gemini-Live Mode Toggle & GPU Turbo Badge */}
      <div className="chat-header">
        <div className="chat-header-left">
          <Sparkles className="text-purple-400 shrink-0" size={16} />
          <h2 className="chat-header-title">
            Memory Assistant
          </h2>

          {/* GPU Turbo Mode Status Badge */}
          {hasGpuAdapter ? (
            <button
              type="button"
              onClick={() => setShowGpuModal(true)}
              className="chat-hw-badge badge-gpu"
              title="GPU Turbo Active (WebGPU Hardware Acceleration)"
            >
              <Zap size={10} className="text-emerald-400" />
              <span>GPU</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowGpuModal(true)}
              className="chat-hw-badge badge-cpu"
              title="Running on CPU (WebAssembly SIMD). Click to see GPU Turbo instructions."
            >
              <Cpu size={10} className="text-amber-400" />
              <span>CPU</span>
            </button>
          )}
        </div>

        {/* Gemini-Live Mode Toggle Button */}
        <button
          onClick={handleToggleLiveMode}
          className={`chat-live-btn ${isLiveMode ? 'live-active' : ''}`}
          title="Toggle Hands-Free Live Voice Conversation (Gemini-Live style)"
        >
          <Radio size={12} className={isLiveMode ? 'text-emerald-400' : 'text-slate-400'} />
          <span className="live-btn-label-full">{isLiveMode ? 'Live Active' : 'Gemini Live'}</span>
          <span className="live-btn-label-short">{isLiveMode ? 'Live' : 'Live'}</span>
        </button>
      </div>

      {/* Live Mode Ambient Status Banner */}
      {isLiveMode && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          className="bg-gradient-to-r from-emerald-950/60 via-slate-900/80 to-purple-950/60 border-b border-emerald-500/30 px-4 py-2.5 flex items-center justify-between text-xs"
        >
          <div className="flex items-center gap-2.5 flex-1 mr-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
            </span>

            <span className="font-medium text-emerald-200 truncate flex items-center gap-2">
              {whisperTranscribing ? (
                <>
                  <Sparkles size={12} className="text-purple-300 animate-spin" />
                  <span>Transcribing with Moonshine AI...</span>
                </>
              ) : liveStateStatus === 'hearing' && liveTranscript ? (
                <>
                  <span>Hearing: &quot;{liveTranscript}&quot;</span>
                  {audioVolume > 0 && (
                    <span className="inline-flex items-center gap-0.5">
                      <span className="w-1 bg-emerald-400 rounded-full animate-bounce h-2" />
                      <span className="w-1 bg-emerald-400 rounded-full animate-bounce [animation-delay:0.1s] h-3.5" />
                      <span className="w-1 bg-emerald-400 rounded-full animate-bounce [animation-delay:0.2s] h-2" />
                    </span>
                  )}
                </>
              ) : liveStateStatus === 'hearing' ? (
                <>
                  <span>Hearing voice (Silero VAD active)...</span>
                  {audioVolume > 0 && (
                    <span className="inline-flex items-center gap-0.5">
                      <span className="w-1 bg-emerald-400 rounded-full animate-bounce h-2" />
                      <span className="w-1 bg-emerald-400 rounded-full animate-bounce [animation-delay:0.1s] h-3.5" />
                      <span className="w-1 bg-emerald-400 rounded-full animate-bounce [animation-delay:0.2s] h-2" />
                    </span>
                  )}
                </>
              ) : liveStateStatus === 'speaking' ? (
                <span>Assistant speaking (speak anytime to interrupt)</span>
              ) : liveStateStatus === 'processing' ? (
                <span>Processing response...</span>
              ) : speechEngine === 'moonshine' ? (
                <span>Silero VAD + Moonshine AI Active — Speak naturally</span>
              ) : speechEngine === 'whisper' ? (
                <span>In-Browser Whisper AI Active — Speak freely</span>
              ) : (
                <span>Live Voice & Vision Active — Speak freely</span>
              )}
            </span>
          </div>

          <button
            onClick={() => setIsLiveMode(false)}
            className="text-slate-400 hover:text-white text-[11px] underline ml-2"
          >
            End Live
          </button>
        </motion.div>
      )}

      {/* Messages Area */}
      <div className="chat-messages-area" ref={containerRef}>
        {messages.length === 0 && !showCamera && (
          <div className="h-full flex flex-col items-center justify-center text-slate-500 space-y-4 opacity-60">
            <div className="p-4 bg-slate-800 rounded-full mb-2 animate-pulse">
              <Sparkles size={40} className="text-purple-500" />
            </div>
            <h2 className="text-lg font-medium">How can I help you today?</h2>
            <p className="text-xs text-slate-400 text-center max-w-xs">
              Talk to me naturally or tap "Start Gemini Live" above for hands-free voice and vision.
            </p>
          </div>
        )}

        <AnimatePresence mode="popLayout">
          {messages.map((msg, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.3 }}
              className={`flex w-full ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`flex max-w-[85%] md:max-w-[75%] gap-3 ${
                  msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'
                }`}
              >
                {/* Avatar */}
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 shadow-lg ${
                    msg.role === 'user'
                      ? 'bg-gradient-to-br from-indigo-500 to-purple-600'
                      : 'bg-gradient-to-br from-emerald-500 to-teal-600'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <User size={14} className="text-white" />
                  ) : (
                    <Sparkles size={14} className="text-white" />
                  )}
                </div>

                {/* Bubble */}
                <div
                  className={`p-4 rounded-2xl relative shadow-md leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-indigo-600 text-white rounded-tr-none'
                      : 'bg-slate-800 text-slate-200 border border-white/5 rounded-tl-none'
                  }`}
                >
                  <p className="text-sm font-medium whitespace-pre-wrap">{msg.text}</p>

                  {/* Audio Playback button (Browser TTS / voice sample) */}
                  {msg.role === 'bot' && (
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        onClick={() => {
                          if (msg.audioUrl) {
                            onPlayAudio(msg.audioUrl);
                          } else {
                            speakWithBrowserTTS(msg.text);
                          }
                        }}
                        className="flex items-center gap-1.5 text-xs text-purple-300 hover:text-purple-200 bg-purple-500/20 px-2.5 py-1 rounded-full transition-colors"
                      >
                        <Volume2 size={12} /> Read Aloud
                      </button>
                    </div>
                  )}

                  {/* Enclosed Image */}
                  {msg.image && (
                    <div className="mt-3 rounded-xl overflow-hidden border border-white/10 max-w-xs">
                      <img
                        src={msg.image}
                        alt="Visual memory"
                        className="w-full h-auto object-cover max-h-48"
                      />
                    </div>
                  )}

                  {/* Photo Gallery Grid */}
                  {msg.gallery && msg.gallery.length > 0 && (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {msg.gallery.map((img, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg overflow-hidden border border-white/10 aspect-video bg-black/40"
                        >
                          <img
                            src={img}
                            alt={`Memory ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          ))}

          {/* Live User Speech Bubble (Real-time transcription displayed as user speaks) */}
          {(liveTranscript || isListening || whisperTranscribing || (isLiveMode && liveStateStatus === 'hearing')) && (
            <motion.div
              key="live-user-speech"
              initial={{ opacity: 0, y: 15, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="flex w-full justify-end"
            >
              <div className="flex max-w-[85%] md:max-w-[75%] gap-3 flex-row-reverse">
                <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 bg-gradient-to-br from-indigo-500 to-purple-600 shadow-lg shadow-indigo-500/30 animate-pulse">
                  <Mic size={14} className="text-white" />
                </div>
                <div className="p-4 rounded-2xl relative shadow-lg leading-relaxed bg-indigo-600/90 text-white rounded-tr-none border border-indigo-400/40 backdrop-blur-md">
                  <div className="flex items-center gap-2 mb-1.5 text-[11px] font-bold text-indigo-200 tracking-wider uppercase">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
                    </span>
                    <span>
                      {whisperTranscribing
                        ? 'Transcribing with Moonshine AI...'
                        : speechEngine === 'moonshine'
                        ? 'Hearing you speak (Silero VAD)...'
                        : speechEngine === 'whisper'
                        ? 'Hearing you speak (Whisper AI)...'
                        : 'Transcribing live as you speak...'}
                    </span>
                    {audioVolume > 0 && (
                      <span className="inline-flex items-center gap-0.5 ml-1">
                        <span className="w-1 bg-emerald-300 rounded-full animate-bounce h-2" />
                        <span className="w-1 bg-emerald-300 rounded-full animate-bounce [animation-delay:0.1s] h-3.5" />
                        <span className="w-1 bg-emerald-300 rounded-full animate-bounce [animation-delay:0.2s] h-2" />
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-medium whitespace-pre-wrap">
                    {liveTranscript ||
                      (whisperTranscribing
                        ? 'Processing voice with on-device Moonshine...'
                        : 'Listening to your voice with Silero VAD... Speak freely.')}
                  </p>
                </div>
              </div>
            </motion.div>
          )}

          {/* Camera View Window */}
          {showCamera && (
            <motion.div
              key="camera-stream"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="flex justify-center sm:justify-end w-full my-2"
            >
              <div className="bg-slate-900 border border-purple-500/50 p-2 rounded-2xl shadow-2xl relative w-full max-w-sm sm:max-w-md">
                <div className="flex justify-between items-center mb-2 px-1">
                  <span className="text-xs text-purple-300 font-bold uppercase tracking-wider">
                    {cameraMode === 'vlm' ? 'FLORENCE-2 VISION' : `${cameraMode} SCAN`}
                  </span>
                  <button
                    onClick={() => setShowCamera(false)}
                    className="text-slate-400 hover:text-white p-1"
                    aria-label="Close camera"
                  >
                    <X size={18} />
                  </button>
                </div>
                <div className="rounded-xl overflow-hidden bg-black relative w-full">
                  <CameraView
                    ref={cameraRef}
                    isActive={true}
                    onCapture={handleCameraCapture}
                    trigger={captureTrigger}
                    isProcessing={false}
                    onObjectsDetected={setActiveDetections}
                    cameraMode={cameraMode}
                  />
                </div>
              </div>
            </motion.div>
          )}

          {/* Typing Indicator */}
          {isTyping && (
            <motion.div
              key="typing-indicator"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex justify-start w-full"
            >
              <div className="flex flex-row gap-3 items-center">
                <div className="w-8 h-8 rounded-full bg-emerald-600 flex items-center justify-center animate-pulse">
                  <Sparkles size={14} className="text-white" />
                </div>
                <div className="bg-slate-800/80 p-3 rounded-2xl rounded-tl-none flex items-center border border-emerald-500/20">
                  <span className="text-xs font-semibold text-emerald-400 tracking-wide uppercase animate-pulse">
                    {typingStatus || 'Thinking...'}
                  </span>
                </div>
              </div>
            </motion.div>
          )}
          <div ref={endRef} />
        </AnimatePresence>
      </div>

      {/* Input Footer */}
      <div className="chat-input-footer">
        {/* Quick actions */}
        {!showCamera && (
          <div className="chat-quick-actions">
            <button
              onClick={() => openCamera('vlm')}
              className="qa-btn qa-indigo"
              title="Describe Scene & Read Text with Florence-2"
            >
              <Eye size={14} /> <span className="qa-label-full">Describe Scene</span><span className="qa-label-short">Scene</span>
            </button>
            <button
              onClick={() => openCamera('person')}
              className="qa-btn qa-purple"
            >
              <Camera size={14} /> <span className="qa-label-full">Scan Face</span><span className="qa-label-short">Face</span>
            </button>
            <button
              onClick={() => openCamera('object')}
              className="qa-btn qa-orange"
            >
              <Package size={14} /> <span className="qa-label-full">Find Object</span><span className="qa-label-short">Object</span>
            </button>
            <button
              onClick={() => {
                onEnroll();
              }}
              className="qa-btn qa-emerald"
            >
              <UserPlus size={14} /> <span className="qa-label-full">Enroll Person</span><span className="qa-label-short">Person</span>
            </button>
            <button
              onClick={() => {
                onEnrollObject();
              }}
              className="qa-btn qa-blue"
            >
              <PackagePlus size={14} /> <span className="qa-label-full">Enroll Item</span><span className="qa-label-short">Item</span>
            </button>
          </div>
        )}

        {/* Suggestions */}
        {suggestions.length > 0 && !showCamera && (
          <div className="chat-suggestions-row">
            {suggestions.map((s, i) => (
              <button
                key={i}
                onClick={() => onSuggestionClick(s)}
                className="whitespace-nowrap px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs rounded-full border border-slate-700 transition-colors"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {/* Speech Error Banner */}
        {speechError && (
          <div className="mb-2 p-2.5 bg-red-950/80 border border-red-500/50 rounded-2xl text-xs text-red-200 flex items-center justify-between shadow-lg">
            <div className="flex items-center gap-2">
              <span className="text-sm">⚠️</span>
              <span>{speechError}</span>
            </div>
            <button
              onClick={() => setSpeechError(null)}
              className="text-white hover:text-red-300 font-bold ml-2 px-1 text-xs"
            >
              ✕
            </button>
          </div>
        )}

        {/* Input Bar */}
        <div className="chat-input-bar">
          {/* Tools Toggle */}
          <div className="relative">
            <button
              onClick={() => setShowTools(!showTools)}
              className={`p-2 rounded-full transition-colors ${
                showTools
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-slate-700/50'
              }`}
            >
              <Plus size={20} />
            </button>

            {/* Tools Menu (Popup) */}
            <AnimatePresence>
              {showTools && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.9, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9, y: 10 }}
                  className="absolute bottom-full mb-4 left-0 bg-slate-800 border border-slate-700 rounded-2xl shadow-xl p-2 min-w-[200px] flex flex-col gap-1 z-30"
                >
                  <MenuAction
                    icon={<User size={18} />}
                    label="Scan Face"
                    onClick={() => {
                      openCamera('person');
                      setShowTools(false);
                    }}
                  />
                  <MenuAction
                    icon={<Package size={18} />}
                    label="Scan Object"
                    onClick={() => {
                      openCamera('object');
                      setShowTools(false);
                    }}
                  />
                  <MenuAction
                    icon={<Sparkles size={18} />}
                    label="Describe Scene & OCR (Florence-2)"
                    onClick={() => {
                      openCamera('vlm');
                      setShowTools(false);
                    }}
                    color="text-purple-400"
                  />
                  <div className="h-px bg-white/10 my-1" />
                  <MenuAction
                    icon={<UserPlus size={18} />}
                    label="Enroll Person"
                    onClick={() => {
                      onEnroll();
                      setShowTools(false);
                    }}
                    color="text-purple-400"
                  />
                  <MenuAction
                    icon={<PackagePlus size={18} />}
                    label="Enroll Item"
                    onClick={() => {
                      onEnrollObject();
                      setShowTools(false);
                    }}
                    color="text-orange-400"
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <textarea
            value={input || liveTranscript}
            onChange={(e) => setInput(e.target.value)}
            onKeyPress={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder={
              isListening
                ? 'Listening to you speak now...'
                : isLiveMode
                ? 'Gemini Live Active... speak naturally...'
                : 'Ask about a person or object, or speak...'
            }
            disabled={showCamera}
            rows={1}
            style={{ minHeight: '44px', maxHeight: '200px' }}
            className={`flex-1 bg-transparent text-white px-2 py-3 text-[15px] outline-none placeholder:text-slate-500 disabled:opacity-50 resize-none font-medium leading-relaxed ${
              liveTranscript && !input ? 'text-indigo-300 italic' : ''
            }`}
          />

          {/* Push-to-Talk Mic Button */}
          <button
            onClick={toggleVoiceInput}
            className={`p-2 mb-1 rounded-xl transition-all duration-200 ${
              isListening
                ? 'bg-red-500 text-white animate-pulse shadow-red-500/50 shadow-lg'
                : 'text-slate-400 hover:text-white hover:bg-slate-700/50'
            }`}
            title={isListening ? 'Stop Listening' : 'Voice Input (Web Speech API)'}
          >
            {isListening ? <MicOff size={20} /> : <Mic size={20} />}
          </button>

          {/* Send Button */}
          <button
            onClick={handleSend}
            disabled={!input.trim()}
            className={`p-2 mb-1 rounded-xl transition-all duration-200 ${
              input.trim()
                ? 'bg-white text-black hover:bg-slate-200 shadow-md'
                : 'bg-transparent text-slate-500 cursor-not-allowed'
            }`}
          >
            <Send size={20} />
          </button>
        </div>

        <div className="text-center">
          <p className="text-[10px] text-slate-600 font-medium">
            Convolve AI Memory Assistant • Native Web Speech & Browser TTS
          </p>
        </div>
      </div>

      {/* GPU Turbo Mode Informational Modal */}
      <GpuTurboModal
        isOpen={showGpuModal}
        onClose={() => setShowGpuModal(false)}
        onGpuEnabled={() => setHasGpuAdapter(true)}
      />

      <style>{`
        .chat-interface-root {
          display: flex;
          flex-direction: column;
          height: 100%;
          background: rgba(15,23,42,0.5);
          backdrop-filter: blur(16px);
          border-left: 1px solid rgba(255,255,255,0.05);
          position: relative;
          width: 100%;
        }
        .chat-header {
          padding: 8px 12px;
          border-bottom: 1px solid rgba(255,255,255,0.05);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          background: rgba(15,23,42,0.9);
          position: sticky;
          top: 0;
          z-index: 10;
          flex-shrink: 0;
        }
        .chat-header-left {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;
        }
        .chat-header-title {
          font-weight: 600;
          color: #e2e8f0;
          font-size: 0.75rem;
          letter-spacing: 0.05em;
          text-transform: uppercase;
          margin: 0;
          white-space: nowrap;
        }
        .chat-hw-badge {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 2px 8px;
          border-radius: 9999px;
          font-size: 0.625rem;
          font-weight: 600;
          cursor: pointer;
          transition: 0.2s;
          border: 1px solid;
          flex-shrink: 0;
        }
        .badge-gpu { background: rgba(16,185,129,0.15); color: #6ee7b7; border-color: rgba(16,185,129,0.3); }
        .badge-gpu:hover { background: rgba(16,185,129,0.25); }
        .badge-cpu { background: rgba(245,158,11,0.1); color: #fcd34d; border-color: rgba(245,158,11,0.3); }
        .badge-cpu:hover { background: rgba(245,158,11,0.2); }

        .chat-live-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 5px 10px;
          border-radius: 9999px;
          font-size: 0.7rem;
          font-weight: 600;
          transition: 0.2s;
          border: 1px solid;
          cursor: pointer;
          flex-shrink: 0;
          background: #1e293b;
          color: #94a3b8;
          border-color: #334155;
        }
        .chat-live-btn:hover { color: white; border-color: #475569; }
        .chat-live-btn.live-active {
          background: rgba(16,185,129,0.2);
          color: #6ee7b7;
          border-color: rgba(16,185,129,0.5);
          box-shadow: 0 0 16px rgba(16,185,129,0.2);
          animation: pulse-soft 2s ease-in-out infinite;
        }
        @keyframes pulse-soft {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.75; }
        }
        .live-btn-label-short { display: none; }

        .chat-messages-area {
          flex: 1;
          overflow-y: auto;
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 20px;
          scrollbar-width: thin;
          scrollbar-color: rgba(148,163,184,0.2) transparent;
        }
        .chat-messages-area::-webkit-scrollbar { width: 4px; }
        .chat-messages-area::-webkit-scrollbar-track { background: transparent; }
        .chat-messages-area::-webkit-scrollbar-thumb { background: rgba(148,163,184,0.2); border-radius: 2px; }

        .chat-input-footer {
          padding: 10px 12px;
          background: #0f172a;
          border-top: 1px solid rgba(255,255,255,0.05);
          display: flex;
          flex-direction: column;
          gap: 8px;
          z-index: 20;
          flex-shrink: 0;
          padding-bottom: max(10px, env(safe-area-inset-bottom));
        }

        .chat-quick-actions {
          display: flex;
          gap: 6px;
          overflow-x: auto;
          padding-bottom: 2px;
          scrollbar-width: none;
          -webkit-overflow-scrolling: touch;
        }
        .chat-quick-actions::-webkit-scrollbar { display: none; }
        .qa-btn {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 6px 12px;
          font-size: 0.75rem;
          font-weight: 500;
          border-radius: 9999px;
          border: 1px solid;
          cursor: pointer;
          transition: 0.15s;
          white-space: nowrap;
          flex-shrink: 0;
        }
        .qa-indigo { background: rgba(79,70,229,0.2); color: #a5b4fc; border-color: rgba(99,102,241,0.3); }
        .qa-indigo:hover { background: rgba(79,70,229,0.4); }
        .qa-purple { background: rgba(124,58,237,0.2); color: #c4b5fd; border-color: rgba(139,92,246,0.3); }
        .qa-purple:hover { background: rgba(124,58,237,0.4); }
        .qa-orange { background: rgba(234,88,12,0.2); color: #fdba74; border-color: rgba(249,115,22,0.3); }
        .qa-orange:hover { background: rgba(234,88,12,0.4); }
        .qa-emerald { background: rgba(5,150,105,0.2); color: #6ee7b7; border-color: rgba(16,185,129,0.3); }
        .qa-emerald:hover { background: rgba(5,150,105,0.4); }
        .qa-blue { background: rgba(37,99,235,0.2); color: #93c5fd; border-color: rgba(59,130,246,0.3); }
        .qa-blue:hover { background: rgba(37,99,235,0.4); }
        .qa-label-short { display: none; }

        .chat-suggestions-row {
          display: flex;
          gap: 6px;
          overflow-x: auto;
          padding-bottom: 4px;
          scrollbar-width: none;
        }
        .chat-suggestions-row::-webkit-scrollbar { display: none; }

        .chat-input-bar {
          position: relative;
          display: flex;
          align-items: flex-end;
          gap: 6px;
          background: rgba(30,41,59,0.5);
          padding: 8px;
          border-radius: 24px;
          border: 1px solid rgba(255,255,255,0.1);
          box-shadow: 0 4px 16px rgba(0,0,0,0.3);
          transition: 0.2s;
        }
        .chat-input-bar:focus-within {
          box-shadow: 0 4px 16px rgba(0,0,0,0.3), 0 0 0 2px rgba(139,92,246,0.2);
        }

        /* ============ MOBILE ============ */
        @media (max-width: 1023px) {
          .chat-interface-root {
            border-left: none;
          }
        }
        @media (max-width: 640px) {
          .chat-header {
            padding: 6px 10px;
          }
          .chat-header-title {
            display: none;
          }
          .live-btn-label-full { display: none; }
          .live-btn-label-short { display: inline; }
          .chat-live-btn {
            padding: 4px 8px;
            font-size: 0.65rem;
          }
          .chat-messages-area {
            padding: 12px 10px;
            gap: 14px;
          }
          .chat-input-footer {
            padding: 6px 8px;
            gap: 6px;
          }
          .qa-label-full { display: none; }
          .qa-label-short { display: inline; }
          .qa-btn {
            padding: 5px 10px;
            font-size: 0.7rem;
            gap: 4px;
          }
          .chat-input-bar {
            padding: 6px;
            border-radius: 20px;
            gap: 4px;
          }
        }
      `}</style>
    </div>
  );
}

const MenuAction = ({ icon, label, onClick, color = 'text-slate-300' }) => (
  <button
    onClick={onClick}
    className={`flex items-center gap-3 w-full p-2 hover:bg-white/10 rounded-lg transition-colors text-left text-sm font-medium ${color}`}
  >
    {icon}
    <span>{label}</span>
  </button>
);

export default ChatInterface;
