const FLOOR_DB = -75;
const CEIL_DB = -8;

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.streams = { pink: null, blue: null };
    this.sources = { pink: null, blue: null };
    this.analysers = { pink: null, blue: null };
    this.buffers = { pink: null, blue: null };
    this.rawLevels = { pink: 0, blue: 0 };
    this.lastDb = { pink: FLOOR_DB, blue: FLOOR_DB };
    this.outputDeviceId = 'default';
    this.masterGain = null;
  }

  async ensureContext() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.8;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  async listDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) {
      return { inputs: [], outputs: [], supported: false };
    }
    const devices = await navigator.mediaDevices.enumerateDevices();
    const inputs = devices
      .filter((d) => d.kind === 'audioinput')
      .map((d, i) => ({ id: d.deviceId, label: d.label || `Микрофон ${i + 1}` }));
    const outputs = devices
      .filter((d) => d.kind === 'audiooutput')
      .map((d, i) => ({ id: d.deviceId, label: d.label || `Устройство вывода ${i + 1}` }));
    return { inputs, outputs, supported: true };
  }

  async connectMic(player, deviceId) {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Браузер не даёт доступ к микрофонам. Откройте игру по HTTPS.');
    }
    const ctx = await this.ensureContext();

    const audioConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
    };
    if (deviceId && deviceId !== 'default') {
      audioConstraints.deviceId = { exact: deviceId };
    }

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
    } catch (err) {
      if (deviceId && deviceId !== 'default' && (err.name === 'OverconstrainedError' || err.name === 'NotFoundError')) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      } else {
        throw err;
      }
    }

    this.disconnectMic(player);
    this.streams[player] = stream;
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.2;
    source.connect(analyser);
    this.sources[player] = source;
    this.analysers[player] = analyser;
    this.buffers[player] = new Float32Array(analyser.fftSize);
    return stream;
  }

  disconnectMic(player) {
    if (this.sources[player]) {
      try { this.sources[player].disconnect(); } catch { /* уже отключён */ }
      this.sources[player] = null;
    }
    if (this.streams[player]) {
      this.streams[player].getTracks().forEach((t) => t.stop());
      this.streams[player] = null;
    }
    this.analysers[player] = null;
    this.rawLevels[player] = 0;
    this.lastDb[player] = FLOOR_DB;
  }

  async stopAll() {
    this.disconnectMic('pink');
    this.disconnectMic('blue');
    if (this.ctx) {
      try { await this.ctx.close(); } catch { /* контекст уже закрыт */ }
      this.ctx = null;
      this.masterGain = null;
    }
  }

  readDb(player) {
    const analyser = this.analysers[player];
    const buf = this.buffers[player];
    if (!analyser || !buf) return FLOOR_DB;
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length);
    const db = rms > 0.000001 ? 20 * Math.log10(rms) : FLOOR_DB;
    const clamped = Math.max(FLOOR_DB, Math.min(-0.5, db));
    this.lastDb[player] = clamped;
    return clamped;
  }

  levelFor(player, gain, floorDb) {
    const db = this.readDb(player);
    const adjusted = db + 20 * Math.log10(Math.max(0.1, gain));
    return Math.max(0, Math.min(1, (adjusted - floorDb) / (CEIL_DB - floorDb)));
  }

  async setOutputDevice(deviceId) {
    this.outputDeviceId = deviceId || 'default';
    const ctx = await this.ensureContext();
    if (typeof ctx.setSinkId === 'function') {
      try {
        await ctx.setSinkId(this.outputDeviceId === 'default' ? '' : this.outputDeviceId);
        return { ok: true, supported: true };
      } catch (err) {
        return { ok: false, supported: true, error: err.message };
      }
    }
    return { ok: false, supported: false };
  }

  noise(duration, volume, filterFreq) {
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const frames = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start();
  }

  tone(freq, duration, volume, type = 'sine', endFreq = null, delay = 0) {
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain).connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  playHit(power = 0.5) {
    if (!this.ctx) return;
    const p = Math.max(0.15, Math.min(1, power));
    this.noise(0.16 + p * 0.12, 0.18 + p * 0.28, 500 + p * 900);
    this.tone(120 - p * 30, 0.22 + p * 0.1, 0.32 + p * 0.25, 'sine', 42);
    if (p > 0.7) this.tone(190, 0.12, 0.1, 'square', 90);
  }

  playPush(power = 0.5) {
    if (!this.ctx) return;
    const p = Math.max(0.15, Math.min(1, power));
    this.noise(0.10 + p * 0.06, 0.06 + p * 0.08, 320 + p * 250);
    this.tone(82 - p * 12, 0.14 + p * 0.05, 0.10 + p * 0.10, 'sine', 48);
  }

  playDing() {
    this.tone(880, 0.55, 0.2, 'sine', 870);
    this.tone(1320, 0.6, 0.12, 'sine', 1310, 0.02);
  }

  playRoundEnd(winner = true) {
    if (winner) {
      [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.32, 0.16, 'triangle', null, i * 0.11));
    } else {
      this.tone(392, 0.3, 0.15, 'triangle');
      this.tone(294, 0.45, 0.15, 'triangle', null, 0.2);
    }
  }

  playBell() {
    this.tone(1568, 0.8, 0.18, 'sine', 1560);
    this.tone(2093, 0.7, 0.08, 'sine', 2090, 0.01);
  }

  playSwoosh() {
    this.noise(0.12, 0.06, 1800);
  }
}

export function explainMediaError(err) {
  if (!err) return 'Не удалось получить доступ к микрофону.';
  if (err.name === 'NotAllowedError') return 'Доступ к микрофону запрещён. Разрешите его в адресной строке браузера.';
  if (err.name === 'NotFoundError' || err.name === 'OverconstrainedError') return 'Микрофон не найден. Подключите его к аудиокарте и обновите список.';
  if (err.name === 'NotReadableError') return 'Микрофон занят другой программой или устройством.';
  if (err.name === 'SecurityError') return 'Нужен защищённый адрес (HTTPS) либо localhost.';
  return err.message || 'Ошибка доступа к микрофону.';
}
