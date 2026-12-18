/**
 * Speech to text in the cloud: Whisper large-v3 through the backend
 * (POST /voice/transcribe). Much more accurate than the small in-browser models,
 * and it understands Indian English, Hindi, Telugu and many more languages.
 * seamlessVoiceService falls back to on-device Moonshine when this is unavailable.
 */
import { apiClient } from './apiClient';

const SAMPLE_RATE = 16000;
// Optional: 'en', 'hi', 'te'... Unset lets Whisper detect the language.
export const SPEECH_LANG_KEY = 'masthishq.speechLang';

let availability = null;

/** Is cloud speech to text configured on the server? (asked once per page load) */
export function cloudSttAvailable() {
  if (!availability) {
    availability = apiClient
      .get('/voice/status')
      .then((res) => Boolean(res.data?.cloud_stt))
      .catch(() => {
        availability = null; // offline or signed out: ask again next time
        return false;
      });
  }
  return availability;
}

/** 16 kHz mono Float32 samples -> 16-bit PCM WAV file */
export function encodeWav(samples, sampleRate = SAMPLE_RATE) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (offset, str) => [...str].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * @param {Float32Array|Blob} audio 16 kHz mono samples (from the VAD) or a recorded file
 * @returns {Promise<{ text: string, language?: string }>}
 */
export async function transcribeWithCloud(audio, { timeoutMs = 15000 } = {}) {
  if (audio instanceof Float32Array && audio.length < SAMPLE_RATE * 0.25) return { text: '' }; // a click, not speech
  const blob = audio instanceof Blob ? audio : encodeWav(audio);
  const form = new FormData();
  const ext = (blob.type.split('/')[1] || 'wav').split(';')[0].replace('x-', '').replace('mpeg', 'mp3');
  form.append('audio', blob, `speech.${ext}`);
  const lang = localStorage.getItem(SPEECH_LANG_KEY);
  if (lang) form.append('language', lang);
  const res = await apiClient.post('/voice/transcribe', form, { timeout: timeoutMs });
  return { text: (res.data?.text || '').trim(), language: res.data?.language };
}
