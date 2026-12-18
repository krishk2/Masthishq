/**
 * Screen and spoken texts in English, Hindi and Telugu, and the chosen language.
 *
 * The language is kept in localStorage (masthishq.lang) and, when signed in, on
 * the account (PUT /auth/language), so replies and voices on the server match.
 * The Hindi and Telugu texts should be checked by native speakers.
 */
import { useSyncExternalStore } from 'react';
import { apiClient } from './services/apiClient';

export const LANG_KEY = 'masthishq.lang';
const SPEECH_LANG_KEY = 'masthishq.speechLang'; // read by cloudSTT.js

export const LANGUAGES = [
  { code: 'en', label: 'English', short: 'EN', locale: 'en-IN' },
  { code: 'hi', label: 'हिन्दी', short: 'हि', locale: 'hi-IN' },
  { code: 'te', label: 'తెలుగు', short: 'తె', locale: 'te-IN' },
];
const CODES = LANGUAGES.map((l) => l.code);

const STRINGS = {
  en: {
    'chat.title': 'Memory Assistant',
    'chat.region': 'Conversation with your memory assistant',
    'chat.log': 'Messages',
    'chat.empty.title': 'How can I help you today?',
    'chat.empty.body': 'Press the big microphone and ask, or type below. For example:',
    'chat.you': 'You said',
    'chat.assistant': 'Assistant said',
    'chat.readAloud': 'Read aloud',
    'chat.photo': 'Photo from your memories',
    'chat.photoN': 'Memory photo {n}',
    'chat.thinking': 'Thinking…',
    'chat.listening': "I'm listening…",
    'chat.understanding': 'Understanding what you said…',
    'chat.speakWhenReady': 'Speak whenever you are ready.',
    'chat.oneMoment': 'One moment…',
    'chat.placeholder': 'Type your question here',
    'chat.placeholderListening': 'Listening…',
    'chat.inputLabel': 'Your question',
    'chat.send': 'Send',
    'chat.mic': 'Speak',
    'chat.micStop': 'Stop listening',
    'chat.micHint': 'Press to speak',
    'chat.handsFree': 'Hands-free',
    'chat.handsFreeOn': 'Hands-free on',
    'chat.handsFreeHelp': 'Keep listening: talk to me without pressing anything',
    'chat.endHandsFree': 'Stop hands-free',
    'chat.live.speaking': 'Speaking. You can talk any time to interrupt.',
    'chat.live.processing': 'Working on it…',
    'chat.live.listening': 'Listening. Speak naturally.',
    'chat.hearing': 'Hearing: "{text}"',
    'chat.dismiss': 'Dismiss',
    'chat.more': 'More actions',
    'chat.actions': 'Quick actions',
    'chat.suggestions': 'Suggested questions',
    'chat.textSize': 'Text size',
    'chat.language': 'Language',
    'chat.gpu': 'Fast mode (graphics card) is on',
    'chat.cpu': 'Running on the processor. Tap for fast mode.',
    'action.whoIsThis': 'Who is this?',
    'action.whatIsThis': 'What do I see?',
    'action.check': 'Check what I hold',
    'action.object': 'Recognise an item',
    'check.question': 'Is this the right one to take now?',
    'action.addPerson': 'Add a person',
    'action.addItem': 'Add an item',
    'camera.title.person': 'Looking for a face',
    'camera.title.object': 'Looking at an item',
    'camera.title.vlm': 'Describing what I see',
    'camera.title.check': 'Checking what you hold',
    'camera.close': 'Close camera',
    'mic.blocked': 'The microphone is blocked. Please allow the microphone in your browser settings.',
    'mic.error': 'The microphone stopped working. Please try again.',
    'check.start': 'Let me have a look. Hold it up in front of the camera, with the name facing me.',
    'check.noCamera': "I couldn't open the camera. Please allow the camera, or ask your family to check it with you.",
    'check.failed': "I couldn't check it just now. If you're not sure, please ask your family before taking anything.",
    'check.checking': 'Checking…',
    'check.hold': 'Good. Hold it there…',
    'coach.too_dark': "It's a bit dark. Please move nearer a light.",
    'coach.moving': 'Please hold it still for a moment.',
    'coach.blurry': "It's blurry. Please hold it a little further from the camera.",
    'coach.show_item': 'Hold it up in front of the camera, with the name facing me.',
    'coach.closer': 'Please bring it a little closer to the camera.',
    'coach.further': 'Please hold it a little further from the camera.',
    'coach.show_label': 'Please turn it so the printed name faces the camera.',
    'coach.more_light': "It's a bit dark. Please move nearer a light or a window.",
    'coach.hold_still': 'Please hold it still for a moment.',
    'face.none': "I can't see a face clearly. Please try again a little closer.",
    'face.sure': 'This is {who}.',
    'face.maybe': "I think this might be {who}, but I'm not completely sure.",
    'face.unknown': "I don't know this person yet. You can ask your family to add them.",
    'object.known': 'That is your {name}. {where}',
    'object.seen': 'I see {what}.',
    'object.where': 'It is usually in {loc}.',
    'object.unknown': "I don't recognise that object yet.",
    'remembered.item': 'I have remembered your {name}.',
    'remembered.person': 'I have remembered {name}.',
    'size.normal': 'A',
    'size.large': 'A+',
    'size.xlarge': 'A++',
    'size.normalLabel': 'Normal text',
    'size.largeLabel': 'Large text',
    'size.xlargeLabel': 'Largest text',
    'welcome.back': 'Welcome back, {name}! Show me a face or object, or ask me a question.',
    'welcome.new': "Welcome, {name}! I'm Masthishq, your memory companion. I'm right here whenever you need a face recognised, an everyday object found, or someone to talk to.",
    'suggest.whoIs': 'Who is {name}?',
    'suggest.voice': 'Let me hear {name}\'s voice',
    'suggest.notes': 'Tell me about {name}',
    'suggest.who': 'Who is my daughter?',
    'suggest.glasses': 'Where are my glasses?',
    'suggest.tablet': 'Is this my afternoon tablet?',
  },
  hi: {
    'chat.title': 'याद सहायक',
    'chat.region': 'आपके याद सहायक से बातचीत',
    'chat.log': 'संदेश',
    'chat.empty.title': 'आज मैं आपकी क्या मदद करूँ?',
    'chat.empty.body': 'बड़ा माइक बटन दबाकर पूछिए, या नीचे लिखिए। जैसे:',
    'chat.you': 'आपने कहा',
    'chat.assistant': 'सहायक ने कहा',
    'chat.readAloud': 'सुनाइए',
    'chat.photo': 'आपकी यादों से फ़ोटो',
    'chat.photoN': 'याद की फ़ोटो {n}',
    'chat.thinking': 'सोच रही हूँ…',
    'chat.listening': 'मैं सुन रही हूँ…',
    'chat.understanding': 'आपकी बात समझ रही हूँ…',
    'chat.speakWhenReady': 'जब तैयार हों, बोलिए।',
    'chat.oneMoment': 'एक पल…',
    'chat.placeholder': 'अपना सवाल यहाँ लिखिए',
    'chat.placeholderListening': 'सुन रही हूँ…',
    'chat.inputLabel': 'आपका सवाल',
    'chat.send': 'भेजिए',
    'chat.mic': 'बोलिए',
    'chat.micStop': 'सुनना बंद करें',
    'chat.micHint': 'बोलने के लिए दबाइए',
    'chat.handsFree': 'बिना बटन',
    'chat.handsFreeOn': 'बिना बटन चालू',
    'chat.handsFreeHelp': 'लगातार सुनती रहूँ: बिना कुछ दबाए मुझसे बात कीजिए',
    'chat.endHandsFree': 'बिना बटन बंद करें',
    'chat.live.speaking': 'मैं बोल रही हूँ। आप कभी भी बीच में बोल सकते हैं।',
    'chat.live.processing': 'देख रही हूँ…',
    'chat.live.listening': 'सुन रही हूँ। आराम से बोलिए।',
    'chat.hearing': 'सुना: "{text}"',
    'chat.dismiss': 'हटाइए',
    'chat.more': 'और विकल्प',
    'chat.actions': 'जल्दी के काम',
    'chat.suggestions': 'सुझाए गए सवाल',
    'chat.textSize': 'अक्षरों का आकार',
    'chat.language': 'भाषा',
    'chat.gpu': 'तेज़ मोड (ग्राफ़िक्स कार्ड) चालू है',
    'chat.cpu': 'प्रोसेसर पर चल रहा है। तेज़ मोड के लिए दबाइए।',
    'action.whoIsThis': 'यह कौन है?',
    'action.whatIsThis': 'सामने क्या है?',
    'action.check': 'जो पकड़ा है, जाँचिए',
    'action.object': 'सामान पहचानिए',
    'check.question': 'क्या अभी लेने के लिए यह सही वाली है?',
    'action.addPerson': 'व्यक्ति जोड़ें',
    'action.addItem': 'सामान जोड़ें',
    'camera.title.person': 'चेहरा देख रही हूँ',
    'camera.title.object': 'सामान देख रही हूँ',
    'camera.title.vlm': 'जो दिख रहा है, बता रही हूँ',
    'camera.title.check': 'आपने जो पकड़ा है, जाँच रही हूँ',
    'camera.close': 'कैमरा बंद करें',
    'mic.blocked': 'माइक बंद है। कृपया ब्राउज़र की सेटिंग में माइक की अनुमति दीजिए।',
    'mic.error': 'माइक ने काम करना बंद कर दिया। कृपया फिर से कोशिश कीजिए।',
    'check.start': 'मुझे देखने दीजिए। इसे कैमरे के सामने रखिए, नाम मेरी तरफ़ करके।',
    'check.noCamera': 'मैं कैमरा नहीं खोल पाई। कृपया कैमरे की अनुमति दीजिए, या परिवार से साथ में जाँचने को कहिए।',
    'check.failed': 'मैं अभी जाँच नहीं पाई। अगर पक्का न हो, तो कुछ भी लेने से पहले परिवार से पूछ लीजिए।',
    'check.checking': 'जाँच रही हूँ…',
    'check.hold': 'ठीक है। ऐसे ही पकड़े रखिए…',
    'coach.too_dark': 'थोड़ा अँधेरा है। कृपया रोशनी के पास आइए।',
    'coach.moving': 'कृपया इसे एक पल के लिए स्थिर पकड़िए।',
    'coach.blurry': 'धुंधला दिख रहा है। कृपया इसे कैमरे से थोड़ा दूर रखिए।',
    'coach.show_item': 'इसे कैमरे के सामने रखिए, नाम मेरी तरफ़ करके।',
    'coach.closer': 'कृपया इसे कैमरे के थोड़ा पास लाइए।',
    'coach.further': 'कृपया इसे कैमरे से थोड़ा दूर रखिए।',
    'coach.show_label': 'कृपया इसे घुमाइए, ताकि छपा हुआ नाम कैमरे की तरफ़ हो।',
    'coach.more_light': 'थोड़ा अँधेरा है। कृपया रोशनी या खिड़की के पास आइए।',
    'coach.hold_still': 'कृपया इसे एक पल के लिए स्थिर पकड़िए।',
    'face.none': 'मुझे चेहरा साफ़ नहीं दिख रहा। कृपया थोड़ा पास आकर फिर कोशिश कीजिए।',
    'face.sure': 'यह {who} हैं।',
    'face.maybe': 'मुझे लगता है यह {who} हो सकते हैं, पर मुझे पूरा यक़ीन नहीं है।',
    'face.unknown': 'मैं इन्हें अभी नहीं जानती। आप परिवार से इन्हें जोड़ने को कह सकते हैं।',
    'object.known': 'यह आपका {name} है। {where}',
    'object.seen': 'मुझे {what} दिख रहा है।',
    'object.where': 'यह आमतौर पर {loc} में रहता है।',
    'object.unknown': 'मैं इस चीज़ को अभी नहीं पहचानती।',
    'remembered.item': 'मैंने आपका {name} याद रख लिया है।',
    'remembered.person': 'मैंने {name} को याद रख लिया है।',
    'size.normal': 'अ',
    'size.large': 'अ+',
    'size.xlarge': 'अ++',
    'size.normalLabel': 'सामान्य अक्षर',
    'size.largeLabel': 'बड़े अक्षर',
    'size.xlargeLabel': 'सबसे बड़े अक्षर',
    'welcome.back': 'फिर से स्वागत है, {name}! मुझे कोई चेहरा या चीज़ दिखाइए, या कुछ भी पूछिए।',
    'welcome.new': 'स्वागत है, {name}! मैं मस्तिष्क हूँ, आपकी यादों की साथी। चेहरा पहचानना हो, कोई चीज़ ढूँढनी हो या बस बात करनी हो, मैं यहीं हूँ।',
    'suggest.whoIs': '{name} कौन हैं?',
    'suggest.voice': '{name} की आवाज़ सुनाइए',
    'suggest.notes': '{name} के बारे में बताइए',
    'suggest.who': 'मेरी बेटी कौन है?',
    'suggest.glasses': 'मेरा चश्मा कहाँ है?',
    'suggest.tablet': 'क्या यह दोपहर की गोली है?',
  },
  te: {
    'chat.title': 'జ్ఞాపకాల సహాయకురాలు',
    'chat.region': 'మీ జ్ఞాపకాల సహాయకురాలితో మాటలు',
    'chat.log': 'సందేశాలు',
    'chat.empty.title': 'ఈ రోజు మీకు ఎలా సహాయం చేయగలను?',
    'chat.empty.body': 'పెద్ద మైక్ బటన్ నొక్కి అడగండి, లేదా కింద రాయండి. ఉదాహరణకు:',
    'chat.you': 'మీరు అన్నారు',
    'chat.assistant': 'సహాయకురాలు అన్నారు',
    'chat.readAloud': 'చదివి వినిపించు',
    'chat.photo': 'మీ జ్ఞాపకాల నుండి ఫోటో',
    'chat.photoN': 'జ్ఞాపకం ఫోటో {n}',
    'chat.thinking': 'ఆలోచిస్తున్నాను…',
    'chat.listening': 'నేను వింటున్నాను…',
    'chat.understanding': 'మీరు చెప్పింది అర్థం చేసుకుంటున్నాను…',
    'chat.speakWhenReady': 'సిద్ధంగా ఉన్నప్పుడు మాట్లాడండి.',
    'chat.oneMoment': 'ఒక్క క్షణం…',
    'chat.placeholder': 'మీ ప్రశ్న ఇక్కడ రాయండి',
    'chat.placeholderListening': 'వింటున్నాను…',
    'chat.inputLabel': 'మీ ప్రశ్న',
    'chat.send': 'పంపండి',
    'chat.mic': 'మాట్లాడండి',
    'chat.micStop': 'వినడం ఆపు',
    'chat.micHint': 'మాట్లాడటానికి నొక్కండి',
    'chat.handsFree': 'బటన్ లేకుండా',
    'chat.handsFreeOn': 'బటన్ లేకుండా ఆన్',
    'chat.handsFreeHelp': 'ఎప్పుడూ వింటూ ఉంటాను: ఏమీ నొక్కకుండా నాతో మాట్లాడండి',
    'chat.endHandsFree': 'బటన్ లేకుండా ఆపు',
    'chat.live.speaking': 'నేను మాట్లాడుతున్నాను. మీరు ఎప్పుడైనా మధ్యలో మాట్లాడవచ్చు.',
    'chat.live.processing': 'చూస్తున్నాను…',
    'chat.live.listening': 'వింటున్నాను. మామూలుగా మాట్లాడండి.',
    'chat.hearing': 'విన్నాను: "{text}"',
    'chat.dismiss': 'మూసివేయి',
    'chat.more': 'మరిన్ని',
    'chat.actions': 'త్వరిత పనులు',
    'chat.suggestions': 'సూచించిన ప్రశ్నలు',
    'chat.textSize': 'అక్షరాల పరిమాణం',
    'chat.language': 'భాష',
    'chat.gpu': 'వేగవంతమైన మోడ్ (గ్రాఫిక్స్ కార్డ్) ఆన్‌లో ఉంది',
    'chat.cpu': 'ప్రాసెసర్‌పై నడుస్తోంది. వేగవంతమైన మోడ్ కోసం నొక్కండి.',
    'action.whoIsThis': 'వీరు ఎవరు?',
    'action.whatIsThis': 'ఎదురుగా ఏముంది?',
    'action.check': 'పట్టుకున్నది చూడు',
    'action.object': 'వస్తువును గుర్తించు',
    'check.question': 'ఇప్పుడు వేసుకోవాల్సింది ఇదేనా?',
    'action.addPerson': 'వ్యక్తిని చేర్చు',
    'action.addItem': 'వస్తువును చేర్చు',
    'camera.title.person': 'ముఖం కోసం చూస్తున్నాను',
    'camera.title.object': 'వస్తువును చూస్తున్నాను',
    'camera.title.vlm': 'కనిపించేది చెబుతున్నాను',
    'camera.title.check': 'మీరు పట్టుకున్నది చూస్తున్నాను',
    'camera.close': 'కెమెరా మూసివేయి',
    'mic.blocked': 'మైక్ ఆపివేయబడింది. దయచేసి బ్రౌజర్ సెట్టింగ్‌లలో మైక్‌ను అనుమతించండి.',
    'mic.error': 'మైక్ పనిచేయడం ఆగిపోయింది. దయచేసి మళ్ళీ ప్రయత్నించండి.',
    'check.start': 'నన్ను చూడనివ్వండి. దీన్ని కెమెరా ముందు పట్టుకోండి, పేరు నా వైపు ఉండేలా.',
    'check.noCamera': 'కెమెరా తెరవలేకపోయాను. దయచేసి కెమెరాను అనుమతించండి, లేదా మీ కుటుంబ సభ్యులని కలిసి చూడమని అడగండి.',
    'check.failed': 'ఇప్పుడు చూడలేకపోయాను. సందేహంగా ఉంటే, ఏదైనా వేసుకునే ముందు మీ కుటుంబ సభ్యులని అడగండి.',
    'check.checking': 'చూస్తున్నాను…',
    'check.hold': 'బాగుంది. అలాగే పట్టుకోండి…',
    'coach.too_dark': 'కొంచెం చీకటిగా ఉంది. దయచేసి లైట్ దగ్గరికి రండి.',
    'coach.moving': 'దయచేసి ఒక్క క్షణం కదలకుండా పట్టుకోండి.',
    'coach.blurry': 'మసకగా ఉంది. దయచేసి కెమెరా నుండి కొంచెం దూరంగా పట్టుకోండి.',
    'coach.show_item': 'దీన్ని కెమెరా ముందు పట్టుకోండి, పేరు నా వైపు ఉండేలా.',
    'coach.closer': 'దయచేసి దీన్ని కెమెరాకు కొంచెం దగ్గరగా పట్టుకోండి.',
    'coach.further': 'దయచేసి దీన్ని కెమెరా నుండి కొంచెం దూరంగా పట్టుకోండి.',
    'coach.show_label': 'దయచేసి దీని మీద ముద్రించిన పేరు కెమెరా వైపు ఉండేలా తిప్పండి.',
    'coach.more_light': 'కొంచెం చీకటిగా ఉంది. దయచేసి లైట్ లేదా కిటికీ దగ్గరికి రండి.',
    'coach.hold_still': 'దయచేసి ఒక్క క్షణం కదలకుండా పట్టుకోండి.',
    'face.none': 'నాకు ముఖం స్పష్టంగా కనిపించడం లేదు. దయచేసి కొంచెం దగ్గరగా వచ్చి మళ్ళీ ప్రయత్నించండి.',
    'face.sure': 'వీరు {who}.',
    'face.maybe': 'వీరు {who} కావచ్చు అనిపిస్తోంది, కానీ నాకు పూర్తిగా ఖచ్చితంగా తెలియదు.',
    'face.unknown': 'వీరు నాకు ఇంకా తెలియదు. వీరిని చేర్చమని మీ కుటుంబ సభ్యులని అడగవచ్చు.',
    'object.known': 'ఇది మీ {name}. {where}',
    'object.seen': 'నాకు {what} కనిపిస్తోంది.',
    'object.where': 'ఇది సాధారణంగా {loc}లో ఉంటుంది.',
    'object.unknown': 'ఈ వస్తువు నాకు ఇంకా తెలియదు.',
    'remembered.item': 'మీ {name}ను గుర్తుంచుకున్నాను.',
    'remembered.person': '{name}ను గుర్తుంచుకున్నాను.',
    'size.normal': 'అ',
    'size.large': 'అ+',
    'size.xlarge': 'అ++',
    'size.normalLabel': 'మామూలు అక్షరాలు',
    'size.largeLabel': 'పెద్ద అక్షరాలు',
    'size.xlargeLabel': 'అతి పెద్ద అక్షరాలు',
    'welcome.back': 'మళ్ళీ స్వాగతం, {name}! నాకు ఒక ముఖం లేదా వస్తువు చూపించండి, లేదా ఏదైనా అడగండి.',
    'welcome.new': 'స్వాగతం, {name}! నేను మస్తిష్క్, మీ జ్ఞాపకాల తోడు. ముఖం గుర్తించాలన్నా, వస్తువు వెతకాలన్నా, లేదా మాట్లాడాలన్నా, నేను ఇక్కడే ఉన్నాను.',
    'suggest.whoIs': '{name} ఎవరు?',
    'suggest.voice': '{name} గొంతు వినిపించండి',
    'suggest.notes': '{name} గురించి చెప్పండి',
    'suggest.who': 'నా కూతురు ఎవరు?',
    'suggest.glasses': 'నా కళ్ళద్దాలు ఎక్కడ ఉన్నాయి?',
    'suggest.tablet': 'ఇది మధ్యాహ్నం మాత్రేనా?',
  },
};

// --- Chosen language ------------------------------------------------------------

const listeners = new Set();

function readStored() {
  try {
    const saved = localStorage.getItem(LANG_KEY) || localStorage.getItem(SPEECH_LANG_KEY);
    return CODES.includes(saved) ? saved : 'en';
  } catch {
    return 'en';
  }
}

let current = readStored();

function apply(code) {
  if (typeof document !== 'undefined') document.documentElement.lang = code;
}
apply(current);

export const getLanguage = () => current;

export const localeOf = (code = current) => (LANGUAGES.find((l) => l.code === code) || LANGUAGES[0]).locale;

/**
 * Change the language. `remote` (default true) also saves it on the signed-in
 * account; pass false when the value came from the server (sign-in).
 */
export function setLanguage(code, { remote = true } = {}) {
  if (!CODES.includes(code)) return;
  current = code;
  try {
    localStorage.setItem(LANG_KEY, code);
    // Cloud speech-to-text: force Hindi or Telugu; English lets Whisper detect
    // the language, so a sudden Telugu sentence is still understood.
    if (code === 'en') localStorage.removeItem(SPEECH_LANG_KEY);
    else localStorage.setItem(SPEECH_LANG_KEY, code);
  } catch {
    /* private mode: keep it for this page only */
  }
  apply(code);
  listeners.forEach((fn) => fn());
  if (remote && localStorage.getItem('token')) {
    apiClient.put('/auth/language', { language: code }).catch(() => {});
  }
}

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** [language, setLanguage, t] that re-renders when the language changes. */
export function useLanguage() {
  const lang = useSyncExternalStore(subscribe, getLanguage, getLanguage);
  return [lang, setLanguage, (key, vars) => t(key, vars, lang)];
}

/** The text for key in the language (English if missing), with {name} values filled in. */
export function t(key, vars, lang = current) {
  const text = STRINGS[lang]?.[key] ?? STRINGS.en[key] ?? key;
  return vars ? text.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? '')) : text;
}

/** 'hi' or 'te' when the text is written in Devanagari or Telugu script, else null. */
export function scriptLanguage(text) {
  let hi = 0;
  let te = 0;
  for (const ch of text || '') {
    const c = ch.codePointAt(0);
    if (c >= 0x0900 && c < 0x0980) hi++;
    else if (c >= 0x0c00 && c < 0x0c80) te++;
  }
  if (!hi && !te) return null;
  return te >= hi ? 'te' : 'hi';
}
