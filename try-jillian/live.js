/*
 * Live calls for the "Try Jillian" demo.
 *
 * demo.js owns the stage, the app and the doctor's iPhone. This file adds a real conversation on top:
 * it takes the events of one call and drives the same screens, plus four live-only pieces:
 * "What Jillian knows" inside the app, the visitor's own iPhone, captions paced by her voice, and the recap.
 *
 * Two sources send the same events (contract: sms-portal/demo-gateway/EVENTS.md):
 *   real  - microphone + WebSocket to the demo gateway.   index.html#live
 *   mock  - a timed replay. No microphone, no network.    index.html#live-mock
 * With neither, attach() returns null and the page stays exactly the scripted demo.
 */
(() => {
  const cfg = window.UPSTATE_LIVE || {};
  // Sounds that sit next to this file, wherever the page is.
  const HERE = new URL('.', document.currentScript?.src || location.href);
  const asked = () => {
    const q = new URLSearchParams(location.search).get('live');
    if (location.hash.startsWith('#live-mock') || q === 'mock') return 'mock';
    // Real calls need a hosted gateway. #live-mock is always the replay.
    if (cfg.gateway && (location.hash === '#live' || q === 'real' || q === '1' || cfg.mode === 'real')) return 'real';
    return cfg.mode === 'mock' ? 'mock' : null;
  };
  const MODE = asked();
  // Typing #live-mock into an open page switches to the replay. #live only switches if a gateway is set.
  window.addEventListener('hashchange', () => { if (/^#live/.test(location.hash) && asked() !== MODE) location.reload(); });
  const GATEWAY = (cfg.gateway || 'http://localhost:8198').replace(/\/$/, '');
  const RATE = 16000;
  // She sounds like a real phone call. sound: 'clear' in UPSTATE_LIVE (or ?sound=clear) turns it off.
  const PHONE = (new URLSearchParams(location.search).get('sound') || cfg.sound || 'phone') !== 'clear';
  // Her office never goes silent: a quiet room, now and then a coworker far away, the keyboard in the same room.
  // office: 'off' in UPSTATE_LIVE (or ?office=off) brings back the plain line.
  const OFFICE = (new URLSearchParams(location.search).get('office') || cfg.office || 'on') !== 'off';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const mmss = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  const WHY = {
    mic_denied: 'Your microphone is off for this page. You can still play the call with taps.',
    mic_missing: 'No microphone found. You can still play the call with taps.',
    limit_browser: 'That’s all the live calls for today. The tap version works as often as you like.',
    limit_ip: 'That’s all the live calls for today. The tap version works as often as you like.',
    busy: 'Every demo line is in use. Try again in a minute, or play the call with taps.',
    off: 'Live calls are paused right now. Play the call with taps instead.',
    budget: 'Live calls are paused for today. Play the call with taps instead.',
    error: 'The call didn’t connect. Try again, or play it with taps.',
  };

  /* ================= audio: microphone in, her voice out ================= */
  const WORKLET = `
    class JxMic extends AudioWorkletProcessor {
      constructor() { super(); this.step = sampleRate / ${RATE}; this.acc = 0; this.n = 0; this.pos = 0; this.out = new Int16Array(320); this.k = 0; }
      process(inputs) {
        const x = inputs[0][0]; if (!x) return true;
        for (let i = 0; i < x.length; i++) {
          this.acc += x[i]; this.n++; this.pos++;
          if (this.pos >= this.step) {
            this.pos -= this.step;
            const v = Math.max(-1, Math.min(1, this.acc / this.n)); this.acc = 0; this.n = 0;
            this.out[this.k++] = v < 0 ? v * 32768 : v * 32767;
            if (this.k === 320) { const b = this.out.slice(0); this.port.postMessage(b.buffer, [b.buffer]); this.k = 0; }
          }
        }
        return true;
      }
    }
    /* What a real phone line does: 300-3400 Hz, 8,000 samples a second, G.711 (mu-law) steps. */
    class PhoneLine {
      constructor() {
        const bq = (high, hz, q) => {
          const w = 2 * Math.PI * hz / ${RATE}, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
          const b0 = (high ? 1 + c : 1 - c) / 2 / a0, b1 = (high ? -(1 + c) : 1 - c) / a0, a1 = -2 * c / a0, a2 = (1 - al) / a0;
          let z1 = 0, z2 = 0;
          return (x) => { const y = b0 * x + z1; z1 = b1 * x - a1 * y + z2; z2 = b0 * x - a2 * y; return y; };
        };
        const steep = () => [0.51, 0.6, 0.9, 2.56].map((q) => bq(false, 3700, q));
        this.tone = [bq(true, 300, 0.707), bq(false, 3400, 0.707)];
        this.down = steep(); this.up = steep(); this.odd = false;
      }
      code(x) {
        const s = x < 0 ? -1 : 1, v = Math.min(1, Math.abs(x) * 1.2);
        const k = Math.round(Math.log(1 + 255 * v) / Math.log(256) * 127) / 127;
        return s * (Math.pow(256, k) - 1) / 255;
      }
      run(p) {
        const o = new Int16Array(p.length);
        for (let i = 0; i < p.length; i++) {
          let x = p[i] / 32768;
          for (const f of this.tone) x = f(x);
          for (const f of this.down) x = f(x);
          let y = this.odd ? 0 : this.code(x) * 2; this.odd = !this.odd;
          for (const f of this.up) y = f(y);
          o[i] = Math.max(-1, Math.min(1, y)) * 32767;
        }
        return o;
      }
    }
    class JxPlay extends AudioWorkletProcessor {
      constructor(opt) {
        super(); this.line = opt?.processorOptions?.phone ? new PhoneLine() : null; this.q = []; this.off = 0; this.read = 0; this.wrote = 0; this.frac = 0; this.a = 0; this.b = 0; this.marks = []; this.lv = 0; this.t = 0; this.hold = 0;
        this.port.onmessage = ({ data: d }) => {
          if (d.pcm) { let p = new Int16Array(d.pcm); if (this.line) p = this.line.run(p); this.q.push(p); this.wrote += p.length; }
          else if (d.mark) this.marks.push([this.wrote, d.mark]);
          else if (d.flush) { this.q = []; this.off = 0; this.read = this.wrote; this.a = this.b = 0; }
        };
      }
      next() {
        // After a gap, gather about 100 ms first so an uneven network doesn't crackle.
        const p = this.q[0]; if (!p) { this.hold = 1600; return 0; }
        if (this.hold > 0) { if (this.wrote - this.read < 1600 && --this.hold > 0) return 0; this.hold = 0; }
        const v = p[this.off++] / 32768; this.read++;
        if (this.off >= p.length) { this.q.shift(); this.off = 0; }
        return v;
      }
      process(_, outputs) {
        const o = outputs[0][0]; const step = ${RATE} / sampleRate; let e = 0;
        for (let i = 0; i < o.length; i++) {
          this.frac += step;
          while (this.frac >= 1) { this.frac -= 1; this.a = this.b; this.b = this.next(); }
          o[i] = this.a + (this.b - this.a) * this.frac; e += o[i] * o[i];
        }
        while (this.marks.length && this.marks[0][0] <= this.read) this.port.postMessage({ mark: this.marks.shift()[1] });
        this.lv = Math.max(Math.sqrt(e / o.length), this.lv * 0.94);
        if (++this.t % 12 === 0) this.port.postMessage({ level: this.lv });
        return true;
      }
    }
    registerProcessor('jx-mic', JxMic); registerProcessor('jx-play', JxPlay);`;

  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve();
    if (!cfg.turnstile) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-jx-turnstile]');
      if (existing) { existing.addEventListener('load', () => resolve()); existing.addEventListener('error', () => reject(new Error('error'))); return; }
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.dataset.jxTurnstile = '1';
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('error'));
      document.head.appendChild(script);
    });
  }

  async function personToken() {
    const sitekey = cfg.turnstile;
    if (!sitekey) return undefined;
    await loadTurnstile();
    if (!window.turnstile) throw new Error('error');
    return new Promise((resolve, reject) => {
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;left:-9999px;bottom:0';
      document.body.appendChild(host);
      let id = null;
      const done = (err, token) => {
        try { if (id != null) window.turnstile.remove(id); } catch { /* already gone */ }
        host.remove();
        if (err) reject(err);
        else resolve(token);
      };
      id = window.turnstile.render(host, {
        sitekey,
        action: 'jillian-call',
        size: 'invisible',
        appearance: 'interaction-only',
        callback: (token) => done(null, token),
        'error-callback': () => done(new Error('error')),
        'expired-callback': () => done(new Error('error')),
      });
      try { window.turnstile.execute(id); } catch (err) { done(new Error('error')); }
    });
  }

  class RealCall {
    constructor(onEvent, onPhase) { this.onEvent = onEvent; this.onPhase = onPhase; this.marks = new Map(); this.mid = 0; this.lv = 0; this.dead = false; this.muted = false; }

    async start() {
      const check = await personToken();
      if (this.dead) return;
      this.onPhase('mic');
      if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) throw new Error('mic_missing');
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx(); // made inside the tap, so iOS lets her be heard
      this.ctx.resume?.();
      try {
        this.mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch (e) { throw new Error(e?.name === 'NotFoundError' ? 'mic_missing' : 'mic_denied'); }
      if (this.dead) { this.stop(); return; }
      this.onPhase('connecting');
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
      try { await this.ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
      let session = null;
      try { session = localStorage.getItem('jx-session'); if (!session) { session = crypto.randomUUID(); localStorage.setItem('jx-session', session); } } catch { session = crypto.randomUUID(); }
      const res = await fetch(`${GATEWAY}/demo/ticket`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session, check }) }).catch(() => null);
      const body = await res?.json().catch(() => null);
      if (!res?.ok || !body?.ticket) throw new Error(body?.reason || 'error');
      if (this.dead) return;
      await this.connect(body.ticket, session);
    }

    connect(ticket, session) {
      return new Promise((resolve, reject) => {
        const q = new URLSearchParams({ ticket, session });
        const ws = new WebSocket(`${GATEWAY.replace(/^http/, 'ws')}/demo/call?${q}`);
        this.ws = ws;
        ws.binaryType = 'arraybuffer';
        let live = false;
        const late = setTimeout(() => { if (!live) { reject(new Error('error')); ws.close(); } }, 12000);
        ws.onmessage = ({ data }) => {
          if (typeof data !== 'string') { this.play.port.postMessage({ pcm: data }, [data]); return; }
          let ev; try { ev = JSON.parse(data); } catch { return; }
          if (ev.type === 'connected') { live = true; clearTimeout(late); this.startMic(); this.connected = true; this.room(); resolve(); }
          this.take(ev);
        };
        ws.onopen = () => { this.wire(); this.loadTyping(); this.loadRoom(); };
        ws.onclose = () => { clearTimeout(late); if (!live) reject(new Error('error')); else if (!this.over) this.take({ type: 'ended', reason: 'error' }); };
      });
    }

    wire() {
      this.play = new AudioWorkletNode(this.ctx, 'jx-play', { numberOfInputs: 0, outputChannelCount: [1], processorOptions: { phone: PHONE } });
      this.play.connect(this.ctx.destination);
      this.play.port.onmessage = ({ data: d }) => {
        if (d.level != null) this.lv = d.level;
        if (d.mark) { const f = this.marks.get(d.mark); this.marks.delete(d.mark); f?.(); }
      };
    }
    /* The phone's own keyboard recording, while she looks something up. */
    async loadTyping() {
      const get = async (url) => this.ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
      try { this.keys = await get(OFFICE ? new URL('typing-room.wav', HERE) : 'typing.wav'); } catch {
        try { this.keys = await get('typing.wav'); } catch { /* the call works without it */ }
      }
    }
    /* The same line filter the keyboard gets, so everything sounds like one phone. */
    line(node) {
      let out = node;
      if (PHONE) for (const [type, hz] of [['highpass', 300], ['lowpass', 3400], ['lowpass', 3700]]) { const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz; out = out.connect(f); }
      return out;
    }
    async loadRoom() {
      if (!OFFICE) return;
      try { this.clickBuf = await this.ctx.decodeAudioData(await (await fetch(new URL('click-room.wav', HERE))).arrayBuffer()); } catch { /* no clicks */ }
      try { this.roomBuf = await this.ctx.decodeAudioData(await (await fetch(new URL('office-bed.mp3', HERE))).arrayBuffer()); } catch { return; /* the call works without it */ }
      this.room();
    }
    /* Starts once the call is up and the sound is loaded, whichever comes last. A new place in it every call. */
    room() {
      if (!this.roomBuf || !this.connected || this.roomBed || this.dead) return;
      const src = this.ctx.createBufferSource(); const gain = this.ctx.createGain();
      src.buffer = this.roomBuf; src.loop = true;
      gain.gain.setValueAtTime(0, this.ctx.currentTime); gain.gain.linearRampToValueAtTime(1, this.ctx.currentTime + 0.6);
      this.line(src.connect(gain)).connect(this.ctx.destination);
      src.start(0, Math.random() * this.roomBuf.duration);
      this.roomBed = { src, gain };
    }
    click(n) {
      if (!this.clickBuf || !this.roomBed || this.dead) return;
      // Clicks that land together are spread out like a hand on a mouse: a short pause between them.
      let at = Math.max(this.ctx.currentTime + 0.05, this.nextClick || 0);
      for (let i = 0; i < n; i += 1) {
        const src = this.ctx.createBufferSource(); src.buffer = this.clickBuf;
        this.line(src).connect(this.ctx.destination);
        src.start(at); at += 0.2 + Math.random() * 0.06;
      }
      this.nextClick = at + 0.35 + Math.random() * 0.3;
    }
    roomOff() {
      const r = this.roomBed; this.roomBed = null;
      if (r) { try { r.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08); r.src.stop(this.ctx.currentTime + 0.5); } catch { /* closed */ } }
    }
    typing(on, soft) {
      const old = this.bed; this.bed = null;
      if (old) { old.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015); old.src.stop(this.ctx.currentTime + 0.1); }
      if (!on || !this.keys || this.dead) return;
      const src = this.ctx.createBufferSource(); const gain = this.ctx.createGain();
      src.buffer = this.keys; src.loop = true; gain.gain.value = soft ? 0.5 : 1;
      this.line(src.connect(gain)).connect(this.ctx.destination);
      src.start(0, Math.random() * this.keys.duration);
      this.bed = { src, gain };
    }
    startMic() {
      const src = this.ctx.createMediaStreamSource(this.mic);
      this.cap = new AudioWorkletNode(this.ctx, 'jx-mic', { numberOfOutputs: 0 });
      this.cap.port.onmessage = ({ data }) => { if (!this.muted && this.ws?.readyState === 1) this.ws.send(data); };
      src.connect(this.cap);
    }
    /** Run when everything received so far has been heard. */
    heardUpTo(fn) { const id = ++this.mid; this.marks.set(id, fn); this.play.port.postMessage({ mark: id }); return id; }

    /* Her words wait for her voice; everything else shows at once. */
    take(ev) {
      // Her mouse, when she really does it: a click as she saves the time, another as she sends the request.
      if (ev.type === 'field_collected' && ev.field === 'time') this.click(1);
      if (ev.type === 'case_created') this.click(1);
      if (ev.type === 'typing') {
        const turn = this.bedTurn = (this.bedTurn || 0) + 1;
        if (!ev.on) this.typing(false);
        else this.heardUpTo(() => { if (turn === this.bedTurn) this.typing(true, ev.soft); }); // after her line, never under it
        return;
      }
      if (ev.type === 'agent_text' || ev.type === 'ended') { this.bedTurn = (this.bedTurn || 0) + 1; this.typing(false); }
      if (ev.type === 'agent_text') this.heardUpTo(() => this.onEvent(ev));
      else if (ev.type === 'agent_audio_end') {
        if (ev.interrupted) { this.marks.clear(); this.play.port.postMessage({ flush: 1 }); this.onEvent(ev); }
        else this.heardUpTo(() => { this.send({ type: 'audio_played', utteranceId: ev.utteranceId }); this.onEvent(ev); });
      } else if (ev.type === 'ended') {
        this.over = true;
        let done = false;
        const go = () => { if (!done) { done = true; this.onEvent(ev); } };
        if (this.play) this.heardUpTo(go);
        setTimeout(go, ev.reason === 'error' ? 0 : 8000);
      } else this.onEvent(ev);
    }
    level() { return Math.min(1, 0.06 + this.lv * 5); }
    send(o) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
    mute(on) { this.muted = on; this.send({ type: 'mute', on }); }
    stop() {
      this.dead = true; this.over = true;
      this.typing(false);
      this.roomOff();
      this.mic?.getTracks().forEach((t) => t.stop()); // the browser's mic light goes off right away
      this.marks.clear();
      this.send({ type: 'hangup' });
      try { this.ws?.close(); } catch { /* closed */ }
      this.ctx?.close?.().catch(() => {});
    }
  }

  /* ================= replay: the same events, on a timer ================= */
  class MockCall {
    constructor(onEvent, onPhase, api, which) { this.onEvent = onEvent; this.onPhase = onPhase; this.api = api; this.which = which; this.lv = 0.08; this.n = 0; }
    ok() { return !this.dead; }
    emit(type, rest = {}) { if (this.ok()) this.onEvent({ type, ...rest }); }
    async start() {
      this.onPhase('connecting');
      await sleep(1700);
      if (!this.ok()) return;
      this.emit('connected', { callId: 'replay', maxSeconds: 180 });
      this.run();
    }
    async run() {
      await sleep(900);
      await (this.which === 'urgent' ? this.urgent() : this.booking());
    }
    /** Her line. `cut` (0 to 1) is how far she gets before the caller talks over her. */
    async j(text, cut = 1) {
      if (!this.ok()) return;
      const utteranceId = `u${++this.n}`;
      const ms = 350 + text.split(' ').length * 300;
      this.emit('agent_text', { utteranceId, text, endMs: ms });
      this.talking = 1;
      await sleep(ms * cut);
      this.talking = 0;
      this.emit('agent_audio_end', { utteranceId, interrupted: cut < 1 });
    }
    async c(text, gap = 900) {
      await sleep(gap);
      const w = text.split(' ');
      for (let i = 1; i <= w.length && this.ok(); i += 1) { this.talking = 0.45; this.emit('caller_text', { text: w.slice(0, i).join(' '), final: false }); await sleep(170 + w[i - 1].length * 22); }
      this.talking = 0;
      await sleep(260);
      this.emit('caller_text', { text, final: true });
      await sleep(450);
    }
    f(field, label, value) { this.emit('field_collected', { field, label, value }); return sleep(420); }
    async act(id, doing, done, ms = 1100) { this.emit('action', { id, label: doing, state: 'doing' }); await sleep(ms); this.emit('action', { id, label: done, state: 'done' }); await sleep(250); }

    async booking() {
      const { PRACTICE, NAME, DOCTOR, slot, DOW } = this.api;
      const a = slot(1, '9:30 AM'); const b = slot(2, '8:00 AM');
      const d = (s) => DOW[s.day.getDay()];
      const who = 'Olivia Bennett'; const phone = '(845) 555-0148';
      await this.j(`Thanks for calling ${PRACTICE}, this is ${NAME}. The office is closed right now, but I can help. What can I do for you?`);
      await this.c('Hi, I’m due for a cleaning and I’d like to come in soon.');
      this.f('reason', 'Reason', 'Cleaning');
      await this.j('Happy to help. Can I have your name and date of birth?');
      await this.c('It’s Olivia Bennett, March 4th, 1988.');
      await this.f('name', 'Name', who);
      this.f('dob', 'Birthday', 'March 4, 1988');
      await this.act('chart', 'Finding your chart', 'Found Olivia’s chart');
      this.emit('caller_identified', { name: who, phone, known: true });
      await this.j('Thanks, Olivia, I found you. Do mornings or afternoons work better?');
      await this.c('Mornings. Before work, if you can.');
      await this.act('look', `Checking ${d(a)} and ${d(b)} mornings`, `Found 2 open mornings with ${DOCTOR}`, 1500);
      await this.j(`I have ${a.long} or ${b.long} with ${DOCTOR}. Which one works for you?`, 0.72);
      await this.c('Oh, the first one is perfect.', 60);
      this.f('time', 'Time', a.short);
      await this.act('hold', `Holding ${a.short}`, `Holding ${a.short}`);
      await this.j('Got it, I’m holding that for you. Is it still Delta Dental?');
      await this.c('Yes, same insurance.');
      this.f('insurance', 'Insurance', 'Delta Dental');
      await this.j('And can I text you at the number ending in 0148?');
      await this.c('Yes, that’s my cell.');
      await this.f('phone', 'Text to', phone);
      this.emit('case_created', { result: {
        key: 'book', kind: 'Book', who, phone, sentence: `Wants a cleaning on ${a.long}`,
        checks: [['ok', 'Time is open'], ['ok', 'Birthday verified'], ['', 'Held until you confirm']],
        primary: `Book ${a.short}`, doneLine: `Booked ${a.long}. Olivia got a confirmation text.`,
        summary: `Olivia asked for a cleaning and chose ${a.long} with ${DOCTOR}. ${NAME} checked her date of birth and held the time.`,
        facts: [['Visit', 'Cleaning and checkup'], ['Provider', DOCTOR], ['Insurance', 'Delta Dental, no changes'], ['Callback', phone]],
        push: ['New appointment request — review', `${who} · ${phone}`],
        visit: { what: 'Cleaning', startAt: this.iso(a) },
      } });
      this.emit('action', { id: 'sms', label: 'Texting you the details', state: 'doing' });
      await sleep(900);
      this.emit('sms_sent', { to: 'patient', body: `Hi Olivia, this is ${NAME} at ${PRACTICE}. We’re holding ${a.long} for your cleaning. The office will confirm in the morning.` });
      this.emit('action', { id: 'sms', label: 'Texted you the details', state: 'done' });
      await this.j('You’re all set. I just texted you the details, and the office confirms in the morning.');
      await this.c('Perfect, thank you so much!');
      await this.j('You’re welcome, Olivia. Have a good night!');
      await sleep(500);
      this.emit('ended', { reason: 'completed' });
    }

    async urgent() {
      const { PRACTICE, NAME, DOCTOR } = this.api;
      const who = 'Rachel Stein'; const phone = '(845) 555-0758';
      await this.j(`Thanks for calling ${PRACTICE}, this is ${NAME}. The office is closed right now, but I can help. What can I do for you?`);
      await this.c('Hi, my jaw is really swollen and it hurts a lot.');
      this.f('pain', 'Concern', 'Swollen jaw, strong pain');
      await this.j('I’m sorry, that sounds painful. I’m going to get the doctor on call for you. What’s your name?');
      await this.c('Rachel Stein.');
      this.f('name', 'Name', who);
      this.emit('caller_identified', { name: who, phone, known: true });
      await this.j('Rachel, are you having any trouble breathing or swallowing?');
      await this.c('No, it’s just swollen and throbbing.');
      this.f('safety', 'Breathing, swallowing', 'No trouble');
      await this.j('Okay. If that changes, call 911 right away. When did it start?');
      await this.c('This afternoon, and it’s getting worse.');
      this.f('onset', 'Started', 'This afternoon, getting worse');
      await this.j('And is this the best number to reach you, ending in 0758?');
      await this.c('Yes, it is.');
      await this.f('phone', 'Call back at', phone);
      await this.j(`Thank you. I’m calling ${DOCTOR} now. Please stay on the line.`);
      if (!this.ok()) return;
      this.emit('action', { id: 'ring', label: `Calling ${DOCTOR}`, state: 'doing' });
      const answered = new Promise((r) => { this.doctor = r; });
      this.emit('urgent', { who, phone, concern: 'Swollen jaw, strong pain', onset: 'This afternoon, getting worse', safety: 'No trouble', er: false });
      this.emit('sms_sent', { to: 'doctor', body: `${PRACTICE}: after-hours urgent caller ${who}. Swollen jaw, strong pain. Callback: ${phone}. Open the app to answer.` });
      const yes = await answered;
      if (!this.ok()) return;
      if (yes) {
        this.emit('action', { id: 'ring', label: `${DOCTOR} picked up`, state: 'done' });
        await this.j(`${DOCTOR} is on the line now. Connecting you.`);
      } else {
        this.emit('action', { id: 'ring', label: `Left ${DOCTOR} your number`, state: 'done' });
        await this.j('I wasn’t able to reach the doctor just now, but I’ve asked them to call you back.');
      }
      await sleep(600);
      this.emit('ended', { reason: 'completed' });
    }
    iso(s) { const d = new Date(s.day); d.setHours(Math.floor(s.m / 60), s.m % 60, 0, 0); const p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }
    level() { const t = performance.now() / 1000; return this.talking ? this.talking * (0.45 + 0.3 * Math.abs(Math.sin(t * 5.1)) + 0.25 * Math.abs(Math.sin(t * 8.3 + 1))) : 0.07; }
    send(o) { if (o.type === 'doctor_answered') this.doctor?.(true); if (o.type === 'doctor_missed') this.doctor?.(false); }
    mute() {}
    stop() { this.dead = true; this.talking = 0; this.doctor?.(false); }
  }

  /* ================= the screens ================= */
  const SLOTS = [['name', 'Name'], ['dob', 'Birthday'], ['reason', 'Reason'], ['time', 'Time'], ['insurance', 'Insurance'], ['phone', 'Text to']];
  const URGENT_SLOTS = [['name', 'Name'], ['pain', 'Concern'], ['safety', 'Breathing, swallowing'], ['onset', 'Started'], ['phone', 'Call back at']];

  function attach(api) {
    if (!MODE) return null;
    const { NAME, PRACTICE, DOCTOR, root, $, $$, esc, ic, st, small, reduce, clock, restart, prevEl, lineEl, lc, mainScroll } = api;
    api.DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const know = $('[data-know]'); const pat = $('[data-pat]'); const recap = $('[data-recap]'); const asking = $('[data-asking]');
    const row = $('[data-callrow-live]'); const doc = $('[data-iph]'); const phoneBtn = $('[data-phone-open]');
    // Phones: what she learns shows on the call itself, because the app is a sheet there.
    const knowHome = know.nextElementSibling;
    const placeKnow = () => { if (small.matches) $('[data-ask]').before(know); else knowHome.before(know); };
    placeKnow(); small.addEventListener('change', placeKnow);
    let src = null; let S = null; let timers = [];
    const later = (fn, ms) => { const t = setTimeout(fn, reduce ? Math.min(ms, 200) : ms); timers.push(t); return t; };
    const on = () => !!S && !S.over;

    /* ---------- the way in ---------- */
    root.dataset.live = '1';
    root.dataset.front = 'pat';
    const CONSENT = MODE === 'mock' ? 'Preview: this replays a sample call. No microphone, no AI.' : `Talk to ${NAME}. This is a demo practice. Calls aren’t recorded or kept.`;
    $('[data-sub]').hidden = true;
    row.hidden = false;
    row.innerHTML = `
      <div class="jx-callrow__b">
        <button type="button" class="jx-callbtn" data-live-call="booking"><span>${ic('calls')}</span>Call ${NAME}</button>
        ${MODE === 'mock' ? '<button type="button" class="jx-pill jx-pill--crit" data-live-call="urgent">Urgent call</button>' : ''}
      </div>
      <p class="jx-consent" data-consent role="status">${esc(CONSENT)}</p>
      <p class="jx-ortap"><span>${MODE === 'mock' ? 'or play it with taps' : 'or watch a scripted example'}</span></p>`;
    // Always says which one this is: her real voice and your mic, or something that plays by itself.
    const badge = document.createElement('span');
    badge.className = 'jx-modetag';
    $('.jx-top__live').after(badge);
    function tag() {
      const real = MODE === 'real' && !!root.dataset.live && (root.dataset.mode === 'live' || !root.dataset.stage || root.dataset.stage === 'idle' || root.dataset.stage === 'asking');
      badge.dataset.real = real ? '1' : '';
      badge.innerHTML = real ? `${ic('mic')}Real call` : `<span>${MODE === 'mock' ? 'Replay' : 'Scripted'}<span class="jx-modetag__x">, not a real call</span></span>`;
    }
    new MutationObserver(tag).observe(root, { attributes: true, attributeFilter: ['data-stage', 'data-mode', 'data-live'] });
    function note(text) { const c = $('[data-consent]'); c.textContent = text || CONSENT; c.classList.toggle('is-note', !!text); }
    if (MODE === 'real') {
      fetch(`${GATEWAY}/demo/status`).then((r) => r.json()).then((s) => { if (!s.live) available(false); }).catch(() => available(false));
    }
    tag();
    function available(yes) { row.hidden = !yes; $('[data-sub]').hidden = yes; if (yes) root.dataset.live = '1'; else delete root.dataset.live; }

    /* ---------- before the call ---------- */
    function phase(p) {
      root.dataset.stage = 'asking';
      asking.innerHTML = p === 'mic'
        ? `<span class="jx-orb is-mic">${ic('mic')}</span><h2 class="jx-h">Allow your microphone</h2><p class="jx-sub">Your browser is asking. ${NAME} needs to hear you.</p>`
        : `<span class="jx-orb">${ic('calls')}</span><h2 class="jx-h">Calling ${PRACTICE}</h2><p class="jx-sub">${MODE === 'mock' ? 'Just say hello.' : 'Say hello when she picks up.'}</p>`;
      asking.innerHTML += '<button type="button" class="jx-top__link jx-cancel" data-live-cancel>Cancel</button>';
      patScreen(p === 'mic' ? 'lock' : 'calling');
    }
    async function start(which) {
      if (src || st.busy) return;
      timers.forEach(clearTimeout); timers = [];
      note('');
      enter();
      S = null;
      const mine = MODE === 'mock' ? new MockCall((e) => { if (src === mine) take(e); }, phase, api, which) : new RealCall((e) => { if (src === mine) take(e); }, phase);
      src = mine;
      try { await mine.start(); } catch (err) {
        if (src !== mine) return;
        mine.stop(); src = null;
        leave();
        root.dataset.stage = 'idle';
        note(WHY[err.message] || WHY.error);
      }
    }

    /* ---------- two iPhones ---------- */
    function enter() {
      root.dataset.mode = 'live';
      if (pat.hidden) {
        pat.hidden = false;
        pat.innerHTML = `<figcaption>Your iPhone · the patient</figcaption>
          <div class="jx-phone"><div class="jx-phone__screen">
            <div class="jx-phone__island"></div>
            <div class="jx-phone__status"><span data-clock-short>${api.clockShort()}</span><span class="jx-phone__sig"><i></i><i></i><i></i><i></i></span></div>
            <div class="jx-pscreen" data-ps></div>
            <div class="jx-pnote" data-pnote></div>
            <div class="jx-phone__bar"></div>
          </div></div>
          <button type="button" class="jx-phone-x" data-phone-close>Back</button>`;
        api.fit();
      }
      front('pat');
      phoneBtn.firstChild.textContent = 'Your phone';
    }
    function leave() {
      delete root.dataset.mode;
      pat.hidden = true; pat.classList.remove('is-up');
      know.classList.remove('is-on');
      phoneBtn.firstChild.textContent = `${DOCTOR}’s phone`;
      doc.querySelector('figcaption').textContent = `${DOCTOR}’s iPhone · on call`;
      api.fit();
    }
    function front(who) { if (pat.hidden) return; root.dataset.front = who; phoneBtn.firstChild.textContent = who === 'doc' ? `${DOCTOR}’s phone` : 'Your phone'; }

    const HV = `<span class="jx-hv">HV</span>`;
    function patScreen(name) {
      const ps = $('[data-ps]'); if (!ps) return;
      if (ps.dataset.s === name) return;
      ps.dataset.s = name;
      if (name === 'lock') ps.innerHTML = `<div class="jx-lock"><div class="jx-lock__date">${esc($('.jx-doc .jx-lock__date').textContent)}</div><div class="jx-lock__time" data-clock-short>${api.clockShort()}</div></div>`;
      else if (name === 'sms') ps.innerHTML = `<div class="jx-im"><header>${HV}<b>${PRACTICE}</b></header><div class="jx-im__b" data-im></div><div class="jx-im__in">Text Message</div></div>`;
      else {
        const s = name === 'calling' ? 'calling…' : name === 'ended' ? 'call ended' : '';
        ps.innerHTML = `<div class="jx-pc"><div class="jx-pc__who"><small>${s || '<span data-timer>0:00</span>'}</small><strong>${PRACTICE}</strong></div>
          <div class="jx-pc__ring">${HV}<i></i><i></i></div>
          <div class="jx-pc__btns">
            <span><button type="button" class="jx-pc__k" data-mute aria-pressed="false" aria-label="Mute">${ic('mic')}</button>mute</span>
            <span><button type="button" class="jx-pc__k is-end" data-hangup aria-label="End call">${ic('end')}</button>end</span>
            <span><button type="button" class="jx-pc__k is-lit" tabindex="-1" aria-hidden="true">${ic('speaker')}</button>speaker</span>
          </div></div>`;
        ps.querySelector('.jx-pc').dataset.s = name;
      }
      restart(ps, 'is-in');
    }
    function smsArrives(m) {
      // While she is still talking it drops in as a banner, like a real iPhone on a call.
      const n = $('[data-pnote]');
      const html = `<div class="jx-note"><span class="jx-note__app" data-app="sms"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4c-4.97 0-9 3.36-9 7.5 0 2.2 1.13 4.17 2.93 5.54L5.3 20l3.6-1.8c.97.26 2.02.4 3.1.4 4.97 0 9-3.36 9-7.5S16.97 4 12 4z"/></svg></span><span class="jx-note__txt"><span class="jx-note__top"><b>Messages</b><time>now</time></span><strong>${PRACTICE}</strong><span>${esc(m.body)}</span></span></div>`;
      front('pat');
      n.innerHTML = html;
      restart(n, 'is-on');
      restart(pat.querySelector('.jx-phone'), 'is-buzz');
      later(() => n.classList.remove('is-on'), 6500);
      if (small.matches) {
        const bn = $('[data-banner]'); bn.innerHTML = html; restart(bn, 'is-on');
        later(() => bn.classList.remove('is-on'), 5200);
      }
    }
    function showThread() {
      if (!S.sms.some((m) => m.to === 'patient')) return;
      patScreen('sms');
      $('[data-pnote]').classList.remove('is-on');
      $('[data-im]').innerHTML = `<time>Today ${clock()}</time>${S.sms.filter((m) => m.to === 'patient').map((m, i) => `<p style="--d:${250 + i * 260}ms">${esc(m.body)}</p>`).join('')}`;
    }

    /* ---------- what Jillian knows ---------- */
    function slotHTML([f, label]) { return `<div class="jx-kn" data-f="${f}"><dt>${esc(label)}</dt><dd></dd></div>`; }
    function drawKnow() {
      know.innerHTML = `<header><h4>What ${NAME} knows</h4><span data-kn-n></span></header><dl>${SLOTS.map(slotHTML).join('')}</dl><p class="jx-act" data-act-line><i></i><span>Listening</span></p>`;
      know.classList.add('is-on');
    }
    function makeUrgent() {
      if (S.urgentLook) return;
      S.urgentLook = true;
      did('Heard it was urgent');
      const dl = know.querySelector('dl');
      const keep = [...S.fields.keys()];
      dl.innerHTML = [...URGENT_SLOTS, ...SLOTS.filter(([f]) => keep.includes(f) && !URGENT_SLOTS.some((u) => u[0] === f))].map(slotHTML).join('');
      keep.forEach((f) => fill(f, S.fields.get(f).value, true));
      know.classList.add('is-urgent');
    }
    function fill(f, value, quiet) {
      const el = know.querySelector(`[data-f="${f}"]`); if (!el) return;
      el.querySelector('dd').innerHTML = `<span>${esc(value).replace(/\S+$/, (w) => `<b>${w}&nbsp;${ic('check')}</b>`)}</span>`;
      el.classList.add('is-set');
      if (!quiet) restart(el, 'is-new');
      $('[data-kn-n]').textContent = know.querySelectorAll('.is-set').length;
    }
    function learned({ field, label, value }) {
      if (!value) return;
      // "Visit" is the tidy form of the reason, so it takes that slot instead of adding a second one.
      if (field === 'visit' && !S.urgentLook) field = 'reason';
      if (field === 'reason' && S.urgentLook) field = 'pain';
      if (['pain', 'safety', 'onset'].includes(field)) makeUrgent();
      let el = know.querySelector(`[data-f="${CSS.escape(field)}"]`);
      if (!el) { know.querySelector('dl').insertAdjacentHTML('beforeend', slotHTML([field, label || field])); el = know.querySelector(`[data-f="${CSS.escape(field)}"]`); }
      if (label) el.querySelector('dt').textContent = label;
      if (field === 'safety' && !S.fields.has('safety')) did('Checked breathing and swallowing');
      S.fields.set(field, { label: label || el.querySelector('dt').textContent, value });
      if (field === 'insurance') insured(value);
      // Several can arrive at once: land them one after another.
      const now = Date.now(); const mine = S; S.flyAt = Math.max(now, (S.flyAt || 0) + 260);
      later(() => { if (S === mine) fly(value, know.querySelector(`[data-f="${CSS.escape(field)}"]`) || el, () => { if (S === mine) fill(field, S.fields.get(field).value); }); }, S.flyAt - now);
    }
    /** She asks about insurance after the request is in: the request and the patient get the answer too. */
    function insured(value) {
      const k = S.result; if (!k?.facts) return;
      const row = k.facts.find(([name]) => name === 'Insurance');
      if (row) row[1] = value; else k.facts.push(['Insurance', value]);
      const p = api.db().patients.find((x) => x.name === k.who); if (p) p.ins = value;
      const dl = k.el?.querySelector('.jx-facts');
      if (dl) dl.innerHTML = k.facts.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('');
      api.refresh();
    }
    /* The words lift off the caption and land in their slot. */
    function fly(value, el, done) {
      const from = prevEl.getBoundingClientRect(); const to = el.querySelector('dd').getBoundingClientRect(); const box = (small.matches ? root : mainScroll).getBoundingClientRect();
      const seen = to.width && to.top >= box.top && to.bottom <= box.bottom && from.width;
      if (reduce || !seen || document.hidden) { done(); return; }
      const g = document.createElement('span');
      g.className = 'jx-fly'; g.textContent = value;
      root.appendChild(g);
      const r = g.getBoundingClientRect();
      const x0 = from.left + from.width / 2 - r.width / 2; const y0 = from.top - 6; const x1 = to.left - 10; const y1 = to.top - 4;
      const a = g.animate([
        { transform: `translate(${x0}px, ${y0}px) scale(0.9)`, opacity: 0, filter: 'blur(6px)' },
        { transform: `translate(${x0}px, ${y0 + 10}px) scale(1.06)`, opacity: 1, filter: 'blur(0)', offset: 0.26, easing: 'cubic-bezier(0.6, 0, 0.2, 1)' },
        { transform: `translate(${x1}px, ${y1}px) scale(0.92)`, opacity: 1, filter: 'blur(0)', offset: 0.92 },
        { transform: `translate(${x1}px, ${y1}px) scale(0.88)`, opacity: 0 },
      ], { duration: 1050, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
      let ended = false;
      const end = () => { if (!ended) { ended = true; g.remove(); done(); } };
      a.onfinish = end; a.oncancel = end; setTimeout(end, 1300);
    }
    /** A step for the recap that didn't come as an action of its own. */
    function did(label) { S.actions.push({ label, state: 'done', at: Date.now() - S.t0 }); }
    const PAST = { Checking: 'Checked', Looking: 'Looked', Holding: 'Held', Adding: 'Added', Opening: 'Opened', Finding: 'Found', Getting: 'Got', Sending: 'Sent', Moving: 'Moved', Cancelling: 'Cancelled', Canceling: 'Canceled', Calling: 'Called', Taking: 'Took', Saving: 'Saved', Updating: 'Updated', Texting: 'Texted', Asking: 'Asked', Reading: 'Read', Writing: 'Wrote', Booking: 'Booked', Passing: 'Passed', Leaving: 'Left', Recording: 'Recorded', Starting: 'Started', Noting: 'Noted', Trying: 'Tried' };
    const past = (t) => t.replace(/^\w+/, (w) => PAST[w] || w);
    function action({ id, label, state }) {
      const at = Date.now() - S.t0;
      const text = state === 'done' ? past(label) : label;
      const old = S.actions.find((a) => a.id === id);
      if (old) Object.assign(old, { label: text, state, at }); else S.actions.push({ id, label: text, state, at });
      // Her real steps can take milliseconds. Show each long enough to read, and the same one only once in a row.
      const q = S.show; const last = q.at(-1) || S.shown;
      if (last && last.id !== id && last.doing === label) { if (state === 'doing') S.same = { ...S.same, [id]: last.id }; return; }
      if (S.same?.[id]) return;
      const waiting = q.find((a) => a.id === id && a.state === 'doing');
      if (waiting && state === 'done') q.splice(q.indexOf(waiting), 1);
      q.push({ id, text, state, doing: state === 'doing' ? label : last?.doing || label });
      if (!S.showing) nextAction();
    }
    function nextAction() {
      const p = $('[data-act-line]'); const mine = S;
      const a = S.show.shift();
      S.showing = !!a;
      if (!p || S.over) return;
      if (!a) {
        S.actT = later(() => { if (on() && S === mine && !S.showing && S.shown?.state === 'done') { p.dataset.state = ''; p.innerHTML = '<i></i><span>Listening</span>'; restart(p, 'is-in'); } }, 2600);
        return;
      }
      clearTimeout(S.actT);
      S.shown = a;
      p.dataset.state = a.state;
      p.innerHTML = `<i>${a.state === 'done' ? ic('check') : ''}</i><span>${esc(a.text)}</span>`;
      restart(p, 'is-in');
      later(() => { if (S === mine) nextAction(); }, S.show.length ? 750 : 1000);
    }

    /* ---------- captions that follow her voice ---------- */
    function speak({ utteranceId, text, endMs, startMs = 0 }) {
      const w = text.split(' ');
      const dur = endMs ? endMs - startMs : 350 + w.length * 300;
      const step = Math.max(60, Math.min(340, (dur * 0.86) / w.length));
      S.say = { utteranceId, w, step, t0: performance.now(), line: ['j', text] };
      S.lines.push(S.say.line);
      api.refresh();
      lineEl.classList.toggle('is-long', text.length > 120);
      lineEl.classList.remove('is-dim', 'is-said');
      lineEl.style.setProperty('--step', `${step}ms`);
      lineEl.innerHTML = w.map((x, i) => `<span style="--i:${i}">${esc(x)}</span>`).join(' ');
      restart(lineEl, 'is-in');
      state(`${NAME} is talking`);
    }
    function spoke({ utteranceId, interrupted }) {
      const s = S.say; if (!s || s.utteranceId !== utteranceId) return;
      if (interrupted) {
        // Keep only what was really said.
        const n = Math.max(1, Math.min(s.w.length, Math.round((performance.now() - s.t0) / s.step)));
        [...lineEl.children].forEach((el, i) => { if (i >= n) el.classList.add('is-cut'); });
        s.line[1] = `${s.w.slice(0, n).join(' ')}…`;
      }
      else lineEl.classList.add('is-said'); // the sound is done, so the whole line shows
      state('Listening');
    }
    function callerSays({ text, final }) {
      if (final) { S.spoke = true; api.heard(text); prevEl.classList.remove('is-live'); return; }
      if (!prevEl.classList.contains('is-live')) { prevEl.classList.add('is-live'); restart(prevEl, 'is-in'); lineEl.classList.add('is-dim'); state('You’re talking'); }
      prevEl.innerHTML = `<b>You</b>${esc(text)}`;
    }
    function state(t) { const el = $('[data-lc-state]'); if (el.textContent !== t) el.textContent = t; }

    /* ---------- what the call leaves in the app ---------- */
    function slotOf(iso) {
      const d = iso ? new Date(iso) : null; if (!d || Number.isNaN(+d)) return null;
      for (let n = 0; n < 10; n += 1) if (api.workday(n).toDateString() === d.toDateString()) return api.at(n, api.fromMin(d.getHours() * 60 + d.getMinutes()));
      return null;
    }
    async function caseLands(k) {
      const sid = S.sid;
      k.live = true; k.c = { who: k.who, phone: k.phone };
      S.result = k;
      const call = api.call(); if (call) { call.outcome = k.sentence; call.tag = k.kind; }
      await api.landCase(k);
      if (sid !== st.sid) return;
      showCard();
      const db = api.db(); const was = slotOf(k.was?.startAt); const at = slotOf(k.visit?.startAt);
      const old = was && db.visits.find((v) => v.who === k.who && !v.gone && v.n === was.n && v.m === was.m);
      if (old) { old.status = k.key === 'cancel' && !at ? 'cancel' : 'moving'; old.fresh = true; if (at) old.to = at.short; k.wasV = old; api.dot('calendar'); }
      if (at) k.holdV = api.addVisit(k.who, k.visit.what || 'Visit', at, 'hold');
      if (k.key === 'newpt' && !db.patients.some((p) => p.name === k.who)) db.patients.unshift({ name: k.who, phone: k.phone, dob: S.fields.get('dob')?.value || '', ins: S.fields.get('insurance')?.value || '', last: 'New patient', isNew: true });
      api.dot('patients'); api.refresh();
    }

    /** The request lands under the live card: bring all of it into view. */
    function showCard() {
      const card = $('[data-cases] .jx-case'); if (!card) return;
      const a = card.getBoundingClientRect(); const b = mainScroll.getBoundingClientRect();
      if (a.bottom > b.bottom - 16) mainScroll.scrollBy({ top: a.bottom - b.bottom + 22, behavior: reduce ? 'auto' : 'smooth' });
    }

    function ringDoctor() {
      const u = S.urgent; S.rang = true;
      did(`Texted and called ${DOCTOR}`);
      front('doc');
      doc.querySelector('figcaption').textContent = `You’re ${DOCTOR} now`;
      later(() => { if (on()) showCard(); }, 1100);
      const c = { who: u.who || 'Caller', phone: u.phone || S.caller?.phone || '', er: u.er, gist: u.concern, onset: u.onset, safety: u.safety };
      api.urgentFlow(c, S.sid, (reached) => {
        if (!S) return;
        S.reached = reached; S.reachedMs = Date.now() - S.t0;
        doc.querySelector('figcaption').textContent = `${DOCTOR}’s iPhone · on call`;
        src?.send({ type: reached ? 'doctor_answered' : 'doctor_missed' });
        later(() => front('pat'), reached ? 4200 : 900);
      });
    }

    /* ---------- events ---------- */
    function take(ev) {
      if (ev.type === 'connected') {
        const sid = api.beginCall();
        if (!sid) { hush(); return; }
        S = { sid, t0: Date.now(), max: ev.maxSeconds || 180, lines: api.call().lines, fields: new Map(), actions: [], show: [], sms: [], caller: null };
        drawKnow();
        know.classList.remove('is-urgent');
        $('[data-left]').textContent = '';
        patScreen('live');
        return;
      }
      if (!S || S.sid !== st.sid) return;
      switch (ev.type) {
        case 'agent_text': speak(ev); break;
        case 'agent_audio_end': spoke(ev); break;
        case 'caller_text': callerSays(ev); break;
        case 'caller_identified': S.caller = ev; api.setCaller(ev.name, ev.phone); break;
        case 'field_collected': learned(ev); break;
        case 'action': action(ev); break;
        case 'sms_sent':
          S.sms.push({ to: ev.to, body: ev.body });
          if (ev.to === 'patient') { api.text(S.caller?.name || 'Caller', S.caller?.phone || '', ev.body); smsArrives(ev); }
          else if (S.urgent && !S.rang) ringDoctor(); // her text to the doctor goes out as the phone starts ringing
          else api.push({ app: 'Messages', sms: true, title: PRACTICE, body: ev.body });
          break;
        case 'case_created': caseLands(ev.result); break;
        case 'urgent': S.urgent = { ...S.urgent, ...ev }; makeUrgent(); break; // may come again with more detail
        case 'time_warning': $('[data-left]').textContent = `${ev.secondsLeft}s left`; break;
        case 'ended': over(ev.reason); break;
        default:
      }
    }

    function hush() { src?.stop(); src = null; $$('[data-mute]').forEach((b) => b.setAttribute('aria-pressed', 'false')); $('[data-mute-t]').textContent = 'Mute'; }
    /** The call is over: let the last things land, then show the recap. */
    async function over(reason) {
      if (!S || S.over) return;
      S.over = true; S.reason = reason; S.ms = Date.now() - S.t0;
      const mine = S; const { sid } = S;
      hush();
      prevEl.classList.remove('is-live');
      if (api.call() && !S.result) { const c = api.call(); c.outcome = S.urgent ? `${S.urgent.concern}. ${S.reached ? `${DOCTOR} took the call.` : S.rang ? 'Callback promised.' : 'The call ended before the doctor was called.'}` : 'Answered, nothing for the office.'; if (!S.urgent) { c.tag = 'Answered'; api.addHandled(S.fields.size ? `Talked with ${S.caller?.name || 'a caller'}, nothing for the office` : 'Answered a caller’s questions'); } }
      patScreen('ended');
      lineEl.classList.add('is-dim');
      await api.endCall(sid);
      if (S !== mine || sid !== st.sid) return;
      know.classList.remove('is-on');
      showThread();
      later(() => { if (S === mine && sid === st.sid) { st.busy = false; drawRecap(); root.dataset.stage = 'recap'; } }, 2600);
    }

    /* ---------- recap ---------- */
    function drawRecap() {
      const len = mmss(S.ms); const cut = ['error', 'kill_switch'].includes(S.reason);
      const TOP = {
        time_cap: 'Demo calls stop at 3 minutes', silence: 'The line went quiet, so she hung up', error: 'The connection dropped', kill_switch: 'Live calls were paused',
      }[S.reason] || `Call ended · ${len}`;
      const steps = [...S.actions].sort((a, b) => a.at - b.at).filter((a, i, all) => all.findIndex((x) => x.label === a.label) === i).map((a) => `<li><time>${mmss(a.at)}</time><span>${esc(a.label)}</span></li>`);
      if (S.result) steps.push(`<li><time>${len}</time><span>Left one request for your team: ${esc(S.result.primary)}</span></li>`);
      if (!steps.length) steps.push(`<li><time>${len}</time><span>${cut ? 'Picked up. The call stopped before she could finish.' : S.spoke ? 'Answered on her own. Nothing for your team to do.' : 'Picked up right away.'}</span></li>`);
      const rank = (S.urgentLook ? [...URGENT_SLOTS, ...SLOTS] : SLOTS).map(([f]) => f);
      const facts = [...S.fields].sort(([a], [b]) => (rank.indexOf(a) + 1 || 99) - (rank.indexOf(b) + 1 || 99)).map(([, f]) => f).map((f) => `<div><dt>${esc(f.label)}</dt><dd>${esc(f.value)}</dd></div>`).join('');
      const texts = S.sms.map((m) => `<div class="jx-rc__sms"><small>${m.to === 'patient' ? 'To you' : `To ${DOCTOR}`}</small><p>${esc(m.body)}</p></div>`);
      const title = S.rang ? (S.reached ? `On with the doctor in ${mmss(S.reachedMs)}.` : 'The doctor has the message.') : S.result ? `Handled in ${len}.` : cut ? 'The call cut out.' : `That’s ${NAME}.`;
      recap.innerHTML = `<div class="jx-rc">
        <p class="jx-eyebrow">${esc(TOP)}</p><h2 class="jx-h">${esc(title)}</h2>
        <div class="jx-rc__cols">
          <article style="--d:0"><h3>What she learned</h3>${facts ? `<dl>${facts}</dl>` : '<p class="jx-rc__none">Nothing personal. She didn’t need to ask.</p>'}</article>
          <article style="--d:1"><h3>What she did</h3><ol>${steps.join('')}</ol></article>
          <article style="--d:2"><h3>What she sent</h3>${texts.join('') || '<p class="jx-rc__none">No texts sent on this call.</p>'}</article>
        </div>
        <p class="jx-offer">Jillian is free for your first 30 days. After that, from $599/mo. One new patient covers it. Open to the next 10 practices that switch to Upstate.</p>
        <div class="jx-endbtns">
          <button type="button" class="jx-pill jx-pill--solid" data-live-app>See it in the app</button>
          <button type="button" class="jx-pill" data-again>Call again</button>
          <a class="jx-pill" href="https://upstateipvoice.com/review/">Schedule a demo</a>
        </div></div>`;
      recap.scrollTop = 0;
      api.hint(S.result ? 'The request is under Needs you. The held time is in Calendar, and the whole call is in Calls.' : 'Read the whole call in Calls.');
    }

    /* ---------- controls ---------- */
    root.addEventListener('click', (e) => {
      const hit = (s) => e.target.closest(s);
      const go = hit('[data-live-call]');
      if (go) { start(go.dataset.liveCall); return; }
      if (hit('[data-live-cancel]')) { hush(); leave(); root.dataset.stage = 'idle'; return; }
      if (hit('[data-mute]')) {
        if (!src || !on()) return;
        S.muted = !S.muted; src.mute(S.muted);
        $$('[data-mute]').forEach((b) => b.setAttribute('aria-pressed', S.muted));
        $('[data-mute-t]').textContent = S.muted ? 'Muted' : 'Mute';
        return;
      }
      if (hit('[data-hangup]') && on()) { e.stopPropagation(); src?.send({ type: 'hangup' }); pat.classList.remove('is-up'); if (st.ring) { api.hangUp(); leave(); } else over('caller_hangup'); return; }
      if (hit('[data-live-app]') && small.matches) { api.appUp(true); return; } // "Done" comes back to the recap
      if (hit('[data-live-app]')) { $('[data-endhint]').textContent = S?.result ? 'Open Calendar, Messages or Calls. It’s all there.' : 'Open Calls to read the whole conversation.'; root.dataset.stage = 'end'; return; }
      if (hit('[data-go]') || hit('[data-type]')) { if (root.dataset.mode) leave(); return; }
      if (hit('[data-again]') && root.dataset.mode) { leave(); return; }
      if (root.dataset.mode !== 'live') return;
      if (hit('[data-phone-open]')) { if (root.dataset.front === 'pat') { e.stopPropagation(); pat.classList.add('is-up'); } return; }
      if (hit('[data-phone-close]')) { pat.classList.remove('is-up'); return; }
      const fig = hit('.jx-iph');
      if (fig && !small.matches) { const w = fig === pat ? 'pat' : 'doc'; if (root.dataset.front !== w) { e.stopPropagation(); front(w); } }
    }, true);

    return {
      level: () => (src && on() ? src.level() : null),
      active: () => !!src,
      front,
      stop() { timers.forEach(clearTimeout); timers = []; if (S) S.over = true; hush(); S = null; prevEl.classList.remove('is-live'); know.classList.remove('is-on'); },
      reset() { recap.innerHTML = ''; note(''); leave(); },
    };
  }

  window.UpstateLive = { attach, RealCall, MockCall };
})();
