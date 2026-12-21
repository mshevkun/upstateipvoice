/*
 * Tutorials library. Every lesson is one entry in LESSONS, with the section it belongs to.
 * Sections (and the left rail) build themselves from the lessons, in SECTIONS order, so a
 * new video is one more entry here plus its files in tutorials/media/:
 *   <id>.mp4, <id>.vtt (captions), <id>.jpg (player poster), <id>-card.jpg (1600px picture),
 *   <id>-loop.mp4 (short silent preview).
 * Links: tutorials.html#<id> scrolls to a lesson, #<id>/play opens it, #<section> opens a section.
 */
(function () {
  var MEDIA = 'tutorials/media/';

  // Grouped like the app's own menu. Only sections with lessons show.
  var SECTIONS = [
    { id: 'phones-and-hours', area: 'Settings', label: 'Phones and hours' },
    { id: 'texting-and-automations', area: 'Campaigns', label: 'Texting and automations' },
  ];

  var LESSONS = [
    {
      id: 'office-hours',
      section: 'phones-and-hours',
      title: 'Office hours',
      blurb: 'Set when your phones ring, closed days and holidays.',
      length: '0:49',
      path: ['Settings', 'Hours and holidays'],
      chapters: [
        { at: 5, label: 'Find it' },
        { at: 8.4, label: 'Pick the office' },
        { at: 12.5, label: 'Change times' },
        { at: 20.1, label: 'Closed days' },
        { at: 26.8, label: 'Save' },
        { at: 38.8, label: 'Recap' },
      ],
    },
    {
      id: 'appointment-reminder',
      section: 'texting-and-automations',
      title: 'Appointment reminders',
      blurb: 'Confirm visits by text, and let replies do the work.',
      length: '1:48',
      path: ['Campaigns', 'Automations', 'New automation'],
      chapters: [
        { at: 11.6, label: 'Find it' },
        { at: 28.5, label: 'Pick the office' },
        { at: 40.5, label: 'Your message' },
        { at: 58, label: 'Their replies' },
        { at: 87.9, label: 'Test and turn on' },
      ],
    },
  ];

  var sectionsEl = document.querySelector('[data-sections]');
  var navEl = document.querySelector('[data-t-nav]');
  var searchEl = document.querySelector('[data-t-search]');
  var emptyEl = document.querySelector('[data-t-empty]');
  if (!sectionsEl) return;
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hoverable = window.matchMedia('(hover: hover)').matches;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function clock(s) { s = Math.floor(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  var PLAY = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6.5 4.3v11.4a.8.8 0 0 0 1.2.7l9-5.7a.8.8 0 0 0 0-1.4l-9-5.7a.8.8 0 0 0-1.2.7Z" fill="currentColor"/></svg>';

  var used = SECTIONS.filter(function (s) { return LESSONS.some(function (l) { return l.section === s.id; }); });
  function lessonsOf(sec) { return LESSONS.filter(function (l) { return l.section === sec.id; }); }

  function lessonHtml(l) {
    return '<article class="t-lesson" id="' + esc(l.id) + '" data-lesson="' + esc(l.id) + '">' +
      '<button type="button" class="t-shot" data-open="' + esc(l.id) + '" aria-label="Play ' + esc(l.title) + ', ' + esc(l.length) + '">' +
        '<img src="' + MEDIA + esc(l.id) + '-card.jpg" alt="" loading="lazy">' +
        '<video muted loop playsinline preload="none" tabindex="-1" aria-hidden="true" data-loop="' + MEDIA + esc(l.id) + '-loop.mp4"></video>' +
        '<span class="t-play">' + PLAY + 'Watch <small>' + esc(l.length) + '</small></span>' +
      '</button>' +
      '<div class="t-copy">' +
        '<p class="t-num">Video · ' + esc(l.length) + '</p>' +
        '<h3 class="t-title" data-text>' + esc(l.title) + '</h3>' +
        '<p class="t-blurb" data-text>' + esc(l.blurb) + '</p>' +
        '<dl class="t-path"><dt>Where to find it in the app</dt><dd>' + l.path.map(esc).join('<span aria-hidden="true">›</span>') + '</dd></dl>' +
        '<div class="t-chapters" aria-label="Jump to a part of ' + esc(l.title) + '">' + l.chapters.map(function (c) {
          return '<button type="button" data-open="' + esc(l.id) + '" data-at="' + c.at + '"><b>' + clock(c.at) + '</b><span data-text>' + esc(c.label) + '</span></button>';
        }).join('') + '</div>' +
      '</div>' +
    '</article>';
  }

  sectionsEl.innerHTML = used.map(function (s) {
    return '<section class="t-sec" id="' + esc(s.id) + '" data-sec="' + esc(s.id) + '" aria-labelledby="h-' + esc(s.id) + '">' +
      '<header class="t-sec__head"><p>' + esc(s.area) + '</p><h2 id="h-' + esc(s.id) + '">' + esc(s.label) + '</h2></header>' +
      '<div class="t-list">' + lessonsOf(s).map(lessonHtml).join('') + '</div>' +
    '</section>';
  }).join('');

  var areas = [];
  used.forEach(function (s) { if (areas.indexOf(s.area) < 0) areas.push(s.area); });
  navEl.innerHTML = areas.map(function (a) {
    return '<div class="t-nav__group"><p>' + esc(a) + '</p>' + used.filter(function (s) { return s.area === a; }).map(function (s) {
      return '<a href="#' + esc(s.id) + '" data-t-sec-link="' + esc(s.id) + '">' + esc(s.label) + '<span data-count>' + lessonsOf(s).length + '</span></a>';
    }).join('') + '</div>';
  }).join('');

  /* ---------- the rail follows the page ---------- */
  var navLinks = [].slice.call(navEl.querySelectorAll('[data-t-sec-link]'));
  var secEls = [].slice.call(sectionsEl.querySelectorAll('[data-sec]'));
  function setOn(id) {
    navLinks.forEach(function (a) {
      var on = a.getAttribute('data-t-sec-link') === id;
      a.classList.toggle('is-on', on);
      if (on) { a.setAttribute('aria-current', 'true'); if (a.scrollIntoView && navEl.scrollWidth > navEl.clientWidth) a.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } else a.removeAttribute('aria-current');
    });
  }
  var lock = 0;
  function spy() {
    if (Date.now() < lock) return;
    var line = window.innerWidth <= 900 ? 190 : 140;
    var cur = null;
    secEls.forEach(function (el) { if (!el.hidden && el.getBoundingClientRect().top - line <= 0) cur = el; });
    if (!cur) cur = secEls.filter(function (el) { return !el.hidden; })[0];
    if (cur) setOn(cur.id);
  }
  window.addEventListener('scroll', spy, { passive: true });
  window.addEventListener('resize', spy);
  navEl.addEventListener('click', function (e) {
    var a = e.target.closest('[data-t-sec-link]'); if (!a) return;
    e.preventDefault();
    var id = a.getAttribute('data-t-sec-link');
    setOn(id); lock = Date.now() + 700;
    document.getElementById(id).scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    if (history.replaceState) history.replaceState(null, '', '#' + id);
  });

  /* ---------- search: title, description and chapter names ---------- */
  function norm(s) { return String(s).toLowerCase(); }
  function mark(el, q) {
    var raw = el.getAttribute('data-raw');
    if (raw == null) { raw = el.textContent; el.setAttribute('data-raw', raw); }
    if (!q) { el.textContent = raw; return; }
    var i = norm(raw).indexOf(q);
    el.innerHTML = i < 0 ? esc(raw) : esc(raw.slice(0, i)) + '<mark>' + esc(raw.slice(i, i + q.length)) + '</mark>' + esc(raw.slice(i + q.length));
  }
  function filter() {
    var q = norm(searchEl.value.trim());
    var shown = 0;
    LESSONS.forEach(function (l) {
      var hay = norm([l.title, l.blurb, l.path.join(' '), l.chapters.map(function (c) { return c.label; }).join(' ')].join(' '));
      var hit = !q || hay.indexOf(q) >= 0;
      var el = document.getElementById(l.id);
      el.hidden = !hit; if (hit) shown++;
      el.querySelectorAll('[data-text]').forEach(function (t) { mark(t, q); });
    });
    secEls.forEach(function (sec) {
      var n = sec.querySelectorAll('[data-lesson]:not([hidden])').length;
      sec.hidden = !n;
      var link = navEl.querySelector('[data-t-sec-link="' + sec.id + '"]');
      link.hidden = !n; link.querySelector('[data-count]').textContent = n;
    });
    navEl.querySelectorAll('.t-nav__group').forEach(function (g) { g.hidden = !g.querySelector('[data-t-sec-link]:not([hidden])'); });
    emptyEl.hidden = shown > 0;
    emptyEl.querySelector('[data-t-empty-q]').textContent = searchEl.value.trim();
    spy();
  }
  searchEl.addEventListener('input', filter);
  searchEl.addEventListener('keydown', function (e) { if (e.key === 'Escape') { searchEl.value = ''; filter(); } });

  // A quiet preview loop on hover, so the picture shows the real screen moving.
  if (hoverable && !calm) {
    sectionsEl.querySelectorAll('.t-shot').forEach(function (shot) {
      var v = shot.querySelector('video');
      shot.addEventListener('mouseenter', function () {
        if (!v.src) v.src = v.getAttribute('data-loop');
        v.play().then(function () { shot.classList.add('is-looping'); }).catch(function () {});
      });
      shot.addEventListener('mouseleave', function () { shot.classList.remove('is-looping'); v.pause(); });
    });
  }

  /* ---------- player ---------- */
  var player = document.querySelector('[data-player]');
  var panel = player.querySelector('.t-player__panel');
  var frame = player.querySelector('.t-player__frame');
  var titleEl = player.querySelector('[data-player-title]');
  var kickEl = player.querySelector('[data-player-kick]');
  var chaptersEl = player.querySelector('.t-player__chapters');
  var video = null; var current = null; var returnTo = null; var closing = 0;

  function find(id) { for (var i = 0; i < LESSONS.length; i++) if (LESSONS[i].id === id) return LESSONS[i]; return null; }
  function secOf(l) { for (var i = 0; i < SECTIONS.length; i++) if (SECTIONS[i].id === l.section) return SECTIONS[i]; return null; }

  function markChapter() {
    if (!video || !current) return;
    var t = video.currentTime; var on = -1;
    current.chapters.forEach(function (c, i) { if (t >= c.at - 0.05) on = i; });
    chaptersEl.querySelectorAll('button').forEach(function (b, i) { b.classList.toggle('is-on', i === on); if (i === on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  }

  function open(id, at) {
    var l = find(id); if (!l) return;
    clearTimeout(closing);
    current = l; returnTo = document.activeElement;
    var sec = secOf(l);
    kickEl.textContent = (sec ? sec.area + ' · ' : '') + l.length;
    titleEl.textContent = l.title;
    frame.innerHTML = '<video controls playsinline preload="auto" poster="' + MEDIA + l.id + '.jpg" src="' + MEDIA + l.id + '.mp4">' +
      '<track kind="captions" src="' + MEDIA + l.id + '.vtt" srclang="en" label="English" default></video>';
    video = frame.querySelector('video');
    // Captions on by default, also in browsers that ignore `default` on a track added late.
    var showCaptions = function () { if (video && video.textTracks[0]) video.textTracks[0].mode = 'showing'; };
    video.addEventListener('loadedmetadata', function () { showCaptions(); if (at) video.currentTime = at; });
    showCaptions();
    video.addEventListener('timeupdate', markChapter);
    chaptersEl.innerHTML = l.chapters.map(function (c) { return '<button type="button" data-seek="' + c.at + '">' + esc(c.label) + '</button>'; }).join('');
    player.hidden = false;
    document.documentElement.classList.add('t-lock');
    requestAnimationFrame(function () { player.classList.add('is-open'); });
    panel.focus({ preventScroll: true });
    video.play().catch(function () {});
    if (history.replaceState) history.replaceState(null, '', '#' + l.id + '/play');
  }

  function close() {
    if (player.hidden) return;
    if (video) video.pause();
    player.classList.remove('is-open');
    document.documentElement.classList.remove('t-lock');
    closing = setTimeout(function () { player.hidden = true; frame.innerHTML = ''; video = null; }, calm ? 0 : 300);
    if (history.replaceState && current) history.replaceState(null, '', '#' + current.id);
    if (returnTo && returnTo.focus && returnTo !== document.body) returnTo.focus({ preventScroll: true });
  }

  sectionsEl.addEventListener('click', function (e) {
    var b = e.target.closest('[data-open]'); if (!b) return;
    open(b.getAttribute('data-open'), Number(b.getAttribute('data-at')) || 0);
  });
  chaptersEl.addEventListener('click', function (e) {
    var b = e.target.closest('[data-seek]'); if (!b || !video) return;
    video.currentTime = Number(b.getAttribute('data-seek')); video.play().catch(function () {}); markChapter();
  });
  player.querySelector('.t-player__scrim').addEventListener('click', close);
  player.querySelector('.t-player__close').addEventListener('click', close);
  document.addEventListener('keydown', function (e) {
    if (player.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Tab') {
      var f = [].slice.call(panel.querySelectorAll('button, video'));
      var i = f.indexOf(document.activeElement);
      if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
    }
  });

  /* ---------- links ---------- */
  function follow() {
    var parts = decodeURIComponent(location.hash.slice(1)).split('/');
    var target = parts[0] && document.getElementById(parts[0]);
    if (!target) { spy(); return; }
    var lesson = find(parts[0]);
    target.scrollIntoView({ block: lesson ? 'center' : 'start', behavior: 'auto' });
    if (lesson) {
      setOn(lesson.section);
      if (parts[1] === 'play') open(lesson.id);
      else { target.classList.add('is-flash'); setTimeout(function () { target.classList.remove('is-flash'); }, 1600); }
    } else spy();
  }
  // After the browser's own jump to the anchor (which fails on "#id/play"), so ours wins.
  if (document.readyState === 'complete') follow(); else window.addEventListener('load', function () { setTimeout(follow, 0); });
})();
