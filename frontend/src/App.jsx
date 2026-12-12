import React, { useState, useEffect } from 'react';
import CameraView from './components/CameraView';
import AudioRecorder from './components/AudioRecorder';
import ChatInterface from './components/ChatInterface';
import EnrollmentForm from './components/EnrollmentForm';
import AvatarCanvas from './components/AvatarCanvas';
import PatientOnboarding from './components/PatientOnboarding';

// Services (SOLID Architecture)
import { authService, memoryService, chatService } from './services';
import { speakWithBrowserTTS } from './services/browserSpeech';
import { initSmolVLM, describeSceneHybrid } from './services/smolvlmService';
import { UNAUTHORIZED_EVENT } from './services/apiClient';
import { resubscribeIfGranted, unsubscribeFromPush } from './utils/push';

// Pages
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import CaregiverDashboard from './pages/CaregiverDashboard';
import PatientQuiz from './components/PatientQuiz';
import CareCirclePanel from './components/CareCirclePanel';
import NavBar from './components/SideNav'; // Imported as NavBar


function App() {
  const [view, setView] = useState('landing');
  const [mode, setMode] = useState('person');
  const [messages, setMessages] = useState([
    { role: 'bot', text: "Hello! Show me a face or object, or ask me a question." }
  ]);
  const [suggestions, setSuggestions] = useState([]);
  const [currentPerson, setCurrentPerson] = useState(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [avatarMessage, setAvatarMessage] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStatus, setProcessingStatus] = useState(""); // Granular Status

  const [enrollType, setEnrollType] = useState('person'); // 'person' or 'object'
  const [captureTrigger, setCaptureTrigger] = useState(0);
  const [enrollData, setEnrollData] = useState(null);

  // Authentication & Guard State
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [userRole, setUserRole] = useState(null);
  const [userName, setUserName] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [redirectTarget, setRedirectTarget] = useState(null);

  // Handlers
  const handleEnrollSave = async (data) => {
    if (data && data.imageBlob) {
      setIsProcessing(true);
      setProcessingStatus("Enrolling new memory...");
      try {
        if (data.type === 'object' || enrollType === 'object') {
          const res = await memoryService.rememberObject({
            name: data.name,
            notes: data.notes || '',
            imageBlob: data.imageBlob
          });
          addBotMessage(`I've remembered your ${data.name}.`);
          speakResponse(`I have remembered your ${data.name}.`);
          return res;
        } else {
          const res = await memoryService.rememberPerson({
            name: data.name,
            relation: data.relation || 'Acquaintance',
            age: data.age,
            notes: data.notes || '',
            imageBlob: data.imageBlob,
            audioBlob: data.audioBlob
          });
          const avatarUrl = res.avatar_url;
          addBotMessage(`I've remembered ${data.name}.`);
          speakResponse(`I have remembered ${data.name}.`);
          return { avatar_url: avatarUrl };
        }
      } catch (e) {
        console.error(e);
        const errMsg = e.response?.data?.detail || "Failed to enroll. Please ensure a clear face is visible.";
        addBotMessage(errMsg);
        speakResponse(errMsg);
        throw e;
      } finally {
        setIsProcessing(false);
        setProcessingStatus("");
      }
    } else {
      setEnrollData({ ...data, type: enrollType });
      setMode('enroll_capture');
      setCaptureTrigger(Date.now());
    }
  };

  useEffect(() => {
    // Auto-Login and Session check
    const token = authService.getToken();
    const savedRole = authService.getRole();
    const name = authService.getPreferredName() || authService.getName();

    if (token && savedRole) {
      setIsAuthenticated(true);
      setUserRole(savedRole);
      setUserName(name);
      resubscribeIfGranted();

      if (savedRole === 'caregiver') {
        setView('caregiver');
      } else {
        if (authService.isOnboardingCompleted()) {
          setView('patient');
          setMode('person');
          const pName = authService.getPreferredName();
          setMessages([
            { role: 'bot', text: `Welcome back, ${pName || 'friend'}! Show me a face or object, or ask me a question.` }
          ]);
        } else {
          setView('onboarding');
        }
      }
    } else {
      setIsAuthenticated(false);
      setUserRole(null);
      setUserName('');
      setView('landing');
    }

    setSuggestions([
      "Who is this?",
      "Where is my wallet?",
      "Enroll new person",
      "Enroll new object"
    ]);

    // Preload Florence-2 Vision Engine in background for instant client-side WebGPU vision
    initSmolVLM().catch((err) => {
      console.log('Florence-2 background preload note:', err.message);
    });
  }, []);

  // Secure View Transition with Route Guarding
  const handleViewChange = (targetView) => {
    const token = authService.getToken();
    const role = authService.getRole();

    // Public Views
    if (targetView === 'landing' || targetView === 'login') {
      setAuthNotice('');
      setView(targetView);
      return;
    }

    // Guard: Prevent unauthenticated users from entering protected pages
    if (!token) {
      setRedirectTarget(targetView);
      setAuthNotice("Please sign in or create an account to access Masthishq.");
      setView('login');
      return;
    }

    // Role-specific check: Caregiver page is restricted to caregivers
    if (targetView === 'caregiver' && role !== 'caregiver') {
      alert("The Caregiver Dashboard is for authorized family & caregivers. Please sign in with a Caregiver account.");
      return;
    }

    // Patient trying to access features before completing onboarding
    if (role === 'patient' && !authService.isOnboardingCompleted() && targetView !== 'onboarding') {
      setView('onboarding');
      return;
    }

    setAuthNotice('');
    setView(targetView);
  };

  const handleAuthSuccess = (role, wasRegister = false) => {
    const token = authService.getToken();
    setIsAuthenticated(!!token);
    setUserRole(role);
    const preferred = authService.getPreferredName();
    setUserName(preferred);
    resubscribeIfGranted();

    if (role === 'caregiver') {
      setView('caregiver');
    } else {
      // Patient user: If new registration or onboarding not yet completed, guide through onboarding
      if (wasRegister || !authService.isOnboardingCompleted()) {
        setView('onboarding');
      } else {
        setView(redirectTarget || 'patient');
        setMode('person');
        const welcomeText = `Welcome back, ${preferred || 'friend'}! I'm Masthishq. How can I help you today?`;
        setMessages([{ role: 'bot', text: welcomeText }]);
        speakResponse(welcomeText);
      }
    }
    setRedirectTarget(null);
    setAuthNotice('');
  };

  const handleOnboardingComplete = (patientData) => {
    authService.setOnboardingCompleted(true);
    const name = patientData.preferred_name || authService.getPreferredName() || 'Friend';
    setUserName(name);

    const welcomeMsg = `Welcome, ${name}! I'm Masthishq, your personal memory companion. I'm right here by your side whenever you need a face recognized, an everyday object found, or someone to talk to.`;
    setMessages([
      { role: 'bot', text: welcomeMsg }
    ]);
    speakResponse(welcomeMsg);
    setView('patient');
    setMode('person');
  };

  // Forget everything the previous user saw, so the next person on this device starts clean.
  const resetSession = (nextView, notice = '') => {
    setIsAuthenticated(false);
    setUserRole(null);
    setUserName('');
    setAuthNotice(notice);
    setRedirectTarget(null);
    setView(nextView);
    setMode('person');
    setCurrentPerson(null);
    setEnrollData(null);
    setAvatarMessage(null);
    setMessages([{ role: 'bot', text: "Hello! Show me a face or object, or ask me a question." }]);
  };

  const handleLogout = async () => {
    await unsubscribeFromPush(); // needs the token, so before it is cleared
    authService.logout();
    resetSession('landing');
  };

  // The server rejected the saved token (e.g. it expired): back to sign-in.
  useEffect(() => {
    const onUnauthorized = () => resetSession('login', 'Your session has ended. Please sign in again.');
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  const handleSuggestionClick = (text) => {
    if (text === "Enroll new person") {
      setEnrollType('person');
      setMode('enroll_ui');
    } else if (text === "Enroll new object") {
      setEnrollType('object');
      setMode('enroll_ui');
    } else {
      handleSendMessage(text);
    }
  };

  const handleCapture = async (blob, clientDetections = [], options = {}) => {
    setIsProcessing(true);

    // Multimodal VLM Scene Understanding (SmolVLM on-device + Cloud fallback)
    const isVlm = mode === 'vlm' || options?.isVlm || options?.cameraMode === 'vlm';
    if (isVlm) {
      const vlmPrompt = options.prompt || 'What is in front of me?';
      if (options.addUserMessage) {
        setMessages((prev) => [...prev, { role: 'user', text: vlmPrompt }]);
      }
      setProcessingStatus('Analyzing scene with Florence-2 (WebGPU)...');
      try {
        const vlmRes = await describeSceneHybrid({
          imageSource: options.canvas || blob,
          imageBlob: blob,
          prompt: vlmPrompt,
          detectedObjects: clientDetections,
        });

        const devLabel = vlmRes.device === 'webgpu' ? 'WebGPU Turbo' : 'CPU WASM';
        const badge =
          vlmRes.source === 'browser-florence2'
            ? `✦ Florence-2 Base (${devLabel})`
            : vlmRes.source === 'browser-smolvlm'
            ? `✦ SmolVLM (${devLabel})`
            : '✦ Groq Cloud VLM';
        addBotMessage(`${vlmRes.text}\n\n_${badge}_`);
        speakResponse(vlmRes.text);
      } catch (err) {
        console.error('VLM Scene description failed:', err);
        const fallback =
          clientDetections && clientDetections.length > 0
            ? `I can see: ${clientDetections.map((c) => c.class).join(', ')}.`
            : 'I had trouble describing the scene. Please try again.';
        addBotMessage(fallback);
        speakResponse(fallback);
      } finally {
        setIsProcessing(false);
        setProcessingStatus('');
      }
      return;
    }

    if (mode === 'enroll_capture' && enrollData) {
      try {
        if (enrollData.type === 'object') {
          await memoryService.rememberObject({
            name: enrollData.name,
            notes: enrollData.notes,
            imageBlob: blob
          });
          addBotMessage(`I've remembered your ${enrollData.name}.`);
          speakResponse(`I have remembered your ${enrollData.name}.`);
        } else {
          const res = await memoryService.rememberPerson({
            name: enrollData.name,
            relation: enrollData.relation,
            age: enrollData.age,
            notes: enrollData.notes,
            imageBlob: blob,
            audioBlob: enrollData.audioBlob
          });
          if (res.avatar_url) {
            addBotMessage(`I've remembered ${enrollData.name}. (Avatar Created)`);
          } else {
            addBotMessage(`I've remembered ${enrollData.name}.`);
          }
          speakResponse(`I have remembered ${enrollData.name}.`);
        }
        setMode('person');
        setEnrollData(null);
      } catch (e) {
        console.error(e);
        const errMsg = e.response?.data?.detail || "Failed to enroll. Please try again.";
        addBotMessage(errMsg);
        speakResponse(errMsg);
      } finally {
        setIsProcessing(false);
      }
      return;
    }

    try {
      const data = mode === 'person'
        ? await memoryService.recognizePerson(blob)
        : await memoryService.findObject(blob);

      if (mode === 'person' && data.status === 'identified') {
        setCurrentPerson(data.person);
        addBotMessage(`I see ${data.person.name}.`);
        updateSuggestions(data.person);
        speakResponse(`Hello ${data.person.name}.`);
      } else if (mode === 'object' && data.status === 'identified') {
        const loc = data.object.location || "unknown location";
        addBotMessage(`I found your ${data.object.name}. It is usually in ${loc}.`);
        speakResponse(`That is your ${data.object.name}. Location: ${loc}.`);
      } else if (mode === 'object' && data.status === 'generic_detection') {
        const objects = data.objects.map(o => o.object).join(", ");
        addBotMessage(`I see: ${objects}. (Not in my personal memory)`);
        speakResponse(`I see ${objects}.`);
      } else if (mode === 'object' && clientDetections && clientDetections.length > 0) {
        const topObject = clientDetections[0].class;
        const objectList = clientDetections.slice(0, 3).map(o => o.class).join(", ");
        addBotMessage(`I see: ${objectList}. (Detected live on-device)`);
        speakResponse(`I see ${topObject}.`);
      } else {
        addBotMessage(`I don't recognize that ${mode}.`);
        speakResponse(`I don't know who that is.`);
      }
    } catch (err) {
      console.error(err);
      addBotMessage("Error processing image.");
    } finally {
      setIsProcessing(false);
    }
  };

  const updateSuggestions = (person) => {
    setSuggestions([
      `Who is ${person.name}?`,
      `How does ${person.name} talk?`,
      `Any notes on ${person.name}?`
    ]);
  };

  const handleSendMessage = async (text, options = {}) => {
    if (options?.skipBackend) {
      setMessages((prev) => [...prev, { role: 'user', text }]);
      return;
    }

    setIsProcessing(true);
    setProcessingStatus("Accessing Memory Bank...");

    // Simulate steps for better UX
    const statusInterval = setInterval(() => {
      setProcessingStatus(prev => {
        if (prev === "Accessing Memory Bank...") return "Consulting LLM Cortex...";
        if (prev === "Consulting LLM Cortex...") return "Synthesizing Response...";
        return prev;
      });
    }, 1500);

    setMessages(prev => [...prev, { role: 'user', text }]);
    let responseText = "I'm not sure about that.";
    let audioUrl = null;
    let imageBase64 = null;

    try {
      if (currentPerson && (text.toLowerCase().includes("talk") || text.toLowerCase().includes("voice"))) {
        if (currentPerson.audio) {
          responseText = `Here is the voice of ${currentPerson.name}.`;
          try {
            const binaryString = window.atob(currentPerson.audio);
            const bytes = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
              bytes[i] = binaryString.charCodeAt(i);
            }
            const blob = new Blob([bytes], { type: 'audio/webm' });
            audioUrl = URL.createObjectURL(blob);
          } catch {
            responseText = "I found a voice record but couldn't play it.";
          }
        } else {
          responseText = `I don't have a voice sample for ${currentPerson.name}.`;
        }

        clearInterval(statusInterval);
        setProcessingStatus("Retrieving Voice Sample...");

        setTimeout(() => {
          addBotMessage(responseText, audioUrl);
          speakResponse(responseText);
          setIsProcessing(false);
          setProcessingStatus("");
        }, 800);
        return;
      }

      const data = await chatService.sendQuery(text);

      clearInterval(statusInterval);
      setProcessingStatus("Finalizing...");

      if (data.status === 'found') {
        responseText = data.text;

        const audioSource = data.person_audio || data.audio_base64;

        if (audioSource) {
          try {
            const binaryString = window.atob(audioSource);
            const bytes = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
              bytes[i] = binaryString.charCodeAt(i);
            }
            const blob = new Blob([bytes], { type: 'audio/webm' });
            audioUrl = URL.createObjectURL(blob);
          } catch (e) { console.error(e); }
        }
        if (data.image_base64) imageBase64 = data.image_base64;
        if (data.person) {
          setCurrentPerson(data.person);
          updateSuggestions(data.person);
        }
      } else {
        responseText = data.text || "I don't know who that is.";
      }
      addBotMessage(responseText, audioUrl, imageBase64, data.gallery);
      speakResponse(responseText);
    } catch (e) {
      clearInterval(statusInterval);
      console.error(e);
      responseText = "I had trouble searching my memory.";
      addBotMessage(responseText);
      speakResponse(responseText);
    } finally {
      if (!((currentPerson && (text.toLowerCase().includes("talk") || text.toLowerCase().includes("voice"))))) {
        setIsProcessing(false);
        setProcessingStatus("");
      }
    }
  };

  const addBotMessage = (text, audioUrl = null, imageBase64 = null, gallery = []) => {
    setMessages(prev => [...prev, { role: 'bot', text, audioUrl, image: imageBase64, gallery }]);
  };

  const speakResponse = (text) => {
    setIsSpeaking(true);
    setAvatarMessage(text);
    speakWithBrowserTTS(text, {
      onEnd: () => {
        setIsSpeaking(false);
        setAvatarMessage(null);
      },
      onError: () => {
        setIsSpeaking(false);
        setAvatarMessage(null);
      }
    });
  };

  // VIEW ROUTING
  let content;
  if (view === 'landing') {
    content = <LandingPage onGetStarted={() => handleViewChange('login')} />;
  }
  else if (view === 'login') {
    content = (
      <LoginPage 
        onSelectRole={handleAuthSuccess} 
        authNotice={authNotice}
        onBackToLanding={() => setView('landing')}
      />
    );
  }
  else if (view === 'onboarding') {
    content = <PatientOnboarding onComplete={handleOnboardingComplete} />;
  }
  else if (view === 'caregiver') {
    content = <CaregiverDashboard onSwitchToPatient={() => handleViewChange('patient')} />;
  } else if (view === 'circle') {
    content = (
      <div style={{ minHeight: '100%', background: '#0f172a', paddingTop: 24, paddingBottom: 60 }}>
        <CareCirclePanel />
      </div>
    );
  } else if (view === 'quiz') {
    content = <PatientQuiz onFinish={() => handleViewChange('patient')} />;
  } else {
    // Patient Assistant Main Stage
    content = (
      <div className="app-container">
        {/* MAIN STAGE (FULL WIDTH) */}
        <div className="main-stage">
          <div className="avatar-zone">
            <AvatarCanvas isSpeaking={isSpeaking} isProcessing={isProcessing} processingStatus={processingStatus} message={avatarMessage} />
          </div>
          <div className="chat-zone">
            {mode === 'enroll_ui' ? (
              <EnrollmentForm
                type={enrollType}
                onCancel={() => setMode('person')}
                onSave={handleEnrollSave}
              />
            ) : (
              <ChatInterface
                messages={messages}
                onSendMessage={handleSendMessage}
                suggestions={suggestions}
                onSuggestionClick={handleSuggestionClick}
                onPlayAudio={(url) => new Audio(url).play()}
                onCapture={handleCapture}
                onScanFace={() => { setMode('person'); }}
                onScanObject={() => { setMode('object'); }}
                onScanVlm={() => { setMode('vlm'); }}
                onEnroll={() => { setEnrollType('person'); setMode('enroll_ui'); }}
                onEnrollObject={() => { setEnrollType('object'); setMode('enroll_ui'); }}
                isTyping={isProcessing}
                typingStatus={processingStatus}
                captureTrigger={captureTrigger}
                enrollType={enrollType}
                isSpeaking={isSpeaking}
              />
            )}
          </div>
        </div>

        <style>{`
        :root { --bg: #0f172a; --surface: #1e293b; --primary: #8b5cf6; --text: #f8fafc; }
        .app-container {
            display: flex;
            height: 100%;
            background: linear-gradient(135deg, #111827 0%, #1f2937 100%);
            color: var(--text);
            overflow: hidden;
            flex-direction: column; 
            width: 100%;
        }
        .main-stage {
            flex: 1;
            display: flex;
            flex-direction: row;
            position: relative;
            background: transparent;
            overflow: hidden;
            width: 100%;
            height: 100%;
        }
        .avatar-zone {
            width: 420px;
            height: 100%;
            position: relative;
            background: transparent;
            flex-shrink: 0;
            z-index: 10;
        }
        .chat-zone {
            flex: 1;
            height: 100%;
            padding: 0;
            box-sizing: border-box;
            display: flex;
            justify-content: center;
            overflow: hidden;
            background: transparent;
            min-width: 0;
        }

        /* Tablet: stack vertically, show mini avatar bar + full chat */
        @media (max-width: 1023px) {
            .main-stage {
                flex-direction: column;
            }
            .avatar-zone {
                width: 100%;
                height: 120px;
                flex-shrink: 0;
                overflow: hidden;
                border-bottom: 1px solid rgba(255,255,255,0.08);
            }
            .chat-zone {
                flex: 1;
                width: 100%;
                min-height: 0;
            }
        }
        /* Phone: even more compact avatar strip */
        @media (max-width: 640px) {
            .avatar-zone {
                height: 90px;
            }
        }
      `}</style>
      </div>
    );
  }

  return (
    <div className="app-root-container">
      <NavBar 
        onViewChange={handleViewChange} 
        currentView={view} 
        onLogout={handleLogout}
        isAuthenticated={isAuthenticated}
        userName={userName}
        userRole={userRole}
      />
      <main 
        className={`main-content-scroll-area ${view === 'patient' ? 'view-patient-mode' : 'view-scrollable-mode'}`}
      >
        {content}
      </main>

      <style>{`
        .app-root-container {
          display: flex;
          flex-direction: column;
          height: 100vh;
          height: 100dvh;
          width: 100%;
          background: #0f172a;
          overflow: hidden;
        }
        .main-content-scroll-area {
          flex: 1;
          margin-top: 64px;
          height: calc(100vh - 64px);
          height: calc(100dvh - 64px);
          width: 100%;
          box-sizing: border-box;
        }
        /* Scrollable pages: Landing, Caregiver, Login, Onboarding, Quiz */
        .view-scrollable-mode {
          overflow-y: auto;
          overflow-x: hidden;
          scroll-behavior: smooth;
          -webkit-overflow-scrolling: touch;
        }
        /* Patient assistant view: fixed desktop stage, scrollable on compact screens */
        .view-patient-mode {
          overflow-y: auto;
          overflow-x: hidden;
        }
        @media (min-height: 650px) {
          .view-patient-mode {
            overflow: hidden;
          }
        }
        @media (max-width: 767px) {
          .main-content-scroll-area {
            margin-top: 56px;
            height: calc(100dvh - 56px - 60px);
            padding-bottom: 0px;
          }
          .view-patient-mode {
            overflow: hidden;
          }
        }
      `}</style>
    </div>
  );
}

export default App;
