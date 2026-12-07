(function () {
  "use strict";

  const PRELUDE = 1.40;
  const TOTAL_BOOT_DURATION = 7.7;
  const EXPORT_DURATION = 9.0;

  const canvas = document.getElementById("boot-canvas");
  const ctx = canvas.getContext("2d", { alpha: true });

  const hud = document.getElementById("hud");
  const btnReplay = document.getElementById("btn-replay");
  const btnMock = document.getElementById("btn-mock");
  const btnSound = document.getElementById("btn-sound");
  const btnFullscreen = document.getElementById("btn-fullscreen");
  const btnExport = document.getElementById("btn-export");

  const params = new URLSearchParams(window.location.search);
  const queryTime = params.has("t") ? parseFloat(params.get("t")) : null;
  const isPausedPreview = params.get("paused") === "1";
  const isOverlayMode = params.get("mode") === "overlay";
  let mockWorkspaceEnabled = !isOverlayMode && params.get("mock") !== "0";

  if (isPausedPreview) document.body.classList.add("paused-preview");
  if (isOverlayMode) {
    document.documentElement.classList.add("overlay-mode");
    document.body.classList.add("overlay-mode");
  }
  if (btnMock) {
    btnMock.textContent = mockWorkspaceEnabled ? "模拟界面叠加: 开" : "模拟界面叠加: 关";
    btnMock.setAttribute("aria-pressed", String(mockWorkspaceEnabled));
  }

  let bgOpacity = 0.11;
  let positionMode = "corner"; // "corner" | "center"
  let idleWinkEnabled = true;
  let hostPaused = false;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function easeOutCubic(t) {
    const u = 1 - clamp(t, 0, 1);
    return 1 - u * u * u;
  }

  function easeOutExpo(t) {
    const x = clamp(t, 0, 1);
    return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
  }

  function easeInOutCubic(t) {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  // ---------- Restrained Gallery-Grade Web Audio ----------
  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.enabled = true;
      this.nodes = [];
      this.scheduled = false;
    }

    ensure() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.enabled ? 0.32 : 0;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx.state === "running";
    }

    setEnabled(val) {
      this.enabled = val;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(val ? 0.32 : 0, this.ctx.currentTime, 0.04);
      }
    }

    stopAll() {
      for (const n of this.nodes) {
        try {
          if (typeof n.stop === "function") n.stop();
          n.disconnect();
        } catch (_) {}
      }
      this.nodes = [];
      this.scheduled = false;
    }

    scheduleBootSequence(offsetSec = 0) {
      if (!this.enabled || isPausedPreview) return;
      if (!this.ensure()) return;
      this.stopAll();
      this.scheduled = true;

      const now = this.ctx.currentTime;
      const at = (t) => now + Math.max(0, t - offsetSec);

      // Frozen-style crystalline ice glissando (0.12s - 1.24s)
      const iceNotes = [
        [0.12, 987.77, 0.055],
        [0.26, 1108.73, 0.055],
        [0.40, 1318.51, 0.06],
        [0.54, 1479.98, 0.065],
        [0.68, 1760.0, 0.07],
        [0.84, 1975.53, 0.075],
      ];
      iceNotes.forEach(([t, f, g]) => {
        if (t >= offsetSec) this._tone(f, at(t), 1.15, g, "sine");
      });
      if (offsetSec < 1.28) {
        this._tone(2637.02, at(1.22), 0.9, 0.06, "sine");
      }

      // Sparse crystalline notes tracking the meteor (shifted by PRELUDE)
      const notes = [
        [PRELUDE + 0.18, 523.25, 0.07],
        [PRELUDE + 0.72, 659.25, 0.07],
        [PRELUDE + 1.26, 783.99, 0.07],
        [PRELUDE + 1.82, 987.77, 0.075],
        [PRELUDE + 2.45, 1174.66, 0.08],
      ];
      notes.forEach(([t, f, g]) => {
        if (t >= offsetSec) this._tone(f, at(t), 1.3, g, "sine");
      });

      // Catgirl reveal bloom
      if (offsetSec < PRELUDE + 2.8) {
        [220, 329.63, 493.88, 659.25].forEach((f, idx) => {
          this._tone(f, at(PRELUDE + 2.65), 2.1, idx === 0 ? 0.075 : 0.05, "triangle");
        });
      }

      // Wink-toss sparkle chime
      if (offsetSec < PRELUDE + 3.75) {
        this._tone(1318.51, at(PRELUDE + 3.64), 1.15, 0.11, "sine");
        this._tone(1975.53, at(PRELUDE + 3.67), 0.95, 0.06, "sine");
        this._tone(2637.02, at(PRELUDE + 3.71), 0.75, 0.03, "sine");
      }

      // Flagship Gemini crystal lock-in chord
      if (offsetSec < PRELUDE + 4.95) {
        [146.83, 293.66, 440, 554.37, 659.25, 880].forEach((f, idx) => {
          this._tone(f, at(PRELUDE + 4.80 + idx * 0.02), 2.4, idx < 2 ? 0.075 : 0.048, "sine");
        });
      }
    }

    _tone(freq, startTime, dur, peak, type) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startTime);
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(peak, startTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(startTime);
      osc.stop(startTime + dur + 0.04);
      this.nodes.push(osc, gain);
    }
  }

  const audio = new AudioEngine();

  // ---------- Asset Loading (Direct Disk in Overlay Mode, Bundle on file://) ----------
  let meteorPath = [
    [-0.14, 0.1399], [-0.0196, 0.0539], [0.0779, 0.0417], [0.1626, 0.0734], [0.2449, 0.1193],
    [0.3351, 0.1498], [0.4377, 0.1473], [0.5404, 0.1319], [0.6276, 0.1309], [0.6842, 0.1703],
    [0.7058, 0.2528], [0.6974, 0.3598], [0.6647, 0.4725], [0.613, 0.5716], [0.5463, 0.6353],
    [0.4616, 0.63], [0.3818, 0.5615], [0.3624, 0.4873], [0.4146, 0.4399], [0.5099, 0.4267],
    [0.6185, 0.4546], [0.712, 0.5237], [0.767, 0.6129], [0.7615, 0.6966], [0.6924, 0.758],
    [0.5863, 0.7937], [0.4719, 0.8017], [0.3689, 0.7823], [0.2852, 0.7391], [0.2279, 0.6759],
    [0.204, 0.5963], [0.2206, 0.5043], [0.2849, 0.4035], [0.4031, 0.2983], [0.5484, 0.2162],
    [0.6523, 0.214], [0.6577, 0.3093],
  ];
  let eyeAnchor = [0.614, 0.459];
  let hairpinAnchor = [0.657, 0.31];
  let loaded = { open: null, wink: null, bgOpen: null, bgWink: null, lineart: null };

  function loadImage(src) {
    return new Promise((resolve) => {
      if (!src) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  async function initAssets() {
    if (window.location.protocol !== "file:") {
      try {
        const res = await fetch("assets/contours.json");
        if (res.ok) {
          const data = await res.json();
          if (data.meteorPath) meteorPath = data.meteorPath;
          if (data.eyeAnchor) eyeAnchor = data.eyeAnchor;
          if (data.hairpinAnchor) hairpinAnchor = data.hairpinAnchor;
        }
        const [openImg, winkImg, bgOpenImg, bgWinkImg, lineartImg] = await Promise.all([
          loadImage("assets/gemini_cat_open_rgba.png"),
          loadImage("assets/gemini_cat_wink_rgba.png"),
          loadImage("assets/gemini_cat_bg_open.png"),
          loadImage("assets/gemini_cat_bg_wink.png"),
          loadImage("assets/gemini_cat_lineart.png"),
        ]);
        loaded = { open: openImg, wink: winkImg, bgOpen: bgOpenImg, bgWink: bgWinkImg, lineart: lineartImg };
        return;
      } catch (_) {}
    }

    const b = window.ANTIGRAVITY_ASSETS || {};
    if (b.meteorPath) meteorPath = b.meteorPath;
    if (b.eyeAnchor) eyeAnchor = b.eyeAnchor;
    if (b.hairpinAnchor) hairpinAnchor = b.hairpinAnchor;
    if (b.openUrl) {
      const [openImg, winkImg, bgOpenImg, lineartImg] = await Promise.all([
        loadImage(b.openUrl),
        loadImage(b.winkUrl),
        loadImage(b.bgOpenUrl),
        loadImage(b.lineartUrl),
      ]);
      loaded = { open: openImg, wink: winkImg, bgOpen: bgOpenImg, bgWink: winkImg, lineart: lineartImg };
      return;
    }

    const [openImg, winkImg, bgOpenImg, bgWinkImg, lineartImg] = await Promise.all([
      loadImage("assets/gemini_cat_open_rgba.png"),
      loadImage("assets/gemini_cat_wink_rgba.png"),
      loadImage("assets/gemini_cat_bg_open.png"),
      loadImage("assets/gemini_cat_bg_wink.png"),
      loadImage("assets/gemini_cat_lineart.png"),
    ]);
    loaded = { open: openImg, wink: winkImg, bgOpen: bgOpenImg, bgWink: bgWinkImg, lineart: lineartImg };
  }

  function sampleMeteor(u) {
    if (meteorPath.length === 0) return [0.5, 0.5];
    if (meteorPath.length === 1) return meteorPath[0];
    const clamped = clamp(u, 0, 1) * (meteorPath.length - 1);
    const idx = Math.floor(clamped);
    const next = Math.min(idx + 1, meteorPath.length - 1);
    const frac = clamped - idx;
    return [
      lerp(meteorPath[idx][0], meteorPath[next][0], frac),
      lerp(meteorPath[idx][1], meteorPath[next][1], frac),
    ];
  }

  // ---------- Offscreen Light-Brush Masking for Studio Lineart ----------
  const MASK_SIZE = 512;
  const maskCanvas = document.createElement("canvas");
  maskCanvas.width = MASK_SIZE;
  maskCanvas.height = MASK_SIZE;
  const maskCtx = maskCanvas.getContext("2d");

  const hotCanvas = document.createElement("canvas");
  hotCanvas.width = MASK_SIZE;
  hotCanvas.height = MASK_SIZE;
  const hotCtx = hotCanvas.getContext("2d");

  const lineOutCanvas = document.createElement("canvas");
  lineOutCanvas.width = MASK_SIZE;
  lineOutCanvas.height = MASK_SIZE;
  const lineOutCtx = lineOutCanvas.getContext("2d");

  const hotOutCanvas = document.createElement("canvas");
  hotOutCanvas.width = MASK_SIZE;
  hotOutCanvas.height = MASK_SIZE;
  const hotOutCtx = hotOutCanvas.getContext("2d");

  // Reusable radial brush sprite for fast stamp calls
  const brushSprite = document.createElement("canvas");
  brushSprite.width = 180;
  brushSprite.height = 180;
  const bsCtx = brushSprite.getContext("2d");
  const bGrad = bsCtx.createRadialGradient(90, 90, 0, 90, 90, 90);
  bGrad.addColorStop(0, "rgba(255,255,255,0.95)");
  bGrad.addColorStop(0.45, "rgba(255,255,255,0.52)");
  bGrad.addColorStop(1, "rgba(255,255,255,0)");
  bsCtx.fillStyle = bGrad;
  bsCtx.fillRect(0, 0, 180, 180);

  let lastMaskU = -1;

  function updateLineartBrush(uMeteor, t) {
    if (!loaded.lineart) return;

    if (lastMaskU < 0 || uMeteor < lastMaskU - 0.0001) {
      maskCtx.clearRect(0, 0, MASK_SIZE, MASK_SIZE);
      lastMaskU = 0;
    }

    const step = 0.005;
    while (lastMaskU < uMeteor) {
      lastMaskU = Math.min(uMeteor, lastMaskU + step);
      const [nx, ny] = sampleMeteor(lastMaskU);
      const bx = nx * MASK_SIZE;
      const by = ny * MASK_SIZE;
      maskCtx.drawImage(brushSprite, bx - 90, by - 90, 180, 180);
    }

    // Compose base revealed silver-ink lineart
    lineOutCtx.globalCompositeOperation = "source-over";
    lineOutCtx.clearRect(0, 0, MASK_SIZE, MASK_SIZE);
    lineOutCtx.drawImage(maskCanvas, 0, 0);

    // Smoothly fill any subtle remaining edges just before color reveal (2.35s - 2.80s)
    const fullFill = smoothstep(2.35, 2.8, t);
    if (fullFill > 0.01) {
      lineOutCtx.save();
      lineOutCtx.globalAlpha = fullFill;
      lineOutCtx.fillStyle = "#ffffff";
      lineOutCtx.fillRect(0, 0, MASK_SIZE, MASK_SIZE);
      lineOutCtx.restore();
    }

    lineOutCtx.globalCompositeOperation = "source-in";
    lineOutCtx.drawImage(loaded.lineart, 0, 0, MASK_SIZE, MASK_SIZE);

    // Compose deterministic hot active frontier glow along recent [uMeteor - 0.14 .. uMeteor]
    if (t < 2.95) {
      hotCtx.clearRect(0, 0, MASK_SIZE, MASK_SIZE);
      const span = 0.14;
      const u0 = Math.max(0, uMeteor - span);
      const steps = 16;
      for (let i = 1; i <= steps; i++) {
        const f = i / steps;
        const s = lerp(u0, uMeteor, f);
        const [nx, ny] = sampleMeteor(s);
        hotCtx.save();
        hotCtx.globalAlpha = f * f * 0.72;
        hotCtx.drawImage(brushSprite, nx * MASK_SIZE - 75, ny * MASK_SIZE - 75, 150, 150);
        hotCtx.restore();
      }
      hotOutCtx.globalCompositeOperation = "source-over";
      hotOutCtx.clearRect(0, 0, MASK_SIZE, MASK_SIZE);
      hotOutCtx.drawImage(hotCanvas, 0, 0);
      hotOutCtx.globalCompositeOperation = "source-in";
      hotOutCtx.drawImage(loaded.lineart, 0, 0, MASK_SIZE, MASK_SIZE);
    }
  }

  // ---------- Offscreen Portrait Crossfade Buffer (Conserves Exact Alpha) ----------
  const PORTRAIT_BUF_SIZE = 832;
  const portraitBuf = document.createElement("canvas");
  portraitBuf.width = PORTRAIT_BUF_SIZE;
  portraitBuf.height = PORTRAIT_BUF_SIZE;
  const pCtx = portraitBuf.getContext("2d");

  // ---------- Deterministic Ice-Crystal & Frost Dust Field ----------
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const rngSnow = mulberry32(202612);
  const snowflakes = Array.from({ length: 26 }, (_, idx) => {
    const isForeground = idx >= 18;
    const x = isForeground
      ? idx % 2 === 0
        ? 0.04 + rngSnow() * 0.19
        : 0.77 + rngSnow() * 0.19
      : rngSnow();
    return {
      x,
      y: rngSnow(),
      r: isForeground ? 11 + rngSnow() * 5.5 : 4.2 + rngSnow() * 4.0,
      vx: isForeground ? -0.016 - rngSnow() * 0.012 : -0.007 - rngSnow() * 0.008,
      vy: isForeground ? 0.028 + rngSnow() * 0.02 : 0.014 + rngSnow() * 0.015,
      rot0: rngSnow() * Math.PI,
      spin: (rngSnow() > 0.5 ? 1 : -1) * (0.25 + rngSnow() * 0.45),
      phase: rngSnow() * Math.PI * 2,
      alpha: isForeground ? 0.26 + rngSnow() * 0.18 : 0.15 + rngSnow() * 0.18,
    };
  });

  const frostMotes = Array.from({ length: 36 }, () => ({
    x: rngSnow(),
    y: rngSnow(),
    r: 0.9 + rngSnow() * 0.8,
    vx: -0.005 - rngSnow() * 0.01,
    vy: 0.012 + rngSnow() * 0.02,
    phase: rngSnow() * Math.PI * 2,
    alpha: 0.22 + rngSnow() * 0.34,
  }));

  function drawIceCrystal(c, x, y, r, rot, alpha) {
    if (alpha <= 0.005 || r <= 0.8) return;
    c.save();
    c.translate(x, y);
    c.rotate(rot);
    c.globalAlpha = alpha;
    c.strokeStyle = "#e0f2fe";
    c.lineWidth = r > 9 ? 0.95 : 0.75;
    c.lineCap = "round";

    const branchPos = r * 0.56;
    const branchLen = r * 0.32;
    c.beginPath();
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      c.moveTo(0, 0);
      c.lineTo(ca * r, sa * r);
      if (r >= 4.2) {
        const bx = ca * branchPos;
        const by = sa * branchPos;
        const a1 = ang + Math.PI / 3;
        const a2 = ang - Math.PI / 3;
        c.moveTo(bx, by);
        c.lineTo(bx + Math.cos(a1) * branchLen, by + Math.sin(a1) * branchLen);
        c.moveTo(bx, by);
        c.lineTo(bx + Math.cos(a2) * branchLen, by + Math.sin(a2) * branchLen);
      }
    }
    c.stroke();

    if (r >= 7) {
      c.fillStyle = "#f4f8ff";
      c.beginPath();
      c.arc(0, 0, 1.15, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  // ---------- Frozen-Style Corner Dendritic Frost Ferns & Ice Mandala ----------
  const frostBranches = [];
  (function buildCornerFrost() {
    const rngF = mulberry32(88421);
    function growBranch(x, y, ang, len, depth, tStart, tDur) {
      const x2 = x + Math.cos(ang) * len;
      const y2 = y + Math.sin(ang) * len;
      frostBranches.push({ x1: x, y1: y, x2, y2, depth, t0: tStart, t1: tStart + tDur });
      if (depth >= 3) return;
      const nSub = depth === 0 ? 3 : 2;
      for (let i = 0; i < nSub; i++) {
        const frac = 0.35 + (i / nSub) * 0.55;
        const bx = lerp(x, x2, frac);
        const by = lerp(y, y2, frac);
        const side = i % 2 === 0 ? 1 : -1;
        const subAng = ang + side * (Math.PI / 3) * (0.78 + rngF() * 0.25);
        growBranch(bx, by, subAng, len * (0.48 + rngF() * 0.14), depth + 1, tStart + tDur * frac * 0.75, tDur * 0.65);
      }
      if (depth < 2) {
        growBranch(x2, y2, ang + (rngF() - 0.5) * 0.35, len * 0.68, depth + 1, tStart + tDur * 0.7, tDur * 0.7);
      }
    }
    // 4 corners growing delicately inward
    growBranch(-0.01, -0.01, Math.PI * 0.22, 0.17, 0, 0.00, 0.52);
    growBranch(-0.01, 0.06, Math.PI * 0.12, 0.13, 0, 0.08, 0.48);
    growBranch(1.01, -0.01, Math.PI * 0.78, 0.17, 0, 0.04, 0.52);
    growBranch(1.01, 0.06, Math.PI * 0.88, 0.13, 0, 0.10, 0.48);
    growBranch(-0.01, 1.01, -Math.PI * 0.22, 0.17, 0, 0.06, 0.52);
    growBranch(1.01, 1.01, -Math.PI * 0.78, 0.17, 0, 0.02, 0.52);
  })();

  const mandalaShards = Array.from({ length: 36 }, (_, i) => {
    const rngM = mulberry32(5510 + i * 17);
    const ang = (i / 36) * Math.PI * 2 + (rngM() - 0.5) * 0.18;
    return {
      ang,
      r0: 18 + rngM() * 88,
      speed: 55 + rngM() * 95,
      size: 3.5 + rngM() * 4.5,
      spin: (rngM() > 0.5 ? 1 : -1) * (1.8 + rngM() * 2.5),
    };
  });

  function drawFrozenMandala(c, cx, cy, r, growP, rot, alpha) {
    if (alpha <= 0.005 || growP <= 0.01) return;
    c.save();
    c.translate(cx, cy);
    c.rotate(rot);
    c.globalAlpha = alpha;
    c.lineCap = "round";

    // Soft cool glacial backlight
    const aura = c.createRadialGradient(0, 0, r * 0.08, 0, 0, r * 1.4);
    aura.addColorStop(0, "rgba(186, 230, 253, 0.24)");
    aura.addColorStop(0.55, "rgba(56, 189, 248, 0.08)");
    aura.addColorStop(1, "rgba(7, 9, 14, 0)");
    c.fillStyle = aura;
    c.beginPath();
    c.arc(0, 0, r * 1.4, 0, Math.PI * 2);
    c.fill();

    // Inner hexagonal prism
    const pHex = clamp(growP / 0.35, 0, 1);
    if (pHex > 0) {
      const hr = r * 0.22 * easeOutCubic(pHex);
      c.strokeStyle = "#f4f8ff";
      c.lineWidth = 1.25;
      c.beginPath();
      for (let i = 0; i <= 6; i++) {
        const a = (i * Math.PI) / 3;
        if (i === 0) c.moveTo(Math.cos(a) * hr, Math.sin(a) * hr);
        else c.lineTo(Math.cos(a) * hr, Math.sin(a) * hr);
      }
      c.stroke();
    }

    // 6 primary spears + dual-tier 60deg dendritic branches + outer diamond filigree
    const pSpear = clamp((growP - 0.12) / 0.65, 0, 1);
    if (pSpear > 0) {
      const sLen = r * easeOutExpo(pSpear);
      c.strokeStyle = "#e0f2fe";
      c.lineWidth = 1.15;
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        c.moveTo(ca * r * 0.18, sa * r * 0.18);
        c.lineTo(ca * sLen, sa * sLen);

        // Inner & outer 60deg chevron branches
        [
          [0.44, 0.26],
          [0.70, 0.20],
        ].forEach(([pos, blen]) => {
          if (pSpear > pos) {
            const subP = easeOutCubic(clamp((pSpear - pos) / 0.35, 0, 1));
            const bx = ca * r * pos;
            const by = sa * r * pos;
            const lenB = r * blen * subP;
            const a1 = a + Math.PI / 3;
            const a2 = a - Math.PI / 3;
            c.moveTo(bx, by);
            c.lineTo(bx + Math.cos(a1) * lenB, by + Math.sin(a1) * lenB);
            c.moveTo(bx, by);
            c.lineTo(bx + Math.cos(a2) * lenB, by + Math.sin(a2) * lenB);
          }
        });
      }
      c.stroke();
    }

    // Outer hexagonal filigree bridge
    const pRing = clamp((growP - 0.55) / 0.45, 0, 1);
    if (pRing > 0) {
      const rr = r * 0.84;
      c.save();
      c.globalAlpha = alpha * pRing * 0.65;
      c.strokeStyle = "#93c5fd";
      c.lineWidth = 0.85;
      c.beginPath();
      for (let i = 0; i <= 6; i++) {
        const a = (i * Math.PI) / 3 + Math.PI / 6;
        if (i === 0) c.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      c.stroke();
      c.restore();
    }

    c.restore();
  }

  // ---------- Vector Primitives & Sculptural Optical-Crystal Gemini Star ----------
  function traceFourPointStar(c, cx, cy, r, pinch) {
    const k = r * pinch;
    c.beginPath();
    c.moveTo(cx, cy - r);
    c.bezierCurveTo(cx + k, cy - k, cx + k, cy - k, cx + r, cy);
    c.bezierCurveTo(cx + k, cy + k, cx + k, cy + k, cx, cy + r);
    c.bezierCurveTo(cx - k, cy + k, cx - k, cy + k, cx - r, cy);
    c.bezierCurveTo(cx - k, cy - k, cx - k, cy - k, cx, cy - r);
    c.closePath();
  }

  function drawSculpturalGeminiStar(c, cx, cy, r, sheenP, alpha) {
    if (alpha <= 0.005 || r <= 1) return;
    c.save();
    c.globalAlpha = alpha;

    // Subtle soft atmospheric halo (cool optical sapphire, no neon purple)
    const halo = c.createRadialGradient(cx, cy, r * 0.15, cx, cy, r * 2.1);
    halo.addColorStop(0, "rgba(125, 211, 252, 0.24)");
    halo.addColorStop(0.5, "rgba(66, 133, 244, 0.10)");
    halo.addColorStop(1, "rgba(7, 9, 14, 0)");
    c.fillStyle = halo;
    c.beginPath();
    c.arc(cx, cy, r * 2.1, 0, Math.PI * 2);
    c.fill();

    // Base crystal gradient fill
    traceFourPointStar(c, cx, cy, r, 0.165);
    const bodyGrad = c.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    bodyGrad.addColorStop(0, "#eef6ff");
    bodyGrad.addColorStop(0.32, "#93c5fd");
    bodyGrad.addColorStop(0.68, "#4285f4");
    bodyGrad.addColorStop(1, "#1e3a8a");
    c.fillStyle = bodyGrad;
    c.fill();

    // Clip to star silhouette for faceted crystal shading & optical prism sweep
    c.save();
    traceFourPointStar(c, cx, cy, r, 0.165);
    c.clip();

    // Faceted 4-quadrant ridge shading (gives genuine cut-sapphire relief)
    c.fillStyle = "rgba(255, 255, 255, 0.24)";
    c.beginPath();
    c.moveTo(cx, cy);
    c.lineTo(cx, cy - r);
    c.lineTo(cx - r, cy);
    c.closePath();
    c.fill();

    c.fillStyle = "rgba(15, 23, 42, 0.26)";
    c.beginPath();
    c.moveTo(cx, cy);
    c.lineTo(cx + r, cy);
    c.lineTo(cx, cy + r);
    c.closePath();
    c.fill();

    // Inner luminous core highlight
    const core = c.createRadialGradient(cx - r * 0.08, cy - r * 0.08, 0, cx, cy, r * 0.65);
    core.addColorStop(0, "rgba(255, 255, 255, 0.68)");
    core.addColorStop(0.5, "rgba(186, 230, 253, 0.18)");
    core.addColorStop(1, "rgba(255, 255, 255, 0)");
    c.fillStyle = core;
    c.fillRect(cx - r, cy - r, r * 2, r * 2);

    // Slow diagonal optical prism sheen sweep
    if (sheenP > 0 && sheenP < 1) {
      const sx = lerp(cx - r * 1.9, cx + r * 1.9, easeInOutCubic(sheenP));
      const sheen = c.createLinearGradient(sx - r * 0.42, cy - r, sx + r * 0.42, cy + r);
      sheen.addColorStop(0, "rgba(255, 255, 255, 0)");
      sheen.addColorStop(0.5, "rgba(255, 255, 255, 0.72)");
      sheen.addColorStop(1, "rgba(255, 255, 255, 0)");
      c.fillStyle = sheen;
      c.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    c.restore();

    // Crisp platinum rim highlight
    traceFourPointStar(c, cx, cy, r, 0.165);
    c.strokeStyle = "rgba(238, 246, 255, 0.42)";
    c.lineWidth = 1.0;
    c.stroke();

    c.restore();
  }

  function drawMockAntigravityWorkspace(c, vw, vh) {
    c.fillStyle = "#12141a";
    c.fillRect(0, 0, vw, vh);

    const sideW = Math.min(240, vw * 0.22);
    c.fillStyle = "#0e0f14";
    c.fillRect(0, 0, sideW, vh);

    c.fillStyle = "#16181f";
    c.fillRect(sideW, 0, vw - sideW, 42);

    c.font = '400 13px "Segoe UI", "PingFang SC", sans-serif';
    c.textBaseline = "middle";
    for (let i = 0; i < 16; i++) {
      const y = 78 + i * 36;
      if (y > vh - 70) break;
      c.fillStyle = "#8a8d96";
      c.fillText(`Conversation ${i + 1}`, 24, y);
      c.fillStyle = "#d7dee8";
      c.fillText(
        `def render_companion_${i}(window): return overlay(opacity=${bgOpacity.toFixed(2)})  # 文字清晰可读`,
        sideW + 44,
        y
      );
    }
  }

  function computeWink(t) {
    const td = t - PRELUDE;
    if (td >= 3.55 && td <= 4.30) {
      if (td < 3.63) return easeOutCubic((td - 3.55) / 0.08);
      if (td <= 4.10) return 1;
      return 1 - easeInOutCubic((td - 4.10) / 0.20);
    }
    if (idleWinkEnabled && t > 12.0) {
      const phase = (t - 12.0) % 18.0;
      if (phase <= 0.52) {
        if (phase < 0.09) return easeOutCubic(phase / 0.09);
        if (phase <= 0.36) return 1;
        return 1 - easeInOutCubic((phase - 0.36) / 0.16);
      }
    }
    return 0;
  }

  // ---------- Main Frame Renderer ----------
  function renderFrame(t, vw, vh, dpr) {
    const cx = vw * 0.5;
    const cy = vh * 0.5;
    const td = t - PRELUDE;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);

    // 1. Underlying canvas (mock IDE in web preview, or transparent DWM DirectComposition in overlay mode)
    if (mockWorkspaceEnabled && !isOverlayMode) {
      drawMockAntigravityWorkspace(ctx, vw, vh);
    } else if (!isOverlayMode) {
      ctx.fillStyle = "#07090e";
      ctx.fillRect(0, 0, vw, vh);
    }

    // 2. Darkroom Curtain (#07090e): solid through Beat 4, seamlessly dissolves (td: 6.20s - 7.25s)
    const curtainCanFade = isOverlayMode || mockWorkspaceEnabled;
    const curtainAlpha =
      td < 6.20 ? 1 : curtainCanFade ? 1 - easeOutExpo(clamp((td - 6.20) / 1.05, 0, 1)) : 1;
    if (curtainAlpha > 0.004) {
      ctx.save();
      ctx.globalAlpha = curtainAlpha;
      ctx.fillStyle = "#07090e";
      ctx.fillRect(0, 0, vw, vh);
      ctx.restore();
    }

    // 2b. Delicate Multi-Depth Ice Crystals & Diamond Frost Dust (0.05s -> curtain dissolve)
    if (curtainAlpha > 0.01 && t >= 0.05) {
      const snowEnv = smoothstep(0.05, 0.55, t) * curtainAlpha;
      for (let i = 0; i < frostMotes.length; i++) {
        const fm = frostMotes[i];
        const fx = (((fm.x + t * fm.vx) % 1) + 1) % 1;
        const fy = (((fm.y + t * fm.vy) % 1) + 1) % 1;
        const shimmer = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.6 + fm.phase));
        ctx.save();
        ctx.globalAlpha = snowEnv * fm.alpha * shimmer;
        ctx.fillStyle = "#e0f2fe";
        ctx.beginPath();
        ctx.arc(fx * vw, fy * vh, fm.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      for (let i = 0; i < snowflakes.length; i++) {
        const sf = snowflakes[i];
        const sx = (((sf.x + t * sf.vx + Math.sin(t * 0.7 + sf.phase) * 0.006) % 1) + 1) % 1;
        const sy = (((sf.y + t * sf.vy) % 1) + 1) % 1;
        const shimmer = 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(t * 1.9 + sf.phase));
        drawIceCrystal(ctx, sx * vw, sy * vh, sf.r, sf.rot0 + t * sf.spin, snowEnv * sf.alpha * shimmer);
      }
    }

    // 2c. Frozen-Style Ice-Magic Prelude (0.00s - 2.55s): Corner Frost Ferns + Ice Mandala + Meteor Launch
    const heroSize = Math.min(vw * 0.64, vh * 0.72, 620);
    const heroLeft = cx - heroSize * 0.5;
    const heroTop = cy - heroSize * 0.5 - vh * 0.015;

    if (t < 2.60) {
      const cornerFade = 1 - smoothstep(1.45, 2.55, t);
      if (cornerFade > 0.01) {
        const scaleMin = Math.min(vw, vh);
        ctx.save();
        ctx.lineCap = "round";
        for (let i = 0; i < frostBranches.length; i++) {
          const fb = frostBranches[i];
          if (t < fb.t0) continue;
          const p = easeOutCubic(clamp((t - fb.t0) / Math.max(0.05, fb.t1 - fb.t0), 0, 1));
          const x1 = fb.x1 * vw;
          const y1 = fb.y1 * vh;
          const x2 = lerp(fb.x1, fb.x2, p) * vw;
          const y2 = lerp(fb.y1, fb.y2, p) * vh;
          ctx.strokeStyle = fb.depth === 0 ? "#e0f2fe" : "#93c5fd";
          ctx.globalAlpha = cornerFade * (0.52 - fb.depth * 0.10);
          ctx.lineWidth = Math.max(0.5, 1.5 - fb.depth * 0.3);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          if (p > 0.15 && p < 0.98 && fb.depth <= 1 && scaleMin > 300) {
            drawIceCrystal(ctx, x2, y2, 4.2, t * 2 + i, cornerFade * 0.65);
          }
        }
        ctx.restore();
      }
    }

    // Swirling Frost Ribbons + Ice Mandala -> Fracturing Shards & Gemini Meteor Launch (0.08s - 1.65s)
    if (t >= 0.08 && t < 1.75) {
      const mandalaR = clamp(Math.min(vw, vh) * 0.16, 85, 130);

      // Twin swirling frost-mist ribbons converging inward (0.08s - 1.08s)
      if (t <= 1.15) {
        const ribP = clamp((t - 0.08) / 0.98, 0, 1);
        const ribFade = smoothstep(0.08, 0.25, t) * (1 - smoothstep(0.85, 1.15, t));
        if (ribFade > 0.01) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.lineCap = "round";
          for (let arm = 0; arm < 2; arm++) {
            const baseAng = arm * Math.PI + 0.4;
            const steps = 24;
            for (let k = 1; k <= steps; k++) {
              const f0 = ((k - 1) / steps) * ribP;
              const f1 = (k / steps) * ribP;
              const r0 = lerp(mandalaR * 2.5, mandalaR * 0.2, easeOutCubic(f0));
              const r1 = lerp(mandalaR * 2.5, mandalaR * 0.2, easeOutCubic(f1));
              const a0 = baseAng + f0 * 3.8;
              const a1 = baseAng + f1 * 3.8;
              ctx.strokeStyle = "#bae6fd";
              ctx.globalAlpha = ribFade * (k / steps) * 0.42;
              ctx.lineWidth = Math.max(0.6, 3.2 * (k / steps));
              ctx.beginPath();
              ctx.moveTo(cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0);
              ctx.lineTo(cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1);
              ctx.stroke();
            }
          }
          ctx.restore();
        }
      }

      // Blooming Ice Mandala (0.20s - 1.12s) -> Sublimating Shatter (1.12s - 1.55s)
      if (t >= 0.20 && t <= 1.55) {
        const growP = clamp((t - 0.20) / 0.88, 0, 1);
        const mandalaAlpha = t < 1.10 ? 1 : 1 - smoothstep(1.10, 1.42, t);
        if (mandalaAlpha > 0.01) {
          drawFrozenMandala(ctx, cx, cy, mandalaR, growP, (t - 0.20) * 0.14, mandalaAlpha * 0.92);
        }

        if (t >= 1.10) {
          const shP = clamp((t - 1.10) / 0.58, 0, 1);
          const shAlpha = (1 - smoothstep(0.35, 1.0, shP)) * 0.82;
          if (shAlpha > 0.01) {
            for (let i = 0; i < mandalaShards.length; i++) {
              const ms = mandalaShards[i];
              const dist = ms.r0 + easeOutCubic(shP) * ms.speed;
              const sx = cx + Math.cos(ms.ang) * dist;
              const sy = cy + Math.sin(ms.ang) * dist - shP * 14;
              drawIceCrystal(ctx, sx, sy, ms.size, ms.ang + t * ms.spin, shAlpha);
            }
          }
        }
      }

      // Core Gemini Ice-Star Ignition & Seamless Hand-Off Launch to meteorPath[0] (1.02s - PRELUDE)
      if (t >= 1.02 && t < PRELUDE) {
        const [m0x, m0y] = sampleMeteor(0);
        // Exact screen coordinate of meteorPath[0] at td = 0 (zoom=1.18, focus=center)
        const targetX = cx + (heroLeft + m0x * heroSize - cx) * 1.18;
        const targetY = cy + (heroTop + m0y * heroSize - cy) * 1.18;

        const launchP = easeInOutCubic(clamp((t - 1.12) / (PRELUDE - 1.12), 0, 1));
        const starX = lerp(cx, targetX, launchP);
        const starY = lerp(cy, targetY, launchP) - Math.sin(launchP * Math.PI) * 34;
        const igniteEnv = smoothstep(1.02, 1.16, t);
        const rStar = lerp(9, 14, igniteEnv);

        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        if (launchP > 0.02) {
          for (let k = 1; k <= 14; k++) {
            const p0 = Math.max(0, launchP - (k / 14) * 0.35);
            const p1 = Math.max(0, launchP - ((k - 1) / 14) * 0.35);
            const x0 = lerp(cx, targetX, p0);
            const y0 = lerp(cy, targetY, p0) - Math.sin(p0 * Math.PI) * 34;
            const x1 = lerp(cx, targetX, p1);
            const y1 = lerp(cy, targetY, p1) - Math.sin(p1 * Math.PI) * 34;
            const a = Math.pow(1 - (k - 1) / 14, 1.6);
            ctx.strokeStyle = "#7dd3fc";
            ctx.globalAlpha = a * 0.55;
            ctx.lineWidth = Math.max(0.8, 5.5 * a);
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
            ctx.stroke();
          }
        }
        const hGrad = ctx.createRadialGradient(starX, starY, 0, starX, starY, rStar * 2.2);
        hGrad.addColorStop(0, "rgba(255, 255, 255, 0.95)");
        hGrad.addColorStop(0.4, "rgba(125, 211, 252, 0.45)");
        hGrad.addColorStop(1, "rgba(56, 189, 248, 0)");
        ctx.globalAlpha = igniteEnv;
        ctx.fillStyle = hGrad;
        ctx.beginPath();
        ctx.arc(starX, starY, rStar * 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#f4f3ef";
        traceFourPointStar(ctx, starX, starY, rStar, 0.165);
        ctx.fill();
        ctx.restore();
      }
    }

    // 3. Portrait Geometry & Smooth Glide to Translucent Companion Spot (td: 3.85s - 4.90s)
    const isCenterPos = positionMode === "center";
    const bgSize = isCenterPos ? Math.min(vw * 0.60, vh * 0.70) : Math.min(vw * 0.44, vh * 0.54);
    const bgLeft = isCenterPos ? cx - bgSize * 0.5 : vw - bgSize * 0.94;
    const bgTop = isCenterPos ? cy - bgSize * 0.5 : vh - bgSize * 0.98;

    const settle =
      curtainCanFade && td > 3.85 ? easeInOutCubic(clamp((td - 3.85) / 1.05, 0, 1)) : 0;
    const floatY = td >= 2.75 && td < 4.10 ? Math.sin((td - 2.75) * 2.1) * 3.5 * (1 - settle) : 0;
    const curSize = lerp(heroSize, bgSize, settle);
    const curLeft = lerp(heroLeft, bgLeft, settle);
    const curTop = lerp(heroTop, bgTop, settle) + floatY;

    // 4. Dynamic Camera Tracking ("Follow the Gemini Meteor") during td: 0.00s - 3.40s
    let uMeteor = 0;
    if (td >= 0) {
      if (td < 2.55) {
        const p = clamp(td / 2.55, 0, 1);
        uMeteor = lerp(p, easeInOutCubic(p), 0.28);
      } else {
        uMeteor = 1;
      }
    }
    const [mxNorm, myNorm] = sampleMeteor(uMeteor);
    const meteorWorldX = heroLeft + mxNorm * heroSize;
    const meteorWorldY = heroTop + myNorm * heroSize;

    let camZoom = 1;
    let camFocusX = cx;
    let camFocusY = cy;
    if (td >= 0 && td < 2.55) {
      const zoomIn = smoothstep(0, 0.38, td);
      const drift = clamp((td - 0.38) / 2.17, 0, 1);
      camZoom = lerp(1.18, lerp(1.46, 1.32, drift), zoomIn);
      camFocusX = lerp(cx, lerp(meteorWorldX, cx, 0.30), zoomIn);
      camFocusY = lerp(cy, lerp(meteorWorldY, cy, 0.30), zoomIn);
    } else if (td >= 2.55 && td < 3.40) {
      const pull = easeOutExpo((td - 2.55) / 0.85);
      camZoom = lerp(1.32, 1, pull);
      camFocusX = lerp(lerp(meteorWorldX, cx, 0.30), cx, pull);
      camFocusY = lerp(lerp(meteorWorldY, cy, 0.30), cy, pull);
    }

    ctx.save();
    if (Math.abs(camZoom - 1) > 0.001) {
      ctx.translate(cx, cy);
      ctx.scale(camZoom, camZoom);
      ctx.translate(-camFocusX, -camFocusY);
    }

    // 5. Studio Light-Brush Lineart Reveal (td: 0.00s - 3.30s)
    if (loaded.lineart && td >= 0 && td < 3.35) {
      updateLineartBrush(uMeteor, td);
      const lineFade = 1 - smoothstep(2.75, 3.30, td);
      if (lineFade > 0.005) {
        ctx.save();
        ctx.globalAlpha = lineFade * 0.94;
        ctx.drawImage(lineOutCanvas, heroLeft, heroTop, heroSize, heroSize);
        if (td < 2.95) {
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = lineFade * 0.72;
          ctx.drawImage(hotOutCanvas, heroLeft, heroTop, heroSize, heroSize);
        }
        ctx.restore();
      }
    }

    // 6. Volumetric Gemini Shooting-Star Meteor & Silk Comet Wake (td: 0.00s - 3.10s)
    if (td >= 0 && td < 3.10) {
      const meteorFade = td < 2.55 ? 1 : 1 - smoothstep(2.55, 3.05, td);
      if (meteorFade > 0.005) {
        ctx.save();
        ctx.lineCap = "round";
        ctx.globalCompositeOperation = "lighter";
        const tailSteps = 28;
        const uSpan = 0.16;
        for (let k = 1; k <= tailSteps; k++) {
          const u0 = Math.max(0, uMeteor - (k / tailSteps) * uSpan);
          const u1 = Math.max(0, uMeteor - ((k - 1) / tailSteps) * uSpan);
          const [x0, y0] = sampleMeteor(u0);
          const [x1, y1] = sampleMeteor(u1);
          const a = Math.pow(1 - (k - 1) / tailSteps, 1.75);

          // Outer sapphire bloom ribbon
          ctx.strokeStyle = "#38bdf8";
          ctx.globalAlpha = meteorFade * a * 0.30;
          ctx.lineWidth = Math.max(1.2, 11.0 * a);
          ctx.beginPath();
          ctx.moveTo(heroLeft + x0 * heroSize, heroTop + y0 * heroSize);
          ctx.lineTo(heroLeft + x1 * heroSize, heroTop + y1 * heroSize);
          ctx.stroke();

          // Crisp incandescent core ribbon
          ctx.strokeStyle = "#f4f8ff";
          ctx.globalAlpha = meteorFade * a * 0.88;
          ctx.lineWidth = Math.max(0.6, 3.2 * a);
          ctx.beginPath();
          ctx.moveTo(heroLeft + x0 * heroSize, heroTop + y0 * heroSize);
          ctx.lineTo(heroLeft + x1 * heroSize, heroTop + y1 * heroSize);
          ctx.stroke();
        }

        // Subtle deterministic ice crystals & frost motes peeling off the meteor wake
        for (let sp = 0; sp < 10; sp++) {
          const lag = 0.018 + (sp / 10) * 0.13;
          const us = Math.max(0, uMeteor - lag);
          const [sx0, sy0] = sampleMeteor(us);
          const spread = (sp % 2 === 0 ? 1 : -1) * (5 + (sp % 4) * 4.5) * (lag / 0.13);
          const sx = heroLeft + sx0 * heroSize + Math.sin(sp * 2.3 + t * 4.5) * spread;
          const sy = heroTop + sy0 * heroSize + Math.cos(sp * 1.9 + t * 4.5) * spread + lag * 16;
          const fadeC = meteorFade * (1 - lag / 0.15) * 0.68;
          drawIceCrystal(ctx, sx, sy, 3.8 + (sp % 3) * 1.1, t * 1.6 + sp, fadeC);
        }

        // Gemini 4-Point Star Meteor Head
        const headScale = td < 2.55 ? 1 : lerp(1, 0.45, smoothstep(2.55, 3.05, td));
        const starR = (15 / Math.sqrt(camZoom)) * headScale;

        const headHalo = ctx.createRadialGradient(
          meteorWorldX,
          meteorWorldY,
          0,
          meteorWorldX,
          meteorWorldY,
          starR * 2.2
        );
        headHalo.addColorStop(0, "rgba(255, 255, 255, 0.92)");
        headHalo.addColorStop(0.35, "rgba(125, 211, 252, 0.45)");
        headHalo.addColorStop(1, "rgba(56, 189, 248, 0)");
        ctx.globalAlpha = meteorFade;
        ctx.fillStyle = headHalo;
        ctx.beginPath();
        ctx.arc(meteorWorldX, meteorWorldY, starR * 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#f4f3ef";
        traceFourPointStar(ctx, meteorWorldX, meteorWorldY, starR, 0.165);
        ctx.fill();
        ctx.restore();
      }
    }

    // 7. Full-Color Gemini Catgirl Awakening -> Alpha-Conserving Translucent Background
    if (loaded.open && td >= 2.60) {
      const bloomP = easeOutExpo(clamp((td - 2.60) / 0.82, 0, 1));
      const targetBgAlpha = curtainCanFade ? lerp(1, bgOpacity, settle) : lerp(1, 0.14, settle);
      const portraitOpacity = bloomP * targetBgAlpha;

      if (portraitOpacity > 0.002) {
        const useSoft = settle > 0.82 && loaded.bgOpen;
        const baseImg = useSoft ? loaded.bgOpen : loaded.open;
        const winkImg = useSoft && loaded.bgWink ? loaded.bgWink : loaded.wink;
        const winkAmt = computeWink(t);
        const hx = curLeft + hairpinAnchor[0] * curSize;
        const hy = curTop + hairpinAnchor[1] * curSize;
        const bloomR = curSize * 1.15 * bloomP;

        ctx.save();
        if (bloomP < 0.996) {
          ctx.beginPath();
          ctx.arc(hx, hy, bloomR, 0, Math.PI * 2);
          ctx.clip();
        }

        // Alpha-conserving single-pass composite (zero brightness flash during background winks)
        if (!winkImg || winkAmt <= 0.005) {
          ctx.globalAlpha = portraitOpacity;
          ctx.drawImage(baseImg, curLeft, curTop, curSize, curSize);
        } else if (winkAmt >= 0.995) {
          ctx.globalAlpha = portraitOpacity;
          ctx.drawImage(winkImg, curLeft, curTop, curSize, curSize);
        } else {
          pCtx.globalCompositeOperation = "source-over";
          pCtx.clearRect(0, 0, PORTRAIT_BUF_SIZE, PORTRAIT_BUF_SIZE);
          pCtx.globalAlpha = 1;
          pCtx.drawImage(baseImg, 0, 0, PORTRAIT_BUF_SIZE, PORTRAIT_BUF_SIZE);
          pCtx.globalCompositeOperation = "source-atop";
          pCtx.globalAlpha = winkAmt;
          pCtx.drawImage(winkImg, 0, 0, PORTRAIT_BUF_SIZE, PORTRAIT_BUF_SIZE);
          pCtx.globalCompositeOperation = "source-over";

          ctx.globalAlpha = portraitOpacity;
          ctx.drawImage(portraitBuf, curLeft, curTop, curSize, curSize);
        }
        ctx.restore();

        // Glistening ice-frost frontier ring along the radial awakening wave (td: 2.60s - 3.45s)
        if (bloomP > 0.02 && bloomP < 0.985) {
          const frostEnv = Math.sin(bloomP * Math.PI);
          ctx.save();
          ctx.globalAlpha = frostEnv * 0.34;
          ctx.strokeStyle = "#e0f2fe";
          ctx.lineWidth = 1.15;
          ctx.beginPath();
          ctx.arc(hx, hy, bloomR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();

          for (let fc = 0; fc < 14; fc++) {
            const ang = (fc / 14) * Math.PI * 2 + bloomP * 0.9;
            const fx = hx + Math.cos(ang) * bloomR;
            const fy = hy + Math.sin(ang) * bloomR;
            if (fx >= curLeft && fx <= curLeft + curSize && fy >= curTop && fy <= curTop + curSize) {
              drawIceCrystal(ctx, fx, fy, 4.2 + (fc % 3) * 1.1, ang + t * 1.4, frostEnv * 0.72);
            }
          }
        }
      }
    }

    ctx.restore(); // camera transform

    // 8. Wink-Tossed Gemini Star Arc -> Natural Lock-In as "Gemini" Finale (td: 3.58s - 7.25s)
    const starFinalR = clamp(Math.min(vw, vh) * 0.088, 50, 74);
    const starFinalY = cy - 26;

    // Initial pop glint at winking eye corner (td: 3.58s - 3.84s)
    if (td >= 3.56 && td <= 3.88) {
      const dt = td - 3.58;
      if (dt >= 0) {
        const popEnv = dt < 0.08 ? easeOutCubic(dt / 0.08) : 1 - smoothstep(0.08, 0.28, dt);
        if (popEnv > 0.01) {
          const gx = heroLeft + (eyeAnchor[0] + 0.052) * heroSize;
          const gy = heroTop + (eyeAnchor[1] - 0.020) * heroSize + Math.sin((3.66 - 2.75) * 2.1) * 3.5;
          const gr = 19 * (0.5 + 0.5 * popEnv);
          ctx.save();
          ctx.globalAlpha = popEnv * 0.9;
          ctx.fillStyle = "#f4f3ef";
          traceFourPointStar(ctx, gx, gy, gr, 0.14);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // Playful cubic Bezier arc from winking eye corner into center star lock-in (td: 3.66s - 4.82s)
    if (td >= 3.66 && td < 4.82) {
      const u = easeInOutCubic(clamp((td - 3.66) / 1.16, 0, 1));
      const float366 = Math.sin((3.66 - 2.75) * 2.1) * 3.5;
      const p0 = [
        heroLeft + (eyeAnchor[0] + 0.052) * heroSize,
        heroTop + (eyeAnchor[1] - 0.020) * heroSize + float366,
      ];
      const p1 = [p0[0] + heroSize * 0.44, p0[1] - heroSize * 0.34];
      const p2 = [cx + heroSize * 0.34, cy - heroSize * 0.34];
      const p3 = [cx, starFinalY];

      const evalArc = (s) => {
        const inv = 1 - s;
        return [
          inv * inv * inv * p0[0] + 3 * inv * inv * s * p1[0] + 3 * inv * s * s * p2[0] + s * s * s * p3[0],
          inv * inv * inv * p0[1] + 3 * inv * inv * s * p1[1] + 3 * inv * s * s * p2[1] + s * s * s * p3[1],
        ];
      };

      const [bx, by] = evalArc(u);
      const tailFade = 1 - smoothstep(0.75, 1.0, u);

      // Silky tapered comet arc ribbon behind the tossed star
      if (tailFade > 0.01) {
        ctx.save();
        ctx.lineCap = "round";
        ctx.globalCompositeOperation = "lighter";
        const segs = 20;
        const span = 0.24;
        for (let k = 1; k <= segs; k++) {
          const s0 = Math.max(0, u - (k / segs) * span);
          const s1 = Math.max(0, u - ((k - 1) / segs) * span);
          const [ax0, ay0] = evalArc(s0);
          const [ax1, ay1] = evalArc(s1);
          const w = Math.pow(1 - (k - 1) / segs, 1.75);

          ctx.strokeStyle = "#7dd3fc";
          ctx.globalAlpha = tailFade * w * 0.35;
          ctx.lineWidth = Math.max(1.0, 8.5 * w);
          ctx.beginPath();
          ctx.moveTo(ax0, ay0);
          ctx.lineTo(ax1, ay1);
          ctx.stroke();

          ctx.strokeStyle = "#f4f8ff";
          ctx.globalAlpha = tailFade * w * 0.85;
          ctx.lineWidth = Math.max(0.5, 2.6 * w);
          ctx.beginPath();
          ctx.moveTo(ax0, ay0);
          ctx.lineTo(ax1, ay1);
          ctx.stroke();
        }

        // Subtle ice-crystal flurry spiraling off the wink-toss arc
        for (let sp = 0; sp < 8; sp++) {
          const lag = 0.02 + (sp / 8) * 0.17;
          const [sx0, sy0] = evalArc(Math.max(0, u - lag));
          const sx = sx0 + Math.sin(sp * 3.1 + t * 5) * (8 + (sp % 3) * 5);
          const sy = sy0 + Math.cos(sp * 2.7 + t * 5) * (8 + (sp % 3) * 5) + lag * 18;
          drawIceCrystal(ctx, sx, sy, 4.2 + (sp % 3) * 1.2, t * 2.2 + sp, tailFade * (1 - lag / 0.21) * 0.72);
        }
        ctx.restore();
      }

      // Tossed star grows smoothly from eye-glint (15px) -> flagship crystal Gemini emblem
      const grow = easeOutCubic(u);
      const rCur = lerp(15, starFinalR, grow);
      const rot = lerp(1.45, 0, grow);
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(rot);
      drawSculpturalGeminiStar(ctx, 0, 0, rCur, 0, 1);
      ctx.restore();
    }

    // 9. Locked-In Sculptural "Gemini" Star + Masked Typography (td: 4.82s+, dissolves with curtain)
    if (td >= 4.82 && (curtainAlpha > 0.005 || !curtainCanFade)) {
      const lockAlpha = curtainCanFade ? curtainAlpha : 1;
      const sheenP = td >= 4.92 ? clamp((td - 4.92) / 0.90, 0, 1) : 0;

      // Single crisp expanding ripple ring on lock-in (td: 4.82s - 5.45s)
      if (td <= 5.45) {
        const rp = easeOutExpo(clamp((td - 4.82) / 0.63, 0, 1));
        const ringAlpha = (1 - rp) * 0.28 * lockAlpha;
        if (ringAlpha > 0.005) {
          ctx.save();
          ctx.globalAlpha = ringAlpha;
          ctx.strokeStyle = "#93c5fd";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(cx, starFinalY, lerp(starFinalR * 0.95, starFinalR * 2.2, rp), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      drawSculpturalGeminiStar(ctx, cx, starFinalY, starFinalR, sheenP, lockAlpha);

      // Masked baseline rise for "Gemini" + "Antigravity"
      const textIn = easeOutExpo(clamp((td - 4.82) / 0.60, 0, 1));
      const textBaseY = starFinalY + starFinalR + 40;
      ctx.save();
      ctx.globalAlpha = lockAlpha;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // Clip mask for clean baseline rise
      ctx.beginPath();
      ctx.rect(cx - 220, textBaseY - 24, 440, 82);
      ctx.clip();

      ctx.font = '300 36px "Segoe UI Light", "Segoe UI", "PingFang SC", sans-serif';
      ctx.fillStyle = "#f4f3ef";
      ctx.fillText("Gemini", cx, textBaseY + (1 - textIn) * 26);

      const subIn = easeOutExpo(clamp((td - 4.94) / 0.60, 0, 1));
      ctx.globalAlpha = lockAlpha * 0.72 * subIn;
      ctx.font = '400 13.5px "Segoe UI", "PingFang SC", sans-serif';
      ctx.fillStyle = "#8e94a0";
      ctx.fillText("Antigravity", cx, textBaseY + 30 + (1 - subIn) * 18);
      ctx.restore();
    }

    ctx.restore();
  }

  // ---------- Viewport & Loop ----------
  let vw = window.innerWidth;
  let vh = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let lastStableKey = "";

  function resize() {
    vw = window.innerWidth;
    vh = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(vw * dpr);
    canvas.height = Math.floor(vh * dpr);
    canvas.style.width = `${vw}px`;
    canvas.style.height = `${vh}px`;
    lastStableKey = "";
  }
  window.addEventListener("resize", resize);
  resize();

  let startTs = null;
  let currentTime = queryTime !== null && !Number.isNaN(queryTime) ? queryTime : 0;
  let hudShown = false;
  let rafId = null;

  function tick(now) {
    if (isPausedPreview) {
      renderFrame(currentTime, vw, vh, dpr);
      return;
    }
    if (hostPaused) {
      rafId = null;
      return;
    }
    if (startTs === null) startTs = now - currentTime * 1000;
    currentTime = (now - startTs) / 1000;

    const winkNow = computeWink(currentTime);
    if (currentTime >= 8.75 && winkNow <= 0.001) {
      const key = `${vw}|${vh}|${dpr}|${bgOpacity}|${positionMode}|${mockWorkspaceEnabled}|${isOverlayMode}|${idleWinkEnabled}`;
      if (key !== lastStableKey) {
        lastStableKey = key;
        renderFrame(currentTime, vw, vh, dpr);
      }
    } else {
      lastStableKey = "";
      renderFrame(currentTime, vw, vh, dpr);
    }

    if (!isOverlayMode && !hudShown && currentTime >= TOTAL_BOOT_DURATION) {
      hudShown = true;
      hud.classList.add("visible");
    }
    rafId = requestAnimationFrame(tick);
  }

  function replay(offset = 0) {
    if (isPausedPreview) return;
    lastMaskU = -1;
    lastStableKey = "";
    currentTime = offset;
    startTs = performance.now() - offset * 1000;
    hudShown = false;
    if (hud) hud.classList.remove("visible");
    audio.scheduleBootSequence(offset);
    if (!rafId && !hostPaused) {
      rafId = requestAnimationFrame(tick);
    }
  }

  // Native Host Control API for WebView2 System Tray
  window.OVERLAY_API = {
    replay: () => replay(0),
    seek: (sec) => {
      lastMaskU = -1;
      lastStableKey = "";
      currentTime = Number(sec) || 0;
      startTs = performance.now() - currentTime * 1000;
      renderFrame(currentTime, vw, vh, dpr);
    },
    setOpacity: (v) => {
      bgOpacity = clamp(Number(v) || 0, 0, 0.5);
      lastStableKey = "";
    },
    setPosition: (mode) => {
      positionMode = mode === "center" ? "center" : "corner";
      lastStableKey = "";
    },
    setIdleWink: (b) => {
      idleWinkEnabled = Boolean(b);
      lastStableKey = "";
    },
    setSound: (b) => {
      audio.setEnabled(Boolean(b));
    },
    setPaused: (b) => {
      hostPaused = Boolean(b);
      if (!hostPaused && !rafId && !isPausedPreview) {
        startTs = performance.now() - currentTime * 1000;
        rafId = requestAnimationFrame(tick);
      }
    },
  };

  if (btnReplay) btnReplay.addEventListener("click", () => replay(0));
  if (btnMock) {
    btnMock.addEventListener("click", () => {
      mockWorkspaceEnabled = !mockWorkspaceEnabled;
      btnMock.textContent = mockWorkspaceEnabled ? "模拟界面叠加: 开" : "模拟界面叠加: 关";
      btnMock.setAttribute("aria-pressed", String(mockWorkspaceEnabled));
      lastStableKey = "";
    });
  }
  if (btnSound) {
    btnSound.addEventListener("click", () => {
      const next = !audio.enabled;
      audio.setEnabled(next);
      btnSound.setAttribute("aria-pressed", String(next));
      btnSound.textContent = next ? "音效: 开" : "音效: 关";
      if (next && !audio.scheduled && currentTime < TOTAL_BOOT_DURATION) {
        audio.scheduleBootSequence(currentTime);
      }
    });
  }
  if (btnFullscreen) {
    btnFullscreen.addEventListener("click", () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else {
        document.exitFullscreen().catch(() => {});
      }
    });
  }
  if (btnExport) {
    btnExport.addEventListener("click", () => {
      if (typeof MediaRecorder === "undefined" || typeof canvas.captureStream !== "function") return;
      const mimeType =
        ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((m) =>
          MediaRecorder.isTypeSupported(m)
        ) || "video/webm";

      btnExport.disabled = true;
      btnExport.textContent = "录制中...";
      const stream = canvas.captureStream(60);
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 10_000_000 });
      const chunks = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "antigravity-gemini-catgirl.webm";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        btnExport.disabled = false;
        btnExport.textContent = "导出 .webm";
      };
      replay(0);
      recorder.start(100);
      setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, EXPORT_DURATION * 1000);
    });
  }

  const unlockOnce = () => {
    if (audio.enabled && !audio.scheduled && !isPausedPreview) {
      audio.scheduleBootSequence(currentTime < TOTAL_BOOT_DURATION ? currentTime : 0);
    }
  };
  window.addEventListener("pointerdown", unlockOnce, { once: true });
  window.addEventListener("keydown", unlockOnce, { once: true });

  initAssets().then(() => {
    if (isPausedPreview) {
      renderFrame(currentTime, vw, vh, dpr);
      window.__ANIMATION_READY__ = true;
    } else {
      audio.scheduleBootSequence(0);
      rafId = requestAnimationFrame(tick);
      window.__ANIMATION_READY__ = true;
    }
  });
})();
