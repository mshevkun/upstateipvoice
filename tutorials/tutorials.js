/*
 * Tutorials library. Each lesson is one entry in LESSONS: a new video is one more entry here
 * plus its files in tutorials/media/ (<id>.mp4, <id>.jpg, <id>.vtt, <id>-loop.mp4, <id>-card.jpg poster).
 * A lesson's own link is tutorials.html#<id>; tutorials.html#<id>/play opens its player.
 */
(function () {
  var MEDIA = 'tutorials/media/';
  var LESSONS = [
    {
      id: 'office-hours',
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

  var list = document.querySelector('[data-lessons]');
  var countEl = document.querySelector('[data-lesson-count]');
  if (!list) return;
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hoverable = window.matchMedia('(hover: hover)').matches;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function clock(s) { s = Math.floor(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  var PLAY = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6.5 4.3v11.4a.8.8 0 0 0 1.2.7l9-5.7a.8.8 0 0 0 0-1.4l-9-5.7a.8.8 0 0 0-1.2.7Z" fill="currentColor"/></svg>';

  if (countEl) countEl.textContent = LESSONS.length === 1 ? '1 lesson' : LESSONS.length + ' lessons';

  list.innerHTML = LESSONS.map(function (l, i) {
    return '<article class="t-lesson" id="' + esc(l.id) + '" data-rv>' +
      '<button type="button" class="t-shot" data-open="' + esc(l.id) + '" aria-label="Play ' + esc(l.title) + ', ' + esc(l.length) + '">' +
        '<img src="' + MEDIA + esc(l.id) + '-card.jpg" alt="" loading="' + (i ? 'lazy' : 'eager') + '">' +
        '<video muted loop playsinline preload="none" tabindex="-1" aria-hidden="true" data-loop="' + MEDIA + esc(l.id) + '-loop.mp4"></video>' +
        '<span class="t-play">' + PLAY + 'Watch <small>' + esc(l.length) + '</small></span>' +
      '</button>' +
      '<div class="t-copy">' +
        '<p class="t-num">Lesson ' + (i + 1) + ' · ' + esc(l.length) + '</p>' +
        '<h2 class="t-title">' + esc(l.title) + '</h2>' +
        '<p class="t-blurb">' + esc(l.blurb) + '</p>' +
        '<dl class="t-path"><dt>Where to find it in the app</dt><dd>' + l.path.map(esc).join('<span aria-hidden="true">›</span>') + '</dd></dl>' +
        '<div class="t-chapters" aria-label="Jump to a part">' + l.chapters.map(function (c) {
          return '<button type="button" data-open="' + esc(l.id) + '" data-at="' + c.at + '"><b>' + clock(c.at) + '</b>' + esc(c.label) + '</button>';
        }).join('') + '</div>' +
      '</div>' +
    '</article>';
  }).join('');

  // A quiet preview loop on hover, so the poster shows the real screen moving.
  if (hoverable && !calm) {
    list.querySelectorAll('.t-shot').forEach(function (shot) {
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
  var video = null; var current = null; var returnTo = null;

  function find(id) { for (var i = 0; i < LESSONS.length; i++) if (LESSONS[i].id === id) return LESSONS[i]; return null; }

  function markChapter() {
    if (!video || !current) return;
    var t = video.currentTime; var on = -1;
    current.chapters.forEach(function (c, i) { if (t >= c.at - 0.05) on = i; });
    chaptersEl.querySelectorAll('button').forEach(function (b, i) { b.classList.toggle('is-on', i === on); b.setAttribute('aria-current', i === on ? 'true' : 'false'); });
  }

  function open(id, at) {
    var l = find(id); if (!l) return;
    current = l; returnTo = document.activeElement;
    var n = LESSONS.indexOf(l) + 1;
    kickEl.textContent = 'Lesson ' + n + ' · ' + l.length;
    titleEl.textContent = l.title;
    frame.innerHTML = '<video controls playsinline preload="auto" poster="' + MEDIA + l.id + '.jpg" src="' + MEDIA + l.id + '.mp4">' +
      '<track kind="captions" src="' + MEDIA + l.id + '.vtt" srclang="en" label="English" default></video>';
    video = frame.querySelector('video');
    // Captions on by default, also in browsers that ignore `default` on a late-added track.
    var showCaptions = function () { if (video.textTracks[0]) video.textTracks[0].mode = 'showing'; };
    video.addEventListener('loadedmetadata', function () {
      showCaptions();
      if (at) video.currentTime = at;
    });
    showCaptions();
    video.addEventListener('timeupdate', markChapter);
    chaptersEl.innerHTML = l.chapters.map(function (c, i) { return '<button type="button" data-seek="' + c.at + '">' + esc(c.label) + '</button>'; }).join('');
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
    setTimeout(function () { player.hidden = true; frame.innerHTML = ''; video = null; }, calm ? 0 : 300);
    if (history.replaceState && current) history.replaceState(null, '', '#' + current.id);
    if (returnTo && returnTo.focus) returnTo.focus({ preventScroll: true });
  }

  list.addEventListener('click', function (e) {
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

  // Links: #office-hours scrolls to the lesson; #office-hours/play opens it (sound starts after a tap).
  var hash = decodeURIComponent(location.hash.slice(1));
  if (hash) {
    var parts = hash.split('/');
    var target = document.getElementById(parts[0]);
    if (target) {
      setTimeout(function () { target.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' }); }, 60);
      if (parts[1] === 'play') setTimeout(function () { open(parts[0]); }, 400);
    }
  }
})();
