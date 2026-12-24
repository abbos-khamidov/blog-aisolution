"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "./useCanvasScene";

export type BoardItem = {
  href: string;
  /** Short name drawn on the node label. */
  label: string;
  /** Full title for the tooltip and the screen-reader list. */
  title: string;
  meta: string;
  /** null = opinion column (no score). */
  rating: number | null;
  verdict: "up" | "average" | "down" | "opinion";
  verdictLabel: string;
};

/** Spread of real cities the arcs reach out to, in draw order. */
const CITIES: Array<[number, number]> = [
  [55.75, 37.6],   // Moscow
  [51.5, -0.12],   // London
  [35.68, 139.7],  // Tokyo
  [1.35, 103.8],   // Singapore
  [28.6, 77.2],    // Delhi
  [25.2, 55.27],   // Dubai
  [39.9, 116.4],   // Beijing
  [41.0, 28.97],   // Istanbul
  [40.71, -74.0],  // New York
  [-23.5, -46.6],   // São Paulo
  [48.85, 2.35],   // Paris
  [52.52, 13.4],   // Berlin
  [59.33, 18.07],  // Stockholm
  [40.42, -3.7],   // Madrid
  [30.04, 31.24],  // Cairo
  [6.52, 3.38],    // Lagos
  [-1.29, 36.82],  // Nairobi
  [-33.92, 18.42], // Cape Town
  [19.08, 72.88],  // Mumbai
  [13.75, 100.5],  // Bangkok
  [-6.2, 106.85],  // Jakarta
  [22.3, 114.17],  // Hong Kong
  [37.57, 126.98], // Seoul
  [-33.87, 151.2], // Sydney
  [43.65, -79.38], // Toronto
  [37.77, -122.42],// San Francisco
  [34.05, -118.24],// Los Angeles
  [19.43, -99.13], // Mexico City
  [-34.6, -58.38], // Buenos Aires
  [62.03, 129.7],  // Yakutsk
];
const TASHKENT: [number, number] = [41.3, 69.2];

const DEG = Math.PI / 180;
const TILT = 0.38; // radians: the view is centred a little north of the equator

type Vec = [number, number, number];
type Node = { item: BoardItem; lat: number; lng: number; col: string; x: number; y: number; z: number };
type Box = { nd: Node; x0: number; y0: number; x1: number; y1: number };

const VERT = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uDay, uNight, uCloud, uRelief;
uniform vec2 uC;
uniform float uR, uLon, uDrift;
out vec4 o;
const float PI = 3.14159265359;
const vec3 SUN = normalize(vec3(-0.62, 0.42, 0.66));
const float CT = ${Math.cos(TILT).toFixed(6)}, ST = ${Math.sin(TILT).toFixed(6)};

// pick the longitude branch without a jump, so mipmapping leaves no seam line
vec2 seamless(float u, float v) {
  float a = fract(u), b = fract(u + 0.5) - 0.5;
  return vec2(fwidth(a) <= fwidth(b) + 0.0001 ? a : b, v);
}

void main() {
  vec2 q = (gl_FragCoord.xy - uC) / uR;
  float r = length(q);
  if (r > 1.3) { o = vec4(0.0); return; } // empty sky: nothing to shade
  float z = sqrt(max(0.0, 1.0 - min(r * r, 1.0)));
  vec3 n = vec3(q / max(r, 1.0), z);
  float y = n.y * CT + n.z * ST;
  float zw = -n.y * ST + n.z * CT;
  float lat = asin(clamp(y, -1.0, 1.0));
  float u = (atan(n.x, zw) + uLon) / (2.0 * PI) + 0.5;
  float v = 0.5 - lat / PI;

  vec2 uv = seamless(u, v);
  vec3 day = texture(uDay, uv, -0.5).rgb; // negative bias: crisper coastlines
  vec3 night = texture(uNight, uv, -0.5).rgb;
  float cloud = texture(uCloud, seamless(u + uDrift, v)).r;

  float sun = dot(n, SUN);
  float light = smoothstep(-0.18, 0.55, sun);
  // mountain relief: slope of the height map lit by the same sun
  vec3 nw = vec3(n.x, y, zw);
  vec3 sw = vec3(SUN.x, SUN.y * CT + SUN.z * ST, -SUN.y * ST + SUN.z * CT);
  vec3 east = normalize(vec3(zw, 0.0, -n.x) + vec3(1e-5, 0.0, 0.0));
  vec3 north = cross(nw, east);
  const float DU = 1.0 / 2048.0, DV = 1.0 / 1024.0;
  float slopeE = texture(uRelief, uv + vec2(DU, 0.0)).r - texture(uRelief, uv - vec2(DU, 0.0)).r;
  float slopeN = texture(uRelief, uv - vec2(0.0, DV)).r - texture(uRelief, uv + vec2(0.0, DV)).r;
  float relief = clamp(-(slopeE * dot(east, sw) + slopeN * dot(north, sw)) * 7.0, -0.45, 0.6);

  vec3 base = pow(day, vec3(0.95));
  base = mix(vec3(dot(base, vec3(0.299, 0.587, 0.114))), base, 1.18); // a little more colour
  vec3 lit = base * (0.22 + 1.1 * max(sun, 0.0)) * (1.0 + relief);
  vec3 dark = day * vec3(0.10, 0.13, 0.22) + pow(night, vec3(1.25)) * vec3(1.75, 1.45, 1.05);
  vec3 col = mix(dark, lit, light);
  col = mix(col, vec3(0.06 + 0.98 * light), cloud * (0.16 + 0.5 * light));

  float ocean = smoothstep(0.02, 0.12, day.b - day.r);
  float spec = pow(max(dot(n, normalize(SUN + vec3(0.0, 0.0, 1.0))), 0.0), 60.0);
  col += vec3(0.45, 0.6, 0.75) * spec * ocean * light * (1.0 - cloud);

  float rim = pow(1.0 - z, 2.6);
  col += vec3(0.25, 0.55, 1.0) * rim * (0.35 + 0.85 * light);

  float inside = clamp((1.0 - r) * uR + 0.5, 0.0, 1.0);
  float halo = exp(-max(r - 1.0, 0.0) * 17.0) * 0.6 * smoothstep(1.3, 1.02, r);
  halo *= 0.45 + 0.55 * smoothstep(-0.5, 0.8, dot(q / max(r, 0.001), SUN.xy));
  vec3 glow = vec3(0.3, 0.62, 1.0);
  o = vec4(col * inside + glow * halo * (1.0 - inside), inside + halo * (1.0 - inside));
}`;

/** Sets up the textured, lit Earth on the GPU. Returns null if WebGL2 is unavailable. */
function createEarth(canvas: HTMLCanvasElement, small: boolean, onReady: () => void) {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return null;
  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    return sh;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
  const max = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  let left = 4, alive = true;
  ["day", "night", "clouds", "relief"].forEach((name, unit) => {
    const img = new Image();
    img.onload = () => {
      if (!alive) return;
      let source: TexImageSource = img;
      if (img.width > max) {
        const small = document.createElement("canvas");
        small.width = max; small.height = max / 2;
        small.getContext("2d")!.drawImage(img, 0, 0, small.width, small.height);
        source = small;
      }
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      left -= 1;
      if (left === 0) onReady();
    };
    // phones get lighter textures: less data to download, less video memory
    img.src = `/earth/${name}${small && (name === "day" || name === "night") ? "-2k" : ""}.jpg`;
  });
  ["uDay", "uNight", "uCloud", "uRelief"].forEach((n, i) => gl.uniform1i(gl.getUniformLocation(prog, n), i));
  const uC = gl.getUniformLocation(prog, "uC"), uR = gl.getUniformLocation(prog, "uR");
  const uLon = gl.getUniformLocation(prog, "uLon"), uDrift = gl.getUniformLocation(prog, "uDrift");

  return {
    draw(cx: number, cy: number, r: number, lon: number, drift: number) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (left > 0) return;
      // shade only the square around the globe, not the whole stage
      const side = Math.ceil(r * 1.3);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(Math.floor(cx) - side, Math.floor(canvas.height - cy) - side, side * 2 + 1, side * 2 + 1);
      gl.uniform2f(uC, cx, canvas.height - cy);
      gl.uniform1f(uR, r);
      gl.uniform1f(uLon, lon * DEG);
      gl.uniform1f(uDrift, drift);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
    },
    dispose() { alive = false; }
  };
}

/**
 * Hero globe: a slowly rotating photographic Earth (WebGL2 shader: day side,
 * city lights, drifting clouds, atmosphere) with a 2D overlay of lines from
 * Tashkent to the latest razbory; each node links to its article.
 */
export function ScoreBoard({ items, label }: { items: BoardItem[]; label: string }) {
  const router = useRouter();
  const glRef = useRef<HTMLCanvasElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tip, setTip] = useState<{ item: BoardItem; x: number; y: number } | null>(null);

  useEffect(() => {
    const glCanvas = glRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!glCanvas || !canvas || !ctx) return;
    const reduce = prefersReducedMotion();

    const vcol = (v: BoardItem["verdict"]) => (v === "up" ? "#D8FF2C" : v === "down" ? "#ff6472" : "#a99bff");
    const nodes: Node[] = items.slice(0, CITIES.length).map((item, i) => ({
      item, lat: CITIES[i][0], lng: CITIES[i][1], col: vcol(item.verdict), x: 0, y: 0, z: -1
    }));

    const ct = Math.cos(TILT), st = Math.sin(TILT);
    /** World position as seen by the viewer when longitude `lon0` faces the camera. */
    const view = (lat: number, lng: number, lon0: number): Vec => {
      const la = lat * DEG, lo = (lng - lon0) * DEG;
      const x = Math.cos(la) * Math.sin(lo), y = Math.sin(la), z = Math.cos(la) * Math.cos(lo);
      return [x, y * ct - z * st, y * st + z * ct];
    };
    /** Points of a raised great-circle arc from a to b. */
    const arc = (a: Vec, b: Vec): Vec[] => {
      const om = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
      const so = Math.sin(om) || 1, lift = 0.04 + om * 0.11, out: Vec[] = [];
      for (let i = 0; i <= 64; i++) {
        const u = i / 64, p = Math.sin((1 - u) * om) / so, q = Math.sin(u * om) / so;
        const k = 1 + lift * Math.sin(Math.PI * u);
        out.push([(a[0] * p + b[0] * q) * k, (a[1] * p + b[1] * q) * k, (a[2] * p + b[2] * q) * k]);
      }
      return out;
    };
    const hidden = (p: Vec) => p[2] < 0 && p[0] * p[0] + p[1] * p[1] < 1;

    let W = 1, H = 1, cx = 0, cy = 0, R = 1, dpr = 1, glScale = 1;
    let quality = 1, frames = 0, spent = 0; // lowered if the device cannot keep up
    let spin = 0; // extra speed from the visitor's drag, fading out
    let drag: { x: number; t: number; moved: number } | null = null;
    let lon0 = TASHKENT[1], drift = 0, raf = 0, last = 0, visible = true;
    let boxes: Box[] = [];
    let shown = new Set<Node>();

    const small = window.matchMedia("(max-width: 700px)").matches;
    const build = () => createEarth(glCanvas, small, () => { if (reduce || !visible) draw(performance.now()); });
    let earth = build();
    // phones may drop the GPU context in the background; rebuild when it returns
    const onLost = (e: Event) => e.preventDefault();
    const onRestored = () => { earth?.dispose(); earth = build(); };
    glCanvas.addEventListener("webglcontextlost", onLost);
    glCanvas.addEventListener("webglcontextrestored", onRestored);

    const size = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 3);
      W = Math.max(1, canvas.clientWidth);
      H = Math.max(1, canvas.clientHeight);
      // the globe is rendered above screen resolution and scaled down: smooth, sharp edges
      cx = W / 2; cy = H / 2;
      R = Math.min(W * (W < 700 ? 0.4 : 0.43), H * 0.4); // arcs stay inside the screen
      // supersampled on ordinary screens, native up to 4K on large ones
      const sharp = Math.min(Math.max((window.devicePixelRatio || 1) * 1.25, 2), 3);
      const budget = W < 700 ? 2.2e6 : 8.3e6; // shaded pixels; 8.3e6 is a full 4K frame
      glScale = Math.max(1, Math.min(sharp, Math.sqrt(budget) / (R * 2.6)) * quality);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      glCanvas.width = Math.round(W * glScale);
      glCanvas.height = Math.round(H * glScale);
    };
    const SC = (v: Vec) => [cx + v[0] * R, cy - v[1] * R] as [number, number];

    const draw = (now: number) => {
      // time-based step, so the speed is the same on 60 Hz and 144 Hz screens
      const dt = last ? Math.min(now - last, 50) : 0;
      last = now;
      if (dt) { spent += dt; frames += 1; }
      if (frames === 90) {
        if (spent / frames > 22 && quality > 0.45) { quality *= 0.75; size(); } // under ~40 fps
        frames = 0; spent = 0;
      }
      if (!drag) {
        lon0 += spin * dt;
        spin *= Math.exp(-dt / 600);
        if (!reduce) lon0 -= dt * 0.0065;
      }
      if (!reduce) drift += dt * 0.0000032;
      earth?.draw(cx * glScale, cy * glScale, R * glScale, lon0, drift);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (!earth) {
        ctx.fillStyle = "#0b1830";
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
      }

      const home = view(TASHKENT[0], TASHKENT[1], lon0);
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      nodes.forEach((nd, n) => {
        const end = view(nd.lat, nd.lng, lon0);
        [nd.x, nd.y] = SC(end); nd.z = end[2];
        const pts = arc(home, end);
        const path = new Path2D();
        let pen = false;
        for (const p of pts) {
          if (hidden(p)) { pen = false; continue; }
          const [x, y] = SC(p);
          if (pen) path.lineTo(x, y); else path.moveTo(x, y);
          pen = true;
        }
        // two strokes give a glow without the cost of shadowBlur
        ctx.strokeStyle = "rgba(120,200,255,.13)"; ctx.lineWidth = 4; ctx.stroke(path);
        ctx.strokeStyle = "rgba(196,232,255,.68)"; ctx.lineWidth = 1; ctx.stroke(path);
        if (!reduce) {
          // several packets of data fly along each line, each with a short tail
          for (let k = 0; k < 3; k++) {
            const head = ((now / (2000 + (n % 5) * 240) + n * 0.29 + k / 3) % 1) * 64;
            for (let j = 4; j >= 0; j--) {
              const f = head - j * 1.3;
              if (f < 0) continue;
              const i = Math.floor(f), t = f - i;
              const a = pts[i], b = pts[Math.min(i + 1, 64)];
              const p: Vec = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
              if (hidden(p)) continue;
              const [x, y] = SC(p);
              if (j === 0) {
                ctx.fillStyle = "rgba(160,220,255,.3)"; ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 7); ctx.fill();
              }
              ctx.fillStyle = j === 0 ? "#fff" : `rgba(170,225,255,${0.6 - j * 0.12})`;
              ctx.beginPath(); ctx.arc(x, y, j === 0 ? 1.8 : 1.6 - j * 0.2, 0, 7); ctx.fill();
            }
            // a ring spreads out where a packet lands
            const since = (head / 64 + 0.12) % 1;
            if (since < 0.12 && end[2] > 0.12) {
              ctx.strokeStyle = nd.col; ctx.lineWidth = 1.2; ctx.globalAlpha = 1 - since / 0.12;
              ctx.beginPath(); ctx.arc(nd.x, nd.y, 3.5 + since * 90, 0, 7); ctx.stroke();
              ctx.globalAlpha = 1;
            }
          }
        }
      });

      if (home[2] > 0) {
        const [x, y] = SC(home);
        ctx.fillStyle = "rgba(216,255,44,.25)"; ctx.beginPath(); ctx.arc(x, y, 9 + Math.sin(now / 420) * 2, 0, 7); ctx.fill();
        ctx.fillStyle = "#D8FF2C"; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 7); ctx.fill();
      }

      for (const nd of nodes) {
        if (nd.z <= 0.12) continue;
        ctx.globalAlpha = Math.min(1, (nd.z - 0.12) / 0.22);
        ctx.fillStyle = nd.col; ctx.beginPath(); ctx.arc(nd.x, nd.y, 3.5, 0, 7); ctx.fill();
      }

      // labels: the ones already on screen keep their place, so they do not flicker
      boxes = [];
      const next = new Set<Node>();
      const narrow = W < 700, half = narrow ? 11 : 13, pad = narrow ? 8 : 10;
      ctx.font = `600 ${narrow ? 10 : 12}px 'Onest', system-ui, sans-serif`; ctx.textBaseline = "middle"; ctx.textAlign = "left";
      const order = nodes.filter((nd) => nd.z > 0.12).sort((a, b) => Number(shown.has(b)) - Number(shown.has(a)) || b.z - a.z);
      for (const nd of order) {
        if (boxes.length >= (narrow ? 5 : 11)) break; // many lines, but never a wall of text
        const alpha = Math.min(1, (nd.z - 0.12) / 0.22);
        ctx.globalAlpha = alpha;
        const full = nd.item.label.toUpperCase();
        const name = (narrow && full.length > 17 ? full.slice(0, 16).trimEnd() + "…" : full) + "  ";
        const score = nd.item.rating === null ? nd.item.verdictLabel : nd.item.rating.toFixed(1);
        const nameW = ctx.measureText(name).width, total = nameW + ctx.measureText(score).width;
        const gap = pad + 6;
        const sx = Math.max(pad + 2, Math.min(W - pad - 2 - total, nd.x >= cx ? nd.x + gap : nd.x - gap - total));
        const box = { nd, x0: sx - pad, y0: nd.y - half, x1: sx + total + pad, y1: nd.y + half };
        if (boxes.some((o) => box.x0 < o.x1 + 6 && box.x1 > o.x0 - 6 && box.y0 < o.y1 + 4 && box.y1 > o.y0 - 4)) continue;
        if (!narrow && nodes.some((m) => m !== nd && m.z > 0.12 && m.x > box.x0 - 4 && m.x < box.x1 + 4 && m.y > box.y0 - 4 && m.y < box.y1 + 4)) continue;
        const [hx, hy] = SC(home); // never cover Tashkent, where the lines start
        if (home[2] > 0 && hx > box.x0 - 10 && hx < box.x1 + 10 && hy > box.y0 - 10 && hy < box.y1 + 10) continue;
        boxes.push(box); next.add(nd);
        ctx.fillStyle = "rgba(7,11,20,.8)";
        ctx.strokeStyle = "rgba(150,200,255,.22)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(box.x0, box.y0, box.x1 - box.x0, half * 2, half); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#eef4fb"; ctx.fillText(name, sx, nd.y + 0.5);
        ctx.fillStyle = nd.col; ctx.fillText(score, sx + nameW, nd.y + 0.5);
      }
      ctx.globalAlpha = 1;
      shown = next;

      if (!reduce && visible) raf = requestAnimationFrame(draw);
    };

    const hit = (event: PointerEvent | MouseEvent): Node | null => {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left, y = event.clientY - rect.top;
      const box = boxes.find((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
      if (box) return box.nd;
      return nodes.find((nd) => nd.z > 0.12 && (nd.x - x) ** 2 + (nd.y - y) ** 2 < 400) ?? null;
    };
    let dragged = false;
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      drag = { x: e.clientX, t: e.timeStamp, moved: 0 };
      dragged = false; spin = 0;
      canvas.setPointerCapture(e.pointerId);
      setTip(null);
    };
    const onUp = (e: PointerEvent) => {
      if (drag && e.timeStamp - drag.t > 80) spin = 0; // held still before release
      drag = null;
      canvas.style.cursor = "grab";
    };
    const onMove = (e: PointerEvent) => {
      if (drag) {
        const dx = e.clientX - drag.x, dt = Math.max(e.timeStamp - drag.t, 8);
        const deg = -dx / R / DEG; // the surface follows the pointer
        lon0 += deg;
        spin = Math.max(-0.25, Math.min(0.25, deg / dt));
        drag = { x: e.clientX, t: e.timeStamp, moved: drag.moved + Math.abs(dx) };
        if (drag.moved > 6) { dragged = true; canvas.style.cursor = "grabbing"; }
        if (reduce) { spin = 0; draw(performance.now()); }
        return;
      }
      const nd = hit(e);
      canvas.style.cursor = nd ? "pointer" : "grab";
      setTip(nd ? { item: nd.item, x: e.clientX, y: e.clientY } : null);
    };
    const onLeave = () => setTip(null);
    const onClick = (e: MouseEvent) => { if (dragged) return; const nd = hit(e); if (nd) router.push(nd.item.href); };

    canvas.style.touchAction = "pan-y"; // vertical swipes still scroll the page
    canvas.style.cursor = "grab";
    size();
    const ro = new ResizeObserver(() => { size(); if (reduce || !visible) draw(performance.now()); });
    ro.observe(canvas);
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !visible && !reduce) { visible = true; last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }
      visible = entry.isIntersecting;
    });
    io.observe(canvas);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);
    canvas.addEventListener("click", onClick);
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      earth?.dispose();
      glCanvas.removeEventListener("webglcontextlost", onLost);
      glCanvas.removeEventListener("webglcontextrestored", onRestored);
      ro.disconnect(); io.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("click", onClick);
    };
  }, [items, router]);

  return (
    <div className="score-board">
      <canvas ref={glRef} className="live-canvas" aria-hidden="true" />
      <canvas ref={canvasRef} className="live-canvas" aria-hidden="true" />
      <ul className="sr-only" aria-label={label}>
        {items.map((item) => (
          <li key={item.href}>
            <a href={item.href}>
              {item.title}, {item.rating === null ? item.verdictLabel : `${item.rating.toFixed(1)} — ${item.verdictLabel}`}
            </a>
          </li>
        ))}
      </ul>
      {tip && (
        <div className="board-tip" style={{ left: Math.min(tip.x + 16, window.innerWidth - 300), top: tip.y + 18 }}>
          <span>{tip.item.meta}</span>
          {tip.item.title}
          <b>{tip.item.rating === null ? tip.item.verdictLabel : `${tip.item.rating.toFixed(1)} / 10 · ${tip.item.verdictLabel}`}</b>
        </div>
      )}
    </div>
  );
}
