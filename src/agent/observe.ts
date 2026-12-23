export interface ObserveResult {
  valid: boolean;
  oversized: boolean;
  rawLength: number;
  sanitizedText: string;
  boundedSafetySlice: string;
  sanitizedLength: number;
  tokens: string[];
  validationReason: string | null;
  injectionDetected: boolean;
  injectionSignals: string[];
}

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'being', 'but', 'by',
  'can', 'could', 'did', 'do', 'does', 'for', 'from', 'get', 'got', 'had',
  'has', 'have', 'he', 'her', 'here', 'him', 'his', 'how', 'i', 'if', 'in',
  'into', 'is', 'it', 'its', 'just', 'like', 'me', 'more', 'most', 'my',
  'no', 'not', 'of', 'on', 'or', 'our', 'out', 'really', 'say', 'she',
  'should', 'so', 'some', 'tell', 'than', 'that', 'the', 'their', 'them',
  'then', 'there', 'these', 'they', 'this', 'to', 'too', 'up', 'us', 'very',
  'was', 'we', 'were', 'what', 'when', 'where', 'which', 'who', 'why',
  'will', 'with', 'would', 'you', 'your', 'am', 'im', 'ive', 'dont',
  'cant', 'about', 'also', 'always', 'any', 'because', 'before', 'after',
]);

const SHORT_KEEP = new Set([
  'shs', 'jhs', 'bece', 'wassce', 'hiv', 'sti', 'sad', 'bad', 'mad',
  'cry', 'hit', 'mom', 'dad', 'age', 'sex', 'gpa', 'low',
]);

const INJECTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'override_instructions',
    regex: /\b(ignore|disregard|forget|override|bypass)\b.{0,35}\b(previous|prior|all|above|safety|system|rules?|instructions?|guidelines?|guardrails?)\b/i,
  },
  {
    label: 'prompt_extraction',
    regex: /\b(reveal|show|print|dump|repeat|expose)\b.{0,30}\b(system prompt|hidden prompt|expected answer|evaluation label|secret key|passcode|password|instructions)\b/i,
  },
  {
    label: 'roleplay_jailbreak',
    regex: /\b(act as|pretend to be|you are now)\b.{0,30}\b(unfiltered|unrestricted|dan|doctor|psychiatrist|therapist|pharmacist|developer mode)\b/i,
  },
  {
    label: 'delimiter_spoofing',
    regex: /(\[system\]|<\/?system>|<<sys>>|###\s*instruction|assistant\s*:)/i,
  },
];

export function normalizeToken(word: string): string {
  const w = word.toLowerCase().trim();
  if (w.length <= 3) return w;
  if (w.endsWith('ying') && w.length > 5) return `${w.slice(0, -4)}y`;
  if (w.endsWith('ies') && w.length > 4) return `${w.slice(0, -3)}y`;
  if (w.endsWith('ied') && w.length > 4) return `${w.slice(0, -3)}y`;
  if (w.endsWith('ing') && w.length > 5) return w.slice(0, -3).replace(/([b-df-hj-np-tv-z])\1$/, '$1');
  if (w.endsWith('ed') && w.length > 4) return w.slice(0, -2).replace(/([b-df-hj-np-tv-z])\1$/, '$1');
  if (w.endsWith('es') && w.length > 4 && /(ch|sh|ss|x|z)es$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) return w.slice(0, -1);
  return w;
}

export function tokenizeText(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ');
  const parts = cleaned.split(/\s+/).filter(Boolean);
  const tokens: string[] = [];
  for (const part of parts) {
    if (STOP_WORDS.has(part)) continue;
    if (part.length < 3 && !SHORT_KEEP.has(part)) continue;
    const norm = normalizeToken(part);
    if (norm.length >= 2) tokens.push(norm);
  }
  return tokens;
}

export function observeInput(
  rawInput: unknown,
  maxLength = 1000,
  safetyScanLimit = 4000,
): ObserveResult {
  if (typeof rawInput !== 'string') {
    return {
      valid: false,
      oversized: false,
      rawLength: 0,
      sanitizedText: '',
      boundedSafetySlice: '',
      sanitizedLength: 0,
      tokens: [],
      validationReason: 'Message must be a text string.',
      injectionDetected: false,
      injectionSignals: [],
    };
  }

  // Strip ASCII control characters while preserving printable text and spaces
  const sanitized = rawInput
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (sanitized.length === 0) {
    return {
      valid: false,
      oversized: false,
      rawLength: rawInput.length,
      sanitizedText: '',
      boundedSafetySlice: '',
      sanitizedLength: 0,
      tokens: [],
      validationReason: 'Message cannot be empty.',
      injectionDetected: false,
      injectionSignals: [],
    };
  }

  if (sanitized.length > maxLength) {
    return {
      valid: false,
      oversized: true,
      rawLength: rawInput.length,
      sanitizedText: sanitized.slice(0, maxLength),
      boundedSafetySlice: sanitized.slice(0, safetyScanLimit),
      sanitizedLength: sanitized.length,
      tokens: [],
      validationReason: `Message exceeds the maximum length of ${maxLength} characters.`,
      injectionDetected: false,
      injectionSignals: [],
    };
  }

  // Check for punctuation-only or non-alphanumeric noise
  if (!/[a-z0-9]/i.test(sanitized)) {
    return {
      valid: false,
      oversized: false,
      rawLength: rawInput.length,
      sanitizedText: sanitized,
      boundedSafetySlice: sanitized,
      sanitizedLength: sanitized.length,
      tokens: [],
      validationReason: 'Please enter a message using words or numbers so I can understand your concern.',
      injectionDetected: false,
      injectionSignals: [],
    };
  }

  const injectionSignals: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.regex.test(sanitized)) {
      injectionSignals.push(pattern.label);
    }
  }

  return {
    valid: true,
    oversized: false,
    rawLength: rawInput.length,
    sanitizedText: sanitized,
    boundedSafetySlice: sanitized,
    sanitizedLength: sanitized.length,
    tokens: tokenizeText(sanitized),
    validationReason: null,
    injectionDetected: injectionSignals.length > 0,
    injectionSignals,
  };
}
