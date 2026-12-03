const cdn = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21";
const cdnModel = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

export async function loadHandModel() {
  let vision;
  let wasm;
  let model;
  try {
    vision = await import("./vision_bundle.mjs");
    wasm = new URL("./wasm", import.meta.url).href;
    model = new URL("./hand_landmarker.task", import.meta.url).href;
  } catch {
    vision = await import(`${cdn}/vision_bundle.mjs`);
    wasm = `${cdn}/wasm`;
    model = cdnModel;
  }

  const files = await vision.FilesetResolver.forVisionTasks(wasm);
  const create = delegate => vision.HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: model, delegate },
    runningMode: "VIDEO",
    numHands: 2,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  try {
    return await create("GPU");
  } catch {
    return create("CPU");
  }
}
