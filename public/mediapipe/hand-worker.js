// A classic worker lets the bundled MediaPipe WASM loader use importScripts.
const model = import("./hand-model.mjs").then(module => module.loadHandModel());
model.then(
  () => self.postMessage({ type: "ready" }),
  error => self.postMessage({ type: "error", message: String(error) }),
);

self.onmessage = async ({ data: { bitmap, timestamp } }) => {
  try {
    const landmarker = await model;
    const start = performance.now();
    const result = landmarker.detectForVideo(bitmap, timestamp);
    self.postMessage({ type: "result", result, inferenceMs: performance.now() - start });
  } catch (error) {
    self.postMessage({ type: "error", message: String(error) });
  } finally {
    bitmap.close();
  }
};
