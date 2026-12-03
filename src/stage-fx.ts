import { PLAY_STRINGS } from "./engine.ts";
import { FINGER_COLORS, FINGER_NAMES, FINGER_NUMBERS, FINGER_TIPS, HAND_CONNECTIONS } from "./media.ts";

const FINGER_TO_STRING_INDEX = {
  thumb: 0,
  index: 3,
  middle: 5,
  ring: 7,
  pinky: 9,
};

const GUT_COLOR = "#ecdcb4";
const GOLD_COLOR = "#e0b040";
const RUBRIC_COLOR = "#c8402f";
const PALM_TRIANGLES = [
  [0, 1, 2],
  [0, 2, 5],
  [0, 5, 9],
  [0, 9, 13],
  [0, 13, 17],
];

export function videoToStage(point, video, width, height) {
  const vw = video?.videoWidth || width;
  const vh = video?.videoHeight || height;
  const scale = Math.max(width / vw, height / vh);
  const drawW = vw * scale;
  const drawH = vh * scale;
  return {
    x: (width - drawW) / 2 + point.x * drawW,
    y: (height - drawH) / 2 + point.y * drawH,
    z: point.z ?? 0,
  };
}

export function createStageRenderer({ stage, bgCanvas, fxCanvas, stringsContainer }) {
  const bgCtx = bgCanvas.getContext("2d");
  const fxCtx = fxCanvas.getContext("2d");
  const stringNodes = Array.from({ length: 10 }, (_, index) => {
    const button = document.getElementById(`string-${index + 1}`);
    return {
      button,
      wire: button?.querySelector(".string-wire"),
      finger: button?.dataset.finger ?? "thumb",
    };
  });

  let metrics = null;
  let lastBackdrop = null;
  const pluckedAt = new Float64Array(10).fill(-1e9);
  const wrongAt = new Float64Array(10).fill(-1e9);
  const vibratingState = new Uint8Array(10);
  let restMarks = [];

  function measure() {
    if (!stage || !bgCanvas || !fxCanvas) return;
    const rect = stage.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    for (const canvas of [bgCanvas, fxCanvas]) {
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    }

    const strings = stringNodes.map(({ wire, finger }) => {
      const r = wire.getBoundingClientRect();
      return {
        x: r.left - rect.left + r.width / 2,
        topY: r.top - rect.top,
        bottomY: r.bottom - rect.top,
        finger,
      };
    });

    const spacing = strings.length >= 2 ? Math.abs(strings[1].x - strings[0].x) : 36;
    metrics = { width, height, dpr, strings, spacing };
  }

  function markPlucked(stringNumber, now = performance.now()) {
    const idx = stringNumber - 1;
    if (idx >= 0 && idx < 10) pluckedAt[idx] = now;
  }

  function markWrong(stringNumber, now = performance.now()) {
    const idx = stringNumber - 1;
    if (idx >= 0 && idx < 10) wrongAt[idx] = now;
  }

  function addRestMark({ stringIndex, y, finger, at = performance.now() }) {
    if (!metrics) return;
    const str = metrics.strings[stringIndex];
    const clampedY = str
      ? Math.min(str.bottomY - 14, Math.max(str.topY + 14, y))
      : y;
    restMarks.push({ stringIndex, y: clampedY, finger, at });
  }

  function clearPlucks() {
    pluckedAt.fill(-1e9);
    restMarks = [];
  }

  function drawDepthBackdrop({ hands = [], video, showVideo, isDark }) {
    if (!metrics || !bgCtx) return;
    const { width, height, dpr } = metrics;
    bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bgCtx.clearRect(0, 0, width, height);
    if (!showVideo) return;

    const backdrop = bgCtx.createRadialGradient(
      width / 2,
      height * 0.45,
      height * 0.1,
      width / 2,
      height * 0.5,
      Math.max(width, height) * 0.72,
    );
    if (isDark) {
      backdrop.addColorStop(0, "#12141a");
      backdrop.addColorStop(1, "#07080a");
    } else {
      backdrop.addColorStop(0, "#f2f3f5");
      backdrop.addColorStop(1, "#e4e6ea");
    }
    bgCtx.fillStyle = backdrop;
    bgCtx.fillRect(0, 0, width, height);

    bgCtx.save();
    bgCtx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.04)" : "rgba(15, 23, 42, 0.045)";
    bgCtx.lineWidth = 1;
    for (const radiusFactor of [0.22, 0.36]) {
      bgCtx.beginPath();
      bgCtx.arc(width / 2, height * 0.48, Math.min(width, height) * radiusFactor, 0, Math.PI * 2);
      bgCtx.stroke();
    }
    bgCtx.restore();

    for (const hand of hands) {
      const pts = hand.points.map(pt => videoToStage(pt, video, width, height));
      if (pts.length < 21) continue;

      const depths = pts.map(p => p.z ?? 0);
      const near = Math.min(...depths);
      const far = Math.max(...depths);
      const range = Math.max(0.018, far - near);
      const shadeFor = z => {
        const norm = Math.max(0, Math.min(1, 1 - (z - near) / range));
        const v = isDark ? Math.round(44 + 168 * norm) : Math.round(205 - 155 * norm);
        return `rgb(${v}, ${v}, ${v})`;
      };

      const palmSpan = Math.min(220, Math.max(40, Math.hypot(pts[9].x - pts[0].x, pts[9].y - pts[0].y)));
      bgCtx.save();
      bgCtx.globalAlpha = hand.role === "play" ? 0.92 : 0.45;
      bgCtx.lineCap = "round";
      bgCtx.lineJoin = "round";

      const tris = PALM_TRIANGLES
        .map(([i, j, k]) => ({
          a: pts[i],
          b: pts[j],
          c: pts[k],
          z: ((pts[i].z ?? 0) + (pts[j].z ?? 0) + (pts[k].z ?? 0)) / 3,
        }))
        .sort((m, n) => n.z - m.z);
      for (const tri of tris) {
        const fill = shadeFor(tri.z);
        bgCtx.fillStyle = fill;
        bgCtx.strokeStyle = fill;
        bgCtx.lineWidth = 2;
        bgCtx.beginPath();
        bgCtx.moveTo(tri.a.x, tri.a.y);
        bgCtx.lineTo(tri.b.x, tri.b.y);
        bgCtx.lineTo(tri.c.x, tri.c.y);
        bgCtx.closePath();
        bgCtx.fill();
        bgCtx.stroke();
      }

      const bones = HAND_CONNECTIONS
        .map(([i, j]) => ({
          i,
          j,
          a: pts[i],
          b: pts[j],
          z: ((pts[i].z ?? 0) + (pts[j].z ?? 0)) / 2,
          isTipEdge: j % 4 === 0,
        }))
        .sort((m, n) => n.z - m.z);
      for (const bone of bones) {
        bgCtx.strokeStyle = shadeFor(bone.z);
        bgCtx.lineWidth = Math.max(5, palmSpan * (bone.isTipEdge ? 0.11 : 0.15));
        bgCtx.beginPath();
        bgCtx.moveTo(bone.a.x, bone.a.y);
        bgCtx.lineTo(bone.b.x, bone.b.y);
        bgCtx.stroke();
      }

      const joints = pts
        .map((pt, idx) => ({ pt, idx, z: pt.z ?? 0 }))
        .sort((m, n) => n.z - m.z);
      const jointRadius = Math.max(3, palmSpan * 0.068);
      for (const joint of joints) {
        bgCtx.fillStyle = shadeFor(joint.z);
        bgCtx.beginPath();
        bgCtx.arc(joint.pt.x, joint.pt.y, jointRadius, 0, Math.PI * 2);
        bgCtx.fill();
      }

      bgCtx.restore();
    }
  }

  function drawStringWave(index, stringGeo, amp, freq, active, time, target, progressGlow) {
    const ctx = fxCtx;
    const { x, topY, bottomY } = stringGeo;
    const { spacing } = metrics;
    const fingerColor = FINGER_COLORS[stringGeo.finger];
    const pluckFlash = Math.max(0, 1 - (time - pluckedAt[index]) / 200);
    const wrongFlash = Math.max(0, 1 - (time - wrongAt[index]) / 400);
    const targetAlpha = target ? 0.55 + 0.45 * Math.sin((time / 1200) * Math.PI * 2) : 0;

    if (targetAlpha >= 0.02) {
      ctx.save();
      ctx.globalAlpha = 0.42 * targetAlpha;
      ctx.strokeStyle = GOLD_COLOR;
      ctx.lineWidth = Math.max(10, spacing * 0.56);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x, topY);
      ctx.lineTo(x, bottomY);
      ctx.stroke();
      ctx.restore();
    }

    if (wrongFlash >= 0.02) {
      ctx.save();
      ctx.globalAlpha = 0.45 * wrongFlash;
      ctx.strokeStyle = RUBRIC_COLOR;
      ctx.lineWidth = Math.max(10, spacing * 0.56);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x, topY);
      ctx.lineTo(x, bottomY);
      ctx.stroke();
      ctx.restore();
    }

    const aura = Math.max(progressGlow * 0.9, pluckFlash);
    if (aura > 0.02) {
      ctx.save();
      ctx.globalAlpha = 0.2 * aura;
      ctx.strokeStyle = active ? fingerColor : "#efe4ca";
      ctx.lineWidth = Math.max(8, spacing * 0.44);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x, topY);
      ctx.lineTo(x, bottomY);
      ctx.stroke();
      ctx.restore();
    }

    const clampedAmp = Math.min(1, amp * 1.8);
    const displacement = clampedAmp * Math.max(4, spacing * 0.34);
    const shouldDrawWave = displacement > 0.35;
    const isVib = shouldDrawWave ? 1 : 0;
    if (vibratingState[index] !== isVib) {
      vibratingState[index] = isVib;
      const btn = stringNodes[index].button;
      if (btn) btn.dataset.vibrating = isVib ? "true" : "false";
    }
    if (!shouldDrawWave) return;

    const strokeW = Math.max(1.4, Math.min(3.1, 2.9 - 0.55 * Math.log2(Math.max(40, freq) / 65)));
    const visualHz = 6 + 4 * Math.log2(Math.max(40, freq) / 65);
    const phase = (time / 1000) * visualHz * Math.PI * 2 + index * 1.7;
    const spanY = bottomY - topY;

    const trace = offsetPhase => {
      ctx.beginPath();
      const steps = 28;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const dx =
          displacement *
          (Math.sin(Math.PI * u) * Math.cos(offsetPhase) +
            0.28 * Math.sin(2 * Math.PI * u) * Math.cos(2.07 * offsetPhase + 1.3));
        const px = x + dx;
        const py = topY + spanY * u;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    };

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.globalAlpha = 0.22 * clampedAmp;
    ctx.strokeStyle = GUT_COLOR;
    ctx.lineWidth = strokeW;
    trace(phase + Math.PI);

    ctx.globalAlpha = 1;
    ctx.strokeStyle = active ? GUT_COLOR : "rgba(236, 220, 180, 0.35)";
    ctx.lineWidth = strokeW;
    const glow = Math.max(clampedAmp * 0.9, pluckFlash);
    if (active && glow > 0.03) {
      ctx.shadowColor = fingerColor;
      ctx.shadowBlur = 16 * glow;
    }
    trace(phase);
    ctx.restore();
  }

  function drawRestMarks(time) {
    if (!restMarks.length) return;
    restMarks = restMarks.filter(mark => time - mark.at < 460);
    for (const mark of restMarks) {
      const str = metrics.strings[mark.stringIndex];
      if (!str) continue;
      const life = 1 - (time - mark.at) / 460;
      fxCtx.save();
      fxCtx.globalAlpha = 0.85 * life;
      fxCtx.fillStyle = FINGER_COLORS[mark.finger];
      fxCtx.beginPath();
      fxCtx.ellipse(str.x, mark.y, 5 + 3 * (1 - life), 11, 0, 0, Math.PI * 2);
      fxCtx.fill();
      fxCtx.restore();
    }
  }

  function drawHand(hand, video, activeStrings, isDark, targetString) {
    const { width, height } = metrics;
    const pts = hand.points.map(pt => videoToStage(pt, video, width, height));
    if (pts.length < 21) return;

    fxCtx.save();
    fxCtx.lineCap = "round";
    fxCtx.lineJoin = "round";

    if (hand.role === "play") {
      for (const finger of FINGER_NAMES) {
        const tip = pts[FINGER_TIPS[finger]];
        const progress = hand.progress?.[finger] ?? 0;
        const color = FINGER_COLORS[finger];
        const stringIdx = FINGER_TO_STRING_INDEX[finger];
        const stringX = metrics.strings[stringIdx]?.x ?? tip.x;
        const active = activeStrings[stringIdx] ?? true;

        // Horizontal dashed guide line from fingertip to its target string
        fxCtx.save();
        fxCtx.globalAlpha = 0.16 + 0.5 * progress;
        fxCtx.strokeStyle = color;
        fxCtx.lineWidth = 1.5;
        fxCtx.setLineDash([3, 5]);
        fxCtx.beginPath();
        fxCtx.moveTo(tip.x, tip.y);
        fxCtx.lineTo(stringX, tip.y);
        fxCtx.stroke();
        fxCtx.restore();

        // Radial glow halo expanding as finger curls toward palm
        const glowRadius = (7 + 9 * progress) * 2.4;
        const glow = fxCtx.createRadialGradient(tip.x, tip.y, 0, tip.x, tip.y, glowRadius);
        glow.addColorStop(0, color);
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
        fxCtx.save();
        fxCtx.globalAlpha = (active ? 0.28 : 0.14) + 0.3 * progress;
        fxCtx.fillStyle = glow;
        fxCtx.beginPath();
        fxCtx.arc(tip.x, tip.y, glowRadius, 0, Math.PI * 2);
        fxCtx.fill();
        fxCtx.restore();

        // Solid color-coded numbered fingertip marker (matches string badges 1-5)
        const badgeRadius = 13.5 + 2 * progress;
        fxCtx.save();
        fxCtx.shadowColor = isDark ? "rgba(0, 0, 0, 0.85)" : "rgba(0, 0, 0, 0.38)";
        fxCtx.shadowBlur = 9;
        fxCtx.fillStyle = color;
        fxCtx.strokeStyle = isDark ? "#090b10" : "#ffffff";
        fxCtx.lineWidth = 2.6;
        fxCtx.beginPath();
        fxCtx.arc(tip.x, tip.y, badgeRadius, 0, Math.PI * 2);
        fxCtx.fill();
        fxCtx.stroke();

        fxCtx.shadowBlur = 0;
        if (stringIdx + 1 === targetString) {
          fxCtx.beginPath();
          fxCtx.arc(tip.x, tip.y, badgeRadius + 4, 0, Math.PI * 2);
          fxCtx.strokeStyle = "#181818";
          fxCtx.lineWidth = 4;
          fxCtx.stroke();
          fxCtx.strokeStyle = "#fff";
          fxCtx.lineWidth = 2;
          fxCtx.stroke();
        }
        fxCtx.fillStyle = "#09090b";
        fxCtx.font = "800 15px 'Inter', system-ui, sans-serif";
        fxCtx.textAlign = "center";
        fxCtx.textBaseline = "middle";
        const keyLabel = String(
          stringNodes.find(node => node.finger === finger && node.button.dataset.role === "played")?.button.dataset.key ??
            FINGER_NUMBERS[finger],
        );
        fxCtx.fillText(keyLabel, tip.x, tip.y + 0.5);
        fxCtx.restore();
      }
    } else {
      fxCtx.fillStyle = isDark ? "rgba(239, 228, 202, 0.65)" : "rgba(32, 26, 22, 0.55)";
      for (const finger of FINGER_NAMES) {
        const tip = pts[FINGER_TIPS[finger]];
        fxCtx.beginPath();
        fxCtx.arc(tip.x, tip.y, 3.8, 0, Math.PI * 2);
        fxCtx.fill();
      }
      if (hand.fist) {
        const palm = pts[9];
        fxCtx.strokeStyle = isDark ? "#efe4ca" : "#1e1813";
        fxCtx.globalAlpha = 0.82;
        fxCtx.lineWidth = 2.2;
        fxCtx.beginPath();
        fxCtx.arc(palm.x, palm.y, 34, 0, Math.PI * 2);
        fxCtx.stroke();
      }
    }

    fxCtx.restore();
  }

  function drawDampingBadge(label, isDark) {
    const { width } = metrics;
    fxCtx.save();
    fxCtx.font = "600 13.5px 'Inter', 'Noto Sans Ethiopic', system-ui, sans-serif";
    fxCtx.textAlign = "right";
    fxCtx.textBaseline = "top";
    const textW = fxCtx.measureText(label).width;
    const right = width - 16;
    fxCtx.fillStyle = isDark ? "rgba(239, 228, 202, 0.92)" : "rgba(22, 25, 34, 0.88)";
    fxCtx.beginPath();
    fxCtx.roundRect(right - textW - 20, 12, textW + 20, 26, 13);
    fxCtx.fill();
    fxCtx.fillStyle = isDark ? "#1e1813" : "#f5f4f0";
    fxCtx.fillText(label, right - 10, 17);
    fxCtx.restore();
  }

  function render({
    time,
    engine,
    targetString = null,
    hands = [],
    video = null,
    showVideo = false,
    mirrored = true,
    damping = false,
    dampingLabel = "Damping",
    isDark = true,
  }) {
    if (!metrics) measure();
    if (!metrics) return;

    const depthHands = showVideo ? hands : null;
    const videoWidth = showVideo ? video?.videoWidth : 0;
    const videoHeight = showVideo ? video?.videoHeight : 0;
    if (
      lastBackdrop?.metrics !== metrics ||
      lastBackdrop.depthHands !== depthHands ||
      lastBackdrop.isDark !== isDark ||
      lastBackdrop.videoWidth !== videoWidth ||
      lastBackdrop.videoHeight !== videoHeight
    ) {
      drawDepthBackdrop({ hands, video, showVideo, isDark });
      lastBackdrop = { metrics, depthHands, isDark, videoWidth, videoHeight };
    }

    const { width, height, dpr, strings } = metrics;
    fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fxCtx.clearRect(0, 0, width, height);

    const amps = engine.amplitudes;
    const playHand = hands.find(hand => hand.role === "play");

    for (let i = 0; i < 10; i++) {
      const str = strings[i];
      const stringNumber = i + 1;
      const isPlayed = PLAY_STRINGS.includes(stringNumber);
      const progressGlow = isPlayed ? playHand?.progress?.[str.finger] ?? 0 : 0;
      drawStringWave(
        i,
        str,
        amps[i],
        engine.frequency(stringNumber),
        engine.active[i],
        time,
        targetString === stringNumber,
        progressGlow,
      );
    }

    drawRestMarks(time);
    for (const hand of hands) drawHand(hand, video, engine.active, isDark, targetString);
    if (damping) drawDampingBadge(dampingLabel, isDark);
  }

  if (typeof ResizeObserver !== "undefined" && stage) {
    const observer = new ResizeObserver(() => measure());
    observer.observe(stage);
    if (stringsContainer) observer.observe(stringsContainer);
  }

  return {
    measure,
    markPlucked,
    markWrong,
    addRestMark,
    clearPlucks,
    render,
    get metrics() { return metrics; },
  };
}
