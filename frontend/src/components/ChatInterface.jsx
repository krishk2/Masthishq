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
  Mic,
  MicOff,
  Radio,
  Zap,
  Cpu,
  Eye,
  ScanLine,
} from 'lucide-react';
// eslint-disable-next-line no-unused-vars
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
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
import { memoryService } from '../services/memoryService';
import { coaching, frameAdvice, measureFrame } from '../utils/frameQuality';
import { cloudSttAvailable } from '../services/cloudSTT';
import { dictationLang } from '../utils/dictation';
import { LANGUAGES, scriptLanguage, useLanguage } from '../i18n';
import { TEXT_SIZES, useTextSize } from '../utils/textSize';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  onAssistantSay, // (text) => show and speak an assistant message
  onAssistantSpeak, // (text) => speak only (camera coaching)
}) {
  const [lang, setLang, t] = useLanguage();
  const [textSize, setTextSize] = useTextSize();
  const reduceMotion = useReducedMotion();
  const [input, setInput] = useState('');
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
  const [itemCheck, setItemCheck] = useState(null); // { status: 'guiding' | 'checking', hint }
  const checkRunRef = useRef(0);
  const [hasGpuAdapter, setHasGpuAdapter] = useState(false);

  // Check WebGPU hardware adapter availability
  useEffect(() => {
    checkWebGPUAdapter().then((supported) => {
      setHasGpuAdapter(Boolean(supported));
    });
  }, []);

  const endRef = useRef(null);
  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const recognitionRef = useRef(null);
  const liveSessionRef = useRef(null);
  const cameraRef = useRef(null);
  const isLiveModeRef = useRef(isLiveMode);
  isLiveModeRef.current = isLiveMode;

  // Preload In-Browser Moonshine STT & Silero VAD in background
  useEffect(() => {
    preloadSpeechEngine();
  }, []);

  // Speech engine for the language: cloud Whisper (through the seamless session)
  // handles all three; without it, Moonshine knows only English, so Hindi and
  // Telugu use the browser's own recogniser (hi-IN / te-IN) where there is one.
  useEffect(() => {
    let cancelled = false;
    cloudSttAvailable().then((cloud) => {
      if (cancelled) return;
      const needBrowser = !cloud && lang !== 'en' && isSpeechRecognitionSupported();
      setSpeechEngine((engine) => (needBrowser ? 'webspeech' : engine === 'webspeech' ? 'moonshine' : engine));
    });
    return () => {
      cancelled = true;
    };
  }, [lang]);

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

  /**
   * "Is this my afternoon tablet?": open the camera, coach the person until the
   * picture is clear (light, steadiness), check it against the family's
   * reminders, and answer. One retake if the label couldn't be read.
   */
  const coachAndGrab = async (runId, firstHint) => {
    let previous = null;
    let goodFrames = 0;
    let lastSaid = firstHint;
    let lastSaidAt = Date.now();
    const started = Date.now();
    setItemCheck({ status: 'guiding', hint: coaching(firstHint) });
    while (Date.now() - started < 10000) {
      if (checkRunRef.current !== runId) return null;
      const quality = measureFrame(cameraRef.current?.getVideo?.(), previous?.gray);
      previous = quality;
      const advice = frameAdvice(quality);
      goodFrames = advice ? 0 : goodFrames + 1;
      if (goodFrames >= 3 && Date.now() - started > 1500) break; // steady and clear for ~1 s
      setItemCheck({ status: 'guiding', hint: advice ? coaching(advice) : t('check.hold') });
      if (advice && advice !== lastSaid && Date.now() - lastSaidAt > 3500) {
        onAssistantSpeak?.(coaching(advice));
        lastSaid = advice;
        lastSaidAt = Date.now();
      }
      await sleep(400);
    }
    if (checkRunRef.current !== runId) return null;
    return cameraRef.current?.grabFrame?.() ?? null;
  };

  const runItemCheck = async (question) => {
    const runId = ++checkRunRef.current;
    onSendMessage(question, { skipBackend: true });
    onAssistantSay?.(t('check.start'));
    setCameraMode('check');
    setShowCamera(true);

    const opened = Date.now();
    while (!cameraRef.current?.isReady?.()) {
      if (checkRunRef.current !== runId) return;
      if (Date.now() - opened > 8000) {
        setItemCheck(null);
        onAssistantSay?.(t('check.noCamera'));
        return;
      }
      await sleep(150);
    }

    let hint = 'show_item';
    try {
      for (let attempt = 1; attempt <= 2; attempt++) {
        const frame = await coachAndGrab(runId, hint);
        if (!frame || checkRunRef.current !== runId) return;
        setItemCheck({ status: 'checking', hint: t('check.checking') });
        let result;
        try {
          result = await memoryService.checkItem(frame, question, attempt);
        } catch {
          onAssistantSay?.(t('check.failed'));
          return;
        }
        if (checkRunRef.current !== runId) return;
        onAssistantSay?.(result.say);
        if (!(result.retry && attempt < 2)) return;
        hint = result.retry;
        setItemCheck({ status: 'guiding', hint: coaching(hint) });
        await sleep(3000); // time to hear the advice and turn the item
      }
    } finally {
      if (checkRunRef.current === runId) {
        setItemCheck(null);
        if (!isLiveModeRef.current) setTimeout(() => { if (checkRunRef.current === runId) setShowCamera(false); }, 2500);
      }
    }
  };

  const closeCamera = () => {
    checkRunRef.current++; // stops a check in progress
    setItemCheck(null);
    setShowCamera(false);
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  // Escape closes the camera.
  useEffect(() => {
    if (!showCamera) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        checkRunRef.current++;
        setItemCheck(null);
        setShowCamera(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showCamera]);

  const handleProcessedSpeech = (text) => {
    if (!text || !text.trim()) return;
    setLiveTranscript('');
    setLiveStateStatus('processing');

    const nlp = classifyWithCompromise(text);
    if (nlp.intent === INTENTS.CHECK_ITEM) {
      runItemCheck(text.trim());
      return;
    }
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
          setSpeechError(t('mic.error'));
          setLiveStateStatus('idle');
          setIsLiveMode(false);
        },
      });
    } catch (err) {
      console.error('Seamless live session error:', err);
      setSpeechError(t('mic.error'));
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
      setSpeechError(t('mic.error'));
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
      lang: dictationLang(),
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
  }, [isLiveMode, onSendMessage, activeDetections, showCamera, speechEngine, lang]);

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
        setSpeechError(t('mic.blocked'));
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
          setSpeechError(t('mic.error'));
          setIsListening(false);
          setLiveStateStatus('idle');
        },
      });
    } catch (e) {
      console.error('Seamless push-to-talk error:', e);
      setSpeechError(t('mic.error'));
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
      setSpeechError(t('mic.error'));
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
      setSpeechError(t('mic.error'));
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
      setSpeechError(t('mic.blocked'));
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
      recognition.lang = dictationLang();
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
          msg = t('mic.blocked');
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
    endRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'end' });
  }, [messages, isTyping, showCamera, liveTranscript, reduceMotion]);

  // Handle External Capture Trigger (e.g. Enrollment)
  useEffect(() => {
    if (captureTrigger && captureTrigger > 0) {
      setCameraMode(enrollType || 'person');
      setShowCamera(true);
    }
  }, [captureTrigger, enrollType]);

  const handleSend = (spoken) => {
    const query = (typeof spoken === 'string' ? spoken : input).trim();
    if (!query) return;
    setInput('');

    const nlp = classifyWithCompromise(query);
    if (nlp.intent === INTENTS.CHECK_ITEM) {
      runItemCheck(query);
      return;
    }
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

  const cameraTitle = t(`camera.title.${cameraMode}`);
  const listeningNow = isListening || whisperTranscribing;
  const liveStatusText = whisperTranscribing
    ? t('chat.understanding')
    : liveStateStatus === 'hearing' && liveTranscript
    ? t('chat.hearing', { text: liveTranscript })
    : liveStateStatus === 'hearing'
    ? t('chat.listening')
    : liveStateStatus === 'speaking'
    ? t('chat.live.speaking')
    : liveStateStatus === 'processing'
    ? t('chat.live.processing')
    : t('chat.live.listening');
  const examples = [t('suggest.who'), t('suggest.glasses'), t('suggest.tablet')];
  const enter = (y = 12) => (reduceMotion ? false : { opacity: 0, y });

  const actions = [
    { key: 'who', icon: <User size={22} aria-hidden />, label: t('action.whoIsThis'), onClick: () => openCamera('person') },
    { key: 'see', icon: <Eye size={22} aria-hidden />, label: t('action.whatIsThis'), onClick: () => openCamera('vlm') },
    { key: 'check', icon: <ScanLine size={22} aria-hidden />, label: t('action.check'), onClick: () => runItemCheck(t('check.question')) },
    { key: 'item', icon: <Package size={22} aria-hidden />, label: t('action.object'), onClick: () => openCamera('object') },
    { key: 'add-person', icon: <UserPlus size={22} aria-hidden />, label: t('action.addPerson'), onClick: () => onEnroll() },
    { key: 'add-item', icon: <PackagePlus size={22} aria-hidden />, label: t('action.addItem'), onClick: () => onEnrollObject() },
  ];

  return (
    <section className="ci-root" aria-label={t('chat.region')}>
      {/* Header: title, language, text size, hands-free */}
      <header className="ci-header">
        <div className="ci-title-row">
          <h2 className="ci-title">
            <Sparkles size={20} className="ci-title-icon" aria-hidden />
            {t('chat.title')}
          </h2>
          <button
            type="button"
            onClick={() => setShowGpuModal(true)}
            className={`ci-hw ${hasGpuAdapter ? 'ci-hw-gpu' : 'ci-hw-cpu'}`}
            aria-label={hasGpuAdapter ? t('chat.gpu') : t('chat.cpu')}
            title={hasGpuAdapter ? t('chat.gpu') : t('chat.cpu')}
          >
            {hasGpuAdapter ? <Zap size={14} aria-hidden /> : <Cpu size={14} aria-hidden />}
            <span aria-hidden>{hasGpuAdapter ? 'GPU' : 'CPU'}</span>
          </button>
        </div>

        <div className="ci-controls">
          <div className="ci-segment" role="group" aria-label={t('chat.language')}>
            {LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                lang={l.code}
                aria-pressed={lang === l.code}
                aria-label={l.label}
                className={`ci-seg-btn ${lang === l.code ? 'is-on' : ''}`}
                onClick={() => setLang(l.code)}
              >
                <span className="ci-lang-full" aria-hidden>{l.label}</span>
                <span className="ci-lang-short" aria-hidden>{l.short}</span>
              </button>
            ))}
          </div>

          <div className="ci-segment" role="group" aria-label={t('chat.textSize')}>
            {TEXT_SIZES.map((size) => (
              <button
                key={size}
                type="button"
                aria-pressed={textSize === size}
                aria-label={t(`size.${size}Label`)}
                title={t(`size.${size}Label`)}
                className={`ci-seg-btn ci-size-${size} ${textSize === size ? 'is-on' : ''}`}
                onClick={() => setTextSize(size)}
              >
                <span aria-hidden>{t(`size.${size}`)}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleToggleLiveMode}
            aria-pressed={isLiveMode}
            className={`ci-live ${isLiveMode ? 'is-on' : ''}`}
            title={t('chat.handsFreeHelp')}
          >
            <Radio size={18} aria-hidden />
            <span>{isLiveMode ? t('chat.handsFreeOn') : t('chat.handsFree')}</span>
          </button>
        </div>
      </header>

      {/* Hands-free status */}
      {isLiveMode && (
        <div className="ci-live-banner" role="status" aria-live="polite">
          <span className="ci-dot" aria-hidden />
          <span className="ci-live-text">{liveStatusText}</span>
          {audioVolume > 0 && liveStateStatus === 'hearing' && (
            <span className="ci-bars" aria-hidden>
              <span />
              <span />
              <span />
            </span>
          )}
          <button type="button" className="ci-link-btn" onClick={() => setIsLiveMode(false)}>
            {t('chat.endHandsFree')}
          </button>
        </div>
      )}

      {/* Messages */}
      <div className="ci-scroll" ref={containerRef}>
        {messages.length === 0 && !showCamera && (
          <div className="ci-empty">
            <div className="ci-empty-icon" aria-hidden>
              <Sparkles size={36} />
            </div>
            <p className="ci-empty-title">{t('chat.empty.title')}</p>
            <p className="ci-empty-body">{t('chat.empty.body')}</p>
            <ul className="ci-examples">
              {examples.map((ex) => (
                <li key={ex}>
                  <button type="button" className="ci-example" onClick={() => handleSend(ex)}>
                    “{ex}”
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <ol className="ci-log" role="log" aria-live="polite" aria-relevant="additions" aria-label={t('chat.log')}>
          <AnimatePresence initial={false}>
            {messages.map((msg, i) => {
              const mine = msg.role === 'user';
              return (
                <motion.li
                  key={i}
                  initial={enter()}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25 }}
                  className={`ci-msg ${mine ? 'ci-msg-user' : 'ci-msg-bot'}`}
                >
                  <span className="ci-avatar" aria-hidden>
                    {mine ? <User size={18} /> : <Sparkles size={18} />}
                  </span>
                  <div className="ci-bubble">
                    <span className="sr-only">{mine ? t('chat.you') : t('chat.assistant')}: </span>
                    <p className="ci-text" lang={scriptLanguage(msg.text) || undefined}>
                      {msg.text}
                    </p>

                    {msg.image && (
                      <img src={msg.image} alt={msg.imageAlt || t('chat.photo')} className="ci-photo" />
                    )}

                    {msg.gallery && msg.gallery.length > 0 && (
                      <div className="ci-gallery">
                        {msg.gallery.map((img, idx) => (
                          <img key={idx} src={img} alt={t('chat.photoN', { n: idx + 1 })} />
                        ))}
                      </div>
                    )}

                    {!mine && (
                      <button
                        type="button"
                        className="ci-read"
                        onClick={() => (msg.audioUrl ? onPlayAudio(msg.audioUrl) : speakWithBrowserTTS(msg.text))}
                      >
                        <Volume2 size={18} aria-hidden /> {t('chat.readAloud')}
                      </button>
                    )}
                  </div>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ol>

        {/* What is being heard right now (spoken text is announced once sent) */}
        {(liveTranscript || isListening || whisperTranscribing || (isLiveMode && liveStateStatus === 'hearing')) && (
          <div className="ci-msg ci-msg-user ci-msg-live" aria-hidden>
            <span className="ci-avatar ci-avatar-live">
              <Mic size={18} />
            </span>
            <div className="ci-bubble">
              <p className="ci-live-label">{whisperTranscribing ? t('chat.understanding') : t('chat.listening')}</p>
              <p className="ci-text">
                {liveTranscript || (whisperTranscribing ? t('chat.oneMoment') : t('chat.speakWhenReady'))}
              </p>
            </div>
          </div>
        )}

        {/* Camera */}
        {showCamera && (
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            className="ci-camera"
            role="region"
            aria-label={cameraTitle}
          >
            <div className="ci-camera-head">
              <span className="ci-camera-title">
                <Camera size={18} aria-hidden /> {cameraTitle}
              </span>
              <button type="button" onClick={closeCamera} className="ci-icon-btn" aria-label={t('camera.close')}>
                <X size={22} aria-hidden />
              </button>
            </div>
            <div className="ci-camera-view">
              <CameraView
                ref={cameraRef}
                isActive={true}
                onCapture={handleCameraCapture}
                trigger={captureTrigger}
                isProcessing={false}
                onObjectsDetected={setActiveDetections}
                cameraMode={cameraMode}
              />
              {itemCheck && (
                <div
                  className={`ci-camera-hint ${itemCheck.status === 'checking' ? 'is-checking' : ''}`}
                  role="status"
                  aria-live="polite"
                >
                  {itemCheck.hint}
                </div>
              )}
            </div>
          </motion.div>
        )}

        {isTyping && (
          <div className="ci-msg ci-msg-bot" role="status">
            <span className="ci-avatar" aria-hidden>
              <Sparkles size={18} />
            </span>
            <div className="ci-bubble ci-typing">
              <span className="ci-typing-dots" aria-hidden>
                <span />
                <span />
                <span />
              </span>
              <span>{typingStatus || t('chat.thinking')}</span>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Footer: actions, suggestions, input */}
      <div className="ci-footer">
        {!showCamera && (
          <ul className="ci-actions" aria-label={t('chat.actions')}>
            {actions.map((a) => (
              <li key={a.key}>
                <button type="button" className={`ci-action ci-action-${a.key}`} onClick={a.onClick}>
                  {a.icon}
                  <span>{a.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {suggestions.length > 0 && !showCamera && (
          <ul className="ci-suggestions" aria-label={t('chat.suggestions')}>
            {suggestions.map((s, i) => (
              <li key={i}>
                <button type="button" onClick={() => onSuggestionClick(s)} className="ci-chip">
                  {s}
                </button>
              </li>
            ))}
          </ul>
        )}

        {speechError && (
          <div className="ci-error" role="alert">
            <span>{speechError}</span>
            <button type="button" onClick={() => setSpeechError(null)} className="ci-icon-btn" aria-label={t('chat.dismiss')}>
              <X size={18} aria-hidden />
            </button>
          </div>
        )}

        <form
          className="ci-input-bar"
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
        >
          <button
            type="button"
            onClick={toggleVoiceInput}
            aria-pressed={listeningNow}
            className={`ci-mic ${listeningNow ? 'is-on' : ''}`}
          >
            {listeningNow ? <MicOff size={28} aria-hidden /> : <Mic size={28} aria-hidden />}
            <span className="ci-mic-label">{listeningNow ? t('chat.micStop') : t('chat.mic')}</span>
          </button>

          <label htmlFor="ci-input" className="sr-only">
            {t('chat.inputLabel')}
          </label>
          <textarea
            id="ci-input"
            ref={inputRef}
            value={input || liveTranscript}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder={isListening ? t('chat.placeholderListening') : t('chat.placeholder')}
            disabled={showCamera}
            rows={1}
            lang={lang}
            className={`ci-input ${liveTranscript && !input ? 'is-live' : ''}`}
          />

          <button type="submit" disabled={!input.trim()} className="ci-send" aria-label={t('chat.send')}>
            <Send size={24} aria-hidden />
          </button>
        </form>
      </div>

      <GpuTurboModal
        isOpen={showGpuModal}
        onClose={() => setShowGpuModal(false)}
        onGpuEnabled={() => setHasGpuAdapter(true)}
      />

      <style>{`
        .ci-root {
          display: flex; flex-direction: column; height: 100%; width: 100%; position: relative;
          background: #0b1220; color: #f8fafc; border-left: 1px solid rgba(255,255,255,0.08);
        }
        .ci-header {
          display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
          padding: 10px 14px; background: #0f172a; border-bottom: 1px solid rgba(255,255,255,0.1); flex-shrink: 0;
        }
        .ci-title-row { display: flex; align-items: center; gap: 10px; min-width: 0; }
        .ci-title {
          display: flex; align-items: center; gap: 8px; margin: 0;
          font-size: 1.25rem; font-weight: 600; color: #f8fafc; white-space: nowrap;
        }
        .ci-title-icon { color: #c4b5fd; }
        .ci-hw {
          display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px; min-height: 44px; min-width: 44px;
          border-radius: 9999px; font-size: 0.75rem; font-weight: 700; border: 1px solid; cursor: pointer;
        }
        .ci-hw-gpu { background: rgba(16,185,129,0.15); color: #6ee7b7; border-color: rgba(16,185,129,0.45); }
        .ci-hw-cpu { background: rgba(245,158,11,0.12); color: #fcd34d; border-color: rgba(245,158,11,0.45); }
        .ci-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
        .ci-segment {
          display: inline-flex; border: 1px solid #475569; border-radius: 12px; overflow: hidden; background: #1e293b;
        }
        .ci-seg-btn {
          min-width: 44px; min-height: 44px; padding: 0 12px; font-size: 1rem; font-weight: 600;
          color: #cbd5e1; background: transparent; border: 0; cursor: pointer;
        }
        .ci-seg-btn + .ci-seg-btn { border-left: 1px solid #475569; }
        .ci-seg-btn:hover { color: #fff; background: #334155; }
        .ci-seg-btn.is-on { background: #f8fafc; color: #0f172a; }
        .ci-lang-short { display: none; }
        .ci-size-normal { font-size: 0.9rem; }
        .ci-size-large { font-size: 1.05rem; }
        .ci-size-xlarge { font-size: 1.2rem; }
        .ci-live {
          display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 14px;
          border-radius: 12px; font-size: 1rem; font-weight: 600; cursor: pointer;
          background: #1e293b; color: #e2e8f0; border: 1px solid #475569;
        }
        .ci-live:hover { border-color: #94a3b8; color: #fff; }
        .ci-live.is-on { background: #065f46; color: #ecfdf5; border-color: #34d399; }

        .ci-live-banner {
          display: flex; align-items: center; gap: 10px; padding: 10px 16px; flex-shrink: 0;
          background: #052e2b; border-bottom: 1px solid #10b981; color: #d1fae5; font-size: 1.05rem;
        }
        .ci-live-text { flex: 1; min-width: 0; }
        .ci-dot { width: 12px; height: 12px; border-radius: 50%; background: #34d399; flex-shrink: 0; animation: ci-pulse 1.6s ease-in-out infinite; }
        .ci-bars { display: inline-flex; align-items: flex-end; gap: 3px; height: 16px; }
        .ci-bars span { width: 4px; background: #34d399; border-radius: 2px; animation: ci-bar 0.9s ease-in-out infinite; }
        .ci-bars span:nth-child(2) { animation-delay: 0.15s; }
        .ci-bars span:nth-child(3) { animation-delay: 0.3s; }
        .ci-link-btn {
          background: none; border: 0; color: #a7f3d0; text-decoration: underline; font-size: 1rem;
          min-height: 44px; padding: 0 6px; cursor: pointer;
        }

        .ci-scroll {
          flex: 1; overflow-y: auto; padding: 18px 16px; display: flex; flex-direction: column; gap: 18px;
          scrollbar-width: thin; scrollbar-color: rgba(148,163,184,0.35) transparent;
        }
        .ci-empty { margin: auto; text-align: center; max-width: 30rem; padding: 12px; }
        .ci-empty-icon {
          display: inline-flex; padding: 16px; border-radius: 9999px; background: #1e293b; color: #c4b5fd; margin-bottom: 12px;
        }
        .ci-empty-title { font-size: 1.5rem; font-weight: 600; margin: 0 0 6px; color: #f8fafc; }
        .ci-empty-body { font-size: 1.05rem; color: #cbd5e1; margin: 0 0 14px; }
        .ci-examples { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
        .ci-example {
          width: 100%; min-height: 52px; padding: 12px 16px; border-radius: 14px; font-size: 1.1rem; text-align: left;
          background: #1e293b; color: #f1f5f9; border: 1px solid #475569; cursor: pointer;
        }
        .ci-example:hover { background: #273449; border-color: #94a3b8; }

        .ci-log { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 18px; }
        .ci-msg { display: flex; gap: 10px; max-width: min(92%, 44rem); }
        .ci-msg-user { align-self: flex-end; flex-direction: row-reverse; }
        .ci-msg-bot { align-self: flex-start; }
        .ci-avatar {
          width: 36px; height: 36px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center;
          background: #0d9488; color: #fff;
        }
        .ci-msg-user .ci-avatar { background: #4f46e5; }
        .ci-avatar-live { background: #dc2626 !important; }
        .ci-bubble {
          padding: 14px 16px; border-radius: 18px; min-width: 0;
          background: #1e293b; border: 1px solid #334155; color: #f8fafc;
        }
        .ci-msg-bot .ci-bubble { border-top-left-radius: 6px; }
        .ci-msg-user .ci-bubble { background: #4338ca; border-color: #6366f1; color: #fff; border-top-right-radius: 6px; }
        .ci-msg-live .ci-bubble { background: #312e81; border-style: dashed; }
        .ci-text { margin: 0; font-size: 1.125rem; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
        .ci-live-label { margin: 0 0 4px; font-size: 0.9rem; font-weight: 700; color: #c7d2fe; }
        .ci-photo { display: block; margin-top: 12px; max-width: 18rem; width: 100%; max-height: 16rem; object-fit: cover; border-radius: 12px; }
        .ci-gallery { margin-top: 12px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
        .ci-gallery img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 10px; background: #0f172a; }
        .ci-read {
          margin-top: 10px; display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 14px;
          border-radius: 9999px; font-size: 1rem; font-weight: 600; cursor: pointer;
          background: #312e81; color: #e0e7ff; border: 1px solid #6366f1;
        }
        .ci-read:hover { background: #3730a3; }
        .ci-typing { display: flex; align-items: center; gap: 10px; font-size: 1.05rem; color: #a7f3d0; }
        .ci-typing-dots { display: inline-flex; gap: 4px; }
        .ci-typing-dots span { width: 8px; height: 8px; border-radius: 50%; background: #34d399; animation: ci-pulse 1.2s ease-in-out infinite; }
        .ci-typing-dots span:nth-child(2) { animation-delay: 0.2s; }
        .ci-typing-dots span:nth-child(3) { animation-delay: 0.4s; }

        .ci-camera {
          align-self: stretch; max-width: 32rem; width: 100%; margin: 0 auto;
          background: #0f172a; border: 2px solid #8b5cf6; border-radius: 18px; padding: 8px;
        }
        .ci-camera-head { display: flex; align-items: center; justify-content: space-between; padding: 2px 4px 8px; }
        .ci-camera-title { display: inline-flex; align-items: center; gap: 8px; font-size: 1.05rem; font-weight: 600; color: #ddd6fe; }
        .ci-camera-view { position: relative; border-radius: 12px; overflow: hidden; background: #000; }
        .ci-camera-hint {
          position: absolute; left: 10px; right: 10px; bottom: 10px; padding: 12px 14px; border-radius: 12px;
          text-align: center; font-size: 1.15rem; font-weight: 600; background: rgba(0,0,0,0.82); color: #fff;
        }
        .ci-camera-hint.is-checking { background: rgba(91,33,182,0.92); }
        .ci-icon-btn {
          min-width: 44px; min-height: 44px; display: inline-flex; align-items: center; justify-content: center;
          border-radius: 12px; background: transparent; color: #e2e8f0; border: 0; cursor: pointer;
        }
        .ci-icon-btn:hover { background: rgba(255,255,255,0.1); color: #fff; }

        .ci-footer {
          flex-shrink: 0; display: flex; flex-direction: column; gap: 10px; padding: 12px 14px;
          padding-bottom: max(12px, env(safe-area-inset-bottom)); background: #0f172a; border-top: 1px solid rgba(255,255,255,0.1);
        }
        .ci-actions { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; }
        .ci-action {
          width: 100%; height: 100%; min-height: 64px; padding: 8px 6px; display: flex; flex-direction: column; align-items: center;
          justify-content: center; gap: 4px; border-radius: 14px; cursor: pointer; font-size: 0.95rem; font-weight: 600;
          line-height: 1.25; text-align: center; color: #f1f5f9; background: #1e293b; border: 1px solid #475569;
        }
        .ci-action:hover { background: #273449; border-color: #94a3b8; }
        .ci-action-who svg { color: #c4b5fd; }
        .ci-action-see svg { color: #a5b4fc; }
        .ci-action-check svg { color: #fcd34d; }
        .ci-action-item svg { color: #fdba74; }
        .ci-action-add-person svg { color: #6ee7b7; }
        .ci-action-add-item svg { color: #93c5fd; }
        .ci-suggestions { list-style: none; margin: 0; padding: 0 0 2px; display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; }
        .ci-suggestions::-webkit-scrollbar { display: none; }
        .ci-chip {
          white-space: nowrap; min-height: 44px; padding: 0 16px; border-radius: 9999px; font-size: 1rem; cursor: pointer;
          background: #1e293b; color: #e2e8f0; border: 1px solid #475569;
        }
        .ci-chip:hover { background: #273449; color: #fff; }
        .ci-error {
          display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 8px 8px 14px;
          border-radius: 14px; background: #450a0a; border: 1px solid #f87171; color: #fee2e2; font-size: 1rem;
        }
        .ci-input-bar {
          display: flex; align-items: flex-end; gap: 10px; padding: 8px; border-radius: 22px;
          background: #1e293b; border: 1px solid #475569;
        }
        .ci-input-bar:focus-within { border-color: #a78bfa; }
        .ci-mic {
          flex-shrink: 0; min-width: 64px; height: 64px; padding: 0 16px; border-radius: 9999px; cursor: pointer;
          display: inline-flex; align-items: center; justify-content: center; gap: 8px; font-size: 1.05rem; font-weight: 700;
          background: #7c3aed; color: #fff; border: 2px solid #a78bfa;
        }
        .ci-mic:hover { background: #6d28d9; }
        .ci-mic.is-on { background: #dc2626; border-color: #fca5a5; animation: ci-ring 1.6s ease-out infinite; }
        .ci-input {
          flex: 1; min-height: 64px; max-height: 12rem; resize: none; padding: 18px 6px; background: transparent; border: 0;
          outline: none; color: #f8fafc; font-size: 1.125rem; line-height: 1.5;
        }
        .ci-input::placeholder { color: #94a3b8; }
        .ci-input.is-live { color: #c7d2fe; font-style: italic; }
        .ci-input:disabled { opacity: 0.6; }
        .ci-send {
          flex-shrink: 0; width: 64px; height: 64px; border-radius: 9999px; cursor: pointer;
          display: inline-flex; align-items: center; justify-content: center; background: #f8fafc; color: #0f172a; border: 0;
        }
        .ci-send:disabled { background: #334155; color: #94a3b8; cursor: not-allowed; }

        @keyframes ci-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
        @keyframes ci-bar { 0%, 100% { height: 5px; } 50% { height: 16px; } }
        @keyframes ci-ring { 0% { box-shadow: 0 0 0 0 rgba(248,113,113,0.7); } 100% { box-shadow: 0 0 0 14px rgba(248,113,113,0); } }
        @media (prefers-reduced-motion: reduce) {
          .ci-dot, .ci-bars span, .ci-typing-dots span, .ci-mic.is-on { animation: none; }
        }
        @media (forced-colors: active) {
          .ci-bubble, .ci-action, .ci-seg-btn, .ci-mic, .ci-send { border: 1px solid CanvasText; }
        }

        @media (max-width: 1023px) { .ci-root { border-left: none; } }
        @media (max-width: 900px) { .ci-actions { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
        @media (max-width: 640px) {
          .ci-header { padding: 6px 8px; }
          .ci-title-row { display: none; }
          .ci-controls { width: 100%; flex-wrap: nowrap; justify-content: space-between; gap: 6px; }
          .ci-live { padding: 0 12px; }
          .ci-live span { display: none; }
          .ci-seg-btn { padding: 0 8px; }
          .ci-lang-full { display: none; }
          .ci-lang-short { display: inline; }
          .ci-actions { gap: 6px; }
          .ci-scroll { padding: 14px 10px; }
          .ci-footer { padding: 8px 10px; }
          .ci-action { min-height: 58px; font-size: 0.875rem; }
          .ci-mic-label { display: none; }
          .ci-mic, .ci-send { width: 56px; min-width: 56px; height: 56px; padding: 0; }
          .ci-input { min-height: 56px; padding: 14px 4px; }
        }
      `}</style>
    </section>
  );
}

export default ChatInterface;
