/* Upstate site (sandbox): header and menus, reveals, the scroll story and the missed-call calculator. */
(() => {
  document.documentElement.classList.add('js');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ready = (fn) => (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', fn) : fn());
  ready(() => {
    const head = document.querySelector('[data-head]');
    const hero = document.querySelector('.h-hero, .p-hero, .b-hero, .a-hero');
    // Phones: once the page moves, the header takes the colour of what is under it (black over black bands, white over white).
    const small = matchMedia('(max-width: 820px)');
    const lum = (c) => { const m = c.match(/[\d.]+/g); if (!m || (m[3] !== undefined && +m[3] < 0.5)) return -1; return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };
    const darkUnder = () => {
      const y = head.offsetHeight + 2;
      for (const el of document.elementsFromPoint(innerWidth / 2, y)) {
        if (head.contains(el) || el.closest('.jx, .jx-sched, [hidden]')) continue;
        for (let a = el; a && a !== document.documentElement; a = a.parentElement) { if (a.matches('.theme-black :is(.h-hero, .p-hero, .b-hero, .a-hero)')) return true; if (a.offsetWidth < innerWidth * 0.94) continue; const l = lum(getComputedStyle(a).backgroundColor); if (l >= 0) return l < 0.35; }
        return false;
      }
      return false;
    };
    let raf = 0;
    const onScroll = () => {
      head.classList.toggle('is-solid', !hero || hero.getBoundingClientRect().bottom < 70);
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const on = small.matches && scrollY > 4;
        head.classList.toggle('is-moved', on);
        head.classList.toggle('is-dark', on && darkUnder());
      });
    };
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll, { passive: true });
    // Opening and closing the demo or the scheduler moves the page without a scroll event.
    new MutationObserver(onScroll).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    onScroll();

    // Product menu: opens on hover (mouse) or click/Enter; Escape and outside clicks close it.
    const menu = document.querySelector('[data-menu]');
    if (menu) {
      const btn = menu.querySelector('button');
      let t = 0;
      const set = (on) => { clearTimeout(t); menu.classList.toggle('is-open', on); btn.setAttribute('aria-expanded', on); };
      btn.addEventListener('click', () => set(!menu.classList.contains('is-open')));
      menu.addEventListener('mouseenter', () => { if (matchMedia('(hover: hover)').matches) set(true); });
      menu.addEventListener('mouseleave', () => { t = setTimeout(() => set(false), 160); });
      menu.addEventListener('focusout', (e) => { if (!menu.contains(e.relatedTarget)) set(false); });
      document.addEventListener('click', (e) => { if (!menu.contains(e.target)) set(false); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
      menu.querySelectorAll('[data-jx-open]').forEach((b) => b.addEventListener('click', () => set(false)));
    }
    // Phone menu: a white sheet under the header.
    const burger = document.querySelector('[data-burger]');
    if (burger) {
      const set = (on) => { head.classList.toggle('is-menu', on); burger.setAttribute('aria-expanded', on); burger.setAttribute('aria-label', on ? 'Close menu' : 'Open menu'); document.documentElement.style.overflow = on ? 'hidden' : ''; };
      burger.addEventListener('click', () => set(!head.classList.contains('is-menu')));
      head.querySelectorAll('.h-sheet a, .h-sheet button').forEach((a) => a.addEventListener('click', () => set(false)));
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
    }
    // The /try/ page for ads opens the demo straight away.
    if (document.body.dataset.autotry && window.UpstateDemo) setTimeout(() => window.UpstateDemo.call(document.body.dataset.autotry), 700);

    // Reveal once, then leave it alone.
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    document.querySelectorAll('[data-rv]').forEach((el) => (reduce ? el.classList.add('is-in') : io.observe(el)));

    // Scroll story: the step in the middle of the screen drives the phone.
    const steps = [...document.querySelectorAll('.h-sstep')];
    const scrs = [...document.querySelectorAll('.h-story__stick .h-scr')];
    const stick = document.querySelector('.h-story__stick');
    // Phones: the words sit above the pinned phone and change with it as you scroll.
    let caps = [];
    if (stick && steps.length) {
      const box = document.createElement('div');
      box.className = 'h-story__caps';
      box.innerHTML = steps.map((s) => `<div class="h-story__cap">${['.h-sstep__t', 'h3', 'p'].map((q) => s.querySelector(q).outerHTML).join('')}</div>`).join('');
      stick.prepend(box);
      caps = [...box.children];
      const frame = stick.querySelector('.h-iph');
      let r = 0;
      const rise = () => {
        r = 0;
        if (!small.matches) { frame.style.removeProperty('--in'); return; }
        const top = stick.getBoundingClientRect().top;
        if (top > innerHeight * 1.2 || top < -innerHeight) return;
        frame.style.setProperty('--in', reduce ? 1 : Math.max(0, Math.min(1, (innerHeight - top) / (innerHeight * 0.85))).toFixed(3));
      };
      const ask = () => { if (!r) r = requestAnimationFrame(rise); };
      addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask, { passive: true });
      rise();
    }
    const setStep = (i) => {
      steps.forEach((s, k) => s.classList.toggle('is-on', k === i));
      scrs.forEach((s, k) => s.classList.toggle('is-on', k === i));
      caps.forEach((s, k) => { s.classList.toggle('is-on', k === i); s.classList.toggle('is-past', k < i); });
    };
    setStep(0);
    const so = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) setStep(steps.indexOf(e.target)); }), { rootMargin: '-48% 0px -48% 0px' });
    steps.forEach((s) => so.observe(s));

    // Missed-call cost, with the visitor's own numbers.
    const calc = document.querySelector('[data-calc]');
    if (calc) {
      const $ = (k) => calc.querySelector(`[data-i="${k}"]`);
      const out = (k, v) => { calc.querySelector(`[data-o="${k}"]`).textContent = v; };
      const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
      const run = () => {
        calc.querySelectorAll('input[type=range]').forEach((r) => r.style.setProperty('--p', `${((r.value - r.min) / (r.max - r.min)) * 100}%`));
        const miss = +$('miss').value; const newp = +$('newp').value; const worth = +$('worth').value;
        out('miss', miss); out('newp', `${newp}%`); out('worth', money(worth));
        const pts = miss * 4.33 * (newp / 100);
        out('pts', Math.round(pts));
        out('lost', money(pts * worth));
      };
      calc.addEventListener('input', run);
      run();
    }

    // Blog: show one topic at a time. The lead card follows the filter like the rest.
    const bf = document.querySelector('[data-bfilter]');
    if (bf) {
      const cards = [...document.querySelectorAll('.b-list .b-card')];
      bf.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        bf.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        const f = b.dataset.f;
        const shown = cards.filter((c) => !f || c.dataset.cat === f);
        cards.forEach((c) => { c.hidden = !shown.includes(c); c.classList.add('is-in'); });
        document.querySelector('.b-list').dataset.f = f;
      });
    }

    // Support request: opens the visitor's email app with the request filled in (the sandbox has no form backend).
    const sf = document.querySelector('[data-support]');
    if (sf) {
      sf.addEventListener('submit', (e) => {
        e.preventDefault();
        const v = (n) => (sf.elements[n].value || '').trim();
        const err = sf.querySelector('[data-err]');
        const bad = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('email')) ? 'Add the email we should reply to.' : !v('msg') ? 'Tell us briefly what’s going on.' : '';
        err.hidden = !bad; err.textContent = bad;
        if (bad) { sf.elements[v('email') && !bad.startsWith('Add') ? 'msg' : 'email'].focus(); return; }
        const urgent = sf.elements.urgent.checked;
        const topic = sf.querySelector('input[name=topic]:checked').value;
        const subj = `${urgent ? 'URGENT: ' : ''}Support: ${topic}${v('org') ? ` (${v('org')})` : ''}`;
        const body = `${v('msg')}\n\nReply to: ${v('email')}${v('org') ? `\nPractice: ${v('org')}` : ''}`;
        location.href = `mailto:info@upstateipvoice.com?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}`;
        sf.querySelector('[data-done]').hidden = false;
      });
    }

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // About: pictures drift a little slower than the page and open up as they arrive.
    const pars = [...document.querySelectorAll('[data-par]')];
    if (pars.length && !still) {
      const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add('is-in')), { threshold: 0.15 });
      pars.forEach((el) => io.observe(el));
      let raf = 0;
      const drift = () => {
        raf = 0;
        pars.forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.bottom < -200 || r.top > innerHeight + 200) return;
          const k = (r.top + r.height / 2 - innerHeight / 2) / innerHeight; // -1..1 around the middle of the screen
          el.style.setProperty('--y', `${(k * -36).toFixed(1)}px`);
        });
      };
      addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(drift); }, { passive: true });
      drift();
    } else pars.forEach((el) => el.classList.add('is-in'));
  });
})();
