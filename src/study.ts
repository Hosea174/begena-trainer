import { getKeyboardMap, noteName, PRESETS, STRING_LABELS } from "./engine.ts";
import { customLessons, lessons, newSession, removeLesson, saveLesson, stringFor, type Lesson } from "./lessons.ts";
import { createScore, errorText, MAX_SCORE_SIZE, noteError, parseNotation, readNotesFile } from "./notes.ts";
import { searchRank } from "./search.ts";

export function elt(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function action(text, callback, className) {
  const button = elt("button", text, className);
  button.type = "button";
  button.addEventListener("click", callback);
  return button;
}

function levelIndexForLine(item, lineIndex) {
  if (!item.levels?.length) return -1;
  if (item.levelStarts?.length) {
    let matched = 0;
    for (let i = 0; i < item.levelStarts.length; i++) {
      if (item.levelStarts[i] <= lineIndex) matched = i;
    }
    return matched;
  }
  return Math.min(item.levels.length - 1, Math.floor(lineIndex / 2));
}

export function setupStudy({
  engine,
  lang,
  keyOrder,
  onSoundChange,
  onWrong,
  notify,
}) {
  const el = id => document.getElementById(id);
  const fields = ids => Object.fromEntries(ids.split(" ").map(id => [id, el(id)]));
  const learn = fields("learn-dialog learn-exercises-list learn-songs-list learn-imported-list learn-imported-empty");
  const notes = fields("notes-import-dialog notes-import-form notes-title-input notes-qenet-select notes-tempo-input notes-textarea notes-file-input notes-error notes-preview notes-save-btn notes-start-btn imported-songs-list imported-songs-empty");
  const ribbon = fields("lesson-bar lesson-badge lesson-title lesson-progress lesson-notes lesson-line-lyric lesson-demo-btn lesson-restart-btn lesson-finish-btn lesson-complete lesson-result");
  const reportUi = fields("practice-report-dialog report-title report-subtitle report-stats report-focus report-keys report-close-btn report-end-btn report-again-btn");

  const titleInput = notes["notes-title-input"];
  const qenetInput = notes["notes-qenet-select"];
  const tempoInput = notes["notes-tempo-input"];
  const textarea = notes["notes-textarea"];
  const file = notes["notes-file-input"];
  const libraryDialog = learn["learn-dialog"];
  const searchInput = el("library-search") as HTMLInputElement;
  let libraryFilter = "all";
  const importDialog = notes["notes-import-dialog"];
  const reportDialog = reportUi["practice-report-dialog"];
  const errorNode = notes["notes-error"];
  const t = (en, am) => (lang() === "am" ? am : en);
  const lessonTitle = item => t(item.title, item.geez ?? item.title);
  const presetName = id => {
    const preset = PRESETS.find(item => item.id === id);
    return preset ? t(preset.name, preset.geez) : "";
  };

  const modeInput = elt("select", null, "select-input");
  const modeLabel = elt("label", null, "field");
  const modeName = elt("span", null, "field-name");
  const modes = [new Option("", "string"), new Option("", "finger")];
  modeInput.append(...modes);
  modeLabel.append(modeName, modeInput);
  textarea.parentElement.before(modeLabel);

  const saveStatus = elt("p", null, "empty-note");
  saveStatus.setAttribute("role", "status");
  saveStatus.hidden = true;
  notes["notes-import-form"].querySelector(".dialog-actions").after(saveStatus);
  textarea.maxLength = MAX_SCORE_SIZE;
  qenetInput.replaceChildren(...PRESETS.map(preset => new Option(preset.name, preset.id)));
  qenetInput.value = engine.presetId;

  let session = null;
  let prior = null;
  let switchedPreset = false;
  let forcedStrings = [];
  let demo = false;
  let demoPos = null;
  let nextDemoStep = 0;
  let nextDemoAt = 0;
  let resumeDelay = null;

  function resetDemo() {
    demo = false;
    demoPos = null;
    nextDemoStep = 0;
    nextDemoAt = 0;
    resumeDelay = null;
  }
  let formError = null;
  let wrongNode;
  let wrongTimer;
  let hitNode;
  let hitTimer;
  let fileSelection = 0;

  function kindLabel(item) {
    switch (item.kind) {
      case "Exercise": return t("Exercise", "ልምምድ");
      case "Score": return t("Mezmur", "መዝሙር");
      default: return t("Your score", "የገባ ኖታ");
    }
  }

  function displayCatalog(container, items) {
    container.replaceChildren(
      ...items.map(item => {
        const row = elt("div", null, "catalog-item is-clickable");
        row.tabIndex = 0;
        row.setAttribute("role", "button");
        row.setAttribute("aria-label", `${t("Practice", "ተለማመድ")} · ${lessonTitle(item)}`);
        row.addEventListener("click", event => {
          if (event.target.closest("button")) return;
          start(item);
        });
        row.addEventListener("keydown", event => {
          if (event.target !== row) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            start(item);
          }
        });
        const main = elt("div", null, "catalog-item-main");
        const titleRow = elt("div", null, "catalog-item-head");
        titleRow.append(elt("strong", lessonTitle(item), "catalog-item-title"));
        if (item.geez && lang() !== "am") {
          const alternate = elt("span", item.geez, "catalog-item-geez");
          alternate.lang = "am";
          titleRow.append(alternate);
        }
        main.append(titleRow);

        const info = item.kind === "Exercise"
          ? t(`${item.levels.length} levels`, `${item.levels.length} ደረጃዎች`)
          : t(`${item.lines.length} lines`, `${item.lines.length} መስመሮች`);
        const metaParts = [presetName(item.preset), info];
        if (item.lyrics?.length || item.lineLyrics?.length) metaParts.push(t("Lyrics", "ግጥም"));
        if (item.by && item.by !== "Traditional · Selamta kotera") metaParts.push(item.by);
        main.append(elt("span", metaParts.filter(Boolean).join(" · "), "catalog-item-meta"));

        const actions = elt("div", null, "catalog-item-actions");
        if (item.kind === "Your score") {
          const remove = action(
            t("Remove", "ሰርዝ"),
            event => {
              event.stopPropagation();
              if (!confirm(t(`Remove “${item.title}” from your library?`, `«${item.title}» ከዝርዝሩ ይሰረዝ?`))) return;
              try {
                removeLesson(item.id);
                renderCatalogs();
              } catch (error) {
                notify(errorText(error, lang()));
              }
            },
            "btn btn-quiet btn-sm",
          );
          remove.setAttribute("aria-label", `${remove.textContent} · ${item.title}`);
          actions.append(remove);
        }

        const chevron = elt("span", "›", "catalog-item-chevron");
        chevron.setAttribute("aria-hidden", "true");
        actions.append(chevron);

        row.append(main, actions);
        return row;
      }),
    );
  }

  function renderCatalogs() {
    let saved = [];
    try {
      saved = customLessons();
    } catch (error) {
      notify(errorText(error, lang()));
    }
    const practice = lessons.filter(lesson => Array.isArray(lesson.lines));
    const byLinesDesc = (a, b) => (b.lines?.length ?? 0) - (a.lines?.length ?? 0);
    const pinnedScoreOrder = ["abatachin", "begetesemani"];
    const byScoreOrder = (a, b) => {
      const pa = pinnedScoreOrder.indexOf(a.id);
      const pb = pinnedScoreOrder.indexOf(b.id);
      if (pa !== -1 || pb !== -1) {
        if (pa === -1) return 1;
        if (pb === -1) return -1;
        return pa - pb;
      }
      return byLinesDesc(a, b);
    };
    const sortedSaved = [...saved].sort(byLinesDesc);
    let resultCount = 0;
    for (const [category, id, items] of [
      ["exercises", "learn-exercises-list", practice.filter(lesson => lesson.kind === "Exercise")],
      ["songs", "learn-songs-list", practice.filter(lesson => lesson.kind === "Score").sort(byScoreOrder)],
      ["saved", "learn-imported-list", sortedSaved],
    ] as const) {
      const matches = items.map(item => ({ item, rank: searchRank(searchInput.value, [item.title, item.geez, item.by, presetName(item.preset)]) }))
        .filter(match => Number.isFinite(match.rank)).sort((a, b) => a.rank - b.rank).map(match => match.item);
      const visible = libraryFilter === "all" || libraryFilter === category;
      displayCatalog(learn[id], matches);
      learn[id].closest("section").hidden = !visible || (!matches.length && (category !== "saved" || !!searchInput.value.trim() || !!saved.length));
      if (visible) resultCount += matches.length;
    }
    el("library-result-count").textContent = t(`${resultCount} results`, `${resultCount} ውጤቶች`);
    el("library-no-results").hidden = resultCount > 0;
    displayCatalog(notes["imported-songs-list"], sortedSaved);
    learn["learn-imported-empty"].hidden = !!saved.length || !!searchInput.value.trim();
    notes["imported-songs-empty"].hidden = !!saved.length;
  }

  function closeDialogs(except?: HTMLDialogElement) {
    for (const dialog of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) {
      if (dialog !== except) dialog.close();
    }
  }

  function openLibrary() {
    closeDialogs(libraryDialog);
    renderCatalogs();
    if (!libraryDialog.open) libraryDialog.showModal();
    searchInput.focus();
  }

  searchInput.addEventListener("input", renderCatalogs);
  el("library-search-clear").addEventListener("click", () => {
    searchInput.value = "";
    renderCatalogs();
    searchInput.focus();
  });
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-library-filter]")) {
    button.addEventListener("click", () => {
      libraryFilter = button.dataset.libraryFilter;
      for (const peer of document.querySelectorAll("[data-library-filter]")) peer.setAttribute("aria-pressed", String(peer === button));
      renderCatalogs();
    });
  }

  function openImport() {
    closeDialogs(importDialog);
    if (!titleInput.value && !textarea.value) qenetInput.value = engine.presetId;
    renderCatalogs();
    renderPreview();
    if (!importDialog.open) importDialog.showModal();
  }

  function markWrong(number) {
    clearTimeout(wrongTimer);
    wrongNode?.classList.remove("is-wrong");
    wrongNode = document.querySelector(`[data-string="${number}"]`);
    wrongNode?.classList.add("is-wrong");
    onWrong?.(number);
    wrongTimer = setTimeout(() => wrongNode?.classList.remove("is-wrong"), 420);
  }

  function markHit(number) {
    clearTimeout(hitTimer);
    hitNode?.classList.remove("is-hit");
    hitNode = document.querySelector(`[data-string="${number}"]`);
    if (hitNode) {
      void hitNode.offsetWidth;
      hitNode.classList.add("is-hit");
    }
    hitTimer = setTimeout(() => hitNode?.classList.remove("is-hit"), 420);
  }

  function originalSound() {
    if (!prior) return null;
    const sound = engine.snapshot();
    if (switchedPreset) {
      sound.presetId = prior.presetId;
      sound.tunes = prior.tunes;
      if (sound.layout === prior.layout) sound.active = prior.active;
    } else if (sound.layout === prior.layout && sound.presetId === prior.presetId) {
      for (const number of forcedStrings) sound.active[number - 1] = prior.active[number - 1];
    }
    return sound;
  }

  function close() {
    if (!session) return;
    if (reportDialog?.open) reportDialog.close();
    const sound = originalSound();
    session = null;
    prior = null;
    switchedPreset = false;
    forcedStrings = [];
    resetDemo();
    engine.silence();
    if (sound) {
      engine.restore(sound);
      onSoundChange();
    }
    renderLesson();
  }

  function start(item: Lesson) {
    closeDialogs();
    close();
    session = newSession(item);
    switchedPreset = !!item.preset && item.preset !== engine.presetId;
    if (switchedPreset) {
      prior = engine.snapshot();
      engine.setPreset(item.preset);
    }
    if (item.lines) {
      const usedStrings = new Set(item.lines.flat(2).map(note => stringFor(item, note)));
      forcedStrings = [...usedStrings].filter(number => number && !engine.active[number - 1]);
      if (forcedStrings.length) {
        prior ??= engine.snapshot();
        for (const number of forcedStrings) engine.setEnabled(number, true);
      }
    }
    if (prior) onSoundChange();
    renderLesson();
    el("sr-announce").textContent = lessonTitle(item);
    ribbon["lesson-bar"].scrollIntoView({ block: "nearest" });
    ribbon["lesson-bar"].tabIndex = -1;
    ribbon["lesson-bar"].focus({ preventScroll: true });
  }

  function renderLesson(feedback = null) {
    const wrong = feedback === "wrong";
    const justHit = feedback === "hit";
    document.querySelector(".string-target.is-target")?.classList.remove("is-target");
    const item = session?.lesson;
    ribbon["lesson-bar"].hidden = !item;
    if (!item) {
      return;
    }

    ribbon["lesson-title"].textContent = lessonTitle(item);
    ribbon["lesson-badge"].textContent = kindLabel(item);
    const demoLabel = demo ? t("Pause demo", "ማሳያውን ለአፍታ አቁም")
      : resumeDelay !== null ? t("Resume demo", "ማሳያውን ቀጥል")
      : t("Play demo", "ማሳያ አጫውት");
    ribbon["lesson-demo-btn"].dataset.active = String(demo);
    ribbon["lesson-demo-btn"].setAttribute("aria-label", demoLabel);
    ribbon["lesson-demo-btn"].title = demoLabel;
    for (const control of ["lesson-demo-btn", "lesson-restart-btn", "lesson-finish-btn"]) {
      ribbon[control].hidden = session.done;
    }

    const strip = ribbon["lesson-notes"];
    const lineCaptionNode = ribbon["lesson-line-lyric"];
    strip.hidden = session.done;
    ribbon["lesson-complete"].hidden = !session.done;
    if (session.done) {
      strip.classList.remove("has-lyrics");
      if (lineCaptionNode) {
        lineCaptionNode.hidden = true;
        lineCaptionNode.textContent = "";
      }
      const acc = session.accuracy;
      const accText = acc !== null ? ` · ${acc}%` : "";
      ribbon["lesson-result"].textContent = t(
        `${session.hits} correct · ${session.wrong} mistakes${accText}`,
        `${session.hits} ትክክል · ${session.wrong} ስህተት${accText}`,
      );
      return;
    }

    const activeLine = demo && demoPos ? demoPos.line : session.line;
    const activeIndex = demo && demoPos ? demoPos.index : session.index;
    const activeTarget = demo && demoPos ? demoPos.stringNumber : session.target;

    const levelIdx = levelIndexForLine(item, activeLine);
    const lineLabel = t(`Line ${activeLine + 1}/${item.lines.length}`, `መስመር ${activeLine + 1}/${item.lines.length}`);
    const progress = [presetName(engine.presetId)];
    if (item.by) progress.push(t(`by ${item.by}`, item.by));
    if (demo) progress.push(t("Demo", "ማሳያ"));
    if (levelIdx >= 0) {
      const name = t(item.levels[levelIdx], item.levelsAm?.[levelIdx] ?? item.levels[levelIdx]);
      progress.push(
        item.kind === "Score"
          ? name
          : t(`Level ${levelIdx + 1}/${item.levels.length} · ${name}`, `ደረጃ ${levelIdx + 1}/${item.levels.length} · ${name}`),
      );
    }
    progress.push(lineLabel, t(`Round ${session.round}`, `ዙር ${session.round}`));
    if (session.accuracy !== null) progress.push(`${session.accuracy}%`);
    if (session.wrong > 0) {
      progress.push(t(`${session.wrong} ${session.wrong === 1 ? "mistake" : "mistakes"}`, `${session.wrong} ስህተት`));
    }
    ribbon["lesson-progress"].textContent = progress.join(" · ");

    const keys = getKeyboardMap(keyOrder());
    const line = item.lines[activeLine];
    const lineLyrics = item.lyrics?.[activeLine] ?? null;
    const lineCaption = !lineLyrics ? (item.lineLyrics?.[activeLine] ?? "") : "";
    if (lineCaptionNode) {
      lineCaptionNode.textContent = lineCaption;
      lineCaptionNode.hidden = !lineCaption;
    }
    strip.classList.toggle("has-lyrics", Boolean(lineLyrics));
    const phrases = [];
    let index = 0;
    for (const group of line) {
      const phrase = elt("span", null, "lesson-phrase");
      phrase.setAttribute("role", "presentation");
      for (const value of group) {
        const number = stringFor(item, value);
        const current = number && index === activeIndex;
        const past = number && index < activeIndex;
        const wrongStep = current && wrong;
        const chip = elt("span", null, "lesson-note");
        let lyricSlot = null;
        if (number) {
          const finger = STRING_LABELS[number - 1]?.finger;
          if (finger) chip.dataset.finger = finger;
          const key = Object.keys(keys).find(entry => keys[entry] === number)?.toUpperCase();
          chip.textContent = key;
          const syl = lineLyrics ? (lineLyrics[index] ?? "") : "";
          const cueLabel = syl || (lineLyrics ? t("Instrumental", "መሣሪያ ብቻ") : "");
          chip.title = t("Press ", "ይጫኑ ") + key + (cueLabel ? ` · ${cueLabel}` : "");
          chip.setAttribute("aria-label", chip.title);
          if (current) {
            chip.classList.add("is-current");
            if (wrongStep) chip.classList.add("is-wrong");
            chip.setAttribute("aria-current", "step");
          } else if (past) {
            chip.classList.add("is-past");
          }
          if (lineLyrics) {
            lyricSlot = elt("span", syl || "♪", "lesson-syllable");
            if (syl) {
              lyricSlot.lang = "am";
            } else {
              lyricSlot.classList.add("is-instrumental");
              lyricSlot.title = t("Instrumental", "መሣሪያ ብቻ");
              lyricSlot.setAttribute("aria-label", lyricSlot.title);
            }
          }
          const seekTarget = lineLyrics ? null : chip;
          if (seekTarget) {
            seekTarget.dataset.seekLine = String(activeLine);
            seekTarget.dataset.seekIndex = String(index);
            seekTarget.classList.add("is-seekable");
            seekTarget.tabIndex = 0;
          }
          if (lineLyrics) {
            const step = elt("span", null, "lesson-step is-seekable");
            step.setAttribute("role", "listitem");
            step.dataset.seekLine = String(activeLine);
            step.dataset.seekIndex = String(index);
            step.tabIndex = 0;
            if (current) step.classList.add("is-current");
            if (past) step.classList.add("is-past");
            if (wrongStep) step.classList.add("is-wrong");
            step.append(chip, lyricSlot);
            phrase.append(step);
          } else {
            chip.setAttribute("role", "listitem");
            phrase.append(chip);
          }
          index++;
        } else {
          chip.textContent = "–";
          chip.classList.add("is-gap");
          chip.title = t("Pause", "እረፍት");
          if (lineLyrics) {
            lyricSlot = elt("span", "", "lesson-syllable is-empty");
            lyricSlot.setAttribute("aria-hidden", "true");
            const step = elt("span", null, "lesson-step is-gap");
            step.setAttribute("role", "listitem");
            step.append(chip, lyricSlot);
            phrase.append(step);
          } else {
            chip.setAttribute("role", "listitem");
            phrase.append(chip);
          }
        }
      }
      phrases.push(phrase);
    }
    strip.replaceChildren(...phrases);
    const currentChip = strip.querySelector(".is-current");
    if (currentChip) {
      const r = currentChip.getBoundingClientRect(), bounds = strip.getBoundingClientRect();
      if (r.bottom > bounds.bottom || r.top < bounds.top) strip.scrollTop += r.top - bounds.top - 6;
    }

    document.querySelector(`[data-string="${activeTarget}"]`)?.classList.add("is-target");
  }

  function openReport(stopAudio = true) {
    if (!session || !reportDialog) return;
    if (stopAudio) engine.silence();
    resetDemo();
    session.done = true;
    renderLesson();

    const item = session.lesson;
    const rep = session.report();
    const keyMap = getKeyboardMap(keyOrder());
    const keyForString = stringNumber =>
      Object.keys(keyMap).find(entry => keyMap[entry] === stringNumber)?.toUpperCase() ?? String(stringNumber);
    const fingerNamesAm = { thumb: "አውራ", index: "አመልካች", middle: "መካከለኛ", ring: "ቀለበት", pinky: "ትንሽ" };
    const fingerNamesEn = { thumb: "Thumb", index: "Index", middle: "Middle", ring: "Ring", pinky: "Pinky" };
    const fingerOf = stringNumber => STRING_LABELS[stringNumber - 1]?.finger ?? "index";

    const qenetLabel = presetName(engine.presetId);
    const roundsLabel = rep.rounds > 0
      ? t(`${rep.rounds} ${rep.rounds === 1 ? "round" : "rounds"}`, `${rep.rounds} ዙር`)
      : t("Partial session", "ከፊል ልምምድ");
    reportUi["report-subtitle"].textContent = [lessonTitle(item), qenetLabel, roundsLabel].filter(Boolean).join(" · ");

    const totalSec = Math.max(0, Math.round(rep.durationMs / 1000));
    const timeStr = `${Math.floor(totalSec / 60)}:${String(totalSec % 60).padStart(2, "0")}`;
    const accClass = rep.accuracy === null ? "" : rep.accuracy >= 90 ? "is-good" : rep.accuracy >= 70 ? "is-mid" : "is-low";

    const statTile = (valText, labelText, cls = "") => {
      const card = elt("div", null, "report-stat");
      const val = elt("strong", valText, cls ? `report-stat-val ${cls}` : "report-stat-val");
      const lbl = elt("span", labelText, "report-stat-label");
      card.append(val, lbl);
      return card;
    };
    reportUi["report-stats"].replaceChildren(
      statTile(rep.accuracy !== null ? `${rep.accuracy}%` : "—", t("Accuracy", "ትክክለኛነት"), accClass),
      statTile(`${rep.hits} / ${rep.wrong}`, t("Hits / Mistakes", "ትክክል / ስህተት")),
      statTile(timeStr, t("Time", "ጊዜ")),
    );

    const focusNode = reportUi["report-focus"];
    focusNode.classList.remove("is-clean");
    if (rep.attempts === 0) {
      focusNode.textContent = t("No notes played yet.", "ገና ምንም ኖታ አልተጫወቱም።");
    } else if (!rep.needsWork.length) {
      focusNode.classList.add("is-clean");
      focusNode.textContent = t("Clean run — all keys accurate.", "እጅግ ጥሩ — ሁሉም ቁልፎች ትክክል ነበሩ።");
    } else {
      const top = rep.needsWork.slice(0, 2);
      const tips = top.map(k => {
        const finger = fingerOf(k.stringNumber);
        const fLabel = lang() === "am" ? fingerNamesAm[finger] : fingerNamesEn[finger];
        const keyTxt = `${keyForString(k.stringNumber)} (${fLabel}, ${k.accuracy}%)`;
        if (k.topMistakeString) {
          return t(
            `${keyTxt} — mixed up with ${keyForString(k.topMistakeString)}`,
            `${keyTxt} — ከ${keyForString(k.topMistakeString)} ጋር ተደባልቋል`,
          );
        }
        return keyTxt;
      });
      focusNode.textContent = t("Work on: ", "ማሻሻል ያለብዎት፦ ") + tips.join(" · ");
    }

    reportUi["report-keys"].replaceChildren(
      ...rep.keys.map(k => {
        const row = elt("div", null, "report-key-row");
        const finger = fingerOf(k.stringNumber);
        const pill = elt("span", keyForString(k.stringNumber), "report-key-pill");
        pill.dataset.finger = finger;
        if (k.misses > 0) row.classList.add("has-misses");

        const info = elt("div", null, "report-key-info");
        const fName = lang() === "am" ? fingerNamesAm[finger] : fingerNamesEn[finger];
        info.append(elt("span", `${fName} · ${noteName(engine.midi(k.stringNumber))}`, "report-key-name"));

        const track = elt("div", null, "report-bar-track");
        const fill = elt("div", null, "report-bar-fill");
        fill.style.width = `${k.accuracy}%`;
        fill.dataset.finger = finger;
        track.append(fill);
        info.append(track);

        const pct = elt("span", `${k.accuracy}% (${k.hits}/${k.attempts})`, "report-key-pct");
        row.append(pill, info, pct);
        return row;
      }),
    );

    if (!reportDialog.open) reportDialog.showModal();
    reportUi["report-again-btn"]?.focus({ preventScroll: true });
  }

  function pluck(number) {
    if (demo || !session?.target) return;
    if (resumeDelay !== null) resetDemo();
    const line = session.line;
    const round = session.round;
    const hit = session.pluck(number);
    if (hit) markHit(number);
    else markWrong(number);
    if (hit && session.round > round) {
      openReport(false);
      return;
    }
    renderLesson(hit ? "hit" : "wrong");
    if (line !== session.line || round !== session.round) {
      el("sr-announce").textContent = ribbon["lesson-progress"].textContent;
    }
  }

  function playDemo() {
    if (!session?.lesson.lines || session.done) return;
    if (demo) {
      resumeDelay = Math.max(0, nextDemoAt - performance.now());
      demo = false;
      engine.silence();
      renderLesson();
      return;
    }
    const item = session.lesson;
    const sequence = [];
    for (let lineIdx = 0; lineIdx < item.lines.length; lineIdx++) {
      let noteIdx = 0;
      for (const group of item.lines[lineIdx]) {
        for (const note of group) {
          const str = stringFor(item, note);
          if (str) {
            sequence.push({ stringNumber: str, beats: 1, line: lineIdx, index: noteIdx++ });
          } else {
            sequence.push({ stringNumber: 0, beats: 1 });
          }
        }
      }
      if (lineIdx < item.lines.length - 1) {
        sequence.push({ stringNumber: 0, beats: 0.75 });
      }
    }
    const startStep = nextDemoStep;
    const delay = resumeDelay ?? 0;
    engine.play(sequence.slice(startStep), {
      tempo: item.tempo ?? 100,
      initialDelay: delay,
      onStep(index, nextAt) {
        nextDemoStep = startStep + index + 1;
        nextDemoAt = nextAt;
      },
      onPluck(stringNumber, note) {
        demoPos = { line: note.line, index: note.index, stringNumber };
        renderLesson();
      },
      onFinish() {
        resetDemo();
        renderLesson();
      },
    });
    // play() silences existing audio before scheduling the first beat.
    demo = true;
    resumeDelay = null;
    nextDemoAt = performance.now() + delay;
    demoPos ??= sequence.find(entry => entry.stringNumber);
    renderLesson();
  }

  function restart() {
    if (!session) return;
    if (reportDialog?.open) reportDialog.close();
    resetDemo();
    engine.silence();
    session = newSession(session.lesson);
    renderLesson();
  }

  function finish() {
    if (!session) return;
    openReport();
  }

  function showError(error) {
    formError = error;
    errorNode.hidden = !error;
    errorNode.textContent = error ? errorText(error, lang()) : "";
  }

  function renderPreview() {
    const isFinger = modeInput.value === "finger";
    const label = textarea.parentElement.querySelector(`label[for="${textarea.id}"]`);
    const hint = textarea.parentElement.querySelector(".field-hint");
    const subtitle = importDialog.querySelector(".dialog-subtitle");
    modeName.textContent = t("Notation", "የኖታ ዓይነት");
    modes[0].text = t("Physical strings (1–10)", "የክር ቁጥሮች (1–10)");
    modes[1].text = t("Fingers (1–5)", "የጣት ቁጥሮች (1–5)");
    for (const option of qenetInput.options) option.text = presetName(option.value);
    subtitle.textContent = t(
      "Paste notation or load a .txt or .json file, then practice one note at a time.",
      "ኖታ ይለጥፉ ወይም .txt/.json ፋይል ይጫኑ፣ ከዚያ በየአንድ ኖታ ይለማመዱ።",
    );
    label.textContent = isFinger ? t("Finger sequence", "የጣት ቅደም ተከተል") : t("String sequence", "የክር ቅደም ተከተል");
    textarea.placeholder = isFinger ? "231 542\n245 132" : "1 4 6 8 10 | 8 6 4 1\n4 6 8 6 4 1";
    hint.textContent = isFinger
      ? t("Use 1 for thumb through 5 for pinky. Spaces separate groups, line breaks start a new line, and dashes mark pauses.", "ከአውራ ጣት 1 እስከ ትንሽ ጣት 5 ይጠቀሙ። ክፍተት ቡድኖችን ይለያል፣ ሰረዝ እረፍትን ያሳያል።")
      : t("Separate string numbers 1–10 with spaces, commas, pipes, or line breaks. Use dashes for pauses.", "1–10 የክር ቁጥሮችን በክፍተት፣ በነጠላ ሰረዝ፣ በቋሚ መስመር ወይም በአዲስ መስመር ይለዩ። ለእረፍት ሰረዝ ይጠቀሙ።");

    let parsed = [];
    let problem = null;
    if (textarea.value.trim()) {
      try {
        parsed = parseNotation(textarea.value, modeInput.value).flat(2);
      } catch (error) {
        problem = error;
      }
    }
    showError(problem ?? formError);
    notes["notes-save-btn"].disabled = !parsed.length;
    notes["notes-start-btn"].disabled = !parsed.length;

    const preview = notes["notes-preview"];
    const chips = parsed.slice(0, 32).map(note => elt("span", note, "preview-pill"));
    if (parsed.length > chips.length) chips.push(elt("span", `+${parsed.length - chips.length}`, "preview-pill"));
    if (!chips.length) {
      chips.push(elt("span", t("Enter notes to preview the sequence.", "ኖታዎችን ሲያስገቡ እዚህ ይታያሉ።"), "empty-note"));
    }
    preview.replaceChildren(...chips);
  }

  function draft() {
    return createScore({
      title: titleInput.value,
      notes: textarea.value,
      mode: modeInput.value,
      preset: qenetInput.value,
      tempo: tempoInput.valueAsNumber,
    });
  }

  function handleForm(save) {
    saveStatus.hidden = true;
    try {
      const item = draft();
      showError(null);
      if (save) {
        saveLesson(item);
        renderCatalogs();
        saveStatus.textContent = t("Score saved to your library.", "ኖታው በዝርዝርዎ ውስጥ ተቀምጧል።");
        saveStatus.hidden = false;
      } else {
        start(item);
      }
    } catch (error) {
      showError(error);
      if (error.code === "title") titleInput.focus();
      if (error.code === "tempo") tempoInput.focus();
    }
  }

  file.addEventListener("change", async () => {
    const upload = file.files[0];
    const selection = ++fileSelection;
    file.value = "";
    if (!upload) return;
    try {
      if (upload.size > MAX_SCORE_SIZE * 4) throw noteError("size");
      const text = await upload.text().catch(() => {
        throw noteError("read");
      });
      if (selection !== fileSelection || !importDialog.open) return;
      const record = readNotesFile(text, upload.name);
      const mode = record.mode ?? modeInput.value;
      parseNotation(record.notes, mode);
      showError(null);
      saveStatus.hidden = true;
      titleInput.value = record.title;
      textarea.value = record.notes;
      modeInput.value = mode;
      if (record.preset) qenetInput.value = record.preset;
      if (record.tempo != null) tempoInput.value = record.tempo;
      renderPreview();
    } catch (error) {
      if (selection === fileSelection && importDialog.open) showError(error);
    }
  });

  notes["notes-import-form"].addEventListener("input", () => {
    saveStatus.hidden = true;
    showError(null);
    renderPreview();
  });
  notes["notes-import-form"].addEventListener("submit", event => {
    event.preventDefault();
    handleForm(false);
  });
  notes["notes-save-btn"].addEventListener("click", () => handleForm(true));
  el("learn-close-btn").addEventListener("click", () => libraryDialog.close());
  el("learn-open-import-btn").addEventListener("click", openImport);
  el("notes-import-close-btn").addEventListener("click", () => importDialog.close());
  importDialog.addEventListener("close", () => fileSelection++);

  ribbon["lesson-demo-btn"].addEventListener("click", playDemo);
  ribbon["lesson-restart-btn"].addEventListener("click", restart);
  ribbon["lesson-finish-btn"].addEventListener("click", finish);
  el("lesson-again-btn").addEventListener("click", () => {
    restart();
    ribbon["lesson-restart-btn"].focus();
  });
  reportUi["report-again-btn"]?.addEventListener("click", () => {
    restart();
    ribbon["lesson-restart-btn"].focus();
  });
  reportUi["report-close-btn"]?.addEventListener("click", () => {
    reportDialog?.close();
  });
  reportUi["report-end-btn"]?.addEventListener("click", () => {
    reportDialog?.close();
    close();
    el("learn-btn").focus();
  });
  for (const id of ["lesson-close-btn", "lesson-end-btn"]) {
    el(id).addEventListener("click", () => {
      close();
      el("learn-btn").focus();
    });
  }
  function seekToTarget(target) {
    const elSeek = target?.closest?.("[data-seek-index]");
    if (!elSeek || !session?.lesson.lines) return;
    const lineIdx = Number(elSeek.dataset.seekLine);
    const noteIdx = Number(elSeek.dataset.seekIndex);
    if (!Number.isFinite(lineIdx) || !Number.isFinite(noteIdx)) return;
    if (demo || resumeDelay !== null) {
      resetDemo();
      engine.silence();
    }
    if (session.seek(lineIdx, noteIdx)) {
      renderLesson();
      el("sr-announce").textContent = ribbon["lesson-progress"].textContent;
    }
  }
  ribbon["lesson-notes"]?.addEventListener("click", event => seekToTarget(event.target));
  ribbon["lesson-notes"]?.addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (!event.target?.closest?.("[data-seek-index]")) return;
    event.preventDefault();
    seekToTarget(event.target);
  });

  engine.addEventListener("silence", () => {
    if (demo) {
      resetDemo();
      renderLesson();
    }
  });

  function refresh() {
    renderCatalogs();
    renderPreview();
    renderLesson();
    if (!saveStatus.hidden) saveStatus.textContent = t("Score saved to your library.", "ኖታው በዝርዝርዎ ውስጥ ተቀምጧል።");
  }

  return {
    openLibrary,
    openImport,
    refresh,
    pluck,
    close,
    get active() { return session?.lesson ?? null; },
    get targetString() { return (demo && demoPos ? demoPos.stringNumber : session?.target) ?? null; },
    get prior() { return originalSound(); },
  };
}
