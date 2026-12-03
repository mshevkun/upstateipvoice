import type { Plan } from '../config';
import { adviceTopicFor, composeAcknowledgement, wantsAdvice } from './ack';
import { detectIntent, isCorrection, mergeInterpreterUpdates, updatesFromOwnerText } from './extract';
import { answerCurrentQuestion } from './answer';
import { applyUpdates } from './merge';
import { nextQuestion, repairFusionConflicts } from './questions';
import { scrubAckNotice, scrubPii } from './scrub';
import type { Chip, Fact, InterpreterIntent, InterpreterResponse, NextQuestion } from './types';

// An owner offering patient identifiers. Nothing from it is kept, and the owner is told why.
const PHI_OFFER = /\b(names?|dates? of birth|birth ?dates?|birthdays?|dobs?|social security|ssns?|charts?|medical records?)\b[^.!?]{0,30}\b(of )?(our |my |the )?patients?\b|\bpatients?'? (names|list|records|charts|birthdays|dates of birth)\b/i;
const PHI_WORDS = /\b(dates? of birth|birth ?dates?|birthdays?|dob|ssns?|social security|patient names?|medical records?)\b/i;

const MULTI_SITE = /\b(second|another|third|both|two|three|multiple) (offices|office|locations|location|sites|site)\b|\b(two|three|four|2|3|4) (offices|locations)\b/;

export function interpretTurn(opts: {
    plan: Plan;
    facts: Record<string, Fact>;
    interpreter: InterpreterResponse;
    userText: string;
    question: NextQuestion | null;
    future?: string[];
    correcting?: boolean;
    /** ISO date (YYYY-MM-DD) used to resolve holidays to their next occurrence. Defaults to the clock. */
    today?: string;
}) {
    const cleaned = scrubPii(opts.userText);
    const userText = cleaned.text || opts.userText;
    const hinted = updatesFromOwnerText(userText, opts.question, opts.facts);
    const intent: InterpreterIntent = opts.correcting ? 'correct_information' : detectIntent(userText, opts.interpreter.intent);
    const groqUpdates = opts.interpreter.updates.filter(u => u.operation !== 'set' || u.value != null);
    const scoped = answerCurrentQuestion(opts.question, userText, opts.plan, opts.facts);
    const merged0 = mergeInterpreterUpdates(groqUpdates, hinted, userText, opts.facts, {
        scoped: scoped.updates,
        questionFields: opts.question ? [opts.question.id, ...opts.question.affectedFields, ...opts.question.options.map(o => o.field_id)] : [],
        blocked: scoped.blocked
    });
    // "What do you recommend for after hours? Is an answering service worth it?" is a question, not a choice.
    // Answer it and leave the decision to the owner instead of setting the thing they asked about.
    const advice = wantsAdvice(userText) && !/\b(we('| wi)?ll (go with|use|do)|lets (go with|do)|i want|we want|set (it|that) up)\b/i.test(userText.replace(/['’]/g, ''));
    const adviceField = advice ? adviceTopicFor(userText, opts.question?.id || null) : '';
    const updates = advice ? merged0.filter(u => u.field_id !== adviceField && !(adviceField === 'after.kind' && /^after\./.test(u.field_id))) : merged0;
    const phiOffer = PHI_OFFER.test(userText);
    const unmapped = [...(opts.interpreter.unmapped_facts || [])].map(s => scrubPii(s).text).filter(s => !!s && !PHI_WORDS.test(s));
    const folded = userText.toLowerCase();
    if (/appointment/.test(folded))
        unmapped.push('appointment calls');
    if (/prescription/.test(folded))
        unmapped.push('prescription questions');
    if (/\bfax\b/.test(folded))
        unmapped.push('fax');
    if (/\balarm\b/.test(folded))
        unmapped.push('alarm');
    if (/thanksgiving/.test(folded))
        unmapped.push('Thanksgiving');
    if (/christmas/.test(folded))
        unmapped.push('Christmas');
    if (/snowstorm|snow/.test(folded))
        unmapped.push('snow');
    const merged = applyUpdates(opts.plan, opts.facts, updates, intent, unmapped, { correcting: isCorrection(opts.userText) || !!opts.correcting });
    let nextPlan = repairFusionConflicts(merged.changed ? merged.plan : opts.plan);
    // Multi-location is planned one office at a time. Say so the first time it comes up, and keep it for the installer.
    const multiNotice = MULTI_SITE.test(userText.toLowerCase()) && !/\bnot (a|an|another) (second|new|other)? ?(office|location)/i.test(userText) && !/one office at a time/i.test(nextPlan.policy.notes || '');
    if (multiNotice) {
        const note = 'Multi-location: planned one office at a time' + (/one (main )?number|same number|shared number|callers pick|pick the (location|office)/i.test(userText) ? '; owner wants one main number with a location choice across offices' : '') + '.';
        nextPlan = { ...nextPlan, policy: { ...nextPlan.policy, notes: nextPlan.policy.notes ? nextPlan.policy.notes + '; ' + note : note } };
    }
    const follow = nextQuestion(nextPlan, merged.facts);
    let ack = composeAcknowledgement({
        groqAck: opts.interpreter.acknowledgement,
        accepted: merged.accepted,
        plan: nextPlan,
        facts: merged.facts,
        next: follow,
        unmapped,
        userText
    });
    if (multiNotice) {
        const here = nextPlan.policy.cityState ? 'the ' + nextPlan.policy.cityState.replace(/,.*$/, '') + ' office' : 'one office';
        ack += ' One thing up front: I plan one office at a time, so this plan covers ' + here + '. I noted the shared number and location choice for your installer, and you can plan each other location the same way.';
    }
    if (phiOffer && !cleaned.removed)
        ack = "Please don't send patient names or birth dates. I don't need them to plan your phones, and I don't store them. " + ack.replace(PHI_WORDS, 'patient details');
    if (cleaned.removed) {
        const notice = scrubAckNotice(cleaned.kinds);
        if (notice && !ack.includes(notice))
            ack = notice + ' ' + ack;
    }
    const future = [...new Set([...(opts.future || []), ...merged.futureConsiderations])];
    return { ...merged, plan: nextPlan, follow, ack, intent, future, unmapped };
}

export function chipTurn(opts: {
    plan: Plan;
    facts: Record<string, Fact>;
    chip: Chip;
    future?: string[];
    correcting?: boolean;
}) {
    const prior = opts.facts[opts.chip.field_id];
    // Re-asking reception after "0 + human first" must replace the confirmed zero without a Correct tap.
    const reopenReception = opts.chip.field_id === 'teams.reception.count'
        && opts.chip.operation === 'set'
        && prior?.status === 'confirmed'
        && Number(prior.value) === 0
        && Number(opts.chip.value) > 0;
    const chipCorrects = !!opts.correcting || reopenReception;
    const merged = applyUpdates(opts.plan, opts.facts, [{
        field_id: opts.chip.field_id,
        operation: opts.chip.operation,
        value: opts.chip.operation === 'set' ? opts.chip.value : null,
        evidence: opts.chip.label,
        needs_confirmation: false,
        precision: reopenReception ? 'exact' : undefined
    }], chipCorrects ? 'correct_information' : opts.chip.operation === 'skip' ? 'skip_current' : 'provide_information', [], { correcting: chipCorrects });
    const nextPlan = repairFusionConflicts(merged.changed ? merged.plan : opts.plan);
    const follow = nextQuestion(nextPlan, merged.facts);
    const ack = composeAcknowledgement({
        accepted: merged.accepted,
        plan: nextPlan,
        facts: merged.facts,
        next: follow,
        chip: opts.chip
    });
    return { ...merged, plan: nextPlan, follow, ack, future: opts.future || [] };
}
