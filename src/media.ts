import { startHandInference, type HandInference } from "./hand-inference.ts";

export const FINGER_NAMES = ["thumb", "index", "middle", "ring", "pinky"] as const;
export type Finger = typeof FINGER_NAMES[number];
type Landmark = { x: number; y: number; z?: number };
type TrackedHand = {
  side: string;
  role: "play" | "damp";
  points: Landmark[];
  fist: boolean;
  progress?: Partial<Record<Finger, number>>;
};
export type CameraPluck = {
  finger: Finger;
  stringNumber: number;
  stringIndex: number;
  velocity: number;
  tip: Landmark;
  curlMs: number | null;
};

declare global {
  interface Window {
    begenaTrace?: { start(): string; stop(): string; readonly stats: unknown };
  }
}
export const FINGER_TIPS = { thumb: 4, index: 8, middle: 12, ring: 16, pinky: 20 };
export const FINGER_NUMBERS = { thumb: 1, index: 2, middle: 3, ring: 4, pinky: 5 };
export const FINGER_COLORS = {
  thumb: "#e9866e",
  index: "#e7bd5d",
  middle: "#83ba95",
  ring: "#8faedf",
  pinky: "#baa0d2",
};
export const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const PLAY_STRING_NUMBERS = [1, 4, 6, 8, 10];
const PLAY_STRING_MAP = { thumb: 1, index: 4, middle: 6, ring: 8, pinky: 10 };
const FINGER_CHAINS = {
  thumb: [0, 1, 2, 3, 4],
  index: [0, 5, 6, 7, 8],
  middle: [0, 9, 10, 11, 12],
  ring: [0, 13, 14, 15, 16],
  pinky: [0, 17, 18, 19, 20],
};
const FINGER_SCALES = { thumb: 0.45, index: 0.48, middle: 0.52, ring: 0.51, pinky: 0.44 };
const SPEED_SCALES = { thumb: 0.35, index: 0.4, middle: 0.43, ring: 0.45, pinky: 0.38 };
const COUPLED_PAIRS = [{ a: "ring", b: "pinky", bias: 1.04 }] as const;
const ADJACENT_FINGERS = {
  index: ["middle"],
  middle: ["index", "ring"],
  ring: ["middle", "pinky"],
  pinky: ["ring", "middle"],
};
const LEARN_NEIGHBORS = { thumb: ["index", "pinky"], ...ADJACENT_FINGERS };
const SAME_FINGER_COOLDOWN_MS = 85;
const OTHER_FINGER_LOCK_MS = 180;
const COUPLED_FINGER_LOCK_MS = 210;
const MIN_FINGER_TRANSITION_MS = 50;
const TRANSITION_SPEED_RATIO = 0.56;
const ARM_MOTION_LOCK_BONUS_MS = 120;
const REBOUND_FRACTION = 0.45;
const REBOUND_FULL_MS = 260;
const REBOUND_FADE_MS = 260;
const COUPLED_REF_DEG = 18;
const COUPLED_REF_SPEED = 120;
const COUPLED_DEFER_MS = 50;
const SYMPATHETIC_LEAD_RATIO = 1.3;

function isCoupledPair(a, b) {
  return COUPLED_PAIRS.some(p => (p.a === a && p.b === b) || (p.b === a && p.a === b));
}


const clamp = (value, min, max) => (value < min ? min : value > max ? max : value);
const lerp = (a, b, t) => a + (b - a) * t;

function vecSub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: (a.z ?? 0) - (b.z ?? 0) };
}

function vecDist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
}

function angleBetweenDeg(u, v) {
  const magU = Math.hypot(u.x, u.y, u.z);
  const magV = Math.hypot(v.x, v.y, v.z);
  if (magU < 1e-9 || magV < 1e-9) return 0;
  const cos = clamp((u.x * v.x + u.y * v.y + u.z * v.z) / (magU * magV), -1, 1);
  return (Math.acos(cos) * 180) / Math.PI;
}

function projectOut(v, axis) {
  const d = v.x * axis.x + v.y * axis.y + v.z * axis.z;
  return { x: v.x - d * axis.x, y: v.y - d * axis.y, z: v.z - d * axis.z };
}

function vecCross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function vecNorm(v) {
  const len = Math.hypot(v.x, v.y, v.z);
  return len < 1e-9 ? null : { x: v.x / len, y: v.y / len, z: v.z / len };
}

// Uses the full palm span (wrist, index/middle/pinky MCPs) for smoothed diagnostic
// palm-orientation telemetry.
function computePalmBasis(landmarks) {
  const wrist = landmarks[0];
  const idxMcp = landmarks[5];
  const midMcp = landmarks[9];
  const pinkyMcp = landmarks[17];
  if (!wrist || !idxMcp || !midMcp || !pinkyMcp) return null;
  const up = vecNorm(vecSub(midMcp, wrist));
  if (!up) return null;
  const across = vecNorm(projectOut(vecSub(pinkyMcp, idxMcp), up));
  if (!across) return null;
  const normal = vecNorm(vecCross(up, across));
  if (!normal) return null;
  return { up, across, normal };
}

// MCP flexion measured against the palm's long axis (wrist -> middle knuckle) inside the
// flexion plane. Projecting out the knuckle line removes sideways spread while preserving
// full pinky curl sensitivity during real flexion.
function mcpFlexDeg(landmarks, finger) {
  const wrist = landmarks[0];
  const midMcp = landmarks[9];
  const idxMcp = landmarks[5];
  const pinkyMcp = landmarks[17];
  const chain = FINGER_CHAINS[finger];
  const mcp = landmarks[chain[1]];
  const pip = landmarks[chain[2]];
  if (!wrist || !midMcp || !idxMcp || !pinkyMcp || !mcp || !pip) return NaN;
  const lateral = vecSub(pinkyMcp, idxMcp);
  const latLen = Math.hypot(lateral.x, lateral.y, lateral.z);
  if (latLen < 1e-9) return NaN;
  const axis = { x: lateral.x / latLen, y: lateral.y / latLen, z: lateral.z / latLen };
  return angleBetweenDeg(projectOut(vecSub(midMcp, wrist), axis), projectOut(vecSub(pip, mcp), axis));
}

export function fingerCurlDeg(landmarks, finger) {
  const chain = FINGER_CHAINS[finger];
  let total = 0;
  let start = 0;
  if (finger !== "thumb") {
    const mcp = mcpFlexDeg(landmarks, finger);
    if (Number.isFinite(mcp)) {
      total = mcp;
      start = 1;
    }
  }
  for (let i = start; i < chain.length - 2; i++) {
    const p0 = landmarks[chain[i]];
    const p1 = landmarks[chain[i + 1]];
    const p2 = landmarks[chain[i + 2]];
    if (!p0 || !p1 || !p2) return 0;
    total += angleBetweenDeg(vecSub(p1, p0), vecSub(p2, p1));
  }
  return total;
}

export function isFist(landmarks) {
  const wrist = landmarks[0];
  if (!wrist) return false;
  const pairs = [[8, 6], [12, 10], [16, 14], [20, 18]];
  let folded = 0;
  for (const [tipIdx, pipIdx] of pairs) {
    const tip = landmarks[tipIdx];
    const pip = landmarks[pipIdx];
    if (tip && pip && vecDist(tip, wrist) < vecDist(pip, wrist)) folded++;
  }
  return folded >= 3;
}

type CurlBout = {
  peak: number;
  peakSpeed: number;
  fired: boolean;
  neighborNorm: number;
  startedAt: number;
  frames: number;
};

export class FingerDetector {
  declare scale: number;
  declare speedScale: number;
  declare sensitivity: number;
  declare gain: number;
  declare noise: number;
  declare smoothed: number;
  declare baseline: number;
  declare restBaseline: number;
  declare lastT: number;
  declare progress: number;
  declare speed: number;
  declare excursion: number;
  declare peakSpeed: number;
  declare strikePeak: number;
  declare lastStrikeAt: number;
  declare strikeBase: number;
  declare lastAmp: number;
  declare armed: boolean;
  declare frames: number;
  declare bout: CurlBout | null;
  declare finishedBout: CurlBout | null;
  declare raw1: number;
  declare raw2: number;

  static BASELINE_DRIFT_DEG_PER_S = 30;
  static BASELINE_DROP_DEG_PER_S = 120;
  static SPEED_RANGE_DEG_PER_S = 900;
  static MIN_REPEAT_MS = 95;

  static GAIN_FLOOR = 0.8;

  constructor(scale = 1, speedScale = scale) {
    this.scale = scale;
    this.speedScale = speedScale;
    this.sensitivity = 0.5;
    // Per-finger threshold multiplier learned from near-miss curls. It survives reset()
    // so a hand dropping out of frame does not throw away what was learned.
    this.gain = 1;
    this.noise = 3; // degrees; conservative prior until real jitter is measured
    this.reset();
  }

  baseThreshold() {
    return lerp(40, 14, this.sensitivity) * this.scale;
  }

  threshold() {
    return this.baseThreshold() * this.gain;
  }

  minSpeed() {
    return lerp(260, 90, this.sensitivity) * this.speedScale * this.gain;
  }

  reset() {
    this.smoothed = NaN;
    this.baseline = 0;
    this.restBaseline = 0;
    this.lastT = 0;
    this.progress = 0;
    this.speed = 0;
    this.excursion = 0;
    this.peakSpeed = 0;
    this.strikePeak = 0;
    this.lastStrikeAt = -Infinity;
    this.strikeBase = 0;
    this.lastAmp = 0;
    this.armed = false;
    this.frames = 0;
    this.bout = null;
    this.finishedBout = null;
    this.raw1 = NaN;
    this.raw2 = NaN;
  }

  // Frame-to-frame tracking jitter, in degrees (std-dev estimate), from the second
  // difference of the raw angle. Smooth deliberate curls add little to it, and any they
  // do add only makes the learner more cautious.
  trackJitter(angleDeg) {
    if (Number.isFinite(this.raw2)) {
      const second = Math.abs(angleDeg - 2 * this.raw1 + this.raw2) / 1.95;
      this.noise += 0.03 * (Math.min(second, this.noise * 8 + 1) - this.noise);
    }
    this.raw2 = this.raw1;
    this.raw1 = angleDeg;
  }

  // A bout is one curl-and-release movement. Finished bouts feed the gain learner.
  trackBout(excursion, thresh, nowMs) {
    if (!this.bout) {
      if (excursion >= thresh * 0.4 && this.speed > 0) {
        this.bout = { peak: excursion, peakSpeed: this.peakSpeed, fired: false, neighborNorm: 0, startedAt: nowMs, frames: 1 };
      }
      return;
    }
    this.bout.frames++;
    this.bout.peak = Math.max(this.bout.peak, excursion);
    this.bout.peakSpeed = Math.max(this.bout.peakSpeed, this.peakSpeed);
    if (excursion < thresh * 0.3) {
      this.finishedBout = this.bout;
      this.bout = null;
    }
  }

  takeFinishedBout() {
    const bout = this.finishedBout;
    this.finishedBout = null;
    return bout;
  }

  get isArmed() {
    return this.armed;
  }

  disarm() {
    this.armed = false;
    if (Number.isFinite(this.smoothed)) this.strikePeak = this.smoothed;
    this.lastStrikeAt = -Infinity;
    this.lastAmp = 0;
  }

  markStruck(nowMs) {
    this.armed = false;
    this.strikePeak = Number.isFinite(this.smoothed) ? this.smoothed : 0;
    this.strikeBase = this.baseline;
    this.lastStrikeAt = nowMs;
  }

  isOpen() {
    return this.smoothed - this.restBaseline < this.threshold() * 0.5;
  }

  velocityFor(speed) {
    return clamp(0.2 + (0.8 * (speed - this.minSpeed())) / FingerDetector.SPEED_RANGE_DEG_PER_S, 0.12, 1);
  }

  update(angleDeg, nowMs, armMotion = 0, thresholdScale = 1) {
    if (!Number.isFinite(angleDeg)) return null;
    if (!Number.isFinite(this.smoothed)) {
      this.smoothed = angleDeg;
      this.baseline = angleDeg;
      this.restBaseline = angleDeg;
      this.lastT = nowMs;
      this.frames = 1;
      return null;
    }

    const motion = clamp(Number.isFinite(armMotion) ? armMotion : 0, 0, 1);
    const dt = clamp((nowMs - this.lastT) / 1000, 1 / 240, 0.25);
    this.lastT = nowMs;
    const prevRaw = this.raw1;
    this.trackJitter(angleDeg);
    const prev = this.smoothed;
    this.smoothed = prev + 0.7 * (angleDeg - prev);
    const speed = (this.smoothed - prev) / dt;
    this.speed = speed;
    this.peakSpeed = Math.max(speed, this.peakSpeed * Math.exp(-dt / 0.12));

    const baseThresh = this.threshold();
    const motionAdd = Math.min(baseThresh * 0.35, 6, Math.max(0, 39 - baseThresh)) * motion;
    const thresh = baseThresh * thresholdScale + motionAdd;
    const minSpd = this.minSpeed() * (1 + 0.22 * motion);
    const driftRate = FingerDetector.BASELINE_DRIFT_DEG_PER_S + 40 * motion;
    const driftLimit = minSpd * (0.5 + 0.12 * motion);
    const drift = Math.abs(speed) < driftLimit ? driftRate * dt : 0;
    const dropCap = this.frames < 4 ? Infinity : FingerDetector.BASELINE_DROP_DEG_PER_S * dt;
    const nextRest = this.smoothed < this.restBaseline
      ? Math.max(this.smoothed, this.restBaseline - dropCap)
      : Math.min(this.smoothed, this.restBaseline + drift);
    this.restBaseline = nextRest;
    this.baseline = this.smoothed < this.baseline
      ? Math.max(this.restBaseline, this.smoothed)
      : Math.min(this.smoothed, this.baseline + drift);

    const excursion = this.smoothed - this.baseline;
    this.excursion = excursion;
    const sinceStrike = nowMs - this.lastStrikeAt;
    const isRepeat = sinceStrike <= 750;
    let activeThresh = isRepeat
      ? Math.min(thresh, Math.max(10, this.noise * 3.5, thresh * 0.78))
      : thresh;
    // A small bump right after a firm pluck is almost always the finger rebounding or the
    // neighbours settling, not a new note. For a short window a repeat has to be a real fraction
    // of the pluck it follows (capped so a deliberate re-pluck never needs much more than usual).
    if (isRepeat && this.lastAmp > 0) {
      const settle = clamp(1 - (sinceStrike - REBOUND_FULL_MS) / REBOUND_FADE_MS, 0, 1);
      activeThresh = Math.max(activeThresh, Math.min(this.lastAmp * REBOUND_FRACTION * settle, thresh * 1.6));
    }
    const rawExcursion = angleDeg - this.baseline;
    const prevRawExcursion = Number.isFinite(prevRaw) ? prevRaw - this.baseline : 0;
    // A one-frame tracking glitch lifts the smoothed curl over the threshold for a frame. Real
    // curls are already underway on the previous frame, unless the flick is huge.
    const sustained = prevRawExcursion >= activeThresh * 0.25 || rawExcursion >= activeThresh * 2.2;
    const activeMinSpd = isRepeat ? minSpd * 0.78 : minSpd;
    this.progress = clamp(excursion / activeThresh, 0, 1);
    this.frames++;
    this.trackBout(excursion, baseThresh, nowMs);

    if (!this.armed) {
      this.strikePeak = Math.max(this.strikePeak, this.smoothed);
      const rebound = this.strikePeak - this.smoothed;
      const fullOpen = this.smoothed - this.restBaseline < baseThresh * 0.5;
      const reboundNeed = Math.max(9.5, baseThresh * 0.5);
      // Both of the last two raw frames must sit below the peak, otherwise a one-frame
      // dropout in the tracking looks like a release followed by a fresh curl.
      const reboundRaw = this.strikePeak - Math.max(angleDeg, Number.isFinite(prevRaw) ? prevRaw : angleDeg);
      const partialRebound = rebound >= reboundNeed && reboundRaw >= reboundNeed * 0.8 && speed <= 0;
      if (fullOpen || partialRebound) {
        this.armed = true;
        this.lastAmp = Math.max(0, this.strikePeak - this.strikeBase);
        if (!fullOpen) {
          this.baseline = this.smoothed;
          this.excursion = 0;
          this.progress = 0;
        } else {
          this.baseline = this.restBaseline;
        }
        this.peakSpeed = 0;
      }
      return null;
    }
    if (
      this.frames > 2 &&
      sinceStrike >= FingerDetector.MIN_REPEAT_MS &&
      excursion >= activeThresh &&
      this.peakSpeed >= activeMinSpd &&
      speed > 0 &&
      sustained
    ) {
      this.armed = false;
      this.strikePeak = this.smoothed;
      this.strikeBase = this.baseline;
      this.lastStrikeAt = nowMs;
      if (this.bout) this.bout.fired = true;
      return { velocity: this.velocityFor(this.peakSpeed), speed: this.peakSpeed };
    }
    return null;
  }
}

export function filterSimultaneous(candidates, ratio = 0.55) {
  if (candidates.length < 2) return candidates;
  const maxSpeed = Math.max(...candidates.map(c => c.speed));
  return candidates.filter(c => c.speed >= maxSpeed * ratio);
}

export function filterSympathetic(candidates, getState, excRatio = 1.22, spdRatio = 1.1) {
  return candidates.filter(candidate => {
    const self = getState(candidate.finger);
    const selfExc = self.excursion ?? self.amount ?? 0;
    const selfSpd = self.peakSpeed ?? candidate.speed ?? 0;
    return !(ADJACENT_FINGERS[candidate.finger] ?? []).some(neighbor => {
      if (isCoupledPair(candidate.finger, neighbor)) return false;
      const state = getState(neighbor);
      const nbExc = state.excursion ?? state.amount ?? 0;
      const nbSpd = state.peakSpeed ?? 0;
      const effExcRatio = candidate.finger === "pinky" && neighbor === "middle" ? 1.45 : excRatio;
      return state.moving && nbExc >= effExcRatio * selfExc && nbSpd >= spdRatio * selfSpd;
    });
  });
}

export function createHandProcessor({ playingHand = "Left", sensitivity = 0.1 } = {}) {
  const detectors = Object.fromEntries(
    // Thumb, ring, and pinky curls cover shorter angular excursions and speeds.
    FINGER_NAMES.map(finger => [
      finger,
      new FingerDetector(FINGER_SCALES[finger], SPEED_SCALES[finger]),
    ]),
  );
  let activeHand = playingHand === "Right" ? "Right" : "Left";
  let cooldownUntil = new Float64Array(10);
  const neighborLockUntil = Object.fromEntries(FINGER_NAMES.map(finger => [finger, 0]));
  let fistFrames = 0;
  let openFrames = 0;
  let fistOn = false;
  let playSeen = false;
  let pairLocked = COUPLED_PAIRS.map(() => false);
  let pairLockedAt = COUPLED_PAIRS.map(() => 0);
  let pairWinner = COUPLED_PAIRS.map(() => null);
  let pairDefer = COUPLED_PAIRS.map(() => 0);
  let lastPluckAt = -Infinity;
  let lastPluckFinger = null;
  let lastPluckPeak = 0;
  let lastPluckSpeed = 0;
  let smoothPalm = null;
  let prevSmoothPalmAt = 0;
  let palmTurnRate = 0;
  let prevPalm2d = null;
  let prevPalmLen2d = 0;
  let prevPalm2dAt = 0;
  let armMoveSpeed = 0;
  let armMotion = 0;

  // Gain learner. When a finger makes a clear, quick curl that leads its neighbours but
  // stops short of the threshold, and nothing else played, the camera is probably
  // under-reading that finger. Lower its threshold toward that curl, never below
  // GAIN_FLOOR. Curls that overshoot the threshold by a wide margin ease it back up.
  function learnFromBouts(nowMs) {
    if (palmTurnRate >= 60 || armMotion > 0.2) {
      for (const finger of FINGER_NAMES) detectors[finger].takeFinishedBout();
      return;
    }
    for (const finger of FINGER_NAMES) {
      const det = detectors[finger];
      if (det.bout) {
        for (const nb of FINGER_NAMES) {
          if (nb === finger) continue;
          const nbDet = detectors[nb];
          det.bout.neighborNorm = Math.max(det.bout.neighborNorm, nbDet.excursion / nbDet.threshold());
        }
      }
      const bout = det.takeFinishedBout();
      // The thumb's short chain is the jitteriest signal, so it keeps its fixed threshold.
      if (!bout || finger === "thumb") continue;
      const thresh = det.threshold();
      const norm = bout.peak / thresh;
      if (bout.fired) {
        if (norm > 1.8) det.gain = Math.min(1, det.gain + 0.05);
        continue;
      }
      const duration = nowMs - bout.startedAt;
      const deliberate =
        norm >= 0.55 &&
        norm < 1 &&
        bout.frames >= 4 &&
        duration >= 120 &&
        duration < 900 &&
        bout.peak >= det.noise * 5 &&
        bout.peakSpeed >= det.minSpeed() * 0.7 &&
        bout.neighborNorm < 0.45 &&
        nowMs - lastPluckAt > duration + 150;
      if (!deliberate) continue;
      // Aim the threshold just under this curl, but keep it well clear of resting jitter.
      const target = Math.max(bout.peak / 1.15, det.noise * 5) / det.baseThreshold();
      if (target < det.gain) {
        det.gain = Math.max(FingerDetector.GAIN_FLOOR, det.gain + 0.5 * (target - det.gain));
      }
    }
  }
  function setSensitivity(next) {
    const val = clamp(Number.isFinite(next) ? next : 0.1, 0, 1);
    for (const finger of FINGER_NAMES) {
      detectors[finger].sensitivity = val;
      detectors[finger].gain = 1;
    }
  }

  function resetDetectors() {
    lastPluckFinger = null;
    lastPluckAt = -Infinity;
    lastPluckPeak = 0;
    lastPluckSpeed = 0;
    for (const finger of FINGER_NAMES) {
      detectors[finger].reset();
      neighborLockUntil[finger] = 0;
    }
    pairLocked = COUPLED_PAIRS.map(() => false);
    pairLockedAt = COUPLED_PAIRS.map(() => 0);
    pairWinner = COUPLED_PAIRS.map(() => null);
    pairDefer = COUPLED_PAIRS.map(() => 0);
    smoothPalm = null;
    prevSmoothPalmAt = 0;
    palmTurnRate = 0;
    prevPalm2d = null;
    prevPalmLen2d = 0;
    prevPalm2dAt = 0;
    armMoveSpeed = 0;
    armMotion = 0;
  }

  function dedupeAdjacent(candidates) {
    if (candidates.length < 2) return candidates;
    const dominance = item => detectors[item.finger].excursion * 3 + item.speed;
    const sorted = [...candidates].sort((a, b) => dominance(b) - dominance(a));
    const kept = [];
    for (const item of sorted) {
      const conflict = kept.some(k => (ADJACENT_FINGERS[k.finger] ?? []).includes(item.finger));
      if (!conflict) kept.push(item);
    }
    return kept;
  }

  function setPlayingHand(hand) {
    const normalized = /^right$/i.test(String(hand)) ? "Right" : "Left";
    if (normalized !== activeHand) {
      activeHand = normalized;
      resetDetectors();
    }
  }

  function reset() {
    resetDetectors();
    cooldownUntil.fill(0);
    fistFrames = 0;
    openFrames = 0;
    fistOn = false;
    playSeen = false;
  }

  function isIndependentCurl(finger, nowMs) {
    // Keep the lock for dragged fingers, but allow a strong curl once the
    // previous finger has started releasing.
    if (!lastPluckFinger || finger === lastPluckFinger || nowMs - lastPluckAt < MIN_FINGER_TRANSITION_MS) return false;
    const prior = detectors[lastPluckFinger];
    const next = detectors[finger];
    return (prior.excursion < lastPluckPeak * 0.45 || prior.speed < -20) &&
      next.excursion >= lastPluckPeak * 0.68 &&
      next.speed > 0 && next.peakSpeed >= Math.max(150, lastPluckSpeed * TRANSITION_SPEED_RATIO);
  }

  function resolveCoupled(candidates, nowMs) {
    let list = candidates;
    COUPLED_PAIRS.forEach(({ a, b, bias }, idx) => {
      const detA = detectors[a];
      const detB = detectors[b];
      const matched = list.filter(item => item.finger === a || item.finger === b);
      const handoff = matched.find(item =>
        isCoupledPair(item.finger, lastPluckFinger) && isIndependentCurl(item.finger, nowMs)
      );
      if (handoff) {
        pairLocked[idx] = true;
        pairWinner[idx] = handoff.finger;
        pairLockedAt[idx] = nowMs;
        pairDefer[idx] = 0;
        list = list.filter(item => !matched.includes(item) || item === handoff);
        return;
      }
      if (pairLocked[idx]) {
        const winner = pairWinner[idx];
        const partner = winner === a ? b : a;
        const detWinner = winner ? detectors[winner] : null;
        const follow = matched.find(item => item.finger === partner);
        if ((detWinner ? detWinner.isOpen() : detA.isOpen() && detB.isOpen()) || nowMs - pairLockedAt[idx] > 280) {
          pairLocked[idx] = false;
          pairDefer[idx] = 0;
          pairWinner[idx] = null;
        } else {
          // Recheck a rejected curl if it grows into a separate movement.
          if (follow) {
            detectors[partner].armed = true;
            detectors[partner].lastStrikeAt = follow.prevStrikeAt;
          }
          const repeat = winner ? matched.find(item => item.finger === winner) : null;
          list = list.filter(item => !matched.includes(item));
          if (repeat) {
            list.push(repeat);
            pairLockedAt[idx] = nowMs;
          }
          return;
        }
      }
      if (!matched.length) {
        pairDefer[idx] = 0;
        return;
      }
      // Normalising by each finger's own threshold alone favours the pinky (smaller threshold)
      // even when the ring finger clearly leads and drags it along. Blend in the raw curl so
      // the finger that actually moved further wins.
      const lead = (det, gainBias) => {
        const blend = (norm, raw) => Math.pow(Math.max(0, norm), 0.35) * Math.pow(Math.max(0, raw), 0.65);
        const exc = blend(det.excursion / det.threshold(), det.excursion / COUPLED_REF_DEG);
        const spd = blend(det.peakSpeed / det.minSpeed(), det.peakSpeed / COUPLED_REF_SPEED);
        return (exc + spd * 0.35) * gainBias;
      };
      const scoreA = lead(detA, 1);
      const scoreB = lead(detB, bias);
      if (matched.length === 1 && matched[0].finger === b) {
        if (
          detA.speed < -40 &&
          detA.excursion > detB.excursion &&
          detB.excursion < detB.threshold() * 1.35 &&
          detB.speed < detB.minSpeed() * 1.2
        ) {
          detB.disarm();
          list = list.filter(item => !matched.includes(item));
          pairDefer[idx] = 0;
          return;
        }
        // Hold the pinky back briefly while the ring finger is visibly leading. Measured in
        // time rather than frames so a 60 fps camera gets the same grace as a 30 fps one.
        if (
          detA.speed > detA.minSpeed() * 0.55 &&
          scoreA > scoreB * 0.92 &&
          (!pairDefer[idx] || nowMs - pairDefer[idx] <= COUPLED_DEFER_MS)
        ) {
          pairDefer[idx] = pairDefer[idx] || nowMs || 1;
          detB.armed = true;
          detB.lastStrikeAt = -Infinity;
          list = list.filter(item => !matched.includes(item));
          return;
        }
      }
      pairDefer[idx] = 0;
      const winner = scoreB >= scoreA ? b : a;
      const winnerItem = matched.find(item => item.finger === winner);
      const rejected = matched.find(item => item.finger !== winner);
      if (rejected) {
        detectors[rejected.finger].armed = true;
        detectors[rejected.finger].lastStrikeAt = rejected.prevStrikeAt;
      }
      const prevStrikeAt = winnerItem?.prevStrikeAt ?? detectors[winner].lastStrikeAt;
      const peakSpeed = Math.max(...matched.map(item => item.speed), detectors[winner].peakSpeed);
      list = list.filter(item => !matched.includes(item));
      list.push({
        finger: winner,
        speed: peakSpeed,
        velocity: detectors[winner].velocityFor(peakSpeed),
        prevStrikeAt,
      });
      detectors[winner].markStruck(nowMs);
      pairLocked[idx] = true;
      pairLockedAt[idx] = nowMs;
      pairWinner[idx] = winner;
    });
    return list;
  }

  function process(result, nowMs, mirrored = false) {
    const classifications = result.handedness ?? result.handednesses;
    const rawHands = (result.landmarks ?? []).map((points, index) => {
      const top = classifications?.[index]?.[0];
      return {
        landmarks: points,
        world: result.worldLandmarks?.[index],
        side: top?.categoryName === "Right" ? "Right" : "Left",
        score: top?.score ?? 0,
      };
    });

    if (rawHands.length === 2 && rawHands[0].side === rawHands[1].side) {
      const weaker = rawHands[0].score < rawHands[1].score ? rawHands[0] : rawHands[1];
      weaker.side = weaker.side === "Left" ? "Right" : "Left";
    }

    const frame = {
      hands: [] as TrackedHand[],
      plucks: [] as CameraPluck[],
      dampStart: false,
      damping: fistOn,
    };
    let sawPlayHand = false;
    let sawDampFist = false;

    for (const hand of rawHands) {
      const metricPoints = hand.world?.length === 21 ? hand.world : hand.landmarks;
      const viewPoints = hand.landmarks.map(pt => ({ x: mirrored ? 1 - pt.x : pt.x, y: pt.y, z: pt.z ?? 0 }));
      const role = hand.side === activeHand ? "play" : "damp";
      const fist = isFist(metricPoints);
      const entry: TrackedHand = { side: hand.side, role, points: viewPoints, fist };

      if (role === "play" && !sawPlayHand) {
        sawPlayHand = true;
        const palm = computePalmBasis(metricPoints);
        if (palm) {
          if (!smoothPalm) {
            smoothPalm = palm;
            palmTurnRate = 0;
          } else {
            const palmDt = clamp((nowMs - prevSmoothPalmAt) / 1000, 1 / 240, 0.25);
            const blendUp = vecNorm({
              x: lerp(smoothPalm.up.x, palm.up.x, 0.14),
              y: lerp(smoothPalm.up.y, palm.up.y, 0.14),
              z: lerp(smoothPalm.up.z, palm.up.z, 0.14),
            });
            const blendAcrossRaw = {
              x: lerp(smoothPalm.across.x, palm.across.x, 0.14),
              y: lerp(smoothPalm.across.y, palm.across.y, 0.14),
              z: lerp(smoothPalm.across.z, palm.across.z, 0.14),
            };
            const blendAcross = blendUp ? vecNorm(projectOut(blendAcrossRaw, blendUp)) : null;
            const blendNormal = blendUp && blendAcross ? vecNorm(vecCross(blendUp, blendAcross)) : null;
            if (blendUp && blendAcross && blendNormal) {
              const turnDeg = Math.max(
                angleBetweenDeg(smoothPalm.up, blendUp),
                angleBetweenDeg(smoothPalm.across, blendAcross),
                angleBetweenDeg(smoothPalm.normal, blendNormal),
              );
              const instantRate = turnDeg / palmDt;
              palmTurnRate = palmTurnRate * 0.7 + instantRate * 0.3;
              smoothPalm = { up: blendUp, across: blendAcross, normal: blendNormal };
            }
          }
          prevSmoothPalmAt = nowMs;
        } else {
          palmTurnRate = 0;
          smoothPalm = null;
        }

        const w2 = viewPoints[0];
        const m2 = viewPoints[9];
        if (w2 && m2) {
          const palm2d = { x: (w2.x + m2.x) * 0.5, y: (w2.y + m2.y) * 0.5 };
          const palmLen2d = Math.max(0.05, Math.hypot(m2.x - w2.x, m2.y - w2.y));
          if (prevPalm2d) {
            const moveDt = clamp((nowMs - prevPalm2dAt) / 1000, 1 / 240, 0.25);
            const transRate = Math.hypot(palm2d.x - prevPalm2d.x, palm2d.y - prevPalm2d.y) / palmLen2d / moveDt;
            const zoomRate = Math.abs(palmLen2d - prevPalmLen2d) / palmLen2d / moveDt;
            const rawSpeed = Math.hypot(transRate, zoomRate * 1.5);
            armMoveSpeed = rawSpeed > armMoveSpeed
              ? lerp(armMoveSpeed, rawSpeed, 0.45)
              : armMoveSpeed * Math.exp(-moveDt / 0.14);
          } else {
            armMoveSpeed = 0;
          }
          prevPalm2d = palm2d;
          prevPalmLen2d = palmLen2d;
          prevPalm2dAt = nowMs;
          armMotion = clamp((armMoveSpeed - 0.45) / 1.8, 0, 1);
        } else {
          prevPalm2d = null;
          armMoveSpeed = 0;
          armMotion = 0;
        }

        const candidates = [];
        const progress = {};
        const angles = Object.fromEntries(FINGER_NAMES.map(finger => [finger, fingerCurlDeg(metricPoints, finger)]));
        for (const finger of FINGER_NAMES) {
          const detector = detectors[finger];
          const isolatedIndex = finger === "index" && FINGER_NAMES.every(other =>
            other === finger || angles[other] - detectors[other].baseline < detectors[other].threshold() * 0.55
          );
          const prevStrikeAt = detector.lastStrikeAt;
          const strike = detector.update(angles[finger], nowMs, armMotion, isolatedIndex ? 0.88 : 1);
          progress[finger] = detector.progress;
          if (strike) candidates.push({ ...strike, finger, prevStrikeAt });
        }
        if (lastPluckFinger) {
          lastPluckPeak = Math.max(lastPluckPeak, detectors[lastPluckFinger].excursion);
          lastPluckSpeed = Math.max(lastPluckSpeed, detectors[lastPluckFinger].speed);
        }
        entry.progress = progress;
        learnFromBouts(nowMs);

        if (candidates.length > 0) {
          const coCrossed = FINGER_NAMES.filter(f => {
            const d = detectors[f];
            return d.excursion >= d.threshold() && d.speed > d.minSpeed() * 0.5;
          });
          const coGroups =
            coCrossed.length - (coCrossed.includes("ring") && coCrossed.includes("pinky") ? 1 : 0);
          if (coGroups >= 3) {
            // Three or more fingers crossing together is usually a whole-hand movement. But a
            // finger that clearly leads while its neighbours sympathetically follow is still a
            // pluck, so let an unmistakable leader through and silence only the followers.
            const dom = f => {
              const d = detectors[f];
              return (d.excursion / d.threshold()) * 1.4 + (d.peakSpeed / d.minSpeed()) * 0.6;
            };
            const pairBest = f =>
              (f === "ring" || f === "pinky") && coCrossed.includes("ring") && coCrossed.includes("pinky")
                ? Math.max(dom("ring"), dom("pinky"))
                : dom(f);
            const ranked = coCrossed
              .filter(f => !(f === "pinky" && coCrossed.includes("ring")))
              .sort((x, y) => pairBest(y) - pairBest(x));
            const leader = ranked[0];
            const leaderGroup = f => f === leader || isCoupledPair(f, leader);
            const leads =
              leader !== "thumb" &&
              pairBest(leader) >= pairBest(ranked[1]) * SYMPATHETIC_LEAD_RATIO &&
              candidates.some(c => leaderGroup(c.finger));
            if (leads) {
              for (const f of coCrossed) if (!leaderGroup(f)) detectors[f].disarm();
              for (let i = candidates.length - 1; i >= 0; i--) {
                if (!leaderGroup(candidates[i].finger)) candidates.splice(i, 1);
              }
            } else {
              for (const f of coCrossed) detectors[f].disarm();
              for (const f of FINGER_NAMES) {
                neighborLockUntil[f] = Math.max(neighborLockUntil[f], nowMs + OTHER_FINGER_LOCK_MS);
              }
              candidates.length = 0;
            }
          }
        }

        let filtered = filterSympathetic(
          filterSimultaneous(resolveCoupled(candidates, nowMs)),
          finger => {
            const det = detectors[finger];
            return {
              excursion: det.excursion,
              peakSpeed: det.peakSpeed,
              moving: det.speed > 0 && det.peakSpeed >= det.minSpeed() * 0.55,
            };
          },
        );

        // Whole-hand monophonic arbitration: suppress a weaker simultaneous trigger only if
        // another armed, unlocked finger is actively leading much harder.
        filtered = filtered.filter(candidate => {
          const selfDet = detectors[candidate.finger];
          const selfNormExc = selfDet.excursion / selfDet.threshold();
          const selfNormSpd = (selfDet.peakSpeed || candidate.speed || 0) / selfDet.minSpeed();
          return !FINGER_NAMES.some(other => {
            if (other === candidate.finger) return false;
            const otherDet = detectors[other];
            if (!otherDet.isArmed || nowMs < neighborLockUntil[other]) return false;
            if (otherDet.speed <= otherDet.minSpeed() * 0.5) return false;
            const otherNormExc = otherDet.excursion / otherDet.threshold();
            const otherNormSpd = otherDet.peakSpeed / otherDet.minSpeed();
            return otherNormExc >= selfNormExc * 1.45 && otherNormSpd >= selfNormSpd * 1.25;
          });
        });

        const fingerDomScore = finger => {
          const det = detectors[finger];
          return (det.excursion / det.threshold()) * 1.4 + (det.peakSpeed / det.minSpeed()) * 0.6;
        };

        if (filtered.length >= 3) {
          for (const item of filtered) detectors[item.finger].disarm();
          for (const f of FINGER_NAMES) {
            neighborLockUntil[f] = Math.max(neighborLockUntil[f], nowMs + OTHER_FINGER_LOCK_MS);
          }
          filtered = [];
        } else if (filtered.length === 2) {
          filtered.sort((a, b) => fingerDomScore(b.finger) - fingerDomScore(a.finger));
          const [winner, runnerUp] = filtered;
          detectors[runnerUp.finger].disarm();
          if (fingerDomScore(winner.finger) < fingerDomScore(runnerUp.finger) * 1.35) {
            detectors[winner.finger].disarm();
            for (const f of FINGER_NAMES) {
              neighborLockUntil[f] = Math.max(neighborLockUntil[f], nowMs + OTHER_FINGER_LOCK_MS);
            }
            filtered = [];
          } else {
            filtered = [winner];
          }
        } else if (filtered.length === 1 && nowMs >= neighborLockUntil[filtered[0].finger]) {
          const winner = filtered[0];
          const winnerScore = fingerDomScore(winner.finger);
          const tiedOther = FINGER_NAMES.find(other => {
            if (other === winner.finger || isCoupledPair(winner.finger, other)) return false;
            const otherDet = detectors[other];
            if (!otherDet.isArmed || nowMs < neighborLockUntil[other]) return false;
            if (otherDet.speed <= otherDet.minSpeed() * 0.65) return false;
            if (otherDet.excursion < otherDet.threshold() * 0.78) return false;
            return winnerScore < fingerDomScore(other) * 1.35;
          });
          if (tiedOther) {
            detectors[winner.finger].disarm();
            detectors[tiedOther].disarm();
            for (const f of FINGER_NAMES) {
              neighborLockUntil[f] = Math.max(neighborLockUntil[f], nowMs + OTHER_FINGER_LOCK_MS);
            }
            filtered = [];
          }
        }
        filtered = dedupeAdjacent(filtered);

        for (const strike of filtered) {
          const lockRemaining = neighborLockUntil[strike.finger] - nowMs;
          if (lockRemaining > 0 && !isIndependentCurl(strike.finger, nowMs)) {
            const strongRise = lastPluckFinger && detectors[strike.finger].peakSpeed > lastPluckSpeed * TRANSITION_SPEED_RATIO;
            if (lockRemaining <= 60 || strongRise) {
              detectors[strike.finger].armed = true;
              detectors[strike.finger].lastStrikeAt = Number.isFinite(strike.prevStrikeAt)
                ? strike.prevStrikeAt
                : -Infinity;
              COUPLED_PAIRS.forEach((_, idx) => {
                if (pairLocked[idx] && pairWinner[idx] === strike.finger && pairLockedAt[idx] === nowMs) {
                  pairLocked[idx] = false;
                  pairWinner[idx] = null;
                }
              });
            }
            continue;
          }
          const stringNumber = PLAY_STRING_MAP[strike.finger];
          const stringIndex = stringNumber - 1;
          if (nowMs < cooldownUntil[stringIndex]) continue;
          cooldownUntil[stringIndex] = nowMs + SAME_FINGER_COOLDOWN_MS;
          lastPluckAt = nowMs;
          lastPluckFinger = strike.finger;
          lastPluckPeak = detectors[strike.finger].excursion;
          lastPluckSpeed = strike.speed;
          const motionLockBonus = Math.round(ARM_MOTION_LOCK_BONUS_MS * armMotion);
          for (const other of FINGER_NAMES) {
            if (other === strike.finger) continue;
            const isCoupled = isCoupledPair(strike.finger, other);
            const isThumbPinky =
              (strike.finger === "thumb" && other === "pinky") ||
              (strike.finger === "pinky" && other === "thumb");
            const lockMs =
              (isCoupled || isThumbPinky ? COUPLED_FINGER_LOCK_MS : OTHER_FINGER_LOCK_MS) + motionLockBonus;
            neighborLockUntil[other] = Math.max(neighborLockUntil[other], nowMs + lockMs);
          }
          frame.plucks.push({
            finger: strike.finger,
            stringNumber,
            stringIndex,
            velocity: strike.velocity,
            tip: viewPoints[FINGER_TIPS[strike.finger]],
            curlMs: detectors[strike.finger].bout
              ? nowMs - detectors[strike.finger].bout.startedAt
              : null,
          });
        }
      } else if (role === "damp") {
        sawDampFist ||= fist;
      }

      frame.hands.push(entry);
    }

    if (!sawPlayHand && playSeen) resetDetectors();
    playSeen = sawPlayHand;

    if (sawDampFist) {
      fistFrames++;
      openFrames = 0;
      if (!fistOn && fistFrames >= 2) {
        fistOn = true;
        frame.dampStart = true;
      }
    } else {
      openFrames++;
      fistFrames = 0;
      if (fistOn && openFrames >= 3) {
        fistOn = false;
      }
    }

    frame.damping = fistOn;
    return frame;
  }

  setSensitivity(sensitivity);

  return {
    process,
    setSensitivity,
    setPlayingHand,
    reset,
    get sensitivity() { return detectors.index.sensitivity; },
    get fingerGains() { return Object.fromEntries(FINGER_NAMES.map(f => [f, detectors[f].gain])); },
    get fingerJitter() { return Object.fromEntries(FINGER_NAMES.map(f => [f, detectors[f].noise])); },
    get palmTurnRate() { return Math.round(palmTurnRate * 10) / 10; },
    get armMotion() { return Math.round(armMotion * 100) / 100; },
    get fingerState() {
      return Object.fromEntries(
        FINGER_NAMES.map(f => {
          const d = detectors[f];
          return [
            f,
            {
              excursion: Math.round(d.excursion * 10) / 10,
              threshold: Math.round(d.threshold() * 10) / 10,
              gain: Math.round(d.gain * 1000) / 1000,
              noise: Math.round(d.noise * 100) / 100,
            },
          ];
        }),
      );
    },
    get playingHand() { return activeHand; },
  };
}

export async function listCameras() {
  try {
    const devices = await navigator.mediaDevices?.enumerateDevices?.();
    return (devices ?? []).filter(device => device.kind === "videoinput");
  } catch {
    return [];
  }
}

export async function countCameras() {
  return (await listCameras()).length;
}

export function createCameraTracker({ video, onStatus, onFrame }: {
  video?: HTMLVideoElement;
  onStatus?: (status: string, error?: unknown) => void;
  onFrame?: (frame: ReturnType<ReturnType<typeof createHandProcessor>["process"]>, now: number) => void;
} = {}) {
  const processor = createHandProcessor({ playingHand: "Left", sensitivity: 0.1 });
  let status = "off";
  let error = null;
  let stream = null;
  let inference: HandInference | null = null;
  let inferenceLifetime: AbortController | null = null;
  let inFlight: object | null = null;
  let facing = "user";
  let deviceId = "";
  let version = 0;
  let lastVideoTime = -1;
  let lastDetect = 0;
  let lastTimestamp = 0;
  let fps = 0;
  let videoFps = 0;
  let lastPresentedFrames = 0;
  let inferenceMs = 0;
  let skippedBusyFrames = 0;
  let workerFailure: string | null = null;
  let frameRequest: number | null = null;
  const useVideoFrames = typeof video?.requestVideoFrameCallback === "function";

  function setStatus(next, cause = null) {
    status = next;
    error = cause;
    onStatus?.(next, cause);
  }

  function setSettings(settings: { playingHand?: string; hand?: string; sensitivity?: number; facing?: string } = {}) {
    const nextHand = settings.playingHand ?? settings.hand;
    if (typeof nextHand === "string" && /^(left|right)$/i.test(nextHand)) {
      processor.setPlayingHand(nextHand);
    }
    if (Number.isFinite(settings.sensitivity)) {
      processor.setSensitivity(settings.sensitivity);
    }
    if (settings.facing === "user" || settings.facing === "environment") {
      facing = settings.facing;
    }
  }

  function releaseStream() {
    if (frameRequest !== null) {
      if (useVideoFrames) video.cancelVideoFrameCallback(frameRequest);
      else cancelAnimationFrame(frameRequest);
      frameRequest = null;
    }
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null;
    if (video) video.srcObject = null;
    lastVideoTime = -1;
    lastDetect = 0;
    lastPresentedFrames = 0;
    fps = videoFps = inferenceMs = 0;
    skippedBusyFrames = 0;
  }

  function release() {
    version++;
    releaseStream();
    inferenceLifetime?.abort();
    inferenceLifetime = null;
    inference?.close();
    inference = null;
    inFlight = null;
    processor.reset();
    deviceId = "";
    lastTimestamp = 0;
    workerFailure = null;
  }

  async function requestStream(nextFacing, targetDeviceId = "") {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Camera access requires HTTPS or localhost.");
    }
    if (targetDeviceId) {
      try {
        return await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            deviceId: { exact: targetDeviceId },
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 60 },
          },
        });
      } catch (err) {
        if (err?.name !== "OverconstrainedError") throw err;
        return navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { deviceId: { exact: targetDeviceId } },
        });
      }
    }
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 60 },
          facingMode: nextFacing === "environment" ? { exact: "environment" } : "user",
        },
      });
    } catch (err) {
      if (err?.name !== "OverconstrainedError" || nextFacing !== "environment") throw err;
      return navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 60 },
          facingMode: { ideal: "environment" },
        },
      });
    }
  }

  async function attachStream(nextStream, nextFacing, attempt) {
    stream = nextStream;
    const activeTrack = nextStream.getVideoTracks()[0];
    const trackSettings = activeTrack?.getSettings?.() ?? {};
    deviceId = trackSettings.deviceId ?? "";
    facing = trackSettings.facingMode === "environment"
      ? "environment"
      : trackSettings.facingMode === "user"
        ? "user"
        : nextFacing;
    video.srcObject = nextStream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    if (attempt !== version) return false;
    processor.reset();

    for (const track of nextStream.getVideoTracks()) {
      track.addEventListener(
        "ended",
        () => {
          if (attempt !== version) return;
          release();
          setStatus("error", new Error("The camera disconnected."));
        },
        { once: true },
      );
    }
    return true;
  }

  async function start(options = {}) {
    const settings = typeof options === "string" ? { facing: options } : options;
    release();
    setSettings(settings);
    const attempt = version;
    inferenceLifetime = new AbortController();
    const { signal } = inferenceLifetime;
    setStatus("starting");

    try {
      // Direct video input avoids the worker's per-frame bitmap copy and transfer.
      // Keep the worker available for comparison on devices where it helps.
      const preferWorker = new URLSearchParams(window.location.search).get("tracking") === "worker";
      const modelPromise = startHandInference(signal, preferWorker);
      modelPromise.catch(() => {});
      const requestedStream = await requestStream(facing);
      if (attempt !== version) {
        for (const track of requestedStream.getTracks()) track.stop();
        return false;
      }
      if (!(await attachStream(requestedStream, facing, attempt))) return false;

      const loaded = await modelPromise;
      if (attempt !== version) {
        loaded.close();
        return false;
      }
      inference = loaded;
      setStatus("running");
      scheduleFrame();
      return true;
    } catch (cause) {
      if (attempt === version) {
        release();
        setStatus("error", cause);
      }
      return false;
    }
  }

  async function restoreCamera(prevFacing, prevDeviceId, attempt, cause) {
    if (attempt !== version) return;
    releaseStream();
    try {
      const fallbackStream = await requestStream(prevFacing, prevDeviceId);
      if (attempt !== version) {
        for (const track of fallbackStream.getTracks()) track.stop();
        return;
      }
      if (await attachStream(fallbackStream, prevFacing, attempt)) scheduleFrame();
    } catch {
      if (attempt === version) {
        release();
        setStatus("error", cause);
      }
    }
  }

  async function switchCamera(nextFacing) {
    const normalized = nextFacing === "environment" ? "environment" : "user";
    if (normalized === facing && status === "running") return true;
    if (status !== "running") {
      facing = normalized;
      return true;
    }
    const previous = facing;
    const previousDeviceId = deviceId;
    const attempt = ++version;
    releaseStream();
    try {
      let nextStream;
      try {
        nextStream = await requestStream(normalized);
      } catch (err) {
        const cameras = (await listCameras()).filter(c => c.deviceId);
        const other = cameras.find(c => c.deviceId !== previousDeviceId);
        if (!other) throw err;
        nextStream = await requestStream(normalized, other.deviceId);
      }
      if (attempt !== version) {
        for (const track of nextStream.getTracks()) track.stop();
        return false;
      }
      if (!(await attachStream(nextStream, normalized, attempt))) return false;
      scheduleFrame();
      return true;
    } catch (cause) {
      await restoreCamera(previous, previousDeviceId, attempt, cause);
      return false;
    }
  }

  function scheduleFrame() {
    if (frameRequest !== null || status !== "running" || !stream || !video || inference?.mode !== "worker") return;
    const attempt = version;
    const processFrame = (_now: number, metadata?: VideoFrameCallbackMetadata) => {
      if (attempt !== version) return;
      frameRequest = null;
      void detectFrame(performance.now(), metadata);
      scheduleFrame();
    };
    frameRequest = useVideoFrames
      ? video.requestVideoFrameCallback(processFrame)
      : requestAnimationFrame(processFrame);
  }

  async function detectFrame(now: number, metadata?: VideoFrameCallbackMetadata) {
    if (status !== "running" || !stream || !video || video.readyState < 2) return;
    const videoTime = metadata?.mediaTime ?? video.currentTime;
    if (videoTime === lastVideoTime) return;
    if (metadata && lastVideoTime !== -1 && videoTime > lastVideoTime) {
      const presented = metadata.presentedFrames - lastPresentedFrames;
      const rate = presented / (videoTime - lastVideoTime);
      if (presented > 0) videoFps = videoFps ? videoFps * 0.9 + rate * 0.1 : rate;
    }
    lastVideoTime = videoTime;
    lastPresentedFrames = metadata?.presentedFrames ?? 0;

    const backend = inference;
    if (!backend) return;
    if (inFlight) {
      skippedBusyFrames++;
      return;
    }
    const pending = {};
    inFlight = pending;
    const attempt = version;
    const { signal } = inferenceLifetime;
    const timestamp = Math.max(now, lastTimestamp + 0.001);
    lastTimestamp = timestamp;
    let measurement;
    try {
      measurement = backend.mode === "worker"
        ? await backend.detect(video, timestamp)
        : backend.detect(video, timestamp);
    } catch (cause) {
      if (attempt !== version) return;
      if (backend.mode === "worker") {
        workerFailure = String(cause);
        backend.close();
        inference = null;
        processor.reset();
        try {
          const fallback = await startHandInference(signal, false);
          // A lens switch keeps this camera session, while Stop aborts it.
          if (signal.aborted) fallback.close();
          else inference = fallback;
          return;
        } catch (error) {
          if (signal.aborted) return;
          cause = error;
        }
      }
      if (!signal.aborted) {
        release();
        setStatus("error", cause);
      }
      return;
    } finally {
      if (inFlight === pending) inFlight = null;
    }
    if (attempt !== version) return;
    const { result, inferenceMs: frameInferenceMs } = measurement;
    inferenceMs = inferenceMs ? inferenceMs * 0.9 + frameInferenceMs * 0.1 : frameInferenceMs;

    if (lastDetect > 0) {
      const instantFps = 1000 / Math.max(1, now - lastDetect);
      fps = fps ? fps * 0.9 + instantFps * 0.1 : instantFps;
    }
    lastDetect = now;
    const out = processor.process(result, now, facing === "user");
    const readyAt = performance.now();
    onFrame?.(out, readyAt);
    if (trace) {
      trace.frames.push({
        t: Math.round(now * 10) / 10,
        mediaTime: videoTime,
        presentedFrames: metadata?.presentedFrames ?? null,
        captureAgeMs: metadata?.captureTime == null ? null : now - metadata.captureTime,
        inferenceMs: frameInferenceMs,
        trackingMs: readyAt - now,
        inferenceMode: backend.mode,
        skippedBusyFrames,
        processedFps: fps,
        presentedFps: videoFps || null,
        mirrored: facing === "user",
        palmTurnRate: processor.palmTurnRate,
        armMotion: processor.armMotion,
        plucks: out.plucks.map(p => ({
          finger: p.finger,
          stringNumber: p.stringNumber,
          velocity: Math.round(p.velocity * 1000) / 1000,
          curlMs: p.curlMs,
        })),
        hands: (result.landmarks ?? []).map((points, i) => ({
          side: (result.handedness ?? result.handednesses)?.[i]?.[0]?.categoryName ?? null,
          image: points.map(p => [p.x, p.y, p.z ?? 0].map(v => Math.round(v * 1e5) / 1e5)),
          world: (result.worldLandmarks?.[i] ?? []).map(p => [p.x, p.y, p.z ?? 0].map(v => Math.round(v * 1e6) / 1e6)),
        })),
      });
      if (trace.frames.length >= 36000) stopTrace();
    }
  }

  // Raw landmark capture for tuning the detector against real hands. From the browser
  // console: begenaTrace.start(), pluck each finger a few times, then begenaTrace.stop()
  // to download the frames as JSON.
  let trace = null;
  function startTrace() {
    trace = {
      startedAt: new Date().toISOString(),
      userAgent: navigator.userAgent,
      playingHand: processor.playingHand,
      sensitivity: processor.sensitivity,
      frames: [],
    };
    return "Tracing hand landmarks. Call begenaTrace.stop() to download.";
  }
  function stopTrace() {
    if (!trace) return "No trace running.";
    const data = {
      ...trace,
      playingHand: processor.playingHand,
      sensitivity: processor.sensitivity,
      gains: processor.fingerGains,
      jitter: processor.fingerJitter,
      fingerState: processor.fingerState,
    };
    trace = null;
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `begena-hand-trace-${Date.now()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    return `Saved ${data.frames.length} frames.`;
  }
  if (typeof window !== "undefined") {
    window.begenaTrace = {
      start: startTrace,
      stop: stopTrace,
      get stats() {
        return {
          processedFps: fps,
          presentedFps: videoFps || null,
          cameraSettingFps: stream?.getVideoTracks()[0]?.getSettings().frameRate ?? null,
          inferenceMs,
          inferenceMode: inference?.mode ?? null,
          workerFailure: workerFailure ?? inference?.fallbackReason ?? null,
          skippedBusyFrames,
          playingHand: processor.playingHand,
          sensitivity: processor.sensitivity,
          palmTurnRate: processor.palmTurnRate,
          armMotion: processor.armMotion,
          gains: processor.fingerGains,
          jitter: processor.fingerJitter,
          fingerState: processor.fingerState,
        };
      },
    };
  }

  return {
    start,
    stop() {
      release();
      setStatus("off");
    },
    setSettings,
    switchCamera,
    step(now: number) {
      // Direct inference uses the display loop so it can consume the video
      // immediately even if the browser delivers video callbacks sparsely.
      if (inference?.mode === "main") void detectFrame(now);
    },
    get status() { return status; },
    get error() { return error; },
    get running() { return status === "running"; },
    get active() { return status === "running"; },
    get facing() { return facing; },
    get deviceId() { return deviceId; },
    get mirrored() { return facing === "user"; },
    get fps() { return fps; },
  };
}

// ============================================================================
// Audio / Video Stage Recorder
// ============================================================================

const RECORDING_TYPES = {
  video: [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4;codecs=avc1,mp4a.40.2",
    "video/mp4;codecs=avc1.42E01E,opus",
    "video/mp4;codecs=avc1,opus",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ],
  audio: [
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
  ],
};

function fileExtension(type, kind) {
  if (type.includes("mp4")) return kind === "audio" ? "m4a" : "mp4";
  if (type.includes("ogg")) return "ogg";
  return "webm";
}

export type RecordedTake = {
  blob: Blob;
  url: string;
  kind: "audio" | "video";
  mime: string;
  durationMs: number;
  fileName: string;
};

export function createTakeRecorder({ drawFrame, getAudioStream, onTake, onStatus }: {
  drawFrame: (context: CanvasRenderingContext2D, width: number, height: number) => void;
  getAudioStream: () => Promise<MediaStream>;
  onTake?: (take: RecordedTake | null) => void;
  onStatus?: (status: string, error?: Error) => void;
}) {
  let capture = null;
  let starting = false;
  let take: RecordedTake | null = null;

  function discard() {
    if (!take) return;
    URL.revokeObjectURL(take.url);
    take = null;
    onTake?.(null);
    onStatus?.("discarded");
  }

  function makeFile() {
    return new File([take.blob], take.fileName, { type: take.mime });
  }

  function supports(kind) {
    if (!RECORDING_TYPES[kind] || typeof MediaRecorder === "undefined") return false;
    if (typeof MediaRecorder.isTypeSupported !== "function") return false;
    if (!RECORDING_TYPES[kind].some(type => MediaRecorder.isTypeSupported(type))) return false;
    return kind === "audio" || typeof HTMLCanvasElement.prototype.captureStream === "function";
  }

  async function start(kind: RecordedTake["kind"]) {
    if (capture || starting) return false;
    if (!supports(kind)) {
      onStatus?.("error", new Error("This browser can't make this recording."));
      return false;
    }
    starting = true;
    const tracks = [];
    let frame = 0;
    let limit: ReturnType<typeof setTimeout>;
    const release = () => {
      cancelAnimationFrame(frame);
      clearTimeout(limit);
      for (const track of tracks) track.stop();
    };

    try {
      const audioStream = await getAudioStream();
      tracks.push(...audioStream.getAudioTracks().map(track => track.clone()));
      if (!tracks.length) throw new Error("The instrument audio isn't available to record.");
      if (kind === "video") {
        const canvas = document.createElement("canvas");
        canvas.width = 1280;
        canvas.height = 720;
        const context = canvas.getContext("2d", { alpha: false });
        if (!context || !drawFrame) throw new Error("The instrument video isn't available to record.");
        let lastDraw = -Infinity;
        function paint(now = performance.now()) {
          if (now - lastDraw >= 1000 / 30 - 2) {
            lastDraw = now;
            drawFrame(context, canvas.width, canvas.height);
          }
          frame = requestAnimationFrame(paint);
        }
        drawFrame(context, canvas.width, canvas.height);
        frame = requestAnimationFrame(paint);
        tracks.unshift(...canvas.captureStream(30).getVideoTracks());
      }

      const stream = new MediaStream(tracks);
      const mime = RECORDING_TYPES[kind].find(type => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, {
        ...(mime ? { mimeType: mime } : {}),
        audioBitsPerSecond: 128000,
        ...(kind === "video" ? { videoBitsPerSecond: 1200000 } : {}),
      });
      const chunks = [];
      const startedAt = performance.now();
      const date = new Date();
      const run = { recorder, done: null, error: null };
      run.done = new Promise(resolve => {
        recorder.addEventListener("dataavailable", event => {
          if (event.data.size) chunks.push(event.data);
        });
        recorder.addEventListener("error", event => {
          run.error = (event as Event & { error?: DOMException }).error ?? new Error("Recording stopped unexpectedly.");
        });
        recorder.addEventListener(
          "stop",
          () => {
            release();
            if (capture === run) capture = null;
            const type = recorder.mimeType || mime || chunks[0]?.type || "";
            const blob = new Blob(chunks, { type });
            if (run.error || !blob.size) {
              onStatus?.("error", run.error ?? new Error("The recording contains no media."));
              resolve(null);
              return;
            }

            discard();
            const stamp = date.toISOString().slice(0, 19).replace(/[:T]/g, "-");
            take = {
              blob,
              url: URL.createObjectURL(blob),
              kind,
              mime: type,
              durationMs: performance.now() - startedAt,
              fileName: `begena-${stamp}.${fileExtension(type, kind)}`,
            };
            onTake?.(take);
            onStatus?.("ready");
            resolve(take);
          },
          { once: true },
        );
      });
      recorder.start(1000);
      capture = run;
      limit = setTimeout(() => void stop(), 1200000);
      onStatus?.("recording");
      return true;
    } catch (cause) {
      release();
      onStatus?.("error", cause);
      return false;
    } finally {
      starting = false;
    }
  }

  async function stop() {
    if (!capture) return null;
    const run = capture;
    if (run.recorder.state !== "inactive") run.recorder.stop();
    return run.done;
  }

  return {
    start,
    stop,
    discard,
    supports,
    save() {
      if (!take) return false;
      const link = document.createElement("a");
      link.href = take.url;
      link.download = take.fileName;
      link.click();
      return true;
    },
    async share() {
      if (!take || !navigator.share) return false;
      try {
        await navigator.share({ files: [makeFile()], title: "Begena recording" });
        return true;
      } catch (cause) {
        if (cause.name !== "AbortError") onStatus?.("error", cause);
        return false;
      }
    },
    get recording() { return capture?.recorder.state === "recording"; },
    get busy() { return starting || Boolean(capture); },
    get take() { return take; },
    get canShare() {
      return Boolean(take && navigator.canShare?.({ files: [makeFile()] }));
    },
  };
}
