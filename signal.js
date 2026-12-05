(() => {
  "use strict";

  const canvas = document.getElementById("packet-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const plate = document.createElement("canvas");
  const ink = plate.getContext("2d");
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const palettes = {
    light: {
      haze: "111,108,255", surface: ["#e4d8ff", "#c8ddff", "#e1eeff"],
      grid: "48,91,216", low: [38, 94, 215], high: [103, 42, 207],
      tcp: "239,66,79", udp: "184,90,0", ring: "#fff6ec"
    },
    dark: {
      haze: "114,107,255", surface: ["#352663", "#202f65", "#18274d"],
      grid: "108,159,255", low: [91, 163, 255], high: [206, 165, 255],
      tcp: "255,131,147", udp: "255,207,81", ring: "#22234b"
    }
  };
  const currentPalette = () => palettes[document.documentElement.dataset.theme] || palettes.light;
  let palette = currentPalette();
  const rows = 34;
  const cols = 66;
  let width = 0, height = 0, pixelRatio = 1;
  let scaleX = 1, scaleY = 1, offsetX = 0, offsetY = 0;
  let mode = "tcp", paused = motion.matches, onScreen = true;
  let frame = 0, last = 0, clock = 0;
  let horizons = [];

  function elevation(x, z) {
    const firstX = x + 0.54 - 0.19 * z;
    const secondX = x - 0.79 + 0.15 * z;
    const firstZ = z + 0.18 - 0.12 * Math.sin(2.9 * x);
    const secondZ = z + 0.30 + 0.13 * Math.sin(2.2 * x);
    const first = 1.12 * Math.exp(-3.25 * firstX * firstX - 1.84 * firstZ * firstZ);
    const second = 0.81 * Math.exp(-4.8 * secondX * secondX - 2.9 * secondZ * secondZ);
    const shoulder = 0.23 * Math.exp(-2.1 * (x + 0.15) ** 2 - 6.8 * (z - 0.37) ** 2);
    const ripple = 0.06 * Math.sin(7 * x + 2.4 * z) + 0.04 * Math.sin(9 * z - 2 * x);
    return (first + second + shoulder) * (1 + ripple);
  }

  // Rotate the terrain in plan, pitch toward the horizon, then project from a finite camera distance.
  function project(x, z) {
    const h = elevation(x, z);
    const horizontal = 0.9523 * x + 0.3051 * z;
    const away = -0.3051 * x + 0.9523 * z;
    const depth = 0.912 * away + 0.410 * h;
    const perspective = 6 / (6 - depth);
    return {
      x: horizontal * perspective,
      y: (0.410 * away - 0.912 * h) * perspective,
      h
    };
  }

  function screen(x, z) {
    const p = project(x, z);
    return { x: offsetX + p.x * scaleX, y: offsetY + p.y * scaleY, h: p.h };
  }

  const world = Array.from({ length: rows + 1 }, (_, row) =>
    Array.from({ length: cols + 1 }, (_, col) =>
      project(-2.02 + 4.04 * col / cols, -1.12 + 2.24 * row / rows)));

  function drawPlate() {
    const points = world.flat();
    const left = Math.min(...points.map(p => p.x));
    const right = Math.max(...points.map(p => p.x));
    const top = Math.min(...points.map(p => p.y));
    const bottom = Math.max(...points.map(p => p.y));
    scaleX = width * 0.93 / (right - left);
    scaleY = Math.min(height * 0.79 / (bottom - top), scaleX * 1.30);
    offsetX = (width - (right - left) * scaleX) * 0.5 - left * scaleX;
    offsetY = (height - (bottom - top) * scaleY) * 0.53 - top * scaleY;
    const grid = world.map(row => row.map(p => ({
      x: p.x * scaleX + offsetX, y: p.y * scaleY + offsetY, h: p.h
    })));

    ink.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ink.clearRect(0, 0, width, height);
    const haze = ink.createRadialGradient(width * 0.50, height * 0.49, 1,
      width * 0.50, height * 0.49, width * 0.49);
    haze.addColorStop(0, "rgba(" + palette.haze + ",.17)");
    haze.addColorStop(1, "rgba(" + palette.haze + ",0)");
    ink.fillStyle = haze;
    ink.fillRect(0, 0, width, height);
    ink.lineCap = "round";
    ink.lineJoin = "round";
    const surface = ink.createLinearGradient(width * 0.1, height * 0.16, width * 0.90, height * 0.86);
    surface.addColorStop(0, palette.surface[0]);
    surface.addColorStop(0.58, palette.surface[1]);
    surface.addColorStop(1, palette.surface[2]);

    for (let r = 1; r <= rows; r++) {
      const far = grid[r - 1], near = grid[r];
      const fraction = r / rows;
      ink.fillStyle = surface;
      ink.beginPath();
      ink.moveTo(far[0].x, far[0].y);
      for (let k = 1; k <= cols; k++) ink.lineTo(far[k].x, far[k].y);
      for (let k = cols; k >= 0; k--) ink.lineTo(near[k].x, near[k].y);
      ink.closePath();
      ink.fill();

      // The transverse grid is lighter than the contour lines, like a topographic plot.
      ink.lineWidth = Math.max(0.42, Math.min(0.75, width / 900));
      ink.strokeStyle = "rgba(" + palette.grid + "," + (0.28 + fraction * 0.18) + ")";
      ink.beginPath();
      for (let k = 0; k <= cols; k += 2) {
        ink.moveTo(far[k].x, far[k].y);
        ink.lineTo(near[k].x, near[k].y);
      }
      ink.stroke();

      for (let k = 0; k < cols; k += 3) {
        const end = Math.min(k + 3, cols);
        const rise = Math.min(1, (near[k].h + near[end].h) * 0.52);
        const emphasis = r % 4 === 0 ? 0.11 : 0;
        const alpha = Math.min(1, 0.38 + 0.18 * fraction + 0.46 * rise + emphasis);
        const contour = palette.low.map((channel, i) =>
          Math.round(channel + (palette.high[i] - channel) * rise));
        ink.strokeStyle = "rgba(" + contour.join(",") + "," + alpha + ")";
        ink.lineWidth = Math.max(0.66, Math.min(1.38, width / 545)) + emphasis;
        ink.beginPath();
        ink.moveTo(near[k].x, near[k].y);
        for (let n = k + 1; n <= end; n++) ink.lineTo(near[n].x, near[n].y);
        ink.stroke();
      }
    }

    // Keep packets on the visible side of the terrain. Capturing a horizon per row is a resize-only cost.
    const skyline = new Float32Array(Math.ceil(width) + 1);
    skyline.fill(Infinity);
    horizons = Array(rows + 1);
    for (let r = rows; r >= 0; r--) {
      horizons[r] = skyline.slice();
      for (let k = 0; k < cols; k++) {
        const a = grid[r][k], b = grid[r][k + 1];
        const start = Math.max(0, Math.ceil(Math.min(a.x, b.x)));
        const end = Math.min(skyline.length - 1, Math.floor(Math.max(a.x, b.x)));
        for (let sx = start; sx <= end; sx++) {
          const sy = a.y + (b.y - a.y) * (sx - a.x) / (b.x - a.x);
          skyline[sx] = Math.min(skyline[sx], sy);
        }
      }
    }
  }

  const trains = [
    [19, 0.04, 0.092], [19, 0.10, 0.092], [19, 0.16, 0.092],
    [22, 0.51, 0.078], [22, 0.57, 0.078], [22, 0.63, 0.078],
    [27, 0.29, 0.105], [27, 0.35, 0.105]
  ];
  const datagrams = [
    [15, 0.08, 0.110], [19, 0.49, 0.081], [23, 0.27, 0.160],
    [26, 0.7, 0.113], [29, 0.41, 0.07], [20, 0.84, 0.142]
  ];

  function paintPackets() {
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(plate, 0, 0, width, height);
    const isUdp = mode === "udp";
    const rgb = isUdp ? palette.udp : palette.tcp;
    const packets = isUdp ? datagrams : trains;
    for (const [r, phase, speed] of packets) {
      const t = (phase + clock * speed) % 1;
      if (isUdp && t > 0.68 && t < 0.83 && r % 2) continue;
      const z = -1.12 + 2.24 * r / rows;
      const p = screen(-2.02 + t * 4.04, z);
      if (p.y > horizons[r][Math.round(p.x)] + 2) continue;
      const dot = Math.max(2.1, Math.min(3.4, width / 205));
      ctx.fillStyle = "rgba(" + rgb + ",.13)";
      ctx.beginPath(); ctx.arc(p.x, p.y, dot * 3.7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(" + rgb + ",.27)";
      ctx.beginPath(); ctx.arc(p.x, p.y, dot * 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgb(" + rgb + ")";
      ctx.beginPath(); ctx.arc(p.x, p.y, dot, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = palette.ring;
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
  }

  function tick(stamp) {
    frame = 0;
    if (last) clock += Math.min((stamp - last) / 1000, 0.08);
    last = stamp;
    paintPackets();
    frame = requestAnimationFrame(tick);
  }

  function sync() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    if (width && height) {
      paintPackets();
      if (!paused && onScreen && !document.hidden) {
        frame = requestAnimationFrame(tick);
      }
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.round(rect.width), h = Math.round(rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w === width && h === height && dpr === pixelRatio) return;
    width = w; height = h; pixelRatio = dpr;
    if (w && h) {
      canvas.width = plate.width = Math.round(w * dpr);
      canvas.height = plate.height = Math.round(h * dpr);
      drawPlate();
    }
    sync();
  }

  window.addEventListener("signal-mode", event => {
    if (event.detail !== "tcp" && event.detail !== "udp") return;
    mode = event.detail;
    sync();
  });
  window.addEventListener("signal-pause", event => {
    paused = Boolean(event.detail);
    sync();
  });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(entries => {
      onScreen = entries[0].isIntersecting;
      sync();
    }).observe(canvas);
  }
  new MutationObserver(() => {
    const next = currentPalette();
    if (next === palette) return;
    palette = next;
    if (width && height) drawPlate();
    sync();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(canvas);
  window.addEventListener("resize", resize);
  motion.addEventListener("change", event => { paused = event.matches; sync(); });
  document.addEventListener("visibilitychange", sync);
  resize();
})();

