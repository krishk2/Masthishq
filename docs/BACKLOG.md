# Masthishq backlog: promised vs. built

Audit of the pitch deck, the landing page and the README against the code on
`feature/per-user-data` (December 2026). Each item names the area that owns it
(backend-api, frontend-ui, ai-vision, voice-language, care-reports, qa-release),
a rough estimate, and what "done" means.

Estimates are working time for one person plus review. They are rough:
anything touching real devices, external accounts or real families can take longer.

Status: ✅ works · 🟡 partly there or claimed wrongly · ❌ missing

## 1. Promised and working ✅

| Promise | Where it lives |
|---|---|
| "Who is this?" by live face recognition (FaceNet 512-d) | `app/services/face_service.py`, `/recognize/person` |
| Plays an enrolled person's recorded voice | `audio_base64` on enrolment, played in `App.jsx` |
| Voice in, voice out, talking avatar | browser STT + edge-tts `en-IN-NeerjaNeural` + `AvatarCanvas` |
| Indian-English voice | `app/services/tts_service.py` |
| Push notifications for reminders | `reminder_service.py`, `public/sw.js` |
| Daily memory quiz + caregiver analytics chart | `quiz_service.py`, `CaregiverDashboard.jsx` |
| Suggested caregiver tasks from conversations | `routers/tasks.py` |
| Private care circle per family, care codes, join/leave/rotate | `routers/auth.py`, `CareCirclePanel.jsx` |
| Email/password and Google sign-in, hashed passwords, sessions expire | `auth_service.py`, `google_auth.py` |
| Speech-to-text and scene description on the device (browser) | `moonshineSTT.js`, `whisperSTT.js`, `smolvlmService.js` |
| Works in the browser, add to home screen | `site.webmanifest`, icons |

## 2. Promised but only partly there 🟡

| # | Promise (source) | What is actually there | Owner | Estimate | Done when |
|---|---|---|---|---|---|
| P1 | Reminders at the right time (deck, landing) | `due_time` is stored but ignored; every pending reminder fires on the next 30-second check | backend-api | 0.5–1 day | "8 pm", "tomorrow 9am", daily repeats fire within a minute of the time in the family's timezone; tests cover parsing and firing |
| P2 | Family sends reminders "with photos" (landing) | API `/reminders/add` exists; no screen uses it. Reminders can only be set by voice | frontend-ui (+ backend-api for list/cancel endpoints) | 1 day | Caregiver can create, see, edit and cancel reminders with an optional photo |
| P3 | "Where is my wallet?" by object memory; "YOLOv8 finds objects" (deck) | Objects are matched by a 32×40 grayscale thumbnail, not a vision model; no YOLOv8 anywhere (browser uses TF.js coco-ssd) | ai-vision | 2–3 days | Real image embeddings (e.g. CLIP/MobileNet), a re-enrolment script, ≥80% top-1 on a 50-photo household test set |
| P4 | "Llama 3 on Groq" (deck) | Text model is `openai/gpt-oss-20b`; the vision fallback hard-codes `llama-3.2-11b-vision-preview`, which Groq has likely retired | voice-language | 2–3 hours | Vision fallback uses a current model from config; deck/README name the real models |
| P5 | "Whisper turns speech into text, cloud" (deck) | Speech-to-text actually runs on the device (Moonshine / whisper-tiny.en) and is English-only | voice-language (docs) | 1 hour | Deck and README describe the real pipeline |
| P6 | Quiz "built from the family's own photos" (landing) | Questions are generated from stored memory text; photos are not shown in questions | ai-vision + frontend-ui | 1 day | Person questions show the enrolled photo; answers are scored |
| P7 | "Faces and voices stay inside the home" / on-device AI (deck) | STT and scene description are on-device; face recognition, voice (TTS) and the language model still run on the server or cloud | ai-vision, voice-language | 2–3 weeks | Face embeddings computed in the browser (ONNX) and TTS on device where supported; server fallback kept |
| P8 | Large text and voice "on every screen" (landing) | True for the patient assistant; login, caregiver and quiz screens have no text-size or contrast setting | frontend-ui | 2–3 days | Text-size and high-contrast settings that persist; screen-reader labels on every control; WCAG AA contrast |
| P9 | Caregiver "dashboard for family abroad" (deck, Parivar Plus) | Family abroad can join the care circle and see the dashboard; nothing tailored | care-reports | covered by M3 | — |

## 3. Promised but missing ❌

| # | Promise (source) | Owner | Estimate | Done when |
|---|---|---|---|---|
| M1 | Doctor report, version 1 (deck: "in build"; `/report` today is a stranger-identification page) | care-reports | 3–5 days | Monthly printable report per patient: quiz trend, repeated questions, reminder adherence, notes; "does not diagnose" statement; only circle members can open it |
| M2 | Caregiver alerts (deck "Doctor in the loop") | care-reports + backend-api | 2–3 days | Push to caregivers on missed reminders and on repeated distressed messages, with an opt-out |
| M3 | Weekly caregiver summary (deck) | care-reports | 2–3 days | Weekly email or push digest for each circle |
| M4 | Hindi + one more Indian language (deck roadmap) | voice-language + frontend-ui | 1–2 weeks | UI strings translated; STT, replies and TTS in Hindi and Telugu (edge-tts has hi-IN and te-IN voices); language chosen per user |
| M5 | Empathetic voice: reads prosody and tone (deck roadmap) | voice-language | 3–4 weeks (research) | Pitch/rate/energy features → calm/distressed signal; slower, warmer replies when distressed; feeds M2; evaluated on consented recordings |
| M6 | Works offline (deck "Offline") | frontend-ui (+ P7) | 2 days for the app shell; full offline needs P7 | App opens and shows cached people and reminders without a connection; actions queue and sync |
| M7 | Paid plans: Saathi free (5 people), Parivar ₹499, Parivar Plus ₹999, Care Partner; UPI AutoPay (deck) | backend-api + frontend-ui | 1.5–2 weeks + your Razorpay KYC | Plan limits enforced; Razorpay subscriptions with UPI AutoPay; webhooks; billing page |
| M8 | Consent and DPDP compliance (deck) | backend-api + frontend-ui | 3–5 days + legal review | Consent screen (and consent on behalf of the person), privacy policy, data export, account and data deletion |
| M9 | Mithi Tiny / small on-device Indian-language model (deck) | voice-language | 1 week to evaluate | Benchmarked against the current STT; adopted only if better |

## 4. Not promised, but needed for a real product ⚠️

| # | Gap | Owner | Estimate |
|---|---|---|---|
| N1 | Password reset and email verification (needs an email provider) | backend-api + frontend-ui | 1–2 days |
| N2 | Login rate limiting / lockout against password guessing | backend-api | 0.5 day |
| N3 | Delete my account / download my data (overlaps M8) | backend-api | 1 day |
| N4 | CI on every push: backend tests, frontend lint + build | qa-release | 0.5–1 day |
| N5 | Old tests depend on one machine's files (`tests/test_object_flow.py`, `test_recognition.py`) | qa-release | 0.5 day |
| N6 | Error monitoring and structured logs (no names or transcripts in logs) | qa-release | 1 day |
| N7 | Reminder scheduler runs inside the web process; a second worker would double-send | backend-api | 0.5 day |
| N8 | Deploy this branch: set `SECRET_KEY`, `GOOGLE_CLIENT_ID`, run `migrate_to_circles.py`, rotate the MongoDB password | qa-release prepares, **you run** | 2–3 hours |

Already fixed on this branch: per-user data isolation, the path-traversal hole that
could read `.env`, the broken demo caregiver login, notification icons.

## 5. Not engineering (you)

10-family pilot, care-home pilot, memory-clinic trial with ethics approval, Razorpay
and GST registration, ARDSI / Dementia India Alliance introductions, the five caregiver
calls on the deck (add their dates).

## Suggested order

1. **This week, fix what is already claimed:** P1, P2, P4, P5, N4, N8, then P3.
2. **Next 2–3 weeks:** M1, M2, M3, P6, P8, N1–N3, N7, M8.
3. **Next 1–2 months:** M4, M7, M6, P7.
4. **Research track:** M5, M9.
