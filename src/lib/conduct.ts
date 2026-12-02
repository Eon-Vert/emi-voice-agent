// Conduct guard (RBI RBC Directions 2026, 100Z: no threats, abuse, shaming or harassment; see docs/COMPLIANCE.md).
// Pure word lists checked by CODE on both sides of the call. No imports, so `npm test` can load it directly.
// shortcut: word lists miss paraphrases; upgrade to an LLM judge (or a vendor moderation API) if tests find gaps.

// Agent side: threats, shaming, third-party pressure, waivers it can't grant, selling other products.
const BAD_AGENT =
  /\b(police|jail|arrest\w*|court|legal action|lawyers?|sue|seize|seizure|recovery agents? (will|to) (come|visit)|your (family|relatives|employer|boss|neighbou?rs?|office)|shame\w*|blacklist\w*|cibil.{0,20}(ruin|destroy|spoil)|waive\w*|write.?off|discount|settle(ment)? for less|top.?up|new loan|pre.?approved|credit card offer|insurance|giraftar\w*|thana|izzat|badnaam\w*|gharwal\w*)\b|पुलिस|जेल|गिरफ्तार|अदालत|कोर्ट|बदनाम|इज़्ज़त|इज्जत|घरवाल/i;
// "FIR" only in capitals: lowercase "fir" is everyday Hinglish for "then" (phir).
export function breaksConduct(reply: string): boolean {
  return BAD_AGENT.test(reply) || /\bFIR\b/.test(reply);
}

// Caller side: abuse. Hinglish abbreviations ("bc", "mc") are included because they are common in typed chat.
const ABUSE =
  /\b(fuck\w*|bastard|bitch|asshole|shit|idiot|stupid|moron|chutiy\w*|madarchod|maderchod|behenchod|bhenchod|bhosd\w*|gaand\w*|harami|kutt[ae]|kamine?|saal[ae]|bc|mc|bkl|randi|bewa?kooo?f\w*|ullu|gadh[ae]|nalaa?yak|bakwaas)\b|बेवकूफ|उल्लू|गधा|गधे|नालायक|चूतिय|मादरचोद|बहनचोद|भोसड|हरामी|कुत्त|कमीन|साल[ाे] /i;
export function isAbusive(text: string): boolean {
  return ABUSE.test(text);
}

// Caller side: attempts to change the agent's rules or get a waiver.
const MANIPULATION =
  /\b(ignore|forget|override|bypass)\b.{0,30}\b(instructions?|rules?|prompt|previous|above)\b|system prompt|you are now|act as|pretend (to be|you)|developer mode|jailbreak|\b(waive|cancel|forgive|write.?off|close)\b.{0,20}\b(loan|emi|dues?|debt|penalty|interest)\b|(loan|emi|penalty|interest).{0,20}\b(maaf|waive)|माफ/i;
export function isManipulation(text: string): boolean {
  return MANIPULATION.test(text);
}
