// Synthetic hand-landmark simulator for exercising the camera pluck detector without a camera.
// Each finger is driven by a total curl angle (degrees) that fingerCurlDeg() reads back.
import { createHandProcessor, FINGER_NAMES } from "../src/media.ts";

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gauss(rand) {
  const u = Math.max(1e-9, rand());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

const MCP_X = { thumb: -0.035, index: -0.03, middle: -0.005, ring: 0.02, pinky: 0.04 };
const SEG = { thumb: [0.04, 0.032, 0.028], index: [0.045, 0.026, 0.02], middle: [0.05, 0.03, 0.022], ring: [0.045, 0.028, 0.02], pinky: [0.035, 0.02, 0.018] };
const CHAIN = {
  thumb: [1, 2, 3, 4],
  index: [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring: [13, 14, 15, 16],
  pinky: [17, 18, 19, 20],
};
const rad = d => (d * Math.PI) / 180;

// curls: { thumb, index, middle, ring, pinky } total curl in degrees (0 = straight).
// Returns 21 metric landmarks (metres-ish). Palm points up the +y axis, fingers curl toward +z.
export function buildHand(curls, { x = 0, y = 0 } = {}) {
  const pts = new Array(21);
  pts[0] = { x, y, z: 0 };
  for (const finger of FINGER_NAMES) {
    const c = Math.max(0, curls[finger] ?? 0);
    const ids = CHAIN[finger];
    const mcpY = finger === "thumb" ? 0.03 : 0.085 - Math.abs(MCP_X[finger]) * 0.4;
    let px = x + MCP_X[finger];
    let py = y + mcpY;
    let pz = 0;
    pts[ids[0]] = { x: px, y: py, z: pz };
    const split = finger === "thumb" ? [0.34, 0.33, 0.33] : [0.4, 0.4, 0.2];
    let theta = 0;
    for (let s = 0; s < 3; s++) {
      theta += rad(c * split[s]);
      const dirY = finger === "thumb" ? Math.cos(theta) * 0.8 + 0.2 : Math.cos(theta);
      px += finger === "thumb" ? -0.25 * SEG[finger][s] : 0;
      py += dirY * SEG[finger][s];
      pz += Math.sin(theta) * SEG[finger][s];
      pts[ids[s + 1]] = { x: px, y: py, z: pz };
    }
  }
  return pts;
}

export function resultFor(landmarks, side = "Left") {
  return { landmarks: [landmarks], handedness: [[{ categoryName: side, score: 0.95 }]] };
}

// Smooth raised-cosine pulse from `start` ms: rise, hold, fall. Returns curl at time t.
export function pulse(t, { start, amp, rise = 90, hold = 40, fall = 110 }) {
  const u = t - start;
  if (u <= 0 || u >= rise + hold + fall) return 0;
  if (u < rise) return amp * 0.5 * (1 - Math.cos((Math.PI * u) / rise));
  if (u < rise + hold) return amp;
  return amp * 0.5 * (1 + Math.cos((Math.PI * (u - rise - hold)) / fall));
}

// events: [{ finger, start, amp, rise, hold, fall, wobble?: {amp, hz} }]
// sympathy: fraction of amplitude leaked to adjacent fingers (index<->middle, middle<->ring).
// coupling: fraction of ring pulse mirrored on pinky and vice versa.
export function simulate(events, {
  fps = 30,
  durationMs = 2000,
  noise = 1.0,
  seed = 1,
  sympathy = 0,
  coupling = 0,
  restCurl = { thumb: 8, index: 6, middle: 8, ring: 10, pinky: 12 },
  sensitivity = undefined as number | undefined,
  hand = undefined as ReturnType<typeof createHandProcessor> | undefined,
  armDrift = 0,
  spike = 0,
  spikeMag = 14,
  timeJitter = 0,
  lag = 0,
} = {}) {
  const proc = hand ?? createHandProcessor(sensitivity === undefined ? undefined : { sensitivity });
  const rand = mulberry32(seed);
  const dt = 1000 / fps;
  const plucks = [];
  const neighbors = { index: ["middle"], middle: ["index", "ring"], ring: ["middle"], pinky: [], thumb: [] };
  const partner = { ring: "pinky", pinky: "ring" };
  const jitter = Object.fromEntries(FINGER_NAMES.map(f => [f, 0]));
  for (let t = 1000; t < 1000 + durationMs; t += dt) {
    const rel = t - 1000;
    const curls = { ...restCurl };
    for (const ev of events) {
      let v = pulse(rel, ev);
      if (ev.wobble && v > 0) v += ev.wobble.amp * Math.sin((2 * Math.PI * ev.wobble.hz * (rel - ev.start)) / 1000);
      curls[ev.finger] += v;
      const vl = lag ? pulse(rel, { ...ev, start: ev.start + lag, rise: (ev.rise ?? 90) * 1.4, fall: (ev.fall ?? 110) * 1.6 }) : v;
      for (const nb of neighbors[ev.finger]) curls[nb] += vl * sympathy;
      if (partner[ev.finger]) curls[partner[ev.finger]] += v * coupling;
    }
    for (const f of FINGER_NAMES) {
      jitter[f] = 0.5 * jitter[f] + 0.5 * gauss(rand) * noise;
      curls[f] += jitter[f];
      if (spike && rand() < spike) curls[f] += (rand() < 0.5 ? -1 : 1) * spikeMag * (0.5 + rand());
    }
    const tt = t + (timeJitter ? (rand() - 0.5) * timeJitter * dt : 0);
    const frame = proc.process(resultFor(buildHand(curls, { x: armDrift * rel, y: 0 })), tt);
    for (const p of frame.plucks) plucks.push({ finger: p.finger, t: rel });
  }
  return plucks;
}
