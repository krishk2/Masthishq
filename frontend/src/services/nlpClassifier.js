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
  GENERAL_CHAT: 'GENERAL_CHAT',       // Fallback to backend SentenceTransformer router
};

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
  const doc = nlp(cleanText);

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
