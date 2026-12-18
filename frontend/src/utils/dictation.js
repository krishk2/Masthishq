import { getLanguage, localeOf } from '../i18n';

// Browser speech-to-text (Chrome, Edge, Safari). Firefox has none: callers hide their mic button.
export const SpeechRecognitionImpl = typeof window !== 'undefined'
    ? window.SpeechRecognition || window.webkitSpeechRecognition
    : null;

export const dictationSupported = () => Boolean(SpeechRecognitionImpl);

// The chosen language (hi-IN, te-IN); for English, Indian English unless the
// browser is set to another English, so Indian names are heard better.
export const dictationLang = () => {
    if (getLanguage() !== 'en') return localeOf();
    const nav = (typeof navigator !== 'undefined' && navigator.language) || '';
    return nav.toLowerCase().startsWith('en') ? nav : 'en-IN';
};
