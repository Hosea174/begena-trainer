type Landmark = { x: number; y: number; z?: number };
type HandResult = {
  landmarks: Landmark[][];
  worldLandmarks: Landmark[][];
  handedness?: { categoryName: string }[][];
  handednesses?: { categoryName: string }[][];
};
type Measurement = { result: HandResult; inferenceMs: number };
type WorkerReply =
  | { type: "ready" }
  | { type: "error"; message: string }
  | ({ type: "result" } & Measurement);

export type HandInference = (
  | {
      mode: "worker";
      detect(video: HTMLVideoElement, timestamp: number): Promise<Measurement>;
    }
  | {
      mode: "main";
      detect(video: HTMLVideoElement, timestamp: number): Measurement;
    }
) & { fallbackReason?: string; close(): void };

function startWorker(signal: AbortSignal): Promise<HandInference> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL("./mediapipe/hand-worker.js", document.baseURI));
    let closed = false;
    let failure = new Error("Hand tracking worker closed.");
    let pending: { resolve(value: Measurement): void; reject(error: Error): void } | undefined;
    let frameTimer: ReturnType<typeof setTimeout>;
    const startupTimer = setTimeout(() => close(new Error("Hand tracking worker took too long to start.")), 20_000);

    function abort() { close(); }
    function close(error = failure) {
      if (closed) return;
      closed = true;
      failure = error;
      worker.terminate();
      signal.removeEventListener("abort", abort);
      clearTimeout(startupTimer);
      clearTimeout(frameTimer);
      reject(error);
      pending?.reject(error);
      pending = undefined;
    }
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = event => close(new Error(event.message || "Hand tracking worker failed."));
    worker.onmessageerror = () => close(new Error("Could not read the hand tracking result."));
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.type === "error") {
        close(new Error(data.message));
      } else if (data.type === "ready") {
        clearTimeout(startupTimer);
        resolve({
          mode: "worker",
          async detect(video, timestamp) {
            if (closed) throw failure;
            const bitmap = await createImageBitmap(video);
            if (closed) {
              bitmap.close();
              throw failure;
            }
            return new Promise<Measurement>((resolveFrame, rejectFrame) => {
              pending = { resolve: resolveFrame, reject: rejectFrame };
              frameTimer = setTimeout(() => close(new Error("Hand tracking worker stopped responding.")), 2000);
              try {
                worker.postMessage({ bitmap, timestamp }, [bitmap]);
              } catch (error) {
                bitmap.close();
                close(error);
              }
            });
          },
          close: () => close(),
        });
      } else if (pending) {
        clearTimeout(frameTimer);
        pending.resolve(data);
        pending = undefined;
      }
    };
  });
}

export async function startHandInference(signal: AbortSignal, allowWorker = false): Promise<HandInference> {
  let fallbackReason: string | undefined;
  if (allowWorker && typeof Worker === "function" && typeof createImageBitmap === "function") {
    try {
      return await startWorker(signal);
    } catch (error) {
      signal.throwIfAborted();
      fallbackReason = String(error);
    }
  }

  signal.throwIfAborted();
  const modelUrl = new URL("./mediapipe/hand-model.mjs", document.baseURI).href;
  const { loadHandModel } = await import(/* @vite-ignore */ modelUrl);
  signal.throwIfAborted();
  const landmarker = await loadHandModel();
  if (signal.aborted) {
    landmarker.close();
    signal.throwIfAborted();
  }
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    signal.removeEventListener("abort", close);
    landmarker.close();
  }
  signal.addEventListener("abort", close, { once: true });
  return {
    mode: "main",
    fallbackReason,
    detect(video, timestamp) {
      const start = performance.now();
      const result = landmarker.detectForVideo(video, timestamp);
      return { result, inferenceMs: performance.now() - start };
    },
    close,
  };
}
