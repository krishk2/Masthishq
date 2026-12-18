/**
 * Client-Side NLP Classifier using Compromise
 * Fast (sub-millisecond) rule & part-of-speech parsing to detect
 * immediate vision & person intents right in the browser.
 */
import nlp from 'compromise';

export const INTENTS = {
  SCENE_VLM: 'SCENE_VLM',             // "What is in front of me", "What am I holding"
  IDENTIFY_PERSON: 'IDENTIFY_PERSON', // "Who is this", "Who is standing there"
  FIND_OBJECT: 'FIND_OBJECT',         // "Where are my glasses", "Where did I put my pills"
  CHECK_ITEM: 'CHECK_ITEM',           // "Is this my afternoon tablet?", "Should I take this now?"
  GENERAL_CHAT: 'GENERAL_CHAT',       // Fallback to backend SentenceTransformer router
};

// "is this my ...", "are these the ...", "should I take this", "is it time for this", ...
const CHECK_ITEM_PATTERN = new RegExp([
  String.raw`^(so |and |ok |okay )?(is|are) (this|these|that|those) (the |my |for |a |an |what )`,
  String.raw`^(is|are) it the (right|correct)`,
  String.raw`\b(should|can|do|must) i (take|have|use|drink|wear) (this|these|that|it)\b`,
  String.raw`\bis (it|this) time (for|to take) (this|these|it)\b`,
  String.raw`\bam i holding (my|the|a)\b`,
  String.raw`\bis this (the )?(right|correct) (one|medicine|tablet|pill|thing|bottle)`,
].join('|'));
// "Is this my son?" is about a person: face recognition, not an item check.
const PERSON_WORDS = /\b(son|daughter|wife|husband|grand(son|daughter|child|ma|pa|mother|father)|brother|sister|friend|neighbou?r|doctor|nurse|mother|father|mom|mum|dad|uncle|aunt|aunty|cousin|nephew|niece|man|woman|boy|girl|person|lady|gentleman|him|her|he|she)\b/;

// --- Hindi and Telugu (checked by script; patterns should be reviewed by native speakers) ---
const SP = String.raw`(?:^|[\s,?!।.])`; // a word start (\b does not work for Indic letters)
const HI_PERSON = /(बेटा|बेटी|बेटे|पति|पत्नी|पोता|पोती|नाती|भाई|बहन|दोस्त|डॉक्टर|डाक्टर|माँ|मां|पिता|पापा|मम्मी|चाचा|मामा|चाची|मौसी|आदमी|औरत|लड़का|लड़की|कौन)/;
const TE_PERSON = /(కొడుక|కూతుర|భార్య|భర్త|మనవడ|మనవరాల|అన్న|అక్క|తమ్ముడ|చెల్లి|అమ్మ|నాన్న|స్నేహితు|డాక్టర్|ఆయన|ఆమె|ఎవరు)/;
const INDIC_RULES = [
  // Who is this?
  [INTENTS.IDENTIFY_PERSON, new RegExp(`${SP}(यह|ये|वह|वो)\\s+कौन`)],
  [INTENTS.IDENTIFY_PERSON, new RegExp(`^कौन\\s+(है|हैं)\\s*(यह|ये|वह|वो)`)],
  [INTENTS.IDENTIFY_PERSON, new RegExp(`${SP}(ఇతను|ఈమె|వీరు|ఈయన|ఆయన|ఆమె|ఇతడు)\\s+ఎవరు`)],
  [INTENTS.IDENTIFY_PERSON, new RegExp(`^ఎవరు\\s+(ఇతను|ఈమె|వీరు|ఈయన)`)],
  // What is in front of me? What am I holding?
  [INTENTS.SCENE_VLM, new RegExp(`(सामने|आगे)\\s+क्या`)],
  [INTENTS.SCENE_VLM, new RegExp(`${SP}(यह|ये)\\s+क्या\\s+(है|हैं)`)],
  [INTENTS.SCENE_VLM, new RegExp(`क्या\\s+पकड़ा|क्या\\s+दिख`)],
  [INTENTS.SCENE_VLM, new RegExp(`(ఎదురుగా|ముందు)\\s+ఏ`)],
  [INTENTS.SCENE_VLM, new RegExp(`${SP}ఇది\\s+(ఏమిటి|ఏంటి)`)],
  [INTENTS.SCENE_VLM, new RegExp(`ఏమి\\s+పట్టుకున్నా|ఏం\\s+కనిపిస్తో`)],
];
// Is this my afternoon tablet? Should I take this now?
const HI_CHECK = new RegExp(`^(तो\\s+)?क्या\\s+(यह|ये|यही|वही)\\s|क्या\\s+मैं\\s+(इसे|ये|यह)\\s`);
const TE_CHECK = new RegExp(`^(ఇది|ఇవి|ఇదే)\\s+\\S*.*(ా|నా|ేనా)\\s*\\??$|(ఇది|ఇవి|దీన్ని)\\s+.*(వేసుకోవాలా|తీసుకోవాలా|తాగాలా)`);

function indicIntent(text) {
  const hi = /[\u0900-\u097F]/.test(text);
  const te = /[\u0C00-\u0C7F]/.test(text);
  if (!hi && !te) return null;
  for (const [intent, rule] of INDIC_RULES) if (rule.test(text)) return intent;
  if ((hi && HI_CHECK.test(text)) || (te && TE_CHECK.test(text))) {
    // "क्या यह मेरा बेटा है?" / "ఇది నా కొడుకా?" are about a person.
    if ((hi && HI_PERSON.test(text)) || (te && TE_PERSON.test(text))) return INTENTS.IDENTIFY_PERSON;
    return INTENTS.CHECK_ITEM;
  }
  return null;
}

/**
 * Classify a spoken query into an actionable intent
 * @param {string} text - Spoken user sentence
 * @returns {{ intent: string, confidence: number, matchReason?: string }}
 */
export function classifyWithCompromise(text) {
  if (!text || typeof text !== 'string') {
    return { intent: INTENTS.GENERAL_CHAT, confidence: 0 };
  }

  const cleanText = text.trim().toLowerCase();
  const indic = indicIntent(cleanText);
  if (indic) return { intent: indic, confidence: 0.85, matchReason: 'Hindi/Telugu pattern' };
  const doc = nlp(cleanText);

  // 0. CHECK ITEM: is the thing in hand the right one? (before "what is this")
  // e.g. "is this my afternoon tablet", "should I take this now", "am I holding my glasses"
  const checkMatch = cleanText.match(CHECK_ITEM_PATTERN);
  if (checkMatch && PERSON_WORDS.test(cleanText)) {
    return { intent: INTENTS.IDENTIFY_PERSON, confidence: 0.9, matchReason: 'Is this <person>?' };
  }
  if (checkMatch) {
    return {
      intent: INTENTS.CHECK_ITEM,
      confidence: 0.92,
      matchReason: 'Check the item being held',
    };
  }

  // 1. SCENE VLM: Environmental visual perception
  // e.g., "what is in front of me", "what am I holding", "what is this thing", "describe what you see"
  if (
    doc.has('what [is|are] (in front of|holding|looking at|seeing)') ||
    doc.has('(describe|look at) (this|that|room|scene|object|item|table|desk|counter)') ||
    doc.has('what [is|are] (this|these|that|those) [thing|item|object|stuff]?') ||
    doc.has('what am i (holding|looking at|wearing|seeing)') ||
    doc.has('what do you (see|notice)') ||
    doc.has('what can you (see|notice)') ||
    doc.has('tell me what you (see|notice)') ||
    doc.has('what is on the (table|desk|counter|floor|wall|shelf)') ||
    cleanText.includes('what do you see') ||
    cleanText.includes('what can you see') ||
    cleanText.includes('what am i seeing') ||
    cleanText.includes('describe what you see') ||
    cleanText.includes('what is in front') ||
    cleanText.includes("what's in front") ||
    cleanText.includes('what is around') ||
    cleanText.includes("what's around") ||
    cleanText.startsWith('what is this') ||
    cleanText.startsWith("what's this") ||
    cleanText.startsWith('look at') ||
    cleanText.startsWith('can you see') ||
    cleanText.startsWith('describe the scene')
  ) {
    return {
      intent: INTENTS.SCENE_VLM,
      confidence: 0.95,
      matchReason: 'Visual scene/object inquiry',
    };
  }

  // 2. IDENTIFY PERSON: Face recognition query
  // e.g., "who is this", "who is that man", "do I know her", "who is standing there"
  if (
    doc.has('(who|whose|whom) [is|are] (this|that|he|she|they|standing|walking)') ||
    doc.has('do i know (him|her|them|this person|that person|who this is)') ||
    doc.has('who is (in front of me|next to me|with me)') ||
    cleanText.startsWith('who is this') ||
    cleanText.startsWith("who's this") ||
    cleanText.startsWith('who is that') ||
    cleanText.startsWith("who's that") ||
    cleanText.startsWith('who is he') ||
    cleanText.startsWith('who is she')
  ) {
    return {
      intent: INTENTS.IDENTIFY_PERSON,
      confidence: 0.95,
      matchReason: 'Person identification inquiry',
    };
  }

  // 3. FIND OBJECT: Memory retrieval for personal item location
  // e.g., "where did I leave my medicine", "where are my keys"
  if (
    doc.has('(where|where is|where are|where did i (put|leave|keep)) (my|the) [Noun]') ||
    doc.has('(find|locate|help me find) (my|the) [Noun]') ||
    cleanText.startsWith('where are my') ||
    cleanText.startsWith("where's my") ||
    cleanText.startsWith('where is my') ||
    cleanText.startsWith('where did i put')
  ) {
    return {
      intent: INTENTS.FIND_OBJECT,
      confidence: 0.9,
      matchReason: 'Item location recall',
    };
  }

  // 4. Default: Let backend SentenceTransformer router handle semantic classification
  return {
    intent: INTENTS.GENERAL_CHAT,
    confidence: 0.5,
    matchReason: 'Defer to backend SentenceTransformer router',
  };
}
