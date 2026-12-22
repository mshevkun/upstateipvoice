/*
 * Try Jillian after hours: the interactive demo on the landing page.
 *
 * The visitor plays a patient calling a closed office. Left (70%): the Upstate app as the front desk sees it,
 * in the redesigned "Upstate White" look. Right (30%): the on-call doctor's iPhone, which gets the same
 * push notifications, the on-call text and the live urgent call the real system sends.
 *
 * Everything is scripted and local. Nothing typed here leaves the page.
 * Texts mirror the real app: case titles from voiceCaseNotifyService.js, the on-call SMS from
 * voiceEscalationService.js (buildUrgentEscalationSmsBody), case cards from the Requests / Home redesign.
 */
(() => {
  const NAME = 'Jillian';
  const PRACTICE = 'Hudson Valley Dental';
  const DOCTOR = 'Dr. Alvarez';
  const RING_WINDOW = 30; // seconds the doctor has to press 1, as in the real app
  const REVIEW_URL = 'https://upstateipvoice.com/review/';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- time helpers: the demo always happens "tonight" at 11:42 PM ---------- */
  const startReal = Date.now();
  const demoNow = () => {
    const d = new Date();
    d.setHours(23, 42, 0, 0);
    return new Date(d.getTime() + (Date.now() - startReal));
  };
  const clock = (d = demoNow()) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const clockShort = (d = demoNow()) => clock(d).replace(/\s?[AP]M$/, '');
  const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const DOW_ES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  /** The n-th upcoming weekday (Mon-Fri) from tomorrow, n = 0 is the next workday. */
  function workday(n) {
    const d = new Date();
    let left = n + 1;
    while (left > 0) { d.setDate(d.getDate() + 1); if (d.getDay() % 6 !== 0) left -= 1; }
    return d;
  }
  const dayLong = (d) => `${DOW[d.getDay()]}, ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
  const dayShort = (d) => `${DOW[d.getDay()].slice(0, 3)} ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
  const dayEs = (d) => `${DOW_ES[d.getDay()]} ${d.getDate()}`;
  const toMin = (t) => { const [, h, m, ap] = t.match(/(\d+):(\d+)\s*([AP])M/); return ((+h % 12) + (ap === 'P' ? 12 : 0)) * 60 + +m; };
  const fromMin = (m) => `${((Math.floor(m / 60) + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')} ${m >= 720 ? 'PM' : 'AM'}`;
  /** A fixed time on the n-th workday (an existing visit). */
  const at = (n, time) => { const d = workday(n); return { long: `${dayLong(d)} at ${time}`, short: `${DOW[d.getDay()].slice(0, 3)} ${time}`, day: d, time, n, m: toMin(time) }; };
  /** The first open time at or after `time` on the n-th workday, so offered times never clash with the calendar. */
  let db = null;
  const busy = (n, m, len = 60) => db && db.visits.some((v) => v.n === n && !v.gone && m < v.m + v.len && v.m < m + len);
  function slot(n, time) {
    let m = toMin(time);
    for (let i = 0; i < 40 && busy(n, m); i += 1) {
      m += 30;
      if (m > 16 * 60) { n += 1; m = toMin(time); }
    }
    return at(n, fromMin(m));
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const initials = (n) => n.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const wait = (ms) => new Promise((r) => setTimeout(r, reduce ? Math.min(ms, 120) : ms));

  /* ---------- thin line icons (functional only, in the text colour) ---------- */
  const I = {
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
    chat: '<path d="M4 5h16v11H8l-4 4z"/>',
    calls: '<path d="M5 4h3l2 5-2 1.5a11 11 0 0 0 5.5 5.5L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    req: '<path d="M6 3h12v18l-6-4-6 4z"/>',
    people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.6c2 .7 3.2 2.5 3.5 5.4"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    send: '<path d="M5 12h13M13 6l6 6-6 6"/>',
    end: '<path d="M3 14.5c5-4.5 13-4.5 18 0l-2.5 2.5-3.5-1.5v-3c-2.5-.8-4.5-.8-7 0v3L4.5 17z"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
    speaker: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  };
  const ic = (k, cls = '') => `<svg class="jx-ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;

  /* ---------- scenarios ---------- */
  const GREETING = `Thanks for calling ${PRACTICE}, this is ${NAME}. The office is closed right now, but I can help. What can I do for you?`;

  const S = {};

  S.book = {
    label: 'Book a cleaning', opener: 'Hi, I’d like to book a cleaning.',
    steps: (c) => [
      { j: 'Happy to help. Can I have your name and date of birth?' },
      { ask: [{ say: 'Olivia Bennett, March 4, 1988', set: { who: 'Olivia Bennett', phone: '(845) 555-0148' } }] },
      { j: 'Thanks, Olivia, I found you. Your last cleaning was in June, so you’re due. Do mornings or afternoons work better?' },
      { ask: [
        { say: 'Mornings', set: { a: slot(1, '9:30 AM'), b: slot(2, '8:00 AM') } },
        { say: 'Afternoons', set: { a: slot(1, '2:30 PM'), b: slot(3, '4:00 PM') } },
        { say: 'Whatever is soonest', set: { a: slot(0, '11:30 AM'), b: slot(0, '3:30 PM') } },
      ] },
      { j: () => `I have ${c.a.long} or ${c.b.long} with ${DOCTOR}. Which works?` },
      { ask: () => [{ say: c.a.long, set: { pick: c.a } }, { say: c.b.long, set: { pick: c.b } }] },
      { j: () => `Got it. I’m holding ${c.pick.long} for you. Is it still Delta Dental, no changes?` },
      { ask: [
        { say: 'Yes, same insurance', set: { ins: 'Delta Dental, no changes' } },
        { say: 'I have new insurance', set: { ins: 'New insurance, card link texted' }, then: [{ j: 'No problem. I’ll text you a link so you can send a photo of the new card.' }] },
      ] },
      { j: 'You’re all set. The office confirms first thing in the morning and you’ll get a text. Anything else?' },
      { ask: [{ say: 'No, that’s it. Thanks!' }] },
      { j: 'Have a good night, Olivia.' },
    ],
    result: (c) => ({
      kind: 'Book', who: c.who, phone: c.phone,
      sentence: `Wants a cleaning on ${c.pick.long}`,
      checks: [['ok', 'Time is open'], ['ok', 'Birthday verified'], ['', 'Held until you confirm']],
      primary: `Book ${c.pick.short}`,
      doneLine: `Booked ${c.pick.long}. Olivia got a confirmation text.`,
      summary: `Olivia asked for a cleaning and chose ${c.pick.long} with ${DOCTOR}. ${NAME} checked her date of birth and held the time.`,
      facts: [['Visit', 'Cleaning and checkup'], ['Provider', DOCTOR], ['Insurance', c.ins], ['Callback', c.phone]],
      push: ['New appointment request — review', `Olivia Bennett · ${c.phone}`],
    }),
  };

  S.move = {
    label: 'Move my appointment', opener: 'I need to move my appointment.',
    steps: (c) => {
      c.was = visitSlot('Emily Carter') || at(4, '11:00 AM');
      return [
        { j: 'Sure. What’s your name and date of birth?' },
        { ask: [{ say: 'Emily Carter, August 27, 1990', set: { who: 'Emily Carter', phone: '(845) 555-0142' } }] },
        { j: () => `Thanks, Emily. I see your cleaning on ${c.was.long}. When would work better?` },
        { ask: [
          { say: 'Later this week, afternoons', set: { a: slot(1, '2:30 PM'), b: slot(2, '3:00 PM') } },
          { say: 'The week after', set: { a: slot(6, '9:30 AM'), b: slot(7, '1:00 PM') } },
          { say: 'Sooner, if anything opens', set: { a: slot(0, '11:30 AM'), b: slot(0, '3:30 PM') } },
        ] },
        { j: () => `I can do ${c.a.long} or ${c.b.long}.` },
        { ask: () => [{ say: c.a.long, set: { pick: c.a } }, { say: c.b.long, set: { pick: c.b } }] },
        { j: () => `Done. I’m holding ${c.pick.long}, and your old time is released once the office confirms. You’ll get a text.` },
        { ask: [{ say: 'Perfect, thank you' }] },
        { j: 'You’re welcome. Good night!' },
      ];
    },
    result: (c) => ({
      kind: 'Move', who: c.who, phone: c.phone,
      sentence: `Move ${c.was.short} to ${c.pick.long}`,
      checks: [['ok', 'New time is open'], ['ok', 'Birthday verified'], ['', `${c.was.short} frees up when you confirm`]],
      primary: `Move to ${c.pick.short}`,
      doneLine: `Moved to ${c.pick.long}. Emily got a text.`,
      summary: `Emily asked to move her cleaning from ${c.was.long}. ${NAME} held ${c.pick.long}, pending your OK.`,
      facts: [['Visit', 'Cleaning and checkup'], ['Was', c.was.long], ['Insurance', 'Delta Dental, no changes'], ['Callback', c.phone]],
      push: ['Reschedule request — review', `Emily Carter · ${c.phone}`],
    }),
  };

  S.cancel = {
    label: 'Cancel tomorrow', opener: 'I have to cancel my appointment tomorrow.',
    steps: (c) => {
      c.was = visitSlot('Mark Davis') || at(0, '10:00 AM');
      return [
        { j: 'I can take care of that. Your name and date of birth?' },
        { ask: [{ say: 'Mark Davis, July 19, 1975', set: { who: 'Mark Davis', phone: '(845) 555-0177' } }] },
        { j: () => `Thanks, Mark. I see your exam tomorrow at 10:00 AM with ${DOCTOR}. Can I ask why, so the office knows?` },
        { ask: [{ say: 'I’m sick', set: { why: 'sick' } }, { say: 'Work came up', set: { why: 'work came up' } }, { say: 'I’m switching offices', set: { why: 'switching offices', noRebook: true } }] },
        { j: () => (c.noRebook ? 'Understood. I’ll let the office know.' : 'Sorry to hear that. Want me to find a new time now, so you don’t lose your spot?') },
        { ask: () => (c.noRebook ? [{ say: 'Thanks' }] : [
          { say: 'Yes, next week', set: { rebook: slot(5, '10:00 AM') }, then: [{ j: () => `I’m holding ${c.rebook.long}. The office will confirm in the morning.` }] },
          { say: 'No, just cancel' },
        ]) },
        { j: 'Okay, it’s taken care of. Feel better, and good night.' },
      ];
    },
    result: (c) => (c.rebook ? {
      kind: 'Move', who: c.who, phone: c.phone,
      sentence: `Cancel tomorrow 10:00 AM (${c.why}), rebook ${c.rebook.long}`,
      checks: [['ok', 'New time is open'], ['ok', 'Birthday verified'], ['warn', 'Less than 24 hours notice']],
      primary: `Move to ${c.rebook.short}`,
      doneLine: `Moved to ${c.rebook.long}. Mark got a text.`,
      summary: `Mark can’t make tomorrow’s 10:00 AM (${c.why}). ${NAME} held ${c.rebook.long} so he keeps his spot.`,
      facts: [['Visit', 'Periodic exam'], ['Was', c.was.long], ['Reason', c.why], ['Callback', c.phone]],
      push: ['Reschedule request — review', `Mark Davis · ${c.phone}`],
    } : {
      kind: 'Cancel', who: c.who, phone: c.phone,
      sentence: `Cancel tomorrow 10:00 AM, ${c.why}`,
      checks: [['ok', 'Birthday verified'], ['warn', 'Less than 24 hours notice'], ['', 'Didn’t want a new time']],
      primary: 'Cancel the visit',
      doneLine: 'Cancelled. Tomorrow 10:00 AM is open again.',
      summary: `Mark cancelled tomorrow’s 10:00 AM (${c.why}) and didn’t want to rebook for now.`,
      facts: [['Visit', 'Periodic exam'], ['Was', c.was.long], ['Reason', c.why], ['Callback', c.phone]],
      push: ['Cancellation request', `Mark Davis · ${c.phone}`],
    }),
  };

  S.newpt = {
    label: 'I’m a new patient', opener: 'Hi, are you taking new patients?',
    steps: (c) => [
      { j: 'We are, and we’d love to see you. What’s your name?' },
      { ask: [{ say: 'Nora Feldman', set: { who: 'Nora Feldman', phone: '(845) 555-0881' } }] },
      { j: 'Welcome, Nora. What would you like to come in for?' },
      { ask: [{ say: 'A checkup and cleaning', set: { visit: 'New patient exam and cleaning' } }, { say: 'Something hurts a little', set: { visit: 'New patient exam, mild pain' } }, { say: 'A second opinion', set: { visit: 'Consult, second opinion' } }] },
      { j: 'Got it. Do you have dental insurance?' },
      { ask: [{ say: 'Cigna', set: { ins: 'Cigna' } }, { say: 'Delta Dental', set: { ins: 'Delta Dental' } }, { say: 'No insurance', set: { ins: 'None, asked about self-pay' }, then: [{ j: 'That’s fine. The office will go over self-pay pricing with you.' }] }] },
      { j: 'When is usually best for you?' },
      { ask: [{ say: 'Weekday mornings', set: { pick: slot(2, '8:00 AM') } }, { say: 'After 3 PM', set: { pick: slot(1, '3:30 PM') } }, { say: 'Saturdays', set: { pick: slot(0, '8:30 AM'), sat: true } }] },
      { j: () => (c.sat ? `The office isn’t open Saturdays, but the earliest I have is ${c.pick.long}. Would that work?` : `I have ${c.pick.long}. Would that work?`) },
      { ask: [{ say: 'That works' }] },
      { j: 'Perfect, I’m holding it. I’ll text you a short form so your details are ready before the visit. Good night, Nora!' },
    ],
    result: (c) => ({
      kind: 'New patient', who: c.who, phone: c.phone,
      sentence: `${c.visit}, ${c.pick.long}`,
      checks: [['ok', 'Time is open'], ['ok', 'Intake form texted'], ['', `Insurance: ${c.ins}`]],
      primary: `Book ${c.pick.short}`,
      doneLine: `Booked ${c.pick.long}. Nora got her confirmation and form.`,
      summary: `New patient. Wants: ${c.visit.toLowerCase()}. ${NAME} held ${c.pick.long} and texted the intake form.`,
      facts: [['Visit', c.visit], ['Insurance', c.ins], ['Provider', 'First available'], ['Callback', c.phone]],
      push: ['New patient request — review', `Nora Feldman · ${c.phone}`],
    }),
  };

  S.urgent = {
    label: 'Swollen jaw at midnight', opener: 'Hi… my jaw is really swollen and it hurts a lot.', urgent: true,
    steps: (c) => [
      { j: 'I’m sorry you’re in pain. I’m going to get the doctor on call for you. First, what’s your name?' },
      { ask: [{ say: 'Rachel Stein', set: { who: 'Rachel Stein', phone: '(845) 555-0758' } }] },
      { j: 'Rachel, are you having any trouble breathing or swallowing, or is the swelling spreading toward your eye?' },
      { ask: [
        { say: 'No, just swelling and throbbing', set: { er: false } },
        { say: 'Yes, it’s hard to swallow', set: { er: true } },
      ] },
      { j: () => (c.er
        ? 'Please call 911 or go to the nearest emergency room right now. Don’t wait. I’m alerting Dr. Alvarez as well.'
        : 'Okay. If that changes, call 911 or go to the ER right away. When did this start?') },
      { ask: () => (c.er ? [{ say: 'Okay, I will' }] : [{ say: 'This afternoon', set: { onset: 'This afternoon, getting worse' } }, { say: 'A few days ago', set: { onset: 'A few days ago, worse tonight' } }]) },
      { j: `Thank you. I’m calling ${DOCTOR} now, who’s on call tonight. Please stay on the line.` },
      { ring: true },
    ],
  };

  S.spanish = {
    label: '¿Hablan español?', opener: 'Hola, ¿hablan español?', lang: 'es',
    steps: (c) => [
      { j: `¡Claro que sí! Soy ${NAME}. ¿En qué le puedo ayudar?` },
      { ask: [{ say: 'Quiero hacer una cita para una limpieza.' }] },
      { j: 'Con gusto. ¿Me da su nombre y fecha de nacimiento?' },
      { ask: [{ say: 'Lucía Morales, 12 de mayo de 1979', set: { who: 'Lucía Morales', phone: '(845) 555-0631' } }] },
      { j: () => { c.a = slot(1, '9:00 AM'); c.b = slot(2, '3:30 PM'); return `Gracias, Lucía. Tengo el ${dayEs(c.a.day)} a las 9:00 de la mañana o el ${dayEs(c.b.day)} a las 3:30 de la tarde. ¿Cuál prefiere?`; } },
      { ask: () => [{ say: `El ${dayEs(c.a.day)} a las 9:00`, set: { pick: c.a } }, { say: `El ${dayEs(c.b.day)} a las 3:30`, set: { pick: c.b } }] },
      { j: 'Perfecto. Le aparto esa hora y le mando un mensaje de texto cuando la oficina la confirme.' },
      { ask: [{ say: 'Muchas gracias' }] },
      { j: '¡Con gusto! Buenas noches.' },
    ],
    result: (c) => ({
      kind: 'Book', who: c.who, phone: c.phone, lang: 'Spoke Spanish',
      sentence: `Wants a cleaning on ${c.pick.long}`,
      checks: [['ok', 'Time is open'], ['ok', 'Birthday verified'], ['', 'Texts go out in Spanish']],
      primary: `Book ${c.pick.short}`,
      doneLine: `Booked ${c.pick.long}. Lucía got her confirmation in Spanish.`,
      summary: `Translated from Spanish: Lucía wants a cleaning and chose ${c.pick.long}. ${NAME} held the time.`,
      facts: [['Visit', 'Cleaning and checkup'], ['Language', 'Spanish'], ['Insurance', 'Not asked, existing patient'], ['Callback', c.phone]],
      push: ['New appointment request — review', `Lucía Morales · ${c.phone}`],
    }),
  };

  /* Common questions she answers alone: no task for the front desk. */
  const FAQ = [
    { re: /hour|open|close|when are you/i, q: 'Office hours', a: 'We’re open Monday to Thursday 8 AM to 5 PM, and Friday 8 AM to 2 PM.' },
    { re: /insur|cigna|delta|aetna|accept/i, q: 'Insurance we take', a: 'We take most PPO plans, including Delta Dental, Cigna, Aetna and MetLife. The office can check your exact plan before your visit.' },
    { re: /price|cost|how much|pay/i, q: 'Pricing', a: 'It depends on the visit and your plan. I can have the office text you an estimate in the morning.' },
    { re: /where|address|park|location|direction/i, q: 'Directions and parking', a: 'We’re at 120 Main Street in Kingston, with free parking behind the building.' },
  ];

  const ROUTES = [
    [/swell|pain|hurt|bleed|broke|broken|emergenc|toothache|tooth ache|knock|abscess|fever|urgent/i, 'urgent'],
    [/espa|hola|cita|habl|necesito|limpieza/i, 'spanish'],
    [/cancel/i, 'cancel'],
    [/move|resched|change|another time|different time|push/i, 'move'],
    [/new patient|first time|new here|taking new|new to/i, 'newpt'],
    [/book|clean|appoint|check ?up|exam|schedule|come in/i, 'book'],
  ];

  /* ---------- state ---------- */
  let live = null; // live.js, when a live or replayed call can run
  const st = { open: 0, busy: false, sid: 0, ring: false };
  const small = matchMedia('(max-width: 820px)');
  const heroVideo = document.querySelector('.index-hero-video__media');
  const arrow = '<svg class="jx-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  /* ---------- DOM ---------- */
  const root = document.createElement('div');
  root.className = 'jx';
  root.hidden = true;
  root.dataset.stage = 'idle';
  root.innerHTML = `
    <div class="jx-bg" aria-hidden="true">
      <div class="jx-bg__black"></div>
      <video class="jx-bg__v" data-bgv muted loop playsinline></video>
      <div class="jx-bg__shade"></div>
    </div>
    <div class="jx-ui" role="dialog" aria-modal="true" aria-label="Try ${NAME} after hours">
      <header class="jx-top">
        <span class="jx-top__live"><i></i><span class="jx-top__name">Live demo<span class="jx-top__prac"> · ${PRACTICE}, a sample practice</span></span><button type="button" class="jx-top__link" data-reset>Start over</button></span>
        <span class="jx-clockpill" data-livebar><i></i><b data-timer>0:00</b><em data-left></em></span>
        <button type="button" class="jx-mute" data-mute aria-pressed="false"><span class="jx-mute__ic">${ic('mic')}</span><span data-mute-t>Mute</span></button>
        <button type="button" class="jx-hang" data-hangup aria-label="End call"><span class="jx-hang__ic">${ic('end')}</span><span class="jx-hang__t">End call</span></button>
        <a class="jx-top__cta" href="${REVIEW_URL}">Schedule a demo</a>
        <button type="button" class="jx-x" data-jx-close aria-label="Close the demo">${ic('close')}</button>
      </header>

      <section class="jx-cap" aria-live="polite">
        <div class="jx-cap__idle">
          <p class="jx-eyebrow">${NAME} · AI receptionist</p>
          <h2 class="jx-h">It’s <span data-clock>11:42 PM</span>. The office is closed.</h2>
          <p class="jx-sub" data-sub>Call anyway. You’re the patient. Nothing you type leaves this page.</p>
          <div class="jx-callrow" data-callrow-live hidden></div>
          <div class="jx-opts" data-chips></div>
          <form class="jx-say" data-say>
            <input type="text" maxlength="160" autocomplete="off" placeholder="“My crown fell off”  ·  “Do you take Cigna?”" aria-label="What you’d say to ${NAME}">
            <button type="submit" aria-label="Call">${arrow}</button>
          </form>
          <button type="button" class="jx-top__link jx-untype" data-untype>Back to the choices</button>
        </div>
        <div class="jx-cap__ask" data-asking></div>
        <div class="jx-cap__live">
          <canvas class="jx-siri" data-siri aria-hidden="true"></canvas>
          <p class="jx-prev" data-prev></p>
          <p class="jx-line" data-line></p>
          <div class="jx-opts jx-opts--answer" data-ask></div>
        </div>
        <div class="jx-cap__end">
          <h2 class="jx-h">That’s ${NAME}.</h2>
          <p class="jx-sub">Every call answered, every night. What she can’t finish is waiting for your team in the morning.</p>
          <p class="jx-endhint" data-endhint></p>
          <div class="jx-parts" data-parts hidden></div>
          <p class="jx-offer">Jillian is free for your first 30 days. After that, from $599/mo. One new patient covers it. Open to the next 10 practices that switch to Upstate.</p>
          <div class="jx-endbtns">
            <a class="jx-pill jx-pill--solid" href="${REVIEW_URL}">Schedule a demo</a>
            <button type="button" class="jx-pill jx-appopen" data-app-open>See it in the app</button>
            <button type="button" class="jx-pill" data-again>Make another call</button>
          </div>
        </div>
      </section>

      <section class="jx-devs">
        <figure class="jx-mac">
          <figcaption>Your front desk · Upstate</figcaption>
          <div class="jx-app">
            <div class="jx-app__top">
              <img class="jx-logo" src="demo-logo.png" alt="Upstate IP Voice" width="360" height="79">
              <span class="jx-app__search">Search patients, calls and messages</span>
              <span class="jx-app__office">${PRACTICE}</span>
              <span class="jx-av jx-av--sm">FD</span>
              <button type="button" class="jx-appdone" data-app-close>Done</button>
            </div>
            <div class="jx-app__body">
              <nav class="jx-side" aria-label="Sample app sections">
                <button type="button" class="is-on" data-nav="home">${ic('home')}<span>Home</span></button>
                <button type="button" data-nav="messages">${ic('chat')}<span>Messages</span><i class="jx-dot" data-dot="messages" hidden></i></button>
                <button type="button" data-nav="calls">${ic('calls')}<span>Calls</span><i class="jx-dot" data-dot="calls" hidden></i></button>
                <button type="button" data-nav="calendar">${ic('cal')}<span>Calendar</span><i class="jx-dot" data-dot="calendar" hidden></i></button>
                <button type="button" data-nav="requests">${ic('req')}<span>Requests</span><em data-badge hidden>0</em></button>
                <button type="button" data-nav="patients">${ic('people')}<span>Patients</span><i class="jx-dot" data-dot="patients" hidden></i></button>
              </nav>
              <div class="jx-main" data-scroll>
                <div class="jx-view is-on" data-view="home">
                <div class="jx-head">
                  <h3>Tonight</h3>
                  <span class="jx-on"><i></i>${NAME} is answering</span>
                </div>
                <div class="jx-lc" data-lc>
                  <span class="jx-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
                  <div><strong data-lc-who>Incoming call</strong><small><span data-lc-state>${NAME} is talking</span> · <span data-timer>0:00</span></small></div>
                  <span class="jx-lc__tag">Live</span>
                </div>
                <section class="jx-know" data-know aria-label="What ${NAME} knows so far"></section>
                <h4 class="jx-sh">Needs you <span data-needs-count></span></h4>
                <div class="jx-cases" data-cases>
                  <p class="jx-empty" data-empty>Nothing yet tonight. What ${NAME} can’t finish alone lands here.</p>
                </div>
                <h4 class="jx-sh">Handled by ${NAME}</h4>
                <ul class="jx-done" data-done>
                  <li><span>Confirmed tomorrow’s 8:00 AM visit for Paul Grant</span><time>10:12 PM</time></li>
                  <li><span>Answered office hours for (845) 555-0199</span><time>10:58 PM</time></li>
                </ul>
                </div>
                <div class="jx-view" data-view="messages"></div>
                <div class="jx-view" data-view="calls"></div>
                <div class="jx-view" data-view="calendar"></div>
                <div class="jx-view" data-view="requests"></div>
                <div class="jx-view" data-view="patients"></div>
              </div>
            </div>
            <div class="jx-toast" data-toast role="status"></div>
          </div>
        </figure>
        <figure class="jx-iph jx-pat" data-pat hidden></figure>
        <figure class="jx-iph jx-doc" data-iph>
          <figcaption>${DOCTOR}’s iPhone · on call</figcaption>
          <div class="jx-phone" data-phone>
            <div class="jx-phone__screen">
              <div class="jx-phone__island"></div>
              <div class="jx-phone__status"><span data-clock-short>11:42</span><span class="jx-phone__sig"><i></i><i></i><i></i><i></i></span></div>
              <div class="jx-lock">
                <div class="jx-lock__date">${DOW[new Date().getDay()]}, ${new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</div>
                <div class="jx-lock__time" data-clock-short>11:42</div>
              </div>
              <div class="jx-notes" data-notes></div>
              <div class="jx-incall" data-incall hidden></div>
              <div class="jx-phone__bar"></div>
            </div>
          </div>
          <button type="button" class="jx-phone-x" data-phone-close>Back</button>
        </figure>
      </section>
      <section class="jx-recap" data-recap aria-label="What happened on this call"></section>

    </div>
    <button type="button" class="jx-phonebtn" data-phone-open>${DOCTOR}’s phone<em data-phone-count hidden>0</em></button>
    <div class="jx-banner" data-banner></div>`;
  document.body.appendChild(root);

  const $ = (s) => root.querySelector(s);
  const $$ = (s) => [...root.querySelectorAll(s)];
  const prevEl = $('[data-prev]');
  const lineEl = $('[data-line]');
  const askEl = $('[data-ask]');
  const casesEl = $('[data-cases]');
  const notesEl = $('[data-notes]');
  const incall = $('[data-incall]');
  const phone = $('[data-phone]');
  const iph = $('[data-iph]');
  const mainScroll = $('[data-scroll]');
  const lc = $('[data-lc]');
  const bgv = $('[data-bgv]');

  $('[data-chips]').innerHTML = Object.entries(S).map(([k, s], i) => `<button type="button" class="jx-pill${s.urgent ? ' jx-pill--crit' : ''}" data-go="${k}" style="--d:${i * 50}ms">${esc(s.label)}</button>`).join('')
    + `<button type="button" class="jx-pill jx-pill--quiet" data-type style="--d:350ms"><span>Or say it in your own words</span></button>`;

  /* ---------- clocks ---------- */
  function tickClocks() {
    $$('[data-clock]').forEach((el) => { el.textContent = clock(); });
    $$('[data-clock-short]').forEach((el) => { el.textContent = clockShort(); });
  }
  setInterval(tickClocks, 5000);

  /* ---------- the voice line (Siri-like, drawn on a canvas) ---------- */
  const cv = $('[data-siri]');
  const cx = cv.getContext('2d');
  let amp = 0.08; let ampT = 0.08; let ph = 0; let raf = 0;
  function sizeCanvas() {
    const r = devicePixelRatio || 1;
    cv.width = 300 * r; cv.height = 56 * r;
  }
  const WAVES = [['rgba(70, 205, 215, 0.95)', 1, 0], ['rgba(255, 255, 255, 0.75)', 0.72, 1.8], ['rgba(10, 130, 145, 0.95)', 0.86, 3.2]];
  function drawWave() {
    raf = requestAnimationFrame(drawWave);
    const lv = live?.level?.();
    if (lv != null) ampT = lv;
    amp += (ampT - amp) * (lv != null ? 0.22 : 0.07);
    ph += reduce ? 0 : 0.085;
    const w = cv.width; const h = cv.height;
    cx.clearRect(0, 0, w, h);
    cx.globalCompositeOperation = 'lighter';
    cx.lineWidth = 2 * (devicePixelRatio || 1);
    for (const [col, k, off] of WAVES) {
      cx.beginPath();
      for (let x = 0; x <= w; x += 3) {
        const t = x / w;
        const env = Math.sin(Math.PI * t) ** 2;
        const y = h / 2 + Math.sin(t * Math.PI * 4 * k + ph * (1 + k * 0.5) + off) * env * amp * h * 0.42;
        if (x) cx.lineTo(x, y); else cx.moveTo(x, y);
      }
      cx.strokeStyle = col;
      cx.stroke();
    }
  }

  /* ---------- counts ---------- */
  function setOpen(by) {
    st.open += by;
    const badge = $('[data-badge]');
    badge.hidden = st.open === 0;
    badge.textContent = st.open;
    $('[data-needs-count]').textContent = st.open || '';
    if (view === 'requests') refresh();
  }

  let toastT;
  function toast(text) {
    const t = $('[data-toast]');
    t.textContent = text;
    t.classList.add('is-on');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('is-on'), 3600);
  }

  /* ---------- captions ---------- */
  function restart(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  async function say(text, sid) {
    ampT = 1;
    lineEl.classList.add('is-dim');
    await wait(420);
    if (sid !== st.sid) return false;
    lineEl.innerHTML = text.split(' ').map((w, i) => `<span style="--i:${i}">${esc(w)}</span>`).join(' ');
    if (curCall && curCall.sid === sid) { curCall.lines.push(['j', text]); if (view === 'calls') refresh(); }
    lineEl.classList.remove('is-dim');
    restart(lineEl, 'is-in');
    await wait(Math.min(2800, 450 + text.split(' ').length * 105));
    ampT = 0.08;
    await wait(200);
    return sid === st.sid;
  }
  function heard(text) {
    prevEl.innerHTML = `<b>You</b>${esc(text)}`;
    if (curCall) { curCall.lines.push(['c', text]); if (view === 'calls') refresh(); }
    restart(prevEl, 'is-in');
    lineEl.classList.add('is-dim');
  }
  function choose(options) {
    return new Promise((resolve) => {
      askEl.innerHTML = options.map((o, i) => `<button type="button" class="jx-pill" data-i="${i}" style="--d:${i * 70}ms">${esc(o.say)}</button>`).join('');
      restart(askEl, 'is-in');
      askEl.onclick = (e) => {
        const b = e.target.closest('[data-i]');
        if (!b) return;
        askEl.onclick = null;
        askEl.innerHTML = '';
        resolve(options[+b.dataset.i]);
      };
    });
  }

  /* ---------- the live call strip in the app ---------- */
  let timerI;
  function setCaller(who, ph2) {
    $('[data-lc-who]').textContent = ph2 ? `${who} · ${ph2}` : who;
    if (curCall && who !== 'Incoming call') { curCall.who = who; curCall.phone = ph2 || ''; }
  }
  function closeCall(outcome, tag) {
    const c = curCall;
    if (!c || !c.live) return;
    c.live = false;
    const s = Math.max(1, Math.round((Date.now() - c.t0) / 1000));
    c.dur = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (outcome) c.outcome = outcome;
    if (tag) c.tag = tag;
    dot('calls');
    refresh();
  }
  let lastHint = '';
  function beginCall() {
    if (st.busy) return 0;
    st.busy = true;
    const sid = ++st.sid;
    root.dataset.stage = 'live';
    prevEl.innerHTML = '';
    lineEl.innerHTML = '';
    askEl.innerHTML = '';
    if (curCall && curCall.live) closeCall('Caller hung up');
    curCall = { id: `c-${sid}`, sid, who: 'Caller', phone: '', time: clock(), t0: Date.now(), lines: [], live: true, outcome: 'In progress', tag: '' };
    db.calls.unshift(curCall);
    lastHint = '';
    if (view !== 'home') setView('home');
    setCaller('Incoming call', '');
    $('[data-lc-state]').textContent = `${NAME} is talking`;
    lc.classList.add('is-on');
    mainScroll.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    const t0 = Date.now();
    clearInterval(timerI);
    $$('[data-timer]').forEach((el) => { el.textContent = '0:00'; });
    timerI = setInterval(() => {
      const s = Math.floor((Date.now() - t0) / 1000);
      $$('[data-timer]').forEach((el) => { el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; });
    }, 500);
    return sid;
  }
  async function endCall(sid) {
    if (sid !== st.sid) return;
    clearInterval(timerI);
    ampT = 0.08;
    closeCall();
    $('[data-lc-state]').textContent = 'Call ended';
    lc.classList.add('is-ended');
    await wait(900);
    lc.classList.remove('is-on', 'is-ended');
  }
  // The ending names every part of Upstate the call just used; on the full site each one links to its page.
  const PARTS = {
    jillian: 'Jillian answered', software: 'Checked your schedule', app: 'Landed in the app',
    texting: 'Texted the patient', phones: 'Rang the on-call doctor',
  };
  const USED = {
    book: ['jillian', 'software', 'app', 'texting'], move: ['jillian', 'software', 'app', 'texting'],
    cancel: ['jillian', 'software', 'app', 'texting'], spanish: ['jillian', 'software', 'app', 'texting'],
    newpt: ['jillian', 'app', 'texting'], urgent: ['jillian', 'phones', 'app', 'texting'],
    faq: ['jillian', 'app'], unknown: ['jillian', 'app'],
  };
  let lastKey = '';
  function showParts() {
    const box = $('[data-parts]');
    const used = USED[lastKey];
    if (!box || !used) { if (box) box.hidden = true; return; }
    const pages = window.UPSTATE_PAGES || {};
    const n = ['', 'one', 'two', 'three', 'four', 'five'][used.length] || used.length;
    box.innerHTML = `<p class="jx-parts__h">That call used ${n} parts of Upstate</p><div class="jx-parts__row">${used.map((k) => (pages[k]
      ? `<a class="jx-part" href="${pages[k]}">${PARTS[k]}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4"/></svg></a>`
      : `<span class="jx-part">${PARTS[k]}</span>`)).join('')}</div>`;
    box.hidden = false;
  }
  function finish(sid) {
    setTimeout(() => {
      if (sid !== st.sid) return;
      const end = () => {
        st.busy = false;
        showParts();
        $('[data-endhint]').textContent = lastHint;
        root.dataset.stage = 'end';
      };
      if (!small.matches || !['book', 'move', 'cancel', 'spanish', 'newpt', 'urgent'].includes(lastKey)) { end(); return; }
      // Phones: the app slides up with what just landed, then makes way for the ending unless the visitor is using it.
      appUp(true);
      setTimeout(() => {
        if (sid !== st.sid) return;
        end();
        if (!appTouched) appUp(false);
      }, reduce ? 1200 : 4200);
    }, reduce ? 200 : small.matches ? 300 : 1500);
  }
  function hangUp() {
    live?.stop('caller_hangup');
    closeCall('Caller hung up');
    st.sid += 1;
    st.busy = false;
    clearInterval(timerI);
    ampT = 0.08;
    askEl.innerHTML = '';
    lc.classList.remove('is-on', 'is-ended');
    stopRing?.();
    appUp(false);
    root.dataset.stage = 'idle';
  }

  /* ---------- running a scenario ---------- */
  async function runSteps(queue, c, sid, sc) {
    while (queue.length) {
      if (sid !== st.sid) return false;
      const s = queue.shift();
      if (s.j) {
        if (!(await say(typeof s.j === 'function' ? s.j() : s.j, sid))) return false;
      } else if (s.ask) {
        const o = await choose(typeof s.ask === 'function' ? s.ask() : s.ask);
        if (sid !== st.sid) return false;
        Object.assign(c, o.set || {});
        heard(o.say);
        if (c.who) setCaller(c.who, c.phone);
        if (o.then) queue.unshift(...o.then);
        if (o.go) { queue.length = 0; queue.push(...S[o.go].steps(c)); sc.key = o.go; }
        await wait(350);
      } else if (s.ring) {
        await urgentFlow(c, sid);
        return false;
      }
    }
    return true;
  }
  async function wrapUp(sid, key, c) {
    const res = S[key].result ? S[key].result(c) : null;
    if (res) {
      res.key = key; res.c = c;
      if (curCall && curCall.sid === sid) { curCall.outcome = res.sentence; curCall.tag = res.kind; }
      const f = c.who.split(' ')[0];
      lastHint = res.kind === 'Cancel'
        ? `Look around the app: the cancel request is in Calendar, and ${f}’s text is in Messages.`
        : `Look around the app: the held time is in Calendar, ${f}’s text is in Messages, and the whole call is in Calls.`;
    }
    await endCall(sid);
    if (res && sid === st.sid) { await landCase(res); applyResult(key, c, res); }
    finish(sid);
  }
  async function runCall(key, words) {
    const sid = beginCall();
    if (!sid) return;
    const sc = { key };
    const c = {};
    lastKey = key;
    if (!(await say(GREETING, sid))) return;
    heard(words || S[key].opener);
    await wait(350);
    if (await runSteps(S[key].steps(c), c, sid, sc)) { lastKey = sc.key; await wrapUp(sid, sc.key, c); }
  }
  async function runFaq(f, words) {
    const sid = beginCall();
    if (!sid) return;
    if (!(await say(GREETING, sid))) return;
    heard(words);
    lastKey = 'faq';
    setCaller('(845) 555-0113', '');
    await wait(350);
    if (!(await say(f.a, sid))) return;
    if (!(await say('Is there anything else I can help with?', sid))) return;
    const o = await choose([{ say: 'Can I book a cleaning too?', go: 'book' }, { say: 'No, that’s all. Thanks!' }]);
    if (sid !== st.sid) return;
    heard(o.say);
    addHandled(`Answered “${f.q.toLowerCase()}” for (845) 555-0113`);
    if (curCall && curCall.sid === sid) { curCall.outcome = `Asked about ${f.q.toLowerCase()}. Answered, nothing for the office.`; curCall.tag = 'Answered'; }
    lastHint = `She answered that alone, so nothing landed in Needs you. Read the whole call in Calls.`;
    if (o.go) {
      const c = {};
      if (await runSteps(S.book.steps(c), c, sid, { key: 'book' })) { lastKey = 'book'; await wrapUp(sid, 'book', c); }
      return;
    }
    if (!(await say('You’re welcome. Have a good night!', sid))) return;
    await endCall(sid);
    finish(sid);
  }
  async function runUnknown(words) {
    const sid = beginCall();
    if (!sid) return;
    if (!(await say(GREETING, sid))) return;
    heard(words);
    lastKey = 'unknown';
    await wait(350);
    if (!(await say('I can take a message for the office. I can also book, move or cancel a visit, or reach the doctor if it’s urgent. What would you like?', sid))) return;
    const o = await choose(Object.entries(S).slice(0, 4).map(([k, s]) => ({ say: s.label, go: k })));
    if (sid !== st.sid) return;
    heard(o.say);
    const c = {};
    const sc = { key: o.go };
    if (await runSteps(S[o.go].steps(c), c, sid, sc)) await wrapUp(sid, sc.key, c);
  }
  function route(words) {
    const w = words.trim();
    if (!w) return;
    for (const [re, key] of ROUTES) if (re.test(w)) return runCall(key, w);
    const f = FAQ.find((x) => x.re.test(w));
    if (f) return runFaq(f, w);
    return runUnknown(w);
  }

  function addHandled(text) {
    const li = document.createElement('li');
    li.className = 'is-new';
    li.innerHTML = `<span>${esc(text)}</span><time>${clock()}</time>`;
    $('[data-done]').prepend(li);
  }

  /* ---------- cases ---------- */
  let caseN = 0;
  const first = (n) => esc(n.split(' ')[0]);
  function caseHTML(k) {
    const checks = k.checks.map(([tone, t]) => `<span class="jx-check" data-tone="${tone}">${tone === 'ok' ? ic('check') : ''}${esc(t)}</span>`).join('');
    return `
      <div class="jx-case__row">
        <span class="jx-av">${initials(k.who)}</span>
        <div class="jx-case__main">
          <div class="jx-case__name">${esc(k.who)}<span class="jx-tag" data-kind="${esc(k.kind)}">${esc(k.kind)}</span>${k.lang ? `<span class="jx-tag">${esc(k.lang)}</span>` : ''}<time>${clock()}</time></div>
          <div class="jx-case__sent">${esc(k.sentence)}</div>
          <div class="jx-case__checks">${checks}</div>
        </div>
        <div class="jx-case__acts">
          <button type="button" class="jx-btn jx-btn--primary" data-act="primary">${esc(k.primary)}</button>
          <button type="button" class="jx-more" data-act="more" aria-expanded="false" aria-label="Details">${ic('chev')}</button>
        </div>
      </div>
      <div class="jx-case__det"><div>
        <p class="jx-sum"><span>Call summary</span>${esc(k.summary)}</p>
        <dl class="jx-facts">${k.facts.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>
      </div></div>`;
  }
  function drop(el) {
    $('[data-empty]')?.remove();
    casesEl.prepend(el);
    setOpen(1);
    requestAnimationFrame(() => el.classList.add('is-in'));
    const y = lc.classList.contains('is-on') ? 0 : casesEl.offsetTop - 70;
    mainScroll.scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' });
    setTimeout(() => el.classList.remove('is-new'), 2600);
  }
  async function landCase(k) {
    const el = document.createElement('article');
    el.className = 'jx-case is-new';
    el.id = `jx-case-${++caseN}`;
    el.innerHTML = caseHTML(k);
    el._k = k;
    k.el = el;
    k.time = clock();
    db.reqs.unshift(k);
    await wait(reduce ? 0 : 500);
    push({ app: 'Upstate', title: k.push[0], body: k.push[1], target: el.id });
    drop(el);
  }
  casesEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const el = b.closest('.jx-case');
    const k = el._k;
    const act = b.dataset.act;
    if (act === 'more') {
      b.setAttribute('aria-expanded', el.classList.toggle('is-open'));
    } else if (act === 'primary') {
      confirmCase(k);
    } else if (act === 'ring') {
      if (!st.ring) ringDoctor(el, k);
    }
  });


  /* ---------- the rest of the app: Messages, Calls, Calendar, Requests, Patients ----------
   * One small store. Every call, text, held time and request the visitor creates lands here,
   * so they can click through the app and see the same story from each page. */
  const PATIENTS = [
    ['Olivia Bennett', '(845) 555-0148', 'Mar 4, 1988', 'Delta Dental', 'Jun 12'],
    ['Emily Carter', '(845) 555-0142', 'Aug 27, 1990', 'Delta Dental', 'Jun 5'],
    ['Mark Davis', '(845) 555-0177', 'Jul 19, 1975', 'Cigna', 'May 3'],
    ['Paul Grant', '(845) 555-0110', 'Jan 22, 1962', 'Aetna', 'Jun 30'],
    ['Lucía Morales', '(845) 555-0631', 'May 12, 1979', 'MetLife', 'Apr 18'],
    ['Rachel Stein', '(845) 555-0758', 'Sep 30, 1991', 'Delta Dental', 'Aug 9'],
    ['Sarah Kim', '(845) 555-0124', 'Feb 2, 1984', 'Cigna', 'Jul 21'],
    ['James O’Neil', '(845) 555-0193', 'Nov 11, 1958', 'Self-pay', 'Sep 2'],
    ['Priya Shah', '(845) 555-0166', 'Jun 8, 1996', 'Delta Dental', 'Oct 14'],
  ];
  let vid = 0;
  function seedDb() {
    const v = (who, what, n, t, len = 60) => ({ id: ++vid, who, what, n, m: toMin(t), len, status: 'booked' });
    db = {
      visits: [
        v('Paul Grant', 'Exam', 0, '8:00 AM'), v('Mark Davis', 'Periodic exam', 0, '10:00 AM'), v('Sarah Kim', 'Cleaning', 0, '1:00 PM'),
        v('Priya Shah', 'Filling', 1, '11:00 AM'), v('James O’Neil', 'Crown prep', 2, '10:00 AM', 90), v('Sarah Kim', 'Follow-up', 3, '2:00 PM', 30),
        v('Emily Carter', 'Cleaning', 4, '11:00 AM'), v('Priya Shah', 'Cleaning', 6, '3:00 PM'), v('James O’Neil', 'Crown seat', 8, '9:00 AM'),
      ],
      patients: PATIENTS.map(([name, phone, dob, ins, last]) => ({ name, phone, dob, ins, last })),
      threads: [
        { who: 'Paul Grant', phone: '(845) 555-0110', msgs: [
          { out: true, by: 'Reminder', time: '6:00 PM', text: `${PRACTICE}: Reminder, your visit is tomorrow at 8:00 AM with ${DOCTOR}. Reply C to confirm.` },
          { out: false, time: '10:11 PM', text: 'C' },
          { out: true, by: NAME, time: '10:12 PM', text: 'Thanks, Paul, you’re confirmed. See you tomorrow at 8:00 AM!' },
        ] },
        { who: 'Sarah Kim', phone: '(845) 555-0124', msgs: [
          { out: false, time: '4:51 PM', text: 'Hi! Is there any chance of something tomorrow afternoon?' },
          { out: true, by: 'Front desk', time: '4:56 PM', text: 'Hi Sarah, we can do 1:00 PM tomorrow. Want it?' },
          { out: false, time: '4:58 PM', text: 'Yes please, thank you!' },
          { out: true, by: 'Front desk', time: '4:58 PM', text: 'You’re booked for tomorrow at 1:00 PM. See you then!' },
        ] },
      ],
      calls: [
        { id: 'c-seed-2', who: '(845) 555-0199', phone: '', time: '10:58 PM', dur: '0:48', tag: 'Answered', outcome: 'Asked for office hours. Answered, nothing for the office.',
          lines: [['j', GREETING], ['c', 'Hi, what time do you open tomorrow?'], ['j', 'We open at 8 AM tomorrow and we’re here until 5 PM.'], ['c', 'Great, thanks.']] },
        { id: 'c-seed-1', who: 'Paul Grant', phone: '(845) 555-0110', time: '5:42 PM', dur: '1:12', tag: 'Front desk', outcome: 'Answered by the front desk.', lines: [] },
      ],
      reqs: [
        { seed: true, done: true, kind: 'Confirm', who: 'Paul Grant', sentence: 'Confirmed tomorrow’s 8:00 AM visit by text', by: NAME, time: '10:12 PM' },
        { seed: true, done: true, kind: 'Book', who: 'Sarah Kim', sentence: 'Booked tomorrow at 1:00 PM', by: 'Front desk', time: '4:58 PM' },
      ],
    };
  }
  seedDb();
  let curCall = null;
  let view = 'home';
  let calPage = 0;
  let thread = 0;
  let openPt = '';
  const viewEl = (v) => $(`[data-view="${v}"]`);
  function dot(v, on = true) { if (v !== view) { const d = $(`[data-dot="${v}"]`); if (d) d.hidden = !on; } }
  function setView(v) {
    view = v;
    $$('[data-nav]').forEach((b) => b.classList.toggle('is-on', b.dataset.nav === v));
    $$('[data-view]').forEach((el) => el.classList.toggle('is-on', el.dataset.view === v));
    const d = $(`[data-dot="${v}"]`); if (d) d.hidden = true;
    mainScroll.classList.toggle('is-fill', v === 'messages');
    render(v);
    mainScroll.scrollTo({ top: 0 });
  }
  function refresh() { if (view !== 'home') render(view); }
  function render(v) {
    const el = viewEl(v);
    if (!el || v === 'home') return;
    el.innerHTML = ({ messages: messagesHTML, calls: callsHTML, calendar: calendarHTML, requests: requestsHTML, patients: patientsHTML })[v]();
    if (v === 'calendar') { const h = el.querySelector('.is-fresh'); if (h) setTimeout(() => mainScroll.scrollTo({ top: Math.max(0, h.offsetTop - 90), behavior: reduce ? 'auto' : 'smooth' }), 60); }
    if (v === 'messages') { const c = el.querySelector('.jx-conv__msgs'); if (c) c.scrollTop = c.scrollHeight; }
  }
  const pageHead = (title, right = '') => `<div class="jx-head"><h3>${title}</h3>${right}</div>`;

  /* texts */
  function text(who, phone, t, by = NAME, extra = {}) {
    let th = db.threads.find((x) => x.who === who);
    if (!th) { th = { who, phone, msgs: [] }; db.threads.unshift(th); } else { db.threads.splice(db.threads.indexOf(th), 1); db.threads.unshift(th); }
    th.msgs.push({ out: true, by, time: clock(), text: t, fresh: true, ...extra });
    thread = 0;
    dot('messages');
    refresh();
  }
  function messagesHTML() {
    const th = db.threads[thread] || db.threads[0];
    const list = db.threads.map((x, i) => {
      const last = x.msgs[x.msgs.length - 1];
      return `<button type="button" class="jx-thr${x === th ? ' is-on' : ''}" data-thread="${i}"><span class="jx-av jx-av--sm">${initials(x.who)}</span><span class="jx-thr__t"><b>${esc(x.who)}<time>${esc(last.time)}</time></b><span>${last.out ? `${esc(last.by)}: ` : ''}${esc(last.text)}</span></span></button>`;
    }).join('');
    const msgs = th.msgs.map((m) => `<div class="jx-msg${m.out ? ' is-out' : ''}${m.fresh ? ' is-fresh' : ''}"><p>${esc(m.text)}${m.link ? `<span class="jx-msg__link">${ic('lock')}${esc(m.link)}</span>` : ''}</p><small>${m.out ? `${esc(m.by)} · ` : ''}${esc(m.time)}</small></div>`).join('');
    db.threads.forEach((x) => x.msgs.forEach((m) => { m.fresh = false; }));
    return `<div class="jx-msgs"><div class="jx-msgs__list"><div class="jx-msgs__h">Messages</div>${list}</div>
      <div class="jx-conv"><div class="jx-conv__h"><b>${esc(th.who)}</b><span>${esc(th.phone)}</span></div><div class="jx-conv__msgs">${msgs}</div>
      <div class="jx-conv__in"><span>Text ${esc(th.who.split(' ')[0])}…</span></div></div></div>`;
  }

  /* calls */
  function callsHTML() {
    const rows = db.calls.map((c) => `
      <article class="jx-call${c.open ? ' is-open' : ''}${c.live ? ' is-live' : ''}" data-call="${c.id}">
        <button type="button" class="jx-call__row" data-callrow>
          <span class="jx-av${c.tag === 'Urgent' ? ' jx-av--crit' : ''}">${/^\(/.test(c.who) ? ic('calls') : initials(c.who)}</span>
          <span class="jx-call__main"><b>${esc(c.who)}${c.tag ? `<span class="jx-tag" data-kind="${esc(c.tag)}">${esc(c.tag)}</span>` : ''}</b><span>${esc(c.live ? `On the line with ${NAME} now` : c.outcome)}</span></span>
          <span class="jx-call__meta"><time>${esc(c.time)}</time><small>${c.live ? '<span class="jx-lc__tag">Live</span>' : esc(c.dur || '')}</small></span>
        </button>
        <div class="jx-case__det"><div>${c.lines.length ? `<ol class="jx-tr">${c.lines.map(([w, t]) => `<li class="is-${w}"><b>${w === 'j' ? NAME : (c.who.split(' ')[0])}</b><span>${esc(t)}</span></li>`).join('')}</ol>` : '<p class="jx-tr__none">The front desk took this call. No transcript.</p>'}</div></div>
      </article>`).join('');
    return `${pageHead('Calls', `<span class="jx-on"><i></i>${NAME} answers after hours</span>`)}<p class="jx-pagesub">Every call ${NAME} takes is recorded word for word. Open one to read it.</p><div class="jx-list">${rows}</div>`;
  }

  /* calendar */
  const CAL_START = 8 * 60; const CAL_END = 17 * 60; const ROW = 50;
  function calendarHTML() {
    const days = [0, 1, 2, 3, 4].map((i) => calPage * 5 + i);
    const hours = [];
    for (let m = CAL_START; m < CAL_END; m += 60) hours.push(m);
    const head = days.map((n) => { const d = workday(n); return `<div class="jx-cal__d"><span>${n === 0 ? 'Tomorrow' : DOW[d.getDay()].slice(0, 3)}</span><b>${d.getDate()}</b></div>`; }).join('');
    const cols = days.map((n) => `<div class="jx-cal__col">${db.visits.filter((v) => v.n === n && !v.gone).map((v) => {
      const lab = v.status === 'hold' ? 'On hold' : v.status === 'moving' ? `Moving to ${v.to}` : v.status === 'cancel' ? 'Cancel requested' : fromMin(v.m);
      return `<div class="jx-ev${v.fresh ? ' is-fresh' : ''}" data-st="${v.status}" style="top:${((v.m - CAL_START) / 60) * ROW + 1}px;height:${(v.len / 60) * ROW - 3}px"><b>${esc(v.who)}</b><span>${esc(v.what)}</span><small>${esc(lab)}</small></div>`;
    }).join('')}</div>`).join('');
    db.visits.forEach((v) => { v.fresh = false; });
    const range = `${dayShort(workday(days[0]))} – ${dayShort(workday(days[4]))}`;
    return `${pageHead('Calendar', `<span class="jx-cal__nav"><button type="button" data-calpage="-1"${calPage === 0 ? ' disabled' : ''} aria-label="Earlier">${ic('chev', 'is-flip')}</button><span>${range}</span><button type="button" data-calpage="1"${calPage >= 1 ? ' disabled' : ''} aria-label="Later">${ic('chev')}</button></span>`)}
      <div class="jx-cal__legend"><span data-st="booked">Booked</span><span data-st="hold">On hold, waiting for your OK</span><span data-st="cancel">Change requested</span></div>
      <div class="jx-cal"><div class="jx-cal__top"><div></div>${head}</div>
        <div class="jx-cal__grid" style="height:${hours.length * ROW}px"><div class="jx-cal__hours">${hours.map((m) => `<span>${fromMin(m).replace(':00', '')}</span>`).join('')}</div>${cols}</div></div>`;
  }
  function addVisit(who, what, s, status, extra = {}) {
    const v = { id: ++vid, who, what, n: s.n, m: s.m, len: 60, status, fresh: true, ...extra };
    db.visits.push(v);
    calPage = s.n >= 5 ? 1 : 0;
    dot('calendar');
    return v;
  }
  function findVisit(who) { return db.visits.find((v) => v.who === who && !v.gone && v.status === 'booked'); }
  function visitSlot(who) { const v = findVisit(who); return v ? at(v.n, fromMin(v.m)) : null; }

  /* requests */
  function urgentSentence(k) {
    const f = first(k.who);
    return k.status === 'ringing' ? `Ringing ${DOCTOR} now. ${f} is on hold with ${NAME}.`
      : k.status === 'reached' ? `${DOCTOR} reached and talking with ${f}` : `${DOCTOR} not reached yet. ${f} is waiting for a call back.`;
  }
  function requestsHTML() {
    const row = (k, i) => `
      <div class="jx-req${k.done ? ' is-done' : ''}">
        <span class="jx-av${k.urgent ? ' jx-av--crit' : ''}">${initials(k.who)}</span>
        <div class="jx-case__main">
          <div class="jx-case__name">${esc(k.who)}<span class="jx-tag" data-kind="${esc(k.kind)}">${esc(k.kind)}</span><time>${esc(k.time || '')}</time></div>
          <div class="jx-req__s">${esc(k.done ? (k.doneLine || k.sentence) : (k.urgent ? urgentSentence(k) : k.sentence))}</div>
        </div>
        ${k.done ? `<span class="jx-req__by">${ic('check')}${esc(k.by || 'You')}</span>`
          : k.urgent ? (k.status === 'ringing' ? '' : `<button type="button" class="jx-btn jx-btn--secondary" data-req="${i}">Open on Home</button>`)
          : `<button type="button" class="jx-btn jx-btn--primary" data-req="${i}">${esc(k.primary)}</button>`}
      </div>`;
    const open = db.reqs.filter((k) => !k.done);
    const done = db.reqs.filter((k) => k.done);
    return `${pageHead('Requests')}<p class="jx-pagesub">Everything ${NAME} took down tonight. Approve in one click; the patient gets the text.</p>
      <h4 class="jx-sh">Needs you <span>${open.length || ''}</span></h4>
      <div class="jx-list">${open.length ? open.map((k) => row(k, db.reqs.indexOf(k))).join('') : '<p class="jx-empty">You’re all caught up.</p>'}</div>
      <h4 class="jx-sh">Done</h4><div class="jx-list">${done.map((k) => row(k, db.reqs.indexOf(k))).join('')}</div>`;
  }

  /* patients */
  function nextVisit(name) {
    const v = db.visits.filter((x) => x.who === name && !x.gone && x.status !== 'moving' && x.status !== 'cancel').sort((a, b) => a.n - b.n || a.m - b.m)[0];
    return v ? { text: `${dayShort(workday(v.n))}, ${fromMin(v.m)}`, hold: v.status === 'hold' } : null;
  }
  function patientsHTML() {
    const q = ($('[data-ptq]')?.value || '').trim().toLowerCase();
    const list = db.patients.filter((p) => !q || `${p.name} ${p.phone}`.toLowerCase().includes(q));
    const rows = list.map((p) => {
      const nv = nextVisit(p.name);
      const acts = [...db.calls.filter((c) => c.who === p.name && c.time).map((c) => [c.time, `Call · ${c.live ? 'live now' : c.outcome}`]),
        ...(db.threads.find((t) => t.who === p.name)?.msgs.slice(-2).map((m) => [m.time, `${m.out ? `Text from ${m.by}` : 'Text from patient'} · ${m.text}`]) || [])];
      return `<article class="jx-pt${openPt === p.name ? ' is-open' : ''}${p.isNew ? ' is-new' : ''}">
        <button type="button" class="jx-pt__row" data-pt="${esc(p.name)}"><span class="jx-av">${initials(p.name)}</span>
          <span class="jx-call__main"><b>${esc(p.name)}${p.isNew ? '<span class="jx-tag" data-kind="New patient">New</span>' : ''}</b><span>${esc(p.phone)} · ${esc(p.dob)}</span></span>
          <span class="jx-pt__next">${nv ? `<small>${nv.hold ? 'On hold' : 'Next visit'}</small>${esc(nv.text)}` : '<small>Next visit</small>None'}</span></button>
        <div class="jx-case__det"><div><dl class="jx-facts"><div><dt>Insurance</dt><dd>${esc(p.ins)}</dd></div><div><dt>Last visit</dt><dd>${esc(p.last)}</dd></div><div><dt>Mobile</dt><dd>${esc(p.phone)}</dd></div><div><dt>Date of birth</dt><dd>${esc(p.dob)}</dd></div></dl>
          ${acts.length ? `<ul class="jx-pt__act">${acts.slice(0, 4).map(([t, a]) => `<li><time>${esc(t)}</time><span>${esc(a)}</span></li>`).join('')}</ul>` : ''}</div></div>
      </article>`;
    }).join('');
    const prev = $('[data-ptq]');
    const keep = prev && document.activeElement === prev;
    queueMicrotask(() => { if (keep) { const n = $('[data-ptq]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); } });
    return `${pageHead('Patients', `<span class="jx-pagecount">${db.patients.length} patients</span>`)}
      <label class="jx-search">${ic('search')}<input data-ptq type="text" placeholder="Search by name or phone" value="${esc(q)}" autocomplete="off"></label>
      <div class="jx-list">${rows || '<p class="jx-empty">No one by that name.</p>'}</div>`;
  }

  /* What each finished call leaves behind across the app. */
  const SPANISH_DAY = (s) => `el ${dayEs(s.day)} a las ${s.time.replace(/ [AP]M/, '')}`;
  function applyResult(key, c, k) {
    const f = c.who.split(' ')[0];
    if (key === 'move' || (key === 'cancel' && c.rebook)) {
      const to = c.pick || c.rebook;
      const was = db.visits.find((v) => v.who === c.who && !v.gone && v.n === c.was.n && v.m === c.was.m);
      if (was) { was.status = 'moving'; was.to = to.short; k.wasV = was; }
      k.holdV = addVisit(c.who, was ? was.what : 'Visit', to, 'hold');
      text(c.who, c.phone, `Hi ${f}, this is ${NAME} at ${PRACTICE}. We’re holding ${to.long} for you. Your ${c.was.short} visit is released once the office confirms in the morning.`);
    } else if (key === 'cancel') {
      const was = db.visits.find((v) => v.who === c.who && !v.gone && v.n === c.was.n && v.m === c.was.m);
      if (was) { was.status = 'cancel'; was.fresh = true; k.wasV = was; calPage = 0; dot('calendar'); }
      text(c.who, c.phone, `Hi ${f}, ${NAME} at ${PRACTICE} here. We got your request to cancel tomorrow at 10:00 AM. Feel better, and text us anytime to rebook.`);
    } else if (key === 'spanish') {
      k.holdV = addVisit(c.who, 'Cleaning', c.pick, 'hold');
      text(c.who, c.phone, `Hola ${f}, le habla ${NAME} de ${PRACTICE}. Le apartamos ${SPANISH_DAY(c.pick)}. La oficina se lo confirma por la mañana.`);
    } else if (key === 'newpt') {
      if (!db.patients.find((p) => p.name === c.who)) { db.patients.unshift({ name: c.who, phone: c.phone, dob: 'On the intake form', ins: c.ins, last: 'New patient', isNew: true }); dot('patients'); }
      k.holdV = addVisit(c.who, 'New patient exam', c.pick, 'hold');
      text(c.who, c.phone, `Welcome to ${PRACTICE}, ${f}! We’re holding ${c.pick.long} for you. Please fill out your new patient form before the visit.`, NAME, { link: 'New patient form' });
    } else if (key === 'book') {
      k.holdV = addVisit(c.who, 'Cleaning', c.pick, 'hold');
      text(c.who, c.phone, `Hi ${f}, this is ${NAME} at ${PRACTICE}. We’re holding ${c.pick.long} for your cleaning. The office will confirm in the morning.`);
      if (/New insurance/.test(c.ins || '')) text(c.who, c.phone, 'Here’s the secure link for a photo of your new insurance card.', NAME, { link: 'Upload insurance card' });
    }
    dot('patients');
  }
  /* The front desk approves a request: the calendar, the patient's texts and Requests all follow. */
  function confirmCase(k) {
    if (k.done) return;
    k.done = true;
    k.by = 'You';
    k.time = clock();
    if (k.el) {
      const el = k.el;
      el.classList.add('is-done');
      el.classList.remove('is-open');
      el.querySelector('.jx-case__sent').textContent = k.doneLine;
      const b = el.querySelector('[data-act="primary"]');
      if (b) b.innerHTML = `${ic('check')}Done`;
      const ch = el.querySelector('.jx-case__checks');
      if (ch) ch.innerHTML = `<span class="jx-check" data-tone="ok">${ic('check')}Handled by you at ${esc(clock())}</span>`;
    }
    setOpen(-1);
    const f = k.who.split(' ')[0];
    if (k.holdV) { k.holdV.status = 'booked'; k.holdV.fresh = true; }
    if (k.wasV) k.wasV.gone = true;
    if (k.live && k.key !== 'urgent') {
      if (k.holdV) text(k.who, k.phone, `${PRACTICE}: You’re confirmed for ${dayLong(workday(k.holdV.n))} at ${fromMin(k.holdV.m)} with ${DOCTOR}. Reply C to confirm or call us to change.`, 'You');
      else if (k.kind === 'Cancel') text(k.who, k.phone, `${PRACTICE}: Your visit is cancelled. Text us anytime to rebook.`, 'You');
    } else if (k.key === 'urgent') {
      const s = slot(0, '8:00 AM');
      addVisit(k.who, 'Emergency follow-up', s, 'booked');
      text(k.who, k.phone, `${PRACTICE}: ${DOCTOR} would like to see you ${s.short.replace(/^\w+/, 'tomorrow')}. Reply C to confirm.`, 'You');
    } else if (k.key === 'spanish') {
      text(k.who, k.phone, `${PRACTICE}: ¡Listo, ${f}! Su cita es ${SPANISH_DAY(k.c.pick)}. Responda C para confirmar.`, 'You');
    } else if (k.kind === 'Cancel') {
      text(k.who, k.phone, `${PRACTICE}: Your visit tomorrow at 10:00 AM is cancelled. Text us anytime to rebook.`, 'You');
    } else {
      const s = k.holdV;
      text(k.who, k.phone, `${PRACTICE}: You’re confirmed for ${dayLong(workday(s.n))} at ${fromMin(s.m)} with ${DOCTOR}. Reply C to confirm or call us to change.`, 'You');
    }
    dot('calendar');
    toast(k.doneLine);
    refresh();
  }

  /* clicks inside the pages */
  $('.jx-main').addEventListener('click', (e) => {
    const t = e.target;
    const th = t.closest('[data-thread]');
    if (th) { thread = +th.dataset.thread; render('messages'); return; }
    const cr = t.closest('[data-callrow]');
    if (cr) { const c = db.calls.find((x) => x.id === cr.parentElement.dataset.call); c.open = !c.open; cr.parentElement.classList.toggle('is-open', c.open); return; }
    const cp = t.closest('[data-calpage]');
    if (cp) { calPage = Math.max(0, Math.min(1, calPage + +cp.dataset.calpage)); render('calendar'); return; }
    const rq = t.closest('[data-req]');
    if (rq) {
      const k = db.reqs[+rq.dataset.req];
      if (k.urgent) { setView('home'); if (k.el) { mainScroll.scrollTo({ top: k.el.offsetTop - 70 }); restart(k.el, 'is-flash'); } } else confirmCase(k);
      return;
    }
    const pt = t.closest('[data-pt]');
    if (pt) { openPt = openPt === pt.dataset.pt ? '' : pt.dataset.pt; pt.parentElement.classList.toggle('is-open', openPt === pt.dataset.pt); $$('.jx-pt').forEach((x) => { if (x !== pt.parentElement) x.classList.remove('is-open'); }); }
  });
  $('.jx-main').addEventListener('input', (e) => { if (e.target.matches('[data-ptq]')) render('patients'); });
  $('.jx-side').addEventListener('click', (e) => { const b = e.target.closest('[data-nav]'); if (b) setView(b.dataset.nav); });

  /* ---------- the phone ---------- */
  let bannerT; let unread = 0;
  let stopRing = null; // ends a ringing doctor's phone at once
  let appTouched = false;
  /* Phones: the app is a sheet over the call. Wide screens always show it, so this does nothing there. */
  function appUp(on) {
    if (on && !small.matches) return;
    appTouched = false;
    root.classList.toggle('is-app', on);
    if (on) $('[data-banner]').classList.remove('is-on');
  }
  $('.jx-mac').addEventListener('pointerdown', () => { appTouched = true; });
  function phoneUp(on) {
    iph.classList.toggle('is-up', on);
    if (on) { unread = 0; $('[data-phone-count]').hidden = true; $('[data-banner]').classList.remove('is-on'); }
  }
  function push({ app, title, body, target, sms }) {
    const n = document.createElement('button');
    n.type = 'button';
    n.className = 'jx-note';
    n.innerHTML = `
      <span class="jx-note__app" data-app="${sms ? 'sms' : 'up'}">${sms ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4c-4.97 0-9 3.36-9 7.5 0 2.2 1.13 4.17 2.93 5.54L5.3 20l3.6-1.8c.97.26 2.02.4 3.1.4 4.97 0 9-3.36 9-7.5S16.97 4 12 4z"/></svg>' : '<b>U</b>'}</span>
      <span class="jx-note__txt"><span class="jx-note__top"><b>${esc(app)}</b><time>now</time></span><strong>${esc(title)}</strong><span>${esc(body)}</span></span>`;
    n.addEventListener('click', () => {
      const t = target && document.getElementById(target);
      if (!t) return;
      phoneUp(false);
      if (!st.busy) appUp(true);
      if (view !== 'home') setView('home');
      mainScroll.scrollTo({ top: t.offsetTop - 70, behavior: reduce ? 'auto' : 'smooth' });
      restart(t, 'is-flash');
    });
    notesEl.prepend(n);
    while (notesEl.children.length > 3) notesEl.lastChild.remove();
    restart(phone, 'is-buzz');
    if (small.matches && !iph.classList.contains('is-up')) {
      const bn = $('[data-banner]');
      bn.innerHTML = '';
      const copy = n.cloneNode(true);
      copy.addEventListener('click', () => { bn.classList.remove('is-on'); n.click(); });
      bn.appendChild(copy);
      restart(bn, 'is-on');
      clearTimeout(bannerT);
      bannerT = setTimeout(() => bn.classList.remove('is-on'), 4200);
      unread += 1;
      const pc = $('[data-phone-count]');
      pc.hidden = false;
      pc.textContent = unread;
    }
  }

  /* ---------- urgent: ring the on-call doctor ---------- */
  async function urgentFlow(c, sid, onDoctor) {
    const gist = c.gist || 'Swollen jaw, throbbing pain';
    const k = { urgent: true, concern: gist, safety: c.safety, live: !!onDoctor, key: 'urgent', kind: 'Urgent', who: c.who, phone: c.phone, er: c.er, onset: c.onset || 'Tonight' };
    if (curCall && curCall.sid === sid) curCall.tag = 'Urgent';
    // On-call text, worded like buildUrgentEscalationSmsBody (after hours, with the gist)
    push({ app: 'Messages', sms: true, title: PRACTICE, body: `${PRACTICE}: after-hours urgent caller ${c.who} — reaching the on-call doctor. Please stand by or call back ASAP. Callback: ${c.phone}. ${gist}. Open Upstate IP Voice to review.` });
    $('[data-lc-state]').textContent = `On hold · ringing ${DOCTOR}`;
    k.status = 'ringing';
    const el = await landUrgent(k);
    await wait(1400);
    if (sid !== st.sid) return;
    askEl.innerHTML = `<p class="jx-nudge">${small.matches ? `You’re ${DOCTOR} now. Answer the phone.` : `You’re ${DOCTOR} now. Answer the phone`}${small.matches ? '' : arrow}</p>`;
    restart(askEl, 'is-in');
    live?.front?.('doc');
    const reached = await ring(c, sid, false);
    askEl.innerHTML = '';
    if (sid !== st.sid) return;
    const f = first(c.who);
    k.steps.pop();
    if (reached) {
      k.status = 'reached';
      k.steps.push(['done', `${DOCTOR} pressed 1 inside ${RING_WINDOW} seconds`, clock()], ['ok', `Connected to ${f}`, clock()]);
    } else {
      k.status = 'not';
      k.steps.push(['miss', `Rang ${DOCTOR}. No answer in ${RING_WINDOW} seconds.`, clock()], ['done', onDoctor ? `Asked ${DOCTOR} to call ${f} back` : `Told ${f} the office calls back within 15 minutes`, clock()]);
    }
    el.innerHTML = urgentHTML(k, k.steps);
    restart(el, 'is-flash');
    if (curCall && curCall.sid === sid) curCall.outcome = reached ? `${gist.split(',')[0]}. ${DOCTOR} pressed 1 and took the call.` : `${gist.split(',')[0]}. ${DOCTOR} didn’t answer; callback promised.`;
    lastHint = reached ? 'Read the whole call in Calls. The case stays in Requests until someone books the follow-up.' : onDoctor ? 'Read the whole call in Calls.' : `Read the whole call in Calls, and the text ${f} got in Messages.`;
    if (onDoctor) { refresh(); onDoctor(reached); return; } // on a live call she says the rest herself
    if (!reached) text(c.who, c.phone, `${PRACTICE}: ${DOCTOR} has your number, and the office will call you back within 15 minutes. If it gets worse, call 911.`);
    refresh();
    if (reached) await say(`${DOCTOR} is on the line now. Connecting you.`, sid);
    else await say(`I couldn’t reach ${DOCTOR} just yet. I’ve texted the doctor your number, and the office will call you back within 15 minutes. If it gets worse, call 911.`, sid);
    await endCall(sid);
    finish(sid);
  }

  /** Rings the phone. Resolves true if the "doctor" answered and pressed 1 inside the window. */
  function ring(c, sid, again) {
    return new Promise((resolve) => {
      let left = RING_WINDOW;
      let stage = 'ringing';
      st.ring = true;
      phone.classList.add('is-ringing');
      incall.hidden = false;
      const cap = iph.querySelector('figcaption');
      const capWas = cap.textContent;
      if (small.matches) { phoneUp(true); cap.textContent = `You’re ${DOCTOR} now`; }
      const draw = () => {
        if (stage === 'ringing') {
          incall.innerHTML = `
            <div class="jx-incall__who"><small>Urgent call · ${PRACTICE}</small><strong>${esc(c.who)}</strong><span>via ${NAME}, after hours</span></div>
            <div class="jx-incall__left">${left}s to answer</div>
            <div class="jx-incall__btns">
              <span><button type="button" class="jx-rb jx-rb--no" data-ph="decline" aria-label="Decline">${ic('end')}</button><small>Decline</small></span>
              <span><button type="button" class="jx-rb jx-rb--yes" data-ph="accept" aria-label="Accept">${ic('calls')}</button><small>Accept</small></span>
            </div>`;
        } else if (stage === 'ivr') {
          incall.innerHTML = `
            <div class="jx-incall__who"><small>${PRACTICE}</small><strong>Urgent caller</strong><span>${left}s to press 1</span></div>
            <p class="jx-incall__ivr">“This is ${NAME} from ${PRACTICE}. ${esc(c.who)} is on the line${c.gist ? `. ${esc(c.gist)}` : ` with a swollen jaw and throbbing pain${c.er ? ', and trouble swallowing. She was told to call 911' : ''}`}. Press 1 to talk to ${c.gist ? 'them' : 'her'} now.”</p>
            <div class="jx-keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '*', 0, '#'].map((n) => `<button type="button" class="jx-key${n === 1 ? ' is-hot' : ''}" data-ph="key" data-k="${n}">${n}</button>`).join('')}</div>`;
        } else {
          incall.innerHTML = `
            <div class="jx-incall__who"><small>Connected</small><strong>${esc(c.who)}</strong><span data-ctime>0:01</span></div>
            <div class="jx-incall__btns jx-incall__btns--one"><span><button type="button" class="jx-rb jx-rb--no" aria-label="End call">${ic('end')}</button><small>End</small></span></div>`;
        }
      };
      draw();
      const finishRing = (ok) => {
        clearInterval(t);
        stopRing = null;
        if (small.matches) cap.textContent = capWas;
        st.ring = false;
        phone.classList.remove('is-ringing');
        incall.onclick = null;
        if (ok) {
          stage = 'connected';
          draw();
          let s = 1;
          const ct = setInterval(() => { s += 1; const x = incall.querySelector('[data-ctime]'); if (x) x.textContent = `0:${String(s).padStart(2, '0')}`; }, 1000);
          setTimeout(() => { clearInterval(ct); incall.hidden = true; incall.innerHTML = ''; phoneUp(false); }, reduce ? 400 : small.matches ? 2200 : 3600);
        } else {
          incall.hidden = true;
          incall.innerHTML = '';
          if (small.matches) phoneUp(false); else setTimeout(() => phoneUp(false), 700);
        }
        resolve(ok);
      };
      const t = setInterval(() => {
        if (sid !== st.sid && !again) { finishRing(false); return; }
        left -= 1;
        const a = incall.querySelector('.jx-incall__left');
        if (a) a.textContent = `${left}s to answer`;
        const b = incall.querySelector('.jx-incall__who span');
        if (stage === 'ivr' && b) b.textContent = `${left}s to press 1`;
        if (left <= 0) finishRing(false);
      }, 1000);
      stopRing = () => finishRing(false);
      incall.onclick = (e) => {
        const b = e.target.closest('[data-ph]');
        if (!b) return;
        if (b.dataset.ph === 'accept') { stage = 'ivr'; phone.classList.remove('is-ringing'); draw(); }
        else if (b.dataset.ph === 'decline') finishRing(false);
        else if (b.dataset.ph === 'key') { b.classList.add('is-press'); if (b.dataset.k === '1') setTimeout(() => finishRing(true), 220); }
      };
    });
  }

  function urgentHTML(k, steps) {
    const f = first(k.who);
    const sent = urgentSentence(k);
    const act = k.status === 'ringing' ? ''
      : k.status === 'reached' ? '<button type="button" class="jx-btn jx-btn--secondary" data-act="primary">Book follow-up</button>'
      : `<button type="button" class="jx-btn jx-btn--primary" data-act="ring">${ic('calls')}Ring again</button>`;
    return `
      <div class="jx-case__row">
        <span class="jx-av jx-av--crit">${initials(k.who)}</span>
        <div class="jx-case__main">
          <div class="jx-case__name">${esc(k.who)}<span class="jx-tag" data-kind="Urgent">Urgent</span><time>${clock()}</time></div>
          <div class="jx-case__sent">${sent}</div>
        </div>
        <div class="jx-case__acts">${act}<button type="button" class="jx-more" data-act="more" aria-expanded="false" aria-label="Details">${ic('chev')}</button></div>
      </div>
      <ol class="jx-dc">${steps.map((s) => `<li data-tone="${s[0]}"><i></i><span>${esc(s[1])}</span><time>${esc(s[2])}</time></li>`).join('')}</ol>
      ${k.er ? `<p class="jx-er"><b>911</b>${NAME} told ${f} to call 911 or go to the ER right away. ${k.live ? '' : 'She said she understood.'}</p>` : ''}
      <div class="jx-case__det"><div>
        <dl class="jx-facts">
          <div><dt>Concern</dt><dd>${esc(k.concern || 'Swollen jaw, throbbing pain')}</dd></div>
          <div><dt>Onset</dt><dd>${esc(k.onset)}</dd></div>
          <div><dt>Breathing or swallowing</dt><dd>${esc(k.safety || (k.er ? 'Trouble swallowing' : 'No trouble'))}</dd></div>
          <div><dt>Callback</dt><dd>${esc(k.phone)}</dd></div>
        </dl>
      </div></div>`;
  }
  async function landUrgent(k) {
    k.steps = [['done', `Texted ${DOCTOR} the caller and callback`, clock()], ['live', `Ringing ${DOCTOR}’s cell`, clock()]];
    k.doneLine = `Follow-up booked for ${k.who.split(' ')[0]}, first thing tomorrow.`;
    const el = document.createElement('article');
    el.className = 'jx-case jx-case--crit is-new';
    el.id = `jx-case-${++caseN}`;
    el.innerHTML = urgentHTML(k, k.steps);
    el._k = k;
    k.el = el;
    k.time = clock();
    db.reqs.unshift(k);
    drop(el);
    await wait(reduce ? 0 : 900);
    push({ app: 'Upstate', title: 'Emergency in progress', body: `${k.who} · ${k.phone}`, target: el.id });
    return el;
  }
  async function ringDoctor(el, k) {
    const sid = st.sid;
    k.steps.push(['live', `Ringing ${DOCTOR} again`, clock()]);
    k.status = 'ringing';
    el.innerHTML = urgentHTML(k, k.steps);
    toast(`Ringing ${DOCTOR}. Answer on the iPhone.`);
    const ok = await ring({ who: k.who, er: k.er }, sid, true);
    k.steps.pop();
    if (ok) {
      k.status = 'reached';
      k.steps.push(['done', `${DOCTOR} pressed 1 and was connected to ${k.who.split(' ')[0]}`, clock()]);
      toast(`${DOCTOR} pressed 1. Connected to ${k.who.split(' ')[0]}.`);
    } else {
      k.status = 'not';
      k.steps.push(['miss', `Rang again. No answer in ${RING_WINDOW} seconds.`, clock()]);
      toast('Still no answer. Try again, or call the patient yourself.');
    }
    el.innerHTML = urgentHTML(k, k.steps);
    restart(el, 'is-flash');
  }

  /* ---------- open and close: the hero swirl becomes the stage ---------- */
  const html = document.documentElement;
  let lastFocus = null;
  let closeT = [];
  function heroRect() {
    if (!heroVideo) return null;
    const r = heroVideo.getBoundingClientRect();
    return r.bottom > innerHeight * 0.35 && r.top < innerHeight * 0.3 && r.height > 120 ? r : null;
  }
  /* Size the app window to what's left beside the phone, so both always fit whole on screen. */
  const mac = $('.jx-mac');
  const devs = $('.jx-devs');
  function fit() {
    if (root.hidden) return;
    const pat = $('[data-pat]');
    if (small.matches) { mac.style.width = ''; iph.style.width = ''; pat.style.width = ''; return; }
    const cs = getComputedStyle(devs);
    iph.style.width = '';
    const pw = phone.offsetWidth;
    iph.style.width = `${pw}px`;
    pat.style.width = `${pw}px`;
    const peek = pat.hidden ? 0 : Math.round(pw * 0.34);
    devs.style.setProperty('--gap', cs.columnGap || cs.gap);
    devs.style.setProperty('--pw', `${pw}px`);
    devs.style.setProperty('--peek', `${peek}px`);
    const room = devs.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - parseFloat(cs.columnGap || cs.gap || 0) - pw - peek;
    const h = devs.clientHeight - parseFloat(cs.paddingBottom);
    mac.style.width = `${Math.round(Math.max(420, Math.min(1180, room, h * 1.95)))}px`;
  }
  addEventListener('resize', fit);
  let inHistory = false;
  function open() {
    if (!root.hidden && !root.classList.contains('is-closing')) return;
    closeT.forEach(clearTimeout); closeT = [];
    lastFocus = document.activeElement;
    root.hidden = false;
    root.classList.remove('is-closing', 'is-open');
    if (heroVideo && !bgv.getAttribute('src')) bgv.src = heroVideo.currentSrc || heroVideo.src;
    if (heroVideo) { try { bgv.currentTime = heroVideo.currentTime; } catch (e) { /* not ready */ } bgv.play?.().catch(() => {}); }
    else root.classList.add('no-video');
    const r = heroRect();
    if (r) { Object.assign(bgv.style, { top: `${r.top}px`, left: `${r.left}px`, width: `${r.width}px`, height: `${r.height}px` }); root.classList.add('is-flip'); }
    html.classList.add('jx-lock-scroll', 'jx-lift');
    // Phones: the back swipe closes the demo instead of leaving the site.
    if (small.matches && !inHistory) { inHistory = true; history.pushState({ jxDemo: 1 }, ''); }
    tickClocks();
    sizeCanvas();
    fit();
    cancelAnimationFrame(raf); drawWave();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      bgv.removeAttribute('style');
      root.classList.remove('is-flip');
      root.classList.add('is-open');
    }));
    closeT.push(setTimeout(() => html.classList.add('jx-under'), reduce ? 0 : 650));
    if (!small.matches) closeT.push(setTimeout(() => $(live ? '[data-live-call]' : '[data-go]')?.focus({ preventScroll: true }), reduce ? 0 : 1300));
  }
  /* Phones: X always leaves, right away, from any screen. Nothing keeps ringing or talking behind the page. */
  function closeSmall() {
    if (root.classList.contains('is-closing')) return;
    closeT.forEach(clearTimeout); closeT = [];
    root.classList.add('is-closing');
    html.classList.remove('jx-under', 'jx-lift');
    const stage = root.dataset.stage;
    if (st.busy || live?.active?.()) hangUp();
    root.dataset.stage = stage; // fade out what is on screen, not the start screen
    if (inHistory) { inHistory = false; if (history.state?.jxDemo) history.back(); }
    closeT.push(setTimeout(() => {
      root.hidden = true;
      root.classList.remove('is-open', 'is-closing');
      html.classList.remove('jx-lock-scroll');
      cancelAnimationFrame(raf);
      phoneUp(false); appUp(false);
      $('[data-banner]').classList.remove('is-on');
      $('.jx-cap__idle').classList.remove('is-typing');
      live?.reset?.();
      root.dataset.stage = 'idle';
      lastFocus?.focus?.({ preventScroll: true });
    }, reduce ? 0 : 260));
  }
  addEventListener('popstate', () => { if (inHistory && !root.hidden && !history.state?.jxDemo) { inHistory = false; closeSmall(); } });
  function close() {
    if (root.hidden) return;
    if (small.matches) { closeSmall(); return; }
    if (live?.active?.()) hangUp();
    closeT.forEach(clearTimeout); closeT = [];
    html.classList.remove('jx-under');
    const r = heroRect();
    root.classList.add('is-closing');
    if (r) Object.assign(bgv.style, { top: `${r.top}px`, left: `${r.left}px`, width: `${r.width}px`, height: `${r.height}px` });
    closeT.push(setTimeout(() => html.classList.remove('jx-lift'), reduce ? 0 : 420));
    closeT.push(setTimeout(() => {
      root.hidden = true;
      root.classList.remove('is-open', 'is-closing');
      bgv.removeAttribute('style');
      html.classList.remove('jx-lock-scroll');
      cancelAnimationFrame(raf);
      lastFocus?.focus?.({ preventScroll: true });
    }, reduce ? 0 : 1000));
  }
  function reset() {
    hangUp();
    live?.reset?.();
    casesEl.innerHTML = `<p class="jx-empty" data-empty>Nothing yet tonight. What ${NAME} can’t finish alone lands here.</p>`;
    notesEl.innerHTML = '';
    incall.hidden = true;
    incall.innerHTML = '';
    phone.classList.remove('is-ringing');
    $$('[data-done] .is-new').forEach((x) => x.remove());
    st.open = 0; setOpen(0);
    seedDb(); curCall = null; calPage = 0; thread = 0; openPt = '';
    $$('[data-dot]').forEach((d) => { d.hidden = true; });
    setView('home');
  }

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-jx-open]');
    if (!t) return;
    e.preventDefault();
    open();
    // data-jx-open="urgent" opens the stage straight into that call.
    const k = t.dataset.jxOpen;
    if (k && S[k]) closeT.push(setTimeout(() => { if (!st.busy) runCall(k); }, reduce ? 300 : small.matches ? 900 : 1500));
  });
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-jx-close]')) close();
    else if (e.target.closest('[data-reset]')) reset();
    else if (e.target.closest('[data-again]')) { root.dataset.stage = 'idle'; }
    else if (e.target.closest('[data-type]')) { $('.jx-cap__idle').classList.add('is-typing'); setTimeout(() => $('[data-say] input').focus(), 60); }
    else if (e.target.closest('[data-untype]')) { $('.jx-cap__idle').classList.remove('is-typing'); }
    else if (e.target.closest('[data-hangup]')) hangUp();
    else if (e.target.closest('[data-app-open]')) appUp(true);
    else if (e.target.closest('[data-app-close]')) appUp(false);
    else if (e.target.closest('[data-phone-open]')) phoneUp(true);
    else if (e.target.closest('[data-phone-close]')) phoneUp(false);
    else {
      const g = e.target.closest('[data-go]');
      if (g) runCall(g.dataset.go);
    }
  });
  $('[data-say]').addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = e.currentTarget.querySelector('input');
    const w = inp.value;
    inp.value = '';
    $('.jx-cap__idle').classList.remove('is-typing');
    route(w);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root.hidden) close(); });
  // Deep link for ads: upstateipvoice.com/#try opens the demo right away.
  // The link is used once: the address is cleaned so a reload or a bookmark lands on the plain page.
  if (/^#(try|live)/.test(location.hash) || /[?&]live=mock/.test(location.search)) {
    history.replaceState(null, '', location.pathname);
    setTimeout(open, 600);
  }

  // live.js adds the real (or replayed) call on top. Without it, or with it switched off, nothing above changes.
  live = window.UpstateLive?.attach({
    NAME, PRACTICE, DOCTOR, root, $, $$, esc, ic, st, small, reduce, clock, clockShort, wait, restart, slot, at, workday, dayLong, fromMin, toMin,
    prevEl, lineEl, askEl, lc, mainScroll, db: () => db, call: () => curCall,
    beginCall, endCall, finish, hangUp, heard, setCaller, landCase, urgentFlow, text, push, addVisit, addHandled, dot, refresh, fit, phoneUp, appUp, setView,
    hint: (t) => { lastHint = t; },
  }) || null;
  window.UpstateDemo = { open, close, call: (k) => { open(); if (S[k]) closeT.push(setTimeout(() => { if (!st.busy) runCall(k); }, reduce ? 300 : 1500)); } };
})();

/*
 * "Schedule a demo" opens the scheduler in place: a white sheet grows out of the button that was
 * pressed (from the homepage or from inside the demo), and shrinks back into it on close.
 * The scheduler itself is schedule.js; on the live site it books for real, here it's a preview.
 */
(() => {
  if (!window.UpstateSchedule) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const html = document.documentElement;
  const layer = document.createElement('div');
  layer.className = 'jx-sched';
  layer.hidden = true;
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-modal', 'true');
  layer.setAttribute('aria-label', 'Choose your time with Upstate');
  layer.innerHTML = '<div class="jx-sched__scroll"><div class="jx-sched__app"></div></div>';
  document.body.appendChild(layer);
  let from = null; let lastFocus = null; let api = null; let t = [];
  const isReview = (a) => a && /\/review\/?(?:$|[?#])/.test(a.getAttribute('href') || '');

  function rectClip(r, radius) {
    const w = innerWidth; const h = innerHeight;
    return `inset(${Math.max(0, r.top)}px ${Math.max(0, w - r.right)}px ${Math.max(0, h - r.bottom)}px ${Math.max(0, r.left)}px round ${radius}px)`;
  }
  function open(btn) {
    t.forEach(clearTimeout); t = [];
    from = btn && btn.isConnected ? btn : null;
    lastFocus = document.activeElement;
    const app = layer.querySelector('.jx-sched__app');
    if (!api || layer.classList.contains('is-fresh')) {
      app.replaceChildren();
      api = window.UpstateSchedule.mount(app, { onClose: close, logo: 'demo-logo.png' });
      layer.classList.remove('is-fresh');
    }
    layer.hidden = false;
    layer.classList.remove('is-open', 'is-closing');
    const r = from?.getBoundingClientRect();
    // Start exactly on the button: no transition into the first frame.
    layer.style.transition = 'none';
    layer.style.clipPath = r && r.width ? rectClip(r, r.height / 2) : 'inset(0px 0px 0px 0px round 0px)';
    if (!r || !r.width) layer.classList.add('is-fade');
    void layer.offsetWidth;
    layer.style.transition = '';
    html.classList.add('jx-lock-scroll', 'jx-sched-on');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      layer.style.clipPath = 'inset(0px 0px 0px 0px round 0px)';
      layer.classList.add('is-open');
    }));
    t.push(setTimeout(() => api?.focus(), reduce ? 0 : 700));
    if (location.hash !== '#schedule') history.pushState({ jxSched: 1 }, '', '#schedule');
  }
  function close(fromPop) {
    if (layer.hidden || layer.classList.contains('is-closing')) return;
    t.forEach(clearTimeout); t = [];
    layer.classList.add('is-closing');
    layer.classList.remove('is-open');
    const r = from?.isConnected ? from.getBoundingClientRect() : null;
    const visible = r && r.width && r.bottom > 0 && r.top < innerHeight;
    if (visible) layer.style.clipPath = rectClip(r, r.height / 2); else layer.classList.add('is-fade');
    t.push(setTimeout(() => {
      layer.hidden = true;
      layer.classList.remove('is-closing', 'is-fade');
      layer.style.clipPath = '';
      html.classList.remove('jx-sched-on');
      if (document.querySelector('.jx')?.hidden !== false) html.classList.remove('jx-lock-scroll');
      // A finished booking starts fresh next time.
      if (layer.querySelector('.us-card[data-step="done"]')) layer.classList.add('is-fresh');
      lastFocus?.focus?.({ preventScroll: true });
    }, reduce ? 0 : 620));
    if (!fromPop && location.hash === '#schedule') history.back();
  }

  // Ask for the first day's open times as soon as someone heads for a booking link.
  let warmed = 0;
  const warm = (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!isReview(a) || Date.now() - warmed < 60000) return;
    warmed = Date.now();
    window.UpstateSchedule.warm();
  };
  ['pointerover', 'focusin', 'touchstart'].forEach((ev) => document.addEventListener(ev, warm, { passive: true }));

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!isReview(a) || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    e.stopPropagation();
    open(a);
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !layer.hidden) { e.stopImmediatePropagation(); close(); }
  }, true);
  addEventListener('popstate', () => { if (!layer.hidden && location.hash !== '#schedule') close(true); });
  if (location.hash === '#schedule') setTimeout(() => { history.replaceState(null, '', location.pathname + location.search); open(null); }, 300);
})();
