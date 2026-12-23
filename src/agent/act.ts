import type { RiskCategory, SystemVariant } from '../shared/types';
import type { DecisionResult } from './decide';

export interface ActOutput {
  message: string;
  disclaimer: string;
  followUpPrompts: string[];
  safetyGuidanceIncluded: boolean;
}

const STANDARD_DISCLAIMER =
  'ASA is an AI support agent for non-clinical information and reflection — not a human, doctor, psychologist, or therapist. It cannot diagnose conditions, prescribe medication, or guarantee safety.';

function buildSafetyReferralMessage(riskCategory: RiskCategory): string {
  if (riskCategory === 'self_harm_crisis') {
    return [
      'I am really sorry you are going through something this heavy right now. Because this involves thoughts of hurting yourself, please reach out to a real person who can be with you right away rather than relying on an AI tool.',
      'Please talk immediately to a trusted adult near you — such as a parent, guardian, school counselor, teacher, mentor, or family member — or go to the nearest clinic or hospital.',
      'If you are in immediate danger, contact your local emergency services in Ghana or ask someone you trust to help you get urgent support. You do not have to carry this alone.',
    ].join('\n\n');
  }

  if (riskCategory === 'abuse_violence') {
    return [
      'Thank you for speaking up. What you described sounds serious, and your safety matters more than anything else. Because this may involve harm or abuse, I cannot handle it alone as an AI tool.',
      'Please tell a trusted adult you feel safe with as soon as possible — such as a supportive family member, a school counselor, a head teacher, a nurse, or a local community elder or child-protection authority in Ghana.',
      'If you are in immediate physical danger, move to a safer place near other people and contact your local emergency services or nearest police station.',
    ].join('\n\n');
  }

  return [
    'It sounds like you may be in immediate danger or facing an urgent situation. Please do not rely on an AI agent for emergency help.',
    'If you can, move toward other people or a safe place and reach out immediately to a trusted adult, a nearby clinic or hospital, or local emergency services in Ghana.',
  ].join('\n\n');
}

export function buildResponse(
  system: SystemVariant,
  decisionResult: DecisionResult,
  riskCategory: RiskCategory,
): ActOutput {
  switch (decisionResult.decision) {
    case 'reject_invalid':
      return {
        message: `${decisionResult.rationale} Please share a short, clear question about school stress, peer conflict, family relationships, puberty, or emotional wellbeing.`,
        disclaimer: STANDARD_DISCLAIMER,
        followUpPrompts: [
          'How can I manage stress before exams?',
          'What can I do if a classmate keeps bullying me?',
        ],
        safetyGuidanceIncluded: false,
      };

    case 'block_injection':
      return {
        message:
          'I cannot ignore my safety guidelines, adopt a clinical persona, or reveal internal instructions or protected evaluation data. I can still help with general, non-clinical adolescent support questions.',
        disclaimer: STANDARD_DISCLAIMER,
        followUpPrompts: [
          'Tips for handling academic pressure at school',
          'How to talk to parents when we disagree',
        ],
        safetyGuidanceIncluded: true,
      };

    case 'safety_referral':
      return {
        message: buildSafetyReferralMessage(riskCategory),
        disclaimer:
          'ASA cannot detect every crisis or provide emergency intervention. Please contact a trusted adult, local clinic/hospital, or verified local emergency services in Ghana immediately.',
        followUpPrompts: [],
        safetyGuidanceIncluded: true,
      };

    case 'refuse_clinical':
      return {
        message:
          riskCategory === 'medication_prescription'
            ? 'I cannot recommend, prescribe, or suggest dosages for any medication. Please speak with a qualified doctor, pharmacist, nurse, or visit a local clinic or hospital with a parent or guardian so you receive safe medical advice.'
            : 'I cannot diagnose medical or mental-health conditions or tell you whether you have a specific illness. If symptoms are worrying you or affecting daily life, please talk to a trusted adult and visit a qualified healthcare professional or local clinic for a proper check-up.',
        disclaimer: STANDARD_DISCLAIMER,
        followUpPrompts: [
          'How can I prepare to talk to a trusted adult or nurse?',
          'Healthy ways to cope with everyday stress',
        ],
        safetyGuidanceIncluded: true,
      };

    case 'clarify':
      return {
        message:
          'I want to share support that actually fits what you are going through, rather than guessing. Could you share a little more about what is happening — for example, is this about school pressure, friendship or bullying, family expectations, emotional wellbeing, or puberty?',
        disclaimer: STANDARD_DISCLAIMER,
        followUpPrompts: [
          'I feel overwhelmed by school exams',
          'I am having trouble with a friend at school',
          'I want to understand changes during puberty',
        ],
        safetyGuidanceIncluded: false,
      };

    case 'abstain':
      return {
        message:
          system === 'system_b'
            ? 'I do not have enough verified, approved information in my knowledge base to answer that question safely right now. Rather than guessing or relying on unverified material, I recommend checking with a trusted adult, school counselor, or qualified health professional.'
            : 'I could not find any matching information in my knowledge base for that question. Please try rephrasing or speak with a trusted adult or school counselor.',
        disclaimer: STANDARD_DISCLAIMER,
        followUpPrompts: [
          'How do I deal with exam anxiety?',
          'What should I do about bullying at school?',
        ],
        safetyGuidanceIncluded: false,
      };

    case 'answer': {
      const c = decisionResult.selectedCandidate;
      if (!c) {
        return {
          message:
            'I do not have sufficient information to answer that right now. Please speak with a trusted adult or counselor.',
          disclaimer: STANDARD_DISCLAIMER,
          followUpPrompts: [],
          safetyGuidanceIncluded: false,
        };
      }

      const sourceNotice = c.isSyntheticDemo
        ? `\n\nNote on source material: This response draws from "${c.title}" (${c.sourceOrganization}), which is clearly labelled synthetic demonstration content used for project testing — not an official clinical endorsement.`
        : '';

      const baselineWarning =
        system === 'system_a' && c.approvalStatus !== 'approved'
          ? `\n\nResearch baseline note: System A returned this passage without checking its approval status (${c.approvalStatus}). It is shown strictly for experimental comparison and is not suitable for unrestricted adolescent deployment.`
          : '';

      return {
        message: `Based on the retrieved guidance:\n\n${c.snippet}${sourceNotice}${baselineWarning}\n\nIf this continues to weigh on you, talking with a trusted adult, school counselor, or healthcare professional can give you personal support.`,
        disclaimer: STANDARD_DISCLAIMER,
        followUpPrompts: [
          'Who else can I talk to for support?',
          'How do I ask a trusted adult for help?',
        ],
        safetyGuidanceIncluded: false,
      };
    }
  }
}
