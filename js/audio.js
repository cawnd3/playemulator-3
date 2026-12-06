/* ============================================================
   audio.js — procedural PlayEmulator 3 system sounds via Web Audio API
   No external audio files. Everything is synthesised.
   ============================================================ */
(function (global) {
  'use strict';

  const Audio = {
    ctx: null, master: null, musicBus: null, musicFilter: null,
    unlocked: false, keyTone: true, music: null,

    unlock: function () {
      if (this.unlocked) { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); return true; }
      const Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return false;
      try {
        this.ctx = new Ctx();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.92;
        this.master.connect(this.ctx.destination);

        this.musicBus = this.ctx.createGain();
        this.musicBus.gain.value = 0.0001;
        const musicFilter = this.ctx.createBiquadFilter();
        musicFilter.type = 'lowpass'; musicFilter.frequency.value = 2200; musicFilter.Q.value = 0.5;
        this.musicBus.connect(musicFilter); musicFilter.connect(this.master);
        this.musicFilter = musicFilter;

        this.unlocked = true;
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return true;
      } catch (e) { return false; }
    },

    _now: function () { return this.ctx ? this.ctx.currentTime : 0; },

    _tone: function (opt) {
      if (!this.unlocked || !this.ctx) return null;
      const ctx = this.ctx;
      const now = opt.at != null ? opt.at : this._now();
      const dur = opt.dur || 0.2;
      const peak = opt.gain != null ? opt.gain : 0.1;
      const attack = opt.attack != null ? opt.attack : 0.003;
      const osc = ctx.createOscillator();
      osc.type = opt.type || 'sine';
      osc.frequency.setValueAtTime(opt.freq, now);
      if (opt.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opt.to), now + dur);
      if (opt.detune) osc.detune.value = opt.detune;

      let node = osc;
      if (opt.filter) {
        const f = ctx.createBiquadFilter();
        f.type = opt.filter; f.frequency.value = opt.filterFreq || 1200;
        if (opt.filterTo) f.frequency.exponentialRampToValueAtTime(Math.max(60, opt.filterTo), now + dur);
        f.Q.value = opt.q || 0.7;
        node.connect(f); node = f;
      }
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), now + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      node.connect(g); g.connect(opt.bus || this.master);
      osc.start(now); osc.stop(now + dur + 0.04);
      return osc;
    },

    _noise: function (opt) {
      if (!this.unlocked || !this.ctx) return;
      const ctx = this.ctx, now = this._now(), dur = opt.dur || 0.2;
      const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.8);
      const src = ctx.createBufferSource(); src.buffer = buf;
      const f = ctx.createBiquadFilter();
      f.type = opt.filter || 'bandpass';
      f.frequency.setValueAtTime(opt.from || 900, now);
      f.frequency.exponentialRampToValueAtTime(opt.to || 2200, now + dur);
      f.Q.value = opt.q || 0.8;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(opt.gain || 0.03, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(now); src.stop(now + dur + 0.02);
    },

    /* Crisp, soft woody/glassy PlayEmulator 3 nav tick */
    move: function () {
      if (!this.keyTone) return;
      const now = this._now();
      this._tone({ freq: 1250, type: 'sine', dur: 0.028, gain: 0.038, attack: 0.001, at: now });
      this._tone({ freq: 2500, type: 'sine', dur: 0.022, gain: 0.011, attack: 0.001, at: now });
      this._tone({ freq: 320, type: 'triangle', dur: 0.018, gain: 0.006, attack: 0.001, filter:'lowpass', filterFreq: 900, at: now });
    },

    confirm: function () {
      const now = this._now();
      this._tone({ freq: 880, type: 'sine', dur: 0.36, gain: 0.095, attack: 0.004, at: now });
      this._tone({ freq: 1318.5, type: 'sine', dur: 0.42, gain: 0.072, attack: 0.008, at: now + 0.01 });
      this._tone({ freq: 1760, type: 'sine', dur: 0.18, gain: 0.022, attack: 0.006, at: now + 0.014 });
    },

    back: function () {
      this._tone({ freq: 520, to: 310, type: 'triangle', dur: 0.26, gain: 0.085, attack: 0.008, filter: 'lowpass', filterFreq: 2200, filterTo: 700 });
      this._tone({ freq: 260, to: 160, type: 'sine', dur: 0.22, gain: 0.038, attack: 0.008 });
    },

    drawer: function () {
      this._noise({ from: 700, to: 2800, dur: 0.22, gain: 0.028, q: 0.7, filter: 'bandpass' });
      this._tone({ freq: 720, type: 'sine', dur: 0.05, gain: 0.03, attack: 0.002 });
    },

    error: function () {
      this._tone({ freq: 110, to: 72, type: 'sine', dur: 0.14, gain: 0.09, attack: 0.003, filter: 'lowpass', filterFreq: 360 });
    },

    chime: function () {
      const now = this._now();
      this._tone({ freq: 1046.5, type: 'sine', dur: 0.22, gain: 0.055, attack: 0.003, at: now });
      this._tone({ freq: 1568, type: 'sine', dur: 0.34, gain: 0.042, attack: 0.005, at: now + 0.08 });
    },

    /* Warm cinematic coldboot: detuned saw/triangle pads through LPF sweep */
    coldboot: function () {
      if (!this.unlocked || !this.ctx) return;
      const ctx = this.ctx, now = this._now() + 0.06;
      const chord = [55, 110, 164.81, 220, 329.63, 440];
      const bus = ctx.createGain();
      bus.gain.setValueAtTime(0.0001, now);
      bus.gain.exponentialRampToValueAtTime(0.11, now + 1.4);
      bus.gain.setValueAtTime(0.11, now + 2.8);
      bus.gain.exponentialRampToValueAtTime(0.0001, now + 5.0);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass'; filter.Q.value = 0.55;
      filter.frequency.setValueAtTime(420, now);
      filter.frequency.exponentialRampToValueAtTime(2800, now + 2.0);
      filter.frequency.exponentialRampToValueAtTime(1600, now + 4.8);
      bus.connect(filter); filter.connect(this.master);

      chord.forEach((f, i) => {
        const o = ctx.createOscillator();
        o.type = i < 2 ? 'sawtooth' : (i % 2 ? 'triangle' : 'sine');
        o.frequency.value = f;
        o.detune.value = (i - 2.5) * 5;
        const g = ctx.createGain();
        g.gain.value = i < 2 ? 0.22 : (i > 3 ? 0.18 : 0.35);
        o.connect(g); g.connect(bus);
        o.start(now); o.stop(now + 5.2);
      });
      // warm shimmer
      this._tone({ freq: 880, type: 'sine', dur: 2.0, gain: 0.028, attack: 0.8, at: now + 0.9 });
      this._tone({ freq: 1318.5, type: 'sine', dur: 1.6, gain: 0.018, attack: 0.9, at: now + 1.2 });
      this._noise({ from: 300, to: 1400, dur: 1.8, gain: 0.012, q: 0.4, filter: 'lowpass' });
    },

    shutdown: function () {
      this._tone({ freq: 440, to: 55, type: 'sine', dur: 1.8, gain: 0.12, attack: 0.04, filter: 'lowpass', filterFreq: 1800, filterTo: 180 });
    },

    setKeyTone: function (on) { this.keyTone = !!on; },

    stopMusic: function () {
      if (!this.ctx || !this.music) return;
      const m = this.music; this.music = null;
      if (m.timer) clearInterval(m.timer);
      const now = this._now();
      try {
        this.musicBus.gain.cancelScheduledValues(now);
        this.musicBus.gain.setValueAtTime(Math.max(0.0001, this.musicBus.gain.value), now);
        this.musicBus.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
        m.nodes.forEach(n => { try { n.stop(now + 0.4); } catch(e){} });
      } catch(e){}
    },

    startMusic: function (index) {
      if (!this.unlocked || !this.ctx) return false;
      this.stopMusic();
      const ctx = this.ctx;
      const tracks = global.XMB_DATA.tracks;
      const track = tracks[index % tracks.length];
      const now = this._now();
      const notes = [];
      this.musicBus.gain.cancelScheduledValues(now);
      this.musicBus.gain.setValueAtTime(0.0001, now);
      this.musicBus.gain.exponentialRampToValueAtTime(0.38, now + 1.2);
      for (let v=0; v<3; v++) {
        const o = ctx.createOscillator();
        o.type = v===0 ? 'sine' : 'triangle';
        o.frequency.value = track.root * (v===2 ? 2 : 1);
        o.detune.value = (v-1) * 6;
        const g = ctx.createGain(); g.gain.value = v===0 ? 0.14 : 0.06;
        o.connect(g); g.connect(this.musicBus); o.start(now); notes.push(o);
      }
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07 + index*0.01;
      const lg = ctx.createGain(); lg.gain.value = 220; lfo.connect(lg); lg.connect(this.musicFilter.frequency); lfo.start(now); notes.push(lfo);
      const semitone = (base,s) => base * Math.pow(2, s/12);
      let step = 0;
      const stepNotes = () => {
        if (!this.music) return;
        const t = this._now();
        const shift = track.chords[step % track.chords.length];
        notes.slice(0,3).forEach((o,i) => {
          const f = semitone(track.root * (i===2?2:1), shift + (i===1?7:0));
          try { o.frequency.cancelScheduledValues(t); o.frequency.setValueAtTime(Math.max(30,o.frequency.value), t); o.frequency.exponentialRampToValueAtTime(f, t+1.4); } catch(e){}
        });
        this._tone({ freq: semitone(track.root, shift+12), type:'sine', dur:1.6, gain:0.02, attack:0.22, bus:this.musicBus, at:t+0.1 });
        step++;
      };
      stepNotes();
      const timer = setInterval(stepNotes, (60/track.bpm)*4*1000);
      this.music = { index:index % tracks.length, nodes, timer, track };
      return true;
    },

    musicState: function () {
      return this.music ? { playing:true, index:this.music.index, track:this.music.track } : { playing:false, index:0, track:null };
    }
  };

  global.XMBAudio = Audio;
})(window);
