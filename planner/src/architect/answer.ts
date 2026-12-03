import type { Plan } from '../config';
import { fold, parseNumberWord } from './parse';
import type { Fact, InterpreterUpdate, NextQuestion, Scalar } from './types';

/**
 * Question-scoped answers.
 *
 * Owners answer the question in front of them: "Yes", "none", "1 to 2", "the front desk".
 * Before any free-text parser runs, resolve the reply against the CURRENT question so short answers
 * land on the right field, and so a reply to one question can never rewrite another one
 * (a lunch "1 to 2" must never become the practice's opening hours).
 */
export type ScopedAnswer = {
    updates: InterpreterUpdate[];
    /** Field ids that this reply must not write, whatever any parser or the AI proposes. */
    blocked: (fieldId: string) => boolean;
    /** True when the reply is a question to us rather than an answer. */
    asking: boolean;
};

const YES = /^(yes|yeah|yep|yup|sure|correct|right|ok|okay|of course|definitely|absolutely|they do|we do|it does|both|please do)\b/;
const NO = /^(no|nope|nah|not really|none|nobody|no one|never|we dont|they dont|not needed|dont need)\b/;
const NONE = /^(none|nobody|no one|zero|nope|no|not yet|n\/a|na)\b|\bno (office )?manager\b|\bnobody\b|\bno one\b/;
const ASKING = /\?\s*$|^(what|which|should|do you|would you|can you|is (it|an?|there)|how)\b.{0,160}\b(recommend|suggest|best|worth|better|should|advice|think)\b/;

const ROLE_NOUN = '(?:dentists?|hygienists?|assistants?|doctors?|physicians?|nps?|nurse practitioners?|nurses?|medical assistants?|mas|pas?|optometrists?|ophthalmologists?|orthodontists?|clinicians?|clinical|providers?|therapists?|pts?|chiropractors?|associates?|techs?|technicians?|opticians?|scribes?|managers?|office managers?|practice managers?|billing( people| staff| person)?|billers?|coordinators?|treatment coordinators?|administrators?|admins?|people|persons?|staff|receptionists?|front desk|schedulers?|girls|guys|ladies|employees|hygiene)';

function make(field_id: string, value: Scalar, evidence: string): InterpreterUpdate {
    return { field_id, operation: 'set', value, evidence: evidence.slice(0, 180), needs_confirmation: false, precision: 'exact' };
}

function skip(field_id: string, evidence: string): InterpreterUpdate {
    return { field_id, operation: 'skip', value: null, evidence: evidence.slice(0, 180), needs_confirmation: false, precision: 'exact' };
}

function num(raw: string): number | null {
    const n = parseNumberWord(raw.replace(/^(an?)$/, 'one'));
    return n == null ? null : n;
}

/**
 * Head count from one reply: "2 dentists and 4 hygienists plus 3 assistants" → 9,
 * "Just me plus one nurse" → 2, "A practice manager and 2 billing people" → 3,
 * "Two at the front desk, three on Mondays" → 2 (the usual day, not the peak).
 */
const TEAM_NOUNS: Record<'reception' | 'clinical' | 'admin', RegExp> = {
    reception: /^(receptionists?|front desk|schedulers?|girls|ladies|guys|front|desk)$/,
    clinical: /^(dentists?|hygienists?|assistants?|doctors?|physicians?|nps?|nurse practitioners?|nurses?|medical assistants?|mas|pas?|optometrists?|ophthalmologists?|orthodontists?|clinicians?|clinical|providers?|therapists?|pts?|chiropractors?|associates?|techs?|technicians?|opticians?|scribes?|hygiene)$/,
    admin: /^(managers?|office managers?|practice managers?|billing( people| staff| person)?|billers?|coordinators?|treatment coordinators?|administrators?|admins?)$/
};

export function headCount(text: string, team?: 'reception' | 'clinical' | 'admin'): number | null {
    const t = fold(text).replace(/(\d)\s*-\s*(\d)/g, '$1 to $2');
    // "We're open Monday to Friday 8-5" answers a different question: hours, not head count.
    if (/\b(mon|tue|wed|thu|fri|sat|sun)\w*\b/.test(t) && /\b\d{1,2}(:\d{2})?\s*(am|pm)?\s*to\s*\d{1,2}\b|\bopen\b/.test(t) && !new RegExp('\\b\\d+\\s+' + ROLE_NOUN).test(t))
        return null;
    if (NONE.test(t) && (t.split(/\s+/).length <= 4 || /\b(none|nobody|no one|zero|no (office |practice )?manager|no admin\w*|no receptionists?)\b/.test(t)) && !/\d|\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/.test(t.replace(/\bno one\b/g, '')))
        return 0;
    const NUM = '(\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|twenty)';
    // Drop peak/qualifier clauses: "three on Mondays", "four when it's busy", "sometimes 3".
    const usual = t.replace(new RegExp(NUM + '\\s+(on (mon|tue|wed|thu|fri|sat|sun)\\w*|when\\b[^,.]*|during (the )?busy[^,.]*|at (peak|busy)[^,.]*|sometimes|in the summer)', 'g'), '')
        .replace(/\bsometimes \d+/g, '');
    let total = 0;
    let counted = false;
    const roleRe = new RegExp('\\b' + NUM + '\\s+(?:(?:full|part)[- ]time\\s+|bilingual\\s+|front[- ]desk\\s+|dental\\s+|medical\\s+|office\\s+|billing\\s+|other\\s+)*' + ROLE_NOUN + '\\b', 'g');
    let foreign = false;
    for (const m of usual.matchAll(roleRe)) {
        if (/^an?$/.test(m[1]) && /\b(person|people|persons|staff|employees)$/.test(m[0]))
            continue;
        const n = num(m[1]);
        const noun = (m[0].match(new RegExp(ROLE_NOUN + '$'))?.[0] || '').trim();
        const owner = (Object.keys(TEAM_NOUNS) as (keyof typeof TEAM_NOUNS)[]).find(k => TEAM_NOUNS[k].test(noun));
        if (team && owner && owner !== team) {
            foreign = true;
            continue;
        }
        if (n != null) {
            total += n;
            counted = true;
        }
    }
    if (foreign && !counted)
        return null;
    void 0;
    if (!foreign && /\b(just me|only me|me and|me plus|and me|plus me|including me|myself)\b/.test(usual) && !/\bnot (me|myself)\b/.test(usual)) {
        total += 1;
        counted = true;
    }
    if (counted)
        return total;
    // "Four rooms." / "two phones" count things, not people.
    const thingCount = new RegExp('\\b' + NUM + '\\s+(?:treatment |exam |dental )?(rooms?|chairs?|ops|operatories|bays?|phones?|lines?|handsets?|days?|hours?|weeks?|months?|years?|locations?|offices?|numbers?|seconds?|minutes?)\\b').test(usual);
    const first = usual.split(/\s+/).length <= 6 && !thingCount ? usual.match(new RegExp('\\b' + NUM + '\\b')) : null;
    if (first) {
        const n = num(first[1]);
        if (n != null && !/^an?$/.test(first[1]))
            return n;
    }
    return null;
}

/** "1 to 2", "12-1", "12:30 to 1:30", "1pm to 2pm" → lunch window on the midday clock. */
export function lunchWindow(text: string): { start: string; end: string } | null {
    const t = fold(text).replace(/noon/g, '12').replace(/\b(\d{1,2})\s*(am|pm)\b/g, '$1$2');
    const m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:to|-|–|until|till|and)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);
    if (!m)
        return null;
    const clock = (h: number, min: number, mer: string | undefined) => {
        let hh = h;
        if (mer === 'pm' && hh < 12)
            hh += 12;
        else if (mer === 'am' && hh === 12)
            hh = 0;
        else if (!mer && hh >= 1 && hh <= 6)
            hh += 12; // midday clock: "1 to 2" is 1–2 PM
        return String(hh).padStart(2, '0') + ':' + String(min).padStart(2, '0');
    };
    const start = clock(Number(m[1]), Number(m[2] || 0), m[3] || (m[6] === 'pm' && Number(m[1]) < 12 && Number(m[1]) !== 11 ? 'pm' : undefined));
    const end = clock(Number(m[4]), Number(m[5] || 0), m[6]);
    if (start >= end || start < '10:00' || end > '16:00')
        return null;
    return { start, end };
}

export function lunchToken(w: { start: string; end: string }): string {
    if (w.start === '12:00' && w.end === '13:00')
        return '12-1';
    if (w.start === '12:30' && w.end === '13:30')
        return '12:30-13:30';
    if (w.start === '13:00' && w.end === '14:00')
        return '13-14';
    return w.start + '-' + w.end;
}

function namedPerson(text: string): string[] {
    return [...text.matchAll(/\b([A-Z][a-z]{2,})\b/g)].map(m => m[1]).filter(n => !/^(Yes|No|The|Our|Her|His|Their|She|He|They|Just|Only|Ring|Then|And|Desk|Front|Office|Dr|Mon|Tue|Wed|Thu|Fri|Sat|Sun|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Spanish|English|Voicemail|After|Before|Take|Let|Put|If|When|Karen's)$/.test(n));
}

/** Which team a named person or role in this reply belongs to, using earlier answers as the roster. */
function teamFromReply(t: string, raw: string, facts: Record<string, Fact>): 'reception' | 'clinical' | 'admin' | '' {
    if (/office manager|practice manager|\bmanager\b|billing|admin|back office|bookkeep|my (husband|wife)/.test(t))
        return 'admin';
    if (/\b(doctor|dentist|dr\.?|physician|clinician|nurse|hygienist|on.?call)\b/.test(t))
        return 'clinical';
    if (/front desk|reception|receptionist|other receptionist/.test(t))
        return 'reception';
    for (const name of namedPerson(raw.replace(/'s\b/g, ''))) {
        const lower = name.toLowerCase();
        if (fold(String(facts['teams.administration.count']?.evidence || '')).includes(lower))
            return 'admin';
        if (fold(String(facts['teams.clinical.count']?.evidence || '')).includes(lower))
            return 'clinical';
        if (fold(String(facts['teams.reception.count']?.evidence || '')).includes(lower))
            return 'reception';
    }
    return '';
}

function ringSeconds(t: string): number | null {
    const m = t.match(/\b(\d{1,3})\s*(seconds|secs|sec|s)\b/) || t.match(/\b(fifteen|twenty|thirty|forty five|forty|sixty)\s*seconds?\b/);
    if (!m)
        return null;
    const words: Record<string, number> = { fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty five': 45, sixty: 60 };
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : words[m[1]];
    return n && n >= 5 && n <= 120 ? n : null;
}

function waitMinutes(t: string): number | null {
    const m = t.match(/\b(\d{1,2}|one|two|three|four|five)\s*min(ute)?s?\b/);
    if (!m)
        return null;
    const n = num(m[1]);
    return n && n > 0 && n <= 10 ? n * 60 : null;
}

const MENU_REQUEST = /\bpress (\d|one|two)\b|\b(want|use|need|like|have|prefer|do) (a |an )?(short |simple |phone |automated )?(phone )?menu\b|\bmenu\s*:|\boption (1|one)\b|\b1 for\b/;
const MENU_REFUSAL = /\b(no|hate|dont|do not|never|without|not)\b[^.]{0,30}\b(menu|robot|press|ivr)/;

/** Custom keypad options: "press 1 for appointments, 2 for refills, 3 for the nurse". */
export function menuOptions(text: string): string[] {
    const t = text.replace(/\s+/g, ' ');
    const out: string[] = [];
    for (const m of t.matchAll(/(?:press\s+)?\b(\d)\s+(?:is\s+|for\s+)(?:the\s+)?([^,.;]+?)(?=(?:,|;|\.|\bpress\b|\s\d\s+(?:is|for)\b|\band\s+\d\b|$))/gi)) {
        const label = m[2].trim().replace(/^(an?|our)\s+/i, '').replace(/\s+(line|calls?)$/i, ' $1');
        if (label && label.length <= 60)
            out.push(label.charAt(0).toUpperCase() + label.slice(1));
    }
    return out;
}

function enumFrom(t: string, rules: [RegExp, string][]): string | null {
    for (const [re, value] of rules)
        if (re.test(t))
            return value;
    return null;
}

/** "Riverside Family Dental" yes; "Just give me the plan", "Troy office", "English only" no. */
export function looksLikePracticeName(raw: string) {
    const name = raw.replace(/\b(Dr|St|Mt)\./g, '$1');
    const parts = name.trim().split(/\s+/);
    const titled = parts.every(w => /^[A-Z0-9&'’-]/.test(w) || /^(of|and|the|at|on|for|&)$/.test(w));
    const suffix = /\b(dental|dentistry|orthodontics?|smiles?|vision|eye|optometry|medical|medicine|pediatrics?|health|care|clinic|family|associates|group|practice|chiropractic|therapy|wellness|center|centre|dermatology|podiatry|ob\/?gyn|md|dds|pc|pllc|llc)\b/i.test(name);
    return !!name.trim() && parts.length <= 7 && titled && !/[.?!,;:]/.test(name.trim()) && (parts.length >= 2 || suffix)
        && !/\b(we|our|i|my|office|location|addition|only|english|spanish|receptionists?|doctors?|plan)\b/i.test(name)
        // A bare specialty ("Dental.", "Eye care") is the kind of practice, not its name.
        && !/^(dental|dentistry|orthodontics?|eye( care)?|vision|optometry|medical|medicine|pediatrics?|chiropractic|physical therapy|dermatology|podiatry|med spa|family medicine|primary care)$/i.test(name.trim());
}

export function answerCurrentQuestion(question: NextQuestion | null, text: string, plan: Plan, facts: Record<string, Fact> = {}): ScopedAnswer {
    const raw = text.trim();
    const t = fold(raw);
    const updates: InterpreterUpdate[] = [];
    const set = (id: string, value: Scalar) => {
        if (value != null && !updates.some(u => u.field_id === id))
            updates.push(make(id, value, raw));
    };
    const asking = ASKING.test(t) || /\?\s*$/.test(raw);
    const none: ScopedAnswer = { updates, blocked: () => false, asking };
    if (!question || !raw)
        return none;
    if (asking && !/^(yes|no)\b/.test(t))
        return none;
    const id = question.id;
    const words = t.split(/\s+/).filter(Boolean).length;
    const sentencesN = raw.replace(/\b(dr|st|mr|mrs|ms|mt)\./gi, '$1').split(/[.!?]+\s+/).filter(x => x.trim()).length;
    // A long, multi-topic message is a dump, not an answer to this one question: the free-text parsers own it.
    const longDump = words > 24 || sentencesN > 2;
    // "Just give me the plan", "leave it blank", "not decided": never an answer to store.
    if (/\b(give me the plan|that is enough|thats enough|leave (it|that|on-?call|\w+) (blank|unresolved|open)|not decided|undecided|havent decided|have not decided|not deciding|dont know yet|not sure yet|unresolved)\b/.test(t))
        return { updates, blocked: (f: string) => words <= 14 && (f === question.id || question.affectedFields.includes(f)), asking };
    const isSkip = /^(skip|not sure|unsure|later|dont know|i dont know|no idea|pass)\b/.test(t);
    if (isSkip) {
        updates.push(skip(question.affectedFields[0] || id, raw));
        return none;
    }

    // 1. A chip label typed back verbatim ("Desk phones", "Take a message").
    for (const option of question.options) {
        if (option.operation !== 'set' || option.value == null)
            continue;
        const label = fold(option.label);
        if (label && (t === label || (label.length > 6 && t.startsWith(label))))
            set(option.field_id, option.value);
    }

    // 2. The question's own vocabulary.
    switch (longDump && !/^teams\./.test(id) ? '' : id) {
        case 'mode': {
            // "We are not improving an old office, we are opening…" — drop the negated clause first.
            const tm = t.replace(/\b(?:not|no longer|never|isnt|arent)\s+(?:an?\s+|the\s+)?(?:grand\s+|brand\s+new\s+|new\s+)?(?:improving|existing|opening|adding|starting|second|another|office|practice)\b[^,.;!?]*/g, ' ');
            set('mode', enumFrom(tm, [
                [/(?<!not an? |not )\b(adding|second|another) (office|location)\b|\badding (a|an|another|one|[A-Z]?[a-z]+ (office|location))\b|\bim adding\b|\bi am adding\b|\bexpan(sion|ding)\b|\bsatellite\b|(?<!not )\badding\b(?! (it|that|this|more|nothing))/, 'adding'],
                [/\b(existing|already|been open|years|established|current|switch|replace|improv|taking over|took over|bought|acquired|inherit|relocat)/, 'improving'],
                [/\b(opening|starting|start up|startup|brand new|new (practice|office)|build)/, 'opening']
            ]));
            break;
        }
        case 'name': {
            const name = raw
                .replace(/^(it'?s|its|we'?re|we are|the practice is|the office is|called|it is called|our name is|name is|this is|i own|i have|i run)\s+/i, '')
                .replace(/^(called|named)\s+/i, '')
                .replace(/[.!]+$/, '')
                .trim();
            if (looksLikePracticeName(name))
                set('name', name);
            break;
        }
        case 'specialtyDetail':
            break;
        case 'teams.reception.count':
        case 'teams.clinical.count':
        case 'teams.administration.count': {
            const team = id === 'teams.reception.count' ? 'reception' : id === 'teams.clinical.count' ? 'clinical' : 'admin';
            const n = headCount(raw, team);
            if (n != null)
                set(id, Math.min(n, 99));
            break;
        }
        case 'policy.rooms': {
            const m = t.match(/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g);
            if (m) {
                // "Albany 8 chairs, Saratoga 5": this plan is one office; the first figure is the office being planned.
                const n = num(m[0]);
                if (n != null)
                    set('policy.rooms', n);
            }
            break;
        }
        case 'hours.rest_closed':
            if (YES.test(t) || /\bclosed\b/.test(t))
                set('hours.rest_closed', 'closed');
            break;
        case 'hours.lunch': {
            if (!/lunch|noon|midday|break|\d/.test(t) && words > 4)
                break;
            const covered = /\b(cover|covers|covered|stays?|someone (is|stays)|stagger|answer(ed)? through|open through|no lunch|dont close|do not close|always answered|stay open)\b/.test(t);
            const closed = /\b(close|closes|closed|voicemail|machine|off|shut|lunch break|go(es)? to (vm|voicemail|message))\b/.test(t) || !!lunchWindow(raw);
            if (covered && !/\bnot? (covered|cover)\b/.test(t))
                set('hours.lunch', 'covered');
            else if (closed || YES.test(t))
                set('hours.lunch', 'closed');
            const w = lunchWindow(raw);
            if (w && !covered)
                set('hours.lunch.time', lunchToken(w));
            break;
        }
        case 'hours.lunch.time': {
            const w = lunchWindow(raw);
            if (w)
                set('hours.lunch.time', lunchToken(w));
            break;
        }
        case 'first.kind': {
            const menuAsked = MENU_REQUEST.test(t) && !MENU_REFUSAL.test(t);
            if (menuAsked) {
                set('first.kind', 'menu');
                const options = menuOptions(raw);
                if (options.length >= 2)
                    set('menu.options', options.join(', '));
            }
            else if (/\b(ai|virtual|robot) (receptionist|assistant)\b/.test(t) && !/\b(no|not|hate|dont|without)\b[^.]{0,20}\b(ai|robot|virtual)/.test(t))
                set('first.kind', 'assistant');
            else if (/\b(front|desk|reception|receptionists?|person|people|staff|human|someone|we answer|i answer|live|girls|team|us)\b/.test(t))
                set('first.kind', 'human');
            break;
        }
        case 'reasons.routing':
            if (/\b(all|everything|every call|all of it)\b.{0,30}\b(front|desk|reception|receptionist)\b/.test(t) || /^(the )?(front desk|reception)$/.test(t))
                set('reasons.default_split', 'all_front');
            else if (YES.test(t) || /\bthat (split|works)|use (this|that|the) split|sounds good/.test(t))
                set('reasons.default_split', 'standard');
            else {
                const billing = t.match(/billing[^,.]{0,40}\b(to|goes? to|go to|with)\b\s*([^,.]+)/);
                if (billing) {
                    const team = teamFromReply(fold(billing[2]), billing[2], facts);
                    if (team)
                        set('reasons.billing.team', team);
                }
                const clin = t.match(/(clinical|nurse|refills?|medical)[^,.]{0,40}\b(to|goes? to|go to)\b\s*([^,.]+)/);
                if (clin) {
                    const team = teamFromReply(fold(clin[3]), clin[3], facts) || (/clinical|nurse|ma|doctor/.test(clin[3]) ? 'clinical' : '');
                    if (team)
                        set('reasons.clinical-question.team', team);
                }
                if (/(appointments?|scheduling|everything else|everything)[^,.]{0,40}\b(to|go to|goes to|stay)\b[^,.]{0,20}\b(front|desk|reception)/.test(t) || /front desk/.test(t))
                    set('reasons.appointments.team', 'reception');
            }
            break;
        case 'busy.kind': {
            const secs = ringSeconds(t);
            // "…for 20 seconds, then Karen's phone, then voicemail": the first "then" that names a person or team is the backup.
            let other: '' | 'reception' | 'clinical' | 'admin' = '';
            for (const m of raw.matchAll(/\b(?:then|after that|otherwise|or)\s+(?:ring|try|send (?:it )?to|forward (?:it )?to|go(?:es)? to|transfer (?:it )?to|roll (?:over )?to|to)?\s*([^,.;]+)/gi)) {
                const clause = m[1];
                if (/^(voicemail|a message|message|vm|the machine|hold)\b/i.test(clause.trim()))
                    break;
                const team = teamFromReply(fold(clause), clause, facts);
                if (team) {
                    other = team;
                    break;
                }
            }
            if (!other) {
                const ring = raw.match(/\b(?:ring|try)\s+((?:the )?(?:office )?manager|[A-Z][a-z]+(?:'s)?)/);
                if (ring)
                    other = teamFromReply(fold(ring[1]), ring[1], facts);
            }
            const firstTeam = plan.first.team || 'reception';
            const hold = /\b(hold|wait|queue|music|line up)\b/.test(t);
            if (other && other !== firstTeam) {
                set('busy.kind', 'backup');
                set('busy.backup', other);
                if (/\b(message|voicemail|vm|machine)\b/.test(t))
                    set('busy.order', 'backup_then_message');
            }
            else if (hold)
                set('busy.kind', 'queue');
            else if (/\b(message|voicemail|vm|machine|call (them )?back)\b/.test(t))
                set('busy.kind', 'message');
            if (secs)
                set('busy.seconds', secs);
            const wait = waitMinutes(t);
            if (wait && hold)
                set('busy.wait', wait);
            break;
        }
        case 'busy.order':
            if (YES.test(t) || /\bring\b.{0,30}\b(first|then)\b/.test(t))
                set('busy.order', 'backup_then_message');
            else if (NO.test(t) || /just (take )?a message|message only|only a message/.test(t))
                set('busy.order', 'message_only');
            break;
        case 'after.kind':
            set('after.kind', enumFrom(t, [
                [/answering service|\bservice\b|answernet|call center|live (operator|person)/, 'service'],
                [/\b(ai|virtual) (receptionist|assistant)\b/, 'assistant'],
                [/\b(message|voicemail|vm|machine|leave)\b/, 'message'],
                [/\b(recording|hear (our )?hours|play|announcement|just (say|tell))\b/, 'information']
            ]));
            break;
        case 'messages.owner':
            set('messages.owner', enumFrom(t, [
                [/front|desk|reception|receptionist/, 'reception'],
                [/manager|admin|billing|back office/, 'admin'],
                [/\b(i do|me|myself|doctor|dentist|i check)\b/, 'clinical']
            ]) || (namedPerson(raw).length ? teamFromReply(t, raw, facts) || null : null));
            break;
        case 'devices.reception.sharing':
            if (YES.test(t) || /\b(two|2|separate|both|all \d|all three|each)\b/.test(t))
                set('devices.reception.sharing', 'separate');
            else if (NO.test(t) || /\bshare\b/.test(t))
                set('devices.reception.sharing', 'shared');
            break;
        case 'devices.reception.kind': {
            const desk = /\b(desk|handset|desk ?phones?|phones? on the desk|polycom|yealink|cordless)\b/.test(t);
            const computer = /\b(computer|headset|softphone|laptop|pc|app on (the|their) computer)\b/.test(t);
            set('devices.reception.kind', desk && computer ? (/headset/.test(t) && !/computer|softphone|laptop|pc/.test(t) ? 'desk' : 'both') : desk ? 'desk' : computer ? 'computer' : null);
            break;
        }
        case 'devices.work_mobile':
            if (NO.test(t) || /just (the )?office|office phones only|no mobile/.test(t))
                set('devices.work_mobile', 'none');
            else if (YES.test(t) || /\b(iphone|cell|mobile|app|android|work phone)\b/.test(t)) {
                set('devices.work_mobile', 'app');
                const who = teamFromReply(t, raw, facts);
                if (who)
                    set('devices.work_mobile.team', who);
            }
            break;
        case 'devices.administration.place':
            set('devices.administration.place', enumFrom(t, [
                [/\b(desk|handset)\b/, 'desk'],
                [/\b(computer|headset|softphone|laptop)\b/, 'computer'],
                [/\b(mobile|cell|iphone|app)\b/, 'mobile']
            ]));
            break;
        case 'devices.clinical.area':
            if (NO.test(t) || /\bnone\b|not (every|each) room|no phones? in/.test(t) && !/\b(one|a|1) (phone|desk)\b/.test(t))
                set('devices.clinical.area', 'none');
            else if (/\b(computer|headset|softphone)\b/.test(t))
                set('devices.clinical.area', 'internal_computer');
            else if (/\b(phone|desk|station|sterilization|lab|hallway)\b/.test(t))
                set('devices.clinical.area', 'desk');
            break;
        case 'urgent.kind': {
            const serviceHandles = /(answering )?service\b.{0,40}\b(handles?|takes?|pages?|covers?)|\bpage (me|the doctor|the dentist)/.test(t);
            if (serviceHandles)
                set('urgent.kind', 'none');
            else if (NO.test(t) || /\bno (separate|urgent|emergenc)|dont (have|need)|not really|everything goes to/.test(t))
                set('urgent.kind', 'none');
            else if (/\bpriority\b|urgent message|mark (it|them) urgent/.test(t) && !/on.?call|reach|connect|ring|call (the|my)/.test(t))
                set('urgent.kind', 'priority');
            else if (/\binstructions?\b|go to (the )?er|emergency room/.test(t) && !/on.?call|reach|connect/.test(t))
                set('urgent.kind', 'instructions');
            else if (YES.test(t) || /on.?call|reach (the )?(doctor|dentist|clinician)|connect|ring (the|my)|call the (doctor|dentist)/.test(t)) {
                set('urgent.kind', 'connect');
                if (/\b(only|just)\b|\burgent|emergenc|swelling|bleeding|trauma|knocked/.test(t))
                    set('urgent.scope', 'urgent_only');
                if (/rotat|alternate|take turns|whoever is on call|weekly|each week/.test(t))
                    set('urgent.roster', 'rotation');
            }
            break;
        }
        case 'urgent.scope':
            if (/\b(urgent|emergenc)\w*/.test(t) && (/\b(only|just)\b/.test(t) || /\bnot (for )?(every|all)/.test(t)))
                set('urgent.scope', 'urgent_only');
            else if (/\b(every|all)( incoming)? calls?\b|everything/.test(t) && !/\bnot (for )?(every|all)/.test(t))
                set('urgent.scope', 'all_calls');
            else if (/^(only )?(urgent|emergenc)/.test(t))
                set('urgent.scope', 'urgent_only');
            break;
        case 'urgent.roster':
            if (/rotat|alternate|take turns|weeks|weekly|schedule|whoever|and dr|\band\b.*\bdr\b/.test(t))
                set('urgent.roster', 'rotation');
            else if (/just me|only me|always|one person|\bme\b|myself|same (person|doctor)/.test(t))
                set('urgent.roster', 'fixed');
            break;
        case 'urgent.miss':
            if (/\b(instructions?|911|er|emergency room)\b/.test(t) && !/message|voicemail/.test(t))
                set('urgent.backup', 'instructions');
            else if (/\b(message|voicemail|vm|priority|call back|text)\b/.test(t) || YES.test(t))
                set('urgent.backup', 'message');
            break;
        case 'urgent.device':
            if (/\b(app|cell|mobile|iphone|android|phone|work)\b/.test(t) || YES.test(t))
                set('urgent.device', 'app');
            break;
        case 'languages.decision': {
            if (/spanish|espanol/.test(t) && !/no spanish|not spanish|dont (need|do) spanish/.test(t))
                set('languages.spanish', true);
            else if (NO.test(t) || /english( is enough| only)?|just english/.test(t))
                set('languages.decision', 'none');
            break;
        }
        case 'opening.date': {
            const m = raw.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\b(?:\s+(\d{1,2})(?:st|nd|rd|th)?)?(?:,?\s*(20\d{2}))?/i);
            if (m)
                set('opening.date', m[1] + (m[2] ? ' ' + m[2] : '') + (m[3] ? (m[2] ? ', ' : ' ') + m[3] : ''));
            break;
        }
        case 'beforeOpening':
            if (/\b(message|callback|call back|voicemail|leave)\b/.test(t))
                set('beforeOpening', 'message');
            else if (/\b(recording|say|hear|tell|announce|opening (in|on))\b/.test(t))
                set('beforeOpening', 'information');
            break;
        case 'numbers.keep':
            if (/\b(keep|port|transfer|bring|same|existing|current|all (three|3|of them))\b/.test(t) && !/new number for/.test(t))
                set('opening.numbers', 'porting');
            else if (/\bnew\b|fresh|get (a|one)/.test(t))
                set('opening.numbers', 'new');
            break;
        default:
            break;
    }

    // 3. Plain yes / no for two-way questions whose options read "Yes …" / "No …".
    if (!updates.length && words <= 5 && (YES.test(t) || NO.test(t))) {
        const yes = YES.test(t);
        const target = question.options.find(o => o.operation === 'set' && o.value != null && (yes ? /^(yes|we rotate)/i.test(o.label) : /^(no|none|just|english is enough|message only)\b/i.test(o.label)));
        if (target)
            set(target.field_id, target.value);
    }

    // A reply to a lunch question is about lunch. Never let it rewrite the opening week.
    const lunchQuestion = id === 'hours.lunch' || id === 'hours.lunch.time';
    const namesDays = /\b(mon|tue|wed|thu|fri|sat|sun)/.test(t);
    const blocked = (fieldId: string) => {
        if (lunchQuestion && !namesDays && /^hours\.(preset|weekdays_start|weekdays_end|(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\.(open|start|end))$/.test(fieldId))
            return true;
        // Ring seconds are not a hold time; only a hold/queue reply can set the queue wait or exit.
        if (id === 'busy.kind' && /^busy\.(wait|exit)$/.test(fieldId) && !/\b(hold|wait|queue|music)\b/.test(t))
            return true;
        if (id === 'busy.kind' && fieldId === 'busy.kind' && updates.some(u => u.field_id === 'busy.kind'))
            return false;
        // Follow-ups about the on-call path never reopen the "urgent only or every call?" clarification.
        if (/^urgent\.(roster|miss|device|scope)$/.test(id) && fieldId === 'urgent.pending_route')
            return true;
        // "Press 1 for appointments, 2 for refills" names menu options, never office locations.
        if (id === 'first.kind' && /^(locations\.names|locationEntry)$/.test(fieldId))
            return true;
        // Only the first-answer question (or an explicit change) decides who answers first.
        if (id !== 'first.kind' && /^first\.(kind|team)$/.test(fieldId) && plan.first.kind !== 'undecided' && !/\b(actually|instead|change|switch|rather)\b/.test(t))
            return true;
        // A language answer never changes how many people work the desk.
        if (id === 'languages.decision' && /^teams\./.test(fieldId))
            return true;
        // An hours reply typed while we asked a head count is about hours. It never sets a team size.
        if (/^teams\./.test(id) && /^teams\./.test(fieldId) && namesDays && words <= 24 && /\bopen\b|\d\s*(-|to)\s*\d/.test(t) && !new RegExp('\\b\\d+\\s+' + ROLE_NOUN).test(t))
            return true;
        // A count answer for one team never rewrites another team's count.
        if (/^teams\.\w+\.count$/.test(id) && /^teams\.\w+\.count$/.test(fieldId) && fieldId !== id && !/front|desk|reception|manager|admin|billing|dentist|doctor|hygien|assist|nurse|clinic/.test(t))
            return true;
        return false;
    };
    return { updates, blocked, asking };
}
