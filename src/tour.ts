export function setupTour({ lang }) {
  const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const dialog = el<HTMLDialogElement>("tour-dialog"),
    card = el("tour-card"),
    spot = el("tour-spotlight");
  const steps = [
    [
      "begena-strings",
      "Play the strings",
      "ክሮቹን ይጫወቱ",
      "Tap a string or strum across several. Number keys 1–5 play the five sounding strings. Hold Shift for a stronger attack.",
      "ክሮቹን ይንኩ ወይም በተከታታይ ይደርድሩ። 1–5 ቁልፎችን በመጫን ይጫወቱ።",
    ],
    [
      "quick-qenet-btn",
      "Find your tuning",
      "ቅኝት ይምረጡ",
      "Choose a qenet or adjust the root pitch.",
      "ቅኝት ይምረጡ ወይም መነሻ ድምፁን ያስተካክሉ።",
    ],
    [
      "learn-btn",
      "Practice a mezmur",
      "መዝሙር ይለማመዱ",
      "Follow a highlighted score at your own pace, or start with step-by-step finger exercises.",
      "የደመቀውን ኖታ በራስዎ ፍጥነት ይከተሉ ወይም በደረጃ በደረጃ የጣት ልምምዶች ይጀምሩ።",
    ],
    [
      "import-notes-btn",
      "Bring your own notes",
      "ኖታዎን ያስገቡ",
      "Load a file or paste a passage. Save your score to practice it again on this device.",
      "ፋይል ይምረጡ ወይም ኖታ ይጻፉ። በዚህ መሣሪያ ላይ አስቀምጠው ይለማመዱ።",
    ],
    [
      "camera-toggle-btn",
      "Play by gesture",
      "በእጅ እንቅስቃሴ ይጫወቱ",
      "Show the back of your playing hand to the camera. Curl a finger to pluck and close your other hand to damp the strings.",
      "የእጅዎን ጀርባ ያሳዩ። ለመጫወት ጣትዎን ይጠፉ፤ ለማቆም ሌላውን እጅ ይጨብጡ።",
    ],
    [
      "record-btn",
      "Keep a take",
      "ይቅረጹ",
      "Capture the instrument alone or include a video of the stage. Review the take before downloading or sharing.",
      "ድምፅ ብቻ ወይም ከቪዲዮ ጋር ይቅረጹ። ቅጂውን አዳምጠው ያውርዱ።",
    ],
  ];
  let i = 0;
  function position() {
    if (!dialog.open) return;
    const r = el(steps[i][0]).getBoundingClientRect();
    const width = window.innerWidth,
      height = window.innerHeight;
    Object.assign(spot.style, {
      left: r.left + "px",
      top: r.top + "px",
      width: r.width + "px",
      height: r.height + "px",
    });
    const left = Math.max(12, Math.min(width - card.offsetWidth - 12, r.left));
    const top =
      r.bottom + 12 + card.offsetHeight < height
        ? r.bottom + 12
        : Math.max(
            12,
            Math.min(
              height - 12 - card.offsetHeight,
              r.top - card.offsetHeight - 12,
            ),
          );
    Object.assign(card.style, { left: left + "px", top: top + "px" });
  }
  function show() {
    const am = lang() === "am",
      step = steps[i];
    el(step[0]).scrollIntoView({ block: "nearest" });
    el("tour-step-count").textContent = i + 1 + " / " + steps.length;
    el("tour-title").textContent = step[am ? 2 : 1];
    el("tour-text").textContent = step[am ? 4 : 3];
    el<HTMLButtonElement>("tour-back-btn").disabled = i === 0;
    el("tour-next-btn").textContent =
      i === steps.length - 1 ? (am ? "ጨርስ" : "Finish") : am ? "ቀጣይ" : "Next";
    position();
  }
  for (const id of ["tour-btn", "about-tour-btn", "start-tour-btn"])
    el(id).onclick = () => {
      for (const d of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) d.close();
      i = 0;
      dialog.showModal();
      show();
    };
  el("tour-next-btn").onclick = () => {
    if (i === steps.length - 1) dialog.close();
    else {
      i++;
      show();
    }
  };
  el<HTMLButtonElement>("tour-back-btn").onclick = () => {
    if (i > 0) i--;
    show();
  };
  el("tour-skip-btn").onclick = () => dialog.close();
  window.addEventListener("resize", position);
  window.addEventListener("scroll", position, true);
}
