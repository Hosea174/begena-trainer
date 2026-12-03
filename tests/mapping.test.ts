import { expect, test } from "bun:test";
import { getKeyboardMap, PLAY_STRINGS, STRING_LABELS } from "../src/engine.ts";
import { FINGER_NAMES, FINGER_NUMBERS } from "../src/media.ts";

test("default keys and camera fingers both number thumb to pinky", () => {
  const keys = getKeyboardMap();
  for (const [index, finger] of FINGER_NAMES.entries()) {
    const number = FINGER_NUMBERS[finger];
    expect(number).toBe(index + 1);
    expect(keys[String(number)]).toBe(PLAY_STRINGS[index]);
    expect(STRING_LABELS[keys[String(number)] - 1].finger).toBe(finger);
  }
});
