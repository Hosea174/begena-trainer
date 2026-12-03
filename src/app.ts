import {
  BegenaEngine,
  bindInstrument,
  PRESETS,
  STRING_LABELS,
  PLAY_STRINGS,
  REST_STRINGS,
  getKeyboardMap,
  noteName,
} from "./engine.ts";
import { setupStudy } from "./study.ts";
import { setupMedia } from "./takes-ui.ts";
import { setupTour } from "./tour.ts";
import { createStageRenderer } from "./stage-fx.ts";
import { FINGER_COLORS } from "./media.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const all = <T extends HTMLElement = HTMLElement>(selector: string) => [...document.querySelectorAll<T>(selector)];
const on = (id, fn) => $(id)?.addEventListener("click", fn);
const text = (id, value) => {
  const node = $(id);
  if (node) node.textContent = value;
};

const LEGACY_SKIN_MAP = {
  classic: "wanza",
  walnut: "wanza",
  ebony: "debr",
  olive: "weyra",
  mahogany: "meskel",
  vellum: "brana",
  cedar: "wanza",
  ochre: "meskel",
  obsidian: "debr",
};
const VALID_SKINS = ["wanza", "weyra", "debr", "brana", "meskel"];

type Preferences = {
  skin: string;
  theme: string;
  lang: string;
  hand: string;
  facing: string;
  sensitivity: number;
  keyOrder: string;
  flip: boolean;
  tray: boolean;
};

const PREFERENCES_VERSION = 2;

let saved: {
  version?: number;
  settings?: Partial<Preferences>;
  sound?: ReturnType<BegenaEngine["snapshot"]>;
} = {};
try {
  saved = JSON.parse(localStorage.getItem("begena.preferences") || "{}") || {};
} catch {}

const rawSkin = saved.settings?.skin;
const initialSkin = VALID_SKINS.includes(rawSkin)
  ? rawSkin
  : LEGACY_SKIN_MAP[rawSkin] ?? "wanza";

const initialTheme = saved.settings?.theme
  ? saved.settings.theme
  : matchMedia("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";

const settings = {
  lang: "en",
  hand: "left",
  facing: "user",
  sensitivity: 0.1,
  keyOrder: "pinky-first",
  flip: false,
  tray: false,
  ...saved.settings,
  // Older installs could have thumb-first saved as the default. Migrate that
  // preference once, then preserve any choice the player makes from here on.
  keyOrder:
    saved.version === PREFERENCES_VERSION &&
    (saved.settings?.keyOrder === "thumb-first" || saved.settings?.keyOrder === "pinky-first")
      ? saved.settings.keyOrder
      : "pinky-first",
  theme: initialTheme === "light" ? "light" : "dark",
  skin: initialSkin,
};

const engine = new BegenaEngine({ ...(saved.sound || {}), layout: "traditional" });
const lang = () => settings.lang;
const t = (en, am) => (lang() === "am" ? am : en);

let study;
let media;
let stageFx;
let lastString = 0;
let lastPluckedFinger = "index";
let resetUndoSnapshot = null;
let noticeMessage = "";
let noticeUntil = 0;
let lastStatusTick = 0;
let prevCameraRunning = false;

const persist = () => {
  try {
    localStorage.setItem(
      "begena.preferences",
      JSON.stringify({ version: PREFERENCES_VERSION, settings, sound: study?.prior || engine.snapshot() }),
    );
  } catch {}
};

function notify(message, durationMs = 5500) {
  noticeMessage = message;
  noticeUntil = performance.now() + durationMs;
  const pill = $("status-text");
  if (pill) {
    pill.classList.add("is-notice");
    pill.textContent = message;
  }
  text("sr-announce", message);
}

function statusString(now) {
  if (noticeMessage && now < noticeUntil) return noticeMessage;
  noticeMessage = "";
  $("status-text")?.classList.remove("is-notice");

  const handName = settings.hand === "right" ? t("right", "ቀኝ") : t("left", "ግራ");
  if (media?.cameraRunning) {
    const fps = Math.round(media.cameraFps);
    const fpsText = fps > 0 ? `${fps} fps` : "…";
    if (media.cameraDamping) {
      return t("Damping — open your hand to play again.", "ዝምታ — ለመጫወት እጅዎን ይክፈቱ።");
    }
    const seesPlay = media.cameraHands.some(hand => hand.role === "play");
    if (seesPlay) {
      return t(
        `Tracking your ${handName} hand at ${fpsText}. Curl a finger to pluck.`,
        `የ${handName} እጅዎን በ${fpsText} እየተከታተለ ነው። ክር ለመምታት ጣትዎን ያጥፉ።`,
      );
    }
    if (media.cameraHands.length) {
      return t(
        `I can see your other hand. Raise your ${handName} hand to play (${fpsText}).`,
        `ሌላኛውን እጅዎን አያለሁ። ለመጫወት የ${handName} እጅዎን ያንሱ (${fpsText})።`,
      );
    }
    return t(
      `Raise your ${handName} hand, back to the camera, fingers up.`,
      `የ${handName} እጅዎን ጀርባ ወደ ካሜራው አቅርበው ጣቶችዎን ወደ ላይ ያድርጉ።`,
    );
  }

  if (media?.cameraStatus === "starting") {
    return t("Starting the camera and hand tracking…", "ካሜራውና የእጅ መከታተያው እየተዘጋጁ ነው…");
  }

  const orderLabel =
    settings.keyOrder === "thumb-first"
      ? t("thumb to pinky", "ከአውራ እስከ ትንሽ ጣት")
      : t("pinky to thumb", "ከትንሽ እስከ አውራ ጣት");
  return t(
    `Keys 1–5 (${orderLabel}), click strings, or start the camera.`,
    `በ1–5 ቁልፎች፣ ክሮቹን በመንካት፣ ወይም ካሜራ በመክፈት ይጫወቱ።`,
  );
}

function modal(id) {
  $<HTMLDialogElement>(id)?.showModal();
}

for (const id of ["settings", "about"]) {
  on(id + "-close-btn", () => $<HTMLDialogElement>(id + "-dialog")?.close());
}

for (const dialog of all<HTMLDialogElement>("dialog")) {
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    ) {
      dialog.close();
    }
  });
}

for (const id of ["settings-btn", "quick-qenet-btn"]) {
  on(id, () => {
    refresh();
    modal("settings-dialog");
    $("settings-btn")?.setAttribute("aria-expanded", "true");
    if (id === "quick-qenet-btn") {
      $("group-qenet")?.scrollIntoView({ block: "nearest" });
    }
  });
}

$("settings-dialog")?.addEventListener("close", () => {
  $("settings-btn")?.setAttribute("aria-expanded", "false");
});
on("open-about-btn", () => modal("about-dialog"));
on("about-done-btn", () => $<HTMLDialogElement>("about-dialog")?.close());

const translations = all("[data-am],[data-am-aria],[data-am-title],[data-am-placeholder]").map(node => ({
  node,
  content: node.dataset.am !== undefined ? [...node.childNodes].map(child => child.cloneNode(true)) : null,
  attrs: [
    ["aria-label", "amAria"],
    ["title", "amTitle"],
    ["placeholder", "amPlaceholder"],
  ]
    .filter(([, key]) => key in node.dataset)
    .map(([attr, key]) => [attr, node.getAttribute(attr), node.dataset[key]]),
}));

function translate() {
  document.documentElement.lang = lang();
  for (const { node, content, attrs } of translations) {
    if (content) {
      if (lang() === "am") node.textContent = node.dataset.am;
      else node.replaceChildren(...content.map(child => child.cloneNode(true)));
    }
    for (const [attr, en, am] of attrs) node.setAttribute(attr, t(en, am));
  }
  text("lang-toggle", t("አማርኛ", "English"));
  const langBtn = $("lang-toggle");
  if (langBtn) {
    langBtn.lang = t("am", "en");
    langBtn.setAttribute("aria-pressed", String(lang() === "am"));
  }
}

function theme() {
  document.documentElement.dataset.theme = settings.theme;
  const dark = settings.theme === "dark";
  const toggle = $("theme-toggle");
  if (toggle) {
    toggle.setAttribute("aria-pressed", String(dark));
    toggle.setAttribute(
      "aria-label",
      dark ? t("Switch to light theme", "ወደ ብርሃን ገጽታ ቀይር") : t("Switch to dark theme", "ወደ ጨለማ ገጽታ ቀይር"),
    );
  }
}

on("theme-toggle", () => {
  settings.theme = settings.theme === "dark" ? "light" : "dark";
  theme();
  persist();
});

on("lang-toggle", () => {
  settings.lang = t("am", "en");
  translate();
  refresh();
  study?.refresh();
  media?.refresh();
  persist();
});

function radios(selector, key, value) {
  for (const btn of all(selector)) {
    const active = btn.dataset[key] === value;
    btn.setAttribute("aria-checked", String(active));
    btn.tabIndex = active ? 0 : -1;
  }
}

function renderPresets() {
  const preset = PRESETS.find(item => item.id === engine.presetId);
  text("active-qenet-label", t(preset.name, preset.geez));
  const group = $("qenet-presets");
  if (!group) return;
  if (group.dataset.language === lang()) {
    radios("button[data-qenet]", "qenet", engine.presetId);
    return;
  }
  group.dataset.language = lang();
  group.replaceChildren();
  for (const item of PRESETS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "preset-card";
    btn.dataset.qenet = item.id;
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", String(item.id === preset.id));
    btn.tabIndex = item.id === preset.id ? 0 : -1;
    const name = document.createElement("span");
    name.className = "preset-name";
    name.textContent = t(item.name, item.geez);
    const sub = document.createElement("span");
    sub.className = "preset-sub";
    sub.textContent = t(item.geez, item.name);
    btn.append(name, sub);
    group.append(btn);
  }
}

function showReadout(stringNumber) {
  const string = STRING_LABELS[stringNumber - 1];
  lastPluckedFinger = string?.finger ?? "index";
  text("readout-string", t("String ", "ክር ") + stringNumber);
  text("readout-note", noteName(engine.midi(stringNumber)));
  text("readout-hz", engine.frequency(stringNumber).toFixed(1) + " Hz");
  const dot = $("readout-dot");
  if (dot) dot.style.background = FINGER_COLORS[lastPluckedFinger] ?? "var(--accent)";
}

const touchKeys = $("stage-touch-keys");
const fingersAm = ["አውራ", "አመልካች", "መካከለኛ", "ቀለበት", "ትንሽ"];
const pads = PLAY_STRINGS.map((n, i) => {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.dataset.finger = STRING_LABELS[n - 1].finger;
  const num = document.createElement("span");
  num.className = "touch-key-num";
  num.textContent = String(i + 1);
  const title = document.createElement("strong");
  const finger = document.createElement("span");
  finger.className = "touch-key-finger";
  btn.append(num, title, finger);
  touchKeys?.append(btn);
  btn.onclick = () => engine.pluck(n, 0.8);
  return { btn, title, finger, n, i };
});

function isSoundAtDefault() {
  const defaults = new BegenaEngine({ presetId: engine.presetId, layout: engine.layout, soundSource: engine.soundSource });
  return (
    engine.rootMidi === defaults.rootMidi &&
    Math.abs(engine.buzz - defaults.buzz) < 1e-6 &&
    Math.abs(engine.rattle - defaults.rattle) < 1e-6 &&
    Math.abs(engine.volume - defaults.volume) < 1e-6 &&
    engine.tunes.every(tune => tune.semitones === 0 && tune.cents === 0) &&
    engine.active.every((val, idx) => val === defaults.active[idx])
  );
}

function effectiveFlip() {
  const autoFlip = Boolean(media?.cameraRunning && (settings.hand === "left") === (settings.facing === "user"));
  return autoFlip !== Boolean(settings.flip);
}

function rattleLabel(value) {
  const pct = `${Math.round(value * 100)}%`;
  const word =
    value < 0.2
      ? t("Tight", "ጥብቅ")
      : value < 0.4
        ? t("Firm", "ጠንካራ")
        : value <= 0.6
          ? t("Medium", "መካከለኛ")
          : value <= 0.8
            ? t("Loose", "ላላ")
            : t("Very loose", "በጣም ላላ");
  return `${word} · ${pct}`;
}

function refresh() {
  theme();
  renderPresets();

  for (const [key, val] of Object.entries({
    skin: settings.skin,
    hand: settings.hand,
    keyOrder: settings.keyOrder,
    camera: settings.facing,
    soundSource: engine.soundSource,
  })) {
    const attr = key === "keyOrder" ? "key-order" : key === "soundSource" ? "sound-source" : key;
    radios("button[data-" + attr + "]", key, val);
  }

  const samplesBtn = document.querySelector<HTMLButtonElement>('button[data-sound-source="samples"]');
  if (samplesBtn) samplesBtn.disabled = !engine.hasRecordings;

  const usingSamples = engine.playsRecordings;
  if ($("field-buzz")) $("field-buzz").hidden = usingSamples;
  if ($("field-rattle")) $("field-rattle").hidden = usingSamples;

  const flipped = effectiveFlip();
  engine.setFromBack(flipped);
  Object.assign($("begena-instrument").dataset, {
    layout: engine.layout,
    skin: settings.skin,
    flipped: String(flipped),
  });
  Object.assign($("app").dataset, {
    showStrings: String(settings.tray),
    flipped: String(flipped),
  });

  $("string-tuning-tray").hidden = !settings.tray;
  $<HTMLInputElement>("show-strings-toggle").checked = settings.tray;
  $("tune-tray-btn").setAttribute("aria-expanded", String(settings.tray));
  $<HTMLInputElement>("flip-begena-toggle").checked = settings.flip;

  const root = noteName(engine.rootMidi);
  text("active-root-label", root);
  text("root-note", root);
  text("root-hz", (440 * 2 ** ((engine.rootMidi - 69) / 12)).toFixed(1) + " Hz");
  $<HTMLInputElement>("root-pitch").value = String(engine.rootMidi);

  for (const [key, value] of Object.entries({
    buzz: engine.buzz,
    volume: engine.volume,
    rattle: engine.rattle,
    sensitivity: settings.sensitivity,
  })) {
    const range = $<HTMLInputElement>(key + "-range");
    if (range) range.value = String(Math.round(value * 100));
    text(key + "-value", key === "rattle" ? rattleLabel(value) : Math.round(value * 100) + "%");
  }

  const keys = Object.fromEntries(
    Object.entries(getKeyboardMap(settings.keyOrder)).map(([key, n]) => [n, key.toUpperCase()]),
  );

  for (const { stringNumber: n } of STRING_LABELS) {
    const btn = $("string-" + n);
    btn.dataset.active = String(engine.active[n - 1]);
    const note = noteName(engine.midi(n));
    const hz = engine.frequency(n).toFixed(1) + " Hz";
    const tune = engine.tunes[n - 1];
    const field = <T extends HTMLElement = HTMLElement>(name: string) => document.querySelector<T>("[data-" + name + '="' + n + '"]');
    field("string-note").textContent = note;
    field("string-key").textContent = keys[n];
    btn.dataset.key = keys[n];
    const marker = btn.querySelector(".string-marker");
    if (marker && btn.dataset.role === "played") marker.textContent = keys[n];
    field("tune-note").textContent = note;
    field("tune-hz").textContent = hz;
    field("tune-semi").textContent = tune.semitones > 0 ? `+${tune.semitones}` : String(tune.semitones);
    field<HTMLInputElement>("tune-cents").value = String(tune.cents);
    field<HTMLInputElement>("tune-active").checked = engine.active[n - 1];
    field("tune-string").dataset.active = String(engine.active[n - 1]);
    btn.setAttribute(
      "aria-label",
      t("String ", "ክር ") +
        n +
        " · " +
        note +
        " · " +
        t("key ", "ቁልፍ ") +
        keys[n] +
        (engine.active[n - 1] ? "" : " · " + t("muted", "ዝግ")),
    );
  }

  for (const { btn, title, finger, n, i } of pads) {
    btn.querySelector(".touch-key-num").textContent = keys[n];
    btn.setAttribute("aria-label", t("Play key ", "ቁልፍ ይጫወቱ ") + keys[n]);
    title.textContent = noteName(engine.midi(n));
    finger.textContent = t(STRING_LABELS[n - 1].finger, fingersAm[i]);
    btn.disabled = !engine.active[n - 1];
  }

  const atDefault = isSoundAtDefault();
  if (resetUndoSnapshot && !atDefault) resetUndoSnapshot = null;
  const resetBtn = $<HTMLButtonElement>("reset-settings-btn");
  if (resetBtn) {
    resetBtn.textContent = resetUndoSnapshot
      ? t("Undo", "ቀልብስ")
      : t("Reset", "መልስ");
    resetBtn.disabled = atDefault && !resetUndoSnapshot;
  }

  if (lastString) showReadout(lastString);
  if (media && !noticeMessage) text("status-text", statusString(performance.now()));
  if (stageFx) requestAnimationFrame(() => stageFx.measure());
}

let pendingPreset;
function apply(fn) {
  fn();
  refresh();
  persist();
}

$("qenet-presets")?.addEventListener("click", event => {
  const btn = (event.target as Element).closest<HTMLButtonElement>("[data-qenet]");
  if (!btn || btn.dataset.qenet === engine.presetId) return;
  pendingPreset = btn.dataset.qenet;
  if (study.active?.preset) modal("qenet-lock-dialog");
  else apply(() => engine.setPreset(pendingPreset));
});

on("qenet-lock-stay-btn", () => $<HTMLDialogElement>("qenet-lock-dialog")?.close());
on("qenet-lock-change-btn", () => {
  $<HTMLDialogElement>("qenet-lock-dialog")?.close();
  study.close();
  apply(() => engine.setPreset(pendingPreset));
});

for (const group of all('[role="radiogroup"]')) {
  group.addEventListener("keydown", event => {
    const buttons = [...group.querySelectorAll<HTMLButtonElement>('button[role="radio"]')];
    const i = buttons.findIndex(button => button === event.target);
    if (i < 0 || !["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    let next = i + (["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 1);
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = buttons.length - 1;
    const btn = buttons[(next + buttons.length) % buttons.length];
    btn.focus();
    btn.click();
  });
}

for (const btn of all<HTMLButtonElement>("button[data-sound-source]")) {
  btn.onclick = () => {
    if (btn.disabled) return;
    apply(() => engine.setSoundSource(btn.dataset.soundSource));
  };
}

for (const btn of all("button[data-skin],button[data-key-order],button[data-hand]")) {
  btn.onclick = () =>
    apply(() => {
      const key = Object.keys(btn.dataset).find(k => ["skin", "keyOrder", "hand"].includes(k));
      settings[key] = btn.dataset[key];
      media.updateCamera();
      study.refresh();
    });
}

for (const btn of all("button[data-camera]")) {
  btn.onclick = async () => {
    await media.changeFacing(btn.dataset.camera);
    refresh();
    persist();
  };
}

for (const [id, key] of [
  ["root-pitch", "rootMidi"],
  ["buzz-range", "buzz"],
  ["volume-range", "volume"],
  ["rattle-range", "rattle"],
]) {
  const el = $(id);
  if (el) {
    el.oninput = event =>
      apply(() =>
        engine.configure({
          [key]: Number((event.target as HTMLInputElement).value) / (key === "rootMidi" ? 1 : 100),
        }),
      );
  }
}

$("sensitivity-range").oninput = event =>
  apply(() => {
    settings.sensitivity = Number((event.target as HTMLInputElement).value) / 100;
    media.updateCamera();
  });

on("reset-settings-btn", () => {
  if (resetUndoSnapshot) {
    const restore = resetUndoSnapshot;
    resetUndoSnapshot = null;
    apply(() => engine.restore(restore));
    notify(t("Your changes are back.", "ለውጦችዎ ተመልሰዋል።"));
  } else {
    resetUndoSnapshot = engine.snapshot();
    apply(() => engine.reset());
    notify(t("Sound and string offsets restored to default.", "ድምፁና ቅኝቱ ወደ መጀመሪያው ተመልሰዋል።"));
  }
});

function tray(show) {
  apply(() => {
    settings.tray = show;
  });
}
on("tune-tray-btn", () => tray(!settings.tray));
on("close-tune-tray-btn", () => tray(false));
$("show-strings-toggle").onchange = event => tray((event.target as HTMLInputElement).checked);
$("flip-begena-toggle").onchange = event =>
  apply(() => {
    settings.flip = (event.target as HTMLInputElement).checked;
  });

for (const input of all<HTMLInputElement>("[data-tune-active]")) {
  input.onchange = () =>
    apply(() => engine.setEnabled(Number(input.dataset.tuneActive), input.checked));
}
for (const input of all<HTMLInputElement>("[data-tune-cents]")) {
  input.oninput = () =>
    apply(() => engine.tune(Number(input.dataset.tuneCents), { cents: Number(input.value) }));
  input.ondblclick = () =>
    apply(() => engine.tune(Number(input.dataset.tuneCents), { cents: 0 }));
}
for (const btn of all("[data-tune-step]")) {
  btn.onclick = () =>
    apply(() => {
      const n = Number(btn.dataset.tuneString);
      engine.tune(n, {
        semitones: engine.tunes[n - 1].semitones + Number(btn.dataset.tuneStep),
      });
    });
}

stageFx = createStageRenderer({
  stage: $("stage"),
  bgCanvas: $("stage-bg-canvas"),
  fxCanvas: $("stage-fx-canvas"),
  stringsContainer: $("begena-strings"),
});

translate();
refresh();

study = setupStudy({
  engine,
  lang,
  keyOrder: () => settings.keyOrder,
  onSoundChange: refresh,
  onTargetChange: () => stageFx?.measure(),
  onWrong: stringNumber => stageFx?.markWrong(stringNumber),
  notify,
});

media = setupMedia({
  engine,
  lang,
  settings,
  stage: $("stage"),
  bgCanvas: $("stage-bg-canvas"),
  fxCanvas: $("stage-fx-canvas"),
  onCameraChange: () => {
    refresh();
  },
  onCameraPluck: (pluck, now) => {
    const restNumber = REST_STRINGS[PLAY_STRINGS.indexOf(pluck.stringNumber)];
    if (!restNumber || !stageFx.metrics) return;
    const { height } = stageFx.metrics;
    const vh = media.videoElement?.videoHeight || height;
    const vw = media.videoElement?.videoWidth || stageFx.metrics.width;
    const scale = Math.max(stageFx.metrics.width / vw, height / vh);
    const py = (height - vh * scale) / 2 + pluck.tip.y * (vh * scale);
    stageFx.addRestMark({
      stringIndex: restNumber - 1,
      y: py,
      finger: pluck.finger,
      at: now,
    });
  },
  notify,
  persist,
});

setupTour({ lang });
on("learn-btn", () => study.openLibrary());
on("import-notes-btn", () => study.openImport());

const flash = new Map();
engine.addEventListener("pluck", (event: CustomEvent<{ stringNumber: number; sympathetic: boolean; source: string }>) => {
  const { detail } = event;
  const n = detail.stringNumber;
  const btn = $("string-" + n);
  stageFx?.markPlucked(n);
  clearTimeout(flash.get(n));
  btn?.classList.remove("is-plucked");
  void btn?.offsetWidth;
  btn?.classList.add("is-plucked");
  const pad = pads.find(p => p.n === n)?.btn;
  pad?.classList.add("is-plucked");
  flash.set(
    n,
    setTimeout(() => {
      btn?.classList.remove("is-plucked");
      pad?.classList.remove("is-plucked");
    }, 460),
  );
  if (!detail.sympathetic) {
    lastString = n;
    showReadout(n);
    if (detail.source !== "playback") study.pluck(n);
  }
});

engine.addEventListener("silence", () => {
  for (const btn of all(".is-plucked")) btn.classList.remove("is-plucked");
  stageFx?.clearPlucks();
});

engine.addEventListener("samplesloaded", () => {
  refresh();
});

engine.addEventListener("audioerror", (event: CustomEvent<Error>) => {
  const { detail } = event;
  notify(t(`Audio could not start: ${detail?.message ?? detail}`, "ድምፅ መጀመር አልተቻለም።"));
});

bindInstrument($("begena-strings"), engine, {
  keyOrder: () => settings.keyOrder,
});

for (const eventName of ["touchend", "pointerup", "click", "keydown"]) {
  document.addEventListener(eventName, () => engine.resume(), { capture: true, passive: true });
}

function renderLoop(now) {
  if (media.cameraRunning !== prevCameraRunning) {
    prevCameraRunning = media.cameraRunning;
    refresh();
  }
  media.stepCamera(now);
  stageFx.render({
    time: now,
    engine,
    targetString: study.targetString,
    hands: media.cameraHands,
    video: media.videoElement,
    showVideo: media.cameraRunning,
    mirrored: media.cameraMirrored,
    damping: media.cameraDamping,
    dampingLabel: t("Damping", "ዝምታ"),
    isDark: settings.theme === "dark",
  });

  if (now - lastStatusTick > 280) {
    lastStatusTick = now;
    const pill = $("status-text");
    const nextStatus = statusString(now);
    if (pill && pill.textContent !== nextStatus) pill.textContent = nextStatus;
  }
  requestAnimationFrame(renderLoop);
}

stageFx.measure();
requestAnimationFrame(renderLoop);
