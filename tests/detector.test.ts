import { describe, expect, test } from "bun:test";
import { FingerDetector } from "../src/media.ts";
import { simulate } from "./hand-sim.ts";

const SEEDS = 12;
const FPS = [30, 60];

// Runs `events` over several noise seeds and camera rates and returns the pluck sequences.
type SimulationOptions = NonNullable<Parameters<typeof simulate>[1]> & { rates?: number[] };
function sequences(events, { rates = FPS, ...opts }: SimulationOptions = {}, seeds = SEEDS) {
  const out = [];
  for (const fps of rates) {
    for (let seed = 1; seed <= seeds; seed++) {
      out.push({ fps, seed, got: simulate(events, { fps, seed, noise: 1.5, ...opts }).map(p => p.finger) });
    }
  }
  return out;
}

function expectAll(events, expected, opts?: SimulationOptions) {
  for (const { fps, seed, got } of sequences(events, opts)) {
    expect({ fps, seed, got }).toEqual({ fps, seed, got: expected });
  }
}

function successRate(events, expected, opts, seeds = 30) {
  const runs = sequences(events, opts, seeds);
  const ok = runs.filter(r => r.got.length === expected.length && r.got.every((f, i) => f === expected[i]));
  return ok.length / runs.length;
}

describe("single plucks on keys 2/3/4 (and 5)", () => {
  for (const finger of ["index", "middle", "ring", "pinky"]) {
    for (const amp of [40, 60, 80]) {
      test(`${finger} at ${amp} degrees fires exactly once`, () => {
        expectAll([{ finger, start: 300, amp }], [finger]);
      });
    }
  }
});

describe("phantom double plucks", () => {
  for (const finger of ["index", "middle", "ring"]) {
    test(`${finger}: a small rebound bump right after a firm pluck is not a second note`, () => {
      expectAll(
        [
          { finger, start: 300, amp: 60, rise: 70, hold: 0, fall: 60 },
          { finger, start: 470, amp: 22, rise: 50, hold: 0, fall: 80 },
        ],
        [finger],
      );
    });

    test(`${finger}: a wobbling held curl fires once`, () => {
      expectAll([{ finger, start: 300, amp: 60, hold: 160, wobble: { amp: 12, hz: 7 } }], [finger]);
    });

    test(`${finger}: a deliberate repeat after the rebound window still plays`, () => {
      expectAll(
        [
          { finger, start: 300, amp: 55 },
          { finger, start: 630, amp: 55 },
        ],
        [finger, finger],
      );
    });

    test(`${finger}: fast 5 Hz repeats are all kept`, () => {
      const events = [0, 200, 400, 600].map(s => ({ finger, start: 300 + s, amp: 50, rise: 70, hold: 10, fall: 90 }));
      expectAll(events, [finger, finger, finger, finger], { durationMs: 2200 });
    });
  }

  test("a one-frame tracking glitch is not a pluck", () => {
    const det = new FingerDetector(0.5, 0.42);
    det.sensitivity = 0.1;
    const frame = 1000 / 30;
    let t = 0;
    const hits = [];
    const feed = angle => {
      const strike = det.update(angle, (t += frame));
      if (strike) hits.push(t);
    };
    for (let i = 0; i < 12; i++) feed(8);
    feed(8 + 24); // single-frame spike well above the threshold
    for (let i = 0; i < 12; i++) feed(8);
    expect(hits).toEqual([]);
    // A genuine curl still fires straight afterwards.
    for (const a of [12, 22, 36, 52, 62, 64]) feed(8 + a);
    expect(hits.length).toBe(1);
  });

  test("a spike during a held curl does not retrigger the finger", () => {
    const det = new FingerDetector(0.5, 0.42);
    det.sensitivity = 0.1;
    const frame = 1000 / 60;
    let t = 0;
    let hits = 0;
    const feed = angle => {
      if (det.update(angle, (t += frame))) hits++;
    };
    for (let i = 0; i < 30; i++) feed(8);
    for (const a of [10, 22, 38, 54, 62, 64, 64, 64, 64]) feed(8 + a);
    expect(hits).toBe(1);
    feed(8 + 30); // glitch dropping the held curl for a frame
    feed(8 + 64);
    feed(8 + 64 + 25);
    feed(8 + 64);
    for (let i = 0; i < 6; i++) feed(8 + 64);
    expect(hits).toBe(1);
  });
});

describe("coupled ring / pinky", () => {
  test("ring leading with the pinky dragged along plays the ring", () => {
    for (const coupling of [0.5, 0.7]) {
      expectAll([{ finger: "ring", start: 300, amp: 60 }], ["ring"], { coupling });
    }
  });

  test("ring leading with a strongly dragged pinky mostly plays the ring", () => {
    expect(successRate([{ finger: "ring", start: 300, amp: 55 }], ["ring"], { coupling: 0.8, noise: 3 })).toBeGreaterThan(0.7);
  });

  test("pinky leading with the ring dragged along plays the pinky", () => {
    for (const coupling of [0.5, 0.8]) {
      expectAll([{ finger: "pinky", start: 300, amp: 55 }], ["pinky"], { coupling });
    }
  });

  test("a weak coupled ring pluck is still found", () => {
    expect(successRate([{ finger: "ring", start: 300, amp: 30 }], ["ring"], { coupling: 0.7, noise: 2 })).toBeGreaterThan(0.9);
  });

  test("ring then pinky with room between them plays both", () => {
    expectAll(
      [
        { finger: "ring", start: 300, amp: 55 },
        { finger: "pinky", start: 560, amp: 55 },
      ],
      ["ring", "pinky"],
      { coupling: 0.5 },
    );
  });
});

describe("neighbour sympathy on keys 2/3/4", () => {
  for (const finger of ["index", "middle", "ring"]) {
    test(`${finger} with sympathetic neighbours plays once`, () => {
      expectAll([{ finger, start: 300, amp: 55 }], [finger], { sympathy: 0.5 });
      expectAll([{ finger, start: 300, amp: 55 }], [finger], { sympathy: 0.6, lag: 60 });
    });
  }

  test("middle still plays when both neighbours follow it closely", () => {
    expect(successRate([{ finger: "middle", start: 300, amp: 55 }], ["middle"], { sympathy: 0.65, noise: 1 })).toBeGreaterThan(0.6);
  });

  test("a closing whole hand is not a pluck", () => {
    const fingers = ["index", "middle", "ring", "pinky"];
    // Every finger curls together, with a different amplitude and slight timing offset.
    const events = fingers.map((finger, i) => ({ finger, start: 300 + i * 6, amp: 55 + i * 4, rise: 150, hold: 200, fall: 150 }));
    for (const { got } of sequences(events, { noise: 1 })) expect(got).toEqual([]);
  });

  test("walking 2-3-4 and 4-3-2 keeps every note", () => {
    const up = [
      { finger: "index", start: 300, amp: 55 },
      { finger: "middle", start: 500, amp: 55 },
      { finger: "ring", start: 700, amp: 55 },
    ];
    expectAll(up, ["index", "middle", "ring"], { sympathy: 0.2 });
    const down = [
      { finger: "ring", start: 300, amp: 55 },
      { finger: "middle", start: 500, amp: 55 },
      { finger: "index", start: 700, amp: 55 },
    ];
    expectAll(down, ["ring", "middle", "index"], { sympathy: 0.2 });
  });
});

describe("gentle plucks", () => {
  for (const finger of ["index", "middle", "ring"]) {
    test(`${finger} at a light 24 degrees is mostly detected`, () => {
      expect(successRate([{ finger, start: 300, amp: 24 }], [finger], { noise: 2 })).toBeGreaterThan(0.85);
    });
  }

  test("resting hand jitter is not read as plucks", () => {
    for (const { got } of sequences([], { noise: 2.5, durationMs: 4000 })) expect(got).toEqual([]);
  });
});

describe("quick descending keyboard runs (pinky-first)", () => {
  for (const spacing of [110, 145]) {
    test(`4-3-2-1 plays every note with ${spacing} ms between curls`, () => {
      const fingers = ["index", "middle", "ring", "pinky"];
      const events = fingers.map((finger, i) => ({
        finger, start: 300 + i * spacing, amp: 50, rise: 75, hold: 0, fall: 90,
      }));
      expectAll(events, fingers, { rates: [30, 60, 84], sympathy: 0.25, coupling: 0.45 });
    });
  }

  test("a light index curl still plays when the hand starts partially bent", () => {
    const restCurl = { thumb: 8, index: 28, middle: 8, ring: 10, pinky: 12 };
    expectAll([{ finger: "index", start: 300, amp: 20, rise: 125 }], ["index"], { rates: [30, 60, 84], restCurl, noise: 1 });
  });
});
