// Stereo score. One beat = 15 frames at 30 fps. All oscillators restart on the sample grid.
import { copyFileSync, writeFileSync, mkdirSync } from "node:fs";
mkdirSync("public", { recursive: true });
for (const [name, file] of Object.entries({
  cad: "01-sheets-overview",
  trace: "02-topology-trace",
  source: "02-source-evidence",
})) {
  copyFileSync(
    "../docs/screenshots/" + file + ".png",
    "public/" + name + ".png",
  );
}
const rate = 48000,
  length = rate * 30,
  tau = Math.PI * 2;
const L = new Float32Array(length),
  R = new Float32Array(length);
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
let seed = 426;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
function event(start, seconds, pan, sample) {
  const a = Math.round(start * rate),
    b = Math.min(length - a, Math.round(seconds * rate));
  const l = Math.sqrt(1 - pan),
    r = Math.sqrt(1 + pan);
  for (let k = 0; k < b; k++) {
    let x = sample(k / rate, k / b) * Math.min(1, (b - k) / 350);
    L[a + k] += x * l;
    R[a + k] += x * r;
  }
}
const sin = Math.sin;
function glass(s, n, v = 0.13, p = 0) {
  for (const [d, m] of [
    [0, 1],
    [0.1875, 0.18],
    [0.375, 0.08],
  ]) {
    let w = tau * hz(n);
    event(
      s + d,
      1.5,
      d ? -p : p,
      (t) =>
        v *
        m *
        (1 - Math.exp(-900 * t)) *
        Math.exp(-5.2 * t) *
        (sin(w * t) +
          0.38 * sin(2.004 * w * t) * Math.exp(-9 * t) +
          0.17 * sin(3.01 * w * t) * Math.exp(-20 * t)),
    );
  }
}
function air(s, len, v, reverse = false) {
  let lo = 0,
    prev = 0;
  event(s, len, 0.12, (t, x) => {
    const u = reverse ? 1 - x : x;
    lo += 0.22 * (rand() - lo);
    prev += 0.031 * (lo - prev);
    return v * (lo - prev) * Math.sin(Math.PI * x) ** 0.6 * Math.exp(-3 * u);
  });
}
function kick(s, g) {
  event(
    s,
    0.42,
    0,
    (t) =>
      g *
      (1 - Math.exp(-1600 * t)) *
      Math.exp(-12 * t) *
      sin(tau * (49 * t + 2.2 * (1 - Math.exp(-45 * t)))),
  );
}
const chords = [
  [38, 57, 61, 64, 66],
  [33, 56, 59, 61, 64],
  [35, 54, 57, 61, 66],
  [31, 55, 59, 62, 69],
];
for (let beat = 0; beat < 60; beat++) {
  const s = beat * 0.5,
    [bass, ...notes] = chords[Math.floor(beat / 4) % 4];
  if (beat % 4 === 0 && beat < 54) {
    notes.forEach((n, i) =>
      [-1, 1].forEach((sign) =>
        event(
          s,
          2.6,
          sign * 0.57,
          (t, x) =>
            0.032 *
            sin(tau * hz(n) * t * (1 + 0.0018 * sign)) *
            Math.min(1, t * 5, (1 - x) * 4) *
            (0.76 - 0.24 * Math.cos(4 * Math.PI * t)),
        ),
      ),
    );
  }
  if (beat >= 54) continue;
  const active = beat >= 6 && beat !== 19 && beat !== 27 && beat !== 39;
  if (active || beat === 0) kick(s, beat % 4 === 0 ? 0.49 : 0.34);
  if (active)
    event(
      s,
      0.46,
      0,
      (t) =>
        0.2 *
        Math.min(1, 18 * t) *
        Math.exp(-4 * t) *
        (sin(tau * t * hz(bass)) + 0.26 * sin(2 * tau * t * hz(bass))),
    );
  if (active && beat % 2) air(s, 0.105, 0.34);
  if (active) air(s + 0.25, 0.065, 0.2);
  if (beat >= 6 && beat < 53) {
    glass(s + 0.25, notes[(beat + 1) % 4] + 12, 0.052, beat % 2 ? 0.47 : -0.47);
    if (beat >= 28 && beat < 48)
      glass(s + 0.375, notes[(beat + 3) % 4] + 12, 0.032, 0.32);
  }
}
for (const f of [90, 180, 300, 420, 600, 720, 810]) {
  air(f / 30 - 0.43, 0.43, 0.34, true);
  air(f / 30, 0.44, 0.21);
}
for (const [f, n] of [
  [1, 74],
  [9, 81],
  [18, 86],
  [32, 78],
  [90, 81],
  [98, 85],
  [106, 88],
  [180, 78],
  [210, 81],
  [240, 85],
  [300, 88],
  [330, 81],
  [420, 83],
  [435, 86],
  [450, 90],
  [480, 74],
  [495, 81],
  [510, 86],
  [600, 76],
  [630, 81],
  [660, 85],
  [720, 78],
  [744, 81],
  [750, 85],
  [756, 88],
  [810, 74],
  [818, 81],
  [826, 86],
  [840, 90],
]) {
  glass(f / 30, n, 0.122, 0.3 * sin(f));
  air(f / 30, 0.045, 0.31);
}
kick(27, 0.52);
[38, 50, 57, 62, 66, 69, 76].forEach((n, i) =>
  event(
    27 + i * 0.025,
    2.8,
    (i - 3) / 5,
    (t) =>
      0.086 *
      (1 - Math.exp(-12 * t)) *
      Math.exp(-1.45 * t) *
      sin(tau * t * hz(n)),
  ),
);
const wav = Buffer.alloc(44 + length * 4);
wav.write("RIFF");
wav.writeUInt32LE(wav.length - 8, 4);
wav.write("WAVEfmt ", 8);
[16, 1, 2, rate, rate * 4, 4, 16].forEach((x, i) =>
  wav.writeUIntLE(x, [16, 20, 22, 24, 28, 32, 34][i], [4, 2, 2, 4, 4, 2, 2][i]),
);
wav.write("data", 36);
wav.writeUInt32LE(length * 4, 40);
for (let i = 0; i < length; i++) {
  const gain = 29500 * Math.min(1, (length - i) / 24000);
  wav.writeInt16LE(gain * Math.tanh(1.8 * L[i]), 44 + 4 * i);
  wav.writeInt16LE(gain * Math.tanh(1.8 * R[i]), 46 + 4 * i);
}
writeFileSync("public/pulse.wav", wav);
