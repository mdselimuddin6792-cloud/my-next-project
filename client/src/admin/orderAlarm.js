/**
 * New-order alarm for the admin panel.
 *
 * The tone is generated with the Web Audio API, so there is no audio file to
 * download and the loop can run as long as an order stays unacknowledged.
 * Browsers only allow audio after a user gesture: the admin logs in / taps the
 * page, which unlocks the context for the rest of the session.
 */
let context = null;
let timer = null;
let playing = false;
let stopAt = 0;
let current = { sound: 'alarm', volume: 0.85, maxSeconds: 300 };

/** Available alert patterns, each with its own rhythm and character. */
export const ALARM_SOUND_OPTIONS = [
  { id: 'alarm', label: 'Alarm', hint: 'Classic loud three-tone' },
  { id: 'bell', label: 'Bell', hint: 'Deep double ring' },
  { id: 'chime', label: 'Chime', hint: 'Soft rising notes' },
  { id: 'siren', label: 'Siren', hint: 'Rising and falling wail' },
  { id: 'beep', label: 'Beep', hint: 'Fast short pips' },
];

const PATTERNS = {
  alarm: { interval: 2400, notes: [[880, 0, 0.18], [1174.7, 0.22, 0.18], [880, 0.44, 0.22]] },
  bell: { interval: 2600, notes: [[1046.5, 0, 0.45], [783.99, 0.5, 0.5]], type: 'triangle' },
  chime: { interval: 3200, notes: [[659.25, 0, 0.3], [880, 0.2, 0.3], [1046.5, 0.4, 0.45]] },
  siren: { interval: 1800, sweep: [620, 1180, 1.1] },
  beep: { interval: 1500, notes: [[1000, 0, 0.1], [1000, 0.16, 0.1], [1000, 0.32, 0.1]], type: 'square' },
};

function audioContext() {
  if (context) return context;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  try {
    context = new Ctor();
  } catch {
    context = null;
  }
  return context;
}

function clampVolume(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0.85;
  return Math.max(0, Math.min(1, numeric));
}

/** Called on the first admin gesture so later alarms are allowed to sound. */
export function unlockAudio() {
  const ctx = audioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx.state === 'running';
}

export function alarmAudioState() {
  return context ? context.state : 'uninitialised';
}

function tone(ctx, frequency, startsAt, duration, volume, type = 'sine') {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, startsAt);
  // Quick attack, short decay: a clear but not harsh alert.
  gain.gain.setValueAtTime(0.0001, startsAt);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), startsAt + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, startsAt + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startsAt);
  osc.stop(startsAt + duration + 0.02);
}

function sweep(ctx, from, to, duration, volume) {
  const startsAt = ctx.currentTime + 0.02;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(from, startsAt);
  osc.frequency.linearRampToValueAtTime(to, startsAt + duration / 2);
  osc.frequency.linearRampToValueAtTime(from, startsAt + duration);
  gain.gain.setValueAtTime(0.0001, startsAt);
  gain.gain.linearRampToValueAtTime(Math.max(0.0002, volume * 0.7), startsAt + 0.12);
  gain.gain.linearRampToValueAtTime(0.0001, startsAt + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startsAt);
  osc.stop(startsAt + duration + 0.05);
}

function playPattern() {
  const ctx = audioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  if (ctx.state !== 'running') return false;

  const pattern = PATTERNS[current.sound] || PATTERNS.alarm;
  const volume = 0.26 * clampVolume(current.volume);
  if (pattern.sweep) {
    sweep(ctx, pattern.sweep[0], pattern.sweep[1], pattern.sweep[2], volume);
    return true;
  }
  const now = ctx.currentTime + 0.02;
  for (const [frequency, offset, duration] of pattern.notes) {
    tone(ctx, frequency, now + offset, duration, volume, pattern.type || 'sine');
  }
  return true;
}

/** Plays one alert immediately (used by the "Preview sound" button). */
export function previewSound(sound = current.sound, volume = current.volume) {
  const previous = current;
  current = { ...current, sound, volume };
  unlockAudio();
  const started = playPattern();
  current = previous;
  return started;
}

/**
 * Starts (or keeps) the repeating alarm. Returns false when audio is blocked.
 * `options` accepts { sound, volume, maxSeconds }; the alarm stops by itself
 * once maxSeconds of ringing has elapsed so a forgotten phone cannot ring all
 * night.
 */
export function startAlarm(options = {}) {
  if (options.sound) current.sound = String(options.sound);
  if (options.volume !== undefined) current.volume = clampVolume(options.volume);
  if (options.maxSeconds !== undefined) {
    const seconds = Number(options.maxSeconds);
    current.maxSeconds = Number.isFinite(seconds) && seconds > 0 ? seconds : 300;
  }

  if (stopAt && Date.now() > stopAt) {
    // The maximum duration already passed: stay silent for this order.
    return false;
  }

  const started = playPattern();
  if (!started) return false;

  if (!playing) {
    playing = true;
    if (!stopAt) stopAt = Date.now() + current.maxSeconds * 1000;
    timer = window.setInterval(() => {
      if (stopAt && Date.now() > stopAt) {
        stopAlarm();
        return;
      }
      playPattern();
    }, (PATTERNS[current.sound] || PATTERNS.alarm).interval);
  }
  return true;
}

export function stopAlarm() {
  playing = false;
  stopAt = 0;
  if (timer) {
    window.clearInterval(timer);
    timer = null;
  }
}

/** Clears the maximum-duration lock so a genuinely new order rings again. */
export function resetAlarmWindow() {
  stopAt = 0;
}

export function isAlarmPlaying() {
  return playing;
}

export function alarmSettings() {
  return { ...current };
}
