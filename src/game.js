import { AudioEngine, explainMediaError } from './audio.js';
import { Renderer, W, RING_R, ROUND_TIME, COLORS, worldToScreen } from './render.js';

const STORAGE_KEY = 'sumo-pups-audio-v1';
const PUSH_ACCEL = 560;
const FRICTION = 4.8;
const MAX_SPEED = 110;
const GRAPPLE_DIST = 150;
const MIN_DIST = 98;
const RINGOUT_DIST = RING_R + 12;
const DEMO_BURST_MS = 700;
const TAU = Math.PI * 2;

const DEFAULT_SETTINGS = {
  pink: { deviceId: 'default', gain: 1.4, floor: -52 },
  blue: { deviceId: 'default', gain: 1.4, floor: -52 },
  output: 'default',
  demo: false,
};

const $ = (id) => document.getElementById(id);

const ui = {
  title: $('title-screen'),
  settings: $('settings-screen'),
  result: $('result-screen'),
  hud: document.querySelector('.hud'),
  announce: $('announce'),
  hint: $('hint'),
  gear: $('btn-gear'),
  meterPink: $('meter-pink'),
  meterBlue: $('meter-blue'),
  ghostPink: $('ghost-pink'),
  ghostBlue: $('ghost-blue'),
  timer: $('round-timer'),
  roundLabel: $('round-label'),
  pipsPink: $('pips-pink'),
  pipsBlue: $('pips-blue'),
  settingsMeterPink: $('settings-meter-pink'),
  settingsMeterBlue: $('settings-meter-blue'),
  inputPink: $('input-pink'),
  inputBlue: $('input-blue'),
  gainPink: $('gain-pink'),
  gainBlue: $('gain-blue'),
  floorPink: $('floor-pink'),
  floorBlue: $('floor-blue'),
  gainPinkVal: $('gain-pink-val'),
  gainBlueVal: $('gain-blue-val'),
  floorPinkVal: $('floor-pink-val'),
  floorBlueVal: $('floor-blue-val'),
  output: $('output-device'),
  demo: $('demo-mode'),
  status: $('settings-status'),
  resultTitle: $('result-title'),
  resultSub: $('result-sub'),
  resultScore: $('result-score'),
  resultNext: $('btn-result-next'),
  startBtn: $('btn-start'),
};

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function rand(a, b) { return a + Math.random() * (b - a); }
function other(id) { return id === 'pink' ? 'blue' : 'pink'; }

function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      pink: { ...DEFAULT_SETTINGS.pink, ...(raw.pink || {}) },
      blue: { ...DEFAULT_SETTINGS.blue, ...(raw.blue || {}) },
      output: raw.output || 'default',
      demo: Boolean(raw.demo),
    };
  } catch {
    return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  }
}

let settings = loadSettings();
const audio = new AudioEngine();
const renderer = new Renderer($('game'));

const players = {
  pink: makePlayer('pink', -100, 14),
  blue: makePlayer('blue', 100, -14),
};

const particles = [];
const popups = [];
const keysDown = new Set();
const demoUntil = { pink: 0, blue: 0 };

const game = {
  state: 'title',
  paused: false,
  round: 1,
  scores: { pink: 0, blue: 0 },
  time: ROUND_TIME,
  stateTime: 0,
  countdownStep: '',
  winner: null,
  reason: null,
  matchOver: false,
  matchWinner: null,
  slowmo: 1,
  shake: 0,
  flash: 0,
  emitTimer: 0,
  popupCooldown: 0,
  hitSoundCooldown: 0,
  announceTimer: null,
  announceHideAt: 0,
  resultShown: false,
  outputNotice: '',
};

let globalTime = 0;
let lastTs = performance.now();
let statusTimer = null;

function makePlayer(id, x, y) {
  return {
    id, x, y, vx: 0, vy: 0, z: 0, vz: 0, rot: 0, rotVel: 0,
    level: 0, ghost: 0, db: 50, hurt: 0,
    out: false, celebrate: false, emitDust: 0, callout: null, prevLevel: 0,
  };
}

function resetPlayers() {
  const starts = { pink: [-100, 14], blue: [100, -14] };
  for (const id of ['pink', 'blue']) {
    const p = players[id];
    const [x, y] = starts[id];
    Object.assign(p, {
      x, y, vx: 0, vy: 0, z: 0, vz: 0, rot: 0, rotVel: 0,
      level: 0, ghost: 0, db: 50, hurt: 0,
      out: false, celebrate: false, emitDust: 0, callout: null, prevLevel: 0,
    });
  }
}

// ---------- HUD и объявления ----------

function updateHud() {
  const pink = players.pink;
  const blue = players.blue;
  ui.meterPink.style.width = `${Math.round(pink.level * 100)}%`;
  ui.meterBlue.style.width = `${Math.round(blue.level * 100)}%`;
  ui.ghostPink.style.width = `${Math.round(pink.ghost * 100)}%`;
  ui.ghostBlue.style.width = `${Math.round(blue.ghost * 100)}%`;

  ui.roundLabel.textContent = `РАУНД ${game.round}`;
  let timer = ROUND_TIME;
  if (game.state === 'playing') timer = Math.ceil(game.time);
  else if (game.state === 'roundEnd' || game.state === 'result') timer = 0;
  ui.timer.textContent = String(Math.max(0, timer)).padStart(2, '0');

  for (const id of ['pink', 'blue']) {
    const pips = (id === 'pink' ? ui.pipsPink : ui.pipsBlue).children;
    for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('won', i < game.scores[id]);
    for (let i = 0; i < 3; i++) {
      const el = document.querySelector(`[data-pip="${id}-${i}"]`);
      if (el) el.classList.toggle('won', i < game.scores[id]);
    }
  }
}

function showAnnounce(text, { color = '#fff', duration = 0.9, big = true } = {}) {
  clearTimeout(game.announceTimer);
  ui.announce.textContent = text;
  ui.announce.style.color = color;
  ui.announce.style.textShadow = `0 0 28px ${color}, 0 10px 30px rgba(0,0,0,.65), 0 3px 0 rgba(0,0,0,.55)`;
  ui.announce.classList.remove('show', 'big');
  void ui.announce.offsetWidth;
  ui.announce.classList.add('show');
  if (big) ui.announce.classList.add('big');
  game.announceHideAt = duration > 0 ? performance.now() + duration * 1000 : 0;
  if (duration > 0) {
    game.announceTimer = setTimeout(() => ui.announce.classList.remove('show', 'big'), duration * 1000);
  }
}

function hideAnnounceIfDue(now) {
  if (game.announceHideAt && now >= game.announceHideAt) {
    game.announceHideAt = 0;
    ui.announce.classList.remove('show', 'big');
  }
}

function updateHint() {
  if (game.state === 'title') { ui.hint.textContent = ''; return; }
  let text = settings.demo
    ? 'Демо-режим: удерживайте Q — ревёт Розовый, P — ревёт Голубой'
    : 'Кричите в свой микрофон громче соперника — пупс толкает его к краю ринга';
  if (game.outputNotice) text += ` · ${game.outputNotice}`;
  ui.hint.textContent = text;
}

function setGearVisible(visible) {
  ui.gear.classList.toggle('visible', visible);
}

// ---------- Настройки аудио ----------

function readControls() {
  return {
    pink: { deviceId: ui.inputPink.value || 'default', gain: parseFloat(ui.gainPink.value), floor: parseFloat(ui.floorPink.value) },
    blue: { deviceId: ui.inputBlue.value || 'default', gain: parseFloat(ui.gainBlue.value), floor: parseFloat(ui.floorBlue.value) },
    output: ui.output.value || 'default',
    demo: ui.demo.checked,
  };
}

function syncControlsFromSettings() {
  ui.gainPink.value = settings.pink.gain;
  ui.gainBlue.value = settings.blue.gain;
  ui.floorPink.value = settings.pink.floor;
  ui.floorBlue.value = settings.blue.floor;
  ui.demo.checked = settings.demo;
  updateSliderLabels();
}

function updateSliderLabels() {
  ui.gainPinkVal.textContent = Number(ui.gainPink.value).toFixed(1);
  ui.gainBlueVal.textContent = Number(ui.gainBlue.value).toFixed(1);
  ui.floorPinkVal.textContent = ui.floorPink.value;
  ui.floorBlueVal.textContent = ui.floorBlue.value;
}

function setStatus(text) {
  ui.status.textContent = text;
}

function flashStatus(text) {
  setStatus(text);
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { if (ui.settings.classList.contains('visible')) setStatus(''); }, 5000);
}

function fillSelect(select, devices, selectedId, defaultLabel, emptyLabel) {
  select.innerHTML = '';
  const def = document.createElement('option');
  def.value = 'default';
  def.textContent = defaultLabel;
  select.appendChild(def);
  const seen = new Set();
  for (const d of devices) {
    if (!d.id || d.id === 'default' || seen.has(d.id)) continue;
    seen.add(d.id);
    const opt = document.createElement('option');
    opt.value = d.id;
    opt.textContent = d.label;
    select.appendChild(opt);
  }
  if (seen.has(selectedId)) select.value = selectedId;
  else select.value = 'default';
  if (devices.length === 0) {
    const none = document.createElement('option');
    none.value = '';
    none.textContent = emptyLabel;
    none.disabled = true;
    select.appendChild(none);
  }
}

async function refreshDevices(showSummary = true) {
  const { inputs, outputs, supported } = await audio.listDevices();
  fillSelect(ui.inputPink, inputs, settings.pink.deviceId, 'Микрофон по умолчанию (система)', 'Входы не найдены');
  fillSelect(ui.inputBlue, inputs, settings.blue.deviceId, 'Микрофон по умолчанию (система)', 'Входы не найдены');
  fillSelect(ui.output, outputs, settings.output, 'Динамики по умолчанию (система)', 'Выходы не найдены');

  if (!supported) {
    setStatus('Браузер не поддерживает перечисление аудиоустройств.');
    return { inputs, outputs, supported };
  }
  if (showSummary) {
    const namesHidden = inputs.every((d) => d.label.startsWith('Микрофон ')) && inputs.length > 0;
    let msg = `Найдено входов: ${inputs.length}, выходов: ${outputs.length}.`;
    if (namesHidden) msg += ' Чтобы увидеть названия, нажмите «Проверить микрофоны» и разрешите доступ.';
    setStatus(msg);
  }
  return { inputs, outputs, supported };
}

async function openSettings(message = '') {
  ui.settings.classList.add('visible');
  ui.title.classList.remove('visible');
  ui.result.classList.remove('visible');
  game.paused = true;
  setGearVisible(false);
  syncControlsFromSettings();
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    setStatus('Для доступа к микрофонам нужен HTTPS-адрес.');
  } else if (message) {
    setStatus(message);
  } else {
    setStatus('Нажмите «Проверить микрофоны», чтобы разрешить доступ и увидеть уровни.');
  }
  await refreshDevices(false);
  if (message) setStatus(message);
}

function closeSettings() {
  ui.settings.classList.remove('visible');
  game.paused = false;
  ui.settingsMeterPink.style.width = '0%';
  ui.settingsMeterBlue.style.width = '0%';
  if (game.state === 'title') ui.title.classList.add('visible');
  if (game.state === 'result') ui.result.classList.add('visible');
  setGearVisible(game.state !== 'title' && game.state !== 'result');
  updateHint();
}

async function connectPlayer(id, deviceId) {
  await audio.connectMic(id, deviceId);
  audio.connectedDevice = audio.connectedDevice || {};
  audio.connectedDevice[id] = deviceId;
}

async function testMics() {
  settings = readControls();
  const draft = settings;
  setStatus('Запрашиваю доступ к микрофонам…');
  const errors = [];
  for (const id of ['pink', 'blue']) {
    try {
      await connectPlayer(id, draft[id].deviceId);
    } catch (err) {
      errors.push(`${id === 'pink' ? 'Розовый' : 'Голубой'}: ${explainMediaError(err)}`);
    }
  }
  await refreshDevices(false);
  // После разрешения возвращаем выбранные устройства в списки
  if (Array.from(ui.inputPink.options).some((o) => o.value === draft.pink.deviceId)) ui.inputPink.value = draft.pink.deviceId;
  if (Array.from(ui.inputBlue.options).some((o) => o.value === draft.blue.deviceId)) ui.inputBlue.value = draft.blue.deviceId;

  if (errors.length) {
    setStatus(errors.join(' '));
  } else if (!draft.demo && draft.pink.deviceId !== 'default' && draft.pink.deviceId === draft.blue.deviceId) {
    setStatus('Микрофоны подключены, но оба пупса слушают один и тот же вход. Выберите разные микрофоны.');
  } else {
    setStatus('Микрофоны подключены! Говорите громче — полоски должны двигаться. Затем нажмите «Сохранить и закрыть».');
  }
}

function updateSettingsMeters() {
  if (!ui.settings.classList.contains('visible')) return;
  const c = readControls();
  for (const id of ['pink', 'blue']) {
    const lvl = audio.analysers[id] ? audio.levelFor(id, c[id].gain, c[id].floor) : 0;
    (id === 'pink' ? ui.settingsMeterPink : ui.settingsMeterBlue).style.width = `${Math.round(lvl * 100)}%`;
  }
}

async function saveSettings() {
  settings = readControls();
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch { /* приватный режим */ }
  game.outputNotice = '';
  if (audio.ctx) {
    const res = await audio.setOutputDevice(settings.output);
    if (settings.output !== 'default' && res.supported && !res.ok) {
      game.outputNotice = 'не удалось переключить вывод звука';
    } else if (settings.output !== 'default' && !res.supported) {
      game.outputNotice = 'выбор вывода звука не поддерживается браузером';
    }
  }
  closeSettings();
  updateHud();
}

// ---------- Частицы и эффекты ----------

function spawnDust(x, y, color = '#ffe2c2', count = 1, dir = 0) {
  for (let i = 0; i < count; i++) {
    const life = rand(0.45, 0.9);
    particles.push({
      type: 'dust', x: x + rand(-22, 22), y: y + rand(-8, 8),
      vx: rand(-45, 45) + dir * rand(20, 70), vy: rand(-55, -12),
      life, maxLife: life, size: rand(10, 24), color, gravity: -10,
    });
  }
}

function spawnStars(x, y, color = '#ffe27a', count = 8) {
  for (let i = 0; i < count; i++) {
    const a = rand(0, TAU);
    const sp = rand(140, 520);
    const life = rand(0.35, 0.75);
    particles.push({
      type: 'star', x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
      life, maxLife: life, size: rand(6, 14), color: Math.random() < 0.35 ? '#fff' : color,
      rot: rand(0, TAU), vr: rand(-9, 9), gravity: 640, points: Math.random() < 0.5 ? 4 : 5,
    });
  }
}

function spawnRing(x, y, color = 'rgba(255,255,255,.9)') {
  particles.push({ type: 'ring', x, y, vx: 0, vy: 0, life: 0.45, maxLife: 0.45, size: 42, color, gravity: 0 });
}

function spawnSparks(x, y, color, count = 4, away = 0) {
  for (let i = 0; i < count; i++) {
    const a = away + rand(-0.8, 0.8);
    const sp = rand(240, 520);
    const life = rand(0.18, 0.34);
    particles.push({
      type: 'spark', x: x + rand(-18, 18), y: y + rand(-18, 18),
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life, maxLife: life, size: rand(4, 8), color, gravity: 0,
    });
  }
}

function spawnConfetti(count = 160) {
  const colors = ['#ff5fa2', '#4fb3ff', '#ffd24a', '#fff4e6', '#ff8a3d', '#8be08b'];
  for (let i = 0; i < count; i++) {
    const life = rand(2.2, 4.2);
    particles.push({
      type: 'confetti', x: rand(0, W), y: rand(-140, -10),
      vx: rand(-90, 90), vy: rand(130, 300),
      life, maxLife: life, size: rand(4, 9), color: colors[Math.floor(Math.random() * colors.length)],
      rot: rand(0, TAU), vr: rand(-7, 7), gravity: 80, sway: rand(0, TAU),
    });
  }
}

function addPopup(text, x, y, color = '#fff', size = 54) {
  const life = 0.72;
  popups.push({ text, x, y, color, size, life, maxLife: life, vy: -62, rot: rand(-0.13, 0.13), scale0: rand(0.85, 1.05) });
}

function setCallout(p, text, color) {
  const [sx, sy] = worldToScreen(p.x, p.y);
  p.callout = {
    text, color, size: 34, life: 0.7, maxLife: 0.7,
    x: sx + (p.id === 'pink' ? -96 : 96), y: sy - 206,
  };
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    if (p.type === 'ring') continue;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.gravity) p.vy += p.gravity * dt;
    if (p.type === 'dust') {
      p.vx *= Math.exp(-2.6 * dt);
      p.vy *= Math.exp(-1.6 * dt);
    } else if (p.type === 'confetti') {
      p.vx += Math.sin(globalTime * 3 + p.sway) * 40 * dt;
      p.vx *= Math.exp(-0.7 * dt);
      if (p.vy > 170) p.vy = 170;
      p.rot += p.vr * dt;
    } else if (p.vr) {
      p.rot += p.vr * dt;
    }
  }
  for (let i = popups.length - 1; i >= 0; i--) {
    const p = popups[i];
    p.life -= dt;
    p.y += p.vy * dt;
    p.vy *= Math.exp(-1.5 * dt);
    if (p.life <= 0) popups.splice(i, 1);
  }
  for (const id of ['pink', 'blue']) {
    const c = players[id].callout;
    if (c) {
      c.life -= dt;
      if (c.life <= 0) players[id].callout = null;
    }
  }
}

// ---------- Ввод громкости ----------

function readInputLevel(id, now) {
  if (game.state !== 'playing') return 0;
  if (settings.demo) {
    const code = id === 'pink' ? 'KeyQ' : 'KeyP';
    const active = keysDown.has(code) || demoUntil[id] > now;
    if (!active) return 0;
    return clamp(0.9 + 0.07 * Math.sin(globalTime * 38), 0, 1);
  }
  if (!audio.analysers[id]) return 0;
  const cfg = settings[id];
  return audio.levelFor(id, cfg.gain, cfg.floor);
}

function computeDb(id, level) {
  if (settings.demo) return 56 + level * 50;
  const cfg = settings[id];
  const gainDb = 20 * Math.log10(Math.max(0.1, cfg.gain));
  return clamp(28 + Math.max(0, audio.lastDb[id] + 70 + gainDb) * 1.2, 30, 130);
}

function updateLevels(dt, now, active) {
  for (const id of ['pink', 'blue']) {
    const p = players[id];
    p.prevLevel = p.level;
    const target = active ? readInputLevel(id, now) : 0;
    const k = target > p.level ? 1 - Math.exp(-18 * dt) : 1 - Math.exp(-7 * dt);
    p.level += (target - p.level) * k;
    if (p.level < 0.002) p.level = 0;
    p.ghost = Math.max(p.level, p.ghost - dt * 0.3);
    p.db = computeDb(id, p.level);
    if (!active) p.hurt += (0 - p.hurt) * (1 - Math.exp(-6 * dt));
  }
}

// ---------- Раунды ----------

function hideOverlays() {
  ui.title.classList.remove('visible');
  ui.settings.classList.remove('visible');
  ui.result.classList.remove('visible');
}

function startRound() {
  resetPlayers();
  popups.length = 0;
  game.state = 'countdown';
  game.stateTime = 0;
  game.countdownStep = '';
  game.winner = null;
  game.reason = null;
  game.time = ROUND_TIME;
  game.slowmo = 1;
  game.resultShown = false;
  game.matchOver = false;
  game.matchWinner = null;
  game.emitTimer = 0;
  game.popupCooldown = 0;
  game.hitSoundCooldown = 0;
  game.shake = 0;
  game.flash = 0;
  game.paused = false;
  ui.hud.style.opacity = '1';
  hideOverlays();
  setGearVisible(true);
  updateHint();
  updateHud();
}

async function startMatch() {
  ui.startBtn.disabled = true;
  const oldLabel = ui.startBtn.textContent;
  ui.startBtn.textContent = settings.demo ? 'Начинаем…' : 'Подключаю микрофоны…';
  try {
    await audio.ensureContext();
    if (settings.output !== 'default') {
      const res = await audio.setOutputDevice(settings.output);
      game.outputNotice = res.ok || !res.supported ? '' : 'не удалось переключить вывод звука';
    }
    if (!settings.demo) {
      const errors = [];
      for (const id of ['pink', 'blue']) {
        const cfg = settings[id];
        const needConnect = !audio.analysers[id] || (audio.connectedDevice && audio.connectedDevice[id] !== cfg.deviceId);
        if (needConnect) {
          try { await connectPlayer(id, cfg.deviceId); }
          catch (err) { errors.push(`${id === 'pink' ? 'Розовый' : 'Голубой'}: ${explainMediaError(err)}`); }
        }
      }
      if (errors.length) {
        ui.settings.classList.add('visible');
        await openSettings(`Не удалось начать бой. ${errors.join(' ')} Включите демо-режим или проверьте микрофоны.`);
        return;
      }
    } else if (!audio.ctx) {
      await audio.ensureContext();
    }
    game.scores = { pink: 0, blue: 0 };
    game.round = 1;
    startRound();
  } finally {
    ui.startBtn.disabled = false;
    ui.startBtn.textContent = oldLabel;
  }
}

function endRound(winner, reason) {
  if (game.state !== 'playing') return;
  game.state = 'roundEnd';
  game.stateTime = 0;
  game.winner = winner;
  game.reason = reason;
  game.slowmo = 0.28;
  game.resultShown = false;
  game.paused = false;

  if (winner) game.scores[winner] += 1;

  if (reason === 'ringout' && winner) {
    const loser = other(winner);
    const lp = players[loser];
    lp.out = true;
    lp.z = 0;
    lp.vz = 280;
    lp.vx = lp.vx * 0.5 + (lp.x >= 0 ? 1 : -1) * 85;
    lp.vy *= 0.4;
    lp.rotVel = (lp.x >= 0 ? 1 : -1) * 3.3;
    const [sx, sy] = worldToScreen(lp.x, lp.y);
    spawnStars(sx, sy - 85, COLORS[winner].main, 18);
    spawnStars(sx, sy - 85, '#ffd24a', 10);
    spawnRing(sx, sy, `rgba(${COLORS[winner].glow},.95)`);
    spawnDust(sx, sy + 10, '#ffe2c2', 14);
    game.shake = 14;
    game.flash = 0.4;
    audio.playHit(1);
    showAnnounce('РИНГ-АУТ!', { color: COLORS[winner].main, duration: 1.7, big: true });
  } else if (reason === 'time') {
    game.shake = 4;
    game.flash = 0.12;
    showAnnounce('ВРЕМЯ!', { color: '#ffd24a', duration: 1.25, big: true });
  }
  updateHud();
}

function updateCountdown(dt, now) {
  updateLevels(dt, now, false);
  const t = game.stateTime;
  const steps = [
    { until: 0.72, key: 'round', text: `РАУНД ${game.round}`, color: '#ffd24a' },
    { until: 1.48, key: '3', text: '3', color: '#fff' },
    { until: 2.24, key: '2', text: '2', color: '#fff' },
    { until: 3.0, key: '1', text: '1', color: '#fff' },
  ];
  const step = steps.find((s) => t < s.until);
  if (step && step.key !== game.countdownStep) {
    game.countdownStep = step.key;
    showAnnounce(step.text, { color: step.color, duration: 0, big: true });
    if (step.key !== 'round') audio.tone(step.key === '1' ? 880 : 660, 0.14, 0.16, 'triangle');
    else audio.playDing();
  }
  if (t >= 3.0) {
    game.state = 'playing';
    game.stateTime = 0;
    game.time = ROUND_TIME + 0.001;
    game.countdownStep = '';
    showAnnounce('КРИЧИ!', { color: '#ffd24a', duration: 1.0, big: true });
    audio.playBell();
    game.flash = 0.12;
    for (const id of ['pink', 'blue']) {
      const [sx, sy] = worldToScreen(players[id].x, players[id].y);
      spawnRing(sx, sy, `rgba(${COLORS[id].glow},.85)`);
      spawnDust(sx, sy + 12, '#ffe2c2', 8);
    }
  }
  updateHud();
}

function updatePlaying(dt, now) {
  const a = players.pink;
  const b = players.blue;
  updateLevels(dt, now, true);

  // Цели «меня сносит» для анимации
  for (const p of [a, b]) {
    const o = p === a ? b : a;
    const target = o.level > 0.4 ? clamp((o.level - p.level * 0.35) / 0.75, 0, 1) : 0;
    p.hurt += (target - p.hurt) * (1 - Math.exp(-8 * dt));
  }

  // Борьба от децибел: пупсы упираются ладонями, и пара медленно скользит к краю того,
  // кто кричит тише. Сила упора равна разнице громкости; при равном крике пара стоит.
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  let dist = Math.hypot(dx, dy) || 1;
  const nx = dx / dist;
  const ny = dy / dist;
  const diff = a.level - b.level;
  let pushDir = 0;
  let pushPower = 0;
  if (diff > 0.02) {
    pushDir = 1;
    pushPower = Math.min(1, diff * 1.45);
  } else if (diff < -0.02) {
    pushDir = -1;
    pushPower = Math.min(1, -diff * 1.45);
  }
  if (pushDir !== 0) {
    const ax = nx * pushDir * pushPower * PUSH_ACCEL * dt;
    const ay = ny * pushDir * pushPower * PUSH_ACCEL * dt;
    a.vx += ax; a.vy += ay;
    b.vx += ax; b.vy += ay;
  }

  const damp = Math.exp(-FRICTION * dt);
  a.vx *= damp; a.vy *= damp;
  b.vx *= damp; b.vy *= damp;
  // Пара скользит вместе, как единое целое: ладони не разрывают контакт
  let mx = (a.vx + b.vx) / 2;
  let my = (a.vy + b.vy) / 2;
  const msp = Math.hypot(mx, my);
  if (msp > MAX_SPEED) { mx = (mx / msp) * MAX_SPEED; my = (my / msp) * MAX_SPEED; }
  // Пока пупсы не сошлись вплотную — спокойно подходят друг к другу
  const close = dist > GRAPPLE_DIST ? Math.min(60, (dist - GRAPPLE_DIST) * 4) : 0;
  a.vx = mx; a.vy = my;
  b.vx = mx; b.vy = my;
  a.x += (mx + nx * close) * dt;
  a.y += (my + ny * close) * dt;
  b.x += (mx - nx * close) * dt;
  b.y += (my - ny * close) * dt;

  // Не даём пупсам пройти друг сквозь друга
  dx = b.x - a.x;
  dy = b.y - a.y;
  dist = Math.hypot(dx, dy) || 1;
  if (dist < MIN_DIST) {
    const n2x = dx / dist;
    const n2y = dy / dist;
    const overlap = (MIN_DIST - dist) / 2;
    a.x -= n2x * overlap; a.y -= n2y * overlap;
    b.x += n2x * overlap; b.y += n2y * overlap;
    const vn = (b.vx - a.vx) * n2x + (b.vy - a.vy) * n2y;
    if (vn < 0) {
      const j = -vn / 2;
      a.vx -= n2x * j; a.vy -= n2y * j;
      b.vx += n2x * j; b.vy += n2y * j;
    }
    dist = MIN_DIST;
  }

  // Эффекты упора ладонями
  const contact = dist < 240;
  const maxLvl = Math.max(a.level, b.level);
  const strong = a.level >= b.level ? a : b;
  const strongC = COLORS[strong.id];
  game.popupCooldown = Math.max(0, game.popupCooldown - dt);
  game.hitSoundCooldown = Math.max(0, game.hitSoundCooldown - dt);
  game.emitTimer -= dt;

  if (contact && maxLvl > 0.5) {
    game.shake = Math.max(game.shake, maxLvl * 2.0);
    if (game.emitTimer <= 0) {
      game.emitTimer = 0.14;
      const [mx, my] = worldToScreen((a.x + b.x) / 2, (a.y + b.y) / 2);
      spawnDust(mx + rand(-26, 26), my + rand(0, 18), '#ffe2c2', 1);
      if (maxLvl > 0.8) spawnSparks(mx, my - 65, strongC.main, 1, strong.id === 'pink' ? 0 : Math.PI);
    }
    if (maxLvl > 0.8 && game.popupCooldown <= 0) {
      game.popupCooldown = 0.62;
      const words = ['ДАВИ!', 'ЖМИ!', 'ТОЛКАЙ!', 'СИЛЬНЕЕ!', 'ВПЕРЁД!'];
      const [mx, my] = worldToScreen((a.x + b.x) / 2, (a.y + b.y) / 2);
      addPopup(words[Math.floor(Math.random() * words.length)], mx + rand(-50, 50), my - 120 + rand(-20, 20), strongC.main, 46);
      game.flash = Math.max(game.flash, 0.08);
      spawnRing(mx, my - 40, `rgba(${strongC.glow},.85)`);
      spawnStars(mx, my - 65, strongC.main, 6);
    }
    if (maxLvl > 0.6 && game.hitSoundCooldown <= 0) {
      game.hitSoundCooldown = 0.34;
      audio.playPush(maxLvl);
    }
  }

  // Пыль из-под ног и «крик» при рывке
  for (const p of [a, b]) {
    const o = p === a ? b : a;
    const dir = o.x >= p.x ? 1 : -1;
    if (p.level > 0.58) {
      p.emitDust -= dt;
      if (p.emitDust <= 0) {
        p.emitDust = 0.13;
        const [sx, sy] = worldToScreen(p.x, p.y);
        spawnDust(sx - dir * 34, sy + 10, '#ffe2c2', 1, -dir);
        if (p.level > 0.82) spawnSparks(sx - dir * 20, sy - 70, COLORS[p.id].main, 2, dir > 0 ? Math.PI : 0);
      }
    } else {
      p.emitDust = 0;
    }
    if (p.prevLevel < 0.82 && p.level >= 0.82) {
      audio.playSwoosh();
      const calls = ['ОРЁТ!', 'СИЛЬНЕЕ!', 'ДАВИ!', 'ЖМИ!'];
      setCallout(p, calls[Math.floor(Math.random() * calls.length)], COLORS[p.id].light);
      const [sx, sy] = worldToScreen(p.x, p.y);
      spawnRing(sx, sy, `rgba(${COLORS[p.id].glow},.9)`);
    }
  }

  // Таймер
  game.time -= dt;
  if (game.time <= 0) {
    game.time = 0;
    const dP = Math.hypot(a.x, a.y);
    const dB = Math.hypot(b.x, b.y);
    if (Math.abs(dP - dB) <= 5) endRound(null, 'time');
    else endRound(dP < dB ? 'pink' : 'blue', 'time');
    return;
  }

  // Риг-аут
  const dP = Math.hypot(a.x, a.y);
  const dB = Math.hypot(b.x, b.y);
  if (dP > RINGOUT_DIST || dB > RINGOUT_DIST) {
    let loser;
    if (dP > RINGOUT_DIST && dB > RINGOUT_DIST) loser = dP > dB ? 'pink' : 'blue';
    else loser = dP > RINGOUT_DIST ? 'pink' : 'blue';
    endRound(other(loser), 'ringout');
  }
}

function updateRoundEnd(dt, now) {
  updateLevels(dt, now, false);
  game.slowmo = Math.min(1, game.slowmo + dt * 0.52);
  const vdt = dt * game.slowmo;

  if (game.reason === 'ringout' && game.winner) {
    const lp = players[other(game.winner)];
    if (lp.out) {
      lp.vz += 260 * vdt;
      lp.z += lp.vz * vdt;
      lp.rot += lp.rotVel * vdt;
      lp.x += lp.vx * vdt;
      lp.y += lp.vy * vdt;
    }
  }
  for (const p of [players.pink, players.blue]) {
    p.x += p.vx * vdt;
    p.y += p.vy * vdt;
    p.vx *= Math.exp(-3 * vdt);
    p.vy *= Math.exp(-3 * vdt);
  }

  const delay = game.reason === 'ringout' ? 1.75 : 1.15;
  if (!game.resultShown && game.stateTime >= delay) {
    game.resultShown = true;
    showResultScreen();
  }
}

function showResultScreen() {
  const s = game.scores;
  const matchOver = game.round >= 3;
  game.matchOver = matchOver;
  game.state = 'result';

  let title;
  let sub;
  let color;
  let winner = null;

  if (matchOver) {
    if (s.pink === s.blue) {
      title = 'НИЧЬЯ!';
      sub = 'Три раунда позади, а счёт равный — никто не вырвал победу. Ещё разок?';
      color = '#ffd24a';
    } else {
      winner = s.pink > s.blue ? 'pink' : 'blue';
      game.matchWinner = winner;
      title = 'ПОБЕДА!';
      sub = `${COLORS[winner].name} — победитель матча по итогам трёх раундов!`;
      color = COLORS[winner].main;
      spawnConfetti(190);
      audio.playRoundEnd(true);
      showAnnounce('ПОБЕДА!', { color, duration: 1.6, big: true });
    }
    ui.resultNext.textContent = 'Реванш';
  } else {
    winner = game.winner;
    if (winner) {
      title = `РАУНД ${game.round}: ${COLORS[winner].short}`;
      sub = game.reason === 'ringout'
        ? `${COLORS[winner].name} скинул соперника с ринга!`
        : `Время вышло — ${COLORS[winner].name} оказался ближе к центру.`;
      color = COLORS[winner].main;
    } else {
      title = `РАУНД ${game.round}: НИЧЬЯ`;
      sub = 'Оба оказались на равном расстоянии от центра. Очко никому не достаётся.';
      color = '#ffd24a';
    }
    ui.resultNext.textContent = 'Следующий раунд';
  }

  ui.resultTitle.textContent = title;
  ui.resultTitle.style.color = color;
  ui.resultSub.textContent = sub;
  ui.resultScore.innerHTML = `<span class="pink">${s.pink}</span><span>:</span><span class="blue">${s.blue}</span>`;
  ui.result.style.setProperty('--accent', color);

  for (const id of ['pink', 'blue']) players[id].celebrate = Boolean(winner && winner === id);
  if (winner) {
    const [sx, sy] = worldToScreen(players[winner].x, players[winner].y);
    spawnStars(sx, sy - 120, COLORS[winner].main, 14);
  }

  ui.result.classList.add('visible');
  setGearVisible(false);
  updateHud();
}

function onResultNext() {
  if (game.state !== 'result') return;
  ui.result.classList.remove('visible');
  for (const id of ['pink', 'blue']) players[id].celebrate = false;
  if (game.matchOver) {
    game.scores = { pink: 0, blue: 0 };
    game.round = 1;
  } else {
    game.round += 1;
  }
  startRound();
}

// ---------- Главный цикл ----------

function update(dt, now) {
  if (game.paused) {
    updateSettingsMeters();
    return;
  }

  switch (game.state) {
    case 'countdown':
      game.stateTime += dt;
      updateCountdown(dt, now);
      break;
    case 'playing':
      game.stateTime += dt;
      updatePlaying(dt, now);
      break;
    case 'roundEnd':
      game.stateTime += dt;
      updateRoundEnd(dt, now);
      break;
    default:
      break;
  }

  const vdt = game.state === 'roundEnd' ? dt * game.slowmo : dt;
  updateParticles(vdt);
  game.shake *= Math.exp(-8 * dt);
  if (game.shake < 0.1) game.shake = 0;
  game.flash *= Math.exp(-5.5 * dt);
  if (game.flash < 0.004) game.flash = 0;
  updateHud();
}

function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
  lastTs = now;
  globalTime += dt;

  update(dt, now);
  hideAnnounceIfDue(now);

  renderer.render({
    t: globalTime,
    players,
    particles,
    popups,
    shake: game.shake,
    flash: game.flash,
    state: game.state,
  });

  requestAnimationFrame(frame);
}

// ---------- События ----------

ui.startBtn.addEventListener('click', () => { startMatch(); });
$('btn-settings-title').addEventListener('click', () => { openSettings(); });
ui.gear.addEventListener('click', () => { openSettings(); });
ui.resultNext.addEventListener('click', onResultNext);

$('btn-refresh-devices').addEventListener('click', async () => {
  settings = readControls();
  await refreshDevices(true);
});
$('btn-test-voices').addEventListener('click', () => { testMics(); });
$('btn-settings-save').addEventListener('click', () => { saveSettings(); });

for (const el of [ui.gainPink, ui.gainBlue, ui.floorPink, ui.floorBlue]) {
  el.addEventListener('input', updateSliderLabels);
}
ui.demo.addEventListener('change', () => {
  settings = readControls();
  updateHint();
});

if (navigator.mediaDevices?.addEventListener) {
  navigator.mediaDevices.addEventListener('devicechange', () => {
    if (ui.settings.classList.contains('visible')) refreshDevices(false);
  });
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyQ' || e.code === 'KeyP') {
    const id = e.code === 'KeyQ' ? 'pink' : 'blue';
    const now = performance.now();
    keysDown.add(e.code);
    demoUntil[id] = Math.min(now + 3000, Math.max(now, demoUntil[id]) + DEMO_BURST_MS);
    if (settings.demo && game.state === 'countdown' && !ui.title.classList.contains('visible')) e.preventDefault();
  }
  if (e.code === 'Escape') {
    if (ui.settings.classList.contains('visible')) saveSettings();
    else if (game.state !== 'title' && game.state !== 'result' && !game.paused) openSettings();
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyQ' || e.code === 'KeyP') keysDown.delete(e.code);
});

window.addEventListener('blur', () => keysDown.clear());

document.addEventListener('visibilitychange', () => {
  if (document.hidden) keysDown.clear();
});

// ---------- Старт ----------

ui.hud.style.opacity = '0';
setGearVisible(false);
updateHint();
updateSliderLabels();
updateHud();
requestAnimationFrame(frame);
