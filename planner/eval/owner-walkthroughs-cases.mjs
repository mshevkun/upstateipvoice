/**
 * Owner walkthrough cases. `answers` are typed in the owner's own words for each question id.
 * `chips` are what the owner would tap only if the typed answer failed (that still counts as a re-ask).
 */
const day = (p, d) => p.hours.days.find(x => x.day === d);
const team = (p, role) => p.teams.find(t => t.role === role)?.count;
const hasDentalWording = s => /dentist|swelling|knocked out|tooth/i.test(s);

export const WALKS = [
  {
    id: 'W1',
    title: 'Existing dental office, split hours, lunch close, on-call rotation, Spanish',
    turns: [
      "Hi, I own Riverside Family Dental in Poughkeepsie NY. We've been open 9 years, currently on Verizon business lines and they're awful. We have 3 phone numbers including a fax line we still use for insurance."
    ],
    answers: {
      'teams.reception.count': "Two at the front desk, three on Mondays when it's crazy",
      'teams.clinical.count': '2 dentists and 4 hygienists plus 3 assistants',
      'teams.administration.count': 'One office manager, Karen',
      'hours.preset': 'Mon Wed Thu 8-5, Tuesday 10-7 for working patients, Friday 8-1. Closed weekends.',
      'hours.rest_closed': 'Yes',
      'hours.lunch': 'Phones go to voicemail from 1 to 2 for lunch',
      'hours.lunch.time': '1pm to 2pm',
      'first.kind': 'The front desk always answers, patients hate robot menus',
      'reasons.routing': 'Everything to the front desk, billing questions go to Karen',
      'busy.kind': "Ring the front desk for 20 seconds, then Karen's phone, then voicemail",
      'busy.order': 'Yes ring Karen first then take a message',
      'after.kind': 'They should hear our hours and leave a message',
      'messages.owner': 'The front desk checks voicemail first thing',
      'devices.reception.sharing': 'Yes',
      'devices.reception.kind': 'Desk phones',
      'devices.work_mobile': "Yes, Karen's iPhone with an app",
      'devices.administration.place': 'Her desk phone in the back office',
      'devices.clinical.area': 'No, rooms do not need phones',
      'policy.rooms': '6 operatories',
      'urgent.kind': 'Yes, swelling, a knocked out tooth or bad bleeding should reach the dentist on call',
      'urgent.scope': 'Only urgent dental emergencies',
      'urgent.roster': 'Dr. Patel and Dr. Ruiz alternate weeks',
      'urgent.miss': 'Take a priority voicemail',
      'urgent.device': 'The on-call dentist uses the work app on their cell',
      'languages.decision': 'Spanish, one receptionist speaks it',
      'numbers.keep': 'Keep all three, including the fax'
    },
    chips: {},
    expect({ plan, check, ownerText, engText }) {
      check(plan.name === 'Riverside Family Dental', 'name is ' + JSON.stringify(plan.name));
      check(day(plan, 'Monday').start === '08:00' && day(plan, 'Monday').end === '17:00', 'Monday ' + day(plan, 'Monday').start + '-' + day(plan, 'Monday').end);
      check(day(plan, 'Tuesday').start === '10:00' && day(plan, 'Tuesday').end === '19:00', 'Tuesday ' + day(plan, 'Tuesday').start + '-' + day(plan, 'Tuesday').end);
      check(day(plan, 'Friday').start === '08:00' && day(plan, 'Friday').end === '13:00', 'Friday ' + day(plan, 'Friday').start + '-' + day(plan, 'Friday').end);
      check(day(plan, 'Monday').breakStart === '13:00' && day(plan, 'Monday').breakEnd === '14:00', 'Monday lunch ' + day(plan, 'Monday').breakStart);
      check(!day(plan, 'Saturday').open && !day(plan, 'Sunday').open, 'weekend open');
      check(team(plan, 'reception') === 2, 'reception ' + team(plan, 'reception'));
      check(team(plan, 'clinical') === 9, 'clinical ' + team(plan, 'clinical'));
      check(team(plan, 'administration') === 1, 'admin ' + team(plan, 'administration'));
      check(plan.first.kind === 'human', 'first ' + plan.first.kind);
      check(plan.languages.some(l => l.name === 'Spanish'), 'Spanish missing');
      check(plan.policy.urgentKind === 'connect', 'urgent ' + plan.policy.urgentKind);
      check(plan.busy.kind === 'backup' && plan.busy.backup === 'admin', 'busy ' + plan.busy.kind + '/' + plan.busy.backup);
      check(plan.policy.opening.numbers === 'porting', 'numbers ' + plan.policy.opening.numbers);
      check(!/I own/.test(ownerText + engText), 'PDF contains "I own"');
      // The on-call Follow Me identity is an install step by design (Chen gold stillOpen), so that one BLOCKED line is expected.
      check(!/BLOCKED/.test(engText.split('\n').filter(l => !/Follow Me|outside (on-call )?identity|outside member|[Oo]n-call|digit 9|7900/.test(l)).join('\n')), 'engineer spec has BLOCKED items other than the on-call Follow Me install step');
      check(/fax/i.test(engText), 'engineer spec has no fax plan');
    }
  },
  {
    id: 'W2',
    title: 'Family medicine: menu, answering service, holidays, keep number + fax, texting',
    turns: [
      "We're Hudson Valley Family Medicine in Kingston NY, 4 physicians and 2 NPs, been around 15 years. We're on RingCentral now and want to switch but keep our main number and our fax number. We also want patients to be able to text us.",
      "After hours we use an answering service, AnswerNet, and they page the on-call doctor. We're closed Thanksgiving, Christmas, New Year's and July 4th and the phones should say so."
    ],
    answers: {
      'mode': "We're an existing practice, been open 15 years",
      'name': 'Hudson Valley Family Medicine',
      'teams.reception.count': '3 front desk people',
      'teams.clinical.count': '4 doctors, 2 NPs, 5 medical assistants, 2 nurses who handle the triage line',
      'teams.administration.count': 'A practice manager and 2 billing people',
      'hours.preset': 'Monday through Friday 8am to 5pm, Saturdays 9 to noon for sick visits',
      'hours.rest_closed': 'Sunday closed',
      'hours.lunch': 'Someone covers the desk at lunch',
      'first.kind': 'We want a menu: press 1 for appointments, 2 for prescription refills, 3 for the nurse, 4 for billing, 5 for referrals.',
      'reasons.routing': 'Appointments and referrals to the front desk, refills and the nurse line to the clinical team, billing to billing',
      'busy.kind': 'Put them on hold with music, and after 3 minutes let them leave a voicemail',
      'busy.order': 'Just take a message',
      'after.kind': 'Answering service, AnswerNet',
      'messages.owner': 'The practice manager',
      'devices.reception.sharing': 'Yes all 3',
      'devices.reception.kind': 'Desk phones',
      'devices.work_mobile': 'No',
      'devices.administration.place': 'Desk phones in their offices',
      'devices.clinical.area': 'No phones in exam rooms',
      'policy.rooms': '12 exam rooms',
      'urgent.kind': 'The answering service handles urgent calls after hours',
      'urgent.scope': 'Only urgent',
      'languages.decision': 'Spanish, we have a bilingual MA and one front desk person',
      'numbers.keep': 'Keep the main number and the fax'
    },
    chips: {},
    expect({ plan, check, ownerText, engText, today }) {
      check(plan.first.kind === 'menu', 'first ' + plan.first.kind);
      check(plan.reasons.length >= 5, 'menu options ' + plan.reasons.length);
      check(plan.after.kind === 'service', 'after ' + plan.after.kind);
      check(team(plan, 'reception') === 3, 'reception ' + team(plan, 'reception'));
      check(team(plan, 'clinical') === 13, 'clinical ' + team(plan, 'clinical'));
      check(team(plan, 'administration') === 3, 'admin ' + team(plan, 'administration'));
      check(day(plan, 'Saturday').open && day(plan, 'Saturday').start === '09:00' && day(plan, 'Saturday').end === '12:00', 'Saturday hours');
      check(plan.hours.holidays.length >= 4 && plan.hours.holidays.every(d => d >= today), 'holidays ' + plan.hours.holidays.join(','));
      check(plan.policy.opening.numbers === 'porting', 'numbers ' + plan.policy.opening.numbers);
      check(!hasDentalWording(ownerText + engText), 'dental wording in a medical plan');
      check(!/invent a keypad menu/i.test(ownerText), 'owner PDF forbids the menu the owner asked for');
      check(!/press 9/i.test(ownerText), 'after-hours press 9 although answering service handles it');
      check(/text|SMS/i.test(engText), 'engineer spec has no texting');
    }
  },
  {
    id: 'W3',
    title: 'Orthodontist adding a second office (multi-location not supported yet)',
    turns: [
      "I have Bright Smiles Orthodontics in Albany and I'm opening a second office in Saratoga Springs in May 2027. I want one main number for both, callers pick the location, and each office has its own front desk of 2."
    ],
    answers: {
      'mode': 'Adding a location',
      'name': 'Bright Smiles Orthodontics',
      'teams.reception.count': '2',
      'teams.clinical.count': '1 orthodontist and 3 assistants',
      'teams.administration.count': 'None',
      'hours.preset': 'Tuesday and Thursday 9-6 and Saturday 8-1',
      'hours.rest_closed': 'Yes',
      'hours.lunch': 'Covered',
      'first.kind': 'The front desk',
      'reasons.routing': 'Everything to the front desk',
      'busy.kind': 'Take a message',
      'after.kind': 'Voicemail',
      'messages.owner': 'The front desk',
      'devices.reception.sharing': 'Yes',
      'devices.reception.kind': 'Desk phones',
      'devices.work_mobile': 'No',
      'devices.administration.place': 'Desk phone',
      'devices.clinical.area': 'No',
      'policy.rooms': '5 chairs',
      'urgent.kind': "No, ortho doesn't really have emergencies",
      'languages.decision': 'No, just English',
      'opening.date': 'May 2027',
      'beforeOpening': "Say we're opening in May and to call the Albany office",
      'numbers.keep': 'New number for Saratoga'
    },
    chips: {},
    maxReasks: 1,
    expect({ plan, log, check }) {
      const acks = log.map(l => l.ack || '').join(' ');
      check(plan.name === 'Bright Smiles Orthodontics', 'name ' + JSON.stringify(plan.name));
      check(plan.mode === 'adding', 'mode ' + plan.mode);
      check(/one location|one office|each location|per location|second (office|location)/i.test(acks), 'never told the owner multi-location is planned one office at a time');
      check(plan.policy.urgentKind === 'none', 'urgent ' + plan.policy.urgentKind);
      check(!day(plan, 'Monday').open && day(plan, 'Saturday').open, 'Saratoga hours');
    }
  },
  {
    id: 'W4',
    title: 'New pediatric practice: name without a specialty word, advice question, Friday correction',
    turns: [
      "Opening Little Sprouts Pediatrics in Beacon NY in March 2027. New number. I'm the only doctor, one receptionist.",
      "What do you recommend for after hours for a pediatric practice? Is an answering service worth it?",
      "We're open Monday to Friday 8-5. Actually Friday we're open 8-12."
    ],
    answers: {
      'name': 'Little Sprouts Pediatrics',
      'specialtyDetail': 'Pediatrics',
      'teams.clinical.count': 'Just me plus one nurse',
      'teams.administration.count': 'None',
      'hours.rest_closed': 'Yes',
      'hours.lunch': 'Phones close 12 to 1',
      'hours.lunch.time': '12 to 1',
      'first.kind': 'The receptionist',
      'reasons.routing': 'Everything to the receptionist',
      'busy.kind': 'Take a message',
      'after.kind': 'Answering service',
      'messages.owner': 'The receptionist',
      'devices.reception.kind': 'A computer with a headset',
      'devices.work_mobile': 'Yes, my iPhone with the work app',
      'policy.rooms': '4 exam rooms',
      'devices.clinical.area': 'No, the nurse and I use the computer app',
      'urgent.kind': 'The answering service will page me',
      'urgent.scope': 'Only urgent',
      'languages.decision': 'No',
      'opening.date': 'March 2027',
      'beforeOpening': 'Say we open in March 2027 and take a message',
      'numbers.keep': 'New number'
    },
    chips: {},
    expect({ plan, log, check, ownerText }) {
      check(plan.name === 'Little Sprouts Pediatrics', 'name ' + JSON.stringify(plan.name));
      const adviceTurn = log.find(l => /recommend/.test(l.owner || ''));
      check(adviceTurn && /answering service/i.test(adviceTurn.ack) && /\?|choose|want/i.test(adviceTurn.ack), 'advice question not answered: ' + (adviceTurn?.ack || ''));
      check(day(plan, 'Friday').start === '08:00' && day(plan, 'Friday').end === '12:00', 'Friday ' + day(plan, 'Friday').end);
      check(day(plan, 'Monday').end === '17:00', 'Monday ' + day(plan, 'Monday').end);
      check(plan.after.kind === 'service', 'after ' + plan.after.kind);
      check(!hasDentalWording(ownerText), 'dental wording in a pediatric plan');
    }
  },
  {
    id: 'W5',
    title: 'Optometry owner who answers yes/no and short numbers',
    turns: ['Beacon Vision Care, an existing optometry office in Beacon NY.'],
    answers: {
      'teams.reception.count': '2',
      'teams.clinical.count': '5 clinical',
      'teams.administration.count': 'none',
      'hours.preset': 'Monday to Friday 9 to 6',
      'hours.rest_closed': 'yes',
      'hours.lunch': 'covered',
      'first.kind': 'the front desk',
      'reasons.routing': 'all to the front desk',
      'busy.kind': 'take a message',
      'after.kind': 'voicemail',
      'messages.owner': 'front desk',
      'devices.reception.sharing': 'yes',
      'devices.reception.kind': 'desk phones',
      'devices.work_mobile': 'no',
      'devices.clinical.area': 'no',
      'policy.rooms': '3',
      'urgent.kind': 'no',
      'languages.decision': 'no',
      'numbers.keep': 'keep our number'
    },
    chips: {},
    expect({ plan, check }) {
      check(team(plan, 'reception') === 2 && team(plan, 'clinical') === 5 && team(plan, 'administration') === 0, 'teams ' + plan.teams.map(t => t.count).join('/'));
      check(day(plan, 'Monday').end === '18:00', 'Monday end ' + day(plan, 'Monday').end);
      check(plan.first.kind === 'human' && plan.busy.kind === 'message' && plan.after.kind === 'message', 'routing ' + [plan.first.kind, plan.busy.kind, plan.after.kind].join('/'));
      check(plan.policy.urgentKind === 'none', 'urgent ' + plan.policy.urgentKind);
      check(plan.policy.opening.numbers === 'porting', 'numbers ' + plan.policy.opening.numbers);
    }
  }
];
