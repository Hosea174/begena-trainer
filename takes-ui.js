import { countCameras, createCameraTracker, createTakeRecorder, FINGER_COLORS } from "./media.js";

const element = id => document.getElementById(id);

const timeLabel = milliseconds => {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
};

function openLibrary() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("begena-takes", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("takes", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readLibrary(database) {
  return new Promise((resolve, reject) => {
    const request = database.transaction("takes").objectStore("takes").getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function changeLibrary(database, method, ...args) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction("takes", "readwrite");
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
    transaction.objectStore("takes")[method](...args);
  });
}

function createStagePainter({ stage, bgCanvas, fxCanvas }) {
  const body = element("begena-body-svg");
  const strings = [...document.querySelectorAll("#begena-strings .string-target")].map(target => ({
    target,
    wire: target.querySelector(".string-wire"),
    peg: target.querySelector(".string-peg"),
    marker: target.querySelector(".string-marker"),
    leather: target.querySelector(".string-enzira"),
    note: target.querySelector(".string-note"),
  }));
  let source = "";
  let styleKey = "";
  let bodyImage = null;
  let pendingImage = null;

  async function prepare() {
    styleKey = document.documentElement.dataset.theme + "/" + body.parentElement.dataset.skin;
    const style = getComputedStyle(body);
    const xml = new XMLSerializer()
      .serializeToString(body)
      .replace(/var\((--[\w-]+)\)/g, (_, name) => style.getPropertyValue(name).trim());
    if (xml !== source) {
      const image = new Image();
      const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
      image.src = url;
      source = xml;
      pendingImage = image
        .decode()
        .then(() => {
          bodyImage = image;
        })
        .catch(error => {
          source = "";
          throw error;
        })
        .finally(() => URL.revokeObjectURL(url));
    }
    await pendingImage;
  }

  function roundRect(ctx, x, y, width, height, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fill();
  }

  function drawFrame(ctx, width, height) {
    const stageRect = stage.getBoundingClientRect();
    const bodyRect = body.getBoundingClientRect();
    if (!stageRect.width || !stageRect.height || !bodyRect.width || !bodyRect.height) return;

    if (styleKey !== document.documentElement.dataset.theme + "/" + body.parentElement.dataset.skin) {
      void prepare().catch(() => {});
    }

    const rootStyle = getComputedStyle(document.documentElement);
    const bodyStyle = getComputedStyle(body);
    const bgCanvasColor = rootStyle.getPropertyValue("--bg-canvas").trim() || "#0f1626";
    const bgRadialColor = rootStyle.getPropertyValue("--bg-stage-radial").trim() || "#18233c";

    const stageGradient = ctx.createRadialGradient(
      width / 2,
      height * 0.45,
      25,
      width / 2,
      height * 0.5,
      Math.max(width, height) * 0.65,
    );
    stageGradient.addColorStop(0, bgRadialColor);
    stageGradient.addColorStop(1, bgCanvasColor);
    ctx.fillStyle = stageGradient;
    ctx.fillRect(0, 0, width, height);

    const contain = Math.min(width / stageRect.width, height / stageRect.height);
    const stageW = stageRect.width * contain;
    const stageH = stageRect.height * contain;
    const ox = (width - stageW) / 2;
    const oy = (height - stageH) / 2;

    if (bgCanvas?.width && bgCanvas?.height) {
      ctx.drawImage(bgCanvas, ox, oy, stageW, stageH);
    }

    const bodyX = ox + (bodyRect.left - stageRect.left) * contain;
    const bodyY = oy + (bodyRect.top - stageRect.top) * contain;
    const bodyW = bodyRect.width * contain;
    const bodyH = bodyRect.height * contain;
    if (bodyImage) ctx.drawImage(bodyImage, bodyX, bodyY, bodyW, bodyH);

    const mapRect = node => {
      const r = node.getBoundingClientRect();
      return [
        ox + (r.left - stageRect.left) * contain,
        oy + (r.top - stageRect.top) * contain,
        r.width * contain,
        r.height * contain,
      ];
    };

    const skinColor = name => bodyStyle.getPropertyValue(name).trim();
    const clothWrap = skinColor("--cloth-wrap") || "#8e2f24";
    const clothStripe = skinColor("--cloth-stripe") || clothWrap;
    const clothStripe2 = skinColor("--cloth-stripe-2") || clothWrap;
    const enziraFill = skinColor("--enzira-fill") || "#7a4a26";
    const skinInk = skinColor("--skin-ink") || "#2a1a10";
    const skinInkDim = skinColor("--skin-ink-dim") || "rgba(42, 26, 16, 0.4)";

    for (const { target, wire, peg, marker, leather, note } of strings) {
      const rest = target.dataset.role === "rest";
      const active = target.dataset.active === "true";
      const finger = target.dataset.finger;
      const fingerColor = FINGER_COLORS[finger] || "#e6b53f";
      const vibrating = target.dataset.vibrating === "true";

      if (!vibrating && wire) {
        ctx.save();
        ctx.globalAlpha = active ? 0.92 : 0.34;
        roundRect(ctx, ...mapRect(wire), 1.5, skinColor(rest ? "--wire-rest-1" : "--wire-played-1") || "#ecdcb4");
        ctx.restore();
      }

      if (peg) {
        const [px, py, pw, ph] = mapRect(peg);
        roundRect(ctx, px, py, pw, ph, 3, clothWrap);
        ctx.fillStyle = clothStripe;
        ctx.fillRect(px, py + ph * 0.36, pw, ph * 0.14);
        ctx.fillStyle = clothStripe2;
        ctx.fillRect(px, py + ph * 0.68, pw, ph * 0.1);
      }
      if (leather) roundRect(ctx, ...mapRect(leather), 2, enziraFill);

      if (marker) {
        const [mx, my, mw, mh] = mapRect(marker);
        const cx = mx + mw / 2;
        const cy = my + mh / 2;
        const r = Math.min(mw, mh) / 2;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        if (rest) {
          ctx.globalAlpha = active ? 0.95 : 0.45;
          ctx.strokeStyle = fingerColor;
          ctx.lineWidth = Math.max(1.5, 1.8 * contain);
          ctx.stroke();
        } else {
          ctx.globalAlpha = active ? 1 : 0.45;
          ctx.fillStyle = fingerColor;
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.fillStyle = "#1d140e";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.font = `700 ${Math.max(10, Math.round(r * 1.15))}px "Inter", sans-serif`;
          ctx.fillText(marker.textContent.trim(), cx, cy + 0.5);
        }
        ctx.restore();
      }

      if (note) {
        const [nx, ny, nw, nh] = mapRect(note);
        ctx.save();
        ctx.fillStyle = active ? skinInk : skinInkDim;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `600 ${Math.max(10, Math.round(13 * contain))}px "Alegreya", Georgia, serif`;
        ctx.fillText(note.textContent, nx + nw / 2, ny + nh / 2);
        ctx.restore();
      }
    }

    if (fxCanvas?.width && fxCanvas?.height) {
      ctx.drawImage(fxCanvas, ox, oy, stageW, stageH);
    }
  }

  return { prepare, drawFrame };
}

export function setupMedia({
  engine,
  lang,
  settings,
  stage,
  bgCanvas,
  fxCanvas,
  onCameraChange = () => {},
  onCameraPluck = () => {},
  notify = () => {},
  persist = () => {},
}) {
  const ui = Object.fromEntries(
    [
      "camera-toggle-btn",
      "camera-toggle-label",
      "camera-controls",
      "camera-stop-btn",
      "camera-facing-quick-btn",
      "camera-facing-field",
      "camera-video",
      "record-wrap",
      "record-btn",
      "record-label",
      "record-timer",
      "record-menu",
      "record-audio-btn",
      "record-video-btn",
      "open-recordings-btn",
      "recordings-count",
      "recordings-dialog",
      "recordings-close-btn",
      "recordings-clear-btn",
      "recordings-empty",
      "recordings-list",
      "take-preview-section",
      "take-title",
      "take-media",
      "take-meta",
      "take-status",
      "take-save-btn",
      "take-share-btn",
      "take-discard-btn",
    ].map(id => [id, element(id)]),
  );

  const video = ui["camera-video"];
  const menu = ui["record-menu"];
  const recordButton = ui["record-btn"];
  const dialog = ui["recordings-dialog"];
  const recordings = new Map();
  let selected = null;
  let currentUrl = null;
  let latestId = null;
  let startTime = 0;
  let timer = 0;
  let recordState = "idle";
  let storageError = false;
  let latestHands = [];
  let latestDamping = false;
  let multiCamera = false;

  const tr = (en, am) =>
    (typeof lang === "function" ? lang() : document.documentElement.lang) === "am" ? am : en;
  const database = openLibrary().catch(() => {
    storageError = true;
    return null;
  });

  const camera = createCameraTracker({
    video,
    onStatus(state, error) {
      if (state === "running") {
        void refreshCameraAvailability();
      } else {
        latestHands = [];
        latestDamping = false;
      }
      refreshCamera();
      onCameraChange(state, error);
      if (state === "off") notify(tr("Camera stopped.", "ካሜራው ቆሟል።"));
      if (state === "error") {
        const message =
          {
            NotAllowedError: tr("Camera permission was denied.", "የካሜራ ፈቃድ አልተሰጠም።"),
            NotFoundError: tr("No camera was found.", "ካሜራ አልተገኘም።"),
            NotReadableError: tr("The camera is in use by another app.", "ካሜራውን ሌላ መተግበሪያ እየተጠቀመበት ነው።"),
            OverconstrainedError: tr("The selected camera is unavailable.", "የተመረጠው ካሜራ አይገኝም።"),
          }[error?.name] ?? tr("The camera or hand tracking could not start.", "ካሜራው ወይም የእጅ መከታተያው አልጀመረም።");
        notify(message);
      }
    },
  });

  const painter = createStagePainter({ stage, bgCanvas, fxCanvas });
  const recorder = createTakeRecorder({
    drawFrame: painter.drawFrame,
    getAudioStream: () => engine.recordingStream(),
    onTake(take) {
      if (!take) return;
      const id = Date.now();
      const { blob, kind, durationMs, mime, fileName } = take;
      const entry = { id, blob, kind, durationMs, mime, fileName };
      recordings.set(id, entry);
      latestId = id;
      void writeLibrary("put", entry);
      showTake(entry);
      refreshLibrary();
      if (!dialog.open) dialog.showModal();
    },
    onStatus(state, error) {
      if (state === "recording") {
        recordState = "recording";
        startTime = performance.now();
        clearInterval(timer);
        timer = setInterval(refreshTimer, 200);
        notify(tr("Recording started.", "ቅጂው ተጀምሯል።"));
      } else if (state === "ready" || state === "error") {
        clearInterval(timer);
        recordState = "idle";
        if (state === "error") notify(tr(error?.message || "Recording failed.", "መቅረጽ አልተቻለም።"));
      }
      refreshRecordButton();
    },
  });

  async function refreshCameraAvailability() {
    const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    multiCamera = coarse || (await countCameras()) >= 2;
    if (ui["camera-facing-field"]) ui["camera-facing-field"].hidden = !multiCamera;
    if (ui["camera-facing-quick-btn"]) ui["camera-facing-quick-btn"].hidden = !multiCamera;
  }

  navigator.mediaDevices?.addEventListener?.("devicechange", () => void refreshCameraAvailability());
  void refreshCameraAvailability();

  function updateCamera() {
    camera.setSettings({
      hand: settings.hand,
      sensitivity: settings.sensitivity,
      facing: settings.facing,
    });
    refreshCamera();
  }

  function refreshCamera() {
    const active = camera.running;
    const waiting = camera.status === "starting";
    if (stage) stage.dataset.camera = active ? "running" : waiting ? "starting" : "off";
    if (ui["camera-controls"]) ui["camera-controls"].hidden = !active;
    ui["camera-toggle-btn"].setAttribute("aria-pressed", String(active || waiting));
    const btnTitle = active
      ? tr("Stop camera", "ካሜራ አቁም")
      : waiting
        ? tr("Starting camera…", "ካሜራ በመጀመር ላይ…")
        : tr("Start camera", "ካሜራ ጀምር");
    ui["camera-toggle-btn"].setAttribute("aria-label", btnTitle);
    ui["camera-toggle-btn"].title = btnTitle;
    if (ui["camera-toggle-label"]) {
      ui["camera-toggle-label"].textContent = active
        ? tr("Stop", "አቁም")
        : waiting
          ? tr("Starting…", "በመጀመር…")
          : tr("Camera", "ካሜራ");
    }
    for (const option of document.querySelectorAll("[data-camera]")) {
      const checked = option.dataset.camera === settings.facing;
      option.setAttribute("aria-checked", String(checked));
      option.tabIndex = checked ? 0 : -1;
    }
  }

  async function startCamera() {
    void engine.unlock().catch(() => {});
    return camera.start({
      hand: settings.hand,
      sensitivity: settings.sensitivity,
      facing: settings.facing,
    });
  }

  function stopCamera() {
    camera.stop();
  }

  async function changeFacing(facing) {
    if (facing === settings.facing || !["user", "environment"].includes(facing)) return;
    const previous = settings.facing;
    const active = camera.running || camera.status === "starting";
    settings.facing = facing;
    persist();
    if (!active) {
      updateCamera();
      return;
    }
    const ok = await camera.switchCamera(facing);
    if (!ok) {
      settings.facing = previous;
      persist();
      notify(tr("Selected camera lens is unavailable.", "የተመረጠው ካሜራ አይገኝም።"));
    }
    refreshCamera();
    onCameraChange(camera.status, camera.error);
  }

  async function flipCamera() {
    const res = await camera.cycleCamera();
    if (res.ok) {
      settings.facing = camera.facing;
      persist();
      refreshCamera();
      onCameraChange(camera.status, camera.error);
      notify(res.label ? tr(`Camera: ${res.label}`, `ካሜራ፦ ${res.label}`) : tr("Switched camera.", "ካሜራ ተቀይሯል።"));
    } else {
      notify(tr("Could not switch to another camera.", "ወደ ሌላ ካሜራ መቀየር አልተቻለም።"));
    }
  }

  function stepCamera(now) {
    if (!camera.running) {
      if (latestHands.length || latestDamping) {
        latestHands = [];
        latestDamping = false;
      }
      return null;
    }
    const frame = camera.detectFrame(now);
    if (!frame) return null;
    latestHands = frame.hands;
    latestDamping = frame.damping;
    if (frame.dampStart) engine.silence();
    const blocked = Boolean(document.querySelector("dialog[open]"));
    if (!blocked) {
      for (const pluck of frame.plucks) {
        if (engine.pluck(pluck.stringNumber, pluck.velocity)) {
          onCameraPluck(pluck, now);
        }
      }
    }
    return frame;
  }

  function showMenu(open, focus = true) {
    menu.hidden = !open;
    recordButton.setAttribute("aria-expanded", String(open));
    if (open && focus) menu.querySelector("button:not(:disabled)")?.focus();
  }

  function refreshTimer() {
    ui["record-timer"].textContent = timeLabel(performance.now() - startTime);
  }

  function refreshRecordButton() {
    const recording = recordState === "recording";
    recordButton.classList.toggle("is-recording", recording);
    recordButton.disabled = ["starting", "finishing"].includes(recordState);
    ui["record-timer"].hidden = !recording;
    if (recording) refreshTimer();
    const label =
      {
        recording: tr("Stop recording", "ቅጂ አቁም"),
        starting: tr("Starting recording…", "ቅጂ በመጀመር ላይ…"),
        finishing: tr("Finishing recording…", "ቅጂ በመጨረስ ላይ…"),
      }[recordState] ?? tr("Record", "ቅረጽ");
    recordButton.setAttribute("aria-label", label);
    recordButton.title = label;
    if (ui["record-label"]) ui["record-label"].textContent = label;
  }

  async function startRecording(kind) {
    showMenu(false);
    if (recordState !== "idle") return;
    recordState = "starting";
    refreshRecordButton();
    try {
      await engine.unlock();
      if (kind === "video") await painter.prepare();
      if (await recorder.start(kind)) return;
    } catch {
      notify(tr("Recording could not start.", "መቅረጽ መጀመር አልተቻለም።"));
    }
    recordState = "idle";
    refreshRecordButton();
    recordButton.focus();
  }

  async function stopRecording() {
    recordState = "finishing";
    refreshRecordButton();
    try {
      await recorder.stop();
    } catch {
      notify(tr("Recording could not finish.", "መቅረጹን መጨረስ አልተቻለም።"));
      recordState = "idle";
      refreshRecordButton();
    }
  }

  function metadata(entry) {
    const kind = entry.kind === "video" ? tr("Video", "ቪዲዮ") : tr("Audio", "ድምጽ");
    return kind + " · " + timeLabel(entry.durationMs);
  }

  function fileFor(entry) {
    return new File([entry.blob], entry.fileName, { type: entry.mime.split(";")[0] });
  }

  function refreshTakeText() {
    if (!selected) return;
    ui["take-title"].textContent =
      selected.id === latestId ? tr("Latest take", "አዲስ ቅጂ") : tr("Selected take", "የተመረጠ ቅጂ");
    ui["take-meta"].textContent = metadata(selected);
    let share = false;
    try {
      share = Boolean(navigator.canShare?.({ files: [fileFor(selected)] }));
    } catch {}
    ui["take-share-btn"].hidden = !share;
    ui["take-status"].textContent = storageError
      ? tr("Local storage is unavailable. Download this take to keep it.", "የአካባቢ ማከማቻ አይገኝም። ቅጂውን ለማስቀመጥ ያውርዱ።")
      : "";
  }

  function showTake(entry) {
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentUrl = null;
    selected = entry;
    const mediaNode = ui["take-media"];
    mediaNode.replaceChildren();
    ui["take-preview-section"].hidden = !entry;
    if (!entry) return;
    const player = document.createElement(entry.kind === "video" ? "video" : "audio");
    currentUrl = URL.createObjectURL(entry.blob);
    player.controls = true;
    player.preload = "metadata";
    player.playsInline = true;
    player.src = currentUrl;
    mediaNode.append(player);
    refreshTakeText();
  }

  function refreshLibrary() {
    const list = ui["recordings-list"];
    list.replaceChildren();
    ui["recordings-count"].textContent = String(recordings.size);
    ui["recordings-empty"].hidden = recordings.size > 0;
    ui["recordings-clear-btn"].hidden = recordings.size === 0;
    const formatter = Intl.DateTimeFormat(tr("en", "am"), { dateStyle: "medium", timeStyle: "short" });
    const entries = [...recordings.values()].sort((a, b) => b.id - a.id);
    for (const entry of entries) {
      const row = document.createElement("div");
      row.className = "recording-item";
      const main = document.createElement("div");
      main.className = "recording-item-main";
      const title = document.createElement("div");
      title.className = "recording-item-title";
      title.textContent = formatter.format(entry.id);
      const detail = document.createElement("div");
      detail.className = "recording-item-meta";
      detail.textContent = metadata(entry);
      const preview = document.createElement("button");
      preview.type = "button";
      preview.className = "btn btn-quiet btn-sm";
      preview.textContent = tr("Preview", "ቅድመ እይታ");
      preview.addEventListener("click", () => {
        showTake(entry);
        ui["take-preview-section"].scrollIntoView({ block: "nearest" });
        ui["take-save-btn"].focus();
      });
      main.append(title, detail);
      row.append(main, preview);
      list.append(row);
    }
  }

  async function writeLibrary(method, ...args) {
    const db = await database;
    if (!db) return;
    try {
      await changeLibrary(db, method, ...args);
    } catch {
      storageError = true;
      refreshTakeText();
    }
  }

  function refresh() {
    refreshCamera();
    refreshRecordButton();
    refreshLibrary();
    refreshTakeText();
    if (recorder.recording) void painter.prepare().catch(() => {});
  }

  ui["camera-toggle-btn"].addEventListener("click", () => {
    if (camera.running || camera.status === "starting") stopCamera();
    else void startCamera();
  });
  ui["camera-stop-btn"]?.addEventListener("click", () => {
    stopCamera();
    ui["camera-toggle-btn"].focus();
  });
  ui["camera-facing-quick-btn"]?.addEventListener("click", () => {
    void flipCamera();
  });

  const choices = [ui["record-audio-btn"], ui["record-video-btn"]];
  for (const choice of choices) {
    choice.disabled = !recorder.supports(choice.dataset.recordMode);
    choice.addEventListener("click", () => void startRecording(choice.dataset.recordMode));
  }
  recordButton.addEventListener("click", () => {
    if (recordState === "recording") void stopRecording();
    else showMenu(menu.hidden);
  });
  document.addEventListener("pointerdown", event => {
    if (!menu.hidden && !ui["record-wrap"].contains(event.target)) showMenu(false);
  });
  ui["record-wrap"].addEventListener("focusout", event => {
    if (event.relatedTarget && !ui["record-wrap"].contains(event.relatedTarget)) showMenu(false);
  });
  ui["record-wrap"].addEventListener("keydown", event => {
    if (event.key === "Escape" && !menu.hidden) {
      event.preventDefault();
      showMenu(false);
      recordButton.focus();
    } else if (recordState === "idle" && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      const options = [...menu.querySelectorAll("button:not(:disabled)")];
      if (menu.hidden) showMenu(true, false);
      const index = options.indexOf(document.activeElement);
      const offset = event.key === "ArrowDown" ? 1 : -1;
      options[(index < 0 ? (offset === 1 ? 0 : options.length - 1) : (index + offset + options.length) % options.length)].focus();
    }
  });
  ui["open-recordings-btn"].addEventListener("click", () => {
    showMenu(false);
    if (!dialog.open) dialog.showModal();
  });
  ui["recordings-close-btn"].addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    ui["take-media"].querySelector("audio, video")?.pause();
    recordButton.focus();
  });
  ui["take-save-btn"].addEventListener("click", () => {
    if (!selected || !currentUrl) return;
    const anchor = document.createElement("a");
    anchor.href = currentUrl;
    anchor.download = selected.fileName;
    anchor.click();
    ui["take-status"].textContent = tr("Download started.", "ማውረድ ተጀምሯል።");
  });
  ui["take-share-btn"].addEventListener("click", async () => {
    if (!selected || !navigator.share) return;
    try {
      await navigator.share({ files: [fileFor(selected)], title: tr("Begena recording", "የበገና ቅጂ") });
      ui["take-status"].textContent = tr("Recording shared.", "ቅጂው ተጋርቷል።");
    } catch (error) {
      if (error.name !== "AbortError") {
        ui["take-status"].textContent = tr("Could not share. You can download the file.", "ማጋራት አልተቻለም። ፋይሉን ማውረድ ይችላሉ።");
      }
    }
  });
  ui["take-discard-btn"].addEventListener("click", () => {
    if (!selected) return;
    const id = selected.id;
    if (id === latestId) recorder.discard();
    recordings.delete(id);
    void writeLibrary("delete", id);
    showTake(null);
    refreshLibrary();
    ui["recordings-close-btn"].focus();
  });
  ui["recordings-clear-btn"].addEventListener("click", () => {
    if (!window.confirm(tr("Delete all saved recordings?", "ሁሉንም ቅጂዎች ይሰርዙ?"))) return;
    recorder.discard();
    recordings.clear();
    void writeLibrary("clear");
    showTake(null);
    refreshLibrary();
    ui["recordings-close-btn"].focus();
  });

  void database
    .then(async db => {
      if (!db) return;
      for (const entry of await readLibrary(db)) recordings.set(entry.id, entry);
      refreshLibrary();
    })
    .catch(() => {
      storageError = true;
      refreshTakeText();
    });

  updateCamera();
  refresh();

  return {
    refresh,
    updateCamera,
    changeFacing,
    startCamera,
    stopCamera,
    stepCamera,
    get cameraRunning() { return camera.running; },
    get cameraStatus() { return camera.status; },
    get cameraMirrored() { return camera.mirrored; },
    get cameraFps() { return camera.fps; },
    get cameraError() { return camera.error; },
    get cameraHands() { return latestHands; },
    get cameraDamping() { return latestDamping; },
    get videoElement() { return video; },
  };
}
