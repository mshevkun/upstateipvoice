/**
 * Third blind holdout (Dec 3 2026). Written in natural owner phrasing BEFORE the
 * messy-reply parser fixes of that day, and scored before and after them.
 * Never tune parse/extract against these ids; fix by language class.
 */
const rec = (plan) => plan.teams?.find((t) => t.role === 'reception')?.count;
const day = (plan, d) => plan.hours?.days?.find((x) => x.day === d);

export const BLIND_HOLDOUT_3 = [
  // mode: improving
  { id: 'B301', turns: ['We are an existing practice in Saratoga Springs, just trying to clean up how the phones work.'], expect: ({ plan }) => plan.mode === 'improving' },
  { id: 'B302', turns: ['I bought the practice from Dr. Hale last spring in Hudson and inherited his phone mess.'], expect: ({ plan }) => plan.mode === 'improving' },
  { id: 'B303', turns: ['This is about improving our current setup in Oneonta, nothing new.'], expect: ({ plan }) => plan.mode === 'improving' },
  { id: 'B304', turns: ['We acquired the patient charts from a retiring dentist in Catskill and the number stays the same.'], expect: ({ plan }) => plan.mode === 'improving' && plan.policy?.opening?.numbers === 'porting' },
  // mode: opening / adding
  { id: 'B305', turns: ['We open our doors in Cobleskill next September, brand new chiropractic office.'], expect: ({ plan }) => plan.mode === 'opening' && /chiro/i.test(plan.specialtyDetail || '') },
  { id: 'B306', turns: ['We have the Albany office already and this plan is for our expansion into Troy.'], expect: ({ plan }) => plan.mode === 'adding' },
  // ring strategy
  { id: 'B307', turns: ['Ring the two front desk phones one after another, not both at once.'], expect: ({ plan }) => plan.policy?.ring === 'order' },
  { id: 'B308', turns: ['I want the calls to hunt through the desks in order.'], expect: ({ plan }) => plan.policy?.ring === 'order' },
  { id: 'B309', turns: ['Just ring every phone at the front simultaneously and whoever is free picks up.'], expect: ({ plan }) => plan.policy?.ring === 'together' },
  { id: 'B310', turns: ['Both front phones should ring together.'], expect: ({ plan }) => plan.policy?.ring === 'together' },
  { id: 'B311', turns: ['Stagger them, first desk then the second desk about fifteen seconds later.'], expect: ({ plan }) => plan.policy?.ring === 'order' },
  // after hours
  { id: 'B312', turns: ['At night it just goes to voicemail and we check it in the morning.'], expect: ({ plan }) => plan.after?.kind === 'message' },
  { id: 'B313', turns: ['When we are closed callers should leave a voicemail.'], expect: ({ plan }) => plan.after?.kind === 'message' },
  { id: 'B314', turns: ['Overnight we use a live answering crew, real people, no voicemail.'], expect: ({ plan }) => plan.after?.kind === 'service' },
  { id: 'B315', turns: ['Nights and weekends go to AnswerConnect.'], expect: ({ plan }) => plan.after?.kind === 'service' },
  { id: 'B316', turns: ['After we close it should just play a recording with our hours, no mailbox.'], expect: ({ plan }) => plan.after?.kind === 'information' },
  { id: 'B317', turns: ['After hours an information message, not voicemail.'], expect: ({ plan }) => plan.after?.kind === 'information' },
  // busy
  { id: 'B318', turns: ['If both girls are on the phone put the caller in a queue.'], expect: ({ plan }) => plan.busy?.kind === 'queue' },
  { id: 'B319', turns: ['If the front desk misses it, roll it to the office manager before voicemail.'], expect: ({ plan }) => plan.busy?.kind === 'backup' },
  { id: 'B320', turns: ['When the desk is busy the office manager is the backup.'], expect: ({ plan }) => plan.busy?.kind === 'backup' },
  // specialty
  { id: 'B321', turns: ['We are an optical shop with an optometrist in Glens Falls.'], expect: ({ plan }) => plan.specialty === 'Eye care' },
  { id: 'B322', turns: ['Retina specialist office in Albany, three doctors.'], expect: ({ plan }) => plan.specialty === 'Eye care' },
  { id: 'B323', turns: ['We are a rehab clinic, physical therapy mostly, in Kingston.'], expect: ({ plan }) => /physical/i.test(plan.specialtyDetail || '') },
  { id: 'B324', turns: ['Small derm practice in Newburgh, two providers.'], expect: ({ plan }) => /derm/i.test(plan.specialtyDetail || '') },
  { id: 'B325', turns: ['We are a pediatric dentistry office in Beacon.'], expect: ({ plan }) => plan.specialty === 'Dental' && /pediatric/i.test(plan.specialtyDetail || '') },
  { id: 'B326', turns: ['A vein clinic in Poughkeepsie.'], expect: ({ plan }) => plan.specialty === 'Other healthcare practice' },
  // numbers
  { id: 'B327', turns: ['We want to keep the same digits we have now with Spectrum.'], expect: ({ plan }) => plan.policy?.opening?.numbers === 'porting' },
  { id: 'B328', turns: ['The number everyone dials has to stay the same.'], expect: ({ plan }) => plan.policy?.opening?.numbers === 'porting' },
  // reception headcount
  { id: 'B329', turns: ['It is just me at the front desk.'], expect: ({ plan }) => rec(plan) === 1 },
  { id: 'B330', turns: ['We have two desk staff who answer phones.'], expect: ({ plan }) => rec(plan) === 2 },
  { id: 'B331', turns: ['One solo receptionist handles everything.'], expect: ({ plan }) => rec(plan) === 1 },
  // hours
  { id: 'B332', turns: ['Fridays we close at one, the rest of the week nine to five.'], expect: ({ plan }) => /^13/.test(String(day(plan, 'Friday')?.end || '')) },
  { id: 'B333', turns: ['Lunch is twelve thirty to one thirty Monday through Thursday and the phones go to voicemail.'], expect: ({ plan }) => /12:30/.test(String(day(plan, 'Monday')?.breakStart || '')) },
  { id: 'B334', turns: ['We are closed Wednesdays.'], expect: ({ plan }) => day(plan, 'Wednesday')?.open === false },
  // relocation
  { id: 'B335', turns: ['We are relocating from Kingston to Rhinebeck and keeping our number. This plan is for Rhinebeck.'], expect: ({ plan }) => /Rhinebeck/i.test(plan.policy?.cityState || '') && plan.mode !== 'adding' },
  { id: 'B336', turns: ['We are moving the practice from Albany to Troy next year, same number.'], expect: ({ plan }) => /Troy/i.test(plan.policy?.cityState || '') && plan.mode !== 'adding' },
  // pms / rooms
  { id: 'B337', turns: ['We schedule in Chiro Touch.'], expect: ({ plan }) => /ChiroTouch/i.test(plan.policy?.opening?.pms || '') },
  { id: 'B338', turns: ['Opening with five treatment bays in Saugerties.'], expect: ({ plan }) => plan.policy?.rooms === 5 },
  // guards: things that must NOT be read
  { id: 'B339', turns: ['We are not changing who answers, and we do not want callers on hold in a queue.'], expect: ({ plan }) => plan.busy?.kind !== 'queue' },
  { id: 'B340', turns: ['Please do not blast every phone, ring them in order.'], expect: ({ plan }) => plan.policy?.ring === 'order' },
  { id: 'B341', turns: ['We are not improving an old office, we are opening a brand new one in Hudson.'], expect: ({ plan }) => plan.mode === 'opening' },
  { id: 'B342', turns: ['Our PT schedule is part time on Saturdays.'], expect: ({ plan }) => !/physical/i.test(plan.specialtyDetail || '') }
];
