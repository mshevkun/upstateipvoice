/*
 * Upstate scheduler: "Choose your time with Upstate", redesigned.
 *
 * Same booking contract as the live /review/ page (js/review.js):
 *   GET  {API}/api/public/review/availability?date=YYYY-MM-DD   -> { busySlots: ["HH:MM", ...] }
 *   GET  {API}/api/public/review/:token                          -> lead prefill / already submitted
 *   POST {API}/api/public/review/submit  (or /:token/submit)     -> { meetingSlotLabel, googleMeetLink, email }
 * Slots: 6:00 AM to 9:30 PM ET every 30 minutes, weekdays, tomorrow to 60 days out.
 *
 * Off upstateipvoice.com (the sandbox, a file on disk) it runs as a PREVIEW: it still reads live
 * availability when it can, but "Confirm" never books a real meeting.
 *
 * Use: UpstateSchedule.mount(el, { onClose }) inside any page, or the standalone review/index.html.
 */
(() => {
  const API = 'https://book.upstateipvoice.com';
  const LIVE = /(^|\.)upstateipvoice\.com$/.test(location.hostname);
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MAX_DAYS = 60;
  const SLOTS = [];
  for (let m = 360; m <= 1290; m += 30) SLOTS.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  const GROUPS = [['Morning', (h) => h < 12], ['Afternoon', (h) => h >= 12 && h < 17], ['Evening', (h) => h >= 17]];

  const pad = (n) => String(n).padStart(2, '0');
  const day0 = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fromKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const fmtTime = (v) => { const [h, m] = v.split(':').map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`; };
  const fmtDay = (k) => fromKey(k).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = (d, w = 1.8) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = {
    prev: svg('<path d="M15 6l-6 6 6 6"/>'),
    next: svg('<path d="M9 6l6 6-6 6"/>'),
    clock: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
    video: svg('<rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/><path d="m15.5 10.5 5-3v9l-5-3"/>'),
    globe: svg('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.6 5.4 3.6 8.5s-1.1 5.9-3.6 8.5c-2.5-2.6-3.6-5.4-3.6-8.5s1.1-5.9 3.6-8.5z"/>'),
    close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
    back: svg('<path d="M15 6l-6 6 6 6"/>', 2),
    check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 2.4),
  };

  async function api(path, opts = {}) {
    const headers = {};
    if (opts.json !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${API}${path}`, { method: opts.method || 'GET', headers, body: opts.json !== undefined ? JSON.stringify(opts.json) : undefined });
    const data = await res.json().catch(() => (res.ok ? {} : { message: res.statusText }));
    if (!res.ok) { const e = new Error(data.message || 'Something went wrong. Please try again.'); if (Array.isArray(data.errors)) e.errors = data.errors; throw e; }
    return data;
  }

  // Open times per day, shared by every scheduler on the page so a warm-up request is reused.
  // A day that fails is never shown as open: the visitor gets a message and Try again instead.
  const SLOW_MS = 8000;
  const GIVE_UP_MS = 30000;
  const days = {};
  function fetchDay(key, fresh) {
    if (!fresh && days[key]) return days[key];
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const stop = setTimeout(() => ctl && ctl.abort(), GIVE_UP_MS);
    const p = fetch(`${API}/api/public/review/availability?date=${key}`, ctl ? { signal: ctl.signal } : {})
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => (d && Array.isArray(d.busySlots) ? d.busySlots : []))
      .finally(() => clearTimeout(stop));
    days[key] = p;
    p.catch(() => { if (days[key] === p) delete days[key]; });
    return p;
  }
  function firstDay() {
    let d = day0(addDays(new Date(), 1));
    while (d.getDay() % 6 === 0) d = addDays(d, 1);
    return toKey(d);
  }
  // Start the first day's request before the card is even open (hover, focus or touch on a booking link).
  function warm() { fetchDay(firstDay()).catch(() => {}); }

  function readToken() {
    const q = new URLSearchParams(location.search);
    if (q.get('token')) return q.get('token');
    const parts = location.pathname.replace(/\/+$/, '').split('/');
    const last = parts[parts.length - 1];
    return last && last !== 'review' && !/\.html?$/.test(last) && parts.includes('review') ? last : '';
  }

  function mount(host, opts = {}) {
    const q = new URLSearchParams(location.search);
    const planner = { planId: q.get('plan') || '', sessionId: q.get('s') || '', name: (q.get('name') || '').trim().slice(0, 120) };
    const minDate = day0(addDays(new Date(), 1));
    const maxDate = day0(addDays(new Date(), MAX_DAYS));
    const st = { token: readToken(), lead: null, date: '', time: '', busy: [], loading: false, slow: false, failed: false, step: 'pick', sending: false, view: { y: minDate.getFullYear(), m: minDate.getMonth() }, cache: {} };

    const mountedAt = Date.now();
    host.classList.add('us');
    host.innerHTML = `
      <header class="us-top">
        <img class="us-logo" src="${opts.logo || 'demo-logo.png'}" alt="Upstate IP Voice" width="360" height="79">
        ${opts.onClose ? `<button type="button" class="us-x" data-us-close aria-label="Close">${IC.close}</button>` : `<a class="us-home" href="${opts.home || 'https://upstateipvoice.com/'}">Back to home page</a>`}
      </header>
      <div class="us-wrap">
        <section class="us-card" data-step="pick">
          <aside class="us-info">
            <p class="us-eyebrow">Communications review</p>
            <h1 class="us-h">Choose your time <br>with Upstate.</h1>
            <p class="us-offer">Includes your first month of Jillian free — next 10 practices who switch.</p>
            <p class="us-sub">Pick a date and time that works for you. That’s all we need to lock it in.</p>
            <ul class="us-facts">
              <li>${IC.clock}45 minutes</li>
              <li>${IC.video}Google Meet, link sent by email</li>
              <li>${IC.globe}Times are Eastern Time</li>
            </ul>
            <div class="us-pick" data-pick hidden></div>
            ${LIVE ? '' : '<p class="us-preview">Preview. Confirming here won’t book a real meeting.</p>'}
          </aside>
          <div class="us-stage">
            <div class="us-pane us-pane--pick">
              <div class="us-cal">
                <div class="us-cal__head">
                  <h2 class="us-cal__month" data-month></h2>
                  <span class="us-cal__nav">
                    <button type="button" data-shift="-1" aria-label="Previous month">${IC.prev}</button>
                    <button type="button" data-shift="1" aria-label="Next month">${IC.next}</button>
                  </span>
                </div>
                <div class="us-cal__dow">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => `<span>${d}</span>`).join('')}</div>
                <div class="us-cal__grid" data-grid role="grid"></div>
              </div>
              <div class="us-times" data-times aria-live="polite"></div>
            </div>
            <form class="us-pane us-pane--form" novalidate data-form>
              <button type="button" class="us-back" data-back>${IC.back}Change time</button>
              <h2 class="us-form__h">Your details</h2>
              <p class="us-form__when" data-when></p>
              <div class="us-lead" data-lead hidden></div>
              <div class="us-fields" data-fields>
                <label class="us-f"><span>Practice name</span><input name="business_name" autocomplete="organization" required></label>
                <label class="us-f"><span>Your name</span><input name="contact_name" autocomplete="name" required></label>
                <label class="us-f"><span>Email</span><input name="email" type="email" autocomplete="email" inputmode="email" required></label>
                <label class="us-f"><span>Phone <em>optional</em></span><input name="phone" type="tel" autocomplete="tel" inputmode="tel"></label>
              </div>
              <label class="us-hp" aria-hidden="true">Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label>
              <p class="us-err" data-err hidden></p>
              <button type="submit" class="us-go" data-go><span class="us-go__icon" aria-hidden="true"><span class="us-go__spin"></span>${IC.check}</span><span class="us-go__label" data-go-label>Confirm meeting</span></button>
              <p class="us-fine">We’ll send a calendar invite and Google Meet link to your email.</p>
            </form>
            <div class="us-pane us-pane--done" data-done>
              <span class="us-tick">${IC.check}</span>
              <h2 class="us-done__h">You’re all set</h2>
              <p class="us-done__p" data-done-p></p>
              <p class="us-done__s" data-done-s></p>
              <div class="us-done__acts" data-done-acts></div>
            </div>
          </div>
        </section>
      </div>`;

    const $ = (s) => host.querySelector(s);
    const card = $('.us-card');
    const grid = $('[data-grid]');
    const times = $('[data-times]');
    const form = $('[data-form]');
    const fields = Object.fromEntries(['business_name', 'contact_name', 'email', 'phone'].map((n) => [n, form.querySelector(`[name="${n}"]`)]));
    if (planner.name) fields.business_name.value = planner.name;

    function setStep(step) {
      st.step = step;
      card.dataset.step = step;
      if (matchMedia('(max-width: 820px)').matches) {
        const stage = host.querySelector('.us-stage');
        const sc = host.closest('.jx-sched__scroll');
        if (sc) sc.scrollTo({ top: stage.offsetTop - 12, behavior: 'smooth' });
        else stage.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }
      if (step === 'form') setTimeout(() => { const f = Object.values(fields).find((i) => !i.value && i.offsetParent); (f || $('[data-go]')).focus({ preventScroll: true }); }, 380);
    }

    function renderCal() {
      $('[data-month]').textContent = `${MONTHS[st.view.m]} ${st.view.y}`;
      const first = new Date(st.view.y, st.view.m, 1);
      const last = new Date(st.view.y, st.view.m + 1, 0);
      host.querySelector('[data-shift="-1"]').disabled = first <= minDate;
      host.querySelector('[data-shift="1"]').disabled = last >= maxDate;
      const today = toKey(new Date());
      let html = '';
      for (let i = 0; i < first.getDay(); i += 1) html += '<span></span>';
      for (let d = 1; d <= last.getDate(); d += 1) {
        const date = new Date(st.view.y, st.view.m, d);
        const key = toKey(date);
        const off = date.getDay() % 6 === 0 || date < minDate || date > maxDate;
        html += `<button type="button" class="us-day${key === st.date ? ' is-on' : ''}${key === today ? ' is-today' : ''}" data-day="${key}"${off ? ' disabled' : ''} aria-pressed="${key === st.date}" aria-label="${fmtDay(key)}${off ? ', not available' : ''}">${d}</button>`;
      }
      grid.innerHTML = html;
    }

    function renderTimes() {
      if (!st.date) {
        times.innerHTML = '<p class="us-times__empty">Pick a day to see open times.</p>';
        return;
      }
      const head = `<p class="us-times__day">${esc(fmtDay(st.date))}</p>`;
      const retry = '<button type="button" class="us-retry" data-retry>Try again</button>';
      if (st.failed) {
        times.innerHTML = `${head}<div class="us-times__note" role="status"><p>We couldn’t load the open times.</p>${retry}</div>`;
        return;
      }
      if (st.loading) {
        const note = st.slow ? `<div class="us-times__note" role="status"><p>Still loading open times…</p>${retry}</div>` : '';
        times.innerHTML = `${head}${note}<div class="us-times__list is-loading">${Array.from({ length: st.slow ? 4 : 8 }, () => '<span class="us-slot us-slot--ghost"></span>').join('')}</div>`;
        return;
      }
      const open = SLOTS.filter((s) => !st.busy.includes(s));
      if (!open.length) {
        times.innerHTML = `${head}<p class="us-times__empty">No open times this day. Try another day.</p>`;
        return;
      }
      let i = 0;
      times.innerHTML = head + GROUPS.map(([label, test]) => {
        const list = SLOTS.filter((s) => test(+s.slice(0, 2)));
        return `<div class="us-times__grp"><span class="us-times__lab">${label}</span><div class="us-times__list">${list.map((s) => {
          const busy = st.busy.includes(s);
          return `<button type="button" class="us-slot${s === st.time ? ' is-on' : ''}" data-slot="${s}"${busy ? ' disabled aria-label="' + fmtTime(s) + ', booked"' : ''} style="--i:${i++}">${fmtTime(s)}</button>`;
        }).join('')}</div></div>`;
      }).join('');
      const on = times.querySelector('.is-on') || times.querySelector('.us-slot:not(:disabled)');
      if (on && st.time) on.scrollIntoView({ block: 'nearest' });
    }

    function renderPick() {
      const el = $('[data-pick]');
      if (st.date && st.time) {
        el.hidden = false;
        const [h, m] = st.time.split(':').map(Number);
        const end = h * 60 + m + 45;
        el.innerHTML = `<b>${esc(fmtDay(st.date))}</b><span>${fmtTime(st.time)} to ${fmtTime(`${pad(Math.floor(end / 60))}:${pad(end % 60)}`)} ET</span>`;
      } else el.hidden = true;
      $('[data-when]').textContent = st.date && st.time ? `${fmtDay(st.date)} at ${fmtTime(st.time)} Eastern` : '';
    }

    async function pickDay(key, fresh) {
      st.date = key;
      st.time = '';
      renderCal();
      renderPick();
      clearTimeout(st.slowTimer);
      if (st.cache[key] && !fresh) { st.busy = st.cache[key]; st.loading = false; st.failed = false; renderTimes(); return; }
      st.loading = true;
      st.slow = false;
      st.failed = false;
      renderTimes();
      st.slowTimer = setTimeout(() => { if (st.date === key && st.loading) { st.slow = true; renderTimes(); } }, SLOW_MS);
      try {
        const busy = await fetchDay(key, fresh);
        st.cache[key] = busy;
        if (st.date !== key) return;
        st.busy = busy;
        st.loading = false;
      } catch {
        if (st.date !== key || st.cache[key]) return;
        st.loading = false;
        st.failed = true;
      }
      clearTimeout(st.slowTimer);
      renderTimes();
    }

    function pickTime(s) {
      st.time = s;
      renderTimes();
      renderPick();
      setTimeout(() => setStep('form'), 160);
    }

    function needed(show) {
      let ok = true;
      if (!st.lead) {
        ['business_name', 'contact_name', 'email'].forEach((k) => {
          const bad = k === 'email' ? !EMAIL_RE.test(fields[k].value.trim()) : !fields[k].value.trim();
          fields[k].closest('.us-f').classList.toggle('is-bad', show && bad);
          if (bad) ok = false;
        });
      }
      return ok;
    }
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const FINE = 'We’ll send a calendar invite and Google Meet link to your email.';
    let fineWant = null; let fineTimer = 0;
    function setFine(text) {
      const f = $('[data-form] .us-fine'); if (!f) return;
      clearTimeout(fineTimer); // a quick answer must not be overwritten by a swap still in flight
      fineWant = text;
      if (f.textContent === text) { f.classList.remove('is-swap'); return; }
      if (calm) { f.textContent = text; return; }
      f.classList.add('is-swap');
      fineTimer = setTimeout(() => { f.textContent = fineWant; f.classList.remove('is-swap'); }, 180);
    }
    function err(msg) { const e = $('[data-err]'); e.classList.remove('is-note'); e.hidden = !msg; e.textContent = msg || ''; }

    // A new booking goes to /booked (the page Google Ads counts as a booked appointment).
    // Details ride in sessionStorage; the address carries only the date and time.
    function booked(r) {
      try { sessionStorage.setItem('upstate_booked', JSON.stringify({ date: st.date, time: st.time, label: r.label || '', meet: r.meet || '', email: r.email || '', at: Date.now() })); } catch { /* private mode: the page falls back to the address */ }
      st.leaving = true;
      const go = () => location.assign(`${opts.bookedUrl || '/booked/'}?d=${st.date}&t=${st.time}`);
      if (calm) { go(); return; }
      card.classList.remove('is-locking');
      card.classList.add('is-locked');
      $('[data-go-label]').textContent = 'You’re booked';
      setFine('');
      setTimeout(() => { host.classList.add('is-leaving'); setTimeout(go, 280); }, 650);
    }

    function done({ label, meet, email }) {
      $('[data-done-p]').innerHTML = `Your call is scheduled for<br><strong>${esc(label || `${fmtDay(st.date)} at ${fmtTime(st.time)} ET`)}</strong>.`;
      $('[data-done-s]').innerHTML = email ? `A calendar invite with the meeting link is on its way to <strong>${esc(email)}</strong>.` : '';
      $('[data-done-acts]').innerHTML = `${meet ? `<a class="us-go us-go--inline" href="${esc(meet)}" target="_blank" rel="noreferrer">Join Google Meet</a>` : ''}${opts.onClose ? '<button type="button" class="us-ghost" data-us-close>Done</button>' : `<a class="us-ghost" href="${opts.home || 'https://upstateipvoice.com/'}">Back to home page</a>`}`;
      setStep('done');
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (st.sending || !st.date || !st.time) return;
      if (!needed(true)) { err(''); form.querySelector('.is-bad input')?.focus(); return; }
      st.sending = true;
      err('');
      const go = $('[data-go]');
      go.disabled = true;
      card.classList.add('is-locking');
      $('[data-go-label]').textContent = 'Locking that time…';
      // What the server is doing, in its order: check the slot, make the Meet, send the invite.
      const steps = [[0, 'Checking the time is still free…'], [2200, 'Creating your Google Meet…'], [4600, 'Sending your calendar invite…']];
      const stepTimers = steps.map(([ms, text]) => setTimeout(() => setFine(text), ms));
      const email = st.lead ? st.lead.email : fields.email.value.trim();
      try {
        // Bots: a hidden field people never fill, and no booking within 3 seconds of the card opening.
        if (form.querySelector('[name="website"]').value || Date.now() - mountedAt < 3000) {
          await new Promise((r) => setTimeout(r, 1200));
          throw new Error('That didn’t go through. Please try again.');
        }
        if (!LIVE) {
          await new Promise((r) => setTimeout(r, 5200));
          booked({ label: `${fmtDay(st.date)} at ${fmtTime(st.time)} ET`, email });
          return;
        }
        const payload = { meeting_date: st.date, meeting_time: st.time };
        if (planner.planId) payload.plan_id = planner.planId;
        if (planner.sessionId) payload.planner_session_id = planner.sessionId;
        if (!st.lead) Object.entries(fields).forEach(([k, i]) => { payload[k] = i.value; });
        payload.website = form.querySelector('[name="website"]').value; // the server checks the bot trap too
        payload.form_ms = Date.now() - mountedAt;
        const r = await api(st.token ? `/api/public/review/${st.token}/submit` : '/api/public/review/submit', { method: 'POST', json: payload });
        if (r.manageLinkSent) {
          // This email already has a call. The server never moves it from here; the inbox owner got a change link.
          card.classList.remove('is-locking');
          err('');
          const e = $('[data-err]');
          e.hidden = false;
          e.classList.add('is-note');
          e.textContent = `This email already has a call booked with us. We just sent a link to ${email} to change it.`;
          return;
        }
        booked({ label: r.meetingSlotLabel, meet: r.googleMeetLink, email: r.email || email });
      } catch (x) {
        (x.errors || []).forEach((it) => { const f = fields[it.field]; if (f) f.closest('.us-f').classList.add('is-bad'); });
        if ((x.message || '').match(/slot|time|busy|taken/i)) { delete st.cache[st.date]; }
        err(x.message || 'That didn’t go through. Please try again.');
      } finally {
        stepTimers.forEach(clearTimeout);
        if (!st.leaving) { // on the way to /booked the button stays locked
          st.sending = false;
          go.disabled = false;
          card.classList.remove('is-locking');
          $('[data-go-label]').textContent = 'Confirm meeting';
          setFine(FINE);
        }
      }
    });

    host.addEventListener('click', (e) => {
      const t = e.target;
      const day = t.closest('[data-day]');
      if (day && !day.disabled) { pickDay(day.dataset.day); return; }
      if (t.closest('[data-retry]') && st.date) { pickDay(st.date, true); return; }
      const sl = t.closest('[data-slot]');
      if (sl && !sl.disabled) { pickTime(sl.dataset.slot); return; }
      const sh = t.closest('[data-shift]');
      if (sh && !sh.disabled) {
        const n = new Date(st.view.y, st.view.m + +sh.dataset.shift, 1);
        st.view = { y: n.getFullYear(), m: n.getMonth() };
        renderCal();
        return;
      }
      if (t.closest('[data-back]')) { setStep('pick'); return; }
      if (t.closest('[data-us-close]') && opts.onClose) opts.onClose();
    });
    form.addEventListener('input', (e) => { e.target.closest('.us-f')?.classList.remove('is-bad'); err(''); });
    grid.addEventListener('keydown', (e) => {
      const b = e.target.closest('[data-day]');
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      if (!b || !step) return;
      e.preventDefault();
      const all = [...grid.querySelectorAll('[data-day]')];
      let i = all.indexOf(b) + step;
      while (all[i] && all[i].disabled) i += step > 0 ? 1 : -1;
      all[i]?.focus();
    });

    async function boot() {
      renderCal();
      renderTimes();
      renderPick();
      // Open on the first bookable day so times are on screen right away.
      pickDay(firstDay());
      if (!st.token || !LIVE) return;
      try {
        const data = await api(`/api/public/review/${st.token}`);
        if (data.token) st.token = data.token;
        if (data.submitted) { done({ label: data.meetingSlotLabel, meet: data.googleMeetLink, email: data.email }); return; }
        if (data.businessName || data.contactName || data.email) {
          st.lead = { businessName: data.businessName, contactName: data.contactName, email: data.email };
          $('[data-fields]').hidden = true;
          const l = $('[data-lead]');
          l.hidden = false;
          l.innerHTML = `<b>${esc(data.businessName || '')}</b><span>${esc([data.contactName, data.email].filter(Boolean).join(' · '))}</span>`;
        }
      } catch (x) { err(x.message || 'This link wasn’t found.'); }
    }
    boot();
    return { focus: () => host.querySelector('.us-day.is-on, .us-day:not(:disabled)')?.focus({ preventScroll: true }) };
  }

  window.UpstateSchedule = { mount, warm, LIVE };
})();
