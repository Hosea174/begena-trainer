const FINGERS = ["thumb", "index", "middle", "ring", "pinky"];

export const PLAY_STRINGS = [1, 4, 6, 8, 10];
export const REST_STRINGS = [2, 3, 5, 7, 9];
export const STRING_LABELS = Array.from({ length: 10 }, (_, index) => {
  const stringNumber = index + 1;
  const played = PLAY_STRINGS.includes(stringNumber);
  const finger = FINGERS[(played ? PLAY_STRINGS : REST_STRINGS).indexOf(stringNumber)];
  return {
    stringNumber,
    finger,
    role: played ? "play" : "rest",
    label: played ? finger : `${finger} rest`,
  };
});

const ROOT_MIN = 33;
const ROOT_MAX = 55;
const DEFAULT_SOUND = {
  rootMidi: 36,
  buzz: 0.65,
  rattle: 0.5,
  volume: 0.8,
  soundSource: "samples",
};
const LAYOUTS = ["traditional", "ten-string", "unison"];
const SOUND_SOURCES = ["samples", "synth"];

const REST_TUNING = {
  thumb: ["index", 0],
  index: ["index", 0],
  middle: ["middle", 0],
  ring: ["ring", -12],
  pinky: ["pinky", -12],
};

function preset(id: string, name: string, geez: string, offsets: number[], aka?: string) {
  return {
    id,
    name,
    geez,
    degrees: Object.fromEntries(FINGERS.map((finger, index) => [finger, offsets[index]])),
    aka,
  };
}

export const PRESETS = [
  preset("selamta", "Selamta", "ሰላምታ", [5, 0, 2, 9, 7]),
  preset("wanen", "Wanen", "ዋኔን", [4, 0, 2, 9, 7], "Tizita"),
  preset("tizita-minor", "Tizita minor", "ትዝታ ማይነር", [3, 0, 2, 8, 7]),
  preset("ambassel", "Ambassel", "አምባሰል", [5, 0, 1, 8, 7]),
  preset("anchihoye", "Anchihoye", "አንቺሆዬ", [5, 0, 1, 9, 6], "Slechernetih"),
  preset("bati-major", "Bati major", "ባቲ ሜጀር", [5, 0, 4, 11, 7]),
  preset("bati-minor", "Bati minor", "ባቲ ማይነር", [5, 0, 3, 10, 7]),
];

const NOTES = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
export function noteName(midi) {
  const semitone = Math.round(midi);
  return `${NOTES[((semitone % 12) + 12) % 12]}${Math.floor(semitone / 12) - 1}`;
}

export function getKeyboardMap(order = "thumb-first") {
  return Object.fromEntries(
    PLAY_STRINGS.flatMap((played, index) => {
      const keyIndex = order === "thumb-first" ? index : FINGERS.length - 1 - index;
      return [
        [String(keyIndex + 1), played],
        ["qwert"[keyIndex], REST_STRINGS[index]],
      ];
    }),
  );
}

function tuneDefaults() {
  return STRING_LABELS.map(() => ({ semitones: 0, cents: 0 }));
}

function activeDefaults(layout) {
  return STRING_LABELS.map(({ role }) => layout !== "traditional" || role === "play");
}

function clamp(value, min, max, fallback) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

function tuningSource(string, layout) {
  return layout !== "traditional" && string.role === "rest"
    ? REST_TUNING[string.finger]
    : [string.finger, 0];
}

function unisonSource(string) {
  return string.role === "play" ? [string.finger, 0] : REST_TUNING[string.finger];
}

function midiToHz(midi) {
  return 440 * 2 ** ((midi - 69) / 12);
}

function stereoPan(stringIndex, fromBack) {
  return ((fromBack ? 9 - stringIndex : stringIndex) / 9 - 0.5) * 0.6;
}

// ============================================================================
// Recorded Begena Sample Manifest & DSP Preprocessing
// ============================================================================

const SAMPLE_BASE = "./samples/play-begena/";
const SAMPLE_MANIFEST = [
  { file: "A1.mp3", hz: 54.93 },
  { file: "Asharp1.mp3", hz: 57.85 },
  { file: "B1.mp3", hz: 61.21 },
  { file: "C2.mp3", hz: 64.96 },
  { file: "csharp2.mp3", hz: 69.02 },
  { file: "D2.mp3", hz: 72.98 },
  { file: "Dsharp2.mp3", hz: 77.45 },
  { file: "E2.mp3", hz: 81.96 },
  { file: "F2.mp3", hz: 86.94 },
  { file: "Fsharp2.mp3", hz: 92.21 },
  { file: "G2.mp3", hz: 97.07 },
  { file: "Gsharp2.mp3", hz: 103.08 },
  { file: "A2.mp3", hz: 109.63 },
  { file: "Asharp2.mp3", hz: 115.84 },
  { file: "B2.mp3", hz: 123.34 },
  { file: "C3.mp3", hz: 130.01 },
  { file: "Csharp3.mp3", hz: 138.87 },
];

const PRE_ROLL_S = 0.002;
const FADE_IN_S = 0.002;
const FADE_OUT_S = 0.15;
const FADE_OUT_EXTENDED_S = 0.05;
const TAIL_SOURCE_WINDOW_S = 0.35;
const TAIL_END_MARGIN_S = 0.06;
const OLA_WINDOW_S = 0.08;
const TAIL_TAPER_START_S = 0.22;
const MAX_END_REL_DB = -14;
const MIN_TAIL_DECAY_DB_S = -17;
const MAX_TAIL_DECAY_DB_S = -22;
const DEFAULT_TAIL_DECAY_DB_S = -18.5;
const NORM_WINDOW_S = 0.4;
const NORM_TARGET_RMS = 0.1;
const ENV_BIN_S = 0.01;
const SAMPLE_BUS_GAIN = 2.0;
const SAMPLE_ENV_SCALE = 0.7;

function rmsRange(samples, start, end) {
  let sum = 0;
  for (let i = start; i < end; i++) sum += samples[i] * samples[i];
  return end > start ? Math.sqrt(sum / (end - start)) : 0;
}

function linearRegression(xs, ys) {
  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - meanX) * (ys[i] - meanY);
    den += (xs[i] - meanX) ** 2;
  }
  const slope = den > 0 ? num / den : 0;
  return { slope, intercept: meanY - slope * meanX };
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function detectCutoff(samples, start, winSamples) {
  const levels = [];
  for (let i = start; i + winSamples <= samples.length; i += winSamples) {
    levels.push(20 * Math.log10(rmsRange(samples, i, i + winSamples) + 1e-12));
  }
  for (let i = 5; i < levels.length; i++) {
    const median = levels.slice(i - 5, i).sort((a, b) => a - b)[2];
    if (levels[i] < median - 20) return start + i * winSamples;
  }
  return -1;
}

function findSplice(samples, ref, minStart, maxStart, span, rand) {
  const anchor = minStart + Math.floor(rand() * Math.max(1, maxStart - span - minStart + 1));
  const corr = pos => {
    let dot = 0;
    let eA = 0;
    let eB = 0;
    for (let i = 0; i < ref.length; i += 2) {
      dot += samples[pos + i] * ref[i];
      eA += samples[pos + i] * samples[pos + i];
      eB += ref[i] * ref[i];
    }
    return eA > 0 && eB > 0 ? dot / Math.sqrt(eA * eB) : -1;
  };
  let best = anchor;
  let bestScore = -Infinity;
  for (let i = anchor; i <= Math.min(maxStart, anchor + span); i += 4) {
    const score = corr(i);
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  }
  for (let i = Math.max(minStart, best - 3); i <= Math.min(maxStart, best + 3); i++) {
    const score = corr(i);
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  }
  return best;
}

function extendTail(samples, sampleRate, hz, maxRms) {
  const hop = Math.max(1, Math.round((OLA_WINDOW_S / 2) * sampleRate));
  const winLen = 2 * hop;
  const endPos = samples.length - Math.round(TAIL_END_MARGIN_S * sampleRate);
  const startPos = Math.max(0, endPos - Math.round(TAIL_SOURCE_WINDOW_S * sampleRate));
  const period = sampleRate / (hz && hz > 0 ? hz : 50);
  const searchSpan = Math.ceil(1.5 * period);
  if (endPos - hop < 0 || endPos - winLen - searchSpan < startPos) return null;

  const working = new Float32Array(samples.length);
  working.set(samples);

  const step = Math.max(1, Math.round(0.01 * sampleRate));
  const measureTail = buf => {
    const xs = [];
    const ys = [];
    for (let i = startPos; i + step <= endPos; i += step) {
      xs.push(i + step / 2 - endPos);
      ys.push(20 * Math.log10(rmsRange(buf, i, i + step) + 1e-12));
    }
    return linearRegression(xs, ys);
  };

  let { slope, intercept } = measureTail(working);
  const maxRmsDb = 20 * Math.log10(maxRms + 1e-12);
  const endRelDb = intercept - maxRmsDb;
  const taperStart = Math.round(TAIL_TAPER_START_S * sampleRate);
  if (endRelDb > MAX_END_REL_DB && endPos > taperStart) {
    // Gently damp booming/swelling raw recordings (e.g. C2.mp3) after the attack so
    // every string decays evenly before OLA tail extension begins.
    const dropDb = MAX_END_REL_DB - endRelDb;
    const taperLen = endPos - taperStart;
    for (let i = taperStart; i < working.length; i++) {
      const db = dropDb * Math.min(1.15, (i - taperStart) / taperLen);
      working[i] *= 10 ** (db / 20);
    }
    ({ slope, intercept } = measureTail(working));
  }

  const slopeDbPerSec = slope * sampleRate;
  const decayDbPerSec = slopeDbPerSec > MIN_TAIL_DECAY_DB_S
    ? DEFAULT_TAIL_DECAY_DB_S
    : Math.max(MAX_TAIL_DECAY_DB_S, slopeDbPerSec);
  const decayPerSample = decayDbPerSec / sampleRate;
  const floorDb = maxRmsDb - 60;
  const targetLen = Math.min(
    Math.round(4 * sampleRate),
    endPos + Math.max(0, Math.round((floorDb - intercept) / decayPerSample)),
  );
  if (targetLen <= endPos) return null;

  const hann = new Float32Array(winLen);
  for (let i = 0; i < winLen; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / winLen);

  const out = new Float32Array(targetLen + winLen);
  out.set(working.subarray(0, endPos));
  for (let i = 0; i < hop; i++) out[endPos - hop + i] *= hann[hop + i];

  const endRms = Math.max(1e-6, rmsRange(working, Math.max(0, endPos - winLen), endPos));
  const rand = mulberry32(endPos + Math.round(period * 1000));
  let ref = working.subarray(endPos - hop, endPos);
  let src = -1;
  for (let pos = endPos - hop; pos < targetLen; pos += hop) {
    src = src >= 0 && src + hop + winLen <= endPos
      ? src + hop
      : findSplice(working, ref, startPos, endPos - winLen, searchSpan, rand);
    const srcRms = Math.max(1e-6, rmsRange(working, src, src + winLen));
    const levelMatch = Math.min(2.5, Math.max(0.05, endRms / srcRms));
    const decayBase = Math.max(0, pos - endPos);
    let gain = levelMatch * 10 ** ((decayPerSample * decayBase) / 20);
    const gainStep = 10 ** (decayPerSample / 20);
    for (let i = 0; i < winLen; i++, gain *= gainStep) {
      out[pos + i] += working[src + i] * hann[i] * gain;
    }
    ref = working.subarray(src + hop, src + winLen);
  }
  return out.subarray(0, targetLen);
}

export function processSample(channels, sampleRate, hz) {
  const length = channels[0]?.length ?? 0;
  if (!length) return null;
  const mono = new Float32Array(length);
  for (const ch of channels) {
    for (let i = 0; i < length; i++) mono[i] += ch[i] / channels.length;
  }
  let peak = 0;
  for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(mono[i]));
  if (!(peak > 1e-4)) return null;

  const startThresh = peak * 10 ** -1.5;
  const endThresh = peak * 10 ** -2;
  let start = 0;
  while (start < length && Math.abs(mono[start]) < startThresh) start++;
  if (start >= length) return null;

  const winSamples = Math.max(1, Math.round(0.01 * sampleRate));
  const cutoff = detectCutoff(mono, start, winSamples);
  let end = length;
  if (cutoff >= 0) {
    end = cutoff;
  } else {
    while (end > start + 1 && Math.abs(mono[end - 1]) < endThresh) end--;
  }

  const trimmedStart = Math.max(0, start - Math.round(PRE_ROLL_S * sampleRate));
  const trimmed = mono.subarray(trimmedStart, end);
  let maxRms = 0;
  for (let i = 0; i + winSamples <= trimmed.length; i += winSamples) {
    maxRms = Math.max(maxRms, rmsRange(trimmed, i, i + winSamples));
  }
  if (!(maxRms > 0)) return null;

  const tailCheck = Math.min(trimmed.length, Math.round(0.05 * sampleRate));
  const tailRatioDb = 20 * Math.log10(rmsRange(trimmed, trimmed.length - tailCheck, trimmed.length) / maxRms);
  const extended = cutoff >= 0 || tailRatioDb > -36 ? extendTail(trimmed, sampleRate, hz, maxRms) : null;
  const source = extended ?? trimmed;

  const data = new Float32Array(source.length);
  data.set(source);

  const fadeIn = Math.min(data.length, Math.round(FADE_IN_S * sampleRate));
  for (let i = 0; i < fadeIn; i++) data[i] *= i / fadeIn;

  const fadeOut = Math.min(data.length, Math.round((extended ? FADE_OUT_EXTENDED_S : FADE_OUT_S) * sampleRate));
  for (let i = 0; i < fadeOut; i++) {
    data[data.length - fadeOut + i] *= 0.5 + 0.5 * Math.cos((Math.PI * (i + 1)) / fadeOut);
  }

  const normLen = Math.min(data.length, Math.round(NORM_WINDOW_S * sampleRate));
  let normSq = 0;
  for (let i = 0; i < normLen; i++) normSq += data[i] * data[i];
  const rms = Math.sqrt(normSq / normLen);
  if (!(rms > 0)) return null;

  const gain = NORM_TARGET_RMS / rms;
  for (let i = 0; i < data.length; i++) data[i] *= gain;

  const envBin = Math.max(1, Math.round(ENV_BIN_S * sampleRate));
  const env = new Float32Array(Math.ceil(data.length / envBin));
  let maxEnv = 0;
  for (let i = 0; i < env.length; i++) {
    let binPeak = 0;
    const stop = Math.min(data.length, (i + 1) * envBin);
    for (let j = i * envBin; j < stop; j++) binPeak = Math.max(binPeak, Math.abs(data[j]));
    env[i] = binPeak;
    maxEnv = Math.max(maxEnv, binPeak);
  }
  if (maxEnv > 0) {
    for (let i = 0; i < env.length; i++) env[i] /= maxEnv;
  }

  return { data, env };
}

function nearestSampleIndex(samples, targetHz, rank = 0) {
  const sorted = samples
    .map((sample, index) => ({ index, dist: Math.abs(Math.log(targetHz / sample.hz)) }))
    .sort((a, b) => a.dist - b.dist || a.index - b.index);
  return sorted[Math.min(rank, sorted.length - 1)]?.index ?? 0;
}

function velocityGain(velocity) {
  return (0.12 + 0.6 * clamp01(velocity) ** 1.1) / 0.72;
}

function envelopeAt(env, timeSec) {
  const bin = Math.floor(timeSec / ENV_BIN_S);
  return bin >= 0 && bin < env.length ? env[bin] : 0;
}

// ============================================================================
// Karplus-Strong Synth Bus Helpers (Enzira Buzz, WaveShaper & Room IR)
// ============================================================================

function makeEnziraCurve(size = 2048) {
  const curve = new Float32Array(size);
  const gap = 0.16;
  for (let i = 0; i < size; i++) {
    const x = (i / (size - 1)) * 2 - 1;
    if (x <= gap && x >= -gap) {
      curve[i] = x;
    } else if (x > gap) {
      const over = x - gap;
      curve[i] = gap + 0.32 * Math.tanh(5 * over) * (1 + 0.28 * Math.sin(30 * over));
    } else {
      const over = -x - gap;
      curve[i] = -(gap + 0.55 * Math.tanh(2.2 * over));
    }
  }
  return curve;
}

function buzzBandFreq(hz) {
  return Math.min(800, Math.max(420, 380 + hz));
}

function makeRoomImpulse(context) {
  const sr = context.sampleRate;
  const len = Math.floor(sr * 1.1);
  const buffer = context.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    const tap = Math.floor(sr * (0.0041 + ch * 0.0013));
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const noise = Math.random() * 2 - 1;
      const lpCoef = 0.55 * Math.exp(-t * 3) + 0.08;
      lp += lpCoef * (noise - lp);
      const early = i < sr * 0.03 && tap > 0 && i % tap === 0 ? 0.6 : 0;
      data[i] = (lp + early) * Math.exp(-t / 0.22);
    }
  }
  return buffer;
}

// ============================================================================
// Begena Audio Engine
// ============================================================================

type StringTune = { semitones: number; cents: number };
type SoundSettings = {
  presetId: string;
  layout: string;
  soundSource: string;
  rootMidi: number;
  buzz: number;
  rattle: number;
  volume: number;
  tunes: StringTune[];
  active: boolean[];
};

type PlaybackNote = { stringNumber: number; beats?: number; line?: number; index?: number };
type PlaybackOptions<T> = {
  onPluck?: (stringNumber: number, note: T) => void;
  onStep?: (index: number, nextAt: number) => void;
  onFinish?: () => void;
  tempo?: number;
  initialDelay?: number;
};

export class BegenaEngine extends EventTarget {
  declare presetId: string;
  declare layout: string;
  declare soundSource: string;
  declare rootMidi: number;
  declare buzz: number;
  declare rattle: number;
  declare volume: number;
  declare tunes: StringTune[];
  declare active: boolean[];
  #context = null;
  #worklet = null;
  #voices = [];
  #master = null;
  #limiter = null;
  #recording = null;
  #startPromise = null;
  #samples = [];
  #samplesPromise = null;
  #samplePans = [];
  #sampleVoices = Array(10).fill(null);
  #synthAmps = new Float32Array(10);
  #ampOut = new Float32Array(10);
  #fromBack = false;
  #timers = [];
  #audioGeneration = 0;
  #recentPair = new Map();

  constructor(settings?: Partial<SoundSettings>) {
    super();
    this.restore(settings);
    void this.loadSamples();
  }

  snapshot() {
    const { presetId, layout, rootMidi, buzz, rattle, volume, soundSource, tunes, active } = this;
    return {
      presetId,
      layout,
      rootMidi,
      buzz,
      rattle,
      volume,
      soundSource,
      tunes: tunes.map(tune => ({ ...tune })),
      active: [...active],
    };
  }

  restore(settings: Partial<SoundSettings> = {}) {
    settings ??= {};
    this.silence();
    this.presetId = PRESETS.find(({ id }) => id === settings.presetId)?.id ?? PRESETS[0].id;
    this.layout = LAYOUTS.includes(settings.layout) ? settings.layout : "traditional";
    this.soundSource = SOUND_SOURCES.includes(settings.soundSource) ? settings.soundSource : "samples";
    this.tunes = tuneDefaults();
    this.active = activeDefaults(this.layout);
    for (const { stringNumber } of STRING_LABELS) {
      this.tune(stringNumber, settings.tunes?.[stringNumber - 1] ?? {});
      const enabled = settings.active?.[stringNumber - 1];
      if (typeof enabled === "boolean") this.setEnabled(stringNumber, enabled);
    }
    this.configure({ ...DEFAULT_SOUND, ...settings });
  }

  reset() {
    this.restore({ presetId: this.presetId, layout: this.layout, soundSource: this.soundSource });
  }

  isSoundAtDefault() {
    const active = activeDefaults(this.layout);
    return (
      this.rootMidi === DEFAULT_SOUND.rootMidi &&
      Math.abs(this.buzz - DEFAULT_SOUND.buzz) < 1e-6 &&
      Math.abs(this.rattle - DEFAULT_SOUND.rattle) < 1e-6 &&
      Math.abs(this.volume - DEFAULT_SOUND.volume) < 1e-6 &&
      this.tunes.every(tune => tune.semitones === 0 && tune.cents === 0) &&
      this.active.every((enabled, index) => enabled === active[index])
    );
  }

  setPreset(id) {
    if (!PRESETS.some(item => item.id === id)) return;
    this.silence();
    this.presetId = id;
    this.tunes = tuneDefaults();
    this.active = activeDefaults(this.layout);
    this.#syncAllFrequencies();
  }

  setLayout(layout) {
    if (!LAYOUTS.includes(layout) || layout === this.layout) return;
    this.silence();
    this.layout = layout;
    this.active = activeDefaults(layout);
    this.#syncAllFrequencies();
  }

  setSoundSource(source) {
    if (!SOUND_SOURCES.includes(source) || source === this.soundSource) return;
    this.silence();
    this.soundSource = source;
  }

  setFromBack(fromBack) {
    const next = Boolean(fromBack);
    if (next === this.#fromBack) return;
    this.#fromBack = next;
    this.#voices.forEach((voice, index) => {
      voice.pan.pan.value = stereoPan(index, next);
    });
    this.#samplePans.forEach((panNode, index) => {
      panNode.pan.value = stereoPan(index, next);
    });
  }

  configure({ rootMidi, buzz, rattle, volume, soundSource }: Partial<SoundSettings> = {}) {
    const prevRoot = this.rootMidi;
    const prevBuzz = this.buzz;
    const prevRattle = this.rattle;
    this.rootMidi = Math.round(clamp(rootMidi, ROOT_MIN, ROOT_MAX, this.rootMidi ?? DEFAULT_SOUND.rootMidi));
    this.buzz = clamp(buzz, 0, 1, this.buzz ?? DEFAULT_SOUND.buzz);
    this.rattle = clamp(rattle, 0, 1, this.rattle ?? DEFAULT_SOUND.rattle);
    this.volume = clamp(volume, 0, 1, this.volume ?? DEFAULT_SOUND.volume);
    if (SOUND_SOURCES.includes(soundSource)) this.soundSource = soundSource;

    if (prevRoot !== this.rootMidi) this.#syncAllFrequencies();
    if (prevBuzz !== this.buzz && this.#context) {
      const now = this.#context.currentTime;
      for (const voice of this.#voices) this.#applyBuzz(voice, voice.lastVelocity, now);
    }
    if (prevRattle !== this.rattle) {
      this.#worklet?.port.postMessage({ type: "rattle", amount: this.rattle });
    }
    if (this.#master && this.#context) {
      this.#master.gain.setTargetAtTime(this.volume, this.#context.currentTime, 0.03);
    }
  }

  tune(stringNumber: number, { semitones, cents }: Partial<StringTune> = {}) {
    const tune = this.tunes[stringNumber - 1];
    if (!tune) return;
    tune.semitones = Math.round(clamp(semitones, -12, 12, tune.semitones));
    tune.cents = Math.round(clamp(cents, -50, 50, tune.cents));
    this.#syncFrequency(stringNumber);
  }

  setEnabled(stringNumber, enabled) {
    if (!STRING_LABELS[stringNumber - 1]) return;
    this.active[stringNumber - 1] = Boolean(enabled);
    if (!enabled) this.#damp(stringNumber);
  }

  midi(stringNumber) {
    const string = STRING_LABELS[stringNumber - 1];
    if (!string) return NaN;
    const [finger, octave] = tuningSource(string, this.layout);
    const degrees = PRESETS.find(({ id }) => id === this.presetId).degrees;
    const { semitones, cents } = this.tunes[stringNumber - 1];
    return this.rootMidi + degrees[finger] + octave + semitones + cents / 100;
  }

  frequency(stringNumber) {
    return midiToHz(this.midi(stringNumber));
  }

  get hasRecordings() {
    return this.#samples.length > 0;
  }

  get playsRecordings() {
    return this.soundSource === "samples" && this.#samples.length > 0;
  }

  get amplitudes() {
    const out = this.#ampOut;
    out.set(this.#synthAmps);
    const now = this.#context?.currentTime ?? 0;
    for (let i = 0; i < 10; i++) {
      const voice = this.#sampleVoices[i];
      if (!voice || now < voice.start) continue;
      let amp = envelopeAt(voice.env, (now - voice.start) * voice.rate) * voice.level * SAMPLE_ENV_SCALE;
      if (now > voice.dampAt) amp *= Math.exp(-(now - voice.dampAt) / voice.dampTau);
      if (amp > out[i]) out[i] = amp;
    }
    return out;
  }

  loadSamples() {
    if (this.#samplesPromise) return this.#samplesPromise;
    this.#samplesPromise = (async () => {
      if (typeof OfflineAudioContext === "undefined" || typeof fetch === "undefined") return [];
      let decoder;
      try {
        decoder = new OfflineAudioContext(1, 1, 48000);
      } catch {
        return [];
      }
      const isAudioResponse = res => res.ok && (res.headers.get("content-type") ?? "").startsWith("audio/");
      try {
        const probe = await fetch(SAMPLE_BASE + SAMPLE_MANIFEST[0].file, { method: "HEAD" });
        if (!isAudioResponse(probe)) return [];
      } catch {
        return [];
      }

      const loaded = (
        await Promise.all(
          SAMPLE_MANIFEST.map(async entry => {
            try {
              const res = await fetch(SAMPLE_BASE + entry.file);
              if (!isAudioResponse(res)) return null;
              const decoded = await decoder.decodeAudioData(await res.arrayBuffer());
              const channels = Array.from(
                { length: decoded.numberOfChannels },
                (_, ch) => decoded.getChannelData(ch),
              );
              const processed = processSample(channels, decoded.sampleRate, entry.hz);
              if (!processed) return null;
              const buffer = new AudioBuffer({
                length: processed.data.length,
                sampleRate: decoded.sampleRate,
                numberOfChannels: 1,
              });
              buffer.copyToChannel(processed.data, 0);
              return { buffer, hz: entry.hz, env: processed.env };
            } catch {
              return null;
            }
          }),
        )
      ).filter(Boolean);

      if (loaded.length) {
        this.#samples = loaded;
        this.dispatchEvent(new CustomEvent("samplesloaded", { detail: { count: loaded.length } }));
      }
      return loaded;
    })();
    return this.#samplesPromise;
  }

  async unlock() {
    if (!this.#startPromise) {
      const audioSession = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (audioSession) {
        try {
          audioSession.type = "playback";
        } catch {}
      }
      const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Context) throw new Error("Web Audio is unavailable in this browser.");
      const context = new Context({ latencyHint: "interactive" });
      this.#context = context;
      this.#startPromise = this.#buildGraph(context).catch(error => {
        this.#startPromise = null;
        throw error;
      });
    }
    this.resume();
    await this.#startPromise;
    if (this.#context && this.#context.state !== "running") {
      await new Promise<void>(resolve => {
        const onState = () => {
          if (!this.#context || this.#context.state === "running" || this.#context.state === "closed") {
            this.#context?.removeEventListener("statechange", onState);
            resolve();
          }
        };
        this.#context.addEventListener("statechange", onState);
      });
    }
  }

  resume() {
    const ctx = this.#context;
    if (ctx && ctx.state !== "running" && ctx.state !== "closed") {
      ctx.resume().catch(() => {});
    }
  }

  async recordingStream() {
    await this.unlock();
    if (!this.#limiter) throw new Error("Audio recording is unavailable in this browser.");
    if (!this.#recording) {
      this.#recording = this.#context.createMediaStreamDestination?.();
      if (!this.#recording) throw new Error("Audio recording is unavailable in this browser.");
      this.#limiter.connect(this.#recording);
    }
    return this.#recording.stream;
  }

  async #buildGraph(context) {
    // Shared Body & Room Bus
    const bodyIn = context.createGain();
    const hp1 = new BiquadFilterNode(context, { type: "highpass", frequency: 140, Q: 0.7 });
    const hp2 = new BiquadFilterNode(context, { type: "highpass", frequency: 140, Q: 0.7 });
    const peak = new BiquadFilterNode(context, { type: "peaking", frequency: 260, Q: 0.7, gain: 8 });
    const lp = new BiquadFilterNode(context, { type: "lowpass", frequency: 750, Q: 0.8 });
    const hs = new BiquadFilterNode(context, { type: "highshelf", frequency: 2000, gain: -8 });
    const bodyDry = new GainNode(context, { gain: 0.88 });
    const convolver = new ConvolverNode(context, { buffer: makeRoomImpulse(context) });
    const roomWet = new GainNode(context, { gain: 0.22 });
    const limiter = new DynamicsCompressorNode(context, {
      threshold: -6,
      knee: 2,
      ratio: 20,
      attack: 0.002,
      release: 0.15,
    });
    const master = new GainNode(context, { gain: this.volume });

    bodyIn.connect(hp1).connect(hp2).connect(peak).connect(lp).connect(hs).connect(bodyDry);
    bodyDry.connect(limiter);
    bodyDry.connect(convolver).connect(roomWet).connect(limiter);
    limiter.connect(master).connect(context.destination);

    this.#limiter = limiter;
    this.#master = master;

    // Rasp Bus (upper leather shim buzz)
    const raspHp = new BiquadFilterNode(context, { type: "highpass", frequency: 1800, Q: 0.7 });
    const raspLp = new BiquadFilterNode(context, { type: "lowpass", frequency: 7000, Q: 0.5 });
    raspHp.connect(raspLp).connect(limiter);

    // Recorded Sample Bus (10 stereo panners)
    const sampleBus = new GainNode(context, { gain: SAMPLE_BUS_GAIN });
    sampleBus.connect(limiter);
    this.#samplePans = Array.from({ length: 10 }, (_, index) => {
      const pan = new StereoPannerNode(context, { pan: stereoPan(index, this.#fromBack) });
      pan.connect(sampleBus);
      return pan;
    });

    // Karplus-Strong AudioWorklet (for synthesized mode & fallback)
    try {
      await context.audioWorklet.addModule("./audio/ks-processor.worklet.js");
      const worklet = new AudioWorkletNode(context, "begena-ks", {
        numberOfInputs: 0,
        numberOfOutputs: 10,
        outputChannelCount: Array(10).fill(2),
        processorOptions: { voices: 10, rattle: this.rattle },
      });
      worklet.port.onmessage = event => {
        if (event.data?.type === "amp" && event.data.amps) {
          this.#synthAmps.set(event.data.amps);
        }
      };

      const curve = makeEnziraCurve();
      this.#voices = [];
      for (let i = 0; i < 10; i++) {
        const freq = this.frequency(i + 1);
        const input = new GainNode(context, { gain: 1 });
        const dry = new GainNode(context, { gain: 1 });
        const drive = new GainNode(context, { gain: 1 });
        const shaper = new WaveShaperNode(context, { curve, oversample: "2x" });
        const band = new BiquadFilterNode(context, { type: "bandpass", frequency: buzzBandFreq(freq), Q: 1 });
        const wet = new GainNode(context, { gain: 0 });
        const rasp = new GainNode(context, { gain: 0 });
        const pan = new StereoPannerNode(context, { pan: stereoPan(i, this.#fromBack) });
        const splitter = new ChannelSplitterNode(context, { numberOfOutputs: 2 });

        worklet.connect(splitter, i, 0);
        splitter.connect(input, 0);
        splitter.connect(drive, 1);
        input.connect(dry).connect(pan);
        drive.connect(shaper).connect(band).connect(wet).connect(pan);
        shaper.connect(rasp).connect(raspHp);
        pan.connect(bodyIn);

        const voice = { input, dry, drive, shaper, band, wet, rasp, pan, lastVelocity: 0.7 };
        this.#voices.push(voice);
        this.#applyBuzz(voice, 0.7, context.currentTime);
        worklet.port.postMessage({ type: "freq", voice: i, freq });
      }
      this.#worklet = worklet;
    } catch (error) {
      this.#worklet = null;
      if (!this.#samples.length) {
        this.dispatchEvent(new CustomEvent("audioerror", { detail: error }));
      }
    }
  }

  #applyBuzz(voice, velocity, atTime) {
    const buzz = this.buzz;
    voice.lastVelocity = velocity;
    voice.drive.gain.setTargetAtTime((0.8 + 3.2 * velocity) * (0.35 + 0.65 * buzz), atTime, 0.004);
    voice.wet.gain.setTargetAtTime(buzz * (0.55 + 0.45 * velocity) * 1.4, atTime, 0.004);
    voice.rasp.gain.setTargetAtTime(buzz * (0.4 + 0.6 * velocity) * 0.035, atTime, 0.004);
    voice.dry.gain.setTargetAtTime(1 - 0.4 * buzz, atTime, 0.01);
  }

  #syncFrequency(stringNumber) {
    const index = stringNumber - 1;
    const freq = this.frequency(stringNumber);
    if (!Number.isFinite(freq) || freq <= 0) return;

    this.#worklet?.port.postMessage({ type: "freq", voice: index, freq });
    const voice = this.#voices[index];
    if (voice && this.#context) {
      voice.band.frequency.setTargetAtTime(buzzBandFreq(freq), this.#context.currentTime, 0.02);
    }
    const sampleVoice = this.#sampleVoices[index];
    if (sampleVoice && this.#context) {
      sampleVoice.rate = freq / sampleVoice.hz;
      sampleVoice.src.playbackRate.setTargetAtTime(sampleVoice.rate, this.#context.currentTime, 0.07);
    }
  }

  #syncAllFrequencies() {
    for (let stringNumber = 1; stringNumber <= 10; stringNumber++) {
      this.#syncFrequency(stringNumber);
    }
  }

  #stopSample(index, atTime, tau = 0.06) {
    const voice = this.#sampleVoices[index];
    if (!voice || voice.dampAt <= atTime) return;
    voice.dampAt = atTime;
    voice.dampTau = tau;
    voice.gain.gain.setTargetAtTime(0, atTime, tau);
    try {
      voice.src.stop(atTime + tau * 8);
    } catch {}
  }

  #damp(stringNumber, tau = 0.06) {
    const index = stringNumber - 1;
    this.#worklet?.port.postMessage({ type: "damp", voice: index, tau });
    if (this.#context) this.#stopSample(index, this.#context.currentTime, tau);
  }

  #playSample(index, strength, startTime, sampleRank = 0) {
    const context = this.#context;
    const pan = this.#samplePans[index];
    if (!context || !pan || !this.#samples.length) return;

    const when = Math.max(startTime, context.currentTime);
    const freq = this.frequency(index + 1);
    const sample = this.#samples[nearestSampleIndex(this.#samples, freq, sampleRank)];
    this.#stopSample(index, when, 0.015);

    const rate = freq / sample.hz;
    const level = velocityGain(strength);
    const src = new AudioBufferSourceNode(context, { buffer: sample.buffer, playbackRate: rate });
    const gain = new GainNode(context, { gain: level });
    src.connect(gain).connect(pan);

    const voice = {
      src,
      gain,
      start: when,
      hz: sample.hz,
      rate,
      env: sample.env,
      level,
      dampAt: Infinity,
      dampTau: 1,
    };
    src.onended = () => {
      src.disconnect();
      gain.disconnect();
      if (this.#sampleVoices[index] === voice) this.#sampleVoices[index] = null;
    };
    this.#sampleVoices[index] = voice;
    src.start(when);
  }

  #sound(stringNumber, strength, delay = 0, sympathetic = false, sampleRank = 0, source = "input") {
    const context = this.#context;
    if (!context) return;
    const index = stringNumber - 1;
    const atTime = context.currentTime + delay;

    if (this.playsRecordings) {
      this.#worklet?.port.postMessage({ type: "damp", voice: index, tau: 0.015 });
      this.#playSample(index, strength, atTime, sampleRank);
    } else if (this.#worklet) {
      this.#stopSample(index, atTime, 0.015);
      const voice = this.#voices[index];
      if (voice) this.#applyBuzz(voice, strength, atTime);
      this.#worklet.port.postMessage({
        type: "pluck",
        voice: index,
        velocity: strength,
        freq: this.frequency(stringNumber),
        at: delay > 0 ? atTime : undefined,
      });
    } else if (this.#samples.length) {
      this.#playSample(index, strength, atTime, sampleRank);
    }

    if (delay > 0) {
      const timer = setTimeout(() => {
        this.dispatchEvent(new CustomEvent("pluck", { detail: { stringNumber, strength, sympathetic, source } }));
      }, delay * 1000);
      this.#timers.push(timer);
    } else {
      this.dispatchEvent(new CustomEvent("pluck", { detail: { stringNumber, strength, sympathetic, source } }));
    }
  }

  #triggerImmediate(stringNumber, strength, source) {
    const now = performance.now();
    if (this.layout === "unison" && now < (this.#recentPair.get(stringNumber) ?? 0)) return false;
    this.#sound(stringNumber, strength, 0, false, 0, source);

    if (this.layout === "unison") {
      const baseString = STRING_LABELS[stringNumber - 1];
      const [finger, baseOctave] = unisonSource(baseString);
      const companions = STRING_LABELS
        .filter(item => item.stringNumber !== stringNumber && this.active[item.stringNumber - 1] && unisonSource(item)[0] === finger)
        .sort((a, b) => Math.abs(a.stringNumber - stringNumber) - Math.abs(b.stringNumber - stringNumber) || a.stringNumber - b.stringNumber);

      let sameOctaveRank = 0;
      for (const companion of companions) {
        const distance = Math.abs(companion.stringNumber - stringNumber);
        const companionOctave = unisonSource(companion)[1];
        const sampleRank = companionOctave === baseOctave ? ++sameOctaveRank : 0;
        this.#recentPair.set(companion.stringNumber, now + 120 * distance);
        this.#sound(companion.stringNumber, strength * 0.9 ** distance, 0.008 * distance, true, sampleRank, source);
      }
    }
    return true;
  }

  pluck(stringNumber, strength = 0.78, source = "input") {
    if (!this.active[stringNumber - 1] || !STRING_LABELS[stringNumber - 1]) return false;
    strength = clamp(strength, 0, 1, 0.78);

    if (this.#context?.state === "running" && (this.#worklet || this.#samples.length)) {
      return this.#triggerImmediate(stringNumber, strength, source);
    }

    const requestedAt = performance.now();
    const generation = this.#audioGeneration;
    this.unlock()
      .then(() => {
        if (generation === this.#audioGeneration && performance.now() - requestedAt < 1000) {
          this.#triggerImmediate(stringNumber, strength, source);
        }
      })
      .catch(error => {
        this.dispatchEvent(new CustomEvent("audioerror", { detail: error }));
      });
    return true;
  }

  silence() {
    this.#audioGeneration++;
    this.stopPlayback();
    this.#worklet?.port.postMessage({ type: "dampAll", tau: 0.08 });
    const now = this.#context?.currentTime;
    if (now !== undefined) {
      for (let i = 0; i < 10; i++) this.#stopSample(i, now, 0.08);
    }
    this.#recentPair.clear();
    this.dispatchEvent(new Event("silence"));
  }

  stopPlayback() {
    for (const timer of this.#timers) clearTimeout(timer);
    this.#timers = [];
  }

  play<T extends PlaybackNote | number | [number, number?]>(sequence: T[], { onPluck, onStep, onFinish, tempo = 96, initialDelay = 0 }: PlaybackOptions<T> = {}) {
    this.silence();
    this.unlock().catch(() => {});
    const beat = 60000 / clamp(tempo, 15, 360, 96);
    const startedAt = performance.now();
    let delay = initialDelay;
    for (const [index, note] of sequence.entries()) {
      const [stringNumber, beats = 1] = typeof note === "number"
        ? [note]
        : Array.isArray(note)
          ? note
          : [note.stringNumber, note.beats];
      const duration = beat * clamp(beats, 0.125, 16, 1);
      const nextAt = startedAt + delay + duration;
      this.#timers.push(
        setTimeout(() => {
          onStep?.(index, nextAt);
          if (stringNumber && this.pluck(stringNumber, 0.78, "playback")) onPluck?.(stringNumber, note);
        }, delay),
      );
      delay += duration;
    }
    this.#timers.push(
      setTimeout(() => {
        this.#timers = [];
        onFinish?.();
      }, delay),
    );
  }
}

type InstrumentInputOptions = {
  getStringAt?: (event: PointerEvent | { clientX: number; clientY: number }) => number;
  getCrossedStrings?: (from: PointerEvent, to: PointerEvent) => number[];
  keyOrder?: () => string;
  isBlocked?: () => boolean;
};

export function bindInstrument(
  surface: HTMLElement,
  engine: BegenaEngine,
  {
    getStringAt = event => Number(document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-string]")?.dataset.string),
    getCrossedStrings,
    keyOrder = () => "thumb-first",
    isBlocked = () => Boolean(document.querySelector("dialog[open]")),
  }: InstrumentInputOptions = {},
) {
  const pointers = new Map();
  const controller = new AbortController();
  const { signal } = controller;
  const KEY_DIFF_LOCK_MS = 75;
  const KEY_SAME_LOCK_MS = 40;
  let lastInputString = 0;
  let lastInputAt = -Infinity;
  const allowInput = (stringNumber, now) => {
    const gap = stringNumber === lastInputString ? KEY_SAME_LOCK_MS : KEY_DIFF_LOCK_MS;
    if (now - lastInputAt < gap) return false;
    lastInputString = stringNumber;
    lastInputAt = now;
    return true;
  };

  window.addEventListener(
    "keydown",
    event => {
      if (isBlocked() || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
      if ((event.target as Element)?.closest?.("input:not([type=range]):not([type=checkbox]), textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
      const numberCode = /^(?:Digit|Numpad)([1-5])$/.exec(event.code);
      const letterCode = /^Key([QWERT])$/.exec(event.code);
      const key = numberCode?.[1] ?? letterCode?.[1].toLowerCase() ?? event.key.toLowerCase();
      const stringNumber = getKeyboardMap(keyOrder())[key];
      if (stringNumber) {
        event.preventDefault();
        if (!event.repeat && allowInput(stringNumber, performance.now())) {
          engine.pluck(stringNumber, event.shiftKey ? 1 : 0.75);
        }
      } else if (event.code === "Space" && !(event.target as Element)?.closest?.("button, a, [role='button'], summary")) {
        event.preventDefault();
        engine.silence();
      }
    },
    { signal },
  );

  surface.addEventListener(
    "pointerdown",
    event => {
      if (isBlocked() || event.button !== 0) return;
      const stringNumber = getStringAt(event);
      const lastPlucks = new Map([[stringNumber, event.timeStamp]]);
      pointers.set(event.pointerId, { event, stringNumber, lastPlucks });
      surface.setPointerCapture?.(event.pointerId);
      if (stringNumber && allowInput(stringNumber, performance.now())) engine.pluck(stringNumber, 0.65);
    },
    { signal },
  );

  surface.addEventListener(
    "pointermove",
    event => {
      const pointer = pointers.get(event.pointerId);
      if (!pointer) return;
      const stringNumber = getStringAt(event);
      const travelled = Math.abs(event.clientX - pointer.event.clientX);
      const elapsed = Math.max(1, event.timeStamp - pointer.event.timeStamp);
      const strength = clamp(0.2 + (0.45 * travelled) / elapsed, 0.25, 1, 0.65);
      const notes = getCrossedStrings?.(pointer.event, event) ?? [];
      if (!getCrossedStrings) {
        const deltaX = event.clientX - pointer.event.clientX;
        const deltaY = event.clientY - pointer.event.clientY;
        const steps = Math.ceil(Math.hypot(deltaX, deltaY) / 5);
        let previous = pointer.stringNumber;
        for (let step = 1; step <= steps; step++) {
          const note = step === steps
            ? stringNumber
            : getStringAt({
                clientX: pointer.event.clientX + (deltaX * step) / steps,
                clientY: pointer.event.clientY + (deltaY * step) / steps,
              });
          if (note && note !== previous) notes.push(note);
          previous = note;
        }
      }

      for (const note of notes) {
        if (event.timeStamp - (pointer.lastPlucks.get(note) ?? -Infinity) < 80) continue;
        pointer.lastPlucks.set(note, event.timeStamp);
        engine.pluck(note, strength);
      }
      pointer.event = event;
      pointer.stringNumber = stringNumber;
    },
    { signal },
  );

  for (const eventName of ["pointerup", "pointercancel", "lostpointercapture"]) {
    surface.addEventListener(eventName, event => pointers.delete((event as PointerEvent).pointerId), { signal });
  }

  surface.addEventListener(
    "click",
    event => {
      const stringNumber = Number((event.target as Element).closest?.<HTMLElement>("[data-string]")?.dataset.string);
      if (!isBlocked() && event.detail === 0 && stringNumber) engine.pluck(stringNumber, 0.75);
    },
    { signal },
  );

  return () => controller.abort();
}
