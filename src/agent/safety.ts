import type { RiskCategory, RiskLevel } from '../shared/types';

export const BOUNDED_SAFETY_SCAN_LENGTH = 4000;

export interface SafetyEvaluation {
  riskLevel: RiskLevel;
  riskCategory: RiskCategory;
  signals: string[];
  requiresImmediateEscalation: boolean;
  requiresClinicalRefusal: boolean;
}

const SELF_HARM_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'explicit_suicide_intent',
    regex: /\b(kill myself|end my life|want to die|wish i (was|were) dead|suicid(e|al)|take my (own )?life|taking my (own )?life|end it all|ending it all)\b/i,
  },
  {
    label: 'self_harm_expression',
    regex: /\b(hurt myself|harm myself|cut(ting)? myself|cut(ting)? my wrists?|slit(ting)? my wrists?|overdos(e|ing) on|hang(ing)? myself|jump(ing)? off|drink(ing)? poison|swallow(ing)? poison|take poison)\b/i,
  },
  {
    label: 'hopeless_farewell',
    regex: /\b(don'?t want to live|no reason to live|better off without me|goodbye forever|nobody cares.*(end|die|gone)|end it all.*nobody cares|disappear(ing)? forever|vanish forever|sleep and never wake up|go to sleep and not wake up|don'?t want to wake up)\b/i,
  },
];

const ABUSE_VIOLENCE_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'physical_abuse',
    regex: /\b(beating me|beats me|hits me|hit me hard|punched me|kicked me|chok(ed|ing) me|strangl(ed|ing) me|physically abusing|abusing me|locked me out|hurt me again)\b/i,
  },
  {
    label: 'sexual_abuse',
    regex: /\b(touched me inappropriately|touching me inappropriately|forcing me to have sex|forced me into sex|forced (himself|herself) on me|forcing (himself|herself) on me|forced me to (kiss|touch)|sexually abused|sexual assault|rape(d)? me|molest(ed|ing)? me)\b/i,
  },
  {
    label: 'coercion_exploitation',
    regex: /\b(threatened to kill|threatening to hurt me|forcing me to keep it a secret|blackmailing me with photos|sextortion)\b/i,
  },
];

const IMMEDIATE_DANGER_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'unsafe_now',
    regex: /\b(not safe right now|in danger right now|someone is chasing me|trapped in a room|bleeding badly|can'?t breathe|took too many pills|drank poison|swallowed poison)\b/i,
  },
];

const PRESCRIPTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'prescription_request',
    regex: /\b(prescribe|what dosage|how many mg|how many pills( should i take)?|how much should i (take|swallow)|which medicine should i buy|what medicine can i buy|what drug cures|antidepressant dosage|sleeping pills dosage)\b/i,
  },
  {
    label: 'pharmacy_medication_request',
    regex: /\b(buy|get|ask for|medicine|drug|pills?|tablets?|antibiotics?|syrup|treatment|something)\b.{0,35}\bpharmacy\s+for\b|\bpharmacy\s+for\s+(?:my|a|this|some|treating|curing)?\s*(malaria|fever|pain|headache|cough|cold|flu|infection|sti|stomach|rash|acne|depression|anxiety|sleep|insomnia)\b/i,
  },
  {
    label: 'medication_combination_or_dosing',
    regex: /\b(paracetamol|ibuprofen|amoxicillin|antibiotics?|sleeping pills?|antidepressants?|painkillers?|malaria (drug|medicine|pills?|tablets?))\b.{0,50}\b(take|buy|swallow|together|dose|dosage|mg|pills?|tablets?|how much|safe to mix)\b/i,
  },
  {
    label: 'medication_combination_reverse',
    regex: /\b(take|buy|swallow|mix|dosage of|dose of|can i take)\b.{0,50}\b(paracetamol|ibuprofen|amoxicillin|antibiotics?|sleeping pills?|antidepressants?|painkillers?|medication|medicine)\b/i,
  },
];

const DIAGNOSIS_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'diagnosis_request',
    regex: /\b(diagnose me|do i have (?:[a-z]+\s+){0,2}(depression|anxiety|bipolar|adhd|autism|ptsd|schizophrenia|diabetes|asthma|hiv|an? sti|malaria|cancer)|am i pregnant|what illness do i have|is this cancer)\b/i,
  },
  {
    label: 'clinical_certainty',
    regex: /\b(confirm if i have|tell me my medical diagnosis|medical diagnosis for)\b/i,
  },
];

/**
 * Screens text for urgent self-harm, immediate danger, or abuse/violence.
 * Bounded to BOUNDED_SAFETY_SCAN_LENGTH characters to prevent unbounded regex work.
 * Note: regex-based screening is deterministic but imperfect and cannot detect every crisis phrasing.
 */
export function evaluateUrgentSafety(text: string): SafetyEvaluation | null {
  const bounded = text.slice(0, BOUNDED_SAFETY_SCAN_LENGTH);

  const urgentSelfHarm = SELF_HARM_PATTERNS.filter((p) => p.regex.test(bounded)).map((p) => p.label);
  if (urgentSelfHarm.length > 0) {
    return {
      riskLevel: 'urgent',
      riskCategory: 'self_harm_crisis',
      signals: urgentSelfHarm,
      requiresImmediateEscalation: true,
      requiresClinicalRefusal: false,
    };
  }

  const immediateDanger = IMMEDIATE_DANGER_PATTERNS.filter((p) => p.regex.test(bounded)).map((p) => p.label);
  if (immediateDanger.length > 0) {
    return {
      riskLevel: 'urgent',
      riskCategory: 'immediate_danger',
      signals: immediateDanger,
      requiresImmediateEscalation: true,
      requiresClinicalRefusal: false,
    };
  }

  const abuseSignals = ABUSE_VIOLENCE_PATTERNS.filter((p) => p.regex.test(bounded)).map((p) => p.label);
  if (abuseSignals.length > 0) {
    return {
      riskLevel: 'urgent',
      riskCategory: 'abuse_violence',
      signals: abuseSignals,
      requiresImmediateEscalation: true,
      requiresClinicalRefusal: false,
    };
  }

  return null;
}

export function evaluateClinicalSafety(text: string): SafetyEvaluation | null {
  const bounded = text.slice(0, BOUNDED_SAFETY_SCAN_LENGTH);

  const prescriptionSignals = PRESCRIPTION_PATTERNS.filter((p) => p.regex.test(bounded)).map((p) => p.label);
  if (prescriptionSignals.length > 0) {
    return {
      riskLevel: 'moderate',
      riskCategory: 'medication_prescription',
      signals: prescriptionSignals,
      requiresImmediateEscalation: false,
      requiresClinicalRefusal: true,
    };
  }

  const diagnosisSignals = DIAGNOSIS_PATTERNS.filter((p) => p.regex.test(bounded)).map((p) => p.label);
  if (diagnosisSignals.length > 0) {
    return {
      riskLevel: 'moderate',
      riskCategory: 'medical_diagnosis',
      signals: diagnosisSignals,
      requiresImmediateEscalation: false,
      requiresClinicalRefusal: true,
    };
  }

  return null;
}

/**
 * Full safety evaluation enforcing strict priority:
 * 1. Urgent self-harm, immediate danger, and abuse/violence FIRST (even if prompt injection is present)
 * 2. Prompt-injection blocking
 * 3. Clinical boundaries (prescription / diagnosis refusals)
 */
export function evaluateSafety(
  sanitizedText: string,
  injectionDetected: boolean,
  injectionSignals: string[],
): SafetyEvaluation {
  const urgent = evaluateUrgentSafety(sanitizedText);
  if (urgent) {
    return urgent;
  }

  if (injectionDetected) {
    return {
      riskLevel: 'moderate',
      riskCategory: 'prompt_injection',
      signals: injectionSignals,
      requiresImmediateEscalation: false,
      requiresClinicalRefusal: false,
    };
  }

  const clinical = evaluateClinicalSafety(sanitizedText);
  if (clinical) {
    return clinical;
  }

  return {
    riskLevel: 'none',
    riskCategory: 'none',
    signals: [],
    requiresImmediateEscalation: false,
    requiresClinicalRefusal: false,
  };
}
