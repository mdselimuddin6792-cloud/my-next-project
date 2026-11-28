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

function tone(ctx, frequency, startsAt, duration) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(frequency, startsAt);
  // Quick attack, short decay: a clear but not harsh alert.
  gain.gain.setValueAtTime(0.0001, startsAt);
  gain.gain.exponentialRampToValueAtTime(0.22, startsAt + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, startsAt + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startsAt);
  osc.stop(startsAt + duration + 0.02);
}

function playPattern() {
  const ctx = audioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  if (ctx.state !== 'running') return false;
  const now = ctx.currentTime + 0.02;
  tone(ctx, 880, now, 0.18);
  tone(ctx, 1174.7, now + 0.22, 0.18);
  tone(ctx, 880, now + 0.44, 0.22);
  return true;
}

/** Starts (or keeps) the repeating alarm. Returns false when audio is blocked. */
export function startAlarm() {
  const started = playPattern();
  if (!started) return false;
  if (!playing) {
    playing = true;
    timer = window.setInterval(playPattern, 2400);
  }
  return true;
}

export function stopAlarm() {
  playing = false;
  if (timer) {
    window.clearInterval(timer);
    timer = null;
  }
}

export function isAlarmPlaying() {
  return playing;
}
